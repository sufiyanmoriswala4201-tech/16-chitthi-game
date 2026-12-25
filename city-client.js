/* Neon Bay screen (three.js). Uses socket, uid, currentCode, S, $, esc, pname, toast, selectGame */
const CityUI = (() => {
  const ROLES = { police: ['👮 Police', 0x1a3a8a], citizen: ['🧑 Citizen', 0x3f8f5a], tycoon: ['🤑 Tycoon', 0x6a1b9a], business: ['💼 Business', 0x333b44], doctor: ['🩺 Doctor', 0xf2f4f7], icecream: ['🍦 Ice cream', 0xff8fb1], hotel: ['🏨 Hotel owner', 0x8b1e2d], taxi: ['🚕 Taxi', 0xd8a400], mechanic: ['🔧 Mechanic', 0x2f5d8c], chef: ['👨‍🍳 Chef', 0xffffff], athlete: ['🏃 Athlete', 0xe8572a], reporter: ['🎤 Reporter', 0x8d6e63] };
  const css = document.createElement('style');
  css.textContent = '#cyView{position:fixed;inset:0;z-index:90;background:#000;touch-action:none;user-select:none;color:#fff;font-family:sans-serif}#cyView canvas{display:block}#cyHud{position:absolute;top:8px;left:8px;font:800 14px sans-serif;text-shadow:0 1px 3px #000}#cyMap{position:absolute;top:8px;right:8px;width:110px;height:110px;border-radius:50%;border:2px solid #fff;background:#223}#cyStick{position:absolute;left:20px;bottom:26px;width:120px;height:120px;border-radius:50%;background:#ffffff33}#cyKnob{position:absolute;left:35px;top:35px;width:50px;height:50px;border-radius:50%;background:#fff9}#cyBtns{position:absolute;right:10px;bottom:90px;display:grid;grid-template-columns:1fr 1fr;gap:10px}#cyBtns button{width:62px;height:62px;border-radius:50%;border:2px solid #fff;background:#0007;color:#fff;font-size:24px}#cyNews{position:absolute;top:128px;left:8px;right:8px;text-align:center;font-size:13px;pointer-events:none;text-shadow:0 1px 3px #000}#cyMenu{position:absolute;left:8px;top:92px;display:flex;gap:6px}#cyMenu button,#cyRoles button{border:1px solid #fff8;border-radius:9px;background:#0008;color:#fff;padding:7px 9px}#cyRoles{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:8px 0}#cyRoles button.on{background:var(--gold);color:var(--btnfg)}#cyRoles p{width:100%;text-align:center;font-size:12px;color:var(--mut)}';
  document.head.appendChild(css);
  const view = document.createElement('div');
  view.id = 'cyView'; view.className = 'hide';
  view.innerHTML = '<div id="cyHud"></div><canvas id="cyMap" width="220" height="220"></canvas><div id="cyMenu"><button data-a="leave">🚪 Leave</button><button data-a="end">🏠 End</button></div><div id="cyNews"></div><div id="cyStick"><div id="cyKnob"></div></div><div id="cyBtns"><button data-b="fist">👊</button><button data-b="gun">🔫</button><button data-b="car">🚗</button><button data-b="act">✋</button><button data-b="horn">📯</button><button data-b="up">⬆️</button><button data-b="down">⬇️</button></div>';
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

  let T, scene, cam, gl, sun, running = false, left = false, data = null, me = null, yaw = 0, speed = 0, joy = [0, 0], keys = {}, jail = 0, sent = 0, swing = 0, people = {}, cars = [], marker, alt = 0, lift = 0, ac, eng, vol;
  const OPEN = { '2,2': [0xffffff, 0xd32f2f], '3,2': [0x6d4c41, 0x222222], '2,3': [0xd7c9a0, 0x2e7d32] };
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
  const mat = c => new T.MeshLambertMaterial({ color: c });
  function box(w, h, d, c, x, y, z, parent) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(c));
    m.position.set(x, y, z); (parent || scene).add(m); return m;
  }
  function ball(r, c, x, y, z, parent) {
    const m = new T.Mesh(new T.SphereGeometry(r, 14, 12), mat(c));
    m.position.set(x, y, z); parent.add(m); return m;
  }
  /* jointed human: hips, knees, shoulders, elbows */
  function human(role, seed) {
    const g = new T.Group(), body = new T.Group(); g.add(body);
    const skin = [0xf1c27d, 0xc68642, 0x8d5524, 0xe0ac69][seed % 4], shirt = ROLES[role][1], pant = role === 'athlete' ? 0x222222 : 0x2b3a55;
    const limb = (x, y, r, len, c1, c2) => {
      const top = new T.Group(), low = new T.Group(); top.position.set(x, y, 0); body.add(top);
      const seg = (p, c) => { const m = new T.Mesh(new T.CylinderGeometry(r, r * 0.8, len, 10), mat(c)); m.position.y = -len / 2; p.add(m); ball(r, c, 0, 0, 0, p); };
      seg(top, c1); low.position.y = -len; top.add(low); seg(low, c2);
      return { top, low };
    };
    const legL = limb(-0.17, 1.0, 0.14, 0.48, pant, pant), legR = limb(0.17, 1.0, 0.14, 0.48, pant, pant);
    const torso = new T.Mesh(new T.CylinderGeometry(0.33, 0.25, 0.72, 14), mat(shirt)); torso.position.y = 1.36; torso.scale.z = 0.65; body.add(torso);
    const armL = limb(-0.42, 1.65, 0.1, 0.36, shirt, skin), armR = limb(0.42, 1.65, 0.1, 0.36, shirt, skin);
    [legL, legR].forEach(l => box(0.2, 0.12, 0.34, 0x111111, 0, -0.5, 0.07, l.low));
    [armL, armR].forEach(a => ball(0.09, skin, 0, -0.4, 0, a.low));
    ball(0.25, skin, 0, 2.0, 0, body);
    const hair = ball(0.265, seed % 3 ? 0x1b1108 : 0x5a3a1a, 0, 2.05, -0.03, body); hair.scale.y = 0.85;
    [-0.085, 0.085].forEach(x => ball(0.033, 0x111111, x, 2.02, 0.23, body));
    box(0.06, 0.09, 0.06, skin, 0, 1.95, 0.25, body);
    box(0.13, 0.025, 0.02, 0x7a3b3b, 0, 1.87, 0.23, body);
    if (role === 'police') { box(0.5, 0.16, 0.5, 0x0d1f4d, 0, 2.27, 0, body); ball(0.06, 0xffd700, -0.14, 1.52, 0.22, body); }
    if (role === 'chef') box(0.36, 0.42, 0.36, 0xffffff, 0, 2.4, 0, body);
    if (role === 'icecream' || role === 'taxi') box(0.46, 0.1, 0.62, shirt, 0, 2.27, 0.08, body);
    if (role === 'business' || role === 'tycoon' || role === 'hotel') box(0.1, 0.46, 0.03, 0xd32f2f, 0, 1.4, 0.22, body);
    if (role === 'doctor') { box(0.22, 0.06, 0.03, 0xd32f2f, 0.13, 1.5, 0.22, body); box(0.06, 0.22, 0.03, 0xd32f2f, 0.13, 1.5, 0.22, body); }
    scene.add(g);
    return { g, body, legL, legR, armL, armR, phase: 0, x: 0, z: 0, seed };
  }
  function animate(h, moved, dt, punch) {
    const v = moved / Math.max(dt, 0.001), k = Math.min(1, v / 9);
    h.phase += moved * 2.2;
    const s = Math.sin(h.phase);
    h.legL.top.rotation.x = s * k; h.legR.top.rotation.x = -s * k;
    h.legL.low.rotation.x = Math.max(0, -Math.cos(h.phase)) * 1.3 * k; h.legR.low.rotation.x = Math.max(0, Math.cos(h.phase)) * 1.3 * k;
    h.armL.top.rotation.x = -s * k * 0.9; h.armR.top.rotation.x = punch ? -1.5 : s * k * 0.9;
    h.armL.low.rotation.x = -0.15 - k; h.armR.low.rotation.x = punch ? 0 : -0.15 - k;
    h.body.position.y = v > 0.5 ? Math.abs(Math.cos(h.phase)) * 0.07 : Math.sin(performance.now() / 600 + h.seed) * 0.015;
    h.body.rotation.x = k * 0.12;
  }
  function vehicle(c, type) {
    const g = new T.Group(), col = [0xd32f2f, 0x1976d2, 0xfbc02d, 0x388e3c, 0xeeeeee, 0x222222][c];
    if (type === 'boat') { box(2.6, 0.8, 5, col, 0, 0.4, 0, g); box(1.6, 0.4, 1.4, col, 0, 0.6, 3, g); box(1.8, 0.8, 1.5, 0x88ccee, 0, 1.2, -0.5, g); scene.add(g); return g; }
    if (type === 'heli') {
      ball(1.5, 0x1565c0, 0, 1.6, 0.4, g).scale.z = 1.4; ball(1, 0x88ccee, 0, 1.8, 1.7, g); box(0.35, 0.35, 4, 0x1565c0, 0, 1.8, -3, g); box(0.1, 1.2, 0.5, 0xd32f2f, 0, 2.2, -4.9, g);
      [-1, 1].forEach(x => box(0.15, 0.15, 3.4, 0x222222, x, 0.1, 0.3, g));
      g.userData.rotor = box(9, 0.08, 0.35, 0x111111, 0, 3.3, 0.3, g); scene.add(g); return g;
    }
    box(2.3, 0.7, 4.6, col, 0, 0.75, 0, g); box(2, 0.7, 2.2, col, 0, 1.4, -0.3, g); box(2.05, 0.45, 1.9, 0x88ccee, 0, 1.45, -0.3, g);
    [[-1.15, 1.5], [1.15, 1.5], [-1.15, -1.5], [1.15, -1.5]].forEach(([x, z]) => { const w = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 0.35, 14), mat(0x111111)); w.rotation.z = Math.PI / 2; w.position.set(x, 0.5, z); g.add(w); });
    [-0.7, 0.7].forEach(x => box(0.5, 0.2, 0.1, 0xfff7b0, x, 0.8, 2.32, g));
    scene.add(g); return g;
  }
  function build() {
    scene = new T.Scene(); scene.background = new T.Color(0x87ceeb); scene.fog = new T.Fog(0x87ceeb, 60, 220);
    cam = new T.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 500);
    gl = new T.WebGLRenderer({ antialias: true }); gl.setPixelRatio(Math.min(devicePixelRatio, 1.5)); gl.setSize(innerWidth, innerHeight);
    view.prepend(gl.domElement);
    scene.add(new T.HemisphereLight(0xffffff, 0x445533, 0.7));
    sun = new T.DirectionalLight(0xfff0d0, 0.8); sun.position.set(60, 100, 40); scene.add(sun);
    box(270, 0.2, 270, 0x3a3d42, 0, -0.1, 0);
    box(80, 0.1, 270, 0x1e88e5, 175, -0.1, 0); box(10, 0.15, 270, 0xf4d58d, 132, -0.05, 0);
    for (let i = -120; i <= 120; i += 40) for (let z = -125; z < 125; z += 8) { box(0.25, 0.02, 3, 0xffdd55, i, 0.02, z); box(3, 0.02, 0.25, 0xffdd55, z, 0.02, i); }
    const cols = [0xff8a80, 0x80deea, 0xffcc80, 0xce93d8, 0xa5d6a7, 0xfff59d];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const x = -100 + i * 40, z = -100 + j * 40, h = 8 + (i * 7 + j * 13) % 22;
      box(28, 0.3, 28, 0xb9b9b9, x, 0.1, z);
      const open = OPEN[i + ',' + j];
      if (open) {
        const [wall, sign] = open;
        box(22, 4, 1, wall, x, 2, z - 10.5); box(1, 4, 22, wall, x - 10.5, 2, z); box(1, 4, 22, wall, x + 10.5, 2, z);
        [-7, 7].forEach(dx => box(8, 4, 1, wall, x + dx, 2, z + 10.5));
        box(8, 1.2, 1, sign, x, 4.6, z + 10.5); box(20, 0.1, 20, 0x9e9e9e, x, 0.3, z);
        box(8, 1.1, 1.5, 0x5d4037, x, 0.8, z - 5); [-6, 6].forEach(dx => box(3, 2.4, 1, sign, x + dx, 1.4, z - 8.5));
        continue;
      }
      box(22, h, 22, cols[(i + j * 2) % 6], x, h / 2, z);
      for (let y = 3; y < h - 1; y += 3.5) box(22.2, 1.3, 22.2, 0x35506b, x, y, z);
      box(0.5, 5, 0.5, 0x8b5a2b, x + 12.5, 2.5, z + 12.5);
      ball(1.8, 0x2e9e4f, x + 12.5, 5.6, z + 12.5, scene).scale.y = 0.45;
    }
    box(3, 3, 3, 0xff7043, 195, 1, -60);
    box(6, 4, 6, 0x455a64, -86, 2, 104);
    marker = new T.Mesh(new T.CylinderGeometry(2, 2, 30, 16, 1, true), new T.MeshBasicMaterial({ color: 0x00ff99, transparent: true, opacity: 0.35, side: T.DoubleSide }));
    scene.add(marker);
  }
  const blocked = (x, z, r, type) => {
    if (type === 'boat') return x < 139 || x > 215 || Math.abs(z) > 133;
    if (Math.abs(x) > 137 || Math.abs(z) > 133) return type !== 'heli' || x > 215;
    if (type === 'heli' && alt > 31) return false;
    const bx = Math.round((x + 100) / 40), bz = Math.round((z + 100) / 40);
    if (bx < 0 || bx >= 6 || bz < 0 || bz >= 6) return false;
    const dx = x - (-100 + bx * 40), dz = z - (-100 + bz * 40);
    if (Math.abs(dx) >= 11 + r || Math.abs(dz) >= 11 + r) return false;
    if (!OPEN[bx + ',' + bz] || r > 1) return true;
    return !((Math.abs(dx) < 10 - r && Math.abs(dz) < 10 - r) || (dz > 0 && Math.abs(dx) < 3 - r));
  };

  socket.on('cityTick', d => { data = d; });
  socket.on('cityMove', d => { if (d.u !== uid || !me) return; me.x = d.x; me.z = d.z; if (d.r !== undefined) me.r = d.r; speed = 0; if (d.jail) { jail = Date.now() + d.jail * 1000; toast('🚓 You are in jail'); } });
  socket.on('cityShot', d => { const h = people[d.u]; if (!h) return; const b = box(0.15, 0.15, 30, 0x66ffff, h.x + Math.sin(h.g.rotation.y) * 16, 1.4, h.z + Math.cos(h.g.rotation.y) * 16); b.rotation.y = h.g.rotation.y; setTimeout(() => scene.remove(b), 80); });
  socket.on('cityNews', t => { const e = document.createElement('div'); e.textContent = t; $('cyNews').appendChild(e); setTimeout(() => e.remove(), 4000); });

  socket.on('cityHorn', d => { const p = data && data.p[d.u]; if (p && me) honk(p.role === 'police', 1 - Math.hypot(p.x - me.x, p.z - me.z) / 80); });
  function press(b) {
    audio();
    if (Date.now() < jail) return;
    if (b === 'up') lift = 1;
    else if (b === 'down') lift = -1;
    else if (b === 'horn') send('cityHorn');
    else if (b === 'car') send('cityCar');
    else if (b === 'act') send('cityAct');
    else { swing = Date.now() + 250; send('cityAttack', { type: b }); }
  }
  view.addEventListener('click', e => {
    const a = e.target.dataset.a;
    if (a === 'leave') { left = true; hide(); show('screen-lobby'); $('cyBack').classList.remove('hide'); }
    if (a === 'end') send('cityEnd');
  });
  $('cyBtns').onpointerdown = e => { if (e.target.dataset.b) press(e.target.dataset.b); };
  $('cyBtns').onpointerup = $('cyBtns').onpointercancel = $('cyBtns').onpointerleave = () => lift = 0;
  const stick = $('cyStick');
  let sp = null, drag = null;
  const steer = e => {
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - r.left - 60) / 50, y = (e.clientY - r.top - 60) / 50;
    const l = Math.max(1, Math.hypot(x, y)); joy = [x / l, y / l];
    $('cyKnob').style.transform = 'translate(' + joy[0] * 35 + 'px,' + joy[1] * 35 + 'px)';
  };
  stick.onpointerdown = e => { sp = e.pointerId; stick.setPointerCapture(sp); steer(e); };
  stick.onpointermove = e => { if (e.pointerId === sp) steer(e); };
  stick.onpointerup = stick.onpointercancel = () => { sp = null; joy = [0, 0]; $('cyKnob').style.transform = ''; };
  view.addEventListener('pointerdown', e => { if (e.target.tagName === 'CANVAS' && e.target.id !== 'cyMap') drag = { id: e.pointerId, x: e.clientX }; });
  view.addEventListener('pointermove', e => { if (drag && e.pointerId === drag.id) { yaw -= (e.clientX - drag.x) * 0.008; drag.x = e.clientX; } });
  view.addEventListener('pointerup', () => drag = null);
  addEventListener('keydown', e => { if (view.className === 'hide') return; keys[e.code] = true; const b = { KeyF: 'fist', KeyG: 'gun', KeyE: 'car', KeyR: 'act' }[e.code]; if (b && !e.repeat) press(b); });
  addEventListener('keyup', e => keys[e.code] = false);

  let last = 0;
  function frame(t) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    const mine = data && data.p[uid];
    if (!mine) return;
    if (!me) { me = { x: mine.x, z: mine.z, r: 0 }; }
    const driving = mine.car !== null, dead = mine.hp <= 0, stuck = dead || Date.now() < jail;
    const fx = stuck ? 0 : joy[0] + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), fy = stuck ? 0 : joy[1] + (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    const type = driving && data.k[mine.car] ? data.k[mine.car].t : null;
    const climb = lift + (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0);
    if (type !== 'heli') alt = 0;
    else if (climb > 0 || !blocked(me.x, me.z, 1.6)) alt = Math.max(0, Math.min(55, alt + climb * dt * 14));
    view.querySelectorAll('[data-b="up"],[data-b="down"]').forEach(b => b.style.visibility = type === 'heli' ? '' : 'hidden');
    if (vol) { vol.gain.value = driving ? 0.035 : 0; eng.frequency.value = (type === 'heli' ? 45 : 55) + Math.abs(speed) * 6; }
    if (driving) {
      speed += (-fy * (mine.role === 'taxi' ? 34 : 26) - speed) * dt * 1.6;
      me.r -= fx * dt * 2.2 * Math.max(-1, Math.min(1, speed / 8));
      let d = me.r - yaw; yaw += Math.atan2(Math.sin(d), Math.cos(d)) * dt * 3 + 0;
    } else {
      const l = Math.min(1, Math.hypot(fx, fy));
      speed = l * (l > 0.8 || keys.ShiftLeft ? (mine.role === 'athlete' ? 12 : 9) : 4);
      if (l > 0.1) me.r = yaw + Math.atan2(-fx, -fy);
    }
    const nx = me.x + Math.sin(me.r) * speed * dt, nz = me.z + Math.cos(me.r) * speed * dt, rad = driving ? 1.6 : 0.4;
    if (type !== 'heli' || alt > 0.5) {
      if (!blocked(nx, me.z, rad, type)) me.x = nx; else speed *= 0.5;
      if (!blocked(me.x, nz, rad, type)) me.z = nz; else speed *= 0.5;
    }
    if (t - sent > 90) {
      sent = t;
      send('cityInput', { x: me.x, z: me.z, y: alt, r: me.r, a: swing > Date.now() ? 1 : 0 });
      if (type === 'car' && Math.abs(speed) > 10) send('cityAttack', { type: 'car' });
    }
    const list = Object.entries(data.p).map(([id, p]) => [id, p]).concat(data.n.map(n => ['n' + n.id, { ...n, role: n.cop ? 'police' : ['citizen', 'business', 'athlete', 'reporter'][n.id % 4], car: null }]));
    list.forEach(([id, p]) => {
      const h = people[id] || (people[id] = human(p.role, id.length + (p.id || id.charCodeAt(1) || 0)));
      const self = id === uid, tx = self ? me.x : p.x, tz = self ? me.z : p.z, k = self ? 1 : Math.min(1, dt * 10);
      const px = h.x, pz = h.z;
      h.x += (tx - h.x) * k; h.z += (tz - h.z) * k;
      const moved = Math.min(1, Math.hypot(h.x - px, h.z - pz));
      h.g.position.set(h.x, p.hp <= 0 ? 0.3 : 0, h.z);
      h.g.rotation.x = p.hp <= 0 ? -Math.PI / 2 : 0;
      h.g.rotation.y = self ? me.r : id[0] === 'n' ? (moved > 0.01 ? Math.atan2(h.x - px, h.z - pz) : h.g.rotation.y) : p.r;
      h.g.visible = p.car === null;
      animate(h, moved, dt, self ? swing > Date.now() : p.a === 1);
    });
    Object.keys(people).forEach(id => { if (id[0] !== 'n' && !data.p[id]) { scene.remove(people[id].g); delete people[id]; } });
    data.k.forEach((c, i) => {
      const g = cars[i] || (cars[i] = vehicle(c.c, c.t)), own = c.driver === uid;
      g.position.x += ((own ? me.x : c.x) - g.position.x) * (own ? 1 : 0.2);
      g.position.z += ((own ? me.z : c.z) - g.position.z) * (own ? 1 : 0.2);
      g.rotation.y = own ? me.r : c.r;
      g.position.y = c.t === 'heli' ? (own ? alt : c.y || 0) : 0;
      if (g.userData.rotor && c.driver) g.userData.rotor.rotation.y += dt * 25;
    });
    marker.position.set(mine.job.x, 15, mine.job.z);
    const dist = driving ? 12 : 7;
    let cd = dist;
    while (type !== 'heli' && type !== 'boat' && cd > 2 && blocked(me.x - Math.sin(yaw) * cd, me.z - Math.cos(yaw) * cd, 0.3)) cd -= 0.5;
    cam.position.set(me.x - Math.sin(yaw) * cd, alt + (driving ? 6 : 4.2), me.z - Math.cos(yaw) * cd);
    cam.lookAt(me.x, alt + 1.6, me.z);
    const day = 0.55 + 0.45 * Math.cos(data.t / 600);
    scene.background.setHSL(0.56, 0.6, 0.12 + day * 0.6); scene.fog.color.copy(scene.background); sun.intensity = 0.2 + day * 0.7;
    gl.render(scene, cam);
    $('cyHud').innerHTML = '❤️ ' + Math.max(0, mine.hp) + ' · 💵 $' + mine.cash + ' · 🔫 ' + mine.ammo + '<br>' + '⭐'.repeat(mine.star) + ' ' + ROLES[mine.role][0] + '<br><small>' + mine.text + '</small>' + (dead ? '<br>Knocked out…' : '');
    const m = $('cyMap').getContext('2d'), at = v => (v + 140) / 280 * 220;
    m.clearRect(0, 0, 220, 220); m.fillStyle = '#667';
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) m.fillRect(at(-111 + i * 40), at(-111 + j * 40), 17, 17);
    const dot = (p, c, r) => { m.fillStyle = c; m.beginPath(); m.arc(at(p.x), at(p.z), r, 0, 7); m.fill(); };
    Object.entries(data.p).forEach(([id, p]) => dot(p, id === uid ? '#fff' : p.role === 'police' ? '#48f' : '#f55', 5));
    data.n.filter(n => n.cop).forEach(n => dot(n, '#22d', 4));
    dot(mine.job, '#0f9', 7);
  }

  const back = document.createElement('button');
  back.id = 'cyBack'; back.className = 'big hide'; back.textContent = '🌆 Return to the city';
  back.onclick = () => { left = false; back.classList.add('hide'); render(); };
  $('screen-lobby').appendChild(back);

  function hide() { view.className = 'hide'; if (vol) vol.gain.value = 0; running = false; keys = {}; joy = [0, 0]; }
  function reset() {
    hide(); left = false; data = me = null; back.classList.add('hide');
    Object.values(people).forEach(h => scene.remove(h.g)); cars.forEach(c => scene.remove(c)); people = {}; cars = [];
  }
  function render() {
    if (left) return show('screen-lobby');
    ['chitthiView', 'nomercyView', 'log', 'tbar'].forEach(id => $(id).classList.add('hide'));
    $('over').classList.add('hide');
    view.className = '';
    view.querySelector('[data-a="end"]').classList.toggle('hide', S.host !== uid);
    const go = () => { if (!scene) build(); if (!running && view.className !== 'hide') { running = true; requestAnimationFrame(frame); } };
    if (window.THREE) { T = window.THREE; return go(); }
    if ($('threeJs')) return;
    const s = document.createElement('script');
    s.id = 'threeJs'; s.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    s.onload = () => { T = window.THREE; go(); };
    s.onerror = () => { s.remove(); toast('Could not load the 3D engine'); };
    document.head.appendChild(s);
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
