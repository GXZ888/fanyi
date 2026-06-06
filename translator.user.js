// ==UserScript==
// @name         AI 网页划词+全局翻译助手
// @namespace    https://github.com/antigravity/ai-translator-userscript
// @version      3.0.0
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

    const DEFAULT_CONFIG = {
        apiEndpoint: 'https://api.openai.com/v1/chat/completions',
        apiKey: '',
        apiModel: 'gpt-4o-mini',
        targetLang: '中文',
        apiConcurrency: 15,
        enableStream: true,
        enableCache: true,
        customPrompt: '你是一个专业的翻译官。请将以下文本翻译为{targetLang}，保留原有的排版、缩进和特殊格式，仅输出翻译后的内容，不需要任何解释或引导词。\n\n文本：\n{text}'
    };

    const transCache = new Map();
    const CACHE_MAX = 500;

    function getConfig(key) { return GM_getValue(key, DEFAULT_CONFIG[key]); }
    function setConfig(key, value) { GM_setValue(key, value); }

    function cacheKey(text, lang) { return lang + '::' + text; }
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
        #ai-trans-trigger-btn { position: absolute; z-index: 10000000; width: 34px; height: 34px; border-radius: 50%; background: linear-gradient(135deg, #6366f1 0%, #a78bfa 100%); box-shadow: 0 4px 14px rgba(99,102,241,0.45); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: transform 0.25s var(--at-ease), box-shadow 0.25s; border: 2px solid rgba(255,255,255,0.9); user-select: none; }
        #ai-trans-trigger-btn:hover { transform: scale(1.18); box-shadow: 0 6px 20px rgba(99,102,241,0.6); }
        #ai-trans-trigger-btn svg { width: 16px; height: 16px; fill: #fff; }
        #ai-trans-panel { position: absolute; z-index: 10000000; width: 360px; max-height: 420px; background: var(--at-bg); backdrop-filter: blur(20px) saturate(200%); -webkit-backdrop-filter: blur(20px) saturate(200%); border: 1px solid var(--at-border); border-radius: var(--at-radius); box-shadow: var(--at-shadow); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: var(--at-text); display: flex; flex-direction: column; overflow: hidden; opacity: 0; transform: translateY(8px) scale(0.96); transition: opacity 0.22s ease, transform 0.28s var(--at-ease); pointer-events: none; }
        #ai-trans-panel.visible { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }
        .ai-trans-header { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: rgba(255,255,255,0.3); border-bottom: 1px solid var(--at-border); user-select: none; }
        @media (prefers-color-scheme: dark) { .ai-trans-header { background: rgba(0,0,0,0.15); } }
        .ai-trans-title { font-size: 12px; font-weight: 700; letter-spacing: 0.3px; background: linear-gradient(135deg, #6366f1 0%, #a78bfa 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; display: flex; align-items: center; gap: 5px; }
        .ai-trans-actions { display: flex; gap: 4px; }
        .ai-trans-btn { background: none; border: none; cursor: pointer; padding: 5px; border-radius: 8px; display: flex; align-items: center; justify-content: center; transition: background 0.15s, transform 0.15s; color: var(--at-text-sec); }
        .ai-trans-btn:hover { background: rgba(99,102,241,0.1); transform: scale(1.1); }
        .ai-trans-btn:active { transform: scale(0.95); }
        .ai-trans-btn svg { width: 14px; height: 14px; }
        .ai-trans-body { flex: 1; overflow-y: auto; padding: 14px 16px; font-size: 13.5px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; max-height: 320px; }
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
        #ai-trans-global-bar { position: fixed; bottom: 20px; right: 20px; z-index: 10000000; display: flex; align-items: center; gap: 8px; background: var(--at-bg); backdrop-filter: blur(20px) saturate(200%); -webkit-backdrop-filter: blur(20px) saturate(200%); border: 1px solid var(--at-border); border-radius: 50px; padding: 8px 16px 8px 12px; box-shadow: var(--at-shadow); cursor: pointer; user-select: none; transition: transform 0.25s var(--at-ease), box-shadow 0.25s; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: var(--at-text); }
        #ai-trans-global-bar:hover { transform: translateY(-2px); box-shadow: 0 12px 40px rgba(99,102,241,0.18); }
        #ai-trans-global-bar:active { transform: translateY(0) scale(0.98); }
        #ai-trans-global-bar svg { width: 18px; height: 18px; stroke: var(--at-primary); }
        #ai-trans-global-bar span { font-size: 13px; font-weight: 600; color: var(--at-text); }
        #ai-trans-progress { position: fixed; top: 0; left: 0; z-index: 10000002; height: 3px; background: linear-gradient(90deg, #6366f1, #a78bfa, #6366f1); background-size: 200% 100%; animation: at-shimmer 1.5s infinite; transition: width 0.3s ease; border-radius: 0 2px 2px 0; }
        @keyframes at-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        #ai-trans-settings-icon { position: fixed; top: 20px; right: 20px; z-index: 10000000; width: 40px; height: 40px; border-radius: 50%; background: var(--at-bg); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 1px solid var(--at-border); box-shadow: 0 4px 16px rgba(0,0,0,0.08); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: transform 0.25s var(--at-ease), box-shadow 0.25s; }
        #ai-trans-settings-icon:hover { transform: rotate(45deg) scale(1.05); box-shadow: 0 6px 20px rgba(99,102,241,0.15); }
        #ai-trans-settings-icon svg { width: 18px; height: 18px; stroke: var(--at-primary); }
    `;
    const styleEl = document.createElement('style');
    styleEl.textContent = styles;
    document.head.appendChild(styleEl);

    // ========== Settings Panel ==========
    function showSettings() {
        let ov = document.getElementById('ai-trans-settings-overlay');
        if (ov) { ov.classList.add('visible'); return; }
        ov = document.createElement('div');
        ov.id = 'ai-trans-settings-overlay';
        ov.innerHTML = '<div id="ai-trans-settings">'
            + '<div class="at-st-title">AI 翻译设置</div>'
            + '<div class="at-st-group"><label>API 接口地址</label><input type="text" id="at-s-endpoint" value="' + getConfig('apiEndpoint') + '"></div>'
            + '<div class="at-st-group"><label>API Key</label><input type="password" id="at-s-key" value="' + getConfig('apiKey') + '" placeholder="sk-..."></div>'
            + '<div class="at-st-row"><div class="at-st-group"><label>模型名称</label><input type="text" id="at-s-model" value="' + getConfig('apiModel') + '"></div>'
            + '<div class="at-st-group"><label>目标语言</label><input type="text" id="at-s-lang" value="' + getConfig('targetLang') + '"></div></div>'
            + '<div class="at-st-row"><div class="at-st-group"><label>并发数</label><input type="number" id="at-s-conc" value="' + getConfig('apiConcurrency') + '" min="1" max="30"></div></div>'
            + '<div style="margin:16px 0">'
            + '<div class="at-switch-group"><div><div class="at-switch-label">流式响应</div><div class="at-switch-desc">逐字显示翻译结果，体感更快</div></div><label class="at-switch"><input type="checkbox" id="at-s-stream" ' + (getConfig('enableStream') ? 'checked' : '') + '><span class="slider"></span></label></div>'
            + '<div class="at-switch-group"><div><div class="at-switch-label">翻译缓存</div><div class="at-switch-desc">缓存已翻译文本，避免重复请求</div></div><label class="at-switch"><input type="checkbox" id="at-s-cache" ' + (getConfig('enableCache') ? 'checked' : '') + '><span class="slider"></span></label></div>'
            + '</div>'
            + '<div class="at-st-group"><label>自定义提示词</label><textarea id="at-s-prompt" rows="4">' + getConfig('customPrompt') + '</textarea><div style="font-size:11px;color:var(--at-text-sec);margin-top:4px">可用变量: {targetLang} {text}</div></div>'
            + '<div class="at-st-actions"><button class="at-st-btn secondary" id="at-s-cancel">取消</button><button class="at-st-btn primary" id="at-s-save">保存设置</button></div>'
            + '</div>';
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add('visible'));
        ov.querySelector('#at-s-cancel').onclick = () => ov.classList.remove('visible');
        ov.querySelector('#at-s-save').onclick = () => {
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
        ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('visible'); });
    }

    // ========== Selection Translation ==========
    let triggerBtn = null, panel = null, currentController = null;
    let selectedText = '', panelVisible = false;

    function createTriggerBtn() {
        if (triggerBtn) return;
        triggerBtn = document.createElement('div');
        triggerBtn.id = 'ai-trans-trigger-btn';
        triggerBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12.87 15.07l-2.54-2.51.03-.03A17.52 17.52 0 0014.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04M18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12m-2.62 7l1.62-4.33L19.12 17h-3.24z"/></svg>';
        triggerBtn.title = '翻译选中文本';
        triggerBtn.addEventListener('click', onTriggerClick);
        document.body.appendChild(triggerBtn);
        triggerBtn.style.display = 'none';
    }

    function createPanel() {
        if (panel) return;
        panel = document.createElement('div');
        panel.id = 'ai-trans-panel';
        panel.innerHTML = '<div class="ai-trans-header">'
            + '<div class="ai-trans-title"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="url(#at-g)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="at-g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#6366f1"/><stop offset="100%" stop-color="#a78bfa"/></linearGradient></defs><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg><span>AI 翻译</span></div>'
            + '<div class="ai-trans-actions">'
            + '<button class="ai-trans-btn" title="复制译文" id="at-copy"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>'
            + '<button class="ai-trans-btn" title="关闭" id="at-close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>'
            + '</div></div><div class="ai-trans-body" id="ai-trans-panel-body"></div>';
        document.body.appendChild(panel);
        panel.querySelector('#at-copy').onclick = () => {
            const b = document.getElementById('ai-trans-panel-body');
            navigator.clipboard.writeText(b.innerText).then(() => {
                const btn = panel.querySelector('#at-copy');
                btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
                setTimeout(() => { btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>'; }, 1500);
            });
        };
        panel.querySelector('#at-close').onclick = hidePanel;
    }

    function showPanel(x, y) {
        if (!panel) createPanel();
        const pw = 360, ph = 420, pad = 12;
        if (x + pw > window.innerWidth - pad) x = window.innerWidth - pw - pad;
        if (x < pad) x = pad;
        if (y + ph > window.innerHeight - pad) y = window.innerHeight - ph - pad;
        if (y < pad) y = pad;
        panel.style.left = x + 'px';
        panel.style.top = y + 'px';
        requestAnimationFrame(() => panel.classList.add('visible'));
        panelVisible = true;
    }

    function hidePanel() {
        if (panel) panel.classList.remove('visible');
        panelVisible = false;
    }

    function onTriggerClick() {
        if (!selectedText) return;
        showPanel(triggerBtn.offsetLeft + 40, triggerBtn.offsetTop);
        translateSelected(selectedText);
    }

    function escapeHtml(str) {
        const d = document.createElement('div');
        d.textContent = str;
        return d.innerHTML;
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
                bodyEl.innerHTML = '<div class="ai-trans-cache-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>来自缓存</div>' + escapeHtml(cached);
                titleSpan.textContent = 'AI 翻译 (' + targetLang + ')';
                return;
            }
        }

        bodyEl.innerHTML = '<div class="ai-trans-loading"><div class="dot-flash"><span></span><span></span><span></span></div>翻译中...</div>';
        titleSpan.textContent = '翻译中...';

        if (currentController) { try { currentController.abort(); } catch(e){} }

        const promptText = getConfig('customPrompt').replace(/{targetLang}/g, targetLang).replace(/{text}/g, text);
        const useStream = getConfig('enableStream');

        currentController = GM_xmlhttpRequest({
            method: 'POST',
            url: getConfig('apiEndpoint'),
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
            data: JSON.stringify({ model: getConfig('apiModel'), messages: [{ role: 'user', content: promptText }], temperature: 0.3, stream: useStream }),
            timeout: 30000,
            responseType: useStream ? 'moz-chunked-text' : undefined,
            onprogress: useStream ? function(e) {
                try {
                    const lines = e.responseText.split('\n').filter(l => l.startsWith('data: ') && l !== 'data: [DONE]');
                    let result = '';
                    for (const line of lines) {
                        try {
                            const json = JSON.parse(line.slice(6));
                            if (json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content) {
                                result += json.choices[0].delta.content;
                            }
                        } catch(pe) {}
                    }
                    if (result) {
                        bodyEl.innerHTML = '<span class="ai-trans-cursor">' + escapeHtml(result) + '</span>';
                        titleSpan.textContent = 'AI 翻译 (' + targetLang + ')';
                        bodyEl.scrollTop = bodyEl.scrollHeight;
                    }
                } catch(err) {}
            } : undefined,
            onload: function(response) {
                if (response.status >= 200 && response.status < 300) {
                    try {
                        let translation;
                        if (useStream) {
                            const lines = response.responseText.split('\n').filter(l => l.startsWith('data: ') && l !== 'data: [DONE]');
                            let result = '';
                            for (const line of lines) {
                                try {
                                    const json = JSON.parse(line.slice(6));
                                    if (json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content) result += json.choices[0].delta.content;
                                } catch(pe) {}
                            }
                            translation = result.trim();
                            if (!translation) { const json = JSON.parse(response.responseText); translation = json.choices[0].message.content.trim(); }
                        } else {
                            translation = JSON.parse(response.responseText).choices[0].message.content.trim();
                        }
                        bodyEl.textContent = translation;
                        titleSpan.textContent = 'AI 翻译 (' + targetLang + ')';
                        if (enableCache) setCache(text, targetLang, translation);
                    } catch (e) {
                        bodyEl.innerHTML = '<span style="color:#ef4444">解析失败: ' + escapeHtml(e.message) + '</span>';
                        titleSpan.textContent = '错误';
                    }
                } else {
                    bodyEl.innerHTML = '<span style="color:#ef4444">请求失败 (HTTP ' + response.status + ')<br>' + escapeHtml(response.responseText || '请检查 Base URL') + '</span>';
                    titleSpan.textContent = '请求错误';
                }
            },
            onerror: function() { bodyEl.innerHTML = '<span style="color:#ef4444">网络错误，请检查网络或 API 地址。</span>'; titleSpan.textContent = '网络错误'; },
            ontimeout: function() { bodyEl.innerHTML = '<span style="color:#ef4444">请求超时，请重试。</span>'; titleSpan.textContent = '超时'; }
        });
    }

    // ========== Global Translation ==========
    let isPageTranslated = false;
    const originalNodeMap = new Map();

    function createGlobalBar() {
        const icon = document.createElement('div');
        icon.id = 'ai-trans-settings-icon';
        icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
        icon.onclick = showSettings;
        document.body.appendChild(icon);

        const bar = document.createElement('div');
        bar.id = 'ai-trans-global-bar';
        bar.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg><span id="ai-trans-global-text">翻译整页 (极速)</span>';
        bar.onclick = togglePageTranslation;
        document.body.appendChild(bar);

        const prog = document.createElement('div');
        prog.id = 'ai-trans-progress';
        prog.style.width = '0%';
        prog.style.display = 'none';
        document.body.appendChild(prog);
    }

    function togglePageTranslation() {
        if (!getConfig('apiKey')) { showSettings(); return; }
        if (isPageTranslated) restorePageToOriginal(); else startGlobalTranslation();
    }

    function updateGlobalBarUI(translated) {
        const t = document.getElementById('ai-trans-global-text');
        if (t) t.textContent = translated ? '还原网页' : '翻译整页 (极速)';
    }

    function getTextNodes() {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
                const p = node.parentElement;
                if (!p) return NodeFilter.FILTER_REJECT;
                const tag = p.tagName;
                if (['SCRIPT','STYLE','NOSCRIPT','CODE','PRE','TEXTAREA','INPUT'].includes(tag)) return NodeFilter.FILTER_REJECT;
                if (p.closest('#ai-trans-panel') || p.closest('#ai-trans-settings-overlay') || p.closest('#ai-trans-global-bar') || p.closest('#ai-trans-settings-icon') || p.closest('#ai-trans-progress')) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        return nodes;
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
        updateGlobalBarUI(true);
        textNodes.forEach(n => { if (!originalNodeMap.has(n)) originalNodeMap.set(n, n.textContent); });

        const segments = [];
        let cur = { nodes: [], text: '', len: 0 };
        for (const node of textNodes) {
            const t = node.textContent.trim();
            if (!t) continue;
            if (cur.len + t.length > 500 && cur.nodes.length > 0) { segments.push(cur); cur = { nodes: [], text: '', len: 0 }; }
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
                if (enableCache) {
                    const cached = getCached(seg.text, targetLang);
                    if (cached) { applyTranslation(seg, cached); completed++; progBar.style.width = (completed / segments.length * 100) + '%'; continue; }
                }
                const promptText = customPrompt.replace(/{targetLang}/g, targetLang).replace(/{text}/g, seg.text);
                try {
                    const result = await new Promise((resolve, reject) => {
                        GM_xmlhttpRequest({
                            method: 'POST', url: apiEndpoint,
                            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
                            data: JSON.stringify({ model: apiModel, messages: [{ role: 'user', content: promptText }], temperature: 0.3 }),
                            timeout: 30000,
                            onload(res) { if (res.status >= 200 && res.status < 300) { try { resolve(JSON.parse(res.responseText).choices[0].message.content.trim()); } catch(e) { reject(e); } } else { reject(new Error('HTTP ' + res.status)); } },
                            onerror: reject, ontimeout: () => reject(new Error('timeout'))
                        });
                    });
                    applyTranslation(seg, result);
                    if (enableCache) setCache(seg.text, targetLang, result);
                } catch(e) { console.error('翻译失败:', e); }
                completed++;
                progBar.style.width = (completed / segments.length * 100) + '%';
            }
        }

        await Promise.all(Array.from({ length: Math.min(concurrency, segments.length) }, () => next()));
        setTimeout(() => { progBar.style.display = 'none'; progBar.style.width = '0%'; }, 800);
    }

    function applyTranslation(seg, translatedText) {
        const parts = translatedText.split('\n---\n');
        const nodes = seg.nodes;
        if (parts.length === nodes.length) { nodes.forEach((n, i) => { n.textContent = parts[i]; }); }
        else { if (nodes.length > 0) nodes[0].textContent = translatedText; for (let i = 1; i < nodes.length; i++) nodes[i].textContent = ''; }
    }

    function restorePageToOriginal() {
        originalNodeMap.forEach((text, node) => { node.textContent = text; });
        originalNodeMap.clear();
        isPageTranslated = false;
        updateGlobalBarUI(false);
    }

    // ========== Events ==========
    document.addEventListener('mouseup', (e) => {
        if (e.target.closest('#ai-trans-panel') || e.target.closest('#ai-trans-trigger-btn') || e.target.closest('#ai-trans-settings-overlay') || e.target.closest('#ai-trans-global-bar') || e.target.closest('#ai-trans-settings-icon')) return;
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : '';
        if (text && text.length > 0 && text.length < 5000) {
            selectedText = text;
            if (!triggerBtn) createTriggerBtn();
            const range = sel.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            triggerBtn.style.left = (rect.right + window.scrollX + 6) + 'px';
            triggerBtn.style.top = (rect.top + window.scrollY - 6) + 'px';
            triggerBtn.style.display = 'flex';
        } else {
            if (triggerBtn) triggerBtn.style.display = 'none';
        }
    });

    document.addEventListener('mousedown', (e) => {
        if (!e.target.closest('#ai-trans-trigger-btn') && !e.target.closest('#ai-trans-panel')) {
            if (triggerBtn) triggerBtn.style.display = 'none';
            hidePanel();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            hidePanel();
            const ov = document.getElementById('ai-trans-settings-overlay');
            if (ov) ov.classList.remove('visible');
        }
    });

    // ========== Init ==========
    createGlobalBar();
    GM_registerMenuCommand('⚡ AI 全局极速翻译/还原', togglePageTranslation);
    GM_registerMenuCommand('⚙️ 打开 AI 翻译设置', showSettings);

})();