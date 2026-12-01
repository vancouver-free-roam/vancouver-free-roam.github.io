// Shipping containers: one painted atlas (16 liveries: corrugated sides with parody shipping-line names, door ends with
// locking bars, ribbed roofs) and one instanced mesh per stack set. Each instance picks its livery row (aRow) and length
// (scale z: 1 = 40 ft, 0.5 = 20 ft). Used by port.js (yards, rail cars, straddle carriers) and cargoships.js (ships).
import * as THREE from 'three';
import { renderer } from './core.js';

// [base colour, text colour, name, weight] — brands are parodies (house rule); the plain leasing-company boxes come in
// maroon / rust / brown, the most common colours in the port photos
export const LIVERY = [
  ['#7b93a6', '#ffffff', '✶ MURSK', 11], ['#e2701f', '#ffffff', 'Hapless-Lloyd', 13], ['#2f8a4a', '#ffffff', 'EVERGREENISH', 6],
  ['#21508f', '#ffffff', "CMA C'MON", 3], ['#b8205e', '#ffffff', 'TWO', 2], ['#d2c08f', '#3a3a3a', 'MSG', 2],
  ['#1e4c9a', '#ffffff', 'COSCOOL', 2], ['#a8291f', '#ffffff', 'Hamburger Süd', 3], ['#8e9296', '#f4d03f', 'YAWN MING', 2],
  ['#d8d8d4', '#1f4e8c', 'OOPSL', 3], ['#73302a', '#e8d9c0', 'TRITONE', 15], ['#86412f', '#e8d9c0', 'TEXTRAINER', 13],
  ['#22385f', '#ffffff', 'SEASPAM', 2], ['#e6e8e4', '#2b2b2b', 'ZAM reefer', 4], ['#2e8784', '#ffffff', 'CAI-YAI', 2], ['#8f4e30', '', '', 11],
];
const ROWS = LIVERY.length, WSUM = LIVERY.reduce((s, l) => s + l[3], 0);
export function pickRow(r) { let t = r * WSUM; for (let i = 0; i < ROWS; i++) { t -= LIVERY[i][3]; if (t < 0) return i; } return ROWS - 1; }

let atlas = null;
function makeAtlas() {
  const W = 1024, RH = 64, c = document.createElement('canvas'); c.width = W; c.height = RH * ROWS; const g = c.getContext('2d');
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  LIVERY.forEach(([col, tc, name], r) => {
    const y = r * RH;
    // long side (u 0 … 0.75): corrugations, top + bottom rails, a little rust and grime
    g.fillStyle = col; g.fillRect(0, y, 768, RH);
    for (let x = 0; x < 768; x += 6) { g.fillStyle = shade(col, 1.12); g.fillRect(x, y + 4, 3, RH - 8); g.fillStyle = shade(col, 0.82); g.fillRect(x + 3, y + 4, 1, RH - 8); }
    g.fillStyle = shade(col, 0.6); g.fillRect(0, y, 768, 4); g.fillRect(0, y + RH - 5, 768, 5); g.fillRect(0, y, 5, RH); g.fillRect(763, y, 5, RH);
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(90,45,25,${0.08 + Math.random() * 0.12})`; g.fillRect(Math.random() * 760, y + RH - 6 - Math.random() * 14, 2 + Math.random() * 10, 3 + Math.random() * 12); }
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y + RH - 12, 768, 7);
    if (name) { g.fillStyle = tc; g.font = `bold ${name.length > 11 ? 26 : 32}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 384, y + RH / 2 + 1); }
    g.fillStyle = shade(col, 0.55); g.font = '9px monospace'; g.textAlign = 'left'; g.fillText(`${'TCNU MSKU HLXU EGHU CMAU'.split(' ')[r % 5]} ${100000 + r * 7919 % 899999}`, 14, y + 12);
    // door end (u 0.75 … 0.875): two doors, 4 locking bars, hinges
    g.fillStyle = shade(col, 0.95); g.fillRect(768, y, 128, RH); g.fillStyle = shade(col, 0.6); g.fillRect(768, y, 128, 4); g.fillRect(768, y + RH - 5, 128, 5); g.fillRect(831, y, 2, RH);
    for (const bx of [790, 814, 850, 874]) { g.fillStyle = '#5b5b5b'; g.fillRect(bx, y + 4, 2, RH - 9); g.fillStyle = '#9a9a9a'; g.fillRect(bx - 2, y + 30, 6, 3); }
    // roof (u 0.875 … 1): transverse ribs
    g.fillStyle = shade(col, 0.85); g.fillRect(896, y, 128, RH); for (let x = 896; x < 1024; x += 8) { g.fillStyle = shade(col, 0.72); g.fillRect(x, y, 2, RH); }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
}
// a 40 ft box, origin at the bottom centre, long axis = z. UVs point into the atlas regions above (row chosen in the shader).
let BASE = null;
function baseGeo() {
  if (BASE) return BASE;
  const L = 12.19, W = 2.44, H = 2.59, x = W / 2, z = L / 2, P = [], N = [], U = [], I = [];
  const quad = (a, b, c, d, n, u0, u1) => { const k = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) N.push(...n); U.push(u0, 0, u1, 0, u1, 1, u0, 1); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  quad([x, 0, z], [x, 0, -z], [x, H, -z], [x, H, z], [1, 0, 0], 0, 0.75);
  quad([-x, 0, -z], [-x, 0, z], [-x, H, z], [-x, H, -z], [-1, 0, 0], 0, 0.75);
  quad([-x, 0, z], [x, 0, z], [x, H, z], [-x, H, z], [0, 0, 1], 0.75, 0.875);      // doors at +z
  quad([x, 0, -z], [-x, 0, -z], [-x, H, -z], [x, H, -z], [0, 0, -1], 0.75, 0.875);
  quad([-x, H, z], [x, H, z], [x, H, -z], [-x, H, -z], [0, 1, 0], 0.875, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  return BASE = g;
}
let MAT = null;
export function containerMat() {
  if (MAT) return MAT;
  atlas = makeAtlas();
  MAT = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.72, metalness: 0.15 });
  MAT.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aRow;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vMapUv.y = (${(ROWS - 1).toFixed(1)} - aRow + 0.04 + uv.y * 0.92) / ${ROWS.toFixed(1)};`);
  };
  MAT.customProgramCacheKey = () => 'containers-v1';
  return MAT;
}
// list: [{x, y, z, yaw, row, len (1 = 40 ft, 0.5 = 20 ft)}] → one InstancedMesh (y = bottom of the box)
const _o = new THREE.Object3D();
export function containerMesh(list, parent, shadow = true) {
  const g = baseGeo().clone(), rows = new Float32Array(list.length);
  const m = new THREE.InstancedMesh(g, containerMat(), list.length);
  list.forEach((c, i) => { _o.position.set(c.x, c.y, c.z); _o.rotation.set(0, c.yaw || 0, 0); _o.scale.set(1, 1, c.len || 1); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); rows[i] = c.row; });
  g.setAttribute('aRow', new THREE.InstancedBufferAttribute(rows, 1));
  m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); if (parent) parent.add(m); return m;
}
export const CONT = { L: 12.19, W: 2.44, H: 2.59 };
