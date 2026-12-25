/* ISTO: 2-8 players, 4 tokens each, cards 1 2 3 4 8 */
module.exports = ({ io, rooms, broadcast }) => {
  const VALUES = [1, 2, 3, 4, 8];
  const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const name = (room, u) => room.players[u].name;

  function board(n) {
    const cells = [], paths = [];
    if (n <= 4) { /* classic 5x5 */
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) cells.push({ x: 10 + x * 20, y: 10 + y * 20 });
      let p = [[2,4],[3,4],[4,4],[4,3],[4,2],[4,1],[4,0],[3,0],[2,0],[1,0],[0,0],[0,1],[0,2],[0,3],[0,4],[1,4],[1,3],[1,2],[1,1],[2,1],[3,1],[3,2],[3,3],[2,3],[2,2]];
      const seats = [];
      for (let r = 0; r < 4; r++) { seats.push(p.map(([x, y]) => y * 5 + x)); p = p.map(([x, y]) => [y, 4 - x]); }
      (n === 2 ? [0, 2] : [0, 1, 2, 3].slice(0, n)).forEach(i => paths.push(seats[i]));
      return { cells, paths, outer: 16, size: 19, safe: [...seats.map(s => s[0]), 12] };
    }
    /* 5-8 players: 11x11, outer ring 40 (4 squares between homes), one inner ring of 24 */
    const ring = (lo, hi) => {
      const mid = (lo + hi) / 2, r = [];
      for (let x = mid; x < hi; x++) r.push([x, hi]);
      for (let y = hi; y > lo; y--) r.push([hi, y]);
      for (let x = hi; x > lo; x--) r.push([x, lo]);
      for (let y = lo; y < hi; y++) r.push([lo, y]);
      for (let x = lo; x < mid; x++) r.push([x, hi]);
      return r;
    };
    const out = ring(0, 10), inner = ring(2, 8), all = out.concat(inner, [[5, 5]]);
    all.forEach(([x, y]) => cells.push({ x: 4.55 + x * 9.09, y: 4.55 + y * 9.09 }));
    for (let p = 0; p < n; p++) {
      const h = Math.round(p * 8 / n) % 8;
      paths.push([...Array(40)].map((_, k) => (h * 5 + k) % 40).concat([...Array(24)].map((_, k) => 40 + (h * 3 - k + 24) % 24), 64));
    }
    return { cells, paths, outer: 40, size: 8.6, safe: [0, 5, 10, 15, 20, 25, 30, 35, 64] };
  }

  const end_ = g => g.paths[g.order[0]].length - 1;
  function target(g, u, pos, v) {
    const last = end_(g);
    if (pos === last) return null;
    if (!g.kills[u] && pos + v >= g.outer) return (pos + v) % g.outer; /* no kill yet: keep circling */
    return pos + v <= last ? pos + v : null;
  }
  function say(g, text, big) {
    g.log = g.log.concat(text).slice(-3);
    if (big) g.ev = { id: g.ev.id + 1, text: big };
  }
  function wait(room, ms, fn) {
    const g = room.isto;
    clearTimeout(room._it);
    g.turnDeadline = Date.now() + ms; g.turnDuration = ms / 1000;
    room._it = setTimeout(() => { if (rooms[room.code] === room && room.isto === g && room.phase === 'playing') fn(); }, ms);
  }
  const bot = room => room.players[room.isto.cur].isBot;
  const active = g => g.order.filter(u => !g.done.includes(u));
  const after = (g, u) => { let i = g.order.indexOf(u); do i = (i + 1) % g.order.length; while (g.done.includes(g.order[i])); return g.order[i]; };

  const paired = (g, u, k) => g.pair[u].find(p => p.includes(k));
  function options(g, u) {
    const list = [];
    g.stack.forEach((v, n) => g.pos[u].forEach((p, k) => {
      const pr = paired(g, u, k);
      if (pr && (pr[0] !== k || v % 2)) return;
      const to = target(g, u, p, pr ? v / 2 : v);
      if (to !== null) list.push({ k, n, to, cell: g.paths[u][to], pair: !!pr });
    }));
    return list;
  }
  function pairable(g, u) {
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
      const p = g.pos[u][a];
      if (p === g.pos[u][b] && p >= g.outer && p < end_(g) && !paired(g, u, a) && !paired(g, u, b)) return [a, b];
    }
    return null;
  }
  function turn(room, u) {
    const g = room.isto;
    Object.assign(g, { cur: u, stack: [], draws: 1, card: null, pick: null, faces: null, moves: [], canPair: false });
    shuffleCards(room);
  }
  function shuffleCards(room) {
    const g = room.isto, u = g.cur;
    Object.assign(g, { step: 'shuffle', faces: null, pick: null, moves: [], canPair: false });
    wait(room, 1000, () => {
      g.deck = mix(VALUES); g.step = 'pick';
      wait(room, bot(room) ? 500 : 20000, () => pick(room, u, Math.floor(Math.random() * 5)));
      broadcast(room);
    });
    broadcast(room);
  }
  function pick(room, u, i) {
    const g = room.isto;
    if (!g || room.phase !== 'playing' || g.cur !== u || g.step !== 'pick' || !(i >= 0 && i < 5 && Number.isInteger(i))) return;
    const v = g.deck[i];
    g.draws--; if (v >= 4) g.draws++;
    g.stack.push(v);
    Object.assign(g, { card: v, pick: i, faces: g.deck });
    say(g, '🃏 ' + name(room, u) + ' picked ' + v, v >= 4 ? '🔥 ' + v + '!' : '');
    settle(room);
  }
  /* decide what the current player can do next */
  function settle(room) {
    const g = room.isto, u = g.cur;
    g.moves = options(g, u); g.canPair = !!pairable(g, u); g.step = 'move';
    if (!g.moves.length && g.draws > 0) { g.step = 'wait'; wait(room, 900, () => shuffleCards(room)); }
    else if (!g.moves.length && !g.canPair) {
      if (g.stack.length) say(g, '⛔ ' + name(room, u) + ' cannot use ' + g.stack.join(', '));
      g.step = 'wait'; wait(room, 1400, () => turn(room, after(g, u)));
    } else wait(room, bot(room) ? 800 : 30000, () => auto(room));
    broadcast(room);
  }
  function auto(room) {
    const g = room.isto, u = g.cur;
    if (g.draws > 0) return shuffleCards(room);
    if (g.canPair && bot(room)) return lock(room, u);
    if (g.moves.length) { const m = best(g, u); return move(room, u, m.k, m.n); }
    turn(room, after(g, u));
  }
  const mine = (room, u) => room.isto && room.phase === 'playing' && room.isto.cur === u && room.isto.step === 'move';
  function redraw(room, u) { if (mine(room, u) && room.isto.draws > 0) shuffleCards(room); }
  function lock(room, u) {
    if (!mine(room, u)) return;
    const g = room.isto, p = pairable(g, u);
    if (!p) return;
    g.pair[u].push(p);
    say(g, '🔒 ' + name(room, u) + ' locked a pair', '🔒 Locked pair!');
    settle(room);
  }
  function done(room, u) { if (mine(room, u) && !room.isto.moves.length && !room.isto.draws) turn(room, after(room.isto, u)); }
  function best(g, u) {
    const score = m => {
      const enemy = !g.safeSet.includes(m.cell) && g.order.some(o => o !== u && g.pos[o].some((p, j) => p !== end_(g) && g.paths[o][p] === m.cell && (m.pair || !paired(g, o, j))));
      return (enemy ? 500 : 0) + (m.to === end_(g) ? 300 : 0) + (g.safeSet.includes(m.cell) ? 80 : 0) + m.to + Math.random();
    };
    return g.moves.slice().sort((a, b) => score(b) - score(a))[0];
  }
  function move(room, u, k, n) {
    if (!mine(room, u)) return;
    const g = room.isto, m = g.moves.find(x => x.k === k && x.n === n);
    if (!m) return;
    const path = g.paths[u], from = g.pos[u][k], pr = paired(g, u, k), v = pr ? g.stack[n] / 2 : g.stack[n], steps = [];
    for (let s = 1, p = from; s <= v; s++) { p = !g.kills[u] && p + 1 >= g.outer ? 0 : p + 1; steps.push(path[p]); }
    const movers = pr || [k];
    movers.forEach(j => g.pos[u][j] = m.to);
    g.stack.splice(n, 1);
    g.fx = { id: g.fx.id + 1, keys: movers.map(j => u + ':' + j), steps };
    let killed = false;
    if (!g.safeSet.includes(m.cell)) g.order.forEach(o => o !== u && g.pos[o].forEach((p, j) => {
      if (p === end_(g) || g.paths[o][p] !== m.cell || (!pr && paired(g, o, j))) return;
      g.pos[o][j] = 0; killed = true;
      g.pair[o] = g.pair[o].filter(x => !x.includes(j) || x.some(y => g.pos[o][y] !== 0));
      say(g, '💥 ' + name(room, u) + ' knocked out a token of ' + name(room, o), '💥 ' + name(room, o) + ' sent home!');
    }));
    if (killed) { g.kills[u] = true; g.draws++; }
    if (m.to === end_(g)) {
      g.pair[u] = g.pair[u].filter(x => x !== pr);
      say(g, '🏠 ' + name(room, u) + ' reached the centre', '🏠 Home!');
    }
    g.step = 'wait'; g.moves = []; g.canPair = false;
    const finished = g.pos[u].every(p => p === end_(g));
    if (finished) { g.done.push(u); say(g, '🏆 ' + name(room, u) + ' finished #' + g.done.length, '🏆 ' + name(room, u) + ' #' + g.done.length); }
    wait(room, 500 + v * 160, () => {
      if (g.done.length >= Math.min(3, g.order.length - 1) || active(g).length < 2) return end(room);
      if (finished) turn(room, after(g, u)); else settle(room);
    });
    broadcast(room);
  }
  function end(room) {
    const g = room.isto;
    clearTimeout(room._it);
    const sum = u => g.pos[u].reduce((a, b) => a + b, 0);
    g.rankings = [...g.done, ...active(g).sort((a, b) => sum(b) - sum(a))];
    room.lastRoundPoints = {};
    g.rankings.forEach(u => { const i = g.done.indexOf(u), p = i < 0 ? 0 : [1000, 600, 400][i] || 0; room.lastRoundPoints[u] = p; room.players[u].points += p; });
    room.phase = 'scored'; room.rankings = g.rankings;
    broadcast(room);
  }
  function start(room) {
    const n = room.order.length;
    if (n < 2 || n > 8) return;
    clearTimeout(room._it);
    const order = mix(room.order), b = board(n);
    const g = room.isto = { order, cells: b.cells, size: b.size, outer: b.outer, safeSet: b.safe, paths: {}, pos: {}, kills: {}, pair: {}, stack: [], draws: 0, done: [], log: [], ev: { id: 0, text: '' }, fx: { id: 0 }, rankings: [] };
    order.forEach((u, i) => { g.paths[u] = b.paths[i]; g.pos[u] = [0, 0, 0, 0]; g.pair[u] = []; });
    room.phase = 'playing'; room.rankings = []; room.lastRoundPoints = null;
    say(g, '🎲 ' + name(room, order[0]) + ' starts', 'Game on!');
    turn(room, order[0]);
  }
  function drop(room, t) {
    const g = room.isto;
    if (!g || room.phase !== 'playing' || !g.order.includes(t)) return;
    const wasCur = g.cur === t, next = wasCur && active(g).length > 1 ? after(g, t) : g.cur;
    say(g, '🚪 ' + name(room, t) + ' left', '🚪 ' + name(room, t) + ' removed');
    io.to(room.code).emit('kicked', { uid: t });
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) { const s = io.sockets.sockets.get(id); if (s && s.uid === t) s.leave(room.code); }
    g.order = g.order.filter(u => u !== t); g.done = g.done.filter(u => u !== t); delete g.pos[t];
    room.order = room.order.filter(u => u !== t); delete room.players[t];
    if (!room.players[room.host]) room.host = room.order.find(u => !room.players[u].isBot);
    if (!room.host) { clearTimeout(room._it); delete rooms[room.code]; return; }
    if (active(g).length < 2) return end(room);
    if (wasCur) turn(room, next); else broadcast(room);
  }
  const view = room => {
    const { deck, paths, ...pub } = room.isto;
    pub.homes = Object.fromEntries(pub.order.map(u => [u, paths[u][0]]));
    pub.tokens = Object.fromEntries(pub.order.map(u => [u, pub.pos[u].map(p => paths[u][p])]));
    pub.finish = paths[pub.order[0]].length - 1;
    return pub;
  };
  return { start, pick, move, drop, view, redraw, lock, done };
};
