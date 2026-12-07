/* forms.js — 复用表单弹层（日程 / 待办 / 习惯 / 目标 / 纪念日） */
import { openSheet, toast, esc, confirmDialog, icon as svgIcon } from '../core/ui.js';
import { upsert, patch, remove, findById, mk, alive } from '../core/store.js';
import { listen, stopListening, asrSupported, stopSpeak } from '../core/speech.js';
import { CATS, catOf, todayKey, uid, ymd, customQuotes, saveCustomQuotes, isEnterSubmit } from '../core/util.js';

const catChips = (sel, allowEmpty = false) => `
  <div class="pick-row" data-cats>
    ${allowEmpty ? `<button class="pick ${!sel ? 'on' : ''}" data-cat="">无</button>` : ''}
    ${CATS.map(c => `<button class="pick cat ${sel === c.id ? 'on' : ''}" data-cat="${c.id}"
      style="${sel === c.id ? `background:${c.hex}` : ''}">
      <i class="cdot" style="width:6px;height:6px;border-radius:50%;background:${c.hex};display:inline-block"></i>${c.name}</button>`).join('')}
  </div>`;

/* ---------------- 日程 ---------------- */
export function eventSheet({ date = todayKey(), id = null, preset = {}, fromTaskId = null } = {}) {
  const e = id ? findById('events', id) : null;
  const d = e?.date || preset.date || date;
  const start = e?.start || preset.start || '09:00';
  const end = e?.end || preset.end || '10:00';
  const title = e?.title || preset.title || '';
  const cat = e?.cat || preset.cat || 'work';
  const important = e ? !!e.important : !!preset.important;
  let mode = (e ? !!e.point : !!preset.point) ? 'point' : 'range';

  const s = openSheet({
    title: id ? '编辑日程' : (fromTaskId ? '待办转为日程' : '新建日程'),
    sub: mode === 'point' ? '只占一个时间点，不占时长' : '时间段 + 分类，重要的事会高亮',
    body: `
      <div class="field"><label>要做什么</label>
        <input class="input" data-f="title" value="${esc(title)}" placeholder="例如：项目评审会" autofocus /></div>
      <div class="field"><label>时间方式</label>
        <div class="pick-row" data-mode>
          <button class="pick ${mode === 'range' ? 'on' : ''}" data-v="range">时间段</button>
          <button class="pick ${mode === 'point' ? 'on' : ''}" data-v="point">时间点</button>
        </div></div>
      <div class="grid3" data-timegrid>
        <div class="field"><label>日期</label><input class="input" type="date" data-f="date" value="${d}" /></div>
        <div class="field"><label>开始</label><input class="input" type="time" data-f="start" value="${start}" /></div>
        <div class="field" data-endwrap><label>结束</label><input class="input" type="time" data-f="end" value="${end}" /></div>
      </div>
      <div class="field"><label>分类</label>${catChips(cat)}</div>
      <div class="row-between" style="padding:2px 0">
        <span class="small muted">标记为重要（时间轴高亮）</span>
        <button class="switch ${important ? 'on' : ''}" data-imp></button>
      </div>
      ${id ? `<div class="row-between" style="padding:2px 0">
        <span class="small muted">已完成</span>
        <button class="switch ${e?.done ? 'on' : ''}" data-done></button>
      </div>` : ''}
      <div class="field"><label>备注</label><textarea class="textarea" data-f="note" placeholder="可选">${esc(e?.note || preset.note || '')}</textarea></div>
      ${id ? '<button class="btn block" data-to-task>没有具体时间了 · 改为待办</button>' : ''}
      ${id ? '<button class="btn danger block" data-del>删除这条日程</button>' : ''}
    `,
    foot: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });

  const el = s.el;
  let curCat = cat, curImp = important, curDone = !!e?.done;
  const read = () => {
    const g = k => (el.querySelector(`[data-f="${k}"]`)?.value || '').trim();
    let st = g('start') || '09:00';
    let en = mode === 'point' ? st : (g('end') || st);
    if (mode !== 'point' && en <= st) {
      const [h, m] = st.split(':').map(Number);
      en = `${String(Math.min(23, h + 1)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    return { date: g('date'), title: g('title'), start: st, end: en, point: mode === 'point', cat: curCat || 'life', priority: curImp ? 3 : 2, important: curImp, done: curDone, note: g('note') };
  };
  const syncMode = () => {
    el.querySelector('[data-endwrap]').style.display = mode === 'point' ? 'none' : '';
    el.querySelector('[data-timegrid]').style.gridTemplateColumns = mode === 'point' ? '1fr 1fr' : '';
    const subEl = el.querySelector('.sheet-sub');
    if (subEl) subEl.textContent = mode === 'point' ? '只占一个时间点，不占时长' : '时间段 + 分类，重要的事会高亮';
  };
  el.querySelectorAll('[data-mode] .pick').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-mode] .pick').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); mode = b.dataset.v; syncMode();
  });
  syncMode();
  el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-cat]').forEach(x => { x.classList.remove('on'); x.style.background = ''; });
    b.classList.add('on');
    if (b.dataset.cat) b.style.background = catOf(b.dataset.cat).hex;
    curCat = b.dataset.cat;
  });
  el.querySelector('[data-imp]').onclick = ev => { curImp = !curImp; ev.currentTarget.classList.toggle('on', curImp); };
  el.querySelector('[data-done]')?.addEventListener('click', ev => { curDone = !curDone; ev.currentTarget.classList.toggle('on', curDone); });
  el.querySelector('[data-cancel]').onclick = () => s.close();
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '删除日程', text: title, ok: '删除', danger: true })) { remove('events', id); s.close(); toast('已删除'); }
  });
  el.querySelector('[data-to-task]')?.addEventListener('click', () => {
    const v = read();
    if (!v.title) { toast('写个标题吧'); return; }
    upsert('tasks', mk('task', { date: v.date, title: v.title, cat: v.cat, priority: v.priority, important: v.important, note: v.note, done: false }));
    if (id) remove('events', id);
    s.close(); toast('已改为待办');
  });
  el.querySelector('[data-save]').onclick = () => {
    const v = read();
    if (!v.title) { toast('写个标题吧'); return; }
    if (!v.date) { toast('选个日期'); return; }
    if (v.point) v.end = v.start;
    if (id) patch('events', id, v); else upsert('events', mk('event', v));
    if (fromTaskId) remove('tasks', fromTaskId);
    s.close();
    toast(fromTaskId ? '待办已转为日程' : (id ? '已更新' : '已加入今日日程'));
  };
  return s;
}

/* ---------------- 待办 ---------------- */
export function taskSheet({ date = todayKey(), id = null, preset = {}, fromEventId = null } = {}) {
  const t = id ? findById('tasks', id) : null;
  const d = t?.date || preset.date || date;
  const title = t?.title || preset.title || '';
  const cat = t?.cat || preset.cat || 'life';
  const important = t ? !!t.important : !!preset.important;

  const s = openSheet({
    title: id ? '编辑待办' : (fromEventId ? '日程转为待办' : '添加待办'),
    sub: '没有具体时间的，都放这里',
    body: `
      <div class="field"><label>待办内容</label>
        <input class="input" data-f="title" value="${esc(title)}" placeholder="例如：预约体检" autofocus /></div>
      <div class="grid2">
        <div class="field"><label>日期</label><input class="input" type="date" data-f="date" value="${d}" /></div>
        <div class="field"><label>分类</label>
          <select class="select" data-f="cat">
            ${CATS.map(c => `<option value="${c.id}" ${cat === c.id ? 'selected' : ''}>${c.name}</option>`).join('')}
          </select></div>
      </div>
      <div class="row-between" style="padding:2px 0">
        <span class="small muted">重要待办（置顶 + 高亮）</span>
        <button class="switch ${important ? 'on' : ''}" data-imp></button>
      </div>
      <div class="field"><label>备注</label><textarea class="textarea" data-f="note" placeholder="可选">${esc(t?.note || preset.note || '')}</textarea></div>
      ${id ? '<button class="btn block" data-to-event>安排具体时间 · 转为日程</button>' : ''}
      ${id ? '<button class="btn danger block" data-del>删除这条待办</button>' : ''}
    `,
    foot: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });
  const el = s.el;
  let curImp = important;
  el.querySelector('[data-imp]').onclick = ev => { curImp = !curImp; ev.currentTarget.classList.toggle('on', curImp); };
  el.querySelector('[data-cancel]').onclick = () => s.close();
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '删除待办', text: title, ok: '删除', danger: true })) { remove('tasks', id); s.close(); }
  });
  el.querySelector('[data-to-event]')?.addEventListener('click', () => {
    const v = { date: el.querySelector('[data-f="date"]').value, title: el.querySelector('[data-f="title"]').value.trim(), cat: el.querySelector('[data-f="cat"]').value, note: el.querySelector('[data-f="note"]').value };
    if (!v.title) { toast('写点内容吧'); return; }
    s.close();
    eventSheet({ preset: { ...v, important: curImp }, fromTaskId: id });
  });
  el.querySelector('[data-save]').onclick = () => {
    const g = k => el.querySelector(`[data-f="${k}"]`).value.trim();
    if (!g('title')) { toast('写点内容吧'); return; }
    const data = { date: g('date'), title: g('title'), cat: g('cat'), priority: curImp ? 3 : 2, important: curImp, note: g('note'), done: t?.done || false };
    if (id) patch('tasks', id, data); else upsert('tasks', mk('task', data));
    if (fromEventId) remove('events', fromEventId);
    s.close(); toast(fromEventId ? '日程已改为待办' : (id ? '已更新' : '已加入待办'));
  };
  return s;
}

/* ---------------- 习惯 ---------------- */
const HABIT_COLORS = ['#E8513C', '#F0803C', '#E0B229', '#2E9E68', '#3D6FE5', '#7B61FF', '#E45C86', '#6B7280'];
const HABIT_ICONS = ['💧', '🏃', '📖', '🧘', '💪', '🌙', '🌅', '🍵'];

export function habitSheet({ id = null, preset = {} } = {}) {
  const h = id ? findById('habits', id) : null;
  const t = { type: 'time', value: 30, step: 10, days: 7, per: 'day', unit: '分钟', ...(h?.target || preset.target || {}) };
  let type = t.type || 'time';
  let icon = h?.icon || preset.icon || '💧';
  let color = h?.color || preset.color || '#E8513C';
  let weekdays = Array.isArray(h?.weekdays) ? [...h.weekdays] : (preset.weekdays || []);
  let per = (h?.target?.per === 'week' || preset?.target?.per === 'week') ? 'week' : 'day';

  const wdChips = () => {
    const all = !weekdays.length || weekdays.length >= 7;
    return ['一', '二', '三', '四', '五', '六', '日'].map((w, i) => {
      const dow = (i + 1) % 7;               // 周一..周日 → 1..6,0
      const on = all || weekdays.includes(dow);
      return `<button class="wd-chip ${on ? 'on' : ''} ${all ? 'all' : ''}" data-wd="${dow}">周${w}</button>`;
    }).join('');
  };
  const cycleOf = wd => {
    const n = wd.length;
    if (!n || n >= 7) return 'every';
    const s = [...wd].sort().join(',');
    if (s === '1,2,3,4,5') return 'workday';
    if (s === '0,6') return 'weekend';
    return 'custom';
  };

  const s = openSheet({
    title: id ? '编辑习惯' : '新建习惯',
    sub: '目标、时间、执行日，一次设好',
    body: `
      <div class="field"><label>习惯名称</label>
        <div class="row" style="gap:8px">
          <input class="input grow" data-f="name" value="${esc(h?.name || preset.name || '')}" placeholder="例如：阅读 20 分钟" autofocus />
          <button class="icon-btn" data-mic title="语音输入">${svgIcon('mic', 18)}</button>
        </div>
        <div class="tiny dim" data-voice-hint style="display:none"></div>
      </div>

      <div class="grid2">
        <div class="field"><label>图标</label>
          <input class="input" data-f="icon" value="${esc(icon)}" maxlength="4" style="text-align:center;font-size:20px" /></div>
        <div class="field"><label>颜色</label>
          <div class="swatch-row" data-colors>
            ${HABIT_COLORS.map(c => `<button class="swatch ${c === color ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}
          </div>
          <div class="chips" style="margin-top:6px">
            ${HABIT_ICONS.slice(0, 8).map(i => `<button class="chip icopic ${i === icon ? 'on' : ''}" data-icon="${i}">${i}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="field"><label>目标类型</label>
        <div class="pick-row" data-type>
          <button class="pick ${type === 'time' ? 'on' : ''}" data-v="time">时长型</button>
          <button class="pick ${type === 'count' ? 'on' : ''}" data-v="count">次数 / 数量型</button>
        </div>
      </div>

      <div class="field"><label>目标周期</label>
        <div class="pick-row" data-per>
          <button class="pick ${t.per !== 'week' ? 'on' : ''}" data-v="day">每天</button>
          <button class="pick ${t.per === 'week' ? 'on' : ''}" data-v="week">每周</button>
        </div>
      </div>

      <div class="grid2">
        <div class="field"><label data-lbl-daily>每日时长</label>
          <input class="input" type="number" min="1" data-f="value" value="${t.value}" /></div>
        <div class="field"><label>单位</label>
          <select class="select" data-f="unit">
            <option value="分钟" ${t.unit === '分钟' ? 'selected' : ''}>分钟</option>
            <option value="次" ${t.unit === '次' ? 'selected' : ''}>次</option>
            <option value="个" ${t.unit === '个' ? 'selected' : ''}>个</option>
          </select></div>
      </div>

      <div class="grid2" data-step-row>
        <div class="field"><label>每次时长</label>
          <input class="input" type="number" min="1" data-f="step" value="${t.step || t.value}" /></div>
        <div class="field" data-days-row><label>每周目标天数</label>
          <input class="input" type="number" min="1" max="7" data-f="days" value="${t.days || 7}" /></div>
      </div>
      <p class="tiny dim" data-hint>当天累计达到「每日时长」即算完成；「每次时长」是点一下格子加多少。</p>

      <div class="grid2">
        <div class="field"><label>提醒时间</label>
          <input class="input" type="time" data-f="remind" value="${h?.remind || preset.remind || ''}" /></div>
        <div class="field"><label>开始日期</label>
          <input class="input" type="date" data-f="start" value="${h ? (h.start || '') : (preset.start || todayKey())}" /></div>
      </div>

      <div class="field"><label>结束日期（可选）</label>
        <input class="input" type="date" data-f="end" value="${h?.end || ''}" />
        <span class="tiny dim">不填＝一直有效；填了之后，过了这天这个习惯就不再出现在打卡表里，历史记录保留</span>
      </div>

      <div data-cycle-wrap>
        <div class="field"><label>执行周期</label>
          <select class="select" data-f="cycle">
            <option value="every" ${weekdays.length && weekdays.length < 7 ? '' : 'selected'}>每天</option>
            <option value="workday" ${cycleOf(weekdays) === 'workday' ? 'selected' : ''}>工作日（周一至周五）</option>
            <option value="weekend" ${cycleOf(weekdays) === 'weekend' ? 'selected' : ''}>周末</option>
            <option value="custom" ${cycleOf(weekdays) === 'custom' ? 'selected' : ''}>自定义</option>
          </select>
        </div>

        <div class="field" style="margin-top:14px"><label>执行日期</label>
          <div class="wd-row" data-wds>${wdChips()}</div>
          <div class="tiny dim" style="margin-top:6px" data-wd-hint>每天＝七天全选；点掉某一天就自动变成自定义，只有勾上的日子需要做</div>
        </div>
      </div>
      <p class="tiny dim" data-weekly-hint style="display:none">每周型不限定星期几：这一周做够次数就算完成，哪天做都可以</p>

      ${id ? `<div class="grid2"><button class="btn" data-arch>删除</button><button class="btn" data-reset>清空打卡</button></div>` : ''}
    `,
    foot: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`,
    onClose: () => stopListening()
  });

  const el = s.el;
  const q = k => el.querySelector(`[data-f="${k}"]`);

  const syncPer = () => {
    const weekly = per === 'week';
    el.querySelector('[data-cycle-wrap]').style.display = weekly ? 'none' : '';
    el.querySelector('[data-weekly-hint]').style.display = weekly ? '' : 'none';
  };
  const syncLabels = () => {
    const isTime = type === 'time';
    const perDay = per !== 'week';
    const noun = isTime ? '时长' : (q('unit').value === '个' ? '数量' : '次数');
    el.querySelector('[data-lbl-daily]').textContent = (perDay ? '每日' : '每周') + noun;
    el.querySelector('[data-step-row]').style.display = isTime ? '' : 'none';
    el.querySelector('[data-days-row]').style.display = perDay ? '' : 'none';
    const unitNow = q('unit').value;
    if (isTime) { if (unitNow !== '分钟') q('unit').value = '分钟'; }
    else if (unitNow === '分钟') q('unit').value = '次';
    el.querySelector('[data-hint]').textContent = isTime
      ? (perDay
        ? '当天累计达到「每日时长」即算完成；「每次时长」是点一下格子加多少。'
        : '这一周累计到这个时长就算完成；「每次时长」是点一下格子加多少。')
      : (perDay
        ? '点一下格子记一次，记满「每日次数」即算完成。'
        : '这一周记满这么多次就算完成，哪天做都可以。');
    syncPer();
  };
  syncLabels();

  el.querySelectorAll('[data-type] .pick').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-type] .pick').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); type = b.dataset.v;
    // 换类型时把显然不合适的数值调成合理默认，避免「每周 30 次」
    const v = +q('value').value || 0;
    if (type === 'count' && v > 10) q('value').value = '1';
    if (type === 'time' && v < 5) { q('value').value = '30'; q('step').value = '10'; }
    syncLabels();
  });
  el.querySelectorAll('[data-per] .pick').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-per] .pick').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); per = b.dataset.v; syncLabels();
  });
  q('unit').addEventListener('change', syncLabels);
  el.querySelectorAll('[data-colors] .swatch').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-colors] .swatch').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); color = b.dataset.c;
  });
  el.querySelectorAll('[data-icon]').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-icon]').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); icon = b.dataset.icon; q('icon').value = icon;
  });
  el.querySelector('[data-wds]').addEventListener('click', e => {
    const b = e.target.closest('[data-wd]');
    if (!b) return;
    const dow = +b.dataset.wd;
    const all = !weekdays.length || weekdays.length >= 7;
    let base = all ? [0, 1, 2, 3, 4, 5, 6] : [...weekdays];
    base = base.includes(dow) ? base.filter(x => x !== dow) : [...base, dow];
    weekdays = base.length >= 7 ? [] : base;
    el.querySelector('[data-wds]').innerHTML = wdChips();
    q('cycle').value = cycleOf(weekdays);
  });
  q('cycle').addEventListener('change', () => {
    const v = q('cycle').value;
    if (v === 'every') weekdays = [];
    if (v === 'workday') weekdays = [1, 2, 3, 4, 5];
    if (v === 'weekend') weekdays = [0, 6];
    el.querySelector('[data-wds]').innerHTML = wdChips();
  });
  el.querySelector('[data-cancel]').onclick = () => s.close();
  const micBtn = el.querySelector('[data-mic]');
  const voiceHint = el.querySelector('[data-voice-hint]');
  let micHandle = null;
  let micErr = '';
  const setPick = (sel, v) => {
    el.querySelectorAll(`${sel} .pick`).forEach(x => x.classList.toggle('on', x.dataset.v === v));
  };
  const applySpeech = raw => {
    const text = (raw || '').trim().replace(/[。，,.！!?？]$/, '');
    if (!text) return;
    const tm = text.match(/(\d{1,2})\s*[:：点]\s*(\d{1,2})?\s*(半)?/);
    if (tm) {
      const hh = Math.min(23, +tm[1]);
      const mm = tm[2] ? Math.min(59, +tm[2]) : (tm[3] ? 30 : 0);
      q('remind').value = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
    }
    if (/每周|一周|这周/.test(text)) { per = 'week'; setPick('[data-per]', 'week'); }
    else if (/每天|每日|天天/.test(text)) { per = 'day'; setPick('[data-per]', 'day'); }
    const num = text.match(/(\d+)\s*(分钟|分|次|个)/);
    if (num) {
      const n = Math.max(1, +num[1]);
      const u = num[2] === '分' ? '分钟' : num[2];
      q('value').value = String(n);
      if (u === '分钟') { type = 'time'; setPick('[data-type]', 'time'); q('unit').value = '分钟'; q('step').value = String(Math.min(n, 10)); }
      else { type = 'count'; setPick('[data-type]', 'count'); q('unit').value = u; }
    }
    const clean = text
      .replace(/[（(]\s*\d{1,2}\s*[:：点]\s*\d{0,2}\s*分?\s*[)）]/g, '')
      .replace(/\d{1,2}\s*[:：点]\s*\d{0,2}\s*(半)?/g, '')
      .replace(/\d+\s*(分钟|分|次|个)/g, '')
      .replace(/(每天|每日|天天|每周|一周|这周|打卡|习惯|目标|记录|完成)/g, '')
      .trim();
    q('name').value = clean || text;
    syncLabels();
    voiceHint.textContent = '已识别：' + text;
  };
  micBtn.onclick = () => {
    if (micHandle) { stopListening(); return; }
    stopSpeak();
    micErr = '';
    voiceHint.style.display = '';
    if (!asrSupported()) { voiceHint.textContent = '这个浏览器不支持语音识别，直接打字也一样'; return; }
    voiceHint.textContent = '正在听…说完自动填进来';
    micBtn.classList.add('rec');
    micHandle = listen({
      onFinal: txt => applySpeech(txt),
      onEnd: txt => {
        micHandle = null; micBtn.classList.remove('rec');
        if (!txt) voiceHint.textContent = micErr || '没听到内容，再点一次试试';
      },
      onError: msg => { micErr = msg || ''; if (msg) toast(msg); }
    });
    if (!micHandle) { micBtn.classList.remove('rec'); voiceHint.textContent = micErr || '语音识别没能启动，直接打字也行'; }
  };

  el.querySelector('[data-reset]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '清空打卡记录', text: '只清这个习惯的历史，习惯本身保留', ok: '清空', danger: true })) {
      alive('checkins').filter(c => c.habitId === id).forEach(c => remove('checkins', c.id));
      s.close(); toast('已清空');
    }
  });
  el.querySelector('[data-arch]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '删除习惯', text: '打卡记录也会一起移除', ok: '删除', danger: true })) {
      alive('checkins').filter(c => c.habitId === id).forEach(c => remove('checkins', c.id));
      remove('habits', id); s.close();
    }
  });

  el.querySelector('[data-save]').onclick = () => {
    const g = k => (q(k).value || '').trim();
    if (!g('name')) { toast('给习惯起个名字'); return; }
    const isTime = type === 'time';
    const value = Math.max(1, +g('value') || 1);
    const days = Math.min(7, Math.max(1, +g('days') || 7));
    const unit = isTime ? '分钟' : (q('unit').value === '个' ? '个' : '次');
    const target = {
      type,
      per,
      value,
      step: isTime ? Math.max(1, +g('step') || value) : 1,
      days: per === 'day' ? days : 7,
      unit
    };
    const data = {
      name: g('name'),
      icon: g('icon') || '💧',
      color,
      remind: g('remind'),
      start: g('start'),
      end: g('end'),
      weekdays: per === 'week' ? [] : [...weekdays].sort(),
      target,
      archived: false
    };
    if (id) patch('habits', id, data);
    else upsert('habits', mk('habit', { ...data, order: alive('habits').length, note: '' }));
    s.close(); toast(id ? '已更新' : '习惯已添加');
  };
  return s;
}

/* ---------------- 目标 ---------------- */
export function goalSheet({ cell = 0, id = null } = {}) {
  const g = id ? findById('goals', id) : null;
  const krs = g?.krs ? [...g.krs] : [];
  const s = openSheet({
    title: id ? '编辑目标' : '添加目标',
    sub: '目标要能被判断完成',
    body: `
      <div class="field"><label>目标</label>
        <input class="input" data-f="title" value="${esc(g?.title || '')}" placeholder="例如：完成年度核心项目上线" autofocus /></div>
      <div class="field"><label>关键结果（可选，勾选即推进进度）</label>
        <div class="stack-sm" data-krs></div>
        <div class="row" style="margin-top:8px">
          <input class="input" data-kr-input placeholder="添加一条关键结果后回车" />
          <button class="btn sm" data-kr-add>添加</button>
        </div>
      </div>
      <div class="field"><label>没有关键结果时，手动进度 <span data-pv class="muted">${g?.progress || 0}%</span></label>
        <input type="range" min="0" max="100" step="5" value="${g?.progress || 0}" data-f="progress" style="width:100%" /></div>
      <div class="field"><label>截止时间（可选）</label><input class="input" type="date" data-f="due" value="${esc(g?.due || '')}" /></div>
      <div class="field"><label>备注</label><textarea class="textarea" data-f="note" placeholder="为什么是这个目标">${esc(g?.note || '')}</textarea></div>
      ${id ? '<button class="btn danger block" data-del>删除这个目标</button>' : ''}
    `,
    foot: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });
  const el = s.el;
  const list = el.querySelector('[data-krs]');
  const drawKrs = () => {
    list.innerHTML = krs.length ? krs.map((k, i) => `
      <div class="row" style="gap:8px">
        <button class="todo-box" data-kr-t="${i}" style="width:20px;height:20px;border-radius:7px;border:1.5px solid var(--line);display:grid;place-items:center;${k.done ? 'background:var(--ink);color:#fff' : ''}">${k.done ? '✓' : ''}</button>
        <span class="grow small">${esc(k.text)}</span>
        <button class="tiny dim" data-kr-d="${i}">删除</button>
      </div>`).join('') : '<p class="tiny dim">还没有关键结果</p>';
    list.querySelectorAll('[data-kr-t]').forEach(b => b.onclick = () => { const i = +b.dataset.krT; krs[i].done = !krs[i].done; drawKrs(); });
    list.querySelectorAll('[data-kr-d]').forEach(b => b.onclick = () => { krs.splice(+b.dataset.krD, 1); drawKrs(); });
  };
  drawKrs();
  const addKr = () => {
    const inp = el.querySelector('[data-kr-input]');
    if (!inp.value.trim()) return;
    krs.push({ id: uid('kr'), text: inp.value.trim(), done: false });
    inp.value = ''; drawKrs();
  };
  el.querySelector('[data-kr-add]').onclick = addKr;
  el.querySelector('[data-kr-input]').addEventListener('keydown', e => { if (isEnterSubmit(e)) { e.preventDefault(); addKr(); } });
  el.querySelector('[data-f="progress"]').addEventListener('input', e => { el.querySelector('[data-pv]').textContent = e.target.value + '%'; });
  el.querySelector('[data-cancel]').onclick = () => s.close();
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '删除目标', ok: '删除', danger: true })) { remove('goals', id); s.close(); }
  });
  el.querySelector('[data-save]').onclick = () => {
    const gv = k => el.querySelector(`[data-f="${k}"]`).value.trim();
    if (!gv('title')) { toast('写下这个目标'); return; }
    const data = { cell, title: gv('title'), krs, progress: +gv('progress') || 0, due: gv('due'), note: gv('note'), status: g?.status || 'active' };
    if (id) patch('goals', id, data); else upsert('goals', mk('goal', data));
    s.close(); toast('目标已保存');
  };
  return s;
}

/* ---------------- 纪念日 ---------------- */
const ANNIV_COLORS = ['#E8513C', '#F0803C', '#2E9E68', '#3D6FE5', '#7B61FF', '#E45C86'];

export function annivSheet({ id = null, preset = {} } = {}) {
  const a = id ? findById('anniversaries', id) : null;
  const color = a?.color || '#E8513C';
  const type = a?.type || 'countup';
  const s = openSheet({
    title: id ? '编辑纪念日' : '添加纪念日',
    sub: '倒数、正数、每年循环',
    body: `
      <div class="field"><label>名称</label>
        <input class="input" data-f="title" value="${esc(a?.title || '')}" placeholder="例如：在一起 / 妈妈生日" autofocus /></div>
      <div class="grid2">
        <div class="field"><label>日期</label><input class="input" type="date" data-f="date" value="${a?.date || preset.date || ymd(new Date())}" /></div>
        <div class="field"><label>类型</label>
          <select class="select" data-f="type">
            <option value="countup" ${type === 'countup' ? 'selected' : ''}>正数（已经 N 天）</option>
            <option value="countdown" ${type === 'countdown' ? 'selected' : ''}>倒数（还有 N 天）</option>
            <option value="yearly" ${type === 'yearly' ? 'selected' : ''}>每年循环</option>
          </select></div>
      </div>
      <div class="field"><label>颜色</label>
        <div class="pick-row" data-color>
          ${ANNIV_COLORS.map(c => `<button class="pick" data-c="${c}" style="background:${color === c ? c : 'transparent'};border-color:${c};width:40px;padding:0;justify-content:center">
            <i style="width:16px;height:16px;border-radius:50%;background:${c};display:block"></i></button>`).join('')}
        </div>
      </div>
      <div class="row-between"><span class="small muted">固定在首页顶部</span><button class="switch ${a?.pinned ? 'on' : ''}" data-pin></button></div>
      ${id ? '<button class="btn danger block" data-del>删除</button>' : ''}
    `,
    foot: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });
  const el = s.el;
  let c = color, pinned = !!a?.pinned;
  el.querySelectorAll('[data-color] [data-c]').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-color] [data-c]').forEach(x => x.style.background = 'transparent');
    b.style.background = b.dataset.c; c = b.dataset.c;
  });
  el.querySelector('[data-pin]').onclick = e => { pinned = !pinned; e.currentTarget.classList.toggle('on', pinned); };
  el.querySelector('[data-cancel]').onclick = () => s.close();
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '删除纪念日', ok: '删除', danger: true })) { remove('anniversaries', id); s.close(); }
  });
  el.querySelector('[data-save]').onclick = () => {
    const g = k => el.querySelector(`[data-f="${k}"]`).value.trim();
    if (!g('title') || !g('date')) { toast('名称和日期都要填'); return; }
    const data = { title: g('title'), date: g('date'), type: g('type'), color: c, pinned, note: a?.note || '' };
    if (id) patch('anniversaries', id, data); else upsert('anniversaries', mk('anniv', data));
    s.close(); toast('已保存');
  };
  return s;
}

/* ---------------- 金句库 ---------------- */
export function quoteSheet({ onChange } = {}) {
  const s = openSheet({
    title: '我的金句',
    sub: '内置 40 句轮流出现，加几句自己的会一起轮换',
    body: `
      <div class="field"><label>写一句</label>
        <textarea class="textarea" data-q placeholder="想对自己说的话，一句就够"></textarea></div>
      <div class="field"><label>类型</label>
        <div class="pick-row" data-k>
          <button class="pick on" data-v="激励">激励</button>
          <button class="pick" data-v="舒缓">舒缓</button>
        </div></div>
      <div class="field"><label>已添加</label><div class="stack-sm" data-list></div></div>
    `,
    foot: `<button class="btn" data-c>关闭</button><button class="btn primary" data-add>加进去</button>`
  });
  const el = s.el;
  let kind = '激励';
  const draw = () => {
    const list = customQuotes();
    const box = el.querySelector('[data-list]');
    box.innerHTML = list.length
      ? list.map((q, i) => `<div class="row" style="gap:8px;padding:6px 0;border-bottom:1px solid var(--line-2)">
          <span class="tiny dim" style="width:26px">${esc(q.k || '')}</span>
          <span class="grow small">${esc(q.t)}</span>
          <button class="tiny dim" data-d="${i}">删除</button></div>`).join('')
      : '<p class="tiny dim">还没有自己的句子，上面的手写一句就行。</p>';
    box.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      const l = customQuotes(); l.splice(+b.dataset.d, 1); saveCustomQuotes(l); draw(); onChange && onChange();
    });
  };
  draw();
  el.querySelectorAll('[data-k] .pick').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-k] .pick').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); kind = b.dataset.v;
  });
  el.querySelector('[data-c]').onclick = () => s.close();
  el.querySelector('[data-add]').onclick = () => {
    const ta = el.querySelector('[data-q]');
    const text = ta.value.trim();
    if (text.length < 2) { toast('多写几个字吧'); return; }
    const l = customQuotes();
    l.push({ t: text.slice(0, 60), k: kind, id: uid('q') });
    saveCustomQuotes(l);
    ta.value = ''; draw();
    toast('已加入金句库');
    onChange && onChange();
  };
  return s;
}