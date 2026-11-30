// Garibaldi Provincial Park (Garibaldi Lake, Black Tusk, Panorama Ridge, Taylor Meadows, Helm Creek) and Joffre Lakes
// Provincial Park (Lower / Middle / Upper Joffre Lake under the Matier Glacier). 2026-11-29.
// The ground, lakes, glaciers and the Tusk's shape are in terrain.js (20 m data from tools/fetch-alpine.mjs); the trails come
// in through alpineinject.js (so trails.js gives them signs, markers and hikers). This module adds what makes the places:
//  - milky turquoise shallows around every glacial lake, the Tusk's dark lava columns
//  - creeks and waterfalls (animated, foaming where steep) with spray, the Middle Joffre log jam + its little treed island
//  - campgrounds (tent pads, tents, cooking shelters, outhouses, food caches), BC Parks signs, talus boulders
//  - viewpoint toasts with real facts + secrets, the Joffre day-use pass and a ranger who checks it
//  - surprises: Canada jays that land on your hand (and steal your snack), a marmot whistle chorus, a rare wolverine,
//    northern lights over the Tusk on clear nights
import * as THREE from 'three';
import { G, scene, clamp, hash2, vnoise, canvasTex, depthBias, tapped, pick, R } from './core.js';
import { maskAt, heightAt, groundY, lakes, lakeAt, GARI_RECT, JOFFRE_RECT, TUSK, alpineSurf, glacialMat, WATER_T, inAlpine, FOLIAGE, isSnow } from './terrain.js';
import { SPECIES_GEO } from './trees.js';
import { ALPINE } from './alpinedata.js';
import { setColliders } from './colliders.js';
import { ui } from './ui.js';
import { discover, activeMission } from './missions.js';
import { makeHuman, newLook } from './people.js';
import { beep, noise } from './sound.js';
import { _fauna } from './fauna.js';
import { bake, SP, BX, CN } from './tint.js';

let pl = null; const built = { ok: false };
const near = (x, z, r) => pl && Math.hypot(pl.x - x, pl.z - z) < r;
const day = () => (G.hour ?? 12) > 7 && (G.hour ?? 12) < 19.5;
const poly = l => l.p;
const centroid = p => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [x / (p.length / 2), z / (p.length / 2)]; };
function pip(x, z, p) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (((p[i + 1] > z) !== (p[j + 1] > z)) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }
const lakeNamed = re => lakes.find(l => re.test(l.name || ''));
const vcMat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o });

// ---------- milky turquoise shallows: a soft band just inside every glacial lake's shore ----------
function buildRims() {
  const P = [], C = [], I = [];
  for (const l of lakes) {
    if (!l.glacial || !inAlpine(l.p[0], l.p[1])) continue;
    const p = poly(l), n = p.length / 2; if (n < 4) continue;
    let ar = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) ar += (p[j] - p[i]) * (p[j + 1] + p[i + 1]);
    const W = clamp(Math.sqrt(Math.abs(ar / 2)) / 7, 3, 22), y = l.y + 0.05, base = P.length / 3;
    // which way is "into the lake"? test one edge normal
    const nx0 = -(p[3] - p[1]), nz0 = p[2] - p[0], L0 = Math.hypot(nx0, nz0) || 1, mx = (p[0] + p[2]) / 2, mz = (p[1] + p[3]) / 2;
    const sgn = pip(mx + nx0 / L0 * 1.5, mz + nz0 / L0 * 1.5, p) ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const a = (k - 1 + n) % n, b = (k + 1) % n, tx = p[b * 2] - p[a * 2], tz = p[b * 2 + 1] - p[a * 2 + 1], L = Math.hypot(tx, tz) || 1;
      const nx = -tz / L * sgn, nz = tx / L * sgn, x = p[k * 2], z = p[k * 2 + 1], w = W * (0.6 + 0.8 * vnoise(x * 0.02, z * 0.02));
      P.push(x - nx * 0.6, y, z - nz * 0.6, x + nx * w, y, z + nz * w);
      C.push(0.66, 0.86, 0.8, 0.9, 0.3, 0.72, 0.7, 0);
      const q = base + k * 2, r = base + ((k + 1) % n) * 2; I.push(q, q + 1, r, r, q + 1, r + 1);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  depthBias(m.material, 0.0002); m.renderOrder = 2; m.frustumCulled = false; scene.add(m);
}

// ---------- the Black Tusk: dark columnar lava (andesite) all round the fin ----------
function buildTusk() {
  const [ax, az] = TUSK.a, [bx, bz] = TUSK.b, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, list = [];
  for (let s = -30; s <= L + 30; s += 2.8) for (const side of [-1, 1]) for (const row of [0, 1, 2]) {
    const cx = ax + ux * s, cz = az + uz * s;
    let d = 0; while (d < 90 && heightAt(cx - uz * side * d, cz + ux * side * d) > TUSK.base + 5) d += 2;   // walk out to the foot of the wall
    if (d < 4) continue;
    const dd = d * [0.97, 0.8, 0.55][row] + (hash2(s, side) - 0.5) * 2, x = cx - uz * side * dd, z = cz + ux * side * dd;
    const top = heightAt(cx - uz * side * dd * 0.7, cz + ux * side * dd * 0.7) + [-3, 2, 5][row] - hash2(s * 3, side + row) * 12, bot = heightAt(x - uz * side * 6, z + ux * side * 6) - 6;
    if (top - bot < 6) continue;
    list.push([x, z, bot, top - bot, 2.2 + hash2(s, row) * 2.2]);
  }
  // the pinnacles along the crest
  for (let s = 0; s <= L; s += 7) { const x = ax + ux * s, z = az + uz * s, h = heightAt(x, z); list.push([x + (hash2(s, 1) - 0.5) * 6, z + (hash2(s, 2) - 0.5) * 6, h - 12, 12 + hash2(s, 3) * 10, 2 + hash2(s, 4) * 2]); }
  const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.12, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), list.length), o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach(([x, z, y, h, r], i) => { o.position.set(x, y, z); o.rotation.set((hash2(x, z) - 0.5) * 0.06, hash2(z, x) * 1.05, (hash2(x + 1, z) - 0.5) * 0.06); o.scale.set(r, h, r); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setHSL(0.04 + hash2(x, 7) * 0.04, 0.1 + hash2(z, 3) * 0.1, 0.022 + hash2(x, z) * 0.025)); });
  m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
}

// ---------- creeks + waterfalls (rebuilt near you), the waterfall spray ----------
const STREAM_U = { t: WATER_T };
const streamMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.92, envMapIntensity: 0.8 });
streamMat.onBeforeCompile = sh => {
  sh.uniforms.uT = STREAM_U.t;
  sh.vertexShader = 'attribute float aFoam; varying float vFoam; varying vec2 vSu;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vFoam = aFoam; vSu = uv;');
  sh.fragmentShader = 'uniform float uT; varying float vFoam; varying vec2 vSu;\nfloat aH(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { float sp = 0.8 + vFoam * 3.0; vec2 q = vec2(vSu.x * 3.0, vSu.y * 0.35 - uT * sp);
      vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
      float n = mix(mix(aH(i), aH(i + vec2(1.0, 0.0)), f.x), mix(aH(i + vec2(0.0, 1.0)), aH(i + vec2(1.0, 1.0)), f.x), f.y);
      float edge = smoothstep(0.38, 0.5, abs(vSu.x - 0.5));
      float foam = clamp(vFoam * 1.2 + edge * 0.5, 0.0, 1.0) * smoothstep(0.35, 0.75, n + vFoam * 0.35);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 0.97), foam);
      diffuseColor.a *= 1.0 - edge * 0.6; }`);
};
streamMat.customProgramCacheKey = () => 'alpstream';
depthBias(streamMat, 0.0003);
let streamMesh = null, streamAt = [1e9, 1e9];
const FALLS = [];   // { x, z, top, bot, pts } from the waterfall points
function ribbon(pts, w, out) {   // pts: [[x, y, z, foam], …] → appends a flat ribbon
  const { P, C, F, U, I } = out; let along = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tx = b[0] - a[0], tz = b[2] - a[2], L = Math.hypot(tx, tz) || 1, nx = -tz / L, nz = tx / L, [x, y, z, f] = pts[i];
    if (i) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][2], y - pts[i - 1][1]);
    const ww = w * (0.8 + 0.4 * vnoise(x * 0.05, z * 0.05)) * (1 + f * 0.6), k = P.length / 3;
    P.push(x + nx * ww / 2, y, z + nz * ww / 2, x - nx * ww / 2, y, z - nz * ww / 2);
    const c = f > 0.3 ? [0.55, 0.7, 0.72] : [0.16, 0.42, 0.44]; C.push(...c, ...c); F.push(f, f); U.push(0, along / w, 1, along / w);
    if (i) I.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
}
function buildStreams(px, pz) {
  const out = { P: [], C: [], F: [], U: [], I: [] }, R2 = 900;
  for (const s of ALPINE.streams) {
    const p = s.p; let close = false; for (let i = 0; i < p.length; i += 6) if (Math.abs(p[i] - px) < R2 && Math.abs(p[i + 1] - pz) < R2) { close = true; break; } if (!close) continue;
    const w = s.k === 'river' ? 5 : 1.8, pts = [];
    const flush = () => { if (pts.length > 1) ribbon(pts, w, out); pts.length = 0; };
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], L = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t < L; t += 6) {
        const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L;
        if (Math.abs(x - px) > R2 || Math.abs(z - pz) > R2 || lakeAt(x, z)) { flush(); continue; }
        const y = groundY(x, z), ya = groundY(x - (bx - ax) / L * 6, z - (bz - az) / L * 6), slope = Math.abs(ya - y) / 6;
        pts.push([x, y + 0.18 + slope * 0.4, z, clamp((slope - 0.12) * 2.2, 0, 1)]);
      }
    }
    flush();
  }
  for (const f of FALLS) if (Math.abs(f.x - px) < R2 * 1.5 && Math.abs(f.z - pz) < R2 * 1.5) ribbon(f.pts, f.w, out);
  if (streamMesh) { scene.remove(streamMesh); streamMesh.geometry.dispose(); streamMesh = null; }
  if (!out.I.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(out.C, 3));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(out.F, 1)); g.setAttribute('uv', new THREE.Float32BufferAttribute(out.U, 2)); g.setIndex(out.I); g.computeVertexNormals();
  streamMesh = new THREE.Mesh(g, streamMat); streamMesh.receiveShadow = true; streamMesh.frustumCulled = false; scene.add(streamMesh);
}
// a waterfall: follow the steepest way down from its top for up to ~90 m of drop
function traceFall(x, z, w) {
  const pts = []; let y0 = groundY(x, z), top = y0;
  for (let i = 0; i < 45; i++) {
    const y = groundY(x, z); pts.push([x, y + 0.5, z, 1]);
    let bx = 0, bz = 0, by = y; for (let a = 0; a < 6.28; a += 0.4) { const nx = x + Math.cos(a) * 4, nz = z + Math.sin(a) * 4, ny = groundY(nx, nz); if (ny < by) { by = ny; bx = nx; bz = nz; } }
    if (by > y - 0.6 || top - by > 90 || lakeAt(bx, bz)) break; x = bx; z = bz; y0 = by;
  }
  return pts.length > 3 ? { x: pts[0][0], z: pts[0][2], top, bot: y0, pts, w } : null;
}
const sprayGeo = new THREE.BufferGeometry(), SPRAY_N = 400, sprayPos = new Float32Array(SPRAY_N * 3), sprayV = new Float32Array(SPRAY_N * 4);
let spray = null;
function updateSpray(dt) {
  if (!spray) { sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3)); spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ color: '#eef6f8', size: 0.9, transparent: true, opacity: 0.35, depthWrite: false })); spray.frustumCulled = false; scene.add(spray); }
  let f = null, bd = 400; for (const q of FALLS) { const d = Math.hypot(q.x - pl.x, q.z - pl.z); if (d < bd) { bd = d; f = q; } }
  spray.visible = !!f; if (!f) return;
  const end = f.pts[f.pts.length - 1];
  for (let i = 0; i < SPRAY_N; i++) {
    let k = i * 3; sprayV[i * 4 + 3] -= dt;
    if (sprayV[i * 4 + 3] <= 0) { const p = Math.random() < 0.65 ? end : f.pts[Math.floor(Math.random() * f.pts.length)]; sprayPos[k] = p[0] + R(-2, 2); sprayPos[k + 1] = p[1] + R(0, 1); sprayPos[k + 2] = p[2] + R(-2, 2); sprayV[i * 4] = R(-1.5, 1.5); sprayV[i * 4 + 1] = R(0.5, 3); sprayV[i * 4 + 2] = R(-1.5, 1.5); sprayV[i * 4 + 3] = R(1, 2.5); }
    sprayPos[k] += sprayV[i * 4] * dt; sprayPos[k + 1] += sprayV[i * 4 + 1] * dt; sprayPos[k + 2] += sprayV[i * 4 + 2] * dt; sprayV[i * 4 + 1] -= dt * 0.8;
  }
  sprayGeo.attributes.position.needsUpdate = true;
}

// ---------- Middle Joffre: the famous log jam at its outlet, and the little treed island ----------
function buildMiddleJoffre() {
  const mid = lakeNamed(/Middle Joffre/), low = lakeNamed(/Lower Joffre/); if (!mid || !low) return;
  const [lx, lz] = centroid(low.p), [mx, mz] = centroid(mid.p), p = mid.p;
  let oi = 0, od = 1e9; for (let i = 0; i < p.length; i += 2) { const d = Math.hypot(p[i] - lx, p[i + 1] - lz); if (d < od) { od = d; oi = i; } }
  const ox = p[oi], oz = p[oi + 1], ix = mx - ox, iz = mz - oz, iL = Math.hypot(ix, iz) || 1, ux = ix / iL, uz = iz / iL;
  const logs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.8, 1, 7).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95 }), 70), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < 70; i++) {
    const a = R(2, 30), s = R(-14, 14), x = ox + ux * a - uz * s, z = oz + uz * a + ux * s; if (!lakeAt(x, z)) { o.scale.set(0, 0, 0); o.updateMatrix(); logs.setMatrixAt(i, o.matrix); continue; }
    const L = R(6, 16), r = R(0.18, 0.38); o.position.set(x, mid.y + 0.05 + (i % 3) * r * 0.8, z);
    o.rotation.set((Math.random() - 0.5) * 0.15, Math.atan2(ux, uz) + Math.PI / 2 + R(-0.7, 0.7), (Math.random() - 0.5) * 0.1); o.scale.set(L, r, r); o.updateMatrix(); logs.setMatrixAt(i, o.matrix);
    logs.setColorAt(i, c.setHSL(0.08, 0.06 + Math.random() * 0.06, 0.1 + Math.random() * 0.1));   // sun-bleached silver-grey
  }
  logs.castShadow = logs.receiveShadow = true; logs.computeBoundingSphere(); scene.add(logs);
  // the island: toward the far end of the lake
  let fi = 0, fd = 0; for (let i = 0; i < p.length; i += 2) { const d = Math.hypot(p[i] - ox, p[i + 1] - oz); if (d > fd) { fd = d; fi = i; } }
  const isx = mx + (p[fi] - mx) * 0.45, isz = mz + (p[fi + 1] - mz) * 0.45, y = mid.y;
  const rock = new THREE.Mesh(bake([[SP, '#55524c', 0, -1, 0, 9, 3.2, 7], [SP, '#4a5a32', 0, 0.9, 0, 7.5, 1.3, 5.8], [SP, '#605c55', 5, -0.5, 3, 3, 1.8, 2.5]], 0.25), vcMat());
  rock.position.set(isx, y, isz); rock.receiveShadow = rock.castShadow = true; scene.add(rock);
  const trees = new THREE.InstancedMesh(SPECIES_GEO.subalpine.far, FOLIAGE, 6);
  for (let i = 0; i < 6; i++) { const h = R(5, 11); o.position.set(isx + R(-4, 4), y + 1.6, isz + R(-3, 3)); o.rotation.set(0, R(0, 6.28), 0); o.scale.set(h * 0.14, h, h * 0.14); o.updateMatrix(); trees.setMatrixAt(i, o.matrix); trees.setColorAt(i, c.setHSL(0.4, 0.28, 0.07 + Math.random() * 0.03)); }
  trees.castShadow = true; trees.computeBoundingSphere(); scene.add(trees);
  setColliders('alpine-island', [{ x: isx, z: isz, r: 7, top: y + 2 }]);
}

// ---------- campgrounds, outhouses, cooking shelters, food caches ----------
const TENT_COLS = ['#e2672a', '#f2c230', '#3d8c4a', '#2f6db3', '#c23b3b', '#7a4fa3', '#8a9a3c'];
function flatSpot(x, z, r) { let best = null, bs = 1e9; for (let k = 0; k < 24; k++) { const a = k * 2.4, d = (k / 24) * r, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (lakeAt(X, Z) || alpineSurf(X, Z) & 5) continue; const s = Math.abs(heightAt(X + 2, Z) - heightAt(X - 2, Z)) + Math.abs(heightAt(X, Z + 2) - heightAt(X, Z - 2)); if (s < bs) { bs = s; best = [X, Z]; } } return best; }
function buildCamps() {
  const parts = [], cols = [];
  const pads = ALPINE.pois.filter(p => p.k === 'camp_pitch').map(p => [p.x, p.z]);
  // Upper Joffre campground: pads on the flats around the mapped site
  const uj = ALPINE.pois.find(p => /Upper Joffre/.test(p.n)); if (uj) for (let k = 0; k < 16; k++) { const s = flatSpot(uj.x + Math.cos(k * 2.4) * (12 + k * 5), uj.z + Math.sin(k * 2.4) * (12 + k * 5), 10); if (s) pads.push(s); }
  const helm = ALPINE.pois.find(p => /Helm Creek/.test(p.n)); if (helm) for (let k = 0; k < 10; k++) { const s = flatSpot(helm.x + Math.cos(k * 2.4) * (10 + k * 5), helm.z + Math.sin(k * 2.4) * (10 + k * 5), 10); if (s) pads.push(s); }
  const tents = G.season !== 'winter';
  pads.forEach(([x, z], i) => {
    const y = groundY(x, z), yaw = hash2(x, z) * 6.28;
    parts.push([BX, '#8a6a46', x, y + 0.12, z, 3.6, 0.28, 3.6, 0, yaw, 0]);                 // wooden tent pad
    cols.push({ x, z, r: 2.2, top: y + 0.26 });
    if (tents && hash2(z, x) < 0.6) {                                                       // a dome tent with its fly
      const col = TENT_COLS[Math.floor(hash2(x * 3, z) * TENT_COLS.length)];
      parts.push([SP, col, x, y + 0.27, z, 1.15, 1.05, 1.3, 0, yaw, 0], [BX, '#2a2a2a', x + Math.sin(yaw) * 1.25, y + 0.55, z + Math.cos(yaw) * 1.25, 0.7, 0.6, 0.06, 0, yaw, 0]);
    }
  });
  for (const p of ALPINE.pois) {
    const y = groundY(p.x, p.z), yaw = hash2(p.x, p.z) * 6.28;
    if (p.k === 'shelter') {   // cooking shelter: posts, a steep roof, a picnic table
      for (const [a, b] of [[-2.4, -1.8], [2.4, -1.8], [-2.4, 1.8], [2.4, 1.8]]) parts.push([BX, '#5c4128', p.x + Math.cos(yaw) * a - Math.sin(yaw) * b, y + 1.3, p.z - Math.sin(yaw) * a - Math.cos(yaw) * b, 0.25, 2.6, 0.25, 0, yaw, 0]);
      for (const s of [-1, 1]) parts.push([BX, '#3f4a3a', p.x - Math.sin(yaw) * s * 1.3, y + 3.1, p.z - Math.cos(yaw) * s * 1.3, 6, 0.15, 3.1, s * 0.62, yaw, 0, 0]);
      parts.push([BX, '#7a5a38', p.x, y + 0.8, p.z, 2.4, 0.1, 0.9, 0, yaw, 0], [BX, '#7a5a38', p.x, y + 0.45, p.z + 0.8, 2.4, 0.08, 0.35, 0, yaw, 0], [BX, '#7a5a38', p.x, y + 0.45, p.z - 0.8, 2.4, 0.08, 0.35, 0, yaw, 0]);
      cols.push({ x: p.x, z: p.z, r: 2.6, top: y + 0.85 });
    } else if (p.k === 'toilets') {   // backcountry outhouse
      parts.push([BX, '#6e5232', p.x, y + 1.2, p.z, 1.5, 2.4, 1.5, 0, yaw, 0], [BX, '#3c4636', p.x, y + 2.5, p.z, 1.9, 0.12, 1.9, 0.12, yaw, 0], [BX, '#d8c79a', p.x + Math.sin(yaw) * 0.76, y + 2.0, p.z + Math.cos(yaw) * 0.76, 0.3, 0.12, 0.02, 0, yaw, 0]);
      cols.push({ x: p.x, z: p.z, r: 1, top: y + 2.5 });
    } else if (p.k === 'camp_site') {   // food cache: a steel bear-proof locker
      parts.push([BX, '#5d6a60', p.x + 3, y + 0.6, p.z + 3, 2.2, 1.2, 0.9, 0, yaw, 0], [BX, '#9aa59c', p.x + 3, y + 1.22, p.z + 3, 2.25, 0.05, 0.95, 0, yaw, 0]);
    }
  }
  if (parts.length) { const m = new THREE.Mesh(bake(parts, 0.08), vcMat()); m.castShadow = m.receiveShadow = true; scene.add(m); }
  setColliders('alpine-camp', cols);
}

// ---------- BC Parks signs: brown routed boards with yellow letters ----------
const SIGNS = [
  [-60, -74640, 'GARIBALDI PROVINCIAL PARK', ['Rubble Creek Trailhead', 'Taylor Meadows 7.5 km · Garibaldi Lake 9 km', 'Black Tusk 13 km · Panorama Ridge 15 km', 'Pack it in, pack it out']],
  [2396, -73597, 'JUNCTION', ['← Taylor Meadows 1.5 km', 'Garibaldi Lake 1.5 km →', 'Black Tusk via Taylor Meadows']],
  [4720, -73120, 'GARIBALDI LAKE CAMPGROUND', ['Elevation 1,470 m', 'Cooking shelters · Food caches', 'No fires · No dogs']],
  [3330, -74000, 'TAYLOR MEADOWS', ['Campground · elev. 1,500 m', 'Stay on the trail: meadows are fragile']],
  [7395, -74120, 'PANORAMA RIDGE', ['Elevation 2,103 m', 'Garibaldi Lake below you']],
  [5560, -76200, 'BLACK TUSK', ['Elevation 2,319 m', 'End of maintained trail', 'The chimney beyond is loose rock']],
  [8890, -78800, 'HELM CREEK CAMPGROUND', ['Cheakamus Lake trail →']],
  [2514, -73420, 'THE BARRIER', ['A lava dam that holds back Garibaldi Lake.', 'Rockslide hazard: do not stop below it']],
  [45060, -120150, 'JOFFRE LAKES PROVINCIAL PARK', ['Lower Lake 0.4 km · Middle Lake 3.5 km', 'Upper Lake 4.5 km · Campground 5 km', 'Free day-use pass required (BC Parks)']],
  [46706, -117340, 'UPPER JOFFRE LAKE CAMPGROUND', ['Elevation 1,580 m · 26 tent pads', 'Matier Glacier ahead: stay off the ice']],
];
const signTex = (title, lines) => canvasTex(512, 300, (c, w, h) => {
  c.fillStyle = '#4a2f1a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#d9b24a'; c.lineWidth = 6; c.strokeRect(10, 10, w - 20, h - 20);
  c.fillStyle = '#e8c45a'; c.textAlign = 'center'; c.font = 'bold 34px Georgia, serif'; c.fillText(title, w / 2, 62, w - 40);
  c.font = '25px Georgia, serif'; lines.forEach((t, i) => c.fillText(t, w / 2, 112 + i * 44, w - 40));
  for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 30, 1); }   // wood grain
}, false);
function buildSigns() {
  const tp = []; for (const w of ALPINE.ways) if (w.h === 'path' || w.h === 'footway' || w.h === 'service') for (let i = 0; i < w.p.length; i += 2) tp.push(w.p[i], w.p[i + 1]);
  const postM = new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.95 }), boardG = new THREE.BoxGeometry(2.2, 1.3, 0.1), postG = new THREE.BoxGeometry(0.16, 2.6, 0.16);
  for (const [sx, sz, title, lines] of SIGNS) {
    let bx = sx, bz = sz, bd = 60; for (let i = 0; i < tp.length; i += 2) { const d = Math.hypot(tp[i] - sx, tp[i + 1] - sz); if (d < bd) { bd = d; bx = tp[i]; bz = tp[i + 1]; } }
    const dx = sx - bx, dz = sz - bz, L = Math.hypot(dx, dz) || 1, x = bx + dx / L * 2.6, z = bz + dz / L * 2.6, y = groundY(x, z), yaw = Math.atan2(bx - x, bz - z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw;
    const mats = [postM, postM, postM, postM, new THREE.MeshStandardMaterial({ map: signTex(title, lines), roughness: 0.8 }), postM];
    const b = new THREE.Mesh(boardG, mats); b.position.y = 1.75; g.add(b);
    for (const s of [-0.95, 0.95]) { const p = new THREE.Mesh(postG, postM); p.position.set(s, 1.3, -0.1); g.add(p); }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g);
  }
}

// ---------- talus boulders on the scree near you ----------
const inG = (x, z) => x > GARI_RECT.x0 && x < GARI_RECT.x1 && z > GARI_RECT.z0 && z < GARI_RECT.z1;   // Garibaldi rock is dark volcanic, Joffre's is paler granite
let talus = null, talusAt = [1e9, 1e9];
function updateTalus(px, pz) {
  if (Math.hypot(px - talusAt[0], pz - talusAt[1]) < 80) return; talusAt = [px, pz];
  if (!talus) { talus = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), 1600); talus.castShadow = talus.receiveShadow = true; talus.frustumCulled = false; scene.add(talus); }
  const o = new THREE.Object3D(), c = new THREE.Color(), cols = []; let n = 0; const S = 5, Rr = 230;
  for (let gx = Math.floor((px - Rr) / S); gx <= Math.ceil((px + Rr) / S) && n < 1600; gx++) for (let gz = Math.floor((pz - Rr) / S); gz <= Math.ceil((pz + Rr) / S) && n < 1600; gz++) {
    const x = (gx + hash2(gx, gz)) * S, z = (gz + hash2(gz, gx)) * S; if ((x - px) ** 2 + (z - pz) ** 2 > Rr * Rr) continue;
    const s = alpineSurf(x, z), h = heightAt(x, z); if (!(s & 2) && !(h > 1900 && hash2(gx * 7, gz) < 0.12)) continue; if (s & 5 || hash2(gx + 9, gz) < 0.35 || isSnow(x, z, h)) continue;
    const r = 0.4 + Math.pow(hash2(gx, gz * 3), 2.5) * 2.2, y = groundY(x, z);
    o.position.set(x, y + r * 0.35, z); o.rotation.set(hash2(gx, 1) * 3, hash2(gz, 2) * 3, hash2(gx, gz) * 3); o.scale.set(r * 1.2, r * 0.75, r); o.updateMatrix();
    talus.setMatrixAt(n, o.matrix); talus.setColorAt(n, c.setHSL(0.07 + hash2(gx, 5) * 0.05, 0.05 + hash2(gz, 5) * 0.06, (inG(x, z) ? 0.035 : 0.07) + hash2(gx, gz + 5) * 0.05)); n++;
    if (r > 1) cols.push({ x, z, r: r * 0.9, top: y + r * 1.05 });
  }
  talus.count = n; talus.instanceMatrix.needsUpdate = true; if (talus.instanceColor) talus.instanceColor.needsUpdate = true;
  setColliders('talus', cols);
}

// ---------- viewpoints with real facts (first visit = a secret) ----------
const VIEWS = [
  { id: 'panoramaridge', x: 7395, z: -74137, r: 70, t: '🏔️ Panorama Ridge (2,103 m)', s: 'THE view in BC hiking: Garibaldi Lake 600 m below, turquoise from glacier "rock flour", the Battleship Islands, the Sphinx and Sentinel glaciers and Mt Garibaldi behind. Most people hike 30 km round trip for this.' },
  { id: 'blacktusk', x: 5640, z: -76560, r: 70, t: '🗿 The Black Tusk (2,319 m)', s: 'The worn-down plug of a volcano that erupted about 1.1–1.3 million years ago. The soft cinder cone washed away and left the hard dark lava core. The Squamish people call it t\'ak\'t\'ak mu\'yin tl\'a in7in\'a\'xe7en: "Landing Place of the Thunderbird".' },
  { id: 'garibaldilake', x: 4750, z: -73050, r: 120, t: '💎 Garibaldi Lake (1,484 m)', s: 'Up to 260 m deep and held back by The Barrier, a wall of lava that cooled against a glacier about 9,000 years ago. The colour is glacier meltwater full of finely ground rock that scatters blue-green light.' },
  { id: 'thebarrier', x: 2514, z: -73428, r: 60, t: '🧱 The Barrier', s: 'A 300 m-high cliff of crumbling lava. In 1855–56 a huge part collapsed into the Rubble Creek valley. It is why the government moved everyone out of the old Garibaldi townsite in 1981. Don\'t linger!' },
  { id: 'battleship', x: 8200, z: -72300, r: 400, t: '⛴️ The Battleship Islands', s: 'A chain of little rocky islands in Garibaldi Lake that looks like a fleet of grey warships. Hikers cross to them on rocks in late summer.' },
  { id: 'taylormeadows', x: 3200, z: -74150, r: 250, t: '🌼 Taylor Meadows', s: 'In late July and August these subalpine meadows go purple, red and white with lupine, Indian paintbrush, arnica and heather, between clumps of subalpine fir. Stay on the trail: one footstep can kill a plant that took 20 years to grow.' },
  { id: 'joffrelower', x: 45250, z: -119950, r: 150, t: '💧 Lower Joffre Lake', s: 'Just a few minutes from the road, with the Matier Glacier hanging above the far end. On a calm morning it is a perfect mirror.' },
  { id: 'joffremiddle', x: 46261, z: -118135, r: 220, t: '🪵 Middle Joffre Lake', s: 'The famous one: impossibly turquoise, with the log jam at its outlet where everyone balances for a photo. (Please don\'t fall in. It is about 5°C.)' },
  { id: 'joffreupper', x: 46701, z: -117633, r: 300, t: '🧊 Upper Joffre Lake', s: 'Right under the Matier Glacier and Slalok Mountain. On warm afternoons you hear the icefall crack and see chunks tumble down. The glacier has shrunk a lot since the 1990s.' },
  { id: 'hollowayfalls', x: 46516, z: -118016, r: 60, t: '💦 Holloway Falls', s: 'The creek from the Upper lake crashes down between Middle and Upper Joffre. You can feel the spray from the trail.' },
];
const seen = {};
function updateViews() {
  for (const v of VIEWS) if (!seen[v.id] && near(v.x, v.z, v.r)) { seen[v.id] = 1; ui.toast(v.t, v.s, 9000); discover(v.id); }
}

// ---------- the Joffre day-use pass + a BC Parks ranger ----------
let ranger = null, rangerSaid = -1;
const RANGER_SPOT = [45210, -119990];
function buildRanger() {
  ranger = makeHuman({ ...newLook(), shirt: '#3d5a3a', pants: '#8a7a55', hat: '#5a4a30', bag: null });
  const [x, z] = RANGER_SPOT; ranger.grp.position.set(x, groundY(x, z), z); scene.add(ranger.grp);
}
const hasPass = () => pl.stats && pl.stats.joffrePass === G.doy;
function updateRanger(dt) {
  if (!ranger) return; const [x, z] = RANGER_SPOT, show = day() && G.season !== 'winter';
  ranger.grp.visible = show; if (!show) return;
  const d = Math.hypot(pl.x - x, pl.z - z); ranger.grp.rotation.y = Math.atan2(pl.x - x, pl.z - z);
  ranger.st.kind = d < 12 ? 'talk' : 'idle'; ranger.st.amp = 0; ranger.pose(dt);
  if (d < 9 && rangerSaid !== G.doy && !pl.vehicle) {
    rangerSaid = G.doy;
    if (hasPass()) { ui.toast('🧢 Ranger Priya', pick(['"Pass looks good! Fun fact: Joffre gets over 100,000 visitors a summer, which is why the passes exist."', '"All set, enjoy! The Middle lake log jam is slippery, by the way."', '"Thanks for booking! If you see a whiskeyjack: no feeding, even if it gives you the eyes."']), 6000); discover('daypass'); pl.karma = (pl.karma || 0) + 1; }
    else { ui.toast('🧢 Ranger Priya', '"Hi there! Did you get your day-use pass? They\'re free, from the board at the trailhead. I\'ll let you off with a warning today." (-1 karma)', 6500); pl.karma = (pl.karma || 0) - 1; }
  }
}

// ---------- Canada jays: hold out trail mix and one lands on your hand ----------
let jay = null, jayT = 0, jaySpawnT = 0;
function jayNear(r) { let b = null, bd = r; for (const a of _fauna.live) if (a.id === 'grayjay' && !a.down) { const d = Math.hypot(a.x - pl.x, a.z - pl.z); if (d < bd) { bd = d; b = a; } } return b; }
function updateJays(dt) {
  jaySpawnT -= dt;
  if (jaySpawnT < 0 && !pl.vehicle && heightAt(pl.x, pl.z) > 1100 && G.season !== 'winter' && day()) { jaySpawnT = 75; if (!jayNear(80)) { const a = Math.random() * 6.28; _fauna.spawnGroup('grayjay', pl.x + Math.cos(a) * 14, pl.z + Math.sin(a) * 14); } }
  if (!jay) return;
  jayT += dt; const yaw = pl.yaw ?? 0, hx = pl.x - Math.sin(yaw) * 0.55 + Math.cos(yaw) * 0.25, hz = pl.z - Math.cos(yaw) * 0.55 - Math.sin(yaw) * 0.25;
  jay.x = hx; jay.z = hz; jay.y = (pl.y ?? groundY(pl.x, pl.z)) + 1.2; jay.yaw = yaw + Math.PI + Math.sin(jayT * 3) * 0.4;
  if (jayT > 2.2 && !jay.said) { jay.said = 1; beep([1800, 1500], 0.07, 'sine', 0.03, 0.05); }
  if (jayT > 4.5) {
    const a = jay; a.down = null; jay = null;
    if (Math.random() < 0.4) { ui.toast('🐦 Snack thief!', pick(['It grabbed the WHOLE granola bar and flew off with it. Whiskeyjacks hide food in tree bark for winter: your bar is now a winter pantry.', 'It took your last peanut butter cookie. And it looked you in the eye while doing it.']), 6000); }
    else ui.toast('🐦 Whiskeyjack', pick(['It took one almond, tilted its head, and flew off to hide it. (Rangers say: please don\'t feed wildlife. It was very persuasive.)', 'Tiny feet, surprisingly cold. It ate a raisin and left.']), 5000);
    discover('whiskeyjack');
  }
}

// ---------- marmot whistle chorus, the wolverine ----------
let chorusT = 120, wolfT = 200;
function updateSurprises(dt) {
  const h = heightAt(pl.x, pl.z), summer = G.season === 'summer' || G.season === 'fall';
  chorusT -= dt;
  if (chorusT < 0 && summer && day() && h > 1500 && !pl.vehicle) {
    chorusT = R(220, 420);
    const n = 4; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = R(25, 55), x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r; if (!lakeAt(x, z)) _fauna.spawnGroup('marmot', x, z); }
    for (let i = 0; i < 7; i++) setTimeout(() => beep([2900 + Math.random() * 300, 2700], 0.3, 'sine', 0.035, 0.04), i * (350 + Math.random() * 500));
    ui.toast('🎵 Marmot chorus!', 'One whistle, then another, then the whole slope: the hoary marmots are warning each other about… you. (Whistler, BC is named after them.)', 6000);
    setTimeout(() => { if (pl && _fauna.live.some(a => a.id === 'marmot' && Math.hypot(a.x - pl.x, a.z - pl.z) < 70)) discover('marmotchorus'); }, 2500);
  }
  wolfT -= dt;
  if (wolfT < 0 && h > 1450 && !pl.vehicle) {
    wolfT = R(160, 300);
    if (Math.random() < 0.18 && !_fauna.live.some(a => a.id === 'wolverine')) { const a = Math.random() * 6.28; _fauna.spawnGroup('wolverine', pl.x + Math.cos(a) * 75, pl.z + Math.sin(a) * 75); }
  }
  for (const a of _fauna.live) if (a.id === 'wolverine' && Math.hypot(a.x - pl.x, a.z - pl.z) < 60) { discover('wolverine'); break; }
}

// ---------- northern lights over the Tusk (clear nights, some nights) ----------
let aurora = null, auroraNight = -1, auroraOn = false;
function buildAurora() {
  const tex = canvasTex(512, 256, (c, w, h) => {
    for (let x = 0; x < w; x++) {
      const k = 0.35 + 0.65 * Math.pow(Math.random(), 2.5) * (0.6 + 0.4 * Math.sin(x * 0.07) ** 2);
      const g = c.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.08, `rgba(60,255,140,${0.9 * k})`); g.addColorStop(0.45, `rgba(40,200,120,${0.55 * k})`); g.addColorStop(0.8, `rgba(170,60,200,${0.35 * k})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(x, 0, 1, h);
    }
  }, false);
  tex.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, opacity: 0 });
  aurora = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(1, 1, 64, 1); const m = new THREE.Mesh(g, mat); m.userData.k = k; m.frustumCulled = false; aurora.add(m);
  }
  aurora.visible = false; scene.add(aurora);
}
function updateAurora(dt) {
  if (!aurora) buildAurora();
  const nightK = G.night ?? 0, inPark = inAlpine(pl.x, pl.z) || Math.hypot(pl.x - 6000, pl.z + 74000) < 20000 || Math.hypot(pl.x - 46000, pl.z + 118000) < 20000;
  if (G.doy !== auroraNight && nightK > 0.6) { auroraNight = G.doy; auroraOn = Math.random() < 0.02 || window.__forceAurora; }   // about 1 night in 50
  const want = auroraOn && nightK > 0.6 && (G.cloud ?? 0) < 0.35, dark = inPark || maskAt(pl.x, pl.z) === -1;   // anywhere, but faint over the city lights
  const mat = aurora.children[0].material; mat.opacity += ((want ? (dark ? 0.85 : 0.4) : 0) - mat.opacity) * Math.min(1, dt * 0.4);
  aurora.visible = mat.opacity > 0.01; if (!aurora.visible) return;
  mat.map.offset.x += dt * 0.004;
  const t = G.t || 0;
  aurora.children.forEach(m => {
    const k = m.userData.k, pos = m.geometry.attributes.position, cx = pl.x - 3000 + k * 6000, cz = pl.z - 60000 - k * 9000, W = 70000;
    for (let i = 0; i <= 64; i++) {
      const u = i / 64, x = cx + (u - 0.5) * W, z = cz + Math.sin(u * 7 + t * 0.05 + k * 2) * 6000 + Math.sin(u * 19 + t * 0.11) * 1500, base = 95000 * 0.12 + k * 3000;
      pos.setXYZ(i, x, base + 26000, z); pos.setXYZ(i + 65, x, base, z);
    }
    pos.needsUpdate = true; m.geometry.computeBoundingSphere();
  });
  if (mat.opacity > 0.3 && !seen.aurora) { seen.aurora = 1; ui.toast('🌌 Northern lights!', 'Green curtains rippling across the northern sky: a solar storm is hitting Earth’s magnetic field. They’re rare this far south, and best away from the city lights. (Look north!)', 8000); discover('aurora'); }
}

// ---------- prompts: day-use pass board, jays ----------
export function alpinePrompt(p) {
  if (!built.ok || p.vehicle || p.transit || G.dialogOpen) return '';
  if (near(45118, -120137, 7)) {
    if (tapped('KeyE')) { p.stats = p.stats || {}; p.stats.joffrePass = G.doy; ui.toast('🎫 Day-use pass', 'You booked a free BC Parks day-use pass for Joffre Lakes. (In real life you reserve it online the morning before: the trail is that popular.)', 5000); }
    return hasPass() ? '🎫 Your Joffre day-use pass is good for today' : '<kbd>E</kbd> 🎫 Get a free day-use pass (BC Parks)';
  }
  if (!jay && !activeMission()) { const a = jayNear(9); if (a) { if (tapped('KeyE')) { jay = a; a.down = 'hand'; jayT = 0; } return '<kbd>E</kbd> 🐦 Hold out some trail mix'; } }
  return '';
}

export function initAlpine(player) {
  pl = player;
  for (const p of ALPINE.pois) if (p.k === 'waterfall') { const f = traceFall(p.x, p.z, /Holloway/.test(p.n) ? 7 : 4); if (f) FALLS.push(f); }
  // the cascades into Upper Joffre from the Matier Glacier
  const up = lakeNamed(/Upper Joffre/); if (up) { const gl = ALPINE.glaciers.find(g => /Matier Glacier/.test(g.n)); if (gl) { const [gx, gz] = centroid(gl.p), p = up.p; let bi = 0, bd = 1e9; for (let i = 0; i < p.length; i += 2) { const d = Math.hypot(p[i] - gx, p[i + 1] - gz); if (d < bd) { bd = d; bi = i; } } const ux = (gx - p[bi]) / bd, uz = (gz - p[bi + 1]) / bd; for (const s of [-60, 40]) { const f = traceFall(p[bi] + ux * 140 - uz * s, p[bi + 1] + uz * 140 + ux * s, 3); if (f) FALLS.push(f); } } }
  buildRims(); buildTusk(); buildMiddleJoffre(); buildCamps(); buildSigns(); buildRanger();
  built.ok = true;
}
const inArea = (x, z) => inAlpine(x, z) || (x > GARI_RECT.x0 - 3000 && x < GARI_RECT.x1 + 3000 && z > GARI_RECT.z0 - 3000 && z < GARI_RECT.z1 + 3000) || (x > JOFFRE_RECT.x0 - 3000 && x < JOFFRE_RECT.x1 + 3000 && z > JOFFRE_RECT.z0 - 3000 && z < JOFFRE_RECT.z1 + 3000);
export function updateAlpine(dt) {
  if (!built.ok || !pl) return;
  if (glacialMat) glacialMat.emissiveIntensity = 0.15 + 0.85 * (1 - (G.night ?? 0)) * (1 - 0.5 * (G.cloud ?? 0));   // the glow comes from daylight in the water
  const here = inArea(pl.x, pl.z);
  updateAurora(dt);
  if (!here) { if (streamMesh) streamMesh.visible = false; if (spray) spray.visible = false; if (talus) talus.visible = false; return; }
  if (Math.hypot(pl.x - streamAt[0], pl.z - streamAt[1]) > 220) { streamAt = [pl.x, pl.z]; buildStreams(pl.x, pl.z); }
  if (streamMesh) streamMesh.visible = true; if (talus) talus.visible = true;
  updateTalus(pl.x, pl.z); updateSpray(dt); updateViews(); updateRanger(dt); updateJays(dt); updateSurprises(dt);
}
export const _alpine = { VIEWS, FALLS, seen, get jay() { return jay; }, buildStreams, startAurora() { window.__forceAurora = true; auroraNight = -1; } };
