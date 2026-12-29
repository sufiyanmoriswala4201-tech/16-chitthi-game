/* NEON BAY: open city, 1-10 players */
const M = require('./citymap');
module.exports = ({ io, rooms, broadcast }) => {
  const ROLES = { police: [500, 40], citizen: [300, 0], tycoon: [5000, 0], business: [2000, 0], doctor: [800, 0], icecream: [400, 0], hotel: [1500, 0], taxi: [500, 0], mechanic: [600, 0], chef: [600, 0], athlete: [300, 0], reporter: [700, 0] };
  const rnd = n => Math.random() * n;
  const find = t => M.buildings.find(b => b.type === t);
  const door = (b, out = 3) => { const [x, z] = M.world(b, 0, b.d / 2 + out); return { x, z }; };
  const spot = () => door(M.buildings[Math.floor(Math.random() * M.buildings.length)]);
  const near = (a, b, d) => Math.hypot(a.x - b.x, a.z - b.z) < d;
  const emit = (room, ev, d) => { for (const id of io.sockets.adapter.rooms.get(room.code) || []) io.sockets.sockets.get(id)?.emit(ev, d); };
  /* story: [text, place, vehicle needed, reward] */
  const house = M.buildings.filter(b => b.type === 'house').pop();
  const STORY = [['Meet Raju inside the ammo shop', find('ammo'), null, 300], ['Drive a car to the beach', { x: 248, z: 60 }, 'car', 600], ['Take a boat to the sea buoy', { x: 320, z: -60 }, 'boat', 900], ['Fly a helicopter over the bank', find('bank'), 'heli', 1200], ['Rob the bank: walk in and press ✋', find('bank'), 'rob', 500], ['Lose all stars, then reach the safe house', house, 'clean', 3000]];
  function mission(p) {
    const m = STORY[p.step];
    p.job = m ? { x: m[1].x, z: m[1].z } : spot();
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
    const home = door(find('hospital'));
    users.forEach((u, i) => {
      const role = room.cityRoles?.[u] || 'citizen';
      g.p[u] = { x: home.x + (i % 3) * 1.2, z: home.z + i * 0.8, r: 0, a: 0, car: null, hp: 100, cash: ROLES[role][0], star: 0, ammo: ROLES[role][1], role, step: 0, y: 0 };
      mission(g.p[u]);
    });
    const along = () => { const road = Math.floor(rnd(M.roads.length)); return { road, s: rnd(M.roads[road].pts.length - 1), dir: rnd(1) < 0.5 ? 1 : -1 }; };
    const add = k => g.k.push({ id: g.k.length, r: 0, c: g.k.length % 6, t: 'car', driver: null, y: 0, ...k });
    for (let i = 0; i < 12; i++) { const b = M.buildings[(i * 11 + 3) % M.buildings.length], p = M.at(0, i * 17), side = i % 2 ? 1 : -1; add({ x: p.x + p.nx * side * 4, z: p.z + p.nz * side * 4, r: Math.atan2(p.dx, p.dz) }); }
    for (let i = 0; i < 16; i++) { const a = { ...along(), ai: true }; add(a); drive(g.k[g.k.length - 1], g); }
    [-40, 40, 120].forEach(z => add({ x: 263, z, t: 'boat' }));
    [[40, 45], [-150, 110]].forEach(([x, z]) => add({ x, z, t: 'heli' }));
    for (let i = 0; i < 36; i++) { const n = { id: i, ...along(), x: 0, z: 0, hp: 40, cop: i >= 32, side: i % 2 ? 1 : -1, mode: 'walk', until: 0 }; stroll(n, 0); g.n.push(n); }
    for (let i = 0; i < 8; i++) { const p = M.at(1 + i % 3, 6 + i * 9); add({ x: p.x + p.nx * 4.5, z: p.z + p.nz * 4.5, r: Math.atan2(p.dx, p.dz), auto: true, c: 2 }); }
    g.drops = []; g.event = null; g.rain = false;
    g.match = { end: 9000, gang: 0, police: 0, stats: {} };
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
    if (p.bag) { g.drops.push({ x: p.x, z: p.z, cash: p.bag }); p.bag = 0; news(room, '💰 The loot bag fell on the road!'); }
    p.down = true;
    news(room, '🚑 ' + room.players[u].name + ' is down. A doctor can help (✋)');
    p.timer = setTimeout(() => { if (room.city === g && g.p[u]) { p.down = false; Object.assign(p, { hp: 100 }, door(find('hospital'))); emit(room, 'cityMove', { u, x: p.x, z: p.z }); } }, 12000);
  }
  const stat = (g, u) => g.match.stats[u] || (g.match.stats[u] = { loot: 0, arrests: 0, revives: 0 });
  const VAULT = { bank: 5000, mall: 3000 };
  /* drilling, loot, events and the 15 minute match */
  function heist(room, t) {
    const g = room.city, hide = door(house);
    Object.entries(g.p).forEach(([u, p]) => {
      if (p.drill) {
        const b = M.inside(p.x, p.z);
        const helpers = Object.entries(g.p).filter(([v, o]) => v !== u && o.role !== 'police' && near(o, p, 14)).length;
        if (p.hp <= 0 || !b || b.type !== p.drill.type) { p.drill = null; news(room, '🛠 Drilling stopped'); }
        else if ((p.drill.done += 1 + helpers * 0.6) >= 120) {
          p.bag = (p.bag || 0) + VAULT[p.drill.type] + helpers * 1000; p.drill = null; p.star = Math.min(5, p.star + 3);
          news(room, '🚨 ' + me0(room, u) + ' got a $' + p.bag + ' loot bag. Police, stop them!');
          if (STORY[p.step]?.[2] === 'rob') advance(room, u, STORY[p.step][3]);
        }
      }
      if (p.hp <= 0) return;
      if (p.role !== 'police') g.drops = g.drops.filter(d => { if (!near(d, p, 3)) return true; p.bag = (p.bag || 0) + d.cash; return false; });
      else g.drops = g.drops.filter(d => { if (!near(d, p, 3)) return true; g.match.police += d.cash; p.cash += 300; news(room, '🚓 ' + me0(room, u) + ' recovered the loot'); return false; });
      if (p.bag && near(p, hide, 6)) {
        p.cash += p.bag; g.match.gang += p.bag; stat(g, u).loot += p.bag; p.star = 0;
        news(room, '💵 ' + me0(room, u) + ' banked $' + p.bag + ' at the hideout!'); p.bag = 0;
      }
      if (g.event && near(p, g.event, 5)) {
        p.cash += 800; p.ammo += 30; news(room, '🎁 ' + me0(room, u) + ' won the ' + g.event.name + ': +$800'); g.event = null;
      }
      /* what should this player do right now? */
      const thief = Object.entries(g.p).find(([v, o]) => v !== u && (o.bag || o.star >= 2) && o.hp > 0);
      if (p.bag) { p.job = hide; p.text = '💰 Take the $' + p.bag + ' bag to the hideout'; }
      else if (p.role === 'police' && thief) { p.job = { x: thief[1].x, z: thief[1].z }; p.text = '🚓 Catch ' + me0(room, thief[0]) + ' (get close, press ✋)'; }
      else if (g.drops.length) { p.job = g.drops[0]; p.text = '💰 A loot bag is on the road: grab it'; }
      else if (g.event) { p.job = g.event; p.text = '🎁 ' + g.event.name + ': get there first'; }
      else if (p.role !== 'police' && p.step >= STORY.length) { p.job = door(find('bank'), -6); p.text = '🏦 Heist: go into the bank or mall and press ✋'; }
      else if (p.step < STORY.length) mission(p);
    });
    if (t % 900 === 300) { const s = spot(); g.event = { ...s, name: ['supply drop', 'street race', 'VIP pickup'][Math.floor(rnd(3))] }; news(room, '📣 City event: ' + g.event.name + '!'); }
    if (t % 1800 === 1200) { g.rain = !g.rain; news(room, g.rain ? '🌧 It is raining' : '🌙 The rain stopped'); }
    if (t >= g.match.end) {
      const m = g.match, top = k => Object.entries(m.stats).sort((a, b) => b[1][k] - a[1][k]).filter(e => e[1][k] && room.players[e[0]])[0];
      const lines = [m.gang > m.police ? '💰 The gang wins the night' : m.police > m.gang ? '🚓 The police win the night' : '🤝 Draw', 'Loot banked $' + m.gang + ' · recovered $' + m.police];
      [['loot', '💼 Top robber'], ['arrests', '👮 Top cop'], ['revives', '🩺 Life saver']].forEach(([k, label]) => { const e = top(k); if (e) lines.push(label + ': ' + room.players[e[0]].name); });
      emit(room, 'cityResult', lines);
      g.match = { end: t + 9000, gang: 0, police: 0, stats: {} };
    }
  }
  function leaveCar(g, u) {
    const p = g.p[u], k = g.k[p.car];
    if (k) k.driver = null;
    p.car = null; p.y = 0;
    if (p.x > M.LAND) p.x = M.LAND - 3;
  }
  function follow(o, speed) {
    const R = M.roads[o.road], last = R.pts.length - 1;
    o.s += o.dir * speed * 0.1 / 4;
    if (R.loop) o.s = (o.s + last + 1) % (last + 1);
    else if (o.s <= 0 || o.s >= last) { o.dir *= -1; o.s = Math.max(0, Math.min(last, o.s)); }
    return M.at(o.road, o.s);
  }
  /* at a junction, sometimes turn into the other road */
  function junction(o, p) {
    if (rnd(1) > 0.015) return;
    M.roads.forEach((R, ri) => { if (ri === o.road) return; const i = R.pts.findIndex(q => Math.hypot(q[0] - p.x, q[1] - p.z) < 4); if (i >= 0 && rnd(1) < 0.5) { o.road = ri; o.s = i; } });
  }
  function stroll(n, t) {
    if (t >= n.until) { n.mode = ['walk', 'walk', 'walk', 'run', 'idle'][Math.floor(rnd(5))]; n.until = t + 40 + Math.floor(rnd(120)); }
    const p = follow(n, { walk: 1.5, run: 4, idle: 0, flee: 6.5 }[n.mode]);
    junction(n, p);
    const x = p.x + p.nx * n.side * 8.6, z = p.z + p.nz * n.side * 8.6;
    const near_ = n.x || n.z ? Math.hypot(x - n.x, z - n.z) : 0;
    const k = near_ > 2 ? 0.8 / near_ : 1; /* walk over instead of jumping */
    n.x += (x - n.x) * k; n.z += (z - n.z) * k;
  }
  function drive(k, g) {
    const fx = Math.sin(k.r), fz = Math.cos(k.r);
    const blocked = Object.values(g.p).concat(g.n, g.k).some(o => { if (o === k || o.car >= 0 && o.car !== null) return false; const dx = o.x - k.x, dz = o.z - k.z, a = dx * fx + dz * fz; return a > 0.5 && a < 8 && Math.abs(dx * fz - dz * fx) < 2.2; });
    k.hold = blocked ? (k.hold || 0) + 1 : 0;
    if (blocked && k.hold < 50) return;
    const p = follow(k, 9);
    junction(k, p);
    k.x = p.x - p.nx * k.dir * 3; k.z = p.z - p.nz * k.dir * 3; k.r = Math.atan2(p.dx * k.dir, p.dz * k.dir);
  }
  function tick(room, t) {
    const g = room.city;
    heist(room, t);
    const wanted = Object.keys(g.p).filter(u => g.p[u].star > 1 && g.p[u].hp > 0).sort((a, b) => g.p[b].star - g.p[a].star)[0];
    g.n.forEach(n => {
      if (n.hp <= 0) return;
      const w = n.cop && g.p[wanted];
      if (w) {
        const d = Math.hypot(w.x - n.x, w.z - n.z) || 1;
        if (d > 3) { n.x += (w.x - n.x) / d * 0.7; n.z += (w.z - n.z) / d * 0.7; }
        else if (t % 8 === 0) hurt(room, wanted, 8);
      } else stroll(n, t);
    });
    g.k.forEach(k => { if (k.ai && !k.driver) drive(k, g); });
    if (t % 200 === 0) Object.values(g.p).forEach(p => { if (p.star) p.star--; });
    emit(room, 'cityTick', { p: Object.fromEntries(Object.entries(g.p).map(([u, { timer, ...p }]) => [u, p])), n: g.n, k: g.k, t, drops: g.drops, event: g.event, rain: g.rain, match: { left: Math.ceil((g.match.end - t) / 10), gang: g.match.gang, police: g.match.police } });
  }
  function input(room, u, d) {
    const p = room.city.p[u];
    if (!p || p.hp <= 0) return;
    const lim = v => Math.max(-M.LAND, Math.min(M.SEA, Number(v) || 0));
    Object.assign(p, { x: lim(d.x), z: lim(d.z), r: Number(d.r) || 0, a: Number(d.a) || 0, y: Math.max(0, Math.min(60, Number(d.y) || 0)) });
    const k = room.city.k[p.car];
    if (k) Object.assign(k, { x: p.x, z: p.z, r: p.r, y: p.y });
    const m = STORY[p.step];
    if (!near(p, p.job, 7)) return;
    if (!m) { p.cash += 500; mission(p); return news(room, '📦 ' + room.players[u].name + ' made a delivery: +$500'); }
    if (m[2] === null || (k && k.t === m[2]) || (m[2] === 'clean' && !p.star)) advance(room, u, m[3]);
  }
  function car(room, u) {
    const g = room.city, p = g.p[u];
    if (!p || p.hp <= 0) return;
    if (p.car !== null) {
      const v = g.k[p.car];
      if ((v.t === 'heli' && p.y > 1) || (v.t === 'boat' && p.x > 148)) return;
      leaveCar(g, u);
      if (v.t === 'car') Object.assign(p, (({ x, z }) => ({ x, z }))(M.collide(v.x + Math.cos(v.r) * 2.4, v.z - Math.sin(v.r) * 2.4, 0.5)));
      return emit(room, 'cityMove', { u, x: p.x, z: p.z });
    }
    const k = g.k.filter(c => near(c, p, c.t === 'boat' ? 9 : 5)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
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
    g.n.forEach(n => { if (!n.cop && near(n, p, 25)) { n.mode = 'flee'; n.until = 1e9; setTimeout(() => n.until = 0, 6000); } });
    if (h.o.hp <= 0) { p.cash += 50; setTimeout(() => Object.assign(h.o, { hp: 40, x: 0, z: 0 }), 8000); }
  }
  const me0 = (room, u) => room.players[u].name;
  function act(room, u) {
    const g = room.city, p = g.p[u];
    if (!p || p.hp <= 0 || Date.now() - (p.ad || 0) < 2000) return;
    p.ad = Date.now();
    const downed = Object.keys(g.p).find(v => v !== u && g.p[v].down && near(g.p[v], p, 5));
    if (downed && p.role === 'doctor') {
      const d = g.p[downed]; clearTimeout(d.timer); d.down = false; d.hp = 60; p.cash += 250; stat(g, u).revives++;
      return news(room, '💉 ' + me0(room, u) + ' revived ' + me0(room, downed));
    }
    const at = M.inside(p.x, p.z)?.type, name = me0(room, u);
    const buy = (cost, what, fn) => { if (p.cash < cost) return news(room, name + ' needs $' + cost); p.cash -= cost; fn(); news(room, name + ' ' + what); };
    if (at === 'hospital') return buy(100, 'was treated 🏥', () => p.hp = 100);
    if (at === 'ammo') return buy(200, 'bought 30 energy shots 🔫', () => p.ammo += 30);
    if (['cafe', 'shop'].includes(at)) return buy(30, 'had a snack 🍔', () => p.hp = Math.min(100, p.hp + 25));
    if (at === 'hotel') return buy(80, 'rested at the hotel 🛏️', () => { p.hp = 100; p.star = 0; });
    if (at === 'garage') return buy(150, 'got body armour 🦺', () => p.hp = 150);
    if (at === 'police' && p.role === 'police') { p.ammo = Math.max(p.ammo, 60); return news(room, name + ' restocked at the station 👮'); }
    if (VAULT[at] && p.role !== 'police') {
      if (p.drill || Date.now() < (g['lock' + at] || 0)) return news(room, '🔒 This vault is locked for a while');
      g['lock' + at] = Date.now() + 120000; p.drill = { type: at, done: 0 }; p.star = Math.min(5, p.star + 2);
      return news(room, '🚨 Alarm! ' + name + ' is drilling the ' + at + ' vault. Stay inside; friends nearby make it faster');
    }
    const other = Object.keys(g.p).find(v => v !== u && near(g.p[v], p, 6));
    const o = g.p[other], me = room.players[u].name;
    if (p.role === 'police' && o && (o.star > 0 || o.bag)) {
      if (o.bag) { g.match.police += o.bag; o.bag = 0; }
      o.drill = null; stat(g, u).arrests++;
      p.cash += 300 * o.star; o.star = 0; o.cash = Math.max(0, o.cash - 300); leaveCar(g, other); Object.assign(o, door(find('police'), 4));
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
