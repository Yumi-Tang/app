/* share.js — 1080×1440 小红书分享图（canvas 绘制，本地生成不上传） */
import { ymd, todayKey, parseYmd, humanDate, WD, weekDates, addDays, catOf, quoteOfDay, clamp } from './util.js';
import { alive, getState, tasksOf, eventsOf, areaProgress, goalProgress, habitRate, habitTargetText, habitStreak, getCheckin, dayCompletion } from './store.js';
import { icon } from './ui.js';

const W = 1080, H = 1440, PAD = 72;
const INK = '#15171C', INK2 = '#6B7078', INK3 = '#A2A7AE', LINE = '#E7E7E1', BG = '#F5F5F2', CARD = '#FFFFFF', ACC = '#E8513C';

const F = (size, weight = 500) => `${weight} ${size}px -apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  for (const ch of String(text)) {
    if (ch === '\n') { lines.push(cur); cur = ''; continue; }
    const test = cur + ch;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = ch; }
    else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

function draw(ctx, text, x, y, { size = 32, weight = 500, color = INK, align = 'left', maxW = 0, lh = 1.5, baseline = 'middle' } = {}) {
  ctx.font = F(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (!maxW) { ctx.fillText(text, x, y); return 1; }
  const lines = wrapText(ctx, text, maxW);
  lines.forEach((ln, i) => ctx.fillText(ln, x, y + i * size * lh));
  return lines.length;
}

function brand(ctx, y, { dark = false } = {}) {
  const c = dark ? 'rgba(255,255,255,.55)' : INK3;
  ctx.font = F(20, 600);
  ctx.fillStyle = c;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.letterSpacing = '4px';
  ctx.fillText('YUMI', PAD, y);
  ctx.restore();
  // 九宫格标记
  const bx = PAD + 92;
  for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 3; c2++) {
    ctx.beginPath();
    ctx.arc(bx + c2 * 10, y - 8 + r * 8, 2, 0, Math.PI * 2);
    ctx.fillStyle = (r === 1 && c2 === 1) ? ACC : c;
    ctx.fill();
  }
}

function header(ctx, { kicker, title, sub }) {
  brand(ctx, PAD);
  let y = PAD + 76;
  if (kicker) { draw(ctx, kicker, PAD, y, { size: 22, weight: 600, color: ACC }); y += 46; }
  draw(ctx, title, PAD, y + 18, { size: 62, weight: 700, color: INK });
  if (sub) draw(ctx, sub, PAD, y + 90, { size: 25, weight: 400, color: INK2 });
  return y + 150;
}

/* ---------------- 模板：今日计划 ---------------- */
function tplToday(ctx, s, opts) {
  const key = opts.date || todayKey();
  const q = quoteOfDay(key);
  const tasks = tasksOf(key);
  const evs = eventsOf(key);
  const done = tasks.filter(t => t.done).length;

  let y = header(ctx, { kicker: WD[parseYmd(key).getDay()] === '日' ? 'SUNDAY' : 'TODAY', title: humanDate(key), sub: `${tasks.length - done} 件待办 · ${evs.length} 段日程` });

  // 金句卡
  const qh = 250;
  ctx.fillStyle = INK;
  rr(ctx, PAD, y, W - PAD * 2, qh, 28); ctx.fill();
  ctx.save();
  rr(ctx, PAD, y, W - PAD * 2, qh, 28); ctx.clip();
  ctx.beginPath(); ctx.arc(W - PAD - 60, y + 40, 120, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(W - PAD - 60, y + 40, 10, W - PAD - 60, y + 40, 120);
  g.addColorStop(0, 'rgba(232,81,60,.55)'); g.addColorStop(1, 'rgba(232,81,60,0)');
  ctx.fillStyle = g; ctx.fill(); ctx.restore();
  draw(ctx, q.k, PAD + 40, y + 54, { size: 19, weight: 500, color: 'rgba(255,255,255,.45)' });
  draw(ctx, `“${q.t}”`, PAD + 40, y + 110, { size: 34, weight: 500, color: '#F7F5F1', maxW: W - PAD * 2 - 80, lh: 1.55 });
  y += qh + 44;

  // 待办
  if (tasks.length) {
    draw(ctx, '待办', PAD, y, { size: 24, weight: 600, color: INK3 });
    y += 40;
    const show = tasks.slice(0, 5);
    show.forEach(t => {
      ctx.beginPath(); rr(ctx, PAD, y - 14, 30, 30, 9);
      if (t.done) { ctx.fillStyle = INK; ctx.fill(); }
      else { ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.stroke(); }
      if (t.done) draw(ctx, '✓', PAD + 15, y + 1, { size: 20, weight: 700, color: '#fff', align: 'center' });
      const label = opts.privacy ? '••••••' : t.title;
      draw(ctx, label, PAD + 48, y, { size: 30, weight: 450, color: t.done ? INK3 : INK, maxW: W - PAD * 2 - 120 });
      if (t.important) { draw(ctx, '重要', W - PAD - 4, y, { size: 20, weight: 600, color: ACC, align: 'right' }); }
      y += 58;
    });
    if (tasks.length > 5) { draw(ctx, `+${tasks.length - 5}`, PAD + 48, y, { size: 22, weight: 500, color: INK3 }); y += 34; }
    y += 18;
  }

  // 日程
  if (evs.length) {
    draw(ctx, '日程', PAD, y, { size: 24, weight: 600, color: INK3 });
    y += 44;
    evs.slice(0, 5).forEach(e => {
      const c = catOf(e.cat);
      ctx.beginPath(); rr(ctx, PAD, y - 18, 5, 36, 3); ctx.fillStyle = c.hex; ctx.fill();
      draw(ctx, `${e.start}`, PAD + 22, y, { size: 26, weight: 600, color: c.hex });
      const label = opts.privacy ? '••••••' : e.title;
      draw(ctx, label, PAD + 128, y, { size: 29, weight: 450, color: INK, maxW: W - PAD * 2 - 140 });
      y += 60;
    });
  }

  // 底部数据条
  const habits = alive('habits').filter(h => !h.archived);
  const ck = habits.filter(h => getCheckin(h.id, key)).length;
  const barY = H - PAD - 96;

  // 本周节奏：7 天打卡点，内容不满时把中段空档用真实数据填上
  const wkTop = barY - 186;
  if (y < wkTop - 40 && habits.length) {
    const days = weekDates(parseYmd(key));
    const cw = (W - PAD * 2) / 7;
    const todayIdx = days.indexOf(key);
    days.forEach((d, i) => {
      const x = PAD + cw * i + cw / 2;
      const wd = WD[parseYmd(d).getDay()];
      const isToday = i === todayIdx;
      draw(ctx, wd, x, wkTop + 30, { size: 19, weight: isToday ? 700 : 500, color: isToday ? ACC : INK3, align: 'center' });
      const any = habits.some(h => getCheckin(h.id, d));
      ctx.beginPath(); ctx.arc(x, wkTop + 84, 15, 0, Math.PI * 2);
      if (any) { ctx.fillStyle = INK; ctx.fill(); }
      else { ctx.strokeStyle = '#DADAD4'; ctx.lineWidth = 2; ctx.stroke(); }
      if (any) draw(ctx, '✓', x, wkTop + 85, { size: 17, weight: 700, color: '#fff', align: 'center' });
      if (isToday && !any) { ctx.beginPath(); ctx.arc(x, wkTop + 84, 21, 0, Math.PI * 2); ctx.strokeStyle = ACC; ctx.lineWidth = 2; ctx.setLineDash([3, 4]); ctx.stroke(); ctx.setLineDash([]); }
    });
    draw(ctx, '本周节奏', PAD, wkTop - 22, { size: 20, weight: 600, color: INK3 });
  }

  ctx.beginPath(); rr(ctx, PAD, barY, W - PAD * 2, 96, 22); ctx.fillStyle = CARD; ctx.fill();
  const cells = [
    { k: '习惯', v: `${ck}/${habits.length}` },
    { k: '待办完成', v: `${done}/${tasks.length}` },
    { k: '日程', v: `${evs.length}` }
  ];
  cells.forEach((c, i) => {
    const x = PAD + (W - PAD * 2) * (i + 0.5) / 3;
    draw(ctx, c.v, x, barY + 40, { size: 34, weight: 700, align: 'center' });
    draw(ctx, c.k, x, barY + 74, { size: 18, weight: 400, color: INK3, align: 'center' });
  });
  draw(ctx, opts.signature || 'Yumi 一格 · 把今天过好', W / 2, H - 34, { size: 19, weight: 400, color: INK3, align: 'center' });
}

/* ---------------- 模板：习惯周报 ---------------- */
function tplHabits(ctx, s, opts) {
  const dates = weekDates(new Date());
  const habits = alive('habits').filter(h => !h.archived).slice(0, 6);
  let y = header(ctx, { kicker: 'HABIT WEEKLY', title: '本周打卡', sub: `${dates[0].slice(5).replace('-', '/')} – ${dates[6].slice(5).replace('-', '/')}` });

  const totalRate = habits.length ? habits.reduce((a, h) => a + habitRate(h, dates), 0) / habits.length : 0;
  draw(ctx, `${Math.round(totalRate * 100)}`, PAD, y + 40, { size: 132, weight: 700, color: INK });
  draw(ctx, '%', PAD + ctx.measureText('000').width * 0.55 + 8, y + 8, { size: 48, weight: 600, color: ACC });
  draw(ctx, '整体完成率', PAD, y + 128, { size: 24, weight: 400, color: INK2 });
  y += 200;

  // 表头
  const nameW = 300, cellW = (W - PAD * 2 - nameW) / 7;
  const wk = ['一', '二', '三', '四', '五', '六', '日'];
  wk.forEach((d, i) => {
    draw(ctx, d, PAD + nameW + cellW * (i + 0.5), y, { size: 22, weight: 500, color: INK3, align: 'center' });
  });
  y += 44;

  habits.forEach(h => {
    draw(ctx, h.name, PAD, y, { size: 28, weight: 500, maxW: nameW - 20 });
    draw(ctx, habitTargetText(h), PAD, y + 30, { size: 18, weight: 400, color: INK3 });
    dates.forEach((d, i) => {
      const on = !!getCheckin(h.id, d);
      const cx = PAD + nameW + cellW * (i + 0.5);
      ctx.beginPath(); ctx.arc(cx, y + 6, 17, 0, Math.PI * 2);
      if (on) { ctx.fillStyle = '#2E9E68'; ctx.fill(); }
      else { ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.stroke(); }
      if (on) draw(ctx, '✓', cx, y + 7, { size: 18, weight: 700, color: '#fff', align: 'center' });
    });
    y += 74;
  });

  // 连续天数
  y += 20;
  const best = habits.map(h => ({ h, s: habitStreak(h.id) })).sort((a, b) => b.s - a.s)[0];
  if (best && best.s > 0) {
    ctx.beginPath(); rr(ctx, PAD, y, W - PAD * 2, 120, 24); ctx.fillStyle = CARD; ctx.fill();
    draw(ctx, '最长连续', PAD + 34, y + 44, { size: 22, weight: 400, color: INK3 });
    draw(ctx, best.h.name, PAD + 34, y + 82, { size: 28, weight: 550 });
    draw(ctx, `${best.s}`, W - PAD - 110, y + 62, { size: 60, weight: 700, align: 'right' });
    draw(ctx, '天', W - PAD - 34, y + 76, { size: 24, weight: 500, color: INK3, align: 'right' });
  }

  draw(ctx, opts.signature || 'Yumi 一格 · 每天回来一次', W / 2, H - 34, { size: 19, weight: 400, color: INK3, align: 'center' });
}

/* ---------------- 模板：九宫格目标 ---------------- */
function tplGoals(ctx, s, opts) {
  let y = header(ctx, { kicker: 'LIFE GRID', title: `${new Date().getFullYear()} 人生九宫格`, sub: s.settings.yearTheme?.text || '' });

  const size = (W - PAD * 2 - 24) / 3;
  const gap = 12;
  const startY = y + 10;
  const all = alive('goals').filter(g => g.status !== 'done');
  for (let i = 0; i < 9; i++) {
    const isCenter = i === 4;
    const col = i % 3, row = Math.floor(i / 3);
    const x = PAD + col * (size + gap), yy = startY + row * (size + gap);
    if (isCenter) {
      ctx.beginPath(); rr(ctx, x, yy, size, size, 22); ctx.fillStyle = INK; ctx.fill();
      draw(ctx, 'YEAR', x + size / 2, yy + size * 0.34, { size: 16, weight: 600, color: 'rgba(255,255,255,.45)', align: 'center' });
      draw(ctx, String(new Date().getFullYear()), x + size / 2, yy + size * 0.55, { size: 40, weight: 700, color: '#fff', align: 'center' });
      draw(ctx, '好好生活', x + size / 2, yy + size * 0.78, { size: 17, weight: 400, color: 'rgba(255,255,255,.6)', align: 'center' });
      continue;
    }
    const cell = i < 4 ? i : i - 1;
    const area = s.settings.areas[cell] || '';
    const rate = areaProgress(cell);
    ctx.beginPath(); rr(ctx, x, yy, size, size, 22); ctx.fillStyle = CARD; ctx.fill();
    draw(ctx, area, x + 24, yy + 36, { size: 22, weight: 550 });
    const gs = all.filter(g => g.cell === cell);
    draw(ctx, gs.length ? gs[0].title : '还没有目标', x + 24, yy + size * 0.55, { size: 16, weight: 400, color: INK3, maxW: size - 48, lh: 1.45 });
    // 进度条
    const bx = x + 24, bw = size - 48, by = yy + size - 44;
    ctx.beginPath(); rr(ctx, bx, by, bw, 6, 3); ctx.fillStyle = '#EFEFEA'; ctx.fill();
    ctx.beginPath(); rr(ctx, bx, by, Math.max(6, bw * (rate / 100)), 6, 3); ctx.fillStyle = ACC; ctx.fill();
    draw(ctx, `${rate}%`, x + size - 24, by - 18, { size: 18, weight: 600, color: INK2, align: 'right' });
  }
  const endY = startY + 3 * size + 2 * gap;
  draw(ctx, opts.signature || 'Yumi 一格 · 九个方向，一次一格', W / 2, Math.min(H - 34, endY + 48), { size: 19, weight: 400, color: INK3, align: 'center' });
}

/* ---------------- 模板：复盘 ---------------- */
function tplReview(ctx, s, opts) {
  const key = opts.date || todayKey();
  const dates = weekDates(parseYmd(key));
  const r = alive('reviews').find(x => x.type === 'day' && x.key === key) || {};
  const dc = dayCompletion(key);
  const rate = dc ? dc.rate : 0;
  const tasks = tasksOf(key);
  const done = tasks.filter(t => t.done).length;

  let y = header(ctx, { kicker: 'REVIEW', title: '今日复盘', sub: humanDate(key) });

  // 三个数字
  const boxW = (W - PAD * 2 - 24) / 3;
  const stats = [
    { k: '习惯完成', v: `${Math.round(rate * 100)}%` },
    { k: '待办完成', v: `${done}/${tasks.length}` },
    { k: '今日心情', v: r.mood ? ['😞', '😐', '🙂', '😌', '🤩'][r.mood - 1] : '—' }
  ];
  stats.forEach((c, i) => {
    const x = PAD + i * (boxW + 12);
    ctx.beginPath(); rr(ctx, x, y, boxW, 150, 22); ctx.fillStyle = CARD; ctx.fill();
    draw(ctx, c.v, x + boxW / 2, y + 62, { size: 40, weight: 700, align: 'center' });
    draw(ctx, c.k, x + boxW / 2, y + 112, { size: 18, weight: 400, color: INK3, align: 'center' });
  });
  y += 196;

  // 感恩
  draw(ctx, 'G R A T I T U D E', PAD, y, { size: 18, weight: 600, color: ACC });
  y += 42;
  draw(ctx, '今天值得感恩的', PAD, y, { size: 34, weight: 600 });
  y += 52;
  const grats = (r.gratitude || []).filter(g => g.text).slice(0, 4);
  if (grats.length) {
    grats.forEach((g, i) => {
      draw(ctx, `${i + 1}`, PAD, y, { size: 22, weight: 700, color: ACC });
      y += draw(ctx, g.text, PAD + 40, y, { size: 28, weight: 400, color: INK, maxW: W - PAD * 2 - 60, lh: 1.5 }) * 42 + 16;
    });
  } else {
    draw(ctx, '还没有记录，今晚写三件小事试试。', PAD + 40, y + 8, { size: 26, weight: 400, color: INK3 });
    y += 60;
  }

  // 碎碎念
  if (r.notes) {
    y += 18;
    draw(ctx, '碎碎念', PAD, y, { size: 22, weight: 600, color: INK3 });
    y += 34;
    y += draw(ctx, r.notes, PAD, y + 14, { size: 26, weight: 400, color: INK2, maxW: W - PAD * 2, lh: 1.6 }) * 40;
  }

  // 底部条
  const barY = H - PAD - 96;
  // 内容太少时，用一句金句把空档填上，排版不空
  if (!grats.length) {
    const q = quoteOfDay(key);
    const avail = barY - 28 - (y + 26);
    const qh = Math.min(340, avail);
    const qy = y + 26 + Math.max(0, (avail - qh) / 2);
    if (qh >= 150) {
      ctx.fillStyle = INK;
      rr(ctx, PAD, qy, W - PAD * 2, qh, 28); ctx.fill();
      ctx.save();
      rr(ctx, PAD, qy, W - PAD * 2, qh, 28); ctx.clip();
      const gx = W - PAD - 60, gy = qy + 40;
      const g2 = ctx.createRadialGradient(gx, gy, 10, gx, gy, 140);
      g2.addColorStop(0, 'rgba(232,81,60,.5)'); g2.addColorStop(1, 'rgba(232,81,60,0)');
      ctx.beginPath(); ctx.arc(gx, gy, 140, 0, Math.PI * 2); ctx.fillStyle = g2; ctx.fill();
      ctx.restore();
      draw(ctx, q.k, PAD + 40, qy + qh / 2 - 40, { size: 18, weight: 500, color: 'rgba(255,255,255,.45)' });
      draw(ctx, `“${q.t}”`, PAD + 40, qy + qh / 2 + 14, { size: 32, weight: 500, color: '#F7F5F1', maxW: W - PAD * 2 - 80, lh: 1.55 });
    }
  }

  ctx.beginPath(); rr(ctx, PAD, barY, W - PAD * 2, 96, 22); ctx.fillStyle = CARD; ctx.fill();
  draw(ctx, '继续就好，慢慢也算前进。', W / 2, barY + 48, { size: 24, weight: 400, color: INK2, align: 'center' });
  draw(ctx, opts.signature || 'Yumi 一格', W / 2, H - 34, { size: 19, weight: 400, color: INK3, align: 'center' });
}

/* ---------------- 入口 ---------------- */
export const TEMPLATES = [
  { id: 'today', name: '今日计划', desc: '3:4 竖图' },
  { id: 'habits', name: '习惯周报', desc: '3:4 竖图' },
  { id: 'goals', name: '九宫格目标', desc: '3:4 竖图' },
  { id: 'review', name: '今日复盘', desc: '3:4 竖图' }
];

export function renderShare(kind, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  // 细网格纹理
  ctx.strokeStyle = 'rgba(0,0,0,.022)';
  ctx.lineWidth = 1;
  for (let i = 0; i < W; i += 60) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, H); ctx.stroke(); }
  for (let j = 0; j < H; j += 60) { ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(W, j); ctx.stroke(); }

  const s = getState();
  if (kind === 'today') tplToday(ctx, s, opts);
  else if (kind === 'habits') tplHabits(ctx, s, opts);
  else if (kind === 'goals') tplGoals(ctx, s, opts);
  else tplReview(ctx, s, opts);
  return canvas;
}

export function downloadCanvas(canvas, name = 'yumi.png') {
  canvas.toBlob(blob => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }, 'image/png', 0.94);
}