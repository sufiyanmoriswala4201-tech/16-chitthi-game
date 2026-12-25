/* DRAW & GUESS: 2-10 real players */
module.exports = ({ io, rooms, broadcast }) => {
  const EN = 'apple,house,tree,car,fish,sun,moon,star,cat,dog,ball,book,chair,clock,umbrella,banana,pizza,rocket,robot,camera,guitar,ladder,bridge,castle,dragon,volcano,rainbow,glasses,pencil,scissors,candle,kite,snake,elephant,giraffe,penguin,butterfly,spider,bicycle,airplane,train,boat,mountain,island,crown,key,phone,laptop,ice cream,birthday cake,football,snowman,toothbrush,mirror,pillow,ghost,pirate,treasure,lighthouse,parachute'.split(',');
  const HI = 'samosa,jalebi,pani puri,chai,roti,dhokla,fafda,paratha,ladoo,kulfi,aam,kela,gajar,pyaz,mirchi,patang,diya,rangoli,pichkari,dholak,bansuri,tabla,charpai,matka,belan,jhadu,chappal,pagdi,chashma,ghadi,rickshaw,haathi,sher,bandar,mor,machli,billi,kutta,oont,saanp,ghar,mandir,taj mahal,suraj,chand,pahad,nadi,badal,baarish,shaadi,dulha,cricket,gilli danda,kite festival,garba,dandiya,chulha,lota,tokri,nimbu'.split(',');
  const CHALLENGE = { one: 'Only ONE line', mono: 'Black colour only', flip: 'Canvas is upside down', thick: 'Fat brush only', fast: 'Only 45 seconds' };
  const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v');
  const close = (a, b) => {
    if (Math.abs(a.length - b.length) > 1 || b.length < 4) return false;
    let i = 0; while (a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  };
  const name = (room, u) => room.players[u].name;
  const say = (g, text, kind) => { g.chat = g.chat.concat({ text, kind: kind || '' }).slice(-8); };
  const emit = (room, ev, data, skip) => {
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) { const s = io.sockets.sockets.get(id); if (s && s.uid !== skip) s.emit(ev, data); }
  };
  function wait(room, ms, fn) {
    const g = room.dg;
    clearTimeout(room._dt);
    g.deadline = Date.now() + ms; g.duration = ms / 1000;
    room._dt = setTimeout(() => { if (rooms[room.code] === room && room.dg === g && room.phase === 'playing') fn(); }, ms);
  }

  function start(room) {
    const order = room.order.filter(u => !room.players[u].isBot);
    if (order.length < 2 || order.length > 10) return;
    clearTimeout(room._dt); clearInterval(room._dh);
    room.dg = { order: mix(order), i: -1, round: 1, rounds: order.length > 6 ? 2 : 3, used: [], scores: Object.fromEntries(order.map(u => [u, 0])), chat: [], ops: [], rankings: [] };
    room.phase = 'playing'; room.rankings = []; room.lastRoundPoints = null;
    nextTurn(room);
  }
  function nextTurn(room) {
    const g = room.dg;
    clearInterval(room._dh);
    if (++g.i >= g.order.length) { g.i = 0; g.round++; }
    if (g.round > g.rounds || g.order.length < 2) return end(room);
    const pool = list => mix(list.filter(w => !g.used.includes(w)))[0] || mix(list)[0];
    const mine = room.dgWords && room.dgWords.length >= 3 ? room.dgWords : null;
    Object.assign(g, { drawer: g.order[g.i], step: 'choose', word: null, mask: '', guessed: {}, ops: [],
      choices: mine ? mix(mine).slice(0, 3) : [pool(EN), pool(HI), pool(Math.random() < 0.5 ? EN : HI)],
      challenge: Math.random() < 0.35 ? mix(Object.keys(CHALLENGE))[0] : null });
    say(g, '✏️ ' + name(room, g.drawer) + ' is choosing a word', 'info');
    emit(room, 'dgSync', []);
    wait(room, 15000, () => choose(room, g.drawer, 0));
    broadcast(room);
  }
  function choose(room, u, i) {
    const g = room.dg;
    if (!g || g.step !== 'choose' || g.drawer !== u || !g.choices[i]) return;
    g.word = g.choices[i]; g.used.push(g.word); g.step = 'draw';
    g.mask = g.word.replace(/[^ ]/g, '_');
    const secs = g.challenge === 'fast' ? 45 : 80;
    wait(room, secs * 1000, () => reveal(room));
    let hints = 0;
    room._dh = setInterval(() => {
      const hidden = [...g.mask].map((c, k) => c === '_' ? k : -1).filter(k => k >= 0);
      if (g.step !== 'draw' || hints++ >= 2 || hidden.length < 3) return clearInterval(room._dh);
      const k = mix(hidden)[0];
      g.mask = g.mask.slice(0, k) + g.word[k] + g.mask.slice(k + 1);
      broadcast(room);
    }, secs * 1000 / 3);
    broadcast(room);
  }
  function guess(room, u, text) {
    const g = room.dg;
    text = String(text || '').trim().slice(0, 30);
    if (!g || room.phase !== 'playing' || !text || !g.order.includes(u)) return;
    const knows = u === g.drawer || g.guessed[u];
    const a = norm(text), b = g.word ? norm(g.word) : '';
    if (g.step === 'draw' && knows && (a.includes(b) || close(a, b))) return;
    if (g.step === 'draw' && !knows) {
      if (a === b) {
        const left = Math.max(0, g.deadline - Date.now()) / (g.duration * 1000);
        g.guessed[u] = Math.round(100 + 400 * left);
        g.scores[u] += g.guessed[u]; g.scores[g.drawer] += 100;
        say(g, '✅ ' + name(room, u) + ' guessed it! +' + g.guessed[u], 'ok');
        if (g.order.every(x => x === g.drawer || g.guessed[x])) return reveal(room);
        return broadcast(room);
      }
      if (close(a, b)) {
        for (const id of io.sockets.adapter.rooms.get(room.code) || []) { const s = io.sockets.sockets.get(id); if (s && s.uid === u) s.emit('dgClose', text); }
        return;
      }
    }
    say(g, name(room, u) + ': ' + text);
    broadcast(room);
  }
  function reveal(room) {
    const g = room.dg;
    clearInterval(room._dh);
    g.step = 'reveal'; g.mask = g.word;
    say(g, '📢 The word was ' + g.word.toUpperCase(), 'info');
    wait(room, 5000, () => nextTurn(room));
    broadcast(room);
  }
  function end(room) {
    const g = room.dg;
    clearTimeout(room._dt); clearInterval(room._dh);
    g.rankings = g.order.slice().sort((a, b) => g.scores[b] - g.scores[a]);
    room.lastRoundPoints = {};
    g.rankings.forEach(u => { room.lastRoundPoints[u] = g.scores[u]; room.players[u].points += g.scores[u]; });
    room.rankings = g.rankings; room.phase = 'scored';
    broadcast(room);
  }
  function op(room, u, o) {
    const g = room.dg;
    if (!g || g.step !== 'draw' || g.drawer !== u || !o || g.ops.length > 800) return;
    if (o.t === 'clear') { if (g.challenge === 'one') return; g.ops = []; return emit(room, 'dgSync', g.ops); }
    if (o.t === 'undo') { if (g.challenge === 'one') return; g.ops.pop(); return emit(room, 'dgSync', g.ops); }
    if (!/^#[0-9a-f]{6}$/i.test(o.c) || !['s', 'f'].includes(o.t)) return;
    if (g.challenge === 'mono' && o.c !== '#000000' && o.c !== '#ffffff') return;
    const last = g.ops[g.ops.length - 1];
    if (g.challenge === 'one' && (o.t === 'f' || (last && last.id !== o.id))) return;
    const p = (Array.isArray(o.p) ? o.p : []).slice(0, 60).map(q => [Number(q[0]) || 0, Number(q[1]) || 0]);
    if (!p.length) return;
    const clean = { t: o.t, id: Number(o.id), c: o.c, w: Math.min(48, Math.max(2, Number(o.w) || 6)), p };
    if (last && o.t === 's' && last.id === clean.id) { if (last.p.length < 3000) last.p.push(...p); } else g.ops.push({ ...clean, p: p.slice() });
    emit(room, 'dgOp', clean, u);
  }
  function drop(room, t) {
    const g = room.dg;
    if (!g || room.phase !== 'playing' || !room.players[t]) return;
    const k = g.order.indexOf(t), wasDrawer = g.drawer === t;
    say(g, '🚪 ' + name(room, t) + ' left', 'info');
    io.to(room.code).emit('kicked', { uid: t });
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) { const s = io.sockets.sockets.get(id); if (s && s.uid === t) s.leave(room.code); }
    if (k >= 0) { g.order.splice(k, 1); delete g.scores[t]; if (k <= g.i) g.i--; }
    room.order = room.order.filter(u => u !== t); delete room.players[t];
    if (!room.players[room.host]) room.host = room.order.find(u => !room.players[u].isBot);
    if (!room.host) { clearTimeout(room._dt); clearInterval(room._dh); delete rooms[room.code]; return; }
    if (g.order.length < 2) return end(room);
    if (wasDrawer) return nextTurn(room);
    if (g.step === 'draw' && g.order.every(x => x === g.drawer || g.guessed[x])) return reveal(room);
    broadcast(room);
  }
  function view(room, u) {
    const { ops, used, choices, word, ...pub } = room.dg;
    const knows = u === pub.drawer || pub.guessed && pub.guessed[u] || pub.step === 'reveal' || room.phase === 'scored';
    return { ...pub, word: knows ? word : null, choices: u === pub.drawer && pub.step === 'choose' ? choices : null, challengeText: CHALLENGE[pub.challenge] || '' };
  }
  function socket(s) {
    const on = (ev, fn) => s.on(ev, d => { const r = d && rooms[d.code]; if (r && r.gameType === 'draw' && r.players[d.uid]) fn(r, d); });
    on('dgChoose', (r, d) => choose(r, d.uid, d.i));
    on('dgGuess', (r, d) => guess(r, d.uid, d.text));
    on('dgOp', (r, d) => op(r, d.uid, d.op));
    on('dgSync', r => { if (r.dg) s.emit('dgSync', r.dg.ops); });
    on('dgReact', (r, d) => { if (['😂', '🔥', '👏', '😮', '❤️'].includes(d.e)) emit(r, 'dgReact', d.e); });
    on('dgWords', (r, d) => {
      if (r.host !== d.uid || r.phase !== 'lobby') return;
      r.dgWords = String(d.words || '').split(',').map(w => w.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').slice(0, 20)).filter(Boolean).slice(0, 100);
      s.emit('dgWordsSaved', r.dgWords.length);
    });
  }
  return { start, drop, view, socket };
};
