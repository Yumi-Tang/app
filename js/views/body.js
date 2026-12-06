/* body.js — 身体变化：体重、围度、目标与趋势 */
import { getState, subscribe, alive, findById, upsert, remove, patchSettings, addBodySample, BODY_METRICS_DEFAULT } from '../core/store.js';
import { icon, toast, esc, openSheet, confirmDialog, ringSVG } from '../core/ui.js';
import { todayKey, shortDate, humanDate, clamp } from '../core/util.js';
import { line, autoRedraw } from '../core/charts.js';

const METRIC_COLORS = ['#E8513C', '#2E9E68', '#3D6FE5', '#7B61FF', '#F0803C', '#E45C86', '#5B7C99', '#B4763A'];
const UNIT_OPTIONS = ['cm', 'kg', '%', '次'];

let metric = 'weight';
let unsub = null;
let cleanupChart = null;

const num = v => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const fmtVal = v => (v == null ? '--' : String(Math.round(v * 10) / 10));
const records = () => alive('body').filter(r => r.date).sort((a, b) => a.date.localeCompare(b.date));
const seriesOf = key => records().filter(r => num(r[key]) != null);
const metricsOf = () => {
  const list = getState().settings.bodyMetrics;
  return Array.isArray(list) && list.length ? list : BODY_METRICS_DEFAULT;
};
const primaryMetric = ms => ms.find(m => m.key === 'weight') || ms[0];
const goalOf = key => num((getState().settings.bodyGoals || {})[key]);

function deltaText(key, unit) {
  const s = seriesOf(key);
  if (s.length < 2) return '';
  const cur = num(s[s.length - 1][key]);
  const prev = num(s[s.length - 2][key]);
  const first = num(s[0][key]);
  const dTxt = d => (d === 0 ? '持平' : `${d > 0 ? '↑' : '↓'}${Math.abs(Math.round(d * 10) / 10)}${unit}`);
  return `较上次 ${dTxt(cur - prev)} · 较首次 ${dTxt(cur - first)}`;
}

function goalState(key) {
  const goal = goalOf(key);
  const s = seriesOf(key);
  if (goal == null || !s.length) return null;
  const start = num(s[0][key]);
  const cur = num(s[s.length - 1][key]);
  const reach = (start >= goal && cur <= goal) || (start <= goal && cur >= goal);
  const pct = Math.abs(start - goal) < 0.05 ? (reach ? 1 : 0) : clamp((start - cur) / (start - goal));
  return {
    goal, start, cur, pct, reach,
    remain: Math.round((cur - goal) * 10) / 10
  };
}

function render(root) {
  const recs = records();
  const latest = recs[recs.length - 1] || null;
  const ms = metricsOf();
  if (!ms.some(m => m.key === metric)) metric = ms[0].key;
  const mSel = ms.find(m => m.key === metric) || ms[0];
  const series = seriesOf(mSel.key);
  const goalKeys = ms.filter(m => goalOf(m.key) != null && seriesOf(m.key).length);
  const primary = primaryMetric(ms);
  const others = ms.filter(m => m.key !== primary.key);
  const pGoal = goalState(primary.key);
  const pSeries = seriesOf(primary.key);
  const pVal = pSeries.length ? num(pSeries[pSeries.length - 1][primary.key]) : null;

  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">BODY</div>
      <h1>身体变化</h1>
      <div class="sub">${latest ? `${humanDate(latest.date)} · 共 ${recs.length} 条记录` : '记录体重与围度，看看趋势'}</div>
    </div>
    <button class="icon-btn accent" data-add aria-label="记录">${icon('plus', 20)}</button>
  </div>

  <div class="page stack">
    ${recs.length ? `
    <div class="card">
      <div class="row" style="gap:14px">
        <div class="grow">
          <div class="tiny dim">当前${esc(primary.name)}</div>
          <div class="body-big num">${pVal == null ? '--' : fmtVal(pVal)}<small>${esc(primary.unit)}</small></div>
          <div class="body-delta">${deltaText(primary.key, primary.unit) || '再记一次就能看到变化'}</div>
        </div>
        ${pGoal ? `<div class="ring-wrap">
          ${ringSVG(66, 6, pGoal.pct, 'var(--accent)')}
          <div class="ring-txt"><b class="num">${Math.round(pGoal.pct * 100)}%</b><span>目标 ${fmtVal(pGoal.goal)}${esc(primary.unit)}</span></div>
        </div>` : ''}
      </div>
      ${others.length ? `<div class="body-figs">
        ${others.map(m => {
          const v = latest ? num(latest[m.key]) : null;
          return `<div class="body-fig"><span>${esc(m.name)}</span><b class="num">${fmtVal(v)}${v != null ? `<small>${esc(m.unit)}</small>` : ''}</b></div>`;
        }).join('')}
      </div>` : ''}
    </div>` : `
    <div class="empty">
      <b>还没有身体记录</b>先记一次${esc(primary.name)}，之后就能看到趋势
      <div class="mt12"><button class="btn sm" data-sample>载入示例数据</button></div>
    </div>`}

    <div class="card">
      <div class="card-head">
        <div class="card-title"><i class="dot"></i>目标</div>
        <div class="row" style="gap:6px">
          <button class="btn-pill" data-metricedit>${icon('edit', 13)} 类别</button>
          <button class="btn-pill" data-goaledit>${icon('target', 13)} 设置目标</button>
        </div>
      </div>
      ${goalKeys.length ? goalKeys.map(m => {
        const g = goalState(m.key);
        if (!g) return '';
        return `<div class="body-goal">
          <div class="row-between">
            <span class="small">${esc(m.name)}</span>
            <span class="tiny dim num">${fmtVal(g.cur)} → 目标 ${fmtVal(g.goal)} ${esc(m.unit)}</span>
          </div>
          <div class="bar ${g.reach ? 'ok' : 'accent'}"><i style="width:${Math.round(g.pct * 100)}%"></i></div>
          <div class="tiny dim">${g.reach ? '已达成' : `还差 ${fmtVal(Math.abs(g.remain))} ${esc(m.unit)}`} · 起始 ${fmtVal(g.start)} ${esc(m.unit)}</div>
        </div>`;
      }).join('') : `<p class="small dim">设一个目标${esc(primary.name)}或围度，这里会显示进度。</p>`}
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title"><i class="dot"></i>趋势</div>
        <span class="tiny dim">${series.length} 次记录</span>
      </div>
      <div class="chips body-metric-chips">
        ${ms.map(m => `<button class="chip ${m.key === mSel.key ? 'on' : ''}" data-metric="${m.key}">${esc(m.name)}</button>`).join('')}
      </div>
      ${series.length
        ? `<canvas class="chart" data-chart style="height:170px"></canvas>`
        : `<div class="empty" style="padding:18px 12px">还没有${esc(mSel.name)}数据</div>`}
    </div>

    ${recs.length ? `<div class="card">
      <div class="card-head">
        <div class="card-title"><i class="dot"></i>记录</div>
        <span class="tiny dim">点一条可编辑</span>
      </div>
      ${recs.slice().reverse().map(r => {
        const vals = others.filter(m => num(r[m.key]) != null);
        const pv = num(r[primary.key]);
        return `<button class="body-rec" data-edit="${r.id}">
          <div class="d">${shortDate(r.date)}<br/>${humanDate(r.date).split(' ')[1] || ''}</div>
          <div class="bd">
            <div class="w num">${pv != null ? `${fmtVal(pv)}<small>${esc(primary.unit)}</small>` : `<span class="dim">未记${esc(primary.name)}</span>`}</div>
            ${vals.length ? `<div class="ms">${vals.map(m => `<span>${esc(m.name)} ${fmtVal(num(r[m.key]))}</span>`).join('')}</div>` : ''}
            ${r.note ? `<div class="note">${esc(r.note)}</div>` : ''}
          </div>
          <div class="dim">${icon('right', 15)}</div>
        </button>`;
      }).join('')}
    </div>` : ''}

    <div class="card flat">
      <p class="tiny dim" style="line-height:1.7">同一天只保留一条记录，再次保存会覆盖；只填想记的项即可。类别可在「目标 → 类别」里新增或删除。</p>
    </div>
  </div>`;

  wire(root);
  requestAnimationFrame(() => drawChart(root));
}

function drawChart(root) {
  const cv = root.querySelector('[data-chart]');
  if (!cv) { cleanupChart && cleanupChart(); cleanupChart = null; return; }
  const ms = metricsOf();
  const m = ms.find(x => x.key === metric) || ms[0];
  const s = seriesOf(m.key);
  if (!s.length) return;

  const vals = s.map(r => num(r[m.key]));
  const goal = goalOf(m.key);
  const pool = goal != null ? vals.concat([goal]) : vals;
  let lo = Math.min(...pool);
  let hi = Math.max(...pool);
  const pad = Math.max(0.6, (hi - lo) * 0.18);
  lo = Math.round((lo - pad) * 10) / 10;
  hi = Math.round((hi + pad) * 10) / 10;

  const labels = s.map((r, i) => {
    if (s.length <= 7) return shortDate(r.date);
    if (i === 0 || i === s.length - 1 || i === Math.floor(s.length / 2)) return shortDate(r.date);
    return '';
  });

  line(cv, vals, labels, {
    min: lo, max: hi,
    accent: m.color,
    ref: goal,
    refLabel: goal != null ? `目标 ${fmtVal(goal)}` : '',
    showY: true
  });

  cleanupChart && cleanupChart();
  cleanupChart = autoRedraw(() => drawChart(root));
}

function wire(root) {
  root.querySelector('[data-add]')?.addEventListener('click', () => recordSheet({}));
  root.querySelector('[data-sample]')?.addEventListener('click', () => {
    addBodySample();
    toast('已生成示例数据');
  });
  root.querySelector('[data-goaledit]')?.addEventListener('click', () => goalSheet());
  root.querySelector('[data-metricedit]')?.addEventListener('click', () => metricSheet());
  root.querySelectorAll('[data-metric]').forEach(b => b.onclick = () => {
    if (metric === b.dataset.metric) return;
    metric = b.dataset.metric;
    cleanupChart && cleanupChart();
    cleanupChart = null;
    render(root);
  });
  root.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => recordSheet({ id: b.dataset.edit }));
}

function recordSheet({ id = null } = {}) {
  const rec = id ? findById('body', id) : null;
  const date = rec?.date || todayKey();
  const ms = metricsOf();
  const field = m => `<div class="field"><label>${esc(m.name)}（${esc(m.unit)}）</label>
    <input class="input" type="number" inputmode="decimal" step="0.1" min="0" data-f="${m.key}"
      value="${rec && num(rec[m.key]) != null ? num(rec[m.key]) : ''}" placeholder="选填" /></div>`;

  const s = openSheet({
    title: id ? '编辑身体记录' : '记录身体变化',
    sub: id ? '修改后保存，同一天只保留一条' : '只填想记的项，同一天会覆盖',
    body: `
      <div class="field"><label>日期</label>
        <input class="input" type="date" data-f="date" value="${date}" max="${todayKey()}" /></div>
      <div class="grid2">${ms.map(field).join('')}</div>
      <div class="field"><label>备注</label>
        <input class="input" data-f="note" value="${esc(rec?.note || '')}" placeholder="例如：晨起空腹" /></div>
      ${id ? '<button class="btn danger block" data-del>删除这条记录</button>' : ''}
    `,
    foot: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });

  const el = s.el;
  const val = k => el.querySelector(`[data-f="${k}"]`).value.trim();
  el.querySelector('[data-cancel]').onclick = () => s.close();
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (await confirmDialog({ title: '删除这条记录', ok: '删除', danger: true })) {
      remove('body', id);
      s.close();
      toast('已删除');
    }
  });
  el.querySelector('[data-save]').onclick = () => {
    const d = val('date');
    if (!d) { toast('请选择日期'); return; }
    const data = { date: d, note: val('note') };
    let any = false;
    ms.forEach(m => {
      const raw = val(m.key);
      const v = raw === '' ? null : Number(raw);
      if (v != null && !Number.isFinite(v)) return;
      if (v != null) any = true;
      data[m.key] = v == null ? null : Math.round(v * 10) / 10;
    });
    if (!any) { toast('至少填一项数据'); return; }
    const targetId = `body_${d}`;
    if (id && id !== targetId) remove('body', id);
    upsert('body', { id: targetId, ...data });
    s.close();
    toast('已保存');
  };
  return s;
}

function goalSheet() {
  const goals = getState().settings.bodyGoals || {};
  const ms = metricsOf();
  const field = m => `<div class="field"><label>${esc(m.name)}（${esc(m.unit)}）</label>
    <input class="input" type="number" inputmode="decimal" step="0.1" min="0" data-g="${m.key}"
      value="${num(goals[m.key]) != null ? num(goals[m.key]) : ''}" placeholder="不设留空" /></div>`;

  const s = openSheet({
    title: '身体目标',
    sub: '留空表示不设目标',
    body: `<div class="grid2">${ms.map(field).join('')}</div>`,
    foot: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });

  const el = s.el;
  el.querySelector('[data-cancel]').onclick = () => s.close();
  el.querySelector('[data-save]').onclick = () => {
    const next = {};
    ms.forEach(m => {
      const raw = el.querySelector(`[data-g="${m.key}"]`).value.trim();
      if (raw === '') return;
      const v = Number(raw);
      if (Number.isFinite(v) && v > 0) next[m.key] = Math.round(v * 10) / 10;
    });
    patchSettings({ bodyGoals: next });
    s.close();
    toast('目标已更新');
  };
}

function metricSheet() {
  const s = openSheet({
    title: '身体类别',
    sub: '可新增围度或指标；删除后历史数据保留但不再显示',
    body: '',
    foot: `<button class="btn primary" data-done>完成</button>`
  });
  s.el.querySelector('[data-done]').onclick = () => s.close();

  const draw = () => {
    const ms = metricsOf();
    s.body.innerHTML = `
      <div class="list" style="box-shadow:none">
        ${ms.map(m => `<div class="li">
          <div class="ic"><i style="width:13px;height:13px;border-radius:4px;background:${m.color};display:block"></i></div>
          <div class="bd"><b>${esc(m.name)}</b><span>单位 ${esc(m.unit)}</span></div>
          <button class="icon-btn ghost" data-del="${m.key}" aria-label="删除${esc(m.name)}">${icon('trash', 16)}</button>
        </div>`).join('')}
      </div>
      <div class="field" style="margin-top:14px"><label>新增类别</label>
        <div class="row" style="gap:8px">
          <input class="input grow" data-name placeholder="例如：小腿围 / 体脂率" maxlength="12" />
          <select class="select" data-unit style="width:88px">${UNIT_OPTIONS.map(u => `<option value="${u}">${u}</option>`).join('')}</select>
        </div>
      </div>
      <button class="btn block" data-addmetric>${icon('plus', 16)} 添加类别</button>
    `;

    s.body.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
      if (ms.length <= 1) { toast('至少保留一个类别'); return; }
      const m = ms.find(x => x.key === btn.dataset.del);
      if (!m) return;
      const ok = await confirmDialog({ title: `删除「${m.name}」`, text: '历史记录会保留，但不再显示', ok: '删除', danger: true });
      if (!ok) return;
      const goals = { ...(getState().settings.bodyGoals || {}) };
      delete goals[m.key];
      patchSettings({ bodyMetrics: ms.filter(x => x.key !== m.key), bodyGoals: goals });
      draw();
      toast('已删除');
    });

    s.body.querySelector('[data-addmetric]').onclick = () => {
      const nameEl = s.body.querySelector('[data-name]');
      const name = nameEl.value.trim();
      const unit = s.body.querySelector('[data-unit]').value;
      if (!name) { toast('给类别起个名字'); nameEl.focus(); return; }
      if (ms.some(m => m.name === name)) { toast('已经有这个类别了'); return; }
      patchSettings({
        bodyMetrics: [...ms, {
          key: `b_${Date.now().toString(36)}`,
          name: name.slice(0, 12),
          unit,
          color: METRIC_COLORS[ms.length % METRIC_COLORS.length]
        }]
      });
      draw();
      toast('已添加');
    };
  };
  draw();
}

export function mount(root) {
  render(root);
  unsub = subscribe(() => {
    if (root.isConnected) render(root);
  });
  return () => {
    unsub && unsub();
    cleanupChart && cleanupChart();
    cleanupChart = null;
  };
}

export const meta = { title: '身体变化', nav: 'me' };
