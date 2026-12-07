// VanDusen Botanical Garden (Oak St & W 37th Ave), rebuilt from OSM (src/vandusendata.js, tools/fetch-vandusen.mjs):
//  - the Elizabethan hedge maze (3,000 pyramidal cedars, planted 1981) near the garden's west edge, with an
//    observation terrace; a seeded perfect maze you can walk and solve, solid hedges (round colliders 'vdmaze'),
//    the hidden-game sundial in its heart (hiddengames.js uses MAZE.sundial)
//  - the Visitor Centre's orchid-shaped living roof (6 green petals round a glass oculus); the OSM box is skipped in city.js
//  - Formal Rose Garden blooms, turtles on a log in Livingstone Lake, a heron in Heron Lake
//  - surprise: winter Festival of Lights (coloured bulbs round the lakes and over the maze, 16:30–22:00)
// OSM has no maze outline; Kenmore Air / the garden say "near the western edge", so it sits in the open lawn there.
import * as THREE from 'three';
import { G, scene, std, inPoly, canvasTex, depthBias } from './core.js';
import { groundY, treeChunks, clearZones, lakeAt } from './terrain.js';
import { addFlatSurface, addDeck, buildings, bldGrid } from './city.js';
import { setColliders, _colliderGrids } from './colliders.js';
import { VDDATA } from './vandusendata.js';
import { discover } from './missions.js';
import { ui } from './ui.js';

// ---------- maze layout (pure data, so hiddengames.js can read the sundial spot before init) ----------
const N = 12, S = 2.5, HALF = N * S / 2;
const CX = -1262, CZ = 4900;   // centre (game metres): open lawn west of the Heritage Orchard
const X0 = CX - HALF, Z0 = CZ - HALF;
function rng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// hw[j][i]: wall along z = Z0 + j*S, x from X0+i*S (j 0..N); vw[i][j]: wall along x = X0 + i*S, z from Z0+j*S (i 0..N)
const hw = Array.from({ length: N + 1 }, () => Array(N).fill(true)), vw = Array.from({ length: N + 1 }, () => Array(N).fill(true));
(function carve() {
  const r = rng(1981), seen = Array.from({ length: N }, () => Array(N).fill(false)), st = [[0, 0]]; seen[0][0] = true;
  while (st.length) {
    const [i, j] = st[st.length - 1], nb = [];
    if (i > 0 && !seen[i - 1][j]) nb.push([i - 1, j]); if (i < N - 1 && !seen[i + 1][j]) nb.push([i + 1, j]);
    if (j > 0 && !seen[i][j - 1]) nb.push([i, j - 1]); if (j < N - 1 && !seen[i][j + 1]) nb.push([i, j + 1]);
    if (!nb.length) { st.pop(); continue; }
    const [a, b] = nb[Math.floor(r() * nb.length)];
    if (a !== i) vw[Math.max(a, i)][j] = false; else hw[Math.max(b, j)][i] = false;
    seen[a][b] = true; st.push([a, b]);
  }
  const c = N / 2;   // open 2x2 heart
  vw[c][c - 1] = vw[c][c] = false; hw[c][c - 1] = hw[c][c] = false;
  vw[N][c] = false;   // the one entrance: east side, facing the garden
})();
export const MAZE = { cx: CX, cz: CZ, half: HALF, cell: S, sundial: [CX, CZ], entrance: [X0 + N * S + 1.5, Z0 + (N / 2 + 0.5) * S] };
const inMaze = (x, z, pad = 0) => Math.abs(x - CX) < HALF + pad && Math.abs(z - CZ) < HALF + pad;
clearZones.push((x, z) => inMaze(x, z, 3) || (x > CX - 6 && x < CX + 6 && z > CZ + HALF && z < CZ + HALF + 10));

const P = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
const cen = p => { let x = 0, z = 0; for (const [a, b] of p) { x += a; z += b; } return [x / p.length, z / p.length]; };
const H = { lights: [], heron: null, turtles: null, mazeSeen: false, lightsSeen: false, turtleSeen: false, built: false };

function hedgeTex() {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#1f3d1c'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const g = 60 + Math.random() * 70 | 0; c.fillStyle = `rgb(${g * 0.45 | 0},${g},${g * 0.38 | 0})`; c.save(); c.translate(Math.random() * w, Math.random() * h); c.rotate(Math.random() * 6.3); c.fillRect(-5, -1.5, 10, 3); c.restore(); }
    for (let i = 0; i < 500; i++) { c.fillStyle = 'rgba(5,15,5,0.5)'; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 0, 6.3); c.fill(); }
  });
}
function clearTrees(test) {
  const Z = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const grp of treeChunks) { if (Math.abs(grp.userData.cx - CX) > 900 || Math.abs(grp.userData.cz - CZ) > 900) continue;
    for (const m of grp.children) { if (!m.userData.items) continue; for (const t of m.userData.items) if (test(t.x, t.z)) for (const [mm, i] of t.refs || []) { mm.userData.ring?.setBroken(mm, i, true); mm.setMatrixAt(i, Z); mm.instanceMatrix.needsUpdate = true; } } }
  const tg = _colliderGrids.get('trees'); if (tg) for (const [k, a] of tg) { const f = a.filter(c => !test(c.x, c.z)); if (f.length !== a.length) tg.set(k, f); }
}

// ---------- the maze ----------
function buildMaze() {
  const segs = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i < N; i++) if (hw[j][i]) segs.push([X0 + (i + 0.5) * S, Z0 + j * S, 0]);
  for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) if (vw[i][j]) segs.push([X0 + i * S, Z0 + (j + 0.5) * S, Math.PI / 2]);
  const HT = 2.6, TH = 0.95, tex = hedgeTex(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const mat = std('#ffffff', { map: tex, roughness: 0.95 });
  const geo = new THREE.BoxGeometry(S + TH, HT, TH, 6, 4, 1); geo.translate(0, HT / 2, 0);
  { const p = geo.attributes.position, uv = geo.attributes.uv; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k);   // lumpy cedar surface, world-ish UVs
      const n = Math.sin(x * 4.1 + y * 2.3) * 0.04 + Math.sin(y * 5.7 - x * 1.9) * 0.035; if (Math.abs(z) > TH / 2 - 0.01) p.setZ(k, z + Math.sign(z) * n); if (y > HT - 0.01) p.setY(k, y + n * 2);
      uv.setXY(k, (Math.abs(z) > TH / 2 - 0.01 ? x : z) / 2.2, y / 2.2); } geo.computeVertexNormals(); }
  const im = new THREE.InstancedMesh(geo, mat, segs.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const tipG = new THREE.ConeGeometry(0.42, 0.9, 7); tipG.translate(0, 0.45, 0);
  const tips = new THREE.InstancedMesh(tipG, std('#24461f', { map: tex, roughness: 0.95 }), segs.length * 3);
  const cols = []; let ti = 0;
  segs.forEach(([x, z, r], k) => {
    const y = groundY(x, z) - 0.15; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r); sc.set(1, 0.96 + ((k * 37) % 9) / 100, 1);
    m4.compose(new THREE.Vector3(x, y, z), q, sc); im.setMatrixAt(k, m4);
    const dx = Math.cos(r), dz = -Math.sin(r);
    for (let s = -1; s <= 1; s++) { const tx = x + dx * s * S / 3, tz = z + dz * s * S / 3; m4.compose(new THREE.Vector3(tx, y + HT * sc.y - 0.25, tz), q, sc.set(1, 0.7 + ((k + s * 13) % 7) / 12, 1)); tips.setMatrixAt(ti++, m4); }
    for (let s = -S / 2 - 0.3; s <= S / 2 + 0.31; s += 0.55) cols.push({ x: x + dx * s, z: z + dz * s, r: 0.52, top: y + HT + 0.3 });
  });
  for (const o of [im, tips]) { o.castShadow = o.receiveShadow = true; scene.add(o); }
  setColliders('vdmaze', cols);
  // gravel walks inside (a draped grid over the drawn ground)
  const n = 40, pg = new THREE.PlaneGeometry(HALF * 2 + 2, HALF * 2 + 2, n, n); pg.rotateX(-Math.PI / 2);
  const pp = pg.attributes.position; for (let k = 0; k < pp.count; k++) { const x = pp.getX(k) + CX, z = pp.getZ(k) + CZ; pp.setXYZ(k, x, groundY(x, z) + 0.05, z); } pg.computeVertexNormals();
  const gravel = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#857a64'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { const g = 95 + Math.random() * 55 | 0; c.fillStyle = `rgb(${g},${g * 0.93 | 0},${g * 0.8 | 0})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  gravel.wrapS = gravel.wrapT = THREE.RepeatWrapping; gravel.repeat.set(14, 14);
  const gm = new THREE.MeshStandardMaterial({ map: gravel, roughness: 1 }); depthBias(gm, 0.0004);
  const floor = new THREE.Mesh(pg, gm); floor.receiveShadow = true; scene.add(floor);
  // stone gate pillars at the entrance + a wooden sign
  const [ex, ez] = MAZE.entrance, ey = groundY(ex, ez);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.9, 0.6), std('#a49c8a')); p.position.set(X0 + N * S + 0.2, ey + 1.45, ez + s * 1.5); p.castShadow = true; scene.add(p);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), std('#a49c8a')); b.position.set(p.position.x, ey + 3.1, p.position.z); scene.add(b); }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: canvasTex(256, 96, (c, w, h) => { c.fillStyle = '#4a3420'; c.fillRect(0, 0, w, h); c.fillStyle = '#f1e4c8'; c.font = 'bold 30px Georgia'; c.textAlign = 'center'; c.fillText('ELIZABETHAN', w / 2, 40); c.fillText('MAZE', w / 2, 78); }, false) }));
  sign.position.set(ex + 2.2, ey + 1.4, ez - 2.6); sign.rotation.y = Math.PI / 2; scene.add(sign);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.2, 0.1), std('#4a3420')); post.position.set(ex + 2.2, ey + 0.6, ez - 2.6); scene.add(post);
  // observation terrace on the south side (look down on the pattern)
  const tz0 = CZ + HALF + 2.5, tz1 = tz0 + 5, tx0 = CX - 5, tx1 = CX + 5, ty = Math.max(groundY(CX, tz0), groundY(CX, tz1)) + 2.8;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(tx1 - tx0, 0.25, tz1 - tz0), std('#8a6a48')); deck.position.set(CX, ty - 0.12, (tz0 + tz1) / 2); deck.castShadow = deck.receiveShadow = true; scene.add(deck);
  addFlatSurface([tx0, tz0, tx1, tz0, tx1, tz1, tx0, tz1], ty);
  const tcol = [];
  for (const [x, z] of [[tx0 + 0.3, tz0 + 0.3], [tx1 - 0.3, tz0 + 0.3], [tx0 + 0.3, tz1 - 0.3], [tx1 - 0.3, tz1 - 0.3]]) { const g = groundY(x, z), p = new THREE.Mesh(new THREE.BoxGeometry(0.3, ty - g, 0.3), std('#5e4630')); p.position.set(x, (ty + g) / 2, z); scene.add(p); tcol.push({ x, z, r: 0.25, top: ty - 0.3 }); }
  for (const [ax, az, bx, bz] of [[tx0, tz0, tx1, tz0], [tx0, tz0, tx0, tz1], [tx1, tz0, tx1, tz1]]) {   // railings (north side open edge gets one too)
    const L = Math.hypot(bx - ax, bz - az), r = new THREE.Mesh(new THREE.BoxGeometry(L, 0.08, 0.08), std('#5e4630')); r.position.set((ax + bx) / 2, ty + 1.0, (az + bz) / 2); r.rotation.y = -Math.atan2(bz - az, bx - ax); scene.add(r); }
  // stairs down from the back (south edge, middle 2 m)
  const sg = groundY(CX, tz1 + 5.5), st = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, Math.hypot(5.5, ty - sg)), std('#7a5c3e')); st.position.set(CX, (ty + sg) / 2, tz1 + 2.75); st.rotation.x = Math.atan2(ty - sg, 5.5); scene.add(st);
  addDeck(CX, tz1, ty, CX, tz1 + 5.5, sg, 1);
  setColliders('vdterrace', tcol);
  return segs.length;
}

// ---------- visitor centre: orchid roof ----------
function visitorCentre() {
  const b = VDDATA.building.find(b => /Visitor Centre/.test(b.n)); if (!b) return;
  const poly = P(b.p); const [cx, cz] = cen(poly); let base = 1e9; for (const [x, z] of poly) base = Math.min(base, groundY(x, z));
  const WH = 4.2, top = base + WH;
  // glass + timber walls
  const pos = [], nor = [];
  for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length]; const nx = bz - az, nz = -(bx - ax), L = Math.hypot(nx, nz) || 1;
    for (const [x, y, z] of [[ax, base - 1, az], [bx, base - 1, bz], [bx, top, bz], [ax, base - 1, az], [bx, top, bz], [ax, top, az]]) { pos.push(x, y, z); nor.push(nx / L, 0, nz / L); } }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const walls = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: '#7f9aa3', metalness: 0.6, roughness: 0.12, side: THREE.DoubleSide, emissive: '#2a2416', emissiveIntensity: 0.3 })); scene.add(walls);
  const flat = []; for (const [x, z] of poly) flat.push(x, z);
  const rec = { p: new Float32Array(flat), top, base, x: cx, z: cz, name: 'VanDusen Visitor Centre', h: WH }; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } Object.assign(rec, { x0, z0, x1, z1 }); buildings.push(rec); bldGrid.addBox(x0, z0, x1, z1, rec);
  // edge distance from the centre along an angle (ray vs outline)
  const edge = a => { const dx = Math.cos(a), dz = Math.sin(a); let best = 30; for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-6) continue;
      const t = ((ax - cx) * ez - (az - cz) * ex) / den, u = ((ax - cx) * dz - (az - cz) * dx) / den; if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t); } return best; };
  const roofTex = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#5d7a3a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { const g = 80 + Math.random() * 80 | 0; c.fillStyle = `rgb(${g * 0.75 | 0},${g},${g * 0.45 | 0})`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); } for (let i = 0; i < 160; i++) { c.fillStyle = Math.random() < 0.5 ? '#c98bb0' : '#e8d36a'; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  const rm = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.95, side: THREE.DoubleSide }), rim = std('#6b5235');
  const PET = 6, rIn = 5, NU = 10, NV = 10;
  for (let k = 0; k < PET; k++) {
    const mid = k / PET * Math.PI * 2 + 0.3, span = Math.PI * 2 / PET * 0.96, v = [], uv = [], idx = [];
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
      const u = i / NU, s = j / NV - 0.5, a = mid + s * span * (1 - 0.45 * u * u);
      const R = rIn + (edge(a) + 2.5 - rIn) * u, swell = Math.cos(s * Math.PI);   // petals swell in the middle, curl up at the tip
      v.push(cx + Math.cos(a) * R, top + 0.6 + 1.6 * swell * Math.sin(u * Math.PI) + 2.6 * Math.pow(u, 3) + 0.8 * (1 - u), cz + Math.sin(a) * R); uv.push(u * 3, s * 3);
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b2 = a + NV + 1; idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, rm); m.castShadow = m.receiveShadow = true; scene.add(m);
    // timber fascia along the petal's edges
    for (const e of [0, NV]) { const pts = []; for (let i = 0; i <= NU; i++) { const o = (i * (NV + 1) + e) * 3; pts.push(new THREE.Vector3(v[o], v[o + 1] - 0.15, v[o + 2])); }
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.18, 5), rim)); }
  }
  const ocu = new THREE.Mesh(new THREE.CylinderGeometry(rIn * 0.9, rIn * 1.05, 2.4, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#9fc2cc', metalness: 0.7, roughness: 0.1, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
  ocu.position.set(cx, top + 1.6, cz); scene.add(ocu);
}

// ---------- plantings + surprises ----------
const ROSE_COL = ['#c2185b', '#e53e3e', '#f6a5c0', '#fff1e0', '#f6c344', '#d4507a'];
let roses = null, roseSeason = '';
function buildRoses() {
  const g = VDDATA.garden.find(g => g.n === 'Formal Rose Garden'); if (!g) return;
  const poly = P(g.p), pts = []; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  for (let x = x0 + 2; x < x1 - 1; x += 1.6) for (let z = z0 + 2; z < z1 - 1; z += 1.6) if (inPoly(x, z, poly) && Math.abs(x - (x0 + x1) / 2) > 1.2 && Math.abs(z - (z0 + z1) / 2) > 1.2) pts.push([x, z]);   // a cross walk through the middle
  const bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.45, 1), std('#2f5226', { roughness: 0.9 }), pts.length);
  const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), std('#ffffff', { roughness: 0.6 }), pts.length * 6);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  pts.forEach(([x, z], i) => { const y = groundY(x, z); m.makeScale(1, 0.8, 1).setPosition(x, y + 0.4, z); bush.setMatrixAt(i, m);
    for (let k = 0; k < 6; k++) { const a = k * 1.05 + i; m.makeTranslation(x + Math.cos(a) * 0.38, y + 0.55 + (k % 3) * 0.12, z + Math.sin(a) * 0.38); fl.setMatrixAt(i * 6 + k, m); fl.setColorAt(i * 6 + k, c.set(ROSE_COL[(i + (k > 3 ? 1 : 0)) % ROSE_COL.length])); } });
  scene.add(bush, fl); roses = fl;
}
function heronAndTurtles() {
  const lake = n => VDDATA.water.find(w => w.n === n);
  const hl = lake('Heron Lake'), ll = lake('Livingstone Lake');
  if (hl) { const p = P(hl.p), [x, z] = [p[8][0] * 0.8 + cen(p)[0] * 0.2, p[8][1] * 0.8 + cen(p)[1] * 0.2], g = new THREE.Group(), gr = std('#8e9aa5'), y = groundY(x, z);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), gr); body.scale.set(0.7, 0.8, 1.5); body.position.y = 1.0; g.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.55, 6), gr); neck.position.set(0, 1.35, -0.25); neck.rotation.x = 0.4; g.add(neck);
    const head = new THREE.Group(); head.position.set(0, 1.6, -0.36); g.add(head); head.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), std('#e8ecef')));
    const bill = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.22, 5), std('#d9a531')); bill.rotation.x = -Math.PI / 2; bill.position.z = -0.14; head.add(bill);
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.95, 4), std('#5a4a2a')); l.position.set(s * 0.06, 0.45, 0); g.add(l); }
    g.position.set(x, (lakeAt(x, z)?.y ?? y) - 0.45, z); scene.add(g); H.heron = { g, head, t: 0 }; }
  if (ll) { const p = P(ll.p), [cx, cz] = cen(p), [ex, ez] = p[4], x = cx * 0.55 + ex * 0.45, z = cz * 0.55 + ez * 0.45, g = new THREE.Group();
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 4.5, 8), std('#5a4632')); log.rotation.z = Math.PI / 2; log.rotation.y = 0.5; g.add(log);
    for (let k = 0; k < 3; k++) { const t = new THREE.Group(), sh = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, 6.3, 0, 1.4), std('#3d4a2a')); sh.scale.set(1, 0.55, 1.25); t.add(sh);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), std('#4a5a2a')); hd.position.set(0, 0.04, -0.23); t.add(hd); t.position.set(-1.3 + k * 1.2, 0.24, 0); t.rotation.y = 0.5 + k * 0.3; g.add(t); }
    g.position.set(x, lakeAt(x, z)?.y ?? groundY(x, z), z); H.turtles = g; scene.add(g); }
}
const BULB = ['#ff3b3b', '#ffd23b', '#3bff6a', '#3bb6ff', '#c23bff', '#ff8a3b', '#ffffff'];
function buildLights() {
  const pos = [], col = [], c = new THREE.Color();
  const add = (x, z, y) => { pos.push(x, y, z); c.set(BULB[pos.length / 3 % BULB.length | 0]); col.push(c.r, c.g, c.b); };
  for (const w of VDDATA.water) { const p = P(w.p); for (let i = 0; i < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length], L = Math.hypot(bx - ax, bz - az); for (let s = 0; s < L; s += 1.6) { const x = ax + (bx - ax) * s / L, z = az + (bz - az) * s / L; add(x, z, groundY(x, z) + 0.5); } } }
  for (let i = 0; i <= N; i++) for (let k = 0; k < N * S; k += 0.8) { add(X0 + i * S, Z0 + k, groundY(X0 + i * S, Z0 + k) + 2.75); add(X0 + k, Z0 + i * S, groundY(X0 + k, Z0 + i * S) + 2.75); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  pts.visible = false; scene.add(pts); H.lights = pts;
}

export function initVanDusen() {
  if (!VDDATA.outline) return;
  clearTrees((x, z) => inMaze(x, z, 3) || (x > CX - 7 && x < CX + 7 && z > CZ + HALF && z < CZ + HALF + 12));
  const n = buildMaze(); visitorCentre(); buildRoses(); heronAndTurtles(); buildLights();
  H.outline = P(VDDATA.outline); H.built = true; window.__vdHedges = n;
}

let tt = 0;
export function updateVanDusen(dt, pl) {
  if (!H.built) return;
  const d = Math.hypot(pl.x - (-930), pl.z - 4810); if (d > 900) return;
  tt += dt;
  const winterNight = G.season === 'winter' && (G.hour >= 16.5 && G.hour < 22);
  H.lights.visible = winterNight;
  if (winterNight) { H.lights.material.size = 0.3 + 0.08 * Math.sin(tt * 3);
    if (!H.lightsSeen && inPoly(pl.x, pl.z, H.outline)) { H.lightsSeen = true; discover('vdlights'); ui.toast('✨ Festival of Lights', 'A million coloured lights over the lakes and the maze. VanDusen has run this every December since 1984.', 6000); } }
  if (roses && roseSeason !== G.season) { roseSeason = G.season; roses.visible = G.season === 'summer' || G.season === 'fall' && G.doy < 290; }
  if (H.heron) { const h = H.heron; h.t += dt; const k = h.t % 9; h.head.position.z = -0.36 - (k > 8.2 ? Math.sin((k - 8.2) / 0.8 * Math.PI) * 0.35 : 0); h.head.position.y = 1.6 - (k > 8.2 ? Math.sin((k - 8.2) / 0.8 * Math.PI) * 0.6 : 0); h.g.rotation.y = Math.sin(h.t * 0.1) * 0.6; }
  if (!H.mazeSeen && Math.hypot(pl.x - CX, pl.z - CZ) < 2.2) { H.mazeSeen = true; discover('vdmaze'); ui.toast('🌿 The heart of the maze', '3,000 pyramidal cedars, planted in 1981. One of only a handful of Elizabethan hedge mazes in North America.', 6000); }
  if (H.turtles && !H.turtleSeen && Math.hypot(pl.x - H.turtles.position.x, pl.z - H.turtles.position.z) < 25) { H.turtleSeen = true; discover('vdturtle'); ui.toast('🐢 Turtles on a log', 'Red-eared sliders, released pets, have lived in VanDusen\'s lakes for years. They bask on sunny logs.', 5000); }
}
export const _vd = { MAZE, hw, vw, H };
