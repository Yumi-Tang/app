/* review.js — 复盘（日/周/月）与统计分析 */
import {
  getState, subscribe, alive, findById, upsert, mk, habitRate, habitStreak, getCheckin,
  habitScheduledOn, areaProgress, goalProgress
} from '../core/store.js';
import { icon, toast, esc, ringSVG } from '../core/ui.js';
import {
  todayKey, ymd, parseYmd, addDays, weekDates, weekRange, monthKey, isoWeekKey,
  humanDate, relativeDay, CATS, catOf, WD, MOODS, clamp, pct, addMonths, shortDate, isEnterSubmit
} from '../core/util.js';
import { radar, donut, line, bars, autoRedraw } from '../core/charts.js';
import { speak, stopSpeak, ttsSupported } from '../core/speech.js';

let tab = 'review';     // review | stats
let dim = 'day';        // day | week | month
let anchor = todayKey();
let habitDim = 'month';  // 习惯趋势：week | month | year
let habitAnchor = todayKey();
let cleanup = null;
let unsub = null;

const rvId = (type, key) => `rv_${type}_${key}`;
const getRv = (type, key) => findById('reviews', rvId(type, key)) || { gratitude: [], notes: '', mood: 0 };
function saveRv(type, key, changes) {
  const cur = findById('reviews', rvId(type, key));
  if (cur) upsert('reviews', { ...cur, ...changes, id: rvId(type, key), type, key });
  else upsert('reviews', mk('review', { id: rvId(type, key), type, key, gratitude: [], notes: '', mood: 0, ...changes }));
}

function rangeOf(dim, anchor) {
  const d = parseYmd(anchor);
  if (dim === 'day') return { dates: [ymd(d)], key: ymd(d), label: humanDate(ymd(d)) };
  if (dim === 'week') { const ds = weekDates(d); return { dates: ds, key: isoWeekKey(d), label: `${weekRange(d)} · ${isoWeekKey(d)}` }; }
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const ds = Array.from({ length: days }, (_, i) => ymd(new Date(d.getFullYear(), d.getMonth(), i + 1)));
  return { dates: ds, key: monthKey(d), label: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月` };
}

/* ---------------- 渲染 ---------------- */
function render(root) {
  const s = getState();
  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">REFLECT</div>
      <h1>复盘</h1>
      <div class="sub">${tab === 'review' ? '把一天收个尾' : '看得见的变化'}</div>
    </div>
    ${ttsSupported() ? `<button class="icon-btn" data-speak>${icon('speaker', 18)}</button>` : ''}
  </div>
  <div class="page stack">
    <div class="seg" data-tab>
      <button data-t="review" class="${tab === 'review' ? 'on' : ''}">复盘</button>
      <button data-t="stats" class="${tab === 'stats' ? 'on' : ''}">统计</button>
    </div>
    ${tab === 'review' ? reviewBody() : statsBody()}
  </div>`;
  wire(root);
  requestAnimationFrame(() => draw(root));
}

function reviewBody() {
  const r = rangeOf(dim, anchor);
  return `
  <div class="seg" data-dim>
    <button data-d="day" class="${dim === 'day' ? 'on' : ''}">日</button>
    <button data-d="week" class="${dim === 'week' ? 'on' : ''}">周</button>
    <button data-d="month" class="${dim === 'month' ? 'on' : ''}">月</button>
  </div>
  <div class="row-between">
    <button class="icon-btn ghost" data-shift="-1">${icon('left', 18)}</button>
    <b class="small num">${r.label}</b>
    <button class="icon-btn ghost" data-shift="1">${icon('right', 18)}</button>
  </div>
  ${summaryCard(r)}
  ${dim === 'day' ? dayReview(r) : periodReview(r)}`;
}

function summaryCard(r) {
  const habits = alive('habits').filter(h => !h.archived);
  const rate = habits.length ? habits.reduce((a, h) => a + habitRate(h, r.dates), 0) / habits.length : 0;
  const tasks = alive('tasks').filter(t => r.dates.includes(t.date));
  const done = tasks.filter(t => t.done).length;
  const evs = alive('events').filter(e => r.dates.includes(e.date));
  const wks = alive('workouts').filter(w => r.dates.includes(ymd(new Date(w.at))));
  const mins = Math.round(wks.reduce((a, w) => a + w.seconds, 0) / 60);
  const goals = alive('goals').filter(g => g.status !== 'done');
  const gAvg = goals.length ? Math.round(goals.reduce((a, g) => a + goalProgress(g), 0) / goals.length) : 0;

  return `<div class="card">
    <div class="row" style="gap:16px">
      <div class="ring-wrap" style="width:74px;height:74px">
        ${ringSVG(74, 7, rate, 'var(--ok)')}
        <div class="ring-txt"><b class="num">${Math.round(rate * 100)}%</b><span>习惯</span></div>
      </div>
      <div class="tiles three grow" style="box-shadow:none">
        <div class="tile" style="box-shadow:none;background:var(--surface-2)"><div class="k">待办</div><div class="v num">${done}<small>/${tasks.length}</small></div></div>
        <div class="tile" style="box-shadow:none;background:var(--surface-2)"><div class="k">日程</div><div class="v num">${evs.length}</div></div>
        <div class="tile" style="box-shadow:none;background:var(--surface-2)"><div class="k">运动</div><div class="v num">${mins}<small>分</small></div></div>
      </div>
    </div>
    <div class="row" style="margin-top:12px;gap:8px">
      <span class="tiny dim">目标平均 ${gAvg}%</span>
      <div class="grow"><div class="bar"><i style="width:${gAvg}%"></i></div></div>
    </div>
  </div>`;
}

function dayReview(r) {
  const key = r.key;
  const rv = getRv('day', key);
  const gs = (rv.gratitude || []).filter(g => g.text);
  return `
  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>今天值得感恩的</div>
      <span class="tiny dim">${gs.length}/3</span></div>
    <div class="stack-sm">
      ${gs.length ? gs.map((g, i) => `
        <div class="grat">
          <span class="n">${i + 1}</span>
          <span class="t">${esc(g.text)}</span>
          <button class="tiny dim" data-gdel="${g.id}">删</button>
        </div>`).join('') : `<p class="small dim">写三件小事就好，越具体越有力量。</p>`}
    </div>
    <div class="row" style="margin-top:12px">
      <input class="input" data-gin placeholder="今天谢谢…" />
      <button class="btn sm primary" data-gadd>记录</button>
    </div>
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>碎碎念</div>
      <span class="tiny dim" data-save-hint>自动保存</span></div>
    <textarea class="textarea" data-notes placeholder="今天想说的话、卡住的事、突然的念头…">${esc(rv.notes || '')}</textarea>
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>今天的心情</div></div>
    <div class="mood">${MOODS.map((m, i) => `<button data-mood="${i + 1}" class="${rv.mood === i + 1 ? 'on' : ''}">${m}</button>`).join('')}</div>
  </div>`;
}

function periodReview(r) {
  const rv = getRv(dim, r.key);
  const habits = alive('habits').filter(h => !h.archived);
  const scores = habits.map(h => ({ h, rate: habitRate(h, r.dates) })).sort((a, b) => b.rate - a.rate);
  const tasks = alive('tasks').filter(t => r.dates.includes(t.date));
  const evs = alive('events').filter(e => r.dates.includes(e.date));
  const byCat = CATS.map(c => ({ ...c, n: evs.filter(e => e.cat === c.id).length })).filter(c => c.n);
  const totalEv = byCat.reduce((a, c) => a + c.n, 0) || 1;
  const goals = alive('goals').filter(g => g.status !== 'done');

  return `
  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>本期数据</div>
      <span class="tiny dim">自动汇总</span></div>
    <div class="stack-sm">
      <div class="row-between"><span class="small">习惯完成最好的</span><b class="small">${scores[0] ? esc(scores[0].h.name) + ' · ' + Math.round(scores[0].rate * 100) + '%' : '—'}</b></div>
      <div class="row-between"><span class="small">最需要照顾的</span><b class="small">${scores.length ? esc(scores[scores.length - 1].h.name) + ' · ' + Math.round(scores[scores.length - 1].rate * 100) + '%' : '—'}</b></div>
      <div class="row-between"><span class="small">待办完成</span><b class="small num">${tasks.filter(t => t.done).length}/${tasks.length}</b></div>
      <div class="row-between"><span class="small">日程总数</span><b class="small num">${evs.length}</b></div>
    </div>
    ${byCat.length ? `<div class="chips" style="margin-top:12px">
      ${byCat.map(c => `<span class="chip" style="pointer-events:none">
        <i class="cdot" style="background:${c.hex}"></i>${c.name} ${Math.round((c.n / totalEv) * 100)}%</span>`).join('')}
    </div>` : ''}
  </div>

  ${dim === 'month' ? `
  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>本月打卡分布</div></div>
    <div class="heat" data-heat style="grid-template-columns:repeat(${Math.ceil(r.dates.length / 7) + 1},1fr)"></div>
  </div>` : ''}

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>目标进展</div></div>
    <div class="stack-sm">
      ${goals.slice(0, 5).map(g => `
        <div>
          <div class="row-between"><span class="small">${esc(g.title)}</span><span class="tiny num dim">${Math.round(goalProgress(g))}%</span></div>
          <div class="bar" style="margin-top:5px"><i style="width:${goalProgress(g)}%"></i></div>
        </div>`).join('') || '<p class="small dim">还没有进行中的目标。</p>'}
    </div>
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>${dim === 'week' ? '本周复盘' : '本月复盘'}</div></div>
    <div class="stack-sm">
      <div class="field"><label>做得好的三件事</label>
        <textarea class="textarea" data-f="highlights" placeholder="具体一点：几点做了什么，为什么有效">${esc(rv.highlights || '')}</textarea></div>
      <div class="field"><label>下${dim === 'week' ? '周' : '月'}最关键的三件事</label>
        <textarea class="textarea" data-f="next" placeholder="只写三件，写多了等于没写">${esc(rv.next || '')}</textarea></div>
      <div class="field"><label>给这${dim === 'week' ? '一周' : '个月'}打个分</label>
        <div class="mood">${[1, 2, 3, 4, 5].map(i => `<button data-score="${i}" class="${rv.score === i ? 'on' : ''}" style="font-size:14px;font-weight:600">${i}</button>`).join('')}</div>
      </div>
    </div>
  </div>`;
}

/* ---------------- 统计 ---------------- */
/* ---------------- 每个习惯的完成量趋势（周 / 月 / 年） ---------------- */
const HABIT_DIMS = [
  { d: 'week', label: '周' }, { d: 'month', label: '月' }, { d: 'year', label: '年' }
];
const H_WD = ['一', '二', '三', '四', '五', '六', '日'];

/** 按维度把选定区间分桶：一周 = 每天一根柱，一月 = 每周一根柱，一年 = 每月一根柱 */
function habitBuckets() {
  const base = parseYmd(habitAnchor);
  const now = parseYmd(todayKey());
  const y = base.getFullYear(), m = base.getMonth();
  const atNow = dim => (dim === 'week' ? weekDates(base)[0] === weekDates(now)[0]
    : dim === 'month' ? y === now.getFullYear() && m === now.getMonth()
      : y === now.getFullYear());

  if (habitDim === 'week') {
    const buckets = weekDates(base).map((dk, i) => ({ label: H_WD[i], dates: [dk] }));
    return { buckets, unit: '天', label: weekRange(base), back: '本周', atNow: atNow('week') };
  }

  if (habitDim === 'month') {
    const weeks = new Map();
    for (let k = 1; ; k++) {
      const d = new Date(y, m, k);
      if (d.getMonth() !== m) break;
      const wk = weekDates(d)[0];
      if (!weeks.has(wk)) weeks.set(wk, []);
      weeks.get(wk).push(ymd(d));
    }
    const buckets = [...weeks.values()].map((dates, i) => ({ label: `${i + 1}周`, dates }));
    return { buckets, unit: '周', label: `${y} 年 ${m + 1} 月`, back: '本月', atNow: atNow('month') };
  }

  const buckets = [];
  for (let k = 0; k < 12; k++) {
    const days = new Date(y, k + 1, 0).getDate();
    buckets.push({ label: `${k + 1}月`, dates: Array.from({ length: days }, (_, i) => ymd(new Date(y, k, i + 1))) });
  }
  return { buckets, unit: '月', label: `${y} 年`, back: '今年', atNow: atNow('year') };
}

/** 每个习惯在所选区间的完成量：柱子 = 每桶打卡值之和，total = 区间总量 */
function habitStats() {
  const habits = alive('habits').filter(h => !h.archived).sort((a, b) => (a.order || 0) - (b.order || 0));
  const trend = habitBuckets();
  const today = todayKey();
  const first = new Map();
  const allTotals = new Map();
  alive('checkins').forEach(c => {
    const f = first.get(c.habitId);
    if (!f || c.date < f) first.set(c.habitId, c.date);
    allTotals.set(c.habitId, (allTotals.get(c.habitId) || 0) + (Number(c.value) || 0));
  });
  const rows = habits.map(h => {
    const from = [h.start, first.get(h.id)].filter(Boolean).sort()[0] || '';
    const t = h.target || {};
    const unit = t.unit || (t.type === 'time' ? '分钟' : '次');
    const sumOf = dates => dates.reduce((a, dk) => {
      if (!habitScheduledOn(h, dk)) return a;
      const c = getCheckin(h.id, dk);
      return a + (c ? Number(c.value) || 0 : 0);
    }, 0);
    const values = trend.buckets.map(b => {
      if (!b.dates.length) return null;
      if (b.dates[0] > today) return null;
      if (from && b.dates[b.dates.length - 1] < from) return null;
      if (!b.dates.some(dk => habitScheduledOn(h, dk))) return null;
      return sumOf(b.dates);
    });
    const dates = trend.buckets.flatMap(b => b.dates).filter(dk => dk <= today && (!from || dk >= from));
    let doneDays = 0;
    dates.forEach(dk => {
      if (!habitScheduledOn(h, dk)) return;
      if (sumOf([dk]) > 0) doneDays++;
    });
    return {
      h, values, total: sumOf(dates), allTotal: allTotals.get(h.id) || 0,
      doneDays, unit, target: t, empty: !values.some(v => v > 0)
    };
  });
  return { rows, trend };
}

const round1 = n => Math.round(n * 10) / 10;

function fmtTotal(total, unit) {
  const n = round1(total);
  if (unit === '分钟' && n >= 60) return `${round1(n / 60)} 小时`;
  return `${n} ${unit}`;
}

/** 柱子上方的完成量短标签：45分 / 1.5h / 3次（0 不标，避免一片 0） */
function fmtBar(v, unit) {
  if (!v) return '';
  if (unit === '分钟') return v >= 60 ? `${round1(v / 60)}h` : `${Math.round(v)}分`;
  return `${round1(v)}${unit}`;
}

function statsBody() {
  const s = getState();
  const habits = alive('habits').filter(h => !h.archived);
  const allCheck = alive('checkins');
  const tasks = alive('tasks');
  const workouts = alive('workouts');
  const goals = alive('goals').filter(g => g.status !== 'done');
  const daysUsed = Math.max(1, Math.round((Date.now() - (s.meta.createdAt || Date.now())) / 86400000));
  const totalMin = Math.round(workouts.reduce((a, w) => a + w.seconds, 0) / 60);
  const scores = [0, 1, 2, 3, 4, 5, 6, 7].map(i => areaProgress(i) / 100);
  const evs = alive('events');
  const byCat = CATS.map(c => ({ ...c, n: evs.filter(e => e.cat === c.id).length })).filter(c => c.n);
  const hab = habitStats();

  return `
  <div class="tiles">
    <div class="tile"><div class="k">打卡</div><div class="v num">${allCheck.length}<small>次</small></div></div>
    <div class="tile"><div class="k">完成待办</div><div class="v num">${tasks.filter(t => t.done).length}</div></div>
    <div class="tile"><div class="k">运动</div><div class="v num">${totalMin}<small>分</small></div></div>
    <div class="tile"><div class="k">使用</div><div class="v num">${daysUsed}<small>天</small></div></div>
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>九宫格雷达</div>
      <span class="tiny dim">8 个方向的进度</span></div>
    <canvas class="chart" data-radar style="height:230px"></canvas>
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>时间花在哪</div>
      <span class="tiny dim">按日程分类</span></div>
    <div class="row" style="gap:18px">
      <div style="width:120px;height:120px"><canvas class="chart" data-donut style="height:120px"></canvas></div>
      <div class="grow stack-sm">
        ${byCat.length ? byCat.map(c => `<div class="row" style="gap:7px">
          <i style="width:7px;height:7px;border-radius:2px;background:${c.hex}"></i>
          <span class="small grow">${c.name}</span>
          <span class="tiny num dim">${c.n}</span>
        </div>`).join('') : '<p class="small dim">还没有日程数据</p>'}
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>最近 8 周打卡率</div></div>
    <canvas class="chart" data-trend style="height:120px"></canvas>
  </div>

  <div class="card">
    <div class="card-head">
      <div class="card-title"><i class="dot"></i>习惯完成量</div>
      <div class="rate-tabs">
        ${HABIT_DIMS.map(x => `<button class="rtab ${habitDim === x.d ? 'on' : ''}" data-hdim="${x.d}">${x.label}</button>`).join('')}
      </div>
    </div>
    <div class="row-between" style="margin:0 0 4px">
      <button class="icon-btn ghost" data-hshift="-1">${icon('left', 18)}</button>
      <b class="small num">${hab.trend.label}</b>
      <button class="icon-btn ghost" data-hshift="1">${icon('right', 18)}</button>
    </div>
    <div class="row-between" style="margin:0 0 6px;gap:8px">
      <span class="tiny dim grow">每根柱子代表 1 ${hab.trend.unit} · 柱上是完成量</span>
      ${hab.trend.atNow ? '' : `<button class="chip" data-htoday>回到${hab.trend.back}</button>`}
    </div>
    ${hab.rows.length ? hab.rows.map(r => `
      <div class="htrend">
        <div class="row-between">
          <span class="nm">${r.h.icon ? `<i class="hicon">${esc(r.h.icon)}</i>` : ''}${esc(r.h.name)}</span>
          <span class="pc num">共 ${fmtTotal(r.total, r.unit)} · 累计 ${fmtTotal(r.allTotal, r.unit)}</span>
        </div>
        ${r.empty ? '<p class="tiny dim" style="margin:8px 0 4px">这段时间还没有记录</p>'
    : `<canvas class="chart" data-hbar="${r.h.id}" style="height:${habitDim === 'year' ? 104 : 92}px"></canvas>`}
        <div class="hstat-note" style="padding-left:0;margin:2px 0 0">打卡 ${r.doneDays} 天 · 目标 ${r.target.value || 1} ${r.unit}/${r.target.per === 'week' ? '周' : '天'}</div>
      </div>`).join('') : '<p class="small dim">还没有习惯</p>'}
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>运动时长（近 7 天）</div></div>
    <div class="trend-row" data-work>
      ${Array.from({ length: 7 }, (_, i) => {
    const dk = ymd(addDays(new Date(), i - 6));
    const mins = Math.round(workouts.filter(w => ymd(new Date(w.at)) === dk).reduce((a, w) => a + w.seconds, 0) / 60);
    return `<div class="trend-col"><i class="${mins ? 'hi' : ''}" style="height:${clamp(mins / 60) * 100}%"></i><span>${WD[parseYmd(dk).getDay()]}</span></div>`;
  }).join('')}
    </div>
  </div>

  <div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>习惯坚持榜</div></div>
    <div class="stack-sm">
      ${habits.map(h => ({ h, st: habitStreak(h.id), n: allCheck.filter(c => c.habitId === h.id).length }))
      .sort((a, b) => b.st - a.st)
      .map(({ h, st, n }) => `<div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--line-2)">
          <span class="small ellip">${esc(h.name)}</span>
          <span class="tiny dim num">连续 ${st} 天 · 共 ${n} 次</span>
        </div>`).join('') || '<p class="small dim">还没有习惯</p>'}
    </div>
  </div>`;
}

/* ---------------- 图表 ---------------- */
function draw(root) {
  if (tab === 'stats') {
    const s = getState();
    const r = root.querySelector('[data-radar]');
    if (r) radar(r, s.settings.areas, [0, 1, 2, 3, 4, 5, 6, 7].map(i => areaProgress(i) / 100));
    const d = root.querySelector('[data-donut]');
    if (d) {
      const evs = alive('events');
      const segs = CATS.map(c => ({ value: evs.filter(e => e.cat === c.id).length, color: c.hex })).filter(x => x.value);
      donut(d, segs.length ? segs : [{ value: 1, color: 'var(--line-2)' }], { thickness: 14, centerText: String(evs.length), centerSub: '日程' });
    }
    const t = root.querySelector('[data-trend]');
    if (t) {
      const habits = alive('habits').filter(h => !h.archived);
      const vals = [], labels = [];
      for (let i = 7; i >= 0; i--) {
        const ds = weekDates(addDays(new Date(), -7 * i));
        vals.push(habits.length ? habits.reduce((a, h) => a + habitRate(h, ds), 0) / habits.length : 0);
        labels.push(i === 0 ? '本周' : `${parseYmd(ds[0]).getMonth() + 1}/${parseYmd(ds[0]).getDate()}`);
      }
      line(t, vals, labels, { min: 0, max: 1 });
    }
    const hs = habitStats();
    const hlabels = hs.trend.buckets.map(b => b.label);
    hs.rows.forEach(row => {
      const cv = root.querySelector(`[data-hbar="${row.h.id}"]`);
      if (cv) bars(cv, row.values, hlabels, {
        accent: row.h.color || '#2E9E68',
        ref: null,
        valueFmt: v => fmtBar(v, row.unit)
      });
    });
  } else if (dim === 'month') {
    const h = root.querySelector('[data-heat]');
    if (h) {
      const r = rangeOf('month', anchor);
      const habits = alive('habits').filter(x => !x.archived);
      const total = habits.length || 1;
      const pad = (parseYmd(r.dates[0]).getDay() + 6) % 7;
      let html = '';
      for (let i = 0; i < pad; i++) html += '<i style="visibility:hidden"></i>';
      r.dates.forEach(dk => {
        const n = habits.filter(x => getCheckin(x.id, dk)).length;
        const lv = n === 0 ? 0 : n / total <= 0.3 ? 1 : n / total <= 0.6 ? 2 : n / total < 0.999 ? 3 : 4;
        html += `<i data-l="${lv}" title="${dk}"></i>`;
      });
      h.innerHTML = html;
    }
  }
  cleanup && cleanup();
  cleanup = autoRedraw(() => draw(root));
}

/* ---------------- 交互 ---------------- */
function wire(root) {
  root.querySelectorAll('[data-tab] button').forEach(b => b.onclick = () => { tab = b.dataset.t; render(root); });
  root.querySelectorAll('[data-dim] button').forEach(b => b.onclick = () => { dim = b.dataset.d; render(root); });
  root.querySelectorAll('[data-hdim]').forEach(b => b.onclick = () => {
    if (habitDim === b.dataset.hdim) return;
    habitDim = b.dataset.hdim;
    render(root);
  });
  root.querySelectorAll('[data-hshift]').forEach(b => b.onclick = () => {
    const n = +b.dataset.hshift;
    const d = parseYmd(habitAnchor);
    habitAnchor = habitDim === 'week' ? ymd(addDays(d, n * 7))
      : habitDim === 'month' ? ymd(new Date(d.getFullYear(), d.getMonth() + n, 1))
        : ymd(new Date(d.getFullYear() + n, 0, 1));
    render(root);
  });
  root.querySelector('[data-htoday]')?.addEventListener('click', () => {
    habitAnchor = todayKey();
    render(root);
  });
  root.querySelectorAll('[data-shift]').forEach(b => b.onclick = () => {
    const n = +b.dataset.shift;
    anchor = dim === 'day' ? ymd(addDays(parseYmd(anchor), n))
      : dim === 'week' ? ymd(addDays(parseYmd(anchor), n * 7))
        : ymd(new Date(parseYmd(anchor).getFullYear(), parseYmd(anchor).getMonth() + n, 1));
    render(root);
  });

  const r = rangeOf(dim, anchor);

  // 感恩
  root.querySelector('[data-gadd]')?.addEventListener('click', () => {
    const inp = root.querySelector('[data-gin]');
    const v = inp.value.trim();
    if (!v) return;
    const rv = getRv('day', r.key);
    const gratitude = [...(rv.gratitude || []), { id: 'g' + Date.now(), text: v }];
    saveRv('day', r.key, { gratitude });
    render(root); toast('记下了');
  });
  root.querySelector('[data-gin]')?.addEventListener('keydown', e => {
    if (isEnterSubmit(e)) { e.preventDefault(); root.querySelector('[data-gadd]').click(); }
  });
  root.querySelectorAll('[data-gdel]').forEach(b => b.onclick = () => {
    const rv = getRv('day', r.key);
    saveRv('day', r.key, { gratitude: (rv.gratitude || []).filter(g => g.id !== b.dataset.gdel) });
    render(root);
  });

  // 碎碎念自动保存
  let t = 0;
  const notes = root.querySelector('[data-notes]');
  if (notes) {
    notes.addEventListener('input', () => {
      const hint = root.querySelector('[data-save-hint]');
      if (hint) hint.textContent = '输入中…';
      clearTimeout(t);
      t = setTimeout(() => {
        saveRv('day', r.key, { notes: notes.value });
        if (hint) hint.textContent = '已保存';
      }, 600);
    });
  }

  root.querySelectorAll('[data-mood]').forEach(b => b.onclick = () => {
    saveRv('day', r.key, { mood: +b.dataset.mood }); render(root);
  });
  root.querySelectorAll('[data-score]').forEach(b => b.onclick = () => {
    saveRv(dim, r.key, { score: +b.dataset.score }); render(root);
  });

  root.querySelectorAll('[data-f]').forEach(el => {
    el.addEventListener('input', () => {
      clearTimeout(el._t);
      el._t = setTimeout(() => saveRv(dim, r.key, { [el.dataset.f]: el.value }), 600);
    });
  });

  root.querySelector('[data-speak]')?.addEventListener('click', () => {
    const habits = alive('habits').filter(h => !h.archived);
    const r2 = rangeOf(dim, anchor);
    const rate = habits.length ? Math.round(habits.reduce((a, h) => a + habitRate(h, r2.dates), 0) / habits.length * 100) : 0;
    speak(`${r2.label}，习惯完成率 ${rate}%。${rate > 70 ? '保持得不错，继续。' : '不用着急，明天再回来一次就好。'}`);
  });
}

export function mount(root) {
  render(root);
  let pending = false;
  unsub = subscribe(() => {
    if (pending) return;
    const a = document.activeElement;
    if (a && root.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!root.isConnected) return;
      render(root);
    });
  });
  return () => { unsub && unsub(); cleanup && cleanup(); stopSpeak(); };
}

export const meta = { title: '复盘', nav: 'review' };