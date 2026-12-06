/* theme.js — 明暗模式（auto / light / dark）+ 视觉风格（简洁 / 可爱 / 职场 / 文艺） */
let mq = null;
let current = 'auto';
let style = 'classic';

export const STYLES = [
  { v: 'classic', n: '简洁', d: '黑白留白，默认' },
  { v: 'cute', n: '可爱风', d: '奶油粉调，圆润柔和' },
  { v: 'work', n: '职场风', d: '冷静蓝灰，利落紧凑' },
  { v: 'literary', n: '文艺风', d: '纸张米色，衬线字体' }
];

/* 浏览器地址栏 / 状态栏配色，跟随风格与明暗 */
const META = {
  classic: { light: '#F5F5F2', dark: '#0E1013' },
  cute: { light: '#FFF6F1', dark: '#1A1216' },
  work: { light: '#F3F5F8', dark: '#0D1117' },
  literary: { light: '#F6F1E7', dark: '#14120F' }
};

const paintMeta = dark => {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', META[style][dark ? 'dark' : 'light']);
};

export function applyTheme(mode) {
  current = mode || 'auto';
  const dark = current === 'dark' || (current === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  paintMeta(dark);
}

export function applyStyle(v) {
  style = STYLES.some(x => x.v === v) ? v : 'classic';
  document.documentElement.dataset.style = style;
  applyTheme(current);
}

export function watchTheme() {
  if (mq) return;
  mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', () => { if (current === 'auto') applyTheme('auto'); });
}

export const currentTheme = () => current;
export const currentStyle = () => style;
