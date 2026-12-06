/* anniversary.js — 纪念日 */
import { subscribe, alive, annivInfo, patch, remove } from '../core/store.js';
import { icon, toast, esc } from '../core/ui.js';
import { annivSheet } from './forms.js';
import { parseYmd, todayKey, humanDate } from '../core/util.js';

let unsub = null;

const TYPE_LABEL = { countup: '正数', countdown: '倒数', yearly: '每年' };

function render(root) {
  const list = alive('anniversaries').map(a => ({ a, info: annivInfo(a) }))
    .sort((x, y) => {
      if (x.a.pinned !== y.a.pinned) return y.a.pinned - x.a.pinned;
      const xx = x.info.direction === 'countdown' ? x.info.days : 10000 - x.info.days;
      const yy = y.info.direction === 'countdown' ? y.info.days : 10000 - y.info.days;
      return xx - yy;
    });
  const soon = list.filter(x => x.info.direction === 'countdown' && x.info.days <= 7);

  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">ANNIVERSARY</div>
      <h1>纪念日</h1>
      <div class="sub">${list.length} 个日子${soon.length ? ` · ${soon.length} 个在 7 天内` : ''}</div>
    </div>
    <button class="icon-btn accent" data-add>${icon('plus', 20)}</button>
  </div>
  <div class="page stack">
    ${list.length ? list.map(({ a, info }) => {
    const isToday = info.direction === 'countdown' && info.days === 0;
    const isSoon = info.direction === 'countdown' && info.days <= 7;
    return `<button class="anniv ${isSoon ? 'soon' : ''}" data-id="${a.id}" style="${isToday ? 'background:var(--surface);box-shadow:0 0 0 2px var(--accent)' : ''}">
        <div class="ic" style="background:${a.color || '#E8513C'}">${icon(a.type === 'yearly' ? 'calendar' : a.type === 'countdown' ? 'clock' : 'heart', 18)}</div>
        <div class="bd">
          <b>${esc(a.title)}${a.pinned ? ' <span style="font-size:10px;color:var(--accent)">置顶</span>' : ''}</b>
          <span>${a.date.replace(/-/g, '.')} · ${TYPE_LABEL[a.type] || '正数'}</span>
        </div>
        <div class="dg">
          <b class="num">${Math.abs(info.days)}</b><em>天</em>
          <span>${isToday ? '就是今天' : info.label}</span>
        </div>
      </button>`;
  }).join('') : `<div class="empty"><b>还没有纪念日</b>生日、在一起的日子、第一次出发的日子</div>`}

    <div class="card flat">
      <div class="card-title" style="margin-bottom:8px"><i class="dot"></i>说明</div>
      <p class="tiny dim" style="line-height:1.8">
        · 正数：从那天开始，已经过了多少天<br/>
        · 倒数：距离那天还有多少天<br/>
        · 每年循环：生日、周年这类日期，自动算下一次
      </p>
    </div>
  </div>`;

  root.querySelector('[data-add]').onclick = () => annivSheet({});
  root.querySelectorAll('[data-id]').forEach(b => b.onclick = () => annivSheet({ id: b.dataset.id }));
}

export function mount(root) {
  render(root);
  unsub = subscribe(() => render(root));
  return () => unsub && unsub();
}

export const meta = { title: '纪念日', nav: '' };