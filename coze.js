/* ============================================================
   Coze API v3 客户端（浏览器直连）
   POST {base}/v3/chat  ·  stream: true  ·  解析 SSE 中的 answer 增量
   ============================================================ */
(function (global) {
  'use strict';

  function extractJson(text) {
    var t = String(text || '').trim();
    var fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) t = fence[1].trim();
    var start = t.indexOf('{'), end = t.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) throw new Error('INVALID_JSON');
    var raw = t.slice(start, end + 1);
    try { return JSON.parse(raw); } catch (e) { throw new Error('INVALID_JSON'); }
  }

  function friendlyError(status, body) {
    var msg = '';
    try { var j = JSON.parse(body); msg = (j.error && (j.error.message || j.error.code)) || j.msg || j.message || ''; } catch (e) {}
    if (status === 401 || status === 403) return '鉴权失败（' + status + '）：请检查访问令牌 PAT 是否正确、是否开通了 chat 权限' + (msg ? '（' + msg + '）' : '');
    if (status === 429 || /quota|balance|exceed/i.test(msg)) return '调用额度不足或请求过于频繁（' + status + '）' + (msg ? '：' + msg : '');
    return 'HTTP ' + status + (msg ? '：' + msg : '');
  }

  // Coze 在 HTTP 200 下也会用 JSON 错误包返回业务错误（如 code=4101 令牌无效），需要单独识别
  function cozeJsonError(text) {
    var j;
    try { j = JSON.parse(text); } catch (e) { return 'Coze 返回了无法识别的响应内容'; }
    var code = j && j.code;
    var msg = (j && (j.msg || j.message)) || '';
    if (code === 4101 || code === 4100 || code === 4102 || /token|unauthori|authenticat/i.test(msg)) {
      return '鉴权失败（' + code + '）：访问令牌（PAT）无效或已过期，请到 Coze「个人访问令牌」重新生成并确认已开通 chat 权限';
    }
    if (code === 4028 || /quota|balance|exceed|insufficient/i.test(msg)) {
      return '调用额度不足或请求过于频繁（' + code + '）' + (msg ? '：' + msg : '');
    }
    return 'Coze 返回错误' + (code !== undefined ? '（' + code + '）' : '') + (msg ? '：' + msg : '');
  }

  function chat(options) {
    var base = (options.base || 'https://api.coze.cn').replace(/\/+$/, '');
    var timeoutMs = options.timeoutMs || 30000;
    if (!options.pat || !options.botId) return Promise.reject(new Error('E-CFG-01'));
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    var body = {
      bot_id: options.botId,
      user_id: options.userId || 'resume-match-demo',
      stream: true,
      auto_save_history: true,
      additional_messages: [{ role: 'user', content: options.prompt, content_type: 'text' }]
    };
    return fetch(base + '/v3/chat', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + options.pat, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) { throw new Error(friendlyError(res.status, t)); });
      }
      var ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      if (ct.indexOf('application/json') !== -1) {
        return res.text().then(function (t) { throw new Error(cozeJsonError(t)); });
      }
      if (!res.body || !res.body.getReader) {
        return res.text().then(function (t) { return parseSseText(t); });
      }
      var reader = res.body.getReader();
      var decoder = new TextDecoder('utf-8');
      var buffer = '', answer = '', completedAnswer = '', failure = null;
      function handleBlock(block) {
        var ev = '', dataLines = [];
        block.split('\n').forEach(function (line) {
          line = line.replace(/\r$/, '');
          if (line.indexOf('event:') === 0) ev = line.slice(6).trim();
          else if (line.indexOf('data:') === 0) dataLines.push(line.slice(5).trim());
        });
        if (!dataLines.length) return;
        var data;
        try { data = JSON.parse(dataLines.join('\n')); } catch (e) { return; }
        if (ev === 'conversation.message.delta' && data.type === 'answer' && data.role === 'assistant') {
          answer += data.content || '';
        } else if (ev === 'conversation.message.completed' && data.type === 'answer' && data.role === 'assistant') {
          completedAnswer = data.content || completedAnswer;
        } else if (ev === 'error' || ev === 'conversation.chat.failed') {
          failure = (data && (data.msg || data.error || data.message)) || '对话失败';
        }
      }
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            if (buffer.trim()) handleBlock(buffer);
            clearTimeout(timer);
            if (failure) throw new Error(failure);
            var finalText = answer || completedAnswer;
            if (!finalText) throw new Error('Coze 未返回有效回答内容');
            return finalText;
          }
          buffer += decoder.decode(r.value, { stream: true });
          var idx;
          while ((idx = buffer.indexOf('\n\n')) !== -1) {
            var block = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            handleBlock(block);
          }
          return pump();
        });
      }
      return pump();
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）');
      if (err instanceof TypeError) throw new Error('网络请求失败：可能是网络不可达，或浏览器跨域（CORS）受限');
      throw err;
    });
  }

  function parseSseText(t) {
    var blocks = String(t || '').split(/\n\n/), answer = '', completed = '';
    blocks.forEach(function (b) {
      var ev = '', data = null;
      b.split('\n').forEach(function (l) {
        if (l.indexOf('event:') === 0) ev = l.slice(6).trim();
        if (l.indexOf('data:') === 0) { try { data = JSON.parse(l.slice(5).trim()); } catch (e) {} }
      });
      if (!data) return;
      if (ev === 'conversation.message.delta' && data.type === 'answer') answer += data.content || '';
      if (ev === 'conversation.message.completed' && data.type === 'answer') completed = data.content || completed;
    });
    var out = answer || completed;
    if (!out) throw new Error('Coze 未返回有效回答内容');
    return out;
  }

  /* ---------- 提示词构造（与《Coze 搭建指南》保持一致） ---------- */
  function buildAnalyzePrompt(resumeText, jdText, schemaHint) {
    return [
      '你是「简历匹配魔法工具」的分析引擎。请严格根据下面提供的简历文本与岗位描述（JD）完成匹配分析。',
      '',
      '【硬性规则】',
      '1. 只输出一个合法的 JSON 对象，不要输出 Markdown 代码围栏、注释或任何解释文字。',
      '2. 不得虚构候选人未提供的经历、学历、技能或数据；信息缺失时在 gaps 中说明「未体现」。',
      '3. 四维权重固定：skill 0.40、experience 0.25、project 0.20、other 0.15；overall.score = round(Σ 维度分×权重)，0–100 整数。',
      '4. 分档：≥85 → level "A", label "高度匹配"；70–84 → "B"/"较高匹配"；60–69 → "C"/"一般匹配"；<60 → "D"/"匹配度较低"。',
      '5. 每个维度必须有 1–4 条 gaps 与 1–3 条 suggestions；建议要指向简历中的具体内容，不说空话。',
      '6. learning.directions 给 2–3 个方向；每个方向 3 个阶段（先修 / 进阶 / 实战），每阶段含 weeks、goal、tasks(2–3 条)、resources(1–3 个免费公开资源，含 name 与 url)。',
      '7. optimization：optimized_resume 为完整可导出的优化后简历纯文本（保留真实事实，只优化结构、措辞与关键词对齐；缺量化数据处可提示【建议补充：…】，不得编造数字）；changes 为 3–6 条 {before, after, reason}；suggestions 2–4 条。',
      '8. jd_summary 中 responsibilities 为职责列表，requirements 为硬性要求列表，bonus 为加分项列表，keywords 为 {name, importance: "must"|"bonus"} 数组；title 为岗位名称。',
      '',
      '【输出 JSON 结构】',
      schemaHint,
      '',
      '【简历文本】',
      resumeText,
      '',
      '【岗位描述 JD】',
      jdText
    ].join('\n');
  }

  function buildOptimizePrompt(reportSummary, resumeText, history, message) {
    var hist = (history || []).slice(-6).map(function (m) { return (m.role === 'user' ? '用户：' : '助手：') + m.content; }).join('\n');
    return [
      '你是「简历匹配魔法工具」的简历优化助手，正在与用户进行对话式简历优化。',
      '只输出一个合法 JSON 对象（不要代码围栏和解释），结构：',
      '{"reply":"给用户的 2–4 句中文回复","optimized_resume":"优化后的完整简历纯文本（可为 null 表示不修改正文）","changes":[{"before":"","after":"","reason":""}],"suggestions":["…"]}',
      '',
      '【规则】',
      '1. 只优化表达、结构、措辞与岗位关键词对齐；严禁虚构经历、学历、技能或数据。缺少量化数据时只能写【建议补充：…】或放入 suggestions。',
      '2. 每次回复都要回应本次用户指令；若修改了正文，changes 给出 2–6 条修改说明；若未修改正文，optimized_resume 置为 null 并在 reply 中说明原因。',
      '3. reply 用亲切、专业的中文口吻，2–4 句。',
      '',
      '【岗位与匹配摘要】',
      reportSummary,
      '',
      '【当前简历全文】',
      resumeText,
      '',
      '【最近对话】',
      hist || '（无）',
      '',
      '【用户本次指令】',
      message
    ].join('\n');
  }

  var ANALYZE_SCHEMA = '{"engine":"coze","overall":{"score":0,"level":"","label":""},"dimensions":[{"key":"skill|experience|project|other","name":"","weight":0.4,"score":0,"gaps":[""],"suggestions":[""]}],"jd_summary":{"title":"","experience":"","education":"","responsibilities":[""],"requirements":[""],"bonus":[""],"keywords":[{"name":"","importance":"must|bonus"}]},"optimization":{"optimized_resume":"","changes":[{"before":"","after":"","reason":""}],"suggestions":[""]},"learning":{"gaps":[{"skill":"","priority":"must|bonus","dimension":"skill"}],"directions":[{"key":"","title":"","why":"","skills":[""],"duration":"","stages":[{"name":"先修","weeks":2,"goal":"","tasks":[""],"resources":[{"name":"","url":""}]}]}]}}';

  global.RMCoze = {
    chat: chat,
    extractJson: extractJson,
    buildAnalyzePrompt: function (resumeText, jdText) { return buildAnalyzePrompt(resumeText, jdText, ANALYZE_SCHEMA); },
    buildOptimizePrompt: buildOptimizePrompt,
    ANALYZE_SCHEMA: ANALYZE_SCHEMA
  };
})(window);
