/* util.js — 日期、文案与零碎工具（无依赖） */
export const APP_VERSION = '1.6.3';
export const isEnterSubmit = e => e.key === 'Enter' && !e.isComposing && e.keyCode !== 229;
export const pad2 = n => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const todayKey = () => ymd(new Date());
export const addDays = (d, n) => { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; };
export const addMonths = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth() + n, 1); return x; };
export const startOfWeek = (d = new Date()) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const shift = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - shift);
  return x;
};
export const weekDates = d => Array.from({ length: 7 }, (_, i) => ymd(addDays(startOfWeek(d), i)));
export const weekRange = d => {
  const s = startOfWeek(d), e = addDays(s, 6);
  return `${s.getMonth() + 1}.${s.getDate()} – ${e.getMonth() + 1}.${e.getDate()}`;
};
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
export const isoWeekKey = (d = new Date()) => {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const firstThu = new Date(t.getFullYear(), 0, 4);
  firstThu.setDate(firstThu.getDate() + 3 - ((firstThu.getDay() + 6) % 7));
  const week = 1 + Math.round((t - firstThu) / 604800000);
  return `${t.getFullYear()}-W${pad2(week)}`;
};
export const dayDiff = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 86400000);
export const WD = ['日', '一', '二', '三', '四', '五', '六'];
export const WD_FULL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export const humanDate = key => {
  const d = parseYmd(key);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${WD_FULL[d.getDay()]}`;
};
export const shortDate = key => { const d = parseYmd(key); return `${d.getMonth() + 1}/${d.getDate()}`; };
export const relativeDay = key => {
  const diff = dayDiff(key, todayKey());
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  return humanDate(key);
};
export const minutesOf = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
export const timeOf = m => `${pad2(Math.floor(m / 60) % 24)}:${pad2(m % 60)}`;
export const durText = m => {
  if (m >= 60) { const h = Math.floor(m / 60), r = m % 60; return r ? `${h} 小时 ${r} 分` : `${h} 小时`; }
  return `${m} 分钟`;
};
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const uid = (p = 'i') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const sum = (arr, f = x => x) => arr.reduce((a, b) => a + f(b), 0);
export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CATS = [
  { id: 'work', name: '工作', color: 'var(--c-work)', hex: '#3D6FE5' },
  { id: 'study', name: '学习', color: 'var(--c-study)', hex: '#7B61FF' },
  { id: 'sport', name: '运动', color: 'var(--c-sport)', hex: '#F0803C' },
  { id: 'health', name: '健康', color: 'var(--c-health)', hex: '#2E9E68' },
  { id: 'fun', name: '娱乐', color: 'var(--c-fun)', hex: '#E45C86' },
  { id: 'life', name: '生活', color: 'var(--c-life)', hex: '#5B7C99' }
];
export const catOf = id => CATS.find(c => c.id === id) || CATS[0];

export const PRIORITY = [
  { id: 3, name: '重要', color: 'var(--accent)' },
  { id: 2, name: '普通', color: 'var(--ink-3)' },
  { id: 1, name: '轻松', color: 'var(--ok)' }
];

export const MOODS = ['😞', '😐', '🙂', '😌', '🤩'];

export const QUOTES = [
  { t: '把今天过好，就已经比昨天的自己更靠近想去的地方。', k: '激励' },
  { t: '慢一点没关系，方向对了就一直在靠近。', k: '舒缓' },
  { t: '你不必每天都满格，能重新开始就已经很好。', k: '舒缓' },
  { t: '真正的进步往往安静，像树在长年轮。', k: '激励' },
  { t: '先做最小的那一步，行动会带来下一个答案。', k: '激励' },
  { t: '允许自己累，也允许自己停下来呼吸。', k: '舒缓' },
  { t: '今天只负责今天，明天有明天的时间。', k: '舒缓' },
  { t: '一次只做一件事，专注本身就是休息。', k: '舒缓' },
  { t: '所有看起来的顺利，都藏着提前的准备。', k: '激励' },
  { t: '情绪来了就让它坐一会儿，它总会走。', k: '舒缓' },
  { t: '与其追赶别人，不如把节奏调回自己的。', k: '舒缓' },
  { t: '重要的不是完美，而是不断地回来。', k: '激励' },
  { t: '累积的微小，会在某天变成底气。', k: '激励' },
  { t: '把注意力放回手上这一件事。', k: '舒缓' },
  { t: '你已经在路上了，这就是最难的部分。', k: '激励' },
  { t: '照顾身体不是浪费时间，是还给自己的能量。', k: '舒缓' },
  { t: '今天也要为自己留一点空白。', k: '舒缓' },
  { t: '耐心是对未来的信任。', k: '激励' },
  { t: '别人的时间线不是你的考试。', k: '舒缓' },
  { t: '做一件让你明天感谢今天的事。', k: '激励' },
  { t: '不必解释，不必证明，先把自己安顿好。', k: '舒缓' },
  { t: '把小事做完，信心就会长出来。', k: '激励' },
  { t: '休息是为了走更长的路，不是偷懒。', k: '舒缓' },
  { t: '你不需要赢过任何人，只需要忠于自己的目标。', k: '激励' },
  { t: '深呼一口气，把肩膀放下来。', k: '舒缓' },
  { t: '认真地生活，本身就是一种成就。', k: '激励' },
  { t: '今天的光可能很弱，但它确实在。', k: '舒缓' },
  { t: '把复杂的事拆成三件小事，先做第一件。', k: '激励' },
  { t: '允许进度条不是满的。', k: '舒缓' },
  { t: '坚持不是每天都用力，而是每天都回来。', k: '激励' },
  { t: '你不是效率机器，你是要好好过一生的人。', k: '舒缓' },
  { t: '时间会奖励那些一直在场的人。', k: '激励' },
  { t: '先完成，再完美。', k: '激励' },
  { t: '如果今天只做成一件事，那就选最重要的那件。', k: '激励' },
  { t: '不必把所有的难过都讲清楚，抱抱自己也可以。', k: '舒缓' },
  { t: '所谓自律，是对自己温柔而坚定的照顾。', k: '激励' },
  { t: '你今天的努力，未来的你会记得。', k: '激励' },
  { t: '心乱的时候，先把桌面收干净。', k: '舒缓' },
  { t: '成长常常是无声的，像肌肉记住了重量。', k: '激励' },
  { t: '允许今天只是普通的一天。', k: '舒缓' }
];

const CQ_KEY = 'yumi.quotes.custom';
export function customQuotes() {
  try { const v = JSON.parse(localStorage.getItem(CQ_KEY) || '[]'); return Array.isArray(v) ? v.filter(q => q && q.t) : []; } catch { return []; }
}
export function saveCustomQuotes(list) {
  try { localStorage.setItem(CQ_KEY, JSON.stringify(list.slice(0, 200))); } catch { }
}

export const quoteOfDay = (key = todayKey(), salt = 0) => {
  const pool = QUOTES.concat(customQuotes());
  const seed = [...key].reduce((a, c) => a + c.charCodeAt(0), 0) + salt * 7;
  return pool[Math.abs(seed) % pool.length];
};

/* 日程时间文案：时间点 / 时间段 */
export const evTimeText = e => (e && e.point ? String(e.start || '') : `${e.start}–${e.end}`);