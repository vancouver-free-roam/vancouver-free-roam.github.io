// Terrain: real elevation (DEM), coastline land/water mask, ground texture, mountains, water, forests.
import * as THREE from 'three';
import { G, scene, renderer, camera, inPoly, clamp, smooth, vnoise, hash2, toXZ, canvasTex, depthBias, SKY_LOOK } from './core.js';
import { SPECIES_GEO, makeFoliageMat, NearRing, FOL, fernGeo, shrubGeo, logGeo, stumpGeo } from './trees.js';
import { PARKDATA } from './parkdata.js';
import './alpineinject.js';   // (adds the Garibaldi/Joffre trails to window.MAP before city.js reads it)
import { ALPINE } from './alpinedata.js';
import { portFlat } from './portflat.js';   // Centerm + Vanterm container terminals: level fill (port.js)

// ---------- elevation data ----------
const decode = D => { if (D.arr) { delete D.b64; return D; }   // the online copy hands over ready Int16Arrays (data/*.bin)
  const s = atob(D.b64); delete D.b64; const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); D.arr = new Int16Array(u.buffer); return D; };
const D = decode(window.DEM), D2 = decode(window.DEM2), D3 = window.DEM3 ? decode(window.DEM3) : null, D4 = window.DEM4 ? decode(window.DEM4) : null;   // D4: Victoria, 20 m   // D3: far world, 300 m   // D: Vancouver + North Shore (20 m), D2: Sea-to-Sky to Whistler (50 m)
function sampleDem(D, x, z) {
  const fx = (x - D.x0) / D.step, fz = (z - D.z0) / D.step;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= D.w - 1 || j >= D.h - 1) return null;
  const tx = fx - i, tz = fz - j, k = j * D.w + i, A = D.arr;
  return ((A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + D.w] * (1 - tx) + A[k + D.w + 1] * tx) * tz) * D.scale;
}
// Garibaldi Lake / Black Tusk and Joffre Lakes (2026-11-29): 20 m grids from z13 tiles (tools/fetch-alpine.mjs). Near their
// edges they blend into the coarser grid outside, so there is no step.
const DG = decode(ALPINE.dem.gari), DJ = decode(ALPINE.dem.joffre);
const rectOf = D => ({ x0: D.x0, z0: D.z0, x1: D.x0 + (D.w - 1) * D.step, z1: D.z0 + (D.h - 1) * D.step });
export const GARI_RECT = rectOf(DG), JOFFRE_RECT = rectOf(DJ);
function outer(x, z) { return sampleDem(D2, x, z) ?? (D3 && sampleDem(D3, x, z)) ?? -20; }
function alpineDem(A, R, x, z) {
  const h = sampleDem(A, x, z); if (h === null) return null;
  const e = Math.min(x - R.x0, R.x1 - x, z - R.z0, R.z1 - z); if (e > 400) return h;
  return outer(x, z) + (h - outer(x, z)) * smooth(0, 400, e);
}
function demRaw(x, z) { return sampleDem(D, x, z) ?? (D4 && sampleDem(D4, x, z)) ?? alpineDem(DG, GARI_RECT, x, z) ?? alpineDem(DJ, JOFFRE_RECT, x, z) ?? outer(x, z); }
// Queen Elizabeth Park's two quarry gardens are old basalt quarries, sunk into Little Mountain. The 20 m survey data smooths
// them away, so dig them back in: inside each OSM garden outline the ground drops to a floor below the lowest rim point
// (cliff faces + plants are added by qepark.js). QUARRIES is shared with qepark.js.
export const QUARRIES = PARKDATA.qe.quarry.map(q => {
  const p = q.p; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  return { n: q.n, p, x0, x1, z0, z1, depth: /Large/.test(q.n) ? 10 : 6.5, edge: /Large/.test(q.n) ? 8 : 6.5, floor: null };
});
function edgeDist(p, x, z) { let d = 1e9; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, ax = p[i], az = p[i + 1], bx = p[j] - ax, bz = p[j + 1] - az, L = bx * bx + bz * bz || 1, t = clamp(((x - ax) * bx + (z - az) * bz) / L, 0, 1); d = Math.min(d, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return d; }
// spikes in the elevation data where the real ground is flat (a structure baked into the survey). Each: centre, radius of
// the flat part, fade width, real ground level. Only ever LOWERS the ground.
const DEM_FIX = [
  { x: 1310, z: 1155, r: 70, e: 25, y: 7.3 },   // False Creek Flats by Terminal Ave / Quebec St (between the station McDonald's and Science World): a 21 m mound in the data, flat in reality (Dav, 2026-11-30)
];
function demFix(x, z, h) {
  for (const F of DEM_FIX) { const d = Math.hypot(x - F.x, z - F.z); if (d < F.r + F.e && h > F.y) h = F.y + (h - F.y) * smooth(F.r, F.r + F.e, d); }
  return h;
}
function demH(x, z) {
  let h = portFlat(x, z, demFix(x, z, demRaw(x, z)));
  for (const Q of QUARRIES) {
    if (x < Q.x0 || x > Q.x1 || z < Q.z0 || z > Q.z1 || !inPoly(x, z, Q.p)) continue;
    if (Q.floor === null) { let m = 1e9; const p = Q.p; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; for (let t = 0; t < 1; t += 0.2) m = Math.min(m, demRaw(p[i] + (p[j] - p[i]) * t, p[i + 1] + (p[j + 1] - p[i + 1]) * t)); } Q.floor = m - Q.depth; }
    const s = smooth(0, Q.edge, edgeDist(Q.p, x, z)), fl = Q.floor + (vnoise(x * 0.08, z * 0.08) - 0.5) * 1.2;
    h = h + (Math.min(h, fl) - h) * s;
  }
  h = pondCarve(x, z, h);
  h = seawallCarve(x, z, h);
  return alpineCarve(x, z, h);
}
export const DEM_RECT = { x0: D.x0, z0: D.z0, x1: D.x0 + (D.w - 1) * D.step, z1: D.z0 + (D.h - 1) * D.step };
export const DEM2_RECT = { x0: D2.x0, z0: D2.z0, x1: D2.x0 + (D2.w - 1) * D2.step, z1: D2.z0 + (D2.h - 1) * D2.step };
export const DEM3_RECT = D3 ? { x0: D3.x0, z0: D3.z0, x1: D3.x0 + (D3.w - 1) * D3.step, z1: D3.z0 + (D3.h - 1) * D3.step } : { x0: 0, z0: 0, x1: 0, z1: 0 };
export const DEM4_RECT = D4 ? { x0: D4.x0, z0: D4.z0, x1: D4.x0 + (D4.w - 1) * D4.step, z1: D4.z0 + (D4.h - 1) * D4.step } : { x0: 0, z0: 0, x1: 0, z1: 0 };
const inRect = (r, x, z, m = 0) => x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m;

// ---------- lakes (Alta Lake, Green Lake, Alice Lake, Capilano reservoir…) ----------
export const lakes = (window.MAP.lakes || []).map(l => {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < l.p.length; i += 2) { x0 = Math.min(x0, l.p[i]); x1 = Math.max(x1, l.p[i]); z0 = Math.min(z0, l.p[i + 1]); z1 = Math.max(z1, l.p[i + 1]); }
  return { ...l, x0, z0, x1, z1, name: l.n >= 0 ? window.MAP.names[l.n] : '' };
});
// ---------- Garibaldi + Joffre (2026-11-29): glacial lakes, glaciers, scree, the Black Tusk ----------
export const inAlpine = (x, z) => inRect(GARI_RECT, x, z) || inRect(JOFFRE_RECT, x, z);
// every lake in the two parks (Garibaldi Lake & co. from map.js, plus the ones map.js doesn't have: Middle + Upper Joffre,
// tarns): the level = a low point of the ground along the shore in the new 20 m data, then the bed is dug in (deeper for
// bigger lakes) so the water has a real basin
const ALP = { lakes: [], grid: new Map() };
const parkLakes = lakes.filter(l => inAlpine(l.p[0], l.p[1])); lakes.splice(0, lakes.length, ...lakes.filter(l => !inAlpine(l.p[0], l.p[1])));
for (const L of [...parkLakes.map(l => ({ p: l.p, n: l.name, map: l })), ...ALPINE.lakes]) {
  const p = L.p; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, ar = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); ar += (p[j] - p[i]) * (p[j + 1] + p[i + 1]); }
  ar = Math.abs(ar / 2); if (ar < 250) continue;
  const hs = []; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, L2 = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); for (let t = 0; t < L2; t += 8) hs.push(demRaw(p[i] + (p[j] - p[i]) * t / L2, p[i + 1] + (p[j + 1] - p[i + 1]) * t / L2)); }
  hs.sort((a, b) => a - b);
  const y = hs[Math.floor(hs.length * 0.2)] - 0.3, size = Math.sqrt(ar);
  const l = { p, y, x0, z0, x1, z1, name: L.n, glacial: y > 900, depth: clamp(size / 12, 1.5, 30), edge: clamp(size / 5, 4, 70), area: ar, alp: true };
  lakes.push(l); ALP.lakes.push(l);
  for (let i = Math.floor(x0 / 500); i <= Math.floor(x1 / 500); i++) for (let j = Math.floor(z0 / 500); j <= Math.floor(z1 / 500); j++) { const k = i * 100003 + j; if (!ALP.grid.has(k)) ALP.grid.set(k, []); ALP.grid.get(k).push(l); }
}
// The Black Tusk: the 20 m data has a lumpy hill where the real thing is a sheer-sided fin of dark lava columns (the eroded
// plug of an old volcano). Crest from the south summit (2,319 m) to the north summit, walls nearly vertical.
export const TUSK = { a: [5560, -76470], b: [5690, -76610], top: 2319, w: 46, base: 2195 };
function tuskSpire(x, z, h) {
  const [ax, az] = TUSK.a, [bx, bz] = TUSK.b, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, -0.08, 1.08), cx = ax + dx * t, cz = az + dz * t, d = Math.hypot(x - cx, z - cz);
  const w = TUSK.w * (0.85 + 0.3 * vnoise(t * 9, 3)) * (t < 0 ? 1 + t * 6 : t > 1 ? 1 - (t - 1) * 6 : 1);
  if (d > w + 70 || w <= 0) return h;
  const crest = TUSK.top - 4 - 26 * Math.exp(-(((t - 0.45) / 0.1) ** 2)) - (t > 0.7 ? (t - 0.7) * 60 : 0) + (vnoise(t * 30, 7) - 0.5) * 8;   // two summits with the notch between
  const wall = crest - (crest - TUSK.base) * Math.pow(clamp(d / w, 0, 1), 6);   // sheer walls
  const toe = TUSK.base - (d - w) * 0.9;                                         // talus apron at the foot
  return Math.max(h, d < w ? wall : toe);
}
// glaciers / scree / lakes painted once into a 10 m bitmap per park (fast lookups for colours, trees and plants)
const SURF = [GARI_RECT, JOFFRE_RECT].map(R => {
  const res = 10, W = Math.ceil((R.x1 - R.x0) / res), H = Math.ceil((R.z1 - R.z0) / res);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const fill = (p, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < p.length; i += 2) { const X = (p[i] - R.x0) / res, Z = (p[i + 1] - R.z0) / res; i ? g.lineTo(X, Z) : g.moveTo(X, Z); } g.closePath(); g.fill(); };
  g.globalCompositeOperation = 'lighter';
  for (const s of ALPINE.scree) fill(s.p, '#006400');
  for (const s of ALPINE.glaciers) fill(s.p, '#640000');
  for (const l of lakes) if (l.p[0] > R.x0 - 3000 && l.p[0] < R.x1 + 3000 && l.p[1] > R.z0 - 3000 && l.p[1] < R.z1 + 3000) fill(l.p, '#000064');
  const d = g.getImageData(0, 0, W, H).data, a = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = (d[i * 4] > 50 ? 1 : 0) | (d[i * 4 + 1] > 50 ? 2 : 0) | (d[i * 4 + 2] > 50 ? 4 : 0);
  return { R, res, W, H, a };
});
// 1 = glacier, 2 = scree/bare rock, 4 = lake (bits)
export function alpineSurf(x, z) {
  for (const S of SURF) { const i = Math.floor((x - S.R.x0) / S.res), j = Math.floor((z - S.R.z0) / S.res); if (i >= 0 && j >= 0 && i < S.W && j < S.H) return S.a[j * S.W + i]; }
  return 0;
}
// tree line: ~1,250 m on the wet North Shore, ~1,750 m around Garibaldi Lake, ~1,950 m in the drier Joffre valley
export const treeLine = (x, z) => inRect(GARI_RECT, x, z, -2000) ? 1750 : inRect(JOFFRE_RECT, x, z, -2000) ? 1950 : 1250;
function alpineCarve(x, z, h) {
  const l = ALP.grid.get(Math.floor(x / 500) * 100003 + Math.floor(z / 500));
  if (l) for (const L of l) { if (x < L.x0 || x > L.x1 || z < L.z0 || z > L.z1 || !inPoly(x, z, L.p)) continue; const s = smooth(0, L.edge, edgeDist(L.p, x, z)); return Math.min(h, L.y - 0.6 - L.depth * s); }
  const dx = x - TUSK.a[0], dz = z - TUSK.a[1];
  if (dx > -200 && dx < 350 && dz > -420 && dz < 200) h = tuskSpire(x, z, h);
  return h;
}
function pip(x, z, p) { let ins = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) ins = !ins; } return ins; }
const lakeGrid = new Map(), LG = 1000;
for (const l of lakes) for (let i = Math.floor(l.x0 / LG); i <= Math.floor(l.x1 / LG); i++) for (let j = Math.floor(l.z0 / LG); j <= Math.floor(l.z1 / LG); j++) { const k = i + ',' + j; if (!lakeGrid.has(k)) lakeGrid.set(k, []); lakeGrid.get(k).push(l); }
export function lakeAt(x, z) { const a = lakeGrid.get(Math.floor(x / LG) + ',' + Math.floor(z / LG)); if (a) for (const l of a) if (x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1 && pip(x, z, l.p)) return l; return null; }
// a hand-built body of water (Kits Pool): swimmable through waterLevel/isWater like a lake, but not in `lakes`
// (so no lake mesh, reflection or far-hiding logic touches it). l = { p: flat outline, y: water level }
export function addWaterBody(l) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < l.p.length; i += 2) { x0 = Math.min(x0, l.p[i]); x1 = Math.max(x1, l.p[i]); z0 = Math.min(z0, l.p[i + 1]); z1 = Math.max(z1, l.p[i + 1]); }
  Object.assign(l, { x0, z0, x1, z1, name: l.name || '' });
  for (let i = Math.floor(x0 / LG); i <= Math.floor(x1 / LG); i++) for (let j = Math.floor(z0 / LG); j <= Math.floor(z1 / LG); j++) { const k = i + ',' + j; if (!lakeGrid.has(k)) lakeGrid.set(k, []); lakeGrid.get(k).unshift(l); }
  return l;
}
// height of the water surface here (sea = 0, or the lake's level)
export function waterLevel(x, z) { const l = lakeAt(x, z); return l ? l.y : 0; }

// ---------- land / water mask from OpenStreetMap coastline ----------
export const CITY = { x0: -3300, z0: -3900, x1: 6560, z1: 3120, res: 2.5 };
CITY.w = Math.round((CITY.x1 - CITY.x0) / CITY.res); CITY.h = Math.round((CITY.z1 - CITY.z0) / CITY.res);
// Ponds above sea level inside the city (2026-11-29). The mask used to punch EVERY mapped water polygon into the sea: ground
// forced to -4 m and the water at sea level 0. A pond up on a hill (Hastings Park's Sanctuary Pond, ~25 m up) became a
// 25-40 m deep pit with "sea" at the bottom (Dav: "strange pits at the PNE where you fall into water"). Now a water polygon
// whose shore is above 2.5 m becomes a real pond: flat water at its shore level and a shallow carved bed (mask value 2).
// Tiny ones (< 600 m²: garden ponds, fountain basins, pools) stay dry ground. Sea-level water (Lost Lagoon, False Creek) is unchanged.
const PONDS = { list: [], grid: new Map() }, PG = 250;
for (const a of window.MAP.areas) {
  if (a.k !== 'water' || a.line) continue;
  const p = a.p; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, ar = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); ar += (p[j] - p[i]) * (p[j + 1] + p[i + 1]); }
  const vd = x0 > -1300 && x1 < -580 && z0 > 4600 && z1 < 5010;   // VanDusen Garden's lakes (south of the CITY rect; vandusen.js)
  if (!vd && (x1 < CITY.x0 || x0 > CITY.x1 || z1 < CITY.z0 || z0 > CITY.z1)) continue;
  ar = Math.abs(ar / 2);
  const hs = []; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, L2 = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); for (let t = 0; t < L2; t += 4) hs.push(demRaw(p[i] + (p[j] - p[i]) * t / L2, p[i + 1] + (p[j + 1] - p[i + 1]) * t / L2)); }
  hs.sort((u, v) => u - v); const rim = hs.length ? hs[Math.floor(hs.length * 0.2)] : 0;
  if (rim < 2.5 || ar > 100000) continue;               // sea-level water (and the big Lost Lagoon, which keeps the sea's reflections): the mask handles it as before
  if (ar < 600) { a.dry = 1; continue; }                // fountain / garden pond / pool: just ground
  const size = Math.sqrt(ar), y = Math.round((rim - 0.3) * 10) / 10;
  const l = { p, y, x0, z0, x1, z1, name: a.n !== undefined ? window.MAP.names[a.n] : '', depth: clamp(size / 25, 0.8, 2.5), edge: clamp(size / 5, 3, 25), area: ar, pond: true };
  a.pond = l; PONDS.list.push(l); lakes.push(l);
  for (let i = Math.floor(x0 / LG); i <= Math.floor(x1 / LG); i++) for (let j = Math.floor(z0 / LG); j <= Math.floor(z1 / LG); j++) { const k = i + ',' + j; if (!lakeGrid.has(k)) lakeGrid.set(k, []); lakeGrid.get(k).push(l); }
  for (let i = Math.floor(x0 / PG); i <= Math.floor(x1 / PG); i++) for (let j = Math.floor(z0 / PG); j <= Math.floor(z1 / PG); j++) { const k = i * 100003 + j; if (!PONDS.grid.has(k)) PONDS.grid.set(k, []); PONDS.grid.get(k).push(l); }
}
export const cityPonds = PONDS.list;
function pondCarve(x, z, h) {
  const a = PONDS.grid.get(Math.floor(x / PG) * 100003 + Math.floor(z / PG)); if (!a) return h;
  for (const L of a) { if (x < L.x0 || x > L.x1 || z < L.z0 || z > L.z1 || !inPoly(x, z, L.p)) continue; return Math.min(h, L.y - 0.6 - L.depth * smooth(0, L.edge, edgeDist(L.p, x, z))); }
  return h;
}
// The seawall (2026-11-29). The real one is a level promenade ~2.5–3.5 m above the sea all the way round Stanley Park,
// English Bay, False Creek and Coal Harbour, often with a cliff right behind it. The 20 m survey data smears those cliffs
// into long slopes, so the path climbed 5–9 m up the hill in places. Along every path named "Seawall" that runs by the sea,
// cut a level terrace (SW.top) 9 m either side of the line, with a steep bank (1.2 : 1) back up to the real ground.
// Only ever lowers the ground; low stretches (False Creek flats) are left alone.
const SW = { top: 3.2, w: 9, bank: 1.2, reach: 40, segs: [], grid: new Map(), C: 50, ready: false };
function buildSeawall() {   // needs the sea mask, so it runs on the first carve after buildMask
  SW.ready = true;
  const M = window.MAP, NX = i => M.nodes[i * 2], NZ = i => M.nodes[i * 2 + 1];
  const seaNear = (x, z) => { for (let a = 0; a < 8; a++) for (let d = 5; d <= 50; d += 5) if (maskAt(x + Math.cos(a * 0.785) * d, z + Math.sin(a * 0.785) * d) === 0) return true; return false; };
  for (const r of M.roads) {
    if (r.t < 7 || r.b || r.n === undefined || !/seawall/i.test(M.names[r.n])) continue;
    for (let i = 0; i < r.p.length - 1; i++) {
      const ax = NX(r.p[i]), az = NZ(r.p[i]), bx = NX(r.p[i + 1]), bz = NZ(r.p[i + 1]);
      if (!inRect(CITY, ax, az, -50) || !seaNear((ax + bx) / 2, (az + bz) / 2)) continue;
      const s = { ax, az, bx, bz }; SW.segs.push(s);
      for (let gi = Math.floor((Math.min(ax, bx) - SW.reach) / SW.C); gi <= Math.floor((Math.max(ax, bx) + SW.reach) / SW.C); gi++)
        for (let gj = Math.floor((Math.min(az, bz) - SW.reach) / SW.C); gj <= Math.floor((Math.max(az, bz) + SW.reach) / SW.C); gj++) { const k = gi * 100003 + gj; if (!SW.grid.has(k)) SW.grid.set(k, []); SW.grid.get(k).push(s); }
    }
  }
}
export const seawallSegs = SW.segs;
function seawallCarve(x, z, h) {
  if (h <= SW.top || !mask) return h;
  if (!SW.ready) buildSeawall();
  const a = SW.grid.get(Math.floor(x / SW.C) * 100003 + Math.floor(z / SW.C)); if (!a) return h;
  let d = 1e9; for (const s of a) { const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1, t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / L2, 0, 1); d = Math.min(d, Math.hypot(x - s.ax - dx * t, z - s.az - dz * t)); }
  if (d > SW.reach) return h;
  return Math.min(h, SW.top + Math.max(0, d - SW.w) * SW.bank);
}
let mask = null;
function buildMask() {
  const M = window.MAP, { w, h, res } = CITY;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#000'; g.lineWidth = 2.2; g.lineJoin = 'round';
  for (const p of M.coast) { g.beginPath(); for (let i = 0; i < p.length; i += 2) { const X = (p[i] - CITY.x0) / res, Z = (p[i + 1] - CITY.z0) / res; i ? g.lineTo(X, Z) : g.moveTo(X, Z); } g.stroke(); }
  const px = g.getImageData(0, 0, w, h).data;
  mask = new Uint8Array(w * h).fill(1);
  const wall = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) wall[i] = px[i * 4] < 140 ? 1 : 0;
  const stack = new Int32Array(w * h); let sp = 0;
  const seeds = [[49.2865, -123.1600], [49.3000, -123.0900]];   // open water: English Bay, Burrard Inlet
  for (const [lat, lon] of seeds) {
    const [x, z] = toXZ(lat, lon); const i = Math.round((x - CITY.x0) / res), j = Math.round((z - CITY.z0) / res);
    if (i < 0 || j < 0 || i >= w || j >= h) continue;
    const k = j * w + i; if (wall[k] || !mask[k]) continue;
    mask[k] = 0; stack[sp++] = k;
    while (sp) {
      const q = stack[--sp], qi = q % w;
      if (qi > 0 && mask[q - 1] && !wall[q - 1]) { mask[q - 1] = 0; stack[sp++] = q - 1; }
      if (qi < w - 1 && mask[q + 1] && !wall[q + 1]) { mask[q + 1] = 0; stack[sp++] = q + 1; }
      if (q >= w && mask[q - w] && !wall[q - w]) { mask[q - w] = 0; stack[sp++] = q - w; }
      if (q < w * (h - 1) && mask[q + w] && !wall[q + w]) { mask[q + w] = 0; stack[sp++] = q + w; }
    }
  }
  // lakes and ponds (Lost Lagoon, Beaver Lake...)
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000';
  for (const a of M.areas) if (a.k === 'water' && !a.line && !a.dry && !a.pond) { g.beginPath(); for (let i = 0; i < a.p.length; i += 2) { const X = (a.p[i] - CITY.x0) / res, Z = (a.p[i + 1] - CITY.z0) / res; i ? g.lineTo(X, Z) : g.moveTo(X, Z); } g.closePath(); g.fill(); }
  const lp = g.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) if (lp[i * 4] < 128) mask[i] = 0;
  // ponds above sea level (PONDS): value 2 = not land (no trees, no lawn) but not sea either
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000';
  for (const l of PONDS.list) { g.beginPath(); for (let i = 0; i < l.p.length; i += 2) { const X = (l.p[i] - CITY.x0) / res, Z = (l.p[i + 1] - CITY.z0) / res; i ? g.lineTo(X, Z) : g.moveTo(X, Z); } g.closePath(); g.fill(); }
  const pp = g.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) if (pp[i * 4] < 128 && mask[i] === 1) mask[i] = 2;
}
// 1 = land, 0 = water, 2 = pond above sea level (cityPonds), -1 = outside the mapped city area
export function maskAt(x, z) {
  const i = Math.floor((x - CITY.x0) / CITY.res), j = Math.floor((z - CITY.z0) / CITY.res);
  if (i < 0 || j < 0 || i >= CITY.w || j >= CITY.h) return -1;
  return mask[j * CITY.w + i];
}
// The Lions are near-vertical granite domes; the 20 m survey data rounds them into gentle humps.
// Sculpted from Dav's LIONS photo folder (2026-12-12, ~100 photos, all angles/seasons): two separate rounded granite
// "thumbs" on the ridge, not round drums. West Lion = the fat, bulging dome (rounded crown, walls that bulge out and
// fall near-vertical); East Lion = slimmer, more pointed, leaning a little west. Elongated footprints, vertical gullies
// down the walls, a talus apron that meets the real ground at the foot (sampled along each ray, so no step or moat).
// lean: summit offset (m, x east / z south); a/b: footprint half-axes (m); rot: footprint turn (rad); crown: rounded
// dome (bullet tip) share of the height; p: pointiness (0 = round dome, 1 = cone)
const LIONS = [[49.4576, -123.1863, 1654, 95, 140, 0.35, 8, 4, 0.5, 0], [49.4561, -123.1810, 1606, 72, 108, -0.25, -14, -6, 0.55, 0.45]].map(([la, lo, top, a, b, rot, lx, lz, crown, p]) => { const [x, z] = toXZ(la, lo); return { x, z, top, a, b, rot, lx, lz, crown, p, R: Math.max(a, b) * 1.18 }; });
function lionT(L, x, z, k) {   // elliptical distance from the (leaning) axis; k = 0 at the foot, 1 at the summit
  const dx = x - L.x - L.lx * k, dz = z - L.z - L.lz * k, c = Math.cos(L.rot), s = Math.sin(L.rot);
  const u = dx * c - dz * s, v = dx * s + dz * c, ang = Math.atan2(v, u);
  const g = 1 + 0.07 * Math.sin(5 * ang + L.top) + 0.035 * Math.sin(13 * ang + 1.7) + 0.02 * Math.sin(29 * ang + 0.4);   // buttresses + gullies
  return { t: Math.hypot(u / L.a, v / L.b) / g, ang };
}
const s01 = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
function lionDome(x, z, h) {
  for (const L of LIONS) {
    const dx = x - L.x, dz = z - L.z; if (dx * dx + dz * dz > L.R * L.R * 1.6) continue;
    let { t } = lionT(L, x, z, 0); if (t >= 1.12) continue;
    t = lionT(L, x, z, Math.max(0, 1 - t)).t;   // the summit sits off-centre (lean): measure from the leaning axis
    if (t >= 1.12) continue;
    // ground at the foot along this ray (the tower meets the real slope there, whatever side it is)
    const fx = L.x + (x - L.x) / Math.max(t, 0.05), fz = L.z + (z - L.z) / Math.max(t, 0.05), foot = Math.min(demH(fx, fz), L.top - 60), H = L.top - foot;
    const c = 0.84, w = 0.93;   // dome edge, wall foot (fractions of the footprint)
    let drop;
    if (t < c) { const u = t / c; drop = L.crown * ((1 - Math.sqrt(Math.max(0, 1 - u * u))) * (1 - L.p) + u * L.p); }   // a bullet: rounded dome (West) / part cone (East)
    else if (t < w) drop = L.crown + (0.9 - L.crown) * Math.pow((t - c) / (w - c), 0.8);               // near-vertical walls below the dome
    else drop = 0.9 + 0.1 * s01((t - w) / 0.19);                                                        // talus apron down to the real ground
    const dome = L.top - H * drop;
    if (t < 0.95) h = dome; else h = Math.max(h, dome) * s01((1.12 - t) / 0.17) + h * (1 - s01((1.12 - t) / 0.17));   // replace the survey's soft hump, blend out at the foot
  }
  // the notch between them: every photo shows a deep V gap, the East Lion standing clear of the West (the survey filled it in)
  { const A = LIONS[0], B = LIONS[1], ex = B.x - A.x, ez = B.z - A.z, L2 = ex * ex + ez * ez, u = ((x - A.x) * ex + (z - A.z) * ez) / L2;
    if (u > 0.15 && u < 0.85) { const len = Math.sqrt(L2), perp = Math.abs((x - A.x) * ez - (z - A.z) * ex) / len;
      if (perp < 160) h = Math.min(h, 1462 + Math.abs(u - 0.47) * len * 1.8 + perp * 0.9); } }
  return h;
}
export function heightAt(x, z) {
  let h = lionDome(x, z, demH(x, z));
  const m = maskAt(x, z);
  if (m === 1) h = Math.max(h, 1.2);
  else if (m === 0) h = Math.min(h, -4);
  else if (m === 2) return h;   // pond bed (carved in demH)
  else if (h < 0.8) h = Math.min(h - 2, -4);
  return h;
}
export const isWater = (x, z) => heightAt(x, z) < waterLevel(x, z) - 0.5;
// the height of the DRAWN ground triangles (not the smooth DEM): streets, sidewalks and paths drape over this, so they never
// float above the ground or sink into it between two grid points. City: 10 m grid (meshHeightAt); elsewhere the 20/50 m tiles.
let cityGridH = null; const CG = 10;
function triAt(x, z, ox, oz, s, f) {
  const gx = (x - ox) / s, gz = (z - oz) / s, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const a = f(i, j), b = f(i + 1, j), c = f(i, j + 1);
  if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
  const d = f(i + 1, j + 1); return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);   // same diagonal split as gridMesh
}
export function groundY(x, z) {
  if (x > CITY.x0 && x < CITY.x1 - CG && z > CITY.z0 && z < CITY.z1 - CG) {
    const nx = Math.round((CITY.x1 - CITY.x0) / CG) + 1, nz = Math.round((CITY.z1 - CITY.z0) / CG) + 1;
    if (!cityGridH) cityGridH = new Float32Array(nx * nz).fill(NaN);
    return triAt(x, z, CITY.x0, CITY.z0, CG, (i, j) => { const k = j * nx + i; let h = cityGridH[k]; if (h !== h) h = cityGridH[k] = meshHeightAt(CITY.x0 + i * CG, CITY.z0 + j * CG); return h; });
  }
  if (joffreGround && inRect(JOFFRE_RECT, x, z, 1)) { const D = DJ; return triAt(x, z, D.x0, D.z0, D.step, (i, j) => heightAt(D.x0 + i * D.step, D.z0 + j * D.step)); }
  if (!inRect(UNION, x, z, 0) || inDetail(x, z, 0)) return heightAt(x, z);
  const s = chunkStepAt(UNION.x0 + Math.floor((x - UNION.x0) / CK) * CK + CK / 2, UNION.z0 + Math.floor((z - UNION.z0) / CK) * CK + CK / 2);
  return triAt(x, z, UNION.x0, UNION.z0, s, (i, j) => heightAt(UNION.x0 + i * s, UNION.z0 + j * s));
}
// smoother version for drawing the city ground (avoids stair-step coastlines)
function meshHeightAt(x, z) {
  let f = 0, n = 0;
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const m = maskAt(x + a * 2.5, z + b * 2.5); if (m >= 0) { f += m ? 1 : 0; n++; } }
  if (!n) return heightAt(x, z);
  f /= n;
  const dem = demH(x, z);
  if (f >= 1) return Math.max(dem, 1.2);
  if (f <= 0) return Math.min(dem, -4);
  // shoreline: never sit right at the water level (the two surfaces would flicker against each other)
  return f >= 0.5 ? 0.35 + (f - 0.5) * 2 * (Math.max(dem, 1.2) - 0.35) : -0.6 - (0.5 - f) * 2 * 3.4;
}
// snow on the local mountains above ~950 m
export const snowLine = () => Math.min(G.snowLine ?? 930, G.snowLineOverride ?? 1e9);
export const parkSnowBoost = (x, z) => snowLine() > 1500 && inAlpine(x, z) ? 750 : 0;   // summer in Garibaldi/Joffre: dark ridges, snow only on glaciers + patches
export const isSnow = (x, z, h = heightAt(x, z)) => h > snowLine() + parkSnowBoost(x, z) + (vnoise(x * 0.004, z * 0.004) - 0.5) * 160;
// shared uniforms: snow line on the mountains, snow cover in the city (winter)
// the same rule for shaders (terrain + trails): inPark(p) = 1 inside the Garibaldi / Joffre rectangles
export const PARK_GLSL = (() => { const v = R => `vec4(${R.x0.toFixed(1)}, ${R.z0.toFixed(1)}, ${R.x1.toFixed(1)}, ${R.z1.toFixed(1)})`, inR = r => `step(${r}.x, p.x) * step(p.x, ${r}.z) * step(${r}.y, p.z) * step(p.z, ${r}.w)`;
  return `float inPark(vec3 p) { vec4 gR = ${v(GARI_RECT)}, jR = ${v(JOFFRE_RECT)}; return min(1.0, ${inR('gR')} + ${inR('jR')}); }
float parkSnow(vec3 p, float line) { return line + inPark(p) * step(1500.0, line) * 750.0; }
`; })();
export const SNOW_U = { line: { value: 930 }, city: { value: 0 }, fall: { value: 0 } };   // fall: alpine heather/blueberry turns red (seasons.js)
// aerial perspective: far ridges fade into a cool blue-grey (greyer under cloud, dark at night) — set in updateWater
export const HAZE = { value: new THREE.Color(0.42, 0.52, 0.64) };
// Aerial perspective, done AFTER lighting (like real air, it adds its own light): nearer ridges sink into a deep blue-green
// "ridge blue", the farthest ones fade into the pale horizon haze (`uHaze`), and high peaks poke out above it (thin air):
// layered blue mountains like the photos. (Mixing a pale haze into the ground colour BEFORE lighting made every sunny
// slope a washed-out mint.) Colours are radiance before tone mapping; updateWater converts them from screen colours.
export const HAZE_U = { uRidge: { value: new THREE.Color(0.05, 0.08, 0.12) }, uRidgeK: { value: 0.6 }, uAlpen: { value: new THREE.Color(0, 0, 0) } };
export const AERIAL_GLSL = `uniform vec3 uRidge; uniform float uRidgeK;
vec3 aerial(vec3 c, vec3 wp) { float d = distance(cameraPosition, wp), alt = exp(-max(wp.y, 0.0) / 2000.0);
  float lum = dot(c, vec3(0.3, 0.59, 0.11)), keep = smoothstep(0.25, 1.6, lum);   // bright snow keeps its white (LIONS photos)
  c = mix(c, uRidge, smoothstep(1200.0, 4500.0, d) * (1.0 - exp(-d / 6500.0)) * uRidgeK * (0.5 + 0.5 * alt) * (1.0 - 0.75 * keep));   // ridges 5–15 km away turn deep blue-green, each farther one bluer (was a faint linear ramp: flat green mountains)
  return mix(c, uHaze, smoothstep(7000.0, 90000.0, d) * 0.88 * alt * (1.0 - 0.35 * keep)); }
`;
export function aerialShader(sh, wp) {   // after addSnowShader-style setup: haze the final colour before tone mapping
  sh.uniforms.uRidge = HAZE_U.uRidge; sh.uniforms.uRidgeK = HAZE_U.uRidgeK; sh.uniforms.uHaze = HAZE;
  sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>', `gl_FragColor.rgb = aerial(gl_FragColor.rgb, ${wp});\n#include <tonemapping_fragment>`);
}
export function addSnowShader(mat, mode) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uSnowLine = SNOW_U.line; sh.uniforms.uCitySnow = SNOW_U.city; sh.uniforms.uFall = SNOW_U.fall; sh.uniforms.uHaze = HAZE; sh.uniforms.uWT = WATER_T; sh.uniforms.uAlpen = HAZE_U.uAlpen; sh.uniforms.uRidge = HAZE_U.uRidge; sh.uniforms.uRidgeK = HAZE_U.uRidgeK;
    sh.vertexShader = 'varying vec3 vSW;\nvarying vec3 vSN;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vSW = (modelMatrix * vec4(transformed, 1.0)).xyz; vSN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = `varying vec3 vSW; varying vec3 vSN; uniform float uSnowLine; uniform float uCitySnow; uniform float uFall; uniform vec3 uHaze; uniform float uWT; uniform vec3 uAlpen;
${AERIAL_GLSL}
${PARK_GLSL}
float sHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x), u.y); }
` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      // ground texture: mottled grass/soil at several scales, and bare rock streaks on steep slopes
      float dn = sNoise(vSW.xz * 0.31) * 0.45 + sNoise(vSW.xz * 1.9) * 0.3 + sNoise(vSW.xz * 0.045) * 0.25;
      float ice = ${mode === 'mountain' ? 'smoothstep(0.6, 0.74, min(diffuseColor.r, diffuseColor.b))' : '0.0'};   // glacier ice (painted bright blue-white in mountainColor)
      ${mode === 'mountain' ? `diffuseColor.rgb *= mix(0.72 + 0.56 * dn, 0.94 + 0.12 * dn, ice);
      float steep = 1.0 - smoothstep(0.52, 0.82, vSN.y);
      vec3 rock = vec3(0.33, 0.325, 0.31) * (0.75 + 0.45 * sNoise(vec2(vSW.x * 0.04 + vSW.z * 0.04, vSW.y * 0.45)));   // granite (Dav's LIONS photos): pale-mid grey...
      { float hz = (vSW.x + vSW.z) * 0.7071, strk = sNoise(vec2(hz * 0.3, vSW.y * 0.011)) * 0.65 + sNoise(vec2(hz * 1.4, vSW.y * 0.04)) * 0.35;
        rock *= 1.0 - 0.5 * smoothstep(0.55, 0.85, strk);   // ...with dark water/lichen streaks running straight down the faces
        rock *= 1.0 - 0.35 * smoothstep(0.9, 0.98, sNoise(vec2((vSW.x - vSW.z) * 0.5, vSW.y * 0.06))); }   // and cracks
      float dk = 1.0 - smoothstep(0.05, 0.12, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));   // already-dark lava (the Black Tusk) stays dark on its cliffs
      diffuseColor.rgb = mix(diffuseColor.rgb, rock * mix(1.0, 0.3, dk), steep * 0.85 * (1.0 - ice * 0.9));
      // crevasses: dark blue cracks across the flow where the ice runs steeper, seracs in the icefalls
      if (ice > 0.01) { vec2 dd = normalize(vSN.xz + vec2(1e-4)); float along = dot(vSW.xz, dd), perp = dot(vSW.xz, vec2(-dd.y, dd.x));
        float fc = fract(along / 13.0 + sNoise(vec2(perp * 0.018, along * 0.004)) * 1.8), cw = 0.05 + 0.08 * sNoise(vec2(perp * 0.05, along * 0.05));
        float cr = (1.0 - smoothstep(0.0, cw, fc)) * smoothstep(0.995, 0.93, vSN.y) * smoothstep(0.3, 0.6, sNoise(vSW.xz * 0.008 + 5.0)) * (1.0 - smoothstep(600.0, 2500.0, distance(cameraPosition, vSW)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.22, 0.34), cr * ice * 0.85); }` : 'diffuseColor.rgb *= 0.9 + 0.2 * dn;'}
      // up close: grass blades, clover, dry patches; paving/soil gets fine grit (fades with distance so it never shimmers)
      { float fw = fwidth(vSW.x) + fwidth(vSW.z), nearG = 1.0 - smoothstep(0.04, 0.35, fw), midG = 1.0 - smoothstep(0.3, 3.0, fw);
        float gr = smoothstep(0.015, 0.07, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
        float bl = sNoise(vSW.xz * vec2(11.0, 27.0)) * 0.5 + sNoise(vSW.xz * vec2(33.0, 12.0)) * 0.5;
        float pt = sNoise(vSW.xz * 0.55) * 0.6 + sNoise(vSW.xz * 2.3) * 0.4;
        vec3 grass = diffuseColor.rgb * (0.7 + 0.55 * bl);
        grass = mix(grass, grass * vec3(1.18, 1.06, 0.66), smoothstep(0.58, 0.85, pt) * 0.55);   // dry, straw-coloured patches
        grass = mix(grass, grass * vec3(0.8, 0.95, 0.78), smoothstep(0.62, 0.3, pt) * 0.35);      // lush, darker clover
        diffuseColor.rgb = mix(diffuseColor.rgb, grass, gr * nearG);
        diffuseColor.rgb *= 1.0 + gr * (pt - 0.5) * 0.22 * midG * (1.0 - nearG);
        // tufts and clumps you can still see a few metres to tens of metres away (the blades above fade out early), sunny yellow-green and shady blue-green patches
        { float tuft = sNoise(vSW.xz * 4.1) * 0.6 + sNoise(vSW.xz * 9.3) * 0.4, clump = sNoise(vSW.xz * 1.1 + 3.0), midT = 1.0 - smoothstep(0.15, 1.2, fw);
          diffuseColor.rgb *= 1.0 + gr * ((tuft - 0.5) * 0.34 * midT * (1.0 - nearG * 0.5) + (clump - 0.5) * 0.28 * midG);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 1.1, 0.78), gr * smoothstep(0.6, 0.9, clump) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.85, 0.95, 1.05), gr * smoothstep(0.4, 0.1, clump) * 0.4); }
        float grit = sNoise(vSW.xz * 17.0) * 0.6 + sNoise(vSW.xz * 5.0) * 0.4;
        diffuseColor.rgb *= 1.0 + (1.0 - gr) * (grit - 0.5) * 0.18 * nearG;
        // beaches: wind ripples in the dry sand, a dark wet band at the waterline and foam washing up and back
        float sandy = smoothstep(0.06, 0.14, diffuseColor.r - diffuseColor.b) * smoothstep(0.38, 0.5, diffuseColor.r) * (1.0 - gr);
        if (sandy > 0.01 && vSW.y < 6.0) {
          float rip = sin(vSW.x * 3.1 + vSW.z * 1.7 + sNoise(vSW.xz * 0.8) * 4.0) * 0.5 + 0.5;
          diffuseColor.rgb *= 1.0 - sandy * (0.05 * rip * nearG + 0.06 * (sNoise(vSW.xz * 0.25) - 0.5));
          float wash = 0.62 + 0.18 * sin(uWT * 0.55 + sNoise(vSW.xz * 0.05) * 6.0);   // the swash line moves up and down the beach
          float wet = 1.0 - smoothstep(wash, wash + 0.5, vSW.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.6, 0.58), wet * sandy);
          float foam = smoothstep(0.1, 0.0, abs(vSW.y - wash + 0.02)) * (0.55 + 0.45 * sNoise(vSW.xz * vec2(2.5, 2.5) + uWT * 0.3));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.96), foam * sandy * 0.85);
        } }
      ${mode === 'mountain' ? `// from a few km away the North Shore's yards and lower slopes read as dark tree canopy (the trees themselves aren't drawn that far)
      { float gF = smoothstep(0.01, 0.06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)), farC = smoothstep(1500.0, 6000.0, distance(cameraPosition, vSW));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.095, 0.05) * (0.75 + 0.5 * dn), gF * farC * 0.6); }` : ''}
      float sn =sNoise(vSW.xz * 0.004) * 0.6 + sNoise(vSW.xz * 0.05) * 0.4;
      // (the big peaks above ~2100 m — Baker, Garibaldi, the Olympics, the Tantalus glaciers — keep snow all year)
      ${mode === 'mountain' ? `float permL = mix(2100.0, 2800.0, inPark(vSW));   // in the two parks the mapped glaciers carry the year-round ice, so dark summer ridges show (Panorama Ridge, the Tusk)` : ''}
      float snowA = ${mode === 'mountain' ? 'smoothstep(min(parkSnow(vSW, uSnowLine), permL) - 60.0, min(parkSnow(vSW, uSnowLine), permL) + 60.0, vSW.y + (sn - 0.5) * 200.0) * smoothstep(0.42, 0.68, vSN.y + smoothstep(1800.0, 2600.0, vSW.y) * 0.15)' : '0.0'};
      ${mode === 'mountain' ? `snowA = max(snowA, smoothstep(0.74, 0.8, sNoise(vSW.xz * 0.009) * 0.7 + sNoise(vSW.xz * 0.04) * 0.3) * smoothstep(1950.0, 2250.0, vSW.y) * smoothstep(0.55, 0.85, vSN.y) * (0.35 + 0.65 * smoothstep(0.1, -0.3, vSN.z)));   // late-lying snow patches in the alpine (all summer above ~1,800 m)` : ''}
      snowA = max(snowA, uCitySnow * smoothstep(0.7, 0.92, vSN.y) * smoothstep(0.2, 0.5, sn) * step(0.5, vSW.y)${mode === 'mountain' ? ' * (1.0 - smoothstep(180.0, 320.0, vSW.y))' : ''});   // mountains: winter city snow only in the low towns; forested slopes stay dark down there (LIONS photos)
      ${mode === 'mountain' ? `// snow caught on ledges and in cracks of cliffs above the snow line (bare walls with white streaks, never a clean sheet)
      { float above = smoothstep(min(parkSnow(vSW, uSnowLine), permL) - 60.0, min(parkSnow(vSW, uSnowLine), permL) + 120.0, vSW.y + (sn - 0.5) * 200.0);
        float hz2 = (vSW.x + vSW.z) * 0.7071, led = sNoise(vec2(hz2 * 0.09, vSW.y * 0.16)) * 0.55 + sNoise(vec2(hz2 * 0.6, vSW.y * 0.05)) * 0.45;
        snowA = max(snowA, above * smoothstep(0.5, 0.72, led) * (1.0 - smoothstep(0.42, 0.68, vSN.y)) * smoothstep(0.05, 0.25, vSN.y) * 0.9); }` : ''}
      vec3 snowC = vec3(0.9, 0.92, 0.96);
      ${mode === 'mountain' ? `// snowy forest below the tree line: from afar it's white speckled with dark tree tops ("snow ghosts"), not a clean sheet
      { float trees = 1.0 - smoothstep(1250.0, 1650.0, vSW.y + (sn - 0.5) * 250.0);
        float spk = sNoise(vSW.xz * 0.21) * 0.55 + sNoise(vSW.xz * 0.9) * 0.45;
        snowC = mix(snowC, vec3(0.2, 0.25, 0.24), trees * (0.18 + 0.42 * smoothstep(0.35, 0.8, spk))); }` : ''}
      ${mode === 'mountain' ? `// subalpine (LIONS photos): dark clumps of stunted fir and grey rock outcrops break up the heather, never a smooth lawn
      { float kz = smoothstep(0.005, 0.04, diffuseColor.g - diffuseColor.b) * smoothstep(1080.0, 1250.0, vSW.y) * (1.0 - smoothstep(1650.0, 1850.0, vSW.y));
        float cl = sNoise(vSW.xz * 0.035) * 0.55 + sNoise(vSW.xz * 0.16) * 0.3 + sNoise(vSW.xz * 0.7) * 0.15;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.052, 0.033) * (0.8 + 0.4 * dn), kz * smoothstep(0.48, 0.66, cl) * 0.9 * (1.0 - smoothstep(1500.0, 1800.0, vSW.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb, rock * 1.1, kz * smoothstep(0.78, 0.9, sNoise(vSW.xz * 0.05 + 9.0) * 0.7 + sNoise(vSW.xz * 0.3) * 0.3) * 0.75); }` : ''}
      ${mode === 'mountain' ? `{ float mG = smoothstep(0.005, 0.04, diffuseColor.g - diffuseColor.b) * smoothstep(1150.0, 1350.0, vSW.y) * (1.0 - smoothstep(1700.0, 1900.0, vSW.y)) * smoothstep(0.75, 0.9, vSN.y);
        float hp = sNoise(vSW.xz * 0.02) * 0.6 + sNoise(vSW.xz * 0.11) * 0.4;   // patchy: blueberry red, heather rust, yellowing grass
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.3, 0.07, 0.035), vec3(0.32, 0.2, 0.06), smoothstep(0.35, 0.7, hp)), uFall * mG * 0.8); }` : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb, snowC, snowA);
      ${mode === 'mountain' ? `// forest floor up close: needle litter, moss carpets and dark soil instead of lawn (below the alpine meadows)
      { float fw2 = fwidth(vSW.x) + fwidth(vSW.z), nearF = 1.0 - smoothstep(0.05, 0.5, fw2);
        float isGreen = smoothstep(0.01, 0.05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * (1.0 - smoothstep(1150.0, 1400.0, vSW.y)) * (1.0 - snowA) * (1.0 - smoothstep(0.16, 0.26, diffuseColor.g));   // only the dark wild-forest ground, not bright town lawns
        float mo = sNoise(vSW.xz * 0.7), ne = sNoise(vSW.xz * 7.0) * 0.5 + sNoise(vSW.xz * 23.0) * 0.5;
        vec3 floorC = mix(vec3(0.15, 0.105, 0.06), vec3(0.09, 0.15, 0.045), smoothstep(0.35, 0.7, mo)) * (0.7 + 0.6 * ne);
        diffuseColor.rgb = mix(diffuseColor.rgb, floorC, isGreen * nearF * 0.85); }` : ''}
      `).replace('#include <tonemapping_fragment>', `${mode === 'mountain' ? `// alpenglow: at sunset and just after, the high snowfields (Baker, the Lions, Garibaldi) glow pink
      gl_FragColor.rgb += uAlpen * snowA * smoothstep(400.0, 1800.0, vSW.y) * (0.5 + 0.5 * smoothstep(-0.2, 0.6, vSN.y - vSN.x * 0.3));   // (west faces catch the last light)` : ''}
      gl_FragColor.rgb = aerial(gl_FragColor.rgb, vSW);   // aerial perspective (layered blue ridges)
      #include <tonemapping_fragment>`);
  };
  return mat;
}


// ---------- ground colours: green yards where houses are spread out, paving where buildings are dense ----------
function densityGrid(R, cell = 8) {
  const W = Math.ceil((R.x1 - R.x0) / cell) + 1, H = Math.ceil((R.z1 - R.z0) / cell) + 1, a = new Float32Array(W * H);
  for (const b of window.MAP.blds) {
    const p = b.p; if (p[0] < R.x0 - 50 || p[0] > R.x1 + 50 || p[1] < R.z0 - 50 || p[1] > R.z1 + 50) continue;
    let ar = 0, cx = 0, cz = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { ar += (p[j] - p[i]) * (p[j + 1] + p[i + 1]); cx += p[i]; cz += p[i + 1]; }
    cx /= p.length / 2; cz /= p.length / 2; const i = Math.round((cx - R.x0) / cell), j = Math.round((cz - R.z0) / cell);
    if (i >= 0 && j >= 0 && i < W && j < H) a[j * W + i] += Math.abs(ar / 2) * (b.t === 1 ? 0.7 : 1.15);
  }
  const blur = (src, r) => { const out = new Float32Array(W * H), tmp = new Float32Array(W * H);
    for (let j = 0; j < H; j++) { let acc = 0; for (let i = -r; i < W + r; i++) { if (i + r < W && i + r >= 0) acc += src[j * W + i + r]; if (i - r - 1 >= 0 && i - r - 1 < W) acc -= src[j * W + i - r - 1]; if (i >= 0 && i < W) tmp[j * W + i] = acc; } }
    for (let i = 0; i < W; i++) { let acc = 0; for (let j = -r; j < H + r; j++) { if (j + r < H && j + r >= 0) acc += tmp[(j + r) * W + i]; if (j - r - 1 >= 0 && j - r - 1 < H) acc -= tmp[(j - r - 1) * W + i]; if (j >= 0 && j < H) out[j * W + i] = acc; } }
    return out; };
  const r = 4, d = blur(blur(a, r), 2), norm = 1 / (cell * cell * (2 * r + 1) ** 2 * 25);
  for (let k = 0; k < d.length; k++) d[k] *= norm;
  return (x, z) => { const i = Math.round((x - R.x0) / cell), j = Math.round((z - R.z0) / cell); return i < 0 || j < 0 || i >= W || j >= H ? 0 : d[j * W + i]; };
}
// colour of plain land (no park/beach/etc. polygon): lawns and gardens blending into pavement
function landColor(x, z, n, dens, out) {
  const paved = smooth(0.24, 0.48, dens + (vnoise(x * 0.01, z * 0.01) - 0.5) * 0.12);
  const lush = vnoise(x * 0.006 + 40, z * 0.006), dry = vnoise(x * 0.03, z * 0.03);
  let r = 92 + lush * 22 + dry * 18, g = 128 + lush * 18 + dry * 8, b = 70 + dry * 10;   // lawns: lush green to straw
  const yard = vnoise(x / 16 + 7, z / 16 - 3);                                            // each yard a little different (smooth: square patches looked like a checkerboard)
  r += (yard - 0.5) * 18; g += (yard - 0.5) * 14;
  const c = 136 + n * 28; r += (c - r) * paved; g += (c + 2 - g) * paved; b += (c - 6 - b) * paved;
  out[0] = r * (0.92 + n * 0.16); out[1] = g * (0.92 + n * 0.16); out[2] = b * (0.92 + n * 0.16); return out;
}
function treeShade(g, R, s) {   // darker, cooler ground under the street trees
  const T = window.MAP.trees; g.fillStyle = 'rgba(30,55,25,0.32)';
  for (let i = 0; i < T.length; i += 2) { const x = T[i], z = T[i + 1]; if (x < R.x0 || x > R.x1 || z < R.z0 || z > R.z1) continue; g.beginPath(); g.arc((x - R.x0) * s, (z - R.z0) * s, (2.6 + hash2(x, z) * 1.8) * s, 0, 7); g.fill(); }
}
// ---------- ground texture for the city ----------
const AREA_COL = { park: '#6c9850', grass: '#7a9c58', wood: '#3a3a24', pitch: '#4f9a45', playground: '#c4a479', golf: '#7fb062', beach: '#c2ac84', cemetery: '#6d8f55', industrial: '#8d8a83', rail: '#7d776c', pier: '#9b968c', aero: '#8a8a8a', rock: '#8c8a84' };
export let groundCanvas = null;
async function paintGround(progress) {
  const TW = 4096, TH = Math.round(4096 * (CITY.z1 - CITY.z0) / (CITY.x1 - CITY.x0));
  const c = document.createElement('canvas'); c.width = TW; c.height = TH; const g = c.getContext('2d');
  const img = g.createImageData(TW, TH), d = img.data, sx = (CITY.x1 - CITY.x0) / TW, dens = densityGrid(CITY), lc = [0, 0, 0];
  for (let j = 0; j < TH; j++) { if (j % 384 === 383) await progress(null, 0.07, 'paint'); for (let i = 0; i < TW; i++) {   // pauses every 384 rows (load stays responsive)
    const x = CITY.x0 + i * sx, z = CITY.z0 + j * sx, m = maskAt(x, z), k = (j * TW + i) * 4;
    const n = hash2(i, j) * 0.5 + vnoise(x * 0.02, z * 0.02) * 0.5;
    if (m === 0 || m === 2) { d[k] = 70 + n * 20; d[k + 1] = 80 + n * 20; d[k + 2] = 65 + n * 15; }
    else { landColor(x, z, n, dens(x, z), lc); d[k] = lc[0]; d[k + 1] = lc[1]; d[k + 2] = lc[2]; }
    d[k + 3] = 255;
  } }
  g.putImageData(img, 0, 0);
  const s = TW / (CITY.x1 - CITY.x0), P = (x, z) => [(x - CITY.x0) * s, (z - CITY.z0) * s];
  const order = ['industrial', 'rail', 'aero', 'grass', 'cemetery', 'golf', 'park', 'wood', 'beach', 'rock', 'pitch', 'playground', 'pier'];
  for (const k of order) for (const a of window.MAP.areas) {
    if (a.k !== k) continue;
    g.beginPath(); for (let i = 0; i < a.p.length; i += 2) { const [X, Z] = P(a.p[i], a.p[i + 1]); i ? g.lineTo(X, Z) : g.moveTo(X, Z); }
    if (a.line) { g.lineWidth = 6 * s; g.strokeStyle = AREA_COL.pier; g.stroke(); continue; }
    g.closePath(); g.fillStyle = AREA_COL[k]; g.fill();
    if (k === 'pitch') { g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.stroke(); }
  }
  treeShade(g, CITY, s);
  // ambient occlusion on the ground (2026-11-22): a soft dark band hugging every building, so lawns and yards are shaded
  // where they meet a wall instead of glowing right up to it (one blurred stroke of all the outlines: fast)
  // (2026-12-03, load speed) The outlines go onto a separate layer in batches of 400 buildings, opaque, then that layer is blurred
  // and laid over at 34%: the same picture as one blurred 34% stroke of all outlines (checked: 0.01% difference), but one
  // giant Path2D of ~40k outlines took 9.5 s to build in Chrome (it slows down as the path grows); this takes ~0.9 s.
  { const L = document.createElement('canvas'); L.width = TW; L.height = TH; const lg = L.getContext('2d');
    lg.strokeStyle = 'rgb(18,20,16)'; lg.lineWidth = 2.2; lg.lineJoin = 'round'; let nb = 0; lg.beginPath();
    for (const b of window.MAP.blds) { const p = b.p; if (p[0] < CITY.x0 || p[0] > CITY.x1 || p[1] < CITY.z0 || p[1] > CITY.z1) continue; for (let i = 0; i < p.length; i += 2) { const X = (p[i] - CITY.x0) * s, Z = (p[i + 1] - CITY.z0) * s; i ? lg.lineTo(X, Z) : lg.moveTo(X, Z); } lg.closePath(); if (++nb % 400 === 0) { lg.stroke(); lg.beginPath(); } }
    lg.stroke();
    g.save(); g.filter = 'blur(1.6px)'; g.globalAlpha = 0.34; g.drawImage(L, 0, 0); g.restore(); L.width = L.height = 1; }
  // grass texture speckle on green areas
  g.globalAlpha = 0.08;   // batched: 2 colours, 1,000 squares per fill (was 200,000 separate fillRect calls)
  for (const col of ['#000', '#fff']) { g.fillStyle = col; for (let b = 0; b < 100; b++) { g.beginPath(); for (let i = 0; i < 1000; i++) g.rect(Math.random() * TW, Math.random() * TH, 2, 2); g.fill(); } }
  g.globalAlpha = 1;
  groundCanvas = c;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

// ---------- meshes ----------
function gridMesh(x0, z0, x1, z1, step, heightFn, colorFn, uvRect, mat) {
  const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
  const pos = new Float32Array(nx * nz * 3), uv = uvRect ? new Float32Array(nx * nz * 2) : null;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, z = z0 + j * step;
    pos[k * 3] = x; pos[k * 3 + 1] = heightFn(x, z); pos[k * 3 + 2] = z;
    if (uv) { uv[k * 2] = (x - uvRect.x0) / (uvRect.x1 - uvRect.x0); uv[k * 2 + 1] = 1 - (z - uvRect.z0) / (uvRect.z1 - uvRect.z0); }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let p = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  if (colorFn) {
    const nor = geo.attributes.normal, col = new Float32Array(nx * nz * 3), c = new THREE.Color();
    for (let k = 0; k < nx * nz; k++) { colorFn(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2], nor.getY(k), c); col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m); return m;
}

const SAND = new THREE.Color(0.42, 0.38, 0.3), FOREST = new THREE.Color(0.055, 0.1, 0.055), URBAN = new THREE.Color(0.25, 0.27, 0.22), ROCK = new THREE.Color(0.3, 0.29, 0.28), SNOW = new THREE.Color(0.92, 0.94, 0.98);
// North/West Vancouver urban slopes (rough), everything else is forest
const TOWNS = [[49.700, -123.150, 3500, 150], [50.115, -122.955, 2600, 760], [49.376, -123.272, 900, 90], [50.135, -122.960, 1500, 720],
  // far world towns (Fraser Valley suburbs, Vancouver Island, Sunshine Coast, Bellingham)
  [49.235, -123.10, 5200, 160], [49.235, -123.02, 5200, 140], [49.22, -122.93, 4500, 200], [49.13, -122.78, 21000, 160], [49.27, -122.83, 7000, 260], [49.05, -122.31, 9000, 160], [49.16, -122.05, 5000, 120], [48.45, -123.39, 11000, 140], [49.17, -123.96, 8000, 140], [48.78, -123.70, 4000, 90],
  [49.69, -124.98, 7000, 90], [50.02, -125.25, 5000, 90], [49.25, -124.80, 4000, 90], [49.32, -124.33, 5000, 90], [48.76, -122.47, 8000, 140], [49.40, -123.51, 2500, 150], [49.47, -123.76, 3000, 110], [48.65, -123.40, 4000, 80]].map(([lat, lon, r, hmax]) => { const [x, z] = toXZ(lat, lon); return { x, z, r, hmax }; });
const RICHMOND = (() => { const [x0, z1] = toXZ(49.105, -123.25), [x1, z0] = toXZ(49.237, -123.0); return { x0, z0, x1, z1 }; })();   // Richmond + YVR: city, no forest
export const isRichmond = (x, z) => x > RICHMOND.x0 && x < RICHMOND.x1 && z > RICHMOND.z0 && z < RICHMOND.z1;
export const isNorthShoreTown = (x, z, h) => (isRichmond(x, z) && h > 0.5) || (h < 330 && h > 1 && z > -9500 && z < -3000 && x > -11000 && x < 9500) || TOWNS.some(t => h < t.hmax && h > 1 && Math.abs(x - t.x) < t.r && Math.abs(z - t.z) < t.r && Math.hypot(x - t.x, z - t.z) < t.r);

// ---------- mapped towns outside the painted city (South Van, UBC, Burnaby, North Shore, Squamish, Whistler…):
// the terrain tiles colour themselves from the real map: yards, paving, parks, beaches
let townDens = null, townAreas = null;
const TA = 250, TOWN_KINDS = { park: 1, grass: 1, pitch: 1, playground: 1, golf: 1, beach: 1, cemetery: 1, wood: 1, industrial: 1 };
function townData() {
  if (townDens) return;
  const R = { x0: DEM_RECT.x0, z0: DEM_RECT.z0, x1: DEM_RECT.x1, z1: DEM_RECT.z1 };
  townDens = densityGrid(R, 16);
  townAreas = new Map();
  for (const a of window.MAP.areas) {
    if (a.line || !TOWN_KINDS[a.k]) continue;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); }
    if ((x1 - x0) * (z1 - z0) > 4e7) continue;
    const r = { a, x0, z0, x1, z1, col: new THREE.Color(AREA_COL[a.k]) };
    for (let i = Math.floor(x0 / TA); i <= Math.floor(x1 / TA); i++) for (let j = Math.floor(z0 / TA); j <= Math.floor(z1 / TA); j++) { const k = i + ',' + j; if (!townAreas.has(k)) townAreas.set(k, []); townAreas.get(k).push(r); }
  }
}
export function townDensity(x, z) { townData(); return townDens(x, z); }
function townArea(x, z) { townData(); const list = townAreas.get(Math.floor(x / TA) + ',' + Math.floor(z / TA)); if (list) for (let i = list.length - 1; i >= 0; i--) { const r = list[i]; if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && pip(x, z, r.a.p)) return r; } return null; }
const _lc = [0, 0, 0];
function townColor(x, z, h, c) {   // returns true if this spot is mapped town ground
  if (h < 0.8) return false;
  const area = townArea(x, z);
  if (area) { c.copy(area.col).multiplyScalar(0.9 + 0.2 * vnoise(x * 0.02, z * 0.02)); return true; }
  const d = townDens(x, z); if (d < 0.012) return false;
  landColor(x, z, vnoise(x * 0.02, z * 0.02), d, _lc); c.setRGB(_lc[0] / 255, _lc[1] / 255, _lc[2] / 255, THREE.SRGBColorSpace); return true;
}
// farmland: the Fraser Valley, Delta/Ladner, Pitt Meadows and the Saanich Peninsula
const FARMS = [[49.00, 49.21, -122.75, -121.85, 45], [49.03, 49.12, -123.15, -122.95, 6], [49.19, 49.26, -122.72, -122.58, 12], [48.52, 48.66, -123.48, -123.35, 60]].map(([s, n, w, e, hmax]) => { const [x0, z1] = toXZ(s, w), [x1, z0] = toXZ(n, e); return { x0, z0, x1, z1, hmax }; });
const FIELDS = [[0.09, 0.17, 0.04], [0.13, 0.2, 0.05], [0.2, 0.2, 0.07], [0.27, 0.22, 0.09], [0.17, 0.12, 0.06], [0.11, 0.15, 0.05], [0.24, 0.24, 0.1]].map(a => new THREE.Color(...a));
const FOREST2 = new THREE.Color(0.075, 0.125, 0.045), YOUNG = new THREE.Color(0.12, 0.17, 0.06), MEADOW = new THREE.Color(0.12, 0.15, 0.065), DRYGRASS = new THREE.Color(0.2, 0.185, 0.105);   // olive heather, not lawn green (LIONS photos)
function mountainColor(x, h, z, ny, c) {
  const n = vnoise(x * 0.01, z * 0.01), m = vnoise(x * 0.0023 + 7, z * 0.0023);
  const farm = h > 0.5 && FARMS.find(f => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1 && h < f.hmax);
  if (h < 1.6) c.copy(SAND);
  else if (townColor(x, z, h, c)) return;
  else if (farm) { const fi = Math.floor(x / 320 + Math.sin(z * 0.002) * 0.6), fj = Math.floor(z / 240); c.copy(FIELDS[Math.floor(hash2(fi, fj) * FIELDS.length)]).multiplyScalar(0.85 + 0.3 * n); if (hash2(fj, fi) < 0.12) c.lerp(URBAN, 0.6); }   // a farmyard here and there
  else if (isNorthShoreTown(x, z, h)) c.copy(URBAN).lerp(FOREST2, 0.35 + 0.4 * n);
  else {
    c.copy(FOREST).lerp(FOREST2, smooth(0.35, 0.75, m));                                                       // conifer vs mixed forest
    if (h < 900) c.lerp(YOUNG, smooth(0.8, 0.92, vnoise(x * 0.004 + 3, z * 0.004)));                          // younger regrowth patches
    c.multiplyScalar(0.8 + 0.5 * n);
  }
  const tl = treeLine(x, z) - 50 + n * 160;                                                                                     // tree line → alpine meadow → rock
  c.lerp(h > tl + 300 ? DRYGRASS : MEADOW, clamp(smooth(tl - 80, tl + 80, h) * (1 - smooth(tl + 280, tl + 480, h)), 0, 1) * 0.85);
  c.lerp(ROCK, clamp(smooth(tl + 220, tl + 480, h + n * 150) + smooth(0.7, 0.5, ny), 0, 1));
  if (inRect(GARI_RECT, x, z) || inRect(JOFFRE_RECT, x, z)) alpineColor(x, h, z, ny, n, c);
}
// Garibaldi + Joffre ground: glacier ice, grey talus, the dark volcanic rock and red-brown cinders around the Black Tusk and
// Panorama Ridge, lush green subalpine meadows (Taylor Meadows, Helm Creek)
const ICE = new THREE.Color(0.8, 0.88, 0.95), TALUS = new THREE.Color(0.36, 0.35, 0.33), CINDER = new THREE.Color(0.24, 0.14, 0.11), BASALT = new THREE.Color(0.075, 0.07, 0.068), LUSH = new THREE.Color(0.13, 0.2, 0.06), DARKROCK = new THREE.Color(0.075, 0.068, 0.062);
function alpineColor(x, h, z, ny, n, c) {
  const s = alpineSurf(x, z), tl = treeLine(x, z);
  if (h > 1350 && h < tl + 200 && ny > 0.8 && !s) c.lerp(LUSH, 0.45 * smooth(0.8, 0.95, ny) * (1 - smooth(tl, tl + 200, h)));   // meadows
  if (h > tl + 120 && inRect(GARI_RECT, x, z)) c.lerp(DARKROCK, 0.85 * smooth(tl + 120, tl + 320, h) * (0.6 + 0.4 * n));   // dark volcanic rock, not pale granite
  if (s & 2) c.lerp(TALUS, 0.75).multiplyScalar(0.85 + 0.3 * vnoise(x * 0.05, z * 0.05));
  const td = Math.hypot(x - 5650, z + 76620);
  if (td < 1500 && h > 1750) c.lerp(CINDER, 0.65 * (1 - smooth(900, 1500, td)) * smooth(1750, 1900, h) * (0.7 + 0.6 * vnoise(x * 0.01, z * 0.01)));   // the Tusk's red cinder slopes
  if (td < 400 && h > 2100) c.copy(BASALT).multiplyScalar(0.85 + 0.4 * vnoise(x * 0.2, h * 0.1));                                      // the dark lava fin itself
  if (s & 1) c.copy(ICE).multiplyScalar(0.94 + 0.1 * n);
}

export const SKI_RUNS = [];
export let glacialMat = null;
export let waterMat = null;
export async function initTerrain(progress) {   // async: it pauses between steps (await progress) so the page never freezes for long while loading
  await progress('Reading the coastline…', 0.04, 'mask');
  buildMask();
  await progress('Painting parks and beaches…', 0.07, 'paint');
  const tex = await paintGround(progress);
  await progress('Shaping the city ground…', 0.1, 'cityground');
  // city: 10 m grid with the painted ground texture
  gridMesh(CITY.x0, CITY.z0, CITY.x1, CITY.z1, 10, meshHeightAt, null, CITY, addSnowShader(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, envMapIntensity: 0.35 }), 'city'));
  // mountains + Sea-to-Sky: tiles that get more detailed when you're close
  await progress('Raising the mountains…', 0.12, 'chunks');
  initChunks();
  await progress('Raising the mountains…', 0.14, 'detail');
  buildDetailPatches();
  await progress('Drawing the far coast…', 0.16, 'far');
  buildFar();
  await progress('Filling the sea and lakes…', 0.18, 'water');
  for (const l of lakes) {
    const sh = new THREE.Shape(); for (let i = 0; i < l.p.length; i += 2) i ? sh.lineTo(l.p[i], -l.p[i + 1]) : sh.moveTo(l.p[i], -l.p[i + 1]);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), null); m.position.y = l.y; m.receiveShadow = true; l.mesh = m;
  }

  // sea
  const nTex = makeWaterNormals();
  waterMat = new THREE.MeshStandardMaterial({ color: 0x13495a, roughness: 0.12, metalness: 0.05, normalMap: nTex, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.62 });
  nTex.repeat.set(4900, 4900);
  // The sea used to be ONE 800 km square (2 triangles). Across a triangle that big the GPU's interpolated world position
  // (vWw) loses precision, and the error changes every time the camera moves, so the waves and the reflection near you
  // wobbled and jerked as you walked by the water (Dav, 2026-11-22). Now it's a disc of rings that follows the camera:
  // tiny triangles close by (2 m), growing 18% per ring out to 450 km (the waves are in world space, so following is invisible).
  const sea = new THREE.Mesh(seaDisc(), waterMat);
  sea.receiveShadow = true; sea.frustumCulled = false; scene.add(sea); seaMesh = sea;
  const lakeMat = waterMat.clone(); lakeMat.color.set(0x1d5560); lakeMat.side = THREE.DoubleSide;
  glacialMat = waterMat.clone(); glacialMat.color.set(0x177a84); glacialMat.roughness = 0.08; glacialMat.side = THREE.DoubleSide; glacialMat.emissive.set(0x06393b);   // rock flour in glacial meltwater scatters light: Garibaldi + Joffre turquoise
  buildShallows();
  waterShader(waterMat, true); waterShader(lakeMat, false); waterShader(glacialMat, false); depthBias(glacialMat, -0.0004);
  depthBias(waterMat, -0.0004); depthBias(lakeMat, -0.0004);   // water sits a hair BEHIND ground at the same height: the shoreline no longer flickers
  for (const l of lakes) { l.mesh.material = l.glacial ? glacialMat : lakeMat; scene.add(l.mesh); }
}
// three wave sizes in world space (swell, chop, ripples) drifting different ways, fading with distance (no far-off sparkle),
// a touch greener in the shallows-looking near water and darker toward the horizon
export const WATER_T = { value: 0 };
// planar reflections (the sea at y = 0 mirrors the city, the mountains and the lights, like in Dav's reference photos):
// every frame a mirrored camera renders the scene into a lower-resolution target; the water shader looks it up through
// the waves and blends it in by the Fresnel law (little at your feet, a mirror toward the horizon)
const REFL = { rt: null, on: { value: 0 }, mat: { value: new THREE.Matrix4() }, tex: { value: null }, wet: { value: 0 }, cam: new THREE.PerspectiveCamera(), checkT: 0, seen: false };
const LAKE_OFF = { value: 0 };
let seaMesh = null;
function seaDisc() {   // concentric rings: radius 0, 2 m, then ×1.18 per ring to 450 km, 64 segments (≈ 5,800 vertices)
  const rs = [0, 2]; while (rs[rs.length - 1] < 450000) rs.push(rs[rs.length - 1] * 1.18 + 1);
  const S = 64, pos = [], idx = [];
  for (const r of rs) for (let s = 0; s < S; s++) { const a = s / S * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let i = 0; i < rs.length - 1; i++) for (let s = 0; s < S; s++) { const a = i * S + s, b = i * S + (s + 1) % S, c = a + S, d = b + S; idx.push(a, b, c, b, d, c); }   // counter-clockwise seen from above = facing up
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
// keep the sea disc centred under the camera (snapped to 2 m steps: no visible change, the shading is all world-space)
export function followSea(cam) { if (seaMesh) seaMesh.position.set(Math.round(cam.position.x / 2) * 2, 0, Math.round(cam.position.z / 2) * 2); }
// shallows: how close each bit of water is to a beach (8 m grid around every mapped beach near the city), so sunny
// beach water turns turquoise with a sandy bottom (Kits, English Bay, Spanish Banks, Third Beach…) like in the photos
const SHAL = { tex: { value: null }, rect: { value: new THREE.Vector4(0, 0, 1, 1) }, sun: { value: 1 } };
function buildShallows() {
  const beaches = window.MAP.areas.filter(a => a.k === 'beach' && !a.line && Math.abs(a.p[0]) < 40000 && Math.abs(a.p[1]) < 40000);
  if (!beaches.length) return;
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const a of beaches) for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); }
  const C = 8, PAD = 140; x0 -= PAD; z0 -= PAD; x1 += PAD; z1 += PAD;
  const W = Math.ceil((x1 - x0) / C), H = Math.ceil((z1 - z0) / C), dist = new Uint8Array(W * H).fill(255), q = [];
  for (const a of beaches) {   // beach cells = distance 0
    let bx0 = 1e9, bz0 = 1e9, bx1 = -1e9, bz1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { bx0 = Math.min(bx0, a.p[i]); bx1 = Math.max(bx1, a.p[i]); bz0 = Math.min(bz0, a.p[i + 1]); bz1 = Math.max(bz1, a.p[i + 1]); }
    for (let j = Math.floor((bz0 - z0) / C); j <= Math.ceil((bz1 - z0) / C); j++) for (let i = Math.floor((bx0 - x0) / C); i <= Math.ceil((bx1 - x0) / C); i++) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue; const k = j * W + i; if (dist[k] === 0) continue;
      if (inPoly(x0 + (i + 0.5) * C, z0 + (j + 0.5) * C, a.p)) { dist[k] = 0; q.push(k); }
    }
  }
  const MAXD = 15;   // 15 cells = 120 m out from the sand
  for (let h = 0; h < q.length; h++) { const k = q[h], d = dist[k]; if (d >= MAXD) continue; const i = k % W, j = (k / W) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const kk = jj * W + ii; if (dist[kk] > d + 1) { dist[kk] = d + 1; q.push(kk); } } }
  const data = new Uint8Array(W * H); for (let k = 0; k < W * H; k++) data[k] = dist[k] > MAXD ? 0 : Math.round(255 * (1 - dist[k] / MAXD));
  const tex = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.UnsignedByteType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  SHAL.tex.value = tex; SHAL.rect.value.set(x0, z0, W * C, H * C);
}
function waterShader(mat, refl) {
  const on = refl ? REFL.on : LAKE_OFF;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWT = WATER_T; sh.uniforms.uReflOn = on; sh.uniforms.uReflMat = REFL.mat; sh.uniforms.tRefl = REFL.tex; sh.uniforms.uWet = REFL.wet;
    sh.uniforms.tShal = SHAL.tex; sh.uniforms.uShalRect = SHAL.rect; sh.uniforms.uSunny = SHAL.sun;
    sh.vertexShader = 'varying vec3 vWw; varying vec4 vRefl; uniform mat4 uReflMat;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWw = (modelMatrix * vec4(transformed, 1.0)).xyz; vRefl = uReflMat * vec4(vWw, 1.0);');
    sh.fragmentShader = 'varying vec3 vWw; varying vec4 vRefl; uniform float uWT, uReflOn, uWet, uSunny; uniform sampler2D tRefl, tShal; uniform vec4 uShalRect; vec3 gWn = vec3(0.0, 1.0, 0.0); float gShal = 0.0;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', `
        { float wd = distance(cameraPosition, vWw), fine = 1.0 - smoothstep(25.0, 160.0, wd), mid = 1.0 - smoothstep(250.0, 2500.0, wd);
          vec2 n1 = texture2D(normalMap, vWw.xz / 140.0 + vec2(uWT * 0.006, uWT * 0.004)).xy * 2.0 - 1.0;
          vec2 n2 = texture2D(normalMap, vWw.xz / 37.0 * mat2(0.8, -0.6, 0.6, 0.8) + vec2(-uWT * 0.014, uWT * 0.009)).xy * 2.0 - 1.0;
          vec2 n3 = texture2D(normalMap, vWw.xz / 11.0 * mat2(0.34, 0.94, -0.94, 0.34) + vec2(uWT * 0.035, -uWT * 0.022)).xy * 2.0 - 1.0;
          vec2 sl = (n1 * 0.8 + n2 * 0.45 * mid + n3 * 0.22 * fine) * normalScale.x;
          vec3 wn = normalize(vec3(sl.x, 1.0, sl.y));   // the water is flat: build the normal straight in world space
          gWn = wn; normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float wd2 = distance(cameraPosition, vWw); diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.92, 1.12, 1.04), diffuseColor.rgb * 0.85, smoothstep(30.0, 900.0, wd2));
          // beach shallows: turquoise, then a sandy bottom showing through right at the waterline (sunny days only)
          vec2 suv = (vWw.xz - uShalRect.xy) / uShalRect.zw;
          if (suv.x > 0.0 && suv.y > 0.0 && suv.x < 1.0 && suv.y < 1.0) gShal = texture2D(tShal, suv).r;
          float tq = smoothstep(0.0, 0.7, gShal) * (0.35 + 0.65 * uSunny);
          // (these are LINEAR colours: the old values 0.46 / 0.58 were screen colours and lit the shallows milky white in the sun)
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004, 0.075, 0.08), tq * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.085, 0.065), smoothstep(0.8, 1.0, gShal) * 0.5 * (0.4 + 0.6 * uSunny)); }`)
      .replace('#include <opaque_fragment>', `
        if (uReflOn > 0.5 && vRefl.w > 0.0) {
          vec3 V = normalize(cameraPosition - vWw);
          float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, gWn), 0.0, 1.0), 5.0);
          float wd3 = distance(cameraPosition, vWw);
          vec2 ruv = vRefl.xy / vRefl.w + vec2(gWn.x * 0.12, gWn.z) * (0.022 + 0.06 * uWet) * mix(1.0, 0.07, smoothstep(60.0, 1500.0, wd3));   // calm water = a nearly clean mirror, stretched a little up and down like real ripples. (Far away a screen-space nudge spans a lot of world: it used to reach past the reflected horizon into the empty part of the reflection image = a whitish smear near the far shore.)
          vec3 rc = texture2D(tRefl, clamp(ruv, vec2(0.001), vec2(0.999))).rgb * vec3(0.62, 0.8, 0.88);   // sea water reflects darker and teal-tinted (a perfect mirror of the pale horizon sky made the bay milky white; Dav's photos show deep teal-green water)
          float k = clamp(F * 1.0 + 0.035, 0.0, 0.76) * (1.0 - 0.45 * uWet) * (1.0 - 0.45 * gShal * uSunny);   // you see INTO shallow beach water (real Fresnel: the water at your feet shows its own deep colour, not the pale sky)
          outgoingLight = mix(outgoingLight, rc, k);
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => refl ? 'water6r' : 'water6';
}
const _rm = new THREE.Matrix4(), _la = new THREE.Vector3(), _pl = new THREE.Plane(), _cl = new THREE.Vector4(), _q = new THREE.Vector4(), _o = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _ray = new THREE.Vector3(), _bs = new THREE.Vector2();
const reflScale = () => { if (REFL.disabled) return 0; const q = G.settings?.quality || 'high'; return q === 'low' ? 0 : q === 'medium' ? 0.33 : 0.5; };
function seaInView(cam) {   // does any of a 5 × 4 grid of screen rays land on the sea within 25 km?
  if (cam.position.y < 0.2) return false;
  for (const x of [-0.9, -0.45, 0, 0.45, 0.9]) for (const y of [-0.9, -0.5, -0.1, 0.25]) {
    _ray.set(x, y, 0.5).unproject(cam).sub(cam.position).normalize(); if (_ray.y > -1e-4) continue;
    const t = -cam.position.y / _ray.y; if (t > 25000) continue;
    const wx = cam.position.x + _ray.x * t, wz = cam.position.z + _ray.z * t; if (isWater(wx, wz) && waterLevel(wx, wz) === 0) return true;
  }
  return false;
}
export function updateReflection(cam) {
  followSea(cam);
  const sc = reflScale(); if (!seaMesh || !sc) { REFL.on.value = 0; return; }
  cam.updateMatrixWorld();
  REFL.checkT -= G.dt || 0.016; if (REFL.checkT < 0) { REFL.checkT = 0.3; REFL.seen = seaInView(cam); }
  if (!REFL.seen) { REFL.on.value = 0; return; }
  // A mirror image only lines up with the view it was drawn for: reusing last frame's picture while the camera moves made
  // reflections slide sideways off their buildings and jump back (Dav: "jerking all over the place", "off-centre").
  // So it's redrawn every frame the camera moves or turns, and reused only while the camera is perfectly still.
  const me = cam.matrixWorld.elements, lm = REFL.lastM || (REFL.lastM = new Float32Array(16));
  let moved = REFL.force || !REFL.on.value || REFL.lastFov !== cam.fov || REFL.lastAsp !== cam.aspect;
  for (let i = 0; i < 16 && !moved; i++) if (Math.abs(me[i] - lm[i]) > (i >= 12 ? 0.002 : 0.00002)) moved = true;
  REFL.still = (REFL.still || 0) + 1; if (!moved && REFL.still < 30) return;   // still camera: refresh twice a second (moving boats, cars)
  REFL.still = 0; for (let i = 0; i < 16; i++) lm[i] = me[i]; REFL.lastFov = cam.fov; REFL.lastAsp = cam.aspect;
  REFL.force = false;
  renderer.getDrawingBufferSize(_bs); const w = Math.max(64, Math.round(_bs.x * sc)), h = Math.max(64, Math.round(_bs.y * sc));
  if (!REFL.rt) { REFL.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); REFL.tex.value = REFL.rt.texture; }
  else if (REFL.rt.width !== w || REFL.rt.height !== h) REFL.rt.setSize(w, h);
  // the mirror camera: position, view direction and "up" all flipped through the water plane
  const vc = REFL.cam, cp = cam.position;
  _rm.extractRotation(cam.matrixWorld); _la.set(0, 0, -1).applyMatrix4(_rm).add(cp); _la.y = -_la.y;
  vc.position.set(cp.x, -cp.y, cp.z); vc.up.set(0, 1, 0).applyMatrix4(_rm); vc.up.y = -vc.up.y; vc.lookAt(_la);
  vc.fov = cam.fov; vc.aspect = cam.aspect; vc.near = cam.near; vc.far = Math.min(cam.far, 60000); vc.updateProjectionMatrix(); vc.updateMatrixWorld();
  REFL.mat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
  // oblique near plane = the water surface, so nothing below the water ends up in the reflection
  _pl.setFromNormalAndCoplanarPoint(_up, _o.set(0, 0, 0)).applyMatrix4(vc.matrixWorldInverse);
  _cl.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
  const P = vc.projectionMatrix.elements; _q.set((Math.sign(_cl.x) + P[8]) / P[0], (Math.sign(_cl.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
  _cl.multiplyScalar(2 / _cl.dot(_q)); P[2] = _cl.x; P[6] = _cl.y; P[10] = _cl.z + 1; P[14] = _cl.w; vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();
  vc.layers.mask = cam.layers.mask;
  // small things (people, street props, signs, small vehicles) barely show in a rippled reflection but cost ~half the
  // draw calls: they're skipped in this pass (the list is refreshed once a second)
  REFL.listT = (REFL.listT || 0) - (G.dt || 0.016);
  if (REFL.listT < 0 || !REFL.hide) { REFL.listT = 1; REFL.hide = []; scene.traverse(o => {
    if (o.isPoints) { REFL.hide.push(o); return; }   // stars, rain and sparkles read as dust on the water
    if (o === seaMesh || !(o.isMesh || o.isSprite)) return;
    if (o.isSprite) { if (o.scale.x < 10000) REFL.hide.push(o); return; }
    if (o.isMesh && o.geometry?.parameters?.width >= 10000 && o.material?.transparent) { REFL.hide.push(o); return; }   // the weather's 40 km cloud layers (same smear)   // small sprites AND the cumulus/wisp cloud sprites (flat white blobs mirrored = a whitish smear on the water); the moon (huge) stays
    const g = o.geometry; if (!g) return; if (!g.boundingSphere) g.computeBoundingSphere(); const r = g.boundingSphere.radius;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (/^road|curb|^water\d+(\||$)/.test(m?.customProgramCacheKey?.() || '')) { REFL.hide.push(o); return; }   // (lakes too: their shader samples the reflection texture, which can't be read while drawing into it = a WebGL feedback-loop warning every frame)   // flat streets, paths and curbs don't show in a reflection
    if (o.isInstancedMesh) { if (r < 4 && !TREE_MATERIALS.has(m)) REFL.hide.push(o); return; }
    if (r * Math.max(o.scale.x, o.scale.y, o.scale.z) < 5 && !TREE_MATERIALS.has(m)) REFL.hide.push(o);
  }); }
  const hid = []; for (const o of REFL.hide) if (o.visible) { o.visible = false; hid.push(o); }
  const old = renderer.getRenderTarget(), sAuto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; seaMesh.visible = false;
  renderer.setRenderTarget(REFL.rt); renderer.render(scene, vc); renderer.setRenderTarget(old);
  seaMesh.visible = true; renderer.shadowMap.autoUpdate = sAuto; for (const o of hid) o.visible = true;
  REFL.wet.value = Math.min(1, G.wet || 0); REFL.on.value = 1;
}
export const _refl = REFL;   // for tests

// ---------- terrain tiles with two levels of detail ----------
const UNION = { x0: Math.min(DEM_RECT.x0, DEM2_RECT.x0), z0: Math.min(DEM_RECT.z0, DEM2_RECT.z0), x1: Math.max(DEM_RECT.x1, DEM2_RECT.x1), z1: Math.max(DEM_RECT.z1, DEM2_RECT.z1) };
export const WORLD = UNION;
const CK = 3000, chunks = [], CHUNK_SHOW = 16000;
// The North Shore mountain front (Cypress, the Lions, Grouse, Seymour) is the city's backdrop: its 200 m tiles always draw,
// whatever the distance. Past 16 km the 800 m far mesh used to draw it, so from the city the Lions' detail patches poked out
// of big flat slabs with cliff-edged cut-outs (2026-12-12, LIONS photo pass). Chunk CENTRES inside this rect (same test in the far shader).
const KEEP = { x0: -12000, z0: -27000, x1: 14000, z1: -6000 };
const keepChunk = (cx, cz) => cx > KEEP.x0 && cx < KEEP.x1 && cz > KEEP.z0 && cz < KEEP.z1;
const chunkStepAt = (cx, cz) => inRect(DEM_RECT, cx, cz) || inRect(GARI_RECT, cx, cz, -1500) ? 20 : 50;   // Garibaldi has its own 20 m grid   // nearby terrain tiles (beyond: the far mesh)
const terrainMat = addSnowShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.4 }), 'mountain');
// iconic peaks drawn at full detail from everywhere (the far terrain is only a 200 m grid, which shaves sharp
// summits off): The Lions. The patch replaces the normal terrain inside its rectangle.
const DETAIL = [[49.4440, 49.4720, -123.2080, -123.1620, 15, 0.4], [49.4535, 49.4605, -123.1905, -123.1770, 6, 0.9]].map(([s, n, w, e, step, lift]) => { const [x0, z1] = toXZ(s, w), [x1, z0] = toXZ(n, e); return { x0, z0, x1, z1, step, lift }; });
DETAIL.push({ x0: 5280, x1: 6080, z0: -77020, z1: -76240, step: 5, lift: 0.3 });   // the Black Tusk (sculpted in tuskSpire): sharp from everywhere
const inDetail = (x, z, m) => DETAIL.some(d => x > d.x0 + m && x < d.x1 - m && z > d.z0 + m && z < d.z1 - m);
function buildDetailPatches() {
  DETAIL.forEach((d, i) => {
    const inner = DETAIL.slice(i + 1);   // a finer patch inside this one: sink this one there
    gridMesh(d.x0, d.z0, d.x1, d.z1, d.step, (x, z) => heightAt(x, z) + d.lift - (inner.some(q => x > q.x0 + 12 && x < q.x1 - 12 && z > q.z0 + 12 && z < q.z1 - 12) ? 30 : 0), mountainColor, null, terrainMat);
  });
}
function chunkHeight(cx0, cz0, x, z) {
  // vertices outside the tile become a skirt that hangs down (hides gaps between tiles)
  const X = clamp(x, cx0, cx0 + CK), Z = clamp(z, cz0, cz0 + CK);
  let h = heightAt(X, Z);
  if (inRect(CITY, X, Z, 60)) h -= 40;           // the detailed city ground covers this
  if (inDetail(X, Z, 210)) h -= 60;              // a full-detail patch covers this
  return (X !== x || Z !== z) ? h - 60 : h;
}
function buildChunkMesh(c, step) {
  const m = gridMesh(c.x0 - step, c.z0 - step, c.x0 + CK + step, c.z0 + CK + step, step, (x, z) => chunkHeight(c.x0, c.z0, x, z), mountainColor, null, terrainMat);
  scene.remove(m); return m;
}
function initChunks() {
  for (let x0 = UNION.x0; x0 < UNION.x1; x0 += CK) for (let z0 = UNION.z0; z0 < UNION.z1; z0 += CK) {
    const c = { x0, z0, cx: x0 + CK / 2, cz: z0 + CK / 2, fine: null };
    if (inRect(CITY, x0, z0, -1) && inRect(CITY, x0 + CK, z0 + CK, -1)) continue;
    // skip open ocean tiles
    let land = false; for (let i = 0; i <= 4 && !land; i++) for (let j = 0; j <= 4; j++) if (heightAt(x0 + i * CK / 4, z0 + j * CK / 4) > -3) { land = true; break; }
    if (!land) continue;
    c.step = chunkStepAt(c.cx, c.cz);
    c.coarse = buildChunkMesh(c, 200); scene.add(c.coarse);
    chunks.push(c);
  }
}
let chunkBudget = 0;
export function updateChunks(px, pz) {
  chunkBudget = 1;
  for (const c of chunks) {
    const d = Math.max(Math.abs(c.cx - px), Math.abs(c.cz - pz));
    if (d < 4600) {
      if (!c.fine && chunkBudget > 0) { chunkBudget--; c.fine = buildChunkMesh(c, c.step); scene.add(c.fine); }
      if (c.fine) { c.fine.visible = true; c.coarse.visible = false; }
    } else {
      c.coarse.visible = d < CHUNK_SHOW || keepChunk(c.cx, c.cz);   // further out, the one big far-landscape mesh shows this ground
      if (c.fine) { if (d > 9000) { scene.remove(c.fine); c.fine.geometry.dispose(); c.fine = null; } else c.fine.visible = false; }
    }
  }
  updateForestCells(px, pz);
  updateVictoria(px, pz);
  updateJoffre(px, pz);
  updateFarTiles(px, pz);
  for (const l of lakes) if (l.mesh) { const dx = Math.max(l.x0 - px, 0, px - l.x1), dz = Math.max(l.z0 - pz, 0, pz - l.z1); l.mesh.visible = dx + dz < 14000; }
}

// ---------- the far world: Vancouver Island, Gulf Islands, Fraser Valley, Mt Baker, the Olympics ----------
// One big 800 m mesh you can see from everywhere, plus 100 m tiles that appear around you when you go out there.
// The big mesh has a hole cut around you (shader discard) so the detailed tiles show through.
const JOF_U = { value: new THREE.Vector4(0, 0, 0, 0) };
export const FAR_HOLE = { value: new THREE.Vector3(0, 0, 0) };   // x, z = centre, y = radius (0 = no hole)
const farMat = addSnowShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.3 }), 'mountain');
{ const prev = farMat.onBeforeCompile; farMat.onBeforeCompile = sh => { prev(sh); sh.uniforms.uHole = FAR_HOLE; sh.uniforms.uJof = JOF_U; sh.uniforms.uUnion = { value: new THREE.Vector4(UNION.x0, UNION.z0, UNION.x0 + Math.ceil((UNION.x1 - UNION.x0) / CK) * CK, UNION.z0 + Math.ceil((UNION.z1 - UNION.z0) / CK) * CK) }; sh.uniforms.uCity = { value: new THREE.Vector4(CITY.x0, CITY.z0, CITY.x1, CITY.z1) }; sh.uniforms.uKeep = { value: new THREE.Vector4(KEEP.x0, KEEP.z0, KEEP.x1, KEEP.z1) };
  sh.fragmentShader = 'uniform vec3 uHole; uniform vec4 uUnion; uniform vec4 uCity; uniform vec4 uJof; uniform vec4 uKeep;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (uHole.y > 0.0 && distance(vSW.xz, uHole.xz) < uHole.y) discard;
  // nearby, the detailed terrain tiles (and the city ground) are drawn instead of this far mesh
  if (vSW.x > uCity.x && vSW.x < uCity.z && vSW.z > uCity.y && vSW.z < uCity.w) discard;
  if (uJof.z > uJof.x && vSW.x > uJof.x && vSW.x < uJof.z && vSW.z > uJof.y && vSW.z < uJof.w) discard;   // Joffre's own 20 m ground
  // exactly where a nearby terrain tile is shown (same 3 km grid + same distance rule as updateChunks), so the two never overlap
  if (vSW.x > uUnion.x && vSW.x < uUnion.z && vSW.z > uUnion.y && vSW.z < uUnion.w) { vec2 cc = uUnion.xy + (floor((vSW.xz - uUnion.xy) / ${CK}.0) + 0.5) * ${CK}.0; vec2 dd = abs(cc - uHole.xz); if (max(dd.x, dd.y) < ${CHUNK_SHOW}.0) discard; if (cc.x > uKeep.x && cc.x < uKeep.z && cc.y > uKeep.y && cc.y < uKeep.w) discard; }`); }; }
export let farMesh = null;
function buildFar() {
  if (!D3) return;
  const R = DEM3_RECT, step = 800;
  farMesh = gridMesh(R.x0 + 300, R.z0 + 300, R.x1 - 300, R.z1 - 300, step, (x, z) => heightAt(x, z) - (inRect(DEM4_RECT, x, z, 300) ? 25 : 0), mountainColor, null, farMat);
  farMesh.receiveShadow = false; farMesh.frustumCulled = false;
}
const FCK = 6000, farTiles = new Map();
function farTileHeight(x0, z0, x, z) {
  const X = clamp(x, x0, x0 + FCK), Z = clamp(z, z0, z0 + FCK);
  let h = heightAt(X, Z); if (inRect(UNION, X, Z, 150) || (vicGround && inRect(DEM4_RECT, X, Z, 120)) || (joffreGround && inRect(JOFFRE_RECT, X, Z, 120))) h -= 60;
  return (X !== x || Z !== z) ? h - 40 : h;
}
function updateFarTiles(px, pz) {
  if (!D3) return;
  const i0 = Math.floor(px / FCK), j0 = Math.floor(pz / FCK); let budget = 1, ready = true;
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
    const k = i + ',' + j; if (farTiles.has(k)) continue;
    if (budget-- <= 0) { ready = false; continue; }
    const x0 = i * FCK, z0 = j * FCK;
    if ((inRect(UNION, x0, z0, -1) && inRect(UNION, x0 + FCK, z0 + FCK, -1)) || !inRect(DEM3_RECT, x0 + FCK / 2, z0 + FCK / 2)) { farTiles.set(k, null); continue; }
    let land = false; for (let a = 0; a <= 6 && !land; a++) for (let b = 0; b <= 6; b++) if (heightAt(x0 + a * FCK / 6, z0 + b * FCK / 6) > -3) { land = true; break; }
    farTiles.set(k, land ? gridMesh(x0 - 100, z0 - 100, x0 + FCK + 100, z0 + FCK + 100, 100, (x, z) => farTileHeight(x0, z0, x, z), mountainColor, null, terrainMat) : null);
  }
  for (const [k, m] of farTiles) { const [i, j] = k.split(',').map(Number); if (Math.abs(i - i0) > 2 || Math.abs(j - j0) > 2) { if (m) { scene.remove(m); m.geometry.dispose(); } farTiles.delete(k); } }
  FAR_HOLE.value.set(px, ready ? 5800 : 0, pz);
}

// ---------- Victoria: a detailed 20 m ground with a painted texture (built when you get close) ----------
let vicGround = null;
function paintRegion(R, TW) {
  const TH = Math.round(TW * (R.z1 - R.z0) / (R.x1 - R.x0)), c = document.createElement('canvas'); c.width = TW; c.height = TH; const g = c.getContext('2d');
  const img = g.createImageData(TW, TH), d = img.data, sx = (R.x1 - R.x0) / TW, dens = densityGrid(R), lc = [0, 0, 0];
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    const x = R.x0 + i * sx, z = R.z0 + j * sx, h = demH(x, z), k = (j * TW + i) * 4, n = hash2(i, j) * 0.5 + vnoise(x * 0.02, z * 0.02) * 0.5;
    if (h < 0.8) { d[k] = 70 + n * 20; d[k + 1] = 80 + n * 20; d[k + 2] = 65 + n * 15; }
    else { landColor(x, z, n, dens(x, z), lc); d[k] = lc[0]; d[k + 1] = lc[1]; d[k + 2] = lc[2]; }
    d[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const s = TW / (R.x1 - R.x0), P = (x, z) => [(x - R.x0) * s, (z - R.z0) * s];
  for (const k of ['grass', 'cemetery', 'golf', 'park', 'garden', 'wood', 'beach', 'rock', 'pitch', 'playground', 'pier']) for (const a of window.MAP.areas) {
    if (a.k !== k || a.p[0] < R.x0 - 2000 || a.p[0] > R.x1 + 2000 || a.p[1] < R.z0 - 2000 || a.p[1] > R.z1 + 2000) continue;
    g.beginPath(); for (let i = 0; i < a.p.length; i += 2) { const [X, Z] = P(a.p[i], a.p[i + 1]); i ? g.lineTo(X, Z) : g.moveTo(X, Z); }
    if (a.line) { g.lineWidth = 6 * s; g.strokeStyle = AREA_COL.pier; g.stroke(); continue; }
    g.closePath(); g.fillStyle = AREA_COL[k] || AREA_COL.park; g.fill();
  }
  treeShade(g, R, s);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
}
function updateVictoria(px, pz) {
  if (!D4 || vicGround) return;
  const R = DEM4_RECT, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  if (Math.hypot(px - cx, pz - cz) > 16000) return;
  const tex = paintRegion(R, 2048);
  vicGround = gridMesh(R.x0, R.z0, R.x1, R.z1, 20, (x, z) => { const e = 30; const edge = Math.min(x - R.x0, R.x1 - x, z - R.z0, R.z1 - z); return heightAt(x, z) - (edge < e ? 40 * (1 - edge / e) : 0); }, null, R, addSnowShader(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, envMapIntensity: 0.35 }), 'city'));
  for (const m of farTiles.values()) if (m) { scene.remove(m); m.geometry.dispose(); } farTiles.clear();   // rebuild them sunk under the new ground
}
// ---------- Joffre Lakes: outside the Sea-to-Sky grid, so it gets its own 20 m mountain ground when you're within 30 km ----------
let joffreGround = null;
function updateJoffre(px, pz) {
  if (joffreGround) return;
  const R = JOFFRE_RECT; if (Math.hypot(px - (R.x0 + R.x1) / 2, pz - (R.z0 + R.z1) / 2) > 30000) return;
  joffreGround = gridMesh(R.x0, R.z0, R.x1, R.z1, DJ.step, (x, z) => { const e = 40, edge = Math.min(x - R.x0, R.x1 - x, z - R.z0, R.z1 - z); return heightAt(x, z) - (edge < e ? 40 * (1 - edge / e) : 0); }, mountainColor, null, terrainMat);
  JOF_U.value.set(R.x0 + 60, R.z0 + 60, R.x1 - 60, R.z1 - 60);
  for (const m of farTiles.values()) if (m) { scene.remove(m); m.geometry.dispose(); } farTiles.clear();   // rebuild them sunk under it
}
export function prebuildChunksNear(px, pz) {
  updateVictoria(px, pz); updateJoffre(px, pz); for (const c of chunks) if (Math.max(Math.abs(c.cx - px), Math.abs(c.cz - pz)) < 4600 && !c.fine) { c.fine = buildChunkMesh(c, c.step); scene.add(c.fine); } }

// ---------- forests that grow in around you (whole region outside the city) ----------
let roadFilter = () => true;
export function setForestFilter(fn) { roadFilter = fn; }
// spots plants and bushes must keep clear of (golf greens, tees and fairways…): modules push (x, z) => true-if-blocked
export const clearZones = []; export const isClearZone = (x, z) => { for (const f of clearZones) if (f(x, z)) return true; return false; };
let pisteFilter = () => true;   // ski runs are cleared of trees (pistes.js)
export function setPisteFilter(fn) { pisteFilter = fn; for (const m of forestCells.values()) dropCell(m); forestCells.clear(); }
const forestCells = new Map(), FC = 1000;
const forestMat = new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.25 });
// realistic trees (trees.js): one textured foliage material for every tree, and the "near ring" that swaps the trees
// within ~190 m of you to the detailed version (branches, needle sprays, leaf clusters, bark)
export const FOLIAGE = makeFoliageMat(HAZE, WATER_T, { glsl: AERIAL_GLSL, apply: aerialShader });
export const treeRing = new NearRing(scene, FOLIAGE, 160);
function dropCell(m) { if (!m) return; scene.remove(m); m.traverse(o => { if (o.isInstancedMesh) { treeRing.remove(o); o.dispose(); } }); }
// a West Coast conifer (Douglas fir / cedar / hemlock): three stacked cone layers on a trunk (y 0..1, x/z -1..1)
function firGeo() {
  const parts = [[0.12, 0.30, 0, 0.42, 0.45], [0.22, 1.0, 0.3, 0.5, 0.75], [0.16, 0.78, 0.52, 0.36, 0.58], [0.1, 0.5, 0.72, 0.28, 0.4]];   // [rTop, rBottom, y0, height, ...]
  const pos = [];
  const add = (g, y) => { g = g.toNonIndexed(); g.translate(0, y, 0); pos.push(...g.attributes.position.array); };
  add(new THREE.CylinderGeometry(0.06, 0.09, 0.32, 5), 0.16);   // trunk
  for (const [rt, rb, y0, hh] of parts.slice(1)) add(new THREE.CylinderGeometry(rt * 0.2, rb, hh, 7), y0 + hh / 2);
  add(new THREE.ConeGeometry(0.18, 0.2, 6), 0.95);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // soft shading: normals point out from the trunk and a little up (a fir reads as one soft cone of needles, not flat panels)
  const nor = []; for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2], l = Math.hypot(x, z) || 1; const nx = x / l, nz = z / l, ny = 0.55; const m = Math.hypot(nx, ny, nz); nor.push(nx / m, ny / m, nz / m); }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
// BC coastal species (unit height, radius ~1): every tier is an open, drooping cone (no caps → cheap), soft needle normals.
// Douglas fir: tall, bare lower trunk, ragged layered crown. Western red cedar: fuller, drooping, buttressed. Hemlock: narrow
// with a nodding top. Subalpine fir: a thin spire (near the tree line).
function conifer(tiers, trunkTop, opts = {}) {
  const pos = [], push = g => { g = g.toNonIndexed(); pos.push(...g.attributes.position.array); };
  push(new THREE.CylinderGeometry(0.035, opts.butt || 0.07, trunkTop, 6, 1, true).translate(0, trunkTop / 2, 0));
  let seed = opts.seed || 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [y0, hh, r] of tiers) {
    const g = new THREE.ConeGeometry(r, hh, 7, 1, true); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const yy = p.getY(i); if (yy < 0) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 0.82 + 0.3 * Math.abs(Math.sin(a * 3 + rnd() * 6)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); p.setY(i, yy - (opts.droop || 0.15) * hh * k); } }
    g.translate(0, y0 + hh / 2, 0); g.rotateY(rnd() * 6.28); push(g);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nor = []; for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2], l = Math.hypot(x, z); const r = l < 0.08 ? [0, 1, 0] : [x / l, 0.3, z / l]; const m = Math.hypot(...r); nor.push(r[0] / m, r[1] / m, r[2] / m); }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const tiersOf = (n, start, top, rBase, rTop, overlap = 1.5) => { const out = [], step = (top - start) / n; for (let i = 0; i < n; i++) { const t = i / (n - 1 || 1); out.push([start + i * step, step * overlap, rBase + (rTop - rBase) * t]); } return out; };
const FOREST_GEOS = {
  douglas: conifer(tiersOf(6, 0.34, 0.9, 0.5, 0.16, 1.7), 0.5, { droop: 0.18, seed: 3 }),
  cedar: conifer(tiersOf(6, 0.14, 0.88, 0.62, 0.2, 1.8), 0.25, { droop: 0.32, butt: 0.11, seed: 9 }),
  hemlock: conifer(tiersOf(7, 0.2, 0.92, 0.42, 0.1, 1.6), 0.3, { droop: 0.25, seed: 13 }),
  subalpine: conifer(tiersOf(6, 0.06, 0.95, 0.22, 0.06, 1.5), 0.15, { droop: 0.08, seed: 21 }),
};
const forestGeo = FOREST_GEOS.douglas;
const broadGeo = (() => { const pos = []; const add = (g, x, y, z, s) => { g = g.toNonIndexed(); g.scale(s, s * 0.85, s); g.translate(x, y, z); pos.push(...g.attributes.position.array); };
  add(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 5), 0, 0.25, 0, 1); add(new THREE.IcosahedronGeometry(0.42, 0), 0, 0.7, 0, 1); add(new THREE.IcosahedronGeometry(0.3, 0), 0.32, 0.55, 0.1, 1); add(new THREE.IcosahedronGeometry(0.3, 0), -0.3, 0.6, -0.12, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; })();
const FOREST_MAX = 2600;
export const forestHoles = [];   // {x, z, r2}: cleared ground (snowfun.js tube parks)
// species colours (HSL): Douglas fir deep green, cedar a touch yellower, hemlock dark, subalpine fir blue-green
const SPECIES = { douglas: [0.31, 0.4, 0.07], cedar: [0.25, 0.45, 0.085], hemlock: [0.33, 0.38, 0.062], subalpine: [0.4, 0.28, 0.075] };
function buildForestCell(ci, cj) {
  let seed = (ci * 73856093) ^ (cj * 19349663); const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) % 100000) / 100000; };
  const L = { douglas: [], cedar: [], hemlock: [], subalpine: [], broad: [], spruce: [], maple: [], vine: [] }; let total = 0;
  for (let n = 0; n < 6500 && total < FOREST_MAX; n++) {
    const x = ci * FC + rnd() * FC, z = cj * FC + rnd() * FC;
    if (maskAt(x, z) !== -1) continue;
    if (forestHoles.some(o => (x - o.x) ** 2 + (z - o.z) ** 2 < o.r2)) continue;   // tube parks etc.
    const h = heightAt(x, z), snow = isSnow(x, z, h);
    const TL = treeLine(x, z), alpS = alpineSurf(x, z);
    if (alpS || (TL > 1300 && h > TL - 300 && vnoise(x * 0.018 + 3, z * 0.018) < 0.42 + (h - TL + 300) / 700)) continue;   // parks: no trees on ice/scree/lakes; subalpine meadows = clumps of fir with open flowery gaps
    if (h < 2 || h > TL + 80 || (snow && h > 1500 && rnd() < 0.9) || h < waterLevel(x, z) + 0.5) continue;
    if (isRichmond(x, z)) continue;
    if (isNorthShoreTown(x, z, h) && rnd() < 0.55) continue;
    if (townDensity(x, z) > 0.01) continue;   // mapped streets and houses: no wild forest (street + park trees come from the map)
    if (vnoise(x * 0.003, z * 0.003) < 0.2) continue;   // natural clearings, avalanche paths, old burns
    const slope = Math.abs(heightAt(x + 6, z) - heightAt(x - 6, z)) + Math.abs(heightAt(x, z + 6) - heightAt(x, z - 6));
    if (slope > 14 && rnd() < 0.85) continue;            // cliffs and bare rock
    if (h > TL - 350 && rnd() < (h - TL + 350) / 420) continue;  // thinning towards the tree line
    if (!roadFilter(x, z) || !pisteFilter(x, z)) continue;
    const wet = vnoise(x * 0.01 + 9, z * 0.01 - 4), r = rnd(); let kind, H;
    if (h > 1150) { kind = r < 0.7 ? 'subalpine' : 'hemlock'; H = 7 + rnd() * 12 * (1 - clamp((h - 1150) / 600, 0, 0.7)); }
    else if (h < 380 && vnoise(x * 0.008 + 50, z * 0.008) > 0.64) { kind = r < 0.55 ? 'broad' : 'maple'; H = kind === 'maple' ? 16 + rnd() * 14 : 11 + rnd() * 9; }   // red alder / bigleaf maple patches down low
    else if (h < 900 && r > 0.93) { kind = 'vine'; H = 4 + rnd() * 4; }   // vine maple in the understory (blazing red in the fall)
    else if (h < 120 && wet > 0.55 && r < 0.4) { kind = 'spruce'; H = 30 + rnd() * 30; }   // Sitka spruce: wet flats near the coast and rivers
    else { kind = r < 0.42 ? 'douglas' : r < 0.42 + 0.35 * (0.5 + wet) ? 'cedar' : 'hemlock'; const tall = h < 600 ? 1 : 1 - (h - 600) / 1100; H = (24 + rnd() * 30) * Math.max(0.45, tall); }
    const rad = kind === 'broad' ? H * 0.4 : kind === 'maple' ? H * 0.5 : kind === 'vine' ? H * 0.75 : H * ({ douglas: 0.17, cedar: 0.2, hemlock: 0.15, subalpine: 0.12, spruce: 0.19 }[kind]);
    L[kind].push({ x, y: h - 0.4, z, s: rad, h: H }); total++;
  }
  if (!total) return null;
  const grp = new THREE.Group(), o = new THREE.Object3D(), col = new THREE.Color();
  // several species share one tree shape (Sitka spruce = fir shape, bigleaf maple = broad maple, vine maple = leafy): one mesh per shape
  const KEY = { broad: 'alder', spruce: 'douglas', maple: 'broadmaple', vine: 'leafy' }, byKey = {};
  for (const kind of Object.keys(L)) for (const t of L[kind]) { t.kind = kind; (byKey[KEY[kind] || kind] ||= []).push(t); }
  for (const key of Object.keys(byKey)) {
    const items = byKey[key]; for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }   // keep the LOD "first N" an even sample
    const m = new THREE.InstancedMesh(SPECIES_GEO[key].far, FOLIAGE, items.length), pos = new Float32Array(items.length * 2), hts = new Float32Array(items.length);
    m.userData.pos = pos; m.userData.hts = hts; treeRing.add(m, key, (ci + 0.5) * FC, (cj + 0.5) * FC, FC / 2);
    items.forEach((t, i) => { const kind = t.kind; pos[2 * i] = t.x; pos[2 * i + 1] = t.z; hts[i] = t.h;
      o.position.set(t.x, t.y, t.z); o.rotation.set((rnd() - 0.5) * 0.06, rnd() * 6.28, (rnd() - 0.5) * 0.06); o.scale.set(t.s, t.h, t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      const se = G.season;
      if (kind === 'broad' || kind === 'maple' || kind === 'vine') {
        if (se === 'fall') { if (kind === 'vine') col.setHSL(0.0 + rnd() * 0.04, 0.8, 0.36 + rnd() * 0.08); else if (kind === 'maple') col.setHSL(0.11 + rnd() * 0.04, 0.8, 0.42 + rnd() * 0.08); else col.setHSL(0.15 + rnd() * 0.06, 0.35, 0.26 + rnd() * 0.06); }   // vine maple red, bigleaf maple gold, alder dull yellow-green
        else if (se === 'winter') col.setHSL(0.07, 0.12, 0.24);
        else if (se === 'spring') col.setHSL(0.24 + rnd() * 0.04, 0.6, 0.3 + rnd() * 0.08);   // fresh lime-green new leaves
        else col.setHSL(0.24 + rnd() * 0.05, 0.45, 0.18 + rnd() * 0.06);
      }
      else if (kind === 'spruce') { col.setHSL(0.42 + (rnd() - 0.5) * 0.03, 0.25, 0.085 * (0.8 + rnd() * 0.4)); if (se === 'winter') col.lerp(SNOWC, 0.3); }   // blue-green Sitka spruce
      else { const [hh, ss, ll] = SPECIES[kind]; col.setHSL(hh + (rnd() - 0.5) * 0.03, ss + (rnd() - 0.5) * 0.08, ll * (0.8 + rnd() * 0.45)); if (se === 'winter' || t.y > snowLine()) col.lerp(SNOWC, 0.35); }
      m.setColorAt(i, col);
    });
    m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); m.userData.full = items.length; grp.add(m);
  }
  scene.add(grp); return grp;
}
// ---------- the forest floor right around you: sword ferns, salal, mossy fallen logs, old-growth stumps ----------
const UG = { r: 105, x: 1e9, z: 1e9, meshes: null };
function ugMeshes() {
  const mk = (geo, mat, n, sh = true) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.castShadow = sh; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
  // textured with the tree atlas (trees.js): arching fern fronds, leafy salal, bark-covered logs and cedar stumps
  return {
    fern: mk(fernGeo(), FOLIAGE, 4000, false),
    salal: mk(shrubGeo(), FOLIAGE, 1600),
    log: mk(logGeo(), FOLIAGE, 160),
    stump: mk(stumpGeo(), FOLIAGE, 120),
  };
}
// mapped woodland inside the city (Stanley Park, Pacific Spirit, Central Park…): a 250 m grid of 'wood' polygons
let woodGrid = null;
function inWood(x, z) {
  if (!woodGrid) { woodGrid = new Map(); for (const a of window.MAP.areas) { if (a.k !== 'wood' || a.line) continue; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); } for (let i = Math.floor(x0 / 250); i <= Math.floor(x1 / 250); i++) for (let j = Math.floor(z0 / 250); j <= Math.floor(z1 / 250); j++) { const k = i * 100003 + j; if (!woodGrid.has(k)) woodGrid.set(k, []); woodGrid.get(k).push(a.p); } } }
  const l = woodGrid.get(Math.floor(x / 250) * 100003 + Math.floor(z / 250)); if (!l) return false;
  for (const p of l) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (((p[i + 1] > z) !== (p[j + 1] > z)) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; if (c) return true; }
  return false;
}
// tree trunks near a point (wild forest cells + city/park trees): [{x, z, y, h}] — bear cubs climb them, owls perch in them
export function treesNear(x, z, r) {
  const out = [], r2 = r * r;
  for (let i = Math.floor((x - r) / FC); i <= Math.floor((x + r) / FC); i++) for (let j = Math.floor((z - r) / FC); j <= Math.floor((z + r) / FC); j++) {
    const cell = forestCells.get(i + ',' + j); if (!cell) continue;
    for (const m of cell.children) { const p = m.userData.pos, hs = m.userData.hts; if (!p || !hs) continue; for (let k = 0; k < hs.length; k++) { const dx = p[2 * k] - x, dz = p[2 * k + 1] - z; if (dx * dx + dz * dz < r2) out.push({ x: p[2 * k], z: p[2 * k + 1], y: heightAt(p[2 * k], p[2 * k + 1]) - 0.4, h: hs[k] }); } }
  }
  for (const c of treeChunks) { if (Math.abs(c.userData.cx - x) > 300 + r || Math.abs(c.userData.cz - z) > 300 + r) continue; for (const m of c.children) { const it = m.userData.items; if (!it || !m.userData.crown) continue; for (const t of it) if ((t.x - x) ** 2 + (t.z - z) ** 2 < r2) out.push({ x: t.x, z: t.z, y: t.y, h: t.h }); } }
  return out;
}
export const wildForest = (x, z, h) => pisteFilter(x, z) && ((inWood(x, z) && h > 1 && !isSnow(x, z, h) && roadFilter(x, z)) || maskAt(x, z) === -1 && h > 3 && h < treeLine(x, z) && !alpineSurf(x, z) && townDensity(x, z) <= 0.01 && !isRichmond(x, z) && !isNorthShoreTown(x, z, h) && !isSnow(x, z, h) && vnoise(x * 0.003, z * 0.003) >= 0.2 && roadFilter(x, z));
function updateUndergrowth(px, pz) {
  if (Math.hypot(px - UG.x, pz - UG.z) < 35) return;
  UG.x = px; UG.z = pz; if (!UG.meshes) UG.meshes = ugMeshes();
  const M = UG.meshes, n = { fern: 0, salal: 0, log: 0, stump: 0 }, o = new THREE.Object3D(), col = new THREE.Color();
  if (wildForest(px, pz, heightAt(px, pz)) || wildForest(px + 60, pz, heightAt(px + 60, pz)) || wildForest(px - 60, pz + 40, heightAt(px - 60, pz + 40))) {
    const S = 2.3, R = UG.r;
    for (let gx = Math.floor((px - R) / S); gx <= Math.ceil((px + R) / S); gx++) for (let gz = Math.floor((pz - R) / S); gz <= Math.ceil((pz + R) / S); gz++) {
      const r1 = hash2(gx, gz), x = (gx + hash2(gz, gx) ) * S, z = (gz + hash2(gx * 3, gz * 7)) * S; if ((x - px) ** 2 + (z - pz) ** 2 > R * R) continue;
      const h = groundY(x, z); if (!wildForest(x, z, h)) continue;
      const sl = Math.abs(heightAt(x + 3, z) - heightAt(x - 3, z)) + Math.abs(heightAt(x, z + 3) - heightAt(x, z - 3)); if (sl > 7) continue;
      const yaw = hash2(gz * 5, gx) * 6.28;
      if (r1 < 0.36 && n.fern < 4000) { const s = 0.7 + hash2(gx + 1, gz) * 0.8; o.position.set(x, h - 0.05, z); o.rotation.set(0, yaw, 0); o.scale.set(s, s, s); o.updateMatrix(); M.fern.setMatrixAt(n.fern, o.matrix); M.fern.setColorAt(n.fern, col.setHSL(0.27 + hash2(gx, gz + 2) * 0.05, 0.5, 0.2 + hash2(gz, gx + 2) * 0.1)); n.fern++; }
      else if (r1 < 0.5 && n.salal < 1600) { const s = 0.8 + hash2(gx + 3, gz) * 1.0; o.position.set(x, h - 0.1, z); o.rotation.set(0, yaw, 0); o.scale.set(s * 1.1, s * 0.75, s * 1.1); o.updateMatrix(); M.salal.setColorAt(n.salal, col.setHSL(0.24 + hash2(gx, gz + 7) * 0.06, 0.45, 0.16 + hash2(gz + 7, gx) * 0.06)); M.salal.setMatrixAt(n.salal++, o.matrix); }
      else if (r1 > 0.993 && n.log < 160) { const L = 6 + hash2(gx, gz + 9) * 12, rr = 0.35 + hash2(gz + 9, gx) * 0.45; o.position.set(x, h + rr * 0.6, z); o.rotation.set(0, yaw, (hash2(gx + 5, gz) - 0.5) * 0.12); o.scale.set(L, rr, rr); o.updateMatrix(); M.log.setMatrixAt(n.log++, o.matrix); }
      else if (r1 > 0.986 && r1 <= 0.993 && n.stump < 120) { const s = 0.9 + hash2(gx, gz + 4) * 0.8, hh = 1.6 + hash2(gz + 4, gx) * 2.4; o.position.set(x, h - 0.2, z); o.rotation.set(0, yaw, 0); o.scale.set(s, hh, s); o.updateMatrix(); M.stump.setMatrixAt(n.stump++, o.matrix); }
    }
  }
  for (const k of Object.keys(n)) { M[k].count = n[k]; M[k].instanceMatrix.needsUpdate = true; if (M[k].instanceColor) M[k].instanceColor.needsUpdate = true; }
}
function updateForestCells(px, pz) {
  updateUndergrowth(px, pz);
  { const tgt = wildForest(px, pz, heightAt(px, pz)) ? 1 : 0; G.gloom = (G.gloom || 0) + (tgt - (G.gloom || 0)) * Math.min(1, (G.dt || 0.016) * 1.2); }
  let budget = 2;
  const ci0 = Math.floor(px / FC), cj0 = Math.floor(pz / FC), R = 3;
  for (let i = ci0 - R; i <= ci0 + R; i++) for (let j = cj0 - R; j <= cj0 + R; j++) {
    const k = i + ',' + j; if (forestCells.has(k) || budget <= 0) continue;
    budget--; forestCells.set(k, buildForestCell(i, j));
  }
  for (const [k, m] of forestCells) {
    const [i, j] = k.split(',').map(Number), d = Math.max(Math.abs(i - ci0), Math.abs(j - cj0));
    if (d > R + 2) { dropCell(m); forestCells.delete(k); continue; }
    // full density close by, thinner further out (the trees are in random order, so the first N are an even sample)
    if (m) { const f = d <= 1 ? 1 : d === 2 ? 0.32 : 0.13; for (const c of m.children) { c.count = Math.max(1, Math.floor(c.userData.full * f)); c.castShadow = d <= 1; const g = SPECIES_GEO[c.userData.ringKey][d <= 1 ? 'far' : 'tiny']; if (c.geometry !== g) c.geometry = g; } m.visible = d <= R; }
  }
  { const cap = G.treeNear ?? 420; if (cap !== treeRing.cap) { treeRing.cap = cap; treeRing.dirty = true; } }
  treeRing.update(px, pz);
}

function makeWaterNormals() {
  const N = 256;
  return canvasTex(N, N, (ctx) => {
    const img = ctx.createImageData(N, N), H = new Float32Array(N * N);
    const pn = (x, y, p) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const h = (a, b) => hash2(((a % p) + p) % p, ((b % p) + p) % p + 977); const A = h(i, j), B = h(i + 1, j), C = h(i, j + 1), E = h(i + 1, j + 1); return A + (B - A) * u + (C - A) * v + (A - B - C + E) * u * v; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = pn(x / N * 8, y / N * 8, 8) + 0.5 * pn(x / N * 16, y / N * 16, 16) + 0.25 * pn(x / N * 32, y / N * 32, 32);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = H[y * N + (x + 1) % N] - H[y * N + (x - 1 + N) % N], dy = H[((y + 1) % N) * N + x] - H[((y - 1 + N) % N) * N + x];
      const nx = -dx * 5, ny = -dy * 5, l = Math.hypot(nx, ny, 1), i4 = (y * N + x) * 4;
      img.data[i4] = (nx / l * 0.5 + 0.5) * 255; img.data[i4 + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i4 + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
}
// Haze colours are chosen as SCREEN colours (what you'd pick from a photo) and turned into the light level that comes out as
// that colour after exposure + ACES tone mapping, so the far ridges really end up that colour on screen.
const _scr = new THREE.Color(), _tmp = new THREE.Color();
function aces(v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081); }
function toRadiance(out, r, g, b) {
  const e = renderer.toneMappingExposure / 0.6, inv = s => { const L = Math.min(0.98, s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4); let lo = 0, hi = 60; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; aces(m) < L ? lo = m : hi = m; } return lo / e / 1.12; };
  return out.setRGB(inv(r), inv(g), inv(b));
}
function updateHaze() {
  const n = G.night || 0, c = Math.min(1, G.cloud || 0), gold = SKY_LOOK.gold.value, dusk = SKY_LOOK.dusk.value;
  // far haze: pale sky blue on clear days, soft grey under cloud, peach-pink at sunset, deep blue at dusk
  _scr.setRGB(0.66, 0.76, 0.88).lerp(_tmp.setRGB(0.66, 0.68, 0.71), c).lerp(_tmp.setRGB(0.86, 0.66, 0.62), gold * 0.6).lerp(_tmp.setRGB(0.3, 0.36, 0.55), dusk * 0.8).multiplyScalar(1 - 0.86 * n);
  toRadiance(HAZE.value, _scr.r, _scr.g, _scr.b);
  // ridge blue: the deep blue-green of the nearer North Shore ridges (purple-blue at sunset)
  _scr.setRGB(0.2, 0.31, 0.44).lerp(_tmp.setRGB(0.4, 0.43, 0.46), c).lerp(_tmp.setRGB(0.36, 0.27, 0.46), gold * 0.62).lerp(_tmp.setRGB(0.13, 0.17, 0.3), dusk * 0.8).multiplyScalar(1 - 0.88 * n);
  toRadiance(HAZE_U.uRidge.value, _scr.r, _scr.g, _scr.b);
  HAZE_U.uRidgeK.value = 0.78 + 0.12 * c;
  // alpenglow on the snow: pink at sunset, fading on through the blue hour
  const a = (gold * 0.9 + dusk * 0.45) * (1 - c * 0.85) * (1 - n);
  HAZE_U.uAlpen.value.setRGB(1.0, 0.36, 0.5).multiplyScalar(a * 2.0 * Math.min(1.5, SKY_LOOK.vivid.value));   // brighter pink peaks on fiery evenings (VIBES 5, 6, 19, 40)
}
export function updateWater(dt) { WATER_T.value += dt;
  updateHaze(); if (waterMat) { waterMat.normalMap.offset.x += dt * 0.004; waterMat.normalMap.offset.y += dt * 0.0025; const ns = 0.2 + 0.3 * Math.min(1, (G.wet || 0) + 0.5 * (G.cloud || 0) * (G.cloud || 0)); waterMat.normalScale.setScalar(waterMat.normalScale.x + (ns - waterMat.normalScale.x) * Math.min(1, dt)); }   // glassy on calm clear days, choppier in wind and rain
  SHAL.sun.value = Math.max(0, 1 - (G.cloud || 0) * 1.2 - (G.wet || 0)) * (1 - (G.night || 0));
  updateReflection(camera); }   // (main.js calls updateWater after the camera has moved for this frame)

// ---------- chunked instanced trees (so far-away chunks can be skipped) ----------
export const treeChunks = [];
const CH = 600;
export function makeTreeChunks(list, geos, mats) {
  // list items: {x,y,z,s,h,k} k = 0 conifer, 1 deciduous, 2 small mountain conifer
  const byChunk = new Map();
  for (const t of list) { const key = Math.floor(t.x / CH) + ',' + Math.floor(t.z / CH); if (!byChunk.has(key)) byChunk.set(key, []); byChunk.get(key).push(t); }
  const o = new THREE.Object3D(), col = new THREE.Color();
  for (const [key, items] of byChunk) {
    const grp = new THREE.Group(); const [ci, cj] = key.split(',').map(Number);
    grp.userData.cx = (ci + 0.5) * CH; grp.userData.cz = (cj + 0.5) * CH;
    for (let k = 0; k < geos.length; k++) {
      const sub = items.filter(t => t.k === k); if (!sub.length) continue;
      for (const part of geos[k]) {
        const m = new THREE.InstancedMesh(part.geo, mats[part.mat], sub.length);
        if (part === geos[k][geos[k].length - 1]) { m.userData.crown = true; m.userData.k = k; m.userData.items = sub; m.userData.part = part; }
        if (part.key) { const pos = new Float32Array(sub.length * 2); sub.forEach((t, i) => { pos[2 * i] = t.x; pos[2 * i + 1] = t.z; }); m.userData.pos = pos; treeRing.add(m, part.key, grp.userData.cx, grp.userData.cz, CH / 2); }
        sub.forEach((t, i) => {
          o.position.set(t.x, t.y + (part.y || 0) * t.h, t.z); o.rotation.set(0, t.r || 0, 0);
          o.scale.set(t.s * part.sx, t.h * part.sy, t.s * part.sx); o.updateMatrix(); m.setMatrixAt(i, o.matrix); (t.refs || (t.refs = [])).push([m, i, 0]);
          col.setHSL(part.hue + (hash2(t.x, t.z) - 0.5) * 0.04, part.sat, part.light * (0.8 + 0.4 * hash2(t.z, t.x)));
          m.setColorAt(i, col);
        });
        m.castShadow = part.shadow !== false; m.receiveShadow = true; m.computeBoundingSphere(); grp.add(m);
      }
    }
    scene.add(grp); treeChunks.push(grp);
  }
  recolorTrees();
}
// ---------- seasonal tree colours ----------
export const cherryTrees = [];
const FALL = [[0.07, 0.85, 0.45], [0.02, 0.75, 0.38], [0.12, 0.85, 0.5], [0.09, 0.6, 0.3], [0.0, 0.7, 0.32]];
export function treeColor(k, t, part, out) {
  const s = G.season || 'summer', h1 = hash2(t.x, t.z), h2 = hash2(t.z, t.x);
  if (k === 0 || k === 2 || k === 6 || k === 7 || k === 8) {   // evergreens (and palms)
    out.setHSL(part.hue + (h1 - 0.5) * 0.04, part.sat, part.light * (0.8 + 0.4 * h2));
    if (s === 'winter') out.lerp(SNOWC, 0.35 + 0.2 * h1);
    return out;
  }
  const blossom = k === 3 || (s === 'spring' && h1 < 0.25);
  if (s === 'spring') return blossom ? out.setHSL(0.94 + h2 * 0.03, 0.78, 0.66 + h1 * 0.08) : out.setHSL(0.25 + h1 * 0.04, 0.55, 0.38 + 0.1 * h2);
  if (s === 'summer') return out.setHSL(0.27 + (h1 - 0.5) * 0.05, 0.45, 0.25 + 0.1 * h2);
  if (s === 'fall') { const f = FALL[Math.floor(h1 * FALL.length) % FALL.length]; return out.setHSL(f[0] + (h2 - 0.5) * 0.02, f[1], f[2] * (0.85 + 0.3 * h2)); }
  return out.setHSL(0.07, 0.12, 0.3 + 0.12 * h2);   // winter: bare branches
}
const SNOWC = new THREE.Color(0.92, 0.94, 0.97);
export function recolorTrees() {
  // wild forest cells were coloured for the old season (snowy, fall colours…): drop them, they regrow around you in a moment
  for (const m of forestCells.values()) dropCell(m);
  forestCells.clear(); FOL.bare.value = G.season === 'winter' ? 1 : 0; treeRing.dirty = true;
  const c = new THREE.Color(); cherryTrees.length = 0;
  for (const grp of treeChunks) for (const m of grp.children) {
    if (!m.userData.crown) continue;
    const { k, items, part } = m.userData;
    items.forEach((t, i) => { treeColor(k, t, part, c); m.setColorAt(i, c); if ((k === 3 || (G.season === 'spring' && k === 1 && hash2(t.x, t.z) < 0.25))) cherryTrees.push(t); });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
export function cullTreeChunks(px, pz) {
  for (const c of treeChunks) { const d = Math.hypot(c.userData.cx - px, c.userData.cz - pz); c.visible = d < (c.userData.far || 4200);
    // level of detail: the far shape out to ~1.1 km, then a tiny one (a couple of cones / one leafy ball)
    const tiny = d > 1100; if (c.visible && c.userData.tiny !== tiny) { c.userData.tiny = tiny; for (const m of c.children) { const k = m.userData.ringKey; if (k) m.geometry = tiny ? SPECIES_GEO[k].tiny : SPECIES_GEO[k].far; } } }
}
// a leafy crown made of a few low-poly blobs (spans x/z -1..1, y 0..1), so trees look like trees, not one big oval
function clumpGeo() {
  // 7 lumpy blobs; normals point away from the crown's centre (blended with each blob's own), so the canopy is lit like one soft,
  // rounded mass of leaves instead of flat facets
  const blobs = [[0, 0.62, 0, 0.5], [0.45, 0.42, 0.12, 0.42], [-0.42, 0.45, -0.15, 0.42], [0.05, 0.4, -0.45, 0.38], [-0.08, 0.38, 0.45, 0.38], [0.3, 0.75, -0.25, 0.32], [-0.28, 0.72, 0.28, 0.33]];
  const pos = [], nor = [], C = new THREE.Vector3(0, 0.45, 0), v = new THREE.Vector3(), n = new THREE.Vector3();
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [x, y, z, r] of blobs) {
    let g = new THREE.IcosahedronGeometry(r, 0);
    const pa = g.attributes.position; const jit = new Map();
    for (let i = 0; i < pa.count; i++) { const k = pa.getX(i).toFixed(3) + pa.getY(i).toFixed(3) + pa.getZ(i).toFixed(3); if (!jit.has(k)) jit.set(k, 0.82 + rnd() * 0.36); const s = jit.get(k); pa.setXYZ(i, pa.getX(i) * s, pa.getY(i) * s, pa.getZ(i) * s); }
    if (g.index) g = g.toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); pos.push(v.x, v.y, v.z);
      n.set(p.getX(i), p.getY(i), p.getZ(i)).normalize().multiplyScalar(0.45).add(v.clone().sub(C).normalize().multiplyScalar(0.55)).normalize(); nor.push(n.x, n.y, n.z);
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return geo;
}
// every city tree kind is ONE textured mesh (trees.js): far geometry in the chunks, detailed near geometry around you
// 0 Douglas fir, 1 leafy street/park tree, 2 subalpine fir, 3 cherry, 4 columnar (hornbeam / poplar), 5 broad maple / chestnut,
// 6 windmill palm (yes, Vancouver has palm trees: English Bay, Davie Street), 7 western red cedar, 8 hemlock
const sp = (key, hue, sat, light) => [{ geo: SPECIES_GEO[key].far, key, mat: 2, sx: 1, sy: 1, y: 0, hue, sat, light, crown: SPECIES_GEO[key].crown }];
export const TREE_GEOS = [sp('douglas', 0.31, 0.4, 0.075), sp('leafy', 0.26, 0.45, 0.3), sp('subalpine', 0.33, 0.4, 0.12), sp('leafy', 0.93, 0.55, 0.72),
  sp('columnar', 0.27, 0.45, 0.28), sp('broadmaple', 0.25, 0.5, 0.27), sp('palm', 0.28, 0.5, 0.22), sp('cedar', 0.25, 0.45, 0.09), sp('hemlock', 0.33, 0.38, 0.065)];
export const TREE_MATS = [new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.3 }), new THREE.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.25 })];   // (low sky reflection: needles and leaves aren't shiny)
const TREE_MATERIALS = new Set([FOLIAGE, forestMat, ...TREE_MATS]);   // trees always show in the water's reflection (updateReflection)
// foliage: dappled clusters of leaves (light/dark speckle in world space, fading with distance) and darker undersides/insides
TREE_MATS[1].onBeforeCompile = sh => {
  sh.vertexShader = 'varying vec3 vLw; varying float vLn;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\n mat4 lM = modelMatrix * instanceMatrix;\n#else\n mat4 lM = modelMatrix;\n#endif\n vLw = (lM * vec4(transformed, 1.0)).xyz; vLn = normalize(mat3(lM) * objectNormal).y;');
  sh.uniforms.uHaze = HAZE;
  sh.fragmentShader = 'varying vec3 vLw; varying float vLn; uniform vec3 uHaze;\n' + AERIAL_GLSL + 'float lHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n'
    + 'float lNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(lHash(i), lHash(i + vec3(1,0,0)), f.x), mix(lHash(i + vec3(0,1,0)), lHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(lHash(i + vec3(0,0,1)), lHash(i + vec3(1,0,1)), f.x), mix(lHash(i + vec3(0,1,1)), lHash(i + vec3(1,1,1)), f.x), f.y), f.z); }\n'
    + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { float fw = fwidth(vLw.x) + fwidth(vLw.y), nr = 1.0 - smoothstep(0.03, 0.25, fw);
      // soft leaf clusters (smooth noise, no blocky cubes): small sunlit clumps + bigger light/shade patches, a little hue shift
      float l1 = lNoise(vLw * 3.4), l2 = lNoise(vLw * 0.85 + 7.0);
      diffuseColor.rgb *= mix(1.0, 0.72 + 0.5 * l1, nr) * (0.86 + 0.28 * l2);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.06, 0.78), (l2 - 0.5) * 0.6);
      diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(-0.7, 0.7, vLn); }`);
  aerialShader(sh, 'vLw');   // blue distance haze, same as the ground
};
forestMat.onBeforeCompile = TREE_MATS[1].onBeforeCompile;
TREE_MATS[2] = FOLIAGE;

function buildMountainForest() {
  const list = [];
  for (let n = 0; n < 160000 && list.length < 60000; n++) {
    const x = DEM_RECT.x0 + Math.random() * (DEM_RECT.x1 - DEM_RECT.x0), z = DEM_RECT.z0 + Math.random() * (DEM_RECT.z1 - DEM_RECT.z0);
    if (maskAt(x, z) !== -1) continue;
    const h = heightAt(x, z); if (h < 3 || h > 1300 || isSnow(x, z, h) && Math.random() < 0.85) continue;
    const town = isNorthShoreTown(x, z, h); if (town && Math.random() < 0.6) continue;
    const s = 3 + Math.random() * 3;
    list.push({ x, y: h - 0.5, z, s, h: s * 4.2, k: 2 });
  }
  makeTreeChunks(list, TREE_GEOS, TREE_MATS);
  for (const c of treeChunks) c.userData.far = 9000;
}
