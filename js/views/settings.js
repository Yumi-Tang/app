/* settings.js — 账号 / 云同步 / 外观 / 数据 / 隐私 */
import { getState, patchSettings, patchProfile, exportJSON, importJSON, resetAll, getScope, listSnapshots, restoreSnapshot } from '../core/store.js';
import * as sync from '../core/sync.js';
import { icon, toast, esc, openSheet, confirmDialog, promptDialog } from '../core/ui.js';
import { applyTheme, applyStyle, STYLES } from '../core/theme.js';
import { todayKey, APP_VERSION } from '../core/util.js';

let unsubStatus = null;
let rootEl = null;

/* Android / Chrome 的安装事件需要在页面启动时就开始监听 */
let installEvent = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
window.addEventListener('appinstalled', () => { installEvent = null; });

const themeName = v => v === 'dark' ? '深色' : v === 'light' ? '浅色' : '跟随系统';
const styleName = v => (STYLES.find(x => x.v === v) || STYLES[0]).n;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const fmtAt = at => {
  const d = new Date(at);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const STATUS_TEXT = {
  local: '仅本机',
  idle: '待同步',
  syncing: '同步中…',
  synced: '已同步',
  error: '同步失败'
};

function render(root) {
  rootEl = root;
  const s = getState();
  const st = sync.getStatus();
  const user = st.user;
  const cfg = sync.getConfig();

  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">SETTINGS</div>
      <h1>设置</h1>
      <div class="sub">账号、同步与数据</div>
    </div>
    <button class="icon-btn ghost" data-back>${icon('left', 18)}</button>
  </div>

  <div class="page stack">
    <div class="card">
      <div class="row" style="gap:14px">
        <div style="width:52px;height:52px;border-radius:16px;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-size:19px;font-weight:600">
          ${esc((s.profile.name || user?.email || 'Y').slice(0, 1).toUpperCase())}
        </div>
        <div class="grow">
          <b>${esc(s.profile.name || (user ? user.email.split('@')[0] : '本地用户'))}</b>
          <div class="tiny dim" style="margin-top:2px">${user ? esc(user.email) : '数据只在这台设备上'}</div>
        </div>
        <span class="chip" style="pointer-events:none;font-size:11px">
          <i class="cdot" style="background:${st.status === 'synced' ? 'var(--ok)' : st.status === 'error' ? 'var(--accent)' : 'var(--ink-3)'}"></i>
          ${STATUS_TEXT[st.status] || st.status}
        </span>
      </div>
      <div class="row" style="margin-top:14px;gap:8px">
        <button class="btn sm grow" data-rename>改昵称</button>
        ${user ? `<button class="btn sm grow" data-logout>退出登录</button>` : ''}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title"><i class="dot"></i>云同步</div>
        <span class="tiny dim">${cfg.builtin ? '已内置' : cfg.url ? '已配置' : '未配置'}</span></div>
      ${!cfg.builtin && (!cfg.url || !user) ? `
        <div class="field"><label>Supabase 项目 URL</label>
          <input class="input" data-cfg="url" value="${esc(cfg.url)}" placeholder="https://xxxx.supabase.co" /></div>
        <div class="field" style="margin-top:10px"><label>anon public key</label>
          <input class="input" data-cfg="key" value="${esc(cfg.key)}" placeholder="eyJhbGciOi..." /></div>
        <div class="row" style="margin-top:12px;gap:8px">
          <button class="btn sm" data-test>测试连接</button>
          <button class="btn sm primary" data-savecfg>保存配置</button>
        </div>
      ` : ''}
      ${!cfg.url ? `
        <p class="tiny dim" style="line-height:1.8">还没有连接云同步。部署时把 Supabase 的 URL 与 anon key 填进 <b>js/core/env.js</b>，用户打开即可直接登录；也可以先用上面的手动配置试用。</p>
      ` : ''}
      ${cfg.url && !user ? `
        <div class="hr" style="margin:16px 0"></div>
        <div class="field"><label>邮箱</label><input class="input" type="email" data-a="email" placeholder="you@example.com" /></div>
        <div class="field" style="margin-top:10px"><label>密码（至少 6 位）</label><input class="input" type="password" data-a="pwd" placeholder="••••••" /></div>
        <div class="row" style="margin-top:12px;gap:8px">
          <button class="btn sm grow primary" data-login>登录</button>
          <button class="btn sm grow" data-signup>注册</button>
        </div>
        <p class="tiny dim" style="margin-top:10px;line-height:1.7">登录后数据跟着账号走，换设备登录即可看到全部记录。</p>
      ` : ''}
      ${user ? `
        <div class="row-between" style="padding:6px 0">
          <span class="small muted">上次同步</span>
          <span class="small num">${STATUS_TEXT[st.status] || '—'}</span>
        </div>
        <button class="btn sm block" style="margin-top:6px" data-sync>${icon('refresh', 15)} 立即同步</button>
        ${st.errorMsg ? `<p class="tiny" style="color:var(--accent);margin-top:8px">${esc(st.errorMsg)}</p>` : ''}
      ` : ''}
    </div>

    <div class="list">
      <button class="li" data-item="theme">
        <div class="ic">${icon('sparkle', 16)}</div>
        <div class="bd"><b>外观</b><span>明暗模式 + 4 种主题风格</span></div>
        <div class="rt">${themeName(s.settings.theme)} · ${styleName(s.settings.style)}</div>
      </button>
      <button class="li" data-item="export">
        <div class="ic">${icon('download', 16)}</div>
        <div class="bd"><b>导出数据</b><span>一份完整 JSON，自己保存</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      <button class="li" data-item="import">
        <div class="ic">${icon('upload', 16)}</div>
        <div class="bd"><b>导入数据</b><span>从备份恢复（会合并到当前）</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      <button class="li" data-item="snapshots">
        <div class="ic">${icon('clock', 16)}</div>
        <div class="bd"><b>数据恢复</b><span>本机自动快照，回滚到之前的版本</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      ${user && cfg.url ? `
      <button class="li" data-item="history">
        <div class="ic">${icon('cloud', 16)}</div>
        <div class="bd"><b>云端历史</b><span>最近 20 次云端版本，可回滚</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>` : ''}
      <button class="li" data-item="clear">
        <div class="ic" style="color:var(--accent)">${icon('trash', 16)}</div>
        <div class="bd"><b style="color:var(--accent)">清空本机数据</b><span>云端不受影响，可重新同步拉回</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>
      ${!isStandalone() ? `
      <button class="li" data-item="install">
        <div class="ic">${icon('download', 16)}</div>
        <div class="bd"><b>安装到手机桌面</b><span>像 App 一样全屏使用，离线也能打开</span></div>
        <div class="rt">${icon('right', 16)}</div>
      </button>` : ''}
    </div>

    <div class="card flat">
      <div class="card-title" style="margin-bottom:8px"><i class="dot"></i>隐私</div>
      <p class="tiny dim" style="line-height:1.85">
        · 数据默认存在本机浏览器，开启云同步后写入<b>你自己的</b> Supabase 项目，行级权限只允许本人读写。<br/>
        · 不接入任何统计 SDK；分享图在本地生成，不上传。<br/>
        · 本机每小时自动留一份快照（保留 3 份），崩溃或误删可在这里回滚。<br/>
        · 换设备登录同一账号即可看到全部数据；退出登录后本机不再保留该账号数据。
      </p>
    </div>

    <p class="tiny dim center" style="padding:8px 0 4px">Yumi · 一格 &nbsp;v${APP_VERSION} &nbsp;·&nbsp; 数据版本 ${s.schema}</p>
  </div>`;

  wire(root);
  unsubStatus && unsubStatus();
  unsubStatus = sync.onStatus(() => { if (rootEl) render(rootEl); });
}

function wire(root) {
  root.querySelector('[data-back]').onclick = () => history.back();

  root.querySelector('[data-rename]')?.addEventListener('click', async () => {
    const s = getState();
    const v = await promptDialog({ title: '改昵称', label: '昵称', value: s.profile.name || '', placeholder: '怎么称呼你' });
    if (v) { patchProfile({ name: v }); toast('已更新'); }
  });

  root.querySelectorAll('[data-cfg]').forEach(el => el.addEventListener('change', () => {
    const url = root.querySelector('[data-cfg="url"]')?.value || '';
    const key = root.querySelector('[data-cfg="key"]')?.value || '';
    sync.saveConfig(url, key);
  }));

  root.querySelector('[data-savecfg]')?.addEventListener('click', () => {
    const url = root.querySelector('[data-cfg="url"]')?.value || '';
    const key = root.querySelector('[data-cfg="key"]')?.value || '';
    if (!url || !key) { toast('URL 和 key 都要填'); return; }
    sync.saveConfig(url, key);
    toast('已保存配置'); render(rootEl);
  });

  root.querySelector('[data-test]')?.addEventListener('click', async () => {
    const url = root.querySelector('[data-cfg="url"]')?.value || '';
    const key = root.querySelector('[data-cfg="key"]')?.value || '';
    try { await sync.testConnection(url, key); toast('连接正常'); }
    catch (e) { toast(e.message || '连接失败'); }
  });

  const auth = { email: '', pwd: '' };
  root.querySelectorAll('[data-a]').forEach(el => el.addEventListener('input', () => { auth[el.dataset.a] = el.value.trim(); }));

  root.querySelector('[data-login]')?.addEventListener('click', async () => {
    if (!auth.email || !auth.pwd) { toast('填邮箱和密码'); return; }
    try { await sync.signIn(auth.email, auth.pwd); toast('已登录，正在同步'); render(rootEl); }
    catch (e) { toast(e.message); }
  });
  root.querySelector('[data-signup]')?.addEventListener('click', async () => {
    if (!auth.email || !auth.pwd) { toast('填邮箱和密码'); return; }
    try {
      const r = await sync.signUp(auth.email, auth.pwd);
      if (r.confirmed) { toast('注册成功，正在同步'); render(rootEl); }
      else toast('注册成功，请先去邮箱点确认链接，再回来登录');
    } catch (e) { toast(e.message); }
  });
  root.querySelector('[data-logout]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '退出登录', text: '本机会切换到本地空间，云端数据保留', ok: '退出' })) {
      sync.signOut(); toast('已退出'); location.hash = '#/me';
    }
  });
  root.querySelector('[data-sync]')?.addEventListener('click', async () => {
    try { await sync.syncNow(); toast('同步完成'); } catch (e) { toast(e.message); }
  });

  root.querySelectorAll('[data-item]').forEach(b => b.onclick = () => {
    const k = b.dataset.item;
    if (k === 'theme') themeSheet();
    if (k === 'export') doExport();
    if (k === 'import') doImport();
    if (k === 'snapshots') snapshotSheet();
    if (k === 'history') historySheet();
    if (k === 'clear') doClear();
    if (k === 'install') doInstall();
  });
}

function themeSheet() {
  const s = getState();
  const cur = s.settings.style || 'classic';
  const sh = openSheet({
    title: '外观',
    body: `<div class="stack-sm">
      <p class="tiny dim" style="padding:2px 2px 0">明暗</p>
      ${[['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']].map(([v, n]) => `
        <button class="li" data-mode-v="${v}"><div class="bd"><b>${n}</b></div>
        <div class="rt">${s.settings.theme === v ? icon('check', 18) : ''}</div></button>`).join('')}
      <p class="tiny dim" style="padding:10px 2px 0">风格</p>
      ${STYLES.map(t => `
        <button class="li" data-style-v="${t.v}"><div class="bd"><b>${t.n}</b><span>${t.d}</span></div>
        <div class="rt">${cur === t.v ? icon('check', 18) : ''}</div></button>`).join('')}
    </div>`
  });
  sh.el.querySelectorAll('[data-mode-v]').forEach(b => b.onclick = () => {
    patchSettings({ theme: b.dataset.modeV });
    applyTheme(b.dataset.modeV);
    sh.close(); toast('已切换');
    if (rootEl) render(rootEl);
  });
  sh.el.querySelectorAll('[data-style-v]').forEach(b => b.onclick = () => {
    patchSettings({ style: b.dataset.styleV });
    applyStyle(b.dataset.styleV);
    sh.close(); toast('已切换');
    if (rootEl) render(rootEl);
  });
}

function doExport() {
  const blob = new Blob([exportJSON()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `yumi-backup-${todayKey()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('已导出备份');
}

function doImport() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (await confirmDialog({ title: '导入数据', text: '会和当前数据合并，不覆盖已有的较新记录', ok: '导入' })) {
        try { importJSON(reader.result); toast('导入完成'); }
        catch (e) { toast('文件格式不正确'); }
      }
    };
    reader.readAsText(f);
  };
  input.click();
}

async function doClear() {
  if (await confirmDialog({ title: '清空本机数据', text: '本机所有记录会被删除，云端数据保留。确定吗？', ok: '清空', danger: true })) {
    resetAll(); toast('已清空本机');
  }
}

/* ---------------- 本机快照回滚 ---------------- */
function snapshotSheet() {
  const list = listSnapshots();
  const body = list.length ? `<div class="stack-sm">
    ${list.map(s => `<button class="li" data-snap="${s.at}">
      <div class="ic">${icon('clock', 16)}</div>
      <div class="bd"><b>${fmtAt(s.at)}</b><span>${esc(s.reason)} · ${s.items} 条记录</span></div>
      <div class="rt">恢复${icon('right', 16)}</div>
    </button>`).join('')}
  </div>` : `<p class="tiny dim center" style="padding:20px 0;line-height:1.8">还没有快照。<br/>App 会每 10 分钟最多留一份，保留最近 3 份。</p>`;
  const sh = openSheet({ title: '数据恢复', sub: '恢复前会先给当前数据留一份快照', body });
  sh.el.querySelectorAll('[data-snap]').forEach(b => b.onclick = async () => {
    const at = Number(b.dataset.snap);
    if (!await confirmDialog({ title: '恢复到这份快照', text: `将回到 ${fmtAt(at)} 的数据，当前数据会先备份。`, ok: '恢复' })) return;
    try {
      restoreSnapshot(at);
      sh.close(); toast('已恢复');
      if (rootEl) render(rootEl);
    } catch (e) { toast(e.message || '恢复失败'); }
  });
}

/* ---------------- 云端历史回滚 ---------------- */
function historySheet() {
  const sh = openSheet({ title: '云端历史', sub: '每次覆盖云端前自动留存，保留最近 20 份', body: `<p class="tiny dim center" style="padding:20px 0">加载中…</p>` });
  sync.listHistory().then(rows => {
    if (!sh.el.isConnected) return;
    if (!rows.length) {
      sh.body.innerHTML = `<p class="tiny dim center" style="padding:20px 0;line-height:1.8">还没有云端历史。<br/>下次同步覆盖旧数据时会自动留存。</p>`;
      return;
    }
    sh.body.innerHTML = `<div class="stack-sm">${rows.map(r => `
      <button class="li" data-his="${r.id}">
        <div class="ic">${icon('cloud', 16)}</div>
        <div class="bd"><b>${fmtAt(new Date(r.created_at).getTime())}</b><span>云端版本 #${r.id}</span></div>
        <div class="rt">恢复${icon('right', 16)}</div>
      </button>`).join('')}</div>`;
    sh.body.querySelectorAll('[data-his]').forEach(b => b.onclick = async () => {
      if (!await confirmDialog({ title: '恢复云端版本', text: '会用这一版覆盖当前数据，并先在本机留一份快照。', ok: '恢复' })) return;
      try {
        await sync.restoreHistory(b.dataset.his);
        sh.close(); toast('已恢复'); render(rootEl);
      } catch (e) { toast(e.message || '恢复失败'); }
    });
  }).catch(e => {
    if (!sh.el.isConnected) return;
    sh.body.innerHTML = `<p class="tiny" style="color:var(--accent)">${esc(e.message || '读取失败')}</p>`;
  });
}

/* ---------------- 安装到桌面 ---------------- */
async function doInstall() {
  if (installEvent) {
    try {
      installEvent.prompt();
      const r = await installEvent.userChoice;
      installEvent = null;
      toast(r?.outcome === 'accepted' ? '正在安装…' : '已取消');
    } catch { installEvent = null; }
    return;
  }
  const text = isIOS()
    ? '在 Safari 里点底部的「分享」按钮 → 向下找到「添加到主屏幕」→ 点「添加」。<br/>装好后从桌面图标打开，即可全屏使用、离线也能打开。'
    : '在 Chrome / Edge 右上角菜单里选「安装应用」或「添加到主屏幕」。<br/>若没有这个选项，请确认是用手机浏览器打开、并且网址是 HTTPS。';
  openSheet({ title: '安装到手机桌面', body: `<p class="small muted" style="line-height:1.95">${text}</p>` });
}

export function mount(root) {
  render(root);
  return () => { unsubStatus && unsubStatus(); };
}

export const meta = { title: '设置', nav: '' };