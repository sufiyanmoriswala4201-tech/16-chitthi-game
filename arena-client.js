/* Table Arena screen. Uses socket, uid, currentCode, S, $, esc, pname, beep, buzz, toast, selectGame from index.html */
const ArenaUI = (() => {
  const css = document.createElement('style');
  css.textContent = '#arView{position:fixed;inset:0;z-index:90;background:#07121f;color:#fff}#arView canvas{width:100%;height:100%;display:block;touch-action:none}#arLeave{position:absolute;left:8px;top:45%;border:0;border-radius:9px;padding:7px 10px;background:#ffffff22;color:#fff}#arGhost{position:absolute;left:0;right:0;top:55%;display:flex;flex-wrap:wrap;gap:6px;justify-content:center}#arGhost button,#arSeats button{border:1px solid var(--gold);border-radius:9px;padding:8px 10px;background:var(--card);color:var(--fg)}#arSeats{font-size:13px;text-align:center}#arSeats div{display:flex;justify-content:space-between;align-items:center;padding:3px 0}#arSeats .on{background:var(--gold);color:var(--btnfg)}';
  document.head.appendChild(css);
  const view = document.createElement('div');
  view.id = 'arView'; view.className = 'hide';
  view.innerHTML = '<canvas></canvas><button id="arLeave">🚪 Leave</button><div id="arGhost"></div>';
  document.body.appendChild(view);
  const first = document.querySelector('.game-btn'), pick = first.cloneNode(false);
  pick.dataset.game = 'arena'; pick.classList.remove('selected');
  pick.innerHTML = '🏒<br><b>Table Arena</b><br><small>2–8 players</small>';
  pick.onclick = () => selectGame('arena');
  first.parentNode.appendChild(pick);
  const seats = document.createElement('div');
  seats.id = 'arSeats'; seats.className = 'hide';
  $('go').parentNode.insertBefore(seats, $('go'));

  const send = (ev, extra) => socket.emit(ev, { uid, code: currentCode, ...extra });
  const cv = view.querySelector('canvas'), cx = cv.getContext('2d');
  let balls = [], warns = [], px = 0.5, big = 0, rev = 0, smoke = 0, ghost = 0, last = 0, level = 'medium', leaveAsk = 0, lock = null;
  const PY = 0.86;

  socket.on('arBall', d => {
    warns.push({ x: d.x, until: Date.now() + d.warn, type: d.type });
    buzz(40);
    setTimeout(() => {
      if (!S || S.gameType !== 'arena' || S.phase !== 'playing') return;
      balls.push({ id: d.id, type: d.type, x: d.x, y: 0.02, vx: (Math.random() - 0.5) * 0.5, vy: d.speed, ghost: d.power === 'ghost', back: false });
      if (d.power === 'rev') { rev = Date.now() + 5000; toast('🔄 Controls reversed!'); }
    }, d.warn);
  });
  socket.on('arGone', id => { balls = id ? balls.filter(b => b.id !== id) : []; if (!id) warns = []; });
  socket.on('arPower', p => {
    if (p === 'big') { big = Date.now() + 8000; toast('🟩 Big paddle!'); }
    if (p === 'smoke') { smoke = Date.now() + 3500; toast('💨 A ghost sent smoke!'); }
    if (p === 'multi') toast('⚪⚪⚪ Multi ball!');
  });
  socket.on('arLevelSet', l => { level = l; toast('Bot level: ' + l); if (S && S.phase === 'lobby') lobby(true); });

  function lobby(show) {
    seats.classList.toggle('hide', !show);
    if (!show) return;
    const host = S.host === uid;
    seats.innerHTML = '<p>Seats, clockwise around the table. Tap ▲ until the list matches how you sit.</p>' +
      S.order.map((u, i) => '<div><span>' + (i + 1) + '. ' + esc(pname(u)) + '</span>' + (host ? '<button type="button" data-s="' + u + '">▲</button>' : '') + '</div>').join('') +
      (host ? '<p>Bots: ' + ['easy', 'medium', 'hard'].map(l => '<button type="button" data-l="' + l + '" class="' + (l === level ? 'on' : '') + '">' + l + '</button>').join(' ') + '</p>' : '');
  }
  seats.onclick = e => {
    const d = e.target.dataset;
    if (d.s) send('arSeat', { target: d.s });
    if (d.l) send('arLevel', { level: d.l });
  };
  const move = e => {
    const x = e.clientX / innerWidth;
    px = Math.min(0.92, Math.max(0.08, Date.now() < rev ? 1 - x : x));
  };
  cv.onpointerdown = cv.onpointermove = move;
  view.onclick = e => {
    if (e.target.id === 'arLeave') {
      if (!leaveAsk) { leaveAsk = setTimeout(() => leaveAsk = 0, 3000); return toast('Tap Leave again to quit'); }
      send('leaveGame'); sessionStorage.removeItem('code'); currentCode = null; S = null; hide(); return show('screen-home');
    }
    if (e.target.dataset.g) { send('arSmoke', { target: e.target.dataset.g }); toast('💨 Sent (every 8 seconds)'); }
  };

  function step(b, dt) {
    const oy = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < 0.03 || b.x > 0.97) { b.vx *= -1; b.x = Math.min(0.97, Math.max(0.03, b.x)); }
    const half = Date.now() < big ? 0.22 : 0.13;
    if (b.vy > 0 && oy < PY && b.y >= PY && Math.abs(b.x - px) < half + 0.03) {
      b.vy = -b.vy; b.vx = (b.x - px) / half * 0.55; b.y = PY; b.back = true; beep(520); buzz(15);
    }
    if (b.back && b.y < 0) { send('arSend', { id: b.id, x: b.x }); b.gone = true; }
    if (b.y > 1.02) { send('arMiss', { id: b.id }); b.gone = true; beep(180); buzz(200); }
  }
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.033, (t - last) / 1000 || 0); last = t;
    if (view.className === 'hide' || !S || !S.ar) return;
    const W = cv.width = innerWidth, H = cv.height = innerHeight, g = S.ar;
    balls.forEach(b => step(b, dt));
    balls = balls.filter(b => !b.gone);
    cx.textAlign = 'center'; cx.fillStyle = '#fff';
    const i = g.order.indexOf(uid), others = g.order.slice(i + 1).concat(g.order.slice(0, i)).filter(u => g.lives[u] > 0);
    others.forEach((u, k) => {
      const w = W / others.length;
      cx.fillStyle = k % 2 ? '#1d3b5c' : '#2a5580'; cx.fillRect(k * w, 0, w, 46);
      cx.fillStyle = '#fff'; cx.font = '700 12px sans-serif';
      cx.fillText(pname(u).slice(0, 9), k * w + w / 2, 20); cx.fillText('❤️'.repeat(g.lives[u]), k * w + w / 2, 37);
    });
    warns = warns.filter(w => w.until > Date.now());
    cx.font = '34px sans-serif';
    warns.forEach(w => cx.fillText(w.type === 'bomb' ? '💣' : '⚠️', w.x * W, 90));
    cx.font = '700 18px sans-serif'; cx.fillText(g.msg, W / 2, H * 0.4);
    const mine = g.lives[uid] || 0;
    cx.font = '26px sans-serif'; cx.fillText(mine ? '❤️'.repeat(mine) : '👻 Ghost mode', W / 2, H * 0.97);
    if (mine) {
      const half = (Date.now() < big ? 0.22 : 0.13) * W;
      cx.fillStyle = Date.now() < rev ? '#ff5252' : '#ffd54f'; cx.fillRect(px * W - half, PY * H, half * 2, 14);
    }
    balls.forEach(b => {
      if (b.ghost && b.y > 0.3 && b.y < 0.6) return;
      cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(b.x * W, b.y * H, 13, 0, 7); cx.fill();
      if (b.type === 'bomb') { cx.font = '30px sans-serif'; cx.fillText('💣', b.x * W, b.y * H + 10); }
    });
    if (Date.now() < smoke) { cx.fillStyle = 'rgba(150,150,160,.9)'; cx.fillRect(0, H * 0.35, W, H * 0.35); }
  }
  requestAnimationFrame(frame);

  function hide() {
    view.className = 'hide'; balls = []; warns = [];
    if (lock) { lock.release().catch(() => {}); lock = null; }
  }
  function render() {
    const g = S.ar;
    if (!g) return;
    ['chitthiView', 'nomercyView', 'log', 'tbar'].forEach(id => $(id).classList.add('hide'));
    const o = $('over');
    if (S.phase === 'scored') {
      hide();
      o.innerHTML = '<div class="panel"><h2>Arena Results</h2>' + g.rankings.map((u, i) => '<p>' + (['🥇', '🥈', '🥉'][i] || i + 1) + ' ' + esc(pname(u)) + '</p>').join('') +
        (S.host === uid ? '<button class="big" onclick="nextRound()">Next Round ➜</button><button class="ghost" onclick="goLobby()">🏠 Lobby</button>' : '<p class="hint">Waiting for the host…</p>') +
        '<button class="ghost" onclick="closeOverlay()">Close</button></div>';
      return o.classList.remove('hide');
    }
    o.classList.add('hide');
    view.className = '';
    if (!lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => lock = l).catch(() => {});
    $('arGhost').innerHTML = g.lives[uid] === 0 ? g.order.filter(u => g.lives[u] > 0).map(u => '<button data-g="' + u + '">💨 ' + esc(pname(u)) + '</button>').join('') : '';
  }
  return { render, hide, lobby };
})();
