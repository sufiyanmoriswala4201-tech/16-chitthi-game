/* Neon Bay graphics: textures, sky, instancing, bazaar, rain, smoke, bloom, auto quality */
const CityFX = (() => {
  let T, scene, rain, puffs = [], sky, moon, stars, bloom = null, slow = 0;
  const q = { high: true };
  function tex(w, h, draw, rx, ry) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); t.anisotropy = 4;
    return t;
  }
  const speck = (x, n, w, h, a) => { for (let i = 0; i < n; i++) { x.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '0,0,0,' : '255,255,255,') + Math.random() * a + ')'; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };
  const asphalt = () => tex(256, 256, (x, w, h) => {
    x.fillStyle = '#35383d'; x.fillRect(0, 0, w, h); speck(x, 5000, w, h, 0.18);
    x.strokeStyle = 'rgba(10,10,10,.7)';
    for (let i = 0; i < 9; i++) { let a = Math.random() * w, b = Math.random() * h; x.beginPath(); x.moveTo(a, b); for (let j = 0; j < 6; j++) { a += Math.random() * 30 - 15; b += Math.random() * 30 - 15; x.lineTo(a, b); } x.stroke(); }
  });
  const paint = () => tex(128, 128, (x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); speck(x, 1800, w, h, 0.1);
    for (let i = 0; i < 14; i++) { x.fillStyle = 'rgba(90,70,50,' + Math.random() * 0.14 + ')'; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 14, 0, 7); x.fill(); }
  }, 2, 1);
  function instances(geo, mat, list) {
    if (!list.length) return;
    const m = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D(), c = new T.Color();
    list.forEach((p, i) => {
      o.position.set(p[0], p[1], p[2]); o.rotation.set(0, p[3] || 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      if (p[4] !== undefined) m.setColorAt(i, c.setHex(p[4]));
    });
    m.frustumCulled = false; scene.add(m); return m;
  }
  /* night bazaar: stalls, standing crowd and string lights along the central roads */
  function bazaar(M) {
    const posts = [], cloth = [], bulbs = [], folk = [], heads = [], colors = [0xe53935, 0xfdd835, 0x1e88e5, 0x8e24aa, 0x43a047, 0xfb8c00];
    [1, 4].forEach(r => { for (let s = 8; s < M.roads[r].pts.length - 8; s += 3) {
      const p = M.at(r, s), ry = Math.atan2(p.dx, p.dz);
      [-1, 1].forEach(k => {
        const x = p.x + p.nx * k * 9, z = p.z + p.nz * k * 9;
        if (M.inside(x, z) || M.roadDist(x, z) < 7.5) return;
        posts.push([x, 0.5, z, ry]); cloth.push([x, 2.3, z, ry, colors[(s + k + 6) % 6]]);
        if (s % 2) { folk.push([x + p.dx, 0.75, z + p.dz, 0, colors[(s * 3) % 6]]); heads.push([x + p.dx, 1.65, z + p.dz]); }
      });
      if (s % 2 === 0) for (let i = -8; i <= 8; i++) bulbs.push([p.x + p.nx * i, 5.4 - Math.cos(i / 8 * 1.5708) * 0.9, p.z + p.nz * i, 0, colors[(i + 8) % 6]]);
    } });
    const lam = () => new T.MeshLambertMaterial({ color: 0xffffff });
    instances(new T.BoxGeometry(2.4, 1, 1.2), new T.MeshLambertMaterial({ color: 0x6d4c41 }), posts);
    instances(new T.ConeGeometry(1.9, 0.9, 4), lam(), cloth);
    instances(new T.CylinderGeometry(0.28, 0.2, 1.5, 8), lam(), folk);
    instances(new T.SphereGeometry(0.2, 8, 8), new T.MeshLambertMaterial({ color: 0xc68642 }), heads);
    instances(new T.SphereGeometry(0.11, 6, 6), new T.MeshBasicMaterial({ color: 0xffffff }), bulbs);
  }
  function init(three, sc) {
    T = three; scene = sc;
    sky = new T.Mesh(new T.SphereGeometry(450, 24, 16), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, map: tex(16, 256, x => {
      const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#02040f'); g.addColorStop(0.42, '#101a44'); g.addColorStop(0.5, '#5a3a78'); g.addColorStop(0.54, '#1a1430'); x.fillStyle = g; x.fillRect(0, 0, 16, 256);
    }), transparent: true }));
    moon = new T.Mesh(new T.SphereGeometry(9, 20, 16), new T.MeshBasicMaterial({ color: 0xf4f1da, fog: false }));
    const pos = [];
    for (let i = 0; i < 700; i++) { const a = Math.random() * 6.28, e = 0.1 + Math.random() * 1.4; pos.push(Math.cos(a) * Math.cos(e) * 420, Math.sin(e) * 420, Math.sin(a) * Math.cos(e) * 420); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    stars = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false }));
    const drops = [];
    for (let i = 0; i < 900; i++) drops.push(Math.random() * 60 - 30, Math.random() * 25, Math.random() * 60 - 30);
    const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(drops, 3));
    rain = new T.Points(rg, new T.PointsMaterial({ color: 0x9ecbff, size: 0.14, transparent: true, opacity: 0.7 }));
    rain.visible = false; rain.frustumCulled = false;
    scene.add(sky, moon, stars, rain);
  }
  const headlights = car => {
    const m = new T.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.09, depthWrite: false, blending: T.AdditiveBlending });
    const group = new T.Group();
    [-0.6, 0.6].forEach(x => { const c = new T.Mesh(new T.ConeGeometry(1.3, 9, 12, 1, true), m); c.rotation.x = -Math.PI / 2; c.position.set(x, 0.8, 6.8); group.add(c); });
    car.add(group); car.userData.beam = group;
  };
  function smoke(x, z) {
    if (puffs.length > 50) return;
    const p = new T.Mesh(new T.SphereGeometry(0.3, 6, 6), new T.MeshBasicMaterial({ color: 0xbbbbbb, transparent: true, opacity: 0.55, depthWrite: false }));
    p.position.set(x + Math.random() - 0.5, 0.4, z + Math.random() - 0.5); scene.add(p); puffs.push(p);
  }
  async function loadBloom(load, gl, cam) {
    const base = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/';
    for (const [file, name] of [['shaders/CopyShader', 'CopyShader'], ['shaders/LuminosityHighPassShader', 'LuminosityHighPassShader'], ['postprocessing/EffectComposer', 'EffectComposer'], ['postprocessing/RenderPass', 'RenderPass'], ['postprocessing/ShaderPass', 'ShaderPass'], ['postprocessing/UnrealBloomPass', 'UnrealBloomPass'], ['shaders/GammaCorrectionShader', 'GammaCorrectionShader']]) await load(base + file + '.js', () => T[name]);
    bloom = new T.EffectComposer(gl);
    bloom.addPass(new T.RenderPass(scene, cam));
    bloom.addPass(new T.UnrealBloomPass(new T.Vector2(innerWidth / 2, innerHeight / 2), 0.7, 0.4, 0.82));
    bloom.addPass(new T.ShaderPass(T.GammaCorrectionShader));
    bloom.setSize(innerWidth, innerHeight);
  }
  function frame(dt, gl, cam, me, night, raining) {
    sky.position.set(cam.position.x, 0, cam.position.z); sky.material.opacity = night;
    stars.position.copy(sky.position); stars.visible = night > 0.5;
    moon.position.set(cam.position.x - 180, 170, cam.position.z - 280); moon.visible = night > 0.4;
    rain.visible = q.high && raining;
    if (rain.visible) {
      rain.position.set(me.x, 0, me.z);
      const a = rain.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) a.setY(i, (a.getY(i) - dt * 28 + 25) % 25);
      a.needsUpdate = true;
    }
    puffs = puffs.filter(p => { p.scale.multiplyScalar(1 + dt * 2.5); p.position.y += dt; p.material.opacity -= dt * 0.7; if (p.material.opacity > 0) return true; scene.remove(p); p.geometry.dispose(); p.material.dispose(); return false; });
    /* slow phone: drop the heavy effects */
    slow = dt > 0.036 ? slow + dt : Math.max(0, slow - dt);
    if (q.high && slow > 4) { q.high = false; gl.setPixelRatio(1); gl.setSize(innerWidth, innerHeight); toast('Low graphics mode for smooth play'); }
    if (bloom && q.high && night > 0.5) bloom.render(); else gl.render(scene, cam);
  }
  return { q, tex, asphalt, paint, instances, bazaar, init, headlights, smoke, loadBloom, frame };
})();
