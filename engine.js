/* ============================================================
   简历匹配魔法工具 · 本地演示引擎（离线规则引擎）
   与 Coze 大模型输出同一套报告 JSON 结构；不依赖网络与密钥。
   ============================================================ */
(function (global) {
  'use strict';

  var NOW = new Date(2026, 11, 21); // 演示时间基准：2026-12-21

  /* ---------- 技能词典：[规范名, 分类, 别名...] ---------- */
  var SKILLS = [
    // 数据
    ['SQL', 'data', 'sql', 'mysql查询'], ['Python', 'data', 'python'], ['Excel', 'data', 'excel'],
    ['Tableau', 'data', 'tableau'], ['Power BI', 'data', 'power bi', 'powerbi'], ['统计分析', 'data', '统计分析', '统计学', '假设检验', '回归分析'],
    ['A/B 测试', 'data', 'a/b测试', 'a/b test', 'ab测试', 'ab test', 'a/b实验'], ['数据可视化', 'data', '数据可视化', '可视化工具', '可视化'],
    ['Pandas', 'data', 'pandas', 'numpy'], ['机器学习', 'data', '机器学习', 'machine learning'], ['数据埋点', 'data', '数据埋点', '埋点'],
    ['Hive', 'data', 'hive'], ['Spark', 'data', 'spark'], ['业务分析', 'data', '业务分析', '商业分析', '业务sense'],
    ['用户画像', 'data', '用户画像'], ['数据敏感度', 'data', '数据敏感度'],
    // 前端
    ['HTML', 'frontend', 'html', 'html5'], ['CSS', 'frontend', 'css', 'css3'], ['JavaScript', 'frontend', 'javascript', 'es6', 'js'],
    ['TypeScript', 'frontend', 'typescript'], ['Vue', 'frontend', 'vue', 'vue.js', 'vue3', 'vue2'], ['React', 'frontend', 'react', 'react.js'],
    ['小程序', 'frontend', '小程序', '微信小程序', 'uniapp', 'uni-app'], ['Webpack', 'frontend', 'webpack', 'vite'],
    ['Node.js', 'frontend', 'node.js', 'nodejs'], ['前端工程化', 'frontend', '前端工程化', '工程化'], ['性能优化', 'frontend', '性能优化', '首屏优化'],
    // 后端
    ['Java', 'backend', 'java'], ['Spring Boot', 'backend', 'spring boot', 'springboot', 'spring'], ['Go', 'backend', 'golang', 'go语言'],
    ['MySQL', 'backend', 'mysql', '关系型数据库'], ['Redis', 'backend', 'redis'], ['微服务', 'backend', '微服务', 'microservice'],
    ['Docker', 'backend', 'docker'], ['Kubernetes', 'backend', 'kubernetes', 'k8s'], ['Linux', 'backend', 'linux'],
    ['消息队列', 'backend', '消息队列', 'kafka', 'rocketmq', 'rabbitmq'], ['高并发', 'backend', '高并发', '分布式'], ['RESTful API', 'backend', 'restful', 'rest api', '接口设计'],
    // 产品
    ['需求分析', 'product', '需求分析', '需求调研'], ['Axure', 'product', 'axure'], ['原型设计', 'product', '原型设计', '墨刀', '原型图'],
    ['PRD', 'product', 'prd', '产品需求文档'], ['用户研究', 'product', '用户研究', '用户访谈', '用户调研'], ['竞品分析', 'product', '竞品分析'],
    ['产品设计', 'product', '产品设计', '产品规划', '产品经理'], ['项目管理', 'product', '项目管理', '项目推进'], ['敏捷开发', 'product', '敏捷', 'scrum', 'agile'],
    ['沟通协作', 'product', '沟通协作', '沟通能力', '团队协作', '跨部门沟通', '跨部门协作', '沟通'],
    // 设计
    ['Figma', 'design', 'figma'], ['Sketch', 'design', 'sketch'], ['Photoshop', 'design', 'photoshop'], ['Illustrator', 'design', 'illustrator'],
    ['交互设计', 'design', '交互设计', '交互'], ['视觉设计', 'design', '视觉设计', '平面设计', 'ui设计'], ['设计规范', 'design', '设计规范', 'design system', '组件库'],
    // 运营
    ['内容运营', 'ops', '内容运营', '内容策划', '文案', '文案写作'], ['活动策划', 'ops', '活动策划', '活动运营'], ['SEO', 'ops', 'seo', '搜索引擎优化'],
    ['信息流投放', 'ops', '信息流', '广告投放', 'sem'], ['社群运营', 'ops', '社群运营', '社群'], ['用户运营', 'ops', '用户运营'],
    ['新媒体', 'ops', '新媒体', '公众号', '小红书', '抖音'], ['短视频', 'ops', '短视频', '视频剪辑'], ['直播', 'ops', '直播'], ['品牌营销', 'ops', '品牌营销', '市场营销', 'marketing'],
    ['用户增长', 'ops', '用户增长', '增长黑客', 'growth'],
    // 测试
    ['测试用例', 'test', '测试用例', '用例设计'], ['功能测试', 'test', '功能测试', '黑盒测试'], ['自动化测试', 'test', '自动化测试', 'selenium', 'pytest', 'appium'],
    ['接口测试', 'test', '接口测试', 'postman', 'jmeter'], ['性能测试', 'test', '性能测试', 'loadrunner'], ['缺陷管理', 'test', '缺陷管理', 'bug管理', 'jira'],
    // 通用
    ['英语', 'general', '英语六级', '英语四级', '四六级', 'cet-4', 'cet-6', 'cet4', 'cet6', '雅思', '托福', 'ielts', 'toefl']
  ];

  var SKILL_MAP = {};
  SKILLS.forEach(function (row) {
    SKILL_MAP[row[0]] = { name: row[0], category: row[1], aliases: row.slice(2) };
  });

  var CATEGORY_DIRECTION = {
    data: 'data', frontend: 'frontend', backend: 'backend', product: 'product',
    design: 'design', ops: 'ops', test: 'test', general: 'general'
  };

  /* ---------- 学习方向模板 ---------- */
  var DIRECTIONS = {
    data: {
      title: '数据分析与洞察', tagline: '把业务问题翻译成数据问题，并用工具给出可信答案',
      stages: [
        { name: '先修', weeks: 2, goal: '补齐工具与统计基础，能独立取数与做基础分析', tasks: ['掌握 SQL 常用查询（筛选、聚合、窗口函数）', '复习描述统计与假设检验的核心概念', '用 Excel / Python 完成一次数据清洗练习'], resources: [{ name: 'SQLBolt 交互式 SQL 教程', url: 'https://sqlbolt.com' }, { name: 'Kaggle Learn · Pandas', url: 'https://www.kaggle.com/learn/pandas' }] },
        { name: '进阶', weeks: 3, goal: '掌握岗位要求的分析与可视化工具，形成分析套路', tasks: ['学习 Tableau / Power BI 的基础图表与看板搭建', '练习 A/B 测试的指标设计与显著性判断', '完成 1 个业务专题分析（如用户增长、留存）'], resources: [{ name: 'Tableau 官方免费培训视频', url: 'https://www.tableau.com/zh-cn/learn/training' }, { name: 'Kaggle Learn · Data Visualization', url: 'https://www.kaggle.com/learn/data-visualization' }] },
        { name: '实战', weeks: 3, goal: '产出一个可写进简历的完整分析项目', tasks: ['用公开数据集完成「问题 → 取数 → 分析 → 建议」闭环', '把结论整理成一页看板 + 三句话结论', '将过程中的指标与结果量化后写进简历项目经历'], resources: [{ name: 'Kaggle Datasets 公开数据集', url: 'https://www.kaggle.com/datasets' }, { name: 'GitHub 作品托管', url: 'https://github.com' }] }
      ]
    },
    frontend: {
      title: '前端工程能力', tagline: '从页面还原到工程化，把项目做成可展示的作品',
      stages: [
        { name: '先修', weeks: 2, goal: '打牢 HTML / CSS / JavaScript 基础', tasks: ['掌握语义化标签、Flex / Grid 布局与响应式', '理解闭包、原型链、异步与 Promise', '完成 3 个静态页面与交互练习'], resources: [{ name: 'MDN Web Docs', url: 'https://developer.mozilla.org/zh-CN/' }, { name: '现代 JavaScript 教程', url: 'https://zh.javascript.info/' }] },
        { name: '进阶', weeks: 3, goal: '掌握岗位要求的框架与工程化工具', tasks: ['学习 Vue / React 的组件化与状态管理', '掌握 Vite / Webpack 基础配置与打包', '理解常见性能优化手段（懒加载、缓存、首屏）'], resources: [{ name: 'Vue 官方文档', url: 'https://cn.vuejs.org/' }, { name: 'React 官方文档', url: 'https://zh-hans.react.dev/' }] },
        { name: '实战', weeks: 3, goal: '完成一个可在线访问的前端项目', tasks: ['独立完成一个含列表、表单、路由的小应用', '为项目补充 README、截图与在线演示链接', '把技术选型与量化成果（加载耗时、包体积）写进简历'], resources: [{ name: 'GitHub Pages 部署指南', url: 'https://docs.github.com/zh/pages' }] }
      ]
    },
    backend: {
      title: '后端开发能力', tagline: '从接口设计到数据存储，形成可运行的服务端作品',
      stages: [
        { name: '先修', weeks: 2, goal: '掌握一门后端语言与数据库基础', tasks: ['熟悉 Java / Go / Python 任意一门的语法与常用库', '掌握 MySQL 表设计与常用 SQL', '理解 HTTP、RESTful 与接口调试'], resources: [{ name: 'MySQL 官方文档', url: 'https://dev.mysql.com/doc/refman/8.0/en/' }, { name: 'MDN · HTTP 概述', url: 'https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Overview' }] },
        { name: '进阶', weeks: 3, goal: '掌握框架、缓存与工程化实践', tasks: ['用 Spring Boot / Go / Flask 完成一组 CRUD 接口', '学习 Redis 缓存与消息队列的基本使用', '了解 Docker 打包与部署流程'], resources: [{ name: 'Spring Boot 官方指南', url: 'https://spring.io/guides' }, { name: 'Docker 入门文档', url: 'https://docs.docker.com/get-started/' }] },
        { name: '实战', weeks: 3, goal: '做一个有亮点的小型服务并上线', tasks: ['完成一个含鉴权、分页、缓存的项目并写清接口文档', '压测并记录响应时间、并发等数据', '用 STAR 结构把项目写进简历'], resources: [{ name: 'Postman 学习中心', url: 'https://learning.postman.com/' }] }
      ]
    },
    product: {
      title: '产品思维与需求能力', tagline: '把问题定义清楚，把方案落到文档与原型',
      stages: [
        { name: '先修', weeks: 2, goal: '理解产品经理的工作方式与常用方法', tasks: ['学习需求分析、用户研究与竞品分析的基本框架', '拆解 3 个目标岗位所在产品的核心流程', '掌握 Axure / Figma 的基础原型能力'], resources: [{ name: 'Figma 官方学习中心', url: 'https://help.figma.com/' }, { name: 'Axure 官方教程', url: 'https://www.axure.com/learn' }] },
        { name: '进阶', weeks: 3, goal: '能独立输出一份可评审的方案', tasks: ['针对一个真实场景撰写 PRD（含流程、异常、指标）', '画出业务流程图与页面状态流转', '设计简单的 A/B 实验并定义成功指标'], resources: [{ name: '需求文档写作参考（Mind the Product）', url: 'https://www.mindtheproduct.com/' }] },
        { name: '实战', weeks: 3, goal: '形成作品集与面试可讲的案例', tasks: ['完成一个完整作品集：背景 → 分析 → 方案 → 数据', '参加一次产品案例讨论或模拟面试', '把项目目标与结果量化后写入简历'], resources: [{ name: '人人都是产品经理 · 案例库', url: 'https://www.woshipm.com/' }] }
      ]
    },
    design: {
      title: '体验与视觉设计能力', tagline: '用规范与细节证明你的设计判断',
      stages: [
        { name: '先修', weeks: 2, goal: '掌握设计工具与基础规范', tasks: ['熟练使用 Figma 的组件、自动布局与样式变量', '学习排版、色彩、层级与对比度原则', '临摹 2 个规范的产品界面'], resources: [{ name: 'Figma 官方学习中心', url: 'https://help.figma.com/' }, { name: 'Material Design 设计指南', url: 'https://m3.material.io/' }] },
        { name: '进阶', weeks: 3, goal: '能独立完成一个小型产品的交互与视觉', tasks: ['梳理用户流程并产出中保真原型', '建立组件库与设计规范', '为方案补充可用性测试与迭代记录'], resources: [{ name: 'Nielsen Norman Group 可用性文章', url: 'https://www.nngroup.com/articles/' }] },
        { name: '实战', weeks: 3, goal: '产出可展示的设计作品集', tasks: ['完成 1 个完整案例（问题 → 方案 → 验证）', '撰写设计说明与量化结果（任务完成率、耗时）', '把作品集链接与关键成果写进简历'], resources: [{ name: 'Figma 社区案例', url: 'https://www.figma.com/community' }] }
      ]
    },
    ops: {
      title: '用户增长与运营分析', tagline: '从用户视角拆解增长，用数据验证每一次动作',
      stages: [
        { name: '先修', weeks: 2, goal: '理解增长模型与运营基础', tasks: ['掌握 AARRR、用户分层与生命周期基础', '学会看核心指标：拉新、激活、留存、转化', '拆解 2 个目标产品的增长路径'], resources: [{ name: 'Google 数字营销与增长基础（Coursera）', url: 'https://www.coursera.org/' }] },
        { name: '进阶', weeks: 3, goal: '能独立策划并评估一次增长动作', tasks: ['设计一个拉新或留存活动方案（目标、玩法、指标）', '用 Excel / SQL 跟踪活动漏斗与转化', '理解 A/B 测试与实验评估的基本方法'], resources: [{ name: 'SQLBolt 交互式 SQL 教程', url: 'https://sqlbolt.com' }] },
        { name: '实战', weeks: 3, goal: '做一次可写进简历的增长案例', tasks: ['运营一个真实账号或社群 2 周以上，记录数据', '产出一份复盘：动作 → 数据 → 结论 → 迭代', '把参与者规模与增长结果量化后写入简历'], resources: [{ name: '人人都是产品经理 · 运营专栏', url: 'https://www.woshipm.com/' }] }
      ]
    },
    test: {
      title: '软件测试能力', tagline: '用用例、缺陷与自动化证明质量保障能力',
      stages: [
        { name: '先修', weeks: 2, goal: '掌握测试基础与用例设计方法', tasks: ['学习等价类、边界值、场景法设计测试用例', '熟悉缺陷生命周期与常用缺陷管理工具', '练习为一个真实应用写一份测试计划'], resources: [{ name: '软件测试基础（慕课网公开课）', url: 'https://www.imooc.com/' }] },
        { name: '进阶', weeks: 3, goal: '掌握接口测试与自动化测试入门', tasks: ['使用 Postman 完成接口测试与断言', '学习 Python + pytest / Selenium 基础自动化', '掌握数据库校验与日志排查'], resources: [{ name: 'Postman 学习中心', url: 'https://learning.postman.com/' }, { name: 'Playwright 官方文档', url: 'https://playwright.dev/' }] },
        { name: '实战', weeks: 3, goal: '交付一个可展示的测试项目', tasks: ['为一个开源项目提交测试用例与缺陷报告', '搭建一条可运行的自动化回归用例集', '把用例数、缺陷发现率等结果量化后写入简历'], resources: [{ name: 'GitHub 开源项目', url: 'https://github.com' }] }
      ]
    },
    general: {
      title: '岗位专项能力补齐', tagline: '围绕 JD 的硬性要求，做一个能讲清楚的实操作品',
      stages: [
        { name: '先修', weeks: 2, goal: '搞清基本概念、常用工具与高频场景', tasks: ['用官方文档建立知识框架并整理术语表', '跟着一份优质教程完成入门练习', '记录自己的薄弱点，形成问题清单'], resources: [{ name: 'MDN Web Docs（通用技术参考）', url: 'https://developer.mozilla.org/zh-CN/' }] },
        { name: '进阶', weeks: 3, goal: '能独立完成一个小型综合练习', tasks: ['围绕岗位任务拆解 2–3 个子练习并逐个完成', '把过程与踩坑记录整理成文档', '请同行或社区成员给出反馈并迭代'], resources: [{ name: 'GitHub 开源社区', url: 'https://github.com' }] },
        { name: '实战', weeks: 3, goal: '产出能写进简历的成果', tasks: ['完成一个完整的小项目并公开展示', '梳理成果中的规模、效率或结果数据', '按 STAR 结构写进简历并准备面试讲述'], resources: [{ name: 'GitHub Pages 部署指南', url: 'https://docs.github.com/zh/pages' }] }
      ]
    }
  };

  /* ---------- 工具函数 ---------- */
  function nowISO() { return new Date().toISOString(); }
  function isAscii(s) { return /^[\x00-\x7F]+$/.test(s); }
  function escapeReg(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function includesAlias(text, alias) {
    if (isAscii(alias)) {
      var re = new RegExp('(^|[^a-z0-9])' + escapeReg(alias.toLowerCase()) + '([^a-z0-9]|$)', 'i');
      return re.test(text);
    }
    return text.toLowerCase().indexOf(alias.toLowerCase()) !== -1;
  }
  function hasSkill(text, canonical) {
    var def = SKILL_MAP[canonical];
    if (!def) return text.toLowerCase().indexOf(canonical.toLowerCase()) !== -1;
    for (var i = 0; i < def.aliases.length; i++) if (includesAlias(text, def.aliases[i])) return true;
    return includesAlias(text, canonical);
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function round(n) { return Math.round(n); }
  function uniq(arr) { var s = {}, out = []; arr.forEach(function (x) { if (x && !s[x]) { s[x] = 1; out.push(x); } }); return out; }
  function splitLines(text) { return String(text || '').replace(/\r/g, '').split('\n').map(function (l) { return l.replace(/[\t\u00a0]+/g, ' ').trim(); }); }
  function clip(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  var SECTION_HEADS = /^(教育背景|教育经历|教育信息|工作经历|工作经验|实习经历|实习经验|项目经历|项目经验|主要项目|专业技能|技能特长|技能清单|技能|证书|证书与荣誉|荣誉奖项|获奖情况|自我评价|个人总结|个人简介|求职意向|基本信息|联系方式)$/;

  function detectSectionName(line) {
    var l = line.replace(/^[\s【\[（(]+|[\s】\]）)：:]+$/g, '').replace(/[:：]\s*$/, '').trim();
    if (l.length <= 10 && SECTION_HEADS.test(l)) return l;
    return null;
  }

  function parseSections(resumeText) {
    var lines = splitLines(resumeText);
    var sections = [];
    var cur = { title: '基本信息', lines: [] };
    lines.forEach(function (line) {
      if (!line) return;
      var head = detectSectionName(line);
      if (head) {
        if (cur.lines.length || cur.title !== '基本信息') sections.push(cur);
        cur = { title: head, lines: [] };
      } else {
        cur.lines.push(line);
      }
    });
    if (cur.lines.length || !sections.length) sections.push(cur);
    return sections.filter(function (s) { return s.lines.length > 0 || s.title !== '基本信息'; });
  }

  function sectionText(sections, regex) {
    var out = [];
    sections.forEach(function (s) { if (regex.test(s.title)) out = out.concat(s.lines); });
    return out.join('\n');
  }

  /* ---------- JD 解析 ---------- */
  function parseJD(jdText, resumeText) {
    var lines = splitLines(jdText).filter(Boolean);
    var full = jdText;

    // 标题
    var title = '';
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(/^(?:岗位名称|职位名称|招聘岗位|职位|岗位)\s*[:：]\s*(.+)$/);
      if (m) { title = m[1].trim(); break; }
    }
    if (!title) {
      var roleRe = /(数据分析师|产品经理|前端开发工程师|前端工程师|后端开发工程师|Java 开发|测试工程师|算法工程师|产品运营|用户运营|内容运营|新媒体运营|UI 设计师|视觉设计师|交互设计师|市场专员|销售经理|人力资源|财务分析师|运营专员|运营实习生|工程师|分析师|设计师|实习生)/;
      for (var j = 0; j < Math.min(lines.length, 6); j++) {
        if (lines[j].length <= 24 && roleRe.test(lines[j])) { title = lines[j].replace(/^[#\s*]+/, ''); break; }
      }
    }
    if (!title) title = clip(lines[0] || '目标岗位', 18).replace(/^[#*\s]+/, '');

    // 经验要求
    var expText = '经验不限', reqYears = 0;
    // 允许「3 年以上数据分析相关工作经验」「3 年以上前端开发经验」这类中间带岗位/领域修饰的写法
    var expRe = /(\d+(?:\.\d+)?)\s*(?:[-–—~至到]\s*(\d+(?:\.\d+)?))?\s*年\s*(?:以上|及以上)?\s*(?:的\s*)?[^\n。；;，,]{0,14}?经验/g;
    var em = null, emTry;
    while ((emTry = expRe.exec(full))) {
      if (/(本科|硕士|博士|大专|专科|研究生|毕业|届|入学|在读)/.test(emTry[0])) continue;
      if (parseFloat(emTry[1]) > 15) continue;
      em = emTry; break;
    }
    if (em) {
      reqYears = parseFloat(em[1]);
      expText = em[0].replace(/\s+/g, '');
    } else if (/应届|校招|毕业生|无经验|经验不限|不限经验/.test(full)) {
      reqYears = 0;
      expText = /应届|校招|毕业生/.test(full) ? '应届 / 经验不限' : '经验不限';
    }

    // 学历要求
    var eduRank = 0, eduText = '学历不限';
    var eduMap = { '博士': 5, '硕士': 4, '研究生': 4, '本科': 3, '学士': 3, '大专': 2, '专科': 2 };
    var eduRe = /(博士|硕士|研究生|本科|学士|大专|专科)(?:及以上|以上|学历)?/;
    var em2 = full.match(eduRe);
    if (em2 && /学历|及以上|以上|本科|硕士|博士|大专|专科/.test(full)) {
      eduRank = eduMap[em2[1]] || 0;
      eduText = em2[1] + (/及以上|以上/.test(em2[0]) ? '及以上' : '');
      if (/不限/.test(full) && /学历不限/.test(full)) { eduRank = 0; eduText = '学历不限'; }
    }

    // 技能识别（必须 / 加分）
    var bonusRe = /加分|优先|更佳|最好|plus|锦上添花/i;
    var found = {};
    var jdLines = lines;
    Object.keys(SKILL_MAP).forEach(function (name) {
      var def = SKILL_MAP[name];
      var aliasHit = null;
      for (var k = 0; k < def.aliases.length; k++) {
        if (includesAlias(full, def.aliases[k])) { aliasHit = def.aliases[k]; break; }
      }
      if (!aliasHit && includesAlias(full, name)) aliasHit = name;
      if (!aliasHit) return;
      // 以首次命中所在行判断是否属于加分项；若命中行不含加分词，再看是否存在加分上下文的命中
      var isBonus = false, anyRequired = false, anyBonus = false;
      jdLines.forEach(function (line) {
        if (hasSkill(line, name)) {
          if (bonusRe.test(line)) anyBonus = true; else anyRequired = true;
        }
      });
      isBonus = anyBonus && !anyRequired;
      found[name] = { name: name, category: def.category, importance: isBonus ? 'bonus' : 'must' };
    });

    // 兜底：从「熟悉/掌握/精通/了解」句式抽取词典未覆盖的词
    if (Object.keys(found).length === 0) {
      var fbRe = /(?:熟悉|掌握|精通|了解|具备|擅长)\s*([^，。；;\n]{2,26})/g, fm;
      var count = 0;
      while ((fm = fbRe.exec(full)) && count < 8) {
        fm[1].split(/[、,，和与及\/]/).forEach(function (part) {
          var w = part.replace(/(等|相关|能力|经验|知识|优先|者)$/g, '').trim();
          if (w.length >= 2 && w.length <= 12 && !found[w] && count < 8) {
            found[w] = { name: w, category: 'general', importance: 'must' };
            SKILL_MAP[w] = { name: w, category: 'general', aliases: [w] };
            count++;
          }
        });
      }
    }

    var jdSkills = Object.keys(found).map(function (k) { return found[k]; });
    jdSkills.sort(function (a, b) { return (a.importance === 'bonus' ? 1 : 0) - (b.importance === 'bonus' ? 1 : 0); });

    // 分节提取
    function extractSection(startRe, stopRe) {
      var out = [], on = false;
      lines.forEach(function (line) {
        if (!on && startRe.test(line)) { on = true; return; }
        if (on) {
          if (stopRe.test(line) && !startRe.test(line)) { on = false; return; }
          out.push(line);
        }
      });
      return out;
    }
    var dutyStop = /^(任职要求|任职资格|岗位要求|职位要求|我们希望|加分项|福利|薪资|关于我们|公司介绍|工作地点|联系方式)/;
    var reqStop = /^(加分项|福利|薪资|关于我们|公司介绍|工作地点|联系方式|岗位职责|工作内容)/;
    var dutyLines = extractSection(/^(岗位职责|工作内容|职位描述|职责描述|工作职责|你将负责|主要职责)/, dutyStop);
    var reqLines = extractSection(/^(任职要求|任职资格|岗位要求|职位要求|我们希望|你需要具备)/, reqStop);
    var bonusLines = lines.filter(function (l) { return /加分/.test(l) && l.length > 4 && !/^(加分项|优先条件)/.test(l.replace(/[:：]/g, '')); });
    var bonusHeaderIdx = -1;
    lines.forEach(function (l, idx) { if (/^(加分项|优先条件|加分条件)/.test(l)) bonusHeaderIdx = idx; });
    if (bonusHeaderIdx >= 0) {
      for (var b = bonusHeaderIdx + 1; b < lines.length && bonusLines.length < 8; b++) {
        if (/^(福利|薪资|关于我们|公司介绍|联系方式)/.test(lines[b])) break;
        if (lines[b] !== lines[bonusHeaderIdx]) bonusLines.push(lines[b]);
      }
    }

    function cleanBullets(arr) {
      return uniq(arr.map(function (l) { return l.replace(/^(\d+[\.、\)]|[•·\-\*●▪]|[（(]\d+[)）])\s*/, '').trim(); })
        .filter(function (l) { return l.length >= 4 && !/^(岗位名称|工作地点|招聘人数|职位名称)/.test(l); }));
    }

    var responsibilities = cleanBullets(dutyLines);
    if (!responsibilities.length) {
      responsibilities = cleanBullets(lines.slice(1, 6).filter(function (l) { return !/^(岗位名称|职位名称|工作地点|招聘人数)/.test(l); })).slice(0, 3);
    }
    if (!responsibilities.length) responsibilities = ['按岗位要求完成日常业务工作（JD 未分条列出职责）'];

    var reqAll = cleanBullets(reqLines);
    // 写在任职要求里、但语义为「优先 / 加分」的条目归入加分项
    var movedBonus = reqAll.filter(function (l) { return /优先|加分|更佳|最好|\bplus\b/i.test(l) && !/学历|本科|硕士|博士|大专|届/.test(l); });
    var bonusOut = uniq(bonusLines.map(function (l) { return l.replace(/^(\d+[\.、\)]|[•·\-\*●▪])\s*/, '').trim(); })
      .filter(function (l) { return l.length >= 5 && !/^(加分项|优先条件)/.test(l); })
      .concat(movedBonus));
    var requirements = reqAll.filter(function (l) { return movedBonus.indexOf(l) === -1; });
    if (!requirements.length) requirements = reqAll.slice(0, 4);
    if (!requirements.length) {
      requirements = jdSkills.filter(function (s) { return s.importance === 'must'; }).slice(0, 5).map(function (s) { return '要求具备 ' + s.name + ' 相关能力'; });
    }
    if (!requirements.length) requirements = ['具备岗位相关的基础能力与学习意愿'];

    return {
      title: title, experience: expText, reqYears: reqYears, education: eduText, eduRank: eduRank,
      responsibilities: responsibilities.slice(0, 6),
      requirements: requirements.slice(0, 6),
      bonus: bonusOut.slice(0, 5),
      skills: jdSkills,
      keywords: jdSkills.map(function (s) { return { name: s.name, importance: s.importance }; })
    };
  }

  /* ---------- 简历解析 ---------- */
  function parseResume(resumeText, jdSummary) {
    var sections = parseSections(resumeText);
    var full = resumeText;

    var name = '';
    var firstLines = (sections[0] && sections[0].title === '基本信息') ? sections[0].lines : [];
    for (var i = 0; i < firstLines.length; i++) {
      var cand = firstLines[i].replace(/^(姓名|名字)\s*[:：]\s*/, '').trim();
      if (/^[\u4e00-\u9fa5·]{2,5}$/.test(cand)) { name = cand; break; }
      if (/^[\u4e00-\u9fa5·]{2,5}\s+/.test(firstLines[i])) { name = firstLines[i].split(/\s+/)[0]; break; }
    }

    // 学历
    var eduRank = 0, education = '未知';
    [['博士', 5], ['硕士', 4], ['研究生', 4], ['本科', 3], ['学士', 3], ['大专', 2], ['专科', 2]].forEach(function (pair) {
      if (eduRank === 0 && full.indexOf(pair[0]) !== -1) { eduRank = pair[1]; education = pair[0] === '研究生' ? '硕士' : (pair[0] === '学士' ? '本科' : (pair[0] === '专科' ? '大专' : pair[0])); }
    });

    // 经历年限（实习折算 0.5）
    var years = 0, spans = [];
    var dateRe = /((?:19|20)\d{2})\s*[.\/年\-]\s*(\d{1,2})?\s*月?\s*(?:-|–|—|~|至|到)\s*(?:(?:19|20)\d{2}\s*[.\/年\-]\s*\d{1,2}\s*月?|至今|今|现在)/g;
    var dm, guard = 0;
    while ((dm = dateRe.exec(full)) && guard < 30) {
      guard++;
      var startY = parseInt(dm[1], 10), startM = dm[2] ? parseInt(dm[2], 10) : 1;
      var rest = dm[0].slice(dm[0].indexOf('-') > -1 ? dm[0].indexOf('-') + 1 : dm[0].length);
      var endY, endM;
      if (/至今|今|现在/.test(dm[0])) { endY = NOW.getFullYear(); endM = NOW.getMonth() + 1; }
      else {
        var ematch = dm[0].match(/(?:-|–|—|~|至|到)\s*((?:19|20)\d{2})\s*[.\/年\-]\s*(\d{1,2})?/);
        if (!ematch) continue;
        endY = parseInt(ematch[1], 10); endM = ematch[2] ? parseInt(ematch[2], 10) : 1;
      }
      var months = (endY - startY) * 12 + (endM - startM);
      if (months <= 0 || months > 120) continue;
      var lineStart = full.lastIndexOf('\n', dm.index) + 1;
      var lineEnd = full.indexOf('\n', dm.index + dm[0].length);
      if (lineEnd === -1) lineEnd = full.length;
      var line = full.slice(lineStart, lineEnd).trim();
      var nextLine = full.slice(lineEnd + 1, lineEnd + 1 + 60).split('\n')[0] || '';
      // 教育经历的时间段不计入工作年限
      if (/大学|学院|学校|本科|硕士|博士|学士|高中|中学|学历/.test(line)) continue;
      var ctx = line + ' ' + nextLine;
      var isIntern = /实习|intern/i.test(ctx);
      var isWork = /工作|任职|在职|公司|有限|科技|集团|岗位|担任|工程师|经理|专员|运营|设计师|分析师|助理|部门|中心|工作室/.test(ctx);
      if (!isWork && !isIntern) continue;
      years += (months / 12) * (isIntern ? 0.5 : 1);
      spans.push({ months: months, intern: isIntern, text: clip(line, 30) });
    }
    years = Math.min(15, Math.round(years * 10) / 10);

    // 技能
    var resumeSkills = [];
    Object.keys(SKILL_MAP).forEach(function (name) {
      if (hasSkill(full, name)) resumeSkills.push(name);
    });

    // 联系方式和完整度
    var hasPhone = /1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}/.test(full);
    var hasEmail = /[\w.+-]+@[\w-]+\.[\w.]+/.test(full);
    var hasEdu = /教育|大学|学院|本科|硕士|学历/.test(full);
    var hasSkillSec = /技能|擅长|掌握/.test(full);
    var hasExp = /工作经历|工作经验|实习经历|实习经验|工作|实习/.test(full);
    var hasProj = /项目经历|项目经验|项目|课题|作品/.test(full);
    var completeness = [hasPhone || hasEmail, hasEdu, hasSkillSec, hasExp, hasProj].filter(Boolean).length;

    var certRe = /证书|认证|cet|英语[四六]级|四级|六级|雅思|托福|ielts|toefl|计算机二级|普通话|软考|pmp|cpa|教师资格/;
    var hasCert = certRe.test(full);

    return {
      name: name || '候选人', years: years, education: education, eduRank: eduRank,
      skills: resumeSkills, sections: sections, hasCert: hasCert, completeness: completeness,
      contact: { hasPhone: hasPhone, hasEmail: hasEmail }, hasProject: /项目经历|项目经验|项目/.test(full)
    };
  }

  /* ---------- 评分 ---------- */
  function levelOf(score) {
    if (score >= 85) return { level: 'A', label: '高度匹配', tone: 'a' };
    if (score >= 70) return { level: 'B', label: '较高匹配', tone: 'b' };
    if (score >= 60) return { level: 'C', label: '一般匹配', tone: 'c' };
    return { level: 'D', label: '匹配度较低', tone: 'd' };
  }

  function scoreAll(jd, resume, resumeText) {
    var jdSkills = jd.skills;
    var reqSkills = jdSkills.filter(function (s) { return s.importance === 'must'; });
    var bonusSkills = jdSkills.filter(function (s) { return s.importance === 'bonus'; });
    var matchedSkills = jdSkills.filter(function (s) { return hasSkill(resumeText, s.name); });
    var matchedReq = reqSkills.filter(function (s) { return hasSkill(resumeText, s.name); });
    var missingReq = reqSkills.filter(function (s) { return !hasSkill(resumeText, s.name); });
    var missingBonus = bonusSkills.filter(function (s) { return !hasSkill(resumeText, s.name); });

    /* 1. 技能匹配 */
    var skillScore, skillGaps = [], skillSug = [];
    if (jdSkills.length === 0) {
      skillScore = 80;
      skillGaps.push('JD 未出现可识别的技能关键词，无法逐项比对');
      skillSug.push('建议在 JD 中补充更具体的技能要求，或在简历中突出与岗位职能直接相关的能力');
    } else {
      var totalW = 0, matchedW = 0;
      jdSkills.forEach(function (s) { var w = s.importance === 'bonus' ? 1 : 2; totalW += w; if (hasSkill(resumeText, s.name)) matchedW += w; });
      skillScore = round(100 * matchedW / totalW);
      missingReq.slice(0, 4).forEach(function (s) {
        skillGaps.push('缺少岗位明确要求的「' + s.name + '」，简历中未找到对应证据');
      });
      if (missingReq.length === 0) skillGaps.push('岗位列出的硬性技能均已覆盖，暂无明显缺口');
      if (missingReq.length > 4) skillGaps.push('另有 ' + (missingReq.length - 4) + ' 项硬性技能未体现：' + missingReq.slice(4).map(function (s) { return s.name; }).join('、'));
      if (missingBonus.length) skillGaps.push('加分项未体现：' + missingBonus.slice(0, 3).map(function (s) { return s.name; }).join('、'));

      if (missingReq.length) {
        skillSug.push('在「专业技能」栏补充 ' + missingReq.slice(0, 3).map(function (s) { return s.name; }).join('、') + '（仅写你真实掌握的），并在项目/实习描述中给出使用场景');
        skillSug.push('把 JD 已要求的 ' + (matchedReq.slice(0, 4).map(function (s) { return s.name; }).join('、') || '核心技能') + ' 前置到技能栏与个人总结，便于快速识别');
      } else {
        skillSug.push('核心技能已覆盖，可在项目描述中用具体场景与数据证明熟练度');
      }
      if (missingBonus.length) skillSug.push('若时间允许，可优先补齐加分项「' + missingBonus[0].name + '」，它通常是同岗竞争者的加分点');
    }

    /* 2. 工作经验 */
    var expScore, expGaps = [], expSug = [];
    var Y = resume.years, R = jd.reqYears;
    if (R <= 0) {
      expScore = Y > 0 ? 92 : 80;
      if (Y > 0) expSug.push('已有约 ' + Y + ' 年可识别的实习/工作经历，建议在经历中突出与目标岗位最相关的 2–3 项职责与结果');
      else { expGaps.push('未识别到实习或工作经历，岗位虽不限经验，但相关实践会明显提升竞争力'); expSug.push('补充实习、课程实践或开源项目等能证明岗位能力的经历'); }
    } else {
      var ratio = Y / R;
      if (ratio >= 1) expScore = 100;
      else if (ratio >= 0.7) expScore = 85;
      else if (ratio >= 0.4) expScore = 70;
      else if (Y > 0) expScore = 58;
      else expScore = 42;
      if (Y < R) {
        expGaps.push('岗位要求约 ' + R + ' 年相关经验，简历可识别的有效经历约 ' + (Y > 0 ? Y + ' 年' : '不足 0.5 年') + '（实习按 0.5 折算）');
        expSug.push('突出与岗位相关的实习、项目与成果，用「时间 + 公司/角色 + 职责 + 结果」写清每段经历，弱化无关内容');
      } else {
        expSug.push('经验年限已满足要求（约 ' + Y + ' 年），建议压缩早期或无关经历，把最近且最相关的经历放在最前');
      }
    }
    // 岗位相关度
    var roleRe = /(数据分析师|产品经理|前端|后端|测试工程师|算法工程师|UI|交互|视觉|运营|市场|销售|人力资源|财务|设计师|工程师|分析师)/;
    var rm = jd.title.match(roleRe);
    if (rm && resumeText.indexOf(rm[1]) !== -1) expScore = clamp(expScore + 6, 0, 100);
    if (resumeText.indexOf('实习') === -1 && resumeText.indexOf('工作') === -1 && Y === 0) {
      // 无经历标识时补一条建议
      if (!expSug.length) expSug.push('用「动词 + 对象 + 方法 + 结果」改写每段经历，让招聘方快速判断你的贡献');
    } else if (!expSug.length) expSug.push('用「动词 + 对象 + 方法 + 结果」改写每段经历，让招聘方快速判断你的贡献');
    if (!expGaps.length) expGaps.push('经验方面未发现明显短板');

    /* 3. 项目经验 */
    var projText = sectionText(resume.sections, /项目|课题|作品/);
    var projScore, projGaps = [], projSug = [];
    var projLines = projText ? splitLines(projText) : [];
    var titleLike = projLines.filter(function (l) {
      return l.length <= 30 && /(项目|系统|平台|小程序|应用|活动|研究|课题|作品)/.test(l) && !/^(负责|参与|主导|协助|使用|通过|基于|完成|独立|主要|配合|设计)/.test(l) && !/^[•·\-\*●▪\d]/.test(l);
    });
    var projCount = projLines.length ? Math.max(1, titleLike.length) : 0;
    var hasQuant = /(\d+(\.\d+)?\s*(%|％|万|亿|倍|个|人|次|天|小时|分|秒|ms|s\b|条|份|家|篇|页))|提升|增长|降低|减少|节省|转化率|gmv|roi/i.test(projText || '');
    if (!projLines.length) {
      projScore = 30;
      projGaps.push('未识别到「项目经历」段落，无法评估项目与岗位的匹配度');
      projSug.push('补充 1–2 个与岗位相关的项目（课程设计、竞赛、个人作品均可），写清背景、你的动作与结果');
    } else {
      var reqNames = reqSkills.map(function (s) { return s.name; });
      var denom = Math.max(1, Math.min(reqNames.length, 5));
      var hits = reqNames.filter(function (n) { return hasSkill(projText, n); }).length;
      var ratioP = Math.min(1, hits / denom);
      projScore = 40 + round(30 * ratioP) + (hasQuant ? 15 : 0) + (projCount >= 2 ? 15 : 10);
      projScore = clamp(projScore, 0, 100);
      if (hits < denom) {
        var missInProj = reqNames.filter(function (n) { return !hasSkill(projText, n); }).slice(0, 3);
        if (missInProj.length) projGaps.push('项目描述中未体现岗位关键词：' + missInProj.join('、'));
      }
      if (!hasQuant) projGaps.push('项目成果缺少量化数据（规模、效率、转化、增长等）');
      if (!projGaps.length) projGaps.push('项目数量与关键词覆盖较好，暂无明显缺口');
      if (!hasQuant) projSug.push('在每个项目结尾补一句可量化的结果：参与规模、效率提升、转化变化或产出物数量（用真实数据，没有则写交付物与范围）');
      projSug.push('按 STAR 结构重写项目：背景/目标 → 你做了哪些动作 → 用了什么方法/工具 → 结果与复盘');
      if (projCount < 2) projSug.push('如还有相关课程项目或竞赛作品，可补充第二个项目以展示稳定性与广度');
    }

    /* 4. 其他方面 */
    var eduScore;
    if (jd.eduRank === 0) eduScore = 40;
    else if (resume.eduRank === 0) eduScore = 20;
    else eduScore = resume.eduRank >= jd.eduRank ? 40 : 15;
    var bonusScore = bonusSkills.length ? round(20 * (bonusSkills.length - missingBonus.length) / bonusSkills.length) : 15;
    var certScore = resume.hasCert ? 15 : 6;
    var compScore = round(25 * resume.completeness / 5);
    var otherScore = clamp(eduScore + bonusScore + certScore + compScore, 0, 100);
    var otherGaps = [], otherSug = [];
    if (eduScore < 40) {
      if (resume.eduRank === 0) otherGaps.push('未识别到学历信息，无法判断是否满足「' + jd.education + '」');
      else otherGaps.push('学历为' + resume.education + '，岗位要求「' + jd.education + '」');
      otherSug.push('在教育背景中明确写出学校、专业、学历与时间；若学历不占优势，用项目成果与技能证明能力');
    }
    if (bonusSkills.length && missingBonus.length) {
      otherGaps.push('加分项未覆盖：' + missingBonus.slice(0, 3).map(function (s) { return s.name; }).join('、'));
      otherSug.push('优先补充与岗位最相关的加分项，并在简历中给出证据而非只列名词');
    }
    if (!resume.hasCert) { otherGaps.push('简历中未体现证书、语言或荣誉信息'); otherSug.push('如有英语四六级、计算机等级、竞赛获奖或专业证书，请在简历中补充'); }
    if (!resume.contact.hasPhone && !resume.contact.hasEmail) { otherGaps.push('未识别到手机号或邮箱，HR 无法联系你'); otherSug.push('在简历顶部写明手机号与邮箱，并检查是否可点击拨号/发信'); }
    if (resume.completeness < 5) {
      var missing = [];
      if (!resume.contact.hasPhone && !resume.contact.hasEmail) missing.push('联系方式');
      if (!/教育/.test(resumeText)) missing.push('教育背景');
      if (!/技能/.test(resumeText)) missing.push('专业技能');
      if (!/实习|工作/.test(resumeText)) missing.push('工作/实习经历');
      if (!/项目/.test(resumeText)) missing.push('项目经历');
      if (missing.length) { otherGaps.push('简历结构缺少：' + missing.join('、')); otherSug.push('补齐缺失模块，保证「联系方式—教育—技能—经历—项目」五段完整'); }
    }
    if (!otherGaps.length) otherGaps.push('教育背景、证书与简历结构均无明显短板');
    if (!otherSug.length) otherSug.push('保持现有结构，可补充与岗位相关的证书或获奖信息进一步加分');

    var dims = [
      { key: 'skill', name: '技能匹配度', weight: 0.40, score: clamp(skillScore, 0, 100), gaps: skillGaps.slice(0, 4), suggestions: uniq(skillSug).slice(0, 3) },
      { key: 'experience', name: '工作经验匹配度', weight: 0.25, score: clamp(expScore, 0, 100), gaps: expGaps.slice(0, 3), suggestions: uniq(expSug).slice(0, 3) },
      { key: 'project', name: '项目经验匹配度', weight: 0.20, score: clamp(projScore, 0, 100), gaps: projGaps.slice(0, 4), suggestions: uniq(projSug).slice(0, 3) },
      { key: 'other', name: '其他方面匹配度', weight: 0.15, score: clamp(otherScore, 0, 100), gaps: otherGaps.slice(0, 4), suggestions: uniq(otherSug).slice(0, 3) }
    ];
    dims.forEach(function (d) { if (!d.suggestions.length) d.suggestions.push('保持当前做法，围绕岗位关键词继续打磨细节'); });
    var overallScore = round(dims.reduce(function (a, d) { return a + d.score * d.weight; }, 0));
    return {
      dims: dims, overallScore: overallScore, meta: {
        matchedSkills: matchedSkills.map(function (s) { return s.name; }),
        missingReq: missingReq.map(function (s) { return s.name; }),
        missingBonus: missingBonus.map(function (s) { return s.name; }),
        projCount: projCount, hasQuant: hasQuant
      }
    };
  }

  /* ---------- 优化简历生成 ---------- */
  function polishLine(line) {
    var out = line;
    out = out.replace(/^我(?=[\u4e00-\u9fa5A-Za-z])/, '');
    out = out.replace(/(负责|参与|协助|完成|主导|独立|配合)了/g, '$1');
    out = out.replace(/一些|各种各样的|比较|非常|十分|然后/g, '');
    out = out.replace(/，\s*，/g, '，').replace(/^[，、；\s]+/, '').replace(/[；;]+$/, '').trim();
    // 仅对较长的叙述句补句号，避免给姓名、联系方式等短行加标点
    if (out && out.length >= 22 && !/[@｜|]/.test(out) && !/[。.!！?？）)]$/.test(out)) out += '。';
    return out;
  }

  function buildOptimized(report, options) {
    options = options || {};
    var rp = report.resume_parsed, jd = report.jd_summary;
    var sections = rp.sections;
    var matched = [], missing = [];
    (jd.keywords || []).forEach(function (k) {
      if (hasSkill(rp.__fullText || '', k.name) || rp.skills.indexOf(k.name) !== -1) matched.push(k.name);
      else if (k.importance === 'must') missing.push(k.name);
    });
    if (!matched.length) matched = rp.skills.slice(0, 5);

    // 技能排序：命中的 JD 技能在前
    var orderedSkills = [];
    matched.forEach(function (s) { if (rp.skills.indexOf(s) !== -1 && orderedSkills.indexOf(s) === -1) orderedSkills.push(s); });
    rp.skills.forEach(function (s) { if (orderedSkills.indexOf(s) === -1) orderedSkills.push(s); });

    var yearsText = rp.years > 0 ? '约 ' + rp.years + ' 年可识别的实习/实践经历' : '具备岗位相关的基础能力与实践意愿';
    var summary = '【个人总结】' + (rp.education !== '未知' ? rp.education + '，' : '') + yearsText +
      '，目标岗位「' + jd.title + '」。已具备 ' + (matched.slice(0, 5).join('、') || orderedSkills.slice(0, 4).join('、') || '岗位所需的基础能力') +
      (missing.length ? '；正在补齐 ' + missing.slice(0, 3).join('、') + ' 等岗位要求。' : '，与岗位要求较为契合。');
    if (options.concise) summary = '【个人总结】' + (rp.education !== '未知' ? rp.education + '，' : '') + '目标岗位「' + jd.title + '」，核心能力：' + (matched.slice(0, 5).join('、') || orderedSkills.slice(0, 4).join('、') || '相关基础能力') + '。';

    var changes = [];
    var outLines = [];
    outLines.push(summary);
    outLines.push('');

    // 项目前置（当指令聚焦项目时）
    var orderedSections = sections.slice();
    if (options.focusProject) {
      orderedSections.sort(function (a, b) {
        var pa = /项目|课题|作品/.test(a.title) ? 0 : 1, pb = /项目|课题|作品/.test(b.title) ? 0 : 1;
        return pa - pb;
      });
    }

    var hasSelfSummary = sections.some(function (s) { return /自我评价|个人总结|个人简介/.test(s.title); });
    if (hasSelfSummary) changes.push({ before: '原「自我评价 / 个人简介」段落', after: summary.replace('【个人总结】', ''), reason: '用与目标岗位对齐的个人总结替换泛泛的自我评价' });
    else changes.push({ before: '（原简历未单独写个人总结）', after: summary.replace('【个人总结】', ''), reason: '在简历开头新增个人总结，把已有优势与岗位关键词前置' });

    var skillChanged = false, originalSkillLine = '';
    orderedSections.forEach(function (sec) {
      if (options.concise && /自我评价|个人简介|个人总结/.test(sec.title)) return;
      if (/技能/.test(sec.title)) {
        originalSkillLine = sec.lines.join('；');
        outLines.push('【' + sec.title + '】');
        if (options.concise) {
          outLines.push(orderedSkills.slice(0, 8).join('、'));
        } else {
          var keepExtra = sec.lines.filter(function (l) { return /熟练|掌握|精通|了解|使用|熟悉/.test(l) && l.length > orderedSkills.join('、').length; });
          outLines.push(orderedSkills.join('、') + (keepExtra.length ? '；' + keepExtra.map(polishLine).join('；') : ''));
        }
        if (orderedSkills.length) skillChanged = true;
        outLines.push('');
        return;
      }
      if (options.concise && /教育/.test(sec.title)) {
        outLines.push('【' + sec.title + '】');
        var firstEdu = sec.lines.find(function (l) { return /大学|学院|学校|本科|硕士|学历/.test(l); }) || sec.lines[0];
        if (firstEdu) outLines.push(polishLine(firstEdu));
        outLines.push('');
        return;
      }
      outLines.push('【' + sec.title + '】');
      sec.lines.forEach(function (line) {
        if (options.concise && /主修课程|自我评价|兴趣爱好/.test(line)) return;
        if (options.concise && /自我评价|个人简介/.test(sec.title)) return;
        var pl = polishLine(line);
        if (options.focusProject && /项目|课题|作品/.test(sec.title)) {
          pl = pl.replace(/^做(?=[\u4e00-\u9fa5])/, '开展').replace(/^建立/, '搭建').replace(/^使(?=[\u4e00-\u9fa5])/, '带动').replace(/输出/g, '产出');
          pl = '◆ ' + pl;
        }
        if (pl !== line) changes.push({ before: line, after: pl.replace(/^◆\s*/, ''), reason: '措辞更简洁、动作更清晰' });
        outLines.push(pl);
      });
      outLines.push('');
    });

    if (skillChanged) {
      changes.unshift({ before: '技能顺序：' + (originalSkillLine ? clip(originalSkillLine, 34) : '（原简历顺序）'), after: '技能顺序：' + clip(orderedSkills.slice(0, 8).join('、'), 46), reason: '把 JD 明确要求的技能前置，便于招聘方快速识别' });
    }

    // 进一步建议
    var suggestions = [];
    if (!/项目经历|项目经验|项目/.test(rp.__fullText || '') || !(report.resume_parsed.sections || []).some(function (s) { return /项目/.test(s.title); })) suggestions.push('简历中未识别到独立项目段，建议补充 1 个与目标岗位相关的项目');
    var projDim = report.dimensions.filter(function (d) { return d.key === 'project'; })[0];
    var projText = sectionText(sections, /项目|课题|作品/);
    if (projText && !/(\d+(\.\d+)?\s*(%|％|万|亿|倍|个|人|次|天|小时|分|秒|条|份))|提升|增长|降低|减少|节省|转化率/i.test(projText)) {
      suggestions.push('项目成果缺少量化数据：请补充你真实掌握的规模（如数据量、用户数）、效率变化或产出物数量，不要编造百分比');
    }
    if (missing.length) suggestions.push('岗位关键词「' + missing.slice(0, 3).join('、') + '」尚未在简历中体现：如确实不会，请不要写进简历，改为在「学习方向」补齐后再补充');
    if (rp.completeness < 5) suggestions.push('简历结构可再完整一些：补充联系方式 / 教育背景 / 技能 / 经历 / 项目中缺失的部分');
    if (!suggestions.length) suggestions.push('整体结构与关键词已较完整，建议针对具体岗位再微调求职意向与项目排序');

    var text = outLines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
    return { optimized_resume: text, changes: changes.slice(0, 6), suggestions: suggestions.slice(0, 4) };
  }

  /* ---------- 学习方向 ---------- */
  function buildLearning(meta, jd) {
    var gaps = [];
    var skillPriority = {};
    (jd.keywords || []).forEach(function (k) { skillPriority[k.name] = k.importance; });
    meta.missingReq.forEach(function (s) { gaps.push({ skill: s, priority: 'must', dimension: 'skill' }); });
    meta.missingBonus.forEach(function (s) { gaps.push({ skill: s, priority: 'bonus', dimension: 'skill' }); });

    var groups = {};
    gaps.forEach(function (g) {
      var def = SKILL_MAP[g.skill];
      var cat = def ? def.category : 'general';
      var key = CATEGORY_DIRECTION[cat] || 'general';
      if (!groups[key]) groups[key] = { key: key, weight: 0, skills: [], must: [], bonus: [] };
      groups[key].skills.push(g.skill);
      groups[key].weight += g.priority === 'must' ? 2 : 1;
      (g.priority === 'must' ? groups[key].must : groups[key].bonus).push(g.skill);
    });

    var orderedKeys = Object.keys(groups).sort(function (a, b) { return groups[b].weight - groups[a].weight; }).slice(0, 3);
    if (!orderedKeys.length) orderedKeys = ['general'];
    var directions = orderedKeys.map(function (key) {
      var tpl = DIRECTIONS[key] || DIRECTIONS.general;
      var g = groups[key];
      var skills = g ? g.skills : [];
      var why = g
        ? '岗位在 JD 中明确提到 ' + skills.join('、') + (g.bonus.length && !g.must.length ? '（加分项）' : '') + '，而你的简历里还缺少对应证据，这是当前最直接的差距。'
        : '你的简历已覆盖岗位列出的主要技能要求，下面这条路线用于把已有能力打磨成可展示的成果，进一步提升竞争力。';
      var stages = tpl.stages.map(function (st) {
        var tasks = st.tasks.slice();
        if (skills.length && st.name === '先修') tasks = tasks.concat(['优先围绕 ' + skills.slice(0, 2).join('、') + ' 做针对性练习']).slice(-3);
        return { name: st.name, weeks: st.weeks, goal: st.goal, tasks: tasks, resources: st.resources };
      });
      var totalWeeks = stages.reduce(function (a, s) { return a + s.weeks; }, 0);
      return { key: key, title: tpl.title + (skills.length && key === 'general' ? '：' + skills.slice(0, 2).join('、') : ''), tagline: tpl.tagline, why: why, skills: skills, duration: '约 ' + totalWeeks + ' 周', stages: stages };
    });

    var lead = gaps.length
      ? '先集中补齐第 1 个方向，再按需要扩展。每完成一个阶段，把产出写回简历，匹配度会直接反映在项目与技能维度上。'
      : '没有发现必须补齐的技能缺口，建议用 4–6 周做一次进阶打磨，把能力变成可证明的成果。';
    return { gaps: gaps, directions: directions, lead: lead };
  }

  /* ---------- 入口：analyze ---------- */
  function analyze(input) {
    var resumeText = String(input.resumeText || '').trim();
    var jdText = String(input.jdText || '').trim();
    if (resumeText.length < 50) throw new Error('E-RES-01');
    if (jdText.length < 20) throw new Error('E-JD-02');

    var jd = parseJD(jdText, resumeText);
    var resume = parseResume(resumeText, jd);
    resume.__fullText = resumeText;
    var scored = scoreAll(jd, resume, resumeText);
    var overall = levelOf(scored.overallScore);

    var jdSummary = {
      title: jd.title, experience: jd.experience, education: jd.education,
      responsibilities: jd.responsibilities, requirements: jd.requirements, bonus: jd.bonus, keywords: jd.keywords
    };
    var report = {
      engine: 'local',
      generated_at: nowISO(),
      overall: { score: scored.overallScore, level: overall.level, label: overall.label },
      dimensions: scored.dims,
      jd_summary: jdSummary,
      resume_parsed: {
        name: resume.name, years: resume.years, education: resume.education, skills: resume.skills,
        sections: resume.sections, completeness: resume.completeness, hasCert: resume.hasCert
      },
      optimization: null,
      learning: null,
      _meta: scored.meta
    };
    report.optimization = buildOptimized(report, {});
    report.learning = buildLearning(scored.meta, jd);
    report.optimization.suggestions = uniq(report.optimization.suggestions.concat(
      scored.dims.filter(function (d) { return d.key === 'skill' || d.key === 'experience'; }).map(function (d) { return d.suggestions[0]; })
    )).slice(0, 5);
    delete report.resume_parsed.__fullText;
    delete report._meta;
    // 原始简历全文仅用于内部改写，不进入导出报告对象时保留在 resume_parsed
    report.resume_parsed.raw_text = resumeText;
    return report;
  }

  /* ---------- 入口：chat ---------- */
  function chat(input) {
    var report = input.report;
    var message = String(input.message || '').trim();
    if (!message) throw new Error('E-OPT-02');
    report.resume_parsed.__fullText = report.resume_parsed.raw_text || '';
    var intent = 'general';
    if (/项目|成果|经历/.test(message)) intent = 'project';
    else if (/量化|数字|数据|指标/.test(message)) intent = 'quantify';
    else if (/关键词|技能|对齐|匹配/.test(message)) intent = 'keywords';
    else if (/精简|简短|一页|太长|压缩/.test(message)) intent = 'concise';

    var meta = { missingReq: [], missingBonus: [], projCount: 0, hasQuant: false };
    var skillDim = report.dimensions.filter(function (d) { return d.key === 'skill'; })[0];
    (report.jd_summary.keywords || []).forEach(function (k) {
      if (!hasSkill(report.resume_parsed.__fullText, k.name) && report.resume_parsed.skills.indexOf(k.name) === -1) {
        if (k.importance === 'must') meta.missingReq.push(k.name); else meta.missingBonus.push(k.name);
      }
    });
    var options = { focusProject: intent === 'project', concise: intent === 'concise' };
    var built = buildOptimized(report, options);
    var matched = report.resume_parsed.skills.filter(function (s) { return (report.jd_summary.keywords || []).some(function (k) { return k.name === s; }); });

    var reply, optimized = built.optimized_resume, changes = built.changes, suggestions = built.suggestions;
    if (intent === 'project') {
      reply = '我把项目经历调整到靠前的位置，并用「◆」标出每个要点、强化了动作词，让招聘方先看到你的项目成果；同时补全了与「' + report.jd_summary.title + '」相关的关键词表达。' + (meta.missingReq.length ? '仍未覆盖的硬性要求「' + meta.missingReq.slice(0, 3).join('、') + '」不会替你虚构，建议先在「学习方向」里补起来。' : '你可以逐条核对右侧内容，确认每一句都符合真实经历。');
    } else if (intent === 'quantify') {
      reply = '我没有替你编造任何数字。右侧内容保持不变，但在「进一步建议」里标出了需要补充量化证据的位置：优先给最有代表性的 1–2 段项目经历补上「规模 / 效率变化 / 业务影响」中你真实掌握的指标，比如数据量、用户数、转化率或耗时变化。';
      optimized = null; changes = null;
    } else if (intent === 'keywords') {
      reply = '已按 JD 的关键词重新排列技能栏，并把已具备的能力写进个人总结前置。' + (matched.length ? '你目前已覆盖的关键词是：' + matched.join('、') + '。' : '') + (meta.missingReq.length ? '还没覆盖的必须项是「' + meta.missingReq.slice(0, 4).join('、') + '」——如果确实不具备，请勿写进简历，先看「学习方向」补齐。' : '岗位要求的硬性关键词已全部覆盖，记得在项目里给出使用场景。');
    } else if (intent === 'concise') {
      reply = '已为你精简为一页风格：去掉「自我评价」与主修课程等次要信息，只保留一条与岗位最相关的教育信息，技能栏只列出最重要的 8 项，并压缩了个人总结。请检查是否有你希望保留的内容。';
    } else {
      reply = '我按「' + report.jd_summary.title + '」的要求重新梳理了简历：开头补上对齐岗位的个人总结，技能按 JD 优先级排序，并逐句去掉了口语化表达。右侧内容可直接编辑，确认无误后可以导出。' + (suggestions.length ? '还有一点提醒：' + suggestions[0] + '。' : '');
    }
    if (optimized) {
      report.optimization.optimized_resume = optimized;
      report.optimization.changes = changes;
    }
    report.optimization.suggestions = suggestions;
    delete report.resume_parsed.__fullText;
    return { reply: reply, intent: intent, optimized_resume: optimized, changes: changes, suggestions: suggestions };
  }

  /* ---------- 示例数据 ---------- */
  var SAMPLES = {
    resumeText: [
      '林晓',
      '电话：138-0000-1234 ｜ 邮箱：linxiao@example.com',
      '求职意向：数据分析师（校招）',
      '',
      '教育背景',
      '2022.09-2026.06  江南理工大学  统计学  本科',
      '主修课程：概率论与数理统计、回归分析、多元统计分析、数据库原理',
      '荣誉：校级一等奖学金（2024）、全国大学生数学建模竞赛省二等奖',
      '',
      '实习经历',
      '2025.07-2025.12  星禾科技  数据分析实习生',
      '负责用户活跃数据的日常提取与报表维护，使用 SQL 从数据仓库取数，并用 Excel 制作周报',
      '参与了新用户引导流程的复盘，整理漏斗数据并提出 2 条优化建议',
      '2026.01-2026.05  青柠电商  运营数据分析实习生',
      '负责活动效果分析，使用 Python（Pandas）清洗数据、计算转化率',
      '输出可视化看板，供运营团队跟踪每日核心指标',
      '',
      '项目经历',
      '项目一：电商用户流失预警分析',
      '基于 SQL 与 Python 对 10 万条用户行为数据开展特征分析，建立流失用户画像并产出预警规则，带动运营召回率提升约 12%',
      '项目二：课程成绩影响因素研究',
      '使用统计分析方法对 500 份问卷数据做回归分析，撰写分析报告并完成答辩展示',
      '',
      '专业技能',
      'SQL、Python（Pandas）、Excel、统计分析、数据可视化（Matplotlib）',
      '',
      '自我评价',
      '做事细致，有较强的学习能力和沟通能力，对数据分析工作有热情'
    ].join('\n'),
    jdText: [
      '岗位名称：数据分析师（校招）',
      '工作地点：杭州 ｜ 招聘人数：2 人',
      '',
      '岗位职责',
      '1. 负责业务数据的提取、清洗与分析，搭建并维护日常数据报表；',
      '2. 参与用户增长相关的专题分析，输出可落地的业务建议；',
      '3. 与产品、运营团队协作，设计并评估 A/B 测试；',
      '4. 使用可视化工具制作看板，支持业务复盘与决策。',
      '',
      '任职要求',
      '1. 2026 届本科及以上学历，统计学、数学、计算机等相关专业优先；',
      '2. 熟练使用 SQL，具备 Python 数据处理能力；',
      '3. 熟悉 Excel 与常用统计分析方法；',
      '4. 具备良好的数据敏感度与业务分析能力，能独立完成分析报告；',
      '5. 具备良好的沟通协作能力，责任心强。',
      '',
      '加分项',
      '1. 有 Tableau 使用经验者优先；',
      '2. 有 A/B 测试相关项目经验者优先；',
      '3. 有互联网或电商行业实习经历者优先。'
    ].join('\n')
  };

  global.RMEngine = {
    analyze: analyze,
    chat: chat,
    levelOf: levelOf,
    SAMPLES: SAMPLES,
    _internals: { parseJD: parseJD, parseResume: parseResume, buildOptimized: buildOptimized }
  };
})(window);
