/* store.js — 本地优先的数据层（具名集合 + 墓碑删除，便于云端增量合并） */
import { uid, todayKey, addDays, ymd, weekDates, isoWeekKey, monthKey, clamp, parseYmd } from './util.js';

export const SCHEMA = 3;
export const COLLS = ['goals', 'habits', 'tasks', 'events', 'anniversaries', 'checkins', 'reviews', 'workouts', 'body', 'learning'];
const PREFIX = 'yumi.data.';
const SNAP_PREFIX = 'yumi.snap.';
const CORRUPT_PREFIX = 'yumi.corrupt.';
const SNAP_MAX = 3;
const SNAP_GAP = 10 * 60 * 1000;   // 自动快照最短间隔：10 分钟

let state = null;
const listeners = new Set();
let scope = 'guest';          // guest | u_<userId>
let dirtyHook = () => {};

export const onDirty = fn => { dirtyHook = fn; };

/* ---------------- 结构 ---------------- */
const DEFAULT_AREAS = ['事业', '财富', '健康', '家庭', '成长', '社交', '心灵', '休闲'];

/* 身体模块的默认类别：体重 + 五项围度，用户可在页面里自行增删 */
export const BODY_METRICS_DEFAULT = [
  { key: 'weight', name: '体重', unit: 'kg', color: '#E8513C' },
  { key: 'waist', name: '腰围', unit: 'cm', color: '#2E9E68' },
  { key: 'chest', name: '胸围', unit: 'cm', color: '#3D6FE5' },
  { key: 'hip', name: '臀围', unit: 'cm', color: '#7B61FF' },
  { key: 'thigh', name: '大腿围', unit: 'cm', color: '#F0803C' },
  { key: 'arm', name: '手臂围', unit: 'cm', color: '#E45C86' }
];
const defaultBodyMetrics = () => BODY_METRICS_DEFAULT.map(m => ({ ...m }));

function blankState() {
  return {
    schema: SCHEMA,
    updatedAt: Date.now(),
    profile: { name: '', intro: '' },
    settings: {
      areas: [...DEFAULT_AREAS],
      yearTheme: { year: new Date().getFullYear(), text: '把注意力放在真正重要的事上' },
      theme: 'auto',
      style: 'classic',
      voice: true,
      voiceSpeakSummary: true,
      maskShare: false,
      showTypes: { event: true, task: true, anniv: true },
      bodyMetrics: defaultBodyMetrics(),
      bodyGoals: {}
    },
    meta: { createdAt: Date.now(), demo: false, seeded: false },
    goals: [], habits: [], tasks: [], events: [], anniversaries: [],
    checkins: [], reviews: [], workouts: [], body: [], learning: []
  };
}

/* ---------------- 种子数据 ---------------- */
/** 习惯预设（用户给的清单：名称 / 类型 / 每天或每周 / 目标） */
const HABIT_PRESET = [
  { name: '早睡', icon: '🌙', color: '#7B61FF', remind: '23:00', target: { type: 'count', value: 1, per: 'day', days: 7, unit: '次' } },
  { name: '早起', icon: '🌅', color: '#E0B229', remind: '06:30', target: { type: 'count', value: 1, per: 'day', days: 7, unit: '次' } },
  { name: '运动', icon: '🏃', color: '#E8513C', remind: '19:00', target: { type: 'time', value: 30, step: 10, per: 'day', days: 7, unit: '分钟' } },
  { name: '单杠保持', icon: '🤸', color: '#F0803C', target: { type: 'time', value: 3, step: 1, per: 'day', days: 7, unit: '分钟' } },
  { name: '俯卧撑', icon: '💪', color: '#2E9E68', target: { type: 'count', value: 1, per: 'day', days: 7, unit: '个' } },
  { name: '姜枣茶', icon: '🍵', color: '#B4763A', target: { type: 'count', value: 5, per: 'day', days: 7, unit: '次' } },
  { name: '拍腹股沟', icon: '🤲', color: '#E45C86', target: { type: 'time', value: 10, step: 5, per: 'day', days: 7, unit: '分钟' } },
  { name: '学习英语', icon: '📘', color: '#3D6FE5', remind: '21:00', target: { type: 'time', value: 60, step: 15, per: 'day', days: 7, unit: '分钟' } },
  { name: '练背', icon: '🏋️', color: '#7B61FF', target: { type: 'count', value: 1, per: 'week', days: 7, unit: '次' } },
  { name: '练臀', icon: '🍑', color: '#E45C86', target: { type: 'count', value: 1, per: 'week', days: 7, unit: '次' } },
  { name: '练腿', icon: '🦵', color: '#2E9E68', target: { type: 'count', value: 1, per: 'week', days: 7, unit: '次' } },
  { name: '练足弓', icon: '🦶', color: '#6B7280', target: { type: 'count', value: 2, per: 'week', days: 7, unit: '次' } }
];

/* 示例身体记录：近 8 周，体重缓慢下降，围度同步变化 */
const BODY_SAMPLE = [
  { back: 56, weight: 68.4, waist: 78.0, chest: 93.0, hip: 96.5, thigh: 56.5, arm: 29.5 },
  { back: 49, weight: 67.9, waist: 77.5, chest: 92.8, hip: 96.2, thigh: 56.2, arm: 29.3 },
  { back: 42, weight: 67.5, waist: 77.1, chest: 92.5, hip: 96.0, thigh: 56.0, arm: 29.1 },
  { back: 35, weight: 67.0, waist: 76.6, chest: 92.2, hip: 95.8, thigh: 55.8, arm: 28.9 },
  { back: 28, weight: 66.5, waist: 76.1, chest: 91.9, hip: 95.6, thigh: 55.5, arm: 28.7 },
  { back: 21, weight: 66.0, waist: 75.6, chest: 91.6, hip: 95.3, thigh: 55.3, arm: 28.5 },
  { back: 14, weight: 65.5, waist: 75.0, chest: 91.3, hip: 95.1, thigh: 55.1, arm: 28.4, note: '晨起空腹' },
  { back: 7, weight: 65.1, waist: 74.6, chest: 91.1, hip: 94.9, thigh: 54.9, arm: 28.3 },
  { back: 0, weight: 64.8, waist: 74.2, chest: 90.9, hip: 94.7, thigh: 54.7, arm: 28.2, note: '晨起空腹' }
];
const SAMPLE_BODY_GOALS = { weight: 62, waist: 72 };

function sampleBodyRecords(base = new Date()) {
  return BODY_SAMPLE.map(x => {
    const date = ymd(addDays(base, -x.back));
    return mk('body', {
      id: `body_${date}`, date,
      weight: x.weight, waist: x.waist, chest: x.chest, hip: x.hip, thigh: x.thigh, arm: x.arm,
      note: x.note || ''
    });
  });
}

function seed(s) {
  const t = new Date();
  const habits = HABIT_PRESET;
  habits.forEach((h, i) => s.habits.push(mk('habit', {
    name: h.name, icon: h.icon, color: h.color, remind: h.remind, weekdays: h.weekdays || [],
    start: '', end: '', enabled: true, target: { ...h.target }, order: i, archived: false, note: ''
  })));

  const goalSeed = [
    { cell: 0, title: '完成年度核心项目上线', progress: 45, krs: ['需求定稿', '内测通过', '正式发布'] },
    { cell: 0, title: '带团队做一次专项复盘', progress: 20, krs: ['定复盘主题', '收集数据', '输出结论'] },
    { cell: 1, title: '存下 6 个月应急金', progress: 30, krs: ['每月固定转入', '达成 3 个月', '达成 6 个月'] },
    { cell: 1, title: '建立每月记账习惯', progress: 25, krs: [] },
    { cell: 2, title: '体脂降到 22%', progress: 35, krs: ['每周 4 次训练', '控糖', '体测复检'] },
    { cell: 2, title: '每天走满 8000 步', progress: 55, krs: [] },
    { cell: 3, title: '每月一次家庭出游', progress: 50, krs: [] },
    { cell: 3, title: '每周一次家庭晚餐', progress: 40, krs: [] },
    { cell: 4, title: '今年读完 24 本书', progress: 33, krs: [] },
    { cell: 4, title: '英语口语能日常对话', progress: 15, krs: ['每天听力 30 分钟', '每周一次口语练习'] },
    { cell: 5, title: '每月见 2 位老朋友', progress: 40, krs: [] },
    { cell: 5, title: '参加一次行业交流', progress: 10, krs: [] },
    { cell: 6, title: '每周 3 次冥想', progress: 20, krs: [] },
    { cell: 6, title: '每天写三行日记', progress: 30, krs: [] },
    { cell: 7, title: '学会冲浪', progress: 10, krs: ['报名课程', '站板 10 秒'] },
    { cell: 7, title: '去一次没去过的城市', progress: 0, krs: [] }
  ];
  goalSeed.forEach(g => s.goals.push(mk('goal', {
    ...g, due: '', status: 'active', note: '',
    krs: g.krs.map(t => ({ id: uid('kr'), text: t, done: false }))
  })));

  // 近 21 天的打卡（示例）
  const rnd = (i, d) => { const x = Math.sin(i * 12.9898 + d * 78.233) * 43758.5453; return x - Math.floor(x); };
  s.habits.forEach((h, i) => {
    const weekly = h.target.per === 'week';
    for (let d = 20; d >= 0; d--) {
      const day = addDays(t, -d);
      // 每周型只在一周里挑一天，别把每天都打上
      const hit = weekly ? (rnd(i + 1, d) > 0.72 && day.getDay() === 2) : rnd(i + 1, d) > 0.26;
      if (hit) {
        const date = ymd(day);
        s.checkins.push({
          id: `ck_${h.id}_${date}`, habitId: h.id, date,
          value: h.target.type === 'time' ? h.target.value : (weekly ? 1 : h.target.value),
          at: day.getTime(), updatedAt: day.getTime(), deleted: false
        });
      }
    }
  });

  const today = todayKey();
  s.tasks.push(mk('task', { date: today, title: '整理本周复盘', important: true, cat: 'life', priority: 3, done: false }));
  s.tasks.push(mk('task', { date: today, title: '预约年度体检', important: false, cat: 'health', priority: 2, done: false }));
  s.tasks.push(mk('task', { date: today, title: '买牛奶和咖啡豆', important: false, cat: 'life', priority: 1, done: true }));

  s.events.push(mk('event', { date: today, title: '项目周会', start: '09:30', end: '10:30', cat: 'work', priority: 3, important: true, note: '' }));
  s.events.push(mk('event', { date: today, title: '健身 · 力量', start: '19:00', end: '20:00', cat: 'sport', priority: 2, important: false, note: '' }));

  s.anniversaries.push(mk('anniv', { title: '开始用 Yumi', date: ymd(addDays(t, -30)), type: 'countup', color: '#E8513C', pinned: true }));
  s.anniversaries.push(mk('anniv', { title: '春节', date: '2027-02-06', type: 'yearly', color: '#F0803C', pinned: false }));

  s.body.push(...sampleBodyRecords(t));
  s.settings.bodyGoals = { ...SAMPLE_BODY_GOALS };

  s.meta.demo = true;
  s.meta.seeded = true;
  s.meta.habitPreset = 3;
  return s;
}

/** 老用户（示例版只有 喝水/运动/阅读 三个习惯）打开时，换成新的一组预设习惯 */
const HABIT_PRESET_VERSION = 3;
const OLD_DEMO_HABITS = [['喝水', '💧'], ['运动', '🏃'], ['阅读', '📖']];

function topUpHabitPreset(s) {
  if (!s || !Array.isArray(s.habits)) return;
  const ver = s.meta?.habitPreset || 0;
  if (ver >= HABIT_PRESET_VERSION) return;
  if (ver < 2) {
    const isOldDemo = h => OLD_DEMO_HABITS.some(([n, ic]) => h.name === n && (h.icon || '') === ic);
    const old = s.habits.filter(h => !h.deleted && isOldDemo(h));
    if (old.length) {
      const ids = new Set(old.map(h => h.id));
      s.habits = s.habits.filter(h => !ids.has(h.id));
      s.checkins = (s.checkins || []).filter(c => !ids.has(c.habitId));
    }
    const names = new Set(s.habits.filter(h => !h.deleted).map(h => h.name));
    let order = s.habits.reduce((a, h) => Math.max(a, h.order || 0), 0) + 1;
    HABIT_PRESET.forEach(p => {
      if (names.has(p.name)) return;
      s.habits.push(mk('habit', {
        name: p.name, icon: p.icon, color: p.color, remind: p.remind || '', weekdays: [],
        start: '', end: '', enabled: true, target: { ...p.target }, order: order++, archived: false, note: ''
      }));
    });
  }
  // v3：取消「停用」，改成结束日期；老的停用习惯全部恢复显示
  s.habits.forEach(h => { h.archived = false; if (h.end == null) h.end = ''; if (h.start == null) h.start = ''; });
  s.meta = s.meta || {};
  s.meta.habitPreset = HABIT_PRESET_VERSION;
}

export const mk = (kind, data) => ({
  id: data.id || uid(kind),
  updatedAt: Date.now(),
  deleted: false,
  createdAt: Date.now(),
  ...data
});

/** 载入一组示例身体记录（用于空页面快速预览） */
export function addBodySample() {
  const recs = sampleBodyRecords();
  commit(s => {
    recs.forEach(r => {
      const i = s.body.findIndex(x => x.id === r.id);
      if (i >= 0) s.body[i] = { ...s.body[i], ...r, deleted: false };
      else s.body.push(r);
    });
    s.settings.bodyGoals = { ...s.settings.bodyGoals, ...SAMPLE_BODY_GOALS };
    s.meta.demo = true;
  });
}

/* ---------------- 读写 ---------------- */
function migrate(s) {
  if (!s || typeof s !== 'object') return blankState();
  const base = blankState();
  // 逐版本补字段，永不丢数据
  s.schema = s.schema || 1;
  s.profile = Object.assign({}, base.profile, s.profile);
  s.settings = Object.assign({}, base.settings, s.settings || {});
  s.settings.showTypes = Object.assign({}, base.settings.showTypes, (s.settings || {}).showTypes);
  s.settings.yearTheme = Object.assign({}, base.settings.yearTheme, (s.settings || {}).yearTheme);
  s.settings.bodyGoals = Object.assign({}, (s.settings || {}).bodyGoals);
  const bm = Array.isArray(s.settings.bodyMetrics) ? s.settings.bodyMetrics.filter(m => m && m.key && m.name) : [];
  s.settings.bodyMetrics = bm.length ? bm.map((m, i) => ({
    key: String(m.key),
    name: String(m.name).slice(0, 12),
    unit: String(m.unit || 'cm').slice(0, 4),
    color: m.color || BODY_METRICS_DEFAULT[i % BODY_METRICS_DEFAULT.length].color
  })) : defaultBodyMetrics();
  s.meta = Object.assign({}, base.meta, s.meta);
  if (!Array.isArray(s.settings.areas) || s.settings.areas.length !== 8) s.settings.areas = [...DEFAULT_AREAS];
  COLLS.forEach(c => { if (!Array.isArray(s[c])) s[c] = []; });
  // 老数据兼容：目标没有 krs / status
  s.goals.forEach(g => { if (!Array.isArray(g.krs)) g.krs = []; if (!g.status) g.status = 'active'; g.progress = clamp(Number(g.progress) || 0); });
  s.schema = SCHEMA;
  return s;
}

const keyOf = sc => PREFIX + sc;

/* ---------------- 本地快照（防崩溃 / 误删） ---------------- */
function readSnaps(sc) {
  try {
    const v = JSON.parse(localStorage.getItem(SNAP_PREFIX + sc) || '[]');
    return Array.isArray(v) ? v.filter(x => x && x.at && x.data) : [];
  } catch { return []; }
}

/** 快照按时间倒序存放，写入失败时从最旧的一份开始丢弃重试 */
function writeSnaps(sc, list) {
  const arr = list.slice();
  while (arr.length) {
    try { localStorage.setItem(SNAP_PREFIX + sc, JSON.stringify(arr)); return true; }
    catch { arr.pop(); }
  }
  try { localStorage.removeItem(SNAP_PREFIX + sc); } catch { }
  return false;
}

function liveCountOf(d) {
  if (!d || typeof d !== 'object') return 0;
  return COLLS.reduce((a, c) => a + (Array.isArray(d[c]) ? d[c].filter(x => x && !x.deleted).length : 0), 0);
}

function validState(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if (d.settings != null && typeof d.settings !== 'object') return false;
  return COLLS.some(c => Array.isArray(d[c]));
}

/** 保存一份快照；10 分钟内重复调用会被跳过，force 时立即保存 */
export function snapshot(reason = '自动快照', { force = false } = {}) {
  if (!state) return null;
  const list = readSnaps(scope);
  if (!force && list[0] && Date.now() - list[0].at < SNAP_GAP) return null;
  const at = Date.now();
  list.unshift({ at, reason, data: JSON.parse(JSON.stringify(state)) });
  while (list.length > SNAP_MAX) list.pop();
  writeSnaps(scope, list);
  return at;
}

/** 快照列表（给设置页展示） */
export function listSnapshots() {
  return readSnaps(scope).map(s => ({
    at: s.at,
    reason: s.reason || '自动快照',
    items: liveCountOf(s.data),
    size: (() => { try { return JSON.stringify(s.data).length; } catch { return 0; } })()
  }));
}

/** 恢复到某个快照；恢复前会先备份当前数据 */
export function restoreSnapshot(at) {
  const hit = readSnaps(scope).find(s => s.at === Number(at));
  if (!hit || !validState(hit.data)) throw new Error('快照已损坏，无法恢复');
  snapshot('恢复前备份', { force: true });
  state = migrate(JSON.parse(JSON.stringify(hit.data)));
  persist(true);
  emit();
  dirtyHook();
  return true;
}

/** 读取数据；遇到损坏数据时先转存，再尽量从最新快照恢复 */
export function load(sc = scope) {
  scope = sc;
  let raw = null;
  try { raw = localStorage.getItem(keyOf(sc)); } catch (e) { /* 隐私模式 */ }
  let data = null;
  if (raw) { try { data = JSON.parse(raw); } catch (e) { data = null; } }
  if (raw && !validState(data)) {
    // 坏数据：转存一份原始内容，便于事后排查；再尝试快照恢复
    try { localStorage.setItem(CORRUPT_PREFIX + sc + '.' + Date.now(), raw); } catch { }
    data = null;
    for (const snap of readSnaps(sc)) {
      if (validState(snap.data)) { data = snap.data; break; }
    }
  }
  if (!data) {
    data = blankState();
    // 只有"本机游客 + 第一次安装"才放示例数据，绝不污染账号空间
    let firstRun = false;
    try { firstRun = !localStorage.getItem('yumi.seeded'); } catch { }
    if (sc === 'guest' && firstRun) {
      seed(data);
      try { localStorage.setItem('yumi.seeded', '1'); } catch { }
    }
    state = migrate(data);
    topUpHabitPreset(state);
    persist();
    return state;
  }
  state = migrate(data);
  topUpHabitPreset(state);
  persist();
  return state;
}

let saveTimer = null;
export function persist(immediate = false) {
  const write = () => {
    try { localStorage.setItem(keyOf(scope), JSON.stringify(state)); }
    catch (e) {
      // 空间不足：先丢掉最旧的快照，再写一次
      try {
        const list = readSnaps(scope);
        if (list.length) {
          list.pop();
          writeSnaps(scope, list);
          localStorage.setItem(keyOf(scope), JSON.stringify(state));
          return;
        }
      } catch { }
      console.warn('保存失败', e);
    }
  };
  if (immediate) { clearTimeout(saveTimer); write(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(write, 180);
}

export const getState = () => state;
export const getScope = () => scope;

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { listeners.forEach(f => { try { f(state); } catch (e) { console.error(e); } }); }

export function commit(mutator, { sync = true, silent = false } = {}) {
  mutator(state);
  state.updatedAt = Date.now();
  persist();
  if (!silent) emit();
  if (sync) dirtyHook();
}

/* ---------------- 集合操作 ---------------- */
export const alive = (col, s = state) => (s[col] || []).filter(x => !x.deleted);
export const findById = (col, id, s = state) => (s[col] || []).find(x => x.id === id && !x.deleted);

export function upsert(col, item) {
  const rec = { ...item, updatedAt: Date.now(), deleted: false };
  commit(s => {
    const i = s[col].findIndex(x => x.id === rec.id);
    if (i >= 0) s[col][i] = { ...s[col][i], ...rec };
    else s[col].push(rec);
  });
  return rec;
}

export function patch(col, id, changes) {
  commit(s => {
    const i = s[col].findIndex(x => x.id === id);
    if (i >= 0) s[col][i] = { ...s[col][i], ...changes, updatedAt: Date.now() };
  });
}

export function remove(col, id) {
  commit(s => {
    const i = s[col].findIndex(x => x.id === id);
    if (i >= 0) s[col][i] = { ...s[col][i], deleted: true, updatedAt: Date.now() };
  });
}

export function patchSettings(changes) {
  commit(s => { s.settings = { ...s.settings, ...changes }; });
}

export function patchProfile(changes) {
  commit(s => { s.profile = { ...s.profile, ...changes }; });
}

/* ---------------- 打卡 ---------------- */
export const checkinId = (habitId, date) => `ck_${habitId}_${date}`;
export const getCheckin = (habitId, date) => findById('checkins', checkinId(habitId, date));

export function toggleCheckin(habitId, date, value = null) {
  const id = checkinId(habitId, date);
  const cur = findById('checkins', id);
  const habit = findById('habits', habitId);
  const v = value != null ? value : (habit?.target?.type === 'time' ? habit.target.value : 1);
  if (cur) { remove('checkins', id); return false; }
  upsert('checkins', { id, habitId, date, value: v, at: Date.now() });
  return true;
}

export function setCheckinValue(habitId, date, value) {
  const id = checkinId(habitId, date);
  const cur = findById('checkins', id);
  if (cur) patch('checkins', id, { value });
  else upsert('checkins', { id, habitId, date, value, at: Date.now() });
}

/* ---------------- 统计工具 ---------------- */
export function habitWeekCount(habitId, dates) {
  return dates.filter(d => getCheckin(habitId, d)).length;
}

export function habitTargetText(h) {
  const t = h.target || { type: 'count', value: 1, per: 'week' };
  const unit = t.unit || (t.type === 'time' ? '分钟' : '次');
  let s;
  if (t.type === 'time') {
    s = t.per === 'day' ? `每日 ${t.value} ${unit}` : `每周 ${t.value} ${unit}`;
    if (t.per === 'day' && t.days && t.days < 7) s += ` · 每周 ${t.days} 天`;
  } else {
    s = t.per === 'day' ? `每日 ${t.value} ${unit}` : `每周 ${t.value} ${unit}`;
    if (t.per === 'day' && t.days && t.days < 7) s += ` · 每周 ${t.days} 天`;
  }
  if (h.weekdays && h.weekdays.length && h.weekdays.length < 7) {
    s += ` · 周${[...h.weekdays].sort().map(w => '日一二三四五六'[w]).join('')}`;
  }
  if (h.remind) s += ` · ${h.remind}`;
  return s;
}

/** 习惯列表里那一行小字：目标 + 执行日，不带提醒时间（位置太窄） */
export function habitShortTarget(h) {
  const t = { ...(h.target || {}) };
  delete t.days;
  return habitTargetText({ ...h, remind: '', target: t }).replace(/ 分钟/g, ' 分');
}

/** 这个习惯在这段时间里有排期（开始/结束日期之外不算） */
export function habitInRange(h, dateKey) {
  if (h.start && dateKey < h.start) return false;
  if (h.end && dateKey > h.end) return false;
  return true;
}

/** 这个习惯在这一天要不要做（结束日期 + 执行日期 + 开始日期） */
export function habitScheduledOn(h, dateKey) {
  if (!habitInRange(h, dateKey)) return false;
  const wd = Array.isArray(h.weekdays) ? h.weekdays : null;
  if (!wd || !wd.length || wd.length >= 7) return true;
  return wd.includes(parseYmd(dateKey).getDay());
}

/** 一天有没有做够（每日型按当天目标算；每周型当天记一次即算当天完成） */
export function habitDoneOn(h, dateKey) {
  const c = getCheckin(h.id, dateKey);
  if (!c) return false;
  const t = h.target || {};
  const need = t.per === 'week' ? 1 : (t.value || 1);
  return (Number(c.value) || 0) >= need;
}

/** 单个习惯在某个日期范围内的完成率 0..1 */
export function habitRate(h, dates) {
  const t = h.target || {};
  const days = dates.filter(d => habitScheduledOn(h, d));
  if (!days.length) return 0;
  if (t.type === 'time') {
    const total = days.reduce((a, d) => {
      const c = getCheckin(h.id, d);
      return a + (c ? Number(c.value) || 0 : 0);
    }, 0);
    const need = t.per === 'day' ? (t.value || 1) * days.length : (t.value || 1);
    return clamp(total / (need || 1));
  }
  // 次数 / 数量型：每周型看本周记了几次，每日型看完成了几天
  const done = days.filter(d => habitDoneOn(h, d)).length;
  const need = t.per === 'day' ? days.length : (t.value || 1);
  return clamp(done / (need || 1));
}

/** 连续打卡天数（含今天，允许今天未打则不中断） */
export function habitStreak(habitId) {
  let n = 0;
  let d = new Date();
  if (!getCheckin(habitId, ymd(d))) d = addDays(d, -1);
  for (let i = 0; i < 400; i++) {
    if (getCheckin(habitId, ymd(d))) { n++; d = addDays(d, -1); } else break;
  }
  return n;
}

export function dayCompletion(date) {
  // 每天要做的习惯才算进「今天 x/y」；每周型（练背/练臀等）不按天统计
  const habits = alive('habits').filter(h => !h.archived && habitScheduledOn(h, date)
    && !(h.target && h.target.per === 'week'));
  if (!habits.length) return null;
  const done = habits.filter(h => habitDoneOn(h, date)).length;
  return { done, total: habits.length, rate: done / habits.length };
}

export function tasksOf(date, s = state) {
  return alive('tasks', s).filter(t => t.date === date).sort((a, b) => (b.important - a.important) || (a.priority - b.priority) || (a.createdAt - b.createdAt));
}
export function eventsOf(date, s = state) {
  return alive('events', s).filter(e => e.date === date).sort((a, b) => a.start.localeCompare(b.start));
}
export function rangeCounts(dates) {
  const ev = alive('events').filter(e => dates.includes(e.date)).length;
  const tk = alive('tasks').filter(t => dates.includes(t.date));
  const ck = alive('checkins').filter(c => dates.includes(c.date)).length;
  return { events: ev, tasks: tk.length, tasksDone: tk.filter(t => t.done).length, checkins: ck };
}

/** 纪念日在某天的状态 */
export function annivInfo(a, dateKey = todayKey()) {
  const base = new Date(a.date + 'T00:00:00');
  const now = new Date(dateKey + 'T00:00:00');
  if (a.type === 'yearly') {
    let next = new Date(now.getFullYear(), base.getMonth(), base.getDate());
    if (next < now) next = new Date(now.getFullYear() + 1, base.getMonth(), base.getDate());
    const days = Math.round((next - now) / 86400000);
    return { days, label: days === 0 ? '就是今天' : '还有', unit: '天', direction: 'countdown', next };
  }
  const days = Math.round((now - base) / 86400000);
  if (a.type === 'countdown') return { days: Math.abs(days) >= 0 ? Math.round((base - now) / 86400000) : 0, label: '还有', unit: '天', direction: 'countdown', next: base };
  return { days: Math.max(0, days), label: '已经', unit: '天', direction: 'countup', next: base };
}

export function goalProgress(g) {
  if (g.krs && g.krs.length) {
    const done = g.krs.filter(k => k.done).length;
    return Math.round((done / g.krs.length) * 100);
  }
  return clamp(Number(g.progress) || 0) * 100;
}

export function areaProgress(cell) {
  const gs = alive('goals').filter(g => g.cell === cell && g.status !== 'done');
  if (!gs.length) return 0;
  return Math.round(gs.reduce((a, g) => a + goalProgress(g), 0) / gs.length);
}

/* ---------------- 账号 / 快照 ---------------- */
export function switchScope(next) {
  snapshot('切换账号', { force: true });
  persist(true);
  scope = next;
  load(next);
  emit();
}

export function exportJSON() { return JSON.stringify(state, null, 2); }

export function importJSON(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || !Array.isArray(data.goals)) throw new Error('文件格式不正确');
  snapshot('导入前备份', { force: true });
  state = migrate(data);
  persist(true);
  emit();
  dirtyHook();
}

export function replaceState(next, { emitNow = true } = {}) {
  snapshot('同步合并');
  state = migrate(next);
  persist(true);
  if (emitNow) emit();
}

export function resetAll() {
  snapshot('清空前备份', { force: true });
  state = blankState();
  persist(true);
  emit();
  dirtyHook();
}

export function clearDemo() {
  commit(s => {
    s.habits = []; s.checkins = []; s.goals = [];
    s.tasks = s.tasks.filter(t => !s.meta.demo ? true : true);
    // 只清空示例生成的记录，保留用户后来添加的（按 createdAt 判断）
    const born = s.meta.createdAt;
    const keep = x => (x.createdAt || 0) > born + 3000;
    s.tasks = s.tasks.filter(keep);
    s.events = s.events.filter(keep);
    s.anniversaries = s.anniversaries.filter(keep);
    s.workouts = s.workouts.filter(keep);
    s.body = s.body.filter(keep);
    s.meta.demo = false;
  });
}

/** 合并两份数据：按 id + updatedAt 取新，删除以墓碑表达 */
export function mergeStates(local, remote) {
  if (!remote) return local;
  const out = migrate(JSON.parse(JSON.stringify(local)));
  COLLS.forEach(col => {
    const map = new Map();
    (out[col] || []).forEach(x => map.set(x.id, x));
    (remote[col] || []).forEach(r => {
      const cur = map.get(r.id);
      if (!cur) { map.set(r.id, r); return; }
      if ((r.updatedAt || 0) > (cur.updatedAt || 0)) map.set(r.id, r);
      else if ((r.updatedAt || 0) === (cur.updatedAt || 0)) map.set(r.id, { ...cur, ...r });
    });
    out[col] = [...map.values()];
  });
  // 本机是"空壳"（新设备刚登录）时，设置与资料以云端为准
  const liveCount = COLLS.reduce((a, c) => a + (out[c] || []).filter(x => !x.deleted).length, 0);
  const fresh = liveCount === 0;
  out.settings = fresh
    ? { ...local.settings, ...(remote.settings || {}) }
    : { ...(remote.settings || {}), ...local.settings };
  out.profile = fresh
    ? { ...local.profile, ...(remote.profile || {}) }
    : { ...(remote.profile || {}), ...local.profile };
  if (!out.settings.areas || out.settings.areas.length !== 8) out.settings.areas = [...DEFAULT_AREAS];
  out.updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
  out.meta = Object.assign({}, remote.meta || {}, local.meta || {});
  return out;
}

/* ---------------- 学习（语音纠错 / 习惯偏好） ---------------- */
export function learn(kind, from, to) {
  from = String(from || '').trim(); to = String(to || '').trim();
  if (!from || !to || from === to) return;
  const exist = alive('learning').find(l => l.kind === kind && l.from === from);
  if (exist) commit(s => {
    const i = s.learning.findIndex(x => x.id === exist.id);
    s.learning[i] = { ...s.learning[i], to, count: (s.learning[i].count || 1) + 1, updatedAt: Date.now() };
  });
  else upsert('learning', { kind, from, to, count: 1 });
}

export function learnings(kind) {
  return alive('learning').filter(l => !kind || l.kind === kind).sort((a, b) => (b.from.length - a.from.length) || (b.count - a.count));
}

export function applyLearnings(text) {
  let out = text;
  learnings('phrase').forEach(l => { if (l.from.length > 1) out = out.split(l.from).join(l.to); });
  return out;
}