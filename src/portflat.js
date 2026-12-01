// The container terminals are built on dead-flat fill, but the 20 m survey data has them as lumpy slopes (1 m at the
// Centerm tip, 10 m at its back). terrain.js demH levels the ground inside these outlines to the quay deck height `y`
// and blends back to the real ground over `e` metres outside. Used by terrain.js (at load) and port.js.
import { PORTDATA } from './portdata.js';
const area = n => (PORTDATA.areas.find(a => a.n === n) || { p: [] }).p;
export const PORT_FLAT = [
  { n: 'centerm', p: area('Centerm'), y: 4.6, e: 30 },
  // Vanterm isn't outlined in OSM: between the Alliance Grain Terminal and Viterra's Pacific Terminal, Commissioner St to the inlet
  { n: 'vanterm', p: [3036, -780, 3660, -590, 3660, -262, 3036, -262], y: 5.2, e: 30 },
];
for (const F of PORT_FLAT) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const p = F.p;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  Object.assign(F, { x0, z0, x1, z1 });
}
const pip = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (((p[i + 1] > z) !== (p[j + 1] > z)) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
function edgeD(p, x, z) {
  let b = 1e9;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ax = p[j], az = p[j + 1], dx = p[i] - ax, dz = p[i + 1] - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return b;
}
export const inPort = (x, z, pad = 0) => PORT_FLAT.find(F => x > F.x0 - pad && x < F.x1 + pad && z > F.z0 - pad && z < F.z1 + pad && (pip(x, z, F.p) || (pad > 0 && edgeD(F.p, x, z) < pad))) || null;
export function portFlat(x, z, h) {
  for (const F of PORT_FLAT) {
    if (x < F.x0 - F.e || x > F.x1 + F.e || z < F.z0 - F.e || z > F.z1 + F.e) continue;
    if (pip(x, z, F.p)) return F.y;
    const d = edgeD(F.p, x, z); if (d < F.e) { const k = d / F.e, s = k * k * (3 - 2 * k); return F.y + (h - F.y) * s; }
  }
  return h;
}
