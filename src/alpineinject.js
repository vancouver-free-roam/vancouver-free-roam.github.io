// Garibaldi + Joffre trails and roads (tools/fetch-alpine.mjs) added to the game map BEFORE city.js reads it, so they get
// drawn as real dirt trails / highway, join the walking graph, and trails.js gives them trailhead signs, markers and hikers.
// Imported by terrain.js (which city.js imports first).
import { ALPINE } from './alpinedata.js';
const M = window.MAP;
if (M && !M._alpine) {
  M._alpine = true;
  const RT = { trunk: 2, primary: 2,   // (trunk → 2: t ≤ 1 region roads use pre-computed engineered heights, which new nodes don't have; these drape on the ground)
 secondary: 3, tertiary: 4, unclassified: 5, residential: 5, service: 6, footway: 7, path: 7, steps: 7, bridleway: 7 };
  const WID = [16, 14, 13, 11, 10, 8, 5, 2.4, 3, 3];
  // existing map nodes in the two park boxes, so new trail ends join the trails already there
  const C = 8, grid = new Map();
  const key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C);
  const add = (x, z, n) => { const k = key(x, z); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(n); };
  const inBox = (x, z) => (x > -2000 && x < 14500 && z > -81000 && z < -64000) || (x > 43000 && x < 55000 && z > -123000 && z < -112000);
  for (let n = 0, N = M.nodes.length / 2; n < N; n++) { const x = M.nodes[n * 2], z = M.nodes[n * 2 + 1]; if (inBox(x, z)) add(x, z, n); }
  const nodeAt = (x, z) => {
    let best = -1, bd = 2.5;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = grid.get((Math.floor(x / C) + a) * 100003 + Math.floor(z / C) + b); if (l) for (const n of l) { const d = Math.hypot(M.nodes[n * 2] - x, M.nodes[n * 2 + 1] - z); if (d < bd) { bd = d; best = n; } } }
    if (best >= 0) return best;
    const n = M.nodes.length / 2; M.nodes.push(x, z); add(x, z, n); return n;
  };
  const names = new Map(M.names.map((s, i) => [s, i]));
  const nameId = s => { if (!s) return -1; if (!names.has(s)) { names.set(s, M.names.length); M.names.push(s); } return names.get(s); };
  for (const w of ALPINE.ways) {
    if (!(w.h in RT)) continue;
    const t = RT[w.h], p = [];
    for (let i = 0; i < w.p.length; i += 2) {
      if (i && t <= 6) { const ax = w.p[i - 2], az = w.p[i - 1], L = Math.hypot(w.p[i] - ax, w.p[i + 1] - az), k = Math.floor(L / 25); for (let s = 1; s <= k; s++) { const f = s / (k + 1); p.push(nodeAt(ax + (w.p[i] - ax) * f, az + (w.p[i + 1] - az) * f)); } }   // roads: a node every 25 m so they follow the hills
      const n = nodeAt(w.p[i], w.p[i + 1]); if (p[p.length - 1] !== n) p.push(n);
    }
    if (p.length < 2) continue;
    const r = { t, p, w: t === 2 ? 9 : WID[t], rg: 1 };
    const n = nameId(w.n); if (n >= 0) r.n = n;
    if (w.st) r.s = 1;
    if (t >= 7) { r.su = w.bw ? 3 : /gravel|compacted|fine_gravel/.test(w.su) ? 2 : 1; const sac = { hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3, alpine_hiking: 4, demanding_alpine_hiking: 5 }[w.sc]; if (sac) r.sc = sac; }
    M.roads.push(r);
  }
}
