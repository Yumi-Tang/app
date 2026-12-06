/* share.js(view) — 小红书分享图生成 */
import { renderShare, downloadCanvas, TEMPLATES } from '../core/share.js';
import { getState, patchSettings } from '../core/store.js';
import { icon, toast, esc, openSheet } from '../core/ui.js';
import { todayKey, humanDate } from '../core/util.js';

let privacy = false;
let thumbs = {};

function render(root) {
  const s = getState();
  privacy = !!s.settings.maskShare;
  root.innerHTML = `
  <div class="topbar">
    <div class="grow">
      <div class="date">SHARE</div>
      <h1>生成分享图</h1>
      <div class="sub">3:4 竖图 · 1080×1440 · 直接发小红书</div>
    </div>
  </div>
  <div class="page stack">
    <div class="card">
      <div class="row-between">
        <div class="grow">
          <b class="small">隐藏具体内容</b>
          <p class="tiny dim" style="margin-top:3px">打开后只显示时间段与数量，不露出待办/日程文字</p>
        </div>
        <button class="switch ${privacy ? 'on' : ''}" data-privacy></button>
      </div>
    </div>

    <div class="share-grid">
      ${TEMPLATES.map(t => `
        <button class="share-tpl" data-tpl="${t.id}">
          <div class="pv"><img data-thumb="${t.id}" alt="${t.name}" /></div>
          <div class="lb">${t.name}<span>${t.desc}</span></div>
        </button>`).join('')}
    </div>

    <div class="card flat">
      <div class="card-title" style="margin-bottom:6px"><i class="dot"></i>隐私说明</div>
      <p class="tiny dim" style="line-height:1.8">
        图片在你的设备上用 canvas 生成，不会上传到任何服务器；<br/>
        左上角固定保留 Yumi 标记，不包含账号、邮箱等身份信息。
      </p>
    </div>
  </div>`;

  root.querySelector('[data-privacy]').onclick = e => {
    privacy = !privacy;
    e.currentTarget.classList.toggle('on', privacy);
    patchSettings({ maskShare: privacy });
    thumbs = {}; buildThumbs(root);
  };
  root.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => openPreview(b.dataset.tpl));
  buildThumbs(root);
}

function buildThumbs(root) {
  TEMPLATES.forEach((t, i) => {
    setTimeout(() => {
      try {
        const cv = renderShare(t.id, { privacy, date: todayKey() });
        const img = root.querySelector(`[data-thumb="${t.id}"]`);
        if (img) img.src = cv.toDataURL('image/jpeg', 0.72);
        thumbs[t.id] = cv;
      } catch (e) { console.warn('预览生成失败', t.id, e); }
    }, i * 120);
  });
}

function openPreview(kind) {
  const tpl = TEMPLATES.find(t => t.id === kind);
  const cv = renderShare(kind, { privacy, date: todayKey() });
  const url = cv.toDataURL('image/png');
  const sh = openSheet({
    title: tpl.name,
    sub: '长按图片可直接保存到相册',
    body: `<div style="border-radius:14px;overflow:hidden;background:var(--surface-2);border:1px solid var(--line)">
        <img src="${url}" style="width:100%;display:block" alt="${tpl.name}" />
      </div>
      <p class="tiny dim center" style="margin-top:8px">${humanDate(todayKey())} · 1080×1440</p>`,
    foot: `<button class="btn" data-c>关闭</button><button class="btn primary" data-save>${icon('download', 16)} 保存图片</button>`
  });
  sh.el.querySelector('[data-c]').onclick = () => sh.close();
  sh.el.querySelector('[data-save]').onclick = () => {
    downloadCanvas(cv, `yumi-${kind}-${todayKey()}.png`);
    toast('已保存，去相册看看');
  };
}

export function mount(root) {
  render(root);
  return () => { };
}

export const meta = { title: '分享', nav: '' };