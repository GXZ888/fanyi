// ==UserScript==
// @name         AI 网页划词+全局翻译助手
// @namespace    https://github.com/antigravity/ai-translator-userscript
// @version      3.2.0
// @description  使用自定 AI API (OpenAI 兼容接口) 进行网页划词与极速全局翻译，流式响应+缓存提速+全新UI
// @author       Antigravity
// @match        http://*/*
// @match        https://*/*
// @match        file:///*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @connect      *
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    // ========== Config ==========
    const DEFAULT_CONFIG = {
        apiEndpoint: 'https://api.openai.com/v1/chat/completions',
        apiKey: '',
        apiModel: 'gpt-4o-mini',
        targetLang: '日本語',
        apiConcurrency: 20,
        enableStream: true,
        enableCache: true,
        customPrompt: 'Translate the following text to {targetLang}. Output only the translation, preserving original formatting.\n\n{text}'
    };

    const QUICK_LANGS = ['日本語', '中文', 'English', '한국어', 'Français'];

    const transCache = new Map();
    const CACHE_MAX = 500;

    function getConfig(key) { return GM_getValue(key, DEFAULT_CONFIG[key]); }
    function setConfig(key, value) { GM_setValue(key, value); }

    // ========== Cache ==========
    function cacheKey(text, lang) {
        // Use a safe separator unlikely to appear in normal text
        return lang + '\x00' + text;
    }
    function getCached(text, lang) {
        const key = cacheKey(text, lang);
        if (transCache.has(key)) return transCache.get(key);
        const stored = GM_getValue('cache_' + key, null);
        if (stored) { transCache.set(key, stored); return stored; }
        return null;
    }
    function setCache(text, lang, result) {
        const key = cacheKey(text, lang);
        transCache.set(key, result);
        try { GM_setValue('cache_' + key, result); } catch(e) {}
        if (transCache.size > CACHE_MAX) {
            const first = transCache.keys().next().value;
            transCache.delete(first);
            try { GM_setValue('cache_' + first, undefined); } catch(e) {}
        }
    }

    // ========== CSS ==========
    const styles = `
        :root {
            --at-primary: #6366f1; --at-accent: #a78bfa;
            --at-bg: rgba(255,255,255,0.82); --at-bg-solid: #ffffff;
            --at-text: #1e1b4b; --at-text-sec: #6b7280;
            --at-border: rgba(99,102,241,0.15);
            --at-shadow: 0 8px 32px rgba(99,102,241,0.12), 0 2px 8px rgba(0,0,0,0.06);
            --at-radius: 14px; --at-ease: cubic-bezier(0.16, 1, 0.3, 1);
        }
        @media (prefers-color-scheme: dark) {
            :root { --at-bg: rgba(30,27,75,0.88); --at-bg-solid: #1e1b4b; --at-text: #e8e6f0; --at-text-sec: #a5b4fc; --at-border: rgba(165,180,252,0.15); --at-shadow: 0 8px 32px rgba(0,0,0,0.4); }
        }
        #ai-trans-trigger-btn { position: fixed; z-index: 10000000; width: 34px; height: 34px; border-radius: 50%; background: linear-gradient(135deg, #6366f1 0%, #a78bfa 100%); box-shadow: 0 4px 14px rgba(99,102,241,0.45); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: transform 0.25s var(--at-ease), box-shadow 0.25s; border: 2px solid rgba(255,255,255,0.9); user-select: none; }
        #ai-trans-trigger-btn:hover { transform: scale(1.18); box-shadow: 0 6px 20px rgba(99,102,241,0.6); }
        #ai-trans-trigger-btn svg { width: 16px; height: 16px; fill: #fff; }
        #ai-trans-panel { position: fixed; z-index: 10000000; width: 360px; max-height: 460px; background: var(--at-bg); backdrop-filter: blur(20px) saturate(200%); -webkit-backdrop-filter: blur(20px) saturate(200%); border: 1px solid var(--at-border); border-radius: var(--at-radius); box-shadow: var(--at-shadow); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: var(--at-text); display: flex; flex-direction: column; overflow: hidden; opacity: 0; transform: translateY(8px) scale(0.96); transition: opacity 0.22s ease, transform 0.28s var(--at-ease); pointer-events: none; }
        #ai-trans-panel.visible { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }
        .ai-trans-header { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: rgba(255,255,255,0.3); border-bottom: 1px solid var(--at-border); user-select: none; cursor: move; }
        @media (prefers-color-scheme: dark) { .ai-trans-header { background: rgba(0,0,0,0.15); } }
        .ai-trans-title { font-size: 12px; font-weight: 700; letter-spacing: 0.3px; background: linear-gradient(135deg, #6366f1 0%, #a78bfa 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; display: flex; align-items: center; gap: 5px; }
        .ai-trans-actions { display: flex; gap: 4px; }
        .ai-trans-btn { background: none; border: none; cursor: pointer; padding: 5px; border-radius: 8px; display: flex; align-items: center; justify-content: center; transition: background 0.15s, transform 0.15s; color: var(--at-text-sec); }
        .ai-trans-btn:hover { background: rgba(99,102,241,0.1); transform: scale(1.1); }
        .ai-trans-btn:active { transform: scale(0.95); }
        .ai-trans-btn svg { width: 14px; height: 14px; }
        .ai-trans-lang-bar { display: flex; gap: 4px; padding: 6px 14px; border-bottom: 1px solid var(--at-border); background: rgba(255,255,255,0.15); flex-wrap: wrap; }
        @media (prefers-color-scheme: dark) { .ai-trans-lang-bar { background: rgba(0,0,0,0.1); } }
        .ai-trans-lang-btn { font-size: 11px; font-weight: 500; padding: 2px 9px; border-radius: 20px; border: 1px solid var(--at-border); background: transparent; color: var(--at-text-sec); cursor: pointer; transition: all 0.15s; }
        .ai-trans-lang-btn:hover { border-color: var(--at-primary); color: var(--at-primary); }
        .ai-trans-lang-btn.active { background: var(--at-primary); color: #fff; border-color: var(--at-primary); }
        .ai-trans-body { flex: 1; overflow-y: auto; padding: 14px 16px; font-size: 13.5px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; max-height: 340px; }
        .ai-trans-body::-webkit-scrollbar { width: 4px; }
        .ai-trans-body::-webkit-scrollbar-track { background: transparent; }
        .ai-trans-body::-webkit-scrollbar-thumb { background: rgba(99,102,241,0.25); border-radius: 4px; }
        .ai-trans-loading { display: flex; align-items: center; gap: 8px; color: var(--at-primary); font-size: 13px; padding: 8px 0; }
        .ai-trans-loading .dot-flash { display: flex; gap: 4px; }
        .ai-trans-loading .dot-flash span { width: 6px; height: 6px; border-radius: 50%; background: var(--at-primary); opacity: 0.4; animation: at-dot 1.2s infinite; }
        .ai-trans-loading .dot-flash span:nth-child(2) { animation-delay: 0.2s; }
        .ai-trans-loading .dot-flash span:nth-child(3) { animation-delay: 0.4s; }
        @keyframes at-dot { 0%,80%,100% { opacity: 0.4; transform: scale(1); } 40% { opacity: 1; transform: scale(1.3); } }
        .ai-trans-cursor::after { content: ''; display: inline-block; width: 2px; height: 1em; background: var(--at-primary); margin-left: 2px; vertical-align: text-bottom; animation: at-blink 0.8s infinite; }
        @keyframes at-blink { 0%,100% { opacity: 1; } 50% { opacity: 0; } }
        .ai-trans-cache-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--at-accent); margin-bottom: 6px; opacity: 0.8; }
        .ai-trans-cache-badge svg { width: 12px; height: 12px; }
        #ai-trans-settings-overlay { position: fixed; inset: 0; z-index: 10000001; background: rgba(0,0,0,0.4); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; opacity: 0; pointer-events: none; transition: opacity 0.2s ease; }
        #ai-trans-settings-overlay.visible { opacity: 1; pointer-events: auto; }
        #ai-trans-settings { width: 440px; max-height: 80vh; overflow-y: auto; background: var(--at-bg-solid); border-radius: 18px; box-shadow: 0 20px 60px rgba(0,0,0,0.2); padding: 28px 30px; transform: translateY(20px) scale(0.95); transition: transform 0.3s var(--at-ease); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: var(--at-text); }
        #ai-trans-settings-overlay.visible #ai-trans-settings { transform: translateY(0) scale(1); }
        .at-st-title { font-size: 18px; font-weight: 700; margin-bottom: 20px; background: linear-gradient(135deg, #6366f1 0%, #a78bfa 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
        .at-st-group { margin-bottom: 16px; }
        .at-st-group label { display: block; font-size: 12px; font-weight: 600; color: var(--at-text-sec); margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px; }
        .at-st-group input, .at-st-group select, .at-st-group textarea { width: 100%; padding: 10px 14px; border: 1.5px solid var(--at-border); border-radius: 10px; font-size: 13px; background: var(--at-bg); color: var(--at-text); outline: none; box-sizing: border-box; transition: border-color 0.2s, box-shadow 0.2s; font-family: inherit; }
        .at-st-group input:focus, .at-st-group select:focus, .at-st-group textarea:focus { border-color: var(--at-primary); box-shadow: 0 0 0 3px rgba(99,102,241,0.15); }
        .at-st-group textarea { resize: vertical; min-height: 80px; }
        .at-st-group input[type="number"] { width: 100px; }
        .at-st-row { display: flex; gap: 16px; }
        .at-st-row .at-st-group { flex: 1; }
        .at-switch-group { display: flex; align-items: center; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid var(--at-border); }
        .at-switch-group:last-child { border-bottom: none; }
        .at-switch-label { font-size: 13px; font-weight: 500; color: var(--at-text); }
        .at-switch-desc { font-size: 11px; color: var(--at-text-sec); margin-top: 2px; }
        .at-switch { position: relative; width: 42px; height: 24px; flex-shrink: 0; }
        .at-switch input { opacity: 0; width: 0; height: 0; }
        .at-switch .slider { position: absolute; inset: 0; cursor: pointer; background: #d1d5db; border-radius: 24px; transition: background 0.25s; }
        .at-switch .slider::before { content: ''; position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.2); transition: transform 0.25s var(--at-ease); }
        .at-switch input:checked + .slider { background: var(--at-primary); }
        .at-switch input:checked + .slider::before { transform: translateX(18px); }
        .at-st-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 22px; }
        .at-st-btn { padding: 9px 22px; border-radius: 10px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; transition: all 0.2s; }
        .at-st-btn.primary { background: linear-gradient(135deg, #6366f1 0%, #a78bfa 100%); color: #fff; box-shadow: 0 4px 12px rgba(99,102,241,0.3); }
        .at-st-btn.primary:hover { transform: translateY(-1px); box-shadow: 0 6px 16px rgba(99,102,241,0.4); }
        .at-st-btn.secondary { background: var(--at-bg); color: var(--at-text-sec); border: 1.5px solid var(--at-border); }
        .at-st-btn.secondary:hover { border-color: var(--at-primary); color: var(--at-primary); }
        /* ── Combined floating widget ── */
        #ai-trans-widget { position: fixed; bottom: 24px; right: 24px; z-index: 10000000; display: flex; align-items: center; background: var(--at-bg); backdrop-filter: blur(20px) saturate(200%); -webkit-backdrop-filter: blur(20px) saturate(200%); border: 1px solid var(--at-border); border-radius: 50px; box-shadow: var(--at-shadow); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; transition: box-shadow 0.25s var(--at-ease), transform 0.25s var(--at-ease); }
        #ai-trans-widget:hover { transform: translateY(-2px); box-shadow: 0 12px 40px rgba(99,102,241,0.2); }
        #at-btn-translate { display: flex; align-items: center; gap: 7px; padding: 9px 12px 9px 14px; cursor: pointer; user-select: none; color: var(--at-text); border-radius: 50px 0 0 50px; transition: background 0.15s; }
        #at-btn-translate:hover { background: rgba(99,102,241,0.08); }
        #at-btn-translate svg { width: 17px; height: 17px; stroke: var(--at-primary); flex-shrink: 0; }
        #at-btn-translate.loading svg { animation: at-spin 1s linear infinite; }
        #at-btn-translate span { font-size: 13px; font-weight: 600; white-space: nowrap; }
        .at-widget-sep { width: 1px; height: 20px; background: var(--at-border); flex-shrink: 0; }
        #at-btn-settings { display: flex; align-items: center; justify-content: center; width: 36px; height: 38px; cursor: pointer; transition: background 0.15s; }
        #at-btn-settings:hover { background: rgba(99,102,241,0.08); }
        #at-btn-settings:hover svg { stroke: var(--at-primary); transform: rotate(60deg); }
        #at-btn-settings svg { width: 15px; height: 15px; stroke: var(--at-text-sec); transition: stroke 0.2s, transform 0.3s var(--at-ease); }
        #at-btn-hide { display: flex; align-items: center; justify-content: center; width: 32px; height: 38px; cursor: pointer; border-radius: 0 50px 50px 0; transition: background 0.15s; }
        #at-btn-hide:hover { background: rgba(239,68,68,0.08); }
        #at-btn-hide:hover svg { stroke: #ef4444; }
        #at-btn-hide svg { width: 14px; height: 14px; stroke: var(--at-text-sec); transition: stroke 0.2s; }
        /* Peek tab – visible when widget is hidden */
        #ai-trans-peek { position: fixed; bottom: 50%; right: 0; transform: translateY(50%); z-index: 10000000; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 10px 4px; background: var(--at-bg); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 1px solid var(--at-border); border-right: none; border-radius: 10px 0 0 10px; box-shadow: -4px 0 16px rgba(99,102,241,0.12); cursor: pointer; user-select: none; transition: transform 0.2s var(--at-ease), box-shadow 0.2s; }
        #ai-trans-peek:hover { transform: translateY(50%) translateX(-4px); box-shadow: -6px 0 22px rgba(99,102,241,0.2); }
        #ai-trans-peek svg { width: 14px; height: 14px; stroke: var(--at-primary); }
        #ai-trans-peek span { font-size: 10px; font-weight: 700; letter-spacing: 0.5px; color: var(--at-primary); writing-mode: vertical-rl; }
        @keyframes at-spin { to { transform: rotate(360deg); } }
        #ai-trans-progress { position: fixed; top: 0; left: 0; z-index: 10000002; height: 3px; background: linear-gradient(90deg, #6366f1, #a78bfa, #6366f1); background-size: 200% 100%; animation: at-shimmer 1.5s infinite; transition: width 0.3s ease; border-radius: 0 2px 2px 0; }
        @keyframes at-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
    `;
    const styleEl = document.createElement('style');
    styleEl.textContent = styles;
    document.head.appendChild(styleEl);

    // ========== Settings Panel (DOM-based, XSS-safe) ==========
    function createSettingsForm(ov) {
        const box = document.createElement('div');
        box.id = 'ai-trans-settings';

        const title = document.createElement('div');
        title.className = 'at-st-title';
        title.textContent = 'AI 翻译设置';
        box.appendChild(title);

        function makeGroup(labelText, inputEl) {
            const g = document.createElement('div');
            g.className = 'at-st-group';
            const lbl = document.createElement('label');
            lbl.textContent = labelText;
            g.appendChild(lbl);
            g.appendChild(inputEl);
            return g;
        }
        function makeInput(type, id, value, placeholder) {
            const el = document.createElement('input');
            el.type = type; el.id = id; el.value = value || '';
            if (placeholder) el.placeholder = placeholder;
            return el;
        }
        function makeTextarea(id, value) {
            const el = document.createElement('textarea');
            el.id = id; el.rows = 4; el.value = value || '';
            return el;
        }
        function makeSwitch(id, checked, labelText, descText) {
            const row = document.createElement('div');
            row.className = 'at-switch-group';
            const info = document.createElement('div');
            const lbl = document.createElement('div');
            lbl.className = 'at-switch-label'; lbl.textContent = labelText;
            const desc = document.createElement('div');
            desc.className = 'at-switch-desc'; desc.textContent = descText;
            info.appendChild(lbl); info.appendChild(desc);
            const sw = document.createElement('label');
            sw.className = 'at-switch';
            const inp = document.createElement('input');
            inp.type = 'checkbox'; inp.id = id; inp.checked = !!checked;
            const slider = document.createElement('span');
            slider.className = 'slider';
            sw.appendChild(inp); sw.appendChild(slider);
            row.appendChild(info); row.appendChild(sw);
            return row;
        }

        box.appendChild(makeGroup('API 接口地址', makeInput('text', 'at-s-endpoint', getConfig('apiEndpoint'))));
        box.appendChild(makeGroup('API Key', makeInput('password', 'at-s-key', getConfig('apiKey'), 'sk-...')));

        const row1 = document.createElement('div'); row1.className = 'at-st-row';
        row1.appendChild(makeGroup('模型名称', makeInput('text', 'at-s-model', getConfig('apiModel'))));
        row1.appendChild(makeGroup('目标语言', makeInput('text', 'at-s-lang', getConfig('targetLang'))));
        box.appendChild(row1);

        const row2 = document.createElement('div'); row2.className = 'at-st-row';
        const concInput = makeInput('number', 'at-s-conc', getConfig('apiConcurrency'));
        concInput.min = 1; concInput.max = 30;
        row2.appendChild(makeGroup('并发数', concInput));
        box.appendChild(row2);

        const switchWrap = document.createElement('div');
        switchWrap.style.margin = '16px 0';
        switchWrap.appendChild(makeSwitch('at-s-stream', getConfig('enableStream'), '流式响应', '逐字显示翻译结果，体感更快'));
        switchWrap.appendChild(makeSwitch('at-s-cache', getConfig('enableCache'), '翻译缓存', '缓存已翻译文本，避免重复请求'));
        box.appendChild(switchWrap);

        const promptGroup = makeGroup('自定义提示词', makeTextarea('at-s-prompt', getConfig('customPrompt')));
        const hint = document.createElement('div');
        hint.style.cssText = 'font-size:11px;color:var(--at-text-sec);margin-top:4px';
        hint.textContent = '可用变量: {targetLang} {text}';
        promptGroup.appendChild(hint);
        box.appendChild(promptGroup);

        const actions = document.createElement('div');
        actions.className = 'at-st-actions';
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'at-st-btn secondary'; cancelBtn.textContent = '取消';
        cancelBtn.onclick = () => ov.classList.remove('visible');
        const saveBtn = document.createElement('button');
        saveBtn.className = 'at-st-btn primary'; saveBtn.textContent = '保存设置';
        saveBtn.onclick = () => {
            setConfig('apiEndpoint', document.getElementById('at-s-endpoint').value.trim());
            setConfig('apiKey', document.getElementById('at-s-key').value.trim());
            setConfig('apiModel', document.getElementById('at-s-model').value.trim());
            setConfig('targetLang', document.getElementById('at-s-lang').value.trim());
            setConfig('apiConcurrency', parseInt(document.getElementById('at-s-conc').value) || 15);
            setConfig('enableStream', document.getElementById('at-s-stream').checked);
            setConfig('enableCache', document.getElementById('at-s-cache').checked);
            setConfig('customPrompt', document.getElementById('at-s-prompt').value);
            ov.classList.remove('visible');
        };
        actions.appendChild(cancelBtn); actions.appendChild(saveBtn);
        box.appendChild(actions);
        return box;
    }

    function showSettings() {
        let ov = document.getElementById('ai-trans-settings-overlay');
        if (ov) { ov.classList.add('visible'); return; }
        ov = document.createElement('div');
        ov.id = 'ai-trans-settings-overlay';
        ov.appendChild(createSettingsForm(ov));
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add('visible'));
        ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('visible'); });
    }

    // ========== Selection Translation ==========
    let triggerBtn = null, panel = null, currentXhr = null;
    let selectedText = '', panelVisible = false;
    // Panel drag state
    let isDragging = false, dragOffX = 0, dragOffY = 0;

    function createTriggerBtn() {
        if (triggerBtn) return;
        triggerBtn = document.createElement('div');
        triggerBtn.id = 'ai-trans-trigger-btn';
        triggerBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12.87 15.07l-2.54-2.51.03-.03A17.52 17.52 0 0014.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04M18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12m-2.62 7l1.62-4.33L19.12 17h-3.24z"/></svg>';
        triggerBtn.title = '翻译选中文本 (Alt+T)';
        triggerBtn.addEventListener('click', onTriggerClick);
        document.body.appendChild(triggerBtn);
        triggerBtn.style.display = 'none';
    }

    function createPanel() {
        if (panel) return;
        panel = document.createElement('div');
        panel.id = 'ai-trans-panel';

        // Header
        const header = document.createElement('div');
        header.className = 'ai-trans-header';

        const titleDiv = document.createElement('div');
        titleDiv.className = 'ai-trans-title';
        titleDiv.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="url(#at-g)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="at-g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#6366f1"/><stop offset="100%" stop-color="#a78bfa"/></linearGradient></defs><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg><span>AI 翻译</span>';

        const actions = document.createElement('div');
        actions.className = 'ai-trans-actions';

        const copyBtn = document.createElement('button');
        copyBtn.className = 'ai-trans-btn'; copyBtn.id = 'at-copy'; copyBtn.title = '复制译文';
        copyBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

        const closeBtn = document.createElement('button');
        closeBtn.className = 'ai-trans-btn'; closeBtn.id = 'at-close'; closeBtn.title = '关闭 (ESC)';
        closeBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

        actions.appendChild(copyBtn); actions.appendChild(closeBtn);
        header.appendChild(titleDiv); header.appendChild(actions);

        // Language quick-switch bar
        const langBar = document.createElement('div');
        langBar.className = 'ai-trans-lang-bar';
        langBar.id = 'at-lang-bar';
        QUICK_LANGS.forEach(lang => {
            const btn = document.createElement('button');
            btn.className = 'ai-trans-lang-btn';
            btn.textContent = lang;
            if (lang === getConfig('targetLang')) btn.classList.add('active');
            btn.onclick = () => {
                setConfig('targetLang', lang);
                langBar.querySelectorAll('.ai-trans-lang-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                if (selectedText) translateSelected(selectedText);
            };
            langBar.appendChild(btn);
        });

        // Body
        const body = document.createElement('div');
        body.className = 'ai-trans-body'; body.id = 'ai-trans-panel-body';

        panel.appendChild(header);
        panel.appendChild(langBar);
        panel.appendChild(body);
        document.body.appendChild(panel);

        // Copy handler
        copyBtn.onclick = () => {
            const b = document.getElementById('ai-trans-panel-body');
            navigator.clipboard.writeText(b.innerText).then(() => {
                copyBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
                setTimeout(() => { copyBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>'; }, 1500);
            });
        };
        closeBtn.onclick = hidePanel;

        // Drag support
        header.addEventListener('mousedown', e => {
            if (e.target.closest('.ai-trans-btn')) return;
            isDragging = true;
            const rect = panel.getBoundingClientRect();
            dragOffX = e.clientX - rect.left;
            dragOffY = e.clientY - rect.top;
            e.preventDefault();
        });
        document.addEventListener('mousemove', e => {
            if (!isDragging) return;
            const pad = 8;
            let x = e.clientX - dragOffX;
            let y = e.clientY - dragOffY;
            x = Math.max(pad, Math.min(x, window.innerWidth - 360 - pad));
            y = Math.max(pad, Math.min(y, window.innerHeight - 100 - pad));
            panel.style.left = x + 'px';
            panel.style.top = y + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    function showPanel(x, y) {
        if (!panel) createPanel();
        const pw = 360, ph = 460, pad = 12;
        if (x + pw > window.innerWidth - pad) x = window.innerWidth - pw - pad;
        if (x < pad) x = pad;
        if (y + ph > window.innerHeight - pad) y = window.innerHeight - ph - pad;
        if (y < pad) y = pad;
        panel.style.left = x + 'px';
        panel.style.top = y + 'px';
        // Sync lang bar active state
        const currentLang = getConfig('targetLang');
        const langBar = document.getElementById('at-lang-bar');
        if (langBar) {
            langBar.querySelectorAll('.ai-trans-lang-btn').forEach(b => {
                b.classList.toggle('active', b.textContent === currentLang);
            });
        }
        requestAnimationFrame(() => panel.classList.add('visible'));
        panelVisible = true;
    }

    function hidePanel() {
        if (panel) panel.classList.remove('visible');
        if (currentXhr) { try { currentXhr.abort(); } catch(e) {} currentXhr = null; }
        panelVisible = false;
    }

    function onTriggerClick() {
        if (!selectedText) return;
        const rect = triggerBtn.getBoundingClientRect();
        showPanel(rect.right + 6, rect.top);
        translateSelected(selectedText);
    }

    function translateSelected(text) {
        const apiKey = getConfig('apiKey');
        const targetLang = getConfig('targetLang');
        const enableCache = getConfig('enableCache');
        const bodyEl = document.getElementById('ai-trans-panel-body');
        const titleSpan = panel.querySelector('.ai-trans-title span');

        if (!apiKey) {
            bodyEl.innerHTML = '<div style="color:#ef4444;font-size:13px"><strong>请先配置 API Key</strong><br>点击右上角齿轮图标配置。</div>';
            titleSpan.textContent = '配置提醒';
            return;
        }

        if (enableCache) {
            const cached = getCached(text, targetLang);
            if (cached) {
                bodyEl.innerHTML = '<div class="ai-trans-cache-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>来自缓存</div>';
                const content = document.createElement('span');
                content.textContent = cached;
                bodyEl.appendChild(content);
                titleSpan.textContent = 'AI 翻译 (' + targetLang + ')';
                return;
            }
        }

        bodyEl.innerHTML = '<div class="ai-trans-loading"><div class="dot-flash"><span></span><span></span><span></span></div>翻译中...</div>';
        titleSpan.textContent = '翻译中...';

        // Abort previous request
        if (currentXhr) { try { currentXhr.abort(); } catch(e) {} currentXhr = null; }

        const promptText = getConfig('customPrompt').replace(/{targetLang}/g, targetLang).replace(/{text}/g, text);
        const useStream = getConfig('enableStream');

        // Incremental stream state
        let accumulated = '';
        let lastIndex = 0;

        currentXhr = GM_xmlhttpRequest({
            method: 'POST',
            url: getConfig('apiEndpoint'),
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
            data: JSON.stringify({ model: getConfig('apiModel'), messages: [{ role: 'user', content: promptText }], temperature: 0.1, max_tokens: 2048, stream: useStream }),
            timeout: 30000,
            responseType: useStream ? 'moz-chunked-text' : undefined,
            // --- FIX: Incremental SSE parsing ---
            onprogress: useStream ? function(e) {
                try {
                    const newChunk = e.responseText.slice(lastIndex);
                    lastIndex = e.responseText.length;
                    const lines = newChunk.split('\n');
                    for (const line of lines) {
                        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
                        try {
                            const delta = JSON.parse(line.slice(6)).choices?.[0]?.delta?.content;
                            if (delta) accumulated += delta;
                        } catch(pe) {}
                    }
                    if (accumulated) {
                        bodyEl.classList.add('ai-trans-cursor');
                        bodyEl.textContent = accumulated;
                        titleSpan.textContent = 'AI 翻译 (' + targetLang + ')';
                        bodyEl.scrollTop = bodyEl.scrollHeight;
                    }
                } catch(err) {}
            } : undefined,
            onload: function(response) {
                bodyEl.classList.remove('ai-trans-cursor');
                currentXhr = null;
                if (response.status >= 200 && response.status < 300) {
                    try {
                        let translation;
                        if (useStream) {
                            // Use already-accumulated text if available; otherwise re-parse
                            if (accumulated.trim()) {
                                translation = accumulated.trim();
                            } else {
                                const lines = response.responseText.split('\n').filter(l => l.startsWith('data: ') && l !== 'data: [DONE]');
                                let result = '';
                                for (const line of lines) {
                                    try {
                                        const delta = JSON.parse(line.slice(6)).choices?.[0]?.delta?.content;
                                        if (delta) result += delta;
                                    } catch(pe) {}
                                }
                                if (!result.trim()) {
                                    translation = JSON.parse(response.responseText).choices[0].message.content.trim();
                                } else {
                                    translation = result.trim();
                                }
                            }
                        } else {
                            translation = JSON.parse(response.responseText).choices[0].message.content.trim();
                        }
                        bodyEl.textContent = translation;
                        titleSpan.textContent = 'AI 翻译 (' + targetLang + ')';
                        if (enableCache) setCache(text, targetLang, translation);
                    } catch (e) {
                        bodyEl.innerHTML = '<span style="color:#ef4444">解析失败: ' + e.message.replace(/</g, '&lt;') + '</span>';
                        titleSpan.textContent = '错误';
                    }
                } else {
                    const errText = (response.responseText || '请检查 Base URL').replace(/</g, '&lt;');
                    bodyEl.innerHTML = '<span style="color:#ef4444">请求失败 (HTTP ' + response.status + ')<br>' + errText + '</span>';
                    titleSpan.textContent = '请求错误';
                }
            },
            onerror: function() {
                currentXhr = null;
                bodyEl.classList.remove('ai-trans-cursor');
                bodyEl.innerHTML = '<span style="color:#ef4444">网络错误，请检查网络或 API 地址。</span>';
                titleSpan.textContent = '网络错误';
            },
            ontimeout: function() {
                currentXhr = null;
                bodyEl.classList.remove('ai-trans-cursor');
                bodyEl.innerHTML = '<span style="color:#ef4444">请求超时，请重试。</span>';
                titleSpan.textContent = '超时';
            }
        });
    }

    // ========== Global Translation ==========
    let isPageTranslated = false;
    let isTranslating = false;
    const originalNodeMap = new Map();

    function createGlobalBar() {
        // ── Combined pill widget ──────────────────────────────────
        const widget = document.createElement('div');
        widget.id = 'ai-trans-widget';

        // Translate section
        const transBtn = document.createElement('div');
        transBtn.id = 'at-btn-translate';
        transBtn.title = '翻译整页 / 还原 (Alt+G)';
        transBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg><span id="ai-trans-global-text">翻译整页</span>';
        transBtn.onclick = togglePageTranslation;

        const sep1 = document.createElement('div'); sep1.className = 'at-widget-sep';

        // Settings section
        const settingsBtn = document.createElement('div');
        settingsBtn.id = 'at-btn-settings';
        settingsBtn.title = '设置';
        settingsBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
        settingsBtn.onclick = showSettings;

        const sep2 = document.createElement('div'); sep2.className = 'at-widget-sep';

        // Hide section
        const hideBtn = document.createElement('div');
        hideBtn.id = 'at-btn-hide';
        hideBtn.title = '隐藏工具栏';
        hideBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
        hideBtn.onclick = () => { widget.style.display = 'none'; peek.style.display = 'flex'; };

        widget.appendChild(transBtn);
        widget.appendChild(sep1);
        widget.appendChild(settingsBtn);
        widget.appendChild(sep2);
        widget.appendChild(hideBtn);
        document.body.appendChild(widget);

        // ── Peek tab (shown when widget is hidden) ────────────────
        const peek = document.createElement('div');
        peek.id = 'ai-trans-peek';
        peek.title = '显示翻译工具栏';
        peek.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg><span>AI译</span>';
        peek.onclick = () => { peek.style.display = 'none'; widget.style.display = 'flex'; };
        document.body.appendChild(peek);

        // ── Progress bar ──────────────────────────────────────────
        const prog = document.createElement('div');
        prog.id = 'ai-trans-progress';
        prog.style.width = '0%';
        prog.style.display = 'none';
        document.body.appendChild(prog);
    }

    function togglePageTranslation() {
        if (!getConfig('apiKey')) { showSettings(); return; }
        if (isTranslating) return; // Prevent double-click during translation
        if (isPageTranslated) restorePageToOriginal(); else startGlobalTranslation();
    }

    function updateGlobalBarUI(state) {
        const t = document.getElementById('ai-trans-global-text');
        const transBtn = document.getElementById('at-btn-translate');
        if (!t || !transBtn) return;
        if (state === 'translating') {
            transBtn.classList.add('loading');
            t.textContent = '翻译中...';
        } else if (state === 'translated') {
            transBtn.classList.remove('loading');
            t.textContent = '还原网页';
        } else {
            transBtn.classList.remove('loading');
            t.textContent = '翻译整页';
        }
    }

    function getTextNodes() {
        const EXCLUDE_TAGS = new Set(['SCRIPT','STYLE','NOSCRIPT','CODE','PRE','TEXTAREA','INPUT','BUTTON','SELECT','OPTION']);
        const EXCLUDE_IDS = ['ai-trans-panel','ai-trans-settings-overlay','ai-trans-widget','ai-trans-peek','ai-trans-progress','ai-trans-trigger-btn'];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
                const p = node.parentElement;
                if (!p) return NodeFilter.FILTER_REJECT;
                if (EXCLUDE_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
                for (const id of EXCLUDE_IDS) {
                    if (p.closest('#' + id)) return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        return nodes;
    }

    async function translateSegment(seg, apiEndpoint, apiKey, apiModel, targetLang, customPrompt) {
        const promptText = customPrompt.replace(/{targetLang}/g, targetLang).replace(/{text}/g, seg.text);
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'POST', url: apiEndpoint,
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
                data: JSON.stringify({ model: apiModel, messages: [{ role: 'user', content: promptText }], temperature: 0.1, max_tokens: 2048 }),
                timeout: 30000,
                onload(res) {
                    if (res.status >= 200 && res.status < 300) {
                        try { resolve(JSON.parse(res.responseText).choices[0].message.content.trim()); }
                        catch(e) { reject(e); }
                    } else { reject(new Error('HTTP ' + res.status)); }
                },
                onerror: (e) => reject(new Error('network error')),
                ontimeout: () => reject(new Error('timeout'))
            });
        });
    }

    async function startGlobalTranslation() {
        const apiKey = getConfig('apiKey');
        const apiEndpoint = getConfig('apiEndpoint');
        const apiModel = getConfig('apiModel');
        const targetLang = getConfig('targetLang');
        const concurrency = getConfig('apiConcurrency') || 15;
        const customPrompt = getConfig('customPrompt');
        const enableCache = getConfig('enableCache');

        const textNodes = getTextNodes();
        if (!textNodes.length) return;

        isPageTranslated = true;
        isTranslating = true;
        updateGlobalBarUI('translating');
        textNodes.forEach(n => { if (!originalNodeMap.has(n)) originalNodeMap.set(n, n.textContent); });

        // Build segments: merge short texts up to 500 chars, split by '---'
        const segments = [];
        let cur = { nodes: [], text: '', len: 0 };
        for (const node of textNodes) {
            const t = node.textContent.trim();
            if (!t) continue;
            if (cur.len + t.length > 800 && cur.nodes.length > 0) {
                segments.push(cur);
                cur = { nodes: [], text: '', len: 0 };
            }
            cur.nodes.push(node);
            cur.text += (cur.text ? '\n---\n' : '') + t;
            cur.len += t.length;
        }
        if (cur.nodes.length > 0) segments.push(cur);

        const progBar = document.getElementById('ai-trans-progress');
        progBar.style.display = 'block';
        progBar.style.width = '0%';
        let completed = 0;
        let idx = 0;

        async function next() {
            while (idx < segments.length) {
                const i = idx++;
                const seg = segments[i];
                let result = null;

                // Check cache first
                if (enableCache) {
                    result = getCached(seg.text, targetLang);
                }

                if (!result) {
                    // Try once, then retry once on failure
                    for (let attempt = 0; attempt < 2; attempt++) {
                        try {
                            result = await translateSegment(seg, apiEndpoint, apiKey, apiModel, targetLang, customPrompt);
                            break;
                        } catch(e) {
                            if (attempt === 1) {
                                console.warn('[AI翻译] 段落翻译失败（已重试1次）:', e.message);
                                result = null;
                            }
                        }
                    }
                }

                if (result) {
                    applyTranslation(seg, result);
                    if (enableCache) setCache(seg.text, targetLang, result);
                }
                // If result is null, leave original text intact

                completed++;
                progBar.style.width = (completed / segments.length * 100) + '%';
            }
        }

        await Promise.all(Array.from({ length: Math.min(concurrency, segments.length) }, () => next()));

        isTranslating = false;
        updateGlobalBarUI('translated');
        setTimeout(() => { progBar.style.display = 'none'; progBar.style.width = '0%'; }, 800);
    }

    function applyTranslation(seg, translatedText) {
        const parts = translatedText.split('\n---\n');
        const nodes = seg.nodes;
        if (parts.length === nodes.length) {
            nodes.forEach((n, i) => { n.textContent = parts[i]; });
        } else {
            // --- FIX: Do NOT blank out remaining nodes; keep original text ---
            // Assign the whole translation to first node, preserve others
            if (nodes.length > 0) nodes[0].textContent = translatedText;
        }
    }

    function restorePageToOriginal() {
        originalNodeMap.forEach((text, node) => { try { node.textContent = text; } catch(e) {} });
        originalNodeMap.clear();
        isPageTranslated = false;
        updateGlobalBarUI('idle');
    }

    // ========== Events ==========
    let lastMouseX = 0, lastMouseY = 0;

    document.addEventListener('mousemove', e => {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
    });

    document.addEventListener('mouseup', (e) => {
        if (e.target.closest('#ai-trans-panel') || e.target.closest('#ai-trans-trigger-btn') ||
            e.target.closest('#ai-trans-settings-overlay') || e.target.closest('#ai-trans-widget') ||
            e.target.closest('#ai-trans-peek')) return;
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : '';
        if (text && text.length > 0 && text.length < 5000) {
            selectedText = text;
            if (!triggerBtn) createTriggerBtn();
            const range = sel.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            // Use viewport (fixed) coordinates
            triggerBtn.style.left = (rect.right + 6) + 'px';
            triggerBtn.style.top = Math.max(4, rect.top - 6) + 'px';
            triggerBtn.style.display = 'flex';
        } else {
            if (triggerBtn) triggerBtn.style.display = 'none';
        }
    });

    document.addEventListener('mousedown', (e) => {
        if (!e.target.closest('#ai-trans-trigger-btn') && !e.target.closest('#ai-trans-panel')) {
            if (triggerBtn) triggerBtn.style.display = 'none';
            if (!e.target.closest('#ai-trans-panel')) hidePanel();
        }
    });

    document.addEventListener('keydown', (e) => {
        // ESC: close panels
        if (e.key === 'Escape') {
            hidePanel();
            if (triggerBtn) triggerBtn.style.display = 'none';
            const ov = document.getElementById('ai-trans-settings-overlay');
            if (ov) ov.classList.remove('visible');
            return;
        }
        // Alt+T: translate currently selected text
        if (e.altKey && e.key === 't') {
            e.preventDefault();
            const sel = window.getSelection();
            const text = sel ? sel.toString().trim() : '';
            if (text && text.length > 0 && text.length < 5000) {
                selectedText = text;
                if (!panel) createPanel();
                showPanel(Math.min(lastMouseX + 10, window.innerWidth - 380), Math.min(lastMouseY + 10, window.innerHeight - 480));
                translateSelected(text);
            }
        }
    });

    // ========== Init ==========
    createGlobalBar();
    GM_registerMenuCommand('⚡ AI 全局极速翻译/还原', togglePageTranslation);
    GM_registerMenuCommand('⚙️ 打开 AI 翻译设置', showSettings);

})();