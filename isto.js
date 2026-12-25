/* ISTO: 2-10 players, 4 tokens each, cards 1 2 3 4 8 */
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
    const M = n * 6, at = (i, r) => { const a = Math.PI / 2 - i / M * 2 * Math.PI; return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) }; };
    for (let i = 0; i < M; i++) cells.push(at(i, 45));
    for (let p = 0; p < n; p++) [34, 25, 16].forEach(r => cells.push(at(p * 6, r)));
    cells.push({ x: 50, y: 50 });
    const safe = [cells.length - 1];
    for (let p = 0; p < n; p++) {
      paths.push([...Array(M)].map((_, k) => (p * 6 + k) % M).concat(M + p * 3, M + p * 3 + 1, M + p * 3 + 2, cells.length - 1));
      safe.push(p * 6, p * 6 + 3);
    }
    return { cells, paths, outer: M, size: Math.min(9, 270 / M), safe };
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

  function turn(room, u) {
    const g = room.isto;
    Object.assign(g, { cur: u, step: 'shuffle', card: null, pick: null, faces: null, moves: [] });
    wait(room, 1000, () => {
      g.deck = mix(VALUES); g.step = 'pick';
      wait(room, bot(room) ? 700 : 20000, () => pick(room, u, Math.floor(Math.random() * 5)));
      broadcast(room);
    });
    broadcast(room);
  }
  function pick(room, u, i) {
    const g = room.isto;
    if (!g || room.phase !== 'playing' || g.cur !== u || g.step !== 'pick' || !(i >= 0 && i < 5 && Number.isInteger(i))) return;
    const v = g.deck[i];
    Object.assign(g, { card: v, pick: i, faces: g.deck, step: 'move' });
    g.moves = g.pos[u].map((p, k) => ({ k, to: target(g, u, p, v) })).filter(m => m.to !== null)
      .map(m => ({ ...m, cell: g.paths[u][m.to] }));
    say(g, '🃏 ' + name(room, u) + ' picked ' + v, v >= 4 ? '🔥 ' + v + '!' : '');
    if (!g.moves.length) {
      say(g, '⛔ ' + name(room, u) + ' has no move');
      g.step = 'wait';
      wait(room, 1600, () => turn(room, v >= 4 ? u : after(g, u)));
    } else wait(room, bot(room) ? 900 : 20000, () => move(room, u, best(g, u).k));
    broadcast(room);
  }
  function best(g, u) {
    const score = m => {
      const enemy = !g.safeSet.includes(m.cell) && g.order.some(o => o !== u && g.pos[o].some(p => p !== end_(g) && g.paths[o][p] === m.cell));
      return (enemy ? 500 : 0) + (m.to === end_(g) ? 300 : 0) + (g.safeSet.includes(m.cell) ? 80 : 0) + m.to + Math.random();
    };
    return g.moves.slice().sort((a, b) => score(b) - score(a))[0];
  }
  function move(room, u, k) {
    const g = room.isto;
    if (!g || room.phase !== 'playing' || g.cur !== u || g.step !== 'move') return;
    const m = g.moves.find(x => x.k === k);
    if (!m) return;
    const path = g.paths[u], from = g.pos[u][k], steps = [];
    for (let s = 1, p = from; s <= g.card; s++) { p = !g.kills[u] && p + 1 >= g.outer ? 0 : p + 1; steps.push(path[p]); }
    g.pos[u][k] = m.to;
    g.fx = { id: g.fx.id + 1, key: u + ':' + k, steps };
    let killed = false;
    if (!g.safeSet.includes(m.cell)) g.order.forEach(o => o !== u && g.pos[o].forEach((p, j) => {
      if (p === end_(g) || g.paths[o][p] !== m.cell) return;
      g.pos[o][j] = 0; killed = true; g.kills[u] = true;
      say(g, '💥 ' + name(room, u) + ' knocked out a token of ' + name(room, o), '💥 ' + name(room, o) + ' sent home!');
    }));
    if (m.to === end_(g)) say(g, '🏠 ' + name(room, u) + ' got a token home', '🏠 Home!');
    g.step = 'wait'; g.moves = [];
    const finished = g.pos[u].every(p => p === end_(g));
    if (finished) { g.done.push(u); say(g, '🏆 ' + name(room, u) + ' finished #' + g.done.length, '🏆 ' + name(room, u) + ' #' + g.done.length); }
    const again = !finished && (g.card >= 4 || killed);
    wait(room, 700 + g.card * 160, () => {
      if (g.done.length >= Math.min(3, g.order.length - 1) || active(g).length < 2) return end(room);
      turn(room, again ? u : after(g, u));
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
    if (n < 2 || n > 10) return;
    clearTimeout(room._it);
    const order = mix(room.order), b = board(n);
    const g = room.isto = { order, cells: b.cells, size: b.size, outer: b.outer, safeSet: b.safe, paths: {}, pos: {}, kills: {}, done: [], log: [], ev: { id: 0, text: '' }, fx: { id: 0 }, rankings: [] };
    order.forEach((u, i) => { g.paths[u] = b.paths[i]; g.pos[u] = [0, 0, 0, 0]; });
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
  return { start, pick, move, drop, view };
};
