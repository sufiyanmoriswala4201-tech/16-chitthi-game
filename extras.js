module.exports = (ctx) => {
  const { io, rooms, state, computeState, broadcast, enterRanking, startPassTimer, scheduleBotIfNeeded } = ctx;
  const COL = ['R', 'G', 'B', 'Y'];
  const DRAW = { d2: 2, w4: 4, wd6: 6, wd10: 10 };
  const rnd = n => Math.floor(Math.random() * n);
  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function deck() {
    const d = [];
    const add = (color, type, n, value) => { while (n--) d.push({ id: d.length, color, type, value }); };
    COL.forEach(c => {
      for (let v = 0; v < 10; v++) add(c, 'num', 2, v);
      ['skip', 'rev', 'd2', 'discardall'].forEach(t => add(c, t, 3));
      add(c, 'w4', 2); add(c, 'skipall', 2);
    });
    add('W', 'w4', 8); add('W', 'wd6', 4); add('W', 'wd10', 4); add('W', 'roulette', 8);
    return mix(d);
  }

  const alive = g => g.order.filter(u => !g.out.includes(u));
  function step(g, from, n = 1) {
    let i = g.order.indexOf(from);
    while (n > 0) { i = (i + g.direction + g.order.length) % g.order.length; if (!g.out.includes(g.order[i])) n--; }
    return g.order[i];
  }
  function canPlay(g, c) {
    if (g.pendingDraw) return c.type in DRAW && DRAW[c.type] >= g.pendingDrawType;
    const t = g.top;
    return c.color === 'W' || c.color === g.color || (c.type === 'num' ? t.type === 'num' && c.value === t.value : c.type === t.type);
  }
  function take(g, u) {
    if (!g.deck.length) g.deck = mix(g.pile.splice(0));
    const c = g.deck.pop();
    if (c) g.hands[u].push(c);
    return c;
  }
  function mercy(g, u) {
    if (g.hands[u].length < 25 || g.out.includes(u)) return;
    g.out.push(u); g.pile.push(...g.hands[u].splice(0));
  }

  function end(room, w) {
    const g = room.nm;
    g.winner = w;
    const pts = c => c.type === 'num' ? c.value : c.color === 'W' ? 50 : 20;
    const gain = g.order.reduce((s, u) => s + g.hands[u].reduce((a, c) => a + pts(c), 0), 0) + 250 * g.out.length;
    g.rankings = [w, ...alive(g).filter(u => u !== w).sort((a, b) => g.hands[a].length - g.hands[b].length), ...g.out.filter(u => u !== w).reverse()];
    g.lastRoundPoints = {}; g.rankings.forEach(u => g.lastRoundPoints[u] = 0);
    g.lastRoundPoints[w] = gain;
    room.players[w].points += gain;
    g.winMsg = room.players[w].name + ' ne jeeta!';
    room.phase = 'scored'; room.turnDeadline = 0;
  }

  function finish(room, nextUid) {
    const g = room.nm;
    g.order.forEach(u => mercy(g, u));
    const w = alive(g).find(u => !g.hands[u].length) || (alive(g).length === 1 && alive(g)[0]);
    if (w) end(room, w);
    else g.cur = g.out.includes(nextUid) ? step(g, nextUid) : nextUid;
    arm(room); send(room);
  }

  function arm(room) {
    const g = room.nm;
    clearTimeout(room._nm);
    if (g.winner) return;
    const bot = room.players[g.cur].isBot;
    const ms = bot ? (g.unoOpen ? 3500 : 1400) : 30000;
    room.turnDuration = ms / 1000; room.turnDeadline = Date.now() + ms;
    room._nm = setTimeout(() => auto(room), ms);
  }

  function auto(room) {
    if (rooms[room.code] !== room || room.phase !== 'nm') return;
    const g = room.nm, u = g.cur;
    const color = COL.slice().sort((a, b) => g.hands[u].filter(c => c.color === b).length - g.hands[u].filter(c => c.color === a).length)[0];
    if (g.swapPending) return swap(room, u, alive(g).filter(x => x !== u).sort((a, b) => g.hands[a].length - g.hands[b].length)[0]);
    if (g.roulettePending) return roulette(room, u, color);
    const c = g.hands[u].find(c => canPlay(g, c));
    if (c) play(room, u, c.id, color); else draw(room, u);
  }

  function play(room, u, id, color) {
    console.log('[PLAY]', { u, id, color, cur: room.nm && room.nm.cur, winner: room.nm && room.nm.winner, swap: room.nm && room.nm.swapPending, roulette: room.nm && room.nm.roulettePending });
    const g = room.nm;
    if (!g || g.winner || g.cur !== u || g.swapPending || g.roulettePending) return;
    const hand = g.hands[u], c = hand.find(x => x.id === Number(id));
    if (!c || !canPlay(g, c)) return;
    if (c.color === 'W' && c.type !== 'roulette' && !COL.includes(color)) return;
    g.unoOpen = null;
    hand.splice(hand.indexOf(c), 1);
    g.pile.push(g.top); g.top = c;
    if (c.color !== 'W') g.color = c.color; else if (c.type !== 'roulette') g.color = color;
    if (c.type === 'discardall') g.hands[u] = hand.filter(x => x.color !== c.color || !g.pile.push(x));
    if (c.type === 'rev' || (c.type === 'w4' && c.color === 'W')) g.direction *= -1;
    if (g.hands[u].length === 1) {
      if (room.players[u].isBot && Math.random() < 0.7) io.to(room.code).emit('reacted', { uid: u, emoji: 'LAST' });
      else g.unoOpen = u;
    }
    const tag = { skip: 'SKIP', rev: 'REV', skipall: 'ALL⊘', discardall: 'DUMP', d2: '+2', w4: '+4', wd6: '+6', wd10: '+10', roulette: '🎡' }[c.type] || (c.value === 7 ? '7⇄' : c.value === 0 ? '0↻' : String(c.value));
    io.to(room.code).emit('reacted', { uid: u, emoji: tag });
    let next = step(g, u);
    if (c.type === 'skip') next = step(g, u, 2);
    if (c.type === 'skipall' || (c.type === 'rev' && alive(g).length === 2)) next = u;
    if (DRAW[c.type]) { g.pendingDraw += DRAW[c.type]; g.pendingDrawType = DRAW[c.type]; }
    if (c.type === 'roulette') g.roulettePending = next;
    if (c.type === 'num' && g.hands[u].length) {
      if (c.value === 7) { g.swapPending = u; next = u; }
      if (c.value === 0) {
        const a = alive(g), old = {};
        a.forEach(x => old[x] = g.hands[x]);
        a.forEach(x => g.hands[step(g, x)] = old[x]);
        g.unoOpen = null;
      }
    }
    finish(room, next);
  }

  function draw(room, u) {
    const g = room.nm;
    if (!g || g.winner || g.cur !== u || g.swapPending || g.roulettePending) return;
    g.unoOpen = null;
    if (g.pendingDraw) {
      io.to(room.code).emit('reacted', { uid: u, emoji: '📥' + g.pendingDraw });
      while (g.pendingDraw) { take(g, u); g.pendingDraw--; }
      g.pendingDrawType = 0;
      return finish(room, step(g, u));
    }
    if (g.hands[u].some(c => canPlay(g, c))) return;
    let c;
    do { c = take(g, u); } while (c && !canPlay(g, c) && g.hands[u].length < 25);
    finish(room, c && canPlay(g, c) ? u : step(g, u));
  }

  function swap(room, u, t) {
    const g = room.nm;
    if (!g || g.winner || g.swapPending !== u || t === u || !alive(g).includes(t)) return;
    [g.hands[u], g.hands[t]] = [g.hands[t], g.hands[u]];
    g.swapPending = null; g.unoOpen = null;
    finish(room, step(g, u));
  }

function roulette(room, u, color) {
  const g = room.nm;
  if (!g || g.winner || g.roulettePending !== u || g.cur !== u || !COL.includes(color)) return;
  let c;
  do { c = take(g, u); } while (c && c.color !== color && g.hands[u].length < 25);
  g.color = color; g.roulettePending = null; g.unoOpen = null;
  finish(room, step(g, u));
}

  function send(room) {
    if (room.phase === 'lobby') return broadcast(room);
    const g = room.nm, base = state(room);
    const counts = {}; g.order.forEach(u => counts[u] = g.hands[u].length);
    (io.sockets.adapter.rooms.get(room.code) || []).forEach(id => {
      const s = io.sockets.sockets.get(id);
      const { deck: d, pile, hands, ...pub } = g;
      s.emit('state', { ...base, nm: { ...pub, hand: hands[s.data.uid] || [], handCounts: counts, deckCount: d.length } });
    });
  }

function start(room) {
  const g = room.nm = { order: mix(room.order.slice()), deck: deck(), pile: [], hands: {}, out: [], direction: 1, pendingDraw: 0, pendingDrawType: 0, winner: null, swapPending: null, roulettePending: null, unoOpen: null, rankings: [] };
  room.order = g.order.slice(); room.rankings = [];
  g.order.forEach(u => g.hands[u] = []);
  room.phase = 'shuffle';
  send(room);
  setTimeout(() => {
    if (rooms[room.code] !== room || room.phase !== 'shuffle') return;
    g.order.forEach(u => { g.hands[u] = []; for (let i = 0; i < 7; i++) take(g, u); });
    const i = g.deck.findIndex(c => c.type === 'num');
    g.top = g.deck.splice(i, 1)[0]; g.color = g.top.color; g.cur = g.order[0];
    room.phase = 'nm'; arm(room); send(room);
  }, 1500);
}
  /* Sola Chitthi: sab ek saath grab karte hain, 20 sec */
  function grab(room) {
    room.pickDeadline = Date.now() + 20000;
    clearInterval(room._grab);
    room._grab = setInterval(() => {
      const S = computeState(room), N = room.order.length;
      if (rooms[room.code] !== room || room.phase !== 'scatter' || S.stage !== 'pick') return clearInterval(room._grab);
      const late = Date.now() >= room.pickDeadline;
      let changed = false;
      room.order.forEach(u => {
        if (!late && (!room.players[u].isBot || Math.random() < 0.4)) return;
        let need = late ? N - S.hands[u].length : Math.min(1, N - S.hands[u].length);
        while (need-- > 0) {
          const free = room.layout.map((_, i) => i).filter(i => !computeState(room).taken[i]);
          room.picks.push({ uid: u, chit: free[rnd(free.length)] }); changed = true;
        }
      });
      if (!changed) return;
      const n = computeState(room);
      if (n.stage === 'gameover') return enterRanking(room, n.winner);
      if (n.stage === 'play') startPassTimer(room, n);
      broadcast(room); scheduleBotIfNeeded(room);
    }, 900);
    broadcast(room);
  }

  io.on('connection', socket => {
    socket.onAny((e, d) => { if (d && d.uid) socket.data.uid = d.uid; console.log('[ANY]', e, d && d.uid, d && d.code); });
    const on = (ev, fn) => socket.on(ev, d => { const r = d && rooms[d.code]; if (r) fn(r, d); });
    on('selectGame', (r, d) => {
      if (r.host !== d.uid || r.phase !== 'lobby' || !['chitthi', 'nomercy'].includes(d.gameType)) return;
      r.gameType = d.gameType; broadcast(r);
    });
    on('removePlayer', (r, d) => {
      if (r.host !== d.uid || r.phase !== 'lobby' || d.targetUid === d.uid) return;
      io.to(r.code).emit('kicked', { uid: d.targetUid });
      delete r.players[d.targetUid]; r.order = r.order.filter(u => u !== d.targetUid); broadcast(r);
    });
    on('react', (r, d) => io.to(r.code).emit('reacted', { uid: d.uid, emoji: String(d.emoji).slice(0, 4) }));
    on('join', (r) => { if (r.gameType === 'nomercy' && r.nm && r.phase !== 'lobby') send(r); });
    on('start', (r, d) => { if (r.gameType === 'nomercy' && r.host === d.uid && r.phase === 'lobby' && r.order.length >= 2) start(r); });
    on('scatter', (r, d) => { if (r.host === d.uid && r.phase === 'scatter') grab(r); });
    on('nmPlay', (r, d) => play(r, d.uid, d.cardId, d.color));
    on('nmDraw', (r, d) => draw(r, d.uid));
    on('nmSwap', (r, d) => swap(r, d.uid, d.targetUid));
    on('nmRoulette', (r, d) => roulette(r, d.uid, d.color));
    on('nmUno', (r, d) => {
      const g = r.nm;
      if (r.phase !== 'nm' || !g.unoOpen || !g.order.includes(d.uid)) return;
      const t = g.unoOpen; g.unoOpen = null;
      if (t === d.uid) io.to(r.code).emit('reacted', { uid: t, emoji: 'LAST' });
      else { take(g, t); take(g, t); mercy(g, t); }
      send(r);
    });
  });

  return { deck };
};
