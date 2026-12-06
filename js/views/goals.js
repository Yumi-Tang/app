/* goals.js — 人生九宫格目标管理 */
import { getState, subscribe, alive, areaProgress, goalProgress, patchSettings, patch, remove, upsert, mk } from '../core/store.js';
import { icon, toast, openSheet, esc, promptDialog, confirmDialog, ringSVG } from '../core/ui.js';
import { goalSheet } from './forms.js';
import { clamp } from '../core/util.js';

const AREA_COLORS = ['#3D6FE5', '#F0803C', '#2E9E68', '#E45C86', '#7B61FF', '#5B7C99', '#C98A16', '#E8513C'];
const POS = [0, 1, 2, 3, 5, 6, 7, 8]; // 九个格子中除中心外的位置
let unsub = null;

function render(root) {
  const s = getState();
  const areas = s.settings.areas;
  const goals = alive('goals').filter(g => g.status !== 'done');
  const scores = areas.map((_, i) => areaProgress(i));
  const avg = Math.round(scores.reduce((a, b) => a + b, 0) / areas.length);
  const doneCount = alive('goals').filter(g => g.status === 'done').length;
  const theme = s.settings.yearTheme || { year: new Date().getFullYear(), text: '' };

  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">LIFE GRID · ${theme.year}</div>
      <h1>人生九宫格</h1>
      <div class="sub">八个方向，一个年度主题</div>
    </div>
    <button class="icon-btn" data-edit-theme>${icon('edit', 17)}</button>
  </div>

  <div class="page stack">
    <div class="card">
      <div class="row" style="gap:16px">
        <div class="ring-wrap" style="width:78px;height:78px">
          ${ringSVG(78, 7, avg / 100, 'var(--accent)')}
          <div class="ring-txt"><b class="num">${avg}%</b><span>总进度</span></div>
        </div>
        <div class="grow">
          <div class="row" style="gap:18px">
            <div><div class="tiny dim">进行中</div><b class="num" style="font-size:19px">${goals.length}</b></div>
            <div><div class="tiny dim">已完成</div><b class="num" style="font-size:19px">${doneCount}</b></div>
            <div><div class="tiny dim">最强领域</div><b class="num" style="font-size:19px">${areas[scores.indexOf(Math.max(...scores))] || '—'}</b></div>
          </div>
          <p class="tiny dim" style="margin-top:6px">进度由关键结果自动计算，没有关键结果时用滑杆手动推进。</p>
        </div>
      </div>
    </div>

    <div class="g9">
      ${[0, 1, 2, 3, 4, 5, 6, 7, 8].map(pos => {
    if (pos === 4) {
      return `<button class="cell center" data-cell="center">
          <div class="cn">YEAR THEME</div>
          <div class="cc">${esc(theme.text || '写下今年的主题')}</div>
          <div class="cy">${theme.year}</div>
        </button>`;
    }
    const idx = POS.indexOf(pos);
    const score = scores[idx] || 0;
    const gs = goals.filter(g => g.cell === idx);
    const shown = gs.slice(0, 3);
    return `<button class="cell" data-cell="${idx}">
        <div class="cn"><i style="background:${AREA_COLORS[idx]}"></i>${esc(areas[idx])}
          <span class="pct num" style="color:${AREA_COLORS[idx]}">${score}%</span>
        </div>
        <div class="goals-mini">
          ${shown.length ? shown.map(g => `
            <div class="gl"><i style="background:${AREA_COLORS[idx]}"></i>
              <span class="gt">${esc(g.title)}</span>
              <span class="gp num">${Math.round(goalProgress(g))}%</span>
            </div>`).join('') : `<div class="gempty">还没有目标</div>`}
          ${gs.length > shown.length ? `<div class="gmore">还有 ${gs.length - shown.length} 个目标</div>` : ''}
        </div>
        <div class="cell-bar"><i style="width:${clamp(score)}%;background:${AREA_COLORS[idx]}"></i></div>
      </button>`;
  }).join('')}
    </div>

    <div class="card flat">
      <div class="row-between">
        <div>
          <div class="card-title" style="margin:0"><i class="dot"></i>怎么用</div>
          <p class="tiny dim" style="margin-top:6px;line-height:1.7">
            每格放 1–3 个目标；目标写"能被判断完成"的样子；<br/>
            每周看一眼，把关键结果勾掉一格。
          </p>
        </div>
        <button class="btn-pill" data-add-goal="0">${icon('plus', 13)} 加目标</button>
      </div>
    </div>
  </div>`;

  wire(root);
}

function wire(root) {
  root.querySelectorAll('[data-cell]').forEach(b => b.onclick = () => {
    if (b.dataset.cell === 'center') return editTheme(root);
    areaSheet(+b.dataset.cell);
  });
  root.querySelector('[data-edit-theme]')?.addEventListener('click', () => editTheme(root));
  root.querySelector('[data-add-goal]')?.addEventListener('click', () => goalSheet({ cell: 0 }));
}

async function editTheme(root) {
  const s = getState();
  const theme = s.settings.yearTheme || {};
  const v = await promptDialog({ title: '今年的一句话主题', label: '主题', value: theme.text || '', placeholder: '例如：稳住，把重要的做完' });
  if (v == null) return;
  patchSettings({ yearTheme: { year: theme.year || new Date().getFullYear(), text: v } });
  toast('主题已更新');
  render(root);
}

function areaSheet(cell) {
  const s = getState();
  const title = s.settings.areas[cell];
  const goals = alive('goals').filter(g => g.cell === cell);
  const sh = openSheet({
    title: `${title} · 目标`,
    sub: goals.length ? `${goals.length} 个目标 · 平均进度 ${areaProgress(cell)}%` : '还没有目标',
    body: `<div class="stack-sm" data-list>
      ${goals.length ? goals.map(g => `
        <div class="card flat" data-g="${g.id}" style="padding:13px">
          <div class="row-between" style="gap:8px">
            <b class="small grow" style="font-weight:550">${esc(g.title)}</b>
            <span class="tiny num" style="color:var(--accent)">${Math.round(goalProgress(g))}%</span>
          </div>
          <div class="bar" style="margin-top:8px"><i style="width:${goalProgress(g)}%"></i></div>
          ${g.krs?.length ? `<div class="stack-sm" style="margin-top:8px">
            ${g.krs.map(k => `<div class="row tiny" style="gap:6px;color:${k.done ? 'var(--ink-3)' : 'var(--ink-2)'}">
              <span style="width:13px;height:13px;border-radius:4px;border:1.2px solid var(--line);display:grid;place-items:center;${k.done ? 'background:var(--ok);border-color:var(--ok);color:#fff' : ''};font-size:9px">${k.done ? '✓' : ''}</span>
              <span class="${k.done ? '' : ''}" style="${k.done ? 'text-decoration:line-through' : ''}">${esc(k.text)}</span>
            </div>`).join('')}
          </div>` : ''}
          ${g.due ? `<div class="tiny dim" style="margin-top:8px">截止 ${g.due}</div>` : ''}
        </div>`).join('') : `<div class="empty"><b>这一格还空着</b>先写一个今年想推进的事</div>`}
    </div>`,
    foot: `<button class="btn" data-rename>改领域名</button><button class="btn primary" data-add>+ 新目标</button>`
  });
  sh.el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { sh.close(); goalSheet({ cell, id: b.dataset.g }); });
  sh.el.querySelector('[data-add]').onclick = () => { sh.close(); goalSheet({ cell }); };
  sh.el.querySelector('[data-rename]').onclick = async () => {
    const v = await promptDialog({ title: '修改领域名称', label: '名称', value: title });
    if (!v) return;
    const st = getState();
    const areas = [...st.settings.areas];
    areas[cell] = v;
    patchSettings({ areas });
    sh.close(); toast('已改名');
  };
}

export function mount(root) {
  render(root);
  unsub = subscribe(() => render(root));
  return () => unsub && unsub();
}

export const meta = { title: '目标', nav: 'goals' };