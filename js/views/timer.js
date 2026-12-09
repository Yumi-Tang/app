/* timer.js — 运动倒计时（5 秒准备逐秒倒数 / 目标时间 / 一半播报 / 最后 10 秒倒数 / 自定义目标） */
import { alive, upsert, remove, mk, getState } from '../core/store.js';
import { icon, toast, esc, openSheet, confirmDialog } from '../core/ui.js';
import { todayKey, ymd, weekDates } from '../core/util.js';
import { speak, beep, unlockAudio, stopSpeak, ttsSupported, cnNumber } from '../core/speech.js';

/* 内置项目与默认目标（秒）：首次使用时的默认列表，之后以本地保存的顺序为准 */
const BUILTIN = [
  { name: '平板支撑', sec: 60 },
  { name: '单杠保持', sec: 50 },
  { name: '深蹲', sec: 60 },
  { name: '拉伸', sec: 300 },
  { name: '冥想', sec: 300 },
  { name: '跑步', sec: 600 }
];
const LIST_KEY = 'yumi.timer.list';        /* 项目的顺序与时长 */
const LEGACY_KEY = 'yumi.timer.types';     /* 旧版自定义项目，仅用于迁移 */
const PREP = 5;                 /* 开始前的准备秒数 */
const STEP = [30, 60, 120, 180, 300, 600, 1200];
const C = 2 * Math.PI * 128;
const TIP = '拖动排序 · 点项目修改 · 点 × 删除';

const cleanTypes = list => (Array.isArray(list) ? list : [])
  .map(t => ({ name: String(t?.name || '').trim().slice(0, 8), sec: Math.max(5, Math.round(+t?.sec || 0)) }))
  .filter(t => t.name && t.sec);

function loadTypes() {
  try {
    const list = cleanTypes(JSON.parse(localStorage.getItem(LIST_KEY) || 'null'));
    if (list.length) return list;
  } catch { }
  const list = BUILTIN.map(t => ({ ...t }));
  try {
    cleanTypes(JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]'))
      .forEach(t => { if (!list.some(x => x.name === t.name)) list.push(t); });
  } catch { }
  saveTypes(list, false);
  return list;
}

function saveTypes(list, remember = true) {
  if (remember) types = list;
  try { localStorage.setItem(LIST_KEY, JSON.stringify(list.slice(0, 40))); } catch { }
}

let types = loadTypes();
const typeSec = name => (types.find(t => t.name === name) || types[0] || BUILTIN[0]).sec;

let selType = types[0]?.name || BUILTIN[0].name;
let total = typeSec(selType);
let remain = total;
let phase = 'idle';             /* idle | prep | run | paused */
let endAt = 0;
let prepEnd = 0;
let prepShown = 0;
let raf = 0;
let marks = null;
let rootEl = null;
let editing = false;            /* 编辑模式：可改名 / 删除 / 拖动排序 */
let press = null;               /* 长按与拖动的临时状态 */
let suppressClick = false;      /* 拖动结束后屏蔽误触的点击 */

const fmt = sec => {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const fmtTarget = sec => {
  if (sec < 60) return `${sec} 秒`;
  return sec % 60 ? `${Math.floor(sec / 60)} 分 ${sec % 60} 秒` : `${sec / 60} 分钟`;
};
const isBusy = () => phase === 'prep' || phase === 'run';
const presetsFor = () => [...new Set([total, ...STEP])].sort((a, b) => a - b).slice(0, 8);

function resetMarks() { marks = { half: false, tens: new Set() }; }

function render(root, { keepState = false } = {}) {
  cancelPress();
  rootEl = root;
  const s = getState();
  const today = todayKey();
  const wk = weekDates(new Date());
  const todays = alive('workouts').filter(w => ymd(new Date(w.at)) === today);
  const weeks = alive('workouts').filter(w => wk.includes(ymd(new Date(w.at))));
  const recent = alive('workouts').slice().sort((a, b) => b.at - a.at).slice(0, 5);

  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">MOVE</div>
      <h1>运动倒计时</h1>
      <div class="sub">今天 ${todays.length} 次 · 本周 ${Math.round(weeks.reduce((a, w) => a + w.seconds, 0) / 60)} 分钟</div>
    </div>
    <button class="icon-btn" data-help>${icon('speaker', 18)}</button>
  </div>

  <div class="page stack">
    <div class="chips ${editing ? 'editing' : ''}" data-types>
      ${types.map(t => `<button class="chip ${selType === t.name ? 'on' : ''}" data-t="${esc(t.name)}">${esc(t.name)}${editing ? `<span class="chip-x" data-del="${esc(t.name)}">${icon('x', 11, 2.6)}</span>` : ''}</button>`).join('')}
      ${editing
        ? `<button class="chip chip-done" data-done="1">${icon('check', 13, 2.2)} 完成</button>`
        : `<button class="chip" data-custom="1">＋ 自定义</button>`}
    </div>
    ${editing ? `<p class="tiny dim chip-tip">${TIP}</p>` : ''}

    <div class="timer-page">
      <div class="timer-dial">
        <svg viewBox="0 0 280 280">
          <circle cx="140" cy="140" r="128" fill="none" stroke="var(--line-2)" stroke-width="8"/>
          <circle data-ring cx="140" cy="140" r="128" fill="none" stroke="var(--accent)" stroke-width="8"
            stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="0"
            style="transform:rotate(-90deg);transform-origin:140px 140px;transition:stroke-dashoffset .25s linear"/>
        </svg>
        <div>
          <div class="timer-read" data-time>${phase === 'prep' ? PREP : fmt(remain)}</div>
          <small data-label>${labelText()}</small>
        </div>
      </div>

      <div class="timer-acts">
        <button class="sub" data-reset ${isBusy() || phase === 'paused' ? '' : 'style="opacity:.4"'}>${icon('refresh', 20)}</button>
        <button class="main" data-play>${icon(isBusy() ? 'pause' : 'play', 26)}</button>
        <button class="sub" data-finish>${icon('stop', 20)}</button>
      </div>

      <div class="timer-set" data-presets ${isBusy() ? 'style="opacity:.35;pointer-events:none"' : ''}>
        ${presetsFor().map(p => `<button class="pick ${total === p ? 'on' : ''}" data-p="${p}">${fmtTarget(p)}</button>`).join('')}
      </div>

      <p class="tiny dim center" style="max-width:310px;line-height:1.7">
        ${ttsSupported() ? `点开始先逐秒倒数 ${PREP} 秒准备，再正式计时；一半、最后 10 秒会播报。` : `点开始先倒数 ${PREP} 秒准备，再正式计时；当前浏览器不支持语音播报。`}
        长按项目名可以改名、删除或拖动排序。
      </p>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title"><i class="dot"></i>最近完成</div>
        <span class="tiny dim">${alive('workouts').length} 条记录</span></div>
      ${recent.length ? recent.map(w => `
        <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--line-2)">
          <div class="row" style="gap:8px">
            <span class="tiny dim num" style="width:34px">${ymd(new Date(w.at)).slice(5).replace('-', '/')}</span>
            <span class="small">${esc(w.type)}</span>
          </div>
          <span class="row" style="gap:4px">
            <span class="tiny num dim">${w.seconds < 60 ? w.seconds + ' 秒' : Math.round(w.seconds / 60) + ' 分钟'}</span>
            <button class="icon-btn ghost" data-delw="${w.id}" aria-label="删除这条记录" style="width:26px;height:26px">${icon('trash', 13)}</button>
          </span>
        </div>`).join('') : '<p class="small dim">还没有记录，先来 1 分钟试试。</p>'}
    </div>
  </div>`;

  wire(root);
  paint();
}

function labelText() {
  if (phase === 'prep') return `${selType} · 准备开始`;
  if (phase === 'run') return `${selType} · 进行中`;
  if (phase === 'paused') return `${selType} · 已暂停`;
  return `${selType} · 目标 ${fmtTarget(total)}`;
}

function paint() {
  if (!rootEl) return;
  const t = rootEl.querySelector('[data-time]');
  const ring = rootEl.querySelector('[data-ring]');
  const label = rootEl.querySelector('[data-label]');
  if (phase === 'prep') {
    const left = Math.max(0, (prepEnd - performance.now()) / 1000);
    if (t) t.textContent = String(Math.max(1, Math.ceil(left)));
    if (ring) ring.setAttribute('stroke-dashoffset', String(C * (1 - left / PREP)));
  } else {
    if (t) t.textContent = fmt(remain);
    if (ring) ring.setAttribute('stroke-dashoffset', String(C * (1 - remain / total)));
  }
  if (label) label.textContent = labelText();
}

function start() {
  unlockAudio();
  if (remain <= 0) remain = total;
  resetMarks();
  phase = 'prep';
  prepShown = PREP;
  prepEnd = performance.now() + PREP * 1000;
  const el = rootEl.querySelector('[data-play]');
  if (el) el.innerHTML = icon('pause', 26);
  paint();
  if (ttsSupported()) speak(cnNumber(PREP), { rate: 1.05 });
  raf = requestAnimationFrame(tick);
}

function resume() {
  if (phase !== 'paused') return;
  phase = 'run';
  endAt = performance.now() + remain * 1000;
  const el = rootEl.querySelector('[data-play]');
  if (el) el.innerHTML = icon('pause', 26);
  paint();
  raf = requestAnimationFrame(tick);
}

function pause() {
  cancelAnimationFrame(raf);
  if (phase === 'prep') {
    phase = 'idle'; remain = total;
  } else if (phase === 'run') {
    remain = Math.max(0, (endAt - performance.now()) / 1000);
    phase = 'paused';
    speak('暂停');
  }
  const el = rootEl?.querySelector('[data-play]');
  if (el) el.innerHTML = icon('play', 26);
  paint();
}

function tick() {
  const now = performance.now();
  if (phase === 'prep') {
    const left = (prepEnd - now) / 1000;
    if (left <= 0) {
      phase = 'run';
      endAt = now + remain * 1000;
      paint();
      speak('开始');
      raf = requestAnimationFrame(tick);
      return;
    }
    const n = Math.ceil(left);
    if (n !== prepShown) {
      prepShown = n;
      beep(520, 0.05);
      if (ttsSupported()) speak(cnNumber(n), { rate: 1.05 });
    }
    paint();
    raf = requestAnimationFrame(tick);
    return;
  }
  if (phase !== 'run') return;

  const prev = remain;
  remain = Math.max(0, (endAt - now) / 1000);
  paint();

  if (!marks) resetMarks();
  const halfPoint = total / 2;
  if (!marks.half && total >= 20 && prev > halfPoint && remain <= halfPoint) {
    marks.half = true;
    speak('已经完成一半，继续保持');
    beep(660, 0.12);
  }
  const n = Math.ceil(remain);
  if (remain <= 10.05 && n >= 1 && !marks.tens.has(n)) {
    marks.tens.add(n);
    beep(n <= 3 ? 1040 : 880, 0.07);
    if (ttsSupported()) speak(cnNumber(n), { rate: 1.08 });
  }
  if (remain <= 0.02) { finish(true); return; }
  raf = requestAnimationFrame(tick);
}

function finish(natural = false) {
  const wasPrep = phase === 'prep';
  cancelAnimationFrame(raf);
  stopSpeak();
  const doneSec = natural ? total : (wasPrep ? 0 : Math.round(total - remain));
  phase = 'idle';
  if (natural) {
    remain = 0;
    beep(880, 0.14); setTimeout(() => beep(1180, 0.18), 160);
    speak('目标达成，做得不错');
  }
  paint();
  if (doneSec >= 10) {
    upsert('workouts', mk('workout', { type: selType, seconds: doneSec, at: Date.now(), completed: natural }));
    toast(`已记录 ${doneSec < 60 ? doneSec + ' 秒' : Math.round(doneSec / 60) + ' 分钟'}`);
  }
  setTimeout(() => { remain = total; resetMarks(); phase = 'idle'; if (rootEl) render(rootEl); }, natural ? 900 : 200);
}

function reset() {
  cancelAnimationFrame(raf);
  stopSpeak();
  phase = 'idle';
  remain = total;
  resetMarks();
  if (rootEl) render(rootEl);
}

function pickType(name) {
  if (isBusy()) { toast('先暂停或结束当前计时'); return; }
  selType = name;
  total = typeSec(name);
  remain = total;
  phase = 'idle';
  resetMarks();
  if (rootEl) render(rootEl);
}

function wire(root) {
  root.querySelectorAll('[data-t]').forEach(b => {
    b.onclick = () => {
      if (suppressClick) return;
      if (editing) { editType(b.dataset.t); return; }
      pickType(b.dataset.t);
    };
    b.querySelector('[data-del]')?.addEventListener('click', e => { e.stopPropagation(); delType(b.dataset.t); });
    b.addEventListener('pointerdown', e => onPressStart(e, b));
  });
  root.querySelector('[data-done]')?.addEventListener('click', () => { editing = false; render(root); });
  root.querySelector('[data-custom]')?.addEventListener('click', () => customType());
  root.querySelector('[data-types]')?.addEventListener('contextmenu', e => { if (press || editing) e.preventDefault(); });
  root.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
    if (isBusy()) return;
    total = +b.dataset.p; remain = total; phase = 'idle'; resetMarks(); render(root);
  });
  root.querySelector('[data-play]').onclick = () => {
    if (isBusy()) pause();
    else if (phase === 'paused') resume();
    else start();
  };
  root.querySelector('[data-reset]').onclick = () => { if (isBusy() || phase === 'paused' || remain !== total) reset(); };
  root.querySelector('[data-finish]').onclick = () => { if (isBusy() || phase === 'paused' || remain < total) finish(false); };
  root.querySelector('[data-help]').onclick = () => speak(`${selType}，目标 ${fmtTarget(total)}。点击中间按钮开始，会先逐秒倒数五秒准备。`);
  root.querySelectorAll('[data-delw]').forEach(b => b.onclick = async () => {
    const w = alive('workouts').find(x => x.id === b.dataset.delw);
    if (!w) return;
    const dur = w.seconds < 60 ? `${w.seconds} 秒` : `${Math.round(w.seconds / 60)} 分钟`;
    const ok = await confirmDialog({
      title: '删除这条记录？',
      text: `${w.type} · ${dur}，删掉后不再计入今天和本周的运动时长。`,
      ok: '删除', danger: true
    });
    if (!ok) return;
    remove('workouts', w.id);
    toast('已删除');
    if (rootEl) render(rootEl);
  });
  root.querySelector('.page')?.addEventListener('click', e => {
    if (!editing || suppressClick) return;
    if (!e.target.closest('[data-types]')) { editing = false; render(root); }
  });
}

/* ---------- 项目编辑：长按进入编辑，拖动排序 ---------- */
function enterEdit() {
  if (editing) return;
  editing = true;
  const box = rootEl?.querySelector('[data-types]');
  if (!box) return;
  box.classList.add('editing');
  box.querySelectorAll('.chip[data-t]').forEach(c => {
    if (c.querySelector('.chip-x')) return;
    const x = document.createElement('span');
    x.className = 'chip-x';
    x.dataset.del = c.dataset.t;
    x.innerHTML = icon('x', 11, 2.6);
    x.addEventListener('click', ev => { ev.stopPropagation(); delType(c.dataset.t); });
    c.append(x);
  });
  const add = box.querySelector('[data-custom]');
  if (add) {
    const done = document.createElement('button');
    done.className = 'chip chip-done';
    done.dataset.done = '1';
    done.innerHTML = `${icon('check', 13, 2.2)} 完成`;
    done.addEventListener('click', () => { editing = false; render(rootEl); });
    add.replaceWith(done);
  }
  if (!box.parentElement.querySelector('.chip-tip')) {
    const tip = document.createElement('p');
    tip.className = 'tiny dim chip-tip';
    tip.textContent = TIP;
    box.after(tip);
  }
}

function onPressStart(e, el) {
  if (press) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.target.closest('.chip-x')) return;
  const box = el.closest('[data-types]');
  if (!box) return;
  press = { el, box, sx: e.clientX, sy: e.clientY, id: e.pointerId, long: false, ghost: null, offX: 0, offY: 0 };
  press.timer = setTimeout(() => {
    if (!press || !press.el.isConnected) { cancelPress(); return; }
    press.long = true;
    try { navigator.vibrate?.(12); } catch { }
    press.el.classList.add('chip-hold');
    enterEdit();
  }, 380);
}

function cancelPress() {
  if (!press) return;
  clearTimeout(press.timer);
  press.ghost?.remove();
  press.el.classList.remove('chip-hold', 'chip-src');
  press.el.style.touchAction = '';
  document.body.classList.remove('chip-sorting');
  press = null;
}

function onPressMove(e) {
  if (!press || e.pointerId !== press.id) return;
  const dx = e.clientX - press.sx, dy = e.clientY - press.sy;
  if (!press.long) {
    if (Math.hypot(dx, dy) > 12) cancelPress();   /* 未长按就移动 → 当作滚动 */
    return;
  }
  if (!press.ghost) {
    if (Math.hypot(dx, dy) < 8) return;
    startGhost(e);
  }
  e.preventDefault();
  moveGhost(e);
}

function startGhost(e) {
  const r = press.el.getBoundingClientRect();
  const ghost = press.el.cloneNode(true);
  ghost.className = `chip chip-ghost ${press.el.classList.contains('on') ? 'on' : ''}`;
  ghost.style.width = `${r.width}px`;
  ghost.style.height = `${r.height}px`;
  ghost.style.left = `${r.left}px`;
  ghost.style.top = `${r.top}px`;
  document.body.append(ghost);
  press.ghost = ghost;
  press.offX = e.clientX - r.left;
  press.offY = e.clientY - r.top;
  press.el.classList.add('chip-src');
  press.el.style.touchAction = 'none';
  document.body.classList.add('chip-sorting');
  moveGhost(e);
}

function moveGhost(e) {
  const { ghost, box, el } = press;
  if (!ghost) return;
  ghost.style.left = `${e.clientX - press.offX}px`;
  ghost.style.top = `${e.clientY - press.offY}px`;
  const others = [...box.querySelectorAll('.chip[data-t]')].filter(n => n !== el);
  let before = null;
  for (const c of others) {
    const r = c.getBoundingClientRect();
    const sameRow = e.clientY >= r.top && e.clientY <= r.bottom;
    if (sameRow ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2) { before = c; break; }
  }
  const done = box.querySelector('[data-done]');
  if (before) {
    if (el.nextElementSibling !== before) box.insertBefore(el, before);
  } else if (el.nextElementSibling !== done) {
    box.insertBefore(el, done);
  }
}

function onPressEnd(e) {
  if (!press || (e && e.pointerId !== press.id)) return;
  const p = press;
  clearTimeout(p.timer);
  const activated = p.long;
  const dragged = !!p.ghost;
  p.ghost?.remove();
  p.el.classList.remove('chip-hold', 'chip-src');
  p.el.style.touchAction = '';
  document.body.classList.remove('chip-sorting');
  press = null;
  if (!activated) return;
  /* 长按已进入编辑模式，屏蔽随之而来的点击，避免误开编辑弹层 */
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 360);
  if (!dragged) return;
  const order = [...p.box.querySelectorAll('.chip[data-t]')].map(n => n.dataset.t);
  const next = order.map(n => types.find(t => t.name === n)).filter(Boolean);
  if (next.length === types.length) saveTypes(next);
  if (rootEl) render(rootEl);
}

function delType(name) {
  if (isBusy()) { toast('先暂停或结束当前计时'); return; }
  if (types.length <= 1) { toast('至少保留一个项目'); return; }
  const idx = types.findIndex(t => t.name === name);
  if (idx < 0) return;
  const next = types.slice();
  next.splice(idx, 1);
  saveTypes(next);
  if (selType === name) { selType = next[0].name; total = typeSec(selType); remain = total; }
  phase = 'idle';
  resetMarks();
  if (rootEl) render(rootEl);
  toast(`已删除 ${name}`);
}

function editType(name) {
  if (isBusy()) { toast('先暂停或结束当前计时'); return; }
  const t = types.find(x => x.name === name);
  if (!t) return;
  const sh = openSheet({
    title: '编辑项目',
    sub: '改名称、改时长，或直接删除',
    body: `<div class="field"><label>名称</label><input class="input" data-n maxlength="8" value="${esc(t.name)}" /></div>
      <div class="grid2" style="margin-top:10px">
        <div class="field"><label>分钟</label><input class="input" type="number" min="0" max="180" value="${Math.floor(t.sec / 60)}" data-m /></div>
        <div class="field"><label>秒</label><input class="input" type="number" min="0" max="59" value="${t.sec % 60}" data-s /></div>
      </div>
      <button class="btn danger block" style="margin-top:16px" data-del>${icon('trash', 16)} 删除这个项目</button>`,
    foot: `<button class="btn" data-c>取消</button><button class="btn primary" data-ok>保存</button>`
  });
  const el = sh.el;
  el.querySelector('[data-c]').onclick = () => sh.close();
  el.querySelector('[data-del]').onclick = () => { sh.close(); delType(name); };
  el.querySelector('[data-ok]').onclick = () => {
    const nn = el.querySelector('[data-n]').value.trim().slice(0, 8) || name;
    const m = Math.max(0, +el.querySelector('[data-m]').value || 0);
    const s = Math.max(0, Math.min(59, +el.querySelector('[data-s]').value || 0));
    const sec = m * 60 + s;
    if (sec < 5) { toast('至少 5 秒'); return; }
    if (types.some(x => x.name === nn && x.name !== name)) { toast('名称重复了'); return; }
    saveTypes(types.map(x => (x.name === name ? { name: nn, sec } : x)));
    if (selType === name) { selType = nn; total = sec; remain = sec; phase = 'idle'; resetMarks(); }
    sh.close();
    toast('已保存');
    if (rootEl) render(rootEl);
  };
}

function customType() {
  if (isBusy()) { toast('先暂停或结束当前计时'); return; }
  const sh = openSheet({
    title: '自定义运动',
    sub: '添加后会出现在上面的项目里，长按可以再修改',
    body: `<div class="field"><label>名称</label><input class="input" data-n maxlength="8" placeholder="例如：跳绳 / 靠墙静蹲" /></div>
      <div class="grid2" style="margin-top:10px">
        <div class="field"><label>分钟</label><input class="input" type="number" min="0" max="180" value="0" data-m /></div>
        <div class="field"><label>秒</label><input class="input" type="number" min="0" max="59" value="50" data-s /></div>
      </div>`,
    foot: `<button class="btn" data-c>取消</button><button class="btn primary" data-ok>添加</button>`
  });
  const el = sh.el;
  el.querySelector('[data-c]').onclick = () => sh.close();
  el.querySelector('[data-ok]').onclick = () => {
    const name = el.querySelector('[data-n]').value.trim().slice(0, 8) || '自定义';
    const m = Math.max(0, +el.querySelector('[data-m]').value || 0);
    const s = Math.max(0, Math.min(59, +el.querySelector('[data-s]').value || 0));
    const sec = m * 60 + s;
    if (sec < 5) { toast('至少 5 秒'); return; }
    if (types.some(x => x.name === name)) { toast('名称重复了'); return; }
    saveTypes(types.concat({ name, sec }));
    selType = name; total = sec; remain = sec; phase = 'idle'; resetMarks();
    sh.close(); toast(`已添加 ${name} · ${fmtTarget(sec)}`);
    if (rootEl) render(rootEl);
  };
}

export function mount(root) {
  try {
    const pre = JSON.parse(sessionStorage.getItem('yumi.timer') || 'null');
    if (pre && pre.sec) {
      selType = pre.type || selType;
      total = Math.max(5, +pre.sec);
      remain = total;
      phase = 'idle';
      resetMarks();
      sessionStorage.removeItem('yumi.timer');
    }
  } catch { }
  editing = false;
  window.addEventListener('pointermove', onPressMove, { passive: false });
  window.addEventListener('pointerup', onPressEnd);
  window.addEventListener('pointercancel', onPressEnd);
  render(root);
  return () => {
    cancelAnimationFrame(raf);
    stopSpeak();
    cancelPress();
    editing = false;
    phase = 'idle';
    window.removeEventListener('pointermove', onPressMove);
    window.removeEventListener('pointerup', onPressEnd);
    window.removeEventListener('pointercancel', onPressEnd);
  };
}

export const meta = { title: '运动', nav: 'timer' };
