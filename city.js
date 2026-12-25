/* NEON BAY: open city, 1-10 players */
module.exports = ({ io, rooms, broadcast }) => {
  const ROLES = { police: [500, 40], citizen: [300, 0], tycoon: [5000, 0], business: [2000, 0], doctor: [800, 0], icecream: [400, 0], hotel: [1500, 0], taxi: [500, 0], mechanic: [600, 0], chef: [600, 0], athlete: [300, 0], reporter: [700, 0] };
  const rnd = n => Math.random() * n;
  const line = () => -120 + 40 * Math.floor(rnd(7));
  const spot = () => ({ x: line() + 6, z: rnd(230) - 115 });
  const near = (a, b, d) => Math.hypot(a.x - b.x, a.z - b.z) < d;
  const emit = (room, ev, d) => { for (const id of io.sockets.adapter.rooms.get(room.code) || []) io.sockets.sockets.get(id)?.emit(ev, d); };
  /* story: [text, x, z, vehicle needed, reward] */
  const STORY = [['Meet Raju inside the ammo shop', 20, -20, null, 300], ['Drive a car to the beach', 132, 60, 'car', 600], ['Take a boat to the sea buoy', 195, -60, 'boat', 900], ['Fly a helicopter over the bank', -20, 20, 'heli', 1200], ['Rob the bank: go inside and press ✋', -20, 20, 'rob', 500], ['Lose all stars, then reach the safe house', -86, 100, 'clean', 3000]];
  function mission(p) {
    const m = STORY[p.step];
    p.job = m ? { x: m[1], z: m[2] } : spot();
    p.text = m ? 'Mission ' + (p.step + 1) + '/6: ' + m[0] : 'Delivery: reach the green beam';
  }
  function advance(room, u, pay) {
    const p = room.city.p[u];
    p.cash += pay; p.step++; mission(p);
    news(room, '✅ ' + room.players[u].name + ' completed a mission: +$' + pay);
  }
  const news = (room, t) => emit(room, 'cityNews', t);

  function start(room) {
    const users = room.order.filter(u => !room.players[u].isBot);
    if (!users.length || users.length > 10) return;
    stop(room);
    const g = room.city = { p: {}, n: [], k: [] };
    users.forEach((u, i) => {
      const role = room.cityRoles?.[u] || 'citizen';
      g.p[u] = { x: -40 + 6 + (i % 2) * 2, z: -20 + i * 4, r: 0, a: 0, car: null, hp: 100, cash: ROLES[role][0], star: 0, ammo: ROLES[role][1], role, step: 0, y: 0 };
      mission(g.p[u]);
    });
    for (let i = 0; i < 16; i++) g.k.push({ id: i, x: line() - 3, z: rnd(220) - 110, r: 0, c: i % 6, t: 'car', driver: null });
    for (let i = 0; i < 10; i++) { const dir = i % 2 ? 1 : -1; g.k.push({ id: g.k.length, x: -120 + 40 * (i % 7) - 3 * dir, z: rnd(230) - 115, r: dir > 0 ? 0 : Math.PI, c: i % 6, t: 'car', dir, ai: true, driver: null }); }
    [-40, 20, 80].forEach(z => g.k.push({ id: g.k.length, x: 141, z, r: 0, c: 4, t: 'boat', driver: null }));
    [[-37, 40], [83, -80]].forEach(([x, z]) => g.k.push({ id: g.k.length, x, z, r: 0, c: 1, t: 'heli', y: 0, driver: null }));
    for (let i = 0; i < 18; i++) g.n.push({ id: i, ...spot(), dir: i % 2 ? 1 : -1, hp: 40, cop: i >= 15 });
    room.phase = 'playing'; room.rankings = [];
    let t = 0;
    room._city = setInterval(() => {
      if (rooms[room.code] !== room || room.city !== g) return clearInterval(room._city);
      tick(room, ++t);
    }, 100);
    broadcast(room);
  }
  function stop(room) { clearInterval(room._city); }
  function hurt(room, u, dmg, by) {
    const g = room.city, p = g.p[u];
    if (!p || p.hp <= 0) return;
    p.hp -= dmg;
    if (p.hp > 0) return;
    const loot = Math.floor(p.cash * 0.2);
    p.cash -= loot; if (by && g.p[by]) g.p[by].cash += loot;
    leaveCar(g, u); p.star = 0;
    news(room, '💀 ' + room.players[u].name + ' was knocked out');
    setTimeout(() => { if (room.city === g && g.p[u]) { Object.assign(p, { hp: 100, x: -20, z: -6 }); emit(room, 'cityMove', { u, x: p.x, z: p.z }); } }, 4000);
  }
  function leaveCar(g, u) {
    const p = g.p[u], k = g.k[p.car];
    if (k) k.driver = null;
    p.car = null; p.y = 0;
    if (p.x > 137) p.x = 135;
  }
  function tick(room, t) {
    const g = room.city;
    const wanted = Object.keys(g.p).filter(u => g.p[u].star > 1 && g.p[u].hp > 0).sort((a, b) => g.p[b].star - g.p[a].star)[0];
    g.n.forEach(n => {
      if (n.hp <= 0) return;
      const w = n.cop && g.p[wanted];
      if (w) {
        const d = Math.hypot(w.x - n.x, w.z - n.z) || 1;
        if (d > 3) { n.x += (w.x - n.x) / d * 0.7; n.z += (w.z - n.z) / d * 0.7; }
        else if (t % 8 === 0) hurt(room, wanted, 8);
      } else { n.z += n.dir * 0.2; if (Math.abs(n.z) > 118) n.dir *= -1; }
    });
    g.k.forEach(k => {
      if (!k.ai || k.driver) return;
      const wait = Object.values(g.p).concat(g.n).some(o => Math.abs(o.x - k.x) < 2.5 && (o.z - k.z) * k.dir > 0 && (o.z - k.z) * k.dir < 7);
      if (wait) return;
      k.z += k.dir * 1.1;
      if (Math.abs(k.z) > 122) { k.dir *= -1; k.x -= 6 * k.dir; k.r = k.dir > 0 ? 0 : Math.PI; k.z = Math.sign(k.z) * 122; }
    });
    if (t % 200 === 0) Object.values(g.p).forEach(p => { if (p.star) p.star--; });
    emit(room, 'cityTick', { p: g.p, n: g.n, k: g.k, t });
  }
  function input(room, u, d) {
    const p = room.city.p[u];
    if (!p || p.hp <= 0) return;
    const lim = v => Math.max(-137, Math.min(215, Number(v) || 0));
    Object.assign(p, { x: lim(d.x), z: lim(d.z), r: Number(d.r) || 0, a: Number(d.a) || 0, y: Math.max(0, Math.min(60, Number(d.y) || 0)) });
    const k = room.city.k[p.car];
    if (k) Object.assign(k, { x: p.x, z: p.z, r: p.r, y: p.y });
    const m = STORY[p.step];
    if (!near(p, p.job, 7)) return;
    if (!m) { p.cash += 500; mission(p); return news(room, '📦 ' + room.players[u].name + ' made a delivery: +$500'); }
    if (m[3] === null || (k && k.t === m[3]) || (m[3] === 'clean' && !p.star)) advance(room, u, m[4]);
  }
  function car(room, u) {
    const g = room.city, p = g.p[u];
    if (!p || p.hp <= 0) return;
    if (p.car !== null) {
      const v = g.k[p.car];
      if ((v.t === 'heli' && p.y > 1) || (v.t === 'boat' && p.x > 148)) return;
      leaveCar(g, u);
      return emit(room, 'cityMove', { u, x: p.x, z: p.z });
    }
    const k = g.k.find(c => near(c, p, 6));
    if (!k) return;
    if (k.driver) { leaveCar(g, k.driver); p.star = Math.min(5, p.star + 2); news(room, '🚗 ' + room.players[u].name + ' took a car by force'); }
    k.driver = u; k.ai = false; p.car = k.id; p.x = k.x; p.z = k.z;
    emit(room, 'cityMove', { u, x: k.x, z: k.z, r: k.r });
  }
  function attack(room, u, d) {
    const g = room.city, p = g.p[u];
    if (!p || p.hp <= 0 || Date.now() - (p.cd || 0) < 350) return;
    p.cd = Date.now();
    const gun = d.type === 'gun';
    if (gun) { if (p.ammo <= 0) return; p.ammo--; emit(room, 'cityShot', { u }); }
    const range = gun ? 35 : d.type === 'car' ? 6 : 4, dmg = gun ? 25 : d.type === 'car' ? 40 : 12;
    if (d.type === 'car' && p.car === null) return;
    const front = o => {
      const dx = o.x - p.x, dz = o.z - p.z, len = Math.hypot(dx, dz);
      return len < range && (d.type === 'car' || (dx * Math.sin(p.r) + dz * Math.cos(p.r)) / (len || 1) > 0.8);
    };
    const hits = [
      ...Object.keys(g.p).filter(v => v !== u && g.p[v].hp > 0 && front(g.p[v])).map(v => ({ v, o: g.p[v] })),
      ...g.n.filter(n => n.hp > 0 && front(n)).map(n => ({ o: n }))
    ].sort((a, b) => Math.hypot(a.o.x - p.x, a.o.z - p.z) - Math.hypot(b.o.x - p.x, b.o.z - p.z));
    const h = hits[0];
    if (!h) return;
    const lawful = p.role === 'police' && h.v && g.p[h.v].star > 0;
    if (!lawful) p.star = Math.min(5, p.star + 1);
    if (h.v) return hurt(room, h.v, dmg, u);
    h.o.hp -= dmg;
    if (h.o.hp <= 0) { p.cash += 50; setTimeout(() => Object.assign(h.o, spot(), { hp: 40 }), 8000); }
  }
  const me0 = (room, u) => room.players[u].name;
  function act(room, u) {
    const g = room.city, p = g.p[u];
    if (!p || p.hp <= 0 || Date.now() - (p.ad || 0) < 2000) return;
    p.ad = Date.now();
    if (near(p, { x: -20, z: -20 }, 10)) { if (p.cash >= 100 && p.hp < 100) { p.cash -= 100; p.hp = 100; news(room, '🏥 ' + me0(room, u) + ' was treated'); } return; }
    if (near(p, { x: 20, z: -20 }, 10)) { if (p.cash >= 200) { p.cash -= 200; p.ammo += 30; news(room, '🔫 ' + me0(room, u) + ' bought 30 energy shots'); } return; }
    if (near(p, { x: -20, z: 20 }, 10)) {
      if (Date.now() < (g.bank || 0)) return news(room, '🏦 The vault is locked for a while');
      g.bank = Date.now() + 90000; p.cash += 1000; p.star = Math.min(5, p.star + 3);
      news(room, '🚨 ' + me0(room, u) + ' robbed the bank!');
      if (STORY[p.step]?.[3] === 'rob') advance(room, u, STORY[p.step][4]);
      return;
    }
    const other = Object.keys(g.p).find(v => v !== u && near(g.p[v], p, 6));
    const o = g.p[other], me = room.players[u].name;
    if (p.role === 'police' && o && o.star > 0) {
      p.cash += 300 * o.star; o.star = 0; o.cash = Math.max(0, o.cash - 300); leaveCar(g, other); o.x = -74; o.z = -60;
      emit(room, 'cityMove', { u: other, x: o.x, z: o.z, jail: 8 });
      return news(room, '🚓 ' + me + ' arrested ' + room.players[other].name);
    }
    if (p.role === 'doctor' && o && o.hp > 0 && o.hp < 100) { o.hp = 100; p.cash += 100; return news(room, '💉 ' + me + ' healed ' + room.players[other].name); }
    if (['icecream', 'chef', 'hotel'].includes(p.role) && o && o.cash >= 50) { o.cash -= 50; o.hp = Math.min(100, o.hp + 20); p.cash += 50; return news(room, '🍦 ' + me + ' served ' + room.players[other].name); }
    if (p.role === 'mechanic' && g.k[p.car]) { p.hp = Math.min(100, p.hp + 30); return news(room, '🔧 ' + me + ' fixed up'); }
    if (p.cash >= 200) { p.cash -= 200; p.ammo += 20; news(room, '🔫 ' + me + ' bought 20 energy shots'); }
  }
  function drop(room, u) {
    const g = room.city;
    if (g?.p[u]) { leaveCar(g, u); delete g.p[u]; }
  }
  function socket(s) {
    const on = (ev, fn) => s.on(ev, d => { const r = d && rooms[d.code]; if (r && r.gameType === 'city' && r.players[d.uid]) fn(r, d.uid, d); });
    const live = fn => (r, u, d) => { if (r.phase === 'playing' && r.city) fn(r, u, d); };
    on('cityRole', (r, u, d) => { if (r.phase === 'lobby' && ROLES[d.role]) { (r.cityRoles = r.cityRoles || {})[u] = d.role; broadcast(r); } });
    on('cityInput', live(input));
    on('cityCar', live(car));
    on('cityAttack', live(attack));
    on('cityAct', live(act));
    on('cityHorn', live((r, u) => emit(r, 'cityHorn', { u })));
    on('cityEnd', live((r, u) => { if (r.host !== u) return; stop(r); r.city = null; r.phase = 'lobby'; broadcast(r); }));
  }
  return { start, drop, socket, stop, roles: room => room.cityRoles || {} };
};
