// 自分の目線の「自分の腕」：ゲームでよくある形で、腕だけを別のカメラで描いて重ねる。
// 肩は画面の外（右下・左下）に置き、手は「画面の上のこの点」に向けてのばす。持つ物が遠くにあっても、手はその物の上に見える。
import { THREE } from './core.js';
import { makePerson } from './people.js';

const V = () => new THREE.Vector3();
const AFOV = 90; // 本カメラ（ホース）と同じ画角にする（手と持つ物の大きさがそろう）
// src：loadPerson('me') の結果。sides：'R'・'L'・'LR'。sh：右肩の位置（カメラから見て 右・上・前、m）
export function armView(src, { sides = 'R', grip = true, sh = '0.15,-0.3,0.05'.split(',').map(Number), reach = 0.92 } = {}) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff8ec', '#9c8f7a', 1.35));
  const sun = new THREE.DirectionalLight('#ffffff', 1.6); sun.position.set(1, 3, 2); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(60, 0.5, 0.03, 5); // カメラは原点で -Z を向く
  const P = makePerson(src, scene, 'me'); P.armsOnly(sides);
  // 指をにぎる形に（取っ手・布のはしをつかむ）。もとの曲げに足す
  if (grip) P.obj.traverse((o) => {
    const f = /J_Bip_([LR])_(Index|Middle|Ring|Little|Thumb)(\d)/.exec(o.name); if (!f) return;
    const sg = f[1] === 'L' ? 1 : -1, th = f[2] === 'Thumb';
    o.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, th ? 1 : 0, th ? 0 : 1), sg * (th ? 0.45 : [0, 1.1, 1.2, 0.9][+f[3]])));
  });
  // 腕の長さ（肩→ひじ→手首）。手は、のばしきらない所（reach＝その何割か）に置く（届かないと体が傾いて肩が動く）
  P.obj.updateMatrixWorld(true);
  const wpos = (b) => b.getWorldPosition(new THREE.Vector3());
  const armLen = wpos(P.B.upper_armR).distanceTo(wpos(P.B.forearmR)) + wpos(P.B.forearmR).distanceTo(wpos(P.B.handR));
  reach *= armLen;
  const goalR = new THREE.Vector3(...sh), goalL = new THREE.Vector3(-sh[0], sh[1], sh[2]);
  const body = { x: 0, z: 0.1, floor: -1.6 }; let fitN = 0;
  const s = V(), d = V(), tgt = { left: null, right: null };
  // 画面の点（px）→ カメラからその向きにのばした線の上で、肩から reach の所
  function toward(p, w, h, shW) {
    d.set((p.x / w) * 2 - 1, 1 - (p.y / h) * 2, 0.5).unproject(cam).normalize();
    const ds = d.dot(shW), disc = ds * ds - shW.lengthSq() + reach * reach;
    const t = disc > 0 ? ds + Math.sqrt(disc) : Math.max(0.15, ds);
    return V().copy(d).multiplyScalar(t);
  }
  return {
    person: P,
    // pts：{ right: {x,y} | null, left: ... }（px）。main：重ねる先のカメラ（画角を合わせる）
    update(pts, w, h, main, dt) {
      // 腕のカメラは広めの画角（縦長の画面で、目の近くの手が大きくなりすぎないように）。手を置く点は、このカメラで画面の点から求めるので、ずれない
      cam.fov = AFOV; cam.aspect = main.aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      for (const k of ['left', 'right']) {
        if (!pts[k]) { tgt[k] = null; continue; }
        const b = P.B[k === 'right' ? 'upper_armR' : 'upper_armL']; b.getWorldPosition(s);
        tgt[k] = toward(pts[k], w, h, s);
      }
      P.pose({ x: body.x, z: body.z, floor: body.floor, yaw: Math.PI, dt, hands: tgt, crouch: 0, look: 0, still: true });
      // 肩が決めた所に来るまで体をずらす（はじめの数コマで決まる）
      if (fitN < 30) {
        fitN++;
        const g = sides.includes('R') ? goalR : goalL; P.B[sides.includes('R') ? 'upper_armR' : 'upper_armL'].getWorldPosition(s);
        body.x += g.x - s.x; body.z += g.z - s.z; body.floor += g.y - s.y;
      }
    },
    ready() { return fitN >= 30; },
    // ほかの物を描いたあとに、上から重ねて描く
    render(r) {
      const ac = r.outline.autoClear; r.outline.autoClear = false; r.clearDepth();
      r.outline.render(scene, cam);
      r.outline.autoClear = ac;
    },
    check() { return P.check(); },
    // チェック用：画面の上の、手首→中指の先の長さ（px）と、ひじ・肩の位置（px）
    measure(w, h) {
      const px = (o) => { const q = o.getWorldPosition(new THREE.Vector3()).project(cam); return { x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h }; };
      const tip = P.obj.getObjectByName('J_Bip_R_Middle3') || P.B.handR;
      const a = px(P.B.handR), b = px(tip);
      return { hand: Math.hypot(b.x - a.x, b.y - a.y), wrist: a, elbow: px(P.B.forearmR), shoulder: px(P.B.upper_armR) };
    },
    _dbg() { const f = (v) => v ? [v.x, v.y, v.z].map((a) => +a.toFixed(3)) : null; return { body, armLen: +armLen.toFixed(3), reach: +reach.toFixed(3), sh: f(wpos(P.B.upper_armR)), el: f(wpos(P.B.forearmR)), hand: f(wpos(P.B.handR)), tgt: f(tgt.right), scale: P.obj.scale.x, fov: cam.fov }; },
    dispose() { P.dispose(); scene.traverse((o) => { if (o.isLight) o.dispose?.(); }); },
  };
}
