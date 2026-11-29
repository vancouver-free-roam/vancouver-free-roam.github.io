// Shared helpers for the hidden easter-egg games (hgames1.js, hgames2.js): drawing, input, grids, win/lose.
import { key, tapped } from './core.js';
import { sfx } from './sound.js';

export const W = 480, H = 360;
export const K = { PL: null, onWin: null };   // player (set by hiddengames.js) and the win hook
export const pay = n => { if (n > 0 && K.PL) { K.PL.money += n; sfx.coin(); } return n; };
export function win(S, title, msg) { if (S.over) return; S.over = true; S.won = true; S.title = title; S.msg = msg; }
export function lose(S, title, msg) { if (S.over) return; S.over = true; S.won = false; S.title = title; S.msg = msg; }

// ---------- drawing ----------
export const emo = (c, e, x, y, s = 24) => { c.font = s + 'px Segoe UI Emoji, Apple Color Emoji, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000'; c.fillText(e, x, y); c.textBaseline = 'alphabetic'; };
export const txt = (c, s, x, y, col = '#fff', size = 14, al = 'left') => { c.fillStyle = col; c.font = `bold ${size}px Segoe UI, sans-serif`; c.textAlign = al; c.fillText(s, x, y); };
export const sky = (c, a, b) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, W, H); };
export const fx = (S, s, x, y, c) => S.fx.push({ s, x, y, c, t: 1 });
export function wrap(c, s, x, y, w, lh, col = '#fff', size = 14, al = 'left') {
  c.fillStyle = col; c.font = `${size}px Segoe UI, sans-serif`; c.textAlign = al; let line = '', n = 0;
  for (const wd of s.split(' ')) { const t = line ? line + ' ' + wd : wd; if (c.measureText(t).width > w && line) { c.fillText(line, x, y + n * lh); n++; line = wd; } else line = t; }
  c.fillText(line, x, y + n * lh); return n + 1;
}
export function bar(c, x, y, w, h, f, col, bg = '#0008') { c.fillStyle = bg; c.fillRect(x, y, w, h); c.fillStyle = col; c.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h); }
export const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------- input ----------
export const L = () => key('ArrowLeft') || key('KeyA'), R = () => key('ArrowRight') || key('KeyD'), U = () => key('ArrowUp') || key('KeyW'), D = () => key('ArrowDown') || key('KeyS');
export const tL = () => tapped('ArrowLeft') || tapped('KeyA'), tR = () => tapped('ArrowRight') || tapped('KeyD'), tU = () => tapped('ArrowUp') || tapped('KeyW'), tD = () => tapped('ArrowDown') || tapped('KeyS');
export const sp = () => tapped('Space') || tapped('Enter');
// one grid step: a tap moves at once, holding repeats; never faster than `cd` seconds per step
export function dirInput(S, dt, cd = 0.1, rep = 0.13) {
  S._cd = (S._cd || 0) - dt;
  let d = tU() ? [0, -1] : tD() ? [0, 1] : tL() ? [-1, 0] : tR() ? [1, 0] : null;
  if (d) { if (S._cd > 0) return null; S._cd = cd; S._rep = 0.26; return d; }
  const h = U() ? [0, -1] : D() ? [0, 1] : L() ? [-1, 0] : R() ? [1, 0] : null;
  if (!h) { S._rep = 0.26; return null; }
  S._rep = (S._rep ?? 0.26) - dt; if (S._rep <= 0 && S._cd <= 0) { S._rep = rep; S._cd = cd; return h; } return null;
}
export const digit = () => { for (let i = 1; i <= 9; i++) if (tapped('Digit' + i) || tapped('Numpad' + i)) return i; return 0; };

// ---------- grids ----------
export const grid = rows => rows.map(r => r.split(''));
export function findCh(g, ch) { const out = []; g.forEach((r, y) => r.forEach((c, x) => { if (c === ch) out.push([x, y]); })); return out; }
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
// breadth-first search: returns the path (list of [x, y], excluding the start) to the first cell where goal() is true
export function bfs(w, h, sx, sy, pass, goal, maxN = 1e5) {
  const prev = new Int32Array(w * h).fill(-2), q = [sy * w + sx]; prev[q[0]] = -1;
  for (let i = 0; i < q.length && i < maxN; i++) {
    const c = q[i], x = c % w, y = (c / w) | 0;
    if (i > 0 && goal(x, y)) { const path = []; let k = c; while (prev[k] !== -1) { path.unshift([k % w, (k / w) | 0]); k = prev[k]; } return path; }
    for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const n = ny * w + nx; if (prev[n] !== -2 || !pass(nx, ny)) continue; prev[n] = c; q.push(n); }
  }
  return null;
}
export const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
export const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
