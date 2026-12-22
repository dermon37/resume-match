/* ============================================================
   DeepSeek 大模型客户端（OpenAI 兼容接口 · 浏览器直连）
   POST {base}/chat/completions  ·  stream: true  ·  解析 SSE 增量
   默认：https://api.deepseek.com/chat/completions  model=deepseek-chat
   ============================================================ */
(function (global) {
  'use strict';

  var DEFAULT_BASE = 'https://api.deepseek.com';
  var DEFAULT_MODEL = 'deepseek-chat';
  var DEFAULT_SYSTEM = '你是「简历匹配魔法工具」的 AI 引擎。请严格按用户要求完成任务；用户要求只输出 JSON 时，只输出一个合法的 JSON 对象，不要输出代码围栏或任何额外解释文字。';

  function friendlyError(status, body) {
    var msg = '', type = '';
    try {
      var j = JSON.parse(body);
      var e = j && j.error;
      if (e) { msg = (typeof e === 'string') ? e : (e.message || e.code || ''); type = (typeof e === 'object' && e.type) || ''; }
      else { msg = j.msg || j.message || ''; }
    } catch (e) {}
    var hay = (type + ' ' + msg).toLowerCase();
    if (status === 401 || status === 403 || /authentication|invalid.*key|unauthori/.test(hay)) {
      return '鉴权失败（' + status + '）：DeepSeek API Key 无效或已失效，请到 platform.deepseek.com 检查后重新填写' + (msg ? '（' + msg + '）' : '');
    }
    if (status === 402 || /insufficient.*balance|balance/.test(hay)) {
      return '账户余额不足（' + status + '）：请到 DeepSeek 开放平台充值后再试' + (msg ? '（' + msg + '）' : '');
    }
    if (status === 429 || /rate.?limit|quota|too many/.test(hay)) {
      return '请求过于频繁或额度不足（' + status + '），请稍后重试' + (msg ? '：' + msg : '');
    }
    if (status === 400 || status === 404 || status === 422) {
      return '请求参数有误（' + status + '）：请检查模型名与接口地址是否正确' + (msg ? '（' + msg + '）' : '');
    }
    if (status >= 500) return 'DeepSeek 服务暂时不可用（HTTP ' + status + '），请稍后重试';
    return 'HTTP ' + status + (msg ? '：' + msg : '');
  }

  // 从单行 SSE data 中提取增量；返回 { text, done, error }
  function consumeData(payload, acc) {
    payload = String(payload || '').trim();
    if (!payload) return;
    if (payload === '[DONE]') { acc.done = true; return; }
    var data;
    try { data = JSON.parse(payload); } catch (e) { return; }
    if (data && data.error) {
      var em = data.error;
      acc.error = 'DeepSeek 返回错误：' + ((em && (em.message || em.code)) || '未知错误');
      return;
    }
    var ch = data && data.choices && data.choices[0];
    if (!ch) return;
    if (ch.delta && typeof ch.delta.content === 'string') acc.text += ch.delta.content;
    else if (ch.message && typeof ch.message.content === 'string' && !acc.text) acc.text += ch.message.content;
    if (ch.finish_reason) acc.finish = ch.finish_reason;
  }

  function parseSseText(text) {
    var acc = { text: '', done: false, error: null, finish: null };
    var trimmed = String(text || '').trim();
    // 个别兼容网关会忽略 stream 直接返回普通 JSON
    if (trimmed.charAt(0) === '{') {
      try {
        var j = JSON.parse(trimmed);
        if (j && j.error) { acc.error = 'DeepSeek 返回错误：' + ((j.error && (j.error.message || j.error.code)) || '未知错误'); }
        else {
          var c = j && j.choices && j.choices[0];
          if (c && c.message && typeof c.message.content === 'string') acc.text = c.message.content;
        }
        if (acc.error) throw new Error(acc.error);
        if (!acc.text) throw new Error('模型未返回有效回答内容');
        return acc.text;
      } catch (e) {
        if (e && e.message && (e.message.indexOf('DeepSeek 返回错误') === 0 || e.message === '模型未返回有效回答内容')) throw e;
        // 不是合法 JSON（可能是多行 SSE 以 data: 开头），继续按行解析
        acc = { text: '', done: false, error: null, finish: null };
      }
    }
    trimmed.split('\n').forEach(function (line) {
      line = line.replace(/\r$/, '');
      if (line.indexOf('data:') === 0) consumeData(line.slice(5), acc);
    });
    if (acc.error) throw new Error(acc.error);
    if (!acc.text) throw new Error('模型未返回有效回答内容');
    return acc.text;
  }

  function chat(options) {
    options = options || {};
    var base = (options.base || DEFAULT_BASE).trim().replace(/\/+$/, '');
    var model = (options.model || DEFAULT_MODEL).trim();
    var timeoutMs = options.timeoutMs || 90000;
    if (!options.apiKey || !String(options.apiKey).trim()) return Promise.reject(new Error('E-CFG-01'));
    var url = /\/chat\/completions$/.test(base) ? base : base + '/chat/completions';
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    var body = {
      model: model,
      messages: [
        { role: 'system', content: options.system || DEFAULT_SYSTEM },
        { role: 'user', content: options.prompt }
      ],
      temperature: typeof options.temperature === 'number' ? options.temperature : 0.3,
      stream: true
    };
    if (options.json) body.response_format = { type: 'json_object' };

    return fetch(url, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + String(options.apiKey).trim(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) { throw new Error(friendlyError(res.status, t)); });
      }
      var ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      if (ct.indexOf('application/json') !== -1) {
        return res.text().then(function (t) { return parseSseText(t); });
      }
      if (!res.body || !res.body.getReader) {
        return res.text().then(function (t) { return parseSseText(t); });
      }
      var reader = res.body.getReader();
      var decoder = new TextDecoder('utf-8');
      var buffer = '';
      var acc = { text: '', done: false, error: null, finish: null };
      function handleLine(line) {
        line = line.replace(/\r$/, '');
        if (line.indexOf('data:') === 0) consumeData(line.slice(5), acc);
      }
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            if (buffer) { handleLine(buffer); buffer = ''; }
            clearTimeout(timer);
            if (acc.error) throw new Error(acc.error);
            if (!acc.text) throw new Error('模型未返回有效回答内容');
            return acc.text;
          }
          buffer += decoder.decode(r.value, { stream: true });
          var idx;
          while ((idx = buffer.indexOf('\n')) !== -1) {
            var line = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 1);
            handleLine(line);
          }
          return pump();
        });
      }
      return pump();
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）');
      if (err instanceof TypeError) throw new Error('网络请求失败：请检查网络是否可达，或浏览器是否允许访问该接口（CORS）');
      throw err;
    });
  }

  global.RMLLM = {
    chat: chat,
    friendlyError: friendlyError,
    parseSseText: parseSseText,
    DEFAULT_BASE: DEFAULT_BASE,
    DEFAULT_MODEL: DEFAULT_MODEL
  };
})(window);
