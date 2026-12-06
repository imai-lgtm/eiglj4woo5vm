// 3Dの共通部品：描く道具（1つだけ作って使い回す）・アニメ調の塗り・田中さんの家
// 平面の座標 (x=右, y=奥, m) → 3D (X=x, Z=-y)
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG } from '../logic.js';

export { THREE };
export const H_HALL = 0.2; // 廊下・和室の床の高さ（玄関より上がり框のぶん高い）

let R = null;
// 描く道具：#three の中に1つだけ。場面が変わっても作り直さない（スマホで固まらないように）
export function renderer(host) {
  qSkip = 90; qT = 0; qN = 0; // 場面を作った直後（絵の準備で重い）は、軽くするかどうかを数えない
  if (R) { if (R.domElement.parentNode !== host) host.appendChild(R.domElement); return R; }
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  host.appendChild(r.domElement);
  r.outline = new OutlineEffect(r, { defaultThickness: 0.0042, defaultColor: [0.24, 0.18, 0.15] });
  R = r; globalThis.__r3 = r; // チェック用（たまっていないか数える）
  return r;
}
// 重い端末では自動で軽くする：1コマが平均40ミリ秒（25コマ/秒）より遅いと、絵の細かさを 2→1.5→1 倍と下げる
let qT = 0, qN = 0, qLast = 0, qLv = 0, qSkip = 0;
function autoQuality(r) {
  const now = performance.now(), d = now - qLast; qLast = now;
  if (d <= 0 || d > 400 || qLv >= 2) return; // 場面の切りかえ・裏に回った間は数えない
  if (qSkip > 0) { qSkip--; return; }
  qT += d; qN++;
  if (qN < 45) return;
  const avg = qT / qN; qT = 0; qN = 0;
  if (avg < 40) return;
  const pr = r.getPixelRatio();
  qLv++;
  const next = qLv === 1 ? Math.min(1.5, pr) : 1;
  if (next < pr) { r.setPixelRatio(next); r._w = 0; }
}
// 場面を捨てるとき：形・塗り・影の画像・骨をすべて片付ける（使い回しの絵の画像は残す）
export function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach((m) => m.dispose());
    if (o.isLight && o.shadow) o.shadow.dispose();
    if (o.skeleton) o.skeleton.dispose();
  });
  scene.clear();
}
export function fit(r, host, camera) {
  autoQuality(r);
  const w = host.clientWidth || 1, h = host.clientHeight || 1;
  if (r._w !== w || r._h !== h) { r.setSize(w, h, false); r._w = w; r._h = h; camera.aspect = w / h; camera.updateProjectionMatrix(); }
}

// アニメ調の塗り（影を3段に）
const grad = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const tl = new THREE.TextureLoader();
// 読み込み中の画像・形の数を数える（全部そろってから3Dを見せる。途中だと人や床が真っ黒に見えるため）
{
  const M = THREE.DefaultLoadingManager; let pend = 0;
  const s = M.itemStart.bind(M), e = M.itemEnd.bind(M);
  M.itemStart = (u) => { pend++; s(u); }; M.itemEnd = (u) => { pend = Math.max(0, pend - 1); e(u); };
  globalThis.__texPending = () => pend;
}
const texCache = {};
export function tex(url, rx = 1, ry = 1, rot = 0) {
  const k = `${url}|${rx}|${ry}|${rot}`;
  if (texCache[k]) return texCache[k];
  const t = tl.load(url); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; t.rotation = rot;
  return (texCache[k] = t);
}
export const toon = (o) => new THREE.MeshToonMaterial({ gradientMap: grad, ...o });
export const noLine = (m) => { m.userData.outlineParameters = { visible: false }; return m; };

export function lights(scene) {
  scene.add(new THREE.HemisphereLight('#fff6e8', '#b9a689', 1.25));
  const sun = new THREE.DirectionalLight('#ffffff', 1.9);
  sun.position.set(-3, 9, 4); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
  sun.shadow.bias = -0.0008; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  return sun;
}

export function makeMats() {
  return {
    stone: noLine(toon({ color: '#cfc8bb' })),
    wood: noLine(toon({ map: tex('img/3d/wood.webp', 1, 3) })),
    heri: toon({ color: '#3f5b3c' }),
    wall: toon({ map: tex('img/3d/wall.webp', 2, 1) }),
    cap: toon({ color: '#7a5434' }),
    pillar: toon({ color: '#9b6d43' }),
    furn: toon({ color: '#a8774a' }),
    furnD: toon({ color: '#835a37' }),
    white: toon({ color: '#f7f5f0' }),
    futon: toon({ color: '#a9c3e6' }),
    silver: toon({ color: '#c9cfd6' }),
    tub: toon({ color: '#f1e2c4' }),
    tubIn: toon({ color: '#d6bd8e' }),
    fusuma: toon({ color: '#f4ecd8' }),
    green: toon({ color: '#6c9a4c' }),
    greenD: toon({ color: '#557f3c' }),
    pot: toon({ color: '#c96f48' }),
    sheet: toon({ color: '#7fb6d9', side: THREE.DoubleSide }),
    hose: toon({ color: '#5aa0c8' }),
  };
}

// 田中さんの家（玄関・廊下・和室・介護ベッド・庭）
// opt.wallH：壁の高さ（自分の目線で見る場面は、本物の家のように高く）。指定しなければ、上から見やすい低い壁
export function buildHouse(scene, MAT, opt = {}) {
  const box = (w, h, d, mat, x, y, z, { cast = true, recv = true } = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, z + h / 2, -y); m.castShadow = cast; m.receiveShadow = recv; scene.add(m); return m;
  };
  const rect = (r) => ({ w: r.x1 - r.x0, d: r.y1 - r.y0, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
  // 床
  { const g = rect({ x0: -0.9, x1: 0.9, y0: -0.8, y1: 1.6 }); box(g.w, 0.02, g.d, MAT.stone, g.x, g.y, -0.02, { cast: false }); }
  { const g = rect({ x0: -0.65, x1: 0.65, y0: 1.6, y1: 6.4 }); box(g.w, H_HALL, g.d, MAT.wood, g.x, g.y, 0, { cast: false }); }
  { const g = rect({ x0: 0.65, x1: 1.0, y0: 4.2, y1: 6.0 }); box(g.w, H_HALL, g.d, MAT.wood, g.x, g.y, 0, { cast: false }); }
  box(1.8, 0.06, 0.12, MAT.furnD, 0, 1.6, H_HALL - 0.06); // 上がり框
  // 和室：たたみ8枚とへり
  const lay = [[1.0, 3.0, 1.8, 0.9], [1.0, 3.9, 1.8, 0.9], [2.8, 3.0, 0.9, 1.8], [3.7, 3.0, 0.9, 1.8], [1.0, 4.8, 0.9, 1.8], [1.9, 4.8, 0.9, 1.8], [2.8, 4.8, 1.8, 0.9], [2.8, 5.7, 1.8, 0.9]];
  for (const [x0, y0, w, d] of lay) {
    const along = w > d;
    box(w - 0.02, H_HALL, d - 0.02, noLine(toon({ map: tex('img/3d/tatami.webp', along ? 2 : 1, along ? 1 : 2, along ? Math.PI / 2 : 0) })), x0 + w / 2, y0 + d / 2, 0, { cast: false });
    const long = Math.max(w, d);
    for (const s of [-1, 1]) {
      if (along) box(long, 0.012, 0.05, MAT.heri, x0 + w / 2, y0 + d / 2 + s * (d / 2 - 0.025), H_HALL, { cast: false });
      else box(0.05, 0.012, long, MAT.heri, x0 + w / 2 + s * (w / 2 - 0.025), y0 + d / 2, H_HALL, { cast: false });
    }
  }
  // 壁（中が見えるよう低めに切る。手前はさらに低く）
  const WH = opt.wallH ?? 1.05, LOW = opt.wallH ?? 0.32, wallCast = !opt.wallH; // 高い壁は影を落とさない（せまい廊下が暗くならないように）
  const wall = (x0, y0, x1, y1, h = WH, base = 0) => {
    const vert = x0 === x1, len = vert ? y1 - y0 : x1 - x0, t = 0.1;
    const w = vert ? t : len, d = vert ? len : t, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    box(w, h, d, MAT.wall, cx, cy, base, { cast: wallCast });
    box(w + 0.03, 0.05, d + 0.03, MAT.cap, cx, cy, base + h, { cast: wallCast });
  };
  wall(-0.95, -0.8, -0.95, 1.6, WH, 0); wall(0.95, -0.8, 0.95, 1.6, WH, 0);
  wall(-0.95, 1.6, -0.7, 1.6, WH, 0); wall(0.7, 1.6, 0.95, 1.6, WH, 0);
  wall(-0.7, 1.6, -0.7, 5.75, WH, H_HALL);
  wall(0.7, 1.6, 0.7, 4.2, WH, H_HALL); wall(0.7, 6.0, 0.7, 6.45, WH, H_HALL);
  wall(-0.7, 6.45, 0.7, 6.45, WH, H_HALL);
  wall(0.95, 2.95, 4.65, 2.95, LOW, H_HALL); wall(4.65, 2.95, 4.65, 6.65, WH, H_HALL); wall(0.95, 6.65, 4.65, 6.65, WH, H_HALL);
  wall(0.95, 2.95, 0.95, 4.2, WH, H_HALL); wall(0.95, 6.0, 0.95, 6.65, WH, H_HALL);
  for (const [x, y, b] of [[-0.95, 1.6, 0], [0.95, 1.6, 0], [0.7, 4.2, H_HALL], [0.7, 6.0, H_HALL], [4.65, 6.65, H_HALL], [0.95, 6.65, H_HALL]]) box(0.12, WH + 0.06, 0.12, MAT.pillar, x, y, b);
  // 洗面所（廊下の奥の左）：洗面台と蛇口
  { const g = rect({ x0: -1.6, x1: -0.7, y0: 5.75, y1: 6.75 }); box(g.w, H_HALL, g.d, MAT.wood, g.x, g.y, 0, { cast: false }); }
  wall(-1.6, 5.75, -0.7, 5.75, LOW, H_HALL); wall(-1.6, 5.75, -1.6, 6.75, WH, H_HALL); wall(-1.6, 6.75, -0.7, 6.75, WH, H_HALL);
  box(0.7, 0.78, 0.42, MAT.white, -1.1, 6.5, H_HALL); box(0.5, 0.05, 0.3, MAT.silver, -1.1, 6.45, H_HALL + 0.78);
  box(0.05, 0.16, 0.05, MAT.silver, -1.1, 6.62, H_HALL + 0.8);
  // 開けたふすま・玄関の戸
  box(0.03, 0.95, 0.9, MAT.fusuma, 1.04, 6.2, H_HALL);
  box(0.9, 1.0, 0.05, MAT.furn, -1.25, -0.8, 0); box(0.05, 1.05, 0.05, MAT.pillar, -0.95, -0.8, 0); box(0.05, 1.05, 0.05, MAT.pillar, 0.95, -0.8, 0);
  // 家具：下駄箱・植木鉢・電話台
  box(0.4, 0.85, 1.4, MAT.furn, -0.7, 0.8, 0); box(0.42, 0.04, 1.42, MAT.furnD, -0.7, 0.8, 0.85);
  { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.22, 16), MAT.pot); pot.position.set(0.72, 0.11, -0.1); pot.castShadow = true; scene.add(pot);
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), MAT.green); leaf.position.set(0.72, 0.38, -0.1); leaf.castShadow = true; scene.add(leaf); }
  box(0.33, 0.62, 0.58, MAT.furn, -0.475, 3.1, H_HALL); box(0.2, 0.08, 0.14, MAT.white, -0.47, 3.1, H_HALL + 0.62);
  // 介護ベッド（田中さんが寝ている）
  box(1.15, 0.38, 1.95, MAT.silver, 4.0, 4.0, H_HALL); box(1.08, 0.16, 1.9, MAT.white, 4.0, 4.0, H_HALL + 0.38);
  box(1.0, 0.1, 1.2, MAT.futon, 4.0, 3.75, H_HALL + 0.54); box(0.5, 0.08, 0.3, MAT.white, 4.0, 4.75, H_HALL + 0.54);
  box(1.15, 0.5, 0.06, MAT.furn, 4.0, 4.98, H_HALL + 0.3); box(0.04, 0.25, 0.9, MAT.silver, 3.43, 4.2, H_HALL + 0.55);
  // タンス
  box(1.2, 0.95, 0.44, MAT.furn, 1.6, 6.38, H_HALL);
  for (let i = 0; i < 3; i++) box(1.1, 0.02, 0.02, MAT.furnD, 1.6, 6.15, H_HALL + 0.25 + i * 0.28);
  // 家の外（庭・道・植木・ブロック塀）
  const g = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), noLine(toon({ color: '#b7c98b' }))); g.rotation.x = -Math.PI / 2; g.position.set(2, -0.03, -3); g.receiveShadow = true; scene.add(g);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(30, 3), noLine(toon({ color: '#9a9690' }))); road.rotation.x = -Math.PI / 2; road.position.set(2, -0.025, 2.6); road.receiveShadow = true; scene.add(road);
  for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 12), noLine(toon({ color: '#d8d0c2' }))); st.position.set(0.05 + (i % 2) * 0.12, -0.02, 0.9 + i * 0.5); st.receiveShadow = true; scene.add(st); }
  const bush = (x, y, r, m = MAT.green) => { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); b.position.set(x, r * 0.7, -y); b.castShadow = true; scene.add(b); };
  [[1.5, 0.6, 0.35], [2.2, 1.3, 0.3, MAT.greenD], [3.1, 0.8, 0.42], [4.0, 2.0, 0.36, MAT.greenD], [2.9, 2.3, 0.28], [-2.2, 2.6, 0.38], [-2.3, 4.4, 0.32, MAT.greenD], [5.2, 4.5, 0.4]].forEach((a) => bush(...a));
  box(4.0, 0.45, 0.14, toon({ color: '#cfc6b6' }), 3.0, -0.6, -0.03);
}

// 持ち運べる浴槽（銀色の枠＋中がへこんだクリーム色の槽）
export function buildTub(MAT) {
  const { L, W } = CONFIG.carry;
  const tub = new THREE.Group();
  const IL = L - 0.08, IW = W - 0.08, D = 0.36, T = 0.05;
  const part = (w, h, d, x, y, z, m) => { const g = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.02), m); g.position.set(x, y, z); g.castShadow = true; tub.add(g); };
  part(IL, 0.05, IW, 0, -D / 2 + 0.025, 0, MAT.tub);
  part(IL, D, T, 0, 0, IW / 2 - T / 2, MAT.tub); part(IL, D, T, 0, 0, -IW / 2 + T / 2, MAT.tub);
  part(T, D, IW, IL / 2 - T / 2, 0, 0, MAT.tub); part(T, D, IW, -IL / 2 + T / 2, 0, 0, MAT.tub);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(IL - 2 * T, IW - 2 * T), noLine(MAT.tubIn)); inner.rotation.x = -Math.PI / 2; inner.position.y = -D / 2 + 0.052; tub.add(inner);
  for (const z of [1, -1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(IL - 2 * T, D - 0.06), noLine(MAT.tubIn)); w.position.set(0, 0, z * (IW / 2 - T - 0.002)); w.rotation.y = z > 0 ? Math.PI : 0; tub.add(w); }
  for (const x of [1, -1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(IW - 2 * T, D - 0.06), noLine(MAT.tubIn)); w.position.set(x * (IL / 2 - T - 0.002), 0, 0); w.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; tub.add(w); }
  const rail = (len, x, z, along) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 10), MAT.silver); if (along) c.rotation.z = Math.PI / 2; else c.rotation.x = Math.PI / 2; c.position.set(x, 0.2, z); c.castShadow = true; tub.add(c); };
  rail(L, 0, W / 2, true); rail(L, 0, -W / 2, true); rail(W, L / 2, 0, false); rail(W, -L / 2, 0, false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 8), MAT.silver); l.position.set(sx * (L / 2 - 0.12), -0.02, sz * (W / 2 - 0.04)); tub.add(l); }
  for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 14, Math.PI), MAT.silver); h.rotation.set(Math.PI / 2, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2); h.position.set(sx * L / 2, 0.2, 0); tub.add(h); }
  // お湯（準備のあとで見せる）
  const water = new THREE.Mesh(new THREE.PlaneGeometry(IL - 2 * T, IW - 2 * T), noLine(new THREE.MeshToonMaterial({ gradientMap: grad, color: '#8fd0ee', transparent: true, opacity: 0.85 })));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.06; water.visible = false; tub.add(water);
  tub.userData.water = water;
  return tub;
}

// 画面の点 → 床の平面の座標
const ray = new THREE.Raycaster();
export function floorPoint(camera, el, cx, cy, h = H_HALL) {
  const b = el.getBoundingClientRect();
  const v = new THREE.Vector2(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1);
  ray.setFromCamera(v, camera);
  const p = new THREE.Vector3();
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), p)) return null;
  return { x: p.x, y: -p.z };
}
// 3Dの点 → 枠の中の画面の位置（px）
export function screenPos(camera, el, x, y, z) {
  const v = new THREE.Vector3(x, z, -y).project(camera);
  return { x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight };
}
