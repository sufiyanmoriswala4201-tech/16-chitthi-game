const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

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
    gameType: room.gameType || 'chitthi',
    order: room.order,
    players: room.players,
    roundNumber: room.roundNumber || 1,
    lastRoundPoints: room.lastRoundPoints || null,
    serverNow: Date.now(),
    botCount: room.order.filter(u => room.players[u] && room.players[u].isBot).length
  };

  if (room.gameType === 'nomercy' && room.nm) {
    return { ...base, nm: nmClientState(room, uid) };
  }

  const S = computeState(room);
  return {
    ...base,
    names: room.names,
    starter: room.starter,
    seed: room.seed,
    layout: room.layout,
    stage: S.stage,
    cur: S.cur,
    turnNext: S.next,
    winner: S.winner,
    winningType: S.winningType,
    hands: S.hands,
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
  const v = hand[Math.floor(Math.random() * hand.length)];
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
      const trimmedName = String(name).trim();
      const trimmedChit = String(chit).trim();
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
      if (room.order.length >= 10) return cb({ ok: false, error: 'Room is full (max 10 players)' });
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
    if (gameType !== 'chitthi' && gameType !== 'nomercy') return cb && cb({ ok: false });
    room.gameType = gameType;
    cb && cb({ ok: true });
    broadcast(room);
  });

  socket.on('removePlayer', ({ uid, code, targetUid }, cb) => {
    const room = rooms[code];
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
    if (room.order.length >= 10) return cb && cb({ ok: false, error: 'Room is full' });

    const botCount = room.order.filter(u => room.players[u] && room.players[u].isBot).length;
    if (botCount >= 3) return cb && cb({ ok: false, error: 'Max 3 bots' });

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

    if (room.gameType === 'nomercy') {
      if (n < 2) return;
      nmStart(room);
      return;
    }

    if (n < 4) return;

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

    startPickWindow(room);
    broadcast(room);
    scheduleBotPicks(room);
  });
  socket.on('pick', ({ uid, code, chit }) => {
    const room = rooms[code];
    if (!room || room.phase !== 'scatter') return;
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

  socket.on('nextRound', ({ uid, code }) => {
    const room = rooms[code];
    if (!room || room.host !== uid || room.phase !== 'scored') return;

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
    broadcast(room);
  });
  socket.on('nmPlay', ({ uid, code, cardId, color }, cb) => {
    const room = rooms[code];
    if (!room || room.gameType !== 'nomercy' || !room.nm) return;
    if (room.nm.winner) return;
    if (nmCur(room) !== uid) return;
    if (room.nm.swapPending) return;
    nmPlayCard(room, uid, cardId, color);
    cb && cb({ ok: true });
  });

  socket.on('nmDraw', ({ uid, code }, cb) => {
    const room = rooms[code];
    if (!room || room.gameType !== 'nomercy' || !room.nm) return;
    if (room.nm.winner) return;
    if (nmCur(room) !== uid) return;
    if (room.nm.swapPending) return;
    nmClearTimer(room);
    const nm = room.nm;
    if (nm.pendingDraw > 0) {
      nmDrawCards(room, uid, nm.pendingDraw);
      nm.pendingDraw = 0;
      nm.pendingDrawType = 0;
      nm.curIdx = nmNextIdx(room, 1);
      nmStartTurn(room);
    } else {
      if (nm.drawn) { cb && cb({ ok: false }); return; }
      nmDrawCards(room, uid, 1);
      nm.drawn = true;
      const drawn = nm.hands[uid][nm.hands[uid].length - 1];
      nm.drawnCard = drawn;
      // Auto-play if playable
      const top = nm.discard[nm.discard.length - 1];
      if (nmPlayable(drawn, top, nm.color, 0)) {
        // wait for player to click it
        broadcast(room);
      } else {
        nm.curIdx = nmNextIdx(room, 1);
        nmStartTurn(room);
      }
    }
    cb && cb({ ok: true });
  });

  socket.on('nmSwap', ({ uid, code, targetUid }) => {
    const room = rooms[code];
    if (!room || room.gameType !== 'nomercy' || !room.nm) return;
    nmHandleSwap(room, uid, targetUid);
  });
});

/* ===== NO MERCY ===== */
const NM_COLORS = ['R', 'G', 'B', 'Y'];
const NM_DRAW_VAL = { d2: 2, w4: 4, wd6: 6, wd10: 10 };
let nmIdCounter = 0;

function nmCard(color, type, value) {
  return { id: ++nmIdCounter, color, type, value: value || 0 };
}

function nmBuildDeck() {
  const d = [];
  for (const c of NM_COLORS) {
    d.push(nmCard(c, 'num', 0));
    for (let v = 1; v <= 9; v++) { d.push(nmCard(c, 'num', v)); d.push(nmCard(c, 'num', v)); }
    d.push(nmCard(c, 'skip')); d.push(nmCard(c, 'skip'));
    d.push(nmCard(c, 'rev')); d.push(nmCard(c, 'rev'));
    d.push(nmCard(c, 'd2')); d.push(nmCard(c, 'd2'));
    d.push(nmCard(c, 'wd6'));
    d.push(nmCard(c, 'wd10'));
    d.push(nmCard(c, 'discardall'));
  }
  for (let i = 0; i < 4; i++) {
    d.push(nmCard('W', 'w'));
    d.push(nmCard('W', 'w4'));
    d.push(nmCard('W', 'skipall'));
    d.push(nmCard('W', 'roulette'));
  }
  return d;
}

function nmShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function nmIsWild(c) { return c.color === 'W' || c.type === 'wd6' || c.type === 'wd10'; }
function nmIsDraw(c) { return c.type === 'd2' || c.type === 'w4' || c.type === 'wd6' || c.type === 'wd10'; }

function nmPlayable(card, top, color, pendingDraw) {
  if (pendingDraw > 0) {
    if (!nmIsDraw(card)) return false;
    return NM_DRAW_VAL[card.type] >= NM_DRAW_VAL[pendingDraw];
  }
  if (nmIsWild(card)) return true;
  if (card.color === color) return true;
  if (card.type === 'num' && top.type === 'num' && card.value === top.value) return true;
  if (card.type === top.type && card.type !== 'num') return true;
  return false;
}

function nmCur(room) { return room.nm.order[room.nm.curIdx]; }

function nmNextIdx(room, steps) {
  const n = room.nm.order.length;
  return ((room.nm.curIdx + room.nm.direction * steps) % n + n) % n;
}

function nmDrawCards(room, uid, count) {
  const hand = room.nm.hands[uid] || [];
  for (let i = 0; i < count; i++) {
    if (room.nm.deck.length === 0) nmReshuffle(room);
    if (room.nm.deck.length === 0) break;
    hand.push(room.nm.deck.pop());
  }
}

function nmReshuffle(room) {
  const top = room.nm.discard.pop();
  room.nm.deck = nmShuffle(room.nm.discard);
  room.nm.discard = [top];
}

function nmClearTimer(room) {
  if (room.nm && room.nm._timer) {
    clearTimeout(room.nm._timer);
    room.nm._timer = null;
  }
}

function nmStart(room) {
  const n = room.order.length;
  if (n < 2) return;
  nmClearTimer(room);
  if (room._nmTimer) { clearTimeout(room._nmTimer); room._nmTimer = null; }

  const deck = nmShuffle(nmBuildDeck());
  const hands = {};
  for (const u of room.order) hands[u] = deck.splice(0, 7);

  let top;
  do {
    top = deck.pop();
  } while (top.color === 'W' || top.type !== 'num');

  room.nm = {
    deck, discard: [top], hands,
    order: room.order.slice(),
    direction: 1, curIdx: 0, color: top.color,
    pendingDraw: 0, pendingDrawType: 0,
    drawn: false, drawnCard: null,
    winner: null, winMsg: '',
    swapPending: null, roulettePending: null,
    rankings: [],
    turnDeadline: 0, turnDuration: 0,
    moveCount: 0, startedAt: Date.now(),
    _timer: null
  };
  room.phase = 'playing';
  room.rankings = [];
  room.lastRoundPoints = null;
  room.winMsg = '';
  broadcast(room);
  nmStartTurn(room);
}

function nmStartTurn(room) {
  nmClearTimer(room);
  const nm = room.nm;
  if (!nm) return;

  // Handle roulette: target draws until they get the chosen color
  if (nm.roulettePending) {
    const target = nm.roulettePending.uid;
    const color = nm.roulettePending.color;
    nm.roulettePending = null;
    const hand = nm.hands[target] || [];
    let got = null;
    let safety = 0;
    while (safety++ < 60) {
      if (nm.deck.length === 0) nmReshuffle(room);
      if (nm.deck.length === 0) break;
      const c = nm.deck.pop();
      hand.push(c);
      if (c.color === color) { got = c; break; }
    }
    if (got) {
      nmPlayCard(room, target, got.id, null, true);
      return;
    }
  }

  nm.drawn = false;
  nm.drawnCard = null;

  // Mercy rule: 25+ cards = out
  const active = nm.order.filter(u => (nm.hands[u] || []).length < 25);
  if (active.length === 1) {
    nmWin(room, active[0], 'mercy');
    return;
  }
  if (active.length < nm.order.length) {
    const removed = nm.order.filter(u => !active.includes(u));
    nm.order = active;
    if (nm.curIdx >= nm.order.length) nm.curIdx = 0;
    while ((nm.hands[nmCur(room)] || []).length >= 25) {
      nm.curIdx = nmNextIdx(room, 1);
    }
  }

  const uid = nmCur(room);
  const hand = nm.hands[uid] || [];
  const top = nm.discard[nm.discard.length - 1];

  if (hand.length === 0) { nmWin(room, uid, 'empty'); return; }

  // Auto-draw until playable (only if no pending draw)
  if (nm.pendingDraw === 0) {
    let hasPlay = hand.some(c => nmPlayable(c, top, nm.color, 0));
    let safety = 0;
    while (!hasPlay && safety++ < 60) {
      if (nm.deck.length === 0) nmReshuffle(room);
      if (nm.deck.length === 0) break;
      const c = nm.deck.pop();
      hand.push(c);
      if (nmPlayable(c, top, nm.color, 0)) hasPlay = true;
    }
    if (hand.length >= 25) { nmStartTurn(room); return; }
  }

  const dur = 25;
  nm.turnDuration = dur;
  nm.turnDeadline = Date.now() + dur * 1000;
  nm._timer = setTimeout(() => nmAutoPass(room), dur * 1000);
  broadcast(room);
  nmScheduleBot(room);
}

function nmAutoPass(room) {
  const nm = room.nm;
  if (!nm || nm.winner) return;
  const uid = nmCur(room);
  if (nm.pendingDraw > 0) {
    nmDrawCards(room, uid, nm.pendingDraw);
    nm.pendingDraw = 0;
    nm.pendingDrawType = 0;
  } else {
    nmDrawCards(room, uid, 1);
  }
  nm.curIdx = nmNextIdx(room, 1);
  nmStartTurn(room);
}

function nmPlayCard(room, uid, cardId, chosenColor, force) {
  const nm = room.nm;
  if (!nm || nm.winner) return;
  const hand = nm.hands[uid] || [];
  const idx = hand.findIndex(c => c.id === Number(cardId));
  if (idx < 0) return;
  const card = hand[idx];
  const top = nm.discard[nm.discard.length - 1];
  if (!force && !nmPlayable(card, top, nm.color, nm.pendingDraw)) return;
  if (card.color === 'W' && !chosenColor) return;

  hand.splice(idx, 1);
  nm.discard.push(card);
  if (chosenColor) nm.color = chosenColor;
  else if (card.color !== 'W') nm.color = card.color;

  const n = nm.order.length;
  let nextSteps = 1;
  let extraTurn = false;
  let pause = false;

  switch (card.type) {
    case 'skip': nextSteps = 2; break;
    case 'rev': nm.direction *= -1; nextSteps = 1; break;
    case 'd2': nm.pendingDraw = 2; nm.pendingDrawType = 2; break;
    case 'w4': nm.pendingDraw = 4; nm.pendingDrawType = 4; break;
    case 'wd6': nm.pendingDraw = 6; nm.pendingDrawType = 6; break;
    case 'wd10': nm.pendingDraw = 10; nm.pendingDrawType = 10; break;
    case 'skipall': extraTurn = true; nextSteps = 0; break;
    case 'discardall': {
      const clr = card.color;
      const same = hand.filter(c => c.color === clr);
      for (const c of same) { hand.splice(hand.indexOf(c), 1); nm.discard.push(c); }
      break;
    }
    case 'roulette':
      nm.roulettePending = { uid: nm.order[nmNextIdx(room, 1)], color: chosenColor };
      break;
    case 'num':
      if (card.value === 7) { nm.swapPending = uid; pause = true; }
      else if (card.value === 0) {
        const hands = {};
        for (const u of nm.order) hands[u] = nm.hands[u];
        for (let i = 0; i < n; i++) {
          const from = nm.order[i];
          const to = nm.order[((i + nm.direction) % n + n) % n];
          nm.hands[to] = hands[from];
        }
      }
      break;
  }

  nm.drawn = false;
  nm.drawnCard = null;

  if (hand.length === 0) { nmWin(room, uid, 'empty'); return; }
  if (pause) { broadcast(room); return; }
  if (!extraTurn) nm.curIdx = nmNextIdx(room, nextSteps);
  nmStartTurn(room);
}

function nmHandleSwap(room, uid, targetUid) {
  const nm = room.nm;
  if (!nm || nm.swapPending !== uid) return;
  if (!nm.hands[targetUid]) return;
  const tmp = nm.hands[uid];
  nm.hands[uid] = nm.hands[targetUid];
  nm.hands[targetUid] = tmp;
  nm.swapPending = null;
  nm.curIdx = nmNextIdx(room, 1);
  nmStartTurn(room);
}

function nmWin(room, uid, reason) {
  nmClearTimer(room);
  if (room._nmTimer) { clearTimeout(room._nmTimer); room._nmTimer = null; }
  const nm = room.nm;
  nm.winner = uid;
  nm.winMsg = reason === 'mercy'
    ? room.players[uid].name + ' is the last one standing!'
    : room.players[uid].name + ' played their last card!';

  const rest = room.order.filter(u => u !== uid);
  rest.sort((a, b) => (nm.hands[a] || []).length - (nm.hands[b] || []).length);
  nm.rankings = [uid, ...rest];
  room.rankings = nm.rankings;
  room.phase = 'scored';

  const N = room.order.length;
  const pts = POINTS_TABLE[N] || [];
  const earned = {};
  nm.rankings.forEach((u, i) => {
    const p = pts[i] || 0;
    earned[u] = p;
    room.players[u].points = (room.players[u].points || 0) + p;
  });
  nm.lastRoundPoints = earned;
  room.lastRoundPoints = earned;

  broadcast(room);
}

function nmScheduleBot(room) {
  const nm = room.nm;
  if (!nm || nm.winner) return;
  const uid = nmCur(room);
  if (!room.players[uid] || !room.players[uid].isBot) return;
  if (room._nmTimer) return;
  room._nmTimer = setTimeout(() => {
    room._nmTimer = null;
    nmBotMove(room);
  }, 900 + Math.random() * 900);
}

function nmBotMove(room) {
  const nm = room.nm;
  if (!nm || nm.winner || room.phase !== 'playing') return;
  const uid = nmCur(room);
  if (!room.players[uid] || !room.players[uid].isBot) return;

  const hand = nm.hands[uid] || [];
  const top = nm.discard[nm.discard.length - 1];
  const playable = hand.filter(c => nmPlayable(c, top, nm.color, nm.pendingDraw));

  if (playable.length === 0) {
    if (nm.pendingDraw > 0) {
      nmDrawCards(room, uid, nm.pendingDraw);
      nm.pendingDraw = 0;
      nm.pendingDrawType = 0;
    } else {
      nmDrawCards(room, uid, 1);
    }
    nm.curIdx = nmNextIdx(room, 1);
    nmStartTurn(room);
    return;
  }

  let choice;
  if (nm.pendingDraw > 0) {
    choice = playable.reduce((a, b) => NM_DRAW_VAL[a.type] > NM_DRAW_VAL[b.type] ? a : b);
  } else {
    const nonWild = playable.filter(c => !nmIsWild(c));
    choice = nonWild.length ? nonWild[Math.floor(Math.random() * nonWild.length)] : playable[0];
  }

  let chosenColor = null;
  if (nmIsWild(choice)) {
    const counts = {};
    hand.forEach(c => { if (c.color !== 'W') counts[c.color] = (counts[c.color] || 0) + 1; });
    const cols = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    chosenColor = cols[0] || NM_COLORS[Math.floor(Math.random() * 4)];
  }

  if (choice.type === 'num' && choice.value === 7) {
    const others = nm.order.filter(u => u !== uid);
    const target = others.reduce((a, b) => (nm.hands[a] || []).length < (nm.hands[b] || []).length ? a : b);
    nmPlayCard(room, uid, choice.id, chosenColor);
    if (nm.swapPending === uid) {
      nm.swapPending = null;
      const tmp = nm.hands[uid];
      nm.hands[uid] = nm.hands[target];
      nm.hands[target] = tmp;
      nm.curIdx = nmNextIdx(room, 1);
      nmStartTurn(room);
    }
    return;
  }

  nmPlayCard(room, uid, choice.id, chosenColor);
}

function nmClientState(room, uid) {
  const nm = room.nm;
  if (!nm) return null;
  const top = nm.discard[nm.discard.length - 1] || null;
  return {
    deckCount: nm.deck.length,
    top, color: nm.color, direction: nm.direction,
    curIdx: nm.curIdx, cur: nm.order[nm.curIdx],
    order: nm.order.slice(),
    handCounts: Object.fromEntries(nm.order.map(u => [u, (nm.hands[u] || []).length])),
    hand: (nm.hands[uid] || []).slice(),
    pendingDraw: nm.pendingDraw,
    pendingDrawType: nm.pendingDrawType,
    swapPending: nm.swapPending,
    roulettePending: nm.roulettePending,
    winner: nm.winner, winMsg: nm.winMsg,
    rankings: (nm.rankings || []).slice(),
    turnDeadline: nm.turnDeadline,
    turnDuration: nm.turnDuration,
    roundNumber: room.roundNumber || 1,
    lastRoundPoints: room.lastRoundPoints
  };
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Sola Chitthi running on port ${PORT}`);
});
