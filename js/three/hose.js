// ホース巻き（3D・自分の目線）：リールの横にひざをついて、右手で取っ手を回す。指で円を描くと、取っ手が指について回る。うしろは絵（hose_bg）
import { THREE, disposeScene, renderer, fit, toon, noLine } from './core.js';
import { CONFIG } from '../logic.js';
import { loadPerson } from './people.js';
import { armView } from './fparm.js';


export function create(host) {
  const r = renderer(host);
  const scene = new THREE.Scene(); // 背景は透明（うしろの絵が見える）
  const camera = new THREE.PerspectiveCamera(90, 0.5, 0.05, 30); // 腕のカメラと同じ画角
  scene.add(new THREE.HemisphereLight('#fff8ec', '#9c8f7a', 1.3));
  const sun = new THREE.DirectionalLight('#ffffff', 1.8); sun.position.set(2, 4, 3); scene.add(sun);
  const silver = toon({ color: '#c9cfd6' }), dark = toon({ color: '#6f7780' }), red = toon({ color: '#d4505f' });
  // ホースの模様（巻くと線が流れて見える）
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const c2 = cv.getContext('2d'); c2.fillStyle = '#4f97c2'; c2.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 16; i++) { c2.fillStyle = i % 2 ? '#3d82ad' : '#62a9d2'; c2.fillRect(0, i * 16, 64, 8); }
  const htex = new THREE.CanvasTexture(cv); htex.wrapS = htex.wrapT = THREE.RepeatWrapping; htex.colorSpace = THREE.SRGBColorSpace; htex.repeat.set(1, 3);
  const hoseMat = toon({ map: htex });

  const reel = new THREE.Group(); scene.add(reel);
  const spin = new THREE.Group(); reel.add(spin);
  const R0 = 0.13, R1 = 0.36, W = 0.5, CR = 0.13; // CR：取っ手の回る半径
  for (const sx of [-1, 1]) {
    // 取っ手の側（手前）は、ふちとスポークだけ（すき間から巻いたホースが見える）。向こう側は板
    if (sx < 0) { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.025, 10, 48), red); rim.rotation.y = Math.PI / 2; rim.position.x = sx * (W / 2 + 0.02); spin.add(rim); }
    else { const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 40), red); disc.rotation.z = Math.PI / 2; disc.position.x = sx * (W / 2 + 0.02); spin.add(disc); }
    for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.8, 0.05), dark); sp.position.x = sx * (W / 2 + 0.04); sp.rotation.x = (i / 5) * Math.PI; spin.add(sp); }
  }
  const coil = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, W, 40, 1, true), hoseMat); coil.rotation.z = Math.PI / 2; spin.add(coil);
  const coilCap = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, W - 0.02, 40), toon({ color: '#3b78a0' })); coilCap.rotation.z = Math.PI / 2; spin.add(coilCap);
  // 取っ手（回すハンドル）：軸から CR の所ににぎり
  const crank = new THREE.Group(); crank.position.x = -(W / 2 + 0.06); spin.add(crank);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 16), silver); hub.rotation.z = Math.PI / 2; crank.add(hub);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, CR + 0.04, 0.05), silver); arm.position.y = CR / 2; crank.add(arm);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 12), toon({ color: '#333' })); grip.rotation.z = Math.PI / 2; grip.position.set(-0.08, CR, 0); crank.add(grip);
  // 台（動かない）
  for (const sx of [-1, 1]) {
    const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 10), silver); leg1.position.set(sx * (W / 2 + 0.1), -0.25, 0.16); leg1.rotation.x = 0.4; reel.add(leg1);
    const leg2 = leg1.clone(); leg2.position.z = -0.16; leg2.rotation.x = -0.4; reel.add(leg2);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, W + 0.3, 10), silver); axle.rotation.z = Math.PI / 2; reel.add(axle);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(W + 0.35, 0.03, 0.55), dark); foot.position.y = -0.6; reel.add(foot);
  // のびているホース（巻くほど短くなる）
  const strand = new THREE.Mesh(new THREE.BufferGeometry(), hoseMat); scene.add(strand);
  // 地面の影
  const shadowM = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), noLine(new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.16 }))); shadowM.rotation.x = -Math.PI / 2; shadowM.scale.set(1.2, 0.7, 1); shadowM.position.y = -0.615; scene.add(shadowM);

  // 自分の目：リールの左前に、ひざをついた高さ。右腕は armView（別のカメラで重ねて描く）で、取っ手のにぎりに手をのばす
  const HUB = new THREE.Vector3(-(W / 2 + 0.06), 0, 0);
  const cd = new THREE.Vector3(...[-0.8, 0.3, 0.5]).normalize(); // 取っ手の回る面を、ななめ32度くらいから見る（円がつぶれない）
  const EYE = HUB.clone().addScaledVector(cd, 0.7); // 腕が届く近さ（手と取っ手の大きさが実物どおりに見える）
  // 取っ手の中心を、画面のこの位置（幅・高さの割合）に置く（右下寄り：右腕が画面の下から自然に入る）
  const HUB_AT = [0.6, 0.6];
  const aimCam = () => {
    camera.position.copy(EYE); camera.lookAt(HUB);
    const ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect;
    camera.rotateY(Math.atan((HUB_AT[0] * 2 - 1) * tx)); camera.rotateX(Math.atan((1 - HUB_AT[1] * 2) * -ty));
    camera.updateMatrixWorld();
  };
  aimCam();
  let myArm = null, dead = false;
  loadPerson('me').then((a) => { if (!dead) myArm = armView(a, { sides: 'R' }); });
  const gp = new THREE.Vector3(), v = new THREE.Vector3();

  let shown = 0, lastKey = '', sVis = 0;
  const cpx = () => { v.set(crank.position.x, 0, 0).applyMatrix4(reel.matrixWorld).project(camera); return { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight }; };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // 取っ手のにぎりが、画面の上でクランクの中心から見て何度の所にあるか（spin の角度 s のとき）
  function gripAng(s, c) {
    spin.rotation.x = -s; spin.updateMatrixWorld(true);
    grip.getWorldPosition(v).project(camera);
    return Math.atan2(((1 - v.y) / 2) * host.clientHeight - c.y, ((v.x + 1) / 2) * host.clientWidth - c.x);
  }
  function update(H, dt) {
    fit(r, host, camera); aimCam();
    reel.updateMatrixWorld(true);
    const goal = Math.min(1, H.angle / (CONFIG.hose.turns * Math.PI * 2));
    shown += (goal - shown) * Math.min(1, dt * 10);
    // 取っ手は指の角度について回る（指をはなしている間は止まる）
    if (H.last !== null && H.last !== undefined && !H.done) {
      const c = cpx();
      let s = sVis;
      for (let it = 0; it < 4; it++) {
        const p0 = gripAng(s, c), dp = wrap(gripAng(s + 0.02, c) - p0) / 0.02;
        if (Math.abs(dp) < 0.05) break;
        s += Math.max(-0.5, Math.min(0.5, wrap(H.last - p0) / dp));
      }
      sVis = s;
    }
    spin.rotation.x = -sVis;
    const rad = R0 + (R1 - R0) * shown;
    coil.scale.set(rad, 1, rad); coilCap.scale.set(rad - 0.005, 1, rad - 0.005);
    const k = shown.toFixed(3);
    if (k !== lastKey) {
      lastKey = k;
      const len = 1 - shown;
      const a = new THREE.Vector3(0, -rad, 0.02);
      const pts = [a, new THREE.Vector3(0.1, -0.6, 0.4)];
      if (len > 0.02) { pts.push(new THREE.Vector3(0.45, -0.6, 0.9 + 0.4 * len)); pts.push(new THREE.Vector3(0.9 + 1.2 * len, -0.6, 1.1 + 1.4 * len)); }
      strand.geometry.dispose(); strand.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.035, 8, false);
    }
    r.outline.render(scene, camera);
    if (myArm) {
      spin.updateMatrixWorld(true);
      grip.getWorldPosition(gp).project(camera);
      myArm.update({ right: { x: ((gp.x + 1) / 2) * host.clientWidth, y: ((1 - gp.y) / 2) * host.clientHeight } }, host.clientWidth, host.clientHeight, camera, dt);
      myArm.render(r);
    }
  }
  return {
    update,
    peopleCheck() { return myArm ? myArm.check() : null; }, // チェック用：手のずれ
    center() { aimCam(); reel.updateMatrixWorld(true); return cpx(); },
    radius() { const c = this.center(); v.set(crank.position.x, CR, 0).applyMatrix4(reel.matrixWorld).project(camera); const y = ((1 - v.y) / 2) * host.clientHeight; return Math.max(72, Math.abs(c.y - y) * 1.5); }, // 指で描く円の目安（取っ手の円より大きめ。どの大きさの円でも回せる）
    ready() { return !!myArm && myArm.ready(); },
    _dbg() { return myArm?._dbg(); },
    _scale() { // チェック用：握りの長さ・手の長さ（px）、ひじ、握りの円の中心
      const w = host.clientWidth, h = host.clientHeight, P = (x, y, z) => { v.set(x, y, z); grip.localToWorld(v); v.project(camera); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; };
      // 物差し：取っ手の回る半径（実物 CR m）。手の実物は約 0.18m → 比は 0.18/CR くらいが自然
      const g = P(0, 0, 0), c = cpx(), m = myArm ? myArm.measure(w, h) : null, rpx = Math.hypot(g.x - c.x, g.y - c.y);
      return { grip: rpx, hand: m && m.hand, ratio: m && m.hand / rpx, want: 0.18 / CR, elbow: m && m.elbow, center: c, w, h };
    },
    dispose() { dead = true; myArm?.dispose(); disposeScene(scene); htex.dispose(); r.clear(); },
  };
}
