/* ISTO screen. Uses socket, uid, currentCode, S, $, esc, pname, beep, buzz, bigNews, toast, show from index.html */
const IstoUI = (() => {
  const COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#ec407a', '#8d6e63', '#c0ca33'];
  const css = document.createElement('style');
  css.textContent = '#istoView{max-width:440px;margin:0 auto}#iTurn{text-align:center;font-weight:800;padding:9px;border-radius:12px;border:2px solid var(--line)}#iTurn.mine{background:var(--gold);color:var(--btnfg);font-size:20px}' +
    '#iBoard{position:relative;width:100%;aspect-ratio:1;margin:8px 0;border-radius:18px;background:radial-gradient(circle,#8a5a2b,#4e2f14);border:3px solid var(--gold);touch-action:manipulation}' +
    '.iCell{position:absolute;transform:translate(-50%,-50%);border-radius:18%;background:#f3e2bd;border:1px solid #a98b58;display:flex;align-items:center;justify-content:center;color:#7a5a2a;font-weight:800;font-size:11px}' +
    '.iCell.safe{background:#ffd978}.iCell.goal{box-shadow:0 0 0 3px #fff,0 0 12px 4px #7CFC8A;animation:iGlow .7s infinite}' +
    '.iTok{position:absolute;transform:translate(-50%,-50%);border-radius:50%;border:2px solid #fff;box-shadow:0 3px 5px rgba(0,0,0,.6);color:#fff;font:800 9px sans-serif;padding:0;transition:left .15s,top .15s;z-index:2}' +
    '.iTok.can{animation:iHop .6s infinite;box-shadow:0 0 10px 5px #fff;z-index:3;cursor:pointer}.iTok.hop{animation:iHop .16s infinite;z-index:4}' +
    '@keyframes iHop{50%{transform:translate(-50%,-75%) scale(1.2)}}@keyframes iGlow{50%{filter:brightness(1.3)}}' +
    '#iCards{display:flex;justify-content:center;gap:9px;margin:8px 0}#iCards button{width:52px;height:74px;border-radius:9px;border:2px solid var(--gold);background:repeating-linear-gradient(45deg,#4a148c 0 6px,#1a237e 6px 12px);color:#fff;font:800 26px sans-serif;transition:transform .2s}' +
    '#iCards.shuffle button{animation:iMix .4s infinite alternate}#iCards.shuffle button:nth-child(even){animation-direction:alternate-reverse}@keyframes iMix{from{transform:translateX(-30px) rotate(-12deg)}to{transform:translateX(30px) rotate(12deg)}}' +
    '#iCards.ready button{animation:iHop2 .8s infinite;box-shadow:0 0 14px var(--gold)}@keyframes iHop2{50%{transform:translateY(-9px)}}#iCards button.face{background:#fff;color:#1a237e}#iCards button.sel{background:var(--gold);transform:scale(1.18)}' +
    '#iMoves{display:flex;gap:6px;justify-content:center}#iMoves button,#iTools button{padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--fg);font:700 13px sans-serif}' +
    '#iStack{display:flex;gap:6px;justify-content:center;align-items:center;min-height:40px}#iStack button{min-width:38px;height:38px;border-radius:9px;border:2px solid var(--gold);background:#fff;color:#1a237e;font:800 19px sans-serif}#iStack button.sel{background:var(--gold);transform:scale(1.15)}.iTok.pair{border:3px solid gold;box-shadow:0 0 0 2px #000}' +
    '#iPlayers{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:8px 0}#iPlayers span{border:2px solid var(--line);border-radius:10px;padding:4px 8px;font-size:12px}#iPlayers span.on{border-color:var(--gold);box-shadow:0 0 10px var(--gold)}#iPlayers button{border:0;background:none;color:#e53935;font-weight:800}' +
    '#iLog{font-size:12px;text-align:center;color:var(--mut);min-height:54px}#iTools{display:flex;gap:8px;justify-content:center;margin:8px 0 70px}';
  document.head.appendChild(css);
  const view = document.createElement('div');
  view.id = 'istoView'; view.className = 'hide';
  view.innerHTML = '<div id="iTurn"></div><div id="iBoard"></div><div id="iStack"></div><div id="iCards"></div><div id="iMoves"></div><div id="iLog"></div><div id="iPlayers"></div>';
  $('screen-game').appendChild(view);

  const gameBtn = document.querySelector('.game-btn');
  const mine = gameBtn.cloneNode(false);
  mine.dataset.game = 'isto'; mine.classList.remove('selected');
  mine.innerHTML = '🎯<br><b>Isto</b><br><small>2–8 players</small>';
  mine.onclick = () => selectGame('isto');
  gameBtn.parentNode.appendChild(mine);

  let boardKey = '', lastFx = 0, lastEv = 0, wasMine = false, removeAsk = '', animating = {}, sel = 0;
  const send = (ev, extra) => socket.emit(ev, { uid, code: currentCode, ...extra });

  function place(el, g, cell, n, k) {
    const c = g.cells[cell], spread = n > 1 ? Math.max(g.size * 0.28, 1.8) : 0, a = k / Math.max(1, n) * 2 * Math.PI;
    el.style.left = c.x + spread * Math.cos(a) + '%';
    el.style.top = c.y + spread * Math.sin(a) + '%';
  }
  function render() {
    const g = S.isto;
    if (!g) return;
    ['chitthiView', 'nomercyView'].forEach(id => $(id).classList.add('hide'));
    ['log', 'tbar'].forEach(id => $(id).classList.add('hide'));
    view.classList.remove('hide');
    $('gameCode').textContent = currentCode;
    $('gameRound').textContent = S.roundNumber || 1;
    $('gameScore').textContent = ((S.players[uid] || {}).points || 0).toLocaleString();
    const my = g.cur === uid && S.phase === 'playing';
    const color = u => COLORS[g.order.indexOf(u)];
    const board = $('iBoard'), key = S.code + S.roundNumber + g.order.join();
    if (key !== boardKey) {
      boardKey = key; lastFx = g.fx.id; lastEv = 0;
      board.innerHTML = g.cells.map((c, i) => {
        const owner = g.order.find(u => g.homes[u] === i);
        return '<div class="iCell' + (g.safeSet.includes(i) ? ' safe' : '') + '" data-c="' + i + '" style="left:' + c.x + '%;top:' + c.y + '%;width:' + g.size + '%;height:' + g.size + '%' +
          (owner ? ';background:' + color(owner) : '') + '">' + (g.safeSet.includes(i) ? '✕' : '') + '</div>';
      }).join('');
    }
    if (!g.moves.some(m => m.n === sel)) sel = g.moves.length ? g.moves[0].n : 0;
    const opts = my ? g.moves.filter(m => m.n === sel) : [];
    board.querySelectorAll('.goal').forEach(e => e.classList.remove('goal'));
    opts.forEach(m => board.querySelector('[data-c="' + m.cell + '"]').classList.add('goal'));

    const at = {};
    g.order.forEach(u => g.tokens[u].forEach((cell, k) => (at[cell] = at[cell] || []).push(u + ':' + k)));
    board.querySelectorAll('.iTok').forEach(t => { if (!g.order.includes(t.dataset.u)) t.remove(); });
    g.order.forEach(u => g.tokens[u].forEach((cell, k) => {
      const id = u + ':' + k;
      let t = board.querySelector('[data-t="' + id + '"]');
      if (!t) { t = document.createElement('button'); t.className = 'iTok'; t.dataset.t = id; t.dataset.u = u; t.dataset.k = k; t.textContent = k + 1; board.appendChild(t); }
      const s = Math.max(4.6, g.size * (at[cell].length > 1 ? 0.55 : 0.72));
      t.style.width = t.style.height = s + '%';
      t.style.background = color(u);
      const pr = (g.pair[u] || []).find(p => p.includes(k));
      t.classList.toggle('pair', !!pr);
      t.textContent = pr ? '🔒' : k + 1;
      t.classList.toggle('can', u === uid && opts.some(m => m.k === k || (pr && m.k === pr[0])));
      t.setAttribute('aria-label', pname(u) + ' token ' + (k + 1));
      if (!animating[id]) place(t, g, cell, at[cell].length, at[cell].indexOf(id));
    }));
    if (g.fx.id > lastFx) {
      lastFx = g.fx.id;
      (g.fx.keys || []).forEach(id => {
        const t = board.querySelector('[data-t="' + id + '"]');
        if (!t) return;
        animating[id] = true; t.classList.add('hop');
        g.fx.steps.forEach((cell, i) => setTimeout(() => { place(t, g, cell, 1, 0); beep(350 + i * 60); }, i * 160));
        setTimeout(() => { delete animating[id]; t.classList.remove('hop'); if (S && S.gameType === 'isto' && S.isto) render(); }, g.fx.steps.length * 160 + 60);
      });
    }

    $('iTurn').className = my ? 'mine' : '';
    $('iTurn').textContent = S.phase !== 'playing' ? '🏆 Round over' : !my ? '⏳ ' + pname(g.cur) + "'s turn" :
      g.step === 'shuffle' ? '🔀 Your turn: shuffling…' : g.step === 'pick' ? '👇 Pick any card' : g.step === 'move' ? (g.draws ? '👉 Move a token, or shuffle again' : '👉 Pick a number, then a glowing token') : 'Nice!';
    const cards = $('iCards');
    cards.className = g.step === 'shuffle' ? 'shuffle' : g.step === 'pick' && my ? 'ready' : '';
    const html = [0, 1, 2, 3, 4].map(i => '<button data-i="' + i + '" class="' + (g.faces ? (g.pick === i ? 'sel' : 'face') : '') + '">' + (g.faces ? g.faces[i] : '?') + '</button>').join('');
    if (cards.dataset.h !== cards.className + html) { cards.dataset.h = cards.className + html; cards.innerHTML = html; }
    $('iStack').innerHTML = g.stack.length ? '<small>To play:</small>' + g.stack.map((v, n) => '<button data-n="' + n + '" class="' + (n === sel ? 'sel' : '') + '">' + v + '</button>').join('') : '';
    const acting = my && g.step === 'move';
    $('iMoves').innerHTML = !acting ? '' : (g.draws ? '<button data-act="istoDraw">🔀 Shuffle again (' + g.draws + ')</button>' : '') +
      (g.canPair ? '<button data-act="istoLock">🔒 Lock pair</button>' : '') +
      opts.map(m => '<button data-k="' + m.k + '" style="border-color:' + color(uid) + '">' + (m.pair ? '🔒 Pair' : 'Token ' + (m.k + 1)) + (m.to === g.finish ? ' 🏠' : '') + '</button>').join('') +
      (!g.moves.length && !g.draws ? '<button data-act="istoDone">End turn</button>' : '');
    $('iLog').innerHTML = g.log.slice().reverse().map(esc).join('<br>');
    $('iPlayers').innerHTML = g.order.map(u => '<span class="' + (u === g.cur ? 'on' : '') + '"><b style="color:' + color(u) + '">●</b> ' + esc(u === uid ? 'You' : pname(u)) +
      ' 🏠' + g.pos[u].filter(p => p === g.finish).length + '/4' + (g.kills[u] ? ' ⚔️' : '') + (S.host === uid && u !== uid && S.phase === 'playing' ? '<button data-r="' + u + '">✕</button>' : '') + '</span>').join('');
    if (g.ev.text && g.ev.id !== lastEv) bigNews(g.ev.text);
    lastEv = g.ev.id;
    if (my && !wasMine) buzz(120);
    wasMine = my;
    result(g);
  }
  function result(g) {
    const o = $('over');
    if (S.phase !== 'scored') { o.classList.add('hide'); return; }
    const host = S.host === uid;
    o.innerHTML = '<div class="panel"><h2>Round Results</h2>' + g.rankings.map((u, i) => '<p>' + (['🥇', '🥈', '🥉'][i] || i + 1) + ' ' + esc(pname(u)) + ' · +' + ((S.lastRoundPoints || {})[u] || 0) + '</p>').join('') +
      (host ? '<button class="big" onclick="nextRound()">Next Round ➜</button><button class="ghost" onclick="goLobby()">🏠 Lobby</button>' : '<p class="hint">Waiting for the host…</p>') +
      '<button class="ghost" onclick="closeOverlay()">Close</button></div>';
    o.classList.remove('hide');
  }
  view.onclick = e => {
    const d = e.target.dataset, g = S && S.isto;
    if (!g) return;
    if (d.r) {
      if (removeAsk === d.r) return send('removePlayer', { targetUid: d.r });
      removeAsk = d.r; return toast('Tap ✕ again to remove ' + pname(d.r));
    }
    if (d.i !== undefined && g.cur === uid && g.step === 'pick') return send('istoPick', { card: Number(d.i) });
    if (d.n !== undefined) { sel = Number(d.n); return render(); }
    if (d.act) return send(d.act);
    if (d.k !== undefined && g.cur === uid && g.step === 'move' && (!d.u || d.u === uid)) {
      let k = Number(d.k);
      const pr = (g.pair[uid] || []).find(p => p.includes(k));
      if (pr) k = pr[0];
      send('istoMove', { token: k, n: sel });
    }
  };
  return { render, hide: () => { view.classList.add('hide'); $('log').classList.remove('hide'); } };
})();
