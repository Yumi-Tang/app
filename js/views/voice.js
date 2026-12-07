/* voice.js — 全局语音/文字录入：识别 → 解析 → 可编辑确认 → 写入 + 学习 */
import { parse, learnFromCorrection, EXAMPLES, intentLabel } from '../core/intent.js';
import {
  getState, alive, upsert, mk, learn, findById, patch, checkinId, getCheckin, toggleCheckin
} from '../core/store.js';
import { openSheet, toast, esc, icon } from '../core/ui.js';
import { listen, asrSupported, stopListening, stopSpeak } from '../core/speech.js';
import { CATS, catOf, todayKey, relativeDay, isEnterSubmit } from '../core/util.js';

let sh = null;
let rec = null;
let phase = 'idle';
let text = '';
let parsed = null;
let edit = {};
let hint = '';
let token = 0;

const catChips = sel => CATS.map(c => `<button class="pick cat ${sel === c.id ? 'on' : ''}" data-cat="${c.id}"
  style="${sel === c.id ? `background:${c.hex};color:#fff` : ''}">${c.name}</button>`).join('');

const prioChips = sel => [[3, '重要'], [2, '普通'], [1, '轻松']]
  .map(([v, n]) => `<button class="pick ${sel === v ? 'on' : ''}" data-prio="${v}">${n}</button>`).join('');

export function openVoice(prefill = '') {
  text = prefill || '';
  phase = prefill ? 'parsing' : 'idle';
  parsed = null;
  edit = {};
  hint = '';
  token += 1;

  sh = openSheet({
    title: '说一句，就记下',
    sub: '日程 / 待办 / 习惯 / 纪念日 / 倒计时',
    body: `<div data-voice></div>`,
    onClose: () => { token += 1; stopListening(); rec = null; }
  });
  paint();
  if (prefill) setTimeout(() => doParse(prefill), 60);
}

function paint() {
  if (!sh) return;
  const host = sh.body.querySelector('[data-voice]');
  if (!host) return;

  if (phase === 'idle' || phase === 'listening') {
    const habits = alive('habits').filter(h => !h.archived).slice(0, 3);
    host.innerHTML = `
      <div class="mic-wrap">
        <button class="mic ${phase === 'listening' ? 'rec' : ''}" data-mic>
          ${icon(phase === 'listening' ? 'stop' : 'mic', 32)}
        </button>
        <div class="mic-hint">${phase === 'listening' ? '正在听…再点一下结束' : hint || (asrSupported() ? '点一下，说完自动整理' : '当前浏览器不支持语音，直接打字也行')}</div>
      </div>
      <div class="transcript" data-trans style="margin-top:14px">${phase === 'listening' ? '<span class="interim">…</span>' : text ? esc(text) : '<span class="interim">例如：明天下午三点到四点项目评审</span>'}</div>
      <div class="row" style="margin-top:10px;gap:8px">
        <input class="input" data-type placeholder="也可以直接打字" value="${esc(phase === 'listening' ? '' : text)}" />
        <button class="btn sm primary" data-parse>解析</button>
      </div>
      ${habits.length ? `<div class="chips" style="margin-top:12px">
        ${habits.map(h => `<button class="chip" data-fill="${esc(h.name)} 打卡">${esc(h.name)}</button>`).join('')}
      </div>` : ''}
      <div class="stack-sm" style="margin-top:14px">
        <div class="tiny dim">试试这样说</div>
        ${EXAMPLES.slice(0, 4).map(e => `<button class="btn-pill" style="justify-content:flex-start;text-align:left;height:auto;padding:8px 12px" data-fill="${esc(e)}">${esc(e)}</button>`).join('')}
      </div>`;

    host.querySelector('[data-mic]').onclick = () => {
      if (phase === 'listening') { stopListening(); return; }
      startListening(host);
    };
    host.querySelector('[data-parse]').onclick = () => {
      const v = host.querySelector('[data-type]').value.trim() || text;
      if (!v) { toast('先说点什么'); return; }
      doParse(v);
    };
    host.querySelectorAll('[data-fill]').forEach(b => b.onclick = () => {
      text = b.dataset.fill;
      doParse(text);
    });
    host.querySelector('[data-type]')?.addEventListener('keydown', e => {
      if (isEnterSubmit(e)) host.querySelector('[data-parse]').click();
    });
    return;
  }

  if (phase === 'parsing') {
    host.innerHTML = `<div class="mic-wrap"><div class="mic-hint">正在整理…</div></div>`;
    return;
  }

  // parsed
  const p = parsed;
  host.innerHTML = `
    <div class="parsed">
      <div class="ph">识别结果 · ${intentLabel(p.intent)}</div>
      <div class="kv"><b>原话</b><span>${esc(text)}</span></div>
      ${p.steps.slice(1).map(s => `<div class="kv"><b>要点</b><span>${esc(s)}</span></div>`).join('')}
    </div>
    <div class="sheet-body" style="margin-top:12px">${formFor(p)}</div>
    <div class="row" style="margin-top:14px;gap:8px">
      <button class="btn sm" data-again>重说</button>
      <button class="btn sm grow primary" data-confirm>确认添加</button>
    </div>
    <p class="tiny dim" style="margin-top:10px;line-height:1.7">改过的内容会被记住：下次同样的说法，会按你改的方式识别。</p>`;

  wireParsed(host);
}

function startListening(host) {
  if (phase === 'listening') return;
  /* 播报和麦克风共用手机音频，先停掉播报再开麦 */
  stopSpeak();
  hint = '';
  phase = 'listening';
  paint();
  const h2 = sh.body.querySelector('[data-voice]');
  const my = token;
  rec = listen({
    onInterim: t => {
      if (my !== token) return;
      const el = h2.querySelector('[data-trans]');
      if (el) el.innerHTML = `${esc(t)}<span class="interim">…</span>`;
    },
    onFinal: t => { if (my === token) text = t; },
    onError: msg => {
      if (my !== token) return;
      hint = msg || '';
      phase = 'idle';
      paint();
    },
    onEnd: t => {
      if (my !== token) return;
      rec = null;
      if (t) text = t;
      if (text) doParse(text);
      else { phase = 'idle'; paint(); }
    }
  });
  if (!rec) {
    rec = null;
    phase = 'idle';
    if (!hint) hint = '语音识别没能启动，直接打字也行';
    paint();
  }
}

function doParse(input) {
  text = input;
  phase = 'parsing';
  paint();
  setTimeout(() => {
    try {
      parsed = parse(input);
      edit = { ...parsed.payload };
      phase = 'parsed';
      paint();
    } catch (e) {
      console.error(e);
      toast('没太听懂，换个说法试试');
      phase = 'idle'; paint();
    }
  }, 220);
}

/* ---------------- 结果表单 ---------------- */
function formFor(p) {
  const e = edit;
  const timeRow = `
    <div class="grid3">
      <div class="field"><label>日期</label><input class="input" type="date" data-f="date" value="${e.date || todayKey()}" /></div>
      <div class="field"><label>开始</label><input class="input" type="time" data-f="start" value="${e.start || '09:00'}" /></div>
      <div class="field"><label>结束</label><input class="input" type="time" data-f="end" value="${e.end || '10:00'}" /></div>
    </div>`;

  if (p.intent === 'event') {
    return `
      <div class="field"><label>标题</label><input class="input" data-f="title" value="${esc(e.title)}" /></div>
      ${timeRow}
      <div class="field"><label>分类</label><div class="pick-row" data-cats>${catChips(e.cat)}</div></div>
      <div class="field"><label>优先级</label><div class="pick-row" data-prios>${prioChips(e.priority)}</div></div>
      ${e.timeInferred ? '<p class="tiny dim">没说具体时间，已按你常用的时间填好。</p>' : ''}`;
  }
  if (p.intent === 'task') {
    return `
      <div class="field"><label>待办</label><input class="input" data-f="title" value="${esc(e.title)}" /></div>
      <div class="grid2">
        <div class="field"><label>日期</label><input class="input" type="date" data-f="date" value="${e.date || todayKey()}" /></div>
        <div class="field"><label>分类</label><div class="pick-row" data-cats>${catChips(e.cat)}</div></div>
      </div>
      <div class="field"><label>优先级</label><div class="pick-row" data-prios>${prioChips(e.priority)}</div></div>`;
  }
  if (p.intent === 'habit') {
    return `
      <div class="field"><label>习惯名称</label><input class="input" data-f="name" value="${esc(e.name)}" /></div>
      <div class="grid3">
        <div class="field"><label>目标值</label><input class="input" type="number" min="1" data-f="value" value="${e.target?.value || 5}" /></div>
        <div class="field"><label>周期</label>
          <select class="select" data-f="per">
            <option value="week" ${e.target?.per === 'week' ? 'selected' : ''}>每周</option>
            <option value="day" ${e.target?.per === 'day' ? 'selected' : ''}>每天</option>
          </select></div>
        <div class="field"><label>方式</label>
          <select class="select" data-f="htype">
            <option value="count" ${e.target?.type === 'count' ? 'selected' : ''}>次数</option>
            <option value="time" ${e.target?.type === 'time' ? 'selected' : ''}>分钟</option>
          </select></div>
      </div>
      ${e.existingId ? '<p class="tiny dim">已匹配到一个已有习惯，确认后直接记为今日打卡。</p>' : ''}`;
  }
  if (p.intent === 'anniv') {
    return `
      <div class="field"><label>名称</label><input class="input" data-f="title" value="${esc(e.title)}" /></div>
      <div class="grid2">
        <div class="field"><label>日期</label><input class="input" type="date" data-f="date" value="${e.date2 || todayKey()}" /></div>
        <div class="field"><label>类型</label>
          <select class="select" data-f="atype">
            <option value="countup" ${e.aType === 'countup' ? 'selected' : ''}>正数（已经 N 天）</option>
            <option value="countdown" ${e.aType === 'countdown' ? 'selected' : ''}>倒数（还有 N 天）</option>
            <option value="yearly" ${e.aType === 'yearly' ? 'selected' : ''}>每年循环</option>
          </select></div>
      </div>`;
  }
  if (p.intent === 'timer') {
    const m = Math.round((e.seconds || 60) / 60);
    return `
      <div class="field"><label>项目</label><input class="input" data-f="type" value="${esc(e.type || '运动')}" /></div>
      <div class="field"><label>目标分钟数</label><input class="input" type="number" min="1" data-f="mins" value="${Math.max(1, m)}" /></div>
      <p class="tiny dim">确认后会跳到倒计时页面，一半和最后 10 秒会自动播报。</p>`;
  }
  // gratitude / note
  return `<div class="field"><label>${p.intent === 'note' ? '碎碎念' : '值得感恩的'}</label>
      <textarea class="textarea" data-f="content">${esc(e.text || '')}</textarea></div>
    <p class="tiny dim">会写进今天的复盘。</p>`;
}

function wireParsed(host) {
  const p = parsed;
  host.querySelectorAll('[data-cats] [data-cat]').forEach(b => b.onclick = () => {
    host.querySelectorAll('[data-cats] .pick').forEach(x => { x.classList.remove('on'); x.style.background = ''; });
    b.classList.add('on'); b.style.background = catOf(b.dataset.cat).hex;
    edit.cat = b.dataset.cat;
  });
  host.querySelectorAll('[data-prios] [data-prio]').forEach(b => b.onclick = () => {
    host.querySelectorAll('[data-prios] .pick').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); edit.priority = +b.dataset.prio;
  });
  host.querySelectorAll('[data-f]').forEach(el => el.addEventListener('change', () => {
    const k = el.dataset.f;
    if (k === 'value' || k === 'mins') return;
    edit[k] = el.value;
  }));

  host.querySelector('[data-again]').onclick = () => { hint = ''; phase = 'idle'; text = ''; parsed = null; paint(); };
  host.querySelector('[data-confirm]').onclick = () => commit(host);
}

/* ---------------- 写入 ---------------- */
function commit(host) {
  const p = parsed;
  const g = k => {
    const el = host.querySelector(`[data-f="${k}"]`);
    return el ? el.value : undefined;
  };
  const edited = { ...edit };

  try {
    if (p.intent === 'event') {
      const title = (g('title') || '').trim();
      if (!title) { toast('标题不能为空'); return; }
      edited.title = title; edited.date = g('date'); edited.start = g('start'); edited.end = g('end') || g('start');
      if (edited.end <= edited.start) edited.end = edited.start;
      upsert('events', mk('event', {
        date: edited.date, title, start: edited.start, end: edited.end,
        cat: edited.cat || 'life', priority: edited.priority || 2,
        important: (edited.priority || 2) === 3, note: ''
      }));
      toast(`已加入 ${relativeDay(edited.date)} 的日程`);
    } else if (p.intent === 'task') {
      const title = (g('title') || '').trim();
      if (!title) { toast('内容不能为空'); return; }
      edited.title = title; edited.date = g('date');
      upsert('tasks', mk('task', {
        date: edited.date, title, cat: edited.cat || 'life',
        priority: edited.priority || 2, important: (edited.priority || 2) === 3, done: false, note: ''
      }));
      toast('已加入待办');
    } else if (p.intent === 'habit') {
      const name = (g('name') || '').trim();
      if (!name) { toast('习惯要有名字'); return; }
      const target = { type: g('htype'), value: Math.max(1, +g('value') || 1), per: g('per') };
      edited.name = name; edited.target = target;
      if (edit.existingId) {
        const h = findById('habits', edit.existingId);
        const date = todayKey();
        if (h && !getCheckin(h.id, date)) {
          upsert('checkins', { id: checkinId(h.id, date), habitId: h.id, date, value: target.type === 'time' ? target.value : 1, at: Date.now() });
          patch('habits', h.id, { target });
          toast(`已为「${h.name}」打卡`);
        } else toast('今天已经打过卡了');
      } else {
        upsert('habits', mk('habit', {
          name, target, note: '', archived: false, order: alive('habits').length
        }));
        toast('习惯已添加');
      }
    } else if (p.intent === 'anniv') {
      const title = (g('title') || '').trim();
      if (!title) { toast('纪念日要有名字'); return; }
      edited.title = title; edited.date2 = g('date'); edited.aType = g('atype');
      upsert('anniversaries', mk('anniv', {
        title, date: edited.date2, type: edited.aType, color: '#E8513C', pinned: false
      }));
      toast('纪念日已保存');
    } else if (p.intent === 'timer') {
      const sec = Math.max(5, (+g('mins') || 1) * 60);
      sessionStorage.setItem('yumi.timer', JSON.stringify({ type: (g('type') || '运动').slice(0, 8), sec }));
      sh.close();
      location.hash = '#/timer';
      return;
    } else if (p.intent === 'gratitude' || p.intent === 'note') {
      const content = (g('content') || '').trim();
      if (!content) { toast('内容不能为空'); return; }
      const key = todayKey();
      const id = `rv_day_${key}`;
      const cur = findById('reviews', id);
      if (p.intent === 'gratitude') {
        const gratitude = [...(cur?.gratitude || []), { id: 'g' + Date.now(), text: content }];
        upsert('reviews', cur ? { ...cur, gratitude } : mk('review', { id, type: 'day', key, gratitude }));
      } else {
        const notes = cur?.notes ? cur.notes + '\n' + content : content;
        upsert('reviews', cur ? { ...cur, notes } : mk('review', { id, type: 'day', key, notes }));
      }
      toast('已写进今天的复盘');
    }

    // 学习：把用户修改过的差异写回词表
    learnFromCorrection(p, edited);
    sh.close();
  } catch (e) {
    console.error(e);
    toast('保存失败：' + e.message);
  }
}