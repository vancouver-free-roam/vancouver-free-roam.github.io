// Big cargo ships you can't drive through — and can climb aboard (2026-11-30).
//  - cargoShip(): a real-looking hull (flat bottom, round bilge, fine bow, transom stern, red antifouling + black boot-top),
//    deck, railings, a windowed accommodation block with a wheelhouse + bridge wings, funnel, freefall lifeboat, masts;
//    container ships carry instanced container stacks (containers.js), bulk carriers have hatch covers + 4 deck cranes,
//    tankers a pipe rack + manifold.
//  - Static ships (anchored freighters, ships at the terminal berths) are SOLID: hull outline + superstructure + cargo are
//    building recs (so planes, helis, cars on the quay and the camera treat them as solid), the deck / house roof / cargo
//    tops are walkable flat surfaces, and a stair ramp climbs to the bridge. A pilot ladder (E) gets you up from the water
//    or your boat; E at the top climbs back down (into your boat if it's still there).
//  - Moving ships (the container ship sailing in, tugs) are dynamic hulls: boats and swimmers are pushed out every frame.
//  - Pilot boat run (side job): take Pilot Pat from the CRAB Park pier to a freighter at anchor, stop at its ladder.
//  - Surprises: a captain on one bridge who's been waiting 9 days for a berth (and offers instant coffee), the ship's cat.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, scene, clamp, R, pick, tapped, toXZ } from './core.js';
import { isWater, waterLevel } from './terrain.js';
import { buildings, bldGrid, addFlatSurface, addDeck, walkY } from './city.js';
import { setColliders } from './colliders.js';
import { bake, BX } from './tint.js';
import { containerMesh, pickRow, CONT } from './containers.js';
import { ui } from './ui.js';
import { discover, activeMission, setWaypoint } from './missions.js';
import { makeHuman, newLook } from './people.js';
import { sfx, beep } from './sound.js';
import { makeVehicle, vehicles } from './vehicles.js';

const CYL = new THREE.CylinderGeometry(1, 1, 1, 10), CYL6 = new THREE.CylinderGeometry(1, 1, 1, 6);
const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15 });
VC.customProgramCacheKey = () => 'cargo-vc';
// a beam from a to b (box w × d cross-section) as a bake() part
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
export function beam(a, b, w, col, geo = BX, d = w) {
  _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _d.length() || 0.001; _d.divideScalar(L);
  _q.setFromUnitVectors(_up, _d); _e.setFromQuaternion(_q);
  return [geo, col, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, L, d, _e.x, _e.y, _e.z];
}
const box = (col, x, y, z, sx, sy, sz, ry = 0) => [BX, col, x, y, z, sx, sy, sz, 0, ry, 0];
const cyl = (col, x, y, z, r, h, rx = 0, rz = 0) => [CYL, col, x, y, z, r, h, r, rx, 0, rz];

// ---------- window textures (house walls + bridge), tiled in metres ----------
let houseMat = null, bridgeMat = null;
function winTex(big) {
  const mk = lit => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = lit ? '#000' : '#eeede8'; g.fillRect(0, 0, 128, 128);
    if (!lit) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(0, 118, 128, 10); g.fillStyle = 'rgba(120,80,50,0.12)'; for (let i = 0; i < 6; i++) g.fillRect(Math.random() * 128, 70 + Math.random() * 50, 2, 20 + Math.random() * 30); }
    g.fillStyle = lit ? '#ffcf8a' : '#2c3b47'; if (big) g.fillRect(4, 14, 120, 72); else g.fillRect(28, 34, 72, 44);
    if (!lit) { g.fillStyle = 'rgba(255,255,255,0.18)'; if (big) g.fillRect(4, 14, 120, 14); else g.fillRect(28, 34, 72, 10); g.fillStyle = '#d8d8d2'; if (big) g.fillRect(62, 14, 4, 72); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  return new THREE.MeshStandardMaterial({ map: mk(false), emissiveMap: mk(true), emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.5, metalness: 0.1, side: big ? THREE.DoubleSide : THREE.FrontSide });
}
// a box (bottom at y = 0) whose UVs are in metres: one texture tile = 3.2 m wide × 2.9 m (one deck) tall
function uvBox(w, h, d, tw = 3.2, th = 2.9) {
  const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, z / tw, y / th); else if (Math.abs(n.getZ(i)) > 0.5) uv.setXY(i, x / tw, y / th); else uv.setXY(i, 0.05, 0.05);
  }
  return g;
}

// ---------- the hull ----------
function hullGeo(L, W, F, D, colHex, deckHex) {
  const NS = 44, cH = new THREE.Color(colHex), cR = new THREE.Color('#6e2620'), cB = new THREE.Color('#191919'), cDk = new THREE.Color(deckHex);
  const hwAt = (t, y) => {
    const yk = clamp((y + D) / (F + D), 0, 1); let f = 1;
    if (t > 0.8) { const k = (t - 0.8) / 0.2; f = Math.max(0.015, 1 - Math.pow(k, 1 + yk * 1.4)); }
    if (t < 0.07) { const k = 1 - t / 0.07; f *= 1 - k * (0.04 + (1 - yk) * 0.75); }
    return W / 2 * f;
  };
  const LV = [F, F * 0.55, 1.3, 1.25, 0.02, -0.02, -D * 0.35, -D * 0.72, -D + 1, -D];
  const colAt = y => y > 1.27 ? cH : y > 0 ? cB : cR;
  const P = [], C = [], I = [], M = LV.length * 2 - 1, rings = [];
  for (let s = 0; s <= NS; s++) {
    const t = s / NS, z = L / 2 - t * L; let yb = -D;
    if (t > 0.93) yb = -D + (t - 0.93) / 0.07 * D * 0.55; if (t < 0.035) yb = -D + (0.035 - t) / 0.035 * D * 0.45;
    const side = LV.map((y0, i) => { const y = Math.max(y0, yb); let x = hwAt(t, y); if (i === LV.length - 2) x = Math.max(0, x - 1.4); if (i === LV.length - 1) x = Math.max(0, x - 4); return [x, y]; });
    const ring = [...side, ...side.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
    rings.push(ring);
    for (const [x, y] of ring) { P.push(x, y, z); const c = colAt(y); C.push(c.r, c.g, c.b); }
  }
  for (let s = 0; s < NS; s++) for (let i = 0; i < M - 1; i++) {
    const a = s * M + i, b = (s + 1) * M + i, c = s * M + i + 1, d = (s + 1) * M + i + 1;
    I.push(a, c, b, b, c, d);
  }
  const hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hull.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); hull.setIndex(I); hull.computeVertexNormals();
  // transom (flat stern face at s = 0) and the deck plate
  const P2 = [], C2 = [], N2 = [];
  const tri = (a, b, c, col, n) => { P2.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) { C2.push(col.r, col.g, col.b); N2.push(...n); } };
  const r0 = rings[0], half = LV.length;
  for (let i = 0; i < half - 1; i++) { const [x0, y0] = r0[i], [x1, y1] = r0[i + 1], c = colAt((y0 + y1) / 2); tri([x0, y0, L / 2], [-x0, y0, L / 2], [x1, y1, L / 2], c, [0, 0, 1]); tri([-x0, y0, L / 2], [-x1, y1, L / 2], [x1, y1, L / 2], c, [0, 0, 1]); }
  const deck = [];
  for (let s = 0; s <= NS; s++) { const t = s / NS; deck.push([hwAt(t, F) - 0.05, L / 2 - t * L]); }
  for (let s = 0; s < NS; s++) { const [w0, z0] = deck[s], [w1, z1] = deck[s + 1]; tri([-w0, F + 0.02, z0], [w0, F + 0.02, z0], [-w1, F + 0.02, z1], cDk, [0, 1, 0]); tri([w0, F + 0.02, z0], [w1, F + 0.02, z1], [-w1, F + 0.02, z1], cDk, [0, 1, 0]); }
  const cap = new THREE.BufferGeometry(); cap.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); cap.setAttribute('normal', new THREE.Float32BufferAttribute(N2, 3)); cap.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3));
  const g = mergeGeometries([hull.toNonIndexed(), cap]);
  return { g, deck, hwAt };
}

// ---------- names ----------
const NAMES = { container: ['CMA C\'MON SEINE', 'MURSK MANITOBA', 'HAPLESS EXPRESS', 'EVER GIVING', 'COSCOOL PRIDE', 'TWO HARMONY', 'YAWN MING WISDOM', 'SEASPAM BEAVER'],
  bulk: ['STAR GRAIN SPIRIT', 'PACIFIC PATIENCE', 'OCEAN TOFU', 'SPIRIT OF SALAL', 'PRAIRIE WHEAT', 'NORTHERN CANOLA', 'GOLDEN PEA', 'CAPE POTASH'],
  tanker: ['TRITONE TRADER', 'ARCTIC BANANA', 'SALISH SPIRIT', 'NORDIC DRIZZLE'] };
const usedNames = new Set();
const nameFor = kind => { const l = NAMES[kind].filter(n => !usedNames.has(n)); const n = l.length ? pick(l) : pick(NAMES[kind]) + ' II'; usedNames.add(n); return n; };

// ---------- the ship model ----------
// spec: {kind: 'container' | 'bulk' | 'tanker', L, hull colour}. Returns the group + everything needed to register it.
export function cargoShip(kind, L, hullCol, opts = {}) {
  const W = kind === 'container' ? Math.min(48, L * 0.15) : L * 0.155, F = kind === 'container' ? 14 : kind === 'bulk' ? 10 : 9, D = 12;
  const deckHex = kind === 'bulk' ? '#7d3a2c' : kind === 'tanker' ? '#8a3a2d' : '#5e625c';
  const g = new THREE.Group(), parts = [], recs = [], flats = [], decks = [], cols = [];
  const H = hullGeo(L, W, F, D, hullCol, deckHex), hwF = t => H.hwAt(t, F), tOf = z => (L / 2 - z) / L;
  const hullMesh = new THREE.Mesh(H.g, VC); hullMesh.castShadow = hullMesh.receiveShadow = true; g.add(hullMesh);
  const white = '#ecebe5', grey = '#8a8e8f', dark = '#2b2d2f', orange = '#ef6c1c', yel = '#e5b81e';
  // railings along the deck edges (posts every ~3 m + two rails)
  for (let s = 0; s < H.deck.length - 1; s++) { const [w0, z0] = H.deck[s], [w1, z1] = H.deck[s + 1];
    for (const sg of [-1, 1]) { parts.push(beam([sg * w0, F + 1.05, z0], [sg * w1, F + 1.05, z1], 0.06, '#d8d8d2'), beam([sg * w0, F + 0.55, z0], [sg * w1, F + 0.55, z1], 0.04, '#d8d8d2'));
      for (let k = 0; k < 2; k++) { const f = k / 2, x = sg * (w0 + (w1 - w0) * f), z = z0 + (z1 - z0) * f; parts.push(box('#d8d8d2', x, F + 0.55, z, 0.06, 1.1, 0.06)); } } }
  // accommodation block (stern for bulk / tanker; 3/4 aft for container ships), bridge, wings, funnel
  const deckN = kind === 'container' ? 8 : 6, HH = deckN * 2.9, hd = L * (kind === 'container' ? 0.075 : 0.1), hw = W / 2 - 3.2;
  const zh1 = L / 2 - L * (kind === 'container' ? 0.2 : 0.05), zh0 = zh1 - hd;   // house from zh0 (front, toward the bow) to zh1
  if (!houseMat) { houseMat = winTex(false); bridgeMat = winTex(true); }
  const house = new THREE.Mesh(uvBox(hw * 2, HH, hd), houseMat); house.position.set(0, F, (zh0 + zh1) / 2); house.castShadow = house.receiveShadow = true; g.add(house);
  const BY = F + HH;   // bridge floor
  const wh = new THREE.Mesh(uvBox(hw * 2 - 2, 3.2, 9, 3.6, 3.2), bridgeMat); wh.position.set(0, BY, zh0 + 4.5); wh.castShadow = true; g.add(wh);   // wheelhouse (walk in)
  parts.push(box(white, 0, BY + 3.35, zh0 + 4.5, hw * 2 - 1.6, 0.3, 9.6));                       // wheelhouse roof
  parts.push(box('#cfcfca', 0, BY - 0.15, zh0 + 1.6, W + 2, 0.3, 3.2));                          // bridge wings
  for (const sg of [-1, 1]) parts.push(box('#d8d8d2', sg * (W / 2 + 0.9), BY + 0.55, zh0 + 1.6, 0.08, 1.1, 3.2), box('#d8d8d2', sg * (hw + (W / 2 + 1 - hw) / 2), BY + 1.05, zh0 + 0.05, W / 2 + 1 - hw, 0.08, 0.08));
  parts.push(box(dark, 0, BY + 1.0, zh0 + 2.2, hw * 1.2, 1.1, 1.0), box('#556', 0, BY + 1.6, zh0 + 2.0, hw * 1.2, 0.2, 0.7));   // console + screens
  parts.push([new THREE.TorusGeometry(0.4, 0.05, 6, 16), '#6b4a2b', 0, BY + 1.5, zh0 + 3.2, 1, 1, 1, -0.6, 0, 0]);   // the wheel
  for (const x of [-1.6, 1.6]) parts.push(box('#30343a', x, BY + 0.6, zh0 + 3.9, 0.7, 1.2, 0.7));   // pilot chairs
  parts.push(box(grey, 0, BY + 3.9, zh0 + 6, 0.3, 4, 0.3), box(grey, 0, BY + 5.8, zh0 + 6, 3.4, 0.2, 0.2));   // radar mast + scanner
  const fz = zh1 - hd * 0.3, fc = opts.funnel || pick(['#1f3a5f', '#b03a2e', '#e6b422', '#2e7d32', '#0f5fa8', '#ececea']);
  parts.push(box(fc, 0, BY + 5, fz, 6, 10, 7), box('#151515', 0, BY + 10.3, fz, 5.4, 0.6, 6.4), box(white, 0, BY + 6, fz, 6.1, 1.4, 7.1));
  // freefall lifeboat on its stern ramp
  parts.push([new THREE.CapsuleGeometry(1.6, 6, 4, 10), orange, 0, F + HH * 0.45, zh1 + 3.5, 1, 1, 1, Math.PI / 2 - 0.55, 0, 0]);
  parts.push(beam([0, F + HH * 0.3, zh1 + 1], [0, F + HH * 0.3 - 4.5, zh1 + 8], 0.3, grey, BX, 3.4));
  // stairs: a ramp up the starboard side of the house from the main deck to the bridge wing
  const sx = hw + 1.3, sz0 = zh1 - 0.5, sz1 = zh0 + 1.4;   // the top lands on the bridge wing (z zh0 … zh0 + 3.2)
  for (let k = 0; k <= 24; k++) { const f = k / 24; parts.push(box('#9aa0a3', sx, F + f * HH + 0.1, sz0 + (sz1 - sz0) * f, 1.6, 0.18, Math.abs(sz1 - sz0) / 24 + 0.15)); }
  parts.push(beam([sx + 0.9, F + 1.1, sz0], [sx + 0.9, BY + 1.1, sz1], 0.07, yel));
  decks.push([sx, sz0, F, sx, sz1, BY, 0.85]);
  flats.push({ p: [-W / 2 - 1.5, zh0 + 0.0, W / 2 + 1.5, zh0 + 0.0, W / 2 + 1.5, zh0 + 3.2, -W / 2 - 1.5, zh0 + 3.2], y: BY });   // wings
  flats.push({ p: [-hw, zh0, hw, zh0, hw, zh1, -hw, zh1], y: BY });                                                     // house roof / wheelhouse floor
  recs.push({ p: [-hw, zh0, hw, zh0, hw, zh1, -hw, zh1], base: F, top: BY, name: 'accommodation' });
  recs.push({ p: [-3, fz - 3.5, 3, fz - 3.5, 3, fz + 3.5, -3, fz + 3.5], base: BY, top: BY + 10, name: 'funnel' });
  // cargo
  const fwd0 = -L / 2 + L * 0.09, fwdEnd = zh0 - 2;   // cargo area: from behind the forecastle to the house
  parts.push(box(white, 0, F + 1.4, -L / 2 + L * 0.06, W * 0.55, 2.8, 2.5));   // breakwater / forecastle front
  parts.push(cyl('#d8d8d2', 0, F + 8, -L / 2 + L * 0.05, 0.35, 16));             // foremast
  if (kind === 'container') {
    const list = [], bayL = 13.1, nBays = Math.floor((L / 2 - L * 0.06 - fwd0) / bayL);
    const full = opts.load ?? R(0.55, 1);
    for (let b = 0; b < nBays; b++) {
      const zc = fwd0 + bayL / 2 + b * bayL; if (zc + bayL / 2 > zh0 - 1 && zc - bayL / 2 < zh1 + 11) continue;
      const t = tOf(zc), wb = hwF(t) - 1.7; let top = F + 0.8;
      parts.push(box('#45494c', 0, F + 0.4, zc, wb * 2 + 1, 0.8, bayL - 0.6));                                       // hatch cover
      if (b) parts.push(box('#9b9fa0', 0, F + 4, zc - bayL / 2, wb * 2 + 1.2, 0.25, 0.8), box('#9b9fa0', wb + 0.4, F + 2.2, zc - bayL / 2, 0.3, 4.4, 0.3), box('#9b9fa0', -wb - 0.4, F + 2.2, zc - bayL / 2, 0.3, 4.4, 0.3));   // lashing bridge
      const rows = Math.floor(wb * 2 / 2.55);
      for (let r = 0; r < rows; r++) {
        const x = (r - (rows - 1) / 2) * 2.55, nT = Math.floor(clamp(full * 8.5 * (0.8 + Math.random() * 0.35) - Math.abs(x) / W * 3, 0, 8));
        for (let k = 0; k < nT; k++) { const row = pickRow(Math.random()); list.push({ x, y: F + 0.8 + k * 2.6, z: zc, row, len: 1 }); }
        top = Math.max(top, F + 0.8 + nT * 2.6);
      }
      recs.push({ p: [-wb, zc - bayL / 2 + 0.3, wb, zc - bayL / 2 + 0.3, wb, zc + bayL / 2 - 0.3, -wb, zc + bayL / 2 - 0.3], base: F, top, name: 'containers' });
      flats.push({ p: [-wb, zc - bayL / 2 + 0.3, wb, zc - bayL / 2 + 0.3, wb, zc + bayL / 2 - 0.3, -wb, zc + bayL / 2 - 0.3], y: top });
    }
    if (list.length) g.add(containerMesh(list, null, true));
  } else if (kind === 'bulk') {
    const nH = 6, hl = (fwdEnd - fwd0) / nH;
    for (let k = 0; k < nH; k++) {
      const zc = fwd0 + hl * (k + 0.5), wb = hwF(tOf(zc)) * 0.62;
      parts.push(box(deckHex === '#7d3a2c' ? '#5d6f3e' : '#4d5a3a', 0, F + 1.0, zc, wb * 2, 2.0, hl * 0.72), box('#3e4a2f', 0, F + 2.05, zc, wb * 2 - 0.4, 0.1, 0.25));
      recs.push({ p: [-wb, zc - hl * 0.36, wb, zc - hl * 0.36, wb, zc + hl * 0.36, -wb, zc + hl * 0.36], base: F, top: F + 2, name: 'hatch' });
      flats.push({ p: [-wb, zc - hl * 0.36, wb, zc - hl * 0.36, wb, zc + hl * 0.36, -wb, zc + hl * 0.36], y: F + 2 });
      if (k < nH - 1) {   // deck crane between hatches (pedestal, cab, jib resting forward)
        const cz = zc + hl / 2, cx = (k % 2 ? 1 : -1) * 0.6;
        parts.push(cyl(yel, cx, F + 5, cz, 1.2, 10), box(yel, cx, F + 11, cz, 3.2, 2.6, 3.4), box('#22313a', cx + 1.0, F + 11.3, cz - 1.75, 1.2, 1.1, 0.1));
        parts.push(beam([cx, F + 11, cz - 1], [cx, F + 3.2, cz - hl * 0.95], 0.7, yel));
        cols.push({ lx: cx, lz: cz, r: 1.4, top: F + 12.5 });
      }
    }
  } else {   // tanker: pipe rack, manifold, catwalk, hose crane
    parts.push(box('#8a8a85', 0, F + 1.4, (fwd0 + fwdEnd) / 2, 1.4, 0.9, fwdEnd - fwd0), box('#c8c8c2', 0, F + 2.2, (fwd0 + fwdEnd) / 2, 1.2, 0.08, fwdEnd - fwd0));
    for (let k = 0; k < 7; k++) parts.push(cyl('#b0412c', 0, F + 0.9, fwd0 + (fwdEnd - fwd0) * (k + 0.5) / 7, 0.35, W * 0.7, 0, Math.PI / 2));
    const mz = (fwd0 + fwdEnd) / 2 + 8; parts.push(box('#b0412c', 0, F + 1.2, mz, W - 6, 1.4, 3), cyl(yel, 0, F + 6, mz + 4, 0.6, 12), beam([0, F + 12, mz + 4], [W * 0.35, F + 9, mz + 4], 0.5, yel));
  }
  // anchors + hawse pipes, mooring bitts, the pilot ladder (port side, a bit aft of midships)
  for (const sg of [-1, 1]) parts.push(box('#151515', sg * (hwF(0.9) + 0.1), F - 3, -L / 2 + L * 0.09, 0.6, 2.4, 2.0));
  for (let k = 0; k < 6; k++) { const z = -L / 2 + L * (0.08 + k * 0.17), w = hwF(tOf(z)) - 1.2; for (const sg of [-1, 1]) parts.push(cyl('#2f3133', sg * w, F + 0.5, z, 0.28, 1)); }
  const lz = L * 0.06, lx = -hwF(tOf(lz)) - 0.12;
  parts.push(box('#d9c9a0', lx, F / 2 + 0.25, lz - 0.3, 0.05, F - 0.5, 0.05), box('#d9c9a0', lx, F / 2 + 0.25, lz + 0.3, 0.05, F - 0.5, 0.05));
  for (let y = 0.8; y < F; y += 0.33) parts.push(box(y % 2 < 0.4 ? '#f2b21b' : '#a5723a', lx, y, lz, 0.1, 0.06, 0.62));
  parts.push(box('#f2b21b', lx + 0.2, F + 0.9, lz, 0.4, 1.8, 0.1));   // pilot boarding gate
  const det = new THREE.Mesh(bake(parts, 0.06), VC); det.castShadow = true; det.receiveShadow = true; g.add(det);
  recs.unshift({ hull: true });
  return { g, kind, L, W, F, D, BY, zh0, zh1, hw, H, recs, flats, decks, cols, ladder: { lx, lz }, name: opts.name || nameFor(kind) };
}

// ---------- registry ----------
export const SHIPS = [];   // every big ship: {g, x, z, yaw, L, W, F, …, dyn}
const toW = (s, lx, lz) => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); return [s.x + lx * c + lz * n, s.z - lx * n + lz * c]; };
const polyW = (s, p) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(...toW(s, p[i], p[i + 1])); return o; };
function addRec(p, base, top, name) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, sx = 0, sz = 0; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); sx += p[i]; sz += p[i + 1]; }
  const rec = { p: new Float32Array(p), top, base, x: sx / (p.length / 2), z: sz / (p.length / 2), name, h: top - base, x0, z0, x1, z1, ship: true }; buildings.push(rec); bldGrid.addBox(x0, z0, x1, z1, rec); return rec;
}
const shipCols = [];
// place a ship. Static ships are registered as solid + walkable; dynamic ones only get a moving hull
export function placeShip(S, x, z, yaw, dyn = false) {
  Object.assign(S, { x, z, yaw, dyn }); S.g.position.set(x, 0, z); S.g.rotation.y = yaw; scene.add(S.g); SHIPS.push(S);
  if (dyn) return S;
  const outline = []; for (const [w, lz] of S.H.deck) outline.push(w, lz); for (let i = S.H.deck.length - 1; i >= 0; i--) outline.push(-S.H.deck[i][0], S.H.deck[i][1]);
  const ow = polyW(S, outline);
  addRec(ow, -S.D, S.F, S.name); addFlatSurface(ow, S.F);
  for (const r of S.recs) if (!r.hull) addRec(polyW(S, r.p), r.base, r.top, S.name + ' ' + r.name);
  for (const f of S.flats) addFlatSurface(polyW(S, f.p), f.y);
  for (const [ax, az, ay, bx, bz, by, hw] of S.decks) { const a = toW(S, ax, az), b = toW(S, bx, bz); addDeck(a[0], a[1], ay, b[0], b[1], by, hw); }
  for (const c of S.cols) { const [cx, cz] = toW(S, c.lx, c.lz); shipCols.push({ x: cx, z: cz, r: c.r, top: c.top }); }
  setColliders('ships', shipCols);
  const [tx, tz] = toW(S, S.ladder.lx + 1.6, S.ladder.lz), [fx, fz] = toW(S, S.ladder.lx - 2.2, S.ladder.lz);
  S.ladderTop = [tx, tz]; S.ladderFoot = [fx, fz];
  const [bx, bz] = toW(S, 0, S.zh0 + 4.5); S.bridgeAt = [bx, bz];
  return S;
}

// ---------- hull collisions (boats, swimmers, low flying) ----------
// in a ship's frame: u = metres toward the bow, v = metres to starboard
function local(S, x, z) { const dx = x - S.x, dz = z - S.z, c = Math.cos(S.yaw), s = Math.sin(S.yaw); return [-(dx * s + dz * c), dx * c - dz * s]; }
function halfW(S, u) { const t = (u + S.L / 2) / S.L; return S.H.hwAt(clamp(t, 0, 1), 0.5); }
// push (obj.x, obj.z) out of every ship hull it's inside (r = its radius). Returns the ship it hit, or null.
export function collideHulls(obj, r, y = 0) {
  let hit = null;
  for (const S of SHIPS) {
    if (y > S.F + (S.kind === 'container' ? 14 : 3) || Math.abs(obj.x - S.x) > S.L / 2 + 40 || Math.abs(obj.z - S.z) > S.L / 2 + 40) continue;
    const [u, v] = local(S, obj.x, obj.z); if (u > S.L / 2 + r || u < -S.L / 2 - r) continue;
    const w = halfW(S, clamp(u, -S.L / 2, S.L / 2)) + r; if (Math.abs(v) >= w) continue;
    // out sideways (nearest side), or past the stern / bow tip if that's closer
    const dv = w - Math.abs(v), du0 = u + S.L / 2 + r, du1 = S.L / 2 + r - u;
    let nu = u, nv = v;
    if (dv <= du0 && dv <= du1) nv = Math.sign(v || 1) * w; else if (du0 < du1) nu = -S.L / 2 - r; else nu = S.L / 2 + r;
    const c = Math.cos(S.yaw), s = Math.sin(S.yaw);
    obj.x = S.x - s * nu + c * nv; obj.z = S.z - c * nu - s * nv; hit = S;
  }
  return hit;
}

// ---------- boarding, the bridge, the captain, the pilot run ----------
let pl = null, leftBoat = null, toldSolid = 0, captain = null, cat = null, job = null, pilotHost = null;
const CAPT_LINES = ['"Nine days at anchor waiting for a berth. Nine. I have watched every sunset over Stanley Park."', '"Grain from Saskatchewan, going to Japan. Well. Eventually."', '"Instant coffee? It is terrible. Have some." (+20 health)', '"You climbed the pilot ladder? Respect. Most pilots take the boat."'];
export function shipPrompt(player) {
  pl = player; if (G.dialogOpen) return '';
  // pilot job desk at the CRAB Park pier
  if (pilotHost && !player.vehicle && Math.hypot(player.x - pilotHost.x, player.z - pilotHost.z) < 4) {
    if (job) return '<kbd>E</kbd> 🧭 Pilot run in progress';
    if (activeMission()) return '';
    if (tapped('KeyE')) startPilotRun(); return '<kbd>E</kbd> 🚤 Pilot boat run (side job)';
  }
  for (const S of SHIPS) {
    if (S.dyn || !S.ladderFoot) continue;
    const dF = Math.hypot(player.x - S.ladderFoot[0], player.z - S.ladderFoot[1]), dT = Math.hypot(player.x - S.ladderTop[0], player.z - S.ladderTop[1]);
    if (dF < 8 && player.y < 4 && (player.swimming || player.vehicle?.d.kind === 'water' || !player.vehicle)) {
      if (tapped('KeyE')) climbUp(S); return `<kbd>E</kbd> 🪜 Climb the pilot ladder onto the ${S.name}`;
    }
    if (dT < 2.6 && !player.vehicle && Math.abs(player.y - S.F) < 1.6) {
      if (tapped('KeyE')) climbDown(S); return '<kbd>E</kbd> 🪜 Climb back down the pilot ladder';
    }
    if (S === captain?.ship && !player.vehicle && Math.hypot(player.x - captain.x, player.z - captain.z) < 3.2 && Math.abs(player.y - S.BY) < 2) {
      if (tapped('KeyE')) { const l = pick(CAPT_LINES); if (/coffee/.test(l)) player.health = Math.min(100, player.health + 20); ui.toast('👨‍✈️ Captain Ingrid', l, 5000); } return '<kbd>E</kbd> 👨‍✈️ Talk to the captain';
    }
  }
  return '';
}
function climbUp(S) {
  const v = pl.vehicle; if (v) { leftBoat = v.d.kind === 'water' ? v : null; pl.exitVehicle(true); }
  const [x, z] = S.ladderTop; pl.teleport(x, z, S.F + 0.05); pl.swimming = false;
  ui.toast(`🪜 Aboard the ${S.name}`, `${S.kind === 'container' ? 'A container ship' : S.kind === 'bulk' ? 'A bulk carrier' : 'A tanker'}, ${Math.round(S.L)} m long. The stairs beside the white accommodation block climb to the bridge. E at the gate to climb down.`, 5000);
  sfx.bump(); discover('boardship');
}
function climbDown(S) {
  const [x, z] = S.ladderFoot;
  if (leftBoat && vehicles.includes(leftBoat) && Math.hypot(leftBoat.x - x, leftBoat.z - z) < 40) { leftBoat.x = x; leftBoat.z = z; leftBoat.speed = 0; leftBoat.vx = leftBoat.vz = 0; pl.enterVehicle(leftBoat); leftBoat = null; }
  else { pl.teleport(x, z, waterLevel(x, z)); }
  sfx.splash();
}
function startPilotRun() {
  const targets = SHIPS.filter(s => !s.dyn && s.anchored && s.ladderFoot);
  if (!targets.length) return;
  const S = targets.sort((a, b) => Math.hypot(a.x - pl.x, a.z - pl.z) - Math.hypot(b.x - pl.x, b.z - pl.z))[Math.min(targets.length - 1, Math.floor(Math.random() * 4))];
  ui.dialog('🚤 Pilot boat run', `Every big ship entering Burrard Inlet must take a BC coast pilot aboard — they climb a rope ladder up the side, even in a storm.<br><br>The <b>${S.name}</b> is at anchor and waiting. Take Pilot Pat out in the pilot boat, come alongside the <b>pilot ladder</b> (port side) and stop.<br><br>Pay: <b>$150</b>, +$50 if you're there in 5 minutes.`, ['Take the job', 'Not now']).then(i => {
    if (i !== 0) return;
    let bx = pilotHost.x, bz = pilotHost.z; for (let r = 8; r < 120 && !isWater(bx, bz); r += 4) for (let a = 0; a < 6.28; a += 0.4) { const x = pilotHost.x + Math.cos(a) * r, zz = pilotHost.z + Math.sin(a) * r; if (isWater(x, zz) && isWater(x + 6, zz) && isWater(x - 6, zz)) { bx = x; bz = zz; r = 999; break; } }
    const v = makeVehicle('speedboat', bx, bz, Math.atan2(-(S.x - bx), -(S.z - bz)), { color: '#f07a1a', keep: true });
    const pat = makeHuman(newLook()); pat.grp.position.set(0, 0.6, 1.6); v.g.add(pat.grp);
    job = { S, v, pat, t: 0 }; setWaypoint(S.ladderFoot[0], S.ladderFoot[1], 'Pilot ladder: ' + S.name);
    ui.toast('🚤 Pilot boat ready', 'Hop in (F). Pat: "Port side, nice and slow. And mind the swell."', 4000);
  });
}
function updatePilotRun(dt) {
  if (!job) return;
  job.t += dt; const { S, v } = job;
  const d = Math.hypot(v.x - S.ladderFoot[0], v.z - S.ladderFoot[1]);
  G.sideObj = `<b>🚤 Pilot run</b><br>Take Pat to the ${S.name}'s ladder<br>${Math.round(d)} m · ⏱️ ${Math.floor(job.t / 60)}:${String(Math.floor(job.t % 60)).padStart(2, '0')}`;
  if (!vehicles.includes(v) || job.t > 900) { ui.toast('🚤 Pilot run cancelled', 'Pat takes a water taxi. "Next time, eh."', 3000); job = null; setWaypoint(null); return; }
  if (d < 14 && Math.abs(v.speed || 0) < 3) {
    const pay = 150 + (job.t < 300 ? 50 : 0); pl.money += pay; sfx.coin();
    v.g.remove(job.pat.grp); job.pat.grp.position.set(S.ladderTop[0], S.F, S.ladderTop[1]); scene.add(job.pat.grp);
    const p = job.pat; setTimeout(() => scene.remove(p.grp), 30000);
    ui.toast(`🧭 Pilot delivered! +$${pay}`, `Pat grabs the rope ladder and climbs ${Math.round(S.F)} m up the side. From here Pat will steer the ${S.name} under the Lions Gate Bridge.`, 5000);
    discover('pilotrun'); job = null; setWaypoint(null);
  }
}
export function updateCargoShips(dt, player) {
  pl = player;
  if (!captain) initCrew();
  // boats, jet skis and swimmers can't pass through a hull; aircraft can't fly through the moving ones
  const v = player.vehicle;
  if (v && (v.d.kind === 'water' || ((v.d.kind === 'plane' || v.d.kind === 'heli') && v.y < 30))) {
    const [fx, fz] = [-Math.sin(v.yaw), -Math.cos(v.yaw)], len = v.d.len || 5; let hitS = null;
    for (const off of [0, len * 0.4, -len * 0.4]) { const p = { x: v.x + fx * off, z: v.z + fz * off }, ox = p.x, oz = p.z; const S = collideHulls(p, (v.d.r || 1.5) * 0.8, v.y); if (S && (v.d.kind === 'water' || S.dyn)) { v.x += p.x - ox; v.z += p.z - oz; hitS = S; } }
    if (hitS) {
      const sp = Math.abs(v.speed || 0);
      if (sp > 4) { sfx.bump(); if (G.t - toldSolid > 20) { toldSolid = G.t; ui.toast('💥 CLANG!', `That's ${Math.round(hitS.L)} m of solid steel: the ${hitS.name}. ${hitS.dyn ? '' : 'Look for the pilot ladder on its port side to climb aboard.'}`, 3500); } }
      if (v.d.kind !== 'water' && sp > 30) player.hurt?.(25, 'crash');
      v.speed *= -0.2; v.vx = (v.vx || 0) * -0.2; v.vz = (v.vz || 0) * -0.2; if (v.d.kind !== 'water') v.throttle = 0;
    }
  } else if (!v && player.y < 3) collideHulls(player, 0.45, player.y);
  // the wheelhouse: first visit
  for (const S of SHIPS) if (!S.dyn && S.bridgeAt && !player.vehicle && Math.abs(player.y - S.BY) < 1.5 && Math.hypot(player.x - S.bridgeAt[0], player.z - S.bridgeAt[1]) < 6 && !S.sawBridge) {
    S.sawBridge = true; ui.toast(`🧭 On the bridge of the ${S.name}`, 'Radar, ECDIS charts, a wheel the size of a dinner plate (it\'s mostly autopilot). The view down the deck is enormous.', 4500); discover('shipbridge');
  }
  houseMat && (houseMat.emissiveIntensity = bridgeMat.emissiveIntensity = (G.night || 0) * 0.9);
  if (cat) { cat.t += dt; cat.m.position.set(cat.x + Math.sin(cat.t * 0.3) * 2.5, cat.y, cat.z); cat.m.rotation.y = Math.cos(cat.t * 0.3) > 0 ? 1.57 : -1.57; if (!cat.seen && Math.hypot(player.x - cat.m.position.x, player.z - cat.m.position.z) < 6 && Math.abs(player.y - cat.y) < 2) { cat.seen = true; ui.toast('🐈 The ship\'s cat', 'Bosun, a ginger tom, has sailed around the world four times. He inspects your shoes and leaves, unimpressed.', 4500); discover('shipcat'); } }
  updatePilotRun(dt);
}
function initCrew() {
  const st = SHIPS.filter(s => !s.dyn && s.anchored); captain = { ship: null };
  if (st.length) {
    const S = st[0]; const h = makeHuman({ ...newLook(), shirt: '#f4f4f0', pants: '#1d2a44', hat: '#1d2a44' });
    const [x, z] = toW(S, 1.5, S.zh0 + 3.8); h.grp.position.set(x, S.BY, z); h.grp.rotation.y = S.yaw; scene.add(h.grp); captain = { ship: S, x, z };
  }
  if (st.length > 1) {
    const S = st[1], [x, z] = toW(S, 0, S.zh0 - 6);
    const m = new THREE.Mesh(bake([[new THREE.SphereGeometry(1, 10, 8), '#d97a2b', 0, 0.22, 0, 0.16, 0.13, 0.28], [new THREE.SphereGeometry(1, 10, 8), '#d97a2b', 0, 0.32, -0.27, 0.1, 0.09, 0.1], [new THREE.ConeGeometry(1, 1, 4), '#c0661f', 0.05, 0.43, -0.29, 0.03, 0.06, 0.03], [new THREE.ConeGeometry(1, 1, 4), '#c0661f', -0.05, 0.43, -0.29, 0.03, 0.06, 0.03], [CYL6, '#d97a2b', 0, 0.3, 0.32, 0.025, 0.3, 0.025, 0.7, 0, 0], ...[[-0.07, -0.18], [0.07, -0.18], [-0.07, 0.18], [0.07, 0.18]].map(([lx, lz]) => [CYL6, '#c0661f', lx, 0.08, lz, 0.025, 0.16, 0.025])]), VC);
    m.castShadow = true; scene.add(m); cat = { m, x, z, y: S.F + 0.02, t: 0 };
  }
  // the pilot boat desk: at the foot of the CRAB Park pier (the real pilot boats leave from the inner harbour)
  const [px, pz] = [1217, -350]; let hx = px, hz = pz;   // the CRAB Park pier's shore end (OSM "CRAB Park Pier")
  for (let r = 0; r < 120; r += 3) { let ok = false; for (let a = 0; a < 6.28 && !ok; a += 0.3) { const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r; if (!isWater(x, z) && isWater(x + Math.cos(a) * 14, z + Math.sin(a) * 14)) { hx = x; hz = z; ok = true; } } if (ok) break; }
  const hy = walkY(hx, hz), host = makeHuman({ ...newLook(), shirt: '#f07a1a', pants: '#1d2a44' }); host.grp.position.set(hx, hy, hz); scene.add(host.grp);
  pilotHost = { x: hx, z: hz, h: host };
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.8), new THREE.MeshBasicMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 86; const g = c.getContext('2d'); g.fillStyle = '#f07a1a'; g.fillRect(0, 0, 256, 86); g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.fillText('PILOT BOAT', 128, 40); g.font = '20px Arial'; g.fillText('jobs · ask here', 128, 70); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(), side: THREE.DoubleSide }));
  sign.position.set(hx + 1.6, hy + 2.2, hz); scene.add(sign);
}
export const _cargo = { SHIPS, collideHulls, startPilotRun, get job() { return job; }, get pilotHost() { return pilotHost; }, climbUp: S => { climbUp(S); } };
