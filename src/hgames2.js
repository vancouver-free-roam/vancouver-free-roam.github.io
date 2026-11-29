// Hidden easter-egg games, part 2: market-gull maze chase, museum stealth, bullet-hell space raccoons, steam-clock rhythm,
// a word puzzle, a sushi rush, a BC critter card battler, a hedge maze and a point-and-click mystery.
import { G, pick, tapped } from './core.js';
import { beep, noise, sfx } from './sound.js';
import { W, H, win, lose, emo, txt, sky, fx, wrap, bar, hash, L, R, U, D, tL, tR, tU, tD, sp, dirInput, digit, grid, findCh, DIRS, bfs, dist, shuffle } from './hgkit.js';
import { key } from './core.js';

// ================= 10. Market Gull (Pac-Man-like at Granville Island) =================
const GP_MAP = ['###################', '#o.......#.......o#', '#.##.###.#.###.##.#', '#.................#', '#.##.#.#####.#.##.#', '#....#...#...#....#', '####.###.#.###.####', '#........P........#', '#.##.#.#####.#.##.#', '#o...#...#...#...o#', '#.##.###.#.###.##.#', '#.................#', '###################'];
const GPT = 24, GPX = 12, GPY = 36;
const VENDORS = [['🧑‍🍳', 'Fishmonger Phil', 'chase'], ['🥖', 'Baker Bea', 'ambush'], ['🧀', 'Cheese Guy Claude', 'random'], ['🎻', 'Busker Bo', 'patrol']];
const gullpac = {
  title: '🍟 Market Gull', secret: 'hg_gullpac', cash: 100,
  help: 'Arrows / <kbd>W A S D</kbd> steer the seagull · eat every fry 🍟 in the market · dodge the vendors · 🌶️ hot sauce makes them run (and you can chase them!) · 3 lives',
  init(S) { S.g = grid(GP_MAP); [[S.px, S.py]] = findCh(S.g, 'P'); S.g[S.py][S.px] = ' '; S.g.forEach((r, y) => r.forEach((c, x) => { if (c === '.') S.g[y][x] = 'f'; if (c === 'o') S.g[y][x] = 's'; }));
    S.dots = S.g.flat().filter(c => c === 'f' || c === 's').length; S.total = S.dots; this.reset(S); S.lives = 3; S.fright = 0; S.crow = null; S.crowAte = 0; },
  reset(S) { S.px = 9; S.py = 7; S.dir = [0, 0]; S.want = [0, 0]; S.pm = 0; S.ox = S.px; S.oy = S.py; S.v = VENDORS.map((v, i) => ({ x: [1, 17, 1, 17][i], y: [3, 3, 11, 11][i], ox: 0, oy: 0, dir: [0, 0], m: i * 0.15, i, home: 0 })); for (const v of S.v) { v.ox = v.x; v.oy = v.y; } S.dead = 0; },
  open(S, x, y) { const c = S.g[y]?.[x]; return c && c !== '#'; },
  step(S, dt) {
    if (S.dead > 0) { S.dead -= dt; if (S.dead <= 0) { if (S.lives <= 0) return lose(S, 'SHOOED AWAY', `${S.total - S.dots} fries eaten. Phil the fishmonger chases you out to the dock with a broom. You'll be back. Gulls are always back.`); this.reset(S); } return; }
    if (tU()) S.want = [0, -1]; if (tD()) S.want = [0, 1]; if (tL()) S.want = [-1, 0]; if (tR()) S.want = [1, 0];
    S.fright -= dt;
    S.pm -= dt; if (S.pm <= 0) { S.pm = 1 / 7; S.ox = S.px; S.oy = S.py;
      if (this.open(S, S.px + S.want[0], S.py + S.want[1])) S.dir = S.want;
      if (this.open(S, S.px + S.dir[0], S.py + S.dir[1])) { S.px += S.dir[0]; S.py += S.dir[1]; }
      const c = S.g[S.py][S.px]; if (c === 'f' || c === 's') { S.g[S.py][S.px] = ' '; S.dots--; S.score += c === 's' ? 50 : 10; if (c === 's') { S.fright = 6; sfx.chime(); fx(S, 'HOT SAUCE!', GPX + S.px * GPT, GPY + S.py * GPT, '#fc8181'); } else if (S.dots % 3 === 0) beep([900], 0.03, 'square', 0.02); }
      if (S.dots <= S.total / 2 && !S.crow) { S.crow = { x: 9, y: 3, dir: [1, 0], m: 0 }; fx(S, 'A crow muscles in on your fries!', 240, 24, '#fff'); }
      if (S.dots <= 0) return win(S, 'KING OF THE MARKET', `Every fry in Granville Island Public Market, gone.${S.crowAte ? ` (The crow got ${S.crowAte}. Crows remember.)` : ''} The other gulls crown you with a bottle cap and hand over their stash of dropped toonies.`);
      this.hit(S); }
    if (S.crow) { S.crow.m -= dt; if (S.crow.m <= 0) { S.crow.m = 0.22; const opts = DIRS.filter(([dx, dy]) => this.open(S, S.crow.x + dx, S.crow.y + dy) && !(dx === -S.crow.dir[0] && dy === -S.crow.dir[1])); S.crow.dir = pick(opts.length ? opts : DIRS.filter(([dx, dy]) => this.open(S, S.crow.x + dx, S.crow.y + dy))); S.crow.x += S.crow.dir[0]; S.crow.y += S.crow.dir[1]; const c = S.g[S.crow.y][S.crow.x]; if (c === 'f') { S.g[S.crow.y][S.crow.x] = ' '; S.dots--; S.crowAte++; if (S.dots <= 0) return win(S, 'KING OF THE MARKET', `The fries are gone (the crow ate ${S.crowAte}). The gulls crown you anyway.`); } } }
    for (const v of S.v) {
      if (v.home > 0) { v.home -= dt; continue; }
      v.m -= dt; if (v.m > 0) continue; v.m = S.fright > 0 ? 1 / 3.4 : 1 / 5; v.ox = v.x; v.oy = v.y;
      const opts = DIRS.filter(([dx, dy]) => this.open(S, v.x + dx, v.y + dy)); let ch = opts.filter(([dx, dy]) => !(dx === -v.dir[0] && dy === -v.dir[1])); if (!ch.length) ch = opts;
      const kind = VENDORS[v.i][2]; let tx = S.px, ty = S.py;
      if (kind === 'ambush') { tx += S.dir[0] * 4; ty += S.dir[1] * 4; } if (kind === 'patrol' && dist([v.x, v.y], [S.px, S.py]) > 7) { tx = 17; ty = 1; }
      let best = ch[0], bd = S.fright > 0 ? -1 : 1e9;
      if (kind === 'random' || Math.random() < 0.25) best = pick(ch);
      else for (const d of ch) { const v2 = Math.hypot(v.x + d[0] - tx, v.y + d[1] - ty); if (S.fright > 0 ? v2 > bd : v2 < bd) { bd = v2; best = d; } }
      v.dir = best; v.x += best[0]; v.y += best[1];
    }
    this.hit(S);
  },
  hit(S) { for (const v of S.v) { if (v.home > 0) continue; const same = v.x === S.px && v.y === S.py, swap = v.ox === S.px && v.oy === S.py && v.x === S.ox && v.y === S.oy; if (!same && !swap) continue;
      if (S.fright > 0) { v.home = 3; v.x = 9; v.y = 3; v.ox = 9; v.oy = 3; S.score += 200; fx(S, `${VENDORS[v.i][1]} drops a snack! +200`, 240, 180, '#ffd45c'); beep([1200, 1500], 0.06, 'square', 0.04, 0.05); }
      else { S.lives--; S.dead = 1.2; noise(0.4, 0.12, 400); fx(S, pick(['SHOO!', 'Get outta here!', 'Not the fries!']), GPX + S.px * GPT, GPY + S.py * GPT, '#fff'); return; } } },
  draw(S, c) {
    c.fillStyle = '#3b2a1e'; c.fillRect(0, 0, W, H);
    S.g.forEach((r, y) => r.forEach((ch, x) => { const X = GPX + x * GPT, Y = GPY + y * GPT; if (ch === '#') { c.fillStyle = (x + y) % 3 ? '#8c2f2f' : '#a33b3b'; c.fillRect(X, Y, GPT, GPT); c.fillStyle = '#f2e3c6'; c.fillRect(X, Y, GPT, 3); } else { c.fillStyle = '#6b5a45'; c.fillRect(X, Y, GPT, GPT); if (ch === 'f') { c.fillStyle = '#f6e05e'; c.fillRect(X + 10, Y + 8, 3, 9); } if (ch === 's') emo(c, '🌶️', X + 12, Y + 12, 16); } }));
    const lerp = (a, b, f) => a + (b - a) * f;
    if (S.crow) emo(c, '🐦‍⬛', GPX + S.crow.x * GPT + 12, GPY + S.crow.y * GPT + 12, 18);
    for (const v of S.v) { if (v.home > 0) continue; const f = 1 - Math.max(0, v.m) * (S.fright > 0 ? 3.4 : 5); emo(c, S.fright > 0 ? (S.fright < 1.5 && Math.floor(S.t * 8) % 2 ? '😟' : '😱') : VENDORS[v.i][0], GPX + lerp(v.ox, v.x, f) * GPT + 12, GPY + lerp(v.oy, v.y, f) * GPT + 12, 20); }
    const f = 1 - Math.max(0, S.pm) * 7; if (!(S.dead > 0 && Math.floor(S.t * 10) % 2)) { c.save(); c.translate(GPX + lerp(S.ox, S.px, f) * GPT + 12, GPY + lerp(S.oy, S.py, f) * GPT + 12); if (S.dir[0] > 0) c.scale(-1, 1); emo(c, '🕊️', 0, 0, 22); c.restore(); }
    txt(c, `🍟 ${S.total - S.dots}/${S.total}`, 12, 24, '#ffd45c', 15); txt(c, '🕊️'.repeat(Math.max(0, S.lives)), W - 12, 24, '#fff', 15, 'right');
  },
  hud: S => `Fries ${S.total - S.dots}/${S.total} · lives ${S.lives}`,
};

// ================= 11. Night Shift at the Golf Ball (stealth in Science World) =================
const SS_MAP = ['###############', '#S....#.....#H#', '#.##..#.##..#.#', '#..#....#.....#', '#..#.##.#.###.#', '#....#......#.#', '##.#.#.####.#.#', '#..#........#.#', '#.####.###.##.#', '#.............#', '###############'];
const pingpong = (pts) => [...pts, ...pts.slice(1, -1).reverse()];
const line = (a, b, fixed, horiz) => { const out = []; for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) out.push(horiz ? [i, fixed] : [fixed, i]); return out; };
const GUARDS = [pingpong(line(1, 13, 9, true)), pingpong(line(3, 8, 13, false)), pingpong(line(4, 11, 7, true))];
const ROBOT = pingpong(line(6, 11, 5, true));
const BOXES = [[5, 3], [10, 7], [7, 9], [2, 5]];
const SST = 32;
const stealth = {
  title: '🐹 Night Shift at the Golf Ball', secret: 'hg_stealth', cash: 130,
  help: 'Arrows / <kbd>W A S D</kbd> sneak one tile at a time · <kbd>Space</kbd> wait · security guards 🔦 see 3 tiles ahead (walls block them) · crates 📦 hide you · grab Professor Nibbles 🐹 and get back to the side door 🚪',
  init(S) { S.g = grid(SS_MAP); [[S.px, S.py]] = findCh(S.g, 'S'); [S.hx, S.hy] = findCh(S.g, 'H')[0]; S.tick = 0; S.acc = 0; S.q = null; S.has = false; S.rob0 = -1; },
  wall(S, x, y) { return S.g[y]?.[x] === '#' || S.g[y]?.[x] === undefined; },
  guardsAt(S, tick) {   // pure: where every guard is (and faces) at a given tick
    const k = Math.floor(tick / 2), out = GUARDS.map(p => { const a = p[k % p.length], b = p[(k + 1) % p.length]; return { x: a[0], y: a[1], f: [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])] }; });
    if (S.rob0 >= 0 && tick >= S.rob0) { const r = Math.floor((tick - S.rob0) / 2), a = ROBOT[r % ROBOT.length], b = ROBOT[(r + 1) % ROBOT.length]; out.push({ x: a[0], y: a[1], f: [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])], robot: true }); }
    return out;
  },
  seenAt(S, x, y, tick, has = S.has) {
    if (BOXES.some(b => b[0] === x && b[1] === y)) return false;
    const rng = has ? 2 : 3;
    for (const g of this.guardsAt(S, tick)) { if (g.x === x && g.y === y) return true; let cx = g.x, cy = g.y; for (let i = 0; i < rng; i++) { cx += g.f[0]; cy += g.f[1]; if (this.wall(S, cx, cy)) break; if (cx === x && cy === y) return true; } }
    return false;
  },
  step(S, dt) {
    const d = tU() ? [0, -1] : tD() ? [0, 1] : tL() ? [-1, 0] : tR() ? [1, 0] : tapped('Space') ? [0, 0] : null; if (d) S.q = d;
    if (!S.q && (U() || D() || L() || R())) S.q = U() ? [0, -1] : D() ? [0, 1] : L() ? [-1, 0] : [1, 0];
    S.acc += dt; if (S.acc < 0.25) return; S.acc -= 0.25;
    if (S.q) { const nx = S.px + S.q[0], ny = S.py + S.q[1]; if (!this.wall(S, nx, ny)) { S.px = nx; S.py = ny; } S.q = null; }
    S.tick++;
    if (!S.has && S.px === S.hx && S.py === S.hy) { S.has = true; S.rob0 = S.tick; sfx.chime(); fx(S, 'Got Professor Nibbles! …the lights just went out', 240, 40, '#ffd45c'); fx(S, 'The robot exhibit WAKES UP 🤖', 240, 320, '#fc8181'); noise(0.5, 0.1, 120); }
    if (this.seenAt(S, S.px, S.py, S.tick)) { noise(0.5, 0.15, 500); return lose(S, '"HEY! WHO\'S THERE?"', S.has ? 'Busted with a hamster in your hoodie. The guard is just relieved Professor Nibbles is safe. You\'re banned from the Omnimax. Forever.' : 'The flashlight finds you. You claim you got lost looking for the washroom. For three hours.'); }
    if (S.has && S.g[S.py][S.px] === 'S') return win(S, 'NIBBLES IS FREE', 'You sneak out with Professor Nibbles. Plot twist: the class that lost him left a reward note… and Nibbles was the one who opened the robot exhibit\'s ON switch. He wanted company.');
  },
  draw(S, c) {
    c.fillStyle = '#0a0e1a'; c.fillRect(0, 0, W, H); const oy = 8;
    S.g.forEach((r, y) => r.forEach((ch, x) => { const X = x * SST, Y = oy + y * SST; c.fillStyle = ch === '#' ? '#2a3550' : (x + y) % 2 ? '#141c2e' : '#171f33'; c.fillRect(X, Y, SST, SST); if (ch === '#') { c.fillStyle = '#3d4b6e'; c.fillRect(X, Y, SST, 4); } if (ch === 'S') emo(c, '🚪', X + 16, Y + 16, 22); if (ch === 'H' && !S.has) emo(c, '🐹', X + 16, Y + 16, 22); }));
    for (const b of BOXES) emo(c, '📦', b[0] * SST + 16, oy + b[1] * SST + 16, 24);
    for (const g of this.guardsAt(S, S.tick)) { c.fillStyle = g.robot ? '#fc818133' : '#fff7a033'; let cx = g.x, cy = g.y; for (let i = 0; i < (S.has ? 2 : 3); i++) { cx += g.f[0]; cy += g.f[1]; if (this.wall(S, cx, cy)) break; c.fillRect(cx * SST, oy + cy * SST, SST, SST); } emo(c, g.robot ? '🤖' : '💂', g.x * SST + 16, oy + g.y * SST + 16, 24); }
    emo(c, S.has ? '🥷' : '🥷', S.px * SST + 16, oy + S.py * SST + 16, 22); if (S.has) emo(c, '🐹', S.px * SST + 24, oy + S.py * SST + 8, 12);
    if (S.has) { const gr = c.createRadialGradient(S.px * SST + 16, oy + S.py * SST + 16, 40, S.px * SST + 16, oy + S.py * SST + 16, 150); gr.addColorStop(0, '#0000'); gr.addColorStop(1, '#000d'); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
  },
  hud: S => S.has ? 'Get back to the door!' : 'Find Professor Nibbles',
};

// ================= 12. Space Raccoon Invasion (bullet hell over Vanier Park) =================
const space = {
  title: '🔭 Space Raccoon Invasion', secret: 'hg_space', cash: 140,
  help: '<kbd>W A S D</kbd> / arrows fly your canoe-ship (it fires by itself) · hold <kbd>Shift</kbd> to move slowly and precisely · your hitbox is the tiny glowing dot · shoot down the Trash Panda Mothership · 3 lives',
  init(S) { S.x = 240; S.y = 310; S.b = []; S.shots = []; S.hp = 300; S.lives = 3; S.inv = 0; S.fire = 0; S.pat = 0; S.ang = 0; S.bx = 240; S.crab = null; S.crabDone = false; },
  step(S, dt) {
    const slow = key('ShiftLeft') || key('ShiftRight'), spd = slow ? 110 : 230;
    S.x = Math.max(8, Math.min(W - 8, S.x + ((R() ? 1 : 0) - (L() ? 1 : 0)) * spd * dt)); S.y = Math.max(140, Math.min(H - 8, S.y + ((D() ? 1 : 0) - (U() ? 1 : 0)) * spd * dt));
    S.inv -= dt; S.bx = 240 + Math.sin(S.t * 0.6) * 150; const by = 62;
    S.fire -= dt; if (S.fire <= 0) { S.fire = 0.11; S.shots.push({ x: S.x, y: S.y - 10 }); }
    for (const s of S.shots) { s.y -= 520 * dt; if (Math.abs(s.x - S.bx) < 52 && Math.abs(s.y - by) < 26) { s.dead = true; S.hp--; S.score += 2; } } S.shots = S.shots.filter(s => !s.dead && s.y > -10);
    const ph = S.hp > 200 ? 1 : S.hp > 100 ? 2 : 3; S.pat -= dt;
    if (S.pat <= 0) {
      if (ph === 1) { S.pat = 1.5; const o = Math.random() * 6.3; for (let i = 0; i < 12; i++) { const a = o + i / 12 * 6.283; S.b.push({ x: S.bx, y: by, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, e: 0 }); } }
      else if (ph === 2) { S.pat = 1.05; const a0 = Math.atan2(S.y - by, S.x - S.bx); for (const da of [-0.22, 0, 0.22]) S.b.push({ x: S.bx, y: by, vx: Math.cos(a0 + da) * 150, vy: Math.sin(a0 + da) * 150, e: 1 }); }
      else { S.pat = 0.55; S.b.push({ x: 20 + Math.random() * 440, y: -10, vx: 0, vy: 130 + Math.random() * 40, e: 2 }); if (Math.random() < 0.3) { const o = Math.random() * 6.3; for (let i = 0; i < 10; i++) { const a = o + i / 10 * 6.283; S.b.push({ x: S.bx, y: by, vx: Math.cos(a) * 85, vy: Math.sin(a) * 85, e: 0 }); } } }
    }
    if (ph >= 2 && Math.floor(S.t * 6) !== Math.floor((S.t - dt) * 6)) { S.ang += 0.5; S.b.push({ x: S.bx, y: by, vx: Math.cos(S.ang) * 75, vy: Math.abs(Math.sin(S.ang)) * 75 + 20, e: 0 }); }
    if (S.hp < 150 && !S.crabDone) { S.crabDone = true; S.crab = { t: 5 }; fx(S, 'THE CRAB rises from Vanier Park to help!', 240, 200, '#9ae6b4'); sfx.chime(); }
    if (S.crab) { S.crab.t -= dt; S.hp -= 9 * dt; S.b = S.b.filter(b => Math.abs(b.x - 60) > 26); if (S.crab.t <= 0) S.crab = null; }
    for (const b of S.b) { b.x += b.vx * dt; b.y += b.vy * dt; if (S.inv <= 0 && Math.hypot(b.x - S.x, b.y - S.y) < (b.e === 2 ? 9 : 6)) { b.dead = true; S.lives--; S.inv = 1.6; noise(0.4, 0.12, 300); fx(S, pick(['TRASHED!', 'Ow, a tin can!', 'Raccoon\'d!']), S.x, S.y - 20, '#fc8181'); S.b = S.b.filter(o => Math.hypot(o.x - S.x, o.y - S.y) > 70); } }
    S.b = S.b.filter(b => !b.dead && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20);
    if (S.lives <= 0) return lose(S, 'TRASHED', `The mothership hoovers up every green bin in Kitsilano and warps away. Mothership at ${Math.round(S.hp / 3)}%.`);
    if (S.hp <= 0) return win(S, 'MOTHERSHIP DOWN', 'The Trash Panda Mothership splashes into English Bay. Out paddle 40 tiny raccoon astronauts, who ask the way to the nearest dumpster. The Space Centre pays you a "planetary defence" fee.');
  },
  draw(S, c) {
    sky(c, '#030414', '#0c1a3a'); c.fillStyle = '#fff'; for (let i = 0; i < 60; i++) c.fillRect((i * 79) % W, (i * 53 + S.t * (20 + i % 3 * 20)) % H, 1.5, 1.5);
    c.fillStyle = '#16213e'; c.beginPath(); c.moveTo(0, H); c.lineTo(80, 330); c.lineTo(160, 345); c.lineTo(260, 320); c.lineTo(380, 340); c.lineTo(W, 325); c.lineTo(W, H); c.fill();
    const by = 62; c.fillStyle = '#5a5f6e'; c.beginPath(); c.ellipse(S.bx, by, 56, 20, 0, 0, 6.3); c.fill(); c.fillStyle = '#9ae6b488'; c.beginPath(); c.ellipse(S.bx, by - 12, 24, 14, 0, 3.14, 6.3); c.fill(); emo(c, '🦝', S.bx, by - 14, 22);
    for (let i = 0; i < 6; i++) { c.fillStyle = Math.floor(S.t * 6 + i) % 2 ? '#ffd45c' : '#fc8181'; c.fillRect(S.bx - 45 + i * 18, by + 6, 5, 3); }
    bar(c, 140, 12, 200, 6, S.hp / 300, '#fc8181');
    for (const b of S.b) { if (b.e === 2) emo(c, '🥫', b.x, b.y, 16); else { c.fillStyle = b.e ? '#ff9df0' : '#ffd45c'; c.beginPath(); c.arc(b.x, b.y, 5, 0, 6.3); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(b.x, b.y, 2, 0, 6.3); c.fill(); } }
    c.fillStyle = '#9ae6b4'; for (const s of S.shots) c.fillRect(s.x - 1.5, s.y - 6, 3, 8);
    if (S.crab) { c.fillStyle = '#9ae6b455'; c.fillRect(48, 0, 24, H - 30); emo(c, '🦀', 60, H - 26, 44); }
    if (!(S.inv > 0 && Math.floor(S.t * 12) % 2)) { emo(c, '🛶', S.x, S.y + 4, 26); c.fillStyle = '#fff'; c.beginPath(); c.arc(S.x, S.y, 3, 0, 6.3); c.fill(); }
    txt(c, '❤️'.repeat(Math.max(0, S.lives)), 8, 22, '#fff', 14);
  },
  hud: S => `Mothership ${Math.max(0, Math.round(S.hp / 3))}% · lives ${S.lives}`,
};

// ================= 13. The Steam Clock's Secret Organ (rhythm) =================
const LANES = [['KeyD', 'ArrowLeft', '#e53e3e'], ['KeyF', 'ArrowDown', '#f6e05e'], ['KeyJ', 'ArrowUp', '#38a169'], ['KeyK', 'ArrowRight', '#3182ce']];
const FREQ = [247, 330, 370, 415];   // B3 E4 F#4 G#4: the Westminster Quarters, which the Gastown Steam Clock really plays
const PHR = [[1, 3, 2, 0], [1, 2, 3, 1], [3, 1, 2, 0], [0, 2, 3, 1]];
const FALL = 1.6, HITY = 300;
function song() { const out = []; let t = 2; for (const [beat, reps] of [[0.6, 1], [0.45, 1], [0.3, 1]]) for (let r = 0; r < reps; r++) for (const p of PHR) { for (const n of p) { out.push({ t, l: n, hot: beat < 0.35 }); t += beat; } t += beat; } t += 0.6; for (let i = 0; i < 6; i++) { out.push({ t, l: 0, bong: true }); t += 0.8; } return out; }
const steam = {
  title: '🕰️ The Steam Clock\'s Secret Organ', secret: 'hg_steam', cash: 90,
  help: 'Play the whistles when the puffs reach the line: <kbd>D</kbd> <kbd>F</kbd> <kbd>J</kbd> <kbd>K</kbd> (or ← ↓ ↑ →) · misses drop the steam pressure; at zero the boiler fizzles · hit 70% to make the clock sing',
  init(S) { S.n = song(); S.pres = 60; S.hits = 0; S.miss = 0; S.flash = [0, 0, 0, 0]; S.pigeon = false; },
  step(S, dt) {
    S.pigeon = S.t > 13 && S.t < 22; S.flash = S.flash.map(f => f - dt);
    for (let l = 0; l < 4; l++) if (tapped(LANES[l][0]) || tapped(LANES[l][1])) { S.flash[l] = 0.12; const n = S.n.find(n => !n.done && n.l === l && Math.abs(n.t - S.t) < 0.15);
      if (n) { n.done = true; S.hits++; const perf = Math.abs(n.t - S.t) < 0.06; S.score += perf ? 100 : 60; S.pres = Math.min(100, S.pres + 5); beep([FREQ[l] * (n.bong ? 0.5 : 1)], n.bong ? 0.6 : 0.25, 'sine', 0.07); if (perf) fx(S, 'PERFECT', 120 + l * 80, HITY - 30, '#ffd45c'); }
      else { S.pres -= 3; noise(0.05, 0.04, 1500); } }
    for (const n of S.n) if (!n.done && S.t > n.t + 0.15) { n.done = true; n.missed = true; S.miss++; S.pres -= 12; fx(S, 'pfft', 120 + n.l * 80, HITY, '#cbd5e0'); }
    if (S.pres <= 0) return lose(S, 'THE BOILER FIZZLED', `${S.hits} whistles. The steam clock lets out a sad little "toot". A tour group applauds anyway, out of politeness.`);
    if (S.n.every(n => n.done)) { const acc = S.hits / S.n.length; if (acc >= 0.7) win(S, 'THE CLOCK SINGS', `${Math.round(acc * 100)}% of the chimes. Every tourist on Water Street films you. The clock\'s brass panel swings open: it was full of coins all along.`); else lose(S, 'OUT OF TUNE', `Only ${Math.round(acc * 100)}%. The clock coughs a puff of steam right in your face.`); }
  },
  draw(S, c) {
    c.fillStyle = '#2a1d14'; c.fillRect(0, 0, W, H); c.fillStyle = '#3a2a1e'; for (let x = 0; x < W; x += 40) for (let y = 0; y < H; y += 20) c.fillRect(x + (y / 20 % 2) * 20, y, 38, 18);
    for (let l = 0; l < 4; l++) { const x = 120 + l * 80; c.fillStyle = '#00000066'; c.fillRect(x - 28, 0, 56, H); c.fillStyle = S.flash[l] > 0 ? LANES[l][2] : '#b7791f'; c.fillRect(x - 26, HITY - 6, 52, 12); txt(c, ['D', 'F', 'J', 'K'][l], x, 340, '#ffd45c', 16, 'center'); }
    for (const n of S.n) { if (n.done && !n.missed) continue; const y = HITY - (n.t - S.t) / FALL * HITY; if (y < -20 || y > H) continue; const x = 120 + n.l * 80; c.fillStyle = n.bong ? '#fff' : n.hot ? '#fc8181' : LANES[n.l][2]; c.globalAlpha = n.missed ? 0.2 : 0.9; c.beginPath(); c.arc(x, y, n.bong ? 18 : 13, 0, 6.3); c.fill(); c.globalAlpha = 1; }
    if (S.pigeon) { emo(c, '🐦', 280, 150, 70); txt(c, 'A pigeon is sitting on the whistle pipe!', 240, 60, '#fff', 13, 'center'); }
    bar(c, 20, 20, 16, 300, 1, '#0000'); c.fillStyle = S.pres < 25 ? '#fc8181' : '#9ae6b4'; c.fillRect(20, 20 + 300 * (1 - S.pres / 100), 16, 300 * S.pres / 100); txt(c, 'PSI', 28, 336, '#fff', 11, 'center');
    if (S.n.some(n => n.hot && Math.abs(n.t - S.t) < 1.5)) txt(c, '🔥 OVERHEATING! 🔥', 240, 30, '#fc8181', 16, 'center');
  },
  hud: S => `Hits ${S.hits} · misses ${S.miss}`,
};

// ================= 14. Mountaintop Word (Wordle-like on Burnaby Mountain) =================
const WORDS = ['RAINY', 'ORCAS', 'CEDAR', 'FERRY', 'MOOSE', 'SUSHI', 'TOQUE', 'GEESE', 'CANOE', 'LIONS', 'KAYAK', 'OTTER', 'TRAIL', 'SLUSH', 'FJORD', 'RAVEN', 'TOWER', 'SALAL', 'BISON', 'MAPLE', 'HERON', 'PADDY', 'TIDES', 'SKIER', 'BEARS'];
const word = {
  title: '🔤 The Mountaintop Word', secret: 'hg_word', cash: 70,
  help: 'Guess the 5-letter BC word in 6 tries · type letters, <kbd>Backspace</kbd> deletes, <kbd>Enter</kbd> guesses · green = right spot, yellow = in the word somewhere, grey = not in it',
  init(S) { S.ans = pick(WORDS); S.rows = []; S.cur = ''; S.hint = null; },
  mark(ans, g) { const res = Array(5).fill(0), left = {}; for (let i = 0; i < 5; i++) if (g[i] === ans[i]) res[i] = 2; else left[ans[i]] = (left[ans[i]] || 0) + 1; for (let i = 0; i < 5; i++) if (!res[i] && left[g[i]]) { res[i] = 1; left[g[i]]--; } return res; },
  step(S, dt) {
    for (const code of G.pressed) { if (code.startsWith('Key') && S.cur.length < 5) { S.cur += code.slice(3); beep([600], 0.02, 'square', 0.02); } }
    if (tapped('Backspace')) S.cur = S.cur.slice(0, -1);
    if (tapped('Enter') && S.cur.length === 5) {
      const r = this.mark(S.ans, S.cur); S.rows.push([S.cur, r]); S.cur = '';
      if (r.every(v => v === 2)) { S.score = (7 - S.rows.length) * 50; return win(S, 'YOU GOT IT', `"${S.ans}" in ${S.rows.length}. The puzzle board flips over: on the back, the retired crossword setter who built it left an envelope "for whoever is clever enough". Also a very good pun about Burnaby.`); }
      if (S.rows.length === 3 && !S.hint) { const miss = [...Array(5).keys()].filter(i => !S.rows.some(([, rr]) => rr[i] === 2)); const i = pick(miss.length ? miss : [0]); S.hint = [i, S.ans[i]]; fx(S, 'A raven drops a shiny tile for you!', 240, 330, '#9ae6b4'); sfx.chime(); }
      if (S.rows.length >= 6) return lose(S, 'OUT OF GUESSES', `It was "${S.ans}". The raven laughs. Ravens can actually do that, you know.`);
    }
  },
  draw(S, c) {
    sky(c, '#2c5364', '#203a43'); const cell = 44, ox = (W - 5 * (cell + 6)) / 2, oy = 30;
    for (let r = 0; r < 6; r++) for (let i = 0; i < 5; i++) { const row = S.rows[r], ch = row ? row[0][i] : r === S.rows.length ? S.cur[i] : ''; const st = row ? row[1][i] : -1; c.fillStyle = st === 2 ? '#38a169' : st === 1 ? '#d69e2e' : st === 0 ? '#4a5568' : '#ffffff15'; c.fillRect(ox + i * (cell + 6), oy + r * (cell + 6), cell, cell); if (ch) txt(c, ch, ox + i * (cell + 6) + cell / 2, oy + r * (cell + 6) + 31, '#fff', 24, 'center'); }
    if (S.hint) { emo(c, '🐦‍⬛', 420, 60, 34); txt(c, `Letter ${S.hint[0] + 1} = ${S.hint[1]}`, 420, 96, '#9ae6b4', 13, 'center'); }
    const used = {}; for (const [g, r] of S.rows) for (let i = 0; i < 5; i++) used[g[i]] = Math.max(used[g[i]] ?? -1, r[i]);
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((ch, i) => { const x = 20 + (i % 13) * 34, y = 340 - (i < 13 ? 20 : 0); c.fillStyle = used[ch] === 2 ? '#38a169' : used[ch] === 1 ? '#d69e2e' : used[ch] === 0 ? '#2d3748' : '#718096'; c.fillRect(x, y - 14, 30, 18); txt(c, ch, x + 15, y, '#fff', 12, 'center'); });
  },
  hud: S => `Guess ${S.rows.length + 1}/6`,
};

// ================= 15. Steveston Sushi Sprint (cooking rush) =================
const ING = [null, ['🍚', 'rice'], ['🟩', 'nori'], ['🐟', 'salmon'], ['🦀', 'crab'], ['🥑', 'avocado'], ['🥒', 'cucumber']];
const DISHES = [['California roll', [1, 2, 4, 5]], ['Salmon nigiri', [1, 3]], ['Cucumber roll', [1, 2, 6]], ['BC roll', [1, 2, 3, 6]], ['Crab nigiri', [1, 4]]];
const SEATS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR'];
const sushi = {
  title: '🍣 Steveston Sushi Sprint', secret: 'hg_sushi', cash: 110,
  help: 'Build each order with <kbd>1</kbd> rice <kbd>2</kbd> nori <kbd>3</kbd> salmon <kbd>4</kbd> crab <kbd>5</kbd> avocado <kbd>6</kbd> cucumber (any order) · serve seat 1–4 with <kbd>Q</kbd> <kbd>W</kbd> <kbd>E</kbd> <kbd>R</kbd> · <kbd>Backspace</kbd> scraps the plate · serve 12 before 3 customers walk out',
  init(S) { S.seats = [null, null, null, null]; S.plate = []; S.served = 0; S.strikes = 0; S.next = 0.5; S.thief = 0; S.thiefDone = false; },
  step(S, dt) {
    S.thief -= dt; S.next -= dt;
    if (S.next <= 0) { S.next = Math.max(2.2, 4.5 - S.served * 0.15); const i = S.seats.findIndex(s => !s); if (i >= 0) { const d = pick(DISHES); S.seats[i] = { d, p: 24 - Math.min(8, S.served * 0.5), max: 24, e: pick(['🧑', '👩', '👴', '🧔', '👵', '🧑‍🦰', '🎣']) }; } }
    const n = digit(); if (n >= 1 && n <= 6 && S.plate.length < 5) { if (n === 3 && S.thief > 0) fx(S, 'The sea lion has the salmon!', 240, 300, '#fc8181'); else { S.plate.push(n); beep([400 + n * 60], 0.03, 'triangle', 0.03); } }
    if (tapped('Backspace')) S.plate = [];
    for (let i = 0; i < 4; i++) if (tapped(SEATS[i]) && S.seats[i] && S.plate.length) { const s = S.seats[i], ok = [...S.plate].sort().join() === [...s.d[1]].sort().join(); S.plate = [];
      if (ok) { S.seats[i] = null; S.served++; S.score += 20 + Math.round(s.p); sfx.coin(); fx(S, pick(['Oishii!', 'Perfect!', 'Arigato!', 'Delicious!']), 60 + i * 115, 110, '#9ae6b4'); if (S.served === 5 && !S.thiefDone) { S.thiefDone = true; S.thief = 9; fx(S, '🦭 A sea lion flops onto the wharf and steals the salmon!', 240, 200, '#fc8181'); noise(0.5, 0.1, 200); } }
      else { s.p -= 5; fx(S, '"That\'s not what I ordered!"', 60 + i * 115, 110, '#fc8181'); noise(0.1, 0.05, 700); } }
    for (let i = 0; i < 4; i++) { const s = S.seats[i]; if (!s) continue; s.p -= dt; if (s.p <= 0) { S.seats[i] = null; S.strikes++; noise(0.3, 0.1, 300); fx(S, 'Walked out!', 60 + i * 115, 110, '#fc8181'); } }
    if (S.strikes >= 3) return lose(S, 'KITCHEN CLOSED', `${S.served} plates served. Three walkouts and a one-star review from a seagull. Chef Hiro sends you to wash rice.`);
    if (S.served >= 12) return win(S, 'TWELVE PERFECT PLATES', 'The fishing-boat crowd cheers. Chef Hiro returns from his "break" (he was napping on a net pile), hands you your wages and an honorary headband. The sea lion gets a fish skin too.');
  },
  draw(S, c) {
    c.fillStyle = '#5a3e2b'; c.fillRect(0, 0, W, H); c.fillStyle = '#2b4c6f'; c.fillRect(0, 0, W, 60); for (let i = 0; i < 8; i++) emo(c, '⛵', (i * 70 + S.t * 8) % (W + 40) - 20, 40, 18);
    c.fillStyle = '#c9a26b'; c.fillRect(0, 150, W, 30);
    S.seats.forEach((s, i) => { const x = 60 + i * 115; txt(c, 'QWER'[i], x, 196, '#ffd45c', 14, 'center'); if (!s) return; emo(c, s.e, x, 132, 34); c.fillStyle = '#fffd'; c.fillRect(x - 52, 66, 104, 40); txt(c, s.d[0], x, 82, '#1a202c', 11, 'center'); c.font = '13px Segoe UI Emoji'; c.textAlign = 'center'; c.fillText(s.d[1].map(k => ING[k][0]).join(''), x, 100); bar(c, x - 40, 142 + 6, 80, 4, s.p / s.max, s.p < 7 ? '#e53e3e' : '#38a169'); });
    c.fillStyle = '#f7f7f2'; c.beginPath(); c.ellipse(240, 240, 90, 26, 0, 0, 6.3); c.fill(); S.plate.forEach((k, i) => emo(c, ING[k][0], 190 + i * 25, 238, 22));
    for (let k = 1; k <= 6; k++) { const x = 40 + (k - 1) * 80; c.fillStyle = k === 3 && S.thief > 0 ? '#e53e3e66' : '#00000055'; c.fillRect(x - 30, 286, 60, 50); emo(c, k === 3 && S.thief > 0 ? '🦭' : ING[k][0], x, 306, 24); txt(c, `${k} ${ING[k][1]}`, x, 332, '#fff', 11, 'center'); }
    txt(c, `Served ${S.served}/12 · walkouts ${S.strikes}/3`, W - 10, 216, '#fff', 13, 'right');
  },
  hud: S => `Served ${S.served}/12 · walkouts ${S.strikes}`,
};

// ================= 16. Sasquatch Showdown (BC critter card battler in Whistler) =================
const CARDS = [['Douglas Fir', '🌲', 'F', 4], ['Banana Slug', '🐌', 'F', 2], ['Black Bear', '🐻', 'F', 5], ['Raccoon', '🦝', 'F', 3], ['Orca', '🐋', 'W', 5], ['Salmon', '🐟', 'W', 3], ['Sea Otter', '🦦', 'W', 2], ['Rain Cloud', '🌧️', 'W', 4], ['Mountain Goat', '🐐', 'M', 3], ['The Lions', '⛰️', 'M', 5], ['Marmot', '🐿️', 'M', 2], ['Avalanche', '🏔️', 'M', 6]];
const EL = { F: ['🌲', '#38a169'], W: ['💧', '#3182ce'], M: ['⛰️', '#a0aec0'] };
const BEATS = { F: 'W', W: 'M', M: 'F' };   // forest drinks water, water wears down mountains, mountains stop forests at the tree line
const cards = {
  title: '🃏 Sasquatch Showdown', secret: 'hg_cards', cash: 120,
  help: '<kbd>A</kbd>/<kbd>D</kbd> pick a card · <kbd>Space</kbd> play it · the higher power wins and hits for the difference · 🌲 beats 💧, 💧 beats ⛰️, ⛰️ beats 🌲 (+3 power) · knock Gnarly Greg from 20 to 0',
  init(S) { S.deck = shuffle([...CARDS, ['SASQUATCH', '🦍', 'F', 8]]); S.gdeck = shuffle([...CARDS]); S.hand = S.deck.splice(0, 4); S.ghand = S.gdeck.splice(0, 4); S.hp = 20; S.ghp = 20; S.sel = 0; S.ph = 'pick'; S.rev = 0; S.powder = 0; S.powderDone = false; S.say = '"Dude. Let\'s shred some cards."'; },
  pow(S, a, b) { const rev = S.powder > 0; return a[3] + ((rev ? BEATS[b[2]] === a[2] : BEATS[a[2]] === b[2]) ? 3 : 0); },
  step(S, dt) {
    if (S.ph === 'reveal') { S.rev -= dt; if (S.rev > 0) return;
      const [a, b] = S.play, pa = this.pow(S, a, b), pb = this.pow(S, b, a);
      if (pa > pb) { S.ghp -= pa - pb; S.say = pick(['"Gnarly hit, bro."', '"Ouch, my aura."', '"Totally rad. For you."']); beep([700, 900], 0.08, 'square', 0.04, 0.07); } else if (pb > pa) { S.hp -= pb - pa; S.say = pick(['"YEAH BUDDY!"', '"Send it!"', '"Shredded!"']); noise(0.2, 0.08, 400); } else S.say = '"Tie. That\'s, like, the universe saying chill."';
      if (S.powder > 0) S.powder--;
      if (S.ghp <= 0) return win(S, 'GREG IS STOKED', 'Greg bows: "Respect." Twist: he\'s not a ski bum, he\'s the Whistler card-game champion of 1997 and he owns half the village. He pays you in lift-ticket money.');
      if (S.hp <= 0) return lose(S, 'GREG SENDS IT', '"Rematch anytime, little grom." He buys you a hot chocolate with your own money.');
      if (S.ghp < 10 && !S.powderDone) { S.powderDone = true; S.powder = 2; S.say = '"POWDER DAY! Everything\'s upside down, man!" (elements reversed for 2 rounds)'; sfx.chime(); }
      if (S.deck.length) S.hand.push(S.deck.shift()); if (S.gdeck.length) S.ghand.push(S.gdeck.shift());
      if (!S.hand.length || !S.ghand.length) { S.hand = shuffle([...CARDS]).slice(0, 4); S.ghand = shuffle([...CARDS]).slice(0, 4); }
      S.ph = 'pick'; S.sel = Math.min(S.sel, S.hand.length - 1); return; }
    if (tL()) S.sel = (S.sel + S.hand.length - 1) % S.hand.length; if (tR()) S.sel = (S.sel + 1) % S.hand.length;
    if (tapped('Space') || tapped('Enter')) { const a = S.hand.splice(S.sel, 1)[0]; let gi = Math.floor(Math.random() * S.ghand.length); if (Math.random() < 0.7) gi = S.ghand.reduce((bi, c, i) => c[3] > S.ghand[bi][3] ? i : bi, 0); const b = S.ghand.splice(gi, 1)[0]; S.play = [a, b]; S.ph = 'reveal'; S.rev = 1.3; beep([500], 0.05, 'triangle', 0.03); }
  },
  card(c, cd, x, y, hi, faceDown) { c.fillStyle = faceDown ? '#553c9a' : '#fffaf0'; c.fillRect(x, y, 80, 108); c.strokeStyle = hi ? '#ffd45c' : '#2d3748'; c.lineWidth = hi ? 4 : 2; c.strokeRect(x, y, 80, 108); c.lineWidth = 1; if (faceDown) { emo(c, '🦍', x + 40, y + 54, 30); return; } c.fillStyle = EL[cd[2]][1]; c.fillRect(x, y, 80, 18); emo(c, EL[cd[2]][0], x + 12, y + 9, 12); txt(c, cd[3], x + 70, y + 14, '#fff', 13, 'right'); emo(c, cd[1], x + 40, y + 54, 34); txt(c, cd[0], x + 40, y + 98, '#1a202c', 10, 'center'); },
  draw(S, c) {
    sky(c, '#8ec5fc', '#e0c3fc'); c.fillStyle = '#ffffffcc'; c.beginPath(); c.moveTo(0, 140); c.lineTo(120, 70); c.lineTo(230, 130); c.lineTo(350, 60); c.lineTo(W, 130); c.lineTo(W, 150); c.lineTo(0, 150); c.fill();
    emo(c, '🏂', 40, 50, 38); txt(c, 'Gnarly Greg', 70, 40, '#1a202c', 14); bar(c, 70, 48, 120, 8, S.ghp / 20, '#e53e3e'); txt(c, `${Math.max(0, S.ghp)}`, 196, 56, '#1a202c', 12);
    txt(c, S.say, 240, 92, '#1a202c', 12, 'center'); if (S.powder > 0) txt(c, '❄️ POWDER DAY: elements reversed ❄️', 240, 112, '#2b6cb0', 13, 'center');
    S.ghand.forEach((cd, i) => this.card(c, cd, 250 + i * 46, 10, false, true));
    if (S.ph === 'reveal') { this.card(c, S.play[1], 250, 120, false); this.card(c, S.play[0], 150, 120, false); txt(c, `${this.pow(S, S.play[0], S.play[1])}  vs  ${this.pow(S, S.play[1], S.play[0])}`, 240, 250, '#1a202c', 16, 'center'); }
    S.hand.forEach((cd, i) => this.card(c, cd, 40 + i * 100, S.ph === 'pick' && i === S.sel ? 236 : 248, S.ph === 'pick' && i === S.sel));
    txt(c, `You ${Math.max(0, S.hp)}`, 10, 230, '#1a202c', 14); bar(c, 10, 236, 20, 110, 1, '#0000');
  },
  hud: S => `You ${Math.max(0, S.hp)} · Greg ${Math.max(0, S.ghp)}`,
};

// ================= 17. The Hedge Maze (VanDusen Garden) =================
const MW = 19, MH = 13, MT = 24;
function makeMaze() { const g = Array.from({ length: MH }, () => Array(MW).fill('#')); const st = [[1, 1]]; g[1][1] = '.'; while (st.length) { const [x, y] = st[st.length - 1]; const n = shuffle(DIRS.map(([dx, dy]) => [x + dx * 2, y + dy * 2, dx, dy])).find(([nx, ny]) => nx > 0 && ny > 0 && nx < MW - 1 && ny < MH - 1 && g[ny][nx] === '#'); if (!n) { st.pop(); continue; } g[n[1] - n[3]][n[0] - n[2]] = '.'; g[n[1]][n[0]] = '.'; st.push([n[0], n[1]]); }
  for (let i = 0; i < 10; i++) { const x = 1 + Math.floor(Math.random() * (MW - 2)), y = 1 + Math.floor(Math.random() * (MH - 2)); if (g[y][x] === '#' && ((g[y][x - 1] === '.' && g[y][x + 1] === '.') || (g[y - 1]?.[x] === '.' && g[y + 1]?.[x] === '.'))) g[y][x] = '.'; }   // a few loops so it's not a pure tree
  return g; }
const maze = {
  title: '🌿 The Hedge Maze', secret: 'hg_maze', cash: 90,
  help: 'Arrows / <kbd>W A S D</kbd> walk · you can only see a few hedges around you · find the 3 lost tulip bulbs 🌷, then the secret gate opens somewhere · avoid Gord the gardener and his leaf blower · 100 s',
  init(S) { S.g = makeMaze(); S.px = 1; S.py = 1; S.time = 100; S.bulbs = []; S.got = 0; S.exit = null; S.seen = new Set();
    const cells = []; S.g.forEach((r, y) => r.forEach((ch, x) => { if (ch === '.' && dist([x, y], [1, 1]) > 8) cells.push([x, y]); })); shuffle(cells);
    while (S.bulbs.length < 3 && cells.length) { const c2 = cells.pop(); if (S.bulbs.every(b => dist(b, c2) > 6)) S.bulbs.push(c2); }
    const far = cells.sort((a, b) => dist(b, [1, 1]) - dist(a, [1, 1]))[0]; S.gx = far[0]; S.gy = far[1]; S.gm = 1; S.gdir = [0, 0]; S.chase = false; },
  pass(S, x, y) { return S.g[y]?.[x] === '.'; },
  step(S, dt) {
    S.time -= dt; if (S.time <= 0) return lose(S, 'CLOSING TIME', 'The garden closes. A security guard leads you out by the hand while a peacock judges you silently.');
    const d = dirInput(S, dt, 0.11, 0.13); if (d && this.pass(S, S.px + d[0], S.py + d[1])) { S.px += d[0]; S.py += d[1]; }
    const bi = S.bulbs.findIndex(b => b[0] === S.px && b[1] === S.py); if (bi >= 0) { S.bulbs.splice(bi, 1); S.got++; sfx.chime(); fx(S, 'TULIP BULB!', 240, 30, '#ffd45c'); if (S.got === 3) { const ends = []; S.g.forEach((r, y) => r.forEach((ch, x) => { if (ch === '.' && DIRS.filter(([dx, dy]) => this.pass(S, x + dx, y + dy)).length === 1) ends.push([x, y]); })); S.exit = ends.sort((a, b) => dist(b, [S.px, S.py]) - dist(a, [S.px, S.py]))[0] || [1, 1]; fx(S, 'Somewhere a secret gate creaks open… (follow the glow)', 240, 330, '#9ae6b4'); } }
    if (S.exit && S.px === S.exit[0] && S.py === S.exit[1]) return win(S, 'OUT OF THE MAZE', 'You step through the secret gate into the gardeners\' shed. Gord takes off his sunhat… he\'s been a Canada goose the whole time. "HONK." The real gardeners pay you a finder\'s fee for the bulbs.');
    S.gm -= dt; if (S.gm <= 0) { S.gm = 0.34; const path = bfs(MW, MH, S.gx, S.gy, (x, y) => this.pass(S, x, y), (x, y) => x === S.px && y === S.py, 400); S.chase = path && path.length <= 8;
      if (S.chase) [S.gx, S.gy] = path[0]; else { const o = DIRS.filter(([dx, dy]) => this.pass(S, S.gx + dx, S.gy + dy)); let ch = o.filter(([dx, dy]) => !(dx === -S.gdir[0] && dy === -S.gdir[1])); if (!ch.length) ch = o; S.gdir = pick(ch); S.gx += S.gdir[0]; S.gy += S.gdir[1]; } }
    if (S.gx === S.px && S.gy === S.py) { noise(0.6, 0.15, 800); return lose(S, 'BLOWN AWAY', 'VRRRRRMMM! Gord\'s leaf blower sends you tumbling out of the maze into a rhododendron.'); }
  },
  draw(S, c) {
    c.fillStyle = '#0d1a0d'; c.fillRect(0, 0, W, H); const ox = 12, oy = 36;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const dd = Math.hypot(x - S.px, y - S.py); if (dd < 3.6) S.seen.add(y * MW + x); const vis = dd < 3.6, mem = S.seen.has(y * MW + x); if (!vis && !mem) continue; const X = ox + x * MT, Y = oy + y * MT; c.globalAlpha = vis ? 1 : 0.35; if (S.g[y][x] === '#') { c.fillStyle = hash(x, y) > 0.5 ? '#2f6b2f' : '#2a612a'; c.fillRect(X, Y, MT, MT); c.fillStyle = '#3f8a3f'; c.fillRect(X + 3, Y + 3, MT - 10, 6); } else { c.fillStyle = '#b8a77e'; c.fillRect(X, Y, MT, MT); } c.globalAlpha = 1;
      if (vis && S.bulbs.some(b => b[0] === x && b[1] === y)) emo(c, '🌷', X + 12, Y + 12, 18); }
    if (S.exit) { c.fillStyle = '#ffd45c55'; c.beginPath(); c.arc(ox + S.exit[0] * MT + 12, oy + S.exit[1] * MT + 12, 14 + Math.sin(S.t * 5) * 4, 0, 6.3); c.fill(); emo(c, '⛩️', ox + S.exit[0] * MT + 12, oy + S.exit[1] * MT + 12, 16); }
    if (Math.hypot(S.gx - S.px, S.gy - S.py) < 3.6 || S.chase) emo(c, '👨‍🌾', ox + S.gx * MT + 12, oy + S.gy * MT + 12, 20);
    emo(c, '🧑', ox + S.px * MT + 12, oy + S.py * MT + 12, 20);
    txt(c, `🌷 ${S.got}/3`, 12, 24, '#ffd45c', 15); txt(c, `${Math.ceil(S.time)} s`, W - 12, 24, S.time < 20 ? '#fc8181' : '#fff', 15, 'right'); if (S.chase) txt(c, 'VRRRMM! Gord is after you!', 240, 24, '#fc8181', 13, 'center');
  },
  hud: S => `Bulbs ${S.got}/3 · ${Math.ceil(S.time)} s`,
};

// ================= 18. The Case of the Captain's Toque (point-and-click mystery at Lonsdale Quay) =================
const CLUES = { hair: 'Golden dog hairs all over the bench.', thread: 'A red woolly thread snagged on the bollard… leading up.', nest: 'Something red and woolly is stuffed into a nest on top of the market sign.', paws: 'Muddy paw prints from the bench to the cabin.' };
export const SCENES = {
  dock: { bg: ['#4a7fa8', '#7a6a55'], name: 'The SeaBus dock', spots: [['🧑‍✈️', 'Captain Gus', 80, 190, S => '"My lucky toque! I left it on the bench while I tied up the SeaBus. Two minutes, and POOF."'], ['🪑', 'The bench', 200, 250, S => (S.clue.hair = 1, CLUES.hair)], ['⚓', 'The bollard', 320, 240, S => (S.clue.thread = 1, CLUES.thread)], ['🛳️', 'Go: SeaBus cabin', 410, 150, S => (S.scene = 'cabin', '')], ['🏪', 'Go: Market', 420, 290, S => (S.scene = 'market', '')], ['📝', 'MAKE AN ACCUSATION', 60, 300, S => (S.accuse = true, '')]] },
  market: { bg: ['#f6ad55', '#9c4221'], name: 'Lonsdale Quay Market', spots: [['☕', 'Barista Brie', 90, 220, S => '"I was steaming oat milk for 40 minutes straight. The line was out the door. Ask anyone!" (She has a 40-minute receipt roll.)'], ['🧳', 'Tourist Todd', 200, 230, S => '"This toque? Bought it right here! Look, the price tag\'s still on it. $34.99. Worth it." (It\'s blue, not red.)'], ['🐦', 'Steven the gull', 320, 120, S => '"SQUAWK." Steven stands on the market sign, looking extremely guilty and extremely cozy.'], ['🪧', 'The market sign', 380, 70, S => (S.clue.nest = 1, CLUES.nest)], ['⬅️', 'Go: back to the dock', 60, 320, S => (S.scene = 'dock', '')]] },
  cabin: { bg: ['#2d3748', '#4a5568'], name: 'SeaBus cabin', spots: [['🐕', 'Biscuit (the captain\'s dog)', 150, 240, S => 'Biscuit wags so hard he falls over. There\'s a little red fluff stuck in his whiskers.'], ['🐾', 'The floor', 280, 290, S => (S.clue.paws = 1, CLUES.paws)], ['🪟', 'The window', 360, 140, S => 'A great view of the city. Through it you spot a gull on the market sign wearing something red.'], ['⬅️', 'Go: back to the dock', 60, 320, S => (S.scene = 'dock', '')]] },
};
const SUSPECTS = [['☕', 'Barista Brie'], ['🧳', 'Tourist Todd'], ['🐦', 'Steven the gull'], ['🐕', 'Biscuit the dog']];
const mystery = {
  title: '🔍 The Case of the Captain\'s Toque', secret: 'hg_mystery', cash: 100,
  help: 'Point and click: <kbd>A</kbd>/<kbd>D</kbd> (or arrows) move between things · <kbd>Space</kbd> look / talk / go · collect at least 3 clues, then make an accusation on the dock · one wrong accusation and the captain fires you',
  init(S) { S.scene = 'dock'; S.sel = 0; S.clue = {}; S.text = 'Captain Gus waves you over, looking very upset.'; S.accuse = false; S.asel = 0; },
  step(S, dt) {
    if (S.accuse) {
      if (tL() || tU()) S.asel = (S.asel + 3) % 4; if (tR() || tD()) S.asel = (S.asel + 1) % 4;
      if (sp()) { const n = Object.keys(S.clue).length; if (n < 3) { S.accuse = false; S.text = `"You need more proof than that, detective." (${n}/3 clues)`; return; }
        if (S.asel === 3) return win(S, 'CASE CLOSED', 'Biscuit grabbed the toque… and traded it to Steven the gull for a fish skin. It\'s now Steven\'s nest, with three eggs in it! Captain Gus lets them keep it and pays you the reward. He\'s wearing a tea cosy now.');
        return lose(S, 'WRONG SUSPECT', `${SUSPECTS[S.asel][1]} is innocent and VERY offended. The captain fires you from a job you didn\'t know you had.`); }
      return;
    }
    const sc = SCENES[S.scene]; if (tL() || tU()) S.sel = (S.sel + sc.spots.length - 1) % sc.spots.length; if (tR() || tD()) S.sel = (S.sel + 1) % sc.spots.length;
    if (sp()) { const before = Object.keys(S.clue).length, prev = S.scene; const t = sc.spots[S.sel][4](S); if (S.scene !== prev) { S.sel = 0; S.text = SCENES[S.scene].name; } else if (t) S.text = t; if (Object.keys(S.clue).length > before) { sfx.chime(); fx(S, 'CLUE FOUND!', 240, 120, '#ffd45c'); } beep([500], 0.04, 'triangle', 0.03); }
  },
  draw(S, c) {
    const sc = SCENES[S.scene]; sky(c, sc.bg[0], sc.bg[1]); txt(c, sc.name, 12, 22, '#fff', 15);
    if (S.scene === 'dock') { c.fillStyle = '#5c4a36'; c.fillRect(0, 260, W, 100); c.fillStyle = '#2b6cb0'; c.fillRect(0, 200, W, 60); }
    sc.spots.forEach(([e, name, x, y], i) => { const hi = i === S.sel && !S.accuse; if (hi) { c.strokeStyle = '#ffd45c'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 28 + Math.sin(S.t * 6) * 2, 0, 6.3); c.stroke(); c.lineWidth = 1; txt(c, name, x, y + 44, '#ffd45c', 12, 'center'); } emo(c, e, x, y, 34); });
    c.fillStyle = '#000b'; c.fillRect(10, 30, 460, 56); wrap(c, S.text, 20, 50, 440, 17, '#fff', 13);
    txt(c, `🔎 Clues: ${Object.keys(S.clue).length}/4`, W - 12, 22, '#ffd45c', 13, 'right');
    if (S.accuse) { c.fillStyle = '#000d'; c.fillRect(60, 110, 360, 180); txt(c, 'Who took the toque?', 240, 140, '#ffd45c', 17, 'center'); SUSPECTS.forEach(([e, n], i) => { const x = 105 + i * 90; if (i === S.asel) { c.fillStyle = '#ffd45c33'; c.fillRect(x - 40, 160, 80, 100); } emo(c, e, x, 200, 36); txt(c, n.split(' ')[0], x, 248, '#fff', 12, 'center'); }); txt(c, 'A/D choose · Space accuse', 240, 280, '#cbd5e0', 10, 'center'); }
  },
  hud: S => `Clues ${Object.keys(S.clue).length}/4`,
};

export const GAMES2 = { gullpac, stealth, space, steam, word, sushi, cards, maze, mystery };
