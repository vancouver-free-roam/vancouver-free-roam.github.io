// Hidden easter-egg games, part 1: gnome quest, lighthouse beam, mahjong memory, sewer roguelike, snack stacking,
// a text adventure, beach-fort lane defence, tide-pool sokoban and a slalom race. World props live in hiddengames.js.
import { G, pick, tapped } from './core.js';
import { beep, noise, sfx } from './sound.js';
import { W, H, win, lose, emo, txt, sky, fx, wrap, bar, hash, L, R, U, D, tL, tR, tU, tD, sp, dirInput, digit, grid, findCh, DIRS, bfs, dist, shuffle } from './hgkit.js';

// ================= 1. The Underroot (Zelda-like gnome quest inside the Hollow Tree) =================
const GN_MAP = ['###############', '#a....#.......#', '#.###.#.#####.#', '#.#...#.....#.#', '#.#.#####.#.#.#', '#...#.P...#..a#', '###.#.###D###.#', '#...#.#.E.#...#', '#.###.#...#.###', '#a....#####...#', '###############'];
const GT = 32;
const gnome = {
  title: '🍄 The Underroot', secret: 'hg_gnome', cash: 120,
  help: 'Arrows / <kbd>W A S D</kbd> walk (walk into a slug to face it) · <kbd>Space</kbd> swing your twig sword · find 3 golden acorns 🌰, open the root door, reach the Elder · banana slugs 🐌 bite · the glow-worm torch lasts 150 s',
  init(S) {
    S.g = grid(GN_MAP); [[S.px, S.py]] = findCh(S.g, 'P'); S.g[S.py][S.px] = '.'; S.hp = 3; S.acorn = 0; S.face = [0, 1]; S.time = 150; S.swing = 0; S.inv = 0; S.mt = 0;
    S.slugs = [[12, 1], [2, 7], [12, 7], [3, 3]].map(([x, y]) => ({ x, y, hp: 1 })); S.queen = false;
  },
  pass(S, x, y) { const c = S.g[y]?.[x]; return c && c !== '#' && c !== 'D' && c !== 'E'; },
  step(S, dt) {
    S.time -= dt; S.swing -= dt; S.inv -= dt;
    if (S.time <= 0) return lose(S, 'THE TORCH WENT OUT', 'The glow-worms yawn and switch off. You feel your way back out of the knot-hole, acorn-less.');
    const d = dirInput(S, dt, 0.12);
    if (d) {
      S.face = d; const nx = S.px + d[0], ny = S.py + d[1], c = S.g[ny][nx];
      if (S.slugs.some(s => s.x === nx && s.y === ny)) { /* just face it */ }
      else if (c === 'D') { if (S.acorn >= 3) { S.g[ny][nx] = '.'; sfx.chime(); fx(S, 'The roots untangle…', nx * GT, ny * GT, '#9ae6b4'); } else fx(S, `Locked! ${3 - S.acorn} acorn${3 - S.acorn > 1 ? 's' : ''} to go`, nx * GT, ny * GT, '#fff'); }
      else if (c === 'E') return win(S, 'THE ELDER GNOME', 'The Elder lowers his hood… it\'s a RACCOON in a gnome hat. "The gnomes moved to Surrey in 2019. I run the Underroot now." He pays you from the acorn treasury.');
      else if (c !== '#') { S.px = nx; S.py = ny; beep([300 + Math.random() * 80], 0.03, 'triangle', 0.02); if (c === 'a') { S.g[ny][nx] = '.'; S.acorn++; S.score += 50; sfx.chime(); fx(S, 'GOLDEN ACORN!', nx * GT, ny * GT, '#ffd45c'); if (S.acorn === 3) { S.queen = true; S.slugs.push({ x: 13, y: 9, hp: 3, q: true }); fx(S, 'The SLUG QUEEN wakes up!', 240, 180, '#fc8181'); noise(0.6, 0.12, 200); } } }
    }
    if (tapped('Space')) { S.swing = 0.18; beep([700], 0.04, 'square', 0.03); const tx = S.px + S.face[0], ty = S.py + S.face[1]; const s = S.slugs.find(s => s.x === tx && s.y === ty); if (s && --s.hp <= 0) { S.slugs.splice(S.slugs.indexOf(s), 1); S.score += s.q ? 100 : 20; fx(S, s.q ? 'QUEEN SQUISHED!' : 'squish', tx * GT, ty * GT, '#ffd45c'); } }
    S.mt -= dt; if (S.mt <= 0) {
      S.mt = 0.62;
      for (const s of S.slugs) {
        if (s.q && Math.random() < 0.3) continue;
        const near = dist([s.x, s.y], [S.px, S.py]) <= 6; let best = null, bd = 1e9;
        for (const [dx, dy] of shuffle([...DIRS])) { const nx = s.x + dx, ny = s.y + dy; if (!this.pass(S, nx, ny) || S.slugs.some(o => o !== s && o.x === nx && o.y === ny)) continue; const v = near ? dist([nx, ny], [S.px, S.py]) : Math.random(); if (v < bd) { bd = v; best = [nx, ny]; } }
        if (!best) continue;
        if (best[0] === S.px && best[1] === S.py) { if (S.inv <= 0) { S.hp--; S.inv = 1.2; noise(0.2, 0.1, 600); fx(S, 'CHOMP!', S.px * GT, S.py * GT, '#fc8181'); } }
        else [s.x, s.y] = best;
      }
      if (S.hp <= 0) return lose(S, 'SLIMED', 'The banana slugs carry you out of the Underroot on a river of slime. Gross, but kind of gentle.');
    }
  },
  draw(S, c) {
    c.fillStyle = '#1d2a1a'; c.fillRect(0, 0, W, H);
    for (let y = 0; y < 11; y++) for (let x = 0; x < 15; x++) {
      const ch = S.g[y][x], X = x * GT, Y = y * GT + 8;
      if (ch === '#') { c.fillStyle = hash(x, y) > 0.5 ? '#4a2f1d' : '#563722'; c.fillRect(X, Y, GT, GT); c.strokeStyle = '#2e1c10'; c.beginPath(); c.moveTo(X + 4, Y + hash(y, x) * GT); c.quadraticCurveTo(X + 16, Y + 16, X + 28, Y + hash(x + 1, y) * GT); c.stroke(); }
      else { c.fillStyle = (x + y) % 2 ? '#2c3f24' : '#30452a'; c.fillRect(X, Y, GT, GT); if (hash(x * 3, y) > 0.86) emo(c, '🍄', X + 8, Y + 24, 10); }
      if (ch === 'a') { c.fillStyle = '#ffd45c33'; c.beginPath(); c.arc(X + 16, Y + 16, 14 + Math.sin(S.t * 4) * 2, 0, 6.3); c.fill(); emo(c, '🌰', X + 16, Y + 16, 20); }
      if (ch === 'D') { c.fillStyle = '#7a4a24'; c.fillRect(X + 2, Y, GT - 4, GT); emo(c, '🔒', X + 16, Y + 16, 16); }
      if (ch === 'E') emo(c, '🧙', X + 16, Y + 16, 24);
    }
    for (const s of S.slugs) emo(c, '🐌', s.x * GT + 16, s.y * GT + 24, s.q ? 32 : 22);
    if (!(S.inv > 0 && Math.floor(S.t * 12) % 2)) emo(c, '🧝', S.px * GT + 16, S.py * GT + 24, 24);
    if (S.swing > 0) emo(c, '🪄', (S.px + S.face[0]) * GT + 16, (S.py + S.face[1]) * GT + 24, 18);
    const a = Math.max(0, 1 - S.time / 150) * 0.5; c.fillStyle = `rgba(0,0,0,${a})`; c.fillRect(0, 0, W, H);
  },
  hud: S => `❤️×${S.hp} · 🌰 ${S.acorn}/3 · torch ${Math.ceil(S.time)} s`,
};

// ================= 2. Brockton Beam (lighthouse keeper defence) =================
const LX = 240, LY = 330;
const beam = {
  title: '🗼 Brockton Beam', secret: 'hg_beam', cash: 90,
  help: '<kbd>A</kbd>/<kbd>D</kbd> (or arrows) turn the lighthouse beam · hold the light on each boat until it turns away from the rocks · 3 wrecks and you\'re fired · keep it up for 75 s',
  init(S) { S.a = 0; S.boats = []; S.lives = 3; S.spawn = 1; S.fog = 0; S.caddy = null; S.cd = false; },
  angOf: (x, y) => Math.atan2(x - LX, LY - y),
  step(S, dt) {
    if (L()) S.a -= 2.4 * dt; if (R()) S.a += 2.4 * dt; S.a = Math.max(-1.4, Math.min(1.4, S.a));
    S.fog = Math.max(0, Math.sin(S.t / 8 - 1.2)); const len = 380 - 170 * S.fog;
    S.spawn -= dt; if (S.spawn <= 0) { S.spawn = Math.max(1.6, 3.2 - S.t / 40); const k = pick(['⛵', '🚤', '🛥️', '🛳️']); const x = 30 + Math.random() * 420, tx = 60 + Math.random() * 360; const ang = Math.atan2(tx - x, 300); const v = k === '🛳️' ? 16 : k === '🚤' ? 34 : 24; S.boats.push({ k, x, y: -10, vx: Math.sin(ang) * v, vy: Math.cos(ang) * v, lit: 0, need: k === '🛳️' ? 1.1 : 0.55, safe: false }); }
    if (S.t > 42 && !S.cd) { S.cd = true; S.caddy = { x: 470, y: 40, lit: 0 }; fx(S, 'Is that… CADDY the sea serpent?!', 240, 120, '#9ae6b4'); noise(0.8, 0.1, 150); }
    const inBeam = (x, y) => Math.hypot(x - LX, y - LY) < len && Math.abs(this.angOf(x, y) - S.a) < 0.15;
    for (const b of S.boats) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (!b.safe && inBeam(b.x, b.y)) { b.lit += dt; if (b.lit >= b.need) { b.safe = true; b.vy = -Math.abs(b.vy) * 0.8; b.vx = (b.x < LX ? -1 : 1) * 30; S.score += 10; beep([660, 880], 0.08, 'sine', 0.04, 0.08); fx(S, pick(['Thanks, keeper!', 'Phew!', '*toot toot*']), b.x, b.y, '#9ae6b4'); } }
      if (!b.safe && b.y > 292) { b.dead = true; S.lives--; noise(0.4, 0.15, 300); fx(S, 'CRUNCH! Onto the rocks', b.x, 280, '#fc8181'); }
    }
    S.boats = S.boats.filter(b => !b.dead && b.y > -40 && b.x > -40 && b.x < W + 40);
    const cd = S.caddy; if (cd) { const dx = LX - cd.x, dy = 290 - cd.y, l = Math.hypot(dx, dy); cd.x += dx / l * 16 * dt; cd.y += dy / l * 16 * dt; if (inBeam(cd.x, cd.y)) cd.lit += dt; if (cd.lit > 2) { S.caddy = null; S.score += 100; fx(S, 'Caddy blinks and dives. +100', 240, 150, '#ffd45c'); sfx.chime(); } else if (l < 20) { S.caddy = null; S.lives -= 2; fx(S, 'Caddy bumps the lighthouse!', 240, 260, '#fc8181'); noise(0.8, 0.2, 100); } }
    if (S.lives <= 0) return lose(S, 'YOU\'RE FIRED', `${S.score / 10 | 0} boats saved. The Harbour Commission sends a very polite, very Canadian termination letter.`);
    if (S.t >= 75) return win(S, 'DAWN AT BROCKTON POINT', 'Every boat home safe. As the sun rises, a sea otter knocks on the door and hands you a paycheque. The lighthouse has union rates.');
  },
  draw(S, c) {
    sky(c, '#050a1e', '#10284a'); c.fillStyle = '#fff'; for (let i = 0; i < 40; i++) c.fillRect((i * 83) % W, (i * 37) % 160, 1.5, 1.5);
    c.fillStyle = '#0c2440'; c.fillRect(0, 150, W, H); c.fillStyle = '#ffffff10'; for (let i = 0; i < 20; i++) c.fillRect((i * 61 + S.t * 12) % W, 160 + (i * 29) % 140, 30, 2);
    const len = 380 - 170 * S.fog; c.save(); c.translate(LX, LY); c.rotate(S.a); const gr = c.createLinearGradient(0, 0, 0, -len); gr.addColorStop(0, '#fff7c0cc'); gr.addColorStop(1, '#fff7c000'); c.fillStyle = gr; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.tan(0.15) * -len, -len); c.lineTo(Math.tan(0.15) * len, -len); c.fill(); c.restore();
    for (const b of S.boats) { emo(c, b.k, b.x, b.y, 22); if (!b.safe && b.lit > 0) bar(c, b.x - 12, b.y + 12, 24, 3, b.lit / b.need, '#ffd45c'); }
    if (S.caddy) { emo(c, '🐉', S.caddy.x, S.caddy.y, 34); bar(c, S.caddy.x - 15, S.caddy.y + 20, 30, 3, S.caddy.lit / 2, '#9ae6b4'); }
    c.fillStyle = '#4a4a4a'; for (let x = 0; x < W; x += 26) { c.beginPath(); c.arc(x + 10, 304 + hash(x, 1) * 6, 14, 0, 6.3); c.fill(); }
    c.fillStyle = '#f7f7f2'; c.fillRect(LX - 10, LY - 30, 20, 40); c.fillStyle = '#c53030'; c.fillRect(LX - 12, LY - 36, 24, 8); c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(LX, LY - 1, 5, 0, 6.3); c.fill();
    if (S.fog > 0.05) { c.fillStyle = `rgba(200,210,220,${S.fog * 0.35})`; c.fillRect(0, 0, W, H); }
    txt(c, Math.max(0, Math.ceil(75 - S.t)) + ' s to dawn', W - 8, 18, '#ffd45c', 13, 'right');
  },
  hud: S => `Saved ${S.score / 10 | 0} · Wrecks left ${S.lives}`,
};

// ================= 3. Auntie Fong's Tile Memory (concentration vs a sharp aunt) =================
const MJ = ['🐉', '🐼', '🎋', '🌸', '🥟', '🏮', '🍵', '🐟', '🧧', '🀄'];
const mahjong = {
  title: '🀄 Auntie Fong\'s Tiles', secret: 'hg_mahjong', cash: 80,
  help: 'Arrows move · <kbd>Space</kbd> flips a tile · find matching pairs; a match = go again · take turns with Auntie Fong · win more pairs than her (she wins ties: house rules)',
  init(S) { S.tiles = shuffle([...MJ, ...MJ]).map(f => ({ f, up: false, gone: false })); S.cur = 0; S.turn = 'you'; S.open = []; S.you = 0; S.aunt = 0; S.wait = 0; S.at = 1; S.mem = new Map(); S.catDone = false; S.cat = 0; S.say = '"Your turn, dear. Don\'t be shy."'; },
  flip(S, i) { const t = S.tiles[i]; t.up = true; S.open.push(i); beep([520 + S.open.length * 120], 0.05, 'triangle', 0.03); if (Math.random() < 0.6) S.mem.set(i, t.f); if (S.open.length === 2) S.wait = 0.8; },
  step(S, dt) {
    if (S.cat > 0) S.cat -= dt;
    if (S.wait > 0) {
      S.wait -= dt; if (S.wait > 0) return;
      const [a, b] = S.open.map(i => S.tiles[i]); S.open = [];
      if (a.f === b.f) { a.gone = b.gone = true; if (S.turn === 'you') { S.you++; S.score += 20; S.say = pick(['"Hmph. Lucky."', '"Ooh, not bad!"', '"My grandson can\'t do that."']); } else { S.aunt++; S.say = pick(['"Ha! Still got it."', '"Fifty years of mahjong, dear."', '"Easy."']); } for (const [k] of S.mem) if (S.tiles[k].gone) S.mem.delete(k); }
      else { a.up = b.up = false; S.turn = S.turn === 'you' ? 'aunt' : 'you'; S.at = 1; if (S.turn === 'you') S.say = '"Your turn."'; }
      if (S.you + S.aunt === 4 && !S.catDone) { S.catDone = true; const down = S.tiles.map((t, i) => i).filter(i => !S.tiles[i].gone); const i = pick(down); let j = pick(down); while (j === i) j = pick(down); [S.tiles[i].f, S.tiles[j].f] = [S.tiles[j].f, S.tiles[i].f]; S.mem.delete(i); S.mem.delete(j); S.cat = 2.5; S.say = '"MOCHI! Off the table!" (the cat swapped two tiles)'; noise(0.2, 0.05, 900); }
      if (S.tiles.every(t => t.gone)) { if (S.you > S.aunt) win(S, 'AUNTIE IS IMPRESSED', `${S.you} pairs to ${S.aunt}. She pinches your cheek, slips you a red envelope and says you can come to Sunday dim sum. Your grandparents never got that far.`); else lose(S, S.you === S.aunt ? 'A TIE (SO SHE WINS)' : 'AUNTIE WINS', `${S.you} to ${S.aunt}. "Practice, practice." She gives you a pork bun anyway.`); }
      return;
    }
    if (S.turn === 'you') {
      if (tL()) S.cur = (S.cur + 19) % 20; if (tR()) S.cur = (S.cur + 1) % 20; if (tU()) S.cur = (S.cur + 15) % 20; if (tD()) S.cur = (S.cur + 5) % 20;
      const t = S.tiles[S.cur]; if (sp() && !t.gone && !t.up) this.flip(S, S.cur);
    } else {
      S.at -= dt; if (S.at > 0) return; S.at = 0.6;
      const down = S.tiles.map((t, i) => i).filter(i => !S.tiles[i].gone && !S.tiles[i].up);
      let pickI = null;
      if (S.open.length === 0) { for (const [i, f] of S.mem) for (const [j, g] of S.mem) if (i !== j && f === g && down.includes(i) && down.includes(j)) pickI = i; }
      else { const f = S.tiles[S.open[0]].f; for (const [j, g] of S.mem) if (g === f && j !== S.open[0] && down.includes(j) && Math.random() < 0.85) pickI = j; }
      if (pickI === null) { const unk = down.filter(i => !S.mem.has(i)); pickI = pick(unk.length ? unk : down); }
      this.flip(S, pickI);
    }
  },
  draw(S, c) {
    c.fillStyle = '#7a1e1e'; c.fillRect(0, 0, W, H); c.fillStyle = '#1f5f3f'; c.fillRect(40, 40, 400, 260);
    S.tiles.forEach((t, i) => { const x = 60 + (i % 5) * 74, y = 52 + Math.floor(i / 5) * 60; if (t.gone) return; c.fillStyle = t.up ? '#f7f1e3' : '#e9d8a6'; c.fillRect(x, y, 62, 50); c.fillStyle = t.up ? '#d9c9a3' : '#2f855a'; c.fillRect(x, y + 44, 62, 6); if (t.up) emo(c, t.f, x + 31, y + 22, 28); else { c.strokeStyle = '#c9a26b'; c.strokeRect(x + 6, y + 6, 50, 34); } if (i === S.cur && S.turn === 'you') { c.strokeStyle = '#ffd45c'; c.lineWidth = 3; c.strokeRect(x - 3, y - 3, 68, 56); c.lineWidth = 1; } });
    if (S.cat > 0) emo(c, '🐈', 60 + (1 - S.cat / 2.5) * 380, 180, 40);
    emo(c, '👵', 30, 330, 34); txt(c, S.say, 54, 336, '#ffd45c', 13);
    txt(c, S.turn === 'you' ? 'YOUR TURN' : 'AUNTIE\'S TURN', W / 2, 26, '#fff', 15, 'center');
  },
  hud: S => `You ${S.you} · Auntie ${S.aunt}`,
};

// ================= 4. Down the Drain (sewer roguelike under Yaletown) =================
const SW = 15, SH = 10, ST = 32;
const sewer = {
  title: '🕳️ Down the Drain', secret: 'hg_sewer', cash: 150,
  help: 'Turn-based: arrows / <kbd>W A S D</kbd> step (walk into a monster to hit it) · <kbd>Space</kbd> wait a turn · 🧪 heals · take the ⬇ down 3 floors and defeat what lives at the bottom · the Yaletown toilets all flush in 150 s',
  init(S) { S.hp = 14; S.max = 14; S.floor = 0; S.flood = 150; S.log = 'You drop through the manhole. It smells like 1994.'; this.gen(S); },
  gen(S) {
    S.floor++; const g = Array.from({ length: SH }, () => Array(SW).fill('#')); let x = 7, y = 5; g[y][x] = '.';
    for (let i = 0; i < 140; i++) { const [dx, dy] = pick(DIRS); x = Math.max(1, Math.min(SW - 2, x + dx)); y = Math.max(1, Math.min(SH - 2, y + dy)); g[y][x] = '.'; }
    S.g = g; S.px = 7; S.py = 5; S.boss = false; S.allie = null;
    const open = []; g.forEach((r, yy) => r.forEach((ch, xx) => { if (ch === '.' && dist([xx, yy], [7, 5]) > 2) open.push([xx, yy]); }));
    const far = bfsFar(g, 7, 5); S.stairs = S.floor < 3 ? far : null; shuffle(open);
    S.mobs = []; const n = S.floor + 2; for (let i = 0; i < n && open.length; i++) { const [mx, my] = open.pop(); if (far && mx === far[0] && my === far[1]) { i--; continue; } const roach = Math.random() < 0.35; S.mobs.push({ x: mx, y: my, hp: roach ? 2 : 4, atk: 1, e: roach ? '🪳' : '🐀', name: roach ? 'cockroach' : 'sewer rat' }); }
    if (S.floor === 3) S.mobs.push({ x: far[0], y: far[1], hp: 16, atk: 2, e: '🟤', name: 'the FATBERG', boss: true });
    S.pots = []; for (let i = 0; i < 2 && open.length; i++) S.pots.push(open.pop());
  },
  turn(S, d) {
    if (d) { const nx = S.px + d[0], ny = S.py + d[1], m = S.mobs.find(m => m.x === nx && m.y === ny);
      if (m) { const dmg = 2 + Math.floor(Math.random() * 3); m.hp -= dmg; S.log = `You whack ${m.name} for ${dmg}.`; beep([220], 0.06, 'square', 0.04); if (m.hp <= 0) { S.mobs.splice(S.mobs.indexOf(m), 1); S.score += m.boss ? 200 : 20; S.log = m.boss ? 'The Fatberg splits open… out crawls ALLIE, a baby alligator flushed in 1994! She follows you.' : `The ${m.name} flees into a pipe.`; if (m.boss) { S.allie = [m.x, m.y]; S.exit = [m.x, m.y]; sfx.chime(); } } }
      else if (S.g[ny][nx] !== '#') { S.px = nx; S.py = ny;
        const pi = S.pots.findIndex(p => p[0] === nx && p[1] === ny); if (pi >= 0) { S.pots.splice(pi, 1); S.hp = Math.min(S.max, S.hp + 5); S.log = 'Glowing sewer potion. Tastes like Mountain Dew. +5'; sfx.chime(); }
        if (S.stairs && nx === S.stairs[0] && ny === S.stairs[1]) { S.max += 2; S.hp = Math.min(S.max, S.hp + 3); this.gen(S); S.log = `Floor ${S.floor}. ${S.floor === 3 ? 'Something big gurgles in the dark…' : 'Deeper and stinkier.'}`; beep([400, 300, 200], 0.1, 'sine', 0.05, 0.1); return; }
        if (S.exit && !S.mobs.some(m => m.boss) && Math.abs(nx - S.exit[0]) + Math.abs(ny - S.exit[1]) === 0) return win(S, 'BACK TO THE SURFACE', 'You climb out with Allie in your arms. The Stanley Park ecology team gives her a heated pond… and you a reward. Somewhere a sewer rat writes a book about you.');
      } else return; }
    for (const m of S.mobs) {
      if (m.boss && S.turnN % 2) continue;
      if (dist([m.x, m.y], [S.px, S.py]) === 1) { S.hp -= m.atk; S.log = `The ${m.name} ${m.boss ? 'SPLORTS' : 'bites'} you (-${m.atk}).`; noise(0.12, 0.08, 700); continue; }
      if (dist([m.x, m.y], [S.px, S.py]) > 7) continue;
      let best = null, bd = dist([m.x, m.y], [S.px, S.py]); for (const [dx, dy] of DIRS) { const nx = m.x + dx, ny = m.y + dy; if (S.g[ny][nx] === '#' || S.mobs.some(o => o.x === nx && o.y === ny) || (nx === S.px && ny === S.py)) continue; const v = dist([nx, ny], [S.px, S.py]); if (v < bd) { bd = v; best = [nx, ny]; } }
      if (best) [m.x, m.y] = best;
    }
    if (S.allie) S.allie = [S.px - 1, S.py];
    S.turnN = (S.turnN || 0) + 1;
    if (S.hp <= 0) lose(S, 'WASHED AWAY', `Floor ${S.floor}. You wake up on the Kits Beach sand at dawn, covered in a suspicious green glow.`);
  },
  step(S, dt) {
    S.flood -= dt; if (S.flood <= 0) return lose(S, 'THE 7 PM FLUSH', 'Every toilet in Yaletown flushes at once. You surf a brown wave out to False Creek. The ducks stare.');
    const d = dirInput(S, dt, 0.12, 0.16); if (d) this.turn(S, d); else if (tapped('Space')) this.turn(S, null);
  },
  draw(S, c) {
    c.fillStyle = '#0b1210'; c.fillRect(0, 0, W, H);
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) { const X = x * ST, Y = 24 + y * ST; if (S.g[y][x] === '#') { c.fillStyle = '#3b3329'; c.fillRect(X, Y, ST, ST); c.strokeStyle = '#2a241d'; c.strokeRect(X + 1, Y + 1, 15, 15); c.strokeRect(X + 16, Y + 16, 15, 15); } else { c.fillStyle = (x + y) % 2 ? '#233328' : '#203026'; c.fillRect(X, Y, ST, ST); if (hash(x, y + S.floor) > 0.8) { c.fillStyle = '#3ddc8433'; c.fillRect(X + 4, Y + 20, 20, 6); } } }
    if (S.stairs) emo(c, '⬇️', S.stairs[0] * ST + 16, 24 + S.stairs[1] * ST + 16, 22);
    if (S.exit && !S.mobs.some(m => m.boss)) emo(c, '🪜', S.exit[0] * ST + 16, 24 + S.exit[1] * ST + 16, 22);
    for (const p of S.pots) emo(c, '🧪', p[0] * ST + 16, 24 + p[1] * ST + 16, 20);
    for (const m of S.mobs) { if (m.boss) { c.fillStyle = '#8a7a4a'; c.beginPath(); c.arc(m.x * ST + 16, 24 + m.y * ST + 16, 18 + Math.sin(S.t * 3), 0, 6.3); c.fill(); emo(c, '👀', m.x * ST + 16, 24 + m.y * ST + 12, 14); } else emo(c, m.e, m.x * ST + 16, 24 + m.y * ST + 16, 22); }
    if (S.allie) emo(c, '🐊', S.allie[0] * ST + 16, 24 + S.allie[1] * ST + 16, 20);
    emo(c, '🧑‍🔧', S.px * ST + 16, 24 + S.py * ST + 16, 24);
    // torchlight
    const gr = c.createRadialGradient(S.px * ST + 16, 40 + S.py * ST, 40, S.px * ST + 16, 40 + S.py * ST, 200); gr.addColorStop(0, '#0000'); gr.addColorStop(1, '#000c'); c.fillStyle = gr; c.fillRect(0, 24, W, SH * ST);
    txt(c, S.log, 8, 16, '#cfe', 12); bar(c, 8, 348, 160, 8, S.hp / S.max, '#e53e3e'); txt(c, `HP ${S.hp}/${S.max}`, 176, 356, '#fff', 11);
    txt(c, `Floor ${S.floor}/3 · flush in ${Math.ceil(S.flood)} s`, W - 8, 356, S.flood < 30 ? '#fc8181' : '#ffd45c', 11, 'right');
  },
  hud: S => `Floor ${S.floor} · HP ${S.hp}`,
};
function bfsFar(g, sx, sy) { const seen = new Set([sy * SW + sx]); let q = [[sx, sy]], last = [sx, sy]; while (q.length) { const n = []; for (const [x, y] of q) { last = [x, y]; for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy, k = ny * SW + nx; if (g[ny]?.[nx] === '.' && !seen.has(k)) { seen.add(k); n.push([nx, ny]); } } } q = n; } return last; }

// ================= 5. Snack Stack (Tetris-like, inside a SkyTrain vending machine) =================
const VW = 10, VH = 18, VC = 18, VX = 150, VY = 22;
const SHAPES = { I: [[1, 1, 1, 1]], O: [[1, 1], [1, 1]], T: [[0, 1, 0], [1, 1, 1]], S: [[0, 1, 1], [1, 1, 0]], Z: [[1, 1, 0], [0, 1, 1]], J: [[1, 0, 0], [1, 1, 1]], L: [[0, 0, 1], [1, 1, 1]], G: [[1]] };
const SNACK = { I: ['#e53e3e', 'Pocky'], O: ['#f6e05e', 'Chips'], T: ['#805ad5', 'Gummies'], S: ['#38a169', 'Seaweed'], Z: ['#ed8936', 'Cheezies'], J: ['#3182ce', 'Water'], L: ['#d53f8c', 'Candy'], G: ['#ffd45c', 'GOLDEN NANAIMO BAR'] };
const rot = m => m[0].map((_, i) => m.map(r => r[i]).reverse());
const vending = {
  title: '🥤 Snack Stack', secret: 'hg_vending', cash: 100,
  help: '<kbd>A</kbd>/<kbd>D</kbd> move · <kbd>W</kbd> rotate · <kbd>S</kbd> drop faster · <kbd>Space</kbd> slam down · fill whole rows to vend them · vend 12 rows before the machine jams to the top · ⭐ a golden Nanaimo bar clears its row',
  init(S) { S.b = Array.from({ length: VH }, () => Array(VW).fill(0)); S.lines = 0; S.fall = 0; S.jam = false; S.shake = 0; S.next = this.rnd(); this.spawn(S); },
  rnd: () => Math.random() < 0.06 ? 'G' : pick(['I', 'O', 'T', 'S', 'Z', 'J', 'L']),
  fits(S, m, x, y) { for (let r = 0; r < m.length; r++) for (let c = 0; c < m[0].length; c++) if (m[r][c]) { const X = x + c, Y = y + r; if (X < 0 || X >= VW || Y >= VH || (Y >= 0 && S.b[Y][X])) return false; } return true; },
  spawn(S) { const k = S.next; S.next = this.rnd(); const m = SHAPES[k]; S.p = { k, m, x: Math.floor((VW - m[0].length) / 2), y: 0 }; if (!this.fits(S, m, S.p.x, S.p.y)) lose(S, 'MACHINE JAMMED', `${S.lines} rows vended. A TransLynx attendant thumps the machine. Nothing. "Out of order" sign goes up.`); },
  lock(S) {
    const { m, x, y, k } = S.p; for (let r = 0; r < m.length; r++) for (let c = 0; c < m[0].length; c++) if (m[r][c] && y + r >= 0) S.b[y + r][x + c] = k;
    let n = 0; for (let r = VH - 1; r >= 0; r--) { if (S.b[r].every(Boolean) || (k === 'G' && r === y)) { S.b.splice(r, 1); S.b.unshift(Array(VW).fill(0)); n++; r++; if (k === 'G') { k === 'G' && fx(S, 'GOLDEN NANAIMO BAR!', 240, 180, '#ffd45c'); } } }
    if (n) { S.lines += n; S.score += [0, 100, 300, 500, 800][Math.min(4, n)]; beep([500, 700, 900].slice(0, n + 1), 0.08, 'square', 0.04, 0.07); fx(S, n > 1 ? `${n} ROWS VENDED!` : '*ka-chunk*', VX + 90, VY + 140, '#9ae6b4'); }
    if (S.lines >= 5 && !S.jam) { S.jam = true; S.shake = 0.6; S.b.shift(); const row = Array(VW).fill('J'); row[Math.floor(Math.random() * VW)] = 0; S.b.push(row); fx(S, 'COIN JAM! Someone kicked the machine', 240, 120, '#fc8181'); noise(0.4, 0.2, 200); }
    if (S.lines >= 12) return win(S, 'ALL SNACKS VENDED', 'The machine coughs up every loonie anyone ever lost in it since 1986. Also a Compass Card from the Expo 86 era. Collectible!');
    this.spawn(S);
  },
  step(S, dt) {
    S.shake -= dt; const p = S.p;
    if (tL() && this.fits(S, p.m, p.x - 1, p.y)) p.x--; if (tR() && this.fits(S, p.m, p.x + 1, p.y)) p.x++;
    if (tU()) { const m = rot(p.m); for (const o of [0, -1, 1, -2, 2]) if (this.fits(S, m, p.x + o, p.y)) { p.m = m; p.x += o; break; } }
    if (tapped('Space')) { while (this.fits(S, p.m, p.x, p.y + 1)) p.y++; this.lock(S); return; }
    S.fall += dt * (D() ? 8 : 1); const g = Math.max(0.14, 0.7 - S.lines * 0.04);
    if (S.fall >= g) { S.fall = 0; if (this.fits(S, p.m, p.x, p.y + 1)) p.y++; else this.lock(S); }
  },
  draw(S, c) {
    c.fillStyle = '#1a202c'; c.fillRect(0, 0, W, H); const sx = S.shake > 0 ? Math.sin(S.t * 80) * 4 : 0;
    c.fillStyle = '#2b6cb0'; c.fillRect(VX - 14 + sx, 6, VW * VC + 28, H - 12); c.fillStyle = '#0a0f1a'; c.fillRect(VX + sx, VY, VW * VC, VH * VC);
    const cell = (x, y, k) => { const [col] = SNACK[k]; c.fillStyle = col; c.fillRect(VX + sx + x * VC + 1, VY + y * VC + 1, VC - 2, VC - 2); c.fillStyle = '#ffffff44'; c.fillRect(VX + sx + x * VC + 2, VY + y * VC + 2, VC - 4, 4); if (k === 'G') emo(c, '⭐', VX + sx + x * VC + 9, VY + y * VC + 9, 12); };
    S.b.forEach((r, y) => r.forEach((k, x) => { if (k) cell(x, y, k); }));
    if (S.p && !S.over) { let gy = S.p.y; while (this.fits(S, S.p.m, S.p.x, gy + 1)) gy++; S.p.m.forEach((r, y) => r.forEach((v, x) => { if (v) { c.strokeStyle = '#fff4'; c.strokeRect(VX + sx + (S.p.x + x) * VC + 2, VY + (gy + y) * VC + 2, VC - 4, VC - 4); cell(S.p.x + x, S.p.y + y, S.p.k); } })); }
    txt(c, 'NEXT', 380, 40, '#fff', 13); SHAPES[S.next].forEach((r, y) => r.forEach((v, x) => { if (v) { c.fillStyle = SNACK[S.next][0]; c.fillRect(380 + x * 14, 50 + y * 14, 12, 12); } })); txt(c, SNACK[S.next][1], 380, 100, '#cbd5e0', 11);
    txt(c, `${S.lines}/12 rows`, 20, 40, '#ffd45c', 15); txt(c, 'TRANSLYNX', 20, 330, '#90cdf4', 12); txt(c, 'SNACKS', 20, 346, '#90cdf4', 12);
  },
  hud: S => `Rows ${S.lines}/12 · Score ${S.score}`,
};

// ================= 6. The Cave Under Grouse (text adventure) =================
const CAVE = {
  mouth: S => ({ t: 'You squeeze through a crack behind a boulder on Grouse Mountain. A cave! It smells of wet dog and cinnamon buns.' + (S.inv.lantern ? '' : ' A rusty lantern hangs on a hook.'), o: [!S.inv.lantern && ['Take the lantern', () => { S.inv.lantern = true; return 'mouth'; }], ['Go deeper', () => S.inv.lantern ? 'fork' : (S.say = 'It\'s pitch black. You bonk your head on a stalactite.', 'mouth')], ['Leave (this is a bad idea)', () => 'quit']] }),
  fork: S => ({ t: 'The tunnel splits three ways. Left: a sweet draft that smells of honey. Right: very loud snoring. Ahead: a hand-painted sign, "SOCKS →". Far above you hear the Grouse gondola hum.', o: [['Go left', () => 'hive'], ['Go right', () => 'bear'], ['Go ahead', () => 'ledge'], ['Back to the entrance', () => 'mouth']] }),
  hive: S => ({ t: S.inv.honey ? 'The wild bees buzz contentedly. They\'ve forgiven you for the jar.' : 'Wild bees have built a nest in the rock. Golden honey drips into an old jam jar.', o: [!S.inv.honey && ['Take the honey jar', () => { S.inv.honey = true; S.say = 'You slide the jar out. The bees allow it. Barely.'; return 'hive'; }], ['Stick your hand in the hive', () => 'stung'], ['Back', () => 'fork']] }),
  bear: S => ({ t: S.inv.sock ? 'The bear is happily eating honey. It waves a paw at you.' : 'A black bear snores on top of a mountain of mismatched socks. One HUGE sock, size 38, sticks out from under its belly.', o: [!S.inv.sock && S.inv.honey && ['Offer the honey jar', () => { S.inv.sock = true; S.inv.honey = false; S.say = 'The bear sniffs, grabs the honey and rolls over. You grab the giant sock!'; return 'bear'; }], !S.inv.sock && ['Tiptoe over and grab the sock', () => 'mauled'], ['Back away slowly', () => 'fork']] }),
  ledge: S => ({ t: 'A hoary marmot blocks a narrow ledge over a bottomless pit. "WHISTLE! Answer my riddle or go home. What has a bottom at the top?"', o: [['"Your legs"', () => (S.say = '"Correct. Annoying, but correct." The marmot scoots aside.', 'door')], ['"The Grouse Grind"', () => 'fall'], ['"A pit"', () => 'fall'], ['Back', () => 'fork']] }),
  door: S => ({ t: 'A tiny round wooden door with a brass knocker shaped like a giant foot. A note: "Gone looking for my lucky sock. Back soon. —S."', o: [['Knock', () => S.inv.sock ? 'sas' : (S.say = 'No answer. Just an echo… and someone sobbing softly about socks.', 'door')], ['Back', () => 'ledge']] }),
};
const CAVE_END = { quit: 'You chicken out. Probably wise. A raven laughs at you on the way down.', stung: 'You run out of the cave screaming. The bees file a noise complaint with the District of North Vancouver.', mauled: 'The bear wakes up VERY grumpy. You sprint down the Grouse Grind in record time. Your time is not recorded.', fall: 'The marmot whistles. You flinch… and fall into the pit. You land on a pile of lost ski mittens and get rescued by ski patrol.', dark: 'Your lantern flickers out. A ski patroller finds you next morning following the smell of cinnamon buns.' };
const cave = {
  title: '🦶 The Cave Under Grouse', secret: 'hg_cave', cash: 150,
  help: 'A text adventure · keys <kbd>1</kbd>–<kbd>4</kbd> (or arrows + <kbd>Space</kbd>) pick what you do · the lantern only has oil for 16 moves',
  init(S) { S.node = 'mouth'; S.inv = {}; S.fuel = 16; S.sel = 0; S.say = ''; },
  opts(S) { const n = CAVE[S.node](S); return { t: n.t, o: n.o.filter(Boolean) }; },
  choose(S, i) {
    const { o } = this.opts(S); if (!o[i]) return; S.say = ''; const nx = o[i][1](); beep([440], 0.05, 'triangle', 0.03); S.sel = 0;
    if (S.inv.lantern) S.fuel--;
    if (nx === 'sas') return win(S, 'THE SASQUATCH', 'The door opens. A 2.4 m Sasquatch in a bathrobe bursts into happy tears: his LUCKY sock! He shows you a wall of blurry photos of himself. "They\'re blurry because I was always running around looking for this." You take a selfie together. It comes out blurry. Of course.');
    if (CAVE_END[nx]) return lose(S, 'THE END (THE BAD ONE)', CAVE_END[nx]);
    S.node = nx; if (S.inv.lantern && S.fuel <= 0) return lose(S, 'DARKNESS', CAVE_END.dark);
  },
  step(S, dt) { const n = digit(); if (n) return this.choose(S, n - 1); const { o } = this.opts(S); if (tU()) S.sel = (S.sel + o.length - 1) % o.length; if (tD()) S.sel = (S.sel + 1) % o.length; if (tapped('Space') || tapped('Enter')) this.choose(S, S.sel); },
  draw(S, c) {
    c.fillStyle = '#100c08'; c.fillRect(0, 0, W, H); const lit = S.inv.lantern ? 0.25 + 0.75 * S.fuel / 16 : 0.15;
    const gr = c.createRadialGradient(240, 120, 10, 240, 120, 260); gr.addColorStop(0, `rgba(255,190,90,${lit * 0.35})`); gr.addColorStop(1, '#0000'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
    emo(c, { mouth: '🕳️', fork: '🔱', hive: '🐝', bear: '🐻', ledge: '🦫', door: '🚪' }[S.node] || '🕳️', 420, 60, 46);
    const { t, o } = this.opts(S); const n = wrap(c, t, 20, 40, 360, 19, '#f1e4c8', 15);
    if (S.say) wrap(c, S.say, 20, 50 + n * 19, 400, 18, '#9ae6b4', 14);
    o.forEach((op, i) => { const y = 214 + i * 30; c.fillStyle = i === S.sel ? '#ffd45c33' : '#ffffff10'; c.fillRect(20, y - 19, 440, 26); txt(c, `${i + 1}. ${op[0]}`, 30, y, i === S.sel ? '#ffd45c' : '#fff', 15); });
    txt(c, (S.inv.lantern ? '🏮 oil ' + S.fuel : 'no light') + (S.inv.honey ? ' · 🍯' : '') + (S.inv.sock ? ' · 🧦 (size 38)' : ''), 20, 350, '#cbd5e0', 12);
  },
  hud: S => S.inv.lantern ? `Lantern oil ${S.fuel}` : 'In the dark',
};

// ================= 7. Driftwood Fort Defence (lane defence at Spanish Banks) =================
const FC = 48, FR = 56, FY = 60, ROWS = 5, COLS = 9;
const UNITS = { 1: { e: '🥏', cost: 50, hp: 5, name: 'Frisbee kid' }, 2: { e: '🪵', cost: 25, hp: 16, name: 'Driftwood wall' }, 3: { e: '🐕', cost: 100, hp: 10, name: 'Beach dog' } };
const FOES = { goose: { e: '🪿', hp: 4, sp: 13, dps: 1 }, gull: { e: '🐦', hp: 2, sp: 24, dps: 0.7 }, coon: { e: '🦝', hp: 9, sp: 8, dps: 2 }, king: { e: '🪿', hp: 30, sp: 7, dps: 3, big: true } };
const fort = {
  title: '🏖️ Driftwood Fort Defence', secret: 'hg_fort', cash: 110,
  help: 'Arrows move the cursor · <kbd>1</kbd> 🥏 Frisbee kid (50) throws frisbees · <kbd>2</kbd> 🪵 driftwood wall (25) · <kbd>3</kbd> 🐕 beach dog (100) barks foes back · you earn 🐚 sand dollars over time · don\'t let 3 raiders reach your picnic · survive 5 waves',
  init(S) { S.cur = [2, 2]; S.cash = 100; S.inc = 0; S.lives = 3; S.u = []; S.foes = []; S.shots = []; S.wave = 0; S.waveT = 3; S.queue = []; S.tip = false; },
  makeWave(S) { S.wave++; const n = 4 + S.wave * 3; for (let i = 0; i < n; i++) { const r = Math.random(); S.queue.push({ at: S.t + i * Math.max(1.1, 3 - S.wave * 0.35) + Math.random(), k: S.wave >= 3 && r < 0.2 ? 'coon' : r < 0.55 ? 'goose' : 'gull', lane: Math.floor(Math.random() * ROWS) }); } if (S.wave === 5) S.queue.push({ at: S.t + n * 1.2, k: 'king', lane: 2 }); fx(S, S.wave === 5 ? 'FINAL WAVE: THE GOOSE KING!' : `WAVE ${S.wave}`, 240, 40, '#ffd45c'); },
  step(S, dt) {
    S.inc += dt; if (S.inc >= 4) { S.inc = 0; S.cash += 25; }
    if (S.t > 50 && !S.tip) { S.tip = true; S.cash += 100; fx(S, 'Volleyball crowd tips you 100 🐚!', 240, 180, '#9ae6b4'); sfx.chime(); }
    if (tL()) S.cur[0] = Math.max(1, S.cur[0] - 1); if (tR()) S.cur[0] = Math.min(COLS - 1, S.cur[0] + 1); if (tU()) S.cur[1] = Math.max(0, S.cur[1] - 1); if (tD()) S.cur[1] = Math.min(ROWS - 1, S.cur[1] + 1);
    const n = digit(); if (UNITS[n]) { const U = UNITS[n]; if (S.u.some(u => u.c === S.cur[0] && u.r === S.cur[1])) fx(S, 'Taken', S.cur[0] * FC + 24, FY + S.cur[1] * FR, '#fff'); else if (S.cash < U.cost) fx(S, 'Not enough 🐚', S.cur[0] * FC + 24, FY + S.cur[1] * FR, '#fc8181'); else { S.cash -= U.cost; S.u.push({ k: n, c: S.cur[0], r: S.cur[1], hp: U.hp, cd: 0.5 }); beep([600], 0.05, 'square', 0.03); } }
    S.waveT -= dt; if (S.wave < 5 && S.waveT <= 0 && !S.queue.length && !S.foes.length) { this.makeWave(S); S.waveT = 4; }
    for (const q of S.queue) if (q.at <= S.t) { const F = FOES[q.k]; S.foes.push({ k: q.k, ...F, max: F.hp, x: W + 10, r: q.lane }); q.done = true; } S.queue = S.queue.filter(q => !q.done);
    for (const u of S.u) { u.cd -= dt; const ahead = S.foes.filter(f => f.r === u.r && f.x > u.c * FC);
      if (u.k === 1 && u.cd <= 0 && ahead.length) { u.cd = 1.2; S.shots.push({ x: u.c * FC + 30, r: u.r }); }
      if (u.k === 3 && u.cd <= 0) { const f = ahead.find(f => f.x - u.c * FC < FC * 2.5); if (f) { u.cd = 2.2; f.x += 70; f.hp -= 1; fx(S, 'WOOF!', u.c * FC + 24, FY + u.r * FR, '#fff'); beep([180, 140], 0.08, 'sawtooth', 0.05, 0.06); } } }
    for (const s of S.shots) { s.x += 230 * dt; const f = S.foes.find(f => f.r === s.r && Math.abs(f.x - s.x) < 16); if (f) { f.hp--; s.dead = true; } } S.shots = S.shots.filter(s => !s.dead && s.x < W);
    for (const f of S.foes) { const col = Math.floor((f.x - 6) / FC); const u = S.u.find(u => u.r === f.r && u.c === col);
      if (u) { u.hp -= f.dps * dt; if (u.hp <= 0) { S.u.splice(S.u.indexOf(u), 1); fx(S, 'CHOMP', u.c * FC + 24, FY + u.r * FR, '#fc8181'); } } else f.x -= f.sp * dt;
      if (f.hp <= 0) { f.dead = true; S.cash += 5; S.score += f.big ? 200 : 10; if (f.big) { fx(S, 'The Goose King retreats to Lost Lagoon!', 240, 200, '#ffd45c'); sfx.chime(); } }
      if (f.x < 40) { f.dead = true; S.lives--; noise(0.3, 0.1, 400); fx(S, 'They got a sandwich!', 40, FY + f.r * FR, '#fc8181'); } }
    S.foes = S.foes.filter(f => !f.dead);
    if (S.lives <= 0) return lose(S, 'PICNIC RUINED', `Wave ${S.wave}. The geese eat your entire picnic and then hiss at you for bringing so little.`);
    if (S.wave >= 5 && !S.queue.length && !S.foes.length) return win(S, 'THE FORT STANDS!', 'The last goose waddles off in disgrace. Kids from all along Spanish Banks bring you driftwood medals, and someone\'s grandma pays you in loonies.');
  },
  draw(S, c) {
    sky(c, '#87ceeb', '#e6d3a3'); c.fillStyle = '#e6d3a3'; c.fillRect(0, FY - 4, W, ROWS * FR + 8);
    for (let r = 0; r < ROWS; r++) for (let col = 1; col < COLS; col++) { c.fillStyle = (r + col) % 2 ? '#dcc58f' : '#e3cf9b'; c.fillRect(col * FC, FY + r * FR, FC, FR); }
    for (let r = 0; r < ROWS; r++) emo(c, r < S.lives + 1 ? '🧺' : '🥪', 22, FY + r * FR + 28, 26);
    for (const u of S.u) emo(c, UNITS[u.k].e, u.c * FC + 24, FY + u.r * FR + 28, 28);
    for (const s of S.shots) emo(c, '🥏', s.x, FY + s.r * FR + 22, 14);
    for (const f of S.foes) { emo(c, f.e, f.x, FY + f.r * FR + 28, f.big ? 44 : 28); if (f.big) emo(c, '👑', f.x, FY + f.r * FR + 2, 18); bar(c, f.x - 12, FY + f.r * FR + 48, 24, 3, f.hp / f.max, '#e53e3e'); }
    c.strokeStyle = '#ffd45c'; c.lineWidth = 3; c.strokeRect(S.cur[0] * FC + 2, FY + S.cur[1] * FR + 2, FC - 4, FR - 4); c.lineWidth = 1;
    txt(c, `🐚 ${S.cash}`, 10, 24, '#1a202c', 18); txt(c, '1 🥏 50   2 🪵 25   3 🐕 100', W - 10, 24, '#1a202c', 14, 'right'); txt(c, `Wave ${S.wave}/5 · picnics left ${S.lives}`, 10, 46, '#1a202c', 12);
  },
  hud: S => `Wave ${S.wave}/5 · 🐚 ${S.cash} · picnics ${S.lives}`,
};

// ================= 8. Tide Pool Rescue (Sokoban at Lighthouse Park) =================
export const TIDE_LVLS = [
  ['#######', '#.....#', '#.$o..#', '#.@...#', '#..$o.#', '#.....#', '#######'],
  ['########', '#......#', '#.$..$.#', '#.#o#..#', '#..@.o.#', '#..$...#', '#....o.#', '########'],
  ['#########', '#...#...#', '#.$...o.#', '#.#.#.#.#', '#o..@.$.#', '#.#.#.#.#', '#.$...o.#', '#...#...#', '#########'],
];
const tide = {
  title: '🦀 Tide Pool Rescue', secret: 'hg_tide', cash: 90,
  help: 'Arrows / <kbd>W A S D</kbd> walk · push the stranded sea stars ⭐ into the pools 🔵 (you can only push, never pull) · <kbd>U</kbd> undo · <kbd>R</kbd> restart the pool · 3 pools before the tide comes back in (150 s)',
  init(S) { S.lvl = 0; S.tide = 150; this.load(S); },
  load(S) { const g = grid(TIDE_LVLS[S.lvl]); S.goals = [...findCh(g, 'o'), ...findCh(g, '*')]; S.stars = [...findCh(g, '$'), ...findCh(g, '*')]; [[S.px, S.py]] = findCh(g, '@'); S.walls = g.map(r => r.map(ch => ch === '#')); S.hist = []; S.ink = S.lvl === 2; if (S.ink) fx(S, 'An octopus squirts ink! 🐙', 240, 60, '#fff'); },
  solved: S => S.stars.every(([x, y]) => S.goals.some(g => g[0] === x && g[1] === y)),
  step(S, dt) {
    S.tide -= dt; if (S.tide <= 0) return lose(S, 'THE TIDE CAME IN', `${S.lvl} pools saved. The sea stars float off, mildly offended. The ocean always wins.`);
    if (tapped('KeyR')) return this.load(S);
    if (tapped('KeyU') && S.hist.length) { const h = S.hist.pop(); S.px = h[0]; S.py = h[1]; S.stars = h[2]; return; }
    const d = dirInput(S, dt, 0.1, 0.15); if (!d) return;
    const nx = S.px + d[0], ny = S.py + d[1]; if (S.walls[ny][nx]) return;
    const si = S.stars.findIndex(s => s[0] === nx && s[1] === ny);
    if (si >= 0) { const bx = nx + d[0], by = ny + d[1]; if (S.walls[by][bx] || S.stars.some(s => s[0] === bx && s[1] === by)) return; S.hist.push([S.px, S.py, S.stars.map(s => [...s])]); S.stars[si] = [bx, by]; beep([300], 0.05, 'triangle', 0.03); }
    else S.hist.push([S.px, S.py, S.stars.map(s => [...s])]);
    S.px = nx; S.py = ny;
    if (this.solved(S)) { S.score += 100 + Math.round(S.tide); sfx.chime(); S.lvl++; if (S.lvl >= TIDE_LVLS.length) return win(S, 'ALL STARS SAVED', 'The last sea star turns out to be a sunflower star, the species that nearly vanished from BC in 2014. A marine biologist hiding behind a rock nearly cries, and gives you her research grant\'s petty cash.'); fx(S, 'POOL SAVED!', 240, 40, '#9ae6b4'); this.load(S); }
  },
  draw(S, c) {
    c.fillStyle = '#20384a'; c.fillRect(0, 0, W, H); const n = TIDE_LVLS[S.lvl % 3].length, T = Math.floor(300 / n), ox = (W - T * TIDE_LVLS[S.lvl % 3][0].length) / 2, oy = 36;
    S.walls.forEach((r, y) => r.forEach((w, x) => { c.fillStyle = w ? (hash(x, y) > 0.5 ? '#4a4f55' : '#565b61') : (hash(x, y) > 0.5 ? '#8c7b62' : '#968568'); c.fillRect(ox + x * T, oy + y * T, T, T); if (!w && hash(y, x) > 0.85) emo(c, '🐚', ox + x * T + T / 2, oy + y * T + T / 2, T * 0.3); }));
    for (const [x, y] of S.goals) { c.fillStyle = '#2b9bd6'; c.beginPath(); c.arc(ox + x * T + T / 2, oy + y * T + T / 2, T * 0.42, 0, 6.3); c.fill(); }
    for (const [x, y] of S.stars) { const ok = S.goals.some(g => g[0] === x && g[1] === y); emo(c, '⭐', ox + x * T + T / 2, oy + y * T + T / 2, T * 0.7); if (ok) { c.strokeStyle = '#9ae6b4'; c.lineWidth = 3; c.strokeRect(ox + x * T + 3, oy + y * T + 3, T - 6, T - 6); c.lineWidth = 1; } }
    emo(c, '🧒', ox + S.px * T + T / 2, oy + S.py * T + T / 2, T * 0.7);
    if (S.ink) { const cx2 = ox + S.px * T + T / 2, cy2 = oy + S.py * T + T / 2, gr = c.createRadialGradient(cx2, cy2, T * 1.2, cx2, cy2, T * 3.2); gr.addColorStop(0, '#0000'); gr.addColorStop(1, '#0a0614f2'); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
    txt(c, `Pool ${Math.min(3, S.lvl + 1)}/3`, 10, 22, '#fff', 15); txt(c, `Tide in ${Math.ceil(S.tide)} s`, W - 10, 22, S.tide < 30 ? '#fc8181' : '#9ae6b4', 15, 'right');
    c.fillStyle = '#2b6cb055'; c.fillRect(0, H - 22 * (1 - S.tide / 150), W, 40);
  },
  hud: S => `Pool ${Math.min(3, S.lvl + 1)}/3 · tide ${Math.ceil(S.tide)} s`,
};

// ================= 9. Lift Shack Legend (slalom vs the ghost of '88) =================
const NG = 36, GAP = 200;
const slalom = {
  title: '⛷️ Lift Shack Legend', secret: 'hg_slalom', cash: 100,
  help: '<kbd>A</kbd>/<kbd>D</kbd> carve · <kbd>W</kbd> tuck (faster) · <kbd>S</kbd> brake · go between every pair of flags 🚩 (a miss = +3 s, 5 misses = out) · dodge trees · beat the ghost of Moe "the Mogul" MacPhee\'s 1988 record',
  init(S) { S.x = 240; S.y = 0; S.v = 120; S.gi = 0; S.miss = 0; S.pen = 0; S.stun = 0; S.ghost = 22; S.sas = null;
    S.gates = []; let gx = 240; for (let i = 0; i < NG; i++) { gx = Math.max(110, Math.min(370, gx + (Math.random() - 0.5) * 180)); S.gates.push({ y: 300 + i * GAP, x: gx }); }
    S.trees = []; for (let y = 400; y < 300 + NG * GAP; y += 55) { const x = 40 + Math.random() * 400, g = S.gates.find(g => Math.abs(g.y - y) < GAP / 2); if (g && Math.abs(g.x - x) < 80) continue; S.trees.push({ x, y }); }
    S.end = 300 + NG * GAP; },
  step(S, dt) {
    S.stun -= dt; const tuck = U(), brake = D();
    const vmax = tuck ? 430 : 340; if (S.stun > 0) S.v = Math.max(40, S.v - 300 * dt); else S.v += ((brake ? 90 : vmax) - S.v) * dt * (brake ? 3 : 0.9);
    const steer = (R() ? 1 : 0) - (L() ? 1 : 0); S.x = Math.max(20, Math.min(W - 20, S.x + steer * (tuck ? 140 : 200) * dt)); if (steer) S.v -= 25 * dt;
    const y0 = S.y; S.y += S.v * dt;
    const g = S.gates[S.gi]; if (g && y0 < g.y && S.y >= g.y) { S.gi++; if (Math.abs(S.x - g.x) < 46) { S.score += 10; beep([880], 0.04, 'sine', 0.03); } else { S.miss++; S.pen += 3; fx(S, 'MISSED GATE +3 s', 240, 120, '#fc8181'); noise(0.1, 0.05, 900); if (S.miss >= 5) return lose(S, 'DISQUALIFIED', 'Five missed gates. Moe\'s ghost shakes his head and goes back to haunting the T-bar.'); } }
    for (const tr of S.trees) if (!tr.hit && Math.abs(tr.y - S.y) < 14 && Math.abs(tr.x - S.x) < 20) { tr.hit = true; S.stun = 0.8; fx(S, 'TREE! Wipeout', S.x, 100, '#fc8181'); noise(0.3, 0.1, 400); }
    if (S.gi === 20 && !S.sas) { S.sas = { x: S.x < 240 ? 400 : 80, y: S.y - 60 }; fx(S, 'Was that… a Sasquatch on a snowboard?!', 240, 200, '#9ae6b4'); }
    if (S.sas) S.sas.y += (S.v + 160) * dt;
    if (S.y >= S.end) { const tm = S.t + S.pen; S.score = Math.round(1000 - tm * 10); if (tm < S.ghost) win(S, 'NEW HILL RECORD!', `${tm.toFixed(2)} s vs Moe's ${S.ghost.toFixed(2)} s. His ghost tips a neon headband to you and fades into the 1988 powder. The liftie pays out the shack's betting jar.`); else lose(S, 'THE GHOST WINS', `${tm.toFixed(2)} s vs ${S.ghost.toFixed(2)} s. "Tuck, kid! TUCK!" echoes from the lift line.`); }
  },
  draw(S, c) {
    c.fillStyle = '#f4f8ff'; c.fillRect(0, 0, W, H); const top = S.y - 90 + 0;
    c.fillStyle = '#dde6f5'; for (let i = 0; i < 30; i++) { const yy = ((i * 97 - top) % 420 + 420) % 420 - 30; c.fillRect((i * 151) % W, yy, 40, 3); }
    for (const g of S.gates) { const yy = g.y - top; if (yy < -30 || yy > H + 30) continue; emo(c, '🚩', g.x - 46, yy, 22); emo(c, '🚩', g.x + 46, yy, 22); c.fillStyle = '#e53e3e22'; c.fillRect(g.x - 46, yy - 2, 92, 4); }
    for (const tr of S.trees) { const yy = tr.y - top; if (yy > -30 && yy < H + 30) emo(c, '🌲', tr.x, yy, 30); }
    const gy = (S.t / S.ghost) * (S.end) - top; c.globalAlpha = 0.4; emo(c, '👻', S.gates[Math.min(NG - 1, Math.floor((S.t / S.ghost) * NG))].x, Math.max(-20, Math.min(H + 20, gy)), 26); c.globalAlpha = 1;
    if (S.sas) emo(c, '🦍', S.sas.x, S.sas.y - top, 34);
    emo(c, S.stun > 0 ? '💫' : '⛷️', S.x, 90, 30);
    txt(c, `${(S.t + S.pen).toFixed(1)} s`, 10, 22, '#1a202c', 16); txt(c, `Ghost '88: ${S.ghost} s`, W - 10, 22, '#4a5568', 13, 'right'); txt(c, `${Math.round(S.v * 0.25)} km/h · gate ${S.gi}/${NG}`, 10, 42, '#4a5568', 12);
  },
  hud: S => `Gate ${S.gi}/${NG} · misses ${S.miss}`,
};

export const GAMES1 = { gnome, beam, mahjong, sewer, vending, cave, fort, tide, slalom };
