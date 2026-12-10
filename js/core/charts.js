/* charts.js — 极简 canvas 图表（无第三方库，离线可用） */
const cssVar = (name, fb = '#999') => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fb;
};

function fit(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(120, rect.width || canvas.parentElement?.clientWidth || 320);
  const H = Math.max(80, rect.height || 180);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  return { ctx, W, H };
}

const FONT = (px, weight = 400) => `${weight} ${px}px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif`;

export function radar(canvas, labels, values, { accent } = {}) {
  const { ctx, W, H } = fit(canvas);
  const n = labels.length;
  const cx = W / 2, cy = H / 2 + 2;
  const R = Math.min(W, H) / 2 - Math.min(30, W / 9);
  const col = accent || cssVar('--accent', '#E8513C');
  const grid = cssVar('--line', '#E8E8E2');
  const ink3 = cssVar('--ink-3', '#9BA0A7');

  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };

  // 网格
  for (let ring = 1; ring <= 3; ring++) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const [x, y] = pt(i, (R * ring) / 3);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // 轴线
  for (let i = 0; i < n; i++) {
    const [x, y] = pt(i, R);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y);
    ctx.strokeStyle = grid; ctx.stroke();
  }
  // 数据
  ctx.beginPath();
  values.forEach((v, i) => {
    const [x, y] = pt(i, R * Math.max(0.02, Math.min(1, v || 0)));
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = hexA(col, 0.16);
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  values.forEach((v, i) => {
    const [x, y] = pt(i, R * Math.max(0.02, Math.min(1, v || 0)));
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();
  });
  // 标签
  ctx.font = FONT(10.5, 500);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  labels.forEach((lb, i) => {
    const [x, y] = pt(i, R + 15);
    ctx.fillStyle = ink3;
    ctx.fillText(lb, x, y);
  });
}

export function donut(canvas, segs, { thickness = 18, centerText = '', centerSub = '' } = {}) {
  const { ctx, W, H } = fit(canvas);
  const cx = W / 2, cy = H / 2;
  const R = Math.min(W, H) / 2 - 6;
  const total = segs.reduce((a, s) => a + s.value, 0);
  const track = cssVar('--line-2', '#F1F1EC');
  ctx.beginPath();
  ctx.arc(cx, cy, R - thickness / 2, 0, Math.PI * 2);
  ctx.strokeStyle = track; ctx.lineWidth = thickness; ctx.stroke();
  if (total > 0) {
    let a0 = -Math.PI / 2;
    segs.forEach(s => {
      if (!s.value) return;
      const a1 = a0 + (s.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, R - thickness / 2, a0 + 0.012, a1 - 0.012);
      ctx.strokeStyle = s.color; ctx.lineWidth = thickness; ctx.lineCap = 'butt'; ctx.stroke();
      a0 = a1;
    });
  }
  if (centerText) {
    ctx.fillStyle = cssVar('--ink', '#16181D');
    ctx.font = FONT(19, 650);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(centerText, cx, cy - (centerSub ? 7 : 0));
    if (centerSub) {
      ctx.fillStyle = cssVar('--ink-3', '#9BA0A7');
      ctx.font = FONT(10.5, 400);
      ctx.fillText(centerSub, cx, cy + 12);
    }
  }
}

export function line(canvas, values, labels, { accent, min = 0, max = 1, ref = null, refLabel = '', showY = false } = {}) {
  const { ctx, W, H } = fit(canvas);
  const col = accent || cssVar('--ok', '#2E9E68');
  const grid = cssVar('--line-2', '#F1F1EC');
  const ink3 = cssVar('--ink-3', '#9BA0A7');
  const padL = showY ? 38 : 22, padR = 8, padT = 12, padB = 18;
  const iw = W - padL - padR, ih = H - padT - padB;
  const X = i => padL + (values.length <= 1 ? iw / 2 : (i / (values.length - 1)) * iw);
  const Y = v => padT + ih - ((Math.min(max, Math.max(min, v)) - min) / ((max - min) || 1)) * ih;

  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  [0, 0.5, 1].forEach(t => {
    const y = padT + ih * t;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
  });

  // 纵轴刻度：最大 / 中间 / 最小
  if (showY) {
    const fmt = v => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
    ctx.fillStyle = ink3;
    ctx.font = FONT(9.5);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    [max, (max + min) / 2, min].forEach(v => ctx.fillText(fmt(v), padL - 6, Y(v)));
  }

  // 目标参考线
  const hasRef = ref != null && isFinite(ref) && ref >= min && ref <= max;
  if (hasRef) {
    const y = Y(ref);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = hexA(col, 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    ctx.restore();
    if (refLabel) {
      ctx.fillStyle = ink3;
      ctx.font = FONT(9.5);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(refLabel, W - padR, y - 3);
    }
  }

  ctx.beginPath();
  values.forEach((v, i) => { i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)); });
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();

  ctx.lineTo(X(values.length - 1), padT + ih);
  ctx.lineTo(X(0), padT + ih);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, padT, 0, padT + ih);
  g.addColorStop(0, hexA(col, 0.22));
  g.addColorStop(1, hexA(col, 0));
  ctx.fillStyle = g; ctx.fill();

  ctx.fillStyle = col;
  values.forEach((v, i) => {
    ctx.beginPath(); ctx.arc(X(i), Y(v), 2.8, 0, Math.PI * 2); ctx.fill();
  });

  ctx.fillStyle = ink3;
  ctx.font = FONT(9.5);
  labels.forEach((lb, i) => {
    // 首尾标签贴边对齐，避免被裁掉
    const first = i === 0, last = i === labels.length - 1;
    ctx.textAlign = first ? 'left' : last ? 'right' : 'center';
    ctx.fillText(lb, first ? 0 : last ? W : X(i), H - 5);
  });
}

export function bars(canvas, values, labels, {
  accent, ref = 1, showRef = true, valueFmt = null, showValues = true
} = {}) {
  const { ctx, W, H } = fit(canvas);
  const col = accent || cssVar('--ok', '#2E9E68');
  const grid = cssVar('--line-2', '#F1F1EC');
  const ink3 = cssVar('--ink-3', '#9BA0A7');
  const padL = 4, padR = 4, padT = 16, padB = 16;
  const iw = W - padL - padR, ih = H - padT - padB;
  const nums = values.filter(v => v != null && isFinite(v));
  const peak = Math.max(1, ...nums);
  const max = peak > 1 ? Math.ceil(peak * 10) / 10 : 1;
  const Y = v => padT + ih - (Math.min(max, Math.max(0, v)) / max) * ih;
  const n = values.length || 1;
  const slot = iw / n;
  const bw = Math.min(26, Math.max(4, slot * 0.62));
  const tight = n > 8;
  const showVal = showValues && ih >= 26 && n <= 12;
  const hasRef = ref != null && isFinite(ref);
  const fmt = valueFmt || (v => `${Math.round(v * 100)}%`);

  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, padT + ih); ctx.lineTo(W - padR, padT + ih); ctx.stroke();

  if (showRef && hasRef && ref <= max) {
    const y = Y(ref);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = hexA(col, 0.45);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    ctx.restore();
  }

  values.forEach((v, i) => {
    if (v == null || !isFinite(v)) return;
    const cx = padL + slot * (i + 0.5);
    const x = cx - bw / 2;
    const y = Y(v);
    const h = Math.max(2, padT + ih - y);
    const on = hasRef ? v >= ref : v > 0;
    ctx.fillStyle = on ? col : hexA(col, hasRef ? 0.3 : 0.25);
    barPath(ctx, x, y, bw, h, Math.min(bw / 2, 4));
    ctx.fill();
    if (showVal) {
      const txt = fmt(v);
      if (txt) {
        ctx.fillStyle = on ? col : ink3;
        ctx.font = FONT(tight ? 8.5 : 9.5, 600);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(txt, cx, y - 3);
      }
    }
  });

  ctx.fillStyle = ink3;
  ctx.font = FONT(9.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const step = slot >= 22 ? 1 : Math.ceil(labels.length / Math.max(8, Math.floor(iw / 28))) || 1;
  labels.forEach((lb, i) => {
    if (!lb || (i % step && i !== labels.length - 1)) return;
    ctx.fillText(lb, padL + slot * (i + 0.5), padT + ih + 4);
  });
}

function barPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function hexA(hex, a) {
  const h = String(hex).trim();
  if (h.startsWith('rgb')) return h.replace(/rgba?\(([^)]+)\)/, (m, p) => `rgba(${p.split(',').slice(0, 3).join(',')},${a})`);
  let c = h.replace('#', '');
  if (c.length === 3) c = c.split('').map(x => x + x).join('');
  const n = parseInt(c, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** 重新绘制（窗口尺寸变化） */
export function autoRedraw(fn) {
  let t;
  const handler = () => { clearTimeout(t); t = setTimeout(fn, 160); };
  window.addEventListener('resize', handler);
  return () => window.removeEventListener('resize', handler);
}