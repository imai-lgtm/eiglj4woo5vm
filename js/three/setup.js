// お風呂の準備（3D・自分の目線）：防水シートを広げる → 浴槽を置く → ホースを蛇口へ → お湯の温度。ルールは logic.js の setup
// シートと浴槽は、自分の体（頭は見せない）の目から見る。ホースと湯温は、そばに立って見る
import { THREE, disposeScene, H_HALL, renderer, fit, lights, makeMats, buildHouse, buildTub, floorPoint, screenPos, noLine, toon } from './core.js';
import { SETUP_MAP, CONFIG } from '../logic.js';
import { loadPerson, makePerson } from './people.js';

export function create(host) {
  const r = renderer(host);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f3ead9');
  const camera = new THREE.PerspectiveCamera(78, 0.5, 0.22, 60); // 手前は長めに切る（自分の首・肩が映らないように）
  const sun = lights(scene);
  const MAT = makeMats();
  buildHouse(scene, MAT, { wallH: 2.3 });
  const SH = SETUP_MAP.sheet, spot = SETUP_MAP.tubSpot;
  // 防水シート：南のはし（先輩が押さえる）から北へ広がる。sheetG の中では x＝広がる向き、z＝はばの向き
  const SL = SH.y1 - SH.y0, SW = SH.x1 - SH.x0;
  const sheetG = new THREE.Group(); sheetG.position.set((SH.x0 + SH.x1) / 2, 0, -SH.y0); sheetG.rotation.y = Math.PI / 2; scene.add(sheetG);
  sheetG.updateMatrixWorld(true);
  const SG = (x, y, z) => sheetG.localToWorld(new THREE.Vector3(x, y, z));
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, SW, 8, 4), noLine(MAT.sheet));
  sheet.rotation.x = -Math.PI / 2; sheet.geometry.translate(0.5, 0, 0); sheet.receiveShadow = true;
  sheet.position.set(0, H_HALL + 0.025, 0); sheet.visible = false; // 布は下の flap 1枚で描く
  const NU = 24, NV = 4;
  const fgeo = new THREE.PlaneGeometry(1, SW, NU, NV);
  // シートの模様：水色に白いふちと線（床に広がっていく様子が分かるように）
  const scv = document.createElement('canvas'); scv.width = 512; scv.height = 256;
  { const c = scv.getContext('2d'); c.fillStyle = '#7fbde3'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3; for (let x = 32; x < 512; x += 48) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 256); c.stroke(); }
    c.strokeStyle = '#ffffff'; c.lineWidth = 18; c.strokeRect(9, 9, 494, 238); c.strokeStyle = '#4f97c2'; c.lineWidth = 4; c.strokeRect(24, 24, 464, 208); }
  const stex = new THREE.CanvasTexture(scv); stex.colorSpace = THREE.SRGBColorSpace; stex.anisotropy = 4;
  // 巻いたシート：先輩が向こうのはしを床で押さえ、自分はひざをついて、巻きを手前へ転がして広げる（転がすほど細くなる）
  // 巻きの横：シートの裏の少し濃い水色に、白いすじ（転がると回るのが分かる）。両はし：うず巻き（巻いてあると分かる）
  const rsc = document.createElement('canvas'); rsc.width = 256; rsc.height = 32;
  { const c = rsc.getContext('2d'); c.fillStyle = '#5ea6d6'; c.fillRect(0, 0, 256, 32); c.fillStyle = '#ffffff'; for (let x = 0; x < 256; x += 64) c.fillRect(x, 0, 10, 32); }
  const rcv = document.createElement('canvas'); rcv.width = rcv.height = 256;
  { const c = rcv.getContext('2d'); c.fillStyle = '#4f97c2'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#ffffff'; c.lineWidth = 7; c.beginPath();
    for (let a = 0; a < Math.PI * 2 * 5; a += 0.05) { const r = 8 + a / (Math.PI * 2) * 23; c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } c.stroke(); }
  const tx = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const capMat = toon({ map: tx(rcv) });
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, SW * 0.98, 28), [toon({ map: tx(rsc) }), capMat, capMat]); roll.rotation.x = Math.PI / 2; roll.castShadow = true; sheetG.add(roll);
  let rollR = 0.1, rollSpin = 0;
  const flap = new THREE.Mesh(fgeo, noLine(MAT.sheet.clone())); flap.material.map = stex; flap.material.color?.set('#ffffff'); flap.material.needsUpdate = true;
  flap.material.side = THREE.DoubleSide; flap.castShadow = true; flap.frustumCulled = false; sheetG.add(flap);
  let sheetV = 0, flapX = 0.75;
  // 床に広がったシート（南のはし 0 から、巻きのある xl まで）
  function shapeFlap(xl) {
    const P = fgeo.attributes.position;
    const U = fgeo.attributes.uv;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const k = j * (NU + 1) + i; P.setXYZ(k, xl * (i / NU), H_HALL + 0.03, (j / NV - 0.5) * SW); U.setX(k, xl * (i / NU) / SL); } // 模様は床に固定（広げた所だけ見える）
    P.needsUpdate = true; U.needsUpdate = true; fgeo.computeVertexNormals();
    rollSpin -= (xl - flapX) / Math.max(0.03, rollR); flapX = xl;
    const rest = Math.max(0, 1 - (xl - 0.75) / (SL - 0.75)); // まだ巻いてある割合
    rollR = 0.025 + 0.085 * Math.sqrt(rest);
    roll.visible = rest > 0.02; roll.scale.set(rollR, 1, rollR); roll.rotation.y = rollSpin; roll.position.set(xl + rollR * 0.9, H_HALL + 0.03 + rollR, 0);
  }
  // 浴槽：はじめは部屋の奥に立てかけてある → 置く所をタップすると移る
  const tub = buildTub(MAT); scene.add(tub);
  const tubFrom = { x: 3.5, y: 6.0, a: 0 }, tubTo = { x: spot.x, y: spot.y, a: spot.ang };
  let tubK = 0;
  // 置く所の目じるし
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(CONFIG.carry.L, CONFIG.carry.W), noLine(new THREE.MeshBasicMaterial({ color: '#ff3f9a', transparent: true, opacity: 0.55 })));
  mark.rotation.set(-Math.PI / 2, 0, spot.ang); mark.position.set(spot.x, H_HALL + 0.045, -spot.y); scene.add(mark);
  // ホースの点（光る）と蛇口
  const dotMat = noLine(new THREE.MeshBasicMaterial({ color: '#ffd35a', transparent: true, opacity: 0.9 }));
  const dots = SETUP_MAP.hose.map((p) => { const d = new THREE.Mesh(new THREE.CircleGeometry(0.09, 18), dotMat.clone()); d.rotation.x = -Math.PI / 2; d.position.set(p.x, H_HALL + 0.03, -p.y); scene.add(d); return d; });
  const hoseMesh = new THREE.Mesh(new THREE.BufferGeometry(), MAT.hose); hoseMesh.castShadow = true; scene.add(hoseMesh);
  const faucetTop = new THREE.Vector3(-1.1, H_HALL + 0.92, -6.6);
  // 湯気
  const steamMat = noLine(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.0, depthWrite: false }));
  const steam = Array.from({ length: 7 }, () => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), steamMat.clone()); s.userData.p = Math.random(); scene.add(s); return s; });
  let finger = null, t = 0, hoseKey = '', bump = '';

  // 人：先輩と主人公。シートは2人で端を持って広げる → 浴槽は2人で運ぶ → ホースは主人公が持って蛇口へ → 湯温は先輩が手で確かめる
  let people = null, dead = false;
  let carryReady = false; // 2人が浴槽の両はしに着いて、持っているか
  Promise.all([loadPerson('sato'), loadPerson('me')]).then(([a, b]) => {
    if (dead) return;
    people = { sato: { P: makePerson(a, scene, 'sato') }, me: { P: makePerson(b, scene, 'me') } };
    people.me.P.hideHead(); // カメラは自分の頭の中
  });
  const TL = (x, y, z) => tub.localToWorld(new THREE.Vector3(x, y, z));
  const FLOORS = (x, zl, up = 0) => SG(x, H_HALL + 0.03 + up, zl); // シートの上の所（x：0＝南のはし … SL＝北のはし。zl：はばの向き）
  // 1人ぶんを動かす。目標の場所が遠いときは、そこへ向かって歩く（手は下ろす）。着いたら目標の向き・手
  function drive(W, T, dt) {
    const ox = W.x, oz = W.z;
    if (!W.init || T.rigid) { W.x = T.x; W.z = T.z; W.init = true; }
    let dx = T.x - W.x, dz = T.z - W.z, d = Math.hypot(dx, dz);
    if (d > 1e-4) { const st = Math.min(d, (T.speed || 1.25) * dt); W.x += dx / d * st; W.z += dz / d * st; }
    d = Math.hypot(T.x - W.x, T.z - W.z);
    const walking = d > 0.08 && !T.keepHands; // keepHands：歩きながらも物を持ったまま
    const yaw = walking ? Math.atan2(dx, dz) : T.yaw;
    let hands = null;
    if (!walking && T.hands) {
      // 手は、いまの位置から目標へなめらかに動かす（急に飛ばない）
      W.h ??= {};
      hands = {};
      for (const k of ['left', 'right']) {
        const t = T.hands[k]; if (!t) { W.h[k] = null; hands[k] = null; continue; }
        if (!W.h[k]) W.h[k] = W.posed ? W.P.B[k === 'left' ? 'handL' : 'handR'].getWorldPosition(new THREE.Vector3()) : t.clone(); // 初めの1コマは、まだ手の位置が決まっていないので目標から
        if (T.rigid && ox !== undefined) { W.h[k].x += W.x - ox; W.h[k].z += W.z - oz; } // 体が一気に動いたぶん、手も一緒に動かす（手だけ遅れて腕が届かなくならないように）
        W.h[k].lerp(t, Math.min(1, dt * 9)); hands[k] = W.h[k];
      }
    } else W.h = null;
    W.P.pose({ x: W.x, z: W.z, floor: H_HALL, yaw, dt, hands, crouch: T.crouch || 0, look: T.look || 0, kneel: walking ? 0 : T.kneel || 0, still: !!T.still, faceUp: T.faceUp || 0, kneelWalk: !!T.kneelWalk });
    W.yaw = yaw;
    W.posed = true;
  }
  const yawTo = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);
  // 寄り道してから目標へ（ベッドや浴槽を通りぬけないように、角を回って歩く）。via：[{x, z}]（世界の座標）
  function driveVia(W, key, via, T, dt) {
    if (W.rkey !== key) { W.rkey = key; W.ri = W.init ? 0 : via.length; }
    while (W.ri < via.length && Math.hypot(W.x - via[W.ri].x, W.z - via[W.ri].z) < 0.15) W.ri++;
    if (W.ri < via.length) { const v = via[W.ri]; drive(W, { x: v.x, z: v.z, yaw: 0, speed: T.speed }, dt); return; }
    drive(W, T, dt);
  }
  // 部屋の家具（地図の座標）：介護ベッド・たんす。人の体のはば（0.2m）をとって、通れない所
  const BLOCKS = [{ x0: 3.425, x1: 4.575, y0: 3.025, y1: 4.975 }, { x0: 1.0, x1: 2.2, y0: 6.16, y1: 6.6 }];
  const SHEET_CAM = [1.5, 2.4, -0.6, 0.4, 0.1]; // シートの場面のカメラ：巻きからの後ろ・高さ・横、見る所（広げた長さの割合）・高さ
  const ME_BACK = 0.42, SATO_BACK = 0.18; // ひざをついたとき、体（立つ位置）から手までの前後のはなれ
  function movePeople(S2, dt, xl) {
    const { sato, me } = people;
    const zc = -(SH.y0 + SH.y1) / 2;
    if (S2.step === 'sheet') {
      // 自分：ひざをついて、巻いたシートの上に両手をのせ、手前（北）へ転がしながら下がる（顔は南の先輩の方）
      const mp = SG(flapX + 2 * rollR + ME_BACK, 0, 0);
      drive(me, { x: mp.x, z: mp.z, yaw: 0, rigid: true, kneelWalk: true, kneel: 1, hands: { left: FLOORS(flapX + rollR * 0.9, 0.2, 2 * rollR), right: FLOORS(flapX + rollR * 0.9, -0.2, 2 * rollR) } }, dt);
      // 先輩：向こうのはしで、ひざをついて、シートのはしを両手で床に押さえる（こちらを向く）
      const sp = SG(-SATO_BACK, 0, 0);
      drive(sato, { x: sp.x, z: sp.z, yaw: Math.PI, rigid: true, still: true, kneel: 1, faceUp: 0.8, hands: { left: FLOORS(0.06, -0.27), right: FLOORS(0.06, 0.27) } }, dt);
      return;
    }
    // 浴槽の両はし（体は浴槽の方を向く）
    const ta = tub.rotation.y, ax = Math.cos(ta), az = -Math.sin(ta);
    const endAt = (sgn) => { const c = tub.position; return { x: c.x + ax * sgn * (CONFIG.carry.L / 2 + 0.3), z: c.z + az * sgn * (CONFIG.carry.L / 2 + 0.3), yaw: Math.atan2(-ax * sgn, -az * sgn) }; };
    const HL = CONFIG.carry.L / 2 + 0.02, GZ = 0.21;
    const grip = (sgn) => ({ left: TL(sgn * HL, 0.2, sgn * GZ), right: TL(sgn * HL, 0.2, -sgn * GZ) });
    const carrying = S2.tubPlaced && tubK < 1; // 置く所をタップしたあと、浴槽を運んでいる間
    if (S2.step === 'tub' || carrying) {
      const a = endAt(1), b = endAt(-1);
      if (!carryReady) carryReady = Math.hypot(sato.x - a.x, sato.z - a.z) < 0.03 && Math.hypot(me.x - b.x, me.z - b.z) < 0.03;
      const hold = carrying && carryReady && tubK > 0;
      // 浴槽が置き場（たんすの前）にある間は（持ち場に着くまで）、ベッドの足もとを回って、浴槽の向こうのはしへ
      driveVia(sato, 'tub', carryReady ? [] : [{ x: 2.9, z: -5.3 }, { x: 4.45, z: -5.35 }], { ...a, rigid: hold, hands: grip(1), speed: 1.4 }, dt);
      drive(me, { ...b, rigid: true, hands: S2.tubPlaced ? grip(-1) : null, speed: 1.4 }, dt); // 自分は歩かずに移る（カメラがなめらかに追う。自分の足が映らない）
      return;
    }
    if (S2.step === 'hose') {
      // 自分（見えない）：カメラの所に立つ
      drive(me, { x: HOSE_EYE.x, z: HOSE_EYE.z, yaw: yawTo(HOSE_EYE.x, HOSE_EYE.z, HOSE_LOOK.x, HOSE_LOOK.z), rigid: true }, dt);
      // 先輩：浴槽の横で、主人公の方を見る
      const a = endAt(1);
      drive(sato, { x: a.x, z: a.z, yaw: yawTo(a.x, a.z, me.x, me.z) }, dt);
      return;
    }
    // 湯温：先輩が浴槽の横にしゃがんで、手でお湯を確かめる。主人公は蛇口のそば
    const c = tub.position;
    const sx = c.x - az * 0.66, sz = c.z + ax * 0.66; // 浴槽の横（手前）
    const yawS = yawTo(sx, sz, c.x, c.z);
    // 片ひざをついて、左手は浴槽のふちに添え、右手でお湯をさわる
    driveVia(sato, 'temp', [{ x: 3.05, z: -5.55 }], { x: sx, z: sz, yaw: yawS, kneel: 1, hands: { left: TL(-0.12, 0.2, CONFIG.carry.W / 2 - 0.01), right: TL(0.22, 0.16, 0.16) }, speed: 1.2 }, dt);
    drive(me, { x: c.x - ax * (CONFIG.carry.L / 2 + 0.45), z: c.z - az * (CONFIG.carry.L / 2 + 0.45), yaw: yawTo(c.x - ax, c.z - az, c.x, c.z), speed: 1.2 }, dt);
  }

  // カメラ：自分の目。シートと浴槽は、自分の頭の位置から（見る先は、先輩・置く所）。ホースと湯温は、そばに立って見る（動かさない＝指でなぞりやすい）
  const camP = new THREE.Vector3(), camL = new THREE.Vector3(), gP = new THREE.Vector3(), gL = new THREE.Vector3(); let camInit = false, camOk = false, headShown = false;
  const HOSE_EYE = new THREE.Vector3(2.15, H_HALL + 1.6, -3.4), HOSE_LOOK = new THREE.Vector3(0.6, H_HALL, -5.45);
  function camGoal(S2) {
    const { sato, me } = people;
    const eyeOf = () => { me.P.B.head.getWorldPosition(gP); gP.y += 0.07; gP.x += Math.sin(me.yaw ?? 0) * 0.06; gP.z += Math.cos(me.yaw ?? 0) * 0.06; return gP; };
    const chest = () => { sato.P.B.spine.getWorldPosition(gL); gL.y += 0.2; return gL; };
    // 先輩の方を向いて、少し下を見る（画面の上のはしが水平より17度上：先輩の顔と自分の手が入る）
    const toward = (tx, tz, top = 17) => { const e = eyeOf(), dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz) || 1, pt = (camera.fov / 2 - top) * Math.PI / 180; gL.set(e.x + dx / d * Math.cos(pt), e.y - Math.sin(pt), e.z + dz / d * Math.cos(pt)); return { p: e, l: gL }; };
    if (S2.step === 'sheet') { // 自分の少し後ろ・上から：ひざをついて巻きを転がす自分の背中と手、その先で、はしを押さえる先輩
      const b = SHEET_CAM;
      gP.copy(SG(Math.min(flapX + b[0], 2.75), H_HALL + b[1], b[2])); // 北の壁（シートのはしから 3.05m）より手前
      gL.copy(SG(flapX * b[3], H_HALL + b[4], 0));
      return { p: gP, l: gL, k: 4 };
    }
    if (S2.step === 'tub' && !S2.tubPlaced) { eyeOf(); gL.set(spot.x + 0.25, H_HALL, -spot.y - 0.2); return { p: gP, l: gL, k: 3 }; } // 浴槽を持って、置く所を見る
    if (S2.tubPlaced && tubK < 1) { sato.P.B.spine.getWorldPosition(gL); return { ...toward(gL.x, gL.z), k: 6 }; }
    if (S2.step === 'hose') return { p: gP.copy(HOSE_EYE), l: gL.copy(HOSE_LOOK), k: 2.5, hose: true };
    const c = tub.position; // 湯温：浴槽の足の方に立って、浴槽と先輩を見る
    return { p: gP.set(c.x - 0.1, H_HALL + 1.5, c.z + 1.3), l: gL.set(c.x + 0.25, H_HALL + 0.3, c.z - 0.3), k: 2.5 };
  }
  function moveCam(S2, dt) {
    if (!people || !people.me.posed) { camera.position.set(2.4, H_HALL + 1.5, -6); camera.lookAt(2.4, H_HALL, -3.3); camOk = true; return; } // 人が読めないときも、ホースは進められるように
    const g = camGoal(S2);
    if (!camInit) { camP.copy(g.p); camL.copy(g.l); camInit = true; }
    camP.lerp(g.p, Math.min(1, dt * g.k)); camL.lerp(g.l, Math.min(1, dt * g.k * 0.8));
    camera.position.copy(camP); camera.lookAt(camL);
    camOk = !!g.hose && camP.distanceTo(g.p) < 0.06 && camL.distanceTo(g.l) < 0.1; // ホースの道の方を向き終わった
    const fov = S2.step === 'hose' ? 70 : S2.step === 'temp' || S2.step === 'done' || S2.step === 'sheet' ? 62 : 78;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    // 自分の体：シート・浴槽の間で、カメラが頭の所にあるときだけ見せる（移る途中は、外から自分の体が見えないように）
    people.me.P.obj.visible = (S2.step === 'sheet' || (S2.tubPlaced && tubK < 1)) && camP.distanceTo(g.p) < 0.25; // 置く所を見下ろす間は、自分の胸が映るので出さない
    const headOn = S2.step === 'sheet'; // シートの場面は後ろから見るので、自分の頭も見せる
    if (headOn !== headShown) { headShown = headOn; people.me.P.hideHead(!headOn); }
  }
  sun.position.set(-1.5, 9, -1);
  function hoseCurve(S2) {
    const pts = SETUP_MAP.hose;
    const arr = [];
    const base = tub.position;
    arr.push(new THREE.Vector3(base.x - 0.3, H_HALL + 0.2, base.z + 0.0));
    for (let i = 0; i <= S2.hoseI; i++) arr.push(new THREE.Vector3(pts[i].x, H_HALL + 0.04, -pts[i].y));
    if (S2.step === 'hose' && finger) arr.push(new THREE.Vector3(finger.x, H_HALL + 0.04, -finger.y));
    if (S2.hoseI >= pts.length - 1) { arr.push(new THREE.Vector3(-0.85, H_HALL + 0.05, -6.35)); arr.push(new THREE.Vector3(-1.0, H_HALL + 0.6, -6.5)); arr.push(faucetTop); }
    return arr;
  }
  function update(S2, dt) {
    t += dt;
    fit(r, host, camera);
    sun.target.position.set(2.2, H_HALL, -4.6);
    // シート
    sheetV += (S2.sheet - sheetV) * Math.min(1, dt * 5);
    const xl = 0.75 + (SL - 0.75) * sheetV; // 自分が持っている北のはし（sheetG の中の位置）
    shapeFlap(xl);
    // 浴槽
    // 2人が浴槽の両はしに着いてから運び始める（早くタップしても、浴槽だけ先に動かない）
    if (S2.tubPlaced && (!people || carryReady)) tubK = Math.min(1, tubK + dt * (people ? 0.5 : 1.8));
    const e = tubK * tubK * (3 - 2 * tubK);
    const tx = tubFrom.x + (tubTo.x - tubFrom.x) * e, ty = tubFrom.y + (tubTo.y - tubFrom.y) * e, ta = tubFrom.a + (tubTo.a - tubFrom.a) * e;
    // 2人で持ち上げて（ひざの高さ）運び、下ろす
    const lift = people ? 0.32 * Math.min(1, tubK / 0.2) * Math.min(1, (1 - tubK) / 0.2) : Math.sin(e * Math.PI) * 0.35;
    tub.position.set(tx, H_HALL + 0.2 + lift, -ty); tub.rotation.set(0, ta, 0);
    tub.updateMatrixWorld(true);
    mark.visible = S2.step === 'tub' && !S2.tubPlaced; mark.material.opacity = 0.5 + 0.2 * Math.sin(t * 4);
    // ホース
    const vis = S2.step === 'hose' || S2.hoseI > 0;
    dots.forEach((d, i) => { d.visible = S2.step === 'hose' && i > S2.hoseI; const next = i === S2.hoseI + 1; d.scale.setScalar(next ? 1.2 + 0.35 * Math.sin(t * 6) : 0.8); d.material.opacity = next ? 1 : 0.55; });
    const k = `${S2.step}|${S2.hoseI}|${finger ? finger.x.toFixed(2) + finger.y.toFixed(2) : ''}`;
    if (vis && k !== hoseKey) {
      hoseKey = k;
      const pts = hoseCurve(S2);
      if (pts.length >= 2) { hoseMesh.geometry.dispose(); hoseMesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 10), 0.035, 8, false); }
    }
    hoseMesh.visible = vis;
    // お湯と湯気
    tub.userData.water.visible = S2.step === 'temp' || S2.done;
    if (tub.userData.water.visible) {
      const k2 = (S2.temp - 36) / 6; tub.userData.water.material.color.setRGB(0.55 + k2 * 0.35, 0.78 - k2 * 0.12, 0.93 - k2 * 0.35);
    }
    steam.forEach((s) => {
      s.userData.p = (s.userData.p + dt * 0.35) % 1; const p = s.userData.p;
      s.position.set(tub.position.x + Math.sin(p * 9 + s.id) * 0.25, tub.position.y + 0.1 + p * 0.9, tub.position.z + Math.cos(p * 7 + s.id) * 0.4);
      s.material.opacity = tub.userData.water.visible ? (1 - p) * 0.35 * Math.min(1, (S2.temp - 34) / 6) : 0;
      s.scale.setScalar(0.6 + p * 1.4);
    });
    if (people) {
      movePeople(S2, dt, xl);
      // チェック用：人が家具や浴槽の中に入っていないか（体のはば 0.15m）
      for (const [nm, W] of [['先輩', people.sato], ['自分', people.me]]) {
        const my = -W.z, R0 = 0.15;
        let hit = BLOCKS.find((b) => W.x > b.x0 - R0 && W.x < b.x1 + R0 && my > b.y0 - R0 && my < b.y1 + R0) ? 'ベッド・たんす' : '';
        if (!hit) { const q = tub.worldToLocal(new THREE.Vector3(W.x, tub.position.y, W.z)); if (Math.abs(q.x) < CONFIG.carry.L / 2 + 0.1 && Math.abs(q.z) < CONFIG.carry.W / 2 + 0.1) hit = '浴槽'; }
        if (hit) bump ||= `${nm}が${hit}の中（${S2.step}）`;
      }
    }
    moveCam(S2, dt);
    r.outline.render(scene, camera);
  }
  const sp = (x, y, z = H_HALL) => screenPos(camera, host, x, y, z);
  return {
    update,
    pick(x, y) { return floorPoint(camera, r.domElement, x, y, H_HALL); },
    finger(p) { finger = p; },
    // お手本の指：画面の上から下へ（自分の方へ引っぱる）
    sheetDemo() { const w = host.clientWidth, h = host.clientHeight; return [{ x: w * 0.5, y: h * 0.42 }, { x: w * 0.5, y: h * 0.78 }]; },
    tubSpotScreen() { return sp(spot.x, spot.y); },
    hoseScreen() { return SETUP_MAP.hose.map((p) => sp(p.x, p.y)); },
    ready() { return !!people && camInit; },
    settled() { return camOk; }, // カメラが止まった（ホースの道は、向き終わってからなぞる）
    get people() { return people; }, // 確かめ用
    peopleCheck() { if (!people) return null; const a = people.sato.P.check(), b = people.me.P.check(); const r = { err: Math.max(a.err, b.err), nan: a.nan || b.nan, walk: [a.walk, b.walk], bump }; bump = ''; return r; }, // チェック用
    dispose() { dead = true; if (people) { people.sato.P.dispose(); people.me.P.dispose(); } disposeScene(scene); r.clear(); },
  };
}
