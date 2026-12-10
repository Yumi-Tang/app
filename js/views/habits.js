/* habits.js — 习惯打卡：周矩阵 + 目标设置 + 统计 */
import {
  subscribe, alive, getCheckin, upsert, remove, patch, patchSettings,
  habitTargetText, habitShortTarget, habitRate, habitStreak, setCheckinValue, habitScheduledOn, habitDoneOn, habitInRange
} from '../core/store.js';
import { icon, toast, esc } from '../core/ui.js';
import { habitSheet } from './forms.js';
import { todayKey, ymd, parseYmd, addDays, weekDates, weekRange, WD } from '../core/util.js';
import { line, autoRedraw } from '../core/charts.js';

let anchor = todayKey();
let rateDim = 'week';
let unsub = null;
let cleanupChart = null;
let lastClear = { key: '', at: 0 };

function render(root) {
  const all = alive('habits').sort((a, b) => (a.order || 0) - (b.order || 0));
  const anchorDates = weekDates(parseYmd(anchor));
  const wkFrom = anchorDates[0], wkTo = anchorDates[6];
  // 只显示和这一周有交集的习惯：开始日期之前、结束日期之后都不出现
  const habits = all.filter(h => (!h.start || h.start <= wkTo) && (!h.end || h.end >= wkFrom));
  const dates = anchorDates;
  const today = todayKey();
  const wkRate = habits.length ? habits.reduce((a, h) => a + habitRate(h, dates), 0) / habits.length : 0;
  const dayList = habits.filter(h => h.target?.per !== 'week' && habitScheduledOn(h, today));
  const doneToday = dayList.filter(h => habitDoneOn(h, today)).length;

  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">HABITS</div>
      <h1>习惯打卡</h1>
      <div class="sub">本周完成 ${Math.round(wkRate * 100)}% · 今天 ${doneToday}/${dayList.length}</div>
    </div>
    <button class="icon-btn accent" data-add>${icon('plus', 20)}</button>
  </div>

  <div class="page stack">
    <div class="row-between">
      <button class="icon-btn ghost" data-shift="-1">${icon('left', 18)}</button>
      <button class="btn-pill" data-weeknow>${weekRange(parseYmd(anchor))}${dates.includes(today) ? ' · 本周' : ''}</button>
      <button class="icon-btn ghost" data-shift="1">${icon('right', 18)}</button>
    </div>

    ${habits.length ? `
    <div class="hgrid ${habits.length > 8 ? 'compact' : ''}">
      <div class="hgrid-row hgrid-head">
        <div class="hname-h">习惯</div>
        ${dates.map(dk => {
    const d = parseYmd(dk);
    return `<div class="hcell-h ${dk === today ? 'today' : ''}">${WD[d.getDay()]}<b class="num">${d.getDate()}</b></div>`;
  }).join('')}
      </div>
      ${habits.map(h => `
        <div class="hgrid-row hrow" data-hid="${h.id}">
          <button class="hname" data-edit="${h.id}">
            <b>${h.icon ? `<i class="hicon">${esc(h.icon)}</i>` : ''}${esc(h.name)}</b>
            <em>${habitShortTarget(h)}${habitStreak(h.id) ? ` · 连${habitStreak(h.id)}天` : ''}</em>
          </button>
          ${dates.map(dk => {
    if (!habitInRange(h, dk)) return '<span class="hcell void"></span>';
    const c = getCheckin(h.id, dk);
    const scheduled = habitScheduledOn(h, dk);
    const done = habitDoneOn(h, dk);
    const future = dk > today;
    const val = c ? Number(c.value) || 0 : 0;
    const need = h.target?.per === 'week' ? 1 : (h.target?.value || 1);
    const over = !!c && val > need;
    return `<button class="hcell ${done ? 'on' : ''} ${c && !done ? 'on part' : ''} ${over ? 'over' : ''} ${dk === today ? 'today' : ''} ${future ? 'future' : ''} ${scheduled ? '' : 'off'}"
        style="--hc:${h.color || '#2E9E68'}"
        data-tick="${h.id}" data-date="${dk}" aria-label="${h.name} ${dk}">
        ${c ? (val > 1 ? `<span style="font-size:9.5px">${val}</span>` : icon('check', 13)) : ''}
      </button>`;
  }).join('')}
        </div>`).join('')}
    </div>
    <div class="tiny dim" style="align-self:center">长按习惯名可上下拖动排序</div>` : `
    <div class="empty"><b>还没有习惯</b>从"每天喝水"这种小事开始</div>`}

    <div class="card">
      <div class="card-head">
        <div class="card-title"><i class="dot"></i>完成率</div>
        <div class="rate-tabs">
          <button class="rtab ${rateDim === 'week' ? 'on' : ''}" data-dim="week">周</button>
          <button class="rtab ${rateDim === 'month' ? 'on' : ''}" data-dim="month">月</button>
          <button class="rtab ${rateDim === 'year' ? 'on' : ''}" data-dim="year">年</button>
        </div>
      </div>
      ${rateDim === 'week' ? `${habits.length ? habits.map(h => {
    const r = habitRate(h, dates);
    return `<div class="hstat" data-edit="${h.id}">
        <span class="nm">${esc(h.name)}</span>
        <div class="bar ${r >= 0.999 ? 'ok' : ''}"><i style="width:${Math.round(Math.min(1, r) * 100)}%"></i></div>
        <span class="pc num">${Math.round(r * 100)}%</span>
      </div>`;
  }).join('') : '<p class="small dim">添加习惯后这里会出现完成率。</p>'}`
      : `
      <p class="tiny dim" style="margin:-2px 0 4px">${rateDim === 'month' ? '最近 6 周，一周一个点' : '最近 12 个月，一月一个点'}，有记录之后才画，每个习惯一条线。</p>
      ${all.length ? all.map(h => {
    const s = rateSeries(h);
    const avg = seriesAvg(s);
    return `<div class="htrend" data-edit="${h.id}">
        <div class="row-between">
          <span class="nm">${h.icon ? `<i class="hicon">${esc(h.icon)}</i>` : ''}${esc(h.name)}</span>
          <span class="pc num">平均 ${Math.round(avg * 100)}%</span>
        </div>
        <canvas class="chart" data-cv="${h.id}" style="height:58px"></canvas>
      </div>`;
  }).join('') : '<p class="small dim">添加习惯后这里会出现完成率。</p>'}`}
    </div>

    <div class="card flat">
      <div class="row-between">
        <div><div class="card-title" style="margin:0"><i class="dot"></i>小技巧</div>
        <p class="tiny dim" style="margin-top:6px">点格子就记一次（时长型按「每次时长」累加，超过目标也会继续加；长按格子清零）。<br/>设目标、执行日、结束日期、提醒：点左侧习惯名，长按名字可排序。</p></div>
      </div>
    </div>
  </div>`;

  wire(root);
  requestAnimationFrame(() => drawRate(root));
}

/* ===== 月 / 年维度的数据切分 ===== */
const nowDate = () => parseYmd(todayKey());

/** 当前维度下的时间段切分：[{label, dates[]}] */
function rateBuckets() {
  const t = todayKey();
  const out = [];
  if (rateDim === 'month') {
    // 最近 6 周（含本周），一周一个点
    const thisMon = parseYmd(weekDates(nowDate())[0]);
    for (let i = 5; i >= 0; i--) {
      const days = weekDates(addDays(thisMon, -7 * i));
      out.push({ label: `${parseYmd(days[0]).getMonth() + 1}/${parseYmd(days[0]).getDate()}`, dates: days.filter(d => d <= t) });
    }
    return trimBeforeFirstRecord(out);
  }
  // 最近 12 个月（含本月），一月一个点
  const base = nowDate();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const dayCount = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const dates = [];
    for (let k = 1; k <= dayCount; k++) {
      const key = ymd(new Date(d.getFullYear(), d.getMonth(), k));
      if (key <= t) dates.push(key);
    }
    out.push({ label: `${d.getMonth() + 1}月`, dates });
  }
  return trimBeforeFirstRecord(out);
}

/** 去掉「还没有任何打卡记录」的空档，避免开头一串假的 0% */
function trimBeforeFirstRecord(buckets) {
  const cs = alive('checkins');
  if (!cs.length) return buckets;
  const first = cs.map(c => c.date).sort()[0];
  while (buckets.length > 2 && buckets[0].dates.length && buckets[0].dates[buckets[0].dates.length - 1] < first) buckets.shift();
  return buckets;
}

/** 一个习惯在若干日期上的完成率；每周型由 habitRate 按「周数 × 每周目标」折算，可超额 */
function rateSeries(h) {
  const buckets = rateBuckets();
  return { labels: buckets.map(b => b.label), values: buckets.map(b => habitRate(h, b.dates)) };
}

const seriesAvg = s => (s.values.length ? s.values.reduce((a, b) => a + b, 0) / s.values.length : 0);

function drawRate(root) {
  if (rateDim === 'week') { cleanupChart && cleanupChart(); cleanupChart = null; return; }
  alive('habits').forEach(h => {
    const cv = root.querySelector(`[data-cv="${h.id}"]`);
    if (!cv) return;
    const s = rateSeries(h);
    // 年维度 12 个点太密，隔一个标一次
    const labels = s.labels.map((lb, i) => (s.labels.length > 8 && i % 2 && i !== s.labels.length - 1 ? '' : lb));
    line(cv, s.values, labels, { min: 0, max: 1, accent: h.color || '#2E9E68' });
  });
  cleanupChart && cleanupChart();
  cleanupChart = autoRedraw(() => drawRate(root));
}

function wire(root) {
  root.querySelectorAll('[data-shift]').forEach(b => b.onclick = () => {
    anchor = ymd(addDays(parseYmd(anchor), 7 * (+b.dataset.shift)));
    render(root);
  });
  root.querySelector('[data-weeknow]')?.addEventListener('click', () => { anchor = todayKey(); render(root); });
  root.querySelector('[data-add]')?.addEventListener('click', () => habitSheet({}));
  root.querySelectorAll('[data-dim]').forEach(b => b.onclick = () => {
    if (rateDim === b.dataset.dim) return;
    rateDim = b.dataset.dim; render(root);
  });
  let suppressClick = false;
  const blockNextClick = () => {
    const stop = ev => { ev.preventDefault(); ev.stopPropagation(); window.removeEventListener('click', stop, true); };
    window.addEventListener('click', stop, true);
    setTimeout(() => window.removeEventListener('click', stop, true), 400);
  };
  root.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    if (suppressClick) { suppressClick = false; return; }
    habitSheet({ id: b.dataset.edit });
  });

  /* 长按习惯名 → 上下拖动排序，松手后写回 order */
  const grid = root.querySelector('.hgrid');
  if (grid) {
    let pressTimer = null, dragRow = null, startY = 0, active = false, moved = false;
    const rowsOf = () => [...grid.querySelectorAll('.hrow')];
    const endDrag = commit => {
      clearTimeout(pressTimer);
      document.body.classList.remove('reordering');
      if (!dragRow) { active = false; return; }
      const row = dragRow;
      row.classList.remove('dragging');
      dragRow = null; active = false;
      if (commit) {
        const ids = rowsOf().map(r => r.dataset.hid).filter(Boolean);
        ids.forEach((hid, i) => {
          const h = alive('habits').find(x => x.id === hid);
          if (h && h.order !== i) patch('habits', hid, { order: i });
        });
        toast('顺序已保存');
      }
    };
    rowsOf().forEach(row => {
      const handle = row.querySelector('.hname');
      if (!handle) return;
      handle.addEventListener('pointerdown', e => {
        if (e.button && e.button !== 0) return;
        startY = e.clientY;
        moved = false;
        clearTimeout(pressTimer);
        pressTimer = setTimeout(() => {
          active = true; dragRow = row;
          row.classList.add('dragging');
          document.body.classList.add('reordering');
          try { handle.setPointerCapture(e.pointerId); } catch { }
          navigator.vibrate && navigator.vibrate(8);
        }, 300);
      });
      handle.addEventListener('pointermove', e => {
        if (!active) {
          if (Math.abs(e.clientY - startY) > 8) clearTimeout(pressTimer);
          return;
        }
        e.preventDefault();
        const y = e.clientY;
        const others = rowsOf().filter(r => r !== dragRow);
        const idxBefore = rowsOf().indexOf(dragRow);
        let before = null;
        for (const r of others) {
          const rect = r.getBoundingClientRect();
          if (y < rect.top + rect.height / 2) { before = r; break; }
        }
        if (before) grid.insertBefore(dragRow, before);
        else grid.insertBefore(dragRow, others[others.length - 1].nextSibling);
        if (rowsOf().indexOf(dragRow) !== idxBefore) moved = true;
      });
      const finish = () => {
        clearTimeout(pressTimer);
        if (!active) return;
        if (moved) { suppressClick = true; blockNextClick(); endDrag(true); }
        else endDrag(false);
      };
      handle.addEventListener('pointerup', finish);
      handle.addEventListener('pointercancel', () => { clearTimeout(pressTimer); if (active) endDrag(false); });
      handle.addEventListener('pointerleave', () => { if (!active) clearTimeout(pressTimer); });
    });
  }

  root.querySelectorAll('[data-tick]').forEach(b => {
    const id = b.dataset.tick, date = b.dataset.date;
    const h = alive('habits').find(x => x.id === id);
    if (!h || !habitScheduledOn(h, date)) return;

    /* 长按格子 → 清零当天记录（点按只负责累加，可以超额完成） */
    let pressTimer = null, longPressed = false, pressCk = null;
    const stopPress = () => {
      clearTimeout(pressTimer);
      pressTimer = null;
      window.removeEventListener('pointerup', stopPress, true);
      window.removeEventListener('pointercancel', stopPress, true);
    };
    const clear = () => {
      const cur = getCheckin(id, date);
      if (!cur) return;
      remove('checkins', cur.id);
      lastClear = { key: `${id}|${date}`, at: Date.now() };
      toast('已清零');
      if (navigator.vibrate) navigator.vibrate(8);
    };
    b.addEventListener('pointerdown', () => {
      stopPress();
      longPressed = false;
      const cur = getCheckin(id, date);
      if (!cur) return;
      pressCk = cur.id;
      window.addEventListener('pointerup', stopPress, true);
      window.addEventListener('pointercancel', stopPress, true);
      pressTimer = setTimeout(() => {
        const still = getCheckin(id, date);
        if (!still || still.id !== pressCk) return;
        longPressed = true;
        clear();
      }, 500);
    });
    b.addEventListener('pointerleave', stopPress);
    b.addEventListener('contextmenu', e => e.preventDefault());

    b.onclick = () => {
      stopPress();
      if (longPressed) { longPressed = false; return; }
      const key = `${id}|${date}`;
      if (lastClear.key === key && Date.now() - lastClear.at < 600) return;
      const t = h.target || {};
      /* 每周型：当天记一次，再点取消 */
      if (t.per === 'week') {
        const cur = getCheckin(id, date);
        if (cur) { remove('checkins', cur.id); toast('已取消'); }
        else { setCheckinValue(id, date, 1); toast('这周记上了'); }
        return;
      }
      const need = t.value || 1;
      const step = t.type === 'time' ? (t.step || t.value || 10) : 1;
      const unit = t.unit || (t.type === 'time' ? '分钟' : '次');
      const cur = getCheckin(id, date);
      const next = (cur ? Number(cur.value) || 0 : 0) + step;
      setCheckinValue(id, date, next);
      if (next === need) toast('今天达标了');
      else if (next > need) toast(`超额完成 · 已记 ${next} ${unit}`);
      else toast(`已记 ${next} ${unit}`);
    };
  });
}

export function mount(root) {
  render(root);
  unsub = subscribe(() => render(root));
  return () => { unsub && unsub(); cleanupChart && cleanupChart(); };
}

export const meta = { title: '习惯', nav: 'habits' };
