/* Draw & Guess screen. Uses socket, uid, currentCode, S, $, esc, pname, beep, buzz, toast, selectGame from index.html */
const DrawUI = (() => {
  const css = document.createElement('style');
  css.textContent = '#dgView{max-width:440px;margin:0 auto}#dgTop{display:flex;justify-content:space-between;font-weight:800;font-size:13px}#dgWord{text-align:center;font:800 22px monospace;letter-spacing:4px;margin:4px 0;min-height:30px}' +
    '#dgBar{height:6px;background:var(--line);border-radius:3px}#dgBar i{display:block;height:100%;background:var(--gold);border-radius:3px}' +
    '#dgWrap{position:relative;margin:6px 0}#dgCanvas{width:100%;aspect-ratio:1;background:#fff;border-radius:14px;border:3px solid var(--gold);display:block;touch-action:none}' +
    '#dgPick{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;background:rgba(0,0,0,.8);border-radius:14px;color:#fff;font-weight:800;text-align:center}' +
    '#dgPick button{width:70%;padding:13px;border-radius:12px;border:0;background:var(--gold);color:var(--btnfg);font:800 17px sans-serif;text-transform:capitalize}' +
    '#dgTools{display:flex;flex-wrap:wrap;gap:5px;justify-content:center}#dgTools button,.dgR button,#dgForm button{min-width:34px;height:34px;border-radius:9px;border:2px solid var(--line);background:var(--card);color:var(--fg)}#dgTools button.on{border-color:var(--gold);box-shadow:0 0 8px var(--gold)}' +
    '#dgForm{display:flex;gap:6px;margin:6px 0}#dgForm input{flex:1;margin:0}#dgForm button{padding:0 16px;height:auto}#dgChat{font-size:13px;min-height:60px}#dgChat .ok{color:#43a047;font-weight:800}#dgChat .info{color:var(--mut)}' +
    '#dgPlayers{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}#dgPlayers span{border:2px solid var(--line);border-radius:10px;padding:3px 8px;font-size:12px}#dgPlayers span.on{border-color:var(--gold)}#dgPlayers span.ok{border-color:#43a047}#dgPlayers button{border:0;background:none;color:#e53935}' +
    '.dgR{display:flex;gap:6px;justify-content:center;margin-bottom:80px}.dgFly{position:fixed;bottom:25%;font-size:34px;z-index:240;pointer-events:none;animation:dgUp 1.5s forwards}@keyframes dgUp{to{transform:translateY(-220px);opacity:0}}';
  document.head.appendChild(css);
  const view = document.createElement('div');
  view.id = 'dgView'; view.className = 'hide';
  const COLORS = ['#000000', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#8d6e63'];
  view.innerHTML = '<div id="dgTop"><span id="dgRound"></span><span id="dgTime"></span></div><div id="dgBar"><i></i></div><div id="dgWord"></div>' +
    '<div id="dgWrap"><canvas id="dgCanvas" width="600" height="600"></canvas><div id="dgPick" class="hide"></div></div>' +
    '<div id="dgTools">' + COLORS.map(c => '<button data-c="' + c + '" style="background:' + c + '" aria-label="colour"></button>').join('') +
    [[5, '•'], [14, '●'], [32, '⬤']].map(w => '<button data-w="' + w[0] + '">' + w[1] + '</button>').join('') +
    '<button data-m="erase">🧽</button><button data-m="fill">🪣</button><button data-a="undo">↩️</button><button data-a="clear">🗑️</button></div>' +
    '<form id="dgForm" autocomplete="off"><input id="dgIn" maxlength="30" placeholder="Type your guess"><button>Send</button></form>' +
    '<div id="dgChat"></div><div id="dgPlayers"></div><div class="dgR">' + ['😂', '🔥', '👏', '😮', '❤️'].map(e => '<button data-e="' + e + '">' + e + '</button>').join('') + '</div>';
  $('screen-game').appendChild(view);

  const first = document.querySelector('.game-btn'), pickBtn = first.cloneNode(false);
  pickBtn.dataset.game = 'draw'; pickBtn.classList.remove('selected');
  pickBtn.innerHTML = '🎨<br><b>Draw &amp; Guess</b><br><small>2–10 players</small>';
  pickBtn.onclick = () => selectGame('draw');
  first.parentNode.appendChild(pickBtn);
  const words = document.createElement('div');
  words.className = 'hide';
  words.innerHTML = '<textarea id="dgWords" rows="2" style="width:100%" placeholder="Optional: your own words, separated by commas"></textarea><button class="ghost" type="button">Save words</button>';
  $('go').parentNode.insertBefore(words, $('go'));

  const cv = view.querySelector('#dgCanvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const send = (ev, extra) => socket.emit(ev, { uid, code: currentCode, ...extra });
  words.querySelector('button').onclick = () => send('dgWords', { words: $('dgWords').value });

  let color = '#000000', width = 5, mode = 'pen', ops = [], cur = null, buf = [], seq = 1, offset = 0, synced = '', turnKey = '', removeAsk = '';

  function line(o, pts, prev) {
    cx.strokeStyle = cx.fillStyle = o.c; cx.lineWidth = o.w; cx.lineCap = cx.lineJoin = 'round';
    cx.beginPath();
    const s = prev || pts[0];
    cx.moveTo(s[0] * 600, s[1] * 600);
    pts.forEach(p => cx.lineTo(p[0] * 600, p[1] * 600));
    cx.stroke();
  }
  function fill(o) {
    const img = cx.getImageData(0, 0, 600, 600), d = new Uint32Array(img.data.buffer);
    const x = Math.min(599, Math.max(0, o.p[0][0] * 600 | 0)), y = Math.min(599, Math.max(0, o.p[0][1] * 600 | 0));
    const from = d[y * 600 + x], n = parseInt(o.c.slice(1), 16);
    const to = (255 << 24 | (n & 255) << 16 | (n & 0xff00) | n >> 16) >>> 0;
    if (from === to) return;
    const stack = [y * 600 + x];
    while (stack.length) {
      const i = stack.pop();
      if (d[i] !== from) continue;
      d[i] = to;
      if (i % 600) stack.push(i - 1);
      if (i % 600 < 599) stack.push(i + 1);
      if (i >= 600) stack.push(i - 600);
      if (i < 359400) stack.push(i + 600);
    }
    cx.putImageData(img, 0, 0);
  }
  const paint = o => o.t === 'f' ? fill(o) : line(o, o.p);
  function redraw() { cx.fillStyle = '#fff'; cx.fillRect(0, 0, 600, 600); ops.forEach(paint); }
  socket.on('dgSync', list => { ops = list.map(o => ({ ...o, p: o.p.slice() })); cur = null; redraw(); });
  socket.on('dgOp', o => {
    const last = ops[ops.length - 1];
    if (last && o.t === 's' && last.id === o.id) { line(last, o.p, last.p[last.p.length - 1]); last.p.push(...o.p); }
    else { ops.push({ ...o, p: o.p.slice() }); paint(o); }
  });
  socket.on('dgClose', t => { toast('So close: ' + t); buzz(60); });
  socket.on('dgWordsSaved', n => toast(n >= 3 ? n + ' words saved' : 'Add at least 3 words'));
  socket.on('dgReact', e => {
    const f = document.createElement('div');
    f.className = 'dgFly'; f.textContent = e; f.style.left = 10 + Math.random() * 75 + 'vw';
    document.body.appendChild(f); setTimeout(() => f.remove(), 1500);
  });

  const canDraw = () => S && S.dg && S.dg.drawer === uid && S.dg.step === 'draw' && S.phase === 'playing';
  const point = e => {
    const r = cv.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (S.dg.challenge === 'flip') { x = 1 - x; y = 1 - y; }
    return [+x.toFixed(4), +y.toFixed(4)];
  };
  function flush() { if (cur && buf.length) { send('dgOp', { op: { t: 's', id: cur.id, c: cur.c, w: cur.w, p: buf } }); buf = []; } }
  cv.onpointerdown = e => {
    if (!canDraw()) return;
    const ch = S.dg.challenge;
    if (ch === 'one' && ops.length) return toast('Only one line this turn');
    const c = mode === 'erase' ? '#ffffff' : ch === 'mono' ? '#000000' : color;
    const p = point(e);
    if (mode === 'fill' && ch !== 'one') {
      const o = { t: 'f', id: Date.now() + seq++, c, w: 6, p: [p] };
      ops.push(o); paint(o); return send('dgOp', { op: o });
    }
    cv.setPointerCapture(e.pointerId);
    cur = { t: 's', id: Date.now() + seq++, c, w: ch === 'thick' ? 32 : width, p: [p] };
    ops.push(cur); line(cur, cur.p); buf = [p];
  };
  cv.onpointermove = e => {
    if (!cur) return;
    const p = point(e);
    line(cur, [p], cur.p[cur.p.length - 1]); cur.p.push(p); buf.push(p);
    if (buf.length >= 8) flush();
  };
  cv.onpointerup = cv.onpointercancel = () => { flush(); cur = null; };
  setInterval(() => {
    flush();
    if (!S || S.gameType !== 'draw' || !S.dg || S.phase !== 'playing') return;
    const left = Math.max(0, (S.dg.deadline - Date.now() - offset) / 1000);
    $('dgTime').textContent = '⏱ ' + Math.ceil(left) + 's';
    view.querySelector('#dgBar i').style.width = Math.min(100, left / S.dg.duration * 100) + '%';
  }, 100);

  function muteWhileDrawing() {
    const fab = $('voiceFab'), panel = $('voicePanel');
    if (!fab || fab.textContent !== '🎤') return;
    const open = !panel.classList.contains('hide');
    fab.click(); if (open) fab.click();
    const b = panel.querySelector('[data-a="mic"]');
    if (b) { b.click(); toast('Mic muted while you draw'); }
    panel.classList.toggle('hide', !open);
  }
  function render() {
    const g = S.dg;
    if (!g) return;
    offset = S.serverNow - Date.now();
    ['chitthiView', 'nomercyView', 'log', 'tbar'].forEach(id => $(id).classList.add('hide'));
    view.classList.remove('hide');
    $('gameCode').textContent = currentCode;
    $('gameRound').textContent = S.roundNumber || 1;
    $('gameScore').textContent = ((S.players[uid] || {}).points || 0).toLocaleString();
    if (synced !== S.code) { synced = S.code; send('dgSync'); }
    const mine = g.drawer === uid, playing = S.phase === 'playing';
    const key = g.round + ':' + g.drawer + ':' + g.step;
    if (key !== turnKey) {
      turnKey = key;
      if (mine && g.step === 'choose') buzz(120);
      if (mine && g.step === 'draw') muteWhileDrawing();
      if (g.step === 'reveal') beep(600);
    }
    $('dgRound').textContent = 'Round ' + Math.min(g.round, g.rounds) + '/' + g.rounds + ' · ' + (mine ? 'YOU draw' : pname(g.drawer) + ' draws');
    $('dgWord').textContent = g.word ? g.word.toUpperCase() : (g.mask || '').split('').map(c => c === ' ' ? '\u00a0\u00a0' : c.toUpperCase()).join('');
    const pick = $('dgPick');
    pick.className = playing && g.step === 'choose' ? '' : 'hide';
    pick.innerHTML = g.choices ? '<span>Choose a word</span>' + (g.challengeText ? '<small>⚡ Challenge: ' + g.challengeText + '</small>' : '') + g.choices.map((w, i) => '<button data-i="' + i + '">' + esc(w) + '</button>').join('') : '<span>' + esc(pname(g.drawer)) + ' is choosing…</span>';
    if (g.step === 'draw' && g.challengeText) $('dgRound').textContent += ' · ⚡' + g.challengeText;
    cv.style.transform = mine && g.challenge === 'flip' && g.step === 'draw' ? 'rotate(180deg)' : '';
    $('dgTools').classList.toggle('hide', !canDraw());
    $('dgForm').classList.toggle('hide', mine);
    $('dgIn').placeholder = g.guessed && g.guessed[uid] ? 'You got it! Chat here' : 'Type your guess';
    view.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', mode !== 'erase' && b.dataset.c === color));
    view.querySelectorAll('[data-w]').forEach(b => b.classList.toggle('on', Number(b.dataset.w) === width));
    view.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    $('dgChat').innerHTML = g.chat.slice().reverse().map(m => '<div class="' + m.kind + '">' + esc(m.text) + '</div>').join('');
    $('dgPlayers').innerHTML = g.order.slice().sort((a, b) => g.scores[b] - g.scores[a]).map(u => '<span class="' + (u === g.drawer ? 'on' : (g.guessed || {})[u] ? 'ok' : '') + '">' + (u === g.drawer ? '✏️ ' : '') + esc(u === uid ? 'You' : pname(u)) + ' · ' + g.scores[u] +
      (S.host === uid && u !== uid && playing ? '<button data-r="' + u + '">✕</button>' : '') + '</span>').join('');
    const o = $('over');
    if (S.phase !== 'scored') return o.classList.add('hide');
    o.innerHTML = '<div class="panel"><h2>Final Results</h2>' + g.rankings.map((u, i) => '<p>' + (['🥇', '🥈', '🥉'][i] || i + 1) + ' ' + esc(pname(u)) + ' · ' + g.scores[u] + '</p>').join('') +
      (S.host === uid ? '<button class="big" onclick="nextRound()">Next Round ➜</button><button class="ghost" onclick="goLobby()">🏠 Lobby</button>' : '<p class="hint">Waiting for the host…</p>') +
      '<button class="ghost" onclick="closeOverlay()">Close</button></div>';
    o.classList.remove('hide');
  }
  view.onclick = e => {
    const d = e.target.dataset;
    if (d.i !== undefined) return send('dgChoose', { i: Number(d.i) });
    if (d.e) return send('dgReact', { e: d.e });
    if (d.r) {
      if (removeAsk === d.r) return send('removePlayer', { targetUid: d.r });
      removeAsk = d.r; return toast('Tap ✕ again to remove ' + pname(d.r));
    }
    if (d.c) { color = d.c; if (mode === 'erase') mode = 'pen'; }
    if (d.w) width = Number(d.w);
    if (d.m) mode = mode === d.m ? 'pen' : d.m;
    if (d.a && canDraw() && S.dg.challenge !== 'one') {
      if (d.a === 'undo') ops.pop(); else ops = [];
      redraw(); send('dgOp', { op: { t: d.a } });
    }
    if (d.c || d.w || d.m) render();
  };
  $('dgForm').onsubmit = e => { e.preventDefault(); const t = $('dgIn').value.trim(); if (t) send('dgGuess', { text: t }); $('dgIn').value = ''; };
  return {
    render,
    hide: () => view.classList.add('hide'),
    lobby: show => words.classList.toggle('hide', !show)
  };
})();
