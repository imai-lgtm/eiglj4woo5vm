// ぬくもり号、出発！：画面と操作。ルールは logic.js、3D は three/*.js
import { CONFIG, WASH_SHAPE, GUIDE, WHO, faceOf, MEMO, ITEMS, FACTS, SCENES, IDX, RECORD, RECORD_PICK, createGame, seededRandom } from './logic.js';
import { audio } from './audio.js';
import { SURVEY_API, BGM, RECRUIT_URL, LINKS } from './config.js';
import { VOICE } from './voice.js';

// 確認用の指定（?ts=速さ・?seed=乱数・?scene=場面）と window.__game は、自分のパソコン（localhost）で開いたときだけ使える
const DEV = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const Q = new URLSearchParams(DEV ? location.search : '');
let TS = +(Q.get('ts') ?? 1); if (!(TS > 0)) TS = 1;
const SEED = Q.get('seed') ? +Q.get('seed') : null;
const $ = (s, r = document) => r.querySelector(s);
const frame = $('#frame'), layer = $('#layer'), threeEl = $('#three'), paint = $('#paint'), fxc = $('#fx');
frame.addEventListener('scroll', () => { if (frame.scrollTop || frame.scrollLeft) frame.scrollTop = frame.scrollLeft = 0; }); // 画面の外へのびる手で、枠がずれないように（古いスマホ向け）
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const U = () => Math.min(frame.clientWidth / 390, frame.clientHeight / 720); // 1 の大きさ（CSS の --u と同じ）

let g, S;
function newGame() { g = createGame({ random: SEED !== null ? seededRandom(SEED) : Math.random }); S = g.state; }
newGame();

// ---------------- 場面の絵（2枚を重ねて じわっと切りかえる。読み込んでから切りかえるので黒い画面が出ない） ----------------
const BGS = ['title', 'office_morning', 'load_bg', 'van_inside', 'tanaka_bed', 'hair', 'bath', 'hose_bg', 'lunch', 'suzuki_room', 'wipe', 'office_evening', 'later'];
const bgImg = {};
const loadBg = (n) => bgImg[n] || (bgImg[n] = new Promise((ok) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); i.onerror = () => ok(null); i.src = `img/bg/${n}.webp`; }));
const bgEls = [$('#bgA'), $('#bgB')];
let bgOn = 0, bgNow = '', bgWant = '';
let bgMode = { mode: 'fit', pos: [0.5, 0.5], dim: false };
function setBg(name, mode = 'fit', { pos = [0.5, 0.5], dim = false } = {}) {
  const key = `${name}|${mode}|${pos}|${dim}`;
  bgWant = key; bgMode = { mode, pos, dim };
  if (!name) { bgEls.forEach((e) => e.classList.remove('on')); bgNow = key; return Promise.resolve(); }
  if (key === bgNow) return Promise.resolve();
  return loadBg(name).then(() => {
    if (bgWant !== key) return;
    const nx = bgEls[1 - bgOn], old = bgEls[bgOn];
    nx.src = `img/bg/${name}.webp`;
    nx.className = `bg ${mode}${dim ? ' dim' : ''}`;
    nx.style.setProperty('--pos', `${pos[0] * 100}% ${pos[1] * 100}%`);
    requestAnimationFrame(() => { nx.classList.add('on'); old.classList.remove('on'); });
    bgOn = 1 - bgOn; bgNow = key;
  });
}
// 絵の中の位置（0〜1）と、枠の中の位置（px）の行き来
function bgRect() {
  const W = frame.clientWidth, H = frame.clientHeight, ar = 1296 / 864;
  if (bgMode.mode === 'fit') return { x: 0, y: 0, w: W, h: W * ar };
  const s = Math.max(W / 864, H / 1296), w = 864 * s, hh = 1296 * s;
  return { x: (W - w) * bgMode.pos[0], y: (H - hh) * bgMode.pos[1], w, h: hh };
}
const imgPx = (u, v) => { const r = bgRect(); return { x: r.x + u * r.w, y: r.y + v * r.h }; };
const pxImg = (x, y) => { const r = bgRect(); return { u: (x - r.x) / r.w, v: (y - r.y) / r.h }; };
function framePt(e) { const b = frame.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }

// ---------------- 共通の部品 ----------------
function setFace(el, who, f) {
  const i = faceOf(who, f);
  if (i < 0) { el.classList.add('none'); return; }
  el.classList.remove('none');
  el.style.backgroundPosition = `${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%`;
}
const faceStyle = (who, f) => { const i = faceOf(who, f); return `background-position:${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%`; };

// 先輩のひとこと（上。作業の手元をかくさない）
const guideEl = $('#guide');
let guideKey = '';
function guide(key, over) {
  const G = over || GUIDE[key];
  if (!G) { guideEl.hidden = true; guideKey = ''; return; }
  const k = key + (over ? over.text : '');
  if (k === guideKey && !guideEl.hidden) return;
  guideKey = k;
  setFace($('.g-face', guideEl), G.who, G.f);
  $('.g-text', guideEl).textContent = G.text;
  if (VOICE[G.text]) audio.voice(VOICE[G.text]);
  guideEl.hidden = false;
  guideEl.classList.remove('flash'); void guideEl.offsetWidth; guideEl.classList.add('flash');
}

// 会話の枠（下）：文字は少しずつ出す。押すと全部出る → もう一度押すと次へ
const talkEl = $('#talk');
const talk = {
  key: null, full: '', shown: 0, typing: false, choices: null, onChoose: null, onNext: null,
  show(key, line, { choices = null, onChoose = null, onNext = null } = {}) {
    if (key === this.key) return;
    this.key = key; this.full = line.text; this.shown = 0; this.typing = true;
    this.choices = choices; this.onChoose = onChoose; this.onNext = onNext;
    setFace($('.t-face', talkEl), line.who, line.f);
    $('.t-name', talkEl).textContent = WHO[line.who]?.name || '';
    $('.t-text', talkEl).textContent = '';
    $('.t-choices', talkEl).innerHTML = '';
    if (VOICE[line.text]) audio.voice(VOICE[line.text]); else audio.stopVoice(); // 声のあるセリフだけ読み上げる
    talkEl.hidden = false;
    talkEl.classList.toggle('choosing', !!choices);
    talkEl.classList.add('typing');
    talkEl.classList.remove('in'); void talkEl.offsetWidth; talkEl.classList.add('in');
  },
  hide() { talkEl.hidden = true; this.key = null; audio.stopVoice(); },
  finish() {
    this.shown = this.full.length; this.typing = false;
    $('.t-text', talkEl).textContent = this.full;
    talkEl.classList.remove('typing');
    if (this.choices && !$('.t-choices', talkEl).children.length) {
      const box = $('.t-choices', talkEl);
      this.choices.forEach(({ text, k, end }) => {
        const b = h(`<button class="choice${end ? " end" : ""}">${esc(text)}</button>`);
        b.addEventListener('click', (e) => { e.stopPropagation(); if (this.onChoose && this.onChoose(k)) audio.sfx('tap'); });
        box.appendChild(b);
      });
    }
  },
  update(dt) {
    if (talkEl.hidden || !this.typing) return;
    this.shown += dt * 38;
    if (this.shown >= this.full.length) this.finish();
    else $('.t-text', talkEl).textContent = this.full.slice(0, Math.floor(this.shown));
  },
  tap() {
    if (talkEl.hidden) return false;
    if (this.typing) { this.finish(); return true; }
    if (this.choices) return false;
    if (this.onNext) { this.onNext(); return true; }
    return false;
  },
};
talkEl.addEventListener('click', (e) => { if (e.target.closest('.choice')) return; talk.tap(); });

// 会社のホントのこと（ピコン）
const factEl = $('#fact');
const factQ = [];
let factT = 0;
function factShow(id) { factQ.push(id); }
function factStep(dt) {
  if (factT > 0) {
    factT -= dt;
    if (factQ.length && factT < 3.0) factT = 0; // 次の話のカードが来たら、1.2秒見せたあと すぐ入れかえる（会話とずれないように）
    if (factT <= 0) factEl.hidden = true;
    if (factT > 0 || !factQ.length) return;
  }
  const id = factQ.shift(); if (!id) return;
  const F = FACTS[id];
  $('.f-title', factEl).textContent = F.title; $('.f-text', factEl).textContent = F.text;
  factEl.hidden = false; factEl.style.animation = 'none'; void factEl.offsetWidth; factEl.style.animation = '';
  factT = 4.2; audio.pico();
}

function toast(text) {
  const t = h(`<div class="toast-in">${esc(text)}</div>`);
  const box = $('#toast'); box.innerHTML = ''; box.appendChild(t);
}
function praise(title, sub = '', stars = null) {
  const st = stars === null ? '' : `<div class="stars">${[1, 2, 3].map((i) => (i <= stars ? '★' : '<span class="off">★</span>')).join('')}</div>`;
  const p = h(`<div class="praise"><b>${esc(title)}</b>${st}${sub ? `<span>${esc(sub)}</span>` : ''}</div>`);
  frame.appendChild(p);
  setTimeout(() => { p.style.transition = 'opacity .4s'; p.style.opacity = 0; setTimeout(() => p.remove(), 450); }, 1700);
  if (stars === null || stars >= 2) confetti(stars === 3 ? 90 : 50);
}
function dock(label, fn, { bottom = 24, glow = true, sub = false } = {}) {
  const d = h(`<div class="dock" style="bottom:calc(${bottom} * var(--u) + env(safe-area-inset-bottom))"><button class="btn${glow ? ' glow' : ''}${sub ? ' sub' : ''}">${esc(label)}</button></div>`);
  $('button', d).addEventListener('click', (e) => { e.stopPropagation(); if (fn() !== false) audio.sfx('tap'); });
  layer.appendChild(d);
  return d;
}

// 少しあとに出す（その間に場面が変わったら出さない）
function later(fn, ms) { const gg = g, i = S.i; setTimeout(() => { if (g === gg && S.i === i) fn(); }, ms); }

// 紙吹雪
const fx = fxc.getContext('2d');
let parts = [];
function confetti(n = 60) {
  const W = frame.clientWidth;
  const cols = ['#d43f8d', '#f2b544', '#4fb79a', '#7ec4f2', '#ff8fb8', '#ffffff'];
  for (let i = 0; i < n; i++) parts.push({ x: W * (0.2 + Math.random() * 0.6), y: frame.clientHeight * 0.38, vx: (Math.random() - 0.5) * 9, vy: -6 - Math.random() * 7, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4, c: cols[i % cols.length], s: 5 + Math.random() * 5, life: 2.4 });
}
function hearts(n = 6) {
  const b = $('#thanksBox').getBoundingClientRect(), f = frame.getBoundingClientRect();
  for (let i = 0; i < n; i++) parts.push({ heart: true, x: frame.clientWidth / 2 + (Math.random() - 0.5) * 120, y: frame.clientHeight * 0.5, tx: b.left - f.left + 20, ty: b.top - f.top + 14, t: -i * 0.08, life: 1.3, s: 12 });
}
function fxStep(dt) {
  const W = frame.clientWidth, H = frame.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (fxc.width !== Math.round(W * dpr) || fxc.height !== Math.round(H * dpr)) { fxc.width = Math.round(W * dpr); fxc.height = Math.round(H * dpr); }
  fx.setTransform(dpr, 0, 0, dpr, 0, 0); fx.clearRect(0, 0, W, H);
  parts = parts.filter((p) => (p.life -= dt) > 0);
  for (const p of parts) {
    if (p.heart) {
      p.t += dt; if (p.t < 0) continue;
      const k = Math.min(1, p.t / 1.0), e = k * k * (3 - 2 * k);
      const x = p.x + (p.tx - p.x) * e, y = p.y + (p.ty - p.y) * e - Math.sin(k * Math.PI) * 60;
      fx.globalAlpha = 1 - Math.max(0, (k - 0.85) / 0.15); fx.fillStyle = '#d43f8d';
      fx.beginPath(); const s = p.s * (1 - k * 0.4);
      fx.moveTo(x, y + s * 0.35); fx.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.4, y - s * 1.1, x, y - s * 0.45); fx.bezierCurveTo(x + s * 0.4, y - s * 1.1, x + s, y - s * 0.4, x, y + s * 0.35); fx.fill();
      continue;
    }
    p.vy += 18 * dt; p.vx *= 0.99; p.x += p.vx * dt * 40; p.y += p.vy * dt * 40; p.r += p.vr;
    fx.globalAlpha = Math.min(1, p.life); fx.fillStyle = p.c;
    fx.save(); fx.translate(p.x, p.y); fx.rotate(p.r); fx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); fx.restore();
  }
  fx.globalAlpha = 1;
}

// なぞる絵（泡・拭いたあと）のキャンバス
const pc = paint.getContext('2d');
function paintReset(on) {
  const W = frame.clientWidth, H = frame.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  paint.width = Math.round(W * dpr); paint.height = Math.round(H * dpr);
  pc.setTransform(dpr, 0, 0, dpr, 0, 0); pc.clearRect(0, 0, W, H);
  paint.classList.toggle('on', !!on);
}

// 指のお手本（手の絵が動く）
function handDemo(points, { loop = true, dur = 1.6 } = {}) {
  const el = h('<div class="hand"></div>');
  layer.appendChild(el);
  let t = 0, alive = true;
  const step = (dt) => {
    if (!alive) return;
    t += dt;
    const pts = typeof points === 'function' ? points() : points;
    if (!pts || !pts.length) return;
    let k = (t % (dur + 0.6)) / dur;
    if (!loop && t > dur) k = 1;
    el.style.opacity = k > 1 ? 0 : 1;
    k = Math.min(1, k);
    const f = k * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), r = f - i;
    const a = pts[Math.max(0, i)], b = pts[Math.min(pts.length - 1, i + 1)] || a;
    const x = a.x + (b.x - a.x) * r, y = a.y + (b.y - a.y) * r;
    const s = U();
    el.style.left = `${x - 14 * s}px`; el.style.top = `${y - 6 * s}px`;
  };
  return { step, remove() { alive = false; el.remove(); } };
}

// ---------------- 上の時計・ありがとう・メニュー ----------------
const hud = $('#hud');
let thanksShown = 0;
function hudUpdate() {
  const sc = SCENES[S.i];
  const show = !['title', 'intro', 'result'].includes(sc.type) && S.started;
  hud.hidden = !show;
  if (!show) return;
  const clockOf = () => { for (let i = S.i; i >= 0; i--) if (SCENES[i].clock) return SCENES[i]; return sc; };
  const c = clockOf();
  $('#place').textContent = c.place || ''; $('#clock').textContent = c.clock || '';
  if (thanksShown !== S.thanks) {
    thanksShown = S.thanks; $('#thanks').textContent = S.thanks;
    const b = $('#thanksBox'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  }
}
const menu = $('#menu'), confirmEl = $('#confirm');
function soundLabel() { $('#soundBtn').textContent = audio.muted ? '音：オフ（押すとオン）' : '音：オン（押すとオフ）'; }
$('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); audio.sfx('tap'); soundLabel(); menu.hidden = false; });
$('#closeMenu').addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = true; });
$('#soundBtn').addEventListener('click', (e) => { e.stopPropagation(); audio.init(); audio.setMuted(!audio.muted); soundLabel(); audio.sfx('tap'); });
$('#restartBtn').addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = true; confirmEl.hidden = false; });
$('#noRestart').addEventListener('click', (e) => { e.stopPropagation(); confirmEl.hidden = true; });
$('#yesRestart').addEventListener('click', (e) => { e.stopPropagation(); confirmEl.hidden = true; restart(); });
[menu, confirmEl].forEach((m) => m.addEventListener('pointerdown', (e) => e.stopPropagation()));

function restart() {
  if (view?.dispose) view.dispose();
  view = null; cur = -1; layer.innerHTML = ''; talk.hide(); guide(null); factQ.length = 0; factEl.hidden = true;
  paintReset(false); threeEl.style.visibility = 'hidden';
  newGame(); thanksShown = 0;
  $('#thanks').textContent = 0;
}

// ---------------- 場面ごとの画面 ----------------
let view = null, cur = -1;
const VIEWS = {};

function build() {
  if (view?.dispose) view.dispose();
  layer.innerHTML = ''; talk.hide(); guide(null); paintReset(false);
  $('#toast').innerHTML = '';
  const sc = SCENES[S.i];
  if (sc.type !== 'talk') { factQ.length = 0; factT = 0; factEl.hidden = true; } // 作業の場面ではカードで手元をかくさない（結果画面に全部並ぶ）
  threeEl.style.visibility = ['carry', 'setup', 'hose'].includes(sc.type) ? 'visible' : 'hidden';
  view = (VIEWS[sc.type] || VIEWS.talk)(sc) || {};
  // 次の場面の絵を先に読んでおく
  for (let i = S.i + 1; i < Math.min(SCENES.length, S.i + 4); i++) if (SCENES[i].bg) loadBg(SCENES[i].bg);
}

// タイトル
VIEWS.title = () => {
  setBg('title', 'cover', { pos: [0.5, 0.5] });
  const el = h(`<div class="title">
    <span class="sub">福祉の里　しごと体験ゲーム</span>
    <h1><small>訪問入浴</small>ぬくもり号、<br>出発！</h1>
    <div class="co">株式会社 福祉の里</div>
    <div class="dock"><button class="btn glow" id="go">はじめる</button><span class="note">約7分・音が出ます</span></div></div>`);
  layer.appendChild(el);
  $('#go', el).addEventListener('click', (e) => {
    e.stopPropagation(); audio.init(); audio.sfx('start'); audio.bgm(true, BGM); g.actions.start();
  });
};

// はじめの説明（前提を1枚で）
VIEWS.intro = () => {
  setBg('title', 'cover', { dim: true });
  const el = h(`<div class="intro">
    <span class="tag">あなたの役</span>
    <h2>福祉の里の訪問入浴チームに<br>入ったばかりの新人です</h2>
    <p>今日は先輩2人と入浴車「ぬくもり号」に乗って、お宅を2軒まわります。お風呂の準備から片付け、記録まで、訪問入浴の1日を体験しよう。</p>
    <div class="team">
      <div><i style="${faceStyle('sato')}"></i>先輩 佐藤さん<br>運転・道具の係</div>
      <div><i style="${faceStyle('yama')}"></i>看護師 山本さん<br>体調の確認</div>
      <div class="me"><i>私</i>あなた<br>新人スタッフ</div>
    </div>
    <button class="btn glow">1日を始める</button></div>`);
  layer.appendChild(el);
  $('.btn', el).addEventListener('click', (e) => { e.stopPropagation(); if (g.actions.introNext()) audio.sfx('tap'); });
};

// 会話
VIEWS.talk = (sc) => {
  setBg(sc.bg, 'fit');
  if (sc.id === 'tanaka' || sc.id === 'suzuki') audio.sfx('door');
  if (sc.move) { // 移動の場面：どこからどこへ向かうかを、道のりの上を進む車で見せる
    audio.sfx('engine');
    layer.appendChild(h(`<div class="move-card"><div class="mv-head">移動中</div><div class="mv-road"><span class="mv-pin">${esc(sc.move[0])}</span><span class="mv-line"><i class="mv-car"></i></span><span class="mv-pin to">${esc(sc.move[1])}</span></div></div>`));
  }
  return {
    update() {
      const T = S.talk; if (!T) return;
      const L = sc.lines[T.line];
      if (T.reply) {
        talk.show(`${S.i}:${T.line}:r:${T.reply.text}`, T.reply, { onNext: () => { if (g.actions.tap()) audio.sfx('tap'); } });
      } else if (T.choosing) {
        talk.show(`${S.i}:${T.line}:c${T.asked ? T.asked.length : ''}`, L.ask && T.asked && T.asked.length ? { ...L, text: L.again } : L, { choices: T.order.map((k) => ({ text: L.choice[k].text, k, end: !!L.choice[k].end })), onChoose: (k) => g.actions.choose(k) });
      } else {
        talk.show(`${S.i}:${T.line}`, L, { onNext: () => { if (g.actions.tap()) audio.sfx('tap'); } });
      }
    },
    down() { talk.tap(); },
  };
};

// 朝のメモ（タブレット）
VIEWS.memo = () => {
  setBg('office_morning', 'cover', { dim: true });
  guide('memo');
  const el = h(`<div class="tablet"><div class="tab-screen">
    <div class="tab-head"><span>今日の訪問　2軒</span><span class="count">大事なこと <b id="mcount">0</b>/3</span></div>
    ${MEMO.map((c) => `<div class="card"><h3>${esc(c.title)}</h3>${c.items.map((it) => `<button class="row" data-id="${it.id}"><span class="mk"></span>${esc(it.text)}</button>`).join('')}</div>`).join('')}
    <div class="dock" id="mdock"></div></div></div>`);
  layer.appendChild(el);
  el.querySelectorAll('.row').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = b.dataset.id;
    if (!g.actions.memoTap(id)) return;
    if (!S.memo.found.includes(id)) {
      b.classList.remove('no'); void b.offsetWidth; b.classList.add('no');
      guide('memo', { who: 'sato', f: 'teach', text: 'それも大事な情報。でも今は、\nお風呂で特に気をつけることを探そう。' });
    }
  }));
  let doneShown = false;
  return {
    update() {
      $('#mcount', el).textContent = S.memo.found.length;
      const hint = g.memoHint();
      el.querySelectorAll('.row').forEach((b) => { const hit = S.memo.found.includes(b.dataset.id); b.classList.toggle('hint', hint.includes(b.dataset.id)); b.classList.toggle('hit', hit); $('.mk', b).textContent = hit ? '★' : ''; });
      if (!doneShown && S.memo.found.length >= 3) {
        doneShown = true; guide('memoDone');
        praise('3つ覚えた！', '', S.memo.miss === 0 ? 3 : S.memo.miss <= 2 ? 2 : 1);
        const b = h('<button class="btn glow">車庫へ行く</button>');
        b.addEventListener('click', (e) => { e.stopPropagation(); if (g.actions.memoNext()) audio.sfx('tap'); });
        $('#mdock', el).appendChild(b);
      }
    },
  };
};

// 積み込み（チェック表を見て、棚から車へ）
VIEWS.load = () => {
  setBg('load_bg', 'cover', { pos: [0.5, 0.25] });
  guide('load');
  const need = CONFIG.load.need;
  const el = h(`<div>
    <div class="timer" style="top:auto">⏱ <b id="ltime">0.0</b>秒</div>
    <div class="cargo" id="cargo"></div>
    <div class="ldock">
      <div class="checklist"><b>今日のチェック表（2軒分）</b><ul>${Object.keys(need).map((k) => `<li data-id="${k}">${ITEMS[k].name}<span><i>0</i>/${need[k]}</span></li>`).join('')}</ul></div>
      <div class="shelf">${S.load.shelf.map((k) => `<button class="slot" data-id="${k}"><i style="background-position:${((ITEMS[k].sheet % 4) * 100) / 3}% ${(Math.floor(ITEMS[k].sheet / 4) * 100) / 2}%"></i><em>${ITEMS[k].name}</em></button>`).join('')}</div>
    </div></div>`);
  layer.appendChild(el);
  el.classList.toggle('short', frame.clientHeight / U() < 720); // 画面が短いときは棚を低くして、車の荷台を見せる
  const cargo = $('#cargo', el);
  const placeCargo = () => {
    const a = imgPx(0.34, 0.43), b = imgPx(0.80, 0.56), ld = $('.ldock', el), tm = $('.timer', el);
    const hgt = b.y - a.y, top = Math.min(a.y, ld.offsetTop - hgt - 6 * U()); // 画面が短いときは、棚にかくれない所まで上げる
    Object.assign(cargo.style, { left: `${a.x}px`, top: `${top}px`, width: `${b.x - a.x}px`, height: `${hgt}px` });
    tm.style.top = `${Math.max(140 * U(), ld.offsetTop - 40 * U())}px`; tm.style.left = 'auto'; tm.style.right = `${10 * U()}px`;
  };
  requestAnimationFrame(placeCargo);
  let nLoaded = 0;
  el.querySelectorAll('.slot').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = b.dataset.id;
    if (!g.actions.loadTap(id)) return;
    const last = S.load.last;
    if (last.ok) {
      const sb = b.getBoundingClientRect(), fb = frame.getBoundingClientRect(), cb = cargo.getBoundingClientRect();
      const it = ITEMS[id];
      const f = h(`<div class="fly" style="left:${sb.left - fb.left + sb.width / 2 - 35 * U()}px;top:${sb.top - fb.top}px;background-position:${((it.sheet % 4) * 100) / 3}% ${(Math.floor(it.sheet / 4) * 100) / 2}%"></div>`);
      layer.appendChild(f);
      const k = nLoaded++;
      const tx = cb.left - fb.left + ((k % 5) / 5) * cb.width + 4, ty = cb.top - fb.top + Math.floor(k / 5) * cb.height * 0.45 - 6;
      requestAnimationFrame(() => { f.style.transform = `translate(${tx - parseFloat(f.style.left)}px, ${ty - parseFloat(f.style.top)}px) scale(.62)`; });
      setTimeout(() => { f.style.transition = 'none'; f.style.left = `${tx}px`; f.style.top = `${ty}px`; f.style.transform = 'scale(.62)'; f.style.transformOrigin = '0 0'; }, 560);
      if (S.load.combo >= 3) { const c = h(`<div class="combo" style="left:${cb.left - fb.left + cb.width / 2 - 30}px;top:${cb.top - fb.top - 20}px">${S.load.combo}連続！</div>`); layer.appendChild(c); setTimeout(() => c.remove(), 900); }
    } else {
      b.classList.remove('no'); void b.offsetWidth; b.classList.add('no');
      if (last.why === 'wrong') guide('load', { who: 'sato', f: 'teach', text: `${ITEMS[id].name}は、今日は使わないよ。\nチェック表をよく見てね。` });
      else guide('load', { who: 'sato', f: 'teach', text: `${ITEMS[id].name}はもう足りているよ。\nチェック表の数を見てね。` });
    }
  }));
  let doneShown = false;
  return {
    update() {
      const L = S.load; if (!L) return;
      $('#ltime', el).textContent = L.t.toFixed(1);
      for (const li of el.querySelectorAll('.checklist li')) { const id = li.dataset.id, n = L.loaded[id] || 0; $('i', li).textContent = n; li.classList.toggle('done', n >= need[id]); }
      el.querySelectorAll('.slot').forEach((b) => b.classList.toggle('hint', L.hint === b.dataset.id));
      if (!doneShown && L.done) {
        doneShown = true; guide('loadDone');
        const st = L.miss === 0 && L.t < CONFIG.load.par ? 3 : L.miss <= 1 ? 2 : 1;
        praise('積み込み完了！', `${L.t.toFixed(1)}秒・間違い${L.miss}回`, st);
        later(() => dock('ぬくもり号、出発！', () => { audio.sfx('engine'); return g.actions.loadNext(); }, { bottom: 300 }), 600);
      }
    },
    resize: placeCargo,
  };
};

// 3D の場面（運び込み・準備・ホース巻き）：使う前に読み込む
function view3d(sc, file, start) {
  const ld = h('<div class="loading3d"><div class="spin"></div></div>');
  layer.appendChild(ld);
  const holder = { mod: null, dead: false };
  import(`./three/${file}.js`).then((m) => {
    if (holder.dead) return;
    holder.mod = m.create(threeEl);
    // 画像と人がそろうまでは隠しておく（読み込み中の真っ黒な人・床を見せない）。15秒たったら、そろわなくても出す
    threeEl.style.visibility = 'hidden';
    const t0 = performance.now();
    const wait = () => {
      if (holder.dead) return;
      const ok = ((globalThis.__texPending?.() ?? 0) === 0 && (holder.mod.ready?.() ?? true)) || performance.now() - t0 > 15000;
      if (!ok) { requestAnimationFrame(wait); return; }
      ld.remove(); threeEl.style.visibility = 'visible'; holder.shown = true;
      start(holder.mod);
    };
    wait();
  }).catch((err) => {
    console.warn('3D load', err);
    ld.remove();
    guide(null, { who: 'sato', f: 'worry', text: '3Dの画面を読み込めなかったよ。\n通信の良い所で、もう一度試してね。' });
    dock('次へ進む', () => { g.jump(S.i + 1); });
  });
  return holder;
}

// 運び込み（3D・自分の目線）：道は先輩がリード。指を置いている間、2人で進む。段差・角・置く所で「せーの」
const CUE_TALK = {
  step: 'carryStep',
  turn: { who: 'sato', f: 'teach', text: '角を曲がるよ。輪が重なったら\n「せーの」で、2人いっしょに\n向きを変えよう。' },
  down: { who: 'sato', f: 'teach', text: 'ベッドの横に着いたよ。\n「せーの」で、そっと下ろそう。' },
};
const CUE_REPLY = {
  step: ['せーの、ぴったり！いい息だね。\nこのまま奥の和室まで行こう。', '段差は、声をかけ合って上がるんだ。\nこのまま奥の和室まで行こう。'],
  turn: ['ぴったり！角は、2人で声を\nかけ合うと、壁に当てずに回れるんだ。', 'ちょっとずれたね。大丈夫、\n角は声をかけ合って、ゆっくりね。'],
};
VIEWS.carry = (sc) => {
  setBg(null);
  guide('carry');
  let demo = null, touched = false, doneShown = false, down = false, lastMiss = 0, bubbleT = 0, cueShown = null;
  const bubble = h('<div class="bubble"></div>'); layer.appendChild(bubble);
  const chip = h('<div class="chip" style="left:calc(10 * var(--u));top:auto;bottom:calc(16 * var(--u))">息ぴったり <b id="good">0</b>/3</div>'); layer.appendChild(chip);
  const seeno = h('<div class="seeno" hidden><div class="ring"></div><button class="bt">せーの</button></div>'); layer.appendChild(seeno);
  $('.bt', seeno).addEventListener('pointerdown', (e) => { e.stopPropagation(); g.actions.carryLift(); });
  const holder = view3d(sc, 'carry', () => {}); // お手本の指は update で1つだけ出す（2つ作ると、動かない指が左上に残る）
  return {
    down(e) { if (S.carry?.waitLift) { g.actions.carryLift(); return; } down = true; touched = true; if (demo) { demo.remove(); demo = null; } g.actions.carryAim({ x: 0, y: 0 }); },
    move() {},
    up() { down = false; g.actions.carryAim(null); },
    update(dt) {
      const K = S.carry, m = holder.mod;
      if (!K) return;
      if (m) m.update(K, dt);
      if (down && !K.waitLift && !K.done && !K.target) g.actions.carryAim({ x: 0, y: 0 }); // せーののあとも、指を置いたままなら進む
      if (demo) demo.step(dt);
      $('#good', chip).textContent = K.good; chip.hidden = K.done; // 運び終わったら消す（「次へ」と重ならないように）
      if (K.miss !== lastMiss) { lastMiss = K.miss; bubbleT = 1.6; bubble.textContent = 'おっと、息がずれた！'; }
      bubbleT -= dt; bubble.classList.toggle('on', bubbleT > 0);
      if (m && bubbleT > 0) { const p = m.senpaiScreen(); bubble.style.left = `${p.x}px`; bubble.style.top = `${p.y}px`; }
      seeno.hidden = !K.waitLift;
      if (K.waitLift) {
        if (cueShown !== K.cue) { cueShown = K.cue; const t = CUE_TALK[K.cue]; if (typeof t === 'string') guide(t); else guide('carryStep', t); }
        // 輪がボタンのふちに重なる瞬間（K.ring＝1）が、判定のまん中。押してよい間は輪の色が変わる
        const sc2 = Math.max(0.45, 0.78 + 0.95 * (1 - K.ring));
        const rg = $('.ring', seeno), hit = Math.abs(K.ring - 1) * CONFIG.carry.ringWide < 0.4;
        rg.style.transform = `scale(${sc2})`;
        rg.style.opacity = K.ring > 1.3 ? 0.4 : 1;
        rg.classList.toggle('hit', hit);
      } else if (cueShown && CUE_REPLY[cueShown] && !K.done) {
        const ok = (K.cueScore[cueShown] ?? 0) > 0.6;
        guide('carry', { who: 'sato', f: ok ? 'smile' : 'teach', text: CUE_REPLY[cueShown][ok ? 0 : 1] });
        cueShown = null;
      }
      if (!touched && !demo && m) demo = handDemo(() => m.pathScreen(), { dur: 1.2 });
      if (K.done && !doneShown) {
        doneShown = true;
        if (K.good === 3) guide('carryDone'); else guide('carryDone', { who: 'sato', f: 'smile', text: '運び込めたね、ありがとう！\n2人で声をかけ合うのが、いちばんのコツ。' });
        const st = K.good === 3 ? 3 : K.good >= 1 ? 2 : 1;
        praise('運び込み完了！', `息ぴったり ${K.good}/3`, st);
        later(() => dock('次へ：お風呂の準備', () => g.actions.carryNext()), 700);
      }
    },
    dispose() { holder.dead = true; if (holder.mod) holder.mod.dispose(); },
    get mod() { return holder.mod; },
  };
};

// お風呂の準備（3D）：シートを広げる → 浴槽を置く → ホースをつなぐ → お湯の温度
VIEWS.setup = (sc) => {
  setBg(null);
  guide('sheet');
  let demo = null, down = false, last = null, lastY = null, step = '', doneShown = false, tempEl = null, hoseDemoDone = false;
  const holder = view3d(sc, 'setup', () => {});
  const stepUI = (st) => {
    step = st;
    if (demo) { demo.remove(); demo = null; }
    const m = holder.mod;
    if (st === 'sheet') { guide('sheet'); if (m) demo = handDemo(() => m.sheetDemo(), { dur: 1.0 }); }
    if (st === 'tub') { guide('tub'); if (m) demo = handDemo(() => { const p = m.tubSpotScreen(); return [p, p]; }, { dur: 0.6 }); }
    if (st === 'hose') guide('hose'); // 手本の指は、カメラが洗面所の方を向き終わってから（update で出す）
    if (st === 'temp') { guide('temp'); showTemp(); }
    if (st === 'done' && !doneShown) {
      doneShown = true; guide('setupDone'); if (tempEl) tempEl.remove();
      const S2 = S.setup; const st2 = S2.miss === 0 && S2.t < CONFIG.setup.par ? 3 : S2.miss <= 1 ? 2 : 1;
      praise('準備完了！', '38℃、ちょうどいいお湯', st2);
      later(() => dock('次へ：お風呂', () => g.actions.setupNext()), 700);
    }
  };
  function showTemp() {
    const C = CONFIG.setup.temp;
    tempEl = h(`<div class="temp"><div class="val"><b id="tv">41.0</b><small>℃</small></div>
      <div class="bar" id="tbar"><div class="knob" id="tk"></div></div>
      <div class="row2"><button class="pm" data-d="-0.5">－</button><button class="btn" id="tok">この温度にする</button><button class="pm" data-d="0.5">＋</button></div></div>`);
    layer.appendChild(tempEl);
    const set = (t) => { g.actions.setupTemp(t); audio.sfx('tap', { vol: 0.25, rate: 0.8 + (S.setup.temp - 36) / 12 }); };
    tempEl.querySelectorAll('.pm').forEach((b) => b.addEventListener('pointerdown', (e) => { e.stopPropagation(); set(S.setup.temp + +b.dataset.d); }));
    const bar = $('#tbar', tempEl);
    const drag = (e) => { const r = bar.getBoundingClientRect(); set(C.min + ((e.clientX - r.left) / r.width) * (C.max - C.min)); };
    let dragging = false;
    bar.addEventListener('pointerdown', (e) => { e.stopPropagation(); dragging = true; drag(e); });
    tempEl.addEventListener('pointermove', (e) => { if (dragging) drag(e); });
    tempEl.addEventListener('pointerup', () => { dragging = false; });
    tempEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    $('#tok', tempEl).addEventListener('click', (e) => {
      e.stopPropagation(); g.actions.setupTempOk();
      if (!S.setup.done) {
        const hot = S.setup.temp > C.want;
        guide('temp', { who: 'yama', f: 'serious', text: S.setup.miss >= 2 ? '朝のメモを思い出して。\n田中さんは「ぬるめの38℃」が好きだったね。' : hot ? 'ちょっと熱いかな。\n田中さんの好みは、もう少しぬるめだよ。' : 'ちょっとぬるいかな。\n田中さんの好みの温度は、何℃だった？' });
      }
    });
  }
  return {
    down(e) {
      const m = holder.mod; if (!m || !S.setup) return;
      down = true; last = m.pick(e.clientX, e.clientY); lastY = e.clientY;
      if (demo && step !== 'temp') { demo.remove(); demo = null; }
      if (S.setup.step === 'tub') { if (!g.actions.setupPlace(last)) { toast('シートの上に置こう'); audio.sfx('miss'); } }
      if (S.setup.step === 'hose' && m.settled()) g.actions.setupHose(last);
    },
    move(e) {
      const m = holder.mod; if (!m || !down || !S.setup) return;
      // シート：画面を上から下へなぞる＝自分の方へ引っぱって広げる
      if (S.setup.step === 'sheet' && lastY !== null) { const dy = e.clientY - lastY; if (dy > 0 && dy < frame.clientHeight * 0.3) g.actions.setupSheet(dy / frame.clientHeight * 1.3); }
      lastY = e.clientY;
      const p = m.pick(e.clientX, e.clientY); if (!p) return;
      if (S.setup.step === 'hose' && m.settled()) g.actions.setupHose(p);
      m.finger(p);
      last = p;
    },
    up() { down = false; last = null; lastY = null; if (holder.mod) holder.mod.finger(null); },
    update(dt) {
      const m = holder.mod, S2 = S.setup; if (!S2) return;
      if (m) m.update(S2, dt);
      if (m && S2.step !== step) stepUI(S2.step);
      if (m && step === 'hose' && !demo && !hoseDemoDone && m.settled()) { hoseDemoDone = true; demo = handDemo(() => m.hoseScreen(), { dur: 2.2 }); }
      if (demo) demo.step(dt);
      if (tempEl) {
        const C = CONFIG.setup.temp;
        $('#tv', tempEl).textContent = S2.temp.toFixed(1);
        $('#tk', tempEl).style.left = `${((S2.temp - C.min) / (C.max - C.min)) * 100}%`;
      }
    },
    dispose() { holder.dead = true; if (holder.mod) holder.mod.dispose(); },
    get mod() { return holder.mod; },
  };
};

// 自分の手（2Dの絵・自分の目線）：指先を画面の点に置き、腕は画面の外のひじの方へのばす。腕の下は袖をのばしてつなぐ（画面の下まで切れない）
let HANDJ = null;
fetch('img/hands/hands.json').then((r) => r.json()).then((j) => { HANDJ = j; }).catch(() => {});
// 遠近：手の絵を指先を軸に手前へ倒す（tilt 度）。腕は手前（画面のはし）ほど太く短く見える（同じ太さの長い腕にならない）
const HAND_TILT = 45, HAND_PK = 3;
function fpHand(name, side, elbow = [-0.35, 0.66]) { // side：'L'（左手）／'R'（右手）。elbow：左手のひじ（枠の幅・高さの割合。右手は左右反対）
  const el = h('<div class="fphand"><img alt="" draggable="false"><i></i></div>'); layer.appendChild(el);
  const img = el.firstElementChild, tail = el.lastElementChild;
  const st = { x: null, y: null, name: '' };
  const use = (n) => { if (st.name === n) return; st.name = n; img.src = `img/hands/${n}.webp`; tail.style.backgroundImage = `url(img/hands/${n}.webp)`; };
  use(name);
  return {
    el, use,
    // (x, y)：指先の位置（px）。size：絵の幅（px）。k：追いつく速さ（1＝すぐ）
    place(x, y, size, k = 1, tilt = HAND_TILT) {
      const J = HANDJ && HANDJ[st.name]; if (!J) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = '';
      if (st.x === null || k >= 1) { st.x = x; st.y = y; } else { st.x += (x - st.x) * k; st.y += (y - st.y) * k; }
      const w = size, hh = w * J.h / J.w, W = frame.clientWidth, H = frame.clientHeight;
      const ex = (side === 'L' ? elbow[0] : 1 - elbow[0]) * W, ey = elbow[1] * H; // ひじ（画面の外）
      const tl = tilt * Math.PI / 180, pp = HAND_PK * w;
      const base = Math.atan2((J.bx - J.ax) * w, (1 - J.ay) * hh * Math.cos(tl)), want = Math.atan2(ex - st.x, ey - st.y);
      const th = Math.max(-1.1, Math.min(1.1, base - want));
      const ax = J.ax * w, ay = J.ay * hh;
      // 袖は、手前に倒した面がカメラに近づきすぎない所まで（それより先は画面の外）
      const yMax = tl > 0.01 ? 0.9 * pp / Math.sin(tl) : Math.hypot(ex - st.x, ey - st.y) + 40;
      Object.assign(el.style, { left: `${st.x - ax}px`, top: `${st.y - ay}px`, width: `${w}px`, height: `${hh}px`, transformOrigin: `${ax}px ${ay}px`, transform: `rotate(${th}rad) perspective(${pp}px) rotateX(${tl}rad)` });
      Object.assign(tail.style, { top: `${hh - 2}px`, height: `${Math.max(0, yMax - (hh - ay))}px`, backgroundSize: `${w}px ${hh * 60}px` });
    },
    hide() { el.style.visibility = 'hidden'; },
  };
}

// 髪を洗う：頭をなぞって泡で洗う（両手で、左右の髪を同時に）。途中で声をかける。右耳のうしろの赤みに気づく
const HEAD = { u0: 0.285, u1: 0.715, v0: 0.30, v1: 0.595 }; // 頭の四角（絵の中の位置）。髪の形は logic.js の washHair
const SPOT = { u: 0.315, v: 0.485 }; // 右耳のうしろの赤み（こちらから見て左）
const HB = (u, v) => imgPx(HEAD.u0 + u * (HEAD.u1 - HEAD.u0), HEAD.v0 + v * (HEAD.v1 - HEAD.v0)); // 頭の四角の中 → 枠の px
// 髪の帯の上を通る点（頭の四角の中の 0〜1）：左の横 → 頭の上 → 右の横。f：0＝外側、1＝内側
function hairBand(f = 0.5, n = 15) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = Math.PI * (1.1 - 1.2 * i / (n - 1)), c = Math.cos(t), s = Math.sin(t);
    let a = -1, b = -1;
    for (let r = 0.5; r > 0; r -= 0.004) { if (g.washHair(0.5 + c * r, 0.5 - s * r)) { if (a < 0) a = r; b = r; } else if (a >= 0) break; }
    if (a < 0) continue;
    const r = a + (b - a) * f; out.push({ u: 0.5 + c * r, v: 0.5 - s * r });
  }
  return out;
}
VIEWS.wash = () => {
  setBg('hair', 'cover', { pos: [0.5, 0.35] });
  paintReset(true);
  guide('wash');
  const spot = h('<div class="spot" style="opacity:0"></div>'); layer.appendChild(spot);
  const ring = h('<div class="spot-ring" hidden></div>'); layer.appendChild(ring);
  const chip = h('<div class="chip" style="left:calc(10 * var(--u));bottom:calc(16 * var(--u))">泡 <b id="wr">0</b>%</div>'); layer.appendChild(chip);
  const handL = fpHand('wash_l', 'L'), handR = fpHand('wash_r', 'R');
  let demo = null, down = false, rinseT = -1, afterRinse = false, finger = null, tap0 = null, rubT = 0, lastHands = null, revealT = 0;
  const place = () => {
    const p = imgPx(SPOT.u, SPOT.v), s = U();
    Object.assign(spot.style, { left: `${p.x}px`, top: `${p.y}px` }); Object.assign(ring.style, { left: `${p.x}px`, top: `${p.y}px` });
    spot.style.width = spot.style.height = `${26 * s}px`;
  };
  place();
  demo = handDemo(() => hairBand(0.5, 9).map((b) => HB(b.u, b.v)), { dur: 2.0 });
  // 泡は髪の形の中だけに描く（顔には乗らない）
  const clipHair = () => {
    const n = WASH_SHAPE.n, F = WASH_SHAPE.face;
    pc.beginPath();
    for (let i = 0; i <= 64; i++) {
      const t = (i / 64) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const p = HB(0.5 + 0.52 * Math.sign(c) * Math.abs(c) ** (2 / n), 0.5 + 0.52 * Math.sign(s) * Math.abs(s) ** (2 / n));
      if (i) pc.lineTo(p.x, p.y); else pc.moveTo(p.x, p.y);
    }
    const c0 = HB(0.5 + F.x, 0.5 + F.y), r = bgRect();
    pc.moveTo(c0.x + F.rx * 0.97 * (HEAD.u1 - HEAD.u0) * r.w, c0.y);
    pc.ellipse(c0.x, c0.y, F.rx * 0.97 * (HEAD.u1 - HEAD.u0) * r.w, F.ry * 0.97 * (HEAD.v1 - HEAD.v0) * r.h, 0, 0, Math.PI * 2);
    pc.clip('evenodd');
  };
  const bubbleAt = (x, y) => {
    pc.save(); clipHair();
    const s = U();
    for (let i = 0; i < 3; i++) {
      const bx = x + (Math.random() - 0.5) * 16 * s, by = y + (Math.random() - 0.5) * 14 * s, br = (6 + Math.random() * 7) * s;
      const gr = pc.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.1, bx, by, br);
      gr.addColorStop(0, 'rgba(255,255,255,.98)'); gr.addColorStop(0.7, 'rgba(250,252,255,.92)'); gr.addColorStop(1, 'rgba(190,215,235,.85)');
      pc.fillStyle = gr; pc.beginPath(); pc.arc(bx, by, br, 0, Math.PI * 2); pc.fill();
    }
    pc.restore();
  };
  const toBox = (p) => { const q = pxImg(p.x, p.y); return { u: (q.u - HEAD.u0) / (HEAD.u1 - HEAD.u0), v: (q.v - HEAD.v0) / (HEAD.v1 - HEAD.v0) }; };
  // もう片方の手：左右反対の同じ高さ。指が真ん中にあるときは少し離し、顔にかかるときは外の髪までずらす
  const otherOf = (b) => {
    const sg = b.u < 0.5 ? 1 : -1;
    let u = 1 - b.u; if (Math.abs(u - b.u) < 0.2) u = b.u + sg * 0.2;
    for (let k = 0; k < 20 && !g.washHair(u, b.v); k++) u += sg * 0.02;
    return { u, v: b.v, ok: g.washHair(u, b.v) };
  };
  const rub = (p) => {
    const b = toBox(p);
    if (b.u < -0.05 || b.u > 1.05 || b.v < -0.05 || b.v > 1.05) return;
    const cl = (x) => Math.min(0.999, Math.max(0, x));
    const W = CONFIG.wash, foamCells = () => {
      if (!S.wash.added.length) return;
      S.wash.added.forEach(([c, r]) => { const q = HB((c + 0.5) / W.cols, (r + 0.5) / W.rows); bubbleAt(q.x, q.y); });
    }; // 洗っている間は、赤みも泡でかくれる（こすれば泡が付く）。洗い終えて肌を見るときに、泡をよける
    if (g.actions.washRub(cl(b.u), cl(b.v))) {
      foamCells(); // 泡が付いたマスにだけ泡を描く（見た目と進み具合がそろう）
      const o = otherOf(b); // 両手で洗う：反対側の髪も泡立つ
      if (o.ok && g.actions.washRub(cl(o.u), cl(o.v))) foamCells();
      rubT = 0.25;
    }
  };
  const askVoice = () => {
    const W = S.wash;
    talk.show('wv', { who: 'sato', f: 'teach', text: '洗いながら、田中さんに\n声をかけてみよう。' }, {
      choices: W.order.map((k) => ({ text: g.WASH_VOICE[k].text, k })),
      onChoose: (k) => { if (!g.actions.washVoice(k)) return false; const R = g.WASH_VOICE[k].reply; talk.show(`wr${k}`, R, { onNext: () => talk.hide() }); return true; },
    });
  };
  // 赤みに気づく：赤い所を「ちょんと押して離す」（なぞるのは洗う）
  const tapSpot = (p) => {
    const sp = imgPx(SPOT.u, SPOT.v);
    if (S.wash.step !== 'check') return false;
    if (Math.hypot(p.x - sp.x, p.y - sp.y) > 52 * U()) { audio.sfx('tap'); return false; }
    if (!g.actions.washSpot()) return false;
    ring.hidden = false; audio.pico(); guide('spot'); return true;
  };
  // 手の置き場所（指先）：洗っている間は指の所と反対側。休んでいる間は頭の上。流すときは下へ
  const hands = (dt) => {
    const r = bgRect(), size = 0.24 * r.w, W = S.wash, H = frame.clientHeight;
    let l, rr, k = Math.min(1, dt * 7);
    if (W.step !== 'foam') { const a = HB(0.3, 0.2), b = HB(0.7, 0.2); l = { x: a.x, y: a.y + H }; rr = { x: b.x, y: b.y + H }; k = Math.min(1, dt * 3); }
    else if (down && finger && talkEl.hidden) {
      const b = toBox(finger), o = otherOf(b), q = HB(o.u, o.v);
      const wig = rubT > 0 ? Math.sin(performance.now() / 45) * 3 * U() : 0; // もみ洗いの小さな動き（反対の手）
      if (b.u < 0.5) { l = finger; rr = { x: q.x + wig, y: q.y - wig }; } else { rr = finger; l = { x: q.x - wig, y: q.y + wig }; }
      k = Math.min(1, dt * 22); lastHands = [l, rr];
    } else if (lastHands && talkEl.hidden) [l, rr] = lastHands; // 指を離しても、手はその場に
    else { l = HB(0.34, 0.1); rr = HB(0.66, 0.1); }
    handL.place(l.x, l.y, size, k); handR.place(rr.x, rr.y, size, k);
  };
  return {
    down(e) {
      if (!talkEl.hidden) { talk.tap(); return; }
      const p = framePt(e); tap0 = { ...p, t: performance.now() };
      if (S.wash.step !== 'foam') { down = false; return; } // 洗い終えたあと（指を離した合図が来なかったときも、ここで戻す）
      down = true; finger = p; if (demo) { demo.remove(); demo = null; } rub(p);
    },
    move(e) { if (!down || !talkEl.hidden) return; finger = framePt(e); rub(finger); },
    up(e) {
      down = false;
      if (tap0 && e && talkEl.hidden) { const p = framePt(e); if (performance.now() - tap0.t < 700 && Math.hypot(p.x - tap0.x, p.y - tap0.y) < 24 * U()) tapSpot(p); } // 本物の指は少し動く・少し長く押す
      tap0 = null;
    },
    update(dt) {
      const W = S.wash; if (!W) return;
      chip.hidden = !talkEl.hidden || W.step !== 'foam';
      $('#wr', chip).textContent = Math.round(Math.min(1, W.rate / CONFIG.wash.doneRate) * 100);
      if (demo) demo.step(dt);
      rubT -= dt;
      hands(dt);
      if (W.voiceAsk && talkEl.hidden && !down) askVoice(); // 声かけは、指を離してから（洗う手を止めない）
      // 洗い終えたら（肌のチェック）、赤みの所の泡を少しずつよけて、肌と赤みを見せる
      spot.style.opacity = W.step === 'foam' ? 0 : 0.9;
      if (W.step !== 'foam' && revealT < 1) {
        revealT = Math.min(1, revealT + dt * 2.5);
        const sp = imgPx(SPOT.u, SPOT.v), rr = 19 * U(), gr = pc.createRadialGradient(sp.x, sp.y, rr * 0.4, sp.x, sp.y, rr);
        gr.addColorStop(0, `rgba(0,0,0,${Math.min(1, dt * 6)})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
        pc.save(); pc.globalCompositeOperation = 'destination-out'; pc.fillStyle = gr; pc.beginPath(); pc.arc(sp.x, sp.y, rr, 0, Math.PI * 2); pc.fill(); pc.restore();
      }
      // 洗い終えたら、流す前に肌のチェック。しばらく見つからないと、看護師さんが場所を教える（輪を出す）
      if (W.step === 'check' && !W.voiceAsk && talkEl.hidden) { if (W.hint) { if (ring.hidden) { ring.hidden = false; guide('washHint'); } } else guide('washCheck'); }
      if (W.step === 'rinse' && !$('.dock', layer)) {
        dock('シャワーで流す', () => { if (!g.actions.washRinse()) return false; rinseT = 0; audio.shower(); }, { bottom: 24 });
      }
      if (rinseT >= 0 && rinseT < 1.6) {
        rinseT += dt;
        const Wd = frame.clientWidth, Hd = frame.clientHeight;
        pc.save(); pc.globalCompositeOperation = 'destination-out'; pc.fillStyle = `rgba(0,0,0,${Math.min(1, dt * 2.2)})`; pc.fillRect(0, 0, Wd, Hd); pc.restore();
        for (let i = 0; i < 6; i++) parts.push({ x: imgPx(HEAD.u0 + Math.random() * (HEAD.u1 - HEAD.u0), 0).x, y: imgPx(0, HEAD.v0 - 0.08).y, vx: (Math.random() - 0.5) * 0.4, vy: 4 + Math.random() * 3, r: 0, vr: 0, c: 'rgba(160,210,240,.85)', s: 3 + Math.random() * 3, life: 0.6 });
        if (rinseT >= 1.6 && !afterRinse) {
          afterRinse = true; $('.dock', layer)?.remove();
          if (S.spotQuick) { guide('rinse', { who: 'yama', f: 'praise', text: 'ていねいに洗えたし、肌の様子にも\n自分で気づけた。すばらしい！' }); praise('洗髪完了！', '赤みに自分で気づけた', 3); }
          else { guide('rinse', { who: 'yama', f: 'smile', text: 'ていねいに洗えたね。肌の様子は、\n洗うたびに見るようにしよう。' }); praise('洗髪完了！', '', 2); }
          later(() => dock('次へ', () => g.actions.washNext()), 900);
        }
      }
    },
    resize: place,
  };
};

// ホース巻き（3D）：指で円を描いて巻く
VIEWS.hose = () => {
  setBg('hose_bg', 'cover', { pos: [0.6, 0.5] });
  guide('hoseWind');
  let demo = null, touched = false, doneShown = false, lastLoop = 0;
  const chip = h('<div class="chip" style="left:calc(10 * var(--u));bottom:calc(16 * var(--u))">巻いた数 <b id="hn">0</b>/' + CONFIG.hose.turns + '　⏱ <b id="ht">0.0</b>秒</div>'); layer.appendChild(chip);
  const guideRing = h('<div class="spin-ring"></div>'); layer.appendChild(guideRing);
  // 速さメーター：緑の所がちょうどいい速さ。右のはしをこえ続けるとからまる
  const Hc = CONFIG.hose, MAXR = Hc.fast * 1.35;
  const meter = h(`<div class="speed-meter"><b>速さ</b><div class="bar"><i class="zone" style="left:${Hc.slow / MAXR * 100}%;width:${(Hc.fast - Hc.slow) / MAXR * 100}%"></i><i class="needle"></i></div><span class="lab">ゆっくり</span><span class="lab r">速すぎ</span></div>`); layer.appendChild(meter);
  const combo = h('<div class="hose-combo" hidden></div>'); layer.appendChild(combo);
  let seenTangle = 0, seenCombo = 0, seenRev = 0, revAt = 0;
  const holder = view3d(null, 'hose', (m) => {
    demo = handDemo(() => { const c = m.center(), r = m.radius(); return Array.from({ length: 13 }, (_, i) => ({ x: c.x + Math.cos(i / 12 * Math.PI * 2 - Math.PI / 2) * r, y: c.y + Math.sin(i / 12 * Math.PI * 2 - Math.PI / 2) * r })); }, { dur: 1.2 });
  });
  let down = false;
  const turn = (e) => { const m = holder.mod; if (!m) return; const p = framePt(e), c = m.center(); if (Math.hypot(p.x - c.x, p.y - c.y) < 10) return; g.actions.hoseTurn(Math.atan2(p.y - c.y, p.x - c.x)); };
  return {
    down(e) { down = true; touched = true; if (demo) { demo.remove(); demo = null; } g.actions.hoseRelease(); turn(e); },
    move(e) { if (down) turn(e); },
    up() { down = false; g.actions.hoseRelease(); },
    update(dt) {
      const H = S.hose, m = holder.mod; if (!H) return;
      if (m) {
        m.update(H, dt);
        const c = m.center(), r = m.radius();
        Object.assign(guideRing.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${r * 2}px`, height: `${r * 2}px`, opacity: H.done ? 0 : 1 });
      }
      if (demo) demo.step(dt);
      const n = Math.min(CONFIG.hose.turns, Math.floor(H.angle / (Math.PI * 2)));
      $('#hn', chip).textContent = n; $('#ht', chip).textContent = H.t.toFixed(1);
      $('.needle', meter).style.left = `${Math.min(100, H.rate / MAXR * 100)}%`;
      meter.classList.toggle('fast', H.rate > Hc.fast || H.tangle > 0); meter.classList.toggle('good', H.rate >= Hc.slow && H.rate <= Hc.fast && H.tangle <= 0);
      meter.hidden = H.done;
      threeEl.classList.toggle('shake', H.tangle > 0);
      if (H.tangles > seenTangle) { seenTangle = H.tangles; audio.sfx('miss'); guide('hoseTangle'); combo.hidden = true; }
      if (seenTangle && H.tangle <= 0 && guideKey.startsWith('hoseTangle')) guide('hoseWind');
      if (H.revs > seenRev) { seenRev = H.revs; audio.sfx('miss'); guide('hoseReverse'); }
      if (seenRev && !H.revShown && H.angle > revAt + 1 && guideKey.startsWith('hoseReverse')) guide('hoseWind');
      if (H.revShown) revAt = H.angle;
      if (H.combo !== seenCombo) { seenCombo = H.combo; if (H.combo >= 2) { combo.hidden = false; combo.textContent = `きれい巻き ×${H.combo}`; combo.classList.remove('pop'); void combo.offsetWidth; combo.classList.add('pop'); audio.sfx('good', { rate: 1 + Math.min(0.5, H.combo * 0.06) }); } else combo.hidden = true; }
      if (n !== lastLoop) { lastLoop = n; }
      if (H.done && !doneShown) {
        doneShown = true; combo.hidden = true; // 完了のカードと重ならないように
        const st = !H.tangles && H.t < CONFIG.hose.par ? 3 : H.tangles <= 1 ? 2 : 1;
        if (st === 3) guide('hoseDone'); else guide('hoseDone', { who: 'sato', f: 'smile', text: '巻けたね！同じ速さで回すと、\nからまらずに速く巻けるんだ。' });
        praise('ホース巻き完了！', `${H.t.toFixed(1)}秒・からまり${H.tangles}回`, st);
        later(() => dock('次へ：お昼休み', () => g.actions.hoseNext(), { bottom: 64 }), 700);
      }
    },
    dispose() { holder.dead = true; threeEl.classList.remove('shake'); if (holder.mod) holder.mod.dispose(); },
    get mod() { return holder.mod; },
  };
};

// 清拭：温かいタオルで腕を拭く（手先→肩がコツ） → 乾いたタオルに替えて押さえ拭き → タオルをかける
const ARM = { a: { u: 0.39, v: 0.47 }, b: { u: 0.65, v: 0.80 }, w: 0.15 }; // 腕のすじ（a＝肩、b＝手の甲。絵の中の位置）と太さ（絵の幅に対して）
VIEWS.wipe = () => {
  setBg('wipe', 'cover', { pos: [0.5, 0.5] });
  paintReset(true);
  guide('wipe');
  const chip = h('<div class="chip" style="left:calc(10 * var(--u));bottom:calc(16 * var(--u))"><span id="pl">拭いた所</span> <b id="pr">0</b>%</div>'); layer.appendChild(chip);
  const hand = fpHand('towel_warm', 'L', [-0.15, 1.15]);
  let demo = null, down = false, finger = null, lastP = null, tipShown = false, swapShown = false, dryShown = false, doneShown = false, swapT = 0;
  const armPx = () => { const r = bgRect(); const A = imgPx(ARM.a.u, ARM.a.v), B = imgPx(ARM.b.u, ARM.b.v); return { A, B, w: ARM.w * r.w }; };
  const lerpP = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  demo = handDemo(() => { const { A, B } = armPx(); return [B, lerpP(B, A, 0.5), A]; }, { dur: 1.6 }); // 手先 → 肩
  // 指の位置 → 腕の上の位置（t：0＝肩 … 1＝手先、s：腕の幅の中）
  const onArm = (p) => {
    const { A, B, w } = armPx();
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy);
    const t = ((p.x - A.x) * dx + (p.y - A.y) * dy) / (L * L);
    const s = ((p.x - A.x) * -dy + (p.y - A.y) * dx) / L / w + 0.5;
    if (t < -0.05 || t > 1.05 || s < -0.2 || s > 1.2) return null;
    return { t: Math.min(0.999, Math.max(0, t)), s: Math.min(0.999, Math.max(0, s)), w };
  };
  // 手は腕の上（と、そのすぐそば）から出ない。指が腕の外へ行っても、腕のいちばん近い所で止まる
  const toArm = (p) => {
    const { A, B, w } = armPx();
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy);
    const t = Math.min(1.02, Math.max(0, ((p.x - A.x) * dx + (p.y - A.y) * dy) / (L * L)));
    const s = Math.min(0.8, Math.max(-0.8, ((p.x - A.x) * -dy + (p.y - A.y) * dx) / L / w));
    return { x: A.x + dx * t - (dy / L) * s * w, y: A.y + dy * t + (dx / L) * s * w };
  };
  // 温かいタオル：拭いたあとは、しっとりした光と、きらっとした粒（新しく拭けた所だけ）
  const rub = (p) => {
    const q = onArm(p); if (!q) return;
    const before = S.wipe.cells.size;
    if (!g.actions.wipeRub(q.t, q.s)) return;
    if (S.wipe.cells.size === before) return;
    const w = q.w;
    pc.save();
    const gr = pc.createRadialGradient(p.x, p.y, 0, p.x, p.y, w * 0.4);
    gr.addColorStop(0, 'rgba(255,250,240,.32)'); gr.addColorStop(1, 'rgba(255,250,240,0)');
    pc.fillStyle = gr; pc.beginPath(); pc.arc(p.x, p.y, w * 0.4, 0, Math.PI * 2); pc.fill();
    const gx = p.x + (Math.random() - 0.5) * w * 0.5, gy = p.y + (Math.random() - 0.5) * w * 0.5, gs = (3 + Math.random() * 4) * U();
    pc.fillStyle = 'rgba(255,255,255,.85)'; pc.beginPath();
    pc.moveTo(gx, gy - gs); pc.quadraticCurveTo(gx, gy, gx + gs, gy); pc.quadraticCurveTo(gx, gy, gx, gy + gs); pc.quadraticCurveTo(gx, gy, gx - gs, gy); pc.quadraticCurveTo(gx, gy, gx, gy - gs); pc.fill();
    pc.restore();
    if (Math.random() < 0.3) parts.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 0.3, vy: -1.2, r: 0, vr: 0.02, c: 'rgba(255,255,255,.5)', s: 8 + Math.random() * 6, life: 0.7 });
  };
  // 乾いたタオル：なぞった所の水気（光）がとれて、肌がさらっとする
  const dry = (p) => {
    const q = onArm(p); if (!q) return;
    const before = S.wipe.dry.size;
    if (!g.actions.wipeDry(q.t, q.s)) return;
    pc.save(); pc.globalCompositeOperation = 'destination-out';
    const gr = pc.createRadialGradient(p.x, p.y, 0, p.x, p.y, q.w * 0.5);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.7, 'rgba(0,0,0,.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    pc.fillStyle = gr; pc.beginPath(); pc.arc(p.x, p.y, q.w * 0.5, 0, Math.PI * 2); pc.fill(); pc.restore();
    if (S.wipe.dry.size > before && Math.random() < 0.35) parts.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 0.4, vy: -0.6, r: 0, vr: 0.02, c: 'rgba(170,215,255,.6)', s: 6 + Math.random() * 5, life: 0.5 });
  };
  // 自分の手（タオルを持った手）：なぞっている間は腕の上の指の所。休んでいる間はベッドの上。
  // タオルを替えるときと、終わったときは、手を画面の下（手前）へ引く
  const moveHand = (dt) => {
    const P = S.wipe, r = bgRect(), HS = 0.38;
    let p, k = Math.min(1, dt * 8);
    const rest = imgPx(0.24, 0.72);
    if (P.done || (P.step === 'swap' && swapT <= 0) || swapT > 0.35) { p = { x: rest.x, y: rest.y + frame.clientHeight * 0.6 }; k = Math.min(1, dt * 6); }
    else if (down && finger && talkEl.hidden) { p = toArm(finger); lastP = p; k = Math.min(1, dt * 22); }
    else p = lastP || rest; // はじめは左下のタオルの上。指を離したら、その場に手を置いたまま
    const size = HS * r.w * (0.75 + 0.45 * Math.min(1, Math.max(0, p.y / frame.clientHeight))); // 手前（画面の下）ほど大きい
    const far = Math.min(1, Math.max(0, (0.75 - p.y / frame.clientHeight) / 0.4)); // 画面の上（遠く）ほど、腕を深く倒して短く見せる
    hand.place(p.x, p.y, size, k, HAND_TILT + 25 * far);
  };
  return {
    down(e) {
      const P = S.wipe; if ((P.step !== 'wipe' && P.step !== 'dry') || swapT > 0) return;
      down = true; finger = framePt(e); if (demo) { demo.remove(); demo = null; }
      if (P.step === 'wipe') rub(finger); else dry(finger);
    },
    move(e) { if (!down || swapT > 0) return; finger = framePt(e); if (S.wipe.step === 'wipe') rub(finger); else if (S.wipe.step === 'dry') dry(finger); },
    up() { down = false; g.actions.wipeLift(); },
    update(dt) {
      const P = S.wipe; if (!P) return;
      // タオルを替える：手を下へ引いて（温かいタオル）→ 乾いた青いタオルを持って戻る
      if (swapT > 0) { const was = swapT; swapT -= dt; if (was > 0.35 && swapT <= 0.35) hand.use('towel_dry'); }
      chip.hidden = !(P.step === 'wipe' || (P.step === 'dry' && swapT <= 0));
      $('#pl', chip).textContent = P.step === 'dry' ? 'ふき取った所' : '拭いた所';
      $('#pr', chip).textContent = Math.min(100, Math.round(P.step === 'dry' ? (P.dryRate / CONFIG.wipe.dryRate) * 100 : (P.rate / CONFIG.wipe.doneRate) * 100));
      if (demo) demo.step(dt);
      moveHand(dt);
      // コツ：肩から手先へ拭いていたら、一度だけ教える
      if (P.step === 'wipe' && !tipShown && P.moves >= 10 && P.up / P.moves < 0.5) { tipShown = true; guide('wipeTip'); }
      if (P.step === 'swap' && !swapShown) {
        swapShown = true; down = false; guide('wipeSwap');
        dock('乾いたタオルに替える', () => {
          if (!g.actions.wipeSwap()) return false;
          swapT = 0.9; audio.sfx('check');
          $('.dock', layer)?.remove();
        });
      }
      if (P.step === 'dry' && swapT <= 0 && !dryShown) {
        dryShown = true; guide('wipeDry');
        demo = handDemo(() => { const { A, B } = armPx(); return [B, lerpP(B, A, 0.5), A]; }, { dur: 1.6 });
      }
      if (P.done && !doneShown) {
        doneShown = true; guide('wipeDone');
        praise('清拭完了！', P.moves && P.up / P.moves >= 0.8 ? '手先から肩へ、ていねいに拭けた' : '「あったかい」の声が聞けた', 3);
        later(() => dock('次へ：営業所に戻る', () => g.actions.wipeNext()), 900);
      }
    },
  };
};

// 夕方の記録（タブレット）
VIEWS.record = () => {
  setBg('office_evening', 'cover', { dim: true });
  guide('record');
  const rows = S.record.order.map((i) => RECORD[i]);
  const el = h(`<div class="tablet" style="top:calc(150 * var(--u))"><div class="tab-screen">
    <div class="tab-head"><span>今日の記録　チームに残す</span><span class="count"><b id="rn">0</b>/${RECORD_PICK} 選んだ</span></div>
    <div class="card"><h3>ケアに関わる「いつもと違うこと」を${RECORD_PICK}つ ✓</h3>${rows.map((r) => `<button class="rec-row" data-id="${r.id}"><span class="box"></span><span>${esc(r.text)}<span class="why"></span></span></button>`).join('')}</div>
    <div class="dock" id="rdock"><button class="btn glow" id="send">記録を残す</button></div></div></div>`);
  layer.appendChild(el);
  const nPicked = () => Object.values(S.record.picked).filter(Boolean).length;
  const refresh = () => { $('#rn', el).textContent = nPicked(); $('#send', el)?.classList.toggle('off', nPicked() !== RECORD_PICK); };
  el.querySelectorAll('.rec-row').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (g.actions.recordToggle(b.dataset.id)) { audio.sfx('check'); b.classList.toggle('on', !!S.record.picked[b.dataset.id]); refresh(); }
    else if (!S.record.checked) { audio.sfx('miss'); guide(null, { who: 'yama', f: 'smile', text: `選べるのは${RECORD_PICK}つまで。\n入れかえるときは、先に1つ外してね。` }); }
  }));
  refresh();
  $('#send', el).addEventListener('click', (e) => {
    e.stopPropagation();
    if (!g.actions.recordSend()) { guide(null, { who: 'yama', f: 'smile', text: `${RECORD_PICK}つ選んでから、記録を残そう。` }); return; }
    audio.sfx('stamp');
    el.querySelectorAll('.rec-row').forEach((b) => {
      const r = RECORD.find((x) => x.id === b.dataset.id), on = !!S.record.picked[r.id], ok = on === r.keep;
      b.classList.add(ok ? 'ok' : 'ng');
      b.classList.toggle('ok', r.keep); b.classList.toggle('ng', on && !r.keep);
      $('.why', b).textContent = r.keep ? (on ? '◎ 次のケアに関わる、いつもと違うこと' : '△ これも伝えたい、いつもと違うこと') : (on ? '△ いつもどおりのことや、ケアに関わらないこと' : '');
    });
    const R = S.record;
    praise(R.ok === R.n ? 'ばっちりの記録！' : '記録を残した！', `${R.n}つ中 ${R.ok}つ正しく選べた`, R.ok === R.n ? 3 : R.ok >= 1 ? 2 : 1);
    guide('recordDone');
    $('#rdock', el).innerHTML = '';
    const nb = h('<button class="btn glow">数か月後…</button>');
    nb.addEventListener('click', (ev) => { ev.stopPropagation(); if (g.actions.recordNext()) audio.sfx('tap'); });
    $('#rdock', el).appendChild(nb);
  });
};

// 結果
VIEWS.result = () => {
  setBg('title', 'cover', { dim: true });
  audio.sfx('clear'); setTimeout(() => confetti(100), 300);
  const R = S.result;
  const stars = (n) => [1, 2, 3].map((i) => (i <= n ? '★' : '<span class="off">★</span>')).join('');
  const sec = Math.round(R.time), mm = Math.floor(sec / 60), ss = sec % 60;
  const B = [
    { k: 'voice', name: '声かけ', c: '#d43f8d', ic: '声', txt: { 3: '相手の気持ちに寄りそう言葉が選べた', 2: '安心してもらえる声かけができた', 1: '声かけは、慣れるほど上手になる' } },
    { k: 'notice', name: '気づき', c: '#4fb79a', ic: '気', txt: { 3: '小さな変化をよく見ていた', 2: '大事なことに気づけた', 1: 'よく見ると、もっと気づける' } },
    { k: 'plan', name: '段取り', c: '#f2a33a', ic: '段', txt: { 3: 'チームで速く・ていねいに動けた', 2: '準備と片付けがしっかりできた', 1: '道具の扱いは、すぐ慣れるよ' } },
  ];
  const top = B.slice().sort((a, b) => R[b.k] - R[a.k])[0];
  const msg = { voice: 'あなたのいちばんの良さは「声かけ」。お風呂のあいだの一言が、田中さんや鈴木さんの安心につながっていました。', notice: 'あなたのいちばんの良さは「気づき」。肌の赤みや体調の変化に気づくことが、次のケアを助けます。', plan: 'あなたのいちばんの良さは「段取り」。運ぶ・準備する・片付ける、チームの動きを支えていました。' }[top.k];
  const facts = Object.keys(FACTS);
  // 今日の1日：通ってきた場面の絵を、時間の順に並べる
  const DAY = [
    { bg: 'office_morning', t: '8:35', c: '朝の打ち合わせ。今日の2軒の様子を確かめた' },
    { bg: 'tanaka_bed', t: '9:38', c: '田中さんのお宅へ。浴槽を2人で運び込んだ' },
    { bg: 'hair', t: '9:55', c: '声をかけながら、シャンプー' },
    { bg: 'hose_bg', t: '10:20', c: 'ホースを巻いて、すばやく片付け' },
    { bg: 'wipe', t: '13:45', c: '鈴木さんは体調に合わせて、体をふいた' },
    { bg: 'office_evening', t: '17:20', c: '様子を記録して、次のチームへつないだ' },
  ];
  const word = { voice: 'あいさつも声かけも、ちゃんと相手の顔を見て言えてたね。田中さん、うれしそうだったよ。', notice: '肌の様子や顔色、よく見てたね。その気づきが、次のケアをもっと良くするんだ。', plan: '運ぶのも片付けも、先を読んで動けてたね。チームで動くと、こんなに速くなるんだよ。' }[top.k];
  const word2 = R[top.k] >= 2 ? word : 'はじめてなのに、最後までいっしょに動いてくれたね。分からない所は、ぼくたちが横で教えるから大丈夫。';
  const link = (url, txt, cls = 'btn sub') => (url ? `<a class="${cls}" href="${url}" target="_blank" rel="noopener">${txt}</a>` : '');
  const el = h(`<div class="result">
    <div class="res-card">
      <span class="tag">訪問入浴の1日、おつかれさま！</span>
      <h2>あなたは今日、チームの<br>大切な一員でした</h2>
      <div class="badges">${B.map((b) => `<div class="badge"><div class="ic" style="background:${b.c}">${b.ic}</div><b>${b.name}</b><div class="st">${stars(Math.max(1, R[b.k]))}</div><small>${b.txt[Math.max(1, R[b.k])]}</small></div>`).join('')}</div>
      <div class="res-nums"><div>ありがとう<b>${R.thanks}</b></div><div>ホース巻き<b>${R.hoseTime != null ? R.hoseTime.toFixed(1) : '-'}<small>秒</small></b></div><div>遊んだ時間<b>${mm}<small>分</small>${ss}<small>秒</small></b></div></div>
      <p class="res-msg">${msg}</p>
      <p class="disclaimer">※このゲームは仕事の一部を体験するためのもので、向き不向きを表すものではありません。実際の手順はお宅や体調によって変わります。</p>
    </div>
    <div class="res-card day"><span class="tag">今日の1日</span>
      <div class="day-grid">${DAY.map((d) => `<div class="day-ph"><div class="im" style="background-image:url(img/bg/${d.bg}.webp)"><span>${d.t}</span></div><p>${d.c}</p></div>`).join('')}</div>
      <div class="sen"><i style="${faceStyle('sato', 'smile')}"></i><div class="bub"><b>先輩 佐藤さんから</b>${word2}<br>今日はありがとう。またいっしょに行こうね！</div></div>
    </div>
    <div class="res-card facts"><span class="tag">福祉の里のホントのこと</span>${facts.map((id) => `<div class="fc"><b>${esc(FACTS[id].title)}</b><p>${esc(FACTS[id].text)}</p></div>`).join('')}</div>
    ${SURVEY_API ? surveyHtml() : ''}
    <div class="res-card next"><span class="tag">もっと知りたくなったら</span>
      <p class="next-note"><b>高校生のみなさんへ</b>職場見学に行ってみたいときは、まず学校の進路の先生に相談してね。</p>
      <p class="next-note"><b>大学生・専門学校生のみなさんへ</b>採用サイトのお問い合わせから、現場の見学を申し込めます。</p>
      <div class="res-btns">
        ${link(RECRUIT_URL, '採用サイトを見る', 'btn')}
        ${link(LINKS.vr, 'VR会社見学の動画を見る')}
        ${link(LINKS.contact, 'お問い合わせ・見学の申し込み')}
      </div>
      ${LINKS.sns.length ? `<p class="sns-cap">Instagram・X で「介護あるある」マンガを発信中！</p><div class="sns">${LINKS.sns.map((x) => link(x.url, x.name, 'sns-b')).join('')}</div>` : ''}
    </div>
    <div class="res-card"><div class="res-btns"><button class="btn sub" id="again">もう一度遊ぶ</button></div></div>
  </div>`);
  layer.appendChild(el);
  $('#again', el).addEventListener('click', (e) => { e.stopPropagation(); audio.sfx('tap'); restart(); });
  if (SURVEY_API) surveyBind(el);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
};

// アンケート（名前は聞かない。★と選択肢、ひとことは任意）
const SURVEY = [
  { id: 'image', q: '訪問入浴の仕事のイメージは変わりましたか？', opts: ['良くなった', '少し良くなった', '変わらない', 'まだ分からない'] },
  { id: 'who', q: 'あなたについて教えてください', opts: ['高校生', '大学生', '短大・専門学校生', 'その他'] },
];
function surveyHtml() {
  return `<div class="res-card survey" id="survey"><span class="tag">アンケート（30秒・任意）</span>
    <div class="q"><b>福祉の里で働くことに、興味がわきましたか？</b><div class="stars5" data-q="interest">${[1, 2, 3, 4, 5].map((n) => `<button data-v="${n}">★</button>`).join('')}</div></div>
    ${SURVEY.map((s) => `<div class="q"><b>${s.q}</b><div class="opts" data-q="${s.id}">${s.opts.map((o, i) => `<button class="opt" data-v="${i}">${o}</button>`).join('')}</div></div>`).join('')}
    <div class="q"><b>ひとこと（任意）</b><textarea maxlength="200" placeholder="感想や聞いてみたいこと"></textarea><p class="small">名前や連絡先は書かないでください。</p></div>
    <div class="res-btns"><button class="btn" id="sv">送る</button></div></div>`;
}
function surveyBind(root) {
  const ans = {};
  root.querySelectorAll('.stars5 button').forEach((b) => b.addEventListener('click', () => { const v = +b.dataset.v; ans.interest = v; root.querySelectorAll('.stars5 button').forEach((x) => x.classList.toggle('on', +x.dataset.v <= v)); audio.sfx('tap'); }));
  root.querySelectorAll('.opts').forEach((grp) => grp.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => { ans[grp.dataset.q] = +b.dataset.v; grp.querySelectorAll('.opt').forEach((x) => x.classList.toggle('on', x === b)); audio.sfx('tap'); })));
  $('#sv', root).addEventListener('click', async () => {
    const box = $('#survey', root);
    if (!ans.interest) { toast('★を1つ以上選んでね'); return; }
    let dev = ''; try { dev = localStorage.getItem('nk_dev') || ''; if (!/^[0-9a-f]{16}$/.test(dev)) { dev = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('nk_dev', dev); } } catch {}
    const body = { ...ans, dev, comment: $('textarea', root).value.slice(0, 200), stars: [S.result.voice, S.result.notice, S.result.plan], time: Math.round(S.result.time) };
    $('#sv', root).disabled = true;
    try {
      const r = await fetch(SURVEY_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(r.status);
      box.innerHTML = '<span class="tag">アンケート</span><h2>ありがとうございました！</h2>'; audio.sfx('good');
    } catch {
      $('#sv', root).disabled = false; toast('送れませんでした。少しあとで試してね');
    }
  });
}

// ---------------- 出来事（音・演出） ----------------
let foamSnd = 0, wipeSnd = 0;
function onEvent(e) {
  const t = e.type;
  if (t === 'good') audio.sfx('good');
  else if (t === 'miss' || t === 'bump') audio.sfx('miss');
  else if (t === 'load') audio.sfx('bag');
  else if (t === 'loadDone' || t === 'carryDone' || t === 'tempOk' || t === 'memoDone') audio.sfx('clear');
  else if (t === 'step') audio.sfx('line');
  else if (t === 'liftGood') { audio.sfx('perfect'); toast('せーの！ぴったり！'); }
  else if (t === 'lift') { audio.sfx('good'); toast('せーの！'); }
  else if (t === 'sheetDone') audio.sfx('good');
  else if (t === 'tubPlaced') audio.sfx('stamp');
  else if (t === 'hosePoint') audio.sfx('check');
  else if (t === 'hoseDone') audio.sfx(SCENES[S.i].type === 'hose' ? 'clear' : 'good');
  else if (t === 'hoseLoop') audio.sfx('check', { rate: 0.9 + e.n * 0.05 });
  else if (t === 'foam') { if (performance.now() - foamSnd > 160) { foamSnd = performance.now(); audio.foam(); } }
  else if (t === 'wipe') { if (performance.now() - wipeSnd > 200) { wipeSnd = performance.now(); audio.wipe(); } }
  else if (t === 'voiceAsk') audio.sfx('line');
  else if (t === 'spot') audio.sfx('perfect');
  else if (t === 'foamDone' || t === 'wipeDone') audio.sfx('good');
  else if (t === 'thanks') { audio.sfx('clap'); hearts(7); }
  else if (t === 'fact') factShow(e.id);
  else if (t === 'assist') audio.sfx('line');
}

// ---------------- 指の操作（場面ごとの view に渡す） ----------------
const inUI = (e) => e.target.closest && e.target.closest('button, a, textarea, .tablet, .temp, #menu, #confirm, .result, #talk');
frame.addEventListener('pointerdown', (e) => {
  audio.init();
  if (inUI(e)) return;
  if (!talkEl.hidden && SCENES[S.i].type === 'talk') { talk.tap(); return; }
  try { frame.setPointerCapture(e.pointerId); } catch {} // 指が枠の外に出ても、なぞり続けられるように
  safe(() => view?.down?.(e));
});
frame.addEventListener('pointermove', (e) => { safe(() => view?.move?.(e)); });
['pointerup', 'pointercancel'].forEach((n) => frame.addEventListener(n, (e) => safe(() => view?.up?.(e))));
addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && SCENES[S.i].type === 'talk') talk.tap(); });
addEventListener('resize', () => { view?.resize?.(); });

// ---------------- 毎フレーム ----------------
let last = performance.now();
// どこか1か所でエラーが起きても、ゲーム全体が止まらないようにする（Safari の音など、端末によって起きるエラーに強く）
const ERRS = []; // 起きたエラー（同じものは1回だけ。確認用）
const safe = (fn) => { try { fn(); } catch (e) { const m = String(e && e.message || e); if (!ERRS.includes(m) && ERRS.length < 20) { ERRS.push(m); console.error(e); } } };
function loop(now) {
  requestAnimationFrame(loop); // 先に次のコマを頼んでおく（途中でエラーが起きても、次のコマは必ず来る）
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)) * TS; last = now;
  safe(() => g.tick(dt));
  if (S.i !== cur) { cur = S.i; safe(build); }
  const evs = S.events.splice(0); evs.forEach((e) => safe(() => onEvent(e)));
  safe(() => view?.update?.(dt));
  safe(() => talk.update(dt));
  safe(() => factStep(dt));
  safe(hudUpdate);
  safe(() => fxStep(dt));
}

// 最初の絵を読んでから見せる
Promise.all(['title'].map(loadBg)).then(() => {
  const jump = Q.get('scene');
  if (jump && IDX[jump] !== undefined) { audio.init(); g.jump(IDX[jump]); }
  $('#loading').classList.add('off');
  requestAnimationFrame(loop);
  BGS.forEach((n, i) => setTimeout(() => loadBg(n), 400 + i * 150));
  if (window.__game) window.__game.ready = true;
});

// チェック用の入口（localhost のときだけ）
if (DEV) window.__game = {
  ready: false,
  setTS(v) { TS = v; }, // チェック用：速さの倍率を変える
  get state() { return S; }, get g() { return g; },
  act(name, ...a) { return g.actions[name](...a); },
  jump(id) { g.jump(IDX[id]); },
  restart() { restart(); },
  get view() { return SCENES[S.i].type; },
  errs: ERRS, // チェック用：起きたエラー
  get three() { return !!(view && view.mod && threeEl.style.visibility === 'visible'); },
  get mod() { return view && view.mod; },
  talk() { return { hidden: talkEl.hidden, typing: talk.typing, text: talk.full }; },
  img: imgPx,
  washPts(f = 0.5, n = 24) { return hairBand(f, n).map((b) => HB(b.u, b.v)); }, // チェック用：髪の帯の上の点（px）
};
