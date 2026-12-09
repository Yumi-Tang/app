/* speech.js — 语音识别 / 语音播报 / 提示音 */

export const asrSupported = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
export const ttsSupported = () => 'speechSynthesis' in window;

/* ---------------- 语音识别 ---------------- */
let session = null;

function endSession(s, notify) {
  if (!s || s.closed) return;
  s.closed = true;
  clearTimeout(s.guard);
  if (session === s) session = null;
  if (notify && s.onEnd) s.onEnd(String(s.finalText || '').trim());
}

function stopSession(s) {
  if (!s || s.closed || s.wantStop) return;
  s.wantStop = true;
  if (s.started) {
    try { s.rec.stop(); } catch { try { s.rec.abort(); } catch { } }
  }
  /* 部分浏览器在 stop / 未启动时不再触发 onend，这里兜底收尾，避免界面卡在「正在听」 */
  clearTimeout(s.guard);
  s.guard = setTimeout(() => endSession(s, true), 400);
}

/** 开始识别，返回可停止的句柄 */
export function listen({ onInterim, onFinal, onError, onEnd, lang = 'zh-CN', continuous = false } = {}) {
  const old = session;
  if (old) { endSession(old, false); try { old.rec.abort(); } catch { } }

  if (!asrSupported()) {
    onError && onError('当前浏览器不支持语音识别，请改用 Chrome / Edge / Safari，或直接输入文字');
    return null;
  }
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new R();
  rec.lang = lang;
  rec.continuous = continuous;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  const s = { rec, onEnd, finalText: '', closed: false, started: false, wantStop: false, guard: 0 };
  session = s;

  rec.onstart = () => {
    s.started = true;
    /* 会话已被结束（关闭界面 / 超时兜底）或提前点了结束：一启动立刻 abort，避免麦克风被孤立占用 */
    if (s.closed || s.wantStop) { try { rec.abort(); } catch { } }
  };
  rec.onresult = e => {
    if (s.closed) return;
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) s.finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    if (interim) onInterim && onInterim((s.finalText + interim).trim());
    if (s.finalText) onFinal && onFinal(s.finalText.trim());
  };
  rec.onerror = e => {
    if (s.closed) return;
    const map = {
      'not-allowed': '麦克风权限被拒绝，请在浏览器设置中允许',
      'service-not-allowed': '浏览器没有开放语音识别，请检查系统权限，或改用 Chrome / Safari',
      'no-speech': '没听到声音，再试一次',
      'audio-capture': '找不到麦克风',
      'network': '识别服务需要联网',
      'language-not-supported': '当前语言不支持识别',
      'aborted': ''
    };
    if (map[e.error] !== '') onError && onError(map[e.error] || `识别出错（${e.error}）`);
    if (e.error !== 'aborted' && e.error !== 'no-speech') {
      clearTimeout(s.guard);
      s.guard = setTimeout(() => {
        try { rec.abort(); } catch { }
        endSession(s, true);
      }, 400);
    }
  };
  rec.onend = () => endSession(s, true);

  try { rec.start(); } catch (e) {
    endSession(s, false);
    onError && onError('启动识别失败：' + (e && e.message ? e.message : e));
    return null;
  }
  return { stop: () => stopSession(s), abort: () => stopSession(s) };
}

export const stopListening = () => { if (session) stopSession(session); };

/* ---------------- 播报 ---------------- */
let voicesCache = [];
function pickVoice() {
  if (!ttsSupported()) return null;
  if (!voicesCache.length) voicesCache = speechSynthesis.getVoices();
  return voicesCache.find(v => /zh[-_]CN/i.test(v.lang) && /Xiaoxiao|Ting|Mei|Female|女/i.test(v.name))
    || voicesCache.find(v => /zh[-_]CN/i.test(v.lang))
    || voicesCache.find(v => /^zh/i.test(v.lang))
    || null;
}
if (ttsSupported()) {
  speechSynthesis.onvoiceschanged = () => { voicesCache = speechSynthesis.getVoices(); };
  /* 冷启动先把语音列表拉一次，很多安卓机第一次 getVoices 是空的 */
  try { speechSynthesis.getVoices(); } catch { }
}

let speakTimer = 0;
let watchTimer = 0;
let ttsPrimed = false;

const ttsBusy = () => {
  try { return !!speechSynthesis.speaking; } catch { return false; }
};

/* 每次都用新句子：安卓上重复 speak 同一个 utterance 对象不会出声 */
function buildUtter(text, rate, pitch, volume) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = rate; u.pitch = pitch; u.volume = volume;
  const v = pickVoice(); if (v) u.voice = v;
  return u;
}

export function speak(text, { rate = 1, pitch = 1, volume = 1, interrupt = true } = {}) {
  if (!ttsSupported() || !text) return;
  clearTimeout(speakTimer);
  clearTimeout(watchTimer);
  /* 只有引擎真在出声时才 cancel：冷启动时空转 cancel → speak 会被安卓吞掉，这正是刚打开 App 不播报的原因 */
  if (interrupt && ttsBusy()) { try { speechSynthesis.cancel(); } catch { } }

  const fire = retry => {
    const u = buildUtter(text, rate, pitch, volume);
    u.onstart = () => { clearTimeout(watchTimer); };
    try {
      /* 修复手机 Chrome 取消后停在暂停态、新句子不出声 */
      speechSynthesis.resume();
      speechSynthesis.speak(u);
    } catch { }
    /* 看门狗：0.6 秒还没出声说明引擎没接住，换一句新句子再试一次 */
    if (!retry) {
      watchTimer = setTimeout(() => {
        if (ttsBusy()) return;
        try { speechSynthesis.cancel(); } catch { }
        speakTimer = setTimeout(() => fire(true), 80);
      }, 600);
    }
  };
  /* 第一次要在用户点击的同一拍里发声（iOS 要求手势）；之后错开一点，避开 cancel 吞掉新句子 */
  if (!ttsPrimed) {
    fire(false);
    setTimeout(() => { ttsPrimed = true; }, 300);
  } else speakTimer = setTimeout(() => fire(false), 90);
}

export function stopSpeak() {
  clearTimeout(speakTimer);
  clearTimeout(watchTimer);
  if (ttsSupported()) { try { speechSynthesis.cancel(); } catch { } }
}

/* ---------------- 提示音 ---------------- */
let ac = null;
export function beep(freq = 880, dur = 0.09, type = 'sine', gain = 0.16) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination);
    o.start(); o.stop(ac.currentTime + dur);
  } catch { }
}

export function unlockAudio() {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
  } catch { }
}

const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export const cnNumber = n => (n >= 0 && n <= 10 ? CN_NUM[n] : String(n));
