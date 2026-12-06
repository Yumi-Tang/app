/* speech.js — 语音识别 / 语音播报 / 提示音 */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition | 0;

export const asrSupported = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
export const ttsSupported = () => 'speechSynthesis' in window;

let current = null;

/** 开始识别，返回可停止的句柄 */
export function listen({ onInterim, onFinal, onError, onEnd, lang = 'zh-CN', continuous = false } = {}) {
  if (!asrSupported()) { onError && onError('当前浏览器不支持语音识别，请改用 Chrome / Edge / Safari，或直接输入文字'); return null; }
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new R();
  rec.lang = lang;
  rec.continuous = continuous;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let finalText = '';
  rec.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    if (interim) onInterim && onInterim(finalText + interim);
    if (finalText) onFinal && onFinal(finalText.trim());
  };
  rec.onerror = e => {
    const map = {
      'not-allowed': '麦克风权限被拒绝，请在浏览器设置中允许',
      'no-speech': '没听到声音，再试一次',
      'audio-capture': '找不到麦克风',
      'network': '识别服务需要联网',
      'aborted': ''
    };
    if (map[e.error] !== '') onError && onError(map[e.error] || `识别出错（${e.error}）`);
  };
  rec.onend = () => { onEnd && onEnd(finalText.trim()); current = null; };
  try { rec.start(); current = rec; } catch (e) { onError && onError('启动识别失败：' + e.message); return null; }
  return { stop: () => { try { rec.stop(); } catch { } }, abort: () => { try { rec.abort(); } catch { } } };
}

export const stopListening = () => { if (current) { try { current.stop(); } catch { } } };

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
}

export function speak(text, { rate = 1, pitch = 1, volume = 1, interrupt = true } = {}) {
  if (!ttsSupported() || !text) return;
  if (interrupt) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = rate; u.pitch = pitch; u.volume = volume;
  const v = pickVoice(); if (v) u.voice = v;
  speechSynthesis.speak(u);
}

export function stopSpeak() { if (ttsSupported()) speechSynthesis.cancel(); }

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