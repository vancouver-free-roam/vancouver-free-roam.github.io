// The Port of Vancouver on Burrard Inlet, rebuilt from Dav's photos + OpenStreetMap (2026-11-30):
//  - Centerm (DP World, at the foot of Main–Clark) and Vanterm (east, between the Alliance Grain and Viterra Pacific grain
//    terminals): level paved terminals (portflat.js flattens the ground), concrete quay walls with fenders, bollards and
//    crane rails, orange-red ship-to-shore gantry cranes (A-frame legs, boom, apex, stays, machinery house, cab) — booms
//    lowered over a berthed container ship, raised where no ship is in. The cranes at a ship WORK: trolley out, spreader
//    down, box up, over to a yard truck, and back.
//  - container yards: blocks of stacks (1–5 high) in the real colour mix (maroon / rust leasing boxes, orange, grey-blue,
//    green, magenta …, parody line names), rubber-tyred gantries over the blocks, white slot lines, high-mast light towers
//    that glow at night, yard trucks driving loops, double-stack well-car trains in the CPKC yard
//  - grain terminals (Alliance, Viterra, Cascadia; Richardson, Cargill, Neptune on the North Shore): the 240 OSM silos as
//    tall slipformed concrete cylinders, headhouses, conveyor galleries, shiploader towers on the piers
//  - surprises: a stowaway raccoon in an open container at Centerm (E), crane operators who flash their lights and wave
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, scene, clamp, R, pick, hash2, tapped, depthBias, toXZ } from './core.js';
import { isWater, groundY } from './terrain.js';
import { buildings, bldGrid, addFlatSurface, addDeck, buildingAt, nearestRoad } from './city.js';
import { setColliders } from './colliders.js';
import { bake, BX } from './tint.js';
import { containerMesh, pickRow, CONT } from './containers.js';
import { cargoShip, placeShip, beam } from './cargoships.js';
import { PORT_FLAT } from './portflat.js';
import { PORTDATA } from './portdata.js';
import { ui } from './ui.js';
import { discover } from './missions.js';
import { sfx, beep } from './sound.js';

const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }); VC.customProgramCacheKey = () => 'port-vc';
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const box = (col, x, y, z, sx, sy, sz, ry = 0) => [BX, col, x, y, z, sx, sy, sz, 0, ry, 0];
const cyl = (col, x, y, z, r, h, rx = 0, rz = 0) => [CYL, col, x, y, z, r, h, r, rx, 0, rz];
const pip = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (((p[i + 1] > z) !== (p[j + 1] > z)) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
const glowMat = new THREE.MeshBasicMaterial({ color: '#3a3a36' });   // lamp faces: dark by day, bright at night (updatePort)
const _o = new THREE.Object3D(), _m = new THREE.Matrix4();

// ---------- berths: find the real quay edge along a rough line ----------
function refineBerth(a, b) {
  let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
  let nx = -dz, nz = dx; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  let wet = 0; for (let k = 20; k <= 60; k += 10) wet += isWater(mx + nx * k, mz + nz * k) ? 1 : 0, wet -= isWater(mx - nx * k, mz - nz * k) ? 1 : 0;
  if (wet < 0) { nx = -nx; nz = -nz; }
  const S = [];
  for (let t = 0; t <= L; t += 6) {
    const qx = a[0] + dx * t, qz = a[1] + dz * t; let prev = isWater(qx - nx * 70, qz - nz * 70);
    for (let s = -69; s < 90; s += 1) { const w = isWater(qx + nx * s, qz + nz * s); if (w && !prev) { S.push([t, s]); break; } prev = w; }
  }
  if (S.length < 4) return null;
  const off = S.map(s => s[1]).sort((p, q) => p - q)[Math.floor(S.length / 2)], ok = S.filter(s => Math.abs(s[1] - off) < 7);
  const t0 = Math.min(...ok.map(s => s[0])), t1 = Math.max(...ok.map(s => s[0]));
  const ax = a[0] + dx * t0 + nx * off, az = a[1] + dz * t0 + nz * off;
  return { ax, az, dx, dz, nx, nz, len: t1 - t0, at: (t, s = 0) => [ax + dx * t + nx * s, az + dz * t + nz * s] };
}

// ---------- the ship-to-shore gantry crane (local: x along the quay, -z toward the water, y up from the quay) ----------
const TOP = 46, ZW = -15.25, ZL = 15.25, HY = TOP + 2.6, OUT = 58, BACK = 22;
const RED = '#d4502a', RED2 = '#b9431f', WH = '#e2e0da', YEL = '#e9c41d', DK = '#36393c';
function stsGeo(upAngle) {
  const P = [];
  for (const x of [-9, 9]) {
    for (const z of [ZW, ZL]) {
      P.push(box(DK, x, 0.9, z, 9, 1.8, 2.6), box('#1d1d1d', x - 3, 0.7, z, 1.4, 1.4, 2.8), box('#1d1d1d', x + 3, 0.7, z, 1.4, 1.4, 2.8));   // bogies + wheels
      P.push(box(RED, x, 2.6, z, 4, 1.6, 2.2), box(RED, x, TOP / 2 + 2, z, 1.9, TOP - 2, 1.9));                                       // sill + leg
    }
    P.push(box(RED, x, 14, 0, 1.4, 1.8, ZL - ZW), beam([x, 15, ZL], [x, TOP - 1, ZW + 3], 1.2, RED2), beam([x, 15, ZW], [x, 30, 0], 0.9, RED2));   // side frame: portal tie + diagonals
    for (let k = 0; k < 11; k++) P.push(beam([x + 1.6, 3 + k * 3.8, ZL + (k % 2 ? 1.6 : -1.6)], [x + 1.6, 3 + (k + 1) * 3.8, ZL + (k % 2 ? -1.6 : 1.6)], 0.12, YEL));   // stair tower zig-zag
  }
  for (const z of [ZW, ZL]) P.push(box(RED, 0, TOP, z, 20, 2.4, 2.4));
  P.push(box(RED, 0, 30, ZL, 18, 1.4, 1.4));
  for (const x of [-4.6, 4.6]) P.push(box(RED, x, HY, (ZW + ZL + BACK) / 2, 1.5, 3.4, ZL - ZW + BACK));                              // trolley girders over the legs + backreach
  // apex A-frame + backstays
  for (const x of [-4.6, 4.6]) { const ax = x * 0.65; P.push(beam([x, HY + 1.7, ZL - 2], [ax, 79, 1.5], 1.3, RED), beam([x, HY + 1.7, ZW + 2], [ax, 79, 1.5], 1.3, RED), beam([ax, 79, 1.5], [x, HY + 1.7, ZL + BACK - 1], 0.32, '#5a5d60')); }
  P.push(box(RED, 0, 79.4, 1.5, 7.5, 1.6, 2), box(WH, 0, 81, 1.5, 2.2, 1.6, 2.2));
  // machinery house on the backreach, electrical room, operator cab under the girders (the moving one hangs from the trolley)
  P.push(box(WH, 0, HY + 4.9, ZL + BACK - 7, 12, 6.4, 13), box('#9ea2a4', 0, HY + 8.3, ZL + BACK - 7, 12.4, 0.5, 13.4), box('#bcbfc0', 0, HY + 2.6, ZL + BACK - 7, 10, 1.2, 12));
  for (const x of [-6.05, 6.05]) for (let k = 0; k < 4; k++) P.push(box('#5b6670', x, HY + 5.6, ZL + BACK - 12 + k * 3, 0.05, 1.2, 1.8));
  // walkway rails (yellow) on the girders
  for (const x of [-5.5, 5.5]) P.push(box(YEL, x, HY + 2.3, (ZW + ZL + BACK) / 2, 0.06, 0.06, ZL - ZW + BACK));
  // the boom (built around its hinge, then lowered over the water or raised up)
  const B = [];
  for (const x of [-4.6, 4.6]) { B.push(box(RED, x, 0, -OUT / 2, 1.5, 3.4, OUT), box(YEL, x * 1.2, 2.3, -OUT / 2, 0.06, 0.06, OUT)); }
  for (let k = 1; k * 7 < OUT; k++) B.push(box(RED2, 0, -1.4, -k * 7, 9.2, 0.5, 0.5), box(RED2, 0, 1.4, -k * 7, 9.2, 0.4, 0.4));
  B.push(box(RED, 0, 0, -OUT, 10, 3.6, 1.2), box(WH, 0, 2.3, -OUT + 1, 3, 1.4, 2));
  const boom = bake(B, 0.05), M = new THREE.Matrix4().makeTranslation(0, HY, ZW - 1).multiply(new THREE.Matrix4().makeRotationX(upAngle)); boom.applyMatrix4(M);
  // forestays from the apex to the boom
  const v3 = new THREE.Vector3();
  for (const x of [-4.6, 4.6]) for (const zz of [-24, -46]) { v3.set(x, 1.6, zz).applyMatrix4(new THREE.Matrix4().makeRotationX(upAngle)).add(new THREE.Vector3(0, HY, ZW - 1)); P.push(beam([x * 0.65, 79, 1.5], [v3.x, v3.y, v3.z], 0.3, '#5a5d60')); }
  return mergeGeometries([bake(P, 0.05), boom]);
}
// lamps on a crane (for the night glow), in the same local frame
function stsLamps(upAngle) {
  const L = [[0, TOP - 1.4, ZW], [0, TOP - 1.4, ZL], [-9, 30, ZL + 1.3], [9, 30, ZL + 1.3], [0, 82, 1.5]];
  const M = new THREE.Matrix4().makeTranslation(0, HY, ZW - 1).multiply(new THREE.Matrix4().makeRotationX(upAngle)), v = new THREE.Vector3();
  for (const zz of [-10, -25, -40, -55]) { v.set(0, -1.9, zz).applyMatrix4(M); L.push([v.x, v.y, v.z]); }
  return L;
}

// ---------- state ----------
export const PORT = { terms: [], cranes: [], ships: [], moverEnd: null };
const active = [];    // working cranes: {c, ship, ph, T}
const trucks = [];    // yard trucks driving loops
let craneTrolley = null, craneSpreader = null, craneRope = null, craneBox = null, truckMesh = null, truckBoxes = null;
let raccoon = null, lampMats = [];
const yardRecs = [];

function addRec(p, base, top, name) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, sx = 0, sz = 0; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); sx += p[i]; sz += p[i + 1]; }
  const rec = { p: new Float32Array(p), top, base, x: sx / (p.length / 2), z: sz / (p.length / 2), name, h: top - base, x0, z0, x1, z1, ship: true }; buildings.push(rec); bldGrid.addBox(x0, z0, x1, z1, rec); return rec;
}
const rect = (cx, cz, ux, uz, hl, hw) => [cx - ux * hl - uz * hw, cz - uz * hl + ux * hw, cx + ux * hl - uz * hw, cz + uz * hl + ux * hw, cx + ux * hl + uz * hw, cz + uz * hl - ux * hw, cx - ux * hl + uz * hw, cz - uz * hl - ux * hw];

// ---------- concrete paving over the terminal + white slot lines ----------
function concreteTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#8f8d87'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const v = 120 + Math.random() * 40; g.fillStyle = `rgba(${v},${v - 2},${v - 6},0.35)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(60,58,54,${0.03 + Math.random() * 0.05})`; g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 14, 4 + Math.random() * 8, Math.random() * 3, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(50,48,44,0.55)'; g.fillRect(0, 0, 256, 2); g.fillRect(0, 0, 2, 256); g.fillRect(0, 127, 256, 1); g.fillRect(127, 0, 1, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
let paveMat = null;
function pave(F) {
  const C = 5, P = [], U = [], y = F.y + 0.06;
  for (let x = F.x0; x < F.x1; x += C) for (let z = F.z0; z < F.z1; z += C) {
    const cx = x + C / 2, cz = z + C / 2; if (!pip(cx, cz, F.p)) continue;
    if (isWater(x, z) || isWater(x + C, z) || isWater(x, z + C) || isWater(x + C, z + C)) continue;
    P.push(x, y, z, x, y, z + C, x + C, y, z + C, x, y, z, x + C, y, z + C, x + C, y, z);
    U.push(x / 12, z / 12, x / 12, (z + C) / 12, (x + C) / 12, (z + C) / 12, x / 12, z / 12, (x + C) / 12, (z + C) / 12, (x + C) / 12, z / 12);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, paveMat); m.receiveShadow = true; scene.add(m);
}
function ensurePaveMat() { if (!paveMat) { paveMat = new THREE.MeshStandardMaterial({ map: concreteTex(), roughness: 0.92 }); depthBias(paveMat, 0.00012); } }

// ---------- quay wall, fenders, bollards, crane rails, apron ----------
function quay(B, Q, parts, lines) {
  const W0 = 4.5;   // wall line: just out into the water (covers the terrain's shoreline ramp)
  const [ax, az] = B.at(0, W0), [bx, bz] = B.at(B.len, W0), mx = (ax + bx) / 2, mz = (az + bz) / 2, yaw = Math.atan2(B.dx, B.dz);
  parts.push([BX, '#8b8780', mx, Q - 4.5, mz, 1.4, 9.2, B.len, 0, yaw, 0]);                    // the wall face
  parts.push([BX, '#a3a099', mx - B.nx * 0.2, Q + 0.12, mz - B.nz * 0.2, 1.8, 0.24, B.len, 0, yaw, 0]);   // cope edge
  // apron slab from the wall back 46 m (flat, walkable), crane rails, a yellow safety line
  const [cx, cz] = B.at(B.len / 2, W0 - 23);
  parts.push([BX, '#94918a', cx, Q - 0.15, cz, 46, 0.42, B.len, 0, yaw, 0]);
  addFlatSurface(rect(cx, cz, B.dx, B.dz, B.len / 2, 23), Q + 0.06);
  for (const s of [W0 - 2.5, W0 - 2.5 - 30.5]) { const [rx, rz] = B.at(B.len / 2, s); parts.push([BX, '#2c2d2e', rx, Q + 0.09, rz, 0.5, 0.1, B.len, 0, yaw, 0]); }
  { const [rx, rz] = B.at(B.len / 2, W0 - 6); lines.push([BX, '#e0c02a', rx, Q + 0.075, rz, 0.25, 0.02, B.len, 0, yaw, 0]); }
  for (let t = 6; t < B.len - 4; t += 13) {
    const [fx, fz] = B.at(t, W0 + 0.85); parts.push([CYL, '#151515', fx, Q - 1.6, fz, 0.6, 2.6, 0.6, 0, 0, 0]);   // fenders
    if ((t / 13 | 0) % 2 === 0) { const [px, pz] = B.at(t, W0 - 1.1); parts.push(cyl('#2d2f31', px, Q + 0.4, pz, 0.32, 0.8), cyl('#2d2f31', px, Q + 0.85, pz, 0.45, 0.12)); }   // bollards
  }
}

// ---------- container yard ----------
function yard(F, B, Q, conts, lines, rtgs, towers, recs) {
  // grid aligned with the main berth: s = along the quay, t = inland from the wall
  const ux = B.dx, uz = B.dz, vx = -B.nx, vz = -B.nz, [ox, oz] = B.at(0, 4.5);
  const BAY = 12.8, ROWW = 2.6, NROW = 6, BLOCK_T = NROW * ROWW, LANE = 14, BAYS = 10;
  const sMin = -800, sMax = 1600, t0 = 52;
  const free = (x, z) => pip(x, z, F.p) && !isWater(x, z) && !isWater(x + 8, z) && !isWater(x - 8, z) && !isWater(x, z + 8) && !isWater(x, z - 8) && !buildingAt(x, z) && Math.abs(groundY(x, z) - Q) < 0.8 && !(nearestRoad(x, z, 12, r => r.t <= 6)?.d < 7);
  let blockN = 0;
  for (let t = t0; t < t0 + 700; t += BLOCK_T + LANE) {
    for (let s = sMin; s < sMax; s += BAYS * BAY + LANE) {
      let any = false; const heights = [];
      for (let b = 0; b < BAYS; b++) for (let r = 0; r < NROW; r++) {
        const ss = s + (b + 0.5) * BAY, tt = t + (r + 0.5) * ROWW, x = ox + ux * ss + vx * tt, z = oz + uz * ss + vz * tt;
        if (!free(x, z)) { heights.push(-1); continue; }
        any = true; const hv = hash2(blockN * 31 + b, r * 7 + 3), base = 1 + Math.floor(hash2(blockN, b >> 2) * 4.2);
        const n = hv < 0.07 ? 0 : clamp(base + (hv > 0.8 ? 1 : hv < 0.25 ? -1 : 0), 1, 5); heights.push(n);
        const yaw = Math.atan2(ux, uz), twenty = hash2(b * 13 + blockN, r) < 0.22;
        for (let k = 0; k < n; k++) {
          const row = pickRow(hash2(x * 3 + k, z * 7 - k)), y = Q + 0.08 + k * CONT.H;
          if (twenty && k === n - 1) for (const off of [-3.05, 3.05]) conts.push({ x: x + ux * off, y, z: z + uz * off, yaw, row: pickRow(hash2(x + off, z * 3 + k)), len: 0.5 });
          else conts.push({ x, y, z, yaw, row, len: 1 });
        }
      }
      if (!any) continue;
      blockN++;
      // slot lines round the block + collision / walk-on-top recs per row (in runs of 5 bays)
      const cs = s + BAYS * BAY / 2, ct = t + BLOCK_T / 2, bx = ox + ux * cs + vx * ct, bz = oz + uz * cs + vz * ct, yaw = Math.atan2(ux, uz);
      for (const sg of [-1, 1]) { lines.push([BX, '#e8e6df', bx + vx * sg * (BLOCK_T / 2 + 0.4), Q + 0.075, bz + vz * sg * (BLOCK_T / 2 + 0.4), 0.18, 0.02, BAYS * BAY, 0, yaw, 0]); }
      for (let r = 0; r < NROW; r++) for (let h = 0; h < 2; h++) {
        let top = -1; for (let b = h * 5; b < h * 5 + 5; b++) top = Math.max(top, heights[b * NROW + r]); if (top <= 0) continue;
        const ss = s + (h * 5 + 2.5) * BAY, tt = t + (r + 0.5) * ROWW, x = ox + ux * ss + vx * tt, z = oz + uz * ss + vz * tt;
        recs.push([rect(x, z, ux, uz, 2.5 * BAY - 0.2, 1.2), Q, Q + 0.08 + top * CONT.H]);
      }
      // a rubber-tyred gantry over every other block (spans the 6 rows + the truck lane beside them)
      if (blockN % 2 === 0) { const sp = s + BAY * (2 + hash2(blockN, 9) * 6), tc = t + BLOCK_T / 2 + 2.6, x = ox + ux * sp + vx * tc, z = oz + uz * sp + vz * tc; rtgs.push([x, z, yaw, Q]); }
    }
    // light tower in the lane after every band of blocks
    for (let s = sMin; s < sMax; s += 150) { const tt = t + BLOCK_T + LANE / 2, x = ox + ux * s + vx * tt, z = oz + uz * s + vz * tt; if (free(x, z)) towers.push([x, z, Q]); }
  }
  return { ux, uz, vx, vz, ox, oz };
}
function rtgGeo() {
  const P = [], H = 21, Wd = 23.5, Ld = 11, G2 = '#c9cccd', YL = '#f0c419';
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) { P.push(box(G2, sx * Wd / 2, H / 2 + 1.2, sz * Ld / 2, 1.2, H - 1, 1.2)); for (const dz of [-0.9, 0.9]) P.push(cyl('#161616', sx * Wd / 2, 0.75, sz * Ld / 2 + dz, 0.75, 0.6, 0, Math.PI / 2)); }
    P.push(box(G2, sx * Wd / 2, 1.6, 0, 1.4, 1.2, Ld + 1.6), box(G2, sx * Wd / 2, H, 0, 1.6, 1.8, Ld + 1.6));
    P.push(beam([sx * Wd / 2, 2.4, -Ld / 2], [sx * Wd / 2, H - 1, Ld / 2], 0.25, YL));
  }
  for (const sz of [-1, 1]) P.push(box(G2, 0, H + 0.2, sz * Ld / 2, Wd + 1.6, 2.2, 1.4), box(YL, 0, H + 1.6, sz * (Ld / 2 + 0.6), Wd + 1.6, 0.06, 0.06));
  P.push(box('#e9e9e4', -Wd / 2 + 2.2, H - 2.6, Ld / 2 - 0.5, 3, 3, 2.6), box('#e9e9e4', Wd / 2 - 1.6, 4, Ld / 2 + 1.2, 2.4, 3.4, 2));   // engine house, trolley cab
  P.push(box('#9ea2a4', 3, H - 0.9, 0, 5, 1.6, 4), box(YL, 3, H - 6, 0, 2.6, 0.5, 12));   // trolley + spreader parked
  P.push(box('#2b4f7e', 0, H + 0.2, Ld / 2 + 0.72, 6, 1.2, 0.05));   // DP-blue name board
  return bake(P, 0.04);
}
function towerGeo() { return bake([cyl('#9a9c9e', 0, 17, 0, 0.45, 34), cyl('#9a9c9e', 0, 0.6, 0, 0.9, 1.2), box('#6f7274', 0, 34.6, 0, 5.4, 0.4, 2.2), box(YEL, 0, 35.2, 0, 5.4, 0.06, 0.06)], 0.04); }
function truckGeo() {   // yard tractor (DP yellow) + skeletal chassis
  return bake([box('#e8b923', 0, 1.6, -5.2, 2.4, 1.6, 3.6), box('#f0c64a', 0, 2.8, -5.8, 2.2, 1.4, 2.2), box('#223', 0, 2.9, -6.92, 2.0, 0.8, 0.05), box('#3a3a3a', 0, 1.0, 1.2, 2.3, 0.35, 12.4),
    ...[-6.2, -4.3, 4.8, 6.0].flatMap(z => [cyl('#151515', -1.1, 0.55, z, 0.55, 0.45, 0, Math.PI / 2), cyl('#151515', 1.1, 0.55, z, 0.55, 0.45, 0, Math.PI / 2)]), cyl('#5c5c5c', 0.9, 3.4, -4.4, 0.08, 1.8)], 0.05);
}
// double-stack well car (one 40 ft below, one on top) and a locomotive
function wellGeo() { return bake([box('#5b2c22', 0, 0.9, 0, 2.7, 0.6, 20), box('#5b2c22', 1.25, 1.6, 0, 0.2, 1.6, 18), box('#5b2c22', -1.25, 1.6, 0, 0.2, 1.6, 18), box('#2a2a2a', 0, 0.45, -8.5, 2.2, 0.5, 2.6), box('#2a2a2a', 0, 0.45, 8.5, 2.2, 0.5, 2.6)], 0.06); }
function locoGeo() { return bake([box('#b8202b', 0, 2.6, 0, 3.1, 3.4, 21), box('#b8202b', 0, 4.4, -7.6, 3.0, 1.6, 4.4), box('#1b1b1b', 0, 4.6, -9.82, 2.6, 0.7, 0.05), box('#f2c230', 0, 2.2, -10.52, 3.12, 0.5, 0.05), box('#d9d9d9', 0, 4.45, 2, 2.6, 0.3, 9), box('#2a2a2a', 0, 0.6, -7, 2.6, 1.0, 4), box('#2a2a2a', 0, 0.6, 7, 2.6, 1.0, 4)], 0.05); }

function instanced(geo, mat, list, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); m.count = list.length;
  list.forEach((M, i) => m.setMatrixAt(i, M)); m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m;
}
const mat4 = (x, y, z, yaw, s = 1) => { _o.position.set(x, y, z); _o.rotation.set(0, yaw, 0); _o.scale.set(s, s, s); _o.updateMatrix(); return _o.matrix.clone(); };

// ---------- grain terminals: silos, headhouses, conveyors, shiploaders ----------
function grain() {
  const silos = [], heads = [], conv = [], colls = [];
  for (const s of PORTDATA.silos) {
    const p = s.p, n = p.length / 2; let cx = 0, cz = 0; for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; } cx /= n; cz /= n;
    let r = 0; for (let i = 0; i < p.length; i += 2) r += Math.hypot(p[i] - cx, p[i + 1] - cz); r = clamp(r / n, 2.5, 12);
    const g = groundY(cx, cz), h = s.h || clamp(18 + r * 2.6, 24, 40);
    silos.push({ x: cx, z: cz, r, g, h });
    const b = buildingAt(cx, cz); if (b && !b.ship && b.top < g + h) b.top = g + h;   // the existing low OSM footprint becomes full height for collisions
  }
  // group silos into clusters (≤ 16 m apart); each cluster gets a tall headhouse at its end nearest the water + roof gallery
  const seen = new Set();
  for (let i = 0; i < silos.length; i++) {
    if (seen.has(i)) continue; const cl = [i]; seen.add(i);
    for (let k = 0; k < cl.length; k++) for (let j = 0; j < silos.length; j++) if (!seen.has(j) && Math.hypot(silos[j].x - silos[cl[k]].x, silos[j].z - silos[cl[k]].z) < 16) { seen.add(j); cl.push(j); }
    if (cl.length < 6) continue;
    let best = null, bw = 1e9, top = 0; for (const j of cl) { const s = silos[j]; top = Math.max(top, s.g + s.h); let d = 0; for (let a = 0; a < 6.28; a += 0.8) for (let q = 20; q < 400; q += 20) if (isWater(s.x + Math.cos(a) * q, s.z + Math.sin(a) * q)) { d = q; break; } if (d && d < bw) { bw = d; best = s; } }
    best ||= silos[cl[0]];
    let sx = 0, sz = 0; for (const j of cl) { sx += silos[j].x; sz += silos[j].z; } sx /= cl.length; sz /= cl.length;
    const dx = best.x - sx, dz = best.z - sz, dl = Math.hypot(dx, dz) || 1, hx = best.x + dx / dl * 14, hz = best.z + dz / dl * 14, hg = groundY(hx, hz);
    if (isWater(hx, hz)) continue;
    heads.push({ x: hx, z: hz, g: hg, h: top - hg + 24, yaw: Math.atan2(dx, dz) });
    conv.push([[sx, top + 2.5, sz], [best.x, top + 2.5, best.z]]);
  }
  for (const c of PORTDATA.conveyors) { const p = c.p; if (p.length < 4) continue; for (let i = 0; i + 3 < p.length; i += 2) { const g0 = groundY(p[i], p[i + 1]), g1 = groundY(p[i + 2], p[i + 3]); conv.push([[p[i], Math.max(g0, 0.5) + 16, p[i + 1]], [p[i + 2], Math.max(g1, 0.5) + 16, p[i + 3]]]); } }
  // silos: instanced slipformed concrete cylinders with a roof cap
  const sm = new THREE.MeshStandardMaterial({ color: '#d4d0c6', roughness: 0.9 }), cap = new THREE.MeshStandardMaterial({ color: '#b7b3aa', roughness: 0.9 });
  const sg = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0), cg = new THREE.CylinderGeometry(1, 1, 0.02, 16).translate(0, 1, 0);
  const sil = new THREE.InstancedMesh(sg, sm, silos.length), cps = new THREE.InstancedMesh(cg, cap, silos.length), c = new THREE.Color();
  silos.forEach((s, i) => { _o.position.set(s.x, s.g - 0.5, s.z); _o.rotation.set(0, 0, 0); _o.scale.set(s.r, s.h + 0.5, s.r); _o.updateMatrix(); sil.setMatrixAt(i, _o.matrix); cps.setMatrixAt(i, _o.matrix); sil.setColorAt(i, c.setHSL(0.11, 0.06, 0.74 + hash2(i, 3) * 0.08)); colls.push({ x: s.x, z: s.z, r: s.r, top: s.g + s.h }); });
  sil.castShadow = cps.castShadow = true; sil.receiveShadow = true; sil.computeBoundingSphere(); cps.computeBoundingSphere(); scene.add(sil, cps);
  // headhouses (tall concrete towers with a window band and a top penthouse)
  const P = [];
  for (const h of heads) { const ry = h.yaw; P.push([BX, '#cfcbc1', h.x, h.g + h.h / 2, h.z, 14, h.h, 16, 0, ry, 0], [BX, '#bdb8ad', h.x, h.g + h.h + 3, h.z, 10, 6, 11, 0, ry, 0], [BX, '#4d5760', h.x, h.g + h.h * 0.82, h.z, 14.1, 1.0, 16.1, 0, ry, 0]); colls.push({ x: h.x, z: h.z, r: 8.5, top: h.g + h.h + 6 }); }
  // conveyor galleries (corrugated grey boxes) on trestles
  for (const [a, b] of conv) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 2) continue;
    P.push(beam(a, b, 3.2, '#b9bab4', BX, 2.6));
    for (let t = 0; t <= L; t += 28) { const f = t / L, x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f, y = a[1] + (b[1] - a[1]) * f, g = isWater(x, z) ? -1 : groundY(x, z); if (y - g > 3) P.push(box('#8d8f8c', x, (y + g) / 2, z, 0.9, y - g, 0.9)); }
  }
  // shiploader towers along the grain piers (the long thin OSM pier areas in front of each terminal)
  const PIERS = [[2962, -708, 2985, -442], [3735, -696, 3757, -488], [3824, -682, 3849, -396], [6138, -985, 6514, -873], [4311, -2528, 4585, -2361], [5173, -2259, 5360, -2042]];
  for (const [x0, z0, x1, z1] of PIERS) {
    const along = (x1 - x0) > (z1 - z0), Ld = along ? x1 - x0 : z1 - z0;
    for (let t = 30; t < Ld - 20; t += 70) {
      const x = along ? x0 + t : (x0 + x1) / 2, z = along ? (z0 + z1) / 2 : z0 + t;
      P.push(box('#d7d5cf', x, 12, z, 7, 24, 7), box('#a5a7a4', x, 25, z, 8, 2.4, 8));
      const ox = along ? 0 : -1, oz = along ? -1 : 0;   // boom out over the water toward the inlet
      P.push(beam([x, 23, z], [x + ox * 30, 19, z + oz * 30], 2.2, '#c8c6be'), beam([x + ox * 30, 19, z + oz * 30], [x + ox * 30, 9, z + oz * 30], 0.9, '#7d7f7c'));
      colls.push({ x, z, r: 4.5, top: 26 });
    }
  }
  if (P.length) { const m = new THREE.Mesh(bake(P, 0.05), VC); m.castShadow = m.receiveShadow = true; scene.add(m); }
  setColliders('grain', colls);
}

// ---------- rail: double-stack trains in the CPKC yard ----------
function rail() {
  const wells = [], locos = [], conts = [];
  for (const r of PORTDATA.rails) {
    const p = r.p; if (p.length < 6) continue;
    const pts = []; for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
    let L = 0; const acc = [0]; for (let i = 1; i < pts.length; i++) { L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); acc.push(L); }
    if (L < 180 || hash2(p[0] | 0, p[1] | 0) < 0.35) continue;
    const at = s => { let i = 1; while (i < acc.length - 1 && acc[i] < s) i++; const f = clamp((s - acc[i - 1]) / (acc[i] - acc[i - 1] || 1), 0, 1), a = pts[i - 1], b = pts[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[0] - a[0], b[1] - a[1])]; };
    const s0 = 20 + hash2(p[2] | 0, 7) * 60, s1 = L - 20 - hash2(p[3] | 0, 9) * 80; let k = 0;
    for (let s = s0; s < s1; s += 21.2, k++) {
      const [x, z, yaw] = at(s), g = groundY(x, z) + 0.35; if (isWater(x, z) || buildingAt(x, z)) continue;
      if (k === 0 && hash2(x | 0, z | 0) < 0.5) { locos.push(mat4(x, g, z, yaw)); continue; }
      wells.push(mat4(x, g, z, yaw));
      conts.push({ x, y: g + 0.75, z, yaw, row: pickRow(hash2(x, z)), len: 1 });
      if (hash2(z, x) > 0.25) conts.push({ x, y: g + 0.75 + CONT.H, z, yaw, row: pickRow(hash2(x * 2, z)), len: 1 });
    }
  }
  if (wells.length) instanced(wellGeo(), VC, wells);
  if (locos.length) instanced(locoGeo(), VC, locos);
  if (conts.length) containerMesh(conts, scene);
}

// ---------- build ----------
const BERTHS = {
  centerm: [
    { a: [1449, -801], b: [2047, -549], cranes: 5, ship: 300, up: [4] },
    { a: [1377, -831], b: [1300, -650], cranes: 2, up: [0, 1] },
    { a: [2056, -720], b: [2416, -568], cranes: 2, up: [0] },
  ],
  vanterm: [
    { a: [3070, -738], b: [3610, -578], cranes: 4, ship: 280, up: [3] },
    { a: [3108, -735], b: [3108, -470], cranes: 2, up: [0, 1] },
  ],
};
export function initPort() {
  ensurePaveMat();
  const geoDown = stsGeo(0), geoUp = stsGeo(1.38), lampDown = stsLamps(0), lampUp = stsLamps(1.38);   // rotX(+) lifts the boom tip (local -z) up
  const downM = [], upM = [], lamps = [], parts = [], lines = [], conts = [], rtgs = [], towers = [], recs = [];
  for (const F of PORT_FLAT) {
    pave(F); const term = { id: F.n, F, berths: [] }; PORT.terms.push(term);
    let main = null;
    for (const spec of BERTHS[F.n] || []) {
      const B = refineBerth(spec.a, spec.b); if (!B || B.len < 60) continue;
      term.berths.push(B); main ||= B; quay(B, F.y, parts, lines);
      // cranes, evenly along the berth; booms down over a ship, up otherwise
      const n = spec.cranes, yaw = Math.atan2(-B.nx, -B.nz);
      for (let i = 0; i < n; i++) {
        const t = spec.ship ? B.len * (0.18 + 0.64 * (i + 0.5) / n) : B.len * (i + 0.5) / n, [x, z] = B.at(t, 4.5 - 2.5 - 15.25), up = spec.up?.includes(i) || !spec.ship;
        const M = mat4(x, F.y + 0.06, z, yaw); (up ? upM : downM).push(M);
        for (const L of (up ? lampUp : lampDown)) { const v = new THREE.Vector3(...L).applyMatrix4(M); lamps.push(mat4(v.x, v.y, v.z, yaw)); }
        const c = { x, z, y: F.y + 0.06, yaw, up, B, t, term: F.n }; PORT.cranes.push(c);
        // legs are solid (4 round colliders), the portal between them is open (trucks drive through)
        for (const lx of [-9, 9]) for (const lz of [ZW, ZL]) recs.push(['leg', x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw), F.y + TOP]);
      }
      if (spec.ship) {   // a container ship alongside, starboard side to the quay
        const S = cargoShip('container', spec.ship, pick(['#1e4f8f', '#14365c', '#2a2d33', '#1b5e8a']), { load: R(0.7, 0.95) });
        const mid = B.len / 2, [sx, sz] = B.at(mid, 4.5 + 3 + S.W / 2);
        let yaw = Math.atan2(-B.dx, -B.dz); if (Math.cos(yaw) * -B.nx + -Math.sin(yaw) * -B.nz < 0) yaw += Math.PI;
        placeShip(S, sx, sz, yaw); S.berth = B; PORT.ships.push(S);
        // the gangway: from the apron up to the deck (ramp alongside the hull, then a landing onto the deck)
        const g0 = B.at(mid - 30, 4.5 - 7), g1 = B.at(mid - 16, 4.5 + 2.2), g2 = B.at(mid - 16, 4.5 + 3 + 1.1);
        addDeck(g0[0], g0[1], F.y + 0.06, g1[0], g1[1], S.F + 0.35, 1.1); addDeck(g1[0], g1[1], S.F + 0.35, g2[0], g2[1], S.F + 0.35, 1.1);
        parts.push(beam([g0[0], F.y + 0.3, g0[1]], [g1[0], S.F + 0.45, g1[1]], 1.4, '#b9bcbd', BX, 0.25), beam([g0[0], F.y + 1.3, g0[1]], [g1[0], S.F + 1.45, g1[1]], 0.06, YEL));
        parts.push(beam([g1[0], S.F + 0.45, g1[1]], [g2[0], S.F + 0.45, g2[1]], 1.4, '#b9bcbd', BX, 0.25));
        // mooring lines bow + stern
        for (const f of [-0.48, -0.4, 0.4, 0.48]) { const [qx, qz] = B.at(mid + f * S.L * 1.15, 4.5 - 1.1), [hx, hz] = B.at(mid + f * S.L * 0.92, 4.5 + 3.5); parts.push(beam([qx, F.y + 0.9, qz], [hx, S.F - 0.5, hz], 0.09, '#d8cfa8')); }
        for (let i = 0; i < n; i++) if (!spec.up?.includes(i)) active.push({ c: PORT.cranes[PORT.cranes.length - n + i], ship: S, ph: Math.random() * 60, T: 52 + Math.random() * 14 });
      }
    }
    if (main) { term.grid = yard(F, main, F.y, conts, lines, rtgs, towers, recs); term.main = main; }
  }
  PORT.moverEnd = PORT.terms[0]?.main ? PORT.terms[0].main.at(PORT.terms[0].main.len * 0.15, 260) : null;
  // draw
  if (downM.length) instanced(geoDown, VC, downM);
  if (upM.length) instanced(geoUp, VC, upM);
  const lampGeo = new THREE.BoxGeometry(1.4, 0.5, 1.0); lampMats.push(glowMat);
  if (lamps.length) instanced(lampGeo, glowMat, lamps, false);
  if (parts.length) { const m = new THREE.Mesh(bake(parts, 0.04), VC); m.castShadow = m.receiveShadow = true; scene.add(m); }
  if (lines.length) { const lm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }); depthBias(lm, 0.0002); const m = new THREE.Mesh(bake(lines, 0), lm); m.receiveShadow = true; scene.add(m); }
  if (conts.length) containerMesh(conts, scene);
  if (rtgs.length) instanced(rtgGeo(), VC, rtgs.map(([x, z, yaw, y]) => mat4(x, y + 0.06, z, yaw)));
  if (towers.length) { instanced(towerGeo(), VC, towers.map(([x, z, y]) => mat4(x, y, z, 0))); instanced(new THREE.BoxGeometry(5.2, 0.5, 1.9), glowMat, towers.map(([x, z, y]) => mat4(x, y + 34.3, z, 0)), false); }
  // collisions: crane legs + light towers + RTG legs (round), stacks (recs you can climb and stand on)
  const cols = [];
  for (const r of recs) { if (r[0] === 'leg') cols.push({ x: r[1], z: r[2], r: 1.3, top: r[3] }); else { addRec(r[0], r[1], r[2], 'containers'); addFlatSurface(r[0], r[2]); } }
  for (const [x, z, y] of towers) cols.push({ x, z, r: 0.6, top: y + 35 });
  for (const [x, z, yaw, y] of rtgs) for (const a of [-1, 1]) for (const b of [-1, 1]) { const lx = a * 11.75, lz = b * 5.5, yw = yaw; cols.push({ x: x + lx * Math.cos(yw) + lz * Math.sin(yw), z: z - lx * Math.sin(yw) + lz * Math.cos(yw), r: 1.0, top: y + 21 }); }
  setColliders('port', cols);
  // moving parts of the working cranes: trolley + cab, hoist ropes, spreader, the box it carries; and yard trucks
  const na = Math.max(1, active.length);
  craneTrolley = new THREE.InstancedMesh(bake([box('#c9ccce', 0, 0, 0, 7, 2.4, 8), box(WH, 0, -2.6, -2, 3, 2.8, 3.2), box('#26343e', 0, -2.4, -3.62, 2.8, 1.5, 0.05)], 0.03), VC, na);
  craneRope = new THREE.InstancedMesh(bake([box('#222', -1.1, -0.5, 0, 0.06, 1, 0.06), box('#222', 1.1, -0.5, 0, 0.06, 1, 0.06), box('#222', -1.1, -0.5, 1.2, 0.06, 1, 0.06), box('#222', 1.1, -0.5, 1.2, 0.06, 1, 0.06)], 0), VC, na);
  craneSpreader = new THREE.InstancedMesh(bake([box(YEL, 0, 0.3, 0, 2.5, 0.6, 12.2), box(YEL, 0, 0.9, 0, 1.6, 0.8, 3)], 0.03), VC, na);
  craneBox = containerMesh(active.map(() => ({ x: 0, y: -999, z: 0, yaw: 0, row: pickRow(Math.random()), len: 1 })), scene);
  for (const m of [craneTrolley, craneRope, craneSpreader, craneBox]) { m.count = active.length; m.frustumCulled = false; m.castShadow = true; scene.add(m); }
  // yard trucks: a loop along the apron lanes of each terminal, some carrying boxes
  const tg = truckGeo(); truckMesh = new THREE.InstancedMesh(tg, VC, 24); truckMesh.count = 0; truckMesh.frustumCulled = false; truckMesh.castShadow = true; scene.add(truckMesh);
  for (const term of PORT.terms) {
    const B = term.main; if (!B) continue;
    for (const lane of [12, 40]) for (let k = 0; k < 4; k++) trucks.push({ B, Q: term.F.y, lane, s: B.len * k / 4 + R(0, 40), v: R(5, 8) * (lane > 20 ? -1 : 1), box: Math.random() < 0.6 });
  }
  truckMesh.count = Math.min(24, trucks.length);
  truckBoxes = containerMesh(trucks.slice(0, 24).map(() => ({ x: 0, y: -999, z: 0, yaw: 0, row: pickRow(Math.random()), len: 1 })), scene); truckBoxes.frustumCulled = false;
  grain(); rail(); stowaway();
}

// ---------- surprises ----------
function stowaway() {
  const T = PORT.terms.find(t => t.id === 'centerm'); if (!T?.grid) return;
  const { ux, uz, vx, vz, ox, oz } = T.grid;
  for (let k = 0; k < 200; k++) {
    const s = 60 + k * 9, t = 52 + 15.6 + 3.2 + (k % 4) * 29.6, x = ox + ux * s + vx * t, z = oz + uz * s + vz * t;   // dropped in a lane beside a block
    if (!pip(x, z, T.F.p) || isWater(x, z) || buildingAt(x, z) || Math.abs(groundY(x, z) - T.F.y) > 0.5) continue;
    const yaw = Math.atan2(ux, uz), y = T.F.y + 0.08;
    const P = [[BX, '#7a2c24', 0, 1.3, 0, 2.44, 2.59, 6.06], [BX, '#0c0c0c', 0, 1.3, 3.035, 2.2, 2.35, 0.02], [BX, '#7a2c24', 1.5, 1.3, 3.6, 0.06, 2.4, 1.2, 0, 0.9, 0]];
    const coon = [[new THREE.SphereGeometry(1, 10, 8), '#77736c', 0, 0.28, 3.4, 0.2, 0.17, 0.3], [new THREE.SphereGeometry(1, 10, 8), '#8a857c', 0, 0.42, 3.7, 0.13, 0.12, 0.13], [BX, '#1b1b1b', 0, 0.45, 3.81, 0.2, 0.05, 0.03], [new THREE.ConeGeometry(1, 1, 5), '#4a4742', 0.07, 0.56, 3.66, 0.04, 0.08, 0.04], [new THREE.ConeGeometry(1, 1, 5), '#4a4742', -0.07, 0.56, 3.66, 0.04, 0.08, 0.04], [new THREE.CylinderGeometry(1, 1, 1, 8), '#3d3a35', 0, 0.3, 3.02, 0.07, 0.4, 0.07, 1.2, 0, 0]];
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; scene.add(g);
    g.add(new THREE.Mesh(bake(P, 0.05), VC)); const cm = new THREE.Mesh(bake(coon, 0.1), VC); g.add(cm);
    const c = Math.cos(yaw), sn = Math.sin(yaw); raccoon = { g, cm, x: x + 3.6 * sn, z: z + 3.6 * c, yaw, run: -1 };
    addRec(rect(x, z, Math.sin(yaw), Math.cos(yaw), 3.03, 1.22), y, y + 2.6, 'container'); return;
  }
}
let sawPort = false, waved = 0;
export function portPrompt(player) {
  if (raccoon && raccoon.run < 0 && !player.vehicle && Math.hypot(player.x - raccoon.x, player.z - raccoon.z) < 3.2) {
    if (tapped('KeyE')) { raccoon.run = 0; beep([900, 1300, 700], 0.08, 'square', 0.04, 0.05); ui.toast('🦝 A STOWAWAY!', 'A raccoon bolts out of the container, grabs a granola bar from your pocket and vanishes under the stacks. (Raccoons, rats and even snakes really do hitch rides in shipping containers — port inspectors find them every year.)', 6500); discover('stowaway'); }
    return '<kbd>E</kbd> 📦 This container door is open… look inside';
  }
  return '';
}
export function updatePort(dt, player) {
  const night = G.night || 0;
  glowMat.color.setRGB(0.23 + night * 2.2, 0.23 + night * 1.95, 0.21 + night * 1.5);
  // working cranes: trolley out over the ship, spreader down, box up, back over the truck lane, down, up, out again
  const near = PORT.terms.some(t => Math.hypot(player.x - (t.F.x0 + t.F.x1) / 2, player.z - (t.F.z0 + t.F.z1) / 2) < 5000);
  if (near && active.length) {
    active.forEach((A, i) => {
      A.ph = (A.ph + dt) % A.T; const f = A.ph / A.T, c = A.c, S = A.ship;
      const zShip = -26 - (i % 3) * 7, zQuay = -7.5, yTop = TOP - 3, yShip = S.F + 0.8 + 3 * CONT.H - c.y + CONT.H + 0.2, yTruck = 1.6 + CONT.H + 0.2;
      // phases: 0-.15 lower at the ship, .15-.3 lift, .3-.5 travel in, .5-.62 lower to the truck, .62-.75 lift, .75-1 travel out
      let z, h, carry;
      if (f < 0.15) { z = zShip; h = yTop + (yShip - yTop) * (f / 0.15); carry = false; }
      else if (f < 0.3) { z = zShip; h = yShip + (yTop - yShip) * ((f - 0.15) / 0.15); carry = true; }
      else if (f < 0.5) { const k = (f - 0.3) / 0.2, e = k * k * (3 - 2 * k); z = zShip + (zQuay - zShip) * e; h = yTop; carry = true; }
      else if (f < 0.62) { z = zQuay; h = yTop + (yTruck - yTop) * ((f - 0.5) / 0.12); carry = true; }
      else if (f < 0.75) { z = zQuay; h = yTruck + (yTop - yTruck) * ((f - 0.62) / 0.13); carry = false; }
      else { const k = (f - 0.75) / 0.25, e = k * k * (3 - 2 * k); z = zQuay + (zShip - zQuay) * e; h = yTop; carry = false; }
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), wx = c.x + z * sn, wz = c.z + z * cs;
      _o.rotation.set(0, c.yaw, 0); _o.scale.set(1, 1, 1);
      _o.position.set(wx, c.y + HY - 2.2, wz); _o.updateMatrix(); craneTrolley.setMatrixAt(i, _o.matrix);
      _o.position.set(wx, c.y + HY - 3.4, wz); _o.scale.set(1, HY - 3.4 - h - 0.6, 1); _o.updateMatrix(); craneRope.setMatrixAt(i, _o.matrix);
      _o.scale.set(1, 1, 1); _o.position.set(wx, c.y + h, wz); _o.rotation.set(0, c.yaw + Math.PI / 2, 0); _o.updateMatrix(); craneSpreader.setMatrixAt(i, _o.matrix);
      _o.position.set(wx, carry ? c.y + h - CONT.H : -999, wz); _o.updateMatrix(); craneBox.setMatrixAt(i, _o.matrix);
    });
    for (const m of [craneTrolley, craneRope, craneSpreader, craneBox]) m.instanceMatrix.needsUpdate = true;
  }
  // yard trucks
  if (near) {
    trucks.slice(0, 24).forEach((T, i) => {
      T.s += T.v * dt; if (T.s > T.B.len - 10) { T.s = T.B.len - 10; T.v = -Math.abs(T.v); } if (T.s < 10) { T.s = 10; T.v = Math.abs(T.v); }
      const [x, z] = T.B.at(T.s, 4.5 - T.lane), yaw = Math.atan2(T.B.dx, T.B.dz) + (T.v > 0 ? Math.PI : 0);
      _o.position.set(x, T.Q + 0.06, z); _o.rotation.set(0, yaw, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); truckMesh.setMatrixAt(i, _o.matrix);
      _o.position.set(x + Math.sin(yaw) * 1.2, T.box ? T.Q + 1.25 : -999, z + Math.cos(yaw) * 1.2); _o.updateMatrix(); truckBoxes.setMatrixAt(i, _o.matrix);
    });
    truckMesh.instanceMatrix.needsUpdate = true; truckBoxes.instanceMatrix.needsUpdate = true;
  }
  // first visit + the crane operator who waves
  for (const t of PORT.terms) if (!sawPort && t.id === 'centerm' && pip(player.x, player.z, t.F.p)) { sawPort = true; ui.toast('🏗️ Centerm container terminal', 'Canada\'s busiest port: about 3.5 million containers a year cross these docks. The orange-red giants are ship-to-shore gantry cranes — the operator sits in the little cab 40 m up and moves a 30-tonne box every 2 minutes.', 7000); discover('portcranes'); }
  if (!player.vehicle && G.t - waved > 90) for (const A of active) {
    const d = Math.hypot(player.x - A.c.x, player.z - A.c.z); if (d > 55) continue;
    waved = G.t; sfx.horn(0.6); ui.toast('👋 Up in the crane cab…', 'The operator flashes the boom lights, gives a big wave — then a thumbs up when a box lands dead centre on the truck. Every box this crane moves is counted: a good operator does 30+ an hour.', 5500); discover('cranewave'); break;
  }
  if (raccoon && raccoon.run >= 0) { raccoon.run += dt; const k = raccoon.run * 7; raccoon.cm.position.set(Math.sin(raccoon.run * 30) * 0.05, 0, k); if (raccoon.run > 4) { raccoon.g.remove(raccoon.cm); raccoon.run = -2; raccoon.x = 1e9; } }
}
export const _port = { PORT, active, trucks, refineBerth, get raccoon() { return raccoon; } };
