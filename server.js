const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use((req, res, next) => (/^\/(server|isto|draw|arena|city|imposter|extras)\.js$|^\/package/.test(req.path) ? res.status(404).end() : next()));
app.use(express.static(__dirname));

const rooms = {};

const POINTS_TABLE = {
  4: [1000, 800, 600, 400],
  5: [1000, 800, 600, 400, 200],
  6: [1000, 850, 700, 550, 400, 250],
  7: [1000, 850, 700, 550, 400, 250, 100],
  8: [1000, 875, 750, 625, 500, 375, 250, 125],
  9: [1000, 900, 800, 700, 600, 500, 400, 300, 200],
  10: [1000, 900, 800, 700, 600, 500, 400, 300, 200, 100]
};

const REACTS = ['😏', '😬', '😂', '🔥', '😡'];
const PICK_WINDOW = 20000;

function winNeed(N) {
  if (N <= 5) return 4;
  if (N === 6) return 5;
  if (N <= 8) return 6;
  return 7;
}

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 4; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return rooms[c] ? genCode() : c;
}

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function won(hand, needed) {
  const c = {};
  for (const x of hand) c[x] = (c[x] || 0) + 1;
  for (const k in c) if (c[k] >= needed) return true;
  return false;
}

function findWinningType(hand, M) {
  const c = {};
  for (const x of hand) c[x] = (c[x] || 0) + 1;
  for (const k in c) if (c[k] >= M) return parseInt(k);
  return -1;
}

function computeState(room) {
  const N = room.order.length;
  const M = room.winNeed || 4;
  const totalCards = N * N;
  const hands = {};
  const taken = {};
  const S = { N, M, hands, taken, stage: 'table', cur: null, next: null, winner: null, winningType: null };

  for (const u of room.order) hands[u] = [];

  if (room.phase === 'lobby' || room.phase === 'table') return S;

  for (const p of room.picks) {
    if (hands[p.uid] && !taken[p.chit]) {
      hands[p.uid].push(room.layout[p.chit]);
      taken[p.chit] = 1;
    }
  }

  if (room.phase === 'ranking' || room.phase === 'scored') {
    S.stage = room.phase === 'scored' ? 'scored' : 'ranking';
    S.winner = room.rankings[0] || null;
    if (S.winner) S.winningType = findWinningType(hands[S.winner], M);
    return S;
  }

  if (room.picks.length < totalCards) {
    S.stage = 'pick';
    return S;
  }

  for (let i = 0; i < N; i++) {
    if (won(hands[room.order[i]], M)) {
      S.winner = room.order[i];
      S.winningType = findWinningType(hands[S.winner], M);
      S.stage = 'gameover';
      return S;
    }
  }

  let t = room.starter;
  for (const m of room.moves) {
    const f = room.order[t];
    const to = room.order[(t + 1) % N];
    const ix = hands[f].indexOf(m.v);
    if (ix < 0) continue;
    hands[f].splice(ix, 1);
    hands[to].push(m.v);
    t = (t + 1) % N;
    if (won(hands[to], M)) {
      S.winner = to;
      S.winningType = findWinningType(hands[S.winner], M);
      S.stage = 'gameover';
      return S;
    }
  }

  S.stage = 'play';
  S.cur = room.order[t];
  S.next = room.order[(t + 1) % N];
  return S;
}

function state(room, uid) {
  const base = {
    code: room.code,
    host: room.host,
    phase: room.phase,
    dealing: !!room.dealing,
    gameType: room.gameType || 'chitthi',
    order: room.order,
    players: room.players,
    roundNumber: room.roundNumber || 1,
    lastRoundPoints: room.lastRoundPoints || null,
    serverNow: Date.now(),
    botCount: room.order.filter(u => room.players[u] && room.players[u].isBot).length
  };

  if (room.gameType === 'city') return { ...base, cityRoles: city.roles(room) };
  if (room.gameType === 'imposter') return { ...base, imHost: room.imHost || 'bot', im: room.im ? imposter.view(room, uid) : null };
  if (room.gameType === 'arena' && room.ar) return { ...base, ar: arena.view(room) };
  if (room.gameType === 'draw' && room.dg) return { ...base, dg: draw.view(room, uid) };
  if (room.gameType === 'isto' && room.isto) return { ...base, isto: isto.view(room) };

  if (room.gameType === 'nomercy' && room.nm) {
    return { ...base, nm: nmClientState(room, uid) };
  }

  const S = computeState(room);
  return {
    ...base,
    names: room.names,
    starter: room.starter,
    seed: room.seed,
    layout: room.layout.map(() => 0),
    stage: S.stage,
    cur: S.cur,
    turnNext: S.next,
    winner: S.winner,
    winningType: S.winningType,
    hands: room.phase === 'ranking' || room.phase === 'scored' ? S.hands : Object.fromEntries(Object.entries(S.hands).map(([u, h]) => [u, u === uid ? h : h.map(() => -1)])),
    taken: S.taken,
    winNeed: room.winNeed || 4,
    rankings: Array.isArray(room.rankings) ? room.rankings : [],
    rankingDeadline: room.rankingDeadline || 0,
    turnDeadline: room.turnDeadline || 0,
    turnDuration: room.turnDuration || 0,
    pickDeadline: room.pickDeadline || 0,
    winMsg: room.winMsg || ''
  };
}

function broadcast(room) {
  const set = io.sockets.adapter.rooms.get(room.code);
  if (!set) return;
  for (const sockId of set) {
    const sock = io.sockets.sockets.get(sockId);
    if (!sock) continue;
    sock.emit('state', state(room, sock.uid));
  }
}

const isto = require('./isto')({ io, rooms, broadcast });

const draw = require('./draw')({ io, rooms, broadcast });

const arena = require('./arena')({ io, rooms, broadcast });
const city = require('./city')({ io, rooms, broadcast });
const imposter = require('./imposter')({ io, rooms, broadcast });
const MAX = { imposter: 11, city: 10, isto: 8, arena: 8, chitthi: 10, draw: 10 };

/* ===== timers ===== */
function clearPassTimer(room) {
  if (room._passTimer) {
    clearTimeout(room._passTimer);
    room._passTimer = null;
  }
  room.turnDeadline = 0;
  room.turnDuration = 0;
}

function startPassTimer(room, precomputed) {
  clearPassTimer(room);
  const S = precomputed || computeState(room);
  if (S.stage !== 'play') return;
  const N = room.order.length;
  const cycle = Math.floor(room.moves.length / N);
  const duration = Math.max(8, 15 - cycle);
  room.turnDuration = duration;
  room.turnDeadline = Date.now() + duration * 1000;
  room._passTimer = setTimeout(() => autoPass(room), duration * 1000);
}

function autoPass(room) {
  const S = computeState(room);
  if (S.stage !== 'play' || !S.cur) return;
  const uid = S.cur;
  const hand = S.hands[uid] || [];
  if (hand.length === 0) return;
  const count = x => hand.filter(y => y === x).length;
  const v = hand.slice().sort((a, b) => count(a) - count(b) || Math.random() - 0.5)[0];
  room.moves.push({ uid, v, auto: true });
  io.to(room.code).emit('autoPassed', { name: room.players[uid].name });
  const newS = computeState(room);
  if (newS.stage === 'gameover') {
    enterRanking(room, newS.winner, 'pass');
  } else {
    startPassTimer(room, newS);
    broadcast(room);
    scheduleBotIfNeeded(room);
  }
}

function clearPickTimer(room) {
  if (room._pickTimer) {
    clearTimeout(room._pickTimer);
    room._pickTimer = null;
  }
  room.pickDeadline = 0;
}

function startPickWindow(room) {
  clearPickTimer(room);
  room.pickDeadline = Date.now() + PICK_WINDOW;
  room._pickTimer = setTimeout(() => autoFinishPick(room), PICK_WINDOW);
}

function autoFinishPick(room) {
  if (!rooms[room.code] || rooms[room.code] !== room) return;
  room._pickTimer = null;
  if (room.phase !== 'scatter') return;

  let guard = 0;
  while (guard++ < 500) {
    const S = computeState(room);
    if (S.stage !== 'pick') break;
    const need = room.order.filter(u => S.hands[u].length < S.N);
    if (!need.length) break;
    const avail = [];
    for (let i = 0; i < room.layout.length; i++) if (!S.taken[i]) avail.push(i);
    if (!avail.length) break;
    const uid = need[Math.floor(Math.random() * need.length)];
    room.picks.push({ uid, chit: avail[Math.floor(Math.random() * avail.length)] });
  }

  room.pickDeadline = 0;
  const S = computeState(room);
  if (S.stage === 'gameover') {
    enterRanking(room, S.winner, 'seedha');
  } else if (S.stage === 'play') {
    startPassTimer(room, S);
    broadcast(room);
    scheduleBotIfNeeded(room);
  } else {
    broadcast(room);
  }
}

/* ===== bot logic ===== */
function clearBotTimers(room) {
  if (room._botTimer) {
    clearTimeout(room._botTimer);
    room._botTimer = null;
  }
  if (room._botClaimTimers) {
    Object.values(room._botClaimTimers).forEach(t => clearTimeout(t));
    room._botClaimTimers = {};
  }
  if (room._botPickTimers) {
    Object.values(room._botPickTimers).forEach(t => clearTimeout(t));
    room._botPickTimers = {};
  }
}

function scheduleBotPicks(room) {
  if (!room || room.phase !== 'scatter') return;
  const S = computeState(room);
  if (S.stage !== 'pick') return;
  if (!room._botPickTimers) room._botPickTimers = {};

  room.order.forEach(botId => {
    const p = room.players[botId];
    if (!p || !p.isBot) return;
    if (S.hands[botId].length >= S.N) return;
    if (room._botPickTimers[botId]) return;

    const delay = 120 + Math.random() * 620;
    room._botPickTimers[botId] = setTimeout(() => {
      delete room._botPickTimers[botId];
      if (rooms[room.code] !== room) return;
      const S2 = computeState(room);
      if (S2.stage !== 'pick') return;
      if (S2.hands[botId].length >= S2.N) return;
      const avail = [];
      for (let i = 0; i < room.layout.length; i++) if (!S2.taken[i]) avail.push(i);
      if (!avail.length) return;
      room.picks.push({ uid: botId, chit: avail[Math.floor(Math.random() * avail.length)] });
      advanceAfterPick(room);
    }, delay);
  });
}

function scheduleBotIfNeeded(room) {
  if (!room) return;
  if (room._botTimer) return;
  const S = computeState(room);
  const target = S.stage === 'play' ? S.cur : null;
  if (!target) return;
  if (!room.players[target]) return;
  const isBot = room.players[target].isBot;
  if (!isBot && S.stage !== 'pick') return;
  const delay = isBot ? 700 + Math.random() * 900 : 20000;
  room._botTimer = setTimeout(() => {
    room._botTimer = null;
    executeBotMove(room);
  }, delay);
}

function executeBotMove(room) {
  if (!rooms[room.code] || rooms[room.code] !== room) return;
  const S = computeState(room);
  if (S.stage !== 'play' || !S.cur) return;
  if (!room.players[S.cur] || !room.players[S.cur].isBot) return;
  const hand = S.hands[S.cur];
  if (hand.length === 0) return;

  const counts = {};
  hand.forEach(v => counts[v] = (counts[v] || 0) + 1);
  let best = hand[0];
  let bestCount = counts[hand[0]];
  for (const v of hand) {
    if (counts[v] < bestCount) { best = v; bestCount = counts[v]; }
  }

  clearPassTimer(room);
  if (Math.random() < 0.22) {
    io.to(room.code).emit('reacted', { uid: S.cur, emoji: REACTS[Math.floor(Math.random() * REACTS.length)] });
  }
  room.moves.push({ uid: S.cur, v: best });
  const newS = computeState(room);
  if (newS.stage === 'gameover') {
    enterRanking(room, newS.winner, 'pass');
  } else {
    startPassTimer(room, newS);
    broadcast(room);
    scheduleBotIfNeeded(room);
  }
}

function scheduleBotClaims(room) {
  if (!room || room.phase !== 'ranking') return;
  if (!room._botClaimTimers) room._botClaimTimers = {};
  room.order.forEach(botId => {
    if (!room.players[botId] || !room.players[botId].isBot) return;
    if (room.rankings.includes(botId)) return;
    if (room._botClaimTimers[botId]) return;
    const delay = 1200 + Math.random() * 2200;
    room._botClaimTimers[botId] = setTimeout(() => {
      delete room._botClaimTimers[botId];
      if (rooms[room.code] !== room) return;
      if (room.phase !== 'ranking') return;
      if (room.rankings.includes(botId)) return;
      room.rankings.push(botId);
      if (room.rankings.length >= room.order.length) {
        finishScoring(room);
      } else {
        broadcast(room);
      }
    }, delay);
  });
}

/* ===== ranking ===== */
function enterRanking(room, winner, reason) {
  clearPassTimer(room);
  clearPickTimer(room);
  clearBotTimers(room);
  room.phase = 'ranking';
  room.rankings = [winner];
  room.rankingDeadline = Date.now() + 30000;

  if (reason === 'pass') {
    const last = room.moves[room.moves.length - 1];
    const from = last ? last.uid : null;
    if (from && room.players[from]) {
      room.winMsg = room.players[from].name + ' passed the winning chit to ' + room.players[winner].name + '!';
    } else {
      room.winMsg = 'The winning chit was passed!';
    }
  } else {
    room.winMsg = room.players[winner].name + ' got ' + (room.winNeed || 4) + ' of a kind right from the pick!';
  }

  clearTimeout(room._rankTimer);
  room._rankTimer = setTimeout(() => autoFillRanks(room), 30000);
  scheduleBotClaims(room);
  broadcast(room);
}

function autoFillRanks(room) {
  if (room.phase !== 'ranking') return;
  const remaining = room.order
    .filter(u => !room.rankings.includes(u))
    .sort((a, b) => room.players[b].t - room.players[a].t);
  room.rankings.push(...remaining);
  finishScoring(room);
}

function finishScoring(room) {
  if (room.phase === 'scored') return;
  room.phase = 'scored';
  clearBotTimers(room);
  const N = room.order.length;
  const points = POINTS_TABLE[N] || [];
  const earned = {};
  room.rankings.forEach((uid, i) => {
    const p = points[i] || 0;
    earned[uid] = p;
    room.players[uid].points = (room.players[uid].points || 0) + p;
    room.players[uid].rounds = (room.players[uid].rounds || 0) + 1;
  });
  room.lastRoundPoints = earned;
  broadcast(room);
}

function advanceAfterPick(room) {
  const S = computeState(room);
  if (S.stage === 'gameover') {
    clearPickTimer(room);
    enterRanking(room, S.winner, 'seedha');
  } else if (S.stage === 'play') {
    clearPickTimer(room);
    startPassTimer(room, S);
    broadcast(room);
    scheduleBotIfNeeded(room);
  } else {
    broadcast(room);
    scheduleBotPicks(room);
  }
}

function startChitthi(room) {
  const n = room.order.length;
  if (n < 4 || n > 10) return;

    clearBotTimers(room);
    clearPassTimer(room);
    clearPickTimer(room);

    const M = winNeed(n);
    room.order = shuffle(room.order);
    room.names = room.order.map(u => room.players[u].chit);

    const vals = [];
    for (let v = 0; v < n; v++) for (let k = 0; k < n; k++) vals.push(v);
    room.layout = shuffle(vals);

    room.winNeed = M;
    room.starter = Math.floor(Math.random() * n);
    room.seed = Math.floor(Math.random() * 2147483647);
    room.picks = [];
    room.moves = [];
    room.rankings = [];
    room.rankingDeadline = 0;
    room.lastRoundPoints = null;
    room.winMsg = '';
    room.phase = 'scatter';

    room.dealing = true;
    broadcast(room);
    setTimeout(() => {
      if (rooms[room.code] !== room || room.phase !== 'scatter') return;
      room.dealing = false;
      startPickWindow(room);
      broadcast(room);
      scheduleBotPicks(room);
    }, DEAL_MS);
}

/* ===== sockets ===== */
io.on('connection', (socket) => {
  socket.on('create', ({ uid, name, chit }, cb) => {
    socket.uid = uid;
    const code = genCode();
    const room = {
      code, host: uid, phase: 'lobby', order: [uid], names: [], players: {},
      gameType: null,
      picks: [], moves: [], layout: [], starter: 0, seed: 0, winNeed: 0,
      rankings: [], rankingDeadline: 0, roundNumber: 1, lastRoundPoints: null,
      winMsg: '', pickDeadline: 0,
      nm: null,
      _botTimer: null, _botClaimTimers: {}, _botPickTimers: {},
      _passTimer: null, _pickTimer: null, _nmTimer: null
    };
    room.players[uid] = {
      name: String(name).trim(), chit: String(chit).trim(),
      t: Date.now(), points: 0, rounds: 0, isBot: false
    };
    rooms[code] = room;
    socket.join(code);
    cb({ ok: true, code });
    broadcast(room);
  });

  socket.on('join', ({ uid, name, chit, code }, cb) => {
    socket.uid = uid;
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: 'Room not found' });
    if (!room.players[uid] && room.phase !== 'lobby') return cb({ ok: false, error: 'Game has already started' });

    if (!room.players[uid]) {
      const trimmedName = String(name).trim().slice(0, 12);
      const trimmedChit = String(chit).trim().slice(0, 10);
      if (!trimmedName) return cb({ ok: false, error: 'Name cannot be empty' });
      if (!trimmedChit) return cb({ ok: false, error: 'Card label cannot be empty' });
      const lowerName = trimmedName.toLowerCase();
      const lowerChit = trimmedChit.toLowerCase();
      const players = Object.values(room.players);
      if (players.some(p => String(p.name).trim().toLowerCase() === lowerName)) {
        return cb({ ok: false, error: 'That player name is taken. Try another.' });
      }
      if (players.some(p => String(p.chit).trim().toLowerCase() === lowerChit)) {
        return cb({ ok: false, error: 'That card label is taken. Try another.' });
      }
      if (room.order.length >= (MAX[room.gameType] || 11)) return cb({ ok: false, error: 'Room is full (max 10 players)' });
      room.players[uid] = {
        name: trimmedName, chit: trimmedChit,
        t: Date.now(), points: 0, rounds: 0, isBot: false
      };
      room.order.push(uid);
    }

    socket.join(code);
    cb({ ok: true, code });
    broadcast(room);
  });

  socket.on('selectGame', ({ uid, code, gameType }, cb) => {
    const room = rooms[code];
    if (!room || room.host !== uid || room.phase !== 'lobby') return cb && cb({ ok: false });
    if (!['chitthi', 'nomercy', 'isto', 'draw', 'arena', 'city', 'imposter'].includes(gameType)) return cb && cb({ ok: false });
    room.gameType = gameType;
    cb && cb({ ok: true });
    broadcast(room);
  });

  socket.on('removePlayer', ({ uid, code, targetUid }, cb) => {
    const room = rooms[code];
    if (room && room.host === uid && room.gameType === 'arena' && room.phase === 'playing' && targetUid !== uid) return arena.drop(room, targetUid);
    if (room && room.host === uid && room.gameType === 'imposter' && room.phase === 'playing' && targetUid !== uid) return imposter.drop(room, targetUid);
    if (room && room.host === uid && room.gameType === 'draw' && room.phase === 'playing' && targetUid !== uid) return draw.drop(room, targetUid);
    if (room && room.host === uid && room.gameType === 'isto' && room.phase === 'playing' && targetUid !== uid) return isto.drop(room, targetUid);
    if (room && room.host === uid && room.phase === 'playing' && room.nm && targetUid !== uid && room.players[targetUid]) return dropPlayer(room, targetUid);
    if (!room || room.host !== uid || room.phase !== 'lobby') return cb && cb({ ok: false });
    if (targetUid === uid) return cb && cb({ ok: false });
    if (!room.players[targetUid]) return cb && cb({ ok: false });
    if (room.players[targetUid].isBot) {
      delete room.players[targetUid];
      room.order = room.order.filter(u => u !== targetUid);
      cb && cb({ ok: true });
      broadcast(room);
      return;
    }
    delete room.players[targetUid];
    room.order = room.order.filter(u => u !== targetUid);
    cb && cb({ ok: true });
    io.to(code).emit('kicked', { uid: targetUid });
    broadcast(room);
  });

  socket.on('addBot', ({ uid, code }, cb) => {
    const room = rooms[code];
    if (!room || room.host !== uid || room.phase !== 'lobby') return cb && cb({ ok: false });
    if (room.order.length >= (MAX[room.gameType] || 11)) return cb && cb({ ok: false, error: 'Room is full' });

    const botCount = room.order.filter(u => room.players[u] && room.players[u].isBot).length;
    if (botCount >= 10) return cb && cb({ ok: false, error: 'Max 10 bots' });

    let num = botCount + 1;
    let botName = 'Bot ' + num;
    const names = Object.values(room.players).map(p => p.name.toLowerCase());
    while (names.includes(botName.toLowerCase())) { num++; botName = 'Bot ' + num; }

    let cNum = num;
    let botChit = '' + cNum;
    const chits = Object.values(room.players).map(p => p.chit.toLowerCase());
    while (chits.includes(botChit.toLowerCase())) { cNum++; botChit = '' + cNum; }

    const botId = 'bot_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    room.players[botId] = {
      name: botName, chit: botChit,
      t: Date.now(), points: 0, rounds: 0, isBot: true
    };
    room.order.push(botId);
    cb && cb({ ok: true });
    broadcast(room);
  });

  socket.on('removeBot', ({ uid, code }, cb) => {
    const room = rooms[code];
    if (!room || room.host !== uid || room.phase !== 'lobby') return cb && cb({ ok: false });
    const bots = room.order.filter(u => room.players[u] && room.players[u].isBot);
    if (bots.length === 0) return cb && cb({ ok: false });
    const botId = bots[bots.length - 1];
    delete room.players[botId];
    room.order = room.order.filter(u => u !== botId);
    cb && cb({ ok: true });
    broadcast(room);
  });

  socket.on('start', ({ uid, code }) => {
    const room = rooms[code];
    if (!room || room.host !== uid || room.phase !== 'lobby') return;
    if (!room.gameType) return;
    const n = room.order.length;

    if (room.gameType === 'isto') return isto.start(room);
    if (room.gameType === 'draw') return draw.start(room);
    if (room.gameType === 'arena') return arena.start(room);
    if (room.gameType === 'city') return city.start(room);
    if (room.gameType === 'imposter') return imposter.start(room);

    if (room.gameType === 'nomercy') {
      if (n < 2) return;
      nmStart(room);
      return;
    }

    startChitthi(room);
  });
  socket.on('pick', ({ uid, code, chit }) => {
    const room = rooms[code];
    if (!room || room.phase !== 'scatter' || room.dealing) return;
    if (typeof chit !== 'number' || !Number.isInteger(chit) || chit < 0 || chit >= room.layout.length) return;

    const S = computeState(room);
    if (S.stage !== 'pick') return;
    if (!S.hands[uid] || S.taken[chit]) return;
    if (S.hands[uid].length >= S.N) return;

    room.picks.push({ uid, chit });
    advanceAfterPick(room);
  });

  socket.on('pass', ({ uid, code, v }) => {
    const room = rooms[code];
    if (!room || room.phase !== 'scatter') return;
    const S = computeState(room);
    if (S.stage !== 'play' || S.cur !== uid || !S.hands[uid].includes(v)) return;

    clearPassTimer(room);
    room.moves.push({ uid, v });
    const newS = computeState(room);
    if (newS.stage === 'gameover') {
      enterRanking(room, newS.winner, 'pass');
    } else {
      startPassTimer(room, newS);
      broadcast(room);
      scheduleBotIfNeeded(room);
    }
  });

  socket.on('claim', ({ uid, code }) => {
    const room = rooms[code];
    if (!room || room.phase !== 'ranking') return;
    if (!room.order.includes(uid) || room.rankings.includes(uid)) return;
    room.rankings.push(uid);
    if (room.rankings.length >= room.order.length) {
      finishScoring(room);
    } else {
      broadcast(room);
    }
  });

  socket.on('react', ({ uid, code, emoji }) => {
    const room = rooms[code];
    if (!room || !room.players[uid]) return;
    if (!REACTS.includes(emoji)) return;
    io.to(code).emit('reacted', { uid, emoji });
  });

  socket.on('leave', ({ uid, code }) => {
    socket.leave(code);
    const room = rooms[code];
    if (!room || room.phase !== 'lobby' || !room.players[uid]) return;
    delete room.players[uid];
    room.order = room.order.filter(u => u !== uid);
    const human = room.order.find(u => !room.players[u].isBot);
    if (!human) { delete rooms[code]; return; }
    if (room.host === uid) room.host = human;
    broadcast(room);
  });

  socket.on('leaveGame', (d) => {
    const room = d && rooms[d.code], p = room && room.players[d.uid];
    if (!p || room.phase === 'lobby' || ['chitthi', 'city'].includes(room.gameType)) return;
    quitGame(d);
    if (rooms[d.code] !== room) return;
    room.players[d.uid] = p;
    if (!room.order.includes(d.uid)) room.order.push(d.uid);
    socket.join(d.code);
    broadcast(room);
  });
  const quitGame = ({ uid, code }) => {
    const room = rooms[code];
    if (room && room.gameType === 'isto') return isto.drop(room, uid);
    if (room && room.gameType === 'draw') return draw.drop(room, uid);
    if (room && room.gameType === 'arena') return arena.drop(room, uid);
    if (room && room.gameType === 'imposter') return imposter.drop(room, uid);
    if (room && room.gameType === 'city') { city.drop(room, uid); delete room.players[uid]; room.order = room.order.filter(u => u !== uid); return broadcast(room); }
    if (room && room.phase === 'playing' && room.nm && room.players[uid]) dropPlayer(room, uid);
  };

  socket.on('toLobby', ({ uid, code }) => {
    const room = rooms[code];
    if (!room || room.host !== uid || room.phase !== 'scored') return;
    Object.assign(room, { phase: 'lobby', nm: null, isto: null, dg: null, ar: null, im: null, rankings: [], lastRoundPoints: null, picks: [], moves: [], layout: [] });
    room.roundNumber = (room.roundNumber || 1) + 1;
    broadcast(room);
  });

  socket.on('istoPick', (d) => { const r = d && rooms[d.code]; if (r && r.gameType === 'isto') isto.pick(r, d.uid, d.card); });
  socket.on('istoMove', (d) => { const r = d && rooms[d.code]; if (r && r.gameType === 'isto') isto.move(r, d.uid, d.token, d.n); });
  for (const [ev, fn] of [['istoDraw', 'redraw'], ['istoLock', 'lock'], ['istoDone', 'done']]) socket.on(ev, (d) => { const r = d && rooms[d.code]; if (r && r.gameType === 'isto') isto[fn](r, d.uid); });
  arena.socket(socket);
  city.socket(socket);
  imposter.socket(socket);

  /* host went offline: hand the room to another connected player */
  socket.on('disconnect', () => setTimeout(() => {
    for (const room of Object.values(rooms)) {
      if (room.host !== socket.uid) continue;
      const online = [...(io.sockets.adapter.rooms.get(room.code) || [])].map(id => io.sockets.sockets.get(id)).filter(x => x && room.players[x.uid]);
      if (online.length && !online.some(x => x.uid === room.host)) { room.host = online[0].uid; broadcast(room); }
    }
  }, 20000));

  draw.socket(socket);

  const voiceLeave = () => {
    if (!socket.vroom) return;
    socket.leave(socket.vroom);
    socket.to(socket.vroom).emit('voiceLeft', { id: socket.id });
    socket.vroom = null;
  };
  socket.on('voiceJoin', ({ uid, code, mic }) => {
    const room = rooms[code];
    if (!room || !room.players[uid]) return;
    voiceLeave();
    const vr = 'voice:' + code;
    const peers = [...(io.sockets.adapter.rooms.get(vr) || [])].map(id => {
      const p = io.sockets.sockets.get(id);
      return { id, uid: p.vuid, name: p.vname, mic: p.vmic };
    });
    Object.assign(socket, { vroom: vr, vuid: uid, vname: room.players[uid].name, vmic: !!mic });
    socket.join(vr);
    socket.emit('voicePeers', peers);
    socket.to(vr).emit('voiceNew', { id: socket.id, uid, name: socket.vname, mic: socket.vmic });
  });
  socket.on('voiceSignal', ({ to, data }) => {
    const p = io.sockets.sockets.get(to);
    if (p && socket.vroom && p.vroom === socket.vroom) p.emit('voiceSignal', { from: socket.id, data });
  });
  socket.on('voiceMic', (mic) => {
    socket.vmic = !!mic;
    if (socket.vroom) socket.to(socket.vroom).emit('voiceMic', { id: socket.id, mic: socket.vmic });
  });
  socket.on('voiceMuteAll', () => {
    const room = socket.vroom && rooms[socket.vroom.slice(6)];
    if (room && room.host === socket.vuid) socket.to(socket.vroom).emit('voiceForceMute');
  });
  socket.on('voiceLeave', voiceLeave);
  socket.on('disconnect', voiceLeave);

  socket.on('nextRound', ({ uid, code }) => {
    const room = rooms[code];
    if (!room || room.host !== uid || room.phase !== 'scored') return;

    if (room.gameType === 'imposter') {
      room.roundNumber = (room.roundNumber || 1) + 1;
      return imposter.start(room);
    }

    if (room.gameType === 'arena') {
      room.roundNumber = (room.roundNumber || 1) + 1;
      return arena.start(room);
    }

    if (room.gameType === 'draw') {
      room.roundNumber = (room.roundNumber || 1) + 1;
      return draw.start(room);
    }

    if (room.gameType === 'isto') {
      room.roundNumber = (room.roundNumber || 1) + 1;
      return isto.start(room);
    }

    if (room.gameType === 'nomercy') {
      clearBotTimers(room);
      clearNmTimer(room);
      room.phase = 'playing';
      room.rankings = [];
      room.lastRoundPoints = null;
      room.roundNumber = (room.roundNumber || 1) + 1;
      nmStart(room);
      return;
    }

    clearBotTimers(room);
    clearPassTimer(room);
    clearPickTimer(room);

    room.phase = 'lobby';
    room.picks = [];
    room.moves = [];
    room.layout = [];
    room.names = [];
    room.rankings = [];
    room.rankingDeadline = 0;
    room.winNeed = 0;
    room.winMsg = '';
    room.roundNumber = (room.roundNumber || 1) + 1;
    room.lastRoundPoints = null;
    room.order = Object.keys(room.players).sort((a, b) => room.players[a].t - room.players[b].t);
    if (room.order.length >= 4 && room.order.length <= 10) startChitthi(room);
    else broadcast(room);
  });
  const nmOn = (ev, fn) => socket.on(ev, (d) => {
    const room = d && rooms[d.code];
    if (room && room.gameType === 'nomercy' && room.nm && room.phase === 'playing') fn(room, d);
  });
  nmOn('nmPlay', (r, d) => nmPlayCard(r, d.uid, d.cardId, d.color));
  nmOn('nmDraw', (r, d) => nmDraw(r, d.uid));
  nmOn('nmSwap', (r, d) => nmHandleSwap(r, d.uid, d.targetUid));
  nmOn('nmRoulette', (r, d) => nmRoulette(r, d.uid, d.color));
  nmOn('nmLast', (r, d) => nmLast(r, d.uid));
});

/* ===== NO MERCY ===== */
const DEAL_MS = 3500;
const NM_COLORS = ['R', 'G', 'B', 'Y'];
const NM_NAME = { R: 'Red', G: 'Green', B: 'Blue', Y: 'Yellow' };
const NM_DRAW = { d2: 2, w4: 4, wd6: 6, wd10: 10 };
const who = (room, u) => room.players[u].name;

function nmBuildDeck() {
  const d = [];
  const add = (color, type, n, value) => { while (n--) d.push({ id: d.length + 1, color, type, value: value || 0 }); };
  NM_COLORS.forEach(c => {
    for (let v = 0; v < 10; v++) add(c, 'num', 2, v);
    ['skip', 'rev', 'd2', 'discardall'].forEach(t => add(c, t, 3));
    add(c, 'w4', 2); add(c, 'skipall', 2);
  });
  add('W', 'w4', 8); add('W', 'wd6', 4); add('W', 'wd10', 4); add('W', 'roulette', 8);
  return shuffle(d);
}
function nmSay(room, text, big) {
  const g = room.nm;
  g.log = g.log.concat(text).slice(-3);
  if (big) g.ev = { id: g.ev.id + 1, text: big };
}
const nmAlive = g => g.order.filter(u => !g.out.includes(u) && !g.done.includes(u));
const ORD = ['1st', '2nd', '3rd'];
function nmStep(g, from, n = 1) {
  let i = g.order.indexOf(from);
  while (n > 0) { i = (i + g.direction + g.order.length) % g.order.length; if (!g.out.includes(g.order[i]) && !g.done.includes(g.order[i])) n--; }
  return g.order[i];
}
const nmCur = room => room.nm.cur;
const nmTop = g => g.discard[g.discard.length - 1];
function nmCanPlay(g, c) {
  if (g.pendingDraw) return c.type in NM_DRAW && NM_DRAW[c.type] >= g.pendingDrawType;
  const t = nmTop(g);
  return c.color === 'W' || c.color === g.color || (c.type === 'num' ? t.type === 'num' && c.value === t.value : c.type === t.type);
}
function nmFx(g, type, from, to, n, card) {
  g.fx = g.fx.concat({ id: ++g.fxId, type, from, to, n: n || 1, card: card || null }).slice(-12);
}
function nmTake(g, u) {
  if (!g.deck.length && g.discard.length > 1) g.deck = shuffle(g.discard.splice(0, g.discard.length - 1));
  const c = g.deck.pop();
  if (c) { g.hands[u].push(c); const last = g.fx[g.fx.length - 1]; if (last && last.type === 'draw' && last.to === u && last.open) last.n++; else { nmFx(g, 'draw', null, u); g.fx[g.fx.length - 1].open = true; } }
  return c;
}
function nmMercy(room, u) {
  const g = room.nm;
  if (g.hands[u].length <= 25 || g.out.includes(u) || g.done.includes(u)) return;
  g.out.push(u); g.discard.unshift(...g.hands[u].splice(0));
  nmSay(room, '💀 ' + who(room, u) + ' is OUT by the Mercy rule (more than 25 cards)', '💀 ' + who(room, u) + ' OUT!');
}
function nmClearTimer(room) { if (room.nm) { clearTimeout(room.nm._timer); room.nm._timer = null; } }
const clearNmTimer = nmClearTimer;

function nmStart(room) {
  if (room.order.length < 2) return;
  nmClearTimer(room);
  const g = room.nm = { deck: nmBuildDeck(), discard: [], hands: {}, order: shuffle(room.order), out: [], direction: 1,
    pendingDraw: 0, pendingDrawType: 0, swapPending: null, roulettePending: null, unoOpen: null,
    winner: null, winMsg: '', rankings: [], log: [], ev: { id: 0, text: '' }, done: [], called: {}, fx: [], fxId: 0 };
  nmStopLast(room); room._last = {}; room._press = {};
  g.order.forEach(u => { g.hands[u] = []; for (let i = 0; i < 7; i++) nmTake(g, u); });
  g.fx = [];
  g.discard.push(g.deck.splice(g.deck.findIndex(c => c.type === 'num'), 1)[0]);
  g.color = nmTop(g).color; g.cur = g.order[0];
  room.phase = 'playing'; room.rankings = []; room.lastRoundPoints = null;
  nmSay(room, '🃏 7 cards each. ' + who(room, g.cur) + ' starts', 'Game on!');
  g.dealing = true;
  broadcast(room);
  g._timer = setTimeout(() => { g.dealing = false; nmArm(room); broadcast(room); }, DEAL_MS);
}

function nmRemove(room, t) {
  const g = room.nm;
  if (!g.order.includes(t)) return;
  const wasCur = g.cur === t, next = wasCur ? nmStep(g, t) : g.cur;
  nmSay(room, '🚪 ' + who(room, t) + ' left the game', '🚪 ' + who(room, t) + ' removed');
  g.discard.unshift(...g.hands[t]); delete g.hands[t];
  for (const k of ['swapPending', 'roulettePending', 'unoOpen']) if (g[k] === t) g[k] = null;
  g.order = g.order.filter(u => u !== t); g.out = g.out.filter(u => u !== t);
  room.order = room.order.filter(u => u !== t); delete room.players[t];
  g.done = g.done.filter(u => u !== t); delete g.called[t];
  clearTimeout(room._last[t]); delete room._last[t];
  if (nmCheckEnd(room)) return;
  g.cur = next;
  if (wasCur && !g.dealing) nmArm(room);
  broadcast(room);
}

function dropPlayer(room, t) {
  io.to(room.code).emit('kicked', { uid: t });
  for (const id of io.sockets.adapter.rooms.get(room.code) || []) {
    const so = io.sockets.sockets.get(id);
    if (so && so.uid === t) so.leave(room.code);
  }
  nmRemove(room, t);
  if (!room.players[room.host]) {
    room.host = room.order.find(u => !room.players[u].isBot);
    if (!room.host) { nmClearTimer(room); delete rooms[room.code]; return; }
    broadcast(room);
  }
}

function nmArm(room) {
  const g = room.nm;
  nmClearTimer(room);
  if (g.winner) return;
  const ms = (room.players[g.cur].isBot ? 1800 : 30000) + Math.max(0, (g.revealUntil || 0) - Date.now());
  g.turnDuration = ms / 1000; g.turnDeadline = Date.now() + ms;
  g._timer = setTimeout(() => nmAuto(room), ms);
}

function nmAuto(room) {
  const g = room.nm;
  if (rooms[room.code] !== room || room.phase !== 'playing' || g.winner) return;
  const u = g.cur;
  if (!room.players[u].isBot) nmSay(room, '⏱ ' + who(room, u) + ' ran out of time');
  const color = NM_COLORS.slice().sort((a, b) => g.hands[u].filter(c => c.color === b).length - g.hands[u].filter(c => c.color === a).length)[0];
  if (g.swapPending) return nmHandleSwap(room, u, nmAlive(g).filter(x => x !== u).sort((a, b) => g.hands[a].length - g.hands[b].length)[0]);
  if (g.roulettePending) return nmRoulette(room, u, color);
  const c = g.hands[u].find(x => nmCanPlay(g, x));
  if (c) nmPlayCard(room, u, c.id, color); else nmDraw(room, u);
}

function nmStopLast(room) {
  Object.values(room._last || {}).forEach(clearTimeout);
  room._last = {};
}
function nmCheckEnd(room) {
  const g = room.nm;
  g.order.forEach(u => {
    if (!g.done.includes(u) && !g.out.includes(u) && !g.hands[u].length) {
      g.done.push(u);
      nmSay(room, '🏆 ' + who(room, u) + ' finished ' + (ORD[g.done.length - 1] || ''), '🏆 ' + who(room, u) + ': ' + (ORD[g.done.length - 1] || 'done') + '!');
    }
    nmMercy(room, u);
  });
  const alive = nmAlive(g);
  if (g.done.length < 3 && alive.length > 1) return false;
  if (alive.length === 1 && g.done.length < 3 && (!g.done.length || g.out.length)) g.done.push(alive[0]);
  nmEnd(room);
  return true;
}
function nmPenalty(room, u, why) {
  const g = room.nm;
  for (let i = 0; i < 4; i++) nmTake(g, u);
  delete g.called[u];
  nmSay(room, '🚨 ' + who(room, u) + ' ' + why + ': +4', '🚨 ' + who(room, u) + ' +4 penalty');
}
function nmWatch(room) {
  const g = room.nm;
  nmAlive(g).forEach(u => {
    const one = g.hands[u].length === 1;
    if (!one) { delete g.called[u]; clearTimeout(room._last[u]); delete room._last[u]; return; }
    if (g.called[u] || room._last[u]) return;
    if (room.players[u].isBot && Math.random() < 0.9) { g.called[u] = true; nmSay(room, '☝️ ' + who(room, u) + ': LAST CARD!'); return; }
    room._last[u] = setTimeout(() => {
      delete room._last[u];
      if (room.nm !== g || room.phase !== 'playing' || g.called[u] || !g.hands[u] || g.hands[u].length !== 1) return;
      nmPenalty(room, u, 'forgot LAST CARD');
      if (g.cur === u) return nmFinish(room, u);
      if (!nmCheckEnd(room)) broadcast(room);
    }, 5000);
  });
}
function nmLast(room, u) {
  const g = room.nm;
  if (g.dealing || g.winner || !nmAlive(g).includes(u) || g.called[u] || Date.now() - (room._press[u] || 0) < 2000) return;
  room._press[u] = Date.now();
  const hand = g.hands[u];
  if (hand.length === 1 || (g.cur === u && (hand.length === 2 || hand.some(c => c.type === 'discardall')))) {
    g.called[u] = true; clearTimeout(room._last[u]); delete room._last[u];
    nmSay(room, '☝️ ' + who(room, u) + ': LAST CARD!', '☝️ ' + who(room, u) + ': LAST CARD!');
    return broadcast(room);
  }
  nmPenalty(room, u, 'pressed LAST CARD wrongly');
  if (g.cur === u) return nmFinish(room, u);
  if (!nmCheckEnd(room)) broadcast(room);
}

function nmFinish(room, next) {
  const g = room.nm;
  if (nmCheckEnd(room)) return;
  g.cur = g.out.includes(next) || g.done.includes(next) ? nmStep(g, next) : next;
  nmWatch(room);
  nmArm(room); broadcast(room);
  g.fx.forEach(f => f.open = false);
}

function nmPlayCard(room, u, id, color) {
  const g = room.nm;
  if (g.dealing || g.winner || g.cur !== u || g.swapPending || g.roulettePending) return;
  const hand = g.hands[u], c = hand.find(x => x.id === Number(id));
  if (!c || !nmCanPlay(g, c)) return;
  if (c.color === 'W' && !NM_COLORS.includes(color)) return;
  g.unoOpen = null;
  hand.splice(hand.indexOf(c), 1);
  g.discard.push(c);
  nmFx(g, 'play', u, null, 1, c);
  g.color = c.color !== 'W' ? c.color : color;
  if (c.type === 'discardall') {
    const same = hand.filter(x => x.color === c.color);
    g.hands[u] = hand.filter(x => x.color !== c.color);
    g.discard.splice(g.discard.length - 1, 0, ...same);
  }
  if (c.type === 'rev' || (c.type === 'w4' && c.color === 'W')) g.direction *= -1;
  let next = nmStep(g, u);
  if (c.type === 'skip') next = nmStep(g, u, 2);
  if (c.type === 'skipall' || (c.type === 'rev' && nmAlive(g).length === 2)) next = u;
  if (NM_DRAW[c.type]) { g.pendingDraw += NM_DRAW[c.type]; g.pendingDrawType = NM_DRAW[c.type]; }
  if (c.type === 'roulette') {
    const t = next;
    let x, n = 0;
    const shown = [];
    do { x = nmTake(g, t); if (x) { n++; shown.push(x); } } while (x && x.color !== color && g.hands[t].length <= 25);
    /* everyone watches these cards open one by one, the game waits meanwhile */
    g.reveal = { id: (g.reveal ? g.reveal.id : 0) + 1, to: t, color, cards: shown };
    g.revealUntil = Date.now() + shown.length * Math.min(450, 7000 / n) + 1800;
    nmSay(room, '🎡 ' + who(room, t) + ' drew ' + n + ' cards looking for ' + NM_NAME[color]);
    next = nmStep(g, t);
  }
  const label = c.type === 'num' ? c.value : { skip: 'Skip', rev: 'Reverse', d2: '+2', w4: c.color === 'W' ? 'Reverse +4' : '+4', wd6: '+6', wd10: '+10', skipall: 'Skip Everyone', discardall: 'Discard All', roulette: 'Color Roulette' }[c.type];
  nmSay(room, who(room, u) + ' played ' + (NM_NAME[c.color] || 'Wild') + ' ' + label,
    g.pendingDraw && NM_DRAW[c.type] ? '🔥 Stack +' + g.pendingDraw : c.type === 'num' ? '' : String(label));
  if (c.type === 'num' && g.hands[u].length) {
    if (c.value === 7) { g.swapPending = u; next = u; }
    if (c.value === 0) {
      const a = nmAlive(g), old = {};
      a.forEach(x => old[x] = g.hands[x]);
      a.forEach(x => { g.hands[nmStep(g, x)] = old[x]; nmFx(g, 'pass', x, nmStep(g, x), Math.min(old[x].length, 6)); });
      g.unoOpen = null;
      nmSay(room, '🔄 0 played: every hand moves on', '🔄 Hands passed!');
    }
  }
  nmFinish(room, next);
}

function nmDraw(room, u) {
  const g = room.nm;
  if (g.winner || g.cur !== u || g.swapPending || g.roulettePending) return;
  if (g.dealing) return;
  g.unoOpen = null;
  if (!g.pendingDraw && g.hands[u].some(c => nmCanPlay(g, c))) {
    nmTake(g, u);
    nmSay(room, '📥 ' + who(room, u) + ' drew 1 card');
    return nmFinish(room, nmStep(g, u));
  }
  if (g.pendingDraw) {
    const n = g.pendingDraw;
    while (g.pendingDraw) { nmTake(g, u); g.pendingDraw--; }
    g.pendingDrawType = 0;
    nmSay(room, '📥 ' + who(room, u) + ' drew ' + n + ' cards', '📥 ' + who(room, u) + ' +' + n);
    return nmFinish(room, nmStep(g, u));
  }
  let c, n = 0;
  do { c = nmTake(g, u); if (c) n++; } while (c && !nmCanPlay(g, c) && g.hands[u].length <= 25);
  nmSay(room, '📥 ' + who(room, u) + ' drew ' + n + ' card(s)');
  nmFinish(room, c && nmCanPlay(g, c) ? u : nmStep(g, u));
}

function nmHandleSwap(room, u, t) {
  const g = room.nm;
  if (g.winner || g.swapPending !== u || t === u || !nmAlive(g).includes(t)) return;
  [g.hands[u], g.hands[t]] = [g.hands[t], g.hands[u]];
  g.swapPending = null;
  nmFx(g, 'pass', u, t, Math.min(g.hands[t].length, 6)); nmFx(g, 'pass', t, u, Math.min(g.hands[u].length, 6));
  nmSay(room, '🔁 ' + who(room, u) + ' swapped hands with ' + who(room, t), '🔁 Swap!');
  nmFinish(room, nmStep(g, u));
}

function nmRoulette(room, u, color) {
  const g = room.nm;
  if (g.winner || g.roulettePending !== u || !NM_COLORS.includes(color)) return;
  let c, n = 0;
  do { c = nmTake(g, u); if (c) n++; } while (c && c.color !== color && g.hands[u].length <= 25);
  g.color = color; g.roulettePending = null; g.unoOpen = null;
  nmSay(room, '🎡 ' + who(room, u) + ' chose ' + NM_NAME[color] + ' and drew ' + n + ' cards', '🎡 +' + n);
  nmFinish(room, nmStep(g, u));
}

function nmUno(room, u) {
  const g = room.nm, t = g.unoOpen;
  if (g.winner || !t || !g.order.includes(u) || g.out.includes(u)) return;
  g.unoOpen = null;
  if (t === u) nmSay(room, '☝️ ' + who(room, u) + ': LAST CARD!', '☝️ LAST CARD!');
  else { nmTake(g, t); nmTake(g, t); nmSay(room, '🚨 ' + who(room, u) + ' caught ' + who(room, t) + ': +2', '🚨 Caught!'); nmMercy(room, t); }
  broadcast(room);
}

function nmEnd(room) {
  nmClearTimer(room); nmStopLast(room);
  const g = room.nm, rest = nmAlive(g).filter(u => !g.done.includes(u)).sort((a, b) => g.hands[a].length - g.hands[b].length);
  g.rankings = [...g.done, ...rest, ...g.out.slice().reverse()];
  const w = g.winner = g.rankings[0];
  room.lastRoundPoints = {};
  g.rankings.forEach(u => {
    const i = g.done.indexOf(u), p = i < 0 ? 0 : [1000, 600, 400][i];
    room.lastRoundPoints[u] = p;
    room.players[u].points += p;
  });
  g.winMsg = g.done.slice(0, 3).map((u, i) => ORD[i] + ': ' + who(room, u)).join(' · ');
  room.rankings = g.rankings; room.phase = 'scored';
  nmSay(room, '🏆 ' + g.winMsg, '🏆 ' + who(room, w) + ' wins!');
  broadcast(room);
}

function nmClientState(room, uid) {
  const { deck, discard, hands, _timer, ...pub } = room.nm;
  return { ...pub, top: nmTop(room.nm), deckCount: deck.length, hand: hands[uid] || [],
    handCounts: Object.fromEntries(room.nm.order.map(u => [u, hands[u].length])),
    roundNumber: room.roundNumber || 1, lastRoundPoints: room.lastRoundPoints };
}

/* forget rooms nobody has been connected to for 30 minutes */
setInterval(() => {
  for (const [code, room] of Object.entries(rooms)) {
    if ((io.sockets.adapter.rooms.get(code) || new Set()).size) room.idle = 0;
    else if (!room.idle) room.idle = Date.now();
    else if (Date.now() - room.idle > 30 * 60000) delete rooms[code];
  }
}, 60000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Sola Chitthi running on port ${PORT}`);
});
