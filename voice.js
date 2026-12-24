/* Voice chat for every game (WebRTC). Uses socket, uid, currentCode, S from index.html */
(() => {
  const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  const peers = new Map();
  let joined = false, mic = false, speaker = true, ptt = false, stream = null, room = null, ac = null, meTalk = false;
  const fab = document.createElement('button');
  fab.id = 'voiceFab'; fab.textContent = '🎙️';
  const panel = document.createElement('div');
  panel.id = 'voicePanel'; panel.className = 'hide';
  document.body.append(fab, panel);
  const track = () => stream && stream.getAudioTracks()[0];

  function meter(s) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      ac.resume();
      const a = ac.createAnalyser(); a.fftSize = 256;
      ac.createMediaStreamSource(s).connect(a);
      const d = new Uint8Array(a.frequencyBinCount);
      return () => { a.getByteFrequencyData(d); return d.reduce((x, y) => x + y, 0) / d.length > 18; };
    } catch (e) { return () => false; }
  }
  let myLevel = () => false;

  async function setMic(on) {
    if (on && !track()) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        myLevel = meter(stream);
        peers.forEach(attach);
      } catch (e) { toast('Microphone permission is blocked'); on = false; }
    }
    mic = on;
    if (track()) track().enabled = on;
    socket.emit('voiceMic', on);
    draw();
  }
  function attach(p) {
    const t = p.pc.getTransceivers()[0];
    if (t && track()) { t.direction = 'sendrecv'; t.sender.replaceTrack(track()); }
  }
  function applyAudio(p) { p.audio.muted = !speaker || p.muted; p.audio.volume = p.vol; }

  function addPeer(info) {
    const pc = new RTCPeerConnection(ICE);
    const p = { ...info, pc, audio: new Audio(), muted: false, vol: 1, level: () => false, queue: [] };
    p.audio.autoplay = true; p.audio.playsInline = true;
    pc.onicecandidate = e => e.candidate && socket.emit('voiceSignal', { to: p.id, data: { ice: e.candidate } });
    pc.ontrack = e => {
      const s = new MediaStream([e.track]);
      p.audio.srcObject = s; applyAudio(p); p.audio.play().catch(() => {}); p.level = meter(s);
    };
    peers.set(p.id, p);
    return p;
  }
  function drop(id) {
    const p = peers.get(id);
    if (p) { p.pc.close(); p.audio.srcObject = null; peers.delete(id); draw(); }
  }

  socket.on('voicePeers', async list => {
    for (const info of list) {
      const p = addPeer(info);
      p.pc.addTransceiver('audio', { direction: 'sendrecv' });
      attach(p);
      await p.pc.setLocalDescription(await p.pc.createOffer());
      socket.emit('voiceSignal', { to: p.id, data: { sdp: p.pc.localDescription } });
    }
    draw();
  });
  socket.on('voiceNew', info => { if (joined) { addPeer(info); draw(); } });
  socket.on('voiceSignal', async ({ from, data }) => {
    const p = peers.get(from);
    if (!p) return;
    try {
      if (data.sdp) {
        await p.pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          const t = p.pc.getTransceivers()[0];
          t.direction = 'sendrecv';
          attach(p);
          await p.pc.setLocalDescription(await p.pc.createAnswer());
          socket.emit('voiceSignal', { to: from, data: { sdp: p.pc.localDescription } });
        }
        for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c);
      } else if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.ice);
      else p.queue.push(data.ice);
    } catch (e) { console.log('voice', e); }
  });
  socket.on('voiceMic', ({ id, mic: m }) => { const p = peers.get(id); if (p) { p.mic = m; draw(); } });
  socket.on('voiceLeft', ({ id }) => drop(id));
  socket.on('voiceForceMute', () => { setMic(false); toast('The host muted all mics'); });
  socket.on('connect', () => { if (joined) { [...peers.keys()].forEach(drop); setTimeout(() => socket.emit('voiceJoin', { uid, code: room, mic }), 1000); } });

  function join() {
    if (!currentCode) return toast('Join a room first');
    joined = true; room = currentCode;
    socket.emit('voiceJoin', { uid, code: room, mic: false });
    setMic(true);
  }
  function leave() {
    socket.emit('voiceLeave');
    [...peers.keys()].forEach(drop);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null; joined = mic = false; myLevel = () => false;
    draw();
  }

  function draw() {
    fab.textContent = !joined ? '🎙️' : mic ? '🎤' : '🔇';
    if (!joined) {
      panel.innerHTML = '<b>Voice chat</b><br><button data-a="join">📞 Join voice</button>';
      return;
    }
    let h = '<button data-a="mic">' + (mic ? '🎤 Mic on' : '🔇 Mic off') + '</button>' +
      '<button data-a="spk">' + (speaker ? '🔊 Speaker on' : '🔈 Speaker off') + '</button>' +
      '<button data-a="ptt">' + (ptt ? '✔ ' : '') + 'Push to talk</button>' +
      (ptt ? '<button id="pttBtn">✋ Hold to talk</button>' : '') +
      (S && S.host === uid ? '<button data-a="all">🤫 Mute all mics</button>' : '') +
      '<button data-a="leave">📴 Leave voice</button>';
    peers.forEach(p => {
      h += '<div class="vrow" data-id="' + p.id + '">' + (p.mic ? '🎤' : '🔇') + '<b>' + esc(p.name) + '</b>' +
        '<input type="range" min="0" max="1" step="0.1" value="' + p.vol + '"><button data-a="mute">' + (p.muted ? '🔈 Unmute' : '🔊 Mute') + '</button></div>';
    });
    panel.innerHTML = h + (peers.size ? '' : '<div class="vrow">No one else is in voice yet</div>');
    const hold = panel.querySelector('#pttBtn');
    if (hold) {
      const press = on => e => { e.preventDefault(); mic = on; if (track()) track().enabled = on; socket.emit('voiceMic', on); fab.textContent = on ? '🎤' : '🔇'; };
      hold.onpointerdown = press(true);
      hold.onpointerup = hold.onpointercancel = hold.onpointerleave = press(false);
      hold.style.touchAction = 'none';
    }
  }
  fab.onclick = () => { panel.classList.toggle('hide'); draw(); };
  panel.onclick = e => {
    const a = e.target.dataset.a, row = e.target.closest('.vrow'), p = row && peers.get(row.dataset.id);
    if (a === 'join') return join();
    if (a === 'leave') return leave();
    if (a === 'mic') return setMic(!mic);
    if (a === 'spk') { speaker = !speaker; peers.forEach(applyAudio); }
    if (a === 'ptt') { ptt = !ptt; if (ptt) setMic(false); }
    if (a === 'all') socket.emit('voiceMuteAll');
    if (a === 'mute' && p) { p.muted = !p.muted; applyAudio(p); }
    if (a) draw();
  };
  panel.oninput = e => {
    const p = peers.get(e.target.closest('.vrow').dataset.id);
    if (p) { p.vol = Number(e.target.value); applyAudio(p); }
  };
  setInterval(() => {
    if (joined && currentCode !== room) leave();
    meTalk = mic && myLevel();
    fab.classList.toggle('talk', meTalk);
    peers.forEach(p => { const r = panel.querySelector('[data-id="' + p.id + '"]'); if (r) r.classList.toggle('talk', p.level()); });
  }, 200);
})();
