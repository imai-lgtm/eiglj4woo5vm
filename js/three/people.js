// 3Dの人：Codex の三面図から削り出した体に骨を入れ（art-src/人3D）、三面図の絵をそのまま体に貼る。
// 手は持つ所へ、足は床へ、毎コマ「2本の骨で届かせる」計算（IK）で動かすので、手が離れず、足もすべらない。
import { THREE } from './core.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const tl = new THREE.TextureLoader();
const cache = {};
// 人の塗り：絵にすでに影があるので、3Dの光は2段だけ軽くのせる
const grad = new THREE.DataTexture(new Uint8Array([205, 205, 205, 255, 255, 255, 255, 255]), 2, 1);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const texs = {}; // 絵は1枚1回だけ読む（場面ごとに読み直すと、メモリがたまって重くなる）
function texOf(url) { if (texs[url]) return texs[url]; const t = tl.load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (texs[url] = t); }

// 三面図を「面の向き」で選んで貼る。骨で曲がる前の形（position・normal）で貼るので、動いても絵がずれない
function projMat(name, info) {
  const tex = texOf(`img/3d/${name}_turn.webp`);
  const top = info.top ? texOf(`img/3d/${name}_top.webp`) : tex;
  const [W, H] = info.image;
  const tp = info.top ?? { size: [1, 1], a: 0, b: 0, c: 0, d: 0 };
  const U = {
    uTurn: { value: tex }, uTop: { value: top }, uHasTop: { value: info.top ? 1 : 0 },
    uTopSize: { value: new THREE.Vector2(...tp.size) }, uTopMap: { value: new THREE.Vector4(tp.a, tp.b, tp.c, tp.d) },
    uSize: { value: new THREE.Vector2(W, H) }, uPPM: { value: info.ppm },
    uF: { value: new THREE.Vector2(info.front.cx, info.front.bottom) }, uB: { value: new THREE.Vector2(info.back.cx, info.back.bottom) },
    uS: { value: new THREE.Vector2(info.side.cx, info.side.bottom) },
    uTorso: { value: new THREE.Vector2(((info.joints?.hips ?? 0.5) - 0.09) * info.height, ((info.joints?.shoulder ?? 0.8) - 0.01) * info.height) }, uSideSign: { value: info.facing === 'left' ? -1 : 1 },
    uChin: { value: (info.joints?.chin ?? 0.86) * info.height },
    uHeadC: { value: new THREE.Vector3(0, 1.6, 0) }, uHeadR: { value: new THREE.Vector3(0.1, 0.13, 0.11) }, // 頭を丸い形（だ円の玉）とみなすための中心と半径
    uCamRest: { value: new THREE.Vector3(0, 1.5, 10) }, // カメラの位置（人の形の座標で）。毎コマ入れる
  };
  const m = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: grad });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec3 vRestN; attribute float aArm; varying float vArm; uniform float uChin; uniform vec3 uHeadC; uniform vec3 uHeadR;')
      // 頭は、作った形が角ばっているので、光の当たり方と絵の選び方を「丸い頭」の向きで計算する（顔が貼り付けたように見えないように）
      .replace('#include <beginnormal_vertex>', 'float hdv = smoothstep(uChin - 0.03, uChin + 0.01, position.y);\nvec3 eN = normalize((position - uHeadC) / (uHeadR * uHeadR));\nvec3 eRestN = normalize(mix(normal, eN, hdv));\nvec3 objectNormal = eRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = eRestN; vArm = aArm;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRest; varying vec3 vRestN; varying float vArm;
        uniform vec2 uTorso; uniform float uChin; uniform vec3 uCamRest;
        uniform sampler2D uTurn; uniform vec2 uSize; uniform float uPPM;
        uniform vec2 uF; uniform vec2 uB; uniform vec2 uS; uniform float uSideSign;
        uniform sampler2D uTop; uniform float uHasTop; uniform vec2 uTopSize; uniform vec4 uTopMap;`)
      .replace('#include <map_fragment>', `
        vec3 rn = normalize(vRestN);
        // 頭は、正面と横の図が混ざると顔が二重に見えるので、切りかえを細く、しかも正面寄りにする（横の図は耳のあたりだけ）
        float hd = smoothstep(uChin - 0.03, uChin + 0.01, vRest.y);
        float E = mix(6.0, 10.0, hd);
        float wf = pow(max(rn.z, 0.0), E), wb = pow(max(-rn.z, 0.0), E), ws = pow(abs(rn.x), E);
        // 横の図の「目・鼻・口」は、ほぼ真横から見ているときだけ使う。ななめから見ると正面の顔と並んで二重に見えるため、
        // それ以外は、頭の横には耳より後ろ（髪・耳・ほお）の絵を使う
        vec3 vd = normalize(uCamRest - vRest);
        float sideOK = max(smoothstep(0.875, 0.9, abs(vd.x)), 1.0 - hd); // 61〜64度で切りかえ（間が広いと二重に見える）
        float zc = mix(vRest.z < -0.005 ? vRest.z : -0.005 + (vRest.z + 0.005) * 0.18, vRest.z, sideOK); // 耳より前は、ほおの所へ縮めて使う
        float zBlur = clamp((vRest.z - zc) * 25.0, 0.0, 1.5); // 引きのばした所は、ぼかして線が横に流れないように
        // 胴の横は、横の図だと「下ろした腕」が描いてあるので、正面・後ろの図のはしを使う（腕そのものには横の図を使う）
        float inT = smoothstep(uTorso.x, uTorso.x + 0.04, vRest.y) * (1.0 - smoothstep(uTorso.y - 0.04, uTorso.y, vRest.y));
        float wsT = ws * (1.0 - vArm) * inT;
        ws -= wsT;
        float wu = uHasTop * pow(max(rn.y, 0.0), 5.0) * 1.5;
        // 上・下を向いた面：前寄りなら正面の図、後ろ寄りなら後ろの図（両方を混ぜると、あごに髪の色が出てひげのように見える）
        float wt = pow(abs(rn.y), 3.0) * 0.5 * (rn.y > 0.0 ? 1.0 - uHasTop : 1.0);
        float fz = smoothstep(-0.25, 0.25, rn.z);
        wf += wt * fz; wb += wt * (1.0 - fz);
        // 頭は、横向きの成分だけで正面・横・後ろを選ぶ
        vec2 hz = normalize(rn.xz + vec2(0.0, 1e-4));
        float hf = pow(max(hz.y, 0.0) * 1.25, E), hb = pow(max(-hz.y, 0.0) * 1.1, E), hs = pow(abs(hz.x), E); // 顔は正面の図を広めに
        hf *= mix(1.0, 0.05, sideOK); // 真横から見るときは、顔の前も横の図（正面の顔が細く残って二重に見えないように）
        wf = mix(wf, hf, hd); wb = mix(wb, hb, hd); ws = mix(ws, hs, hd); wu *= 1.0 - hd;
        float wsum = wf + wb + ws + wu + 1e-4;
        vec2 tu = vec2((uTopMap.x + uTopMap.y * vRest.x) / uTopSize.x, 1.0 - (uTopMap.z + uTopMap.w * vRest.z) / uTopSize.y);
        vec2 tf = vec2((uF.x + vRest.x * uPPM) / uSize.x, 1.0 - (uF.y - vRest.y * uPPM) / uSize.y);
        vec2 tb = vec2((uB.x - vRest.x * uPPM) / uSize.x, 1.0 - (uB.y - vRest.y * uPPM) / uSize.y);
        vec2 ts = vec2((uS.x + uSideSign * zc * uPPM) / uSize.x, 1.0 - (uS.y - vRest.y * uPPM) / uSize.y);
        vec3 tc = (texture2D(uTurn, tf).rgb * wf + texture2D(uTurn, tb).rgb * wb + texture2D(uTurn, ts, zBlur).rgb * ws
                   + texture2D(uTop, tu).rgb * wu) / wsum;
        // 胴の横（横の図だと腕が重なる所）：正面と後ろの図のはしを、ぼかして使う（しまが出ないように）
        if (wsT > 0.001) {
          float fr = smoothstep(-0.3, 0.3, rn.z);
          vec3 sideC = mix(texture2D(uTurn, tb, 3.0).rgb, texture2D(uTurn, tf, 3.0).rgb, fr);
          tc = (tc * wsum + sideC * wsT) / (wsum + wsT);
        }
        // 切り抜きのふちに残ったマゼンタ（背景の色）を目立たなくする
        float mg = min(tc.r, tc.b) - tc.g;
        if (mg > 0.06) tc.rb = mix(tc.rb, vec2(tc.g + 0.06, tc.g * 0.85), smoothstep(0.06, 0.2, mg));
        diffuseColor.rgb *= tc;`);
  };
  m.customProgramCacheKey = () => `person-${name}`;
  m.userData.U = U;
  return m;
}

// 読み込み（1人1回だけ。場面が変わっても使い回す）
// walk.json：本物の人の歩き（CMU のモーションキャプチャ）の1周期を、骨の向きだけにまとめたもの
let walkData = null;
// moves.json：Mixamo の動き（ひざをつく など）を、同じく骨の向きだけにまとめたもの
let movesData = null;
// VRoid（はじめから3Dで作られた人。CC0）で作った人：{name}_v.glb を使う
const VROID = new Set(['sato', 'me']);
export function loadPerson(name) {
  if (!cache[name]) {
    walkData ??= fetch('img/3d/walk.json').then((r) => r.json()).catch(() => null);
    movesData ??= fetch('img/3d/moves.json').then((r) => r.json()).catch(() => null);
    const vr = VROID.has(name);
    cache[name] = Promise.all([loader.loadAsync(`img/3d/${name}${vr ? '_v' : '_rig'}.glb`), fetch(`img/3d/${name}.json`).then((r) => r.json()), walkData, movesData])
      .then(([gltf, info, walk, moves]) => ({ gltf, info, walk, moves, vroid: vr }));
  }
  return cache[name];
}

// VRoid の骨の名前 → このゲームでの呼び名
const ARM = 1.15;
const SMILE = { sato: 0.6, me: 0.45 }; // いつものほほえみの強さ
const VB = { hips: 'C_Hips', spine: 'C_Spine', neck: 'C_Neck', head: 'C_Head' };
for (const [s, k] of [['L', 'L'], ['R', 'R']]) Object.assign(VB, { ['thigh' + s]: k + '_UpperLeg', ['shin' + s]: k + '_LowerLeg', ['foot' + s]: k + '_Foot', ['upper_arm' + s]: k + '_UpperArm', ['forearm' + s]: k + '_LowerArm', ['hand' + s]: k + '_Hand' });
// アニメ調の塗り（光の当たる所と影の2段）
const gradV = new THREE.DataTexture(new Uint8Array([178, 178, 178, 255, 255, 255, 255, 255]), 2, 1);
gradV.minFilter = gradV.magFilter = THREE.NearestFilter; gradV.needsUpdate = true;
// VRoid の人を組み立てる：向きを +Z に、背たけを設定に合わせ、塗りをアニメ調に
function buildVroid(src) {
  const inner = SkeletonUtils.clone(src.gltf.scene);
  const obj = new THREE.Group(); obj.add(inner);
  inner.rotation.y = Math.PI; // VRoid（VRM 0.x）は -Z を向いているので、+Z へ
  // 背たけ：頭の骨の高さで合わせる（とがった髪の先で合わせると、体が小さくなる）。前の人と同じく頭の骨が背たけの87%
  inner.updateMatrixWorld(true);
  const hd = inner.getObjectByName('J_Bip_C_Head').getWorldPosition(new THREE.Vector3()).y;
  inner.scale.setScalar((src.info.height || 1.7) * 0.87 / hd);
  const B = {}, mats = [], faces = [];
  inner.traverse((o) => {
    if (o.isBone) {
      for (const k in VB) if (o.name === 'J_Bip_' + VB[k]) B[k] = o;
      // 指を軽く曲げる（ぴんと伸びた手は人形っぽい）
      const f = /J_Bip_([LR])_(Index|Middle|Ring|Little|Thumb)(\d)/.exec(o.name);
      if (f) {
        const sgn = f[1] === 'L' ? 1 : -1, th = f[2] === 'Thumb';
        o.rotation.z += sgn * (th ? 0.1 : [0, 0.45, 0.7, 0.5][+f[3]]);
        if (th) o.rotation.y += sgn * -0.25;
      }
    }
  });
  // 腕：VRoid は腕が短め（アニメの体つき）。人の体つきに近づけ、低い物も腰を落としすぎずに持てるよう、肩から先を少し大きく
  for (const k of ['upper_armL', 'upper_armR']) B[k]?.scale.setScalar(ARM);
  const meshes = []; inner.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const s = o.material, ex = s.userData || {};
    // 髪は「半透明」だと前後の重なりが乱れるので、ふちを切り抜く形に
    const hair = /HAIR/.test(s.name), tr = s.transparent && !hair;
    const m = new THREE.MeshToonMaterial({ map: s.map, color: s.color, gradientMap: gradV, side: s.side,
      transparent: tr, alphaTest: hair ? 0.45 : s.alphaTest, depthWrite: !tr });
    m.name = s.name; // 元の材質の名前（顔・髪を見分けるのに使う）
    if (s.map) s.map.anisotropy = 4;
    o.material = m; mats.push(m); o.frustumCulled = false;
    o.renderOrder = ex.queue ? (ex.queue - 2000) / 100 : 0;
    o.castShadow = !tr;
    if (o.morphTargetDictionary && 'Blink' in o.morphTargetDictionary) faces.push(o);
    // りんかく線は、ゲーム全体の線（OutlineEffect）で。目・まゆ・口など顔の部品には引かない
    m.userData.outlineParameters = { visible: /HAIR|CLOTH|SKIN/.test(s.name) };
  }
  return { obj, B, mats, faces };
}

const V = () => new THREE.Vector3();
const _q = new THREE.Quaternion(), _w = new THREE.Quaternion(), _p = new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _g = V(), _h = V();

// 骨（bone → child の向き）を、世界の向き dir に向ける
function aimWorld(bone, child, dir) {
  bone.updateWorldMatrix(true, true);
  bone.getWorldPosition(_a); child.getWorldPosition(_b);
  _b.sub(_a).normalize();
  _q.setFromUnitVectors(_b, _c.copy(dir).normalize());
  bone.getWorldQuaternion(_w); _w.premultiply(_q);
  bone.parent.getWorldQuaternion(_p);
  bone.quaternion.copy(_p.invert().multiply(_w));
  bone.updateWorldMatrix(false, true);
}
// 骨を、世界の軸 axis のまわりに angle 回す（子の骨もいっしょに）
function turnWorld(bone, axis, angle) {
  if (!angle) return;
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(_w).premultiply(_q.setFromAxisAngle(axis, angle));
  setWorldQ(bone, _w);
}
function setWorldQ(bone, q) {
  bone.parent.getWorldQuaternion(_p);
  bone.quaternion.copy(_p.invert().multiply(q));
  bone.updateWorldMatrix(false, true);
}
// 2本の骨（上 → 下 → 先）で、先を target に届かせる。pole はひじ・ひざを出したい向き（世界）
function twoBone(up, mid, tip, target, pole, len1, len2) {
  up.updateWorldMatrix(true, true);
  const S = up.getWorldPosition(_d);
  const T = _e.copy(target);
  let dist = T.distanceTo(S);
  const maxd = (len1 + len2) * 0.999, mind = Math.abs(len1 - len2) * 1.05 + 1e-3;
  const dir = _f.copy(T).sub(S).normalize();
  dist = Math.min(maxd, Math.max(mind, dist));
  // ひじの位置：余弦定理で、肩からの距離 a と、軸からの高さ h
  const a = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, len1 * len1 - a * a));
  const pv = _g.copy(pole).sub(_h.copy(dir).multiplyScalar(pole.dot(dir))).normalize();
  const E = _h.copy(S).addScaledVector(dir, a).addScaledVector(pv, h);
  const elbow = E.clone();
  aimWorld(up, mid, elbow.clone().sub(S));
  const T2 = S.clone().addScaledVector(dir, dist);
  aimWorld(mid, tip, T2.sub(elbow));
}

// 人を1人つくる。返り値の pose() を毎コマ呼ぶ
function addArmAttr(mesh) {
  const g = mesh.geometry;
  if (g.getAttribute('aArm')) return;
  const arm = mesh.skeleton.bones.map((b) => /arm|hand/.test(b.name));
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  const a = new Float32Array(si.count);
  for (let i = 0; i < si.count; i++) { let v = 0; for (let k = 0; k < 4; k++) if (arm[si.getComponent(i, k)]) v += sw.getComponent(i, k); a[i] = Math.min(1, v * 1.5); }
  g.setAttribute('aArm', new THREE.BufferAttribute(a, 1));
}
export function makePerson(src, scene, name) {
  const VR = src.vroid ? buildVroid(src) : null;
  const obj = VR ? VR.obj : SkeletonUtils.clone(src.gltf.scene);
  const mat = VR ? null : projMat(name, src.info);
  const B = VR ? VR.B : {};
  if (VR) for (const b of Object.values(B)) b.userData.rest = b.quaternion.clone();
  if (!VR) obj.traverse((o) => {
    if (o.isBone) { B[o.name.replace('.', '')] = o; o.userData.rest = o.quaternion.clone(); }
    if (o.isMesh && o.geometry) {
      // 頭の中心と半径を、形から測る
      const P = o.geometry.attributes.position, chin = mat.userData.U.uChin.value, mn = V().setScalar(1e9), mx = V().setScalar(-1e9), q = V();
      for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i); if (q.y > chin + 0.02) { mn.min(q); mx.max(q); } }
      if (mx.y > mn.y) { mat.userData.U.uHeadC.value.addVectors(mn, mx).multiplyScalar(0.5).setY((chin + mx.y) / 2); mat.userData.U.uHeadR.value.subVectors(mx, mn).multiplyScalar(0.5).setY((mx.y - chin) / 2 + 0.01); }
    }
    if (o.isMesh) {
      o.material = mat; o.castShadow = true; o.frustumCulled = false; if (o.isSkinnedMesh) addArmAttr(o);
      // カメラの位置を人の形の座標になおして渡す（頭の絵の選び方に使う）
      // 頭の骨から見たカメラの位置を、作ったときの形の座標になおす（顔を横に向けても、絵の切りかえが顔の向きに合う）
      const inv = new THREE.Matrix4(), mB = new THREE.Matrix4(), bindInv = o.isSkinnedMesh ? o.bindMatrix.clone().invert() : null;
      let hi = -2;
      o.onBeforeRender = (rr, sc, cam) => {
        const c = mat.userData.U.uCamRest.value.setFromMatrixPosition(cam.matrixWorld);
        if (hi === -2) hi = o.isSkinnedMesh && B.head ? o.skeleton.bones.indexOf(B.head) : -1;
        if (hi >= 0) c.applyMatrix4(inv.copy(B.head.matrixWorld).invert()).applyMatrix4(mB.copy(o.skeleton.boneInverses[hi]).invert()).applyMatrix4(bindInv);
        else c.applyMatrix4(inv.copy(o.matrixWorld).invert());
      };
    }
  });
  scene.add(obj);
  const bones = Object.values(B);
  obj.updateMatrixWorld(true);
  const wp = (b) => b.getWorldPosition(V());
  const L = {};
  for (const s of ['L', 'R']) {
    L['arm1' + s] = wp(B['upper_arm' + s]).distanceTo(wp(B['forearm' + s]));
    L['arm2' + s] = wp(B['forearm' + s]).distanceTo(wp(B['hand' + s]));
    L['leg1' + s] = wp(B['thigh' + s]).distanceTo(wp(B['shin' + s]));
    L['leg2' + s] = wp(B['shin' + s]).distanceTo(wp(B['foot' + s]));
  }
  const hipH = wp(B.hips).y; // 立ったときの腰の高さ
  const footX = Math.abs(wp(B.footL).x), ankleH = wp(B.footL).y;
  // 足の向き：立ったときの「体に対する向き」をおぼえておき、毎コマその向きに戻す（足首が床と平らのまま）
  const footRest = {}; for (const s of ['L', 'R']) footRest[s] = B['foot' + s].getWorldQuaternion(new THREE.Quaternion());
  const handLen = 0.075;
  // VRoid の人の手：立ったときの「指の向き・手のひらの向き」をおぼえておき、持つときは手のひらを下に向けて上からつかむ
  const HF = {};
  if (VR) for (const s of ['L', 'R']) {
    const mid = obj.getObjectByName('J_Bip_' + s + '_Middle1'), h = B['hand' + s];
    const F0 = wp(mid).sub(wp(h)), len = F0.length(); F0.normalize();
    const N0 = V().set(0, -1, 0).addScaledVector(F0, F0.y).normalize(); // T字の立ち方では手のひらは下向き
    const fr = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(F0, N0, V().crossVectors(F0, N0)));
    HF[s] = { inv: fr.invert(), rest: h.getWorldQuaternion(new THREE.Quaternion()), len };
  }
  // 本物の人の歩き：立ったとき（体の向き0）の腰の向き・脚の長さ
  const WK = src.walk;
  const bodyL = Math.sign(wp(B.footL).x) > 0 ? 'L' : 'R', bodyR = bodyL === 'L' ? 'R' : 'L'; // 体の左にある骨
  const tLeg = L['leg1' + bodyL] + L['leg2' + bodyL];
  const basis = (lat, upv) => { const y = upv.clone().normalize(); const xx = lat.clone().addScaledVector(y, -lat.dot(y)).normalize(); return new THREE.Matrix4().makeBasis(xx, y, V().crossVectors(xx, y)); };
  const restBasisInv = basis(wp(B['thigh' + bodyL]).sub(wp(B['thigh' + bodyR])), wp(B.spine).sub(wp(B.hips))).invert();
  const restHipQ = B.hips.getWorldQuaternion(new THREE.Quaternion());
  const WSTEP = WK ? WK.stride * tLeg / 2 : 0.32; // データの人の1歩を、この人の脚の長さに
  const wv = (f0, f1, a, k, out) => out.set(f0[k][0] + (f1[k][0] - f0[k][0]) * a, f0[k][1] + (f1[k][1] - f0[k][1]) * a, f0[k][2] + (f1[k][2] - f0[k][2]) * a).normalize();
  const _Y = new THREE.Quaternion(), _M = new THREE.Matrix4(), _s1 = V(), _s2 = V(), _sv = V();
  const saved = new Map();
  // 左右の骨が体のどちら側にあるか（作った直後は体の向き0：+X が体の左）
  const SG = { L: Math.sign(wp(B.footL).x) || 1, R: Math.sign(wp(B.footR).x) || -1 };

  const st = { phase: 0, speed: 0, yaw: 0, init: false, look: 0, lastX: 0, lastZ: 0, err: 0, nan: false, cr: 0, kn: 0, fw: 1, wn: 0, wsum: 0, fs: 0, cs: 0 };
  // 片ひざをつくときの腰の深さ（右ひざが床につく高さまで腰を下ろす）
  const kneelCr = Math.max(0, (hipH - L.leg1R - 0.05) / 0.9);
  // 肩の位置（立ったとき・体の向き0）：手が届くかどうかの見積もりに使う
  const shRest = {}; for (const s of ['L', 'R']) shRest[s] = wp(B['upper_arm' + s]);
  const reach = (s) => (L['arm1' + s] + L['arm2' + s]) * 0.97 + handLen;
  const fwd = V(), side = V(), up = new THREE.Vector3(0, 1, 0);
  // Mixamo の「立った所からひざをつく」：使う区間（コマ）と、かかる時間
  const KD = src.moves?.clips?.kneelDown ?? null, KD0 = 10, KNEEL_T = 1.5, KSTEP = 0.2;
  // Mixamo の「しゃがむ」（Crouching）：立った所（10コマ目）から、背すじを保ってひざを曲げきる所（22コマ目）まで
  const CR = src.moves?.clips?.crouch ?? null, CR0 = 10, CR1 = 22;
  return {
    obj, B, hipH,
    // x,z：立つ位置（床の上）、floor：床の高さ、yaw：体の向き（ラジアン。0 で +Z を向く）
    // hands：{ left, right } 手のひらを置く所（世界の座標。体から見た左右）か null、crouch：しゃがむ量（m）、look：顔を横に向ける量（-1〜1）
    // kneel：1 で右ひざを床につき、左ひざを立てる（低い所で手を使うときの形）
    // still：その場から動かない（自分の目線の腕だけの人。歩き・手のためのしゃがみをしない）
    pose({ x, z, floor, yaw, hands, crouch = 0, look = 0, kneel = 0, dt, still = false, faceUp = 0, kneelWalk = false }) {
      if (still) { st.lastX = x; st.lastZ = z; }
      if (!st.init) { st.yaw = yaw; st.lastX = x; st.lastZ = z; st.init = true; }
      // まばたき（3〜5秒に1回、0.15秒で閉じて開く）
      if (VR && VR.faces.length) {
        st.bt = (st.bt ?? (name === 'me' ? 2.3 : 1.1)) - dt; let k = 0;
        if (st.bt < 0.15) k = Math.sin(Math.max(0, st.bt) / 0.15 * Math.PI);
        if (st.bt <= 0) st.bt = 3 + ((st.bn = (st.bn ?? name.charCodeAt(0)) * 1103515245 + 12345 & 0x7fffffff) % 2000) / 1000;
        for (const f of VR.faces) {
          f.morphTargetInfluences[f.morphTargetDictionary.Blink] = k;
          // いつも少しほほえむ（やさしい先輩に見えるように）。まばたき中は弱める
          const fi = f.morphTargetDictionary.Fun; if (fi !== undefined) f.morphTargetInfluences[fi] = (SMILE[name] ?? 0.5) * (1 - k);
        }
      }
      // 向きはなめらかに
      let dy = yaw - st.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      st.yaw += dy * Math.min(1, dt * 8);
      fwd.set(Math.sin(st.yaw), 0, Math.cos(st.yaw)); side.set(fwd.z, 0, -fwd.x); // side = 体の左
      // 進んだ距離で足を運ぶ（前へ進めば前歩き、下がれば後ろ歩き）
      const mx = x - st.lastX, mz = z - st.lastZ; st.lastX = x; st.lastZ = z;
      const along = mx * fwd.x + mz * fwd.z, across = mx * side.x + mz * side.z;
      const moved = Math.hypot(along, across);
      const STEP = 0.32; // 1歩（浴槽を持っているので小さめ）
      const PSTEP = WK ? WSTEP : STEP; // 位相は、本物の歩きの1歩に合わせて進める（足がすべらない）
      st.phase += (Math.abs(along) >= Math.abs(across) ? along : Math.abs(across)) / (2 * PSTEP);
      st.kph = (st.kph || 0) + along / (2 * KSTEP); // ひざで進む・下がるときの位相（1歩 KSTEP）
      if (moved > 1e-5) st.fw += (Math.abs(along) / moved - st.fw) * Math.min(1, dt * 6);
      const v = dt > 0 ? moved / dt : 0;
      st.speed += (Math.min(1, v / 0.5) - st.speed) * Math.min(1, dt * 6);
      const w = st.speed; // 0＝立ち止まり、1＝歩き
      st.look += (look - st.look) * Math.min(1, dt * 4);
      if (KD) { const dk = kneel - st.kn; st.kn += Math.sign(dk) * Math.min(Math.abs(dk), dt / KNEEL_T); } // 本物の動きの速さで、ひざをつく・立つ
      else { st.kn += (kneel - st.kn) * Math.min(1, dt * 4); if (Math.abs(st.kn - kneel) < 1e-3) st.kn = kneel; }
      const kn = kneelWalk ? st.kn : st.kn * (1 - w); // 歩きだしたら立つ（kneelWalk：ひざをついたまま、ひざで進む・下がる）
      // 持つ所に手が届かないときは、届くまで腰を落とす（ひざを曲げる）。急に変わらないよう、なめらかに
      let need = crouch;
      if (hands && !still) for (const s of ['L', 'R']) {
        const t = SG[s] > 0 ? hands.left : hands.right; if (!t) continue;
        const sp = shRest[s];
        const shx = x + side.x * sp.x * SG[s] * Math.sign(sp.x) + 0, shz = z + side.z * sp.x * SG[s] * Math.sign(sp.x);
        const hh = Math.hypot(t.x - shx, t.z - shz), vv = floor + sp.y - t.y, R = reach(s);
        const drop = hh < R ? vv - Math.sqrt(R * R - hh * hh) : 0.45;
        need = Math.max(need, drop / 0.75);
      }
      need = Math.min(0.45 * hipH / 0.8, Math.max(0, need)); // 脚が長い人ほど深くしゃがめる
      if (kn > 0) need = need * (1 - kn) + kneelCr * kn; // ひざをつくときは、腰の高さはひざで決まる
      st.cr += (need - st.cr) * Math.min(1, dt * 7);
      st.cr = Math.max(st.cr, need - 0.02); // 手が届かなくなるほどは遅れない
      crouch = st.cr;

      for (const b of bones) b.quaternion.copy(b.userData.rest);
      // 腰：歩くと少し上下、しゃがむと下がる（体ごと下げ、足は下の計算で床に置き直す）
      const bob = w * 0.018 * Math.cos(st.phase * Math.PI * 4);
      // しゃがむときは、腰を後ろへ引き、上体を前へ倒す（物を持ち上げるときの形）
      obj.position.set(x, floor - crouch * 0.9 - bob - w * 0.02, z).addScaledVector(fwd, -crouch * 0.45 * (1 - kn) - 0.03 * kn);
      obj.rotation.set(0, st.yaw, 0);
      obj.updateMatrixWorld(true);
      // 上体：少し前かがみ。歩くと肩が少しねじれる。顔は前を見たまま（上体を倒したぶん起こす）
      // ひざをつくときは、上体は起こしたまま少しだけ前へ（背中を丸めない）
      const hipT = crouch * 0.35 * (1 - kn) + 0.12 * kn;
      const lean = 0.05 + w * 0.03 + crouch * 1.15 * (1 - kn) + 0.42 * kn;
      turnWorld(B.hips, side, hipT);
      turnWorld(B.spine, side, lean - hipT);
      turnWorld(B.spine, up, w * 0.07 * Math.sin(st.phase * Math.PI * 2));
      turnWorld(B.neck, side, -lean * 0.45);
      turnWorld(B.head, side, -lean * 0.35);
      turnWorld(B.head, up, st.look * 1.0);
      obj.updateMatrixWorld(true);

      // 足：それぞれの足の「位相」。前半は床について後ろへ（体が進むぶん）、後半は上げて前へ
      for (const s of ['L', 'R']) {
        const sx = SG[s], off = sx > 0 ? 0 : 0.5; // 体の左足が位相0で前（データの歩きとそろえる）
        let p = (st.phase + off) % 1; if (p < 0) p += 1;
        let fz, fy;
        if (p < 0.5) { fz = STEP / 2 - STEP * (p / 0.5); fy = 0; }
        else { const t = (p - 0.5) / 0.5; const e = t * t * (3 - 2 * t); fz = -STEP / 2 + STEP * e; fy = 0.07 * Math.sin(Math.PI * t); }
        fz *= w; fy *= w;
        const foot = V().set(x, floor + ankleH + fy, z).addScaledVector(fwd, fz).addScaledVector(side, sx * footX);
        let toe = 0;
        if (kn > 0) {
          // 片ひざ：右は、ひざが床につき、すねを床に寝かせて足は後ろ（つま先を立てる）。左は足を前に置いてひざを立てる
          const tp = wp(B['thigh' + s]), a = L['leg1' + s], b = L['leg2' + s];
          const kf = V();
          if (s === 'R') {
            const hy = tp.y - floor - 0.06, kx = Math.sqrt(Math.max(0, a * a - hy * hy));
            kf.set(tp.x, floor + 0.1, tp.z).addScaledVector(fwd, kx - b * 0.92).addScaledVector(side, sx * 0.02);
            toe = -1.05;
          } else kf.set(x, floor + ankleH, z).addScaledVector(fwd, 0.3).addScaledVector(side, sx * (footX + 0.03));
          foot.lerp(kf, kn); toe *= kn;
        }
        twoBone(B['thigh' + s], B['shin' + s], B['foot' + s], foot, fwd, L['leg1' + s], L['leg2' + s]);
        // 足の甲は床と平ら（上げている間だけ、つま先を少し下げる）
        _w.setFromAxisAngle(up, st.yaw).multiply(footRest[s]);
        if (fy > 0) _w.premultiply(_q.setFromAxisAngle(side, -fy * 2.5));
        if (toe) _w.premultiply(_q.setFromAxisAngle(side, toe));
        setWorldQ(B['foot' + s], _w);
      }
      // 本物の人の歩き（データ）を重ねる。歩く速さ・前向きの割合で強さを決める。しゃがむ・ひざをつくときは使わない
      // 少し腰を落とすだけなら本物の歩きのまま（下でひざを曲げて合わせる）。深くしゃがむときだけ計算の形へ
      const cf = 1 - Math.min(1, Math.max(0, (crouch - 0.15) / 0.15));
      const wm = WK ? w * st.fw * cf * (1 - kn) : 0;
      if (w > 0.5) { st.wn++; st.wsum += wm / w; st.fs += st.fw; st.cs += cf; }
      let wf0 = null, wf1 = null, wa = 0;
      if (wm > 0.001) {
        const n = WK.frames.length; let ph = st.phase % 1; if (ph < 0) ph += 1;
        const fi = ph * n, i0 = Math.floor(fi) % n; wa = fi - Math.floor(fi); wf0 = WK.frames[i0]; wf1 = WK.frames[(i0 + 1) % n];
        const list = [B.hips, B.spine, B.neck, B.head];
        for (const s of ['L', 'R']) list.push(B['thigh' + s], B['shin' + s], B['foot' + s]);
        saved.clear(); for (const b of list) saved.set(b, b.quaternion.clone());
        _Y.setFromAxisAngle(up, st.yaw);
        const R = (k, out) => wv(wf0, wf1, wa, k, out).applyQuaternion(_Y);
        // 腰の向き：「立ったときの腰の線 → データの腰の線」
        _M.copy(basis(R('lat', _s1), R('up', _s2))).multiply(restBasisInv);
        setWorldQ(B.hips, _w.setFromRotationMatrix(_M).multiply(restHipQ));
        aimWorld(B.spine, B.neck, R('spine', _sv));
        { // 肩の線で上体のねじれを合わせる
          const ax = R('spine', V()), want = R('sh', V()), have = wp(B['upper_arm' + bodyL]).sub(wp(B['upper_arm' + bodyR]));
          want.addScaledVector(ax, -want.dot(ax)).normalize(); have.addScaledVector(ax, -have.dot(ax)).normalize();
          B.spine.getWorldQuaternion(_w).premultiply(_q.setFromAxisAngle(ax, Math.atan2(V().crossVectors(have, want).dot(ax), have.dot(want)))); setWorldQ(B.spine, _w);
        }
        aimWorld(B.neck, B.head, R('neck', _sv));
        turnWorld(B.head, up, st.look * 1.0);
        for (const [k, b] of [['L', bodyL], ['R', bodyR]]) {
          aimWorld(B['thigh' + b], B['shin' + b], R('leg1' + k, _sv));
          aimWorld(B['shin' + b], B['foot' + b], R('leg2' + k, _sv));
          // 足：立ったときの足先の向き → いまの足先の向き
          _q.setFromUnitVectors(_s1.fromArray(WK.toeRest[k]).applyQuaternion(_Y).normalize(), R('toe' + k, _s2));
          setWorldQ(B['foot' + b], _w.copy(_Y).multiply(footRest[b]).premultiply(_q));
        }
        // 計算の形とデータの形を、強さ wm で混ぜる（親から順に）
        for (const b of list) { const m = b.quaternion.clone(); b.quaternion.copy(saved.get(b)).slerp(m, wm); }
        obj.updateMatrixWorld(true);
        // 低い方の足首が床の高さに来るよう、体ごと上下させる（浮かない・めり込まない）
        const lowA = Math.min(wp(B.footL).y, wp(B.footR).y);
        obj.position.y += (floor + ankleH - lowA) * wm; obj.updateMatrixWorld(true);
        // 腰を落とすぶん：足首の位置と向きはそのままに、体を下げてひざを曲げる
        if (crouch > 0.001) {
          const ft = {}, fq = {};
          for (const s of ['L', 'R']) { ft[s] = wp(B['foot' + s]); fq[s] = B['foot' + s].getWorldQuaternion(new THREE.Quaternion()); }
          obj.position.y -= crouch * 0.9 * wm; obj.updateMatrixWorld(true);
          for (const s of ['L', 'R']) { twoBone(B['thigh' + s], B['shin' + s], B['foot' + s], ft[s], fwd, L['leg1' + s], L['leg2' + s]); setWorldQ(B['foot' + s], fq[s]); }
        }
      }
      // しゃがむ（浴槽を持ち上げる・下ろす）：Mixamo の本物のしゃがみから、腰の高さが合う形を選んで重ねる。腕は下で持つ所へのばす
      // 自分の目線の人（頭を隠している人）には使わない：体が前に出て、カメラの前に肩や服が映りこむため
      const cm0 = Math.min(1, Math.max(0, (crouch - 0.06) / 0.1)), cm = CR && kn < 0.01 && !st.fp ? cm0 * cm0 * (3 - 2 * cm0) * (1 - w) : 0;
      if (cm > 0.001) {
        const F = CR.frames, want = 1 - crouch * 0.9 / hipH; // 腰の高さ（立ったときとの割合）
        let fi = CR1;
        for (let i = CR0; i < CR1; i++) if (F[i + 1].hy <= want) { const d = F[i].hy - F[i + 1].hy; fi = i + (d > 1e-4 ? Math.min(1, Math.max(0, (F[i].hy - want) / d)) : 1); break; }
        const i0 = Math.min(F.length - 2, Math.floor(fi)), ca = fi - i0, f0 = F[i0], f1 = F[i0 + 1];
        const list = [B.hips, B.spine, B.neck, B.head];
        for (const s of ['L', 'R']) list.push(B['thigh' + s], B['shin' + s], B['foot' + s]);
        saved.clear(); for (const b of list) saved.set(b, b.quaternion.clone());
        const procPos = obj.position.clone();
        _Y.setFromAxisAngle(up, st.yaw);
        const R = (k, out) => wv(f0, f1, ca, k, out).applyQuaternion(_Y);
        const lerpN = (k) => f0[k] + (f1[k] - f0[k]) * ca;
        const ox = (lerpN('hx') - F[CR0].hx) * tLeg, oz = (lerpN('hz') - F[CR0].hz) * tLeg;
        obj.position.set(x, obj.position.y, z).add(V(ox, 0, oz).applyQuaternion(_Y)); obj.updateMatrixWorld(true);
        _M.copy(basis(R('lat', _s1), R('up', _s2))).multiply(restBasisInv);
        setWorldQ(B.hips, _w.setFromRotationMatrix(_M).multiply(restHipQ));
        aimWorld(B.spine, B.neck, R('spine', _sv));
        aimWorld(B.neck, B.head, R('neck', _sv));
        turnWorld(B.head, up, st.look * 1.0);
        for (const [k, b] of [['L', bodyL], ['R', bodyR]]) {
          aimWorld(B['thigh' + b], B['shin' + b], R('leg1' + k, _sv));
          aimWorld(B['shin' + b], B['foot' + b], R('leg2' + k, _sv));
          _q.setFromUnitVectors(_s1.fromArray(CR.toeRest[k]).applyQuaternion(_Y).normalize(), R('toe' + k, _s2));
          setWorldQ(B['foot' + b], _w.copy(_Y).multiply(footRest[b]).premultiply(_q));
        }
        obj.updateMatrixWorld(true);
        // 低い方の足首を床の高さへ
        const lowA = Math.min(wp(B.footL).y, wp(B.footR).y);
        obj.position.y += floor + ankleH - lowA; obj.updateMatrixWorld(true);
        for (const b of list) { const m = b.quaternion.clone(); b.quaternion.copy(saved.get(b)).slerp(m, cm); }
        obj.position.lerpVectors(procPos, obj.position.clone(), cm); obj.updateMatrixWorld(true);
        st.crf = fi; // チェック用：使ったコマ
      }
      // ひざをつく：Mixamo の本物の動き（右ひざを床につき、左ひざを立てる）を重ねる。腕は、持つ物がなければデータのまま
      let kf0 = null, kf1 = null, ka = 0, km = 0;
      if (KD && kn > 0.001) {
        const F = KD.frames, fi = KD0 + (F.length - 1 - KD0) * Math.min(1, kn), i0 = Math.min(F.length - 2, Math.floor(fi));
        ka = fi - i0; kf0 = F[i0]; kf1 = F[i0 + 1];
        km = Math.min(1, kn / 0.12); km = km * km * (3 - 2 * km); // 立った形からなめらかにデータへ
        const list = [B.hips, B.spine, B.neck, B.head];
        for (const s of ['L', 'R']) list.push(B['thigh' + s], B['shin' + s], B['foot' + s]);
        saved.clear(); for (const b of list) saved.set(b, b.quaternion.clone());
        const procPos = obj.position.clone();
        _Y.setFromAxisAngle(up, st.yaw);
        const R = (k, out) => wv(kf0, kf1, ka, k, out).applyQuaternion(_Y);
        const lerpN = (k) => kf0[k] + (kf1[k] - kf0[k]) * ka;
        // 腰の前後・左右の動き（データの人の脚の長さ → この人の脚の長さ）
        const ox = (lerpN('hx') - F[KD0].hx) * tLeg, oz = (lerpN('hz') - F[KD0].hz) * tLeg;
        obj.position.set(x, obj.position.y, z).add(V(ox, 0, oz).applyQuaternion(_Y)); obj.updateMatrixWorld(true);
        _M.copy(basis(R('lat', _s1), R('up', _s2))).multiply(restBasisInv);
        setWorldQ(B.hips, _w.setFromRotationMatrix(_M).multiply(restHipQ));
        aimWorld(B.spine, B.neck, R('spine', _sv));
        aimWorld(B.neck, B.head, R('neck', _sv));
        turnWorld(B.head, up, st.look * 1.0);
        for (const [k, b] of [['L', bodyL], ['R', bodyR]]) {
          aimWorld(B['thigh' + b], B['shin' + b], R('leg1' + k, _sv));
          aimWorld(B['shin' + b], B['foot' + b], R('leg2' + k, _sv));
          _q.setFromUnitVectors(_s1.fromArray(KD.toeRest[k]).applyQuaternion(_Y).normalize(), R('toe' + k, _s2));
          setWorldQ(B['foot' + b], _w.copy(_Y).multiply(footRest[b]).premultiply(_q));
        }
        obj.updateMatrixWorld(true);
        // 床につく所（ひざ・足首）のいちばん低い所を床の高さへ（浮かない・めり込まない）
        let low = 1e9;
        for (const s of ['L', 'R']) { low = Math.min(low, wp(B['shin' + s]).y - 0.045, wp(B['foot' + s]).y - ankleH); }
        obj.position.y += floor - low; obj.updateMatrixWorld(true);
        // 計算の形とデータの形を、強さ km で混ぜる
        for (const b of list) { const m = b.quaternion.clone(); b.quaternion.copy(saved.get(b)).slerp(m, km); }
        obj.position.lerpVectors(procPos, obj.position.clone(), km); obj.updateMatrixWorld(true);
      }
      // ひざで進む・下がる：床についている所（右ひざ・左足）を、進んだぶんだけ交互に運ぶ（体だけすべって見えないように）
      if (kneelWalk && kn > 0.5 && w > 0.01) {
        const wk = Math.min(1, w * 4); // ゆっくりでも、動いている間は1歩ぶん運ぶ（足がすべらない）
        obj.updateMatrixWorld(true);
        for (const [s, b, off] of [['R', bodyR, 0], ['L', bodyL, 0.5]]) {
          let p = (st.kph + off) % 1; if (p < 0) p += 1;
          let fz, fy = 0;
          if (p < 0.5) fz = KSTEP / 2 - KSTEP * (p / 0.5);
          else { const t = (p - 0.5) / 0.5, e = t * t * (3 - 2 * t); fz = -KSTEP / 2 + KSTEP * e; fy = (s === 'R' ? 0.06 : 0.08) * Math.sin(Math.PI * t); }
          const hp = wp(B['thigh' + b]), c = s === 'R' ? wp(B['shin' + b]) : wp(B['foot' + b]);
          const c2 = c.clone().addScaledVector(fwd, fz * wk); c2.y += fy * wk;
          _q.setFromUnitVectors(c.sub(hp).normalize(), c2.sub(hp).normalize());
          setWorldQ(B['thigh' + b], B['thigh' + b].getWorldQuaternion(_w).premultiply(_q));
          obj.updateMatrixWorld(true);
        }
        obj.position.y += 0.015 * wk * Math.abs(Math.sin(st.kph * Math.PI * 2)); obj.updateMatrixWorld(true); // 1歩ごとに少し体が浮く
      }
      // ひざをつく途中は、腕は本物の動きのまま。ひざをつき終わるころに、手を持つ所へのばす（途中で背中を丸めて手を届かせない）
      const hb = KD && kneel > 0 ? (() => { const u = Math.min(1, Math.max(0, (kn - 0.75) / 0.25)); return u * u * (3 - 2 * u); })() : 1;
      // 手が届かないときは、上体を持つ所の方へ倒す（腕の短い人・ひざをついたとき）
      if (hands && hb > 0) for (let it = 0; it < 4; it++) {
        B.spine.updateWorldMatrix(true, false);
        const sp = wp(B.spine), ax = V(); let n = 0, ang = 0;
        for (const s of ['L', 'R']) {
          const t = SG[s] > 0 ? hands.left : hands.right; if (!t) continue;
          const sh = wp(B['upper_arm' + s]);
          // VRoid の人は手首の置き場所（手のひらの中ほどが持つ所の上）まで届くかで見る
          let tw = t, hl = handLen;
          if (VR) { const Fd = V().copy(t).sub(sh).setY(0); if (Fd.lengthSq() < 1e-6) Fd.copy(fwd); Fd.normalize(); tw = V().copy(t).addScaledVector(Fd, -HF[s].len * 0.75).addScaledVector(up, 0.012); hl = 0; }
          const ex = sh.distanceTo(tw) - (L['arm1' + s] + L['arm2' + s]) * 0.985 - hl;
          if (ex <= 0) continue;
          const a = sh.clone().sub(sp), b = V().copy(tw).sub(sp), c = V().crossVectors(a, b);
          if (c.lengthSq() < 1e-8) continue;
          ax.add(c.normalize()); ang = Math.max(ang, ex / Math.max(0.2, a.length())); n++;
        }
        if (!n || ang < 1e-3) break;
        turnWorld(B.spine, ax.normalize(), ang * 1.1 * hb);
      }
      // faceUp：上体を倒しても、首を起こして顔を前（相手の方）へ上げる（0〜1）
      if (faceUp > 0) {
        const dn = wp(B.head).sub(wp(B.neck)).normalize(), tilt = Math.acos(Math.min(1, dn.dot(up)));
        const ax2 = V().crossVectors(dn, up); if (ax2.lengthSq() > 1e-8) turnWorld(B.neck, ax2.normalize(), tilt * faceUp);
      }
      // 何も持たない腕（歩きのふり・ひざをつく動きの腕）。終わったときの腕の骨の向きを返す
      const armFree = (s, sx) => {
          // 何も持たないとき：歩きに合わせて腕を少しふる
        const sw = w * 0.16 * Math.sin(st.phase * Math.PI * 2 + (s === 'L' ? 0 : Math.PI));
        const sh = wp(B['upper_arm' + s]);
        const len = L['arm1' + s] + L['arm2' + s];
        const tgt = sh.clone().addScaledVector(up, -len * 0.96).addScaledVector(fwd, 0.04 + sw).addScaledVector(side, sx * 0.07);
        twoBone(B['upper_arm' + s], B['forearm' + s], B['hand' + s], tgt, V().copy(fwd).multiplyScalar(-1).addScaledVector(side, sx * 0.3), L['arm1' + s], L['arm2' + s]);
        if (kf0 && km > 0.001) { // ひざをつく：腕もデータのまま（ひざに手を置く など）
          const k = s === bodyL ? 'L' : 'R', q1 = B['upper_arm' + s].quaternion.clone(), q2 = B['forearm' + s].quaternion.clone();
          aimWorld(B['upper_arm' + s], B['forearm' + s], wv(kf0, kf1, ka, 'arm1' + k, _sv).applyQuaternion(_Y));
          aimWorld(B['forearm' + s], B['hand' + s], wv(kf0, kf1, ka, 'arm2' + k, _sv).applyQuaternion(_Y));
          const m1 = B['upper_arm' + s].quaternion.clone(), m2 = B['forearm' + s].quaternion.clone();
          B['upper_arm' + s].quaternion.copy(q1).slerp(m1, km); B['forearm' + s].quaternion.copy(q2).slerp(m2, km);
          B['upper_arm' + s].updateWorldMatrix(false, true);
        }
        if (wf0) {
          const k = s === bodyL ? 'L' : 'R', q1 = B['upper_arm' + s].quaternion.clone(), q2 = B['forearm' + s].quaternion.clone();
          const out = V().copy(side).multiplyScalar(sx * 0.18);
          aimWorld(B['upper_arm' + s], B['forearm' + s], wv(wf0, wf1, wa, 'arm1' + k, _sv).applyQuaternion(_Y).add(out));
          aimWorld(B['forearm' + s], B['hand' + s], wv(wf0, wf1, wa, 'arm2' + k, _sv).applyQuaternion(_Y).add(out));
          const m1 = B['upper_arm' + s].quaternion.clone(), m2 = B['forearm' + s].quaternion.clone();
          // 腕のふりは本物の6割（大きくふると、肩と袖のつなぎ目が伸びてふくらむ）
          B['upper_arm' + s].quaternion.copy(q1).slerp(m1, wm * 0.6); B['forearm' + s].quaternion.copy(q2).slerp(m2, wm * 0.8);
          B['upper_arm' + s].updateWorldMatrix(false, true);
        }
        return [B['upper_arm' + s].quaternion.clone(), B['forearm' + s].quaternion.clone(), B['hand' + s].quaternion.clone()];
      };
      // 手：持つ所へ。ひじは外・下へ
      for (const s of ['L', 'R']) {
        const sx = SG[s];
        const t = hands && hb > 0 ? (sx > 0 ? hands.left : hands.right) : null; // left＝体の左の手
        let qa = null;
        if (t && hb < 1) { qa = armFree(s, sx); } // 本物の動きの腕（この形から持つ所へ少しずつ）
        if (!t) { armFree(s, sx); continue; }
        const sh = wp(B['upper_arm' + s]);

        let wrist, Fd = null;
        if (VR) {
          // 指は「肩から持つ所へ」の水平の向き。手首は、手のひらの中ほどが持つ所の上に来る位置（手のひらの厚みぶん上）
          Fd = V().copy(t).sub(sh).setY(0); if (Fd.lengthSq() < 1e-6) Fd.copy(fwd); Fd.normalize();
          wrist = V().copy(t).addScaledVector(Fd, -HF[s].len * 0.75).addScaledVector(up, 0.012);
        } else wrist = V().copy(t).sub(_a.copy(t).sub(sh).normalize().multiplyScalar(handLen)); // 手のひらが持つ所に来るよう、手首は少し手前
        const pole = V().copy(side).multiplyScalar(sx).addScaledVector(up, -0.8);
        twoBone(B['upper_arm' + s], B['forearm' + s], B['hand' + s], wrist, pole, L['arm1' + s], L['arm2' + s]);
        if (Fd) {
          // 手のひらは下向き、少し内側へ（ふちを上から握る形）
          const N = V().copy(up).multiplyScalar(-0.85).addScaledVector(side, -sx * 0.45);
          N.addScaledVector(Fd, -N.dot(Fd)).normalize();
          _w.setFromRotationMatrix(_M.makeBasis(Fd, N, V().crossVectors(Fd, N))).multiply(HF[s].inv).multiply(HF[s].rest);
          setWorldQ(B['hand' + s], _w);
        }
        if (qa) { // ひざをつき終わる前：本物の動きの腕と、持つ所へのばした腕を混ぜる
          const ik = [B['upper_arm' + s], B['forearm' + s], B['hand' + s]];
          ik.forEach((bn, i) => { const m = bn.quaternion.clone(); bn.quaternion.copy(qa[i]).slerp(m, hb); });
          B['upper_arm' + s].updateWorldMatrix(false, true);
        } else {
          B['hand' + s].updateWorldMatrix(true, false);
          st.err = Math.max(st.err, wp(B['hand' + s]).distanceTo(wrist)); // チェック用：手首が目標からどれだけ離れたか
        }
      }
      // 肩のつなぎ役の骨：腕の回り（立ったときから）の半分だけ回す
      for (const s of ['L', 'R']) {
        const sb = B['shoulder' + s], ua = B['upper_arm' + s]; if (!sb) continue;
        _q.copy(ua.quaternion).multiply(_p.copy(ua.userData.rest).invert());
        sb.quaternion.identity().slerp(_q, 0.5).multiply(sb.userData.rest); sb.updateWorldMatrix(false, true);
      }
      if (!Number.isFinite(obj.position.x + B.hips.quaternion.x + B.handL.quaternion.x + B.footR.quaternion.x)) st.nan = true;
    },
    // err：手のずれ、walk：歩いている間に本物の歩きをどれだけ使えたか（0〜1。歩いていなければ null）
    // 自分の目線の場面：自分の頭・顔・髪を見せない（カメラが頭の中にあるため）
    // on＝false で頭を見せ直す（自分の後ろから見る場面）
    hideHead(on = true) { st.fp = on; obj.traverse((o) => { if (o.isMesh && /^face/i.test(o.name) || /^face/i.test(o.parent?.name || '') || /HAIR|FACE|EYE/.test(o.material?.name || '')) o.visible = !on; }); },
    // 自分の目線の場面：腕（肩から先）だけを見せる。sides は 'R'・'L'・'LR'。形は複製して変える（ほかの場面の人には効かない）
    armsOnly(sides = 'LR') {
      const want = (n) => { const m = /_([LR])_/.exec(n); return !!m && sides.includes(m[1]) && /UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little/.test(n); };
      obj.traverse((o) => {
        if (!o.isMesh) return;
        if (!o.isSkinnedMesh || !o.geometry.index) { o.visible = false; return; }
        const bones = o.skeleton.bones.map((b) => want(b.name));
        const g = o.geometry.clone(), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index;
        const keep = new Uint8Array(si.count);
        for (let v = 0; v < si.count; v++) { let w = 0; for (let k = 0; k < 4; k++) if (bones[si.getComponent(v, k)]) w += sw.getComponent(v, k); keep[v] = w > 0.5 ? 1 : 0; }
        const out = [];
        for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (keep[a] && keep[b] && keep[c]) out.push(a, b, c); }
        if (!out.length) { g.dispose(); o.visible = false; return; }
        g.setIndex(out); g.clearGroups(); o.geometry = g; o.userData.ownGeo = true;
      });
    },
    check() { const r = { err: st.err, nan: st.nan, walk: st.wn ? st.wsum / st.wn : null, why: st.wn ? [+(st.fs / st.wn).toFixed(2), +(st.cs / st.wn).toFixed(2)] : null }; st.err = 0; st.wn = 0; st.wsum = 0; st.fs = 0; st.cs = 0; return r; },
    handLen,
    dispose() { scene.remove(obj); obj.traverse((o) => { if (o.skeleton) o.skeleton.dispose(); if (o.userData.ownGeo) o.geometry.dispose(); });if (mat) mat.dispose(); if (VR) VR.mats.forEach((m) => m.dispose()); },
  };
}
