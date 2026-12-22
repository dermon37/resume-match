/* ============================================================
   简历匹配魔法工具 · Demo 应用逻辑
   4 个页面（#/home #/result #/learn #/optimize）+ 双引擎 + PDF 解析 + 分享/导出
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pct(n) { return Math.round(n * 100) + '%'; }

  /* ---------- 状态 ---------- */
  var MAX_PDF = 5 * 1024 * 1024;
  var state = {
    route: 'home',
    report: null,
    resumeText: '',
    resumeSource: 'none', // none | pdf | text
    pdfName: '', pdfSize: 0,
    jdText: '',
    engine: { mode: 'local', pat: '', botId: '', base: 'https://api.coze.cn', dsKey: '', dsBase: 'https://api.deepseek.com', dsModel: 'deepseek-chat' },
    chat: [],
    optimizeBooted: false,
    editedResume: '',
    editingTouched: false,
    busy: false,
    chatBusy: false,
    lastFailedMessage: '',
    shareDataUrl: '',
    stageTimers: []
  };

  var SESSION_KEY = 'rm_session_v1';
  var ENGINE_KEY = 'rm_engine_config';

  /* ---------- Toast ---------- */
  var toastTimer = null;
  function toast(msg, isError) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.toggle('error', !!isError);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, isError ? 4200 : 2600);
  }

  /* ---------- 引擎配置 ---------- */
  function loadEngine() {
    try {
      var raw = localStorage.getItem(ENGINE_KEY);
      if (raw) {
        var cfg = JSON.parse(raw);
        if (cfg && typeof cfg === 'object') {
          state.engine = {
            mode: (cfg.mode === 'coze' || cfg.mode === 'deepseek') ? cfg.mode : 'local',
            pat: cfg.pat || '', botId: cfg.botId || '', base: cfg.base || 'https://api.coze.cn',
            dsKey: cfg.dsKey || '', dsBase: cfg.dsBase || 'https://api.deepseek.com', dsModel: cfg.dsModel || 'deepseek-chat'
          };
        }
      }
    } catch (e) { /* localStorage 不可用 */ }
    if (state.engine.mode === 'coze' && (!state.engine.pat || !state.engine.botId)) state.engine.mode = 'local';
    if (state.engine.mode === 'deepseek' && !state.engine.dsKey) state.engine.mode = 'local';
  }
  function saveEngine(cfg) {
    try { localStorage.setItem(ENGINE_KEY, JSON.stringify(cfg)); return true; }
    catch (e) { return false; }
  }
  function engineLabel() {
    if (state.engine.mode === 'coze') return 'Coze 大模型';
    if (state.engine.mode === 'deepseek') return 'DeepSeek 大模型';
    return '本地演示引擎';
  }
  function updateEngineBadge() {
    var btn = $('#engineBtn');
    $('#engineLabel').textContent = engineLabel();
    btn.classList.toggle('coze', state.engine.mode !== 'local');
    var tip = state.engine.mode === 'coze' ? '当前：Coze 大模型'
      : state.engine.mode === 'deepseek' ? '当前：DeepSeek 大模型（' + (state.engine.dsModel || 'deepseek-chat') + '）'
      : '当前：本地演示引擎';
    btn.title = tip + '（点击切换 / 配置）';
  }

  /* ---------- 会话保持（仅当前标签页 sessionStorage，不存 PDF 文件与原文二进制） ---------- */
  var saveTimer = null;
  function saveSession() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        if (!state.report && !state.resumeText && !state.jdText && !state.chat.length) { sessionStorage.removeItem(SESSION_KEY); return; }
        var reportCopy = null;
        if (state.report) {
          reportCopy = JSON.parse(JSON.stringify(state.report));
          if (reportCopy.resume_parsed) delete reportCopy.resume_parsed.raw_text;
        }
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          report: reportCopy, resumeText: state.resumeText, resumeSource: state.resumeSource,
          pdfName: state.pdfName, pdfSize: state.pdfSize, jdText: state.jdText,
          chat: state.chat, optimizeBooted: state.optimizeBooted,
          editedResume: state.editedResume, editingTouched: state.editingTouched
        }));
      } catch (e) { /* 超出配额或隐私模式时静默降级为内存状态 */ }
    }, 120);
  }
  function loadSession() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (s.report && s.report.overall && Array.isArray(s.report.dimensions) && s.report.dimensions.length === 4) state.report = s.report;
      state.resumeText = s.resumeText || '';
      state.resumeSource = s.resumeSource || (state.resumeText ? 'text' : 'none');
      state.pdfName = s.pdfName || ''; state.pdfSize = s.pdfSize || 0;
      state.jdText = s.jdText || '';
      state.chat = Array.isArray(s.chat) ? s.chat : [];
      state.optimizeBooted = !!s.optimizeBooted;
      state.editedResume = s.editedResume || '';
      state.editingTouched = !!s.editingTouched;
      if (state.report && state.report.resume_parsed) state.report.resume_parsed.raw_text = state.resumeText;
    } catch (e) { /* ignore */ }
  }

  /* ---------- 路由 ---------- */
  function validReport() {
    return !!(state.report && state.report.overall && typeof state.report.overall.score === 'number' && Array.isArray(state.report.dimensions) && state.report.dimensions.length === 4);
  }
  function currentRoute() {
    var h = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return ['home', 'result', 'learn', 'optimize'].indexOf(h) !== -1 ? h : 'home';
  }
  function navigate(route) {
    if (currentRoute() === route && location.hash) { renderRoute(); return; }
    location.hash = '#/' + route;
  }
  function onRoute() {
    var r = currentRoute();
    if (r !== 'home' && !validReport()) {
      toast('请先上传简历并完成分析。', true);
      if (location.hash !== '#/home') { location.hash = '#/home'; return; }
      r = 'home';
    }
    state.route = r;
    renderRoute();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function renderRoute() {
    var r = state.route;
    $$('.view').forEach(function (v) { v.hidden = v.getAttribute('data-view') !== r; });
    $$('.nav-tab').forEach(function (t) {
      var target = t.getAttribute('data-route');
      t.classList.toggle('active', target === r);
      if (target === 'result' || target === 'learn' || target === 'optimize') t.classList.toggle('disabled', !validReport());
    });
    updateEngineBadge();
    if (r === 'home') renderHomeState();
    else if (r === 'result') renderResult();
    else if (r === 'learn') renderLearn();
    else if (r === 'optimize') renderOptimize();
  }

  /* ============================================================
     首页
     ============================================================ */
  var dzEl, fileInput, resumeErrEl, jdErrEl;

  function updateCounters() {
    var rt = $('#resumeText'), jd = $('#jdText');
    if (rt) { $('#resumeCount').textContent = rt.value.length; }
    if (jd) { $('#jdCount').textContent = jd.value.length; }
  }

  function renderHomeState() {
    dzEl = $('#dropzone'); fileInput = $('#fileInput'); resumeErrEl = $('#resumeError'); jdErrEl = $('#jdError');
    var rt = $('#resumeText'), jd = $('#jdText');
    if (rt && !rt.value && state.resumeSource === 'text') rt.value = state.resumeText || '';
    if (jd && !jd.value) jd.value = state.jdText || '';
    updateCounters();
    if (state.resumeSource === 'pdf' && state.pdfName && state.resumeText) showDzFile();
    else if (state.resumeSource === 'text' && state.resumeText) { showDzEmpty(); }
    else { showDzEmpty(); }
    setAnalyzeBusy(false);
  }

  function showDzEmpty() {
    dzEl.classList.remove('has-file');
    $('#dzEmpty').hidden = false;
    $('#dzFile').hidden = true;
    $('#dzWorking').hidden = true;
  }
  function showDzFile() {
    dzEl.classList.add('has-file');
    $('#dzEmpty').hidden = true;
    $('#dzWorking').hidden = true;
    $('#dzFile').hidden = false;
    $('#dzFileName').textContent = state.pdfName;
    var kb = state.pdfSize / 1024;
    $('#dzFileMeta').textContent = (kb >= 1024 ? (kb / 1024).toFixed(2) + ' MB' : Math.round(kb) + ' KB');
  }
  function showDzWorking() {
    dzEl.classList.remove('has-file');
    $('#dzEmpty').hidden = true;
    $('#dzFile').hidden = true;
    $('#dzWorking').hidden = false;
  }
  function showResumeError(code, msg) {
    resumeErrEl.textContent = msg;
    resumeErrEl.setAttribute('data-code', code);
    resumeErrEl.hidden = false;
  }
  function clearResumeError() { resumeErrEl.hidden = true; resumeErrEl.textContent = ''; resumeErrEl.removeAttribute('data-code'); }
  function showJdError(code, msg) {
    jdErrEl.textContent = msg;
    jdErrEl.setAttribute('data-code', code);
    jdErrEl.hidden = false;
  }
  function clearJdError() { jdErrEl.hidden = true; jdErrEl.textContent = ''; jdErrEl.removeAttribute('data-code'); }

  function resetPdfVisual() {
    state.pdfName = ''; state.pdfSize = 0;
    if (state.resumeSource === 'pdf') { state.resumeSource = 'none'; state.resumeText = ''; }
    fileInput.value = '';
    showDzEmpty();
  }

  function handleFiles(fileList) {
    if (state.busy) return;
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var multiNotice = files.length > 1;
    if (multiNotice) toast('一次仅支持上传 1 份简历，已为你选择第一个文件。');
    var file = files[0];
    clearResumeError();
    var isPdf = (file.type === 'application/pdf') || /\.pdf$/i.test(file.name);
    if (!isPdf) { showResumeError('E-UP-01', '仅支持 PDF 格式的简历，请重新选择文件。'); toast('文件格式不支持', true); fileInput.value = ''; return; }
    if (file.size > MAX_PDF) { showResumeError('E-UP-02', '文件大小超过 5MB，请压缩后重新上传。'); toast('文件过大', true); fileInput.value = ''; return; }
    readPdf(file, multiNotice);
  }

  function readPdf(file, multiNotice) {
    if (!window.pdfjsLib) {
      showDzEmpty();
      showResumeError('E-UP-05', 'PDF 解析组件未能加载。请检查 lib/pdf.min.js 是否存在，或直接粘贴简历文本。');
      $('#pasteBox').open = true;
      return;
    }
    try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; } catch (e) {}
    showDzWorking();
    file.arrayBuffer().then(function (buf) {
      return window.pdfjsLib.getDocument({ data: buf }).promise;
    }).then(function (pdf) {
      var pages = [];
      for (var i = 1; i <= pdf.numPages; i++) pages.push(i);
      return pages.reduce(function (chain, n) {
        return chain.then(function (acc) {
          return pdf.getPage(n).then(function (page) { return page.getTextContent(); }).then(function (content) {
            // 按文本项拼接：中文逐字项直接相连，遇到英文/数字边界补空格，避免把中文拆成「教 育 背 景」
            var text = '', line = '';
            content.items.forEach(function (it) {
              var s = it.str || '';
              if (s) {
                if (line && (/[A-Za-z0-9]$/.test(line) || /^[A-Za-z0-9]/.test(s))) line += ' ';
                line += s;
              }
              if (it.hasEOL) { text += line + '\n'; line = ''; }
            });
            if (line) text += line + '\n';
            acc.push(text);
            return acc;
          });
        });
      }, Promise.resolve([])).then(function (arr) { return arr.join('\n'); });
    }).then(function (text) {
      text = String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      if (text.replace(/\s/g, '').length < 50) {
        resetPdfVisual();
        showResumeError('E-UP-05', '未从 PDF 中读取到文字，可能是扫描件。请上传文字版 PDF，或直接粘贴简历文本。');
        $('#pasteBox').open = true;
        return;
      }
      state.resumeText = text;
      state.resumeSource = 'pdf';
      state.pdfName = file.name;
      state.pdfSize = file.size;
      $('#resumeText').value = '';
      updateCounters();
      clearResumeError();
      showDzFile();
      saveSession();
      toast(multiNotice ? '一次仅支持上传 1 份简历，已为你解析第一份：' + file.name : '简历已解析就绪：' + file.name);
    }).catch(function (err) {
      resetPdfVisual();
      var name = err && err.name;
      if (name === 'PasswordException') showResumeError('E-UP-04', '这份 PDF 已加密，无法读取内容。请解除密码后重新上传。');
      else showResumeError('E-UP-05', '未从 PDF 中读取到文字，可能是扫描件或文件已损坏。请上传文字版 PDF，或直接粘贴简历文本。');
      $('#pasteBox').open = true;
    });
    fileInput.value = '';
  }

  function bindHomeEvents() {
    dzEl = $('#dropzone'); fileInput = $('#fileInput'); resumeErrEl = $('#resumeError'); jdErrEl = $('#jdError');

    function openPicker(e) { if (e) e.stopPropagation(); if (!state.busy) fileInput.click(); }
    $('#browseBtn').addEventListener('click', openPicker);
    dzEl.addEventListener('click', function (e) {
      if (e.target.closest('#dzRemove')) return;
      if ($('#dzFile').hidden === false || $('#dzWorking').hidden === false) return;
      if (!state.busy) fileInput.click();
    });
    dzEl.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && $('#dzFile').hidden !== false && !state.busy) { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener('change', function () { handleFiles(fileInput.files); });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dzEl.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); if (!state.busy) dzEl.classList.add('dragover'); });
    });
    dzEl.addEventListener('dragleave', function (e) { e.preventDefault(); dzEl.classList.remove('dragover'); });
    dzEl.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation(); dzEl.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
    });
    // 防止拖到页面其他位置时浏览器直接打开文件
    ['dragover', 'drop'].forEach(function (ev) { window.addEventListener(ev, function (e) { if (!dzEl.contains(e.target)) e.preventDefault(); }); });

    $('#dzRemove').addEventListener('click', function (e) {
      e.stopPropagation();
      resetPdfVisual();
      clearResumeError();
    });

    $('#resumeText').addEventListener('input', function () {
      var v = this.value;
      state.resumeText = v;
      if (v.trim().length > 0) {
        if (state.resumeSource === 'pdf' || state.resumeSource === 'none') { resetPdfVisual(); state.resumeSource = 'text'; state.resumeText = v; }
        else state.resumeSource = 'text';
        clearResumeError();
      } else {
        state.resumeSource = 'none';
        state.resumeText = '';
      }
      updateCounters();
      saveSession();
    });
    $('#jdText').addEventListener('input', function () {
      state.jdText = this.value;
      if (state.jdText.trim().length >= 20) clearJdError();
      updateCounters();
      saveSession();
    });
    $('#sampleBtn').addEventListener('click', function () {
      if (state.busy) return;
      resetPdfVisual();
      var S = window.RMEngine.SAMPLES;
      $('#resumeText').value = S.resumeText;
      $('#jdText').value = S.jdText;
      state.resumeText = S.resumeText; state.resumeSource = 'text';
      state.jdText = S.jdText;
      $('#pasteBox').open = true;
      clearResumeError(); clearJdError();
      updateCounters(); saveSession();
      toast('已填入示例简历与岗位描述，点击「分析简历」即可体验');
    });
    $('#analyzeForm').addEventListener('submit', function (e) { e.preventDefault(); startAnalyze(false); });
    $('#retryAnalyzeBtn').addEventListener('click', function () { startAnalyze(false); });
    $('#fallbackLocalBtn').addEventListener('click', function () { startAnalyze(true); });
    updateCounters();
  }

  /* ---------- 分析流程 ---------- */
  function setAnalyzeBusy(busy) {
    var btn = $('#analyzeBtn');
    if (!btn) return;
    btn.disabled = busy;
    $('#analyzeBtnText').textContent = busy ? '分析中…' : '分析简历';
    $('#sampleBtn').disabled = busy;
  }
  function clearStageTimers() { state.stageTimers.forEach(clearInterval); state.stageTimers = []; }
  function setStage(i, cls) {
    $$('#loadingStages li').forEach(function (li) {
      var idx = parseInt(li.getAttribute('data-stage'), 10);
      if (idx < i) { li.className = 'done'; }
      else if (idx === i) { li.className = cls || 'active'; }
      else { li.className = ''; }
    });
  }
  function showLoading(engineMode) {
    $('#analyzeErrorPanel').hidden = true;
    $('#loadingPanel').hidden = false;
    $('#loadingTitle').textContent = engineMode === 'coze'
      ? 'Coze 大模型正在分析，通常需要 10–30 秒…'
      : engineMode === 'deepseek'
        ? 'DeepSeek 大模型正在阅读简历与岗位，通常需要 15–45 秒…'
        : '正在分析，请稍候…';
    setStage(0, 'active');
  }
  function hideLoading() { $('#loadingPanel').hidden = true; clearStageTimers(); }

  function startAnalyze(forceLocal) {
    if (state.busy) return;
    clearResumeError(); clearJdError();
    var resumeText = (state.resumeSource === 'text' ? $('#resumeText').value : state.resumeText).trim();
    var jdText = ($('#jdText').value || '').trim();
    var ok = true;
    if (!resumeText) {
      showResumeError('E-INPUT-01', '请先上传 PDF 简历，或粘贴简历文本。');
      ok = false;
      if ($('#resumeText').value || state.resumeSource === 'none') { /* 无操作 */ }
      $('#dropzone').focus();
    } else if (resumeText.length < 50) {
      showResumeError('E-RES-01', '简历内容太少，至少输入 50 个字，才能进行匹配分析。');
      $('#pasteBox').open = true;
      $('#resumeText').focus();
      ok = false;
    }
    if (!jdText) {
      showJdError('E-JD-01', '请粘贴岗位描述（JD）后再开始分析。');
      if (ok) $('#jdText').focus();
      ok = false;
    } else if (jdText.length < 20) {
      showJdError('E-JD-02', '岗位描述太短了，至少输入 20 个字，匹配结果会更准确。');
      if (ok) $('#jdText').focus();
      ok = false;
    } else if (jdText.length > 8000) {
      showJdError('E-JD-03', '岗位描述最多 8000 字，请精简后重试。');
      if (ok) $('#jdText').focus();
      ok = false;
    }
    if (!ok) { toast('请先补全提示的内容', true); return; }

    state.resumeText = resumeText;
    state.jdText = jdText;
    saveSession();

    var engineKind = (state.engine.mode === 'coze' || state.engine.mode === 'deepseek') && !forceLocal ? state.engine.mode : 'local';
    var useModel = engineKind !== 'local';
    state.busy = true;
    setAnalyzeBusy(true);
    showLoading(engineKind);
    $('#fallbackLocalBtn').hidden = true;
    state.lastErrorIsCoze = useModel;
    state.lastAnalyzePayload = { resumeText: resumeText, jdText: jdText };

    // 阶段进度
    var stage = 0;
    var stepMs = useModel ? 1400 : 360;
    state.stageTimers.push(setInterval(function () {
      stage = Math.min(3, stage + 1);
      setStage(stage, 'active');
    }, stepMs));

    if (!useModel) {
      setTimeout(function () {
        var report;
        try {
          report = window.RMEngine.analyze({ resumeText: resumeText, jdText: jdText });
        } catch (err) {
          failAnalysis(err, false, 'local');
          return;
        }
        setStage(4, 'done');
        $$('#loadingStages li').forEach(function (li) { li.className = 'done'; });
        setTimeout(function () { finishAnalysis(report); }, 420);
      }, 360);
    } else {
      var prompt = window.RMCoze.buildAnalyzePrompt(resumeText, jdText);
      var attempt = 0;
      function runModelAnalyze() {
        attempt++;
        var req;
        if (engineKind === 'coze') {
          req = window.RMCoze.chat({ pat: state.engine.pat, botId: state.engine.botId, base: state.engine.base, prompt: prompt, timeoutMs: 30000 });
        } else {
          req = window.RMLLM.chat({ apiKey: state.engine.dsKey, base: state.engine.dsBase, model: state.engine.dsModel, prompt: prompt, timeoutMs: 120000, json: true });
        }
        req.then(function (text) {
          var report;
          try {
            report = normalizeCozeReport(window.RMCoze.extractJson(text), resumeText, jdText, engineKind);
          } catch (err) {
            // 模型偶尔会多输出解释文字或漏字段：格式类错误自动重试 1 次
            if (attempt < 2 && (err.message === 'INVALID_JSON' || err.message === 'INVALID_REPORT')) { runModelAnalyze(); return; }
            failAnalysis(err, true, engineKind); return;
          }
          finishAnalysis(report);
        }).catch(function (err) {
          failAnalysis(err, true, engineKind);
        });
      }
      runModelAnalyze();
    }
  }

  function finishAnalysis(report) {
    clearStageTimers();
    hideLoading();
    state.busy = false;
    setAnalyzeBusy(false);
    state.report = report;
    state.chat = [];
    state.optimizeBooted = false;
    state.editedResume = '';
    state.editingTouched = false;
    try { state.report.resume_parsed.raw_text = state.resumeText; } catch (e) {}
    saveSession();
    navigate('result');
    toast('分析完成：匹配率 ' + report.overall.score + '%（' + report.overall.label + '）');
  }

  function failAnalysis(err, isModel, engineKind) {
    clearStageTimers();
    hideLoading();
    state.busy = false;
    setAnalyzeBusy(false);
    var code = err && err.message;
    var msg;
    if (code === 'E-RES-01') msg = '简历内容太少，至少输入 50 个字，才能进行匹配分析。';
    else if (code === 'E-JD-02') msg = '岗位描述太短了，至少输入 20 个字，匹配结果会更准确。';
    else if (code === 'E-CFG-01') msg = engineKind === 'deepseek' ? '请填写 DeepSeek API Key 后再启用 DeepSeek 模式。' : '请填写访问令牌（PAT）与 Bot ID 后再启用 Coze 模式。';
    else if (/^请求超时/.test(code || '')) msg = '分析超时了，请稍后重试。你已填写的内容已保留。';
    else if (code === 'INVALID_JSON' || code === 'INVALID_REPORT') msg = 'AI 分析返回的数据格式不符合约定（已自动重试 1 次）。请稍后重试，或切换到本地演示引擎。';
    else if (engineKind === 'deepseek') msg = 'DeepSeek 服务暂时不可用：' + (code || '未知错误') + '。可以重试，或改用本地演示引擎。';
    else if (isModel) msg = 'Coze 服务暂时不可用：' + (code || '未知错误') + '。可以重试，或改用本地演示引擎。';
    else msg = '本地演示引擎分析失败：' + (code || '未知错误') + '。请检查输入后重试。';
    $('#analyzeErrorMsg').textContent = msg;
    $('#analyzeErrorPanel').hidden = false;
    $('#fallbackLocalBtn').hidden = !isModel;
    toast('分析未完成，请查看提示', true);
  }

  /* ---------- 大模型报告校验与归一化（Coze / DeepSeek 共用） ---------- */
  function normalizeCozeReport(obj, resumeText, jdText, engineKind) {
    function invalid() { throw new Error('INVALID_REPORT'); }
    if (!obj || typeof obj !== 'object') invalid();
    var dimsIn = obj.dimensions;
    if (!Array.isArray(dimsIn) || dimsIn.length !== 4) invalid();
    var order = [
      { key: 'skill', name: '技能匹配度', weight: 0.40, glyph: '技' },
      { key: 'experience', name: '工作经验匹配度', weight: 0.25, glyph: '经' },
      { key: 'project', name: '项目经验匹配度', weight: 0.20, glyph: '项' },
      { key: 'other', name: '其他方面匹配度', weight: 0.15, glyph: '他' }
    ];
    var dims = order.map(function (o) {
      var d = null;
      for (var i = 0; i < dimsIn.length; i++) {
        var key = String(dimsIn[i].key || '').toLowerCase();
        if (key === o.key || (o.key === 'skill' && /技能/.test(dimsIn[i].name || '')) || (o.key === 'experience' && /经验/.test(dimsIn[i].name || '') && !/项目/.test(dimsIn[i].name || '')) || (o.key === 'project' && /项目/.test(dimsIn[i].name || '')) || (o.key === 'other' && /其他/.test(dimsIn[i].name || ''))) { d = dimsIn[i]; break; }
      }
      if (!d) invalid();
      var score = Number(d.score);
      if (!isFinite(score) || score < 0 || score > 100) invalid();
      return {
        key: o.key, name: o.name, weight: o.weight, glyph: o.glyph,
        score: Math.round(score),
        gaps: Array.isArray(d.gaps) && d.gaps.length ? d.gaps.map(String) : ['该维度未返回具体不足说明'],
        suggestions: Array.isArray(d.suggestions) && d.suggestions.length ? d.suggestions.map(String) : ['保持当前做法，围绕岗位关键词继续打磨细节']
      };
    });
    var jd = obj.jd_summary || {};
    if (!jd.title) invalid();
    function arr(v, fb) { return Array.isArray(v) && v.length ? v.map(String) : fb; }
    var keywords = Array.isArray(jd.keywords) ? jd.keywords.filter(function (k) { return k && k.name; }).map(function (k) {
      return { name: String(k.name), importance: k.importance === 'bonus' ? 'bonus' : 'must' };
    }) : [];
    var opt = obj.optimization || {};
    if (typeof opt.optimized_resume !== 'string' || opt.optimized_resume.trim().length < 20) invalid();
    var changes = Array.isArray(opt.changes) ? opt.changes.filter(function (c) { return c && (c.after || c.before); }).map(function (c) {
      return { before: String(c.before || ''), after: String(c.after || ''), reason: String(c.reason || '优化表达') };
    }) : [];
    var learning = obj.learning || {};
    var directions = Array.isArray(learning.directions) ? learning.directions.filter(function (d) { return d && d.title; }).map(function (d, idx) {
      var stages = Array.isArray(d.stages) ? d.stages.map(function (s) {
        return {
          name: String(s.name || '阶段'), weeks: Number(s.weeks) || 2, goal: String(s.goal || ''),
          tasks: Array.isArray(s.tasks) ? s.tasks.map(String) : [],
          resources: Array.isArray(s.resources) ? s.resources.filter(function (r) { return r && r.name; }).map(function (r) { return { name: String(r.name), url: String(r.url || '#') }; }) : []
        };
      }) : [];
      if (stages.length < 2) invalid();
      return {
        key: String(d.key || ('dir' + idx)), title: String(d.title), tagline: String(d.tagline || ''), why: String(d.why || ''),
        skills: Array.isArray(d.skills) ? d.skills.map(String) : [], duration: String(d.duration || '约 8 周'), stages: stages
      };
    }) : [];
    if (!directions.length) invalid();
    var overallScore = Math.round(dims.reduce(function (a, d) { return a + d.score * d.weight; }, 0));
    var lv = window.RMEngine.levelOf(overallScore);
    // 本地解析结果用于「原始简历」展示与后续本地降级
    var parsed;
    try { parsed = window.RMEngine._internals.parseResume(resumeText, jd); } catch (e) { parsed = { name: '候选人', years: 0, education: '未知', skills: [], sections: [], completeness: 0 }; }
    return {
      engine: engineKind === 'deepseek' ? 'deepseek' : 'coze',
      generated_at: new Date().toISOString(),
      overall: { score: overallScore, level: lv.level, label: lv.label },
      dimensions: dims,
      jd_summary: {
        title: String(jd.title), experience: String(jd.experience || '未注明'), education: String(jd.education || '未注明'),
        responsibilities: arr(jd.responsibilities, ['详见岗位描述原文']), requirements: arr(jd.requirements, ['详见岗位描述原文']),
        bonus: Array.isArray(jd.bonus) ? jd.bonus.map(String) : [], keywords: keywords
      },
      resume_parsed: {
        name: parsed.name, years: parsed.years, education: parsed.education, skills: parsed.skills,
        sections: parsed.sections, completeness: parsed.completeness, hasCert: parsed.hasCert, raw_text: resumeText
      },
      optimization: {
        optimized_resume: opt.optimized_resume.trim() + '\n', changes: changes,
        suggestions: Array.isArray(opt.suggestions) ? opt.suggestions.map(String) : []
      },
      learning: {
        gaps: Array.isArray(learning.gaps) ? learning.gaps.filter(function (g) { return g && g.skill; }).map(function (g) { return { skill: String(g.skill), priority: g.priority === 'bonus' ? 'bonus' : 'must', dimension: String(g.dimension || 'skill') }; }) : [],
        directions: directions,
        lead: String(learning.lead || '按优先级逐个补齐方向，并把阶段产出写回简历。')
      }
    };
  }

  /* ============================================================
     分析结果页
     ============================================================ */
  function dimByKey(report, key) {
    for (var i = 0; i < report.dimensions.length; i++) if (report.dimensions[i].key === key) return report.dimensions[i];
    return report.dimensions[0];
  }
  function verdictText(report) {
    var dims = report.dimensions.slice().sort(function (a, b) { return b.score - a.score; });
    var strong = dims[0], weak = dims[dims.length - 1];
    var level = report.overall.level;
    var tail = {
      A: '核心要求基本满足，建议优化表达后直接投递。',
      B: '大部分要求已匹配，补齐 1–2 项短板后会更有把握。',
      C: '存在明显差距，建议先按下方建议修改简历，并同步补齐关键技能。',
      D: '当前匹配度偏低，建议优先查看学习方向，谨慎投递。'
    }[level] || '';
    return '优势在「' + strong.name.replace('匹配度', '') + '」（' + strong.score + ' 分），最需补强的是「' + weak.name.replace('匹配度', '') + '」（' + weak.score + ' 分）。' + tail;
  }
  function resumeFullText() {
    var r = state.report;
    return (r && r.resume_parsed && (r.resume_parsed.raw_text || r.resume_parsed.raw)) || state.resumeText || '';
  }

  function renderResult() {
    var r = state.report;
    var jd = r.jd_summary;
    var tone = 'tone-' + String(r.overall.level || 'b').toLowerCase();
    var dimsHtml = r.dimensions.map(function (d) {
      return '<div class="dim-row' + (d.score < 65 ? ' low' : '') + '">' +
        '<span class="dim-name">' + esc(d.name) + '</span>' +
        '<span class="dim-bar" aria-hidden="true"><i data-w="' + d.score + '" style="width:0%"></i></span>' +
        '<span class="dim-score">' + d.score + '</span>' +
        '<span class="dim-weight">占 ' + pct(d.weight) + '</span></div>';
    }).join('');
    var dimDetailHtml = r.dimensions.map(function (d, idx) {
      var glyph = d.glyph || ({ skill: '技', experience: '经', project: '项', other: '他' }[d.key] || '维');
      return '<article class="card dim-card">' +
        '<div class="dim-card-head"><div class="dim-card-title"><span class="glyph">' + esc(glyph) + '</span><div><h4>' + esc(d.name) + '</h4><small>权重 ' + pct(d.weight) + ' · 满分 100</small></div></div>' +
        '<div class="dim-card-score"><b>' + d.score + '</b><small>本维度得分</small></div></div>' +
        '<div class="mini-block"><span class="mini-label gap">不足</span><ul>' + d.gaps.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="mini-block"><span class="mini-label sug">优化建议</span><ul>' + d.suggestions.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>' +
        '</article>';
    }).join('');

    var kwHtml = (jd.keywords || []).map(function (k) {
      return '<span class="chip ' + (k.importance === 'bonus' ? 'bonus' : 'must') + '">' + esc(k.name) + (k.importance === 'bonus' ? ' · 加分' : ' · 必须') + '</span>';
    }).join('') || '<span class="chip plain">JD 未提取到明确关键词</span>';

    var changes = (r.optimization && r.optimization.changes) || [];
    var changesHtml = changes.length ? '<div class="table-scroll"><table><thead><tr><th style="width:37%">简历具体描述</th><th style="width:37%">优化后内容</th><th>修改原因</th></tr></thead><tbody>' +
      changes.map(function (c) {
        return '<tr><td class="before">' + esc(c.before) + '</td><td class="after">' + esc(c.after) + '</td><td class="reason">' + esc(c.reason) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      : '<div style="padding:16px 20px;color:var(--muted);font-size:13.6px">本次未产生逐条修改记录，可在「优化简历」页与小助手继续对话调整。</div>';

    var generated = new Date(r.generated_at || Date.now());
    var dateStr = generated.getFullYear() + '-' + String(generated.getMonth() + 1).padStart(2, '0') + '-' + String(generated.getDate()).padStart(2, '0');
    var engineText = r.engine === 'coze' ? 'Coze 大模型' : (r.engine === 'deepseek' ? 'DeepSeek 大模型' : '本地演示引擎');
    var editedBadge = state.editingTouched ? ' <span class="tag amber">已手动编辑</span>' : '';

    var html = '' +
      '<div class="page-head">' +
        '<div><div class="page-kicker">MATCH REPORT · 分析结果</div><h2>匹配分析报告</h2>' +
        '<p class="page-sub">目标岗位「' + esc(jd.title) + '」· 由' + engineText + '生成于 ' + dateStr + ' · 点击顶部标签可切换学习方向与简历优化</p></div>' +
        '<div class="page-actions">' +
          '<button type="button" class="btn btn-ghost" id="resultShareBtn">分享匹配结果</button>' +
          '<button type="button" class="btn btn-ghost" id="resultExportWordBtn" title="导出为可继续编辑的 Word 文档（.docx）">导出 Word</button>' +
          '<button type="button" class="btn btn-ghost" id="resultExportPdfBtn" title="打开打印窗口，选择「另存为 PDF」保存">导出 PDF</button>' +
          '<button type="button" class="btn btn-primary" id="goOptimizeTop">去优化简历 →</button>' +
        '</div>' +
      '</div>' +

      '<section class="card overview-card ' + tone + '" aria-label="匹配总览">' +
        '<div class="ring-col">' +
          '<div class="ring-wrap">' +
            '<svg viewBox="0 0 212 212" aria-hidden="true"><circle class="ring-bg" cx="106" cy="106" r="94"/><circle class="ring-fg" id="ringFg" cx="106" cy="106" r="94" stroke-dasharray="590.6" stroke-dashoffset="590.6"/></svg>' +
            '<div class="ring-center"><div class="ring-score">' + r.overall.score + '<small>%</small></div><div class="ring-label">匹 配 率</div></div>' +
          '</div>' +
          '<span class="level-pill">' + esc(r.overall.level) + ' 档 · ' + esc(r.overall.label) + '</span>' +
          '<p class="verdict">' + esc(verdictText(r)) + '</p>' +
        '</div>' +
        '<div class="overview-main">' +
          '<h3>' + esc(jd.title) + '</h3>' +
          '<p>综合匹配率 ' + r.overall.score + ' 分，由四个维度按固定权重加权得出（技能 40% · 工作经验 25% · 项目经验 20% · 其他 15%）。</p>' +
          '<div class="dim-list">' + dimsHtml + '</div>' +
          '<div class="meta-chips">' +
            '<span class="meta-chip"><b>经验</b><span>' + esc(jd.experience) + '</span></span>' +
            '<span class="meta-chip"><b>学历</b><span>' + esc(jd.education) + '</span></span>' +
            '<span class="meta-chip"><b>关键词</b><span>' + ((jd.keywords || []).length) + ' 个（必须 ' + (jd.keywords || []).filter(function (k) { return k.importance !== 'bonus'; }).length + '）</span></span>' +
            '<span class="meta-chip"><b>引擎</b><span>' + engineText + '</span></span>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<div class="sec-head"><h3>详细得分拆解</h3><small>每个维度：哪里不足、怎么改</small></div>' +
      '<div class="dim-detail-grid">' + dimDetailHtml + '</div>' +

      '<div class="sec-head"><h3>岗位详情</h3><small>对用户提交的岗位 JD 的梳理</small></div>' +
      '<section class="card jd-card">' +
        '<div class="jd-meta">' +
          '<div><span>岗位名称</span><b>' + esc(jd.title) + '</b></div>' +
          '<div><span>经验要求</span><b>' + esc(jd.experience) + '</b></div>' +
          '<div><span>学历要求</span><b>' + esc(jd.education) + '</b></div>' +
        '</div>' +
        '<div class="jd-cols">' +
          '<div><h4>核心职责</h4><ul>' + jd.responsibilities.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
          '<div><h4>硬性要求</h4><ul>' + jd.requirements.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
            (jd.bonus && jd.bonus.length ? '<h4 style="margin-top:12px">加分项</h4><ul>' + jd.bonus.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
          '</div>' +
        '</div>' +
        '<div class="kw-cloud"><span>关键词：</span>' + kwHtml + '</div>' +
      '</section>' +

      '<div class="sec-head"><h3>简历对照与完整简历</h3><small>简历具体描述 → 优化后内容' + editedBadge + '</small></div>' +
      '<section class="card compare-card">' + changesHtml + '</section>' +
      '<section class="card resume-full" style="margin-top:14px">' +
        '<div class="seg" role="tablist" aria-label="简历视图切换">' +
          '<button type="button" class="on" data-tab="optimized" role="tab" aria-selected="true">优化后内容</button>' +
          '<button type="button" data-tab="original" role="tab" aria-selected="false">原始简历</button>' +
        '</div>' +
        '<div class="resume-text" id="resumeFullBox">' + esc(state.editedResume || r.optimization.optimized_resume) + '</div>' +
      '</section>' +

      '<div class="disclaimer"><b>提示条</b><span>分析结果由 AI 生成，仅供参考，请结合岗位实际情况判断；AI 只优化表达、不虚构你的经历，正式投递前请自行核对所有内容。</span></div>' +

      '<div class="bottom-actions">' +
        '<button type="button" class="btn btn-amber" id="goOptimizeBottom">带着报告去优化简历 →</button>' +
        '<button type="button" class="btn btn-outline" id="goLearnBtn">查看学习方向</button>' +
        '<button type="button" class="btn btn-ghost" id="backHomeBtn">返回首页重新分析</button>' +
      '</div>';

    var root = $('#view-result');
    root.innerHTML = html;

    // 圆环与进度条动画
    setTimeout(function () {
      var C = 590.6;
      var fg = $('#ringFg');
      if (fg) fg.style.strokeDashoffset = String(C * (1 - Math.max(0, Math.min(100, r.overall.score)) / 100));
      $$('.dim-bar i', root).forEach(function (el) { el.style.width = el.getAttribute('data-w') + '%'; });
    }, 60);

    // 事件
    $('#resultShareBtn').addEventListener('click', openShareModal);
    $('#resultExportWordBtn').addEventListener('click', exportWord);
    $('#resultExportPdfBtn').addEventListener('click', exportPdf);
    function goOpt() { navigate('optimize'); }
    $('#goOptimizeTop').addEventListener('click', goOpt);
    $('#goOptimizeBottom').addEventListener('click', goOpt);
    $('#goLearnBtn').addEventListener('click', function () { navigate('learn'); });
    $('#backHomeBtn').addEventListener('click', function () { navigate('home'); });
    $$('.seg button', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        $$('.seg button', root).forEach(function (b) { b.classList.remove('on'); b.setAttribute('aria-selected', 'false'); });
        btn.classList.add('on'); btn.setAttribute('aria-selected', 'true');
        var box = $('#resumeFullBox');
        if (btn.getAttribute('data-tab') === 'original') box.textContent = resumeFullText() || '（未保存原始简历文本）';
        else box.textContent = state.editedResume || state.report.optimization.optimized_resume;
      });
    });
  }

  /* ============================================================
     学习方向页
     ============================================================ */
  function renderLearn() {
    var r = state.report;
    var lr = r.learning || { gaps: [], directions: [], lead: '' };
    var mustGaps = (lr.gaps || []).filter(function (g) { return g.priority !== 'bonus'; });
    var bonusGaps = (lr.gaps || []).filter(function (g) { return g.priority === 'bonus'; });
    var gapChips = (lr.gaps || []).map(function (g) {
      return '<span class="chip ' + (g.priority === 'bonus' ? 'bonus' : 'must') + '">' + esc(g.skill) + (g.priority === 'bonus' ? '（加分）' : '（必须）') + '</span>';
    }).join('') || '<span class="chip plain">未发现必须补齐的技能缺口</span>';

    var dirsHtml = lr.directions.map(function (d, i) {
      var stages = d.stages.map(function (st) {
        return '<div class="stage-card">' +
          '<div class="stage-top"><span class="stage-name">' + esc(st.name) + '</span><span class="stage-weeks">' + esc(String(st.weeks)) + ' 周</span></div>' +
          '<p class="stage-goal">' + esc(st.goal) + '</p>' +
          '<ul>' + st.tasks.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
          '<div class="res-list">' + (st.resources || []).map(function (res) {
            return '<a href="' + esc(res.url) + '" target="_blank" rel="noopener noreferrer">' + esc(res.name) + '</a>';
          }).join('') + '</div>' +
        '</div>';
      }).join('');
      return '<article class="card direction-card">' +
        '<div class="dir-head">' +
          '<span class="dir-index">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<div class="dir-title-wrap"><h4>' + esc(d.title) + '</h4>' + (d.tagline ? '<p class="tagline">' + esc(d.tagline) + '</p>' : '') + '</div>' +
          '<span class="dir-duration">预计 ' + esc(d.duration) + '</span>' +
        '</div>' +
        '<p class="dir-why">' + esc(d.why) + '</p>' +
        (d.skills && d.skills.length ? '<div>' + d.skills.map(function (s) { return '<span class="chip plain">' + esc(s) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="stage-grid">' + stages + '</div>' +
      '</article>';
    }).join('');

    var html = '' +
      '<div class="page-head">' +
        '<div><div class="page-kicker">LEARNING PATH · 学习方向</div><h2>下一段学习路线</h2>' +
        '<p class="page-sub">针对「' + esc(r.jd_summary.title) + '」，把差距转成 2–3 个方向、三阶段路径、免费资源与预计周期。</p></div>' +
        '<div class="page-actions"><button type="button" class="btn btn-ghost" id="learnBackResult">← 返回分析结果</button><button type="button" class="btn btn-primary" id="learnGoOptimize">带着方向去优化简历 →</button></div>' +
      '</div>' +

      '<section class="card gaps-card">' +
        '<h4>你与这个岗位的差距 <span class="tag amber">必须 ' + mustGaps.length + ' 项</span>' + (bonusGaps.length ? ' <span class="tag blue">加分 ' + bonusGaps.length + ' 项</span>' : '') + '</h4>' +
        '<p>' + esc(lr.lead || '先集中补齐第 1 个方向，再按需要扩展。') + '</p>' +
        '<div class="gap-chips">' + gapChips + '</div>' +
      '</section>' +

      dirsHtml +

      '<div class="disclaimer"><b>说明</b><span>以上方向由岗位差距自动映射生成，资源均为可公开访问的官方文档或免费平台；预计周数按每周 6–8 小时学习估算，请按自身节奏调整。</span></div>' +
      '<div class="bottom-actions">' +
        '<button type="button" class="btn btn-amber" id="learnGoOptimize2">带着方向去优化简历 →</button>' +
        '<button type="button" class="btn btn-outline" id="learnBackResult2">返回分析结果</button>' +
        '<button type="button" class="btn btn-ghost" id="learnBackHome">返回首页</button>' +
      '</div>';

    var root = $('#view-learn');
    root.innerHTML = html;
    ['learnGoOptimize', 'learnGoOptimize2'].forEach(function (id) { var b = $('#' + id); if (b) b.addEventListener('click', function () { navigate('optimize'); }); });
    ['learnBackResult', 'learnBackResult2'].forEach(function (id) { var b = $('#' + id); if (b) b.addEventListener('click', function () { navigate('result'); }); });
    $('#learnBackHome').addEventListener('click', function () { navigate('home'); });
  }

  /* ============================================================
     优化简历页
     ============================================================ */
  var QUICK_CMDS = ['请帮我突出项目成果', '项目成果怎么补充量化数据', '把技能和岗位关键词对齐', '帮我精简到一页'];

  function bootOptimize() {
    var r = state.report;
    if (!state.optimizeBooted) {
      state.chat = [
        { role: 'user', content: '请根据岗位jd，帮我把简历优化一下' },
        { role: 'assistant', content: '好的，我现在帮你优化简历' }
      ];
      state.optimizeBooted = true;
    }
    if (!state.editedResume && !state.editingTouched) state.editedResume = r.optimization.optimized_resume || '';
  }

  function msgHtml(m) {
    var cls = m.role === 'user' ? 'user' : 'ai';
    return '<div class="msg ' + cls + '"><div class="bubble' + (m.failed ? ' failed' : '') + '">' + esc(m.content).replace(/\n/g, '<br>') + (m.failed && state.lastFailedMessage ? ' <button type="button" class="link-btn retry-chat" id="retryChatBtn">重试</button>' : '') + '</div></div>';
  }
  function renderMessages() {
    var body = $('#chatBody');
    if (!body) return;
    body.innerHTML = state.chat.map(msgHtml).join('');
    var rb = $('#retryChatBtn');
    if (rb) rb.addEventListener('click', function () { if (state.lastFailedMessage) sendMessage(state.lastFailedMessage, true); });
    body.scrollTop = body.scrollHeight;
  }
  function renderChanges() {
    var r = state.report;
    var changes = (r.optimization && r.optimization.changes) || [];
    var list = $('#changeList');
    if (list) {
      list.innerHTML = changes.length ? changes.map(function (c) {
        return '<div class="change-item"><span class="c-before">' + esc(c.before) + '</span><br>→ <span class="c-after">' + esc(c.after) + '</span><span class="c-reason">' + esc(c.reason) + '</span></div>';
      }).join('') : '<div style="color:var(--muted);font-size:12.8px">暂无逐条修改说明</div>';
    }
    var sug = $('#sugList');
    if (sug) {
      var list2 = (r.optimization && r.optimization.suggestions) || [];
      sug.innerHTML = list2.length ? list2.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') : '<li>整体结构与关键词已较完整，可针对具体岗位再微调求职意向。</li>';
    }
  }
  function syncEditor(fromState) {
    var ed = $('#resumeEditor');
    if (!ed) return;
    if (fromState) ed.value = state.editedResume || '';
    $('#editorCount').textContent = String((ed.value || '').length);
    var empty = !(ed.value || '').trim();
    ['optExportBtn', 'optExportTop', 'optExportPdfTop', 'optExportPdfBtn', 'optExportMdBtn'].forEach(function (id) {
      var b = $('#' + id);
      if (b) { b.disabled = empty; b.title = empty ? '优化后的简历为空，请先编辑或重新生成' : (b.getAttribute('data-tip') || ''); }
    });
    var tag = $('#editorStateTag');
    if (tag) {
      if (state.editingTouched) { tag.textContent = '已手动编辑 · 导出以此为准'; tag.className = 'tag amber'; }
      else if (state.report && state.report.engine === 'coze') { tag.textContent = 'Coze 生成 · 可编辑'; tag.className = 'tag green'; }
      else if (state.report && state.report.engine === 'deepseek') { tag.textContent = 'DeepSeek 生成 · 可编辑'; tag.className = 'tag green'; }
      else { tag.textContent = '本地引擎生成 · 可编辑'; tag.className = 'tag green'; }
    }
  }

  function renderOptimize() {
    bootOptimize();
    var r = state.report;
    var quickHtml = QUICK_CMDS.map(function (c) { return '<button type="button" class="quick-chip" data-cmd="' + esc(c) + '">' + esc(c.replace(/^请帮我|请|帮我/, '')) + '</button>'; }).join('');
    var html = '' +
      '<div class="page-head">' +
        '<div><div class="page-kicker">RESUME OPTIMIZER · 简历优化</div><h2>AI 对话式优化</h2>' +
        '<p class="page-sub">小助手会按「' + esc(r.jd_summary.title) + '」的 JD 帮你改写表达；只优化结构与用词，不虚构经历。右侧内容可随时手动编辑。</p></div>' +
        '<div class="page-actions"><button type="button" class="btn btn-ghost" id="optBackResultTop">返回分析结果</button><button type="button" class="btn btn-ghost" id="optExportPdfTop" data-tip="打开打印窗口，选择「另存为 PDF」保存">导出 PDF</button><button type="button" class="btn btn-primary" id="optExportTop" data-tip="导出为可继续编辑的 Word 文档（.docx）">导出 Word</button></div>' +
      '</div>' +
      '<div class="opt-grid">' +
        '<section class="card chat-panel" aria-label="AI 助手对话">' +
          '<div class="chat-head"><span class="chat-avatar" aria-hidden="true">AI</span><div><b>AI 助手</b><small>在线 · ' + engineLabel() + ' · 不虚构经历</small></div></div>' +
          '<div class="chat-body" id="chatBody" aria-live="polite"></div>' +
          '<div class="quick-row" id="quickRow">' + quickHtml + '</div>' +
          '<div class="chat-input-row">' +
            '<textarea class="ch-input" id="chatInput" rows="1" maxlength="500" placeholder="编辑简历：告诉小助手你想怎么改…" aria-label="给 AI 助手的优化指令"></textarea>' +
            '<button type="button" class="ch-send" id="chatSend" aria-label="发送指令"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg></button>' +
          '</div>' +
          '<div class="chat-error"><p id="chatHint">Enter 发送，Shift + Enter 换行 · 指令示例：把项目经历写得更有数据感</p></div>' +
        '</section>' +

        '<section class="card editor-panel" aria-label="优化后的简历内容">' +
          '<div class="editor-head"><h3>优化后内容</h3><div class="editor-badges"><span class="tag green" id="editorStateTag">可编辑</span></div></div>' +
          '<textarea class="editor-area" id="resumeEditor" spellcheck="false" aria-label="优化后的简历全文，可编辑" placeholder="优化后的简历会显示在这里……"></textarea>' +
          '<div class="editor-foot"><span class="counter"><span id="editorCount">0</span> 字 · 修改会同步到导出的 Word / PDF / Markdown</span><span class="counter">导出前请直接在这里改到满意</span></div>' +
          '<div class="change-box"><h4>修改说明</h4><div class="change-list" id="changeList"></div></div>' +
          '<div class="sug-box"><h4>进一步建议</h4><ul id="sugList"></ul></div>' +
          '<div class="disclaimer"><b>提示条</b><span>AI 生成内容仅供参考，请确保信息真实，不虚构经历；正式投递前请自行核对并保存。</span></div>' +
          '<div class="editor-actions">' +
            '<button type="button" class="btn btn-primary" id="optExportBtn" data-tip="导出为可继续编辑的 Word 文档（.docx）">导出 Word</button>' +
            '<button type="button" class="btn btn-ghost" id="optExportPdfBtn" data-tip="打开打印窗口，选择「另存为 PDF」保存">导出 PDF</button>' +
            '<button type="button" class="btn btn-link" id="optExportMdBtn" data-tip="导出 Markdown 纯文本（.md）">导出 Markdown</button>' +
            '<button type="button" class="btn btn-ghost" id="optBackResult">返回分析结果</button>' +
            '<button type="button" class="btn btn-ghost" id="optBackHome">返回首页</button>' +
          '</div>' +
        '</section>' +
      '</div>';

    var root = $('#view-optimize');
    root.innerHTML = html;

    // 消息 & 编辑器
    renderMessages();
    var ed = $('#resumeEditor');
    ed.value = state.editedResume || '';
    syncEditor(false);
    renderChanges();

    ed.addEventListener('input', function () {
      state.editedResume = ed.value;
      state.editingTouched = true;
      syncEditor(false);
      saveSession();
    });
    $$('.quick-chip', root).forEach(function (chip) {
      chip.addEventListener('click', function () { sendMessage(chip.getAttribute('data-cmd')); });
    });
    $('#chatSend').addEventListener('click', function () { sendMessage($('#chatInput').value); });
    $('#chatInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(this.value); }
    });
    $('#chatInput').addEventListener('input', function () {
      var hint = $('#chatHint');
      hint.textContent = 'Enter 发送，Shift + Enter 换行 · 指令示例：把项目经历写得更有数据感';
      hint.style.color = '';
    });
    ['optExportTop', 'optExportBtn'].forEach(function (id) { var b = $('#' + id); if (b) b.addEventListener('click', exportWord); });
    ['optExportPdfTop', 'optExportPdfBtn'].forEach(function (id) { var b = $('#' + id); if (b) b.addEventListener('click', exportPdf); });
    var mdBtn = $('#optExportMdBtn');
    if (mdBtn) mdBtn.addEventListener('click', exportMarkdown);
    ['optBackResultTop', 'optBackResult'].forEach(function (id) { var b = $('#' + id); if (b) b.addEventListener('click', function () { navigate('result'); }); });
    $('#optBackHome').addEventListener('click', function () { navigate('home'); });
  }

  function setChatBusy(busy) {
    state.chatBusy = busy;
    var send = $('#chatSend');
    if (send) send.disabled = busy;
    $$('.quick-chip').forEach(function (c) { c.disabled = busy; });
  }

  function appendTyping() {
    var body = $('#chatBody');
    var div = document.createElement('div');
    div.className = 'msg ai'; div.id = 'typingMsg';
    div.innerHTML = '<div class="bubble typing">请不要着急，小助手正在思考 ..... <span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
    body.appendChild(div);
    body.scrollTop = body.scrollHeight;
  }
  function removeTyping() { var t = $('#typingMsg'); if (t) t.remove(); }

  function sendMessage(raw, isRetry) {
    if (state.chatBusy) return;
    var message = String(raw || '').trim();
    var hint = $('#chatHint');
    if (!message) {
      if (hint) { hint.textContent = '说点什么吧，小助手才能帮你改。'; hint.style.color = 'var(--danger)'; }
      return;
    }
    if (message.length > 500) { toast('指令最多 500 字，请精简后重试。', true); return; }
    var payload = { report: state.report, message: message };
    var historyBefore = state.chat.slice();
    // 若是重试失败消息，先去掉上一条失败的 assistant 记录
    if (isRetry && state.chat.length && state.chat[state.chat.length - 1].failed) state.chat.pop();
    state.chat.push({ role: 'user', content: message });
    renderMessages();
    var input = $('#chatInput');
    if (input) input.value = '';
    setChatBusy(true);
    appendTyping();

    var engineKind = (state.engine.mode === 'coze' || state.engine.mode === 'deepseek') ? state.engine.mode : 'local';
    var useModel = engineKind !== 'local';
    var started = Date.now();
    var minDelay = useModel ? 0 : 850;

    function done(result) {
      removeTyping();
      state.chat.push({ role: 'assistant', content: result.reply });
      if (result.optimized_resume) {
        state.report.optimization.optimized_resume = result.optimized_resume;
        if (result.changes) state.report.optimization.changes = result.changes;
        if (result.suggestions) state.report.optimization.suggestions = result.suggestions;
        state.editedResume = result.optimized_resume;
        state.editingTouched = false;
        var ed = $('#resumeEditor');
        if (ed) ed.value = state.editedResume;
      } else if (result.suggestions) {
        state.report.optimization.suggestions = result.suggestions;
      }
      renderMessages(); syncEditor(false); renderChanges(); saveSession();
      setChatBusy(false);
      if (input) input.focus();
    }
    function failed(err) {
      removeTyping();
      var reason = (err && err.message) || '未知错误';
      if (reason === 'INVALID_JSON' || reason === 'INVALID_RESPONSE') reason = 'AI 返回的数据格式不符合约定';
      state.lastFailedMessage = message;
      state.chat.push({ role: 'assistant', content: '优化建议生成失败，已保留原简历与对话记录，请重试。（' + reason + '）', failed: true });
      renderMessages(); setChatBusy(false);
      toast('优化建议生成失败，可点击气泡中的「重试」', true);
    }

    if (!useModel) {
      setTimeout(function () {
        try {
          var res = window.RMEngine.chat(payload);
          var wait = Math.max(0, minDelay - (Date.now() - started));
          setTimeout(function () { done(res); }, wait);
        } catch (err) { failed(err); }
      }, 60);
    } else {
      var summary = JSON.stringify({
        title: state.report.jd_summary.title,
        overall: state.report.overall,
        missing_skills: (state.report.learning.gaps || []).map(function (g) { return g.skill; })
      });
      var resumeForPrompt = state.report.optimization.optimized_resume || state.editedResume;
      var prompt = window.RMCoze.buildOptimizePrompt(summary, resumeForPrompt, historyBefore, message);
      var req = engineKind === 'coze'
        ? window.RMCoze.chat({ pat: state.engine.pat, botId: state.engine.botId, base: state.engine.base, prompt: prompt, timeoutMs: 20000 })
        : window.RMLLM.chat({ apiKey: state.engine.dsKey, base: state.engine.dsBase, model: state.engine.dsModel, prompt: prompt, timeoutMs: 90000, json: true, temperature: 0.4 });
      req.then(function (text) {
        var obj = window.RMCoze.extractJson(text);
        if (!obj || typeof obj.reply !== 'string' || !obj.reply.trim()) throw new Error('INVALID_RESPONSE');
        done({
          reply: obj.reply,
          optimized_resume: (typeof obj.optimized_resume === 'string' && obj.optimized_resume.trim().length > 20) ? obj.optimized_resume.trim() + '\n' : null,
          changes: Array.isArray(obj.changes) && obj.changes.length ? obj.changes.map(function (c) { return { before: String(c.before || ''), after: String(c.after || ''), reason: String(c.reason || '优化表达') }; }) : null,
          suggestions: Array.isArray(obj.suggestions) ? obj.suggestions.map(String) : null
        });
      }).catch(function (err) { failed(err); });
    }
  }

  /* ============================================================
     导出
     ============================================================ */
  var EXPORT_ERR = '导出失败，请检查优化内容是否为空，并确认浏览器允许下载后重试。';
  function currentExportContent() {
    return (state.editingTouched ? state.editedResume : (state.editedResume || (state.report && state.report.optimization.optimized_resume) || '')).trim();
  }
  // 导出 Word：生成可继续在 Word / WPS 中编辑的 .docx，内容与当前编辑区一致
  function exportWord() {
    try {
      var content = currentExportContent();
      if (!content || !window.RMExport) { toast(EXPORT_ERR, true); return; }
      var blob = window.RMExport.buildDocxBlob(content);
      window.RMExport.downloadBlob(blob, '优化后简历.docx');
      toast('已导出可编辑的 Word 简历：优化后简历.docx');
    } catch (e) {
      toast(EXPORT_ERR, true);
    }
  }
  // 导出 PDF：打开打印预览窗口，选择「另存为 PDF」即可得到文字可复制的中文 PDF
  function exportPdf() {
    try {
      var content = currentExportContent();
      if (!content || !window.RMExport) { toast(EXPORT_ERR, true); return; }
      var res = window.RMExport.printResume(content);
      if (res.mode === 'none') { toast('导出失败：浏览器拦截了打印窗口，请允许本站弹出窗口后重试。', true); return; }
      toast('已打开打印窗口：目标打印机选择「另存为 PDF」即可保存');
    } catch (e) {
      toast(EXPORT_ERR, true);
    }
  }
  // 导出 Markdown：保留纯文本格式，便于粘贴到其他工具
  function exportMarkdown() {
    try {
      var content = currentExportContent();
      if (!content) { toast(EXPORT_ERR, true); return; }
      var blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
      window.RMExport ? window.RMExport.downloadBlob(blob, '优化后简历.md') : null;
      toast('已导出 Markdown：优化后简历.md');
    } catch (e) {
      toast(EXPORT_ERR, true);
    }
  }

  /* ============================================================
     分享
     ============================================================ */
  function sanitizeText(s) {
    return String(s || '')
      .replace(/1[3-9]\d{9}/g, function (m) { return m.slice(0, 3) + '****' + m.slice(-2); })
      .replace(/1[3-9]\d[\s-]\d{4}[\s-]\d{4}/g, function (m) { return m.slice(0, 3) + '****' + m.slice(-2); })
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, function (m) { return m.charAt(0) + '***@***'; });
  }
  function buildShareText() {
    var r = state.report;
    var dims = r.dimensions.map(function (d) { return d.name.replace('匹配度', '') + ' ' + d.score; }).join(' · ');
    var sorted = r.dimensions.slice().sort(function (a, b) { return b.score - a.score; });
    var strengths = sorted.slice(0, 2).map(function (d) { return d.name.replace('匹配度', '') + ' ' + d.score + ' 分'; }).join('、');
    var gaps = (r.learning.gaps || []).slice(0, 3).map(function (g) { return g.skill; }).join('、') || '暂无明显技能缺口';
    var date = new Date(r.generated_at || Date.now());
    var dateStr = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    return sanitizeText([
      '【简历匹配结果】',
      '目标岗位：' + r.jd_summary.title,
      '综合匹配率：' + r.overall.score + '%（' + r.overall.level + ' 档 · ' + r.overall.label + '）',
      '四维得分：' + dims,
      '相对优势：' + strengths,
      '优先补齐：' + gaps,
      '一句话建议：' + verdictText(r),
      '生成时间：' + dateStr + ' · 简历匹配魔法工具'
    ].join('\n'));
  }

  function drawShareCard(textLines) {
    var r = state.report;
    var W = 900, H = 1180;
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unsupported');
    var toneMap = { A: '#1F6B4F', B: '#14584A', C: '#8A5A00', D: '#A63426' };
    var tone = toneMap[r.overall.level] || '#14584A';
    // 背景
    ctx.fillStyle = '#F1EDE1'; ctx.fillRect(0, 0, W, H);
    var g = ctx.createLinearGradient(0, 0, W, 320);
    g.addColorStop(0, '#0F4036'); g.addColorStop(1, '#0B2F28');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 270);
    // 品牌
    ctx.fillStyle = 'rgba(251,246,231,0.94)';
    roundRect(ctx, 56, 46, 52, 52, 14); ctx.fill();
    ctx.fillStyle = '#14584A'; ctx.font = '32px KaiTi, STKaiti, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('简', 82, 74);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#FBF6E7'; ctx.font = '700 25px "Microsoft YaHei", sans-serif';
    ctx.fillText('简历匹配魔法工具', 124, 72);
    ctx.fillStyle = '#A9C9BB'; ctx.font = '15px "Microsoft YaHei", sans-serif';
    ctx.fillText('AI RESUME × JD MATCH REPORT', 124, 95);
    ctx.fillStyle = 'rgba(251,246,231,0.72)'; ctx.font = '16px "Microsoft YaHei", sans-serif';
    ctx.fillText('匹配结果摘要 · 自动脱敏', 56, 168);
    ctx.fillStyle = '#FBF6E7'; ctx.font = '34px KaiTi, STKaiti, serif';
    ctx.fillText(clipText(ctx, r.jd_summary.title, 640), 56, 214);

    // 主体卡片
    ctx.fillStyle = '#FFFFFF'; roundRect(ctx, 46, 296, W - 92, H - 366, 26); ctx.fill();
    // 圆环
    var cx = 230, cy = 500, rad = 118;
    ctx.lineWidth = 20; ctx.strokeStyle = '#E3EDE8'; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = tone; ctx.lineCap = 'round'; ctx.beginPath();
    ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * r.overall.score / 100); ctx.stroke();
    ctx.fillStyle = tone; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '400 96px KaiTi, STKaiti, serif';
    ctx.fillText(String(r.overall.score) + '%', cx, cy - 6);
    ctx.fillStyle = '#55605A'; ctx.font = '17px "Microsoft YaHei", sans-serif';
    ctx.fillText('匹 配 率', cx, cy + 62);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    // 分档与结论
    ctx.fillStyle = tone; roundRect(ctx, 410, 376, 200, 44, 22); ctx.fill();
    ctx.fillStyle = '#FBF6E7'; ctx.font = '700 19px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(r.overall.level + ' 档 · ' + r.overall.label, 510, 405);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2C3530'; ctx.font = '20px "Microsoft YaHei", sans-serif';
    wrapText(ctx, verdictText(r), 410, 466, 410, 32, 4);

    // 四维
    var y = 636;
    ctx.fillStyle = '#0C3F35'; ctx.font = '700 19px "Microsoft YaHei", sans-serif';
    ctx.fillText('四维得分', 86, y); y += 26;
    r.dimensions.forEach(function (d) {
      ctx.fillStyle = '#2C3530'; ctx.font = '18px "Microsoft YaHei", sans-serif';
      ctx.fillText(d.name, 86, y + 18);
      ctx.fillStyle = '#EAE6DA'; roundRect(ctx, 270, y + 4, 430, 16, 8); ctx.fill();
      ctx.fillStyle = d.score < 65 ? '#A94B18' : '#14584A'; roundRect(ctx, 270, y + 4, Math.max(16, 430 * d.score / 100), 16, 8); ctx.fill();
      ctx.fillStyle = '#0C3F35'; ctx.font = '700 22px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(String(d.score), 820, y + 19); ctx.textAlign = 'left';
      y += 48;
    });

    // 摘要行
    y += 10;
    var lines = textLines.split('\n').filter(function (l) { return /^(相对优势|优先补齐)：/.test(l); });
    lines.forEach(function (l) {
      ctx.fillStyle = '#14584A'; ctx.font = '700 18px "Microsoft YaHei", sans-serif';
      ctx.fillText(l.slice(0, 5), 86, y);
      ctx.fillStyle = '#2C3530'; ctx.font = '18px "Microsoft YaHei", sans-serif';
      wrapText(ctx, l.slice(5), 86, y + 4, 700, 30, 2);
      y = Math.round(y / 30) * 30 + 74;
    });
    // 建议
    ctx.fillStyle = '#F7F4EA'; roundRect(ctx, 78, H - 196, W - 156, 108, 16); ctx.fill();
    ctx.fillStyle = '#7E360F'; ctx.font = '700 17px "Microsoft YaHei", sans-serif';
    ctx.fillText('给你的下一步', 102, H - 158);
    ctx.fillStyle = '#2C3530'; ctx.font = '17px "Microsoft YaHei", sans-serif';
    wrapText(ctx, '先按「优化后内容」修改简历，再打开「学习方向」补齐第一优先级技能；正式投递前请核对所有信息真实无误。', 102, H - 130, W - 210, 27, 2);

    // 页脚
    var date = new Date(r.generated_at || Date.now());
    var dateStr = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    ctx.fillStyle = '#7A847E'; ctx.font = '15px "Microsoft YaHei", sans-serif';
    ctx.fillText('由 简历匹配魔法工具 生成 · ' + dateStr + ' · 已隐藏手机号与邮箱', 56, H - 34);
    return canvas.toDataURL('image/png');
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    var chars = String(text).split('');
    var line = '', lines = [];
    for (var i = 0; i < chars.length; i++) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = chars[i]; if (lines.length === maxLines) break; }
      else line = test;
    }
    if (lines.length < maxLines && line) lines.push(line);
    lines.forEach(function (l, idx) { ctx.fillText(l, x, y + idx * lineHeight); });
  }
  function clipText(ctx, text, maxWidth) {
    var t = String(text);
    if (ctx.measureText(t).width <= maxWidth) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t + '…';
  }

  function openShareModal() {
    if (!validReport()) return;
    var text = buildShareText();
    $('#shareText').value = text;
    try {
      state.shareDataUrl = drawShareCard(text);
      $('#shareImg').src = state.shareDataUrl;
    } catch (e) {
      state.shareDataUrl = '';
      $('#shareImg').removeAttribute('src');
      toast('分享图片生成失败，已为你保留可复制的文字摘要。', true);
    }
    $('#shareModal').hidden = false;
  }
  function closeShareModal() { $('#shareModal').hidden = true; }
  function copyShareText() {
    var text = $('#shareText').value;
    function fallback() {
      try {
        var ta = $('#shareText'); ta.focus(); ta.select();
        var ok = document.execCommand('copy');
        if (ok) toast('已复制分享文本');
        else { toast('复制失败，请手动选择文本复制。', true); }
      } catch (e) { toast('复制失败，请手动选择文本复制。', true); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制分享文本'); }).catch(fallback);
    } else fallback();
  }
  function downloadShareImage() {
    if (!state.shareDataUrl) { toast('分享图片生成失败，已为你保留可复制的文字摘要。', true); return; }
    try {
      var a = document.createElement('a');
      a.href = state.shareDataUrl; a.download = '简历匹配结果.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('分享图片已下载');
    } catch (e) { toast('分享图片生成失败，已为你保留可复制的文字摘要。', true); }
  }

  /* ============================================================
     设置弹窗
     ============================================================ */
  function openSettings() {
    var mode = state.engine.mode;
    $('#cfgLocal').checked = mode === 'local';
    $('#cfgCoze').checked = mode === 'coze';
    $('#cfgDeepseek').checked = mode === 'deepseek';
    $('#cfgPat').value = state.engine.pat || '';
    $('#cfgBot').value = state.engine.botId || '';
    $('#cfgBase').value = state.engine.base || 'https://api.coze.cn';
    $('#cfgDsKey').value = state.engine.dsKey || '';
    $('#cfgDsModel').value = state.engine.dsModel || 'deepseek-chat';
    $('#cfgDsBase').value = state.engine.dsBase || 'https://api.deepseek.com';
    $('#cfgError').hidden = true;
    $('#settingsModal').hidden = false;
    syncModeFields();
  }
  function closeSettings() { $('#settingsModal').hidden = true; }
  function syncModeFields() {
    var mode = $('#cfgCoze').checked ? 'coze' : ($('#cfgDeepseek').checked ? 'deepseek' : 'local');
    $('#cozeFields').hidden = mode !== 'coze';
    $('#dsFields').hidden = mode !== 'deepseek';
    ['cfgPat', 'cfgBot', 'cfgBase'].forEach(function (id) { $('#' + id).disabled = mode !== 'coze'; });
    ['cfgDsKey', 'cfgDsModel', 'cfgDsBase'].forEach(function (id) { $('#' + id).disabled = mode !== 'deepseek'; });
    $('#cfgError').hidden = true;
  }
  function saveSettings() {
    var mode = $('#cfgCoze').checked ? 'coze' : ($('#cfgDeepseek').checked ? 'deepseek' : 'local');
    var pat = $('#cfgPat').value.trim(), botId = $('#cfgBot').value.trim(), base = ($('#cfgBase').value.trim() || 'https://api.coze.cn');
    var dsKey = $('#cfgDsKey').value.trim();
    var dsModel = ($('#cfgDsModel').value.trim() || 'deepseek-chat');
    var dsBase = ($('#cfgDsBase').value.trim() || 'https://api.deepseek.com');
    var errEl = $('#cfgError');
    if (mode === 'coze' && (!pat || !botId)) {
      errEl.textContent = '请填写访问令牌（PAT）与 Bot ID 后再启用 Coze 模式。';
      errEl.hidden = false;
      return;
    }
    if (mode === 'deepseek' && !dsKey) {
      errEl.textContent = '请填写 DeepSeek API Key 后再启用 DeepSeek 模式。';
      errEl.hidden = false;
      return;
    }
    if (mode === 'deepseek' && !/^https?:\/\//i.test(dsBase)) {
      errEl.textContent = '接口地址需要以 https:// 开头，例如 https://api.deepseek.com。';
      errEl.hidden = false;
      return;
    }
    var cfg = { mode: mode, pat: pat, botId: botId, base: base, dsKey: dsKey, dsBase: dsBase, dsModel: dsModel };
    var saved = saveEngine(cfg);
    state.engine = cfg;
    if (!saved) toast('当前浏览器不支持本地保存，配置仅在本次会话有效。', true);
    updateEngineBadge();
    closeSettings();
    if (state.route === 'optimize') renderOptimize();
    toast(mode === 'coze' ? '已启用 Coze 大模型'
      : mode === 'deepseek' ? '已启用 DeepSeek 大模型（' + dsModel + '）'
      : '已切换为本地演示引擎');
  }

  /* ============================================================
     启动
     ============================================================ */
  function bindModalEvents() {
    $('#engineBtn').addEventListener('click', openSettings);
    $('#settingsClose').addEventListener('click', closeSettings);
    $('#settingsCancel').addEventListener('click', closeSettings);
    $('#settingsSave').addEventListener('click', saveSettings);
    $$('input[name="engineMode"]').forEach(function (r) { r.addEventListener('change', syncModeFields); });
    $('#settingsClear').addEventListener('click', function () {
      $('#cfgPat').value = ''; $('#cfgBot').value = ''; $('#cfgBase').value = 'https://api.coze.cn';
      $('#cfgDsKey').value = ''; $('#cfgDsModel').value = 'deepseek-chat'; $('#cfgDsBase').value = 'https://api.deepseek.com';
      $('#cfgLocal').checked = true; $('#cfgCoze').checked = false; $('#cfgDeepseek').checked = false; syncModeFields();
      state.engine = { mode: 'local', pat: '', botId: '', base: 'https://api.coze.cn', dsKey: '', dsBase: 'https://api.deepseek.com', dsModel: 'deepseek-chat' };
      try { localStorage.removeItem(ENGINE_KEY); } catch (e) {}
      updateEngineBadge();
      if (state.route === 'optimize') renderOptimize();
      toast('已清除大模型配置，并切回本地演示引擎');
    });
    $('#settingsModal').addEventListener('click', function (e) { if (e.target === this) closeSettings(); });
    $('#shareClose').addEventListener('click', closeShareModal);
    $('#shareDoneBtn').addEventListener('click', closeShareModal);
    $('#shareModal').addEventListener('click', function (e) { if (e.target === this) closeShareModal(); });
    $('#shareCopyBtn').addEventListener('click', copyShareText);
    $('#shareDownloadBtn').addEventListener('click', downloadShareImage);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { if (!$('#shareModal').hidden) closeShareModal(); if (!$('#settingsModal').hidden) closeSettings(); }
    });
  }

  function init() {
    loadEngine();
    loadSession();
    bindHomeEvents();
    bindModalEvents();
    updateEngineBadge();
    if (!location.hash || location.hash === '#' || location.hash === '#/') {
      try { history.replaceState(null, '', '#/home'); } catch (e) { location.hash = '#/home'; }
    }
    window.addEventListener('hashchange', onRoute);
    onRoute();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
