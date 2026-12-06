// 運び込み（3D・自分の目線）：先輩と2人で浴槽を玄関から和室へ。ルールは logic.js の carry
// 見えるもの：自分の腕の先と手（浴槽の手前のはしを持つ）・こちらを向いて向こうのはしを持つ先輩（顔から腰まで）
import { THREE, disposeScene, H_HALL, renderer, fit, lights, makeMats, buildHouse, buildTub, noLine } from './core.js';
import { loadPerson, makePerson } from './people.js';
import { CONFIG, CARRY_MAP } from '../logic.js';

const EYE = 1.5; // 目の高さ（床から）
const FOV = 80; // たての見える角度（広め：先輩の顔と自分の手が両方入る）
const TOP = -17 * Math.PI / 180; // 画面の上のはしの、水平からの角度（上に17度：先輩の顔まで見える）

export function create(host) {
  const r = renderer(host);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f3ead9');
  // 手前を切る距離は長め：目のすぐ下にある自分の首・肩・髪が、大きなかたまりで映りこまないように（腕の先と手だけが見える）
  const camera = new THREE.PerspectiveCamera(FOV, 0.5, 0.22, 60);
  const sun = lights(scene);
  const MAT = makeMats();
  buildHouse(scene, MAT, { wallH: 2.3 });
  const tub = buildTub(MAT); scene.add(tub);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(CONFIG.carry.L, CONFIG.carry.W), noLine(new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.12 })));
  shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
  // 人（骨で手足が動く3D）。読み込めたら出す。自分は頭を隠す（カメラが頭の中）
  let senpai = null, me = null, dead = false;
  Promise.all([loadPerson('sato'), loadPerson('me')]).then(([a, b]) => { if (dead) return; senpai = makePerson(a, scene, 'sato'); me = makePerson(b, scene, 'me'); me.hideHead(); });
  const LOC = (x, y, z) => tub.localToWorld(new THREE.Vector3(x, y, z));
  // 置く場所の目じるし（ベッドの横）
  const goal = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.75), noLine(new THREE.MeshBasicMaterial({ color: '#d43f8d', transparent: true, opacity: 0.25 })));
  goal.rotation.x = -Math.PI / 2; goal.position.set(2.05, H_HALL + 0.015, -4.65); scene.add(goal);
  // 道しるべ（光る点）
  const dotMat = noLine(new THREE.MeshBasicMaterial({ color: '#ffd35a', transparent: true, opacity: 0.85 }));
  const dots = CARRY_MAP.path.map((p) => { const d = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), dotMat); d.rotation.x = -Math.PI / 2; d.position.set(p.x, (p.y > CONFIG.carry.stepY ? H_HALL : 0) + 0.02, -p.y); scene.add(d); return d; });

  let camInit = false, camYaw = 0, camH = EYE, tubY = 0.6, t = 0, headOn = 0;
  const camPos = new THREE.Vector3();
  const onHall = (y) => (y > CONFIG.carry.stepY ? H_HALL : 0);
  function place(K, dt) {
    t += dt;
    const F = K.F, R = K.R;
    const cx = (F.x + R.x) / 2, cy = (F.y + R.y) / 2;
    const base = K.lifted ? H_HALL : Math.max(onHall(F.y), onHall(R.y));
    const ang = Math.atan2(F.y - R.y, F.x - R.x);
    const shake = K.bumpCool > 0.75 ? Math.sin(t * 60) * 0.02 : 0;
    const want = K.done ? base + 0.2 : K.waitLift ? base + 0.45 : base + 0.6;
    tubY += (want - tubY) * Math.min(1, dt * (want < tubY ? 3 : 6)); // 下ろすときはそっと
    tub.position.set(cx + shake, tubY, -cy); tub.rotation.set(0, ang, 0);
    shadow.position.set(cx, base + 0.012, -cy); shadow.rotation.z = ang;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    tub.updateMatrixWorld(true);
    const HL = CONFIG.carry.L / 2, GZ = 0.21;
    const mp = { x: R.x - ux * 0.42, y: R.y - uy * 0.42 }; // 自分：浴槽の手前のはしの後ろ（腕をのばして持つ）
    if (senpai && me) {
      // 自分は進む向き、先輩は自分の方を向いて、向こうのはしを持つ（後ろ向きに歩いてくれる）
      const sp = { x: F.x + ux * 0.33, y: F.y + uy * 0.33 };
      const railH = (p) => tub.position.y + 0.2 - onHall(p.y);
      const crouch = (p, reach) => Math.min(0.42, Math.max(0, reach - railH(p)));
      senpai.pose({ x: sp.x, z: -sp.y, floor: onHall(sp.y), yaw: Math.atan2(-ux, uy), dt, crouch: crouch(sp, 0.8), faceUp: K.done ? 0.35 : 0, // 下ろし終えたら、顔を上げてこちらを見る
        hands: { left: LOC(HL + 0.02, 0.2, GZ), right: LOC(HL + 0.02, 0.2, -GZ) } });
      me.pose({ x: mp.x, z: -mp.y, floor: onHall(mp.y), yaw: Math.atan2(ux, -uy), dt, crouch: crouch(mp, 0.8),
        hands: { left: LOC(-HL - 0.02, 0.2, -GZ), right: LOC(-HL - 0.02, 0.2, GZ) } });
    }
    dots.forEach((d, i) => { d.visible = !K.done; d.scale.setScalar(1 + 0.25 * Math.sin(t * 4 - i * 0.7)); });
    goal.material.opacity = K.done ? 0 : 0.18 + 0.12 * Math.sin(t * 3);
    // カメラ：自分の目。高さは頭の高さをゆっくり追う（しゃがむと目も下がる。歩きの細かい揺れは足さない＝酔わない）、向きは浴槽の向きにゆっくりついていく
    const floorMe = onHall(mp.y);
    const headY = me ? me.B.head.getWorldPosition(v3).y + 0.07 : floorMe + EYE;
    if (!camInit) { camYaw = ang; camH = headY; camInit = true; }
    let dy = ang - camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); camYaw += dy * Math.min(1, dt * 8);
    camH += (headY - camH) * Math.min(1, dt * 4);
    const cu = Math.cos(camYaw), cv = Math.sin(camYaw);
    camPos.set(mp.x + cu * 0.06, camH, -(mp.y + cv * 0.06));
    camera.position.copy(camPos);
    const pitch = (camera.fov / 2) * Math.PI / 180 + TOP;
    camera.lookAt(camPos.x + cu * Math.cos(pitch), camPos.y - Math.sin(pitch), camPos.z - cv * Math.cos(pitch));
    sun.target.position.set(cx, 0, -cy); sun.position.set(cx - 3, 9, -cy + 4);
    // チェック用：先輩の頭が画面に入ったか（画面の上から12%より下に見えたら「入った」）
    if (senpai) { camera.updateMatrixWorld(); const hv = senpai.B.head.getWorldPosition(new THREE.Vector3()).project(camera); if (hv.z < 1 && Math.abs(hv.x) < 1 && hv.y < 0.76) headOn = Math.max(headOn, 0.76 - hv.y); }
  }
  // 3Dの点 → 画面の位置。カメラの後ろ・画面の外の点は、その向きの画面のはしに寄せる（お手本の指・チェックの指に使う）
  const v3 = new THREE.Vector3();
  function scr(x, y, z) {
    camera.updateMatrixWorld();
    v3.set(x, z, -y).applyMatrix4(camera.matrixWorldInverse);
    let sx, sy;
    if (v3.z < -0.05) { v3.applyMatrix4(camera.projectionMatrix); sx = v3.x; sy = v3.y; }
    else { sx = v3.x >= 0 ? 1 : -1; sy = -1; } // 後ろの点：その側の下のはし
    const k = Math.max(1, Math.abs(sx) / 0.88, sy > 0.55 ? sy / 0.55 : 1, sy < -0.85 ? -sy / 0.85 : 1);
    sx /= k; sy /= k;
    return { x: ((sx + 1) / 2) * host.clientWidth, y: ((1 - sy) / 2) * host.clientHeight };
  }
  return {
    update(K, dt) { fit(r, host, camera); place(K, dt); r.outline.render(scene, camera); },
    ready() { return !!(senpai && me); },
    // チェック用：err＝手のずれ、head＝先輩の頭が画面に入った深さ（0なら入らない）
    peopleCheck() { if (!senpai) return null; const a = senpai.check(), b = me.check(); const h = headOn; headOn = 0; return { err: Math.max(a.err, b.err), nan: a.nan || b.nan, who: a.err > b.err ? '先輩' : '自分', head: h }; },
    senpaiScreen() { const o = senpai ? senpai.obj.position : tub.position; return scr(o.x, -o.z, o.y + 1.1); },
    // お手本の指：画面のまん中あたりに置いて、そのまま押さえる
    pathScreen() { const p = { x: host.clientWidth * 0.5, y: host.clientHeight * 0.62 }; return [p, p]; },
    dispose() { dead = true; senpai?.dispose(); me?.dispose(); disposeScene(scene); r.clear(); },
  };
}
