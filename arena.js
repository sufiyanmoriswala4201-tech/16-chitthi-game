/* TABLE ARENA: phones are the field. 2-8 players, bots allowed */
module.exports = ({ io, rooms, broadcast }) => {
  const BOT = { easy: 0.62, medium: 0.78, hard: 0.9 };
  const rnd = n => Math.floor(Math.random() * n);
  const name = (room, u) => room.players[u].name;
  const emit = (room, ev, data, only) => {
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) { const s = io.sockets.sockets.get(id); if (s && (!only || s.uid === only)) s.emit(ev, data); }
  };
  const alive = g => g.order.filter(u => g.lives[u] > 0);
  function later(room, ms, fn) {
    const g = room.ar;
    const t = setTimeout(() => { g.timers.delete(t); if (rooms[room.code] === room && room.ar === g && room.phase === 'playing') fn(); }, ms);
    g.timers.add(t);
    return t;
  }
  const clear = g => { if (g) { g.timers.forEach(clearTimeout); g.timers.clear(); } };

  function start(room) {
    const n = room.order.length;
    if (n < 2 || n > 8) return;
    clear(room.ar);
    room.ar = { order: room.order.slice(), lives: Object.fromEntries(room.order.map(u => [u, 3])), out: [], balls: {}, seq: 0, hits: 0, msg: 'Get ready!', rankings: [], timers: new Set(), smoke: {} };
    room.phase = 'playing'; room.rankings = []; room.lastRoundPoints = null;
    later(room, 3000, () => serve(room));
    broadcast(room);
  }
  function serve(room) {
    const g = room.ar, a = alive(g);
    if (a.length < 2 || Object.keys(g.balls).length >= (a.length > 4 ? 2 : 1)) return;
    g.hits = 0;
    const bomb = Math.random() < 0.2;
    const b = newBall(room, bomb ? 'bomb' : 'ball');
    if (bomb) later(room, 9000 + rnd(5000), () => {
      if (!g.balls[b.id]) return;
      const u = g.balls[b.id].holder;
      delete g.balls[b.id];
      emit(room, 'arGone', b.id);
      emit(room, 'arRadarGone', b.id);
      lose(room, u, '💣 Bomb exploded on ' + name(room, u));
    });
    deliver(room, b, a[rnd(a.length)], 0.5, '');
    if (a.length > 4 && Object.keys(g.balls).length < 2) later(room, 2000, () => serve(room));
  }
  function newBall(room, type) {
    const g = room.ar, b = { id: ++g.seq, type, holder: null, n: 0 };
    g.balls[b.id] = b;
    return b;
  }
  function deliver(room, b, to, x, power) {
    const g = room.ar, n = ++b.n;
    b.holder = to;
    const speed = Math.min(1.3, 0.5 + g.hits * 0.035);
    const live = () => g.balls[b.id] === b && b.n === n;
    if (room.players[to].isBot) {
      emit(room, 'arRadar', { id: b.id, u: to, x, y: 0.5, px: Math.random() });
      later(room, 1100 + 700 / speed, () => {
        if (!live()) return;
        const skill = (BOT[room.botLevel] || BOT.medium) - (speed - 0.5) * 0.15;
        if (Math.random() < skill) pass(room, b, to, Math.random());
        else miss(room, to, b.id);
      });
    } else {
      emit(room, 'arBall', { id: b.id, type: b.type, x, speed, power, warn: 900 }, to);
      later(room, 20000, () => { if (live()) miss(room, to, b.id); });
    }
  }
  /* seats go clockwise, so the next seat is on your left */
  function pass(room, b, from, x) {
    const g = room.ar, i = g.order.indexOf(from);
    const others = g.order.slice(i + 1).concat(g.order.slice(0, i)).filter(u => g.lives[u] > 0);
    if (!others.length) return;
    const k = Math.min(others.length - 1, Math.max(0, Math.floor(x * others.length))), to = others[k];
    g.hits++;
    let power = '';
    if (Math.random() < 0.14) power = ['big', 'rev', 'ghost', 'multi'][rnd(4)];
    if (power === 'big') emit(room, 'arPower', 'big', from);
    if (power === 'multi' && Object.keys(g.balls).length < 3) {
      const a = alive(g);
      for (let j = 0; j < 2 && Object.keys(g.balls).length < 3; j++) deliver(room, newBall(room, 'ball'), a[rnd(a.length)], Math.random(), '');
      emit(room, 'arPower', 'multi');
    }
    const i2 = g.order.indexOf(to);
    const seats = g.order.slice(i2 + 1).concat(g.order.slice(0, i2)).filter(u => g.lives[u] > 0);
    deliver(room, b, to, (seats.indexOf(from) + 0.5) / Math.max(1, seats.length), power === 'rev' || power === 'ghost' ? power : '');
  }
  function miss(room, u, id) {
    const g = room.ar, b = g.balls[id];
    if (!b || b.holder !== u) return;
    delete g.balls[id];
    emit(room, 'arRadarGone', id);
    lose(room, u, '🥅 ' + name(room, u) + ' missed');
  }
  function lose(room, u, why) {
    const g = room.ar;
    if (g.lives[u] > 0) g.lives[u]--;
    g.msg = why;
    if (g.lives[u] === 0 && !g.out.includes(u)) { g.out.push(u); g.msg = '💀 ' + name(room, u) + ' is out'; }
    if (alive(g).length < 2) return end(room);
    broadcast(room);
    later(room, 1800, () => serve(room));
  }
  function end(room) {
    const g = room.ar;
    clear(g); g.balls = {};
    g.rankings = [...alive(g), ...g.out.slice().reverse()];
    room.lastRoundPoints = {};
    g.rankings.forEach((u, i) => { const p = [1000, 600, 400][i] || 0; room.lastRoundPoints[u] = p; if (room.players[u]) room.players[u].points += p; });
    g.msg = '🏆 ' + name(room, g.rankings[0]) + ' wins!';
    room.phase = 'scored'; room.rankings = g.rankings;
    emit(room, 'arGone', 0);
    broadcast(room);
  }
  function drop(room, t) {
    const g = room.ar;
    if (!g || room.phase !== 'playing' || !room.players[t]) return;
    io.to(room.code).emit('kicked', { uid: t });
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) { const s = io.sockets.sockets.get(id); if (s && s.uid === t) s.leave(room.code); }
    Object.values(g.balls).filter(b => b.holder === t).forEach(b => delete g.balls[b.id]);
    g.order = g.order.filter(u => u !== t); g.out = g.out.filter(u => u !== t); delete g.lives[t];
    room.order = room.order.filter(u => u !== t); delete room.players[t];
    if (!room.players[room.host]) room.host = room.order.find(u => !room.players[u].isBot);
    if (!room.host) { clear(g); delete rooms[room.code]; return; }
    g.msg = '🚪 A player left';
    if (alive(g).length < 2) return end(room);
    broadcast(room);
    later(room, 1500, () => serve(room));
  }
  const view = room => { const { timers, balls, smoke, ...pub } = room.ar; return pub; };
  function socket(s) {
    const on = (ev, fn) => s.on(ev, d => { const r = d && rooms[d.code]; if (r && r.gameType === 'arena' && r.players[d.uid]) fn(r, d); });
    const live = r => r.phase === 'playing' && r.ar;
    on('arSend', (r, d) => { const b = live(r) && r.ar.balls[d.id]; if (b && b.holder === d.uid) pass(r, b, d.uid, Number(d.x) || 0); });
    on('arMiss', (r, d) => { if (live(r)) miss(r, d.uid, d.id); });
    on('arPos', (r, d) => {
      const g = live(r), b = g && g.balls[d.id];
      if (b && b.holder === d.uid) emit(r, 'arRadar', { id: d.id, u: d.uid, x: Number(d.x) || 0, y: Number(d.y) || 0, px: Number(d.px) || 0 });
    });
    on('arThrow', (r, d) => {
      const g = live(r);
      if (!g || !['wall', 'smoke', 'small'].includes(d.type) || Date.now() - (g.smoke[d.uid] || 0) < 8000) return;
      const b = Object.values(g.balls).find(x => x.holder !== d.uid && !r.players[x.holder].isBot);
      const bot = !b && Object.values(g.balls).find(x => x.holder !== d.uid);
      if (!b && !bot) return;
      g.smoke[d.uid] = Date.now();
      if (b) return emit(r, 'arPower', d.type, b.holder);
      if (Math.random() < 0.25) miss(r, bot.holder, bot.id);
    });
    on('arSeat', (r, d) => {
      const i = r.order.indexOf(d.target);
      if (r.host !== d.uid || r.phase !== 'lobby' || i < 0) return;
      const j = (i - 1 + r.order.length) % r.order.length;
      [r.order[i], r.order[j]] = [r.order[j], r.order[i]];
      broadcast(r);
    });
    on('arLevel', (r, d) => { if (r.host === d.uid && r.phase === 'lobby' && BOT[d.level]) { r.botLevel = d.level; s.emit('arLevelSet', d.level); } });
  }
  return { start, drop, view, socket };
};
