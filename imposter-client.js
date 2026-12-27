/* Imposter Word screen. Uses socket, uid, currentCode, S, $, esc, pname, beep, buzz, toast, selectGame */
const ImposterUI = (() => {
  const css = document.createElement('style');
  css.textContent = '#imView{max-width:440px;margin:0 auto}#imTurn{text-align:center;font-weight:800;padding:10px;border-radius:12px;border:2px solid var(--line)}#imTurn.mine{background:var(--gold);color:var(--btnfg);font-size:20px}' +
    '#imCard{display:block;width:170px;height:104px;margin:10px auto;border-radius:14px;border:3px solid var(--gold);background:repeating-linear-gradient(45deg,#4a148c 0 8px,#1a237e 8px 16px);color:#fff;font:800 17px sans-serif;user-select:none;-webkit-user-select:none;touch-action:none}#imCard.open{background:#fff;color:#1a237e;font-size:23px}#imCard.deal{animation:imDeal .5s ease-in-out 8 alternate}@keyframes imDeal{from{transform:translateX(-90px) rotate(-18deg)}to{transform:translateX(90px) rotate(18deg)}}' +
    '#imView input{width:100%;margin:4px 0}#imAct{display:flex;gap:6px}#imAct button,#imHostBox button,#imList button,#imLobby button{padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--fg);font-weight:700}#imAct button{flex:1}' +
    '.imP{display:flex;align-items:center;gap:8px;border:2px solid var(--line);border-radius:12px;padding:7px 10px;margin:5px 0}.imP.on{border-color:var(--gold);box-shadow:0 0 10px var(--gold)}.imP.out{opacity:.4}.imP div{flex:1;font-size:13px}.imP small{display:block;color:var(--mut)}#imLog{font-size:12px;color:var(--mut);margin:8px 0 80px}#imLobby{text-align:center;margin:8px 0}#imLobby button.on{background:var(--gold);color:var(--btnfg)}';
  document.head.appendChild(css);
  const view = document.createElement('div');
  view.id = 'imView'; view.className = 'hide';
  view.innerHTML = '<div id="imTurn"></div><div id="imHostBox" class="hide"><input id="imMain" type="password" maxlength="24" placeholder="Word for the players" autocomplete="off"><input id="imOdd" type="password" maxlength="24" placeholder="Word for the imposter" autocomplete="off"><div id="imAct2"><button data-a="eye">👁 Show</button> <button data-a="deal">🔀 Shuffle &amp; deal</button></div></div>' +
    '<button id="imCard"></button><div id="imBot" class="hide"><button class="big" data-a="bot">🤖 Let the bot pick words</button></div>' +
    '<div id="imMine" class="hide"><input id="imClue" maxlength="40" placeholder="Speak your clue (typing is optional)" autocomplete="off"><div id="imAct"><button data-a="next">✅ Next</button><button data-a="pass">⏭ Pass</button></div></div>' +
    '<div id="imGuessBox" class="hide"><input id="imGuessIn" maxlength="24" placeholder="Guess the other word"><button class="big" data-a="guess">Guess</button></div>' +
    '<div id="imVoteBtns"></div><div id="imList"></div><div id="imLog"></div>';
  $('screen-game').appendChild(view);
  const first = document.querySelector('.game-btn'), pick = first.cloneNode(false);
  pick.dataset.game = 'imposter'; pick.classList.remove('selected');
  pick.innerHTML = '🕵️<br><b>Imposter Word</b><br><small>4–10 players</small>';
  pick.onclick = () => selectGame('imposter');
  first.parentNode.appendChild(pick);
  const lob = document.createElement('div');
  lob.id = 'imLobby'; lob.className = 'hide';
  $('go').parentNode.parentNode.insertBefore(lob, $('go').parentNode);
  const send = (ev, x) => socket.emit(ev, { uid, code: currentCode, ...x });
  lob.onclick = e => { if (e.target.dataset.h && S.host === uid) send('imHost', { host: e.target.dataset.h }); };

  let open = false, offset = 0, turnKey = '', dealt = false;
  const card = view.querySelector('#imCard');
  const face = () => {
    const g = S && S.im;
    if (!g) return;
    const watching = !g.order.includes(uid);
    card.className = (open ? 'open' : '') + (g.step === 'deal' ? ' deal' : '');
    card.textContent = watching ? (g.host === uid ? '🎤 You are the host' : '👀 Watching') : !g.word ? 'Waiting for cards' : open ? g.word : 'Hold to see your word';
    if (g.secret && (open || S.phase === 'scored') && g.host === uid) card.textContent = g.secret.main + ' / ' + g.secret.odd;
  };
  card.onpointerdown = () => { open = true; face(); };
  card.onpointerup = card.onpointerleave = card.onpointercancel = () => { open = false; face(); };
  card.oncontextmenu = e => e.preventDefault();
  view.onclick = e => {
    const d = e.target.dataset, g = S && S.im;
    if (!g) return;
    if (d.a === 'eye') ['imMain', 'imOdd'].forEach(i => $(i).type = $(i).type === 'password' ? 'text' : 'password');
    if (d.a === 'deal') {
      const main = $('imMain').value.trim(), odd = $('imOdd').value.trim();
      if (!main || !odd || main.toLowerCase() === odd.toLowerCase()) return toast('Write two different words');
      send('imWords', { main, odd });
    }
    if (d.a === 'bot') send('imBot');
    if (d.a === 'next' || d.a === 'pass') { send('imNext', { text: $('imClue').value, pass: d.a === 'pass' }); $('imClue').value = ''; }
    if (d.a === 'ready') send('imReady');
    if (d.a === 'lock') send('imLock');
    if (d.a === 'guess') send('imGuess', { text: $('imGuessIn').value });
    if (d.v) send('imVote', { target: d.v });
    if (d.r) send('removePlayer', { targetUid: d.r });
  };
  setInterval(() => {
    const g = S && S.gameType === 'imposter' && S.phase === 'playing' && S.im;
    const el = $('imSec');
    if (g && el) el.textContent = g.deadline ? Math.max(0, Math.ceil((g.deadline - Date.now() - offset) / 1000)) + 's' : '';
  }, 200);

  function render() {
    const g = S.im;
    if (!g) return;
    offset = S.serverNow - Date.now();
    ['chitthiView', 'nomercyView', 'log', 'tbar'].forEach(id => $(id).classList.add('hide'));
    view.classList.remove('hide');
    $('gameCode').textContent = currentCode;
    $('gameRound').textContent = S.roundNumber || 1;
    $('gameScore').textContent = ((S.players[uid] || {}).points || 0).toLocaleString();
    const playing = S.phase === 'playing', alive = g.order.includes(uid) && !g.out.includes(uid);
    const mine = playing && g.turn === uid;
    const who = u => u === uid ? 'You' : pname(u);
    const hostName = g.host === 'bot' ? 'The bot' : pname(g.host);
    $('imTurn').className = mine ? 'mine' : '';
    $('imTurn').innerHTML = (!playing ? '🏁 Game over' : g.step === 'words' ? '✍️ ' + esc(hostName) + ' is writing the words' : g.step === 'deal' ? '🔀 Shuffling and dealing…' :
      g.step === 'vote' ? '🗳 Final vote (' + g.locked.length + ' locked)' : g.step === 'guess' ? (mine ? '🎯 You were the imposter! Guess the word' : '🎯 ' + esc(pname(g.turn)) + ' is guessing') :
      mine ? '👉 YOUR TURN: give one short clue' : '⏳ ' + esc(pname(g.turn)) + ' is speaking · Round ' + g.round) + ' <span id="imSec"></span>';
    const key = g.step + g.turn + g.round;
    if (key !== turnKey) { turnKey = key; open = false; if (mine) { buzz(150); beep(700); } }
    const show = (id, on) => $(id).classList.toggle('hide', !on);
    show('imHostBox', playing && g.step === 'words' && g.host === uid);
    show('imBot', playing && g.step === 'words' && S.host === uid);
    show('imMine', mine && g.step === 'clue');
    show('imGuessBox', mine && g.step === 'guess');
    view.querySelector('[data-a="pass"]').disabled = g.passed.includes(uid);
    face();
    let buttons = '';
    if (playing && alive && g.step === 'clue' && g.round > (g.minRound || 2)) buttons = '<button class="big" data-a="ready"' + (g.ready.includes(uid) ? ' disabled' : '') + '>✋ Final vote (' + g.ready.length + '/' + (Math.floor((g.order.length - g.out.length) / 2) + 1) + ')</button>';
    if (playing && alive && g.step === 'vote') buttons = '<button class="big" data-a="lock"' + (g.locked.includes(uid) || !g.votes[uid] ? ' disabled' : '') + '>' + (g.locked.includes(uid) ? '✔ Vote locked' : '🔒 Lock my vote') + '</button>';
    $('imVoteBtns').innerHTML = buttons;
    const canVote = playing && alive && (g.step === 'clue' || g.step === 'vote') && !g.locked.includes(uid);
    $('imList').innerHTML = g.order.map(u => {
      const got = g.order.filter(x => g.votes[x] === u).map(who);
      const clues = g.clues.filter(c => c.u === u).map(c => c.text);
      const out = g.out.includes(u);
      return '<div class="imP' + (g.turn === u ? ' on' : '') + (out ? ' out' : '') + '"><div><b>' + esc(who(u)) + (out ? ' · out' : '') + '</b>' +
        (clues.length ? '<small>💬 ' + esc(clues.join(' · ')) + '</small>' : '') +
        (g.votes[u] ? '<small>👉 voted ' + esc(who(g.votes[u])) + '</small>' : '') +
        (got.length ? '<small>🗳 ' + got.length + ' from ' + esc(got.join(', ')) + '</small>' : '') + '</div>' +
        (canVote && u !== uid && !out ? '<button data-v="' + u + '">' + (g.votes[uid] === u ? '✔' : 'Vote') + '</button>' : '') +
        (playing && S.host === uid && u !== uid ? '<button data-r="' + u + '">✕</button>' : '') + '</div>';
    }).join('');
    $('imLog').innerHTML = g.log.slice().reverse().map(esc).join('<br>');
    const o = $('over');
    if (S.phase !== 'scored') { dealt = true; return o.classList.add('hide'); }
    o.innerHTML = '<div class="panel"><h2>' + (g.result === 'imposter' ? '🕵️ Imposter wins!' : '🎉 Players win!') + '</h2><p>Imposter: <b>' + esc(pname(g.secret.imposter)) + '</b></p><p>Players’ word: <b>' + esc(g.secret.main) + '</b><br>Imposter’s word: <b>' + esc(g.secret.odd) + '</b></p>' +
      (S.host === uid ? '<button class="big" onclick="nextRound()">Next Round ➜</button><button class="ghost" onclick="goLobby()">🏠 Lobby</button>' : '<p class="hint">Waiting for the room admin…</p>') +
      '<button class="ghost" onclick="closeOverlay()">Close</button></div>';
    o.classList.remove('hide');
  }
  function lobby(on) {
    lob.classList.toggle('hide', !on);
    if (!on) return;
    const chosen = S.players[S.imHost] && !S.players[S.imHost].isBot ? S.imHost : 'bot';
    const opts = [['bot', '🤖 Bot']].concat(S.order.filter(u => !S.players[u].isBot).map(u => [u, pname(u)]));
    lob.innerHTML = '<p><b>Who writes the words?</b> The word host does not play.</p>' + opts.map(([u, n]) => '<button type="button" data-h="' + u + '" class="' + (u === chosen ? 'on' : '') + '">' + esc(n) + '</button>').join(' ');
  }
  return { render, lobby, hide: () => view.classList.add('hide') };
})();
