/* ui.js — 图标、弹层、提示 */
import { isEnterSubmit } from './util.js';

const P = {
  today: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8.5 14.5l2 2 4-4"/>',
  goals: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  habits: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4 6.5l1.2 1.2L7.5 5.4M4 12l1.2 1.2L7.5 11M4 17.5l1.2 1.2L7.5 16.4"/>',
  review: '<path d="M4 19V9M10 19V5M16 19v-6M22 19H2"/>',
  me: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>',
  right: '<path d="M9.5 6l6 6-6 6"/>',
  down: '<path d="M6 9.5l6 6 6-6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  edit: '<path d="M4 20h4l11-11a2.1 2.1 0 00-3-3L5 17v3z"/>',
  share: '<path d="M12 16V4M8 8l4-4 4 4"/><path d="M5 14v5a1 1 0 001 1h12a1 1 0 001-1v-5"/>',
  play: '<path d="M8 5.5l11 6.5-11 6.5z"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2.5"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2 1.5M9.5 2.5h5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-9.4A4.1 4.1 0 0112 7.6a4.1 4.1 0 017.5 3C19.5 15.4 12 20 12 20z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.5 12H2.1M21.9 12h-2.4M6.2 6.2l1.7 1.7M16.1 16.1l1.7 1.7M17.8 6.2l-1.7 1.7M7.9 16.1l-1.7 1.7"/>',
  cloud: '<path d="M7.5 18.5h9.8a3.7 3.7 0 00.4-7.4 5.6 5.6 0 00-10.9-1A4.2 4.2 0 007.5 18.5z"/>',
  logout: '<path d="M15 4.5h3.5a1.5 1.5 0 011.5 1.5v12a1.5 1.5 0 01-1.5 1.5H15"/><path d="M10 8l-4 4 4 4M6 12h9"/>',
  download: '<path d="M12 4v11M8 11l4 4 4-4M4.5 19.5h15"/>',
  upload: '<path d="M12 15V4M8 8l4-4 4 4M4.5 19.5h15"/>',
  speaker: '<path d="M4 9.5h3l4.5-3.5v12L7 14.5H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
  star: '<path d="M12 4l2.4 5 5.6.7-4.1 3.9 1 5.4-4.9-2.7-4.9 2.7 1-5.4L4 9.7 9.6 9z"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  sparkle: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 16.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor" stroke="none"/>',
  flame: '<path d="M12 3s5 4.2 5 8.6A5 5 0 017 11.6C7 7.2 12 3 12 3z"/><path d="M12 21a3.4 3.4 0 01-3.4-3.4c0-2.1 3.4-4.6 3.4-4.6s3.4 2.5 3.4 4.6A3.4 3.4 0 0112 21z"/>',
  filter: '<path d="M3.5 5.5h17l-6.5 7.6v5.4l-4 2v-7.4z"/>',
  book: '<path d="M4 5.2A2.2 2.2 0 016.2 3H20v15.5H6.2A2.2 2.2 0 004 20.7z"/><path d="M4 20.7V5.2M8 7.5h8M8 11h5"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.2 2"/>',
  list: '<path d="M8 6.5h12M8 12h12M8 17.5h12"/><circle cx="4.2" cy="6.5" r="1.1"/><circle cx="4.2" cy="12" r="1.1"/><circle cx="4.2" cy="17.5" r="1.1"/>',
  lock: '<rect x="4.5" y="10" width="15" height="10.5" rx="2.6"/><path d="M8 10V7.4a4 4 0 018 0V10"/>',
  body: '<rect x="4" y="4.5" width="16" height="15" rx="3"/><path d="M8 11.5a4 4 0 018 0"/><path d="M12 11.5l2.2-2.2"/><path d="M8 16h8"/>',
  refresh: '<path d="M20 11.5A8 8 0 006.4 6.4L4 9"/><path d="M4 4.5V9h4.5"/><path d="M4 12.5A8 8 0 0017.6 17.6L20 15"/><path d="M20 19.5V15h-4.5"/>'
};

export function icon(name, size = 24, sw = 1.7) {
  const d = P[name] || P.sparkle;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer;
export function toast(msg, ms = 1900) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

const layerRoot = () => document.getElementById('layers');
const stack = [];

export function openSheet({ title = '', sub = '', body = '', foot = '', onMount, onClose, wide = false } = {}) {
  const root = layerRoot();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.innerHTML = `
    <div class="sheet-grip"></div>
    ${title ? `<div class="row-between"><div class="grow"><h3>${title}</h3>${sub ? `<div class="sheet-sub">${sub}</div>` : ''}</div>
      <button class="icon-btn ghost" data-close aria-label="关闭">${icon('x', 18)}</button></div>` : ''}
    <div class="sheet-body"></div>
    ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
  sheet.querySelector('.sheet-body').innerHTML = body;
  root.append(scrim, sheet);

  const handle = {
    el: sheet,
    body: sheet.querySelector('.sheet-body'),
    close() {
      scrim.remove(); sheet.remove();
      const i = stack.indexOf(handle); if (i >= 0) stack.splice(i, 1);
      document.body.style.overflow = stack.length ? 'hidden' : '';
      onClose && onClose();
    }
  };
  stack.push(handle);
  document.body.style.overflow = 'hidden';

  scrim.addEventListener('click', () => handle.close());
  sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => handle.close()));
  onMount && onMount(sheet, handle);
  return handle;
}

export function confirmDialog({ title = '确认操作', text = '', ok = '确定', cancel = '取消', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const s = openSheet({
      title, sub: text,
      body: '',
      foot: `<button class="btn" data-no>${cancel}</button><button class="btn ${danger ? 'accent' : 'primary'}" data-yes>${ok}</button>`,
      onClose: () => { if (!done) resolve(false); }
    });
    s.el.querySelector('[data-yes]').onclick = () => { done = true; resolve(true); s.close(); };
    s.el.querySelector('[data-no]').onclick = () => { done = true; resolve(false); s.close(); };
  });
}

export function promptDialog({ title, label = '', value = '', placeholder = '', multiline = false, ok = '保存' } = {}) {
  return new Promise(resolve => {
    let done = false;
    const s = openSheet({
      title,
      body: `<div class="field"><label>${esc(label)}</label>
        ${multiline ? `<textarea class="textarea" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
        : `<input class="input" value="${esc(value)}" placeholder="${esc(placeholder)}" />`}</div>`,
      foot: `<button class="btn" data-no>取消</button><button class="btn primary" data-yes>${ok}</button>`,
      onMount: (el) => {
        const input = el.querySelector('input,textarea');
        setTimeout(() => input.focus(), 120);
      },
      onClose: () => { if (!done) resolve(null); }
    });
    const input = s.el.querySelector('input,textarea');
    const submit = () => { done = true; resolve(input.value.trim()); s.close(); };
    s.el.querySelector('[data-yes]').onclick = submit;
    s.el.querySelector('[data-no]').onclick = () => s.close();
    input.addEventListener('keydown', e => { if (!multiline && isEnterSubmit(e)) submit(); });
  });
}

export const bind = (root, sel, ev, fn) => root.querySelectorAll(sel).forEach(n => n.addEventListener(ev, fn));

export function ringSVG(size, stroke, value, color = 'currentColor', track = 'var(--line-2)') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
      stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - clamp01(value))}"
      style="transition:stroke-dashoffset .6s cubic-bezier(.2,1,.4,1)"/>
  </svg>`;
}
const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0));