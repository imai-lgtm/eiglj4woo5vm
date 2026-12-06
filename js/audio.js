// 音：効果音は se/（効果音ラボ）。BGM は se/bgm_main.mp3（あれば鳴らす）
// iPhone は audio 要素の音量が効かないので、すべて Web Audio で鳴らす。読み込めなかった音は、その場で合成した音で代わりに鳴らす
let ctx = null, master = null, sfxGain = null, bgmGain = null, voiceGain = null, meter = null;
const voiceBufs = {}; let voiceNode = null, voiceSeq = 0;
let muted = false;
const buffers = {};
const SFX = ['tap', 'good', 'miss', 'clear', 'check', 'stamp', 'start', 'door', 'engine', 'clap', 'perfect', 'line', 'bag'];
const VOL = { tap: 0.45, good: 0.55, miss: 0.5, clear: 0.65, check: 0.55, stamp: 0.8, start: 0.65, door: 0.6, engine: 0.5, clap: 0.55, perfect: 0.6, line: 0.6, bag: 0.8 };
let bgm = { buf: null, node: null, want: false, loading: false };
let noiseBuf = null;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 1024; master.connect(meter);
  sfxGain = ctx.createGain(); sfxGain.gain.value = 0.9; sfxGain.connect(master);
  bgmGain = ctx.createGain(); bgmGain.gain.value = 0.5; bgmGain.connect(master);
  voiceGain = ctx.createGain(); voiceGain.gain.value = 1; voiceGain.connect(master);
  // どのタッチでも音を起こす（電話・画面の切りかえで止まっても、見えているあいだは再開する）
  const wake = () => { if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); };
  ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown'].forEach((e) => window.addEventListener(e, wake, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(wake, 50); });
  window.addEventListener('pageshow', wake); window.addEventListener('focus', wake);
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  try { const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch {}
  // 水の音のもと（ザーッという雑音）
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = last; }
  SFX.forEach(async (n) => {
    try { const r = await fetch(`se/${n}.mp3`); if (!r.ok) return; const ab = await r.arrayBuffer(); buffers[n] = await new Promise((ok, ng) => ctx.decodeAudioData(ab, ok, ng)); } catch {}
  });
  return ctx;
}

function play(name, { vol = VOL[name] ?? 0.6, rate = 1 } = {}) {
  const b = buffers[name]; if (!b) return false;
  const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = vol; s.connect(g).connect(sfxGain); s.start();
  return true;
}
function tone(freq, dur, type = 'triangle', vol = 0.18, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.01 + when, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(sfxGain); o.start(t); o.stop(t + dur + 0.05);
}
const FALLBACK = {
  tap: () => tone(880, 0.06), good: () => tone(1320, 0.15), miss: () => tone(260, 0.2, 'square', 0.06),
  clear: () => [0, 1, 2].forEach((i) => tone(880 * 1.26 ** i, 0.22, 'triangle', 0.16, i * 0.09)),
  check: () => tone(1500, 0.12, 'sine'), stamp: () => tone(120, 0.15, 'sine', 0.4), line: () => tone(1500, 0.15, 'sine'),
};
// 水：シャワー（長め）・泡（短いシュワッ）
function water(dur, { vol = 0.22, freq = 1800, q = 0.7 } = {}) {
  if (!ctx || !noiseBuf) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); const t = ctx.currentTime;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.25, dur * 0.2)); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f).connect(g).connect(sfxGain); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

function level() {
  if (!meter) return 0;
  const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d);
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); return Math.round(m * 1000) / 1000;
}
// 曲の前後の無音（mp3 にする時に付くすき間）を見つける。曲は頭から音が鳴っているので、ほぼ0の所はすき間
function edges(b) {
  const d = b.getChannelData(0), th = 1e-4; let i = 0, j = d.length - 1;
  while (i < d.length && Math.abs(d[i]) < th) i++;
  while (j > i && Math.abs(d[j]) < th) j--;
  return i < j ? [i / b.sampleRate, (j + 1) / b.sampleRate] : null;
}
window.__audio = () => ({ ctx: ctx && ctx.state, loaded: Object.keys(buffers).length, bgm: !!bgm.node, voice: !!voiceNode, level: level(), muted });

export const audio = {
  init() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => {}); },
  get muted() { return muted; },
  setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05); try { localStorage.setItem('nk_mute', m ? '1' : '0'); } catch {} },
  sfx(name, opt) { if (!ctx) return; if (!play(name, opt)) FALLBACK[name]?.(); },
  pico() { tone(1568, 0.12, 'sine', 0.16); tone(2093, 0.22, 'sine', 0.14, 0.09); }, // 「ピコン」
  foam() { water(0.18, { vol: 0.07, freq: 3200, q: 1.2 }); },
  shower() { water(1.6, { vol: 0.25, freq: 2200, q: 0.5 }); },
  wipe() { water(0.22, { vol: 0.05, freq: 900, q: 0.8 }); },
  reel(rate) { tone(300 + rate * 200, 0.05, 'square', 0.03); },
  // BGM：開いてから最初のタッチで鳴らし始める（ファイルが無ければ鳴らさない）
  bgm(on, url = '') {
    if (!ctx || (on && !url && !bgm.buf)) return;
    bgm.want = on;
    if (!on) { if (bgm.node) { const n = bgm.node; bgm.node = null; n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.4); setTimeout(() => { try { n.s.stop(); } catch {} }, 1500); } return; }
    const go = () => {
      if (!bgm.want || !bgm.buf || bgm.node) return;
      const s = ctx.createBufferSource(); s.buffer = bgm.buf; s.loop = true;
      if (bgm.edge) { s.loopStart = bgm.edge[0]; s.loopEnd = bgm.edge[1]; } // mp3 の前後に付く無音をとばして、つなぎ目を切れ目なくする
      const g = ctx.createGain(); g.gain.value = 0; s.connect(g).connect(bgmGain); s.start();
      g.gain.setTargetAtTime(1, ctx.currentTime, 0.6); bgm.node = { s, g };
    };
    if (bgm.buf) return go();
    if (bgm.loading) return;
    bgm.loading = true;
    fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((ab) => new Promise((ok, ng) => ctx.decodeAudioData(ab, ok, ng))).then((b) => { bgm.buf = b; bgm.edge = edges(b); go(); }).catch(() => {});
  },
  // 声：セリフを出したときに鳴らす。前の声は止める。鳴っているあいだは BGM を小さくする
  voice(url) {
    if (!ctx || !url) return;
    this.stopVoice();
    const my = ++voiceSeq;
    const load = voiceBufs[url] || (voiceBufs[url] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((ab) => new Promise((ok, ng) => ctx.decodeAudioData(ab, ok, ng))).catch(() => { delete voiceBufs[url]; return null; }));
    load.then((buf) => {
      if (!buf || my !== voiceSeq) return; // 読み込むあいだに次のセリフへ進んだら鳴らさない
      const s = ctx.createBufferSource(); s.buffer = buf; s.connect(voiceGain); s.start();
      voiceNode = s; this.duck(true);
      s.onended = () => { if (voiceNode === s) { voiceNode = null; this.duck(false); } };
    });
  },
  stopVoice() { voiceSeq++; if (voiceNode) { const s = voiceNode; voiceNode = null; try { s.stop(); } catch {} this.duck(false); } },
  preloadVoice(url) { if (ctx && url && !voiceBufs[url]) voiceBufs[url] = fetch(url).then((r) => r.arrayBuffer()).then((ab) => new Promise((ok, ng) => ctx.decodeAudioData(ab, ok, ng))).catch(() => { delete voiceBufs[url]; return null; }); },
  duck(on) { if (bgmGain && ctx) bgmGain.gain.setTargetAtTime(on ? 0.2 : 0.5, ctx.currentTime, 0.3); },
};
try { muted = localStorage.getItem('nk_mute') === '1'; } catch {}
