/* IMPOSTER WORD: 4-10 players + an optional word host */
module.exports = ({ io, rooms, broadcast }) => {
  const PAIRS = ('Chai:Coffee,Soda:Lassi,Dhokla:Khaman,Samosa:Kachori,Pizza:Burger,Jalebi:Gulab Jamun,Roti:Paratha,Pani Puri:Bhel,Ice Cream:Kulfi,Butter:Cheese,Mango:Papaya,Apple:Pear,Banana:Pineapple,Lemon:Orange,Potato:Tomato,Onion:Garlic,Milk:Curd,Sugar:Salt,Honey:Jam,Bread:Toast,' +
    'Dosa:Uttapam,Idli:Medu Vada,Biryani:Pulao,Noodles:Pasta,Momos:Spring Roll,Popcorn:Chips,Chocolate:Toffee,Cake:Pastry,Juice:Milkshake,Water:Coconut Water,Cat:Dog,Lion:Tiger,Horse:Donkey,Cow:Buffalo,Goat:Sheep,Rabbit:Squirrel,Crow:Pigeon,Parrot:Peacock,Frog:Lizard,Snake:Worm,' +
    'Elephant:Camel,Monkey:Gorilla,Fish:Crocodile,Bee:Butterfly,Ant:Cockroach,Sun:Moon,Rain:Snow,River:Sea,Mountain:Hill,Forest:Garden,Desert:Beach,Cloud:Fog,Star:Planet,Fire:Smoke,Rose:Lotus,Car:Jeep,Bike:Scooter,Bus:Train,Aeroplane:Helicopter,Ship:Boat,Auto Rickshaw:Taxi,' +
    'Cycle:Skateboard,Truck:Tractor,Metro:Tram,Rocket:Satellite,School:College,Temple:Mosque,Hospital:Medical Store,Hotel:Restaurant,Mall:Market,Park:Zoo,Cinema:Theatre,Library:Book Shop,Bank:ATM,Airport:Railway Station,Kitchen:Bathroom,Bed:Sofa,Chair:Stool,Table:Desk,Fan:Cooler,AC:Fridge,' +
    'TV:Laptop,Mobile:Tablet,Watch:Clock,Camera:Binoculars,Pen:Pencil,Book:Newspaper,Bag:Suitcase,Umbrella:Raincoat,Shoes:Slippers,Shirt:Kurta,Saree:Lehenga,Cap:Helmet,Spectacles:Sunglasses,Ring:Bangle,Soap:Shampoo,Toothbrush:Comb,Towel:Handkerchief,Pillow:Blanket,Spoon:Fork,Plate:Bowl,' +
    'Glass:Cup,Knife:Scissors,Key:Lock,Mirror:Window,Door:Gate,Ladder:Stairs,Candle:Torch,Cricket:Baseball,Football:Basketball,Chess:Carrom,Ludo:Snakes and Ladders,Kite:Balloon,Guitar:Sitar,Tabla:Dhol,Flute:Whistle,Doctor:Nurse,Police:Soldier,Teacher:Principal,Chef:Waiter,Barber:Tailor,' +
    'King:Minister,Diwali:Christmas,Holi:Uttarayan,Wedding:Birthday,Garba:Bhangra').split(',').map(p => p.split(':'));
  const name = (room, u) => room.players[u] ? room.players[u].name : 'Bot host';
  const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const say = (g, t) => { g.log = g.log.concat(t).slice(-12); };
  const alive = g => g.order.filter(u => !g.out.includes(u));
  function wait(room, ms, fn) {
    const g = room.im;
    clearTimeout(room._im);
    g.deadline = ms ? Date.now() + ms : 0;
    if (ms) room._im = setTimeout(() => { if (rooms[room.code] === room && room.im === g && room.phase === 'playing') fn(); }, ms);
  }
  const players = (room, host) => room.order.filter(u => u !== host && !room.players[u].isBot);

  function start(room) {
    const host = room.players[room.imHost] && !room.players[room.imHost].isBot ? room.imHost : 'bot';
    const list = players(room, host);
    if (list.length < 4 || list.length > 10) return;
    room.im = { host, order: mix(list), out: [], step: 'words', votes: {}, locked: [], ready: [], passed: [], clues: [], log: [], round: 1, minRound: 2, queue: [], turn: null, result: null };
    room.phase = 'playing'; room.rankings = [];
    if (host === 'bot') return botWords(room);
    say(room.im, '✍️ ' + name(room, host) + ' is writing the two words');
    wait(room, 0);
    broadcast(room);
  }
  function botWords(room) {
    room.imUsed = (room.imUsed || []).length >= PAIRS.length ? [] : room.imUsed || [];
    const free = PAIRS.map((p, i) => i).filter(i => !room.imUsed.includes(i));
    const i = free[Math.floor(Math.random() * free.length)];
    room.imUsed.push(i);
    const [a, b] = mix(PAIRS[i]);
    deal(room, a, b);
  }
  function deal(room, main, odd) {
    const g = room.im;
    Object.assign(g, { main, odd, imposter: mix(g.order)[0], step: 'deal' });
    say(g, '🔀 Cards shuffled and dealt. Look at your card secretly.');
    wait(room, 6000, () => newRound(room, alive(g), false));
    broadcast(room);
  }
  function newRound(room, queue, tie) {
    const g = room.im;
    Object.assign(g, { step: 'clue', queue: queue.slice(), passed: [], tie, locked: [] });
    say(g, tie ? '⚖️ Tie: one more clue from the tied players' : '🔁 Round ' + g.round);
    next(room);
  }
  function next(room) {
    const g = room.im;
    g.queue = g.queue.filter(u => !g.out.includes(u));
    if (!g.queue.length) {
      if (g.tie) return vote(room);
      if (++g.round > g.minRound + 2) return vote(room);
      return newRound(room, alive(g), false);
    }
    g.turn = g.queue.shift();
    wait(room, 20000, () => { say(g, '⏱ ' + name(room, g.turn) + ' ran out of time'); next(room); });
    broadcast(room);
  }
  function vote(room) {
    const g = room.im;
    Object.assign(g, { step: 'vote', turn: null, locked: [], ready: [] });
    say(g, '🗳 FINAL VOTE: talk, then lock your vote');
    wait(room, 60000, () => count(room));
    broadcast(room);
  }
  function count(room) {
    const g = room.im, tally = {};
    alive(g).forEach(u => { const t = g.votes[u]; if (t && !g.out.includes(t)) tally[t] = (tally[t] || 0) + 1; });
    const top = Math.max(0, ...Object.values(tally)), tied = Object.keys(tally).filter(u => tally[u] === top);
    if (tied.length !== 1) {
      if (tied.length && !g.tie) return newRound(room, tied, true);
      say(g, '🤷 No clear result. The game goes on.');
      g.tie = false; g.minRound = g.round++;
      return newRound(room, alive(g), false);
    }
    const u = tied[0];
    g.out.push(u); g.votes = {}; g.tie = false;
    if (u === g.imposter) {
      g.step = 'guess'; g.turn = u;
      say(g, '🎯 ' + name(room, u) + ' was the IMPOSTER! One chance to guess the other word.');
      wait(room, 30000, () => end(room, 'crew'));
      return broadcast(room);
    }
    say(g, '❌ ' + name(room, u) + ' was NOT the imposter');
    if (alive(g).length <= 2) return end(room, 'imposter');
    g.minRound = g.round++;
    newRound(room, alive(g), false);
  }
  function end(room, winner) {
    const g = room.im;
    clearTimeout(room._im);
    g.result = winner; g.step = 'done'; g.turn = null;
    room.lastRoundPoints = {};
    g.order.forEach(u => {
      if (!room.players[u]) return;
      const p = winner === 'imposter' ? (u === g.imposter ? 500 : 0) : (u === g.imposter ? 0 : 200);
      room.lastRoundPoints[u] = p; room.players[u].points += p;
    });
    room.rankings = g.order.slice().sort((a, b) => room.lastRoundPoints[b] - room.lastRoundPoints[a]);
    room.phase = 'scored';
    broadcast(room);
  }
  function drop(room, t) {
    const g = room.im;
    if (!g || room.phase !== 'playing' || !room.players[t]) return;
    io.to(room.code).emit('kicked', { uid: t });
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) { const s = io.sockets.sockets.get(id); if (s && s.uid === t) s.leave(room.code); }
    say(g, '🚪 ' + name(room, t) + ' left');
    const imposterLeft = g.imposter === t, hostLeft = g.host === t && g.step === 'words', wasTurn = g.turn === t;
    g.order = g.order.filter(u => u !== t); g.out = g.out.filter(u => u !== t); delete g.votes[t];
    room.order = room.order.filter(u => u !== t); delete room.players[t];
    if (!room.players[room.host]) room.host = room.order.find(u => !room.players[u].isBot);
    if (!room.host) { clearTimeout(room._im); delete rooms[room.code]; return; }
    if (hostLeft) { g.host = 'bot'; return botWords(room); }
    if (imposterLeft) return end(room, 'crew');
    if (alive(g).length <= 2 && g.imposter) return end(room, 'imposter');
    if (wasTurn) return next(room);
    broadcast(room);
  }
  function view(room, me) {
    const { main, odd, imposter, ...pub } = room.im;
    const over = room.phase === 'scored', isHost = me === pub.host;
    return {
      ...pub,
      word: pub.order.includes(me) && main ? (me === imposter ? odd : main) : null,
      secret: over || (isHost && main) ? { main, odd, imposter } : null
    };
  }
  function socket(s) {
    const on = (ev, fn) => s.on(ev, d => { const r = d && rooms[d.code]; if (r && r.gameType === 'imposter' && r.players[d.uid]) fn(r, d.uid, d); });
    const live = (step, fn) => (r, u, d) => { if (r.phase === 'playing' && r.im && (!step || r.im.step === step)) fn(r, r.im, u, d); };
    on('imHost', (r, u, d) => { if (r.host === u && r.phase === 'lobby' && (d.host === 'bot' || r.players[d.host])) { r.imHost = d.host; broadcast(r); } });
    on('imWords', live('words', (r, g, u, d) => {
      const a = String(d.main || '').trim().slice(0, 24), b = String(d.odd || '').trim().slice(0, 24);
      if (g.host === u && norm(a) && norm(b) && norm(a) !== norm(b)) deal(r, a, b);
    }));
    on('imBot', live('words', (r, g, u) => { if (r.host === u) botWords(r); }));
    on('imNext', live('clue', (r, g, u, d) => {
      if (g.turn !== u) return;
      const text = String(d.text || '').trim().slice(0, 40);
      if (d.pass) { if (g.passed.includes(u)) return; g.passed.push(u); say(g, '⏭ ' + name(r, u) + ' passed'); }
      else if (text) { g.clues = g.clues.concat({ u, text, round: g.round }).slice(-30); }
      next(r);
    }));
    on('imVote', live(null, (r, g, u, d) => {
      if (!['clue', 'vote'].includes(g.step) || !alive(g).includes(u) || !alive(g).includes(d.target) || d.target === u || g.locked.includes(u)) return;
      if (g.votes[u] !== d.target) say(g, '👉 ' + name(r, u) + ' voted ' + name(r, d.target));
      g.votes[u] = d.target;
      broadcast(r);
    }));
    on('imReady', live('clue', (r, g, u) => {
      if (g.round <= (g.minRound || 2) || !alive(g).includes(u) || g.ready.includes(u)) return;
      g.ready.push(u); say(g, '✋ ' + name(r, u) + ' wants the final vote');
      if (g.ready.length > alive(g).length / 2) return vote(r);
      broadcast(r);
    }));
    on('imLock', live('vote', (r, g, u) => {
      if (!alive(g).includes(u) || !g.votes[u] || g.locked.includes(u)) return;
      g.locked.push(u);
      if (alive(g).every(x => g.locked.includes(x))) return count(r);
      broadcast(r);
    }));
    on('imGuess', live('guess', (r, g, u, d) => {
      if (u !== g.imposter) return;
      const ok = norm(d.text) === norm(g.main);
      say(g, '💬 ' + name(r, u) + ' guessed "' + String(d.text || '').slice(0, 24) + '"');
      end(r, ok ? 'imposter' : 'crew');
    }));
  }
  return { start, drop, socket, view, players, pairs: PAIRS.length };
};
