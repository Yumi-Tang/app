/* app.js — 启动、路由、导航、全局语音入口 */
import { load, getState, subscribe, emit, onDirty, learn } from './core/store.js';
import { restoreSession, scheduleSync } from './core/sync.js';
import { injectLearn } from './core/intent.js';
import { applyTheme, applyStyle, watchTheme } from './core/theme.js';
import { icon, toast } from './core/ui.js';
import { todayKey } from './core/util.js';

import * as today from './views/today.js';
import * as goals from './views/goals.js';
import * as habits from './views/habits.js';
import * as review from './views/review.js';
import * as me from './views/me.js';
import * as timer from './views/timer.js';
import * as anniversary from './views/anniversary.js';
import * as body from './views/body.js';
import * as share from './views/share.js';
import * as settings from './views/settings.js';
import { openVoice } from './views/voice.js';

const ROUTES = { today, goals, habits, review, me, timer, anniversary, body, share, settings };
const NAV = [
  { id: 'today', label: '今日', icon: 'today' },
  { id: 'goals', label: '目标', icon: 'goals' },
  { id: 'habits', label: '习惯', icon: 'habits' },
  { id: 'timer', label: '运动', icon: 'timer' },
  { id: 'review', label: '复盘', icon: 'review' },
  { id: 'me', label: '我的', icon: 'me' }
];
const NAV_ORDER_KEY = 'yumi.nav.order';

/* 读取上次保存的菜单顺序，缺失的项补到末尾 */
function loadNavOrder() {
  try {
    const ids = JSON.parse(localStorage.getItem(NAV_ORDER_KEY) || 'null');
    if (!Array.isArray(ids)) return;
    const list = [];
    ids.forEach(id => {
      const n = NAV.find(x => x.id === id);
      if (n && !list.includes(n)) list.push(n);
    });
    NAV.forEach(n => { if (!list.includes(n)) list.push(n); });
    NAV.splice(0, NAV.length, ...list);
  } catch { }
}

let cleanupView = null;

let navBuilt = false;

function setNavActive(id) {
  const nav = document.getElementById('nav');
  nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.nav === id));
}

function renderNav(active) {
  const nav = document.getElementById('nav');
  if (!navBuilt) {
    nav.innerHTML = `<div class="nav-in">
      ${NAV.map(n => `<a href="#/${n.id}" data-nav="${n.id}">
        ${icon(n.icon, 21)}<span>${n.label}</span></a>`).join('')}
    </div>`;
    nav.className = 'nav';
    navBuilt = true;
    // 手指一按下就先亮起，不等页面渲染完
    nav.querySelectorAll('a').forEach(a => {
      a.addEventListener('pointerdown', () => setNavActive(a.dataset.nav), { passive: true });
    });
    setupNavSort(nav);
  }
  setNavActive(active);
}

/* ---------- 菜单栏长按拖动排序 ---------- */
let navPress = null;

function setupNavSort(nav) {
  const box = nav.querySelector('.nav-in');
  nav.addEventListener('contextmenu', e => { if (navPress) e.preventDefault(); });
  box.querySelectorAll('a').forEach(a => {
    a.addEventListener('pointerdown', e => {
      if (navPress) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      navPress = { el: a, box, sx: e.clientX, sy: e.clientY, id: e.pointerId, long: false, ghost: null, offX: 0, offY: 0, vertical: false };
      navPress.timer = setTimeout(() => {
        if (!navPress || !navPress.el.isConnected) { cancelNavPress(); return; }
        navPress.long = true;
        try { navigator.vibrate?.(12); } catch { }
        navPress.el.classList.add('nav-hold');
      }, 380);
    });
  });
}

function cancelNavPress() {
  if (!navPress) return;
  clearTimeout(navPress.timer);
  navPress.ghost?.remove();
  navPress.el.classList.remove('nav-hold', 'nav-src');
  navPress.el.style.touchAction = '';
  document.body.classList.remove('nav-sorting');
  navPress = null;
}

function onNavMove(e) {
  if (!navPress || e.pointerId !== navPress.id) return;
  const dx = e.clientX - navPress.sx, dy = e.clientY - navPress.sy;
  if (!navPress.long) {
    if (Math.hypot(dx, dy) > 12) cancelNavPress();
    return;
  }
  if (!navPress.ghost) {
    if (Math.hypot(dx, dy) < 8) return;
    startNavGhost(e);
  }
  e.preventDefault();
  moveNavGhost(e);
}

function startNavGhost(e) {
  const p = navPress;
  const r = p.el.getBoundingClientRect();
  const cs = getComputedStyle(p.el);
  const ghost = p.el.cloneNode(true);
  ghost.className = `nav-ghost ${p.el.classList.contains('on') ? 'on' : ''}`;
  Object.assign(ghost.style, {
    position: 'fixed', zIndex: '130', left: `${r.left}px`, top: `${r.top}px`,
    width: `${r.width}px`, height: `${r.height}px`, margin: '0', flex: 'none',
    display: 'flex', flexDirection: cs.flexDirection, alignItems: 'center',
    justifyContent: cs.justifyContent, gap: cs.gap,
    fontSize: cs.fontSize, color: cs.color, borderRadius: '12px',
    background: 'var(--surface)', boxShadow: '0 10px 26px rgba(0,0,0,.22)',
    pointerEvents: 'none', transform: 'scale(1.06)'
  });
  document.body.append(ghost);
  p.ghost = ghost;
  p.offX = e.clientX - r.left;
  p.offY = e.clientY - r.top;
  p.vertical = getComputedStyle(p.box).flexDirection === 'column';
  p.el.classList.add('nav-src');
  p.el.style.touchAction = 'none';
  document.body.classList.add('nav-sorting');
  moveNavGhost(e);
}

function moveNavGhost(e) {
  const { ghost, box, el, vertical } = navPress;
  if (!ghost) return;
  ghost.style.left = `${e.clientX - navPress.offX}px`;
  ghost.style.top = `${e.clientY - navPress.offY}px`;
  const others = [...box.querySelectorAll('a[data-nav]')].filter(n => n !== el);
  let before = null;
  for (const c of others) {
    const r = c.getBoundingClientRect();
    if (vertical ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2) { before = c; break; }
  }
  if (before) {
    if (el.nextElementSibling !== before) box.insertBefore(el, before);
  } else if (el.nextElementSibling) {
    box.appendChild(el);
  }
}

function onNavEnd(e) {
  if (!navPress || (e && e.pointerId !== navPress.id)) return;
  const p = navPress;
  clearTimeout(p.timer);
  const activated = p.long;
  const dragged = !!p.ghost;
  p.ghost?.remove();
  p.el.classList.remove('nav-hold', 'nav-src');
  p.el.style.touchAction = '';
  document.body.classList.remove('nav-sorting');
  navPress = null;
  if (!activated) return;
  /* 长按/拖动结束后屏蔽随之而来的点击，避免误跳页面 */
  const block = ev => { ev.preventDefault(); ev.stopPropagation(); };
  document.addEventListener('click', block, true);
  setTimeout(() => document.removeEventListener('click', block, true), 400);
  setNavActive(currentRoute().name);
  if (!dragged) return;
  const ids = [...p.box.querySelectorAll('a[data-nav]')].map(a => a.dataset.nav);
  const list = [];
  ids.forEach(id => {
    const n = NAV.find(x => x.id === id);
    if (n && !list.includes(n)) list.push(n);
  });
  NAV.forEach(n => { if (!list.includes(n)) list.push(n); });
  NAV.splice(0, NAV.length, ...list);
  try { localStorage.setItem(NAV_ORDER_KEY, JSON.stringify(ids)); } catch { }
  toast('菜单顺序已保存');
}

function renderFab() {
  document.getElementById('layers').insertAdjacentHTML('beforebegin',
    `<button class="fab" id="fab" aria-label="语音记录">${icon('mic', 23)}</button>`);
  document.getElementById('fab').addEventListener('click', () => openVoice());
}

let fabDragging = false;
function setupFabDrag() {
  /* 保留指针反馈：按下缩放，纯点击打开语音 */
  const fab = document.getElementById('fab');
  if (!fab) return;
  fab.addEventListener('pointerdown', () => { fab.style.transform = 'scale(.94)'; });
  fab.addEventListener('pointerup', () => { fab.style.transform = ''; });
  fab.addEventListener('pointercancel', () => { fab.style.transform = ''; });
}

function currentRoute() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const [name, qs] = raw.split('?');
  return { name: ROUTES[name] ? name : 'today', query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function route() {
  const { name, query } = currentRoute();
  const root = document.getElementById('app');
  try { cleanupView && cleanupView(); } catch { }
  cleanupView = null;
  root.innerHTML = '';
  window.scrollTo({ top: 0 });
  const view = ROUTES[name];
  try {
    cleanupView = view.mount(root, { query }) || null;
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="page"><div class="empty"><b>页面出错了</b>${e.message}</div></div>`;
  }
  renderNav(name);
  document.title = `${view.meta?.title || 'Yumi'} · Yumi`;
}

/* ---------- PWA 更新：新版本就绪后由用户点一下再切换，数据不受影响 ---------- */
let updateOffered = false;
let updateAccepted = false;

function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const sw = navigator.serviceWorker;

  sw.addEventListener('controllerchange', () => {
    if (updateAccepted) location.reload();
  });

  sw.register('sw.js').then(reg => {
    const offer = worker => {
      if (updateOffered || !worker || worker.state !== 'installed' || !sw.controller) return;
      updateOffered = true;
      toast('新版本已就绪 · 点这里更新', 10000);
      const el = document.getElementById('toast');
      if (!el) return;
      const reset = () => {
        el.onclick = null;
        el.style.pointerEvents = '';
      };
      el.style.pointerEvents = 'auto';
      el.onclick = () => {
        reset();
        el.classList.remove('show');
        updateAccepted = true;
        worker.postMessage({ type: 'SKIP_WAITING' });
      };
      setTimeout(reset, 10500);
    };

    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });

    // 回到前台时检查一次是否有新版本
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => { });
    });
  }).catch(() => { });
}

async function boot() {
  load('guest');
  applyStyle(getState().settings.style);
  applyTheme(getState().settings.theme);
  watchTheme();
  injectLearn(learn);
  onDirty(() => scheduleSync(5000));

  loadNavOrder();
  window.addEventListener('pointermove', onNavMove, { passive: false });
  window.addEventListener('pointerup', onNavEnd);
  window.addEventListener('pointercancel', onNavEnd);
  renderNav('today');
  renderFab();
  setupFabDrag();
  route();

  window.addEventListener('hashchange', route);

  // 换日自动刷新（跨过 0 点）
  let dayKey = todayKey();
  setInterval(() => {
    const now = todayKey();
    if (now !== dayKey) { dayKey = now; route(); }
  }, 60000);

  // 回到前台时同步
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && getState) scheduleSync(1200);
  });

  const bootEl = document.getElementById('boot');
  if (bootEl) { bootEl.classList.add('hide'); setTimeout(() => bootEl.remove(), 400); }

  // 账号恢复
  try { await restoreSession(); } catch (e) { console.warn(e); }

  setupServiceWorker();
}

boot();