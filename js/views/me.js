/* me.js — 我的：账号、入口、概览 */
import { getState, subscribe, alive } from '../core/store.js';
import * as sync from '../core/sync.js';
import { icon, esc } from '../core/ui.js';
import { humanDate, todayKey, ymd, addDays, APP_VERSION } from '../core/util.js';

let unsub = null;
let unsubStatus = null;
let lastStatus = '';

/* 一次遍历所有打卡，算最长连胜（比逐条 findById 快很多） */
function bestStreak(habits, checkins) {
  if (!habits.length || !checkins.length) return 0;
  const byHabit = new Map();
  for (const c of checkins) {
    const set = byHabit.get(c.habitId);
    if (set) set.add(c.date); else byHabit.set(c.habitId, new Set([c.date]));
  }
  const t = new Date();
  const today = todayKey();
  const yesterday = ymd(addDays(t, -1));
  let best = 0;
  for (const h of habits) {
    const set = byHabit.get(h.id);
    if (!set) continue;
    let d = set.has(today) ? t : (set.has(yesterday) ? addDays(t, -1) : null);
    if (!d) continue;
    let n = 0;
    while (n < 400 && set.has(ymd(d))) { n++; d = addDays(d, -1); }
    if (n > best) best = n;
  }
  return best;
}

function render(root) {
  const s = getState();
  const st = sync.getStatus();
  const user = st.user;
  const checkins = alive('checkins');
  const habits = alive('habits').filter(h => !h.archived);
  const best = bestStreak(habits, checkins);
  const reviews = alive('reviews');
  const days = Math.max(1, Math.round((Date.now() - (s.meta.createdAt || Date.now())) / 86400000));

  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">${humanDate(todayKey())}</div>
      <h1>我的</h1>
    </div>
    <button class="icon-btn" data-go="settings">${icon('settings', 18)}</button>
  </div>

  <div class="page stack">
    <div class="card">
      <div class="row" style="gap:14px">
        <div style="width:52px;height:52px;border-radius:16px;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-size:20px;font-weight:600">
          ${esc((s.profile.name || user?.email || 'Y').slice(0, 1).toUpperCase())}
        </div>
        <div class="grow">
          <b style="font-size:16px">${esc(s.profile.name || (user ? user.email.split('@')[0] : '本地用户'))}</b>
          <div class="tiny dim" style="margin-top:3px">
            ${user ? esc(user.email) : '未登录 · 数据只在本机'}
          </div>
        </div>
        <button class="btn-pill" data-go="settings">
          ${icon(user ? 'cloud' : 'lock', 13)} ${user ? (st.status === 'synced' ? '已同步' : '同步中') : '开启同步'}
        </button>
      </div>
      <div class="hr" style="margin:14px 0"></div>
      <div class="row" style="justify-content:space-between;text-align:center">
        <div class="grow"><div class="tiny dim">使用</div><b class="num">${days}<small class="tiny dim"> 天</small></b></div>
        <div class="grow"><div class="tiny dim">最长连胜</div><b class="num">${best}<small class="tiny dim"> 天</small></b></div>
        <div class="grow"><div class="tiny dim">打卡</div><b class="num">${checkins.length}</b></div>
        <div class="grow"><div class="tiny dim">复盘</div><b class="num">${reviews.filter(r => r.type === 'day').length}</b></div>
      </div>
    </div>

    <div class="list">
      <button class="li" data-go="anniversary">
        <div class="ic">${icon('heart', 16)}</div>
        <div class="bd"><b>纪念日</b><span>${alive('anniversaries').length} 个重要的日子</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      <button class="li" data-go="timer">
        <div class="ic">${icon('timer', 16)}</div>
        <div class="bd"><b>运动倒计时</b><span>一半提醒 · 最后 10 秒倒数</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      <button class="li" data-go="body">
        <div class="ic">${icon('body', 16)}</div>
        <div class="bd"><b>身体变化</b><span>体重、围度目标与趋势</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      <button class="li" data-go="share">
        <div class="ic">${icon('share', 16)}</div>
        <div class="bd"><b>生成分享图</b><span>3:4 竖图，直接发小红书</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      <button class="li" data-go="review">
        <div class="ic">${icon('review', 16)}</div>
        <div class="bd"><b>复盘与统计</b><span>周复盘、月复盘、数据图表</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      <button class="li" data-go="settings">
        <div class="ic">${icon('settings', 16)}</div>
        <div class="bd"><b>设置</b><span>账号、同步、外观、数据</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
    </div>

    <div class="card flat">
      <div class="card-title" style="margin-bottom:6px"><i class="dot"></i>一句话</div>
      <p class="small muted" style="line-height:1.8">这个 App 只做一件事：让你每天回来一次。<br/>数据是你的，随时可以导出带走。</p>
    </div>

    <p class="tiny dim center" style="padding:4px 0">Yumi · 一格 v${APP_VERSION}</p>
  </div>`;

  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { location.hash = '#/' + b.dataset.go; });
  unsubStatus && unsubStatus();
  lastStatus = st.status;
  unsubStatus = sync.onStatus(ns => {
    if (!ns || ns.status === lastStatus) return;
    lastStatus = ns.status;
    render(root);
  });
}

export function mount(root) {
  render(root);
  let pending = false;
  unsub = subscribe(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!root.isConnected) return;
      render(root);
    });
  });
  return () => { unsub && unsub(); unsubStatus && unsubStatus(); };
}

export const meta = { title: '我的', nav: 'me' };