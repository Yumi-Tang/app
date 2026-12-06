/* intent.js — 本地中文意图解析（语音/文字 → 结构化数据）
   设计原则：规则可解释、可纠正、可累积学习。
   1) 先做"学习词表"替换（用户修正过的说法优先）
   2) 再抽取 日期 / 时间段 / 时长 / 频率
   3) 判定意图，清洗标题，推断分类与优先级
   4) 用户确认后的字段差异会写回学习表，下次同样说法直接命中 */
import { applyLearnings, learnings, alive, getState } from './store.js';
import { todayKey, addDays, ymd, parseYmd, WD } from './util.js';

const CJK = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function cnParse(s) {
  if (!s) return null;
  if (s === '十') return 10;
  if (s === '两') return 2;
  const m = s.match(/^([一二三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) return ((m[1] ? CJK[m[1]] : 1) * 10) + (m[2] ? CJK[m[2]] : 0);
  if (s.length === 1 && CJK[s] != null) return CJK[s];
  return null;
}

const FILLER = /^(嗯|那个|呃|然后|就是|麻烦|请|帮我|给我|我想|我想要|我要|我需要|记一下|记录一下|记录|添加一个|添加|新增|加个|记个|记得|要记得|别忘了|别忘|提醒我|提醒|安排一下|安排)+/;

export function normalizeText(s) {
  return String(s || '')
    .replace(/[\uff01-\uff5e]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .replace(/[，,。.！!？?、；;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function prep(s) {
  let t = s;
  t = t.replace(/半小时/g, '30分钟').replace(/一个半小时/g, '90分钟').replace(/半个小时/g, '30分钟');
  t = t.replace(/[一二三四五六七八九十两]{1,4}(?=[点分月日号次个天周小秒钟时])/g, m => {
    const n = cnParse(m);
    return n == null ? m : String(n);
  });
  t = t.replace(/(\d{2})点(\d{1,2})分?/g, '$1:$2');
  return t;
}

const mask = (str, ranges) => {
  const arr = str.split('');
  ranges.forEach(({ index, len }) => { for (let i = index; i < index + len && i < arr.length; i++) arr[i] = ' '; });
  return arr.join('');
};

/* ---------------- 日期 ---------------- */
function findDate(work, baseKey) {
  const base = parseYmd(baseKey);
  const rules = [
    { re: /(\d{4})年(\d{1,2})月(\d{1,2})[日号]?/, fn: m => new Date(+m[1], +m[2] - 1, +m[3]) },
    { re: /(\d{1,2})月(\d{1,2})[日号]?/, fn: m => { const d = new Date(base.getFullYear(), +m[1] - 1, +m[2]); return d; } },
    { re: /(大后天|后天|明天|今天|今晚|今早|昨天|前天)/, fn: m => addDays(base, ({ 大后天: 3, 后天: 2, 明天: 1, 今天: 0, 今晚: 0, 今早: 0, 昨天: -1, 前天: -2 })[m[1]]) },
    { re: /(下下|下|这|本)?(?:周|星期|礼拜)([一二三四五六日天1-7])/, fn: m => weekDay(base, m[1] || '', m[2]) },
    { re: /(\d{1,2})[号日]/, fn: m => new Date(base.getFullYear(), base.getMonth(), +m[1]) }
  ];
  for (const r of rules) {
    const m = work.match(r.re);
    if (!m) continue;
    const d = r.fn(m);
    if (!d || isNaN(d)) continue;
    return { date: ymd(d), index: m.index, len: m[0].length, text: m[0], evening: /今晚|晚上|傍晚/.test(m[0]) };
  }
  return null;
}

function weekDay(base, prefix, dayCh) {
  const map = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 };
  const target = map[dayCh] || 1;
  const cur = ((base.getDay() + 6) % 7) + 1; // 周一=1
  let delta = target - cur;
  if (prefix === '下') delta += 7;
  else if (prefix === '下下') delta += 14;
  else if (prefix === '' && delta < 0) delta += 7;
  return addDays(base, delta);
}

/* ---------------- 时间 ---------------- */
const PM = { 下午: 12, 傍晚: 12, 晚上: 12, 夜里: 12, 深夜: 12, 中午: 12, 晚: 12 };

function applyPeriod(h, period, prevPeriod) {
  const p = period || prevPeriod;
  if (h == null) return null;
  if (period === '凌晨') return h === 12 ? 0 : h;
  if (period === '中午') return h === 12 ? 12 : (h < 12 ? h + 12 : h);
  if (PM[period]) return h < 12 ? h + 12 : h;
  if (!period && prevPeriod) {
    if (prevPeriod === '凌晨' && h === 12) return 0;
    return PM[prevPeriod] && h < 12 ? h + 12 : h;
  }
  return h;
}

function findTimes(work) {
  const found = [];
  let m;
  const colon = /(\d{1,2}):(\d{2})/g;
  while ((m = colon.exec(work))) {
    const h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) continue;
    found.push({ index: m.index, len: m[0].length, h, mi, period: '', text: m[0] });
  }
  const dian = /(凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|深夜)?(\d{1,2})点(半|\d{1,2}分?)?/g;
  while ((m = dian.exec(work))) {
    if (found.some(f => m.index < f.index + f.len && f.index < m.index + m[0].length)) continue;
    const h = +m[2];
    if (h > 24) continue;
    const mi = m[3] === '半' ? 30 : (m[3] ? parseInt(m[3]) : 0);
    found.push({ index: m.index, len: m[0].length, h: h === 24 ? 0 : h, mi, period: m[1] || '', text: m[0] });
  }
  found.sort((a, b) => a.index - b.index);

  // 时间段：两个时间点之间只隔着连接词
  let range = null;
  for (let i = 0; i < found.length - 1; i++) {
    const a = found[i], b = found[i + 1];
    const gap = work.slice(a.index + a.len, b.index);
    if (/^\s*(到|至|-|~|—|–|－|和|、)?\s*$/.test(gap)) {
      range = { a, b, i, j: i + 1 };
      break;
    }
  }
  if (range) {
    let p = range.a.period;
    // "下午3点到5点"：第二个时间继承上下午
    const s1 = applyPeriod(range.a.h, range.a.period, '');
    let e1 = applyPeriod(range.b.h, range.b.period, p);
    if (e1 <= s1 && !range.b.period) e1 += 12;
    const gapStart = range.a.index + range.a.len;
    const gapLen = range.b.index - gapStart;
    return {
      start: s1, end: Math.min(24 * 60, e1 * 60 + range.b.mi),
      startMin: s1 * 60 + range.a.mi,
      masks: [range.a, range.b, { index: gapStart, len: Math.max(0, gapLen) }], single: false
    };
  }
  if (found.length) {
    const f = found[0];
    const s = applyPeriod(f.h, f.period, '');
    return { start: s, end: null, startMin: s * 60 + f.mi, masks: [f], single: true };
  }
  return null;
}

/* ---------------- 时长 ---------------- */
function findDuration(work) {
  const m = work.match(/(\d{1,3})\s*(分钟|分|小时|钟头|秒)/);
  if (!m) return null;
  const n = +m[1];
  const unit = m[2];
  const sec = /小时|钟头/.test(unit) ? n * 3600 : /秒/.test(unit) ? n : n * 60;
  return { seconds: sec, index: m.index, len: m[0].length, text: m[0] };
}

/* ---------------- 频率 ---------------- */
function findRecur(work) {
  const everyN = work.match(/每隔([一二三四五六七1-7两])\s*天/);
  const daily = /(每天|每日|天天|每一天|每日一)/.test(work);
  const monthly = /(每月|每个月)/.test(work);
  const weekly = /(每周|每个星期|每星期|一星期|一周)/.test(work);
  let times = null;
  const tm = work.match(/(?:每周|每天|每日)?\s*(\d{1,2})\s*次/);
  if (tm) times = +tm[1];
  if (everyN) {
    const n = cnParse(everyN[1]) || 1;
    times = Math.max(1, Math.round(7 / (n + 1))); // 每隔一天 = 每两天
  }
  let days = [];
  const dm = work.match(/(?:每周|每星期|每个星期)([一二三四五六日天和、,，1-7]{1,9})/);
  if (dm) {
    const map = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
    days = [...dm[1]].map(c => map[c] || (/[1-7]/.test(c) ? +c : 0)).filter(Boolean);
  }
  if (!daily && !weekly && !monthly && !times && !days.length && !everyN) return null;
  return { daily, weekly, monthly, times, days, text: (dm && dm[0]) || (everyN && everyN[0]) || (tm && tm[0]) || '' };
}

/* ---------------- 分类 / 优先级 ---------------- */
const CAT_WORDS = [
  ['work', '开会 会议 周会 晨会 客户 汇报 方案 项目 需求 评审 面试 加班 邮件 出差 对接 上线 提案 复盘会 工作 述职 okr 预算 招聘 面试 谈判 合同 汇报会 对接人 甲方 老板'],
  ['study', '学习 看书 读书 背单词 复习 课程 上课 考试 论文 笔记 英语 刷题 培训 讲座 练习 网课 教材 写作'],
  ['sport', '跑步 健身 运动 瑜伽 游泳 骑行 打球 撸铁 拉伸 爬山 深蹲 平板支撑 跳绳 徒步 力量 有氧 训练 私教'],
  ['health', '体检 医院 吃药 睡觉 早睡 午休 喝水 洗澡 看医生 牙医 按摩 复查 门诊 挂号 手术 打针 睡觉前 刷牙 体重'],
  ['fun', '电影 游戏 朋友 聚会 唱歌 旅行 追剧 音乐 展览 逛街 咖啡厅 露营 演出 生日会 玩 约饭 桌游 剧本杀'],
  ['life', '买菜 做饭 打扫 洗衣服 缴费 快递 理发 超市 牛奶 咖啡豆 家务 收拾 修 缴费 水电 房租 宠物 遛狗 停车 加油 寄']
];

const PRIOR_HIGH = /(重要|必须|一定|关键|赶紧|马上|别忘|不能忘|deadline|截止)/i;
const PRIOR_LOW = /(有空|顺便|随意|轻松|可以的话|不急)/;

function guessCat(text, fallback) {
  // 1) 学习到的分类词优先
  for (const l of learnings('cat')) {
    if (l.from && text.includes(l.from)) return l.to;
  }
  let best = null, bestLen = 0;
  CAT_WORDS.forEach(([cat, words]) => {
    words.split(' ').forEach(w => {
      if (w && text.includes(w) && w.length > bestLen) { best = cat; bestLen = w.length; }
    });
  });
  return best || fallback;
}

function usageFallbackCat() {
  const s = getState();
  const recent = [...alive('tasks', s), ...alive('events', s)]
    .filter(x => x.createdAt > Date.now() - 45 * 86400000);
  const counts = {};
  recent.forEach(x => { counts[x.cat] = (counts[x.cat] || 0) + 1; });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : 'life';
}

function usageDefaultStart() {
  const s = getState();
  const evs = alive('events', s).slice(-40);
  if (!evs.length) return 9 * 60;
  const buckets = {};
  evs.forEach(e => { const h = parseInt(e.start) || 9; buckets[h] = (buckets[h] || 0) + 1; });
  const top = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0];
  return top ? (+top[0]) * 60 : 9 * 60;
}

/* 用户习惯把分类/优先级当标签写在句尾，标题里要剥掉 */
const TAG_WORDS = new Set(['工作', '学习', '运动', '健康', '娱乐', '生活', '重要', '普通', '轻松', '紧急', '待办', '日程', '任务', '打卡', '习惯', '提醒', '标签', '每次', '一次', '每天', '每周', '每月', '每天都要']);
function stripTags(text) {
  return String(text).split(/\s+/).filter(p => p && !TAG_WORDS.has(p)).join(' ').trim();
}

/* ---------------- 主入口 ---------------- */
export function parse(raw, ctx = {}) {
  const baseKey = ctx.baseDate || todayKey();
  const original = String(raw || '').trim();
  if (!original) return { intent: 'empty', confidence: 0, steps: ['没有识别到内容'] };

  const clean = normalizeText(original);
  const learned = applyLearnings(clean);   // 纠错词表
  let work = prep(learned.replace(FILLER, '').trim());
  const steps = [];
  const ranges = [];

  // 先把明确的"日期词"抽出来
  const date = findDate(work, baseKey);
  if (date) { ranges.push({ index: date.index, len: date.len }); steps.push(`日期 · ${date.text}`); }

  const times = findTimes(work);
  const dur = findDuration(work);
  if (times) {
    times.masks.forEach(mk => ranges.push({ index: mk.index, len: mk.len }));
    steps.push(`时间 · ${String(Math.floor(times.startMin / 60)).padStart(2, '0')}:${String(times.startMin % 60).padStart(2, '0')}${times.end != null ? '–' + String(Math.floor(times.end / 60)).padStart(2, '0') + ':' + String(times.end % 60).padStart(2, '0') : ''}`);
  }
  if (dur) { ranges.push({ index: dur.index, len: dur.len }); steps.push(`时长 · ${Math.round(dur.seconds / 60)} 分钟`); }

  const recur = findRecur(work);
  if (recur) {
    const words = [recur.text, /每天|每日|天天|每一天/.exec(work)?.[0], /每月|每个月/.exec(work)?.[0], /每周|每星期|每个星期/.exec(work)?.[0]].filter(Boolean);
    words.forEach(w => { const i = work.indexOf(w); if (i >= 0) ranges.push({ index: i, len: w.length }); });
    steps.push(`频率 · ${recur.daily ? '每天' : recur.days.length ? '每周 ' + recur.days.join('/') : recur.monthly ? '每月' : '每周 ' + (recur.times || 1) + ' 次'}`);
  }

  const bare = mask(work, ranges).replace(/\s+/g, ' ').trim();

  // ---- 意图判定 ----
  const hasTimerWord = /(倒计时|计时器|计时|开始计|帮我计)/.test(work);
  const sportWord = /(平板支撑|俯卧撑|深蹲|跑步|冥想|拉伸|跳绳|开合跳|plank)/i.test(work);
  const hasAnniv = /(纪念日|生日|周年|在一起|倒数日|忌日|结婚纪念|相爱)/.test(work);
  const hasHabitWord = /(打卡|习惯)/.test(work);
  const habitVerb = /(喝水|喝|读|看书|跑步|跑|练|背|写|冥想|运动|早睡|早起|拉伸|深蹲|俯卧撑|跳绳|瑜伽|散步|记账|日记)/.test(work);
  const gratitude = /^(感恩|感谢|谢谢)/.test(bare) || /(感恩的事|值得感恩|很感恩)/.test(clean);
  const note = /(碎碎念|心情|想法|随笔|记录一下今天)/.test(work);

  let intent;
  if (hasTimerWord) intent = 'timer';
  else if (hasAnniv) intent = 'anniv';
  else if (hasHabitWord || (recur && habitVerb)) intent = 'habit';
  else if (sportWord && dur) intent = 'timer';
  else if (gratitude) intent = 'gratitude';
  else if (note) intent = 'note';
  else if (times) intent = 'event';
  else intent = 'task';

  let title = bare
    .replace(/^(的|要|去|在|把|给)/, '')
    .replace(/(进行|一下|吧|啊|呀|呢|了)$/g, '')
    .trim();
  title = stripTags(title);
  if (!title) title = stripTags(clean) || clean;

  const cat = guessCat(clean + ' ' + title, usageFallbackCat());
  const priority = PRIOR_HIGH.test(clean) ? 3 : PRIOR_LOW.test(clean) ? 1 : 2;
  const important = priority === 3;

  const payload = { title, cat, priority, important, raw: original, date: date?.date || baseKey, learnDate: !!date };

  if (intent === 'event') {
    const startMin = times ? times.startMin : usageDefaultStart();
    const endMin = times
      ? (times.end != null ? times.end : startMin + (dur ? Math.round(dur.seconds / 60) : 60))
      : startMin + (dur ? Math.round(dur.seconds / 60) : 60);
    payload.start = `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`;
    payload.end = `${String(Math.floor(Math.min(endMin, 1439) / 60)).padStart(2, '0')}:${String(Math.min(endMin, 1439) % 60).padStart(2, '0')}`;
    payload.timeInferred = !times;
  }

  if (intent === 'habit') {
    payload.name = title.replace(/(打卡|习惯)$/g, '').trim() || title;
    const perMin = dur ? Math.max(1, Math.round(dur.seconds / 60)) : 0;
    if (perMin) {
      const times = recur?.times || recur?.days?.length || 1;
      payload.target = {
        type: 'time',
        value: recur?.daily ? perMin : perMin * times,
        per: recur?.daily ? 'day' : 'week'
      };
    } else {
      payload.target = { type: 'count', value: recur?.times || (recur?.days?.length || 7), per: 'week' };
    }
    payload.days = recur?.days?.length ? recur.days : (recur?.daily ? [1, 2, 3, 4, 5, 6, 7] : []);
    // 名称模糊匹配已有习惯
    const hit = alive('habits').find(h => !h.archived && (h.name.includes(payload.name) || payload.name.includes(h.name.replace(/\s.*$/, ''))));
    if (hit) { payload.existingId = hit.id; payload.name = hit.name; steps.push(`匹配已有习惯 · ${hit.name}`); }
  }

  if (intent === 'anniv') {
    payload.aType = /(生日)/.test(clean) ? 'yearly' : /(在一起|相爱|结婚|周年)/.test(clean) ? 'countup' : 'countdown';
    payload.title = title || clean;
    payload.date2 = date?.date || baseKey;
  }

  if (intent === 'timer') {
    payload.seconds = dur ? dur.seconds : 60;
    payload.type = sportWord ? (clean.match(/(平板支撑|俯卧撑|深蹲|跑步|冥想|拉伸|跳绳|开合跳)/) || ['运动'])[0] : '运动';
    payload.title = payload.type;
    steps.push(`倒计时 · ${Math.round(payload.seconds / 60)} 分钟`);
  }

  if (intent === 'gratitude') {
    payload.text = clean.replace(/^(感恩|感谢|谢谢)[：: ]?/, '').replace(/^今天/, '').trim() || clean;
  }
  if (intent === 'note') {
    payload.text = clean.replace(/^(碎碎念|记录一下)[：: ]?/, '').trim() || clean;
  }

  if (intent === 'task' || intent === 'event') payload.title = title.replace(/(待办|日程)$/g, '').trim() || clean;

  steps.unshift(`意图 · ${LABEL[intent] || intent}`);
  steps.push(`分类 · ${(CAT_NAME[cat] || cat)}`);
  if (important) steps.push('优先级 · 重要');

  return {
    intent,
    payload,
    steps,
    title,
    cat,
    priority,
    confidence: scoreConfidence(intent, !!times, !!date, !!dur),
    bare
  };
}

const LABEL = { event: '日程', task: '待办', habit: '习惯', anniv: '纪念日', timer: '倒计时', gratitude: '感恩', note: '碎碎念', empty: '空' };
const CAT_NAME = { work: '工作', study: '学习', sport: '运动', health: '健康', fun: '娱乐', life: '生活' };
export const intentLabel = i => LABEL[i] || i;

function scoreConfidence(intent, hasTime, hasDate, hasDur) {
  let s = 0.55;
  if (hasDate) s += 0.15;
  if (hasTime) s += 0.18;
  if (hasDur) s += 0.06;
  if (intent === 'event' && !hasTime) s -= 0.12;
  if (intent === 'task') s += 0.05;
  return Math.min(0.98, Math.max(0.4, s));
}

/** 用户修正后写入学习：只学"可复用"的映射，避免污染 */
export function learnFromCorrection(parsed, edited) {
  if (!parsed || !edited) return;
  const p = parsed.payload || {};
  // 分类纠正 → 记住原句里的特征词
  if (p.cat && edited.cat && p.cat !== edited.cat) {
    const key = pickKeyWord(parsed.bare || '') || parsed.title;
    if (key) learnC('cat', key, edited.cat);
  }
  // 标题被整体改写 → 记住整句（短句才学）
  const rawTitle = (parsed.title || '').trim();
  const newTitle = (edited.title || '').trim();
  if (rawTitle && newTitle && rawTitle !== newTitle && rawTitle.length <= 10) {
    learnC('phrase', rawTitle, newTitle);
  }
  // 习惯名纠正
  if (parsed.intent === 'habit' && p.name && edited.name && p.name !== edited.name) {
    learnC('habit', p.name, edited.name);
  }
}

let learnFn = null;
export function injectLearn(fn) { learnFn = fn; }
function learnC(kind, from, to) { if (learnFn) learnFn(kind, from, to); }

function pickKeyWord(text) {
  const words = CAT_WORDS.flatMap(([, w]) => w.split(' ')).filter(w => w && text.includes(w));
  if (!words.length) return '';
  return words.sort((a, b) => b.length - a.length)[0];
}

/** 给 UI 的例句 */
export const EXAMPLES = [
  '明天下午3点到4点项目评审 工作 重要',
  '每天早上喝一杯水 打卡',
  '每周跑步3次，每次30分钟',
  '记得买牛奶和咖啡豆',
  '5分钟后提醒我做平板支撑',
  '今天感恩妈妈做的饭',
  '和她的纪念日 5月20号'
];