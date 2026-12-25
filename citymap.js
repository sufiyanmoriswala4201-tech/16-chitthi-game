/* Neon Bay map, shared by server and browser so both agree on every wall */
(function (root) {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const DOOR = 2.4, ROAD = 6;
  const ctrl = [
    { loop: true, p: [[-190, -150], [-60, -205], [110, -185], [205, -90], [180, 70], [200, 180], [50, 210], [-90, 165], [-210, 190], [-220, 40]] },
    { p: [[-250, -30], [-160, -55], [-70, -10], [10, -40], [90, 10], [160, -15], [245, 20]] },
    { p: [[-40, -250], [-15, -140], [-70, -60], [-35, 40], [-80, 110], [-40, 250]] },
    { p: [[-220, 40], [-120, 75], [-35, 40], [60, 100], [200, 180]] },
    { p: [[-60, -205], [30, -110], [90, 10], [105, 110], [50, 210]] }
  ];
  const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const roads = ctrl.map(r => {
    const n = r.p.length, at = i => r.loop ? r.p[(i + n) % n] : r.p[Math.max(0, Math.min(n - 1, i))], pts = [];
    for (let i = 0; i < (r.loop ? n : n - 1); i++) {
      const q = [at(i - 1), at(i), at(i + 1), at(i + 2)], steps = Math.ceil(Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]) / 4);
      for (let s = 0; s < steps; s++) pts.push([0, 1].map(k => cat(q[0][k], q[1][k], q[2][k], q[3][k], s / steps)));
    }
    return { loop: !!r.loop, pts };
  });
  /* point, direction and left normal at index s of road r */
  function at(r, s) {
    const R = roads[r].pts, n = R.length, i = Math.max(0, Math.min(n - 1, Math.floor(s))), j = roads[r].loop ? (i + 1) % n : Math.min(n - 1, i + 1);
    const t = s - Math.floor(s), a = R[i], b = R[j], h = roads[r].loop ? R[(i + n - 1) % n] : R[Math.max(0, i - 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    if (i === j) { dx = a[0] - h[0]; dz = a[1] - h[1]; }
    const l = Math.hypot(dx, dz) || 1;
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: dx / l, dz: dz / l, nx: -dz / l, nz: dx / l };
  }
  const roadDist = (x, z) => Math.min(...roads.map(r => r.pts.reduce((m, p) => Math.min(m, Math.hypot(p[0] - x, p[1] - z)), 1e9)));
  const special = ['hospital', 'ammo', 'bank', 'police', 'cafe', 'hotel', 'garage', 'mall'];
  const buildings = [];
  for (let step = 2; step < 420; step += 6) roads.forEach((r, ri) => {
    if (step >= r.pts.length - 2) return;
    [1, -1].forEach(side => {
      const p = at(ri, step), w = 11 + rnd() * 9, d = 10 + rnd() * 7, off = ROAD + 5 + d / 2;
      const x = p.x + p.nx * side * off, z = p.z + p.nz * side * off, ry = Math.atan2(-p.nx * side, -p.nz * side);
      const c = Math.cos(ry), s = Math.sin(ry), rad = Math.hypot(w, d) / 2;
      if (Math.abs(x) > 230 || Math.abs(z) > 240 || Math.hypot(x - 40, z - 45) < 32) return;
      if (buildings.some(b => Math.hypot(b.x - x, b.z - z) < (b.rad + rad) * 0.95)) return;
      const probes = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [-1, 0], [1, 0]];
      if (probes.some(([u, v]) => roadDist(x + u * w / 2 * c + v * d / 2 * s, z - u * w / 2 * s + v * d / 2 * c) < ROAD + 2.5)) return;
      buildings.push({ x, z, w, d, ry, rad, hue: rnd(), tall: rnd() });
    });
  });
  const centre = buildings.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  centre.forEach((b, i) => {
    const far = Math.hypot(b.x, b.z);
    b.type = i < special.length ? special[i] : far < 100 ? (b.tall > 0.4 ? 'tower' : 'shop') : far < 165 ? (b.tall > 0.5 ? 'apartment' : 'shop') : 'house';
    b.h = b.type === 'tower' ? 26 + b.tall * 34 : b.type === 'apartment' ? 13 + b.tall * 9 : b.type === 'house' ? 5.5 : 8 + b.tall * 4;
  });
  const local = (b, x, z) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.ry), s = Math.sin(b.ry); return [dx * c - dz * s, dx * s + dz * c]; };
  const world = (b, u, v) => { const c = Math.cos(b.ry), s = Math.sin(b.ry); return [b.x + u * c + v * s, b.z - u * s + v * c]; };
  /* wall rectangles in building space: [centre u, centre v, half u, half v] */
  const walls = b => [[0, -b.d / 2, b.w / 2, 0.3], [-b.w / 2, 0, 0.3, b.d / 2], [b.w / 2, 0, 0.3, b.d / 2], ...[-1, 1].map(k => [k * (b.w / 2 + DOOR) / 2, b.d / 2, (b.w / 2 - DOOR) / 2, 0.3])];
  /* push a circle out of every wall; vehicles treat a building as solid */
  function collide(x, z, r) {
    let hit = false;
    for (const b of buildings) {
      if (Math.abs(b.x - x) > b.rad + r + 1 || Math.abs(b.z - z) > b.rad + r + 1) continue;
      for (const [cu, cv, hu, hv] of r > 1.2 ? [[0, 0, b.w / 2, b.d / 2]] : walls(b)) {
        const [u, v] = local(b, x, z), du = u - cu, dv = v - cv, ou = hu + r - Math.abs(du), ov = hv + r - Math.abs(dv);
        if (ou <= 0 || ov <= 0) continue;
        [x, z] = world(b, ou < ov ? u + ou * (Math.sign(du) || 1) : u, ou < ov ? v : v + ov * (Math.sign(dv) || 1));
        hit = true;
      }
    }
    return { x, z, hit };
  }
  const inside = (x, z) => buildings.find(b => { const [u, v] = local(b, x, z); return Math.abs(u) < b.w / 2 && Math.abs(v) < b.d / 2; });
  const api = { roads, buildings, at, collide, inside, world, roadDist, walls, DOOR, ROAD, LAND: 258, SEA: 340 };
  if (typeof module !== 'undefined') module.exports = api; else root.CityMap = api;
})(this);
