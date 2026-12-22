/* ============================================================
 * 简历匹配魔法工具 · 导出模块（纯前端、离线可用，无第三方依赖）
 * 提供三种导出：
 *   1) Word（.docx，可继续在 Word / WPS 里编辑）
 *   2) PDF（调用浏览器打印窗口，目标打印机选「另存为 PDF」，文字可选、中文不乱码）
 *   3) Markdown（.md 纯文本）
 * 三种格式都以同一份「当前优化后简历」为输入，保证与编辑区内容一致。
 * ============================================================ */
(function () {
  'use strict';

  var SECTION_WORDS = [
    '教育背景', '教育经历', '工作经历', '实习经历', '项目经历', '项目经验', '项目实践',
    '专业技能', '技能特长', '技能清单', '个人优势', '核心优势', '个人总结', '自我评价',
    '个人评价', '求职意向', '证书', '资格证书', '荣誉奖项', '获奖情况', '校园经历',
    '实践经历', '社会实践', '培训经历', '语言能力', '基本信息', '联系方式', '研究方向',
    '发表论文', '专利', '作品集', '求职目标'
  ];

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function escapeXml(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  /* ---------- 1. 解析简历文本为结构化行 ---------- */
  function isSectionHeading(t) {
    var s = String(t || '').replace(/^[一二三四五六七八九十]+\s*[、.．]\s*/, '').replace(/[：:]\s*$/, '').trim();
    if (!s || s.length > 12) return false;
    return SECTION_WORDS.indexOf(s) !== -1;
  }

  function parseResume(text) {
    var rawLines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var nonBlank = 0;
    for (var i = 0; i < rawLines.length; i++) {
      var raw = rawLines[i].replace(/[ \t\u3000]+$/g, '');
      var t = raw.trim();
      if (!t) {
        if (out.length && out[out.length - 1].type !== 'blank') out.push({ type: 'blank' });
        continue;
      }
      var m;
      // Markdown 标题
      if ((m = t.match(/^#{1,3}\s+(.+?)\s*#*$/))) {
        out.push({ type: 'heading', text: m[1].trim(), level: m[1].length === 1 ? 1 : 2 });
        nonBlank++; continue;
      }
      // 【板块名】（也支持「【个人总结】正文……」写在同一行：拆成标题 + 正文）
      if ((m = t.match(/^【\s*([^】]{1,14})\s*】\s*(.*)$/))) {
        out.push({ type: 'heading', text: m[1].trim(), level: 1 });
        nonBlank++;
        var rest = (m[2] || '').trim();
        if (!rest) continue;
        var rm;
        if ((rm = rest.match(/^(?:[-*•·◆●○▪◦–—])\s*(.+)$/))) out.push({ type: 'bullet', text: rm[1].trim() });
        else out.push({ type: 'para', text: rest, bold: false });
        continue;
      }
      // 常见板块标题（教育背景、工作经历……）
      if (isSectionHeading(t)) {
        out.push({ type: 'heading', text: t.replace(/^[一二三四五六七八九十]+\s*[、.．]\s*/, '').replace(/[：:]\s*$/, '').trim(), level: 1 });
        nonBlank++; continue;
      }
      // 第一行视为姓名（仅限短行；若开头就是一段概述则按正文处理）
      if (nonBlank === 0 && t.length <= 24 && !/[。；;，,]/.test(t)) {
        out.push({ type: 'name', text: t });
        nonBlank++; continue;
      }
      // 顶部联系方式行
      if (nonBlank <= 4 && t.length <= 130 && /(@|电话|手机|邮箱|微信|求职意向|意向岗位|求职目标)/.test(t) && !/[。；;]/.test(t)) {
        out.push({ type: 'contact', text: t });
        nonBlank++; continue;
      }
      // 项目符号
      if ((m = t.match(/^(?:[-*•·◆●○▪◦–—])\s*(.+)$/))) {
        out.push({ type: 'bullet', text: m[1].trim() });
        nonBlank++; continue;
      }
      // 以时间开头的经历/项目小标题，以及「xxx：」式小标题加粗
      var bold = false;
      if (t.length <= 48 && /(19|20)\d{2}\s*[.\-\/年]\s*\d{1,2}/.test(t.slice(0, 16)) && !/[。；;，,]$/.test(t)) bold = true;
      if (/^[^。！？!?]{2,22}[：:]$/.test(t)) bold = true;
      if (t.length <= 40 && /^(项目|课题|作品|竞赛|论文)[^。！？]{0,20}[：:]/.test(t)) bold = true;
      out.push({ type: 'para', text: t, bold: bold });
      nonBlank++;
    }
    while (out.length && out[out.length - 1].type === 'blank') out.pop();
    while (out.length && out[0].type === 'blank') out.shift();
    return out;
  }

  /* ---------- 2. 生成 Word（.docx） ---------- */
  // 极简 ZIP（仅存储、不压缩）：生成一个只含 XML 的合法 .docx
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  var UTF8 = window.TextEncoder ? new TextEncoder() : {
    encode: function (s) {
      var bin = unescape(encodeURIComponent(s)); var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    }
  };
  function u8(str) { return UTF8.encode(str); }
  function concatBytes(parts) {
    var total = 0, i;
    for (i = 0; i < parts.length; i++) total += parts[i].length;
    var out = new Uint8Array(total), off = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], off); off += parts[i].length; }
    return out;
  }
  function makeZip(files) {
    var d = new Date();
    var dosTime = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() >> 1) & 31);
    var dosDate = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    var localParts = [], centralParts = [], offset = 0;
    files.forEach(function (f) {
      var name = u8(f.name), data = f.data, crc = crc32(data);
      var lh = new Uint8Array(30 + name.length), lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
      lh.set(name, 30);
      localParts.push(lh, data);
      var ch = new Uint8Array(46 + name.length), cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
      ch.set(name, 46);
      centralParts.push(ch);
      offset += lh.length + data.length;
    });
    var cd = concatBytes(centralParts);
    var eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cd.length, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
    return new Blob(localParts.concat([cd, eocd]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  var DOCX_FONT = 'Microsoft YaHei';
  function docxRun(text, o) {
    o = o || {};
    var rpr = '<w:rPr><w:rFonts w:ascii="' + DOCX_FONT + '" w:hAnsi="' + DOCX_FONT + '" w:eastAsia="' + DOCX_FONT + '" w:cs="' + DOCX_FONT + '"/>'
      + (o.bold ? '<w:b/><w:bCs/>' : '')
      + (o.color ? '<w:color w:val="' + o.color + '"/>' : '')
      + '<w:sz w:val="' + (o.size || 21) + '"/><w:szCs w:val="' + (o.size || 21) + '"/></w:rPr>';
    return '<w:r>' + rpr + '<w:t xml:space="preserve">' + escapeXml(text) + '</w:t></w:r>';
  }
  function docxParagraph(runs, o) {
    o = o || {};
    var ppr = '<w:pPr>';
    if (o.border) ppr += '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="9CC3B4"/></w:pBdr>';
    ppr += '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after == null ? 60 : o.after) + '"'
      + (o.lineExact ? ' w:line="' + o.lineExact + '" w:lineRule="exact"' : ' w:line="' + (o.line || 320) + '" w:lineRule="auto"') + '/>';
    if (o.left != null || o.hanging != null) ppr += '<w:ind' + (o.left != null ? ' w:left="' + o.left + '"' : '') + (o.hanging != null ? ' w:hanging="' + o.hanging + '"' : '') + '/>';
    if (o.align) ppr += '<w:jc w:val="' + o.align + '"/>';
    ppr += '</w:pPr>';
    return '<w:p>' + ppr + (runs || '') + '</w:p>';
  }

  function buildDocumentXml(text) {
    var blocks = parseResume(text);
    var body = '';
    blocks.forEach(function (b) {
      if (b.type === 'blank') {
        body += docxParagraph('', { after: 0, lineExact: 140 });
      } else if (b.type === 'name') {
        body += docxParagraph(docxRun(b.text, { bold: true, size: 38, color: '0F4B3F' }), { after: 80, line: 300 });
      } else if (b.type === 'contact') {
        body += docxParagraph(docxRun(b.text, { size: 19, color: '555F59' }), { after: 60, line: 280 });
      } else if (b.type === 'heading') {
        var sz = b.level === 1 ? 24 : 22;
        var p = docxParagraph(docxRun(b.text, { bold: true, size: sz, color: '0F4B3F' }), { before: 200, after: 90, line: 300, border: true });
        // 让标题与后文尽量留在同一页
        p = p.replace('<w:pPr>', '<w:pPr><w:keepNext/>');
        body += p;
      } else if (b.type === 'bullet') {
        body += docxParagraph(docxRun('• ', { bold: true, color: 'A94B18', size: 21 }) + docxRun(b.text, { size: 21, color: '1C211E' }), { left: 380, hanging: 240, after: 45, line: 320 });
      } else {
        body += docxParagraph(docxRun(b.text, { size: 21, bold: !!b.bold, color: '1C211E' }), { after: 65, line: 320 });
      }
    });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
      + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + '<w:body>' + body
      + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
      + '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/>'
      + '</w:sectPr></w:body></w:document>';
  }

  var STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:docDefaults><w:rPrDefault><w:rPr>'
    + '<w:rFonts w:ascii="' + DOCX_FONT + '" w:hAnsi="' + DOCX_FONT + '" w:eastAsia="' + DOCX_FONT + '" w:cs="' + DOCX_FONT + '"/>'
    + '<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/>'
    + '</w:rPr></w:rPrDefault>'
    + '<w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault>'
    + '</w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
    + '</w:styles>';

  var CONTENT_TYPES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
    + '</Types>';
  var ROOT_RELS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>';
  var DOC_RELS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    + '</Relationships>';

  function buildDocxBlob(text) {
    return makeZip([
      { name: '[Content_Types].xml', data: u8(CONTENT_TYPES_XML) },
      { name: '_rels/.rels', data: u8(ROOT_RELS_XML) },
      { name: 'word/document.xml', data: u8(buildDocumentXml(text)) },
      { name: 'word/_rels/document.xml.rels', data: u8(DOC_RELS_XML) },
      { name: 'word/styles.xml', data: u8(STYLES_XML) }
    ]);
  }

  /* ---------- 3. 生成打印版 HTML（PDF 走浏览器「另存为 PDF」） ---------- */
  var PRINT_CSS = ''
    + '@page { size: A4; margin: 15mm 15mm 14mm; }'
    + 'html, body { margin: 0; padding: 0; }'
    + 'body { font-family: "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", sans-serif; color: #1c211e; font-size: 10.5pt; line-height: 1.62; }'
    + '.sheet { background: #fff; max-width: 190mm; margin: 0 auto; padding: 18mm 16mm; box-sizing: border-box; min-height: 297mm; }'
    + 'h1.name { font-size: 21pt; margin: 0 0 4px; color: #0f4b3f; letter-spacing: 1px; }'
    + 'p.contact { margin: 0 0 8px; color: #555f59; font-size: 9.6pt; }'
    + 'h2.sec { font-size: 12.5pt; margin: 15px 0 6px; padding-bottom: 3px; border-bottom: 1.2px solid #2f6b5c; color: #0f4b3f; letter-spacing: .5px; break-after: avoid; page-break-after: avoid; }'
    + 'p { margin: 3px 0; } p.b { font-weight: 700; }'
    + 'ul { margin: 3px 0 7px; padding-left: 19px; } li { margin: 2px 0; }'
    + '.blank { height: 5px; }'
    + '.print-bar { position: fixed; left: 0; right: 0; top: 0; background: #0f4b3f; color: #fbf6e7; font: 13px/1.5 "Microsoft YaHei", sans-serif; padding: 9px 14px; display: flex; gap: 10px; align-items: center; justify-content: center; z-index: 9; flex-wrap: wrap; }'
    + '.print-bar button { font: 600 12.5px "Microsoft YaHei", sans-serif; border: 0; border-radius: 999px; padding: 6px 15px; cursor: pointer; background: #f0b27e; color: #3a1c07; }'
    + '.print-bar button.ghost { background: rgba(255,255,255,.16); color: #fbf6e7; }'
    + '@media screen { body { background: #e9e6dd; padding: 54px 12px 30px; } .sheet { box-shadow: 0 10px 34px rgba(0,0,0,.14); } }'
    + '@media print { .no-print { display: none !important; } body { background: #fff; } .sheet { max-width: none; margin: 0; padding: 0; min-height: 0; box-shadow: none; } }';

  function buildResumeHtml(text) {
    var blocks = parseResume(text);
    var name = '';
    var content = '';
    var inList = false;
    function closeList() { if (inList) { content += '</ul>'; inList = false; } }
    blocks.forEach(function (b) {
      if (b.type === 'bullet') {
        if (!inList) { content += '<ul>'; inList = true; }
        content += '<li>' + escapeHtml(b.text) + '</li>';
        return;
      }
      closeList();
      if (b.type === 'blank') content += '<div class="blank"></div>';
      else if (b.type === 'name') { name = b.text; content += '<h1 class="name">' + escapeHtml(b.text) + '</h1>'; }
      else if (b.type === 'contact') content += '<p class="contact">' + escapeHtml(b.text) + '</p>';
      else if (b.type === 'heading') content += '<h2 class="sec">' + escapeHtml(b.text) + '</h2>';
      else content += '<p' + (b.bold ? ' class="b"' : '') + '>' + escapeHtml(b.text) + '</p>';
    });
    closeList();
    var title = name ? (name + '-优化后简历') : '优化后简历';
    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1.0">'
      + '<title>' + escapeHtml(title) + '</title><style>' + PRINT_CSS + '</style></head><body>'
      + '<div class="print-bar no-print"><span>即将弹出打印对话框：目标打印机请选择「另存为 PDF」，即可保存为 PDF 文件。</span>'
      + '<button type="button" onclick="window.print()">打印 / 另存为 PDF</button>'
      + '<button type="button" class="ghost" onclick="window.close()">关闭</button></div>'
      + '<main class="sheet">' + content + '</main>'
      + '<script>window.addEventListener("load", function () { setTimeout(function () { try { window.focus(); window.print(); } catch (e) {} }, 420); });<\/script>'
      + '</body></html>';
  }

  function printResume(text) {
    var html = buildResumeHtml(text);
    var w = null;
    try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (w && w.document) {
      try {
        w.document.open();
        w.document.write(html);
        w.document.close();
        return { mode: 'window' };
      } catch (e2) { /* 继续走 iframe 兜底 */ }
    }
    // 弹窗被拦截时的兜底：隐藏 iframe 打印
    try {
      var old = document.getElementById('rmPrintFrame');
      if (old) old.parentNode.removeChild(old);
      var frame = document.createElement('iframe');
      frame.id = 'rmPrintFrame';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
      document.body.appendChild(frame);
      var doc = frame.contentWindow.document;
      doc.open(); doc.write(html); doc.close();
      setTimeout(function () { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e3) {} }, 500);
      return { mode: 'iframe' };
    } catch (e4) {
      return { mode: 'none' };
    }
  }

  /* ---------- 4. 工具函数 ---------- */
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  window.RMExport = {
    parseResume: parseResume,
    buildDocxBlob: buildDocxBlob,
    buildResumeHtml: buildResumeHtml,
    printResume: printResume,
    downloadBlob: downloadBlob
  };
})();
