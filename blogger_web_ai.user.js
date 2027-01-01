// ==UserScript==
// @name         Blogger AI Writer - Universal Web AI Bridge
// @namespace    https://efficientsmartflow.blogspot.com/
// @version      1.0.18
// @description  Kết nối trực tiếp màn hình soạn bài Blogger với Web AI (ChatGPT, Claude, Gemini, DeepSeek, Grok, Qwen, Copilot, Meta AI) đang mở trên Google Chrome qua Tampermonkey.
// @author       Pham Xuan Tien
// @updateURL    https://raw.githubusercontent.com/phamxtien/esf-client/main/blogger_web_ai.user.js
// @downloadURL  https://raw.githubusercontent.com/phamxtien/esf-client/main/blogger_web_ai.user.js
// @match        https://www.blogger.com/*
// @match        https://blogger.com/*
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @match        https://claude.ai/*
// @match        https://gemini.google.com/*
// @match        https://chat.deepseek.com/*
// @match        https://grok.com/*
// @match        https://chat.qwen.ai/*
// @match        https://copilot.microsoft.com/*
// @match        https://www.meta.ai/*
// @match        https://meta.ai/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_notification
// @grant        unsafeWindow
// @grant        window.focus
// @connect      raw.githubusercontent.com
// @noframes
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';

    if (window.top !== window.self) return;

    const SCRIPT_VERSION = '1.0.18';
    const USERSCRIPT_REMOTE_URL = 'https://raw.githubusercontent.com/phamxtien/esf-client/main/blogger_web_ai.user.js';
    const HB_PREFIX = 'bwai_hb_';
    const TASK_KEY = 'bwai_task';
    const RESULT_KEY = 'bwai_result';
    const DRAFT_UI_KEY = 'bwai_ui_state';
    const PROMPT_TEMPLATES_KEY = 'bwai_prompt_templates';
    const HB_TTL_MS = 25000;

    const PLATFORMS = [
        { id: 'claude', label: 'Claude', url: 'https://claude.ai/' },
        { id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com/' },
        { id: 'gemini', label: 'Gemini', url: 'https://gemini.google.com/' },
        { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com/' },
        { id: 'grok', label: 'Grok', url: 'https://grok.com/' },
        { id: 'qwen', label: 'Qwen', url: 'https://chat.qwen.ai/' },
        { id: 'copilot', label: 'Copilot', url: 'https://copilot.microsoft.com/' },
        { id: 'meta', label: 'Meta AI', url: 'https://www.meta.ai/' }
    ];

    const WEB_AI_PROMPT_PROFILES = {
        chatgpt:  { maxInlineTextChars: 12000, maxInlinePromptChars: 15000, supportsFileAttach: true,  attachOrder: ['drop', 'fileInput', 'paste'] },
        gemini:   { maxInlineTextChars: 16000, maxInlinePromptChars: 18000, supportsFileAttach: true,  attachOrder: ['drop', 'paste', 'fileInput'] },
        claude:   { maxInlineTextChars: 16000, maxInlinePromptChars: 18000, supportsFileAttach: true,  attachOrder: ['fileInput', 'drop', 'paste'] },
        deepseek: { maxInlineTextChars: 16000, maxInlinePromptChars: 18000, supportsFileAttach: true,  attachOrder: ['fileInput', 'drop', 'paste'] },
        grok:     { maxInlineTextChars: 16000, maxInlinePromptChars: 18000, supportsFileAttach: true,  attachOrder: ['fileInput', 'drop', 'paste'] },
        qwen:     { maxInlineTextChars: 16000, maxInlinePromptChars: 18000, supportsFileAttach: true,  attachOrder: ['fileInput', 'drop', 'paste'] },
        copilot:  { maxInlineTextChars: 5000,  maxInlinePromptChars: 6000,  supportsFileAttach: true,  attachOrder: ['fileInput', 'drop', 'paste'] },
        meta:     { maxInlineTextChars: 16000, maxInlinePromptChars: 16000, supportsFileAttach: false, attachOrder: [] }
    };

    function getWebAiPromptProfile(platform) {
        return WEB_AI_PROMPT_PROFILES[platform] || {
            maxInlineTextChars: 16000,
            maxInlinePromptChars: 18000,
            supportsFileAttach: true,
            attachOrder: ['fileInput', 'drop', 'paste']
        };
    }

    function detectPlatform() {
        const host = window.location.hostname.toLowerCase();
        if (host === 'www.blogger.com' || host === 'blogger.com') return 'blogger';
        if (host.includes('claude.ai')) return 'claude';
        if (host.includes('chatgpt.com') || host.includes('chat.openai.com')) return 'chatgpt';
        if (host.includes('gemini.google.com')) return 'gemini';
        if (host.includes('deepseek.com')) return 'deepseek';
        if (host.includes('grok.com')) return 'grok';
        if (host.includes('qwen.ai')) return 'qwen';
        if (host.includes('copilot.microsoft.com')) return 'copilot';
        if (host === 'meta.ai' || host.endsWith('.meta.ai')) return 'meta';
        return 'unknown';
    }

    const currentPlatform = detectPlatform();
    if (currentPlatform === 'unknown') return;

    // =========================================================================
    // TIỆN ÍCH CHUNG (AN TOÀN TRUSTEDTYPES, KHÔNG DÙNG INNERHTML RỦI RO)
    // =========================================================================
    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function isVisible(el) {
        if (!el) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    let bwaiTtPolicy = null;
    try {
        if (window.trustedTypes && typeof window.trustedTypes.createPolicy === 'function') {
            bwaiTtPolicy = window.trustedTypes.createPolicy('bwai-safe-html', {
                createHTML: (s) => s
            });
        }
    } catch (_) {}

    function parseHtmlSafely(rawHtml) {
        if (!rawHtml) return null;
        try {
            const input = bwaiTtPolicy ? bwaiTtPolicy.createHTML(rawHtml) : rawHtml;
            return new DOMParser().parseFromString(input, 'text/html');
        } catch (_) {
            return null;
        }
    }

    function sanitizeDomContainer(rootEl) {
        if (!rootEl) return;
        rootEl.querySelectorAll('script, style, iframe, object, embed, form, input, button, svg, [role="button"], .sr-only').forEach((el) => el.remove());

        const allowedTags = new Set([
            'P', 'BR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
            'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'MARK',
            'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE',
            'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
            'A', 'HR', 'IMG', 'FIGURE', 'FIGCAPTION', 'SPAN', 'DIV'
        ]);

        const walk = (node) => {
            const children = Array.from(node.childNodes);
            for (const child of children) {
                if (child.nodeType === Node.COMMENT_NODE) {
                    child.remove();
                    continue;
                }
                if (child.nodeType !== Node.ELEMENT_NODE) continue;

                const tag = child.tagName.toUpperCase();
                if (!allowedTags.has(tag)) {
                    const frag = node.ownerDocument.createDocumentFragment();
                    while (child.firstChild) frag.appendChild(child.firstChild);
                    child.replaceWith(frag);
                    walk(node);
                    continue;
                }

                for (const attr of Array.from(child.attributes)) {
                    const name = attr.name.toLowerCase();
                    if (name.startsWith('on')) {
                        child.removeAttribute(attr.name);
                    } else if (tag === 'A' && (name === 'href' || name === 'target' || name === 'rel')) {
                        if (name === 'href' && !/^(https?:|mailto:|#|\/)/i.test(attr.value.trim())) {
                            child.removeAttribute('href');
                        }
                    } else if (tag === 'IMG' && (name === 'src' || name === 'alt')) {
                        if (name === 'src' && !/^(https?:|data:image\/)/i.test(attr.value.trim())) {
                            child.removeAttribute('src');
                        }
                    } else if (name === 'colspan' || name === 'rowspan') {
                        // giữ lại cho table
                    } else {
                        child.removeAttribute(attr.name);
                    }
                }
                if (tag === 'A' && child.getAttribute('target') === '_blank') {
                    child.setAttribute('rel', 'noopener noreferrer');
                }
                walk(child);
            }
        };

        walk(rootEl);
    }

    function sanitizeHtml(rawHtml) {
        if (!rawHtml) return '';
        const doc = parseHtmlSafely(rawHtml);
        if (!doc || !doc.body) return '';
        sanitizeDomContainer(doc.body);
        return doc.body.innerHTML.trim();
    }

    function formatReadableHtml(html) {
        if (!html) return '';
        return String(html)
            .replace(/(<\/(?:h[1-6]|p|ul|ol|blockquote|table|figure|div)>|<hr\s*\/?>)\s*(<(?:h[1-6]|p|ul|ol|blockquote|table|figure|div|hr)\b)/gi, '$1\n$2')
            .trim();
    }

    function extractReadableDomText(root) {
        if (!root) return '';
        const blockTags = new Set([
            'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
            'LI', 'TR', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE',
            'HEADER', 'FOOTER', 'HR', 'UL', 'OL', 'TABLE'
        ]);
        const chunks = [];
        const walk = (node) => {
            if (!node) return;
            if (node.nodeType === Node.TEXT_NODE) {
                chunks.push(node.nodeValue || '');
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            const tag = node.tagName.toUpperCase();
            if (tag === 'BR') {
                chunks.push('\n');
                return;
            }
            const isBlock = blockTags.has(tag);
            if (isBlock && chunks.length && !String(chunks[chunks.length - 1]).endsWith('\n')) {
                chunks.push('\n');
            }
            for (const child of Array.from(node.childNodes)) {
                walk(child);
            }
            if (isBlock && chunks.length && !String(chunks[chunks.length - 1]).endsWith('\n')) {
                chunks.push('\n');
            }
        };
        walk(root);
        return chunks.join('')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    // --- TRÍCH XUẤT NỘI DUNG FILE LÀM CONTEXT (100% CHẠY TRÊN TRÌNH DUYỆT) ---
    const MAX_TEXT_CTX_CHARS = 60000;
    const MAX_BINARY_FILE_BYTES = 4 * 1024 * 1024; // 4 MB mỗi file PDF/Ảnh

    function formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }

    async function extractZipEntryText(arrayBuffer, entryNames) {
        const bytes = new Uint8Array(arrayBuffer);
        const view = new DataView(arrayBuffer);
        const minOffset = Math.max(0, bytes.length - 65557);
        let eocdOffset = -1;
        for (let i = bytes.length - 22; i >= minOffset; i--) {
            if (view.getUint32(i, true) === 0x06054b50) {
                eocdOffset = i;
                break;
            }
        }
        if (eocdOffset === -1) throw new Error('Không đọc được cấu trúc nén ZIP của tài liệu.');

        const cdSize = view.getUint32(eocdOffset + 12, true);
        const cdOffset = view.getUint32(eocdOffset + 16, true);
        const decoder = new TextDecoder('utf-8');
        let pos = cdOffset;
        const cdEnd = Math.min(bytes.length, cdOffset + cdSize);

        while (pos + 46 <= cdEnd) {
            if (view.getUint32(pos, true) !== 0x02014b50) break;
            const method = view.getUint16(pos + 10, true);
            const compSize = view.getUint32(pos + 20, true);
            const nameLen = view.getUint16(pos + 28, true);
            const extraLen = view.getUint16(pos + 30, true);
            const commentLen = view.getUint16(pos + 32, true);
            const lhOffset = view.getUint32(pos + 42, true);
            const fileName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

            if (entryNames.includes(fileName)) {
                if (lhOffset + 30 > bytes.length || view.getUint32(lhOffset, true) !== 0x04034b50) {
                    throw new Error('Header nội bộ file nén không hợp lệ.');
                }
                const lhNameLen = view.getUint16(lhOffset + 26, true);
                const lhExtraLen = view.getUint16(lhOffset + 28, true);
                const dataStart = lhOffset + 30 + lhNameLen + lhExtraLen;
                const compData = bytes.subarray(dataStart, dataStart + compSize);

                if (method === 0) {
                    return decoder.decode(compData);
                }
                if (method === 8) {
                    if (typeof DecompressionStream === 'undefined') {
                        throw new Error('Trình duyệt không hỗ trợ DecompressionStream để giải nén.');
                    }
                    const stream = new Blob([compData]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
                    return await new Response(stream).text();
                }
                throw new Error('Phương thức nén không hỗ trợ (' + method + ').');
            }
            pos += 46 + nameLen + extraLen + commentLen;
        }
        return '';
    }

    function xmlToReadableText(xmlStr, ext) {
        if (!xmlStr) return '';
        try {
            const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
            if (!doc || !doc.documentElement) {
                return xmlStr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            }
            const lines = [];
            if (ext === 'docx') {
                const all = doc.getElementsByTagName('*');
                for (const el of all) {
                    if (el.localName === 'p') {
                        let pTxt = '';
                        const inner = el.getElementsByTagName('*');
                        for (const node of inner) {
                            if (node.localName === 't') pTxt += node.textContent || '';
                            else if (node.localName === 'tab') pTxt += '\t';
                            else if (node.localName === 'br') pTxt += '\n';
                        }
                        if (pTxt.trim()) lines.push(pTxt.trim());
                    }
                }
            } else {
                // ODT / ODS (content.xml)
                const all = doc.getElementsByTagName('*');
                for (const el of all) {
                    if (el.localName === 'h' || el.localName === 'p') {
                        // Tránh đọc trùng đoạn lồng nhau bên trong list/table
                        if (el.parentElement && (el.parentElement.localName === 'p' || el.parentElement.localName === 'h')) continue;
                        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
                        if (txt) lines.push(txt);
                    }
                }
            }
            return lines.join('\n');
        } catch (_) {
            return xmlStr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
    }

    function encodeUtf8ToDataUrl(text, mime = 'text/plain') {
        const bytes = new TextEncoder().encode(String(text || ''));
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
        }
        return `data:${mime};charset=utf-8;base64,${btoa(binary)}`;
    }

    function readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result || ''));
            fr.onerror = () => reject(new Error('Không thể đọc file ' + file.name));
            fr.readAsDataURL(file);
        });
    }

    function guessMimeByExt(ext) {
        const map = {
            txt: 'text/plain',
            md: 'text/markdown',
            markdown: 'text/markdown',
            csv: 'text/csv',
            tsv: 'text/tab-separated-values',
            json: 'application/json',
            xml: 'application/xml',
            yaml: 'text/yaml',
            yml: 'text/yaml',
            log: 'text/plain',
            ini: 'text/plain',
            conf: 'text/plain',
            env: 'text/plain',
            html: 'text/html',
            htm: 'text/html',
            pdf: 'application/pdf',
            docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            odt: 'application/vnd.oasis.opendocument.text',
            ods: 'application/vnd.oasis.opendocument.spreadsheet'
        };
        return map[String(ext || '').toLowerCase()] || 'application/octet-stream';
    }

    async function processAttachedFile(file) {
        const name = file.name || 'file';
        const ext = (name.split('.').pop() || '').toLowerCase();
        const mime = file.type || guessMimeByExt(ext);
        const textExts = new Set([
            'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'yaml', 'yml',
            'log', 'ini', 'conf', 'env', 'py', 'js', 'ts', 'sql', 'sh', 'css', 'html', 'htm', 'rtf'
        ]);

        // Giữ sẵn bản dataUrl nếu file <= 4 MB để gửi tệp trực tiếp sang Web AI (tránh làm dài prompt)
        const dataUrl = file.size <= MAX_BINARY_FILE_BYTES ? await readFileAsDataUrl(file) : '';
        const MAX_ATTACH_TEXT_CHARS = 500000;

        if (ext === 'docx' || ext === 'odt' || ext === 'ods') {
            const buf = await file.arrayBuffer();
            const targetEntries = ext === 'docx' ? ['word/document.xml'] : ['content.xml'];
            const xml = await extractZipEntryText(buf, targetEntries);
            const rawExtracted = xmlToReadableText(xml, ext);
            if (!rawExtracted && !dataUrl) throw new Error(`File ${name} không có nội dung văn bản.`);
            const fullText = rawExtracted.length > MAX_ATTACH_TEXT_CHARS
                ? rawExtracted.slice(0, MAX_ATTACH_TEXT_CHARS) + '\n... [Đã cắt bớt ở 500.000 ký tự]'
                : rawExtracted;
            let extracted = rawExtracted;
            let truncated = false;
            if (extracted.length > MAX_TEXT_CTX_CHARS) {
                extracted = extracted.slice(0, MAX_TEXT_CTX_CHARS) + '\n... [Đã cắt bớt do quá dài]';
                truncated = true;
            }
            return {
                id: 'f_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
                name,
                size: file.size,
                mime,
                kind: 'text',
                text: extracted,
                fullText,
                truncated,
                dataUrl
            };
        }

        if (textExts.has(ext) || (file.type && file.type.startsWith('text/'))) {
            let rawContent = await file.text();
            if (ext === 'html' || ext === 'htm') {
                const parsed = parseHtmlSafely(rawContent);
                if (parsed && parsed.body) {
                    rawContent = (parsed.body.innerText || parsed.body.textContent || rawContent).trim();
                }
            }
            const trimmedRaw = rawContent.trim();
            const fullText = trimmedRaw.length > MAX_ATTACH_TEXT_CHARS
                ? trimmedRaw.slice(0, MAX_ATTACH_TEXT_CHARS) + '\n... [Đã cắt bớt ở 500.000 ký tự]'
                : trimmedRaw;
            let content = trimmedRaw;
            let truncated = false;
            if (content.length > MAX_TEXT_CTX_CHARS) {
                content = content.slice(0, MAX_TEXT_CTX_CHARS) + '\n... [Đã cắt bớt do quá dài]';
                truncated = true;
            }
            return {
                id: 'f_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
                name,
                size: file.size,
                mime,
                kind: 'text',
                text: content,
                fullText,
                truncated,
                dataUrl
            };
        }

        // PDF, Hình ảnh hoặc định dạng khác -> gửi dưới dạng tệp đính kèm lên tab Web AI
        if (file.size > MAX_BINARY_FILE_BYTES) {
            throw new Error(`File ${name} (${formatFileSize(file.size)}) vượt quá giới hạn 4 MB để chuyển qua tab Web AI.`);
        }
        return {
            id: 'f_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
            name,
            size: file.size,
            mime,
            kind: 'binary',
            dataUrl
        };
    }

    function markdownToCleanHtml(md) {
        if (!md) return '';
        const lines = String(md).replace(/\r\n/g, '\n').split('\n');
        const out = [];
        let inUl = false;
        let inOl = false;
        let inCode = false;
        let codeLang = '';
        let codeBuf = [];
        let tableBuf = [];

        const closeLists = () => {
            if (inUl) { out.push('</ul>'); inUl = false; }
            if (inOl) { out.push('</ol>'); inOl = false; }
        };

        const flushTable = () => {
            if (!tableBuf.length) return;
            const rows = tableBuf.filter((r) => !/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(r));
            if (rows.length) {
                out.push('<table>');
                rows.forEach((row, idx) => {
                    const cells = row.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
                    const tag = idx === 0 ? 'th' : 'td';
                    if (idx === 0) out.push('<thead>');
                    if (idx === 1) out.push('<tbody>');
                    out.push('<tr>' + cells.map((c) => `<${tag}>${inlineMd(c)}</${tag}>`).join('') + '</tr>');
                    if (idx === 0) out.push('</thead>');
                });
                if (rows.length > 1) out.push('</tbody>');
                out.push('</table>');
            }
            tableBuf = [];
        };

        const inlineMd = (text) => {
            let s = escapeHtml(text);
            s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
            s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
            s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
            s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
            return s;
        };

        for (let i = 0; i < lines.length; i++) {
            const raw = lines[i];
            const trimmed = raw.trim();

            if (trimmed.startsWith('```')) {
                closeLists();
                flushTable();
                if (!inCode) {
                    inCode = true;
                    codeLang = trimmed.slice(3).trim();
                    codeBuf = [];
                } else {
                    const cls = codeLang ? ` class="language-${escapeHtml(codeLang)}"` : '';
                    out.push(`<pre><code${cls}>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
                    inCode = false;
                    codeLang = '';
                    codeBuf = [];
                }
                continue;
            }
            if (inCode) {
                codeBuf.push(raw);
                continue;
            }

            if (/^\|.+\|$/.test(trimmed)) {
                closeLists();
                tableBuf.push(trimmed);
                continue;
            } else {
                flushTable();
            }

            if (!trimmed) {
                closeLists();
                continue;
            }

            if (/^---+$/.test(trimmed)) {
                closeLists();
                out.push('<hr/>');
                continue;
            }

            const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
            if (hMatch) {
                closeLists();
                const level = Math.min(4, Math.max(2, hMatch[1].length));
                out.push(`<h${level}>${inlineMd(hMatch[2])}</h${level}>`);
                continue;
            }

            if (trimmed.startsWith('>')) {
                closeLists();
                out.push(`<blockquote><p>${inlineMd(trimmed.replace(/^>\s?/, ''))}</p></blockquote>`);
                continue;
            }

            const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
            if (ulMatch) {
                if (inOl) { out.push('</ol>'); inOl = false; }
                if (!inUl) { out.push('<ul>'); inUl = true; }
                out.push(`<li>${inlineMd(ulMatch[1])}</li>`);
                continue;
            }

            const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
            if (olMatch) {
                if (inUl) { out.push('</ul>'); inUl = false; }
                if (!inOl) { out.push('<ol>'); inOl = true; }
                out.push(`<li>${inlineMd(olMatch[1])}</li>`);
                continue;
            }

            closeLists();
            out.push(`<p>${inlineMd(trimmed)}</p>`);
        }

        closeLists();
        flushTable();
        if (inCode && codeBuf.length) {
            out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
        }
        return out.join('\n');
    }

    // =========================================================================
    // PHẦN 1: CHẾ ĐỘ CHẠY TRÊN TAB WEB AI (CLAUDE, CHATGPT, GEMINI, DEEPSEEK...)
    // =========================================================================
    if (currentPlatform !== 'blogger') {
        let isBusy = false;
        let activeTaskId = null;
        let cancelledTask = false;
        let lastProcessedTaskId = null;

        // Badge nhỏ góc dưới trái hiển thị trạng thái kết nối với Blogger
        const badge = document.createElement('div');
        badge.id = 'bwai-webai-badge';
        badge.style.cssText = [
            'position:fixed', 'left:16px', 'bottom:16px', 'z-index:2147483647',
            'background:#0f172a', 'color:#f8fafc', 'padding:7px 13px',
            'border-radius:999px', 'font-family:system-ui,-apple-system,sans-serif',
            'font-size:12px', 'font-weight:600', 'box-shadow:0 6px 20px rgba(15,23,42,0.28)',
            'border:1px solid rgba(255,255,255,0.16)', 'display:flex', 'align-items:center',
            'gap:7px', 'pointer-events:none', 'opacity:0.92'
        ].join(';');
        const dot = document.createElement('span');
        dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;';
        const badgeLabel = document.createElement('span');
        badgeLabel.textContent = `Blogger AI Ready (${currentPlatform})`;
        badge.appendChild(dot);
        badge.appendChild(badgeLabel);
        document.body.appendChild(badge);

        function setBadge(text, color) {
            badgeLabel.textContent = text;
            dot.style.background = color || '#10b981';
        }

        // Kiểm tra cập nhật nhẹ 1 lần/ngày (lần mở đầu tiên trong ngày) từ repo esf-client
        function compareSemver(v1, v2) {
            const a = String(v1 || '0').split('.').map((n) => parseInt(n, 10) || 0);
            const b = String(v2 || '0').split('.').map((n) => parseInt(n, 10) || 0);
            for (let i = 0; i < Math.max(a.length, b.length); i++) {
                if ((a[i] || 0) > (b[i] || 0)) return 1;
                if ((a[i] || 0) < (b[i] || 0)) return -1;
            }
            return 0;
        }
        function showBloggerUpdatePill(remoteVer) {
            if (!remoteVer || compareSemver(remoteVer, SCRIPT_VERSION) <= 0) return;
            badge.style.pointerEvents = 'auto';
            let pill = document.getElementById('bwai-update-pill');
            if (!pill) {
                pill = document.createElement('span');
                pill.id = 'bwai-update-pill';
                pill.style.cssText = 'display:inline-flex;align-items:center;padding:2px 7px;margin-left:4px;border-radius:10px;background:#f59e0b;color:#111827;font-size:11px;font-weight:700;cursor:pointer;pointer-events:auto;';
                pill.onclick = (e) => {
                    e.stopPropagation();
                    window.open(USERSCRIPT_REMOTE_URL, '_blank', 'noopener');
                };
                badge.appendChild(pill);
            }
            pill.textContent = `⬆️ v${remoteVer}`;
            pill.title = `Có bản Blogger AI Bridge mới (v${remoteVer}) — Bấm để cập nhật qua Tampermonkey`;
        }
        function checkDailyBloggerUpdate(forceManual = false) {
            const d = new Date();
            const todayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            try {
                if (!forceManual && typeof GM_getValue === 'function') {
                    const cached = GM_getValue('bwai_latest_remote_version', '');
                    if (cached && compareSemver(cached, SCRIPT_VERSION) > 0) showBloggerUpdatePill(cached);
                    if (GM_getValue('bwai_last_update_check_day', '') === todayKey) return;
                }
            } catch (_) {}
            if (typeof GM_xmlhttpRequest !== 'function') return;
            try {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: `${USERSCRIPT_REMOTE_URL}?t=${encodeURIComponent(todayKey)}_${forceManual ? Date.now() : 'daily'}`,
                    timeout: 6000,
                    onload: (res) => {
                        if (!res || res.status < 200 || res.status >= 300 || !res.responseText) return;
                        const m = res.responseText.slice(0, 1500).match(/\/\/\s*@version\s+([0-9]+(?:\.[0-9]+)*)/i);
                        if (!m || !m[1]) return;
                        const remoteVer = m[1].trim();
                        try {
                            GM_setValue('bwai_last_update_check_day', todayKey);
                            GM_setValue('bwai_latest_remote_version', remoteVer);
                        } catch (_) {}
                        if (compareSemver(remoteVer, SCRIPT_VERSION) > 0) {
                            showBloggerUpdatePill(remoteVer);
                            if (forceManual && confirm(`Đã có Blogger AI Bridge v${remoteVer} (hiện tại v${SCRIPT_VERSION}). Mở trang cập nhật?`)) {
                                window.open(USERSCRIPT_REMOTE_URL, '_blank', 'noopener');
                            }
                        } else if (forceManual) {
                            alert(`Blogger AI Bridge v${SCRIPT_VERSION} đang là phiên bản mới nhất!`);
                        }
                    }
                });
            } catch (_) {}
        }
        setTimeout(() => checkDailyBloggerUpdate(false), 4500);
        try {
            if (typeof GM_registerMenuCommand === 'function') {
                GM_registerMenuCommand('🔄 Kiểm tra cập nhật Blogger AI Bridge', () => checkDailyBloggerUpdate(true));
            }
        } catch (_) {}

        function sendHeartbeat() {
            try {
                GM_setValue(HB_PREFIX + currentPlatform, {
                    ts: Date.now(),
                    busy: isBusy,
                    title: document.title || currentPlatform
                });
            } catch (_) {}
        }

        function clearHeartbeat() {
            try {
                GM_setValue(HB_PREFIX + currentPlatform, { ts: 0, busy: false });
            } catch (_) {}
        }

        setInterval(sendHeartbeat, 6000);
        sendHeartbeat();
        window.addEventListener('beforeunload', clearHeartbeat);
        window.addEventListener('pagehide', clearHeartbeat);

        // --- CÁC ADAPTER WEB AI ĐỘC LẬP ---
        const Adapters = {
            claude: {
                getInput() {
                    return document.querySelector("div.ProseMirror[contenteditable='true']") ||
                        document.querySelector("fieldset div[contenteditable='true']") ||
                        document.querySelector("div[contenteditable='true']");
                },
                getSendButton() {
                    return document.querySelector("button[aria-label*='Send message' i]") ||
                        document.querySelector("button[aria-label*='Send Message' i]") ||
                        document.querySelector("button[aria-label*='Send' i]") ||
                        document.querySelector("button[aria-label*='Gửi' i]") ||
                        document.querySelector("button[data-testid*='send' i]") ||
                        document.querySelector("fieldset button[type='submit']") ||
                        document.querySelector("form button[type='submit']");
                },
                isGenerating() {
                    const stop = document.querySelector("button[aria-label*='Stop' i], button[aria-label*='Dừng' i], button[data-testid*='stop']");
                    if (stop && isVisible(stop)) return true;
                    if (document.querySelector("[data-is-streaming='true']")) return true;
                    return false;
                },
                getMessageEls() {
                    return Array.from(document.querySelectorAll(".font-claude-message, [data-is-streaming], div[data-testid='assistant-message']"));
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    // Loại bỏ khối suy nghĩ mở rộng (Extended Thinking) trước khi xóa các button
                    Array.from(clone.querySelectorAll('button')).forEach((btn) => {
                        const btnTxt = (btn.textContent || btn.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
                        if (/^(?:thought|thinking|suy nghĩ|đã suy nghĩ)/i.test(btnTxt) || /\b(?:thought process|thinking process|viewed\s+\d+|thought for \d+)\b/i.test(btnTxt)) {
                            let box = btn.parentElement;
                            while (box && box !== clone && box.parentElement && box.parentElement !== clone) {
                                const boxLen = (box.textContent || '').trim().length;
                                const cloneLen = (clone.textContent || '').trim().length;
                                if (box.parentElement.children.length > 1 && boxLen < cloneLen * 0.75) {
                                    break;
                                }
                                box = box.parentElement;
                            }
                            if (box && box !== clone && (box.textContent || '').trim().length < (clone.textContent || '').trim().length * 0.85) {
                                box.remove();
                            }
                        }
                    });
                    clone.querySelectorAll("[class*='thinking'], [class*='thought'], [class*='reasoning'], [data-testid*='thought'], [data-testid*='thinking'], [aria-label*='thinking' i], [aria-label*='thought' i], details, button, svg, [role='button'], .sr-only").forEach((n) => n.remove());
                    return clone;
                }
            },
            chatgpt: {
                getInput() {
                    return document.querySelector('#prompt-textarea') ||
                        document.querySelector("div.ProseMirror[contenteditable='true']") ||
                        document.querySelector("div[contenteditable='true']") ||
                        document.querySelector('textarea');
                },
                getSendButton() {
                    const inp = this.getInput();
                    const form = inp ? inp.closest('form') : null;
                    if (form) {
                        const btn = form.querySelector("button[data-composer-primary-action], button[data-testid='composer-send-button'], button[data-testid='send-button'], button[aria-label*='Send' i], button[aria-label*='Gửi' i]");
                        if (btn) return btn;
                    }
                    return document.querySelector("button[data-composer-primary-action], button[data-testid='composer-send-button'], button[data-testid='send-button'], button[aria-label*='Send' i]");
                },
                isGenerating() {
                    const inp = this.getInput();
                    const form = inp ? inp.closest('form') : null;
                    const stop = document.querySelector("button[data-testid='stop-button'], button[aria-label*='Stop streaming' i], button[aria-label*='Stop generating' i], button[aria-label*='Dừng tạo' i]") ||
                        (form && form.querySelector("button[data-testid*='stop'], button[aria-label*='Stop' i], button[aria-label*='Dừng' i]"));
                    if (stop && isVisible(stop)) return true;
                    if (form) {
                        const primaryBtn = form.querySelector("button[data-composer-primary-action], button[data-testid='composer-send-button']");
                        if (primaryBtn && isVisible(primaryBtn)) {
                            const lbl = (primaryBtn.getAttribute('aria-label') || '').toLowerCase();
                            if (/stop|dừng|cancel/i.test(lbl) || primaryBtn.querySelector('rect')) return true;
                        }
                    }

                    const els = this.getMessageEls();
                    const last = els.length ? els[els.length - 1] : null;
                    if (last) {
                        if (last.matches(".result-streaming, [data-is-streaming='true']")) return true;
                        const innerStreaming = last.querySelector(".result-streaming, [data-is-streaming='true']");
                        if (innerStreaming && isVisible(innerStreaming)) return true;
                    }
                    return false;
                },
                getMessageEls() {
                    const selectors = [
                        "[data-message-author-role='assistant']",
                        "[data-chatgpt-assistant-response] [data-response-body]",
                        "[data-chatgpt-assistant-response]",
                        "[data-markdown-text-style='assistant-message']",
                        "[data-dil-response]"
                    ];
                    for (const sel of selectors) {
                        const found = document.querySelectorAll(sel);
                        if (found.length) return Array.from(found);
                    }
                    return [];
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll("button, svg, [role='button'], .sr-only, [data-testid*='thought'], [class*='thinking'], [class*='reasoning']").forEach((n) => n.remove());
                    return clone;
                }
            },
            gemini: {
                _isEditableEl(el) {
                    if (!el) return false;
                    return Boolean(el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT');
                },
                _findDeepEditable(selectors, requireVisible = true) {
                    const checkMatch = (el) => this._isEditableEl(el) && (!requireVisible || isVisible(el));
                    for (const sel of selectors) {
                        try {
                            const direct = Array.from(document.querySelectorAll(sel)).find(checkMatch);
                            if (direct) return direct;
                        } catch (_) {}
                    }
                    // Tìm xuyên qua toàn bộ open Shadow DOM nếu Angular Web Component bọc ô nhập
                    const visited = new Set();
                    const scanRoot = (root) => {
                        if (!root || visited.has(root)) return null;
                        visited.add(root);
                        for (const sel of selectors) {
                            try {
                                const hit = Array.from(root.querySelectorAll(sel)).find(checkMatch);
                                if (hit) return hit;
                            } catch (_) {}
                        }
                        const nodes = root.querySelectorAll ? root.querySelectorAll('*') : [];
                        for (let i = 0; i < nodes.length; i++) {
                            if (nodes[i].shadowRoot) {
                                const found = scanRoot(nodes[i].shadowRoot);
                                if (found) return found;
                            }
                        }
                        return null;
                    };
                    return scanRoot(document);
                },
                getInput() {
                    const selectors = [
                        "div[data-testid='prompt-input'][contenteditable='true']",
                        "div[data-testid='prompt-input']",
                        "div[contenteditable='true'][role='textbox'][aria-label*='Gemini' i]",
                        "div.ql-editor[contenteditable='true']",
                        "div.ql-editor[contenteditable='plaintext-only']",
                        "div.ql-editor",
                        "rich-textarea div[contenteditable='true']",
                        "rich-textarea div[contenteditable='plaintext-only']",
                        "rich-textarea [contenteditable]",
                        "rich-textarea [role='textbox']",
                        "input-area-v2 div[contenteditable='true']",
                        "input-area-v2 div[contenteditable='plaintext-only']",
                        "input-area-v2 [contenteditable]",
                        "input-area-v2 [role='textbox']",
                        ".text-input-field [contenteditable]",
                        "[role='textbox'][contenteditable]",
                        "[aria-label*='prompt' i][contenteditable]",
                        "[aria-label*='Gemini' i][contenteditable]",
                        "[aria-label*='câu lệnh' i][contenteditable]",
                        "[aria-label*='Hỏi' i][contenteditable]",
                        "[data-placeholder][contenteditable]",
                        "rich-textarea textarea",
                        "input-area-v2 textarea",
                        "textarea"
                    ];
                    let hit = this._findDeepEditable(selectors, true);
                    if (hit) return hit;

                    // Thử lại bỏ qua check boundingRect (phòng tab nền chưa layout lại kịp)
                    hit = this._findDeepEditable(selectors.slice(0, 14), false);
                    if (hit) return hit;

                    // Fallback cuối: vùng contenteditable đang hiển thị ở nửa dưới màn hình
                    const editables = Array.from(document.querySelectorAll("[contenteditable='true'], [contenteditable='plaintext-only'], [contenteditable='']"))
                        .filter((el) => isVisible(el) && el.getBoundingClientRect().width >= 120 && el.getBoundingClientRect().height >= 20);
                    if (editables.length) {
                        editables.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
                        return editables[0];
                    }
                    return null;
                },
                getSendButton() {
                    const selectors = [
                        "button[data-testid='send-button']",
                        "button[aria-label*='Send message' i]",
                        "button[aria-label*='Send' i]",
                        "button[aria-label*='Gửi' i]",
                        "button[aria-label*='Submit' i]",
                        "button:has(mat-icon[fonticon='send'])",
                        "button[data-testid*='send']",
                        'button.send-button'
                    ];
                    for (const sel of selectors) {
                        try {
                            const hit = Array.from(document.querySelectorAll(sel)).find((el) => isVisible(el) && !isStopButtonEl(el));
                            if (hit) return hit;
                        } catch (_) {}
                    }
                    const sendIcon = document.querySelector("mat-icon[fonticon='send'], [data-mat-icon-name='send']");
                    const btn = sendIcon ? sendIcon.closest("button, [role='button']") : null;
                    return (btn && !isStopButtonEl(btn)) ? btn : null;
                },
                isGenerating() {
                    const stop = document.querySelector(
                        "button[data-testid*='stop' i], button.stop-button, button[aria-label*='Stop' i], button[aria-label*='Dừng' i], " +
                        "button.send-button:has(mat-icon[fonticon='stop']), mat-icon[fonticon='stop'], [data-mat-icon-name='stop']"
                    );
                    if (stop && isVisible(stop)) return true;
                    const shimmer = document.querySelector(".sparkle-generating, mat-progress-bar, .loading-indicator, [aria-busy='true']");
                    return !!(shimmer && isVisible(shimmer));
                },
                getMessageEls() {
                    const modern = document.querySelectorAll("section[data-testid='model-response'], [data-testid='model-response']");
                    if (modern.length) return Array.from(modern);
                    const els = document.querySelectorAll("message-content, [data-test-id='model-response'], .model-response-text");
                    return Array.from(els);
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll("[data-testid='chat-response-action-bar'], [data-testid='response-language-live-region'], [data-testid*='action-bar'], [data-testid*='thought' i], [data-test-id*='thought' i], expandable-thought, [class*='thought'], [class*='thinking'], button, svg, [role='button'], .sr-only").forEach((n) => n.remove());
                    return clone;
                }
            },
            deepseek: {
                getInput() {
                    return document.querySelector('textarea#chat-input') || document.querySelector('textarea');
                },
                getSendButton() {
                    return document.querySelector('.ds-button--primary.ds-button--circle') ||
                        document.querySelector("div[role='button'].ds-button--circle") ||
                        document.querySelector("button[type='submit']");
                },
                isGenerating() {
                    const stop = document.querySelector(".ds-button--circle:has(rect), .stop-button, [aria-label*='Stop' i], [aria-label*='Dừng' i]");
                    return !!(stop && isVisible(stop));
                },
                getMessageEls() {
                    return Array.from(document.querySelectorAll('.ds-markdown'));
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll(".ds-think, [class*='thinking'], [class*='thought'], button, svg, [role='button']").forEach((n) => n.remove());
                    return clone;
                }
            },
            grok: {
                getInput() {
                    return document.querySelector("div[aria-label='Message Grok']") ||
                        document.querySelector("div.tiptap.ProseMirror") ||
                        document.querySelector("div.tiptap") ||
                        document.querySelector("div[contenteditable='true']") ||
                        document.querySelector('textarea');
                },
                getSendButton() {
                    return document.querySelector("button[data-testid='chat-submit']") ||
                        document.querySelector("button[data-composer-action='send']") ||
                        document.querySelector("button[aria-label='Send']") ||
                        document.querySelector("button[aria-label='Submit']") ||
                        document.querySelector("button[type='submit'], button[aria-label*='Send' i], button[aria-label*='Submit' i]");
                },
                isGenerating() {
                    const stopBtns = document.querySelectorAll(
                        "button[data-composer-action='stop'], button[data-composer-action='cancel'], button[aria-label*='Stop' i], button[aria-label*='Cancel' i], button[data-testid*='stop' i]"
                    );
                    for (const btn of stopBtns) {
                        if (isVisible(btn)) return true;
                    }
                    // Nút Stop vuông đen trong composer chỉ có đúng 1 thẻ <rect> (khác nút Voice Waveform nhiều <rect>)
                    const inp = this.getInput();
                    const composerScope = (inp && inp.closest("form, div.query-bar, [class*='query-bar']")) || document.querySelector("form, div.query-bar, [class*='query-bar']");
                    if (composerScope) {
                        for (const btn of composerScope.querySelectorAll('button')) {
                            if (!isVisible(btn)) continue;
                            if (btn.getAttribute('data-composer-action') === 'send' || btn.getAttribute('data-testid') === 'chat-submit') continue;
                            if (btn.querySelectorAll('svg rect').length === 1) return true;
                        }
                    }
                    // Trạng thái "Working for Xs" / "Searching the web" trước khi sd:space-y- xuất hiện phía sau nó
                    const msgs = this.getMessageEls();
                    const lastSd = msgs.length ? msgs[msgs.length - 1] : null;
                    for (const el of document.querySelectorAll('span, div, p')) {
                        if (el.children.length > 0) continue;
                        const t = (el.textContent || '').trim();
                        if (/^(?:Working\s+for\s+\d+s|Searching\s+the\s+web|Thinking\s*\.{0,3})/i.test(t) && isVisible(el)) {
                            if (el.closest("nav, aside, [data-testid='user-message'], [class*='sd:space-y-']")) continue;
                            if (lastSd && (el.compareDocumentPosition(lastSd) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
                            return true;
                        }
                    }
                    return false;
                },
                getMessageEls() {
                    const inp = this.getInput();
                    const isExcluded = (el) => {
                        if (!el) return true;
                        if (inp && (inp.contains(el) || el.contains(inp) || el === inp)) return true;
                        return Boolean(el.closest("nav, aside, [role='navigation'], form, [data-testid='user-message']") || el.matches("[data-testid='user-message']"));
                    };
                    const isModernGrok = Boolean(document.querySelector("div[aria-label='Message Grok'], [data-testid='user-message'], button[data-testid='chat-submit']"));
                    let sd = Array.from(document.querySelectorAll("[class*='sd:space-y-'], [data-testid='assistant-message'], [data-testid='model-message']"))
                        .filter((el) => {
                            if (isExcluded(el)) return false;
                            const t = (el.innerText || el.textContent || '').trim();
                            return t.length > 0 && !/^(?:grok|fast|auto|expert|think)$/i.test(t);
                        });
                    if (sd.length) {
                        sd = sd.filter((el) => !sd.some((o) => o !== el && o.contains(el)));
                        return sd;
                    }
                    if (isModernGrok) return [];
                    return Array.from(document.querySelectorAll(".message-bubble, [class*='response'] .markdown, .prose"))
                        .filter((el) => !isExcluded(el));
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll("button, svg, [role='button'], [class*='thinking'], [class*='thought'], .sr-only").forEach((n) => n.remove());
                    return clone;
                }
            },
            qwen: {
                getInput() {
                    return document.querySelector('textarea#chat-input') || document.querySelector('textarea') || document.querySelector("div[contenteditable='true']");
                },
                getSendButton() {
                    return document.querySelector("button#send-message-button, button[type='submit'], button[aria-label*='Send' i]");
                },
                isGenerating() {
                    const stop = document.querySelector("button[aria-label*='Stop' i], [class*='stop']");
                    return !!(stop && isVisible(stop));
                },
                getMessageEls() {
                    return Array.from(document.querySelectorAll(".qwen-markdown, .markdown-body, [class*='response-content']"));
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll("button, svg, [role='button'], [class*='thinking']").forEach((n) => n.remove());
                    return clone;
                }
            },
            copilot: {
                getInput() {
                    return document.querySelector('textarea#userInput') || document.querySelector('textarea') || document.querySelector("div[contenteditable='true']");
                },
                getSendButton() {
                    return document.querySelector("button[aria-label*='Submit' i], button[aria-label*='Send' i], button[data-testid='submit-button']");
                },
                isGenerating() {
                    const stop = document.querySelector("button[aria-label*='Stop' i], button[data-testid='stop-button']");
                    return !!(stop && isVisible(stop));
                },
                getMessageEls() {
                    return Array.from(document.querySelectorAll("[data-content='ai-message'], [class*='ai-message'], .ac-textBlock"));
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll("button, svg, [role='button']").forEach((n) => n.remove());
                    return clone;
                }
            },
            meta: {
                getInput() {
                    const candidates = [
                        "div[data-lexical-editor='true']",
                        "[data-testid='composer-input'] div[contenteditable='true']",
                        "[data-testid='composer-input'][contenteditable='true']",
                        "div[role='textbox'][contenteditable='true']",
                        "div[contenteditable='true']",
                        "[data-testid='composer-input']",
                        'textarea'
                    ];
                    for (const sel of candidates) {
                        const el = document.querySelector(sel);
                        if (el) {
                            if (!el.isContentEditable && el.getAttribute('contenteditable') !== 'true') {
                                const inner = el.querySelector("div[data-lexical-editor='true'], div[contenteditable='true'], [contenteditable='true']");
                                if (inner) return inner;
                            }
                            return el;
                        }
                    }
                    return null;
                },
                getSendButton() {
                    return document.querySelector("button[data-testid='composer-send-button']") ||
                        document.querySelector("button[aria-label='Send']") ||
                        document.querySelector("button[aria-label='Gửi']") ||
                        document.querySelector("button[aria-label*='Send' i]") ||
                        document.querySelector("button[aria-label*='Gửi' i]");
                },
                _removeThinkingElements(root) {
                    if (!root) return;
                    root.querySelectorAll(
                        "[data-testid*='subagent'], [data-testid*='cot'], [data-testid*='thinking'], [data-testid*='thought'], " +
                        "[class*='subagent'], [class*='cot'], [class*='thinking'], [class*='thought'], [class*='reasoning']"
                    ).forEach((n) => {
                        if (n !== root) n.remove();
                    });

                    const cotKeywords = /^(?:Composing|Drafting|I'm\s+drafting|I'm\s+setting\s+up|I\s+am\s+drafting|Thinking|Searching|Show\s*thinking|Hide\s*thinking|Hiển\s*thị\s*suy\s*nghĩ|Ẩn\s*suy\s*nghĩ|Đang\s*suy\s*nghĩ)\b/i;
                    const getRemovableContainer = (target) => {
                        let curr = target;
                        let candidate = target;
                        while (curr && curr !== root) {
                            const tag = curr.tagName ? curr.tagName.toLowerCase() : '';
                            const testId = curr.getAttribute ? (curr.getAttribute('data-testid') || '') : '';
                            const cls = typeof curr.className === 'string' ? curr.className : '';
                            const role = curr.getAttribute ? (curr.getAttribute('role') || '') : '';
                            if (tag === 'details' || tag === 'section' || tag === 'li' ||
                                /card|thought|thinking|subagent|cot|reasoning/i.test(testId) ||
                                /card|thought|thinking|subagent|cot|reasoning/i.test(cls) ||
                                role === 'region') {
                                candidate = curr;
                                break;
                            }
                            if (curr.parentElement === root) {
                                candidate = curr;
                                break;
                            }
                            curr = curr.parentElement;
                        }
                        return candidate !== root ? candidate : target;
                    };

                    Array.from(root.querySelectorAll('*')).forEach((el) => {
                        if (!el.parentElement) return;
                        const txt = (el.innerText || el.textContent || '').trim();
                        if (cotKeywords.test(txt)) {
                            const container = getRemovableContainer(el);
                            if (container && container !== root) container.remove();
                        }
                    });
                },
                getMessageEls() {
                    const direct = Array.from(document.querySelectorAll("[data-testid='assistant-message']"));
                    if (direct.length) return direct;

                    const inp = this.getInput();
                    const all = Array.from(document.querySelectorAll("[data-testid*='message'], [data-testid*='response']"))
                        .filter((el) => {
                            if (inp && (inp.contains(el) || el.contains(inp) || el === inp)) return false;
                            const tid = (el.getAttribute('data-testid') || '').toLowerCase();
                            if (tid.includes('user')) return false;
                            if (el.closest("nav, aside, form, [data-testid*='user']")) return false;
                            const text = (el.innerText || el.textContent || '').trim();
                            if (text.length < 5) return false;
                            return Boolean(el.querySelector("p[dir='auto'], p, pre, code, ul, ol, h1, h2, h3, strong, em"));
                        });
                    return all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
                },
                isGenerating() {
                    const stopBtn = document.querySelector("[data-testid='composer-stop-button']") ||
                        document.querySelector("button[aria-label='Dừng']") ||
                        document.querySelector("button[aria-label='Stop']") ||
                        document.querySelector("button[aria-label='Cancel']");
                    if (stopBtn && isVisible(stopBtn)) return true;

                    const msgs = this.getMessageEls();
                    const lastMsg = msgs.length ? msgs[msgs.length - 1] : null;
                    if (lastMsg) {
                        const complete = lastMsg.getAttribute('data-streaming-complete');
                        const state = lastMsg.getAttribute('data-streaming-state');
                        if (complete === 'true' || state === 'DONE') return false;
                        if (complete === 'false' || state === 'STREAMING') return true;

                        const thinkingEl = lastMsg.querySelector(
                            "[data-testid='thinking-status'], [data-testid*='subagent'], [data-testid*='cot'], [data-testid*='thought']"
                        );
                        if (thinkingEl && isVisible(thinkingEl)) {
                            const t = (thinkingEl.innerText || thinkingEl.textContent || '').trim();
                            if (!/hiển\s*thị|ẩn\s*suy|show|hide|view/i.test(t)) return true;
                        }
                    }
                    return false;
                },
                cleanMessageClone(el) {
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll(
                        "button, svg, [role='button'], [aria-label*='Copy'], [aria-label*='Like'], [aria-label*='Feedback'], " +
                        "[aria-label*='Dislike'], [aria-label*='Sao chép'], [aria-label*='Thích'], .sr-only"
                    ).forEach((n) => n.remove());
                    this._removeThinkingElements(clone);
                    return clone;
                }
            }
        };

        async function injectPromptToInput(inputEl, text) {
            inputEl.focus();

            if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
                const proto = inputEl.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                if (setter) setter.call(inputEl, text);
                else inputEl.value = text;
                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                return;
            }

            // Lexical Editor (Meta AI & Gemini giao diện mới dùng data-lexical-editor="true") — phải kiểm tra TRƯỚC nhánh Quill cũ
            if (currentPlatform === 'meta' || inputEl.getAttribute('data-lexical-editor') === 'true' || inputEl.closest("[data-lexical-editor='true']")) {
                const editorEl = (inputEl.getAttribute('data-lexical-editor') === 'true' || inputEl.isContentEditable)
                    ? inputEl
                    : (inputEl.querySelector("div[data-lexical-editor='true'], [contenteditable='true']") || inputEl);
                editorEl.focus();
                try {
                    const targetNode = editorEl.querySelector('p') || editorEl;
                    const sel = window.getSelection();
                    const range = document.createRange();
                    range.selectNodeContents(targetNode);
                    range.collapse(false);
                    sel.removeAllRanges();
                    sel.addRange(range);
                } catch (_) {}
                try {
                    if ((editorEl.innerText || editorEl.textContent || '').trim().length > 0) {
                        document.execCommand('selectAll', false, null);
                        document.execCommand('delete', false, null);
                    }
                    const dt = new DataTransfer();
                    dt.setData('text/plain', text);
                    const htmlPayload = text.split('\n').map((l) => `<p>${escapeHtml(l) || '<br>'}</p>`).join('');
                    dt.setData('text/html', htmlPayload);
                    editorEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
                } catch (_) {}
                await sleep(80);
                let curLex = (editorEl.innerText || editorEl.textContent || '').trim();
                if (curLex.length < text.trim().length * 0.7) {
                    try {
                        editorEl.focus();
                        const lines = text.split(/\r?\n/);
                        for (let i = 0; i < lines.length; i++) {
                            if (i > 0) {
                                if (!document.execCommand('insertLineBreak', false, null)) {
                                    document.execCommand('insertParagraph', false, null);
                                }
                            }
                            if (lines[i].length > 0) document.execCommand('insertText', false, lines[i]);
                        }
                    } catch (_) {}
                }
                editorEl.dispatchEvent(new Event('input', { bubbles: true }));
                editorEl.dispatchEvent(new Event('change', { bubbles: true }));
                return;
            }

            // Grok TipTap / ProseMirror — gọi thẳng editor.commands.insertContent qua unsafeWindow (tránh bộ lọc paste của Grok cắt bài)
            if (currentPlatform === 'grok' || inputEl.classList.contains('tiptap')) {
                let grokFilled = false;
                try {
                    const pageDoc = (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow.document) ? unsafeWindow.document : document;
                    const pageInput = (pageDoc !== document)
                        ? (pageDoc.querySelector('div.tiptap.ProseMirror') || pageDoc.querySelector("div[aria-label='Message Grok']") || pageDoc.querySelector("div[contenteditable='true']"))
                        : inputEl;
                    const rawEl = (pageInput && pageInput.editor) ? pageInput : (inputEl.wrappedJSObject || inputEl);
                    const ed = rawEl && rawEl.editor;
                    if (ed) {
                        const docNodes = text.split(/\r?\n/).map((line) => (
                            line.length > 0
                                ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
                                : { type: 'paragraph' }
                        ));
                        if (ed.commands && typeof ed.commands.insertContent === 'function') {
                            if (typeof ed.commands.clearContent === 'function') ed.commands.clearContent(false);
                            if (typeof ed.commands.focus === 'function') ed.commands.focus();
                            ed.commands.insertContent(docNodes);
                        } else if (ed.commands && typeof ed.commands.setContent === 'function') {
                            ed.commands.setContent({ type: 'doc', content: docNodes }, { emitUpdate: true });
                        }
                        await sleep(80);
                        let curGrok = (inputEl.innerText || inputEl.textContent || '').trim();
                        if (curGrok.length < text.trim().length * 0.7 && ed.view && typeof ed.view.pasteText === 'function') {
                            if (typeof ed.commands?.clearContent === 'function') ed.commands.clearContent(false);
                            ed.view.focus();
                            ed.view.pasteText(text);
                            await sleep(80);
                            curGrok = (inputEl.innerText || inputEl.textContent || '').trim();
                        }
                        if (curGrok.length >= text.trim().length * 0.7) grokFilled = true;
                    }
                } catch (_) {}
                if (grokFilled) {
                    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                    return;
                }
            }

            // Gemini giao diện cũ (Quill / ContentEditable) — dựng <p> bằng DocumentFragment an toàn TrustedTypes + fallback paste/insertText
            if (currentPlatform === 'gemini' || inputEl.classList.contains('ql-editor') || inputEl.closest('rich-textarea, input-area-v2')) {
                const dispatchGeminiEvents = () => {
                    try {
                        inputEl.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '' }));
                    } catch (_) {
                        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                    const parentComp = inputEl.closest("rich-textarea, input-area-v2, form, [data-testid*='composer']");
                    if (parentComp) {
                        parentComp.dispatchEvent(new Event('input', { bubbles: true }));
                        parentComp.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                };

                while (inputEl.firstChild) inputEl.removeChild(inputEl.firstChild);
                const frag = document.createDocumentFragment();
                for (const line of text.split('\n')) {
                    const p = document.createElement('p');
                    if (line.length > 0) p.textContent = line;
                    else p.appendChild(document.createElement('br'));
                    frag.appendChild(p);
                }
                inputEl.appendChild(frag);
                try {
                    const sel = window.getSelection();
                    const rng = document.createRange();
                    const lastNode = inputEl.lastElementChild || inputEl;
                    rng.selectNodeContents(lastNode);
                    rng.collapse(false);
                    sel.removeAllRanges();
                    sel.addRange(rng);
                } catch (_) {}
                dispatchGeminiEvents();

                await sleep(100);
                let curLen = (inputEl.innerText || inputEl.textContent || '').trim().length;
                if (curLen < Math.min(20, text.trim().length * 0.3)) {
                    // Fallback 1: Clipboard paste event
                    try {
                        inputEl.focus();
                        document.execCommand('selectAll', false, null);
                        document.execCommand('delete', false, null);
                        const dt = new DataTransfer();
                        dt.setData('text/plain', text);
                        const htmlPayload = text.split('\n').map((l) => `<p>${escapeHtml(l) || '<br>'}</p>`).join('');
                        dt.setData('text/html', htmlPayload);
                        inputEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
                    } catch (_) {}
                    await sleep(100);
                    curLen = (inputEl.innerText || inputEl.textContent || '').trim().length;
                }
                if (curLen < Math.min(20, text.trim().length * 0.3)) {
                    // Fallback 2: execCommand insertText hoặc textContent trực tiếp
                    try {
                        inputEl.focus();
                        document.execCommand('selectAll', false, null);
                        document.execCommand('insertText', false, text);
                    } catch (_) {}
                    await sleep(80);
                    curLen = (inputEl.innerText || inputEl.textContent || '').trim().length;
                    if (curLen < Math.min(20, text.trim().length * 0.3)) {
                        inputEl.textContent = text;
                    }
                    dispatchGeminiEvents();
                }
                return;
            }

            // ProseMirror / ContentEditable (Claude, ChatGPT...)
            try {
                document.execCommand('selectAll', false, null);
                document.execCommand('delete', false, null);
            } catch (_) {}

            let pasted = false;
            try {
                const dt = new DataTransfer();
                dt.setData('text/plain', text);
                const htmlPayload = text.split('\n').map((l) => `<p>${escapeHtml(l) || '<br>'}</p>`).join('');
                dt.setData('text/html', htmlPayload);
                pasted = inputEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
            } catch (_) {}

            await sleep(80);
            const cur = (inputEl.innerText || inputEl.textContent || '').trim();
            if (!pasted || cur.length < text.trim().length * 0.6) {
                while (inputEl.firstChild) inputEl.removeChild(inputEl.firstChild);
                const frag = document.createDocumentFragment();
                for (const line of text.split('\n')) {
                    const p = document.createElement('p');
                    if (line.length > 0) p.textContent = line;
                    else p.appendChild(document.createElement('br'));
                    frag.appendChild(p);
                }
                inputEl.appendChild(frag);
            }

            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
            inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        }

        function isStopButtonEl(btn) {
            if (!btn) return false;
            if (btn.classList && btn.classList.contains('stop-button')) return true;
            const meta = [
                btn.getAttribute('aria-label'),
                btn.getAttribute('title'),
                btn.getAttribute('data-testid')
            ].filter(Boolean).join(' ').toLowerCase();
            if (/\b(?:stop|cancel|dừng|hủy)\b/i.test(meta)) return true;
            if (btn.querySelector && btn.querySelector("mat-icon[fonticon='stop'], [data-mat-icon-name='stop']")) return true;
            return false;
        }

        function isSendButtonEnabled(btn) {
            if (!btn || isStopButtonEl(btn)) return false;
            return !btn.disabled && btn.getAttribute('aria-disabled') !== 'true';
        }

        function clickSend(btn, inputEl) {
            if (isSendButtonEnabled(btn)) {
                btn.focus();
                btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
                btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
                btn.click();
                return true;
            }
            if (inputEl) {
                inputEl.focus();
                const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
                inputEl.dispatchEvent(new KeyboardEvent('keydown', opts));
                inputEl.dispatchEvent(new KeyboardEvent('keypress', opts));
                inputEl.dispatchEvent(new KeyboardEvent('keyup', opts));
                return true;
            }
            return false;
        }

        function extractLastResponse(adapter) {
            const els = adapter.getMessageEls();
            if (!els.length) return { text: '', html: '' };
            const last = els[els.length - 1];
            const clean = adapter.cleanMessageClone(last);
            sanitizeDomContainer(clean);
            return {
                text: extractReadableDomText(clean) || (clean.innerText || clean.textContent || '').trim(),
                html: (clean.innerHTML || '').trim()
            };
        }

        function hasDoneMarkerInAssistant(adapter, taskId) {
            const els = adapter.getMessageEls();
            if (!els.length) return false;
            const last = els[els.length - 1];
            const txt = last.textContent || last.innerText || '';
            if (txt.includes('Lưu ý hệ thống: Khi hoàn tất')) return false;
            const markerRe = new RegExp(`\\[\\s*BLOG_DONE_${taskId}\\s*\\]`, 'i');
            return markerRe.test(txt);
        }

        function dataUrlToFile(att) {
            const dataUrl = String((att && att.dataUrl) || '');
            const commaIdx = dataUrl.indexOf(',');
            if (!dataUrl.startsWith('data:') || commaIdx === -1) {
                throw new Error(`Dữ liệu đính kèm không hợp lệ (${(att && att.name) || 'file'}).`);
            }
            const header = dataUrl.slice(5, commaIdx);
            const body = dataUrl.slice(commaIdx + 1);
            const isBase64 = /;base64/i.test(header);
            const headerMime = header.split(';')[0].trim();
            const mime = (att && att.mime) || headerMime || 'application/octet-stream';

            let bytes;
            if (isBase64) {
                const binStr = atob(body.replace(/\s+/g, ''));
                bytes = new Uint8Array(binStr.length);
                for (let i = 0; i < binStr.length; i++) {
                    bytes[i] = binStr.charCodeAt(i);
                }
            } else {
                bytes = new TextEncoder().encode(decodeURIComponent(body));
            }
            return new File([bytes], (att && att.name) || 'attachment', { type: mime });
        }

        function buildFileTransfer(files) {
            const dt = new DataTransfer();
            for (const f of files) dt.items.add(f);
            return dt;
        }

        function readInputText(inputEl) {
            if (!inputEl) return '';
            if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
                return String(inputEl.value || '');
            }
            return String(inputEl.innerText || inputEl.textContent || '');
        }

        async function clearInputValue(inputEl) {
            if (!inputEl) return;
            try {
                inputEl.focus();
                if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
                    const proto = inputEl.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
                    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                    if (nativeSetter) nativeSetter.call(inputEl, '');
                    else inputEl.value = '';
                    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                    return;
                }
                if (currentPlatform === 'grok' || inputEl.classList.contains('tiptap')) {
                    try {
                        const pageDoc = (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow.document) ? unsafeWindow.document : document;
                        const pageInput = (pageDoc !== document)
                            ? (pageDoc.querySelector('div.tiptap.ProseMirror') || pageDoc.querySelector("div[aria-label='Message Grok']") || inputEl)
                            : inputEl;
                        const rawEl = (pageInput && pageInput.editor) ? pageInput : (inputEl.wrappedJSObject || inputEl);
                        if (rawEl && rawEl.editor && rawEl.editor.commands && typeof rawEl.editor.commands.clearContent === 'function') {
                            rawEl.editor.commands.clearContent(true);
                        }
                    } catch (_) {}
                }
                try {
                    const sel = window.getSelection();
                    const range = document.createRange();
                    range.selectNodeContents(inputEl);
                    sel.removeAllRanges();
                    sel.addRange(range);
                    document.execCommand('selectAll', false, null);
                    document.execCommand('delete', false, null);
                } catch (_) {}
                if (readInputText(inputEl).trim().length > 0) {
                    while (inputEl.firstChild) inputEl.removeChild(inputEl.firstChild);
                }
                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                const parentComp = inputEl.closest('rich-textarea, input-area-v2, form, [data-testid*="composer"]');
                if (parentComp && parentComp !== inputEl) {
                    parentComp.dispatchEvent(new Event('input', { bubbles: true }));
                    parentComp.dispatchEvent(new Event('change', { bubbles: true }));
                }
                await sleep(80);
            } catch (e) {
                console.warn('[Blogger AI Writer] Lỗi khi xóa nội dung ô nhập:', e);
            }
        }

        function detectInputTruncation(inputEl, expectedText, expectedMarker = '') {
            const expected = String(expectedText || '');
            const actual = readInputText(inputEl);
            const expectedLen = expected.trim().length;
            const actualLen = actual.trim().length;
            const expectedNonWs = expected.replace(/\s+/g, '').length;
            const actualNonWs = actual.replace(/\s+/g, '').length;
            const missingMarker = Boolean(expectedMarker && expected.includes(expectedMarker) && !actual.includes(expectedMarker));
            const ratioLoss = expectedNonWs >= 500 && actualNonWs < expectedNonWs * 0.92;
            const absLoss = expectedNonWs >= 500 && (expectedNonWs - actualNonWs) > 200;
            return {
                truncated: Boolean(missingMarker || ratioLoss || absLoss),
                missingMarker,
                expectedLen,
                actualLen,
                expectedNonWs,
                actualNonWs
            };
        }

        function getUploadErrorBanners() {
            const errRe = /failed\s+to\s+upload|unable\s+to\s+upload|cannot\s+upload|can['’]?t\s+upload|upload\s+failed|unsupported\s+file|file\s+type\s+(?:is\s+)?not\s+supported|file\s+(?:is\s+)?too\s+large|exceeds?\s+(?:the\s+)?(?:size|file|upload)\s+limit|reached\s+.*upload\s+limit|usage\s+limit|limit\s+for\s+file\s+uploads|không\s+thể\s+tải\s+(?:lên|tệp)|tệp\s+không\s+được\s+hỗ\s+trợ|định\s+dạng\s+không\s+hỗ\s+trợ|vượt\s+quá\s+(?:giới\s+hạn|dung\s+lượng)|đạt\s+giới\s+hạn\s+tải/i;
            const candidates = Array.from(document.querySelectorAll(
                '[role="alert"], [role="status"], .mat-mdc-snack-bar-label, mat-snack-bar-container, simple-snack-bar, .text-token-text-error, [class*="toast"], [class*="snackbar"], [class*="error-message"], [class*="text-red"]'
            ));
            const seen = new Set();
            const hits = [];
            for (const el of candidates) {
                if (!isVisible(el)) continue;
                const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!txt || txt.length > 400 || seen.has(txt)) continue;
                if (errRe.test(txt)) {
                    seen.add(txt);
                    hits.push(txt);
                }
            }
            return hits;
        }

        function hasComposerControlsOutsideInput(container, inputEl) {
            if (!container || container === inputEl || container === document.body || container === document.documentElement) return false;
            const isOutside = (el) => !inputEl || (el !== inputEl && !inputEl.contains(el));
            return Array.from(container.querySelectorAll('button, input[type="file"], [role="button"]')).some(isOutside);
        }

        function getComposerScope(inputEl) {
            if (!inputEl) return document.body;
            const parent = inputEl.parentElement;
            if (!parent) return document.body;

            // 1. Container chuẩn cấp composer (luôn bắt đầu từ parentElement để không tự khớp chính inputEl!)
            const strictSelectors = (currentPlatform === 'gemini')
                ? 'input-container, input-area-v2, .input-area-container, form'
                : 'fieldset, form, input-container, input-area-v2, .input-area-container, #m365-chat-input-shared-container';
            const strictScope = parent.closest(strictSelectors);
            if (strictScope && hasComposerControlsOutsideInput(strictScope, inputEl)) {
                return strictScope;
            }

            // 2. Container mềm (phải chứa nút công cụ ngoài inputEl, tránh wrapper hẹp chỉ bọc ô chữ trên Claude)
            const softScope = parent.closest(
                '[data-testid*="composer"], [data-testid*="chat-input-grid"], [data-testid*="input-area"], [class*="composer"], [class*="query-bar"]'
            );
            if (softScope && hasComposerControlsOutsideInput(softScope, inputEl)) {
                return softScope;
            }

            // 3. Leo dần lên tổ tiên (tối đa 7 bậc, dừng trước main/body) để tìm đúng thẻ composer chứa cả toolbar & dải tệp đính kèm
            let cur = parent;
            let bestWithControls = null;
            for (let depth = 0; depth < 7 && cur && cur !== document.body && cur !== document.documentElement; depth++) {
                const tag = (cur.tagName || '').toUpperCase();
                if (tag === 'MAIN' || cur.getAttribute('role') === 'main') break;
                if (hasComposerControlsOutsideInput(cur, inputEl)) {
                    bestWithControls = cur;
                    const btnCount = Array.from(cur.querySelectorAll('button')).filter((b) => b !== inputEl && !inputEl.contains(b)).length;
                    if (cur.querySelector('input[type="file"]') || btnCount >= 2) {
                        return cur;
                    }
                }
                cur = cur.parentElement;
            }
            return bestWithControls || strictScope || softScope || parent;
        }

        function isAttachmentNodePresent(el) {
            if (!el || !el.isConnected) return false;
            const st = window.getComputedStyle(el);
            if (!st || st.display === 'none' || st.visibility === 'hidden') return false;
            return true;
        }

        function getAttachmentSnapshot(scope, inputEl, fileNames) {
            if (!scope) return { removeBtns: 0, previewImgs: 0, progressEls: 0, fileNameHits: 0 };
            const isOutsideInput = (el) => !inputEl || (el !== inputEl && !inputEl.contains(el));

            // Cho phép bắt cả nút Remove đang opacity:0 (chờ hover trên Claude/ChatGPT) nhưng vẫn loại display:none
            const removeBtns = Array.from(scope.querySelectorAll(
                'button[aria-label*="Remove" i], button[aria-label*="Delete" i], button[aria-label*="Cancel" i], button[aria-label*="Close" i], button[aria-label*="Xóa" i], button[aria-label*="Gỡ" i], button[aria-label*="Hủy" i], button[aria-label*="Bỏ" i], [data-testid*="remove"], [data-testid*="attachment"], [data-testid*="file-thumbnail"], [data-testid*="file-tile"], [data-testid*="file-preview"], [data-testid*="file-chip"], [data-testid*="uploaded-file"], [data-testid*="pasted-content"], [data-test-id*="file-preview"], [data-test-id*="attachment"], uploader-file-preview, file-preview, [class*="file-preview"], [class*="attachment-card"], [class*="file-chip"], [class*="file-card"], mat-chip, mat-chip-row'
            )).filter((el) => isOutsideInput(el) && isAttachmentNodePresent(el)).length;

            const previewImgs = Array.from(scope.querySelectorAll(
                'img[src^="blob:"], img[src^="data:"], img[src*="oaiusercontent.com"], img[src*="googleusercontent.com"], img[alt*="Uploaded" i], img[alt*="attachment" i], [style*="blob:"], [style*="oaiusercontent.com"]'
            )).filter(isOutsideInput).length;

            const progressEls = Array.from(scope.querySelectorAll(
                '[role="progressbar"], [aria-busy="true"], [data-testid*="upload-progress"], [data-testid*="upload"], .animate-spin, mat-progress-spinner, mat-progress-bar, .mat-mdc-progress-spinner, .mat-mdc-progress-bar, [class*="upload-progress"], [class*="uploading"]'
            )).filter((el) => isOutsideInput(el) && isVisible(el)).length;

            let scopeText = '';
            try {
                const clone = scope.cloneNode(true);
                if (inputEl) {
                    clone.querySelectorAll('#prompt-textarea, div.ql-editor, [data-lexical-editor="true"], [contenteditable="true"], textarea').forEach((n) => n.remove());
                }
                scopeText = (clone.textContent || '').toLowerCase();
            } catch (_) {}

            let fileNameHits = 0;
            for (const rawName of fileNames) {
                const lower = String(rawName || '').trim().toLowerCase();
                if (!lower) continue;
                const dotIdx = lower.lastIndexOf('.');
                const stem = dotIdx > 2 ? lower.slice(0, dotIdx) : lower;
                const shortStem = stem.length > 14 ? stem.slice(0, 14) : stem;
                if (
                    scopeText.includes(lower) ||
                    (stem.length >= 3 && scopeText.includes(stem)) ||
                    (shortStem.length >= 6 && scopeText.includes(shortStem))
                ) {
                    fileNameHits++;
                }
            }
            return { removeBtns, previewImgs, progressEls, fileNameHits };
        }

        function isAttachmentDetected(beforeSnap, afterSnap) {
            return (
                afterSnap.removeBtns > beforeSnap.removeBtns ||
                afterSnap.previewImgs > beforeSnap.previewImgs ||
                afterSnap.progressEls > beforeSnap.progressEls ||
                afterSnap.fileNameHits > beforeSnap.fileNameHits
            );
        }

        function hasPendingUploadInComposer(inputEl) {
            const scope = getComposerScope(inputEl);
            if (!scope || scope === document.body) return false;
            const isOutsideInput = (el) => !inputEl || (el !== inputEl && !inputEl.contains(el));
            const spinners = Array.from(scope.querySelectorAll(
                '[role="progressbar"], [aria-busy="true"], [data-testid*="upload-progress"], .animate-spin, mat-progress-spinner, mat-progress-bar, .mat-mdc-progress-spinner, .mat-mdc-progress-bar, [class*="upload-progress"], [class*="uploading"]'
            )).filter((el) => isOutsideInput(el) && isVisible(el));
            return spinners.length > 0;
        }

        function dispatchDropSequence(targetEl, files) {
            if (!targetEl) return false;
            const dt = buildFileTransfer(files);
            const evInit = { dataTransfer: dt, bubbles: true, cancelable: true };
            targetEl.dispatchEvent(new DragEvent('dragenter', evInit));
            targetEl.dispatchEvent(new DragEvent('dragover', evInit));
            targetEl.dispatchEvent(new DragEvent('drop', evInit));
            return true;
        }

        function collectDeepFileInputs(root) {
            const found = [];
            if (!root) return found;
            const visited = new Set();
            const walk = (node) => {
                if (!node || visited.has(node)) return;
                visited.add(node);
                if (node.querySelectorAll) {
                    try {
                        node.querySelectorAll('input[type="file"]').forEach((inp) => found.push(inp));
                        const all = node.querySelectorAll('*');
                        for (let i = 0; i < all.length; i++) {
                            if (all[i].shadowRoot) walk(all[i].shadowRoot);
                        }
                    } catch (_) {}
                }
            };
            walk(root);
            return found;
        }

        async function attachFilesToWebAI(attachments, inputEl) {
            if (!Array.isArray(attachments) || !attachments.length) return;
            const profile = getWebAiPromptProfile(currentPlatform);
            const rawNames = attachments.map((a) => (a && a.name) || 'attachment').filter(Boolean);
            if (!profile.supportsFileAttach) {
                throw new Error(`Nền tảng ${currentPlatform} không hỗ trợ đính kèm tệp trực tiếp vào khung chat (${rawNames.join(', ')}). Vui lòng rút gọn nội dung hoặc chuyển sang nền tảng hỗ trợ tệp (Gemini, ChatGPT, Claude, DeepSeek...).`);
            }

            setBadge(`Đang đính kèm ${attachments.length} file...`, '#3b82f6');

            const files = [];
            const fileNames = [];
            for (const att of attachments) {
                if (!att || !att.dataUrl) continue;
                try {
                    const f = dataUrlToFile(att);
                    files.push(f);
                    fileNames.push(f.name || att.name || '');
                } catch (err) {
                    console.warn('[Blogger AI Writer] Lỗi giải mã file đính kèm:', err);
                }
            }
            if (!files.length) {
                throw new Error('Không thể giải mã dữ liệu tệp đính kèm để gửi sang ' + currentPlatform + '.');
            }

            const initialUploadErrors = new Set(getUploadErrorBanners());
            const checkUploadErrorBanner = () => {
                const currentErrs = getUploadErrorBanners();
                for (const msg of currentErrs) {
                    if (!initialUploadErrors.has(msg)) {
                        throw new Error(`Không thể đính kèm tệp (${fileNames.join(', ')}) lên ${currentPlatform}: ${msg}`);
                    }
                }
            };

            const scope = getComposerScope(inputEl);
            const beforeSnap = getAttachmentSnapshot(scope, inputEl, fileNames);
            const waitDetected = async (timeoutMs) => {
                const deadline = Date.now() + timeoutMs;
                while (Date.now() < deadline) {
                    checkUploadErrorBanner();
                    if (isAttachmentDetected(beforeSnap, getAttachmentSnapshot(scope, inputEl, fileNames))) {
                        return true;
                    }
                    await sleep(120);
                }
                checkUploadErrorBanner();
                return isAttachmentDetected(beforeSnap, getAttachmentSnapshot(scope, inputEl, fileNames));
            };

            const hasNonImage = attachments.some((a) => !String(a.mime || '').startsWith('image/'));
            const isImageOnlyInput = (inp) => {
                const acc = (inp.getAttribute('accept') || '').trim().toLowerCase();
                return Boolean(acc) && acc.split(',').every((part) => part.trim().startsWith('image/'));
            };
            const collectFileInputs = () => {
                const scopeInputs = scope && scope !== document.body
                    ? collectDeepFileInputs(scope)
                    : [];
                const docInputs = collectDeepFileInputs(document);
                const merged = Array.from(new Set([...scopeInputs, ...docInputs]));
                return merged
                    .filter((inp) => !(hasNonImage && isImageOnlyInput(inp)))
                    .sort((a, b) => {
                        const aInScope = scope && scope.contains(a) ? 1 : 0;
                        const bInScope = scope && scope.contains(b) ? 1 : 0;
                        if (bInScope !== aInScope) return bInScope - aInScope;
                        return Number(b.hasAttribute('multiple')) - Number(a.hasAttribute('multiple'));
                    });
            };

            const tryFileInputs = async () => {
                const orderedInputs = collectFileInputs();
                const fallbackSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files')?.set;
                for (const fInput of orderedInputs) {
                    try {
                        try { fInput.value = ''; } catch (_) {}
                        const winProto = (fInput.ownerDocument && fInput.ownerDocument.defaultView && fInput.ownerDocument.defaultView.HTMLInputElement)
                            ? fInput.ownerDocument.defaultView.HTMLInputElement.prototype
                            : HTMLInputElement.prototype;
                        const setter = Object.getOwnPropertyDescriptor(winProto, 'files')?.set || fallbackSetter;
                        const dt = buildFileTransfer(files);
                        if (setter) setter.call(fInput, dt.files);
                        else fInput.files = dt.files;
                        fInput.dispatchEvent(new Event('input', { bubbles: true }));
                        fInput.dispatchEvent(new Event('change', { bubbles: true }));
                        if (await waitDetected(1200)) return true;
                    } catch (err) {
                        if (err && /Không thể đính kèm tệp/.test(err.message || '')) throw err;
                    }
                }
                return false;
            };

            const tryPaste = async () => {
                if (!inputEl) return false;
                try {
                    inputEl.focus();
                    const dt = buildFileTransfer(files);
                    inputEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
                    if (await waitDetected(1200)) return true;
                } catch (err) {
                    if (err && /Không thể đính kèm tệp/.test(err.message || '')) throw err;
                }
                return false;
            };

            const tryDrop = async (target) => {
                if (!target) return false;
                try {
                    dispatchDropSequence(target, files);
                    if (await waitDetected(1300)) return true;
                } catch (err) {
                    if (err && /Không thể đính kèm tệp/.test(err.message || '')) throw err;
                }
                return false;
            };

            const dropTargets = [];
            const pushTarget = (el) => {
                if (el && !dropTargets.includes(el)) dropTargets.push(el);
            };
            pushTarget(scope);
            if (inputEl && inputEl !== scope) pushTarget(inputEl);
            const mainEl = document.querySelector('input-area-v2, main, [role="main"]');
            if (mainEl && mainEl !== scope && mainEl !== inputEl) pushTarget(mainEl);

            let attached = false;
            const order = Array.isArray(profile.attachOrder) && profile.attachOrder.length
                ? profile.attachOrder
                : ['fileInput', 'drop', 'paste'];

            for (const method of order) {
                if (attached) break;
                if (method === 'drop') {
                    for (const target of dropTargets) {
                        attached = await tryDrop(target);
                        if (attached) break;
                    }
                } else if (method === 'fileInput') {
                    attached = await tryFileInputs();
                } else if (method === 'paste') {
                    attached = await tryPaste();
                }
            }

            if (!attached) {
                throw new Error(`Không thể đính kèm tệp (${fileNames.join(', ')}) lên ${currentPlatform}. Nền tảng có thể không hỗ trợ loại tệp này, đã hết giới hạn tải tệp hoặc chưa đăng nhập — vui lòng kiểm tra lại tab ${currentPlatform} rồi thử lại.`);
            }

            // Chờ tệp bắt đầu tải & hoàn tất vòng xoay upload trong composer (tối đa 25s)
            setBadge(`Đang tải ${files.length} file lên ${currentPlatform}...`, '#3b82f6');
            await sleep(700);
            const uploadDeadline = Date.now() + 25000;
            let clearStreak = 0;
            while (Date.now() < uploadDeadline) {
                if (cancelledTask) throw new Error('Người dùng đã hủy tác vụ.');
                checkUploadErrorBanner();
                if (!hasPendingUploadInComposer(inputEl)) {
                    clearStreak++;
                    if (clearStreak >= 3) break;
                } else {
                    clearStreak = 0;
                }
                await sleep(250);
            }
            checkUploadErrorBanner();
            if (hasPendingUploadInComposer(inputEl)) {
                throw new Error(`Tệp đính kèm (${fileNames.join(', ')}) chưa tải xong trên ${currentPlatform} sau 25 giây. Vui lòng kiểm tra lại tab ${currentPlatform} rồi thử lại.`);
            }
            await sleep(attachments.length > 1 ? 800 : 400);
        }

        function getChatGptErrorBanners() {
            if (currentPlatform !== 'chatgpt') return [];
            const errRe = /message\s+you\s+submitted\s+was\s+too\s+long|something\s+went\s+wrong|network\s+error|you['’]?ve\s+reached|usage\s+limit|too\s+many\s+requests|unable\s+to\s+load|failed\s+to\s+upload/i;
            const candidates = Array.from(document.querySelectorAll(
                '[role="alert"], .text-token-text-error, [class*="text-red"], [class*="border-red"]'
            ));
            const seen = new Set();
            const hits = [];
            for (const el of candidates) {
                if (!isVisible(el)) continue;
                const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!txt || txt.length > 400 || seen.has(txt)) continue;
                if (errRe.test(txt)) {
                    seen.add(txt);
                    hits.push(txt);
                }
            }
            return hits;
        }

        async function runPromptOnWebAI(promptText, taskId, attachments = []) {
            const adapter = Adapters[currentPlatform];
            if (!adapter) throw new Error('Không hỗ trợ nền tảng ' + currentPlatform);

            let inputEl = adapter.getInput();
            if (!inputEl) {
                for (let retry = 0; retry < 10 && !inputEl; retry++) {
                    await sleep(150);
                    inputEl = adapter.getInput();
                }
            }
            if (!inputEl) throw new Error('Không tìm thấy ô nhập câu lệnh trên trang ' + currentPlatform);

            const profile = getWebAiPromptProfile(currentPlatform);
            const effectiveAttachments = Array.isArray(attachments) ? attachments.slice() : [];
            const doneMarker = `[BLOG_DONE_${taskId}]`;
            const markerHint = `\n\n(Lưu ý hệ thống: Khi hoàn tất toàn bộ nội dung, hãy kết thúc bằng dòng cuối cùng chính xác là: ${doneMarker})`;
            let finalPrompt = promptText + markerHint;
            let autoAttachedPromptMd = false;

            const buildPromptMdAttachment = () => ({
                name: 'blogger_prompt_context.md',
                mime: 'text/markdown',
                dataUrl: encodeUtf8ToDataUrl(promptText, 'text/markdown')
            });
            const buildShortPromptWithMd = () =>
                `Hãy đọc toàn bộ yêu cầu, cấu trúc định dạng đầu ra và tài liệu tham chiếu trong tệp đính kèm \`blogger_prompt_context.md\` rồi thực hiện đầy đủ, chính xác tất cả chỉ dẫn trong đó.${markerHint}`;

            if (profile.supportsFileAttach && promptText.length > profile.maxInlinePromptChars) {
                console.log(`[Blogger AI Writer] Prompt dài ${promptText.length} ký tự (> ${profile.maxInlinePromptChars}) trên ${currentPlatform} -> tự động đóng gói thành blogger_prompt_context.md`);
                effectiveAttachments.push(buildPromptMdAttachment());
                finalPrompt = buildShortPromptWithMd();
                autoAttachedPromptMd = true;
            }

            if (effectiveAttachments.length) {
                await attachFilesToWebAI(effectiveAttachments, inputEl);
            }

            const initialEls = adapter.getMessageEls();
            const initialCount = initialEls.length;
            const initialLast = initialCount > 0 ? (initialEls[initialCount - 1].innerText || '').trim() : '';

            const scopeBeforeInput = getComposerScope(inputEl);
            const snapBeforeInput = getAttachmentSnapshot(scopeBeforeInput, inputEl, []);

            setBadge('Đang gửi prompt...', '#3b82f6');
            await injectPromptToInput(inputEl, finalPrompt);
            await sleep(250);

            // Truncation Guard: phát hiện ô nhập bị Web AI tự cắt ngắn ký tự
            if (!autoAttachedPromptMd) {
                const truncInfo = detectInputTruncation(inputEl, finalPrompt, doneMarker);
                if (truncInfo.truncated) {
                    const snapAfterInput = getAttachmentSnapshot(scopeBeforeInput, inputEl, []);
                    const autoConvertedToPastedChip = Boolean(
                        isAttachmentDetected(snapBeforeInput, snapAfterInput) &&
                        truncInfo.actualLen < 50
                    );
                    if (autoConvertedToPastedChip) {
                        console.log(`[Blogger AI Writer] ${currentPlatform} tự chuyển nội dung paste dài thành thẻ đính kèm -> bổ sung chỉ dẫn kết thúc.`);
                        await injectPromptToInput(inputEl, `Hãy đọc toàn bộ nội dung vừa dán đính kèm ở trên và thực hiện đầy đủ, chính xác mọi yêu cầu trong đó.${markerHint}`);
                        await sleep(150);
                    } else {
                        console.warn(`[Blogger AI Writer] Truncation Guard: ô nhập ${currentPlatform} bị cắt ngắn (${truncInfo.actualLen}/${truncInfo.expectedLen} ký tự, missingMarker=${truncInfo.missingMarker}).`);
                        await clearInputValue(inputEl);
                        if (!profile.supportsFileAttach) {
                            throw new Error(
                                `Ô nhập của ${currentPlatform} đã cắt ngắn câu lệnh (chỉ nhận ${truncInfo.actualLen.toLocaleString()}/${truncInfo.expectedLen.toLocaleString()} ký tự) và nền tảng này không hỗ trợ đính kèm tệp .md. Vui lòng rút gọn nội dung hoặc chuyển sang nền tảng hỗ trợ tệp (Gemini, ChatGPT, Claude, DeepSeek...).`
                            );
                        }
                        const mdAtt = buildPromptMdAttachment();
                        effectiveAttachments.push(mdAtt);
                        await attachFilesToWebAI([mdAtt], inputEl);
                        finalPrompt = buildShortPromptWithMd();
                        autoAttachedPromptMd = true;
                        await injectPromptToInput(inputEl, finalPrompt);
                        await sleep(200);
                    }
                }
            }

            const filledLen = readInputText(inputEl).trim().length;
            if (filledLen === 0) {
                const tagDesc = inputEl.tagName.toLowerCase() + (inputEl.className ? '.' + String(inputEl.className).trim().split(/\s+/)[0] : '');
                throw new Error(`Tìm thấy ô nhập (${tagDesc}) nhưng không điền được câu lệnh trên trang ${currentPlatform}.`);
            }

            const hasAttachments = effectiveAttachments.length > 0;
            let sendBtn = adapter.getSendButton();
            const maxBtnWaitLoops = hasAttachments ? 110 : 6;
            const btnWaitMs = hasAttachments ? 250 : 140;
            for (let w = 0; w < maxBtnWaitLoops; w++) {
                if (cancelledTask) throw new Error('Người dùng đã hủy tác vụ.');
                const uploadingNow = hasAttachments && hasPendingUploadInComposer(inputEl);
                if (sendBtn && isSendButtonEnabled(sendBtn) && !uploadingNow) break;
                await sleep(btnWaitMs);
                sendBtn = adapter.getSendButton();
            }
            if (hasAttachments && sendBtn && !isSendButtonEnabled(sendBtn)) {
                throw new Error(`Tệp đính kèm chưa tải xong trên ${currentPlatform} (nút Gửi vẫn bị khóa). Vui lòng kiểm tra tab ${currentPlatform} rồi thử lại.`);
            }
            const initialChatGptErrCount = getChatGptErrorBanners().length;
            clickSend(sendBtn, inputEl);

            // Meta AI có thể bật popup xác nhận "Bỏ câu lệnh?" / "Discard" khi ghi đè draft cũ
            if (currentPlatform === 'meta') {
                for (let d = 0; d < 3; d++) {
                    await sleep(300);
                    const dialog = document.querySelector("[role='dialog'], [aria-modal='true'], div[data-testid*='dialog'], div[data-testid*='modal']");
                    if (!dialog || !isVisible(dialog)) continue;
                    const discardBtn = Array.from(dialog.querySelectorAll("button, [role='button']")).find((b) => {
                        const t = (b.innerText || b.textContent || '').trim();
                        return t === 'Bỏ' || /^discard$/i.test(t);
                    });
                    if (discardBtn) {
                        discardBtn.click();
                        break;
                    }
                }
            } else {
                await sleep(850);
            }

            if (currentPlatform === 'chatgpt') {
                const earlyErrs = getChatGptErrorBanners();
                if (earlyErrs.length > initialChatGptErrCount) {
                    throw new Error('ChatGPT báo lỗi: ' + earlyErrs[earlyErrs.length - 1]);
                }
            }
            // Chỉ thử gửi lại nếu AI CHƯA bắt đầu sinh phản hồi và khung nhập vẫn còn nguyên prompt
            const alreadyStarted = adapter.isGenerating() ||
                adapter.getMessageEls().length > initialCount ||
                (() => {
                    const cur = extractLastResponse(adapter);
                    return Boolean(cur.text && cur.text !== initialLast && !cur.text.includes('Lưu ý hệ thống: Khi hoàn tất'));
                })();
            const afterSendText = (inputEl.value !== undefined ? inputEl.value : (inputEl.innerText || inputEl.textContent || '')).trim();
            if (!alreadyStarted && afterSendText.length > 20) {
                const retryBtn = adapter.getSendButton();
                if (!retryBtn || isSendButtonEnabled(retryBtn)) {
                    clickSend(retryBtn, inputEl);
                }
            }

            setBadge('AI đang viết bài...', '#f59e0b');
            const startTs = Date.now();
            const maxWaitMs = 240000; // 4 phút tối đa
            let sawNewContent = false;
            let lastTextSnapshot = '';
            let lastTextChangeTs = Date.now();

            let pendingResolve = null;
            let wakeDebounceTimer = null;
            const wakeCheck = () => {
                if (!pendingResolve) return;
                const fn = pendingResolve;
                pendingResolve = null;
                fn();
            };

            const observer = new MutationObserver(() => {
                if (!pendingResolve || wakeDebounceTimer) return;
                wakeDebounceTimer = setTimeout(() => {
                    wakeDebounceTimer = null;
                    wakeCheck();
                }, 120);
            });
            if (document.body) {
                observer.observe(document.body, {
                    childList: true,
                    subtree: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: ['data-testid', 'data-is-streaming', 'data-streaming-complete', 'data-streaming-state', 'class', 'disabled', 'aria-disabled']
                });
            }

            const waitNextCycle = (ms) => new Promise((resolve) => {
                let fallbackTimer = null;
                pendingResolve = () => {
                    if (fallbackTimer) {
                        clearTimeout(fallbackTimer);
                        fallbackTimer = null;
                    }
                    resolve();
                };
                fallbackTimer = setTimeout(wakeCheck, ms);
            });

            try {
                while (Date.now() - startTs < maxWaitMs) {
                    if (cancelledTask) throw new Error('Người dùng đã hủy tác vụ.');
                    if (currentPlatform === 'chatgpt') {
                        const liveErrs = getChatGptErrorBanners();
                        if (liveErrs.length > initialChatGptErrCount) {
                            throw new Error('ChatGPT báo lỗi: ' + liveErrs[liveErrs.length - 1]);
                        }
                    }

                    const els = adapter.getMessageEls();
                    const curCount = els.length;
                    const resp = extractLastResponse(adapter);

                    if (curCount > initialCount || (resp.text && resp.text !== initialLast && !resp.text.includes('Lưu ý hệ thống: Khi hoàn tất'))) {
                        sawNewContent = true;
                    }

                    if (sawNewContent) {
                        const generating = adapter.isGenerating();
                        const hasMarker = hasDoneMarkerInAssistant(adapter, taskId);

                        if (resp.text !== lastTextSnapshot) {
                            lastTextSnapshot = resp.text;
                            lastTextChangeTs = Date.now();
                        }
                        const stableMs = Date.now() - lastTextChangeTs;

                        // Điều kiện hoàn tất dựa theo thời gian thực (tránh bị Chrome kéo dài nhịp ở tab nền):
                        // 1) Có marker kết thúc và đã hết streaming -> trả về ngay lập tức
                        // 2) Có marker kết thúc và text giữ nguyên >= 2s
                        // 3) Hết streaming và text thực (>20 ký tự) giữ nguyên >= 1.2s
                        if ((hasMarker && (!generating || stableMs >= 2000)) ||
                            (!generating && resp.text.length > 20 && stableMs >= 1200)) {
                            const markerRegex = new RegExp(`\\s*(?:\\x60|\\*\\*)?\\[\\s*BLOG_DONE_${taskId}\\s*\\](?:\\x60|\\*\\*)?\\.?`, 'gi');
                            const cleanText = resp.text.replace(markerRegex, '').trim();
                            // Gỡ thẻ <span> rỗng thuộc tính (từ data-d-stream-run) để cắt sạch marker kể cả khi bị tách nhiều span
                            let cleanHtml = resp.html.replace(/<\/?span>/gi, '').replace(markerRegex, '').trim();
                            // Loại bỏ thẻ <p></p> rỗng cuối cùng sau khi cắt marker
                            cleanHtml = cleanHtml.replace(/<p>\s*<\/p>\s*$/i, '').trim();
                            return { text: cleanText, html: cleanHtml };
                        }
                    }

                    await waitNextCycle(750);
                }

                throw new Error('Quá thời gian chờ phản hồi từ ' + currentPlatform);
            } finally {
                observer.disconnect();
                if (wakeDebounceTimer) clearTimeout(wakeDebounceTimer);
                pendingResolve = null;
            }
        }

        GM_addValueChangeListener(TASK_KEY, async (name, oldVal, newVal) => {
            if (!newVal || !newVal.taskId) return;
            if (newVal.platform !== currentPlatform) return;
            if (newVal.taskId === lastProcessedTaskId) return;
            if (Date.now() - (newVal.timestamp || 0) > 45000) return;

            if (newVal.action === 'cancel' && activeTaskId === newVal.taskId) {
                cancelledTask = true;
                return;
            }

            lastProcessedTaskId = newVal.taskId;
            activeTaskId = newVal.taskId;
            cancelledTask = false;
            isBusy = true;
            sendHeartbeat();

            try {
                if (typeof window.focus === 'function') window.focus();
            } catch (_) {}

            try {
                const res = await runPromptOnWebAI(newVal.prompt, newVal.taskId, newVal.attachments || []);
                GM_setValue(RESULT_KEY, {
                    taskId: newVal.taskId,
                    platform: currentPlatform,
                    status: 'done',
                    text: res.text,
                    html: res.html,
                    timestamp: Date.now()
                });
                setBadge('Đã gửi bài về Blogger ✓', '#10b981');
            } catch (err) {
                GM_setValue(RESULT_KEY, {
                    taskId: newVal.taskId,
                    platform: currentPlatform,
                    status: 'error',
                    error: err && err.message ? err.message : String(err),
                    timestamp: Date.now()
                });
                setBadge('Lỗi: ' + (err.message || 'Thất bại'), '#ef4444');
            } finally {
                isBusy = false;
                activeTaskId = null;
                sendHeartbeat();
                setTimeout(() => {
                    if (!isBusy) setBadge(`Blogger AI Ready (${currentPlatform})`, '#10b981');
                }, 4000);
            }
        });

        return;
    }

    // =========================================================================
    // PHẦN 2: CHẾ ĐỘ CHẠY TRÊN BLOGGER.COM (SIDEBAR + CHÈN BÀI VÀO EDITOR)
    // =========================================================================
    const PRESET_GROUPS = [
        {
            group: 'Tùy chỉnh',
            items: {
                custom: {
                    label: 'Tự do (Hoàn toàn theo yêu cầu của bạn)',
                    persona: 'Bạn là người viết nội dung chuyên nghiệp, linh hoạt theo đúng yêu cầu của tác giả.',
                    guide: ''
                }
            }
        },
        {
            group: 'Website Công ty / Doanh nghiệp',
            items: {
                corp_news: {
                    label: 'Tin tức / Thông cáo & Ra mắt sản phẩm',
                    persona: 'Bạn là chuyên gia truyền thông doanh nghiệp am hiểu SEO & GEO/AEO, viết mạch lạc, chuẩn xác, đáng tin cậy cho khách hàng, đối tác và công cụ tìm kiếm AI.',
                    guide: 'Bỏ câu mở đầu sáo rỗng; nêu thẳng thông tin cốt lõi (Ai, Cái gì, Khi nào, Giá trị chính — nguyên tắc Answer-First) trong 2–3 câu đầu kèm tên thương hiệu/sản phẩm chuẩn (Entity). Chia H2 rõ ngữ nghĩa, liệt kê điểm nổi bật kèm lợi ích cụ thể bằng gạch đầu dòng, thêm bảng tóm tắt thông tin nhanh (table) nếu phù hợp, và kết bài bằng lời kêu gọi hành động (CTA) rõ ràng.'
                },
                corp_solution: {
                    label: 'Giới thiệu Giải pháp / Dịch vụ',
                    persona: 'Bạn là chuyên gia tư vấn giải pháp B2B/B2C am hiểu SEO & GEO/AEO, giỏi chuyển hóa tính năng thành lợi ích kinh doanh rõ ràng, dễ trích dẫn.',
                    guide: 'Bỏ mở bài vòng vo; mở đầu bằng 2–3 câu tóm tắt giải pháp này giải quyết bài toán gì cho ai (Answer-First) kèm tên dịch vụ/thực thể rõ ràng. Tổ chức H2 bám sát truy vấn khách hàng: Vấn đề thường gặp -> Giải pháp & lợi ích khác biệt (mở đầu mỗi mục bằng 1 câu kết luận độc lập) -> Bảng tóm tắt tính năng/giá trị hoặc so sánh nhanh (table) -> Ai nên sử dụng -> 2–3 câu Hỏi nhanh – Đáp gọn (FAQ) và CTA liên hệ/trải nghiệm.'
                },
                corp_casestudy: {
                    label: 'Case Study / Câu chuyện khách hàng',
                    persona: 'Bạn là chuyên gia biên tập hồ sơ năng lực và câu chuyện triển khai thực tế (E-E-A-T), tối ưu cấu trúc chuẩn SEO & GEO/AEO.',
                    guide: 'Mở đầu bằng phần Tóm tắt kết quả nổi bật (2–3 câu Answer-First nêu bối cảnh & thành quả chính; chỉ dùng số liệu từ tài liệu tham khảo, tuyệt đối không bịa số liệu). Chia H2 rõ ngữ nghĩa: Bối cảnh & Khó khăn ban đầu -> Phương án triển khai thực tế -> Kết quả đạt được (kèm bảng so sánh Trước / Sau bằng thẻ table) -> Bài học & đối tượng có thể áp dụng tương tự.'
                },
                corp_pr: {
                    label: 'Thông điệp Lãnh đạo / Sự kiện công ty',
                    persona: 'Bạn là biên tập viên truyền thông nội bộ và đối ngoại cấp điều hành, câu văn trang trọng, truyền cảm hứng nhưng vẫn mạch lạc, rõ thực thể cho tìm kiếm và AI.',
                    guide: 'Mở đầu trong 2–3 câu nêu rõ sự kiện/thông điệp trọng tâm cùng tên tổ chức, cột mốc và bối cảnh cụ thể (Entity rõ ràng). Chia H2 mạch lạc theo giá trị cốt lõi, sự ghi nhận và định hướng tương lai; làm nổi bật 1–2 phát ngôn/thông điệp trọng tâm bằng thẻ blockquote để dễ trích dẫn.'
                }
            }
        },
        {
            group: 'Blog Cá nhân / Chia sẻ & Cộng đồng',
            items: {
                personal_story: {
                    label: 'Tản văn / Câu chuyện & Trải nghiệm cá nhân',
                    persona: 'Bạn là một blogger cá nhân viết văn tự nhiên, chân thật, giàu trải nghiệm thực tế (E-E-A-T) và dễ đồng cảm.',
                    guide: 'Kể chuyện tự nhiên ở ngôi thứ nhất (mình/tôi), mở đầu bằng tình huống đời thường gợi đúng chủ đề (tránh mở bài sáo rỗng). Dùng H2 gần gũi nhưng vẫn rõ ý chính của từng chặng chuyện, trích nổi bật 1–2 câu chiêm nghiệm đắt giá bằng thẻ blockquote, kết lại bằng bài học đúc kết ngắn gọn có thể đứng độc lập và một câu hỏi gợi mở tương tác.'
                },
                personal_opinion: {
                    label: 'Góc nhìn / Quan điểm cá nhân',
                    persona: 'Bạn là người viết chuyên luận sắc sảo, tư duy phản biện rõ ràng, giàu trải nghiệm thực tế và cấu trúc lập luận chuẩn SEO & GEO/AEO.',
                    guide: 'Bỏ mở bài vòng vo; nêu thẳng luận điểm trung tâm (Thesis / Answer-First) ngay trong 2–3 câu đầu. Chia 2–3 mục H2 rõ ngữ nghĩa cho từng góc nhìn phản biện, đầu mỗi H2 có 1 câu khẳng định cốt lõi kèm ví dụ thực tế cụ thể; kết bài bằng khối đúc kết quan điểm ngắn gọn (blockquote hoặc gạch đầu dòng) để người đọc và AI dễ trích dẫn.'
                },
                personal_review: {
                    label: 'Review / Đánh giá (Sản phẩm, Sách, Công cụ)',
                    persona: 'Bạn là người đánh giá trải nghiệm thực tế công tâm, chi tiết, khách quan (E-E-A-T) và tối ưu cấu trúc chuẩn SEO & GEO/AEO.',
                    guide: 'Mở đầu bằng phần Đánh giá nhanh (Verdict 2–3 câu Answer-First: đáng chọn hay không, nổi bật nhất ở điểm nào) kèm đúng tên sản phẩm/sách/công cụ (Entity chuẩn). Tổ chức H2 bám sát ý định tìm kiếm: Ấn tượng & trải nghiệm thực tế -> Điểm mạnh nổi bật -> Điểm hạn chế cần lưu ý -> Bảng tóm tắt chấm điểm/so sánh (table) -> Phù hợp với ai & không phù hợp với ai -> 2 câu FAQ nhanh.'
                },
                personal_listicle: {
                    label: 'Tổng hợp Top / Mẹo hay & Kinh nghiệm',
                    persona: 'Bạn là người chia sẻ kiến thức thực tế am hiểu SEO & GEO/AEO, giỏi chắt lọc thông tin súc tích, dễ quét nhanh và dễ áp dụng.',
                    guide: 'Mở bài 2–3 câu nêu rõ danh sách này giúp giải quyết vấn đề gì (Answer-First), kèm danh sách hoặc bảng tóm tắt nhanh nếu phù hợp. Trình bày từng mục bằng H2/H3 đánh số chứa rõ tên công cụ/mẹo (Entity); ngay câu đầu mỗi mục nêu kết luận cốt lõi, tiếp theo là lý do ngắn gọn và ví dụ áp dụng ngay; kết bài bằng gợi ý chọn mục phù hợp nhất theo nhu cầu.'
                }
            }
        },
        {
            group: 'Chuyên môn / Hướng dẫn & SEO',
            items: {
                simple_explainer: {
                    label: 'Giải thích thực tế đơn giản, dễ hiểu',
                    persona: 'Bạn là chuyên gia truyền đạt kiến thức thực tế kiêm tối ưu nội dung cho tìm kiếm truyền thống và AI (SEO & GEO/AEO), giỏi biến khái niệm phức tạp thành ngôn ngữ đời thường dễ hiểu nhưng vẫn chuẩn xác, mạch lạc và dễ trích dẫn.',
                    guide: 'Bỏ hoàn toàn câu mở đầu sáo rỗng; trả lời thẳng bản chất vấn đề trong 2–3 câu đầu (40–60 từ, nguyên tắc Answer-First). Tổ chức bài bằng hệ thống H2/H3 rõ ngữ nghĩa, bám sát các câu hỏi thực tế người đọc hay tìm (ví dụ: Là gì? Hoạt động thế nào? Khi nào nên áp dụng?). Ngay dưới mỗi H2, viết 1 câu/đoạn kết luận ngắn có thể đứng độc lập để AI dễ trích dẫn, rồi mới giải thích bình dân bằng ví dụ thực tế và phép so sánh đời thường. Giữ đúng tên thuật ngữ/thực thể chuẩn kèm giải thích đơn giản ngay bên cạnh, tránh từ hàn lâm rườm rà. Lồng ghép 1 bảng tóm tắt hoặc so sánh trực quan (table), 1 khối "Nhớ nhanh & áp dụng ngay" (blockquote/danh sách ngắn) và kết bài bằng mục Hỏi nhanh – Đáp gọn (2–3 câu FAQ thực tế, mỗi câu trả lời súc tích 2–3 câu).'
                },
                howto_guide: {
                    label: 'Hướng dẫn thực hành từng bước (How-to)',
                    persona: 'Bạn là chuyên gia hướng dẫn sư phạm am hiểu SEO & GEO/AEO, trình bày trực quan, dễ làm theo cho cả người mới bắt đầu và dễ trích xuất theo từng bước.',
                    guide: 'Mở đầu 2–3 câu nêu rõ kết quả đạt được và yêu cầu cơ bản (Answer-First). Tổ chức H2/H3 rõ ràng: Điều kiện chuẩn bị -> Các bước thực hiện đánh số (H3: Bước 1, Bước 2...; đầu mỗi bước nêu hành động chính rồi giải thích ngắn) -> Lưu ý quan trọng (dùng thẻ blockquote) -> Lỗi thường gặp & cách khắc phục (ưu tiên trình bày dạng bảng table hoặc danh sách ngắn dễ tra cứu).'
                },
                seo_pillar: {
                    label: 'Bài phân tích chuyên sâu chuẩn SEO',
                    persona: 'Bạn là chuyên gia nội dung SEO tổng thể & GEO/AEO, viết bài có chiều sâu, giàu thực thể chuẩn xác, cấu trúc heading H2/H3 logic để giải quyết trọn vẹn ý định tìm kiếm và tối ưu trích dẫn AI.',
                    guide: 'Bỏ mở bài sáo rỗng; trả lời thẳng ý cốt lõi trong 2–3 câu đầu (40–60 từ, Answer-First). Xây dựng hệ thống H2/H3 mạch lạc bám sát ý định tìm kiếm từ cơ bản đến nâng cao; ngay dưới mỗi H2 viết 1 đoạn kết luận ngắn tự đứng độc lập rồi mới phân tích sâu kèm ví dụ/dẫn chứng thực tế. Giữ nhất quán thuật ngữ/thực thể chuẩn (Entity), lồng ghép bảng so sánh/tóm tắt (table), khối nhấn mạnh (blockquote) và kết bài bằng cụm Câu hỏi thường gặp (3–4 câu FAQ súc tích).'
                },
                faq_post: {
                    label: 'Hỏi & Đáp (FAQ) giải đáp thắc mắc',
                    persona: 'Bạn là chuyên gia tư vấn tối ưu AEO/GEO, giải đáp thắc mắc trực diện, chính xác, súc tích và dễ tra cứu cho cả người đọc lẫn công cụ AI.',
                    guide: 'Mở đầu 2–3 câu giới thiệu phạm vi chủ đề và thực thể chính được giải đáp. Nhóm các câu hỏi theo H2 nếu có nhiều khía cạnh; mỗi câu hỏi đặt trong H3 đúng cách người dùng thực tế hay tìm kiếm. Ngay câu đầu tiên dưới mỗi H3 phải trả lời trực tiếp, rõ ràng (Answer-First 1–2 câu tự đứng độc lập), sau đó mới bổ sung giải thích ngắn hoặc ví dụ thực tế; chèn bảng tóm tắt đối chiếu (table) nếu có nhiều tiêu chí/mốc cần so sánh.'
                }
            }
        }
    ];

    const PRESETS = {};
    for (const grp of PRESET_GROUPS) {
        Object.assign(PRESETS, grp.items);
    }
    const LEGACY_PRESET_MAP = {
        news: 'corp_news',
        guide: 'howto_guide',
        casestudy: 'corp_casestudy'
    };

    const TONES = {
        auto: { label: 'Mặc định theo kiểu bài', guide: '' },
        executive: { label: 'Trang trọng, tin cậy', guide: 'Giữ văn phong trang trọng, chuẩn mực, đáng tin cậy, tránh từ ngữ suồng sã.' },
        friendly: { label: 'Gần gũi, tự nhiên', guide: 'Giữ văn phong thân thiện, tự nhiên như đang trò chuyện cùng bạn đọc.' },
        storytelling: { label: 'Kể chuyện, cảm xúc', guide: 'Dùng lối viết kể chuyện sinh động, giàu hình ảnh và kết nối cảm xúc.' },
        persuasive: { label: 'Thuyết phục, định hướng hành động', guide: 'Nhấn mạnh lợi ích, giải quyết băn khoăn và dẫn dắt người đọc hành động.' },
        concise: { label: 'Ngắn gọn, súc tích', guide: 'Viết cô đọng, câu ngắn, đi thẳng vào ý chính, loại bỏ hoàn toàn câu chữ rườm rà.' }
    };

    const LANGUAGES = {
        vi: { label: 'Tiếng Việt', guide: 'Viết toàn bộ bài viết bằng tiếng Việt tự nhiên, chuẩn chính tả.' },
        en: { label: 'Tiếng Anh', guide: 'Write the entire blog post in clear, natural English.' },
        bilingual: { label: 'Song ngữ Việt – Anh', guide: 'Viết bài theo dạng song ngữ Việt – Anh rõ ràng theo từng mục hoặc đoạn.' }
    };

    function isBloggerEditPage() {
        const path = window.location.pathname.toLowerCase();
        return path.includes('/blog/post/edit/') || path.includes('/blog/page/edit/');
    }

    function getOnlinePlatforms() {
        const now = Date.now();
        const online = [];
        for (const p of PLATFORMS) {
            try {
                const hb = GM_getValue(HB_PREFIX + p.id, null);
                if (hb && hb.ts && (now - hb.ts) < HB_TTL_MS) {
                    online.push({ ...p, busy: Boolean(hb.busy) });
                }
            } catch (_) {}
        }
        return online;
    }

    // --- TƯƠNG TÁC VỚI TRÌNH SOẠN THẢO BLOGGER ---
    function setNativeInputValue(input, val) {
        if (!input) return false;
        input.focus();
        const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(input, val);
        else input.value = val;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }

    function findTitleInput() {
        const candidates = Array.from(document.querySelectorAll(
            'input[aria-label="Title"], input[aria-label="Tiêu đề"], input[placeholder="Title"], input[placeholder="Tiêu đề"], input[aria-label*="Title" i], input[aria-label*="Tiêu đề" i], textarea[aria-label="Title"], textarea[aria-label="Tiêu đề"], textarea[placeholder="Title"], textarea[placeholder="Tiêu đề"], textarea[aria-label*="Title" i], textarea[aria-label*="Tiêu đề" i]'
        )).filter((el) => !el.closest('#bwai-sidebar-host'));
        return candidates.find(isVisible) || candidates[0] || null;
    }

    function findLabelsInput() {
        const directSelectors = [
            'textarea[aria-label*="Labels" i]',
            'textarea[aria-label*="Nhãn" i]',
            'textarea[aria-label*="Separate labels" i]',
            'textarea[aria-label*="Phân tách" i]',
            'textarea[placeholder*="Separate labels" i]',
            'textarea[placeholder*="Phân tách" i]',
            'textarea[placeholder*="Labels" i]',
            'textarea[placeholder*="Nhãn" i]',
            'input[aria-label*="Labels" i]',
            'input[aria-label*="Nhãn" i]',
            'input[aria-label*="Separate labels" i]',
            'input[aria-label*="Phân tách" i]',
            'input[placeholder*="Separate labels" i]',
            'input[placeholder*="Phân tách" i]',
            'input[placeholder*="Labels" i]',
            'input[placeholder*="Nhãn" i]',
            '[aria-label*="Labels" i][contenteditable="true"]',
            '[aria-label*="Nhãn" i][contenteditable="true"]'
        ].join(', ');

        const candidates = Array.from(document.querySelectorAll(directSelectors))
            .filter((el) => !el.closest('#bwai-sidebar-host'));
        const vis = candidates.find(isVisible);
        if (vis) return vis;

        // Fallback: tìm input/textarea nằm trong section bên phải có tiêu đề "Nhãn" hoặc "Labels"
        const fieldContainers = Array.from(document.querySelectorAll('aside, [role="complementary"], [role="region"], div'))
            .filter((box) => !box.closest('#bwai-sidebar-host') && isVisible(box));
        for (const box of fieldContainers) {
            const rect = box.getBoundingClientRect();
            if (rect.width > 420 || rect.height > 260 || rect.left < window.innerWidth * 0.45) continue;
            const headTxt = (box.textContent || '').replace(/\s+/g, ' ').trim();
            if (/^(?:nhãn|labels)\b/i.test(headTxt)) {
                const inner = box.querySelector('textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])');
                if (inner && isVisible(inner)) return inner;
            }
        }
        return null;
    }

    function findSearchDescriptionInput() {
        const directSelectors = [
            'textarea[aria-label*="Search Description" i]',
            'textarea[aria-label*="Enter search description" i]',
            'textarea[aria-label*="Mô tả tìm kiếm" i]',
            'textarea[aria-label*="Nhập mô tả" i]',
            'textarea[placeholder*="Enter search description" i]',
            'textarea[placeholder*="Nhập mô tả tìm kiếm" i]',
            'textarea[placeholder*="search description" i]',
            'textarea[placeholder*="mô tả tìm kiếm" i]',
            'input[aria-label*="Search Description" i]',
            'input[aria-label*="Enter search description" i]',
            'input[aria-label*="Mô tả tìm kiếm" i]',
            'input[placeholder*="Enter search description" i]',
            'input[placeholder*="search description" i]',
            '[aria-label*="Search Description" i][contenteditable="true"]',
            '[aria-label*="Mô tả tìm kiếm" i][contenteditable="true"]'
        ].join(', ');

        const candidates = Array.from(document.querySelectorAll(directSelectors))
            .filter((el) => !el.closest('#bwai-sidebar-host'));
        const vis = candidates.find(isVisible);
        if (vis) return vis;

        // Fallback: tìm textarea/input nằm trong mục bên phải có tiêu đề "Search Description" / "Mô tả tìm kiếm" hoặc bộ đếm / 150
        const fieldContainers = Array.from(document.querySelectorAll('aside, [role="complementary"], [role="region"], div'))
            .filter((box) => !box.closest('#bwai-sidebar-host') && isVisible(box));
        for (const box of fieldContainers) {
            const rect = box.getBoundingClientRect();
            if (rect.width > 420 || rect.height > 280 || rect.left < window.innerWidth * 0.45) continue;
            const headTxt = (box.textContent || '').replace(/\s+/g, ' ').trim();
            if (/^(?:search\s*description|mô\s*tả\s*tìm\s*kiếm)\b/i.test(headTxt) ||
                (/(?:search\s*description|mô\s*tả\s*tìm\s*kiếm)/i.test(headTxt) && /\d+\s*\/\s*150\b/.test(headTxt))) {
                const inner = box.querySelector('textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])');
                if (inner && isVisible(inner)) return inner;
            }
        }
        return null;
    }

    async function waitForSettingInput(findFn, timeoutMs = 1400, minAttempts = 6) {
        const deadline = Date.now() + timeoutMs;
        let attempts = 0;
        while (Date.now() < deadline || attempts < minAttempts) {
            const el = findFn();
            if (el) return el;
            attempts++;
            await sleep(90);
        }
        return findFn();
    }

    async function ensurePostSettingInput(findFn, sectionRe, exactLabelRe) {
        let el = findFn();
        if (el) return el;

        // 1. Nếu thanh "Post settings" / "Cài đặt bài đăng" đang đóng, thử bấm mở
        const settingsToggle = Array.from(document.querySelectorAll('button[aria-label], [role="button"][aria-label]'))
            .filter((node) => !node.closest('#bwai-sidebar-host') && isVisible(node))
            .find((node) => {
                const al = (node.getAttribute('aria-label') || '').toLowerCase();
                return (/post settings|cài đặt bài đăng|cài đặt/.test(al)) && node.getAttribute('aria-expanded') === 'false';
            });
        if (settingsToggle) {
            triggerEditorClick(settingsToggle);
            el = await waitForSettingInput(findFn, 1200, 5);
            if (el) return el;
        }

        const clickedBtns = new Set();

        // 2. Tìm nút accordion bên phải (không neo ^ vì Material Icon thường nằm trước chữ, vd: "expand_more Search Description")
        const accordionBtns = Array.from(document.querySelectorAll('button, [role="button"], [aria-expanded], [tabindex="0"], summary'))
            .filter((node) => !node.closest('#bwai-sidebar-host') && !node.matches('input, textarea, [contenteditable="true"]') && isVisible(node))
            .sort((a, b) => Number(b.getAttribute('aria-expanded') === 'false') - Number(a.getAttribute('aria-expanded') === 'false'));

        for (const btn of accordionBtns) {
            if (clickedBtns.has(btn)) continue;
            const rect = btn.getBoundingClientRect();
            if (rect.left < window.innerWidth * 0.45 || rect.height > 140) continue;
            const ownMeta = [
                btn.getAttribute('aria-label'),
                btn.getAttribute('title'),
                btn.textContent
            ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
            if (!ownMeta || ownMeta.length > 180) continue;
            if (sectionRe.test(ownMeta)) {
                const expanded = btn.getAttribute('aria-expanded');
                if (expanded === 'true') continue;
                clickedBtns.add(btn);
                try { btn.scrollIntoView({ block: 'nearest' }); } catch (_) {}
                triggerEditorClick(btn);
                el = await waitForSettingInput(findFn, 1400, 6);
                if (el) return el;
            }
        }

        // 3. Fallback: tìm đúng node chữ tiêu đề (vd "Search Description" / "Mô tả tìm kiếm") ở cột phải rồi bấm mở mục chứa nó
        if (exactLabelRe) {
            const labelNodes = Array.from(document.querySelectorAll('span, div, h2, h3, h4, label, p'))
                .filter((node) => !node.closest('#bwai-sidebar-host') && isVisible(node));
            for (const lbl of labelNodes) {
                if (lbl.children && lbl.children.length > 2) continue;
                const rect = lbl.getBoundingClientRect();
                if (rect.left < window.innerWidth * 0.45 || rect.height > 64) continue;
                const txt = (lbl.textContent || '').replace(/\s+/g, ' ').trim();
                if (!exactLabelRe.test(txt)) continue;

                const clickTargets = [
                    lbl.closest('[aria-expanded], [role="button"], button, [jsaction], [tabindex]'),
                    lbl
                ].filter(Boolean);

                for (const target of clickTargets) {
                    if (clickedBtns.has(target)) continue;
                    if (target.getAttribute('aria-expanded') === 'true') continue;
                    clickedBtns.add(target);
                    try { target.scrollIntoView({ block: 'nearest' }); } catch (_) {}
                    triggerEditorClick(target);
                    el = await waitForSettingInput(findFn, 1400, 6);
                    if (el) return el;
                }
            }
        }

        return findFn();
    }

    function clampSearchDescription(rawDesc, maxLen = 150) {
        const clean = String(rawDesc || '').replace(/\s+/g, ' ').trim();
        if (!clean || clean.length <= maxLen) return clean;
        const cut = clean.slice(0, maxLen);
        const lastSpace = cut.lastIndexOf(' ');
        const trimmed = (lastSpace > Math.floor(maxLen * 0.6) ? cut.slice(0, lastSpace) : cut).trim();
        return trimmed.replace(/[,;:\-]+$/, '').trim();
    }

    async function setBloggerLabels(rawLabels) {
        const cleaned = String(rawLabels || '')
            .split(/[,\n;|]+/)
            .map((s) => s.trim().replace(/^["'#]+|["'.]+$/g, '').trim())
            .filter(Boolean);
        const uniqueLabels = Array.from(new Set(cleaned));
        if (!uniqueLabels.length) return { ok: false };

        const labelText = uniqueLabels.join(', ');
        const lblEl = await ensurePostSettingInput(
            findLabelsInput,
            /\b(?:nhãn|labels)\b/i,
            /^(?:nhãn|labels)$/i
        );
        if (!lblEl) return { ok: false, labelText };

        if (lblEl.isContentEditable) {
            lblEl.focus();
            lblEl.textContent = labelText;
            lblEl.dispatchEvent(new Event('input', { bubbles: true }));
            lblEl.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            setNativeInputValue(lblEl, labelText);
        }

        try {
            lblEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            lblEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            lblEl.dispatchEvent(new Event('change', { bubbles: true }));
            lblEl.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
            lblEl.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        } catch (_) {}
        await sleep(80);
        return { ok: true, labelText };
    }

    async function setBloggerSearchDescription(rawDesc) {
        const description = clampSearchDescription(rawDesc, 150);
        if (!description) return { ok: false };

        const descEl = await ensurePostSettingInput(
            findSearchDescriptionInput,
            /\b(?:search\s*description|mô\s*tả\s*tìm\s*kiếm)\b/i,
            /^(?:search\s*description|mô\s*tả\s*tìm\s*kiếm)$/i
        );
        if (!descEl) return { ok: false, description };

        if (descEl.isContentEditable) {
            descEl.focus();
            descEl.textContent = description;
            descEl.dispatchEvent(new Event('input', { bubbles: true }));
            descEl.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            setNativeInputValue(descEl, description);
            try {
                descEl.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: description }));
            } catch (_) {}
        }

        try {
            descEl.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
            descEl.dispatchEvent(new Event('change', { bubbles: true }));
            descEl.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
            descEl.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        } catch (_) {}
        await sleep(80);
        return { ok: true, description };
    }

    function getCurrentBloggerTitle() {
        const titleEl = findTitleInput();
        if (!titleEl) return '';
        if (titleEl.isContentEditable) {
            return (titleEl.textContent || '').replace(/\s+/g, ' ').trim();
        }
        return String(titleEl.value || '').replace(/\s+/g, ' ').trim();
    }

    function slugifyTitleForBlogger(rawTitle, maxLen = 100) {
        const clean = String(rawTitle || '')
            .replace(/[đĐ]/g, 'd')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .replace(/-{2,}/g, '-');
        if (!clean || clean.length <= maxLen) return clean;
        const cut = clean.slice(0, maxLen);
        if (clean.charAt(maxLen) === '-') {
            return cut.replace(/-+$/, '');
        }
        const lastDash = cut.lastIndexOf('-');
        return (lastDash > 0 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
    }

    function isEditableSettingControl(el) {
        if (!el || !isVisible(el)) return false;
        if (el.disabled || el.readOnly) return false;
        if (el.getAttribute('aria-disabled') === 'true') return false;
        return true;
    }

    function findCustomPermalinkInput() {
        const directSelectors = [
            'input[aria-label*="Custom Permalink" i]',
            'input[aria-label*="Custom permalink" i]',
            'input[aria-label*="Liên kết cố định tùy chỉnh" i]',
            'input[aria-label*="Liên kết tùy chỉnh" i]',
            'input[placeholder*="Custom Permalink" i]',
            'input[placeholder*="Liên kết cố định tùy chỉnh" i]',
            'input[aria-label*="Permalink" i]',
            'input[aria-label*="Liên kết cố định" i]',
            'input[placeholder*="Permalink" i]',
            'input[placeholder*="Liên kết cố định" i]',
            'textarea[aria-label*="Custom Permalink" i]',
            'textarea[aria-label*="Liên kết cố định tùy chỉnh" i]'
        ].join(', ');

        const excludeRe = /enclosure|mime|location|vị\s*trí|search\s*description|mô\s*tả\s*tìm\s*kiếm|nhãn|labels|title|tiêu\s*đề/i;
        const directCandidates = Array.from(document.querySelectorAll(directSelectors))
            .filter((el) => {
                if (el.closest('#bwai-sidebar-host')) return false;
                if (el.tagName === 'INPUT' && /^(?:hidden|checkbox|radio|button|submit|file)$/i.test(el.type || '')) return false;
                const meta = [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('name')].filter(Boolean).join(' ');
                if (excludeRe.test(meta)) return false;
                return isEditableSettingControl(el);
            });
        if (directCandidates.length) return directCandidates[0];

        // Fallback: tìm ô input đang bật nằm trong vùng "Custom Permalink" / "Permalink" bên cột phải
        const boxes = Array.from(document.querySelectorAll('aside, [role="complementary"], [role="region"], div'))
            .filter((box) => !box.closest('#bwai-sidebar-host') && isVisible(box));
        const ranked = [];
        for (const box of boxes) {
            const rect = box.getBoundingClientRect();
            if (rect.left < window.innerWidth * 0.45 || rect.width > 460 || rect.height > 380) continue;
            const txt = (box.textContent || '').replace(/\s+/g, ' ').trim();
            if (!txt || txt.length > 500) continue;
            const hasCustom = /custom\s*permalink|liên\s*kết\s*(?:cố\s*định\s*)?tùy\s*chỉnh/i.test(txt);
            const hasPermAndHtml = /(?:permalink|liên\s*kết\s*cố\s*định)/i.test(txt) && /\.html\b/i.test(txt);
            if (!hasCustom && !hasPermAndHtml) continue;

            const innerInputs = Array.from(box.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea'))
                .filter((el) => {
                    if (!isEditableSettingControl(el)) return false;
                    const meta = [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('name')].filter(Boolean).join(' ');
                    return !excludeRe.test(meta);
                });
            if (innerInputs.length) {
                ranked.push({ el: innerInputs[innerInputs.length - 1], score: (hasCustom ? 100 : 50) - rect.height * 0.1 });
            }
        }
        if (ranked.length) {
            ranked.sort((a, b) => b.score - a.score);
            return ranked[0].el;
        }
        return null;
    }

    function findCustomPermalinkRadio() {
        const customRe = /custom\s*permalink|liên\s*kết\s*(?:cố\s*định\s*)?tùy\s*chỉnh/i;
        const autoRe = /automatic\s*permalink|liên\s*kết\s*(?:cố\s*định\s*)?tự\s*động/i;

        // 1. Tìm trực tiếp input[type="radio"] hoặc [role="radio"] bên cột phải
        const radios = Array.from(document.querySelectorAll('input[type="radio"], [role="radio"]'))
            .filter((el) => !el.closest('#bwai-sidebar-host') && isVisible(el));
        for (const r of radios) {
            const rect = r.getBoundingClientRect();
            if (rect.left < window.innerWidth * 0.45) continue;
            const ownMeta = [r.getAttribute('aria-label'), r.getAttribute('title'), r.textContent].filter(Boolean).join(' ');
            const parentLbl = r.closest('label') || r.parentElement;
            const nearTxt = parentLbl ? (parentLbl.textContent || '').replace(/\s+/g, ' ').trim() : '';
            const combined = ownMeta + ' ' + (nearTxt.length <= 140 ? nearTxt : '');
            if (customRe.test(combined) && !autoRe.test(ownMeta)) {
                return r;
            }
        }

        // 2. Fallback: tìm đúng nhãn chữ "Custom Permalink" / "Liên kết cố định tùy chỉnh" bên cột phải
        const labels = Array.from(document.querySelectorAll('label, span, div'))
            .filter((el) => !el.closest('#bwai-sidebar-host') && isVisible(el));
        for (const lbl of labels) {
            if (lbl.children && lbl.children.length > 3) continue;
            const rect = lbl.getBoundingClientRect();
            if (rect.left < window.innerWidth * 0.45 || rect.height > 56) continue;
            const txt = (lbl.textContent || '').replace(/\s+/g, ' ').trim();
            if (/^(?:custom\s*permalink|liên\s*kết\s*(?:cố\s*định\s*)?tùy\s*chỉnh)$/i.test(txt)) {
                return lbl.closest('[role="radio"], label') || lbl;
            }
        }
        return null;
    }

    function isPermalinkLockedByPublish() {
        const boxes = Array.from(document.querySelectorAll('aside, [role="complementary"], [role="region"], div'))
            .filter((box) => !box.closest('#bwai-sidebar-host') && isVisible(box));
        for (const box of boxes) {
            const rect = box.getBoundingClientRect();
            if (rect.left < window.innerWidth * 0.45 || rect.width > 460 || rect.height > 260) continue;
            const txt = (box.textContent || '').replace(/\s+/g, ' ').trim();
            if (/(?:permalink|liên\s*kết\s*cố\s*định)/i.test(txt) && /https?:\/\/[^\s]+\.html/i.test(txt)) {
                return true;
            }
        }
        return false;
    }

    async function setBloggerCustomPermalink(rawTitle) {
        const slug = slugifyTitleForBlogger(rawTitle, 100);
        if (!slug) return { ok: false, slug: '' };

        let permInput = findCustomPermalinkInput();
        if (!permInput) {
            // Mở mục Permalink / Liên kết cố định (nếu chưa mở)
            await ensurePostSettingInput(
                () => findCustomPermalinkInput() || findCustomPermalinkRadio(),
                /\b(?:permalink|liên\s*kết\s*cố\s*định)\b/i,
                /^(?:permalink|liên\s*kết\s*cố\s*định)$/i
            );

            // Fallback nếu Blogger gom Permalink vào mục "Links" / "Liên kết"
            if (!findCustomPermalinkInput() && !findCustomPermalinkRadio()) {
                await ensurePostSettingInput(
                    () => findCustomPermalinkInput() || findCustomPermalinkRadio(),
                    /^(?:expand_more\s+|chevron_right\s+|keyboard_arrow_down\s+)?(?:links|liên\s*kết)\b/i,
                    /^(?:links|liên\s*kết)$/i
                );
            }

            permInput = findCustomPermalinkInput();
            if (!permInput) {
                const radio = findCustomPermalinkRadio();
                if (!radio) {
                    return { ok: false, locked: isPermalinkLockedByPublish(), slug };
                }

                const isAlreadyChecked = radio.checked === true || radio.getAttribute('aria-checked') === 'true';
                if (!isAlreadyChecked) {
                    try { radio.scrollIntoView({ block: 'nearest' }); } catch (_) {}
                    triggerEditorClick(radio);
                    permInput = await waitForSettingInput(findCustomPermalinkInput, 1400, 6);
                }
                if (!permInput) {
                    const altRadio = radio.querySelector?.('input[type="radio"], [role="radio"]') || radio.closest?.('label, [role="radio"]');
                    if (altRadio && altRadio !== radio) {
                        triggerEditorClick(altRadio);
                        permInput = await waitForSettingInput(findCustomPermalinkInput, 1000, 5);
                    }
                }
            }
        }

        if (!permInput) {
            return { ok: false, locked: isPermalinkLockedByPublish(), slug };
        }

        setNativeInputValue(permInput, slug);
        try {
            permInput.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: slug }));
        } catch (_) {}
        try {
            permInput.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
            permInput.dispatchEvent(new Event('change', { bubbles: true }));
            permInput.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
            permInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        } catch (_) {}
        await sleep(100);
        return { ok: true, slug };
    }

    function isMetadataTextarea(el) {
        if (!el) return true;
        const meta = [
            el.getAttribute('aria-label'),
            el.getAttribute('placeholder'),
            el.getAttribute('name')
        ].filter(Boolean).join(' ');
        if (/title|tiêu đề|label|nhãn|search\s*description|mô tả|permalink|liên kết/i.test(meta)) return true;
        const rect = el.getBoundingClientRect();
        return rect.height < 120;
    }

    function getPageCodeMirror(cmEl, idx) {
        if (!cmEl) return null;
        if (cmEl.CodeMirror) return cmEl.CodeMirror;
        try {
            if (cmEl.wrappedJSObject && cmEl.wrappedJSObject.CodeMirror) {
                return cmEl.wrappedJSObject.CodeMirror;
            }
        } catch (_) {}
        try {
            if (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow.document) {
                const uCms = unsafeWindow.document.querySelectorAll('.CodeMirror');
                if (uCms[idx] && uCms[idx].CodeMirror) return uCms[idx].CodeMirror;
                for (const uEl of uCms) {
                    if (uEl && uEl.CodeMirror) return uEl.CodeMirror;
                }
            }
        } catch (_) {}
        return null;
    }

    function findBloggerHtmlTarget() {
        // 1. HTML View (CodeMirror 5 đang hiển thị)
        const cmContainers = Array.from(document.querySelectorAll('.CodeMirror'));
        for (let i = 0; i < cmContainers.length; i++) {
            const cmEl = cmContainers[i];
            if (!isVisible(cmEl)) continue;
            const cm = getPageCodeMirror(cmEl, i);
            if (cm) {
                return { mode: 'codemirror', el: cmEl, cm };
            }
            const innerTa = cmEl.querySelector('textarea');
            if (innerTa) {
                return { mode: 'codemirror-textarea', el: innerTa, cmEl };
            }
        }

        // 2. HTML View (CodeMirror 6 nếu có)
        const cm6Editors = Array.from(document.querySelectorAll('.cm-editor .cm-content[contenteditable="true"]'))
            .filter((el) => !el.closest('#bwai-sidebar-host') && isVisible(el));
        if (cm6Editors.length) {
            return { mode: 'cm6', el: cm6Editors[0] };
        }

        // 3. Fallback textarea HTML thuần (loại bỏ ô Tiêu đề / Nhãn / Mô tả nhỏ)
        const textareas = Array.from(document.querySelectorAll('textarea'))
            .filter((el) => !el.closest('#bwai-sidebar-host') && isVisible(el) && !isMetadataTextarea(el));
        if (textareas.length) {
            textareas.sort((a, b) => {
                const ra = a.getBoundingClientRect();
                const rb = b.getBoundingClientRect();
                return (rb.width * rb.height) - (ra.width * ra.height);
            });
            return { mode: 'textarea', el: textareas[0] };
        }

        return null;
    }

    function isBloggerHtmlViewActive() {
        if (findBloggerHtmlTarget()) return true;
        return Array.from(document.querySelectorAll('.CodeMirror, .cm-editor'))
            .some((el) => !el.closest('#bwai-sidebar-host') && isVisible(el));
    }

    function getControlMeta(el) {
        if (!el) return '';
        const parts = [
            el.textContent,
            el.getAttribute('aria-label'),
            el.getAttribute('title'),
            el.getAttribute('data-tooltip'),
            el.getAttribute('data-tooltip-text'),
            el.getAttribute('data-value'),
            el.getAttribute('data-command')
        ];
        try {
            const labeledKids = el.querySelectorAll('[aria-label], [data-tooltip], [data-tooltip-text], [title]');
            for (const kid of labeledKids) {
                parts.push(
                    kid.getAttribute('aria-label'),
                    kid.getAttribute('data-tooltip'),
                    kid.getAttribute('data-tooltip-text'),
                    kid.getAttribute('title')
                );
            }
        } catch (_) {}
        return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function isPopupElementVisible(el) {
        if (!el) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function triggerEditorClick(el) {
        if (!el) return;
        try { el.focus(); } catch (_) {}
        const opts = { bubbles: true, cancelable: true, view: window, button: 0, buttons: 1 };
        try {
            if (typeof PointerEvent === 'function') {
                el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse', isPrimary: true }));
            }
            el.dispatchEvent(new MouseEvent('mousedown', opts));
            if (typeof PointerEvent === 'function') {
                el.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0, pointerType: 'mouse', isPrimary: true }));
            }
            el.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
        } catch (_) {}
        try { el.click(); } catch (_) {}
    }

    function triggerKeyboardOpen(el) {
        if (!el) return;
        try { el.focus(); } catch (_) {}
        try {
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
            el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        } catch (_) {}
    }

    function dismissEditorMenus() {
        const targets = [document.activeElement, document.body, document].filter(Boolean);
        for (const t of targets) {
            try {
                t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
                t.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
            } catch (_) {}
        }
    }

    async function waitForHtmlView(timeoutMs = 2000) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            if (isBloggerHtmlViewActive()) {
                await sleep(140);
                return true;
            }
            await sleep(80);
        }
        return false;
    }

    async function waitForPopupHtmlMenuItem(timeoutMs = 480) {
        const isHtmlItemText = (meta) =>
            /(?:\bhtml\s*view\b|\bchế\s*độ\s*xem\s*html\b|\bxem\s*(?:ở\s*dạng\s*)?html\b|\bedit\s*html\b|^html$|\bhtml\b|<\/?>)/i.test(meta) &&
            !/compose|soạn thảo/i.test(meta);

        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const menuItems = Array.from(document.querySelectorAll(
                '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="menu"] [role="button"], [role="listbox"] [role="option"], [role="menu"] li, .goog-menuitem'
            )).filter((el) => !el.closest('#bwai-sidebar-host') && isPopupElementVisible(el));

            const found = menuItems.find((item) => isHtmlItemText(getControlMeta(item)));
            if (found) return found;
            await sleep(60);
        }
        return null;
    }

    async function switchToBloggerHtmlView() {
        if (isBloggerHtmlViewActive()) {
            return { ok: true, already: true };
        }

        // Chiến lược 1: Nút / Tab / Menuitem HTML View hiển thị trực tiếp (không phải dropdown)
        const directControls = Array.from(document.querySelectorAll('button, [role="button"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="option"]'))
            .filter((el) => !el.closest('#bwai-sidebar-host') && isVisible(el));

        for (const el of directControls) {
            if (el.hasAttribute('aria-haspopup') || el.hasAttribute('aria-expanded')) continue;
            const meta = getControlMeta(el);
            if (/\bhtml\s*view\b|\bchế\s*độ\s*xem\s*html\b|\bxem\s*(?:ở\s*dạng\s*)?html\b/i.test(meta) ||
                ((/^html$/i.test(meta) || meta === '</>' || meta === '<>') && el.getBoundingClientRect().top >= 60 && el.getBoundingClientRect().top <= 340)) {
                triggerEditorClick(el);
                if (await waitForHtmlView(2000)) return { ok: true, switched: true };
            }
        }

        // Chiến lược 2: Nút dropdown / nút chuyển chế độ xem trên thanh công cụ Blogger (Material UI / Closure)
        const dropdownBtns = Array.from(document.querySelectorAll(
            'button, [role="button"], [role="listbox"], [role="combobox"], [aria-haspopup], [aria-expanded]'
        )).filter((el) => !el.closest('#bwai-sidebar-host') && isVisible(el));

        const seenBtns = new Set();
        const scoredDropdowns = dropdownBtns
            .map((btn) => {
                if (seenBtns.has(btn)) return null;
                seenBtns.add(btn);
                const rect = btn.getBoundingClientRect();
                if (rect.top < 60 || rect.top > 360 || rect.width > 240 || rect.height > 70) return null;

                const meta = getControlMeta(btn);
                if (/align|font|heading|paragraph|normal|color|background|list|bullet|number|link|image|video|emoji|special|undo|redo|bold|italic|underline|strike|quote|publish|preview|save|clear\s*format|more\s*options|input\s*tools|căn|cỡ chữ|phông|đoạn|tiêu đề|màu|nền|danh sách|liên kết|hình ảnh|chèn|in đậm|in nghiêng|gạch chân|xuất bản|xem trước|lưu|tùy chọn khác|công cụ nhập|quay lại|trở lại|hoàn tác|làm lại/i.test(meta)) {
                    return null;
                }

                const hasMenuAttr = btn.hasAttribute('aria-haspopup') || btn.hasAttribute('aria-expanded') ||
                    btn.getAttribute('role') === 'listbox' || btn.getAttribute('role') === 'combobox';
                const matchesViewLabel = /compose\s*view|html\s*view|chế\s*độ\s*xem|chuyển\s*(?:đổi\s*)?chế\s*độ|soạn\s*thảo|switch\s*view|view\s*mode|kiểu\s*xem/i.test(meta);
                const matchesIcon = /\b(mode_edit|edit|code)\b/i.test(meta) || /<\/?>/.test(meta);
                if (!hasMenuAttr && !matchesViewLabel && !matchesIcon) return null;

                let score = 0;
                if (matchesViewLabel) score += 120;
                if (matchesIcon) score += 50;
                if (btn.closest('[role="toolbar"]')) score += 20;
                if (hasMenuAttr) score += 15;
                if (rect.top >= 75 && rect.top <= 280 && rect.left < window.innerWidth * 0.35) score += 35;
                else if (rect.top < 300 && rect.left < window.innerWidth * 0.5) score += 15;
                return { btn, score, left: rect.left };
            })
            .filter(Boolean)
            .sort((a, b) => (b.score - a.score) || (a.left - b.left))
            .slice(0, 10);

        for (const { btn } of scoredDropdowns) {
            triggerEditorClick(btn);

            if (isBloggerHtmlViewActive()) {
                await sleep(140);
                return { ok: true, switched: true };
            }

            let htmlItem = await waitForPopupHtmlMenuItem(450);
            if (!htmlItem) {
                triggerKeyboardOpen(btn);
                htmlItem = await waitForPopupHtmlMenuItem(400);
            }

            if (htmlItem) {
                triggerEditorClick(htmlItem);
                if (await waitForHtmlView(2200)) return { ok: true, switched: true };
            } else {
                dismissEditorMenus();
                await sleep(100);
            }
        }

        return { ok: false };
    }

    function findBloggerBodyTarget() {
        // 1. Ưu tiên HTML View (CodeMirror 5/6 hoặc Textarea) nếu đang hiển thị
        const htmlTarget = findBloggerHtmlTarget();
        if (htmlTarget) return htmlTarget;

        // 2. Kiểm tra iframe Compose View của Blogger
        const iframes = Array.from(document.querySelectorAll('iframe.editable, iframe'));
        for (const ifr of iframes) {
            if (!isVisible(ifr)) continue;
            try {
                const doc = ifr.contentDocument || ifr.contentWindow?.document;
                if (doc && doc.body && (doc.body.isContentEditable || doc.designMode === 'on' || doc.body.getAttribute('contenteditable') === 'true')) {
                    return { mode: 'iframe', el: doc.body, doc, win: ifr.contentWindow };
                }
            } catch (_) {}
        }

        // 3. Kiểm tra contenteditable trực tiếp trong DOM (Material UI mới của Blogger)
        const editables = Array.from(document.querySelectorAll('[contenteditable="true"]'))
            .filter((el) => !el.closest('#bwai-sidebar-host') && !el.closest('.cm-editor') && isVisible(el));
        if (editables.length) {
            // Chọn vùng có diện tích lớn nhất (vùng soạn bài chính)
            editables.sort((a, b) => {
                const ra = a.getBoundingClientRect();
                const rb = b.getBoundingClientRect();
                return (rb.width * rb.height) - (ra.width * ra.height);
            });
            return { mode: 'contenteditable', el: editables[0], doc: document, win: window };
        }

        return null;
    }

    function isBlankHtmlPlaceholder(str) {
        return /^(?:\s|<p>\s*(?:<br\s*\/?>|&nbsp;)?\s*<\/p>|<br\s*\/?>)*$/i.test(str || '');
    }

    function writeBodyToBlogger(htmlContent, insertMode) {
        const target = findBloggerBodyTarget();
        if (!target) {
            return { ok: false, reason: 'Không tìm thấy khung soạn thảo nội dung của Blogger. Hãy bấm chuột vào vùng viết bài rồi thử lại.' };
        }

        if (target.mode === 'codemirror') {
            const prev = target.cm.getValue() || '';
            const next = (insertMode === 'append' && !isBlankHtmlPlaceholder(prev))
                ? prev.trimEnd() + '\n\n' + htmlContent
                : htmlContent;
            target.cm.setValue(next);
            if (typeof target.cm.save === 'function') target.cm.save();
            const linkedTextarea = typeof target.cm.getTextArea === 'function' ? target.cm.getTextArea() : null;
            if (linkedTextarea) {
                linkedTextarea.dispatchEvent(new Event('input', { bubbles: true }));
                linkedTextarea.dispatchEvent(new Event('change', { bubbles: true }));
            }
            target.cm.focus();
            return { ok: true, mode: 'HTML View (CodeMirror)' };
        }

        if (target.mode === 'codemirror-textarea') {
            target.el.focus();
            try {
                document.execCommand('selectAll', false, null);
                if (document.execCommand('insertText', false, htmlContent)) {
                    target.el.dispatchEvent(new Event('input', { bubbles: true }));
                    target.el.dispatchEvent(new Event('change', { bubbles: true }));
                    return { ok: true, mode: 'HTML View (CodeMirror Textarea)' };
                }
            } catch (_) {}
            setNativeInputValue(target.el, htmlContent);
            return { ok: true, mode: 'HTML View (CodeMirror Textarea)' };
        }

        if (target.mode === 'cm6') {
            const prev = target.el.innerText || '';
            const next = (insertMode === 'append' && !isBlankHtmlPlaceholder(prev))
                ? prev.trimEnd() + '\n\n' + htmlContent
                : htmlContent;
            target.el.focus();
            const sel = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(target.el);
            sel.removeAllRanges();
            sel.addRange(range);
            document.execCommand('insertText', false, next);
            return { ok: true, mode: 'HTML View (CM6)' };
        }

        if (target.mode === 'textarea') {
            const prev = target.el.value || '';
            const next = (insertMode === 'append' && !isBlankHtmlPlaceholder(prev))
                ? prev.trimEnd() + '\n\n' + htmlContent
                : htmlContent;
            setNativeInputValue(target.el, next);
            return { ok: true, mode: 'HTML View (Textarea)' };
        }

        // Compose View (iframe hoặc contenteditable)
        const doc = target.doc || document;
        const win = target.win || window;
        const body = target.el;
        body.focus();

        try {
            const sel = win.getSelection();
            const range = doc.createRange();
            range.selectNodeContents(body);
            if (insertMode === 'append') {
                range.collapse(false);
            }
            sel.removeAllRanges();
            sel.addRange(range);

            if (insertMode === 'replace') {
                doc.execCommand('delete', false, null);
            }

            const ok = doc.execCommand('insertHTML', false, (insertMode === 'append' && body.innerText.trim() ? '<p><br/></p>' : '') + htmlContent);
            if (!ok) {
                throw new Error('execCommand insertHTML returned false');
            }
        } catch (_) {
            // Dự phòng dùng TrustedTypes-safe DOM append / replace + input event
            const parsed = parseHtmlSafely(htmlContent);
            if (insertMode === 'replace') {
                while (body.firstChild) body.removeChild(body.firstChild);
            }
            if (parsed && parsed.body) {
                const frag = doc.createDocumentFragment();
                while (parsed.body.firstChild) {
                    frag.appendChild(doc.importNode(parsed.body.firstChild, true));
                }
                body.appendChild(frag);
            } else {
                const p = doc.createElement('p');
                p.textContent = htmlContent.replace(/<[^>]*>/g, ' ').trim();
                body.appendChild(p);
            }
        }

        body.dispatchEvent(new Event('input', { bubbles: true }));
        body.dispatchEvent(new Event('change', { bubbles: true }));
        body.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ' }));
        return { ok: true, mode: 'Compose View' };
    }

    // --- ĐỌC NỘI DUNG BÀI ĐANG SOẠN THẢO TRÊN BLOGGER LÀM CONTEXT ---
    function getSettingControlValue(el) {
        if (!el) return '';
        const raw = (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
            ? (el.value || '')
            : (el.textContent || '');
        return String(raw).replace(/\s+/g, ' ').trim();
    }

    function stripHeavyBase64Images(rawHtml) {
        let strippedCount = 0;
        const html = String(rawHtml || '').replace(
            /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]{200,}/gi,
            () => {
                strippedCount += 1;
                return '[base64-image-omitted]';
            }
        );
        return { html, strippedCount };
    }

    function readCurrentBloggerPost(format = 'html') {
        const mode = format === 'text' ? 'text' : 'html';
        const title = getCurrentBloggerTitle();
        const labels = getSettingControlValue(findLabelsInput());
        const description = getSettingControlValue(findSearchDescriptionInput());
        const target = findBloggerBodyTarget();

        let rawHtml = '';
        let plainText = '';
        let sourceMode = '';

        if (target) {
            if (target.mode === 'codemirror') {
                rawHtml = target.cm.getValue() || '';
                sourceMode = 'HTML View';
            } else if (target.mode === 'codemirror-textarea') {
                const prevSibling = target.cmEl && target.cmEl.previousElementSibling;
                if (prevSibling && prevSibling.tagName === 'TEXTAREA' && (prevSibling.value || '').trim()) {
                    rawHtml = prevSibling.value;
                } else if (target.cmEl) {
                    const lineEls = Array.from(target.cmEl.querySelectorAll('.CodeMirror-line'));
                    rawHtml = lineEls.map((ln) => (ln.textContent || '').replace(/\u200b/g, '')).join('\n');
                }
                sourceMode = 'HTML View';
            } else if (target.mode === 'cm6') {
                rawHtml = target.el.innerText || '';
                sourceMode = 'HTML View';
            } else if (target.mode === 'textarea') {
                rawHtml = target.el.value || '';
                sourceMode = 'HTML View';
            } else if (target.mode === 'iframe' || target.mode === 'contenteditable') {
                rawHtml = target.el.innerHTML || '';
                plainText = extractReadableDomText(target.el);
                sourceMode = 'Compose View';
            }
        }

        if (isBlankHtmlPlaceholder(rawHtml)) {
            rawHtml = '';
            plainText = '';
        }

        let bodyContent = '';
        let strippedBase64Count = 0;

        if (mode === 'text') {
            if (!plainText && rawHtml) {
                const parsed = parseHtmlSafely(rawHtml);
                plainText = (parsed && parsed.body)
                    ? extractReadableDomText(parsed.body)
                    : rawHtml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
            }
            bodyContent = String(plainText || '').trim();
        } else {
            const cleaned = stripHeavyBase64Images(rawHtml);
            strippedBase64Count = cleaned.strippedCount;
            bodyContent = String(cleaned.html || '').trim();
        }

        const fullBodyContent = bodyContent;
        let truncated = false;
        if (bodyContent.length > MAX_TEXT_CTX_CHARS) {
            bodyContent = bodyContent.slice(0, MAX_TEXT_CTX_CHARS) +
                `\n\n[... Nội dung bài viết quá dài nên đã tự động cắt bớt ở ${MAX_TEXT_CTX_CHARS.toLocaleString()} ký tự ...]`;
            truncated = true;
        }

        const hasAny = Boolean(title || labels || description || fullBodyContent);
        const buildPostBlock = (bodyText) => {
            if (!hasAny) return '';
            const modeLabel = mode === 'html' ? 'HTML' : 'Văn bản thuần';
            const headerLines = [`--- BÀI VIẾT HIỆN TẠI ĐANG SOẠN THẢO TRÊN BLOGGER (${modeLabel}) ---`];
            if (title) headerLines.push(`Tiêu đề hiện tại: ${title}`);
            if (labels) headerLines.push(`Nhãn hiện tại: ${labels}`);
            if (description) headerLines.push(`Mô tả tìm kiếm hiện tại: ${description}`);
            const sections = [headerLines.join('\n')];
            if (bodyText) {
                sections.push(`Nội dung hiện tại:\n${bodyText}`);
            }
            return sections.join('\n\n');
        };
        const formattedBlock = buildPostBlock(bodyContent);
        const fullFormattedBlock = buildPostBlock(fullBodyContent);

        const textForWords = plainText || (rawHtml ? rawHtml.replace(/<[^>]*>/g, ' ') : '');
        const wordCount = textForWords.trim()
            ? textForWords.trim().split(/\s+/).filter(Boolean).length
            : 0;

        return {
            ok: Boolean(target || title),
            hasContent: Boolean(formattedBlock),
            title,
            labels,
            description,
            body: bodyContent,
            formattedBlock,
            fullFormattedBlock,
            charCount: fullFormattedBlock.length,
            bodyCharCount: fullBodyContent.length,
            wordCount,
            sourceMode,
            format: mode,
            strippedBase64Count,
            truncated
        };
    }

    // --- QUẢN LÝ PROMPT TEMPLATES (CHỈ LƯU NỘI DUNG Ô PROMPT + EXPORT/IMPORT JSON) ---
    function makePromptTemplateId() {
        return 'tpl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    }

    function normalizePromptTemplate(item) {
        if (!item || typeof item !== 'object') return null;
        const name = String(item.name || '').replace(/\s+/g, ' ').trim();
        const prompt = String(item.prompt || '').trim();
        if (!name || !prompt) return null;
        const id = String(item.id || '').trim() || makePromptTemplateId();
        const updatedAt = Number(item.updatedAt) || Date.now();
        return { id, name, prompt, updatedAt };
    }

    function loadPromptTemplates() {
        try {
            const raw = GM_getValue(PROMPT_TEMPLATES_KEY, []);
            if (!Array.isArray(raw)) return [];
            return raw.map(normalizePromptTemplate).filter(Boolean);
        } catch (_) {
            return [];
        }
    }

    function savePromptTemplates(list) {
        const clean = (Array.isArray(list) ? list : [])
            .map(normalizePromptTemplate)
            .filter(Boolean);
        GM_setValue(PROMPT_TEMPLATES_KEY, clean);
        return clean;
    }

    function exportPromptTemplatesJson(list) {
        const clean = (Array.isArray(list) ? list : [])
            .map(normalizePromptTemplate)
            .filter(Boolean);
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const dateTag = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const payload = {
            app: 'Blogger AI Writer',
            type: 'prompt_templates',
            version: 1,
            exportedAt: now.toISOString(),
            templates: clean
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `blogger-ai-prompt-templates-${dateTag}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return clean.length;
    }

    function parseImportedTemplatesJson(rawText) {
        let parsed;
        try {
            parsed = JSON.parse(String(rawText || ''));
        } catch (_) {
            throw new Error('File JSON không đúng cú pháp.');
        }

        let items = null;
        if (Array.isArray(parsed)) {
            items = parsed;
        } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.templates)) {
            items = parsed.templates;
        }
        if (!items) {
            throw new Error('Cấu trúc JSON không hợp lệ (cần mảng templates gồm name và prompt).');
        }

        const valid = items.map(normalizePromptTemplate).filter(Boolean);
        if (!valid.length) {
            throw new Error('Không tìm thấy mẫu Prompt hợp lệ nào trong file JSON.');
        }
        return valid;
    }

    function mergeImportedTemplates(existingList, incomingList) {
        const next = existingList.map((t) => ({ ...t }));
        let added = 0;
        let updated = 0;

        for (const inc of incomingList) {
            const normName = inc.name.toLowerCase();
            let idx = next.findIndex((t) => t.id === inc.id);
            if (idx === -1) {
                idx = next.findIndex((t) => t.name.toLowerCase() === normName);
            }
            if (idx !== -1) {
                next[idx] = {
                    ...next[idx],
                    name: inc.name,
                    prompt: inc.prompt,
                    updatedAt: Date.now()
                };
                updated += 1;
            } else {
                const uniqueId = next.some((t) => t.id === inc.id) ? makePromptTemplateId() : inc.id;
                next.push({
                    id: uniqueId,
                    name: inc.name,
                    prompt: inc.prompt,
                    updatedAt: inc.updatedAt || Date.now()
                });
                added += 1;
            }
        }

        return { templates: next, added, updated };
    }

    function parseStructuredResponse(rawText, rawHtml) {
        let title = '';
        let labels = '';
        let description = '';
        let bodyText = rawText || '';
        let bodyHtml = rawHtml || '';

        const parsedRaw = bodyHtml ? parseHtmlSafely(bodyHtml) : null;
        if (parsedRaw && parsedRaw.body) {
            const readableFromHtml = extractReadableDomText(parsedRaw.body);
            if (readableFromHtml && (!bodyText || (!/^TITLE:/im.test(bodyText) && /^TITLE:/im.test(readableFromHtml)))) {
                bodyText = readableFromHtml;
            }
        }

        const cleanCapturedMeta = (val) => String(val || '')
            .replace(/^(?:\*\*|__)+|(?:\*\*|__)+$/g, '')
            .replace(/^["']|["']$/g, '')
            .trim();

        const titleRe = /(?:^|[\n.\s>\]\)])(?:\*\*|__)?TITLE\s*[:：](?:\*\*|__)?\s*([\s\S]*?)(?=\s*(?:\*\*|__)?(?:LABELS|TAGS|NHÃN|SEARCH\s+DESCRIPTION|META\s+DESCRIPTION|DESCRIPTION|MÔ\s*TẢ|CONTENT)\s*[:：]|\r?\n|$)/i;
        const labelsRe = /(?:^|[\n.\s>\]\)])(?:\*\*|__)?(?:LABELS|TAGS)\s*[:：](?:\*\*|__)?\s*([\s\S]*?)(?=\s*(?:\*\*|__)?(?:SEARCH\s+DESCRIPTION|META\s+DESCRIPTION|DESCRIPTION|MÔ\s*TẢ|CONTENT)\s*[:：]|\r?\n|$)/i;
        const descRe = /(?:^|[\n.\s>\]\)])(?:\*\*|__)?(?:SEARCH\s+DESCRIPTION|META\s+DESCRIPTION|DESCRIPTION|MÔ\s*TẢ(?:\s*TÌM\s*KIẾM)?)\s*[:：](?:\*\*|__)?\s*([\s\S]*?)(?=\s*(?:\*\*|__)?CONTENT\s*[:：]|\r?\n|$)/i;
        const contentRe = /(?:^|[\n.\s>\]\)])(?:\*\*|__)?CONTENT(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?\s*/i;

        const titleMatch = bodyText.match(titleRe);
        if (titleMatch && titleMatch.index < 1800) {
            title = cleanCapturedMeta(titleMatch[1]);
        }

        const labelsMatch = bodyText.match(labelsRe);
        if (labelsMatch && labelsMatch.index < 2000) {
            labels = cleanCapturedMeta(labelsMatch[1]);
        }

        const descMatch = bodyText.match(descRe);
        if (descMatch && descMatch.index < 2200) {
            description = clampSearchDescription(cleanCapturedMeta(descMatch[1]), 150);
        }

        // Cắt sạch phần mở đầu (bao gồm cả text thinking bị lọt nếu có) tới hết CONTENT: hoặc hết TITLE/LABELS/DESCRIPTION
        const contentMatch = bodyText.match(contentRe);
        if (contentMatch && contentMatch.index < 2600) {
            bodyText = bodyText.slice(contentMatch.index + contentMatch[0].length).trim();
        } else {
            const dMatch2 = bodyText.match(descRe);
            if (dMatch2 && dMatch2.index < 2200) {
                bodyText = (bodyText.slice(0, dMatch2.index) + '\n' + bodyText.slice(dMatch2.index + dMatch2[0].length)).trim();
            }
            const lMatch2 = bodyText.match(labelsRe);
            if (lMatch2 && lMatch2.index < 2000) {
                bodyText = (bodyText.slice(0, lMatch2.index) + '\n' + bodyText.slice(lMatch2.index + lMatch2[0].length)).trim();
            }
            const tMatch2 = bodyText.match(titleRe);
            if (tMatch2 && tMatch2.index < 1800) {
                bodyText = (bodyText.slice(0, tMatch2.index) + '\n' + bodyText.slice(tMatch2.index + tMatch2[0].length)).trim();
            }
        }

        // 1. Nếu AI trả về HTML bên trong markdown code fence ```html ... ```
        const htmlFence = bodyText.match(/```(?:html|xml)?\s*\n([\s\S]*?)\n```/i);
        if (htmlFence && /<(?:h[1-6]|p|ul|ol|li|blockquote|table|div)\b/i.test(htmlFence[1]) && htmlFence[1].length >= bodyText.length * 0.4) {
            bodyHtml = sanitizeHtml(htmlFence[1]);
        } else {
            // Dọn các dòng Thinking thừa / TITLE:/LABELS:/CONTENT: trong bodyHtml nếu có
            if (bodyHtml) {
                const parsed = parseHtmlSafely(bodyHtml);
                if (parsed && parsed.body) {
                    const topEls = Array.from(parsed.body.children).slice(0, 12);
                    const contentElIdx = topEls.findIndex((el) => /(?:^|[\n.\s>\]\)])CONTENT\s*[:：]/i.test(el.textContent || ''));

                    if (contentElIdx !== -1) {
                        for (let i = 0; i < contentElIdx; i++) {
                            topEls[i].remove();
                        }
                        const cEl = topEls[contentElIdx];
                        const cTxt = cEl.textContent || '';
                        const cm = cTxt.match(/CONTENT\s*[:：]\s*/i);
                        if (cm) {
                            const tailTxt = cTxt.slice(cm.index + cm[0].length).trim();
                            if (!tailTxt) {
                                cEl.remove();
                            } else {
                                // Cắt phần HTML trước CONTENT: nếu CONTENT: nằm đầu đoạn văn (an toàn TrustedHTML)
                                const nextInner = cEl.innerHTML.replace(/^[\s\S]*?CONTENT\s*[:：]\s*(?:<br\s*\/?>|\s)*/i, '');
                                cEl.innerHTML = bwaiTtPolicy ? bwaiTtPolicy.createHTML(nextInner) : nextInner;
                            }
                        }
                    } else {
                        for (const el of topEls.slice(0, 8)) {
                            const t = (el.textContent || '').trim();
                            if (/(?:^|[\n.\s>\]\)])(?:TITLE|LABELS|SEARCH\s+DESCRIPTION|META\s+DESCRIPTION|DESCRIPTION|MÔ\s*TẢ(?:\s*TÌM\s*KIẾM)?)\s*[:：]/i.test(t)) {
                                let cleaned = t
                                    .replace(/^[\s\S]*?(?:TITLE\s*[:：]\s*[\s\S]*?)(?=(?:LABELS\s*[:：]|(?:SEARCH\s+|META\s+)?DESCRIPTION\s*[:：]|MÔ\s*TẢ(?:\s*TÌM\s*KIẾM)?\s*[:：]|$))/i, '')
                                    .replace(/(?:LABELS\s*[:：]\s*[^\n]*)/i, '')
                                    .replace(/(?:(?:SEARCH\s+|META\s+)?DESCRIPTION|MÔ\s*TẢ(?:\s*TÌM\s*KIẾM)?)\s*[:：]\s*[^\n]*/i, '')
                                    .trim();
                                if (!cleaned) el.remove();
                                else el.textContent = cleaned;
                            }
                        }
                    }

                    // 2. Nếu Web AI bọc toàn bộ HTML trong <pre><code>...</code></pre> (hiển thị hộp code)
                    const totalTextLen = (parsed.body.textContent || '').trim().length;
                    const codeBlocks = Array.from(parsed.body.querySelectorAll('pre code, pre'));
                    let unwrappedHtml = '';

                    for (const cb of codeBlocks) {
                        const codeTxt = (cb.textContent || '').trim();
                        if (/<(?:h[1-6]|p|ul|ol|li|blockquote|table|div)\b/i.test(codeTxt) && codeTxt.length >= totalTextLen * 0.45) {
                            unwrappedHtml = codeTxt;
                            break;
                        }
                    }

                    // 3. Nếu Web AI gõ thẻ HTML dưới dạng văn bản thuần trong <p>&lt;h2&gt;...&lt;/h2&gt;</p>
                    if (!unwrappedHtml) {
                        const hasRealRichBlocks = Boolean(parsed.body.querySelector('h1, h2, h3, h4, ul, ol, table, blockquote'));
                        const rawEscapedTxt = extractReadableDomText(parsed.body);
                        if (!hasRealRichBlocks &&
                            /<(?:h[1-6]|p|ul|ol|li|blockquote|table|div)\b[^>]*>/i.test(rawEscapedTxt) &&
                            /<\/(?:h[1-6]|p|ul|ol|li|blockquote|table|div)>/i.test(rawEscapedTxt)) {
                            unwrappedHtml = rawEscapedTxt;
                        }
                    }

                    bodyHtml = unwrappedHtml
                        ? sanitizeHtml(unwrappedHtml)
                        : sanitizeHtml(parsed.body.innerHTML);
                }
            }
            // Nếu bodyHtml quá thô hoặc thiếu cấu trúc, convert từ Markdown
            if (!bodyHtml || bodyHtml.length < bodyText.length * 0.4) {
                bodyHtml = markdownToCleanHtml(bodyText);
            }
        }

        bodyHtml = formatReadableHtml(bodyHtml);
        return { title, labels, description, bodyHtml, bodyText };
    }

    // --- XÂY DỰNG GIAO DIỆN SIDEBAR (SHADOW DOM CÔ LẬP 100%) ---
    let hostEl = null;
    let shadow = null;
    let activeTask = null;
    let elapsedTimer = null;
    let lastResult = null;
    let uiEls = {};

    function ensureSidebar() {
        if (!isBloggerEditPage()) {
            if (hostEl) hostEl.style.display = 'none';
            return;
        }
        if (hostEl) {
            hostEl.style.display = 'block';
            refreshOnlineSelect();
            if (uiEls.refreshPostContextStatus && uiEls.chkAttachPost && uiEls.chkAttachPost.checked &&
                uiEls.panel && !uiEls.panel.classList.contains('hidden')) {
                uiEls.refreshPostContextStatus(true);
            }
            return;
        }

        hostEl = document.createElement('div');
        hostEl.id = 'bwai-sidebar-host';
        hostEl.style.cssText = 'position:fixed;top:116px;left:16px;z-index:2147483640;font-family:system-ui,-apple-system,sans-serif;';
        shadow = hostEl.attachShadow({ mode: 'open' });

        const style = document.createElement('style');
        style.textContent = `
            * { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
            .toggle-fab {
                display: inline-flex; align-items: center; gap: 8px;
                background: #0b5fff; color: #fff; border: none; border-radius: 999px;
                padding: 10px 16px; font-size: 13px; font-weight: 700; cursor: grab;
                box-shadow: 0 8px 24px rgba(11, 95, 255, 0.35); user-select: none; touch-action: none;
            }
            .toggle-fab:hover { background: #0744bd; }
            .toggle-fab.dragging { cursor: grabbing; }
            .panel {
                width: 360px; max-width: calc(100vw - 24px); max-height: calc(100vh - 32px);
                background: #ffffff; border: 1px solid #cbd5e1; border-radius: 16px;
                box-shadow: 0 20px 48px rgba(15, 23, 42, 0.18);
                display: flex; flex-direction: column; overflow: hidden;
            }
            .panel.hidden { display: none; }
            .hd {
                background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%); flex-shrink: 0;
                color: #fff; padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
                cursor: grab; user-select: none; touch-action: none;
            }
            .hd.dragging { cursor: grabbing; }
            .hd-title { font-size: 14px; font-weight: 800; display: flex; align-items: center; gap: 8px; }
            .hd-sub { font-size: 11px; color: #cbd5e1; font-weight: 500; margin-top: 2px; }
            .hd-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
            .icon-btn {
                background: rgba(255,255,255,0.16); color: #fff; border: none; border-radius: 8px;
                width: 28px; height: 28px; cursor: pointer; font-size: 14px; font-weight: 700;
                display: inline-flex; align-items: center; justify-content: center;
            }
            .icon-btn:hover { background: rgba(255,255,255,0.28); }
            .bd { padding: 14px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
            .fld label {
                display: flex; align-items: center; justify-content: space-between;
                font-size: 12px; font-weight: 700; color: #1e293b; margin-bottom: 5px;
            }
            .hint { font-size: 11px; font-weight: 500; color: #64748b; }
            select, textarea, input[type="text"] {
                width: 100%; border: 1px solid #cbd5e1; border-radius: 9px;
                padding: 8px 10px; font-size: 13px; color: #0f172a; background: #fff;
            }
            select:focus, textarea:focus { outline: none; border-color: #0b5fff; box-shadow: 0 0 0 3px rgba(11,95,255,0.12); }
            textarea { resize: vertical; line-height: 1.5; }
            .row { display: flex; align-items: center; gap: 8px; }
            .chk-row { display: flex; flex-direction: column; gap: 6px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 11px; }
            .chk { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #334155; cursor: pointer; }
            .chk input { margin: 0; accent-color: #0b5fff; }
            .btn-primary {
                width: 100%; background: #0b5fff; color: #fff; border: none; border-radius: 10px;
                padding: 11px 14px; font-size: 13.5px; font-weight: 700; cursor: pointer;
            }
            .btn-primary:hover:not(:disabled) { background: #0744bd; }
            .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
            .btn-secondary {
                background: #f1f5f9; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 9px;
                padding: 7px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
            }
            .btn-secondary:hover { background: #e2e8f0; }
            .btn-danger {
                background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 9px;
                padding: 7px 12px; font-size: 12px; font-weight: 700; cursor: pointer;
            }
            .status-box {
                font-size: 12px; padding: 9px 11px; border-radius: 9px; line-height: 1.45;
                background: #eff6ff; border: 1px solid #bfdbfe; color: #1e3a8a; display: none;
            }
            .status-box.show { display: block; }
            .status-box.ok { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
            .status-box.err { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
            .quick-links { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
            .q-chip {
                font-size: 11px; padding: 3px 8px; border-radius: 999px;
                background: #f1f5f9; color: #334155; text-decoration: none; border: 1px solid #e2e8f0;
            }
            .q-chip:hover { background: #eff6ff; color: #0b5fff; border-color: #bfdbfe; }
            .q-chip.online { background: #ecfdf5; color: #047857; border-color: #a7f3d0; font-weight: 600; }
            .preview-actions { display: none; gap: 8px; }
            .preview-actions.show { display: flex; }
            .attach-bar {
                margin-top: 6px; padding: 8px 10px; border: 1px dashed #94a3b8; border-radius: 9px;
                background: #f8fafc; transition: border-color 0.15s, background 0.15s;
            }
            .attach-bar.dragover { border-color: #0b5fff; background: #eff6ff; }
            .attach-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
            .attach-hint { font-size: 11px; color: #64748b; }
            .file-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
            .file-chips:empty { display: none; }
            .file-chip {
                display: inline-flex; align-items: center; gap: 6px; max-width: 100%;
                background: #fff; border: 1px solid #cbd5e1; border-radius: 8px;
                padding: 4px 8px; font-size: 11.5px; color: #1e293b;
            }
            .file-chip-name {
                overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 155px; font-weight: 600;
            }
            .file-chip-meta { font-size: 10.5px; color: #64748b; }
            .file-chip-del {
                background: none; border: none; color: #94a3b8; cursor: pointer;
                font-size: 14px; line-height: 1; padding: 0 2px; font-weight: 700;
            }
            .file-chip-del:hover { color: #dc2626; }
            .fld-actions { display: inline-flex; align-items: center; gap: 4px; }
            .mini-btn {
                background: #f1f5f9; color: #1e293b; border: 1px solid #cbd5e1; border-radius: 7px;
                padding: 2px 7px; font-size: 11px; font-weight: 600; cursor: pointer; line-height: 1.45;
            }
            .mini-btn:hover { background: #e2e8f0; }
            .mini-btn.primary { background: #0b5fff; color: #fff; border-color: #0b5fff; }
            .mini-btn.primary:hover { background: #0744bd; }
            .mini-btn.danger { background: #fee2e2; color: #b91c1c; border-color: #fecaca; }
            .mini-btn.danger:hover { background: #fecaca; }
            .tpl-bar { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
            .tpl-bar select { flex: 1; padding: 6px 8px; font-size: 12px; }
            .tpl-box {
                background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px;
                padding: 8px; margin-bottom: 6px; display: none; flex-direction: column; gap: 7px;
            }
            .tpl-box.show { display: flex; }
            .tpl-box-hd {
                display: flex; align-items: center; justify-content: space-between; gap: 6px;
                font-size: 11.5px; font-weight: 700; color: #1e293b;
            }
            .tpl-list {
                max-height: 210px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px;
            }
            .tpl-item {
                background: #fff; border: 1px solid #e2e8f0; border-radius: 8px;
                padding: 7px 8px; display: flex; flex-direction: column; gap: 4px;
            }
            .tpl-item-top {
                display: flex; align-items: center; justify-content: space-between; gap: 6px;
            }
            .tpl-item-name {
                font-size: 12px; font-weight: 700; color: #0f172a;
                overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;
            }
            .tpl-item-preview {
                font-size: 11px; color: #64748b; line-height: 1.35;
                overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            }
            .tpl-empty { font-size: 11.5px; color: #64748b; text-align: center; padding: 8px 4px; line-height: 1.4; }
            .post-ctx-box {
                margin-top: 6px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 9px;
                background: #f8fafc; display: flex; flex-direction: column; gap: 6px;
            }
            .post-ctx-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
            .post-ctx-top .chk { flex: 1; font-size: 12px; font-weight: 600; color: #1e293b; margin: 0; }
            .post-ctx-fmt {
                width: auto !important; padding: 3px 6px !important; font-size: 11px !important;
                border-radius: 7px !important; flex-shrink: 0;
            }
            .post-ctx-status {
                display: none; align-items: center; justify-content: space-between; gap: 6px;
                font-size: 11px; line-height: 1.35; padding: 5px 7px; border-radius: 7px;
                background: #eff6ff; color: #1e40af; border: 1px solid #dbeafe;
            }
            .post-ctx-status.show { display: flex; }
            .post-ctx-status.ok { background: #f0fdf4; color: #166534; border-color: #bbf7d0; }
            .post-ctx-status.warn { background: #fffbeb; color: #92400e; border-color: #fde68a; }
            .post-ctx-status-text { flex: 1; word-break: break-word; }
        `;
        shadow.appendChild(style);

        const wrap = document.createElement('div');
        const fab = document.createElement('button');
        fab.className = 'toggle-fab';
        fab.type = 'button';
        fab.textContent = '✨ AI Viết bài';

        const panel = document.createElement('div');
        panel.className = 'panel';

        const savedState = GM_getValue(DRAFT_UI_KEY, { collapsed: false });
        if (savedState.collapsed) {
            panel.classList.add('hidden');
        } else {
            fab.style.display = 'none';
        }

        // Header
        const hd = document.createElement('div');
        hd.className = 'hd';
        const hdLeft = document.createElement('div');
        const hdTitle = document.createElement('div');
        hdTitle.className = 'hd-title';
        hdTitle.textContent = '✨ Blogger AI Writer';
        const hdSub = document.createElement('div');
        hdSub.className = 'hd-sub';
        hdSub.textContent = `Kéo để di chuyển · v${SCRIPT_VERSION}`;
        hdLeft.appendChild(hdTitle);
        hdLeft.appendChild(hdSub);

        const hdActions = document.createElement('div');
        hdActions.className = 'hd-actions';

        const snapBtn = document.createElement('button');
        snapBtn.className = 'icon-btn';
        snapBtn.type = 'button';
        snapBtn.title = 'Chuyển nhanh Trái / Phải';
        snapBtn.textContent = '⇄';

        const minBtn = document.createElement('button');
        minBtn.className = 'icon-btn';
        minBtn.type = 'button';
        minBtn.title = 'Thu gọn';
        minBtn.textContent = '—';

        hdActions.appendChild(snapBtn);
        hdActions.appendChild(minBtn);
        hd.appendChild(hdLeft);
        hd.appendChild(hdActions);
        panel.appendChild(hd);

        // Body
        const bd = document.createElement('div');
        bd.className = 'bd';

        // 1. Kiểu bài viết + Giọng văn & Ngôn ngữ
        const fPreset = document.createElement('div');
        fPreset.className = 'fld';
        const lPreset = document.createElement('label');
        lPreset.textContent = '1. Kiểu bài viết';
        const selPreset = document.createElement('select');
        for (const grp of PRESET_GROUPS) {
            const og = document.createElement('optgroup');
            og.label = grp.group;
            for (const [k, v] of Object.entries(grp.items)) {
                const opt = document.createElement('option');
                opt.value = k;
                opt.textContent = v.label;
                og.appendChild(opt);
            }
            selPreset.appendChild(og);
        }
        const rawSavedPreset = savedState.preset || 'corp_news';
        const mappedPreset = LEGACY_PRESET_MAP[rawSavedPreset] || rawSavedPreset;
        selPreset.value = PRESETS[mappedPreset] ? mappedPreset : 'corp_news';

        const subRow = document.createElement('div');
        subRow.className = 'row';
        subRow.style.marginTop = '6px';

        const selTone = document.createElement('select');
        selTone.title = 'Giọng văn';
        selTone.style.flex = '1.2';
        for (const [k, v] of Object.entries(TONES)) {
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = 'Giọng: ' + v.label;
            selTone.appendChild(opt);
        }
        selTone.value = TONES[savedState.tone] ? savedState.tone : 'auto';

        const selLang = document.createElement('select');
        selLang.title = 'Ngôn ngữ bài viết';
        selLang.style.flex = '0.9';
        for (const [k, v] of Object.entries(LANGUAGES)) {
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = v.label;
            selLang.appendChild(opt);
        }
        selLang.value = LANGUAGES[savedState.lang] ? savedState.lang : 'vi';

        subRow.appendChild(selTone);
        subRow.appendChild(selLang);

        fPreset.appendChild(lPreset);
        fPreset.appendChild(selPreset);
        fPreset.appendChild(subRow);
        bd.appendChild(fPreset);

        // 2. Prompt chính + Prompt Templates
        const fPrompt = document.createElement('div');
        fPrompt.className = 'fld';
        const lPrompt = document.createElement('label');
        const lPromptTitle = document.createElement('span');
        lPromptTitle.textContent = '2. Yêu cầu / Chủ đề bài viết *';
        const lPromptActions = document.createElement('span');
        lPromptActions.className = 'fld-actions';

        const tplSaveOpenBtn = document.createElement('button');
        tplSaveOpenBtn.className = 'mini-btn';
        tplSaveOpenBtn.type = 'button';
        tplSaveOpenBtn.textContent = '💾 Lưu mẫu';
        tplSaveOpenBtn.title = 'Lưu nội dung ô Yêu cầu hiện tại thành Prompt template';

        const tplMgrOpenBtn = document.createElement('button');
        tplMgrOpenBtn.className = 'mini-btn';
        tplMgrOpenBtn.type = 'button';
        tplMgrOpenBtn.textContent = '⚙ Mẫu';
        tplMgrOpenBtn.title = 'Quản lý, xuất và nhập file JSON Prompt template';

        lPromptActions.appendChild(tplSaveOpenBtn);
        lPromptActions.appendChild(tplMgrOpenBtn);
        lPrompt.appendChild(lPromptTitle);
        lPrompt.appendChild(lPromptActions);

        const tplBar = document.createElement('div');
        tplBar.className = 'tpl-bar';
        const selTemplate = document.createElement('select');
        selTemplate.title = 'Chọn Prompt template đã lưu';
        tplBar.appendChild(selTemplate);

        // Inline box: Lưu mẫu nhanh
        const tplSaveBox = document.createElement('div');
        tplSaveBox.className = 'tpl-box';
        const tplSaveRow = document.createElement('div');
        tplSaveRow.className = 'row';
        const tplNameInput = document.createElement('input');
        tplNameInput.type = 'text';
        tplNameInput.placeholder = 'Đặt tên Prompt template...';
        tplNameInput.style.flex = '1';
        tplNameInput.style.padding = '5px 8px';
        tplNameInput.style.fontSize = '12px';
        const tplSaveConfirmBtn = document.createElement('button');
        tplSaveConfirmBtn.className = 'mini-btn primary';
        tplSaveConfirmBtn.type = 'button';
        tplSaveConfirmBtn.textContent = 'Lưu';
        const tplSaveCancelBtn = document.createElement('button');
        tplSaveCancelBtn.className = 'mini-btn';
        tplSaveCancelBtn.type = 'button';
        tplSaveCancelBtn.textContent = 'Hủy';
        tplSaveRow.appendChild(tplNameInput);
        tplSaveRow.appendChild(tplSaveConfirmBtn);
        tplSaveRow.appendChild(tplSaveCancelBtn);
        const tplSaveHint = document.createElement('div');
        tplSaveHint.className = 'hint';
        tplSaveHint.textContent = 'Chỉ lưu nội dung ô Yêu cầu / Prompt (nhập trùng tên sẽ cập nhật mẫu cũ).';
        tplSaveBox.appendChild(tplSaveRow);
        tplSaveBox.appendChild(tplSaveHint);

        // Inline drawer: Quản lý + Export / Import JSON
        const tplMgrBox = document.createElement('div');
        tplMgrBox.className = 'tpl-box';
        const tplMgrHd = document.createElement('div');
        tplMgrHd.className = 'tpl-box-hd';
        const tplMgrTitle = document.createElement('span');
        tplMgrTitle.textContent = 'Quản lý Prompt template';
        const tplMgrBtns = document.createElement('span');
        tplMgrBtns.className = 'fld-actions';

        const tplExportBtn = document.createElement('button');
        tplExportBtn.className = 'mini-btn';
        tplExportBtn.type = 'button';
        tplExportBtn.textContent = '⬆ Xuất JSON';
        tplExportBtn.title = 'Xuất toàn bộ Prompt template ra file .json';

        const tplImportBtn = document.createElement('button');
        tplImportBtn.className = 'mini-btn';
        tplImportBtn.type = 'button';
        tplImportBtn.textContent = '⬇ Nhập JSON';
        tplImportBtn.title = 'Nhập Prompt template từ file .json (gộp an toàn, không xóa mẫu cũ)';

        const tplImportInput = document.createElement('input');
        tplImportInput.type = 'file';
        tplImportInput.accept = '.json,application/json';
        tplImportInput.style.display = 'none';

        const tplMgrCloseBtn = document.createElement('button');
        tplMgrCloseBtn.className = 'mini-btn';
        tplMgrCloseBtn.type = 'button';
        tplMgrCloseBtn.textContent = '×';
        tplMgrCloseBtn.title = 'Đóng';

        tplMgrBtns.appendChild(tplExportBtn);
        tplMgrBtns.appendChild(tplImportBtn);
        tplMgrBtns.appendChild(tplMgrCloseBtn);
        tplMgrHd.appendChild(tplMgrTitle);
        tplMgrHd.appendChild(tplMgrBtns);

        const tplListEl = document.createElement('div');
        tplListEl.className = 'tpl-list';

        tplMgrBox.appendChild(tplImportInput);
        tplMgrBox.appendChild(tplMgrHd);
        tplMgrBox.appendChild(tplListEl);

        const taPrompt = document.createElement('textarea');
        taPrompt.rows = 4;
        taPrompt.placeholder = 'Ví dụ: Viết bài chia sẻ kinh nghiệm làm việc hiệu quả... hoặc bài ra mắt dịch vụ mới của công ty...';
        taPrompt.value = savedState.prompt || '';
        fPrompt.appendChild(lPrompt);
        fPrompt.appendChild(tplBar);
        fPrompt.appendChild(tplSaveBox);
        fPrompt.appendChild(tplMgrBox);
        fPrompt.appendChild(taPrompt);
        bd.appendChild(fPrompt);

        // 3. Context tham khảo + Đính kèm nội dung bài đang mở + Đính kèm file
        const fCtx = document.createElement('div');
        fCtx.className = 'fld';
        const lCtx = document.createElement('label');
        lCtx.textContent = '3. Thông tin nền / Context';
        const spCtx = document.createElement('span');
        spCtx.className = 'hint';
        spCtx.textContent = '(tùy chọn)';
        lCtx.appendChild(spCtx);
        const taCtx = document.createElement('textarea');
        taCtx.rows = 3;
        taCtx.placeholder = 'Dán ghi chú tính năng, số liệu hoặc đính kèm file bên dưới...';
        taCtx.value = savedState.context || '';

        // Hộp đính kèm nội dung bài đang soạn thảo làm Context (Kiểu C)
        const postCtxBox = document.createElement('div');
        postCtxBox.className = 'post-ctx-box';
        const postCtxTop = document.createElement('div');
        postCtxTop.className = 'post-ctx-top';

        const postCtxLabel = document.createElement('label');
        postCtxLabel.className = 'chk';
        const chkAttachPost = document.createElement('input');
        chkAttachPost.type = 'checkbox';
        chkAttachPost.checked = Boolean(savedState.attachCurrentPost);
        const postCtxSpan = document.createElement('span');
        postCtxSpan.textContent = 'Đính kèm bài đang mở làm Context';
        postCtxLabel.appendChild(chkAttachPost);
        postCtxLabel.appendChild(postCtxSpan);

        const selPostCtxFormat = document.createElement('select');
        selPostCtxFormat.className = 'post-ctx-fmt';
        selPostCtxFormat.title = 'Định dạng trích xuất nội dung bài hiện tại';
        const optPostHtml = document.createElement('option');
        optPostHtml.value = 'html';
        optPostHtml.textContent = 'Giữ HTML';
        const optPostText = document.createElement('option');
        optPostText.value = 'text';
        optPostText.textContent = 'Text thuần';
        selPostCtxFormat.appendChild(optPostHtml);
        selPostCtxFormat.appendChild(optPostText);
        selPostCtxFormat.value = savedState.currentPostFormat === 'text' ? 'text' : 'html';

        postCtxTop.appendChild(postCtxLabel);
        postCtxTop.appendChild(selPostCtxFormat);

        const postCtxStatus = document.createElement('div');
        postCtxStatus.className = 'post-ctx-status';
        const postCtxStatusText = document.createElement('span');
        postCtxStatusText.className = 'post-ctx-status-text';
        const postCtxRefreshBtn = document.createElement('button');
        postCtxRefreshBtn.className = 'mini-btn';
        postCtxRefreshBtn.type = 'button';
        postCtxRefreshBtn.textContent = '↻';
        postCtxRefreshBtn.title = 'Đọc lại nội dung bài đang mở';
        postCtxStatus.appendChild(postCtxStatusText);
        postCtxStatus.appendChild(postCtxRefreshBtn);

        postCtxBox.appendChild(postCtxTop);
        postCtxBox.appendChild(postCtxStatus);

        const attachBar = document.createElement('div');
        attachBar.className = 'attach-bar';
        const attachTop = document.createElement('div');
        attachTop.className = 'attach-top';

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.multiple = true;
        fileInput.accept = '.txt,.md,.markdown,.csv,.tsv,.json,.xml,.yaml,.yml,.log,.html,.htm,.docx,.odt,.ods,.pdf,.png,.jpg,.jpeg,.webp,.py,.js,.sql';
        fileInput.style.display = 'none';

        const attachBtn = document.createElement('button');
        attachBtn.className = 'btn-secondary';
        attachBtn.type = 'button';
        attachBtn.textContent = '📎 Đính kèm file';

        const clearFilesBtn = document.createElement('button');
        clearFilesBtn.className = 'btn-secondary';
        clearFilesBtn.type = 'button';
        clearFilesBtn.textContent = 'Xóa hết';
        clearFilesBtn.style.display = 'none';

        const attachHint = document.createElement('span');
        attachHint.className = 'attach-hint';
        attachHint.textContent = 'Kéo thả hoặc chọn file (.txt, .md, .docx, .odt, .pdf, ảnh)';

        attachTop.appendChild(attachBtn);
        attachTop.appendChild(attachHint);
        attachTop.appendChild(clearFilesBtn);

        const fileChips = document.createElement('div');
        fileChips.className = 'file-chips';

        attachBar.appendChild(fileInput);
        attachBar.appendChild(attachTop);
        attachBar.appendChild(fileChips);

        fCtx.appendChild(lCtx);
        fCtx.appendChild(taCtx);
        fCtx.appendChild(postCtxBox);
        fCtx.appendChild(attachBar);
        bd.appendChild(fCtx);

        // Tùy chọn chèn vào Blogger
        const chkBox = document.createElement('div');
        chkBox.className = 'chk-row';

        const mkChk = (text, checked) => {
            const lb = document.createElement('label');
            lb.className = 'chk';
            const inp = document.createElement('input');
            inp.type = 'checkbox';
            inp.checked = checked;
            const sp = document.createElement('span');
            sp.textContent = text;
            lb.appendChild(inp);
            lb.appendChild(sp);
            return { lb, inp };
        };

        const cTitle = mkChk('Tự điền Tiêu đề, Nhãn & Mô tả tìm kiếm', savedState.autoTitle !== false);
        const cPermalink = mkChk('Tự điền Custom Permalink từ Tiêu đề', savedState.autoPermalink !== false);
        const cHtmlView = mkChk('Tự động bật HTML View để điền mã HTML', savedState.autoHtmlView !== false);
        const cReplace = mkChk('Thay thế toàn bộ nội dung bài đang mở', savedState.replaceBody !== false);
        chkBox.appendChild(cTitle.lb);
        chkBox.appendChild(cPermalink.lb);
        chkBox.appendChild(cHtmlView.lb);
        chkBox.appendChild(cReplace.lb);
        bd.appendChild(chkBox);

        // 4. Chọn Web AI đang mở (ngay trên nút Write)
        const fPlat = document.createElement('div');
        fPlat.className = 'fld';
        const lPlat = document.createElement('label');
        lPlat.textContent = '4. Chọn Web AI đang mở';
        const refreshBtn = document.createElement('button');
        refreshBtn.className = 'btn-secondary';
        refreshBtn.type = 'button';
        refreshBtn.textContent = '↻ Làm mới';
        refreshBtn.style.padding = '2px 8px';
        lPlat.appendChild(refreshBtn);

        const selPlat = document.createElement('select');
        const quickLinks = document.createElement('div');
        quickLinks.className = 'quick-links';
        fPlat.appendChild(lPlat);
        fPlat.appendChild(selPlat);
        fPlat.appendChild(quickLinks);
        bd.appendChild(fPlat);

        // 6. Nút Write, Hủy & Tạo Permalink nhanh từ Title hiện tại
        const btnRow = document.createElement('div');
        btnRow.className = 'row';
        const writeBtn = document.createElement('button');
        writeBtn.className = 'btn-primary';
        writeBtn.type = 'button';
        writeBtn.textContent = '✨ Write (Gửi Web AI viết bài)';

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn-danger';
        cancelBtn.type = 'button';
        cancelBtn.textContent = 'Hủy';
        cancelBtn.style.display = 'none';

        btnRow.appendChild(writeBtn);
        btnRow.appendChild(cancelBtn);
        bd.appendChild(btnRow);

        const quickToolsRow = document.createElement('div');
        quickToolsRow.className = 'row';
        const permalinkBtn = document.createElement('button');
        permalinkBtn.className = 'btn-secondary';
        permalinkBtn.type = 'button';
        permalinkBtn.style.width = '100%';
        permalinkBtn.textContent = '🔗 Tạo Custom Permalink từ Title hiện tại';
        permalinkBtn.title = 'Chuyển tiêu đề hiện tại thành slug không dấu (nối bằng "-") và điền vào Custom Permalink';
        quickToolsRow.appendChild(permalinkBtn);
        bd.appendChild(quickToolsRow);

        // Status box
        const statusBox = document.createElement('div');
        statusBox.className = 'status-box';
        bd.appendChild(statusBox);

        // Nút chèn lại kết quả gần nhất
        const previewActions = document.createElement('div');
        previewActions.className = 'preview-actions';
        const reinsertBtn = document.createElement('button');
        reinsertBtn.className = 'btn-secondary';
        reinsertBtn.type = 'button';
        reinsertBtn.style.flex = '1';
        reinsertBtn.textContent = '↻ Chèn lại vào bài viết';
        const copyHtmlBtn = document.createElement('button');
        copyHtmlBtn.className = 'btn-secondary';
        copyHtmlBtn.type = 'button';
        copyHtmlBtn.textContent = 'Copy HTML';
        previewActions.appendChild(reinsertBtn);
        previewActions.appendChild(copyHtmlBtn);
        bd.appendChild(previewActions);

        panel.appendChild(bd);
        wrap.appendChild(fab);
        wrap.appendChild(panel);
        shadow.appendChild(wrap);
        document.body.appendChild(hostEl);

        uiEls = {
            fab, panel, selPlat, quickLinks, selPreset, selTone, selLang, selTemplate, taPrompt, taCtx,
            chkAttachPost, selPostCtxFormat, postCtxStatus, postCtxStatusText,
            fileInput, attachBar, attachBtn, clearFilesBtn, fileChips, attachHint,
            chkAutoTitle: cTitle.inp, chkAutoPermalink: cPermalink.inp, chkAutoHtmlView: cHtmlView.inp, chkReplace: cReplace.inp,
            writeBtn, cancelBtn, permalinkBtn, statusBox, previewActions, reinsertBtn, copyHtmlBtn
        };

        // --- LOGIC QUẢN LÝ PROMPT TEMPLATES ---
        let selectedTemplateId = savedState.selectedTemplateId || '';
        let editingTemplateId = null;

        function renderTemplateSelect() {
            const templates = loadPromptTemplates();
            while (selTemplate.firstChild) selTemplate.removeChild(selTemplate.firstChild);

            const placeholderOpt = document.createElement('option');
            placeholderOpt.value = '';
            placeholderOpt.textContent = templates.length
                ? `— Chọn Prompt template (${templates.length}) —`
                : '— Chưa có Prompt template (bấm Lưu mẫu) —';
            selTemplate.appendChild(placeholderOpt);

            let hasSelected = false;
            for (const tpl of templates) {
                const opt = document.createElement('option');
                opt.value = tpl.id;
                opt.textContent = tpl.name;
                selTemplate.appendChild(opt);
                if (tpl.id === selectedTemplateId) hasSelected = true;
            }
            if (!hasSelected) selectedTemplateId = '';
            selTemplate.value = selectedTemplateId;
        }

        function updateSaveConfirmLabel() {
            const nameVal = (tplNameInput.value || '').replace(/\s+/g, ' ').trim().toLowerCase();
            const exists = Boolean(nameVal) && loadPromptTemplates().some((t) => t.name.toLowerCase() === nameVal);
            tplSaveConfirmBtn.textContent = exists ? 'Cập nhật' : 'Lưu mới';
        }

        function renderTemplateManager() {
            const templates = loadPromptTemplates();
            tplMgrTitle.textContent = `Quản lý Prompt template (${templates.length})`;
            while (tplListEl.firstChild) tplListEl.removeChild(tplListEl.firstChild);

            if (!templates.length) {
                const empty = document.createElement('div');
                empty.className = 'tpl-empty';
                empty.textContent = 'Chưa có mẫu nào. Nhập nội dung vào ô Yêu cầu rồi bấm "💾 Lưu mẫu", hoặc bấm "⬇ Nhập JSON".';
                tplListEl.appendChild(empty);
                return;
            }

            for (const tpl of templates) {
                const item = document.createElement('div');
                item.className = 'tpl-item';

                if (editingTemplateId === tpl.id) {
                    const editName = document.createElement('input');
                    editName.type = 'text';
                    editName.value = tpl.name;
                    editName.placeholder = 'Tên mẫu...';
                    editName.style.padding = '5px 8px';
                    editName.style.fontSize = '12px';

                    const editPrompt = document.createElement('textarea');
                    editPrompt.rows = 3;
                    editPrompt.value = tpl.prompt;
                    editPrompt.style.fontSize = '12px';

                    const editRow = document.createElement('div');
                    editRow.className = 'fld-actions';
                    editRow.style.justifyContent = 'flex-end';

                    const saveEditBtn = document.createElement('button');
                    saveEditBtn.className = 'mini-btn primary';
                    saveEditBtn.type = 'button';
                    saveEditBtn.textContent = 'Lưu';
                    saveEditBtn.addEventListener('click', () => {
                        const nextName = (editName.value || '').replace(/\s+/g, ' ').trim();
                        const nextPrompt = (editPrompt.value || '').trim();
                        if (!nextName || !nextPrompt) {
                            setStatus('Tên mẫu và nội dung Prompt không được để trống.', 'err');
                            return;
                        }
                        const list = loadPromptTemplates();
                        const dup = list.find((x) => x.id !== tpl.id && x.name.toLowerCase() === nextName.toLowerCase());
                        if (dup) {
                            setStatus(`Đã tồn tại mẫu tên "${dup.name}". Vui lòng chọn tên khác.`, 'err');
                            return;
                        }
                        const updated = list.map((x) => x.id === tpl.id
                            ? { ...x, name: nextName, prompt: nextPrompt, updatedAt: Date.now() }
                            : x);
                        savePromptTemplates(updated);
                        editingTemplateId = null;
                        renderTemplateSelect();
                        renderTemplateManager();
                        setStatus(`Đã cập nhật mẫu "${nextName}" ✓`, 'ok');
                    });

                    const cancelEditBtn = document.createElement('button');
                    cancelEditBtn.className = 'mini-btn';
                    cancelEditBtn.type = 'button';
                    cancelEditBtn.textContent = 'Hủy';
                    cancelEditBtn.addEventListener('click', () => {
                        editingTemplateId = null;
                        renderTemplateManager();
                    });

                    editRow.appendChild(saveEditBtn);
                    editRow.appendChild(cancelEditBtn);
                    item.appendChild(editName);
                    item.appendChild(editPrompt);
                    item.appendChild(editRow);
                    tplListEl.appendChild(item);
                    continue;
                }

                const top = document.createElement('div');
                top.className = 'tpl-item-top';
                const nm = document.createElement('span');
                nm.className = 'tpl-item-name';
                nm.textContent = tpl.name;
                nm.title = tpl.name;

                const acts = document.createElement('span');
                acts.className = 'fld-actions';

                const useBtn = document.createElement('button');
                useBtn.className = 'mini-btn primary';
                useBtn.type = 'button';
                useBtn.textContent = 'Dùng';
                useBtn.title = 'Thay nội dung ô Yêu cầu bằng mẫu này';
                useBtn.addEventListener('click', () => {
                    taPrompt.value = tpl.prompt;
                    selectedTemplateId = tpl.id;
                    selTemplate.value = tpl.id;
                    tplMgrBox.classList.remove('show');
                    saveUiState({ selectedTemplateId });
                    setStatus(`Đã nạp Prompt template "${tpl.name}" ✓`, 'ok');
                });

                const appendBtn = document.createElement('button');
                appendBtn.className = 'mini-btn';
                appendBtn.type = 'button';
                appendBtn.textContent = '+Nối';
                appendBtn.title = 'Nối thêm mẫu này vào cuối ô Yêu cầu hiện tại';
                appendBtn.addEventListener('click', () => {
                    const cur = (taPrompt.value || '').trim();
                    taPrompt.value = cur ? (cur + '\n\n' + tpl.prompt) : tpl.prompt;
                    saveUiState();
                    setStatus(`Đã nối thêm mẫu "${tpl.name}" vào ô Yêu cầu ✓`, 'ok');
                });

                const editBtn = document.createElement('button');
                editBtn.className = 'mini-btn';
                editBtn.type = 'button';
                editBtn.textContent = 'Sửa';
                editBtn.addEventListener('click', () => {
                    editingTemplateId = tpl.id;
                    renderTemplateManager();
                });

                let confirmDelTimer = null;
                const delBtn = document.createElement('button');
                delBtn.className = 'mini-btn';
                delBtn.type = 'button';
                delBtn.textContent = 'Xóa';
                delBtn.addEventListener('click', () => {
                    if (delBtn.dataset.armed === '1') {
                        if (confirmDelTimer) clearTimeout(confirmDelTimer);
                        const next = loadPromptTemplates().filter((x) => x.id !== tpl.id);
                        savePromptTemplates(next);
                        if (selectedTemplateId === tpl.id) selectedTemplateId = '';
                        saveUiState({ selectedTemplateId });
                        renderTemplateSelect();
                        renderTemplateManager();
                        setStatus(`Đã xóa Prompt template "${tpl.name}".`, 'ok');
                        return;
                    }
                    delBtn.dataset.armed = '1';
                    delBtn.textContent = 'Xóa?';
                    delBtn.classList.add('danger');
                    confirmDelTimer = setTimeout(() => {
                        delBtn.dataset.armed = '';
                        delBtn.textContent = 'Xóa';
                        delBtn.classList.remove('danger');
                    }, 3000);
                });

                acts.appendChild(useBtn);
                acts.appendChild(appendBtn);
                acts.appendChild(editBtn);
                acts.appendChild(delBtn);
                top.appendChild(nm);
                top.appendChild(acts);

                const prev = document.createElement('div');
                prev.className = 'tpl-item-preview';
                prev.textContent = tpl.prompt.replace(/\s+/g, ' ');
                prev.title = tpl.prompt;

                item.appendChild(top);
                item.appendChild(prev);
                tplListEl.appendChild(item);
            }
        }

        function syncTemplatesUi() {
            renderTemplateSelect();
            if (tplMgrBox.classList.contains('show')) {
                renderTemplateManager();
            }
        }

        function commitSaveCurrentPromptAsTemplate() {
            const promptText = (taPrompt.value || '').trim();
            const nameVal = (tplNameInput.value || '').replace(/\s+/g, ' ').trim();
            if (!promptText) {
                setStatus('Ô Yêu cầu / Chủ đề đang trống, chưa có nội dung để lưu mẫu.', 'err');
                taPrompt.focus();
                return;
            }
            if (!nameVal) {
                setStatus('Vui lòng nhập tên cho Prompt template.', 'err');
                tplNameInput.focus();
                return;
            }

            const list = loadPromptTemplates();
            const idx = list.findIndex((t) => t.name.toLowerCase() === nameVal.toLowerCase());
            let targetId = '';
            let actionMsg = '';
            if (idx !== -1) {
                targetId = list[idx].id;
                list[idx] = { ...list[idx], name: nameVal, prompt: promptText, updatedAt: Date.now() };
                actionMsg = `Đã cập nhật Prompt template "${nameVal}" ✓`;
            } else {
                targetId = makePromptTemplateId();
                list.push({ id: targetId, name: nameVal, prompt: promptText, updatedAt: Date.now() });
                actionMsg = `Đã lưu Prompt template "${nameVal}" ✓`;
            }

            savePromptTemplates(list);
            selectedTemplateId = targetId;
            tplSaveBox.classList.remove('show');
            saveUiState({ selectedTemplateId });
            syncTemplatesUi();
            setStatus(actionMsg, 'ok');
        }

        selTemplate.addEventListener('change', () => {
            selectedTemplateId = selTemplate.value || '';
            saveUiState({ selectedTemplateId });
            if (!selectedTemplateId) return;
            const found = loadPromptTemplates().find((t) => t.id === selectedTemplateId);
            if (found) {
                taPrompt.value = found.prompt;
                saveUiState({ selectedTemplateId });
                setStatus(`Đã nạp Prompt template "${found.name}" ✓`, 'ok');
            }
        });

        tplSaveOpenBtn.addEventListener('click', () => {
            if (tplSaveBox.classList.contains('show')) {
                tplSaveBox.classList.remove('show');
                return;
            }
            if (!(taPrompt.value || '').trim()) {
                setStatus('Hãy nhập nội dung vào ô Yêu cầu / Chủ đề trước khi bấm Lưu mẫu.', 'err');
                taPrompt.focus();
                return;
            }
            tplMgrBox.classList.remove('show');
            const curTpl = loadPromptTemplates().find((t) => t.id === selectedTemplateId);
            tplNameInput.value = curTpl ? curTpl.name : '';
            updateSaveConfirmLabel();
            tplSaveBox.classList.add('show');
            tplNameInput.focus();
            tplNameInput.select();
        });

        tplNameInput.addEventListener('input', updateSaveConfirmLabel);
        tplNameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                commitSaveCurrentPromptAsTemplate();
            } else if (e.key === 'Escape') {
                tplSaveBox.classList.remove('show');
            }
        });
        tplSaveConfirmBtn.addEventListener('click', commitSaveCurrentPromptAsTemplate);
        tplSaveCancelBtn.addEventListener('click', () => tplSaveBox.classList.remove('show'));

        tplMgrOpenBtn.addEventListener('click', () => {
            const willShow = !tplMgrBox.classList.contains('show');
            tplSaveBox.classList.remove('show');
            editingTemplateId = null;
            tplMgrBox.classList.toggle('show', willShow);
            if (willShow) renderTemplateManager();
        });
        tplMgrCloseBtn.addEventListener('click', () => {
            editingTemplateId = null;
            tplMgrBox.classList.remove('show');
        });

        tplExportBtn.addEventListener('click', () => {
            const list = loadPromptTemplates();
            if (!list.length) {
                setStatus('Chưa có Prompt template nào để xuất file JSON.', 'err');
                return;
            }
            const count = exportPromptTemplatesJson(list);
            setStatus(`Đã xuất ${count} Prompt template ra file .json ✓`, 'ok');
        });

        tplImportBtn.addEventListener('click', () => tplImportInput.click());
        tplImportInput.addEventListener('change', async () => {
            const file = tplImportInput.files && tplImportInput.files[0];
            tplImportInput.value = '';
            if (!file) return;
            try {
                const rawText = await file.text();
                const incoming = parseImportedTemplatesJson(rawText);
                const { templates: merged, added, updated } = mergeImportedTemplates(loadPromptTemplates(), incoming);
                savePromptTemplates(merged);
                editingTemplateId = null;
                syncTemplatesUi();
                const parts = [];
                if (added) parts.push(`thêm ${added} mẫu mới`);
                if (updated) parts.push(`cập nhật ${updated} mẫu`);
                setStatus(`Nhập JSON thành công (${parts.join(', ') || 'không có thay đổi'}) ✓`, 'ok');
            } catch (err) {
                setStatus('Không thể nhập file JSON: ' + (err && err.message ? err.message : 'Lỗi không xác định'), 'err');
            }
        });

        renderTemplateSelect();
        uiEls.syncTemplatesUi = syncTemplatesUi;

        // --- LOGIC TRẠNG THÁI ĐÍNH KÈM NỘI DUNG BÀI ĐANG MỞ (KIỂU C) ---
        function formatCharCountShort(len) {
            if (len >= 1000) return `${(len / 1000).toFixed(1)}k`;
            return String(len);
        }

        function refreshPostContextStatus(silent = false) {
            if (!chkAttachPost.checked) {
                postCtxStatus.className = 'post-ctx-status';
                return null;
            }
            const snap = readCurrentBloggerPost(selPostCtxFormat.value);
            if (snap.hasContent) {
                const metaBits = [];
                if (snap.sourceMode) metaBits.push(snap.sourceMode);
                if (snap.title) metaBits.push('có Tiêu đề');
                if (snap.strippedBase64Count > 0) metaBits.push(`ẩn ${snap.strippedBase64Count} ảnh base64`);
                if (snap.truncated) metaBits.push('đã cắt bớt');
                const metaSuffix = metaBits.length ? ` (${metaBits.join(' · ')})` : '';
                const wordPart = snap.wordCount > 0 ? ` · ~${snap.wordCount.toLocaleString()} từ` : '';
                postCtxStatusText.textContent = `📄 Đã nhận ~${formatCharCountShort(snap.charCount)} ký tự${wordPart}${metaSuffix}`;
                postCtxStatus.className = 'post-ctx-status show ok';
            } else {
                postCtxStatusText.textContent = '⚠ Chưa thấy nội dung bài viết đang mở (sẽ tự đọc lại khi bấm Write).';
                postCtxStatus.className = 'post-ctx-status show warn';
            }
            if (!silent) {
                setStatus(
                    snap.hasContent
                        ? `Đã cập nhật bài đang mở (${formatCharCountShort(snap.charCount)} ký tự, định dạng ${snap.format === 'html' ? 'HTML' : 'Text thuần'}).`
                        : 'Bài đang mở hiện chưa có nội dung để đính kèm.',
                    snap.hasContent ? 'ok' : ''
                );
            }
            return snap;
        }

        chkAttachPost.addEventListener('change', () => {
            saveUiState();
            refreshPostContextStatus(true);
        });
        selPostCtxFormat.addEventListener('change', () => {
            saveUiState();
            refreshPostContextStatus(true);
        });
        postCtxRefreshBtn.addEventListener('click', () => refreshPostContextStatus(false));

        refreshPostContextStatus(true);
        uiEls.refreshPostContextStatus = refreshPostContextStatus;

        let attachedFiles = [];

        function renderFileChips() {
            while (fileChips.firstChild) fileChips.removeChild(fileChips.firstChild);
            clearFilesBtn.style.display = attachedFiles.length ? 'inline-block' : 'none';
            attachHint.style.display = attachedFiles.length ? 'none' : 'inline';

            for (const f of attachedFiles) {
                const chip = document.createElement('div');
                chip.className = 'file-chip';

                const nm = document.createElement('span');
                nm.className = 'file-chip-name';
                nm.textContent = f.name;
                nm.title = f.name;

                const meta = document.createElement('span');
                meta.className = 'file-chip-meta';
                const platProfile = getWebAiPromptProfile(selPlat.value);
                const fullLen = (f.fullText || f.text || '').length;
                const willUploadDirectly = platProfile.supportsFileAttach && (
                    f.kind !== 'text' || f.truncated || fullLen > platProfile.maxInlineTextChars
                );
                meta.textContent = willUploadDirectly
                    ? `${formatFileSize(f.size)} · đính kèm tệp`
                    : (f.kind === 'text'
                        ? `${formatFileSize(f.size)} · ${(f.text.length / 1000).toFixed(1)}k chữ${f.truncated ? ' (cắt)' : ''}`
                        : `${formatFileSize(f.size)} · tệp`);

                const del = document.createElement('button');
                del.className = 'file-chip-del';
                del.type = 'button';
                del.textContent = '×';
                del.title = 'Gỡ file';
                del.addEventListener('click', () => {
                    attachedFiles = attachedFiles.filter((item) => item.id !== f.id);
                    renderFileChips();
                });

                chip.appendChild(nm);
                chip.appendChild(meta);
                chip.appendChild(del);
                fileChips.appendChild(chip);
            }
        }

        async function handleIncomingFiles(fileList) {
            if (!fileList || !fileList.length) return;
            for (const file of Array.from(fileList)) {
                try {
                    const parsed = await processAttachedFile(file);
                    attachedFiles.push(parsed);
                    renderFileChips();
                    setStatus(`Đã đính kèm "${file.name}" (${parsed.kind === 'text' ? 'đã trích xuất văn bản' : 'sẽ tải lên Web AI'}).`, 'ok');
                } catch (err) {
                    setStatus(err && err.message ? err.message : ('Không thể đọc file ' + file.name), 'err');
                }
            }
        }

        attachBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', async () => {
            await handleIncomingFiles(fileInput.files);
            fileInput.value = '';
        });
        clearFilesBtn.addEventListener('click', () => {
            attachedFiles = [];
            renderFileChips();
        });

        [taCtx, attachBar].forEach((zone) => {
            zone.addEventListener('dragover', (e) => {
                e.preventDefault();
                attachBar.classList.add('dragover');
            });
            zone.addEventListener('dragleave', () => attachBar.classList.remove('dragover'));
            zone.addEventListener('drop', async (e) => {
                e.preventDefault();
                attachBar.classList.remove('dragover');
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                    await handleIncomingFiles(e.dataTransfer.files);
                }
            });
        });

        uiEls.getAttachedFiles = () => attachedFiles;
        uiEls.renderFileChips = renderFileChips;

        function saveUiState(extra = {}) {
            try {
                const cur = GM_getValue(DRAFT_UI_KEY, {});
                GM_setValue(DRAFT_UI_KEY, {
                    ...cur,
                    platform: selPlat.value,
                    preset: selPreset.value,
                    tone: selTone.value,
                    lang: selLang.value,
                    prompt: taPrompt.value,
                    context: taCtx.value,
                    selectedTemplateId,
                    attachCurrentPost: chkAttachPost.checked,
                    currentPostFormat: selPostCtxFormat.value,
                    autoTitle: cTitle.inp.checked,
                    autoPermalink: cPermalink.inp.checked,
                    autoHtmlView: cHtmlView.inp.checked,
                    replaceBody: cReplace.inp.checked,
                    ...extra
                });
            } catch (_) {}
        }

        function applyHostPosition(left, top) {
            const margin = 8;
            const rect = hostEl.getBoundingClientRect();
            const w = rect.width || 360;
            const h = rect.height || 120;
            const maxL = Math.max(margin, window.innerWidth - w - margin);
            const maxT = Math.max(margin, window.innerHeight - h - margin);
            const clampedL = Math.min(Math.max(margin, left), maxL);
            const clampedT = Math.min(Math.max(margin, top), maxT);
            hostEl.style.left = clampedL + 'px';
            hostEl.style.top = clampedT + 'px';
            hostEl.style.right = 'auto';
            hostEl.style.bottom = 'auto';
            return { posLeft: clampedL, posTop: clampedT };
        }

        // Khôi phục vị trí đã lưu (mặc định bên trái để không che nút Publish ở góc phải trên)
        if (typeof savedState.posLeft === 'number' && typeof savedState.posTop === 'number') {
            applyHostPosition(savedState.posLeft, savedState.posTop);
        } else {
            applyHostPosition(16, 116);
        }

        let fabDraggedRecently = false;

        function makeDraggable(handleEl, isFab) {
            let dragging = false;
            let startX = 0, startY = 0, startLeft = 0, startTop = 0, moved = false;

            handleEl.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                if (e.target && e.target.closest && e.target.closest('.icon-btn')) return;

                const rect = hostEl.getBoundingClientRect();
                dragging = true;
                moved = false;
                startX = e.clientX;
                startY = e.clientY;
                startLeft = rect.left;
                startTop = rect.top;
                handleEl.classList.add('dragging');
                try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}
            });

            handleEl.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;
                if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
                if (!moved) return;
                applyHostPosition(startLeft + dx, startTop + dy);
            });

            const finishDrag = (e) => {
                if (!dragging) return;
                dragging = false;
                handleEl.classList.remove('dragging');
                try { handleEl.releasePointerCapture(e.pointerId); } catch (_) {}
                if (moved) {
                    if (isFab) {
                        fabDraggedRecently = true;
                        setTimeout(() => { fabDraggedRecently = false; }, 120);
                    }
                    const rect = hostEl.getBoundingClientRect();
                    saveUiState({ posLeft: Math.round(rect.left), posTop: Math.round(rect.top) });
                }
            };

            handleEl.addEventListener('pointerup', finishDrag);
            handleEl.addEventListener('pointercancel', finishDrag);
        }

        makeDraggable(hd, false);
        makeDraggable(fab, true);

        snapBtn.addEventListener('click', () => {
            const rect = hostEl.getBoundingClientRect();
            const isCurrentlyLeft = rect.left < (window.innerWidth - rect.width) / 2;
            const targetLeft = isCurrentlyLeft ? (window.innerWidth - rect.width - 16) : 16;
            const targetTop = isCurrentlyLeft ? 128 : 116;
            const pos = applyHostPosition(targetLeft, targetTop);
            saveUiState(pos);
        });

        window.addEventListener('resize', () => {
            const rect = hostEl.getBoundingClientRect();
            if (rect.width > 0) applyHostPosition(rect.left, rect.top);
        }, { passive: true });

        fab.addEventListener('click', () => {
            if (fabDraggedRecently) return;
            panel.classList.remove('hidden');
            fab.style.display = 'none';
            const rect = hostEl.getBoundingClientRect();
            const pos = applyHostPosition(rect.left, rect.top);
            saveUiState({ collapsed: false, ...pos });
            refreshOnlineSelect();
            refreshPostContextStatus(true);
        });
        minBtn.addEventListener('click', () => {
            panel.classList.add('hidden');
            fab.style.display = 'inline-flex';
            const rect = hostEl.getBoundingClientRect();
            const pos = applyHostPosition(rect.left, rect.top);
            saveUiState({ collapsed: true, ...pos });
        });

        refreshBtn.addEventListener('click', refreshOnlineSelect);
        selPlat.addEventListener('change', () => {
            saveUiState();
            renderFileChips();
        });
        selPreset.addEventListener('change', () => saveUiState());
        selTone.addEventListener('change', () => saveUiState());
        selLang.addEventListener('change', () => saveUiState());
        taPrompt.addEventListener('input', () => saveUiState());
        taCtx.addEventListener('input', () => saveUiState());
        cTitle.inp.addEventListener('change', () => saveUiState());
        cPermalink.inp.addEventListener('change', () => saveUiState());
        cHtmlView.inp.addEventListener('change', () => saveUiState());
        cReplace.inp.addEventListener('change', () => saveUiState());

        writeBtn.addEventListener('click', startWriteFlow);
        cancelBtn.addEventListener('click', cancelWriteFlow);
        permalinkBtn.addEventListener('click', async () => {
            const curTitle = getCurrentBloggerTitle();
            if (!curTitle) {
                setStatus('Chưa có Tiêu đề bài viết để tạo Custom Permalink.', 'err');
                return;
            }
            permalinkBtn.disabled = true;
            setStatus('Đang tạo và điền Custom Permalink từ Tiêu đề...');
            try {
                const res = await setBloggerCustomPermalink(curTitle);
                if (res.ok) {
                    setStatus(`Đã điền Custom Permalink: ${res.slug}.html ✓`, 'ok');
                } else if (res.locked) {
                    setStatus(`Bài đã xuất bản nên Blogger khóa Permalink (chỉ sửa được khi ở bản nháp). Slug: ${res.slug}`, 'err');
                } else {
                    setStatus(`Không tìm thấy ô Custom Permalink (hãy kiểm tra mục Permalink / Liên kết cố định bên phải). Slug: ${res.slug}`, 'err');
                }
            } finally {
                permalinkBtn.disabled = false;
            }
        });
        reinsertBtn.addEventListener('click', () => {
            clearPendingVisibleApply();
            if (lastResult) applyResultToBlogger(lastResult);
        });
        copyHtmlBtn.addEventListener('click', () => {
            if (!lastResult) return;
            navigator.clipboard?.writeText(lastResult.bodyHtml).then(() => {
                setStatus('Đã sao chép mã HTML vào Clipboard ✓', 'ok');
            });
        });

        refreshOnlineSelect();
    }

    function setStatus(msg, type = '') {
        if (!uiEls.statusBox) return;
        uiEls.statusBox.textContent = msg;
        uiEls.statusBox.className = 'status-box show' + (type ? ' ' + type : '');
    }

    function refreshOnlineSelect() {
        if (!uiEls.selPlat) return;
        const online = getOnlinePlatforms();
        const onlineIds = new Set(online.map((o) => o.id));
        const prevVal = uiEls.selPlat.value || GM_getValue(DRAFT_UI_KEY, {}).platform || 'claude';

        while (uiEls.selPlat.firstChild) uiEls.selPlat.removeChild(uiEls.selPlat.firstChild);

        if (online.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = '— Chưa thấy tab Web AI nào đang mở —';
            uiEls.selPlat.appendChild(opt);
        } else {
            for (const o of online) {
                const opt = document.createElement('option');
                opt.value = o.id;
                opt.textContent = `● ${o.label}${o.busy ? ' (đang bận)' : ' (sẵn sàng)'}`;
                uiEls.selPlat.appendChild(opt);
            }
            if (onlineIds.has(prevVal)) uiEls.selPlat.value = prevVal;
        }

        // Quick-open chips
        while (uiEls.quickLinks.firstChild) uiEls.quickLinks.removeChild(uiEls.quickLinks.firstChild);
        for (const p of PLATFORMS) {
            const a = document.createElement('a');
            a.className = 'q-chip' + (onlineIds.has(p.id) ? ' online' : '');
            a.href = p.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.textContent = (onlineIds.has(p.id) ? '● ' : '+ ') + p.label;
            a.title = onlineIds.has(p.id) ? `${p.label} đang kết nối` : `Mở tab ${p.label}`;
            uiEls.quickLinks.appendChild(a);
        }

        if (uiEls.renderFileChips) uiEls.renderFileChips();
    }

    function buildFullPrompt(userPrompt, contextText, presetKey, toneKey, langKey, wantMeta) {
        const preset = PRESETS[presetKey] || PRESETS.custom;
        const tone = TONES[toneKey] || TONES.auto;
        const lang = LANGUAGES[langKey] || LANGUAGES.vi;
        const parts = [];
        parts.push(preset.persona || 'Bạn là người viết nội dung blog chuyên nghiệp.');
        if (lang.guide) parts.push('Ngôn ngữ: ' + lang.guide);
        if (preset.guide) parts.push('Cấu trúc & định hướng bài viết: ' + preset.guide);
        if (tone.guide) parts.push('Giọng văn mong muốn: ' + tone.guide);

        // Đặt tài liệu tham khảo trước yêu cầu & định dạng để AI không bị loãng hướng dẫn khi context dài
        if (contextText && contextText.trim()) {
            parts.push('TÀI LIỆU / CONTEXT THAM KHẢO:\n' + contextText.trim());
        }

        parts.push('YÊU CẦU BÀI VIẾT:\n' + userPrompt.trim());

        if (wantMeta) {
            parts.push(
                'Hãy viết đầy đủ bài viết hoàn chỉnh theo đúng cấu trúc 4 phần sau (không thêm lời chào thừa ở đầu, không dừng giữa chừng):\n' +
                'TITLE: Tiêu đề bài viết chuẩn SEO, súc tích, chứa từ khóa chính, độ dài lý tưởng 45–58 ký tự (tuyệt đối tối đa 60 ký tự để không bị cắt trên Google/Bing)\n' +
                'LABELS: 2 đến 3 nhãn ngắn cách nhau bởi dấu phẩy\n' +
                'DESCRIPTION: Mô tả tìm kiếm (Search Description) chuẩn SEO, súc tích, tối đa 145 ký tự\n' +
                'CONTENT:\n' +
                '```html\n' +
                '<!-- Toàn bộ nội dung bài viết chi tiết trình bày bằng HTML sạch dùng các thẻ <h2>, <h3>, <p>, <ul>, <ol>, <li>, <blockquote>, <table>, <strong>. Tuyệt đối không dùng <html>, <head>, <body>, <script>, <style> hay <h1>. -->\n' +
                '```'
            );
        } else {
            parts.push('Hãy viết đầy đủ nội dung bài viết bằng HTML sạch bên trong khối ```html ... ``` (chỉ dùng <h2>, <h3>, <p>, <ul>, <ol>, <li>, <blockquote>, <table>, <strong>), không thêm <html>/<body>/<script>/<style> và không thêm lời chào mở đầu.');
        }
        return parts.join('\n\n');
    }

    async function applyResultToBlogger(parsed) {
        const msgs = [];
        if (uiEls.chkAutoTitle.checked && parsed.title) {
            const titleEl = findTitleInput();
            if (titleEl) {
                setNativeInputValue(titleEl, parsed.title);
                const titleLen = parsed.title.length;
                msgs.push(titleLen > 60
                    ? `đã điền Tiêu đề (${titleLen} ký tự — nên rút ≤ 60)`
                    : `đã điền Tiêu đề (${titleLen} ký tự)`);
            }
        }
        if (uiEls.chkAutoTitle.checked && parsed.labels) {
            const lblRes = await setBloggerLabels(parsed.labels);
            if (lblRes.ok) {
                msgs.push('đã điền Nhãn');
                await sleep(160);
            } else {
                msgs.push(`Nhãn gợi ý: ${parsed.labels}`);
            }
        }
        if (uiEls.chkAutoTitle.checked && parsed.description) {
            const descRes = await setBloggerSearchDescription(parsed.description);
            if (descRes.ok) {
                msgs.push('đã điền Mô tả tìm kiếm');
                await sleep(160);
            } else {
                msgs.push(`Mô tả gợi ý: ${descRes.description}`);
            }
        }
        if (uiEls.chkAutoPermalink && uiEls.chkAutoPermalink.checked) {
            const titleForSlug = (uiEls.chkAutoTitle.checked && parsed.title) ? parsed.title : getCurrentBloggerTitle();
            if (titleForSlug) {
                const permRes = await setBloggerCustomPermalink(titleForSlug);
                if (permRes.ok) {
                    msgs.push('đã điền Permalink');
                    await sleep(140);
                } else if (permRes.locked) {
                    msgs.push('Permalink bị khóa (bài đã xuất bản)');
                } else if (permRes.slug) {
                    msgs.push(`Permalink gợi ý: ${permRes.slug}`);
                }
            }
        }

        let htmlSwitchFailed = false;
        if (uiEls.chkAutoHtmlView && uiEls.chkAutoHtmlView.checked && !isBloggerHtmlViewActive()) {
            setStatus('Đang tự động bật HTML View trên Blogger...');
            const sw = await switchToBloggerHtmlView();
            if (!sw.ok) {
                htmlSwitchFailed = true;
            }
        }

        const insertMode = uiEls.chkReplace.checked ? 'replace' : 'append';
        const res = writeBodyToBlogger(parsed.bodyHtml, insertMode);
        if (res.ok) {
            if (htmlSwitchFailed) {
                setStatus(`Không tự bật được HTML View nên đã tạm chèn vào ${res.mode}` + (msgs.length ? ` (${msgs.join(', ')})` : '') + '. Nếu muốn chèn mã HTML thuần, hãy bật HTML View rồi bấm "↻ Chèn lại vào bài viết".', 'ok');
            } else {
                setStatus(`Hoàn tất! Đã viết vào ${res.mode}` + (msgs.length ? ` (${msgs.join(', ')})` : '') + '. Bạn có thể chuyển lại Compose View để xem trước rồi bấm Publish.', 'ok');
            }
        } else {
            setStatus(res.reason, 'err');
        }
    }

    function stopWaitState() {
        if (elapsedTimer) {
            clearInterval(elapsedTimer);
            elapsedTimer = null;
        }
        activeTask = null;
        if (uiEls.writeBtn) uiEls.writeBtn.disabled = false;
        if (uiEls.cancelBtn) uiEls.cancelBtn.style.display = 'none';
    }

    function startWriteFlow() {
        clearPendingVisibleApply();
        refreshOnlineSelect();
        const platform = uiEls.selPlat.value;
        const userPrompt = (uiEls.taPrompt.value || '').trim();
        const rawContextText = (uiEls.taCtx.value || '').trim();
        const files = uiEls.getAttachedFiles ? uiEls.getAttachedFiles() : [];

        if (!platform) {
            setStatus('Chưa phát hiện tab Web AI nào đang mở. Hãy mở Claude, ChatGPT hoặc Gemini ở một tab khác rồi bấm "↻ Làm mới".', 'err');
            return;
        }
        if (!userPrompt) {
            setStatus('Vui lòng nhập yêu cầu / chủ đề bài viết trước khi bấm Write.', 'err');
            uiEls.taPrompt.focus();
            return;
        }

        const ctxParts = [];
        const binaryAttachments = [];
        const attachedFileNames = [];
        const platProfile = getWebAiPromptProfile(platform);
        const MAX_INLINE_TEXT_CHARS = platProfile.maxInlineTextChars;
        const MAX_INLINE_PROMPT_CHARS = platProfile.maxInlinePromptChars;

        // Đọc snapshot bài viết đang soạn thảo ngay tại thời điểm bấm Write (nếu bật)
        let currentPostSnap = null;
        if (uiEls.chkAttachPost && uiEls.chkAttachPost.checked) {
            currentPostSnap = uiEls.refreshPostContextStatus
                ? uiEls.refreshPostContextStatus(true)
                : readCurrentBloggerPost(uiEls.selPostCtxFormat ? uiEls.selPostCtxFormat.value : 'html');
        }

        if (platProfile.supportsFileAttach) {
            // Cơ chế Hybrid Auto-Attach .md cho mọi nền tảng hỗ trợ upload (Gemini, ChatGPT, Claude, DeepSeek, Grok, Qwen, Copilot):
            // - Văn bản ngắn (tổng <= MAX_INLINE_TEXT_CHARS): nhúng thẳng vào prompt.
            // - Context dài, bài viết hiện tại dài hoặc file văn bản dài: tự động chuyển sang tệp đính kèm thật để không bị Web AI cắt ngắn.
            // - Riêng .odt / .ods dài: đóng gói phần text trích xuất đầy đủ thành .txt/.md để mọi Web AI đều đọc ổn định.
            let inlineCharsUsed = 0;
            if (rawContextText) {
                if (rawContextText.length > MAX_INLINE_TEXT_CHARS) {
                    binaryAttachments.push({
                        name: 'context_notes.md',
                        mime: 'text/markdown',
                        dataUrl: encodeUtf8ToDataUrl(rawContextText, 'text/markdown')
                    });
                    attachedFileNames.push('context_notes.md');
                } else {
                    ctxParts.push(rawContextText);
                    inlineCharsUsed += rawContextText.length;
                }
            }

            if (currentPostSnap && currentPostSnap.hasContent) {
                const postBlockFull = currentPostSnap.fullFormattedBlock || currentPostSnap.formattedBlock;
                if (!currentPostSnap.truncated && (inlineCharsUsed + postBlockFull.length <= MAX_INLINE_TEXT_CHARS)) {
                    ctxParts.push(postBlockFull);
                    inlineCharsUsed += postBlockFull.length;
                } else {
                    const postFileName = currentPostSnap.format === 'html'
                        ? 'current_blogger_post.html'
                        : 'current_blogger_post.md';
                    const postMime = currentPostSnap.format === 'html' ? 'text/html' : 'text/markdown';
                    binaryAttachments.push({
                        name: postFileName,
                        mime: postMime,
                        dataUrl: encodeUtf8ToDataUrl(postBlockFull, postMime)
                    });
                    attachedFileNames.push(postFileName);
                }
            }

            for (const f of files) {
                if (f.kind === 'text' && (f.fullText || f.text)) {
                    const textBody = f.fullText || f.text;
                    if (!f.truncated && (inlineCharsUsed + textBody.length <= MAX_INLINE_TEXT_CHARS)) {
                        ctxParts.push(`--- NỘI DUNG FILE: ${f.name} ---\n${textBody}`);
                        inlineCharsUsed += textBody.length;
                    } else {
                        const ext = (String(f.name || '').split('.').pop() || '').toLowerCase();
                        if (ext === 'odt' || ext === 'ods' || !f.dataUrl) {
                            const mdName = f.name + '.md';
                            binaryAttachments.push({
                                name: mdName,
                                mime: 'text/markdown',
                                dataUrl: encodeUtf8ToDataUrl(textBody, 'text/markdown')
                            });
                            attachedFileNames.push(mdName);
                        } else {
                            binaryAttachments.push({
                                name: f.name,
                                mime: f.mime || 'text/plain',
                                dataUrl: f.dataUrl
                            });
                            attachedFileNames.push(f.name);
                        }
                    }
                } else if (f.dataUrl) {
                    binaryAttachments.push({ name: f.name, mime: f.mime, dataUrl: f.dataUrl });
                    attachedFileNames.push(f.name);
                }
            }
        } else {
            // Các nền tảng không hỗ trợ đính kèm tệp vào ô chat (ví dụ Meta AI):
            // Nhúng thẳng văn bản context; nếu có file nhị phân bắt buộc upload thì báo lỗi rõ ràng ở tab Web AI.
            if (rawContextText) ctxParts.push(rawContextText);
            if (currentPostSnap && currentPostSnap.hasContent) {
                ctxParts.push(currentPostSnap.formattedBlock);
            }
            for (const f of files) {
                if (f.kind === 'text' && f.text) {
                    ctxParts.push(`--- NỘI DUNG FILE: ${f.name} ---\n${f.text}`);
                } else if (f.dataUrl) {
                    binaryAttachments.push({ name: f.name, mime: f.mime, dataUrl: f.dataUrl });
                    attachedFileNames.push(f.name);
                }
            }
        }

        if (attachedFileNames.length) {
            ctxParts.push(`Hãy đọc và khai thác trực tiếp toàn bộ nội dung từ các tệp đã được đính kèm trong tin nhắn này: ${attachedFileNames.join(', ')}.`);
        }

        const taskId = 'bw_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        let fullPrompt = buildFullPrompt(
            userPrompt,
            ctxParts.join('\n\n'),
            uiEls.selPreset.value,
            uiEls.selTone.value,
            uiEls.selLang.value,
            uiEls.chkAutoTitle.checked
        );

        // Chốt chặn cuối cho mọi nền tảng hỗ trợ upload: nếu tổng prompt vẫn vượt ngưỡng an toàn thì gói thành blogger_prompt_context.md
        if (platProfile.supportsFileAttach && fullPrompt.length > MAX_INLINE_PROMPT_CHARS) {
            const ctxBundleName = 'blogger_prompt_context.md';
            binaryAttachments.push({
                name: ctxBundleName,
                mime: 'text/markdown',
                dataUrl: encodeUtf8ToDataUrl(fullPrompt, 'text/markdown')
            });
            fullPrompt = `Hãy đọc toàn bộ yêu cầu, cấu trúc định dạng đầu ra và tài liệu tham chiếu trong tệp đính kèm \`${ctxBundleName}\` rồi thực hiện đầy đủ, chính xác tất cả chỉ dẫn trong đó.`;
        }

        activeTask = { taskId, platform, startedAt: Date.now() };
        uiEls.writeBtn.disabled = true;
        uiEls.cancelBtn.style.display = 'inline-block';

        const tick = () => {
            if (!activeTask) return;
            const sec = Math.floor((Date.now() - activeTask.startedAt) / 1000);
            setStatus(`Đang gửi sang ${platform} và chờ phản hồi... (${sec}s)`);
        };
        tick();
        elapsedTimer = setInterval(tick, 1000);

        GM_setValue(TASK_KEY, {
            taskId,
            platform,
            action: 'run',
            prompt: fullPrompt,
            attachments: binaryAttachments,
            timestamp: Date.now()
        });
    }

    function cancelWriteFlow() {
        if (!activeTask) return;
        GM_setValue(TASK_KEY, {
            taskId: activeTask.taskId,
            platform: activeTask.platform,
            action: 'cancel',
            timestamp: Date.now()
        });
        stopWaitState();
        setStatus('Đã hủy chờ phản hồi từ Web AI.', 'err');
    }

    let pendingVisibleApply = null;

    function clearPendingVisibleApply() {
        if (!pendingVisibleApply) return;
        document.removeEventListener('visibilitychange', pendingVisibleApply);
        window.removeEventListener('focus', pendingVisibleApply);
        pendingVisibleApply = null;
    }

    GM_addValueChangeListener(RESULT_KEY, (name, oldVal, newVal) => {
        if (!newVal || !activeTask || newVal.taskId !== activeTask.taskId) return;

        stopWaitState();
        clearPendingVisibleApply();
        if (newVal.status === 'error') {
            setStatus('Lỗi từ Web AI: ' + (newVal.error || 'Không xác định'), 'err');
            return;
        }

        const parsed = parseStructuredResponse(newVal.text, newVal.html);
        lastResult = parsed;
        if (uiEls.previewActions) uiEls.previewActions.classList.add('show');

        if (document.hidden) {
            setStatus(`Đã nhận xong bài viết từ ${newVal.platform}! Sẽ tự động chèn ngay khi bạn mở lại tab Blogger...`, 'ok');
            const applyWhenVisible = async () => {
                if (document.hidden) return;
                clearPendingVisibleApply();
                await sleep(150);
                if (lastResult === parsed) {
                    applyResultToBlogger(parsed);
                }
            };
            pendingVisibleApply = applyWhenVisible;
            document.addEventListener('visibilitychange', applyWhenVisible);
            window.addEventListener('focus', applyWhenVisible);
        } else {
            applyResultToBlogger(parsed);
        }

        try {
            if (typeof GM_notification === 'function') {
                GM_notification({
                    title: 'Blogger AI Writer',
                    text: 'Đã nhận xong bài viết từ ' + newVal.platform + '!',
                    timeout: 4000
                });
            }
        } catch (_) {}
    });

    GM_addValueChangeListener(PROMPT_TEMPLATES_KEY, () => {
        if (uiEls.syncTemplatesUi) uiEls.syncTemplatesUi();
    });

    // Theo dõi điều hướng SPA trên Blogger (giữa danh sách bài và màn hình edit)
    ensureSidebar();
    setInterval(() => {
        ensureSidebar();
    }, 2500);
})();
