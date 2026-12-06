/* today.js — 今日：金句 / 待办 / 时间轴 / 日·周·月 维度 */
import {
  getState, subscribe, alive, tasksOf, eventsOf, dayCompletion, areaProgress,
  annivInfo, patch, upsert, remove, mk, toggleCheckin, getCheckin, findById
} from '../core/store.js';
import {
  todayKey, ymd, parseYmd, addDays, weekDates, weekRange, humanDate, relativeDay,
  WD, WD_FULL, CATS, catOf, quoteOfDay, shortDate, monthKey, minutesOf, timeOf, clamp, pct, evTimeText
} from '../core/util.js';
import { icon, toast, openSheet, esc, ringSVG } from '../core/ui.js';
import { dayBadge } from '../core/lunar.js';
import { eventSheet, taskSheet, annivSheet, quoteSheet } from './forms.js';
import { speak, stopSpeak, ttsSupported } from '../core/speech.js';

const UI_KEY = 'yumi.ui.today';
let cursor = todayKey();
let dim = 'day';
let filters = { event: true, task: true, anniv: true };
let quoteSalt = 0;
let unsub = null;
let rafId = 0;
try { const saved = JSON.parse(localStorage.getItem(UI_KEY) || 'null'); if (saved) { dim = saved.dim || 'day'; filters = { ...filters, ...saved.filters }; } } catch { }

const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ dim, filters })); } catch { } };

const greeting = () => {
  const h = new Date().getHours();
  if (h < 5) return '夜深了';
  if (h < 9) return '早上好';
  if (h < 12) return '上午好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
};

const catDot = c => `<i style="width:6px;height:6px;border-radius:50%;background:${catOf(c).hex};display:inline-block;margin-right:4px"></i>`;

/* ---------------- 主渲染 ---------------- */
function render(root) {
  const s = getState();
  const isToday = cursor === todayKey();
  const html = `
    ${dim === 'day' ? dayTopbar(s, isToday) : rangeTopbar(isToday)}
    <div class="page stack">
      ${s.meta.demo ? demoBanner() : ''}
      <div class="seg" data-seg>
        <button data-dim="day" class="${dim === 'day' ? 'on' : ''}">日</button>
        <button data-dim="week" class="${dim === 'week' ? 'on' : ''}">周</button>
        <button data-dim="month" class="${dim === 'month' ? 'on' : ''}">月</button>
      </div>
      <div class="chips" data-filters>
        ${filterChip('task', '待办')}${filterChip('event', '日程')}${filterChip('anniv', '纪念日')}
      </div>
      ${dim === 'day' ? dayBody(s) : dim === 'week' ? weekBody(s) : monthBody(s)}
    </div>`;
  root.innerHTML = html;
  wire(root);
  if (dim === 'month' || dim === 'week') {
    requestAnimationFrame(() => {
      const wrap = root.querySelector(dim === 'week' ? '.wk-wrap' : '.cal-wrap');
      const cell = root.querySelector(dim === 'week' ? '.wk-col.today' : '.mo-cell.today');
      if (wrap && cell) wrap.scrollLeft = Math.max(0, cell.offsetLeft - wrap.clientWidth / 2 + cell.offsetWidth / 2);
    });
  }
}

const filterChip = (k, label) => `<button class="chip ${filters[k] ? 'on' : ''}" data-f="${k}">${label}</button>`;

function demoBanner() {
  return `<div class="banner"><div class="grow"><b>首次使用·示例数据</b><br/>先随便点点看，随时可以清空重来。</div>
    <button data-clear-demo>清空</button></div>`;
}

function dayTopbar(s, isToday) {
  const d = parseYmd(cursor);
  const tasks = tasksOf(cursor), evs = eventsOf(cursor);
  const dc = dayCompletion(cursor);
  const evDone = evs.filter(e => e.done).length;
  const sub = `${tasks.filter(t => !t.done).length} 件待办 · ${evs.length} 项日程${evDone ? `（完成 ${evDone}）` : ''}${dc ? ` · 打卡 ${dc.done}/${dc.total}` : ''}`;
  return `
  <div class="topbar">
    <div class="grow">
      <div class="date">${d.getFullYear()} · ${humanDate(cursor)}</div>
      <h1>${isToday ? greeting() : relativeDay(cursor)}</h1>
      <div class="sub">${sub}</div>
    </div>
    <div class="row" style="gap:8px">
      ${ttsSupported() ? `<button class="icon-btn" data-speak aria-label="朗读今日">${icon('speaker', 18)}</button>` : ''}
      <button class="icon-btn accent" data-quick aria-label="快速添加">${icon('plus', 20)}</button>
    </div>
  </div>
  <div class="row-between" style="margin:10px 0 8px">
    <button class="icon-btn ghost" data-prev>${icon('left', 18)}</button>
    <button class="btn-pill" data-pickdate>
      <b class="num">${shortDate(cursor)}</b> ${WD_FULL[parseYmd(cursor).getDay()]}${isToday ? ' · 今天' : ''}
    </button>
    <button class="icon-btn ghost" data-next>${icon('right', 18)}</button>
  </div>`;
}

function rangeTopbar(isToday) {
  const d = parseYmd(cursor);
  const label = dim === 'week' ? `${weekRange(d)}` : `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`;
  return `
  <div class="topbar">
    <div class="grow">
      <div class="date">${dim === 'week' ? 'WEEK VIEW' : 'MONTH VIEW'}</div>
      <h1>${label}</h1>
      <div class="sub">${dim === 'week' ? '本周的节奏，一眼看完' : '这个月的轻重缓急'}</div>
    </div>
    <div class="row" style="gap:8px">
      <button class="icon-btn ghost" data-prev>${icon('left', 18)}</button>
      <button class="icon-btn ghost" data-next>${icon('right', 18)}</button>
    </div>
  </div>`;
}

/* ---------------- 日 ---------------- */
function dayBody(s) {
  const q = quoteOfDay(cursor, quoteSalt);
  const tasks = tasksOf(cursor);
  const evs = eventsOf(cursor);
  const habits = alive('habits').filter(h => !h.archived);
  const dc = dayCompletion(cursor);
  const goalsAvg = Math.round([0, 1, 2, 3, 4, 5, 6, 7].reduce((a, c) => a + areaProgress(c), 0) / 8);
  const doneTasks = tasks.filter(t => t.done).length;

  return `
  <div class="quote">
    <div class="quote-tag"><span>${q.k}</span><span style="opacity:.5">·</span><span>每日金句</span></div>
    <div class="quote-text">${esc(q.t)}</div>
    <div class="quote-foot">
      <span>${parseYmd(cursor).getMonth() + 1}月${parseYmd(cursor).getDate()}日</span>
      <span class="row" style="gap:6px">
        <button class="quote-btn" data-addquote>＋ 我的</button>
        <button class="quote-btn" data-newquote>换一句 ${icon('refresh', 13)}</button>
      </span>
    </div>
  </div>

  <div class="tiles">
    <div class="tile"><div class="k">待办</div><div class="v num">${doneTasks}<small>/${tasks.length}</small></div></div>
    <div class="tile"><div class="k">打卡</div><div class="v num">${dc ? dc.done : 0}<small>/${dc ? dc.total : 0}</small></div></div>
    <div class="tile"><div class="k">日程</div><div class="v num">${evs.length}</div></div>
    <div class="tile"><div class="k">目标</div><div class="v num">${goalsAvg}<small>%</small></div></div>
  </div>

  ${filters.task ? todoCard(tasks) : ''}
  ${filters.event ? timelineCard(evs) : ''}
  ${filters.anniv ? annivCard(cursor) : ''}

  <div class="row" style="gap:10px">
    <button class="btn grow" data-goto="goals">${icon('target', 16)} 看九宫格</button>
    <button class="btn grow" data-goto="habits">${icon('habits', 16)} 去打卡</button>
  </div>`;
}

function todoCard(tasks) {
  const open = tasks.filter(t => !t.done);
  const done = tasks.filter(t => t.done);
  return `
  <div class="card">
    <div class="card-head">
      <div class="card-title"><i class="dot"></i>待办清单 <span class="dim tiny">${open.length} 件未完成</span></div>
      <button class="btn-pill" data-add-task>${icon('plus', 13)} 添加</button>
    </div>
    <div class="stack-sm" data-todo-list>
      ${tasks.length ? [...open, ...done].map(todoItem).join('') : `<div class="empty"><b>今天还没有待办</b>想到什么先扔进来</div>`}
    </div>
  </div>`;
}

function todoItem(t) {
  return `
  <div class="todo ${t.done ? 'done' : ''} ${t.important && !t.done ? 'imp' : ''}" data-task="${t.id}">
    <button class="box" data-tick="${t.id}" aria-label="完成">${icon('check', 12)}</button>
    <div class="txt" data-edit="${t.id}">${esc(t.title)}
      <div class="meta">${catDot(t.cat)}${catOf(t.cat).name}${t.important ? ' · <span style="color:var(--accent)">重要</span>' : ''}${t.note ? ' · ' + esc(t.note.slice(0, 14)) : ''}</div>
    </div>
    <button class="del" data-menu="${t.id}">${icon('more', 18)}</button>
  </div>`;
}

/* 时间轴 */
function packEvents(evs) {
  const items = evs.map(e => {
    const s = minutesOf(e.start);
    /* 时间点：不占时长，但分栏时按 25 分钟占位，避免和相邻日程叠在一起 */
    const t = e.point ? Math.max(minutesOf(e.end), s) + 25 : Math.max(minutesOf(e.end), s + 25);
    return { ...e, s, t };
  }).sort((a, b) => a.s - b.s || b.t - a.t);
  const clusters = [];
  items.forEach(it => {
    const cur = clusters[clusters.length - 1];
    if (cur && it.s < cur.end) { cur.items.push(it); cur.end = Math.max(cur.end, it.t); }
    else clusters.push({ start: it.s, end: it.t, items: [it] });
  });
  clusters.forEach(cl => {
    const cols = [];
    cl.items.forEach(it => {
      let placed = false;
      for (let i = 0; i < cols.length; i++) if (cols[i] <= it.s) { cols[i] = it.t; it.col = i; placed = true; break; }
      if (!placed) { cols.push(it.t); it.col = cols.length - 1; }
    });
    cl.items.forEach(it => { it.cols = cols.length; });
  });
  return items;
}

function timelineCard(evs) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let hStart = 7, hEnd = 23;
  evs.forEach(e => {
    hStart = Math.min(hStart, Math.floor(minutesOf(e.start) / 60));
    hEnd = Math.max(hEnd, Math.ceil(minutesOf(e.end) / 60));
  });
  if (cursor === todayKey()) { hStart = Math.min(hStart, Math.floor(nowMin / 60)); hEnd = Math.max(hEnd, Math.floor(nowMin / 60) + 1); }
  hStart = Math.max(0, hStart); hEnd = Math.min(24, Math.max(hEnd, hStart + 4));
  const PX = 62;
  const height = (hEnd - hStart) * PX;
  const items = packEvents(evs);
  const showNow = cursor === todayKey() && nowMin >= hStart * 60 && nowMin <= hEnd * 60;

  return `
  <div class="card">
    <div class="card-head">
      <div class="card-title"><i class="dot"></i>今日日程 <span class="dim tiny">${evs.length} 项${evs.some(e => e.done) ? ` · 完成 ${evs.filter(e => e.done).length}` : ''}</span></div>
      <button class="btn-pill" data-add-event>${icon('plus', 13)} 添加</button>
    </div>
    <div class="tl" style="height:${height}px">
      ${Array.from({ length: hEnd - hStart + 1 }, (_, i) => {
    const h = hStart + i;
    return `<div class="tl-hour" style="top:${i * PX}px"><span>${String(h).padStart(2, '0')}:00</span></div>`;
  }).join('')}
      ${showNow ? `<div class="tl-now" style="top:${(nowMin - hStart * 60) / 60 * PX}px"></div>` : ''}
      ${items.map(e => {
    const top = ((e.s - hStart * 60) / 60) * PX + 1;
    const hgt = e.point ? 26 : Math.max(34, ((e.t - e.s) / 60) * PX - 3);
    const w = 100 / e.cols;
    const c = catOf(e.cat);
    const col = e.important ? 'var(--accent)' : c.hex;
    return `<div class="ev ${e.point ? 'point' : ''} ${e.important ? 'imp' : ''} ${e.done ? 'done' : ''}" data-ev="${e.id}"
        style="top:${top}px;height:${hgt}px;left:${e.col * w}%;width:calc(${w}% - 4px);border-left-color:${col}">
        ${e.point ? `<span class="ev-dot" style="background:${col}"></span><b>${esc(e.title)}</b><em class="num">${e.start}</em>` : `<b>${esc(e.title)}</b><em>${e.start}–${e.end}</em>`}
        <button class="ev-tick ${e.done ? 'on' : ''}" data-ev-tick="${e.id}" aria-label="标记日程完成">${icon('check', 10)}</button>
      </div>`;
  }).join('')}
      ${!evs.length ? `<div class="empty" style="position:absolute;top:12px;left:0;right:0"><b>今天没有安排</b>留白也是一种安排</div>` : ''}
    </div>
  </div>`;
}

function annivCard(dateKey) {
  const list = alive('anniversaries').map(a => ({ a, info: annivInfo(a, dateKey) }))
    .filter(x => x.info.direction === 'countup' || x.info.days <= 60 || x.info.days === 0)
    .sort((a, b) => (b.a.pinned - a.a.pinned) || (a.info.direction === 'countdown' ? a.info.days : 999) - (b.info.direction === 'countdown' ? b.info.days : 999));
  if (!list.length) {
    return `<div class="card flat">
      <div class="card-head"><div class="card-title"><i class="dot"></i>纪念日</div>
      <button class="btn-pill" data-add-anniv>${icon('plus', 13)} 添加</button></div>
      <p class="small dim">记下重要的日子，剩下的交给它数。</p></div>`;
  }
  return `<div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>纪念日</div>
      <button class="btn-pill" data-add-anniv>${icon('plus', 13)} 添加</button></div>
    <div class="stack-sm">
      ${list.slice(0, 3).map(({ a, info }) => `
        <div class="anniv ${info.direction === 'countdown' && info.days <= 7 ? 'soon' : ''}" data-anniv="${a.id}" style="box-shadow:none;background:var(--surface-2)">
          <div class="ic" style="background:${a.color || '#E8513C'}">${icon(a.type === 'yearly' ? 'calendar' : 'heart', 17)}</div>
          <div class="bd"><b>${esc(a.title)}</b><span>${a.date.replace(/-/g, '.')}</span></div>
          <div class="dg"><b class="num">${info.days}</b><em>天</em><span>${info.label}</span></div>
        </div>`).join('')}
    </div>
  </div>`;
}

/* ---------------- 周（日历式日程表） ---------------- */
function calItems(dk) {
  const evs = filters.event ? alive('events').filter(e => e.date === dk).sort((a, b) => a.start.localeCompare(b.start)) : [];
  const tks = filters.task ? alive('tasks').filter(t => t.date === dk)
    .sort((a, b) => (b.important - a.important) || (a.done - b.done) || (a.createdAt - b.createdAt)) : [];
  return { evs, tks };
}

function weekBody(s) {
  const base = parseYmd(cursor);
  const dates = weekDates(base);
  const today = todayKey();
  let total = 0;
  return `
  <div class="card">
    <div class="row-between mb8">
      <button class="icon-btn ghost" data-prev>${icon('left', 18)}</button>
      <b class="small">${weekRange(base)}</b>
      <button class="icon-btn ghost" data-next>${icon('right', 18)}</button>
    </div>
    <div class="wk-wrap">
      <div class="wk-cal">
        ${dates.map(dk => {
    const d = parseYmd(dk);
    const { evs, tks } = calItems(dk);
    total += evs.length + tks.length;
    const isT = dk === today;
    const lb = dayBadge(d);
    return `<div class="wk-col ${isT ? 'today' : ''}">
            <button class="wk-h" data-day="${dk}" ${lb.rest ? `title="${esc(lb.restName)}${lb.rest === 'off' ? ' · 放假' : ' · 调休上班'}"` : ''}>
              <span>${WD_FULL[d.getDay()]}</span>
              <span class="wk-num"><b class="num">${d.getDate()}</b>${lb.rest ? `<i class="r-tag ${lb.rest}">${lb.rest === 'off' ? '休' : '班'}</i>` : ''}</span>
              <em class="wk-l ${lb.fest ? 'fest' : ''}">${esc(lb.text)}</em>
            </button>
            <div class="wk-items">
              ${evs.map(e => `<div class="wk-ev ${e.point ? 'point' : ''} ${e.done ? 'done' : ''}" data-ev="${e.id}" role="button" tabindex="0"
                  style="--c:${e.important ? 'var(--accent)' : catOf(e.cat).hex}">
                <span class="tt num">${e.start}</span>
                <span class="nn">${esc(e.title)}</span>
                <button class="ev-tick ${e.done ? 'on' : ''}" data-ev-tick="${e.id}" aria-label="标记日程完成">${icon('check', 10)}</button>
              </div>`).join('')}
              ${tks.map(t => `<button class="wk-task ${t.done ? 'done' : ''}" data-edit="${t.id}"><i></i><span>${esc(t.title)}</span></button>`).join('')}
              ${!evs.length && !tks.length ? '<span class="wk-none">—</span>' : ''}
            </div>
            <button class="wk-add" data-add-day="${dk}" aria-label="在这一天添加">${icon('plus', 13)}</button>
          </div>`;
  }).join('')}
      </div>
    </div>
    <div style="margin-top:10px">
      <span class="tiny dim">本周 ${total} 项 · 左右滑动看整周</span>
    </div>
  </div>
  ${filters.anniv ? weekAnniv(dates) : ''}`;
}

function weekAnniv(dates) {
  const list = alive('anniversaries').map(a => ({ a, info: annivInfo(a, dates[0]) })).filter(x => x.info.direction === 'countdown' && x.info.days <= 30);
  if (!list.length) return '';
  return `<div class="card">
    <div class="card-head"><div class="card-title"><i class="dot"></i>最近的纪念日</div></div>
    <div class="stack-sm">${list.map(({ a, info }) => `
      <div class="row-between" data-anniv="${a.id}" style="padding:6px 0">
        <span class="small"><i style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${a.color};margin-right:6px"></i>${esc(a.title)}</span>
        <span class="tiny num">${info.days === 0 ? '就是今天' : info.days + ' 天后'}</span>
      </div>`).join('')}</div></div>`;
}

/* ---------------- 月（日历式日程表） ---------------- */
function monthBody(s) {
  const base = parseYmd(cursor);
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const today = todayKey();
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(ymd(new Date(base.getFullYear(), base.getMonth(), d)));
  while (cells.length % 7) cells.push(null);

  let evCount = 0, tkCount = 0, hasRest = false;

  return `
  <div class="card">
    <div class="row-between mb8">
      <button class="icon-btn ghost" data-prev>${icon('left', 18)}</button>
      <b class="small">${base.getFullYear()} 年 ${base.getMonth() + 1} 月</b>
      <button class="icon-btn ghost" data-next>${icon('right', 18)}</button>
    </div>
    <div class="cal-wrap">
      <div class="mo-cal">
        ${['一', '二', '三', '四', '五', '六', '日'].map(w => `<div class="tiny dim" style="text-align:center;padding:3px 0">${w}</div>`).join('')}
        ${cells.map(dk => {
    if (!dk) return '<div class="mo-cell out"></div>';
    const d = parseYmd(dk);
    const { evs, tks } = calItems(dk);
    evCount += evs.length; tkCount += tks.length;
    const items = [
      ...evs.map(e => ({ time: e.start, title: e.title, c: e.important ? 'var(--accent)' : catOf(e.cat).hex, done: !!e.done })),
      ...tks.map(t => ({ time: '', title: t.title, c: t.done ? 'var(--ink-3)' : (t.important ? 'var(--accent)' : 'var(--line)'), done: t.done }))
    ];
    const lb = dayBadge(d);
    if (lb.rest) hasRest = true;
    return `<div class="mo-cell ${dk === today ? 'today' : ''}" data-day="${dk}" ${lb.rest ? `title="${esc(lb.restName)}${lb.rest === 'off' ? ' · 放假' : ' · 调休上班'}"` : ''}>
          <span class="mo-d"><b class="num">${d.getDate()}</b>${lb.rest ? `<i class="r-tag ${lb.rest}">${lb.rest === 'off' ? '休' : '班'}</i>` : ''}<em class="mo-l ${lb.fest ? 'fest' : ''}">${esc(lb.text)}</em></span>
          ${items.slice(0, 3).map(it => `<span class="mo-it ${it.done ? 'done' : ''}"><i style="background:${it.c}"></i><span>${it.time ? `<b class="num">${it.time}</b>` : ''}${esc(it.title)}</span></span>`).join('')}
          ${items.length > 3 ? `<span class="mo-more">+${items.length - 3} 项</span>` : ''}
        </div>`;
  }).join('')}
      </div>
    </div>
    <div style="margin-top:10px">
      <span class="tiny dim">本月 ${evCount} 项日程 · ${tkCount} 件待办 · 左右滑动看整月</span>
      ${hasRest ? '<span class="tiny dim" style="margin-left:8px"><i class="r-tag off">休</i> 放假 · <i class="r-tag work">班</i> 调休上班</span>' : ''}
    </div>
  </div>`;
}

/* ---------------- 事件绑定 ---------------- */
function wire(root) {
  root.querySelectorAll('[data-seg] button').forEach(b => b.onclick = () => {
    dim = b.dataset.dim; saveUI(); render(root);
  });
  root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    filters[b.dataset.f] = !filters[b.dataset.f]; saveUI(); render(root);
  });
  root.querySelector('[data-clear-demo]')?.addEventListener('click', async () => {
    const { clearDemo } = await import('../core/store.js');
    clearDemo(); toast('示例数据已清空');
  });
  root.querySelectorAll('[data-prev]').forEach(b => b.onclick = () => shift(-1));
  root.querySelectorAll('[data-next]').forEach(b => b.onclick = () => shift(1));
  root.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { cursor = b.dataset.day; dim = 'day'; saveUI(); render(root); });
  root.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { location.hash = '#/' + b.dataset.goto; });
  root.querySelector('[data-newquote]')?.addEventListener('click', () => { quoteSalt++; render(root); });
  root.querySelector('[data-addquote]')?.addEventListener('click', () => quoteSheet({ onChange: () => render(root) }));
  root.querySelectorAll('[data-add-day]').forEach(b => b.onclick = ev => { ev.stopPropagation(); quickAdd(root, b.dataset.addDay); });
  root.querySelector('[data-pickdate]')?.addEventListener('click', () => pickDate(root));

  root.querySelectorAll('[data-tick]').forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    const id = b.dataset.tick;
    const t = findById('tasks', id);
    patch('tasks', id, { done: !t.done });
  });
  root.querySelectorAll('[data-edit]').forEach(b => b.onclick = ev => { ev.stopPropagation(); taskSheet({ id: b.dataset.edit }); });
  root.querySelectorAll('[data-menu]').forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    taskMenu(b.dataset.menu, root);
  });
  root.querySelectorAll('[data-task]').forEach(row => row.addEventListener('click', e => {
    if (e.target.closest('[data-tick]') || e.target.closest('[data-menu]')) return;
    taskSheet({ id: row.dataset.task });
  }));
  root.querySelectorAll('[data-add-task]').forEach(b => b.onclick = () => taskSheet({ date: dim === 'day' ? cursor : cursor }));
  root.querySelectorAll('[data-add-event]').forEach(b => b.onclick = () => eventSheet({ date: cursor }));
  root.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => eventSheet({ id: b.dataset.ev }));
  root.querySelectorAll('[data-ev-tick]').forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    const e = findById('events', b.dataset.evTick);
    if (e) patch('events', e.id, { done: !e.done });
  });
  root.querySelectorAll('[data-anniv]').forEach(b => b.onclick = () => annivSheet({ id: b.dataset.anniv }));
  root.querySelectorAll('[data-add-anniv]').forEach(b => b.onclick = () => annivSheet({}));
  root.querySelector('[data-speak]')?.addEventListener('click', () => {
    const tasks = tasksOf(cursor), evs = eventsOf(cursor), dc = dayCompletion(cursor);
    const t = `今天是${humanDate(cursor)}。你有 ${tasks.filter(x => !x.done).length} 件待办，${evs.length} 项日程。${evs[0] ? `第一件是${evs[0].start}的${evs[0].title}。` : ''}${dc ? `习惯打卡完成了 ${dc.done} 个，共 ${dc.total} 个。` : ''}`;
    speak(t);
    toast('正在朗读…');
  });
  root.querySelector('[data-quick]')?.addEventListener('click', () => quickAdd(root));
}

function shift(n) {
  if (dim === 'day') cursor = ymd(addDays(parseYmd(cursor), n));
  else if (dim === 'week') cursor = ymd(addDays(parseYmd(cursor), n * 7));
  else cursor = ymd(new Date(parseYmd(cursor).getFullYear(), parseYmd(cursor).getMonth() + n, 1));
  render(document.getElementById('app'));
}

function pickDate(root) {
  const s = openSheet({
    title: '跳到某一天',
    body: `<div class="field"><label>选择日期</label><input class="input" type="date" value="${cursor}" data-d /></div>
           <div class="pick-row">
             <button class="pick" data-jump="0">今天</button>
             <button class="pick" data-jump="1">明天</button>
             <button class="pick" data-jump="-1">昨天</button>
           </div>`,
    foot: `<button class="btn" data-c>取消</button><button class="btn primary" data-ok>跳转</button>`
  });
  s.el.querySelector('[data-c]').onclick = () => s.close();
  s.el.querySelector('[data-ok]').onclick = () => {
    cursor = s.el.querySelector('[data-d]').value || cursor;
    s.close(); render(root);
  };
  s.el.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => {
    cursor = ymd(addDays(new Date(), +b.dataset.jump)); s.close(); render(root);
  });
}

function taskMenu(id, root) {
  const t = findById('tasks', id);
  if (!t) return;
  const s = openSheet({
    title: t.title,
    sub: `${catOf(t.cat).name} · ${relativeDay(t.date)}`,
    body: `<div class="stack-sm">
      <button class="li" data-a="edit"><div class="ic">${icon('edit', 16)}</div><div class="bd"><b>编辑</b></div></button>
      <button class="li" data-a="toev"><div class="ic">${icon('clock', 16)}</div><div class="bd"><b>安排具体时间</b><span>转为日程，进时间轴</span></div></button>
      <button class="li" data-a="imp"><div class="ic">${icon('star', 16)}</div><div class="bd"><b>${t.important ? '取消重要标记' : '标为重要'}</b></div></button>
      <button class="li" data-a="tmr"><div class="ic">${icon('right', 16)}</div><div class="bd"><b>挪到明天</b></div></button>
      <button class="li" data-a="del"><div class="ic" style="color:var(--accent)">${icon('trash', 16)}</div><div class="bd"><b style="color:var(--accent)">删除</b></div></button>
    </div>`
  });
  s.el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'edit') { s.close(); taskSheet({ id }); return; }
    if (a === 'toev') {
      s.close();
      eventSheet({ preset: { date: t.date, title: t.title, cat: t.cat, priority: t.priority, important: t.important, note: t.note || '' }, fromTaskId: id });
      return;
    }
    if (a === 'imp') patch('tasks', id, { important: !t.important, priority: t.important ? 2 : 3 });
    if (a === 'tmr') patch('tasks', id, { date: ymd(addDays(parseYmd(t.date), 1)) });
    if (a === 'del') remove('tasks', id);
    s.close();
  });
}

function quickAdd(root, day = cursor) {
  const s = openSheet({
    title: '快速添加',
    sub: `${shortDate(day)} · 待办 / 日程 / 纪念日`,
    body: `<div class="stack-sm">
      <button class="li" data-a="task"><div class="ic">${icon('list', 16)}</div><div class="bd"><b>待办</b><span>没有具体时间的事</span></div></button>
      <button class="li" data-a="event"><div class="ic">${icon('clock', 16)}</div><div class="bd"><b>日程</b><span>时间段，或只有一个时间点</span></div></button>
      <button class="li" data-a="anniv"><div class="ic">${icon('heart', 16)}</div><div class="bd"><b>纪念日</b><span>值得记一辈子的日子</span></div></button>
    </div>`
  });
  s.el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    s.close();
    const a = b.dataset.a;
    if (a === 'task') taskSheet({ date: day });
    if (a === 'event') eventSheet({ date: day });
    if (a === 'anniv') annivSheet({});
  });
}

/* ---------------- 生命周期 ---------------- */
export function mount(root, ctx = {}) {
  if (ctx.query?.date) cursor = ctx.query.date;
  if (ctx.action === 'voice') { /* 由全局语音入口处理 */ }
  render(root);
  unsub = subscribe(() => { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(() => render(root)); });
  return () => { unsub && unsub(); cancelAnimationFrame(rafId); stopSpeak(); };
}

export const meta = { title: '今日', nav: 'today' };