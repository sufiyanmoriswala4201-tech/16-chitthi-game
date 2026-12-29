/* Neon Bay screen. Uses socket, uid, currentCode, S, $, esc, pname, toast, selectGame + CityMap */
const CityUI = (() => {
  const ROLES = { police: ['👮 Police', 0x1a3a8a], citizen: ['🧑 Citizen', 0x3f8f5a], tycoon: ['🤑 Tycoon', 0x6a1b9a], business: ['💼 Business', 0x333b44], doctor: ['🩺 Doctor', 0xf2f4f7], icecream: ['🍦 Ice cream', 0xff8fb1], hotel: ['🏨 Hotel owner', 0x8b1e2d], taxi: ['🚕 Taxi', 0xd8a400], mechanic: ['🔧 Mechanic', 0x2f5d8c], chef: ['👨‍🍳 Chef', 0xffffff], athlete: ['🏃 Athlete', 0xe8572a], reporter: ['🎤 Reporter', 0x8d6e63] };
  const css = document.createElement('style');
  css.textContent = 'body.cy #voiceFab{top:8px;bottom:auto;right:232px;width:44px;height:44px;font-size:18px}body.cy #voicePanel{left:auto;width:300px;bottom:10px;top:10px;right:64px;max-height:none}#cyView{position:fixed;inset:0;z-index:90;background:#000;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;color:#fff;font-family:sans-serif;overflow:hidden}#cyView canvas{display:block}#cyHud{position:absolute;top:8px;left:10px;font:800 14px sans-serif;text-shadow:0 1px 3px #000;pointer-events:none;max-width:55%}#cyMap{position:absolute;top:8px;right:8px;width:120px;height:120px;border-radius:50%;border:2px solid #fff;background:#2c4a2c}#cyMenu{position:absolute;right:136px;top:8px;display:flex;gap:6px}#cyMenu button,#cyRoles button{border:1px solid #fff8;border-radius:9px;background:#0008;color:#fff;padding:7px 9px}#cyStick{position:absolute;width:120px;height:120px;margin:-60px;border-radius:50%;background:#ffffff33;border:2px solid #fff6;pointer-events:none;left:90px;top:75%}#cyKnob{position:absolute;left:33px;top:33px;width:50px;height:50px;border-radius:50%;background:#fffa}#cyBtns button{position:absolute;width:56px;height:56px;border-radius:50%;border:2px solid #fffa;background:#0006;color:#fff;font-size:23px;touch-action:none}#cyBtns button:active{background:#fff6}#cyNews{position:absolute;top:60px;left:25%;right:25%;text-align:center;font-size:13px;pointer-events:none;text-shadow:0 1px 3px #000}#cyRot{position:absolute;inset:0;background:#000e;display:none;flex-direction:column;align-items:center;justify-content:center;font:800 22px sans-serif;text-align:center;z-index:5}@media (orientation:portrait){#cyRot{display:flex}}#cyRot button{margin-top:18px;padding:13px 22px;border-radius:12px;border:0;background:#ffd54f;font-weight:800}#cyLoad{position:absolute;bottom:8px;width:100%;text-align:center;font-size:12px;pointer-events:none}#cyRoles{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:8px 0}#cyRoles button.on{background:var(--gold);color:var(--btnfg)}#cyRoles p{width:100%;text-align:center;font-size:12px;color:var(--mut)}';
  document.head.appendChild(css);
  const view = document.createElement('div');
  view.id = 'cyView'; view.className = 'hide';
  const btn = (b, icon, r, bt) => '<button data-b="' + b + '" style="right:' + r + 'px;bottom:' + bt + 'px">' + icon + '</button>';
  view.innerHTML = '<div id="cyHud"></div><canvas id="cyMap" width="240" height="240"></canvas><div id="cyMenu"><button data-a="leave">🚪</button><button data-a="end">🏠</button></div><div id="cyNews"></div><div id="cyStick"><div id="cyKnob"></div></div><div id="cyBtns">' +
    btn('jump', '⤴️', 20, 30) + btn('fist', '👊', 90, 20) + btn('gun', '🔫', 85, 88) + btn('run', '🏃', 18, 102) + btn('car', '🚗', 156, 28) + btn('act', '✋', 150, 96) + btn('horn', '📯', 16, 172) + btn('up', '⬆️', 222, 90) + btn('down', '⬇️', 222, 24) + btn('drift', '💨', 222, 156) +
    '</div><div id="cyBar" style="position:absolute;left:35%;width:30%;bottom:40%;height:10px;border:2px solid #fff;display:none"><i style="display:block;height:100%;background:#ffd54f"></i></div><div id="cyResult" style="position:absolute;inset:20% 25%;display:none;background:#000d;border:2px solid #ffd54f;border-radius:14px;text-align:center;padding:14px;font-weight:800;line-height:2"></div><div id="cyLoad"></div><div id="cyRot">📱↻<br>Rotate your phone to play<button data-a="full">Full screen</button></div>';
  document.body.appendChild(view);
  const first = document.querySelector('.game-btn'), pick = first.cloneNode(false);
  pick.dataset.game = 'city'; pick.classList.remove('selected');
  pick.innerHTML = '🌆<br><b>Neon Bay</b><br><small>1–10 players</small>';
  pick.onclick = () => selectGame('city');
  first.parentNode.appendChild(pick);
  const roleBox = document.createElement('div');
  roleBox.id = 'cyRoles'; roleBox.className = 'hide';
  $('go').parentNode.parentNode.insertBefore(roleBox, $('go').parentNode);
  const send = (ev, x) => socket.emit(ev, { uid, code: currentCode, ...x });
  roleBox.onclick = e => { if (e.target.dataset.r) send('cityRole', { role: e.target.dataset.r }); };

  let T, scene, cam, gl, sun, hemi, running = false, left = false, data = null, me = null, yaw = 0, pitch = 0.25, speed = 0, vx = 0, vz = 0, joy = [0, 0], keys = {}, jail = 0, sent = 0, swing = 0, alt = 0, jumpY = 0, jumpV = 0, lift = 0, run = false, ac, eng, vol, rig = null, looked = 0;
  let people = {}, cars = [], blocks = [], marker, lamps, arrow, drift = false, trees = [], palms = [], posts = [], dashes = [], facades = [], paintMap, crates = [];
  const M = () => window.CityMap;
  function audio() {
    if (ac) return ac.resume();
    ac = new (window.AudioContext || window.webkitAudioContext)();
    eng = ac.createOscillator(); eng.type = 'sawtooth'; vol = ac.createGain(); vol.gain.value = 0;
    eng.connect(vol).connect(ac.destination); eng.start();
  }
  function honk(siren, loud) {
    if (!ac || loud <= 0) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = 'square'; g.gain.value = 0.12 * loud; o.frequency.setValueAtTime(siren ? 600 : 330, t);
    if (siren) for (let i = 1; i < 6; i++) o.frequency.linearRampToValueAtTime(i % 2 ? 1100 : 600, t + i * 0.3);
    o.connect(g).connect(ac.destination); o.start(); o.stop(t + (siren ? 1.6 : 0.4));
  }
  const cache = {}, geos = {};
  const mat = c => cache[c] || (cache[c] = new T.MeshLambertMaterial({ color: c }));
  function mesh(geo, c, x, y, z, parent) {
    const m = new T.Mesh(geo, typeof c === 'object' ? c : mat(c));
    m.position.set(x, y, z); (parent || scene).add(m); return m;
  }
  const box = (w, h, d, c, x, y, z, p) => mesh(geos[w + ',' + h + ',' + d] || (geos[w + ',' + h + ',' + d] = new T.BoxGeometry(w, h, d)), c, x, y, z, p);
  const cyl = (a, b, h, c, x, y, z, p, n) => mesh(new T.CylinderGeometry(a, b, h, n || 12), c, x, y, z, p);
  function canvasMat(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping;
    return new T.MeshLambertMaterial({ map: t });
  }
  const facade = (wall, glass, rows) => canvasMat(128, 128, x => {
    x.fillStyle = wall; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 4; i++) for (let j = 0; j < rows; j++) {
      x.fillStyle = '#ddd'; x.fillRect(i * 32 + 5, j * (128 / rows) + 6, 22, 128 / rows - 12);
      x.fillStyle = (i * 7 + j * 5) % 9 ? glass : '#ffe9a8'; x.fillRect(i * 32 + 7, j * (128 / rows) + 8, 18, 128 / rows - 16);
    }
  });
  const sign = text => new T.MeshBasicMaterial({ map: CityFX.tex(256, 64, x => { x.fillStyle = '#10061f'; x.fillRect(0, 0, 256, 64); x.shadowColor = x.fillStyle = ['#ff3df0', '#3df2ff', '#ffd54f', '#6bff6b'][text.length % 4]; x.shadowBlur = 12; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.fillText(text, 128, 44); x.fillText(text, 128, 44); }) });
  const NAMES = { hospital: '🏥 HOSPITAL', ammo: 'AMMO SHOP', bank: 'BAY BANK', police: 'POLICE', cafe: 'CAFE', hotel: 'HOTEL', garage: 'GARAGE', mall: 'MALL', shop: 'SHOP', tower: 'OFFICES', apartment: 'FLATS', house: 'HOME' };
  function building(b, faces) {
    const g = new T.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = b.ry; scene.add(g);
    const wall = new T.Color().setHSL(b.hue, b.type === 'tower' ? 0.2 : 0.4, 0.62).getHex(), GH = 4;
    const plaster = new T.MeshLambertMaterial({ color: wall, map: paintMap });
    M().walls(b).forEach(([u, v, hu, hv]) => box(hu * 2, GH, hv * 2, plaster, u, GH / 2, v, g));
    box(b.w, 0.12, b.d, 0x8d8478, 0, 0.1, 0, g);
    [-1, 1].forEach(k => box(0.25, 3.1, 0.8, 0x4e342e, k * M().DOOR, 1.55, b.d / 2, g));
    const leaf = box(M().DOOR * 0.9, 3, 0.1, 0x6d4c41, -M().DOOR, 1.5, b.d / 2 + 1.1, g); leaf.rotation.y = Math.PI / 2;
    box(1.6, 1.4, 0.1, 0x9fd3ee, -b.w / 3, 2, b.d / 2 + 0.31, g); box(1.6, 1.4, 0.1, 0x9fd3ee, b.w / 3, 2, b.d / 2 + 0.31, g);
    box(Math.min(b.w - 1, 6), 0.8, 0.2, sign(NAMES[b.type]), 0, 3.55, b.d / 2 + 0.45, g);
    box(M().DOOR * 2.4, 0.15, 1.4, 0xc0392b, 0, 3.05, b.d / 2 + 0.8, g);
    box(b.w * 0.45, 1.1, 1, 0x5d4037, 0, 0.6, -b.d / 2 + 2, g);
    [-1, 1].forEach(k => box(1, 2.2, b.d * 0.4, 0x8d6e63, k * (b.w / 2 - 0.9), 1.1, -b.d * 0.15, g));
    const top = new T.Group(); g.add(top);
    box(b.w, 0.2, b.d, 0xeeeeee, 0, GH, 0, top);
    if (b.type === 'house') {
      const roof = cyl(0.05, 1, 3, 0x9c4a32, 0, GH + 1.6, 0, top, 4); roof.rotation.y = Math.PI / 4; roof.scale.set(b.w * 0.74, 1, b.d * 0.74);
      box(0.8, 2, 0.8, 0x6d4c41, b.w / 4, GH + 2.5, 0, top);
    } else {
      const h = b.h - GH, m = faces[b.type === 'tower' ? 3 : Math.floor(b.hue * 3)];
      const geo = new T.BoxGeometry(b.w - 0.1, h, b.d - 0.1), uv = geo.attributes.uv;
      if (uv.count) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * h / 12);
      mesh(geo, m, 0, GH + h / 2, 0, top);
      box(b.w + 0.4, 0.5, b.d + 0.4, 0x777777, 0, b.h, 0, top);
      if (b.type === 'tower') cyl(0.1, 0.25, 6, 0x999999, 0, b.h + 3, 0, top); else cyl(1.2, 1.2, 1.8, 0x8d6e63, b.w / 4, b.h + 1.1, -b.d / 4, top);
    }
    blocks.push({ b, g, top });
  }
  function ribbon(r, half, y, color, map) {
    const R = M().roads[r], uv = [], pos = [], n = R.pts.length, segs = R.loop ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = M().at(r, i), c = M().at(r, (i + 1) % n);
      const q = [[a, 1], [a, -1], [c, 1], [c, 1], [a, -1], [c, -1]];
      q.forEach(([p, k]) => { const x = p.x + p.nx * half * k, z = p.z + p.nz * half * k; pos.push(x, y, z); uv.push(x / 12, z / 12); });
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    mesh(geo, map ? new T.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.55, metalness: 0.25, side: T.DoubleSide }) : new T.MeshLambertMaterial({ color, side: T.DoubleSide }), 0, 0, 0);
  }
  const tree = (x, z, palm) => (palm ? palms : trees).push([x, z]);
  function plant() {
    const F = CityFX, lam = c => new T.MeshLambertMaterial({ color: c });
    F.instances(new T.CylinderGeometry(0.18, 0.32, 3, 8), lam(0x7b5533), trees.map(([x, z]) => [x, 1.5, z]));
    F.instances(new T.IcosahedronGeometry(2, 1), lam(0x2f7d38), trees.map(([x, z]) => [x, 4.2, z]));
    F.instances(new T.CylinderGeometry(0.16, 0.3, 6, 8), lam(0x8a6a45), palms.map(([x, z]) => [x, 3, z]));
    F.instances(new T.ConeGeometry(2.6, 1.1, 7), lam(0x2e8b45), palms.map(([x, z]) => [x, 6.3, z]));
    F.instances(new T.CylinderGeometry(0.1, 0.14, 5, 6), lam(0x444444), posts.map(([x, z]) => [x, 2.5, z]));
    lamps.push(F.instances(new T.SphereGeometry(0.4, 8, 8), new T.MeshBasicMaterial({ color: 0x777766 }), posts.map(([x, z]) => [x, 5.2, z])));
    F.instances(new T.BoxGeometry(0.25, 0.02, 2.4), lam(0xffd54f), dashes);
  }
  function build() {
    scene = new T.Scene(); scene.background = new T.Color(0x87ceeb); scene.fog = new T.Fog(0x87ceeb, 70, 230);
    cam = new T.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 600);
    gl = new T.WebGLRenderer({ antialias: true }); gl.setPixelRatio(Math.min(devicePixelRatio, 1.5)); gl.setSize(innerWidth, innerHeight);
    if (T.sRGBEncoding) gl.outputEncoding = T.sRGBEncoding;
    view.prepend(gl.domElement);
    CityFX.init(T, scene); paintMap = CityFX.paint(); trees = []; palms = []; posts = []; dashes = []; facades = [];
    hemi = new T.HemisphereLight(0xffffff, 0x556644, 0.75); scene.add(hemi);
    sun = new T.DirectionalLight(0xfff0d0, 0.8); sun.position.set(60, 100, 40); scene.add(sun);
    box(540, 0.2, 540, 0x5f8f4e, -10, -0.15, 0);
    box(20, 0.1, 540, 0xe8cf8e, 250, -0.02, 0); box(160, 0.1, 540, 0x1c78b5, 340, 0, 0);
    const road = CityFX.asphalt();
    M().roads.forEach((R, r) => {
      ribbon(r, M().ROAD + 3.5, 0.03 + r * 0.001, 0xb5b0a8); ribbon(r, M().ROAD, 0.07 + r * 0.001, 0x33363b, road);
      
      for (let i = 1; i < R.pts.length - 1; i += 2) { const p = M().at(r, i); dashes.push([p.x, 0.1, p.z, Math.atan2(p.dx, p.dz)]); }
      for (let i = 4; i < R.pts.length; i += 9) {
        const p = M().at(r, i), k = i % 2 ? 1 : -1, x = p.x + p.nx * k * 10, z = p.z + p.nz * k * 10;
        if (M().inside(x, z) || M().roadDist(x, z) < 8) continue;
        if (i % 3) tree(x, z, x > 150); else posts.push([x, z]);
      }
    });
    const faces = [facade('#c96f4f', '#2f4a66', 4), facade('#d9c7a7', '#335c67', 4), facade('#8d9db6', '#22324a', 4), facade('#31475e', '#6fb6d6', 5)];
    faces.forEach(m => {
      const lit = CityFX.tex(128, 128, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i * 5 + j * 3) % 4 === 0) { x.fillStyle = (i + j) % 3 ? '#ffd98a' : '#9fd8ff'; x.fillRect(i * 32 + 7, j * 32 + 8, 18, 16); } });
      m.emissive = new T.Color(0xffffff); m.emissiveMap = lit; facades.push(m);
    });
    M().buildings.forEach(b => building(b, faces));
    cyl(9, 9, 0.6, 0xbdbdbd, 40, 0.3, 45, null, 24); cyl(8, 8, 0.7, 0x40a4df, 40, 0.3, 45, null, 24); cyl(0.6, 1.2, 4, 0xdddddd, 40, 2, 45);
    for (let i = 0; i < 10; i++) tree(40 + Math.sin(i * 0.63) * 20, 45 + Math.cos(i * 0.63) * 20);
    for (let z = -230; z < 240; z += 24) tree(246, z, true);
    box(3, 3, 3, 0xff7043, 320, 1, -60);
    plant(); CityFX.bazaar(M());
    arrow = mesh(new T.ConeGeometry(0.28, 0.9, 8), new T.MeshBasicMaterial({ color: 0x00ff99 }), 0, 3, 0); arrow.geometry.rotateX(Math.PI / 2);
    marker = cyl(2, 2, 30, new T.MeshBasicMaterial({ color: 0x00ff99, transparent: true, opacity: 0.3, side: T.DoubleSide }), 0, 15, 0);
  }
  /* real rigged human (three.js sample model). */
  function loadModel(done) {
    const loader = new T.GLTFLoader(), urls = ['https://cdn.jsdelivr.net/gh/mrdoob/three.js@r128/examples/models/gltf/Soldier.glb', 'https://threejs.org/examples/models/gltf/Soldier.glb'];
    const next = i => loader.load(urls[i], g => { rig = g; done(); }, undefined, () => urls[i + 1] ? next(i + 1) : ($('cyLoad').textContent = 'Could not load the human model. Check the internet and reopen.'));
    next(0);
  }
  function human(role) {
    const g = new T.Group(), m = T.SkeletonUtils.clone(rig.scene);
    m.rotation.y = Math.PI; g.add(m); scene.add(g);
    const tint = new T.Color(ROLES[role][1]).lerp(new T.Color(0xffffff), 0.45);
    m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.copy(tint); o.frustumCulled = false; } });
    if (role === 'police') cyl(0.17, 0.19, 0.12, 0x0d1f4d, 0, 1.84, 0, g);
    if (role === 'chef') cyl(0.17, 0.15, 0.3, 0xffffff, 0, 1.95, 0, g);
    if (role === 'icecream' || role === 'taxi') cyl(0.18, 0.18, 0.08, ROLES[role][1], 0, 1.84, 0, g);
    const mixer = new T.AnimationMixer(m), act = {};
    ['idle', 'walk', 'run'].forEach(n => { const clip = rig.animations.find(a => a.name.toLowerCase() === n); if (clip) { act[n] = mixer.clipAction(clip); act[n].play(); act[n].setEffectiveWeight(n === 'idle' ? 1 : 0); } });
    return { g, m, mixer, act, x: 0, z: 0, v: 0, punch: 0 };
  }
  function animate(h, v, dt, punch) {
    h.v += (v - h.v) * Math.min(1, dt * 8);
    const walk = Math.max(0, Math.min(1, h.v / 2)), runW = Math.max(0, Math.min(1, (h.v - 3) / 3));
    const set = (n, w, t) => { if (h.act[n]) { h.act[n].setEffectiveWeight(w); h.act[n].setEffectiveTimeScale(t); } };
    set('idle', 1 - walk, 1); set('walk', walk * (1 - runW), Math.max(0.7, h.v / 2)); set('run', walk * runW, Math.max(0.8, h.v / 7));
    h.mixer.update(dt);
    h.m.position.z = punch ? 0.35 : 0; h.m.rotation.x = punch ? -0.12 : 0;
  }
  function rickshaw() {
    const g = new T.Group(), green = new T.MeshPhongMaterial({ color: 0x1b7f3b, shininess: 90 }), yellow = new T.MeshPhongMaterial({ color: 0xf6c41c, shininess: 90 });
    const body = mesh(new T.SphereGeometry(1, 20, 16), green, 0, 0.95, -0.35, g); body.scale.set(0.95, 0.65, 1.25);
    const roof = mesh(new T.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), yellow, 0, 1.75, -0.35, g); roof.scale.set(0.95, 0.6, 1.3);
    [[-0.8, 0.45], [0.8, 0.45], [-0.8, -1.3], [0.8, -1.3]].forEach(([x, z]) => cyl(0.04, 0.04, 0.9, 0x222222, x, 1.45, z, g));
    cyl(0.22, 0.35, 0.8, yellow, 0, 0.85, 1.15, g); box(1.2, 0.05, 0.05, 0xdddddd, 0, 1.4, 0.95, g);
    g.userData.wheels = [];
    [[0, 1.45], [-0.95, -0.9], [0.95, -0.9]].forEach(([x, z]) => {
      const w = new T.Group(); w.position.set(x, 0.38, z); g.add(w);
      cyl(0.38, 0.38, 0.24, 0x111111, 0, 0, 0, w, 18).rotation.z = Math.PI / 2; box(0.26, 0.4, 0.08, 0xcccccc, 0, 0, 0, w);
      g.userData.wheels.push(w);
    });
    box(0.3, 0.2, 0.1, new T.MeshBasicMaterial({ color: 0xfff7c0 }), 0, 1.05, 1.55, g); [-0.6, 0.6].forEach(x => box(0.22, 0.16, 0.1, new T.MeshBasicMaterial({ color: 0xff2020 }), x, 0.9, -1.55, g));
    CityFX.headlights(g); scene.add(g); return g;
  }
  function vehicle(c, type, auto) {
    if (auto) return rickshaw();
    const g = new T.Group(), col = [0xc62828, 0x1565c0, 0xf9a825, 0x2e7d32, 0xeceff1, 0x212121][c];
    if (type === 'boat') { const hull = cyl(1.4, 0.9, 1, col, 0, 0.4, 0, g, 6); hull.scale.z = 2.1; box(1.8, 0.7, 1.6, 0x88ccee, 0, 1.2, -0.4, g); scene.add(g); return g; }
    if (type === 'heli') {
      const b = mesh(new T.SphereGeometry(1.4, 16, 12), col, 0, 1.6, 0.3, g); b.scale.set(1, 0.9, 1.5);
      box(0.3, 0.3, 4.2, col, 0, 1.8, -3, g); box(0.1, 1.3, 0.5, 0xd32f2f, 0, 2.3, -5, g); [-1, 1].forEach(x => box(0.12, 0.12, 3.4, 0x222222, x, 0.15, 0.3, g));
      g.userData.rotor = box(9, 0.07, 0.3, 0x111111, 0, 3.1, 0.3, g); scene.add(g); return g;
    }
    const side = (pts, width, m, y) => {
      const s = new T.Shape(); pts.forEach(([z, h], i) => i ? s.lineTo(z, h) : s.moveTo(z, h));
      const geo = new T.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 });
      const o = mesh(geo, m, width / 2, y, 0, g); o.rotation.y = -Math.PI / 2;
    };
    const paint = new T.MeshStandardMaterial({ color: col, metalness: 0.55, roughness: 0.28 });
    box(2.1, 0.22, 0.25, new T.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.95, roughness: 0.15 }), 0, 0.6, 2.42, g);
    side([[-2.3, 0], [2.3, 0], [2.3, 0.45], [1.3, 0.7], [-2.2, 0.75], [-2.35, 0.35]], 1.9, paint, 0.45);
    side([[-1.6, 0], [0.9, 0], [0.25, 0.62], [-1.1, 0.65]], 1.7, new T.MeshPhongMaterial({ color: 0x1b2a3a, shininess: 120 }), 1.22);
    box(1.72, 0.08, 1.35, paint, 0, 1.95, -0.45, g);
    g.userData.wheels = [];
    [[-1.02, 1.45], [1.02, 1.45], [-1.02, -1.45], [1.02, -1.45]].forEach(([x, z]) => {
      const w = new T.Group(); w.position.set(x, 0.46, z); g.add(w);
      cyl(0.46, 0.46, 0.32, 0x111111, 0, 0, 0, w, 16).rotation.z = Math.PI / 2;
      box(0.34, 0.5, 0.1, 0xbbbbbb, 0, 0, 0, w);
      g.userData.wheels.push(w);
    });
    [-0.65, 0.65].forEach(x => { box(0.45, 0.2, 0.1, new T.MeshBasicMaterial({ color: 0xfff7c0 }), x, 0.85, 2.45, g); box(0.45, 0.18, 0.1, new T.MeshBasicMaterial({ color: 0xff2020 }), x, 0.95, -2.45, g); });
    CityFX.headlights(g);
    scene.add(g); return g;
  }
  socket.on('cityTick', d => { data = d; });
  socket.on('cityMove', d => { if (d.u !== uid || !me) return; me.x = d.x; me.z = d.z; if (d.r !== undefined) me.r = d.r; speed = vx = vz = 0; if (d.jail) { jail = Date.now() + d.jail * 1000; toast('🚓 You are in jail'); } });
  socket.on('cityResult', lines => { const r = $('cyResult'); r.innerHTML = lines.map(esc).join('<br>'); r.style.display = 'block'; setTimeout(() => r.style.display = 'none', 9000); });
  socket.on('cityShot', d => { const h = people[d.u]; if (!h) return; const r = h.g.rotation.y, b = box(0.08, 0.08, 30, new T.MeshBasicMaterial({ color: 0x66ffff }), h.x + Math.sin(r) * 16, 1.35, h.z + Math.cos(r) * 16); b.rotation.y = r; setTimeout(() => scene.remove(b), 70); });
  socket.on('cityNews', t => { const e = document.createElement('div'); e.textContent = t; $('cyNews').appendChild(e); setTimeout(() => e.remove(), 4000); });
  socket.on('cityHorn', d => { const p = data && data.p[d.u]; if (p && me) honk(p.role === 'police', 1 - Math.hypot(p.x - me.x, p.z - me.z) / 80); });

  function press(b) {
    audio();
    if (Date.now() < jail) return;
    if (b === 'up') lift = 1; else if (b === 'down') lift = -1;
    else if (b === 'drift') drift = true;
    else if (b === 'run') { run = !run; toast(run ? 'Run on' : 'Run off'); }
    else if (b === 'jump') { if (jumpY === 0) jumpV = 6; }
    else if (b === 'horn') send('cityHorn');
    else if (b === 'car') send('cityCar');
    else if (b === 'act') send('cityAct');
    else { swing = Date.now() + 280; send('cityAttack', { type: b }); }
  }
  /* several fingers at once: left side moves, right side looks, buttons act */
  let move = null, look = null;
  const knob = (x, y) => $('cyKnob').style.transform = 'translate(' + x * 35 + 'px,' + y * 35 + 'px)';
  view.addEventListener('pointerdown', e => {
    const t = e.target.closest('button');
    if (t) { if (t.dataset.b) { e.preventDefault(); press(t.dataset.b); } return; }
    e.preventDefault(); audio();
    if (e.clientX < innerWidth * 0.42 && !move) { move = { id: e.pointerId, x: e.clientX, y: e.clientY }; $('cyStick').style.left = e.clientX + 'px'; $('cyStick').style.top = e.clientY + 'px'; }
    else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', e => {
    if (move && e.pointerId === move.id) {
      const x = (e.clientX - move.x) / 55, y = (e.clientY - move.y) / 55, l = Math.max(1, Math.hypot(x, y));
      joy = [x / l, y / l]; knob(joy[0], joy[1]);
    } else if (look && e.pointerId === look.id) {
      yaw -= (e.clientX - look.x) * 0.006;
      pitch = Math.max(-0.7, Math.min(1.25, pitch + (e.clientY - look.y) * 0.005)); /* swipe up = look up */
      look.x = e.clientX; look.y = e.clientY; looked = Date.now();
    }
  });
  const end = e => {
    if (e.target.dataset && e.target.dataset.b === 'drift') drift = false;
    if (e.target.dataset && /up|down/.test(e.target.dataset.b || '')) lift = 0;
    if (move && e.pointerId === move.id) { move = null; joy = [0, 0]; knob(0, 0); }
    if (look && e.pointerId === look.id) look = null;
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  view.addEventListener('contextmenu', e => e.preventDefault());
  async function landscape() {
    try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); }
    catch (e) { toast('Turn your phone sideways (switch auto-rotate on)'); }
  }
  view.addEventListener('click', e => {
    const a = e.target.dataset.a;
    if (a === 'full') landscape();
    if (a === 'leave') { left = true; hide(); show('screen-lobby'); $('cyBack').classList.remove('hide'); }
    if (a === 'end') send('cityEnd');
  });
  addEventListener('resize', () => { if (!gl) return; cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); gl.setSize(innerWidth, innerHeight); });
  addEventListener('keydown', e => { if (view.className === 'hide') return; keys[e.code] = true; const b = { KeyF: 'fist', KeyG: 'gun', KeyE: 'car', KeyR: 'act', Space: 'jump', KeyH: 'horn' }[e.code]; if (b && !e.repeat) press(b); });
  addEventListener('keyup', e => keys[e.code] = false);

  const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
  let last = 0, culled = 0;
  function frame(t) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    const mine = data && data.p[uid];
    if (!mine || !rig) return;
    if (!me) { me = { x: mine.x, z: mine.z, r: 0 }; yaw = 0; }
    const car = mine.car !== null ? data.k[mine.car] : null, type = car ? car.t : null;
    const stuck = mine.hp <= 0 || Date.now() < jail;
    const fx = stuck ? 0 : joy[0] + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), fy = stuck ? 0 : joy[1] + (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    if (car) {
      const top = mine.role === 'taxi' ? 34 : 28, gas = -fy;
      speed += (gas > 0.1 ? (speed < 0 ? 30 : 13) * gas : gas < -0.1 ? (speed > 0 ? 30 : 8) * gas : -speed * 0.9) * dt;
      speed = Math.max(-8, Math.min(top, speed));
      const grip = type === 'heli' ? 1 : Math.max(-1, Math.min(1, speed / 7));
      const sliding = type === 'car' && (drift || keys.ShiftRight) && Math.abs(speed) > 9;
      me.r -= fx * (sliding ? 2.9 : 1.9) * grip * dt;
      const k = Math.min(1, dt * (sliding ? 1.6 : 10));
      vx += (Math.sin(me.r) * speed - vx) * k; vz += (Math.cos(me.r) * speed - vz) * k;
      if (sliding) CityFX.smoke(me.x - Math.sin(me.r) * 2, me.z - Math.cos(me.r) * 2);
      if (Date.now() - looked > 1500) yaw = turn(yaw, me.r, dt * 2.5);
    } else {
      const l = Math.min(1, Math.hypot(fx, fy)), top = run || keys.ShiftLeft || l > 0.95 ? (mine.role === 'athlete' ? 9.5 : 7.5) : 2.6 * Math.max(0.5, l);
      const a = yaw + Math.atan2(-fx, -fy), want = l > 0.12 ? (mine.bag ? Math.min(top, 5) : mine.down ? 0 : top) : 0, k = Math.min(1, dt * 9);
      vx += (Math.sin(a) * want - vx) * k; vz += (Math.cos(a) * want - vz) * k;
      speed = Math.hypot(vx, vz);
      if (l > 0.12) me.r = turn(me.r, a, dt * 10);
    }
    jumpV -= 18 * dt; jumpY = Math.max(0, jumpY + jumpV * dt); if (jumpY === 0) jumpV = 0;
    const climb = lift + (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0);
    if (type !== 'heli') alt = 0; else alt = Math.max(M().inside(me.x, me.z) ? 62 : 0, Math.min(75, alt + climb * dt * 16));
    let nx = me.x + vx * dt, nz = me.z + vz * dt;
    if (type === 'heli' && alt < 0.5) { nx = me.x; nz = me.z; }
    if (type === 'boat') { if (nx < 260 || nx > M().SEA) { nx = me.x; speed *= 0.3; } }
    else if (type !== 'heli') nx = Math.min(M().LAND, nx);
    nx = Math.max(-M().LAND, Math.min(M().SEA, nx)); nz = Math.max(-258, Math.min(258, nz));
    if (type !== 'boat' && (type !== 'heli' || alt < 62)) {
      const c = M().collide(nx, nz, type === 'car' ? 1.7 : type === 'heli' ? 2 : 0.45);
      nx = c.x; nz = c.z; if (c.hit && car) speed *= Math.max(0, 1 - dt * 6);
    }
    if (type === 'car') data.k.forEach(o => { if (o.id === car.id || o.t !== 'car') return; const d = Math.hypot(nx - o.x, nz - o.z); if (d > 0.01 && d < 3) { nx += (nx - o.x) / d * (3 - d); nz += (nz - o.z) / d * (3 - d); speed *= 0.9; } });
    me.x = nx; me.z = nz;
    if (vol) { vol.gain.value = car ? 0.03 : 0; eng.frequency.value = (type === 'heli' ? 45 : 55) + Math.abs(speed) * 6; }
    if (t - sent > 90) {
      sent = t;
      send('cityInput', { x: me.x, z: me.z, y: alt, r: me.r, a: swing > Date.now() ? 1 : 0 });
      if (type === 'car' && Math.abs(speed) > 9) send('cityAttack', { type: 'car' });
    }
    const list = Object.entries(data.p).concat(data.n.map(n => ['n' + n.id, { ...n, role: n.cop ? 'police' : ['citizen', 'business', 'athlete', 'reporter', 'chef', 'doctor'][n.id % 6], car: null }]));
    list.forEach(([id, p]) => {
      const h = people[id] || (people[id] = Object.assign(human(p.role), { x: p.x, z: p.z }));
      const self = id === uid, px = h.x, pz = h.z, k = self ? 1 : 1 - Math.exp(-dt * 9);
      h.x += ((self ? me.x : p.x) - h.x) * k; h.z += ((self ? me.z : p.z) - h.z) * k;
      h.g.visible = p.car === null && Math.hypot(h.x - me.x, h.z - me.z) < 90;
      if (!h.g.visible) return;
      const down = p.hp <= 0, moved = Math.hypot(h.x - px, h.z - pz);
      h.g.position.set(h.x, down ? 0.25 : self ? jumpY : 0, h.z);
      h.g.rotation.x = down ? -Math.PI / 2 : 0;
      if (p.bag && !h.bag) h.bag = box(0.55, 0.6, 0.35, 0x6b4f1d, 0, 1.25, -0.28, h.g);
      if (h.bag) h.bag.visible = !!p.bag;
      h.g.rotation.y = self ? me.r : id[0] !== 'n' ? turn(h.g.rotation.y, p.r, dt * 12) : moved > 0.005 ? turn(h.g.rotation.y, Math.atan2(h.x - px, h.z - pz), dt * 8) : h.g.rotation.y;
      animate(h, down ? 0 : self ? speed : Math.min(8, moved / Math.max(dt, 0.001)), dt, self ? swing > Date.now() : p.a === 1);
    });
    Object.keys(people).forEach(id => { if (id[0] !== 'n' && !data.p[id]) { scene.remove(people[id].g); delete people[id]; } });
    data.k.forEach((c, i) => {
      let g = cars[i];
      if (!g) { g = cars[i] = vehicle(c.c, c.t, c.auto); g.position.set(c.x, 0, c.z); g.rotation.y = c.r; }
      const own = c.driver === uid, k = own ? 1 : 1 - Math.exp(-dt * 9), before = g.position.x + g.position.z;
      g.position.x += ((own ? me.x : c.x) - g.position.x) * k;
      g.position.z += ((own ? me.z : c.z) - g.position.z) * k;
      g.position.y = c.t === 'heli' ? (own ? alt : c.y || 0) : 0;
      g.rotation.y = own ? me.r : turn(g.rotation.y, c.r, dt * 8);
      if (g.userData.wheels) g.userData.wheels.forEach(w => w.rotation.x += own ? speed * dt * 2 : (g.position.x + g.position.z - before) * 2);
      if (g.userData.rotor && c.driver) g.userData.rotor.rotation.y += dt * 25;
    });
    const here = M().inside(me.x, me.z);
    if (t - culled > 300) { culled = t; blocks.forEach(o => o.g.visible = Math.hypot(o.b.x - me.x, o.b.z - me.z) < 200); }
    blocks.forEach(o => o.top.visible = o.b !== here || alt > 30);
    marker.position.set(mine.job.x, 15, mine.job.z);
    const dist = car ? 11 : here ? 3.6 : 5.5, ty = alt + (car ? 2 : 1.6) + jumpY;
    const dx = Math.sin(yaw) * Math.cos(pitch), dy = -Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
    let d = dist;
    while (d > 1.5 && !here && alt < 20 && M().inside(me.x - dx * d, me.z - dz * d)) d -= 0.4;
    cam.position.set(me.x - dx * d, Math.max(0.5, ty - dy * d), me.z - dz * d);
    cam.lookAt(cam.position.x + dx * 10, cam.position.y + dy * 10, cam.position.z + dz * 10);
    const day = 0.4 + 0.4 * Math.cos((data.t + 2600) / 1500);
    scene.background.setHSL(0.57, 0.55, 0.1 + day * 0.6); scene.fog.color.copy(scene.background); sun.intensity = 0.15 + day * 0.75; hemi.intensity = 0.3 + day * 0.5;
    lamps.forEach(l => l && l.material.color.setHex(day < 0.45 ? 0xfff2a8 : 0x777766));
    const night = Math.max(0, Math.min(1, (0.55 - day) * 3));
    facades.forEach(m => m.emissiveIntensity = night);
    cars.forEach(g => { if (g && g.userData.beam) g.userData.beam.visible = CityFX.q.high && night > 0.4; });
    const fov = 68 + Math.min(16, Math.max(0, Math.abs(speed) - 14));
    if (Math.abs(cam.fov - fov) > 0.3) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
    const aim = Math.atan2(mine.job.x - me.x, mine.job.z - me.z), far = Math.round(Math.hypot(mine.job.x - me.x, mine.job.z - me.z));
    arrow.position.set(me.x + Math.sin(aim) * 1.3, alt + (car ? 3.6 : 2.6), me.z + Math.cos(aim) * 1.3); arrow.rotation.y = aim; arrow.visible = far > 6;
    const loot = (data.drops || []).concat(data.event ? [data.event] : []);
    loot.forEach((d, i) => { const c = crates[i] || (crates[i] = box(1, 1, 1, new T.MeshBasicMaterial({ color: 0xffc107 }), 0, 0.6, 0)); c.visible = true; c.position.set(d.x, 0.6, d.z); c.rotation.y += dt * 2; });
    crates.slice(loot.length).forEach(c => c.visible = false);
    $('cyBar').style.display = mine.drill ? 'block' : 'none';
    if (mine.drill) $('cyBar').firstChild.style.width = Math.min(100, mine.drill.done / 1.2) + '%';
    CityFX.frame(dt, gl, cam, me, night, data.rain);
    view.querySelectorAll('[data-b="up"],[data-b="down"]').forEach(b => b.style.visibility = type === 'heli' ? '' : 'hidden');
    $('cyHud').innerHTML = '❤️ ' + Math.max(0, mine.hp) + ' · 💵 $' + mine.cash + ' · 🔫 ' + mine.ammo + '<br>' + '⭐'.repeat(mine.star) + ' ' + ROLES[mine.role][0] + '<br><small>' + mine.text + ' · ' + far + ' m</small>' +
      '<br><small>⏱ ' + Math.floor(data.match.left / 60) + ':' + String(data.match.left % 60).padStart(2, '0') + ' · 💰 Gang $' + data.match.gang + ' · 🚓 $' + data.match.police + '</small>' + (mine.bag ? '<br>👜 Carrying $' + mine.bag : '') +
      (here ? '<br><small>Inside ' + NAMES[here.type] + ' · press ✋</small>' : '') + (mine.hp <= 0 ? '<br>Knocked out…' : '');
    minimap(mine);
  }
  function minimap(mine) {
    const m = $('cyMap').getContext('2d'), k = 1.3, X = x => 120 + (x - me.x) * k, Z = z => 120 + (z - me.z) * k;
    m.clearRect(0, 0, 240, 240);
    m.strokeStyle = '#999'; m.lineWidth = M().ROAD * 2 * k;
    M().roads.forEach(R => { m.beginPath(); R.pts.forEach((p, i) => i ? m.lineTo(X(p[0]), Z(p[1])) : m.moveTo(X(p[0]), Z(p[1]))); if (R.loop) m.closePath(); m.stroke(); });
    const dot = (x, z, c, r) => { m.fillStyle = c; m.beginPath(); m.arc(x, z, r, 0, 7); m.fill(); };
    M().buildings.forEach(b => dot(X(b.x), Z(b.z), b.type === 'hospital' ? '#f44' : b.type === 'police' ? '#48f' : '#cbb', 5));
    Object.entries(data.p).forEach(([id, p]) => id !== uid && dot(X(p.x), Z(p.z), p.role === 'police' ? '#48f' : '#f80', 6));
    const jx = X(mine.job.x) - 120, jz = Z(mine.job.z) - 120, l = Math.max(1, Math.hypot(jx, jz) / 108);
    dot(120 + jx / l, 120 + jz / l, '#0f9', 8);
    m.strokeStyle = '#fff'; m.lineWidth = 4; m.beginPath(); m.moveTo(120, 120); m.lineTo(120 + Math.sin(me.r) * 18, 120 + Math.cos(me.r) * 18); m.stroke(); dot(120, 120, '#fff', 6);
  }
  const back = document.createElement('button');
  back.id = 'cyBack'; back.className = 'big hide'; back.textContent = '🌆 Return to the city';
  back.onclick = () => { left = false; back.classList.add('hide'); render(); };
  $('screen-lobby').appendChild(back);

  function hide() { document.body.classList.remove('cy'); view.className = 'hide'; if (vol) vol.gain.value = 0; running = false; keys = {}; joy = [0, 0]; move = look = null; lift = 0; }
  function reset() {
    if (view.className !== 'hide' && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    hide(); left = false; data = me = null; back.classList.add('hide');
    Object.values(people).forEach(h => scene.remove(h.g)); cars.forEach(c => scene.remove(c)); people = {}; cars = [];
  }
  const script = (src, have) => have() ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(); }; document.head.appendChild(s);
  });
  let loading = null;
  function load() {
    const three = 'https://cdn.jsdelivr.net/npm/three@0.128.0/';
    $('cyLoad').textContent = 'Loading the city…';
    return script(three + 'build/three.min.js', () => window.THREE)
      .then(() => script(three + 'examples/js/loaders/GLTFLoader.js', () => window.THREE.GLTFLoader))
      .then(() => script(three + 'examples/js/utils/SkeletonUtils.js', () => window.THREE.SkeletonUtils))
      .then(() => script('/citymap.js', () => window.CityMap))
      .then(() => script('/city-fx.js', () => typeof CityFX !== 'undefined'))
      .then(() => new Promise(ok => { T = window.THREE; lamps = []; build(); loadModel(ok); }))
      .then(() => { $('cyLoad').textContent = ''; CityFX.loadBloom(script, gl, cam).catch(() => {}); });
  }
  function render() {
    if (left) return show('screen-lobby');
    ['chitthiView', 'nomercyView', 'log', 'tbar'].forEach(id => $(id).classList.add('hide'));
    $('over').classList.add('hide');
    const opening = view.className === 'hide';
    view.className = ''; document.body.classList.add('cy');
    view.querySelector('[data-a="end"]').classList.toggle('hide', S.host !== uid);
    if (opening) landscape();
    if (!loading) loading = load().catch(() => { loading = null; toast('Could not load the 3D engine'); });
    if (!running) { running = true; requestAnimationFrame(frame); }
  }
  function lobby(on) {
    roleBox.classList.toggle('hide', !on);
    if (!on) return;
    const chosen = S.cityRoles || {};
    roleBox.innerHTML = '<p>Choose your character</p>' + Object.entries(ROLES).map(([k, v]) => '<button type="button" data-r="' + k + '" class="' + ((chosen[uid] || 'citizen') === k ? 'on' : '') + '">' + v[0] + '</button>').join('') +
      '<p>' + S.order.filter(u => !S.players[u].isBot).map(u => esc(pname(u)) + ': ' + ROLES[chosen[u] || 'citizen'][0]).join(' · ') + '</p>';
  }
  return { render, reset, lobby };
})();
