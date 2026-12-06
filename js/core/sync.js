/* sync.js — Supabase 账号与跨设备同步（REST，无 SDK） */
import { getState, replaceState, mergeStates, load, switchScope, persist, getScope, snapshot } from './store.js';
import { SUPABASE, hasBuiltin } from './env.js';

const CFG_KEY = 'yumi.sb.config';
const SES_KEY = 'yumi.sb.session';
const GUEST_LINK_KEY = 'yumi.guest.linked';
const HISTORY_MAX = 20;

let cfg = readJSON(CFG_KEY) || { url: '', key: '' };
let session = readJSON(SES_KEY) || null;
let status = session ? 'idle' : 'local';
let errorMsg = '';
const subs = new Set();

function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
function writeJSON(k, v) { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch { } }

/** 内置配置优先；没填内置时才用本地保存的手动配置 */
const effective = () => hasBuiltin() ? { url: SUPABASE.url, key: SUPABASE.key } : cfg;

export const getConfig = () => ({ ...effective(), builtin: hasBuiltin() });
export const isConfigured = () => { const c = effective(); return !!(c.url && c.key); };
export const isBuiltin = () => hasBuiltin();
export const getSession = () => session;
export const getUser = () => session?.user || null;
export const getStatus = () => ({ status, errorMsg, configured: isConfigured(), user: getUser() });

export function onStatus(fn) { subs.add(fn); return () => subs.delete(fn); }
function setStatus(s, msg = '') {
  status = s; errorMsg = msg;
  [...subs].forEach(f => { try { f(getStatus()); } catch { } });
}

export function saveConfig(url, key) {
  cfg = { url: String(url || '').trim().replace(/\/$/, ''), key: String(key || '').trim() };
  writeJSON(CFG_KEY, cfg);
  setStatus(session ? 'idle' : 'local');
}

/* ---------------- 请求 ---------------- */
async function req(path, { method = 'GET', body, token, headers = {}, raw = false } = {}) {
  if (!isConfigured()) throw new Error('尚未配置云同步');
  const c = effective();
  const url = c.url + path;
  const h = {
    apikey: c.key,
    'Content-Type': 'application/json',
    ...headers
  };
  const t = token || session?.access_token;
  if (t) h.Authorization = `Bearer ${t}`;
  const res = await fetch(url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = data?.msg || data?.error_description || data?.message || data?.error || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return raw ? text : data;
}

const normUrl = u => String(u || '').trim().replace(/\/$/, '');

export async function testConnection(url, key) {
  const r = await fetch(normUrl(url) + '/auth/v1/settings', { headers: { apikey: key } });
  if (!r.ok) throw new Error(`连接失败（HTTP ${r.status}），请检查 URL 与 anon key`);
  let settings = null;
  try { settings = await r.json(); } catch { }
  if (settings && settings.external && settings.external.email === false) {
    throw new Error('连接成功，但邮箱登录未开启：Supabase → Authentication → Sign In / Providers → Email 打开 Enable Email provider');
  }
  return true;
}

/* ---------------- 认证 ---------------- */
function storeSession(data) {
  if (!data?.access_token) return null;
  session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (data.expires_in || 3600) * 1000 - 30000,
    user: data.user || session?.user
  };
  writeJSON(SES_KEY, session);
  return session;
}

export async function signUp(email, password) {
  const data = await req('/auth/v1/signup', { method: 'POST', body: { email, password }, token: null });
  if (data?.access_token) { storeSession(data); await enterUserScope(); setStatus('idle'); return { confirmed: true }; }
  return { confirmed: false };
}

export async function signIn(email, password) {
  setStatus('syncing');
  try {
    const data = await req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password }, token: null });
    storeSession(data);
    await enterUserScope();
    setStatus('idle');
    return getUser();
  } catch (e) {
    setStatus(session ? 'idle' : 'local', friendly(e));
    throw new Error(friendly(e));
  }
}

export function signOut() {
  session = null;
  writeJSON(SES_KEY, null);
  switchScope('guest');
  setStatus('local');
}

function friendly(e) {
  const m = String(e?.message || e);
  if (/Invalid login credentials/i.test(m)) return '邮箱或密码不正确';
  if (/Email not confirmed/i.test(m)) return '邮箱还没确认，请先点开确认邮件';
  if (/already registered|already been registered/i.test(m)) return '这个邮箱已注册，请直接登录';
  if (/Password should be/i.test(m)) return '密码至少 6 位';
  if (/Invalid API key/i.test(m)) return 'anon key 不正确';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return '网络连接失败，检查 URL 或网络';
  return m;
}

async function enterUserScope() {
  const uid = session.user.id;
  const scopeKey = 'yumi.data.u_' + uid;
  let hasUser = false;
  try { hasUser = !!localStorage.getItem(scopeKey); } catch { }
  if (!hasUser) {
    // 首次登录：把本机（游客空间）的数据带进账号，随后与云端合并，不会丢
    // 但只并入「第一个」登录的账号，避免退出后改游客数据再登录小号被重复带走
    let linked = '';
    try { linked = localStorage.getItem(GUEST_LINK_KEY) || ''; } catch { }
    if (!linked) {
      try {
        const guest = localStorage.getItem('yumi.data.guest');
        if (guest) {
          localStorage.setItem(scopeKey, guest);
          localStorage.setItem(GUEST_LINK_KEY, uid);
        }
      } catch { }
    }
  }
  switchScope('u_' + uid);
  await syncNow({ silent: true });
}

async function ensureFresh() {
  if (!session) return;
  if (Date.now() < session.expires_at) return;
  if (!session.refresh_token) return;
  try {
    const data = await req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token }, token: null });
    storeSession(data);
  } catch (e) {
    session = null; writeJSON(SES_KEY, null);
  }
}

/* ---------------- 同步 ---------------- */
let syncing = false;
let pending = false;

export async function syncNow({ silent = false } = {}) {
  if (!isConfigured() || !session) { if (!silent) throw new Error('请先登录'); return; }
  if (syncing) { pending = true; return; }
  syncing = true;
  setStatus('syncing');
  try {
    await ensureFresh();
    if (!session) throw new Error('登录状态已过期，请重新登录');
    const uid = session.user.id;

    const rows = await req(`/rest/v1/app_state?user_id=eq.${uid}&select=data,updated_at`);
    const remote = rows?.[0]?.data || null;

    const local = getState();
    const merged = remote ? mergeStates(local, remote) : local;

    // 覆盖云端前，把旧版本存进历史（云端表不存在时自动跳过，不影响同步）
    if (remote && JSON.stringify(remote) !== JSON.stringify(merged)) {
      await pushHistory(uid, remote);
    }

    // 云端空、本地是本机数据：直接上传
    await uploadState(uid, merged);

    if (JSON.stringify(merged) !== JSON.stringify(local)) replaceState(merged);
    persist(true);
    setStatus('synced');
  } catch (e) {
    setStatus('error', friendly(e));
    if (!silent) throw new Error(friendly(e));
  } finally {
    syncing = false;
    if (pending) { pending = false; setTimeout(() => syncNow({ silent: true }), 800); }
  }
}

/* ---------------- 云端版本历史 ---------------- */
function requireUser() {
  if (!session?.user) throw new Error('请先登录');
  return session.user.id;
}

async function uploadState(uid, data) {
  await req('/rest/v1/app_state', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: { user_id: uid, data, updated_at: new Date().toISOString() }
  });
}

async function pushHistory(uid, data) {
  try {
    await req('/rest/v1/app_state_history', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: { user_id: uid, data }
    });
    // 只保留最近 20 条
    const over = await req(`/rest/v1/app_state_history?user_id=eq.${uid}&select=id&order=id.desc&offset=${HISTORY_MAX}`);
    if (over?.length) {
      const ids = over.map(r => r.id).join(',');
      await req(`/rest/v1/app_state_history?id=in.(${ids})&user_id=eq.${uid}`, { method: 'DELETE' });
    }
  } catch (e) {
    console.warn('云端历史保存失败（不影响同步）', e);
  }
}

/** 云端历史列表（最近 20 条，新的在前） */
export async function listHistory() {
  const uid = requireUser();
  const rows = await req(`/rest/v1/app_state_history?user_id=eq.${uid}&select=id,created_at&order=id.desc&limit=${HISTORY_MAX}`);
  return rows || [];
}

/** 恢复某个云端历史版本：先本地快照，再覆盖本机与云端（云端当前版本也会留档） */
export async function restoreHistory(id) {
  const uid = requireUser();
  const rows = await req(`/rest/v1/app_state_history?user_id=eq.${uid}&id=eq.${encodeURIComponent(id)}&select=data`);
  const data = rows?.[0]?.data;
  if (!data || typeof data !== 'object') throw new Error('这条历史记录不存在');
  snapshot('云端历史恢复', { force: true });
  replaceState(data);
  persist(true);
  try {
    const cur = (await req(`/rest/v1/app_state?user_id=eq.${uid}&select=data`))?.[0]?.data;
    if (cur && JSON.stringify(cur) !== JSON.stringify(data)) await pushHistory(uid, cur);
    await uploadState(uid, data);
    setStatus('synced');
  } catch (e) {
    console.warn('云端覆盖失败，本机已恢复', e);
    setStatus('error', friendly(e));
  }
  return true;
}

let timer = null;
export function scheduleSync(ms = 6000) {
  if (!session) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow({ silent: true }).catch(() => { }), ms);
}

export async function restoreSession() {
  if (!session) { setStatus('local'); return null; }
  if (!isConfigured()) { session = null; setStatus('local'); return null; }
  try {
    await ensureFresh();
    if (!session) { setStatus('local'); return null; }
    const scope = 'u_' + session.user.id;
    if (getScope() !== scope) switchScope(scope);
    setStatus('idle');
    syncNow({ silent: true }).catch(() => { });
    return getUser();
  } catch {
    setStatus('local');
    return null;
  }
}

export const authEmail = () => getUser()?.email || '';