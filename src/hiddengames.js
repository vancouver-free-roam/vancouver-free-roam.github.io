// Hidden easter-egg games: 18 secret games behind small, easy-to-miss props around Vancouver and BC (no minimap
// markers). Press E at a prop for its story, then the game opens in the minigames.js overlay. Winning one gives cash +
// a secret and a whispered hint about where another game hides; finding all 18 gives a meta secret.
import * as THREE from 'three';
import { G, scene, std, addMesh, toXZ, tapped, canvasTex } from './core.js';
import { isWater, groundY } from './terrain.js';
import { walkY, buildingAt } from './city.js';
import { SPOTS } from './landmarks.js';
import { discover } from './missions.js';
import { ui } from './ui.js';
import { beep, sfx } from './sound.js';
import { MG, openGame, registerGame, minigameOpen } from './minigames.js';
import { K, pay } from './hgkit.js';
import { GAMES1 } from './hgames1.js';
import { GAMES2 } from './hgames2.js';
import { MAZE } from './vandusen.js';

const ALL = { ...GAMES1, ...GAMES2 };
// id: [lat, lon] (or a SPOTS id), the prompt label, the story card, and the hint another game's ending gives for it
const HIDE = {
  gnome: { spot: 'hollowtree', label: '✨ A glowing knot-hole in the Hollow Tree… peek inside', story: 'You put your eye to the knot-hole. A tiny voice: "Oh thank goodness, a big one! The Underroot needs a hero. The Elder is locked behind the root door and only 3 golden acorns open it." You shrink. Of course you shrink.', hint: 'Stanley Park: a knot-hole in the Hollow Tree glows at night… and in the day, honestly.' },
  beam: { at: [49.3009, -123.1170], label: '🚪 A tiny red door by Brockton Point Lighthouse', story: 'The keeper\'s note on the door: "Gone to the washroom. Back in 75 seconds. PLEASE keep the light on the boats. Fog\'s coming." Through the door, the lamp room. Oh no.', hint: 'Brockton Point: the lighthouse has a tiny red door nobody notices.' },
  mahjong: { at: [49.2791, -123.0990], label: '🀄 A folding table with tiles laid out… and an empty stool', story: 'Auntie Fong looks up from her tea. "You. You look like you have a good memory. Sit. We play pairs. If you beat me, I tell you a secret." Her cat Mochi opens one eye.', hint: 'Chinatown: listen for clicking tiles at a folding table off Keefer Street.' },
  sewer: { at: [49.2753, -123.1213], label: '🕳️ A manhole cover leaking green light… lift it', story: 'A rusty ladder goes down into the Yaletown storm drains. Something down there gurgles. A note on the ladder: "Lost: baby alligator, answers to Allie. Flushed 1994. Sorry." The sign below says the 7 PM flush is in 150 seconds.', hint: 'Yaletown: one manhole cover on Hamilton Street glows green.' },
  vending: { at: [49.2627, -123.0688], label: '🥤 An old vending machine flashing "SNACK STACK"', story: 'Your loonie drops in and the machine wakes up: "SNACK STACK v1.0 (EXPO 86 EDITION). STACK SNACKS TO VEND THEM." It shudders like it has never been played. It hasn\'t.', hint: 'Commercial–Broadway station: an Expo 86 vending machine still flickers.' },
  cave: { at: [49.3795, -123.0790], label: '👀 Two eyes blink from a crack in the rocks…', story: 'The eyes vanish. A smell of wet dog and cinnamon buns drifts out of a crack behind a boulder on Grouse Mountain. Someone has painted a tiny footprint above it. A BIG footprint.', hint: 'Grouse Mountain: something with big feet lives behind a boulder near the Peak Chalet.' },
  fort: { at: [49.2768, -123.2140], label: '🪵 A driftwood fort with a tiny flag… and a goose watching it', story: 'Three kids run up: "Are you the new fort commander? The geese attack at noon. Every day. They want the picnic." A goose behind them narrows its eyes.', hint: 'Spanish Banks: a driftwood fort needs a commander.' },
  tide: { at: [49.3297, -123.2638], label: '⭐ A rock pool with a sea star stranded beside it', story: 'A kid in rubber boots: "The tide went out too far and the sea stars are stuck! Push them back into the pools before the water comes back. You can only push them, they\'re squishy."', hint: 'Lighthouse Park: sea stars are stranded by the rock pools.' },
  slalom: { at: [49.3955, -123.2050], label: '🏚️ An old liftie shack with a light on', story: 'Inside, the liftie (Dale) is watching a VHS tape: "That\'s Moe the Mogul, 1988. Hill record. Nobody\'s beaten it. His ghost still skis it on foggy days." The tape flickers. Moe waves at you.', hint: 'Cypress Mountain: the old liftie shack has a VHS of a 1988 ski race.' },
  gullpac: { at: [49.2722, -123.1372], label: '👑 A seagull wearing a tiny gold crown on a piling', story: 'The gull speaks (it\'s Granville Island, anything goes): "I am Gulliver, King of the Market. I\'m old. My wings hurt. Eat every fry in that market in my name, and the crown is yours."', hint: 'Granville Island: a seagull with a gold crown sits on a dock piling.' },
  stealth: { at: [49.2726, -123.1030], label: '🐹 An empty hamster cage: "MISSING: PROFESSOR NIBBLES"', story: 'The poster says a grade 3 class lost their hamster on a field trip. Scribbled underneath: "He\'s still inside. The night guards won\'t let us look. Please. —Ava, age 8". A side door is propped open with a sneaker.', hint: 'Science World: a hamster cage sits empty outside a side door.' },
  space: { at: [49.2762, -123.1446], label: '🔭 A coin telescope pointing straight up… the eyepiece glows', story: 'You look through. A huge saucer is parked behind the moon with a raccoon at the wheel. It notices you. It is NOT happy. The telescope turns into a ship. Typical Vanier Park.', hint: 'Vanier Park: a coin telescope near the Space Centre points straight up.' },
  steam: { at: [49.2847, -123.1066], label: '🔧 A brass valve wheel on a steam pipe, hissing', story: 'A plaque: "STEAM CLOCK ORGAN. Maintenance use only." You turn the wheel. Every whistle on Water Street hisses. You are now the clock\'s organist. The hour is about to strike.', hint: 'Gastown: a brass valve on a steam pipe hisses on Water Street.' },
  word: { at: [49.2795, -122.9240], label: '🔤 A wooden puzzle board on Burnaby Mountain', story: 'A carved board: "FIVE LETTERS. SIX TRIES. THINK LIKE A BRITISH COLUMBIAN. — Prof. Quill (retired crossword setter)". A raven lands on top and watches you with great interest.', hint: 'Burnaby Mountain: a crossword setter left a word puzzle on a post.' },
  sushi: { at: [49.1247, -123.1835], label: '🏮 A tiny sushi cart on the Steveston wharf, unattended', story: 'A sign: "BACK IN 5 MIN — CHEF HIRO". Ten minutes later, a fishing boat full of hungry tourists docks. Everyone looks at you. You are wearing an apron somehow.', hint: 'Steveston: a little sushi cart on the wharf needs a chef.' },
  cards: { at: [50.1155, -122.9540], label: '🃏 A deck of cards and a tiny Sasquatch figure on a table', story: 'A ski bum in a 1997 onesie sits down: "Gnarly Greg. You play Sasquatch Showdown? BC critters only, bro. Loser buys poutine." He shuffles very, very fast.', hint: 'Whistler Village: a deck of critter cards waits on a table near the rings.' },
  maze: { at: [49.2374, -123.1316], label: '🌞 A stone sundial with a glowing gold pointer, in the heart of the maze', story: 'The sundial clicks and a hedge parts. A garden staffer whispers: "Three rare tulip bulbs fell into the maze. Gord the gardener blames everyone. Find them before closing… and don\'t let Gord catch you."', hint: 'VanDusen Garden: solve the hedge maze by the west edge. A sundial waits in its heart.' },
  mystery: { at: [49.3095, -123.0812], label: '🔍 A coat rack with a detective cap and a magnifying glass', story: 'A note pinned to the cap: "Detective wanted. Reward." The SeaBus captain runs up in tears: his lucky red toque has been stolen. You put on the cap. You are a detective now.', hint: 'Lonsdale Quay: a detective\'s cap hangs on a coat rack by the SeaBus.' },
};
const ORDER = Object.keys(HIDE);
const spots = [], anims = [];
let pending = null;
const st = () => (MG.hg ||= { found: {}, won: {} });

// ---------- props ----------
const groundAt = (x, z) => walkY(x, z, groundY(x, z) + 0.5);
const blocked = (x, z, p) => isWater(x, z) || groundY(x, z) < 0.5 || !!buildingAt(x, z) || !!buildingAt(x + p, z) || !!buildingAt(x - p, z) || !!buildingAt(x, z + p) || !!buildingAt(x, z - p);
function openSpot(x, z, p = 2) { for (let r = 0; r < 160; r += 3) for (let a = 0; a < 6.28; a += 0.4) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (!blocked(X, Z, p)) return [X, Z]; } return [x, z]; }
const glowM = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
const box = (g, w, h, d, m, x, y, z) => addMesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? std(m) : m, x, y, z, g);
const cyl = (g, r0, r1, h, m, x, y, z, n = 12) => addMesh(new THREE.CylinderGeometry(r0, r1, h, n), typeof m === 'string' ? std(m) : m, x, y, z, g);
const sph = (g, r, m, x, y, z) => addMesh(new THREE.SphereGeometry(r, 12, 9), typeof m === 'string' ? std(m) : m, x, y, z, g);
const lit = c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
const sign = (g, w, h, draw, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvasTex(256, Math.round(256 * h / w), draw, false), emissive: '#222', side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
const anim = (o, f) => anims.push({ o, f });
const pulse = (g, r, c, x, y, z) => { const m = addMesh(new THREE.SphereGeometry(r, 12, 8), glowM(c), x, y, z, g, false); anim(m, (m, t) => { m.material.opacity = 0.16 + 0.16 * Math.abs(Math.sin(t * 2.2)); }); return m; };

const PROPS = {
  gnome(g) { const hole = addMesh(new THREE.CircleGeometry(0.32, 16), lit('#0b1a08'), 0, 1.0, 0.02, g, false); hole.scale.y = 1.4; addMesh(new THREE.TorusGeometry(0.33, 0.06, 6, 16), std('#3b2a1d'), 0, 1.0, 0.03, g).scale.y = 1.4;
    addMesh(new THREE.CircleGeometry(0.22, 14), lit('#7dff6a'), 0, 1.0, 0.025, g, false).scale.y = 1.3; pulse(g, 0.6, '#7dff6a', 0, 1.0, 0.2);
    const hat = addMesh(new THREE.ConeGeometry(0.08, 0.22, 8), std('#c53030'), 0, 0.98, 0.06, g, false); anim(hat, (m, t) => { m.position.y = 0.92 + Math.max(0, Math.sin(t * 0.8)) * 0.18; });
    for (const [x, z, s] of [[0.5, 0.3, 1], [0.7, 0.15, 0.7], [-0.6, 0.35, 0.8]]) { cyl(g, 0.03 * s, 0.04 * s, 0.12 * s, '#f1e4c8', x, 0.06 * s, z, 6); addMesh(new THREE.SphereGeometry(0.09 * s, 10, 6, 0, 6.3, 0, 1.6), std('#d53f3f'), x, 0.12 * s, z, g); } },
  beam(g) { box(g, 1.3, 1.1, 0.5, '#8a8a82', 0, 0.55, -0.1); box(g, 0.5, 0.85, 0.06, '#b82c2c', 0, 0.45, 0.17); const p = cyl(g, 0.1, 0.1, 0.03, lit('#ffe9a0'), 0, 0.7, 0.21, 14); p.rotation.x = Math.PI / 2; pulse(g, 0.25, '#ffe9a0', 0, 0.7, 0.25);
    const crab = new THREE.Group(); g.add(crab); sph(crab, 0.1, '#d9480f', 0, 0, 0).scale.set(1.4, 0.5, 1); for (const s of [-1, 1]) sph(crab, 0.04, '#d9480f', s * 0.16, 0.02, 0.06); crab.position.set(0, 1.14, 0); anim(crab, (m, t) => { m.position.x = Math.sin(t * 0.9) * 0.45; }); },
  mahjong(g) { box(g, 1.1, 0.05, 0.8, '#1f5f3f', 0, 0.74, 0); for (const [x, z] of [[-0.5, -0.35], [0.5, -0.35], [-0.5, 0.35], [0.5, 0.35]]) cyl(g, 0.02, 0.02, 0.74, '#888', x, 0.37, z, 6);
    for (let i = 0; i < 12; i++) box(g, 0.07, 0.04, 0.1, i % 3 ? '#f1e4c8' : '#e9d8a6', -0.38 + (i % 6) * 0.15, 0.79, -0.15 + Math.floor(i / 6) * 0.3);
    for (const [x, z] of [[0, -0.75], [0.85, 0], [-0.85, 0], [0, 0.75]]) cyl(g, 0.18, 0.18, 0.45, '#c53030', x, 0.22, z, 10);
    const cat = sph(g, 0.16, '#e8e2d6', 0.85, 0.55, 0); cat.scale.set(1.3, 0.7, 1); sph(g, 0.09, '#e8e2d6', 1.02, 0.6, 0.05); const tail = cyl(g, 0.02, 0.02, 0.25, '#e8e2d6', 0.66, 0.55, 0, 6); tail.rotation.z = 1.2; anim(tail, (m, t) => { m.rotation.x = Math.sin(t * 2) * 0.4; });
    const lan = sph(g, 0.14, std('#e53e3e', { emissive: '#ff3a2a', emissiveIntensity: 0.8 }), 0, 1.9, 0); lan.scale.y = 1.2; cyl(g, 0.01, 0.01, 1.2, '#333', 0.55, 1.3, -0.4, 4); },
  sewer(g) { cyl(g, 0.38, 0.38, 0.04, std('#3a3a3a', { metalness: 0.6, roughness: 0.5 }), 0, 0.02, 0, 18); addMesh(new THREE.TorusGeometry(0.39, 0.025, 6, 24), lit('#3dff8a'), 0, 0.03, 0, g, false).rotation.x = Math.PI / 2; pulse(g, 0.55, '#3dff8a', 0, 0.05, 0);
    const rat = new THREE.Group(); g.add(rat); sph(rat, 0.06, '#6b6560', 0, 0, 0).scale.set(1, 0.8, 1.4); sph(rat, 0.015, '#111', 0.025, 0.03, 0.07); rat.position.set(0.3, 0.05, 0.1); anim(rat, (m, t) => { m.position.y = 0.02 + Math.max(0, Math.sin(t * 1.3)) * 0.05; });
    for (let i = 0; i < 3; i++) { const p = sph(g, 0.12, new THREE.MeshBasicMaterial({ color: '#cfe', transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.3, 0); anim(p, (m, t) => { const k = (t * 0.4 + i / 3) % 1; m.position.set(Math.sin(i * 2 + t) * 0.15, 0.1 + k * 1.4, 0); m.scale.setScalar(0.6 + k * 1.6); m.material.opacity = 0.28 * (1 - k); }); } },
  vending(g) { box(g, 0.95, 1.9, 0.75, std('#1f4f8f', { roughness: 0.4 }), 0, 0.95, 0); const scr = sign(g, 0.6, 0.45, (c, w, h) => { c.fillStyle = '#081018'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd45c'; c.font = 'bold 34px monospace'; c.textAlign = 'center'; c.fillText('SNACK', w / 2, 70); c.fillText('STACK', w / 2, 112); c.fillStyle = '#e53e3e'; c.fillRect(40, 140, 30, 30); c.fillStyle = '#38a169'; c.fillRect(70, 140, 30, 30); c.fillRect(70, 110 + 60, 30, 0); c.fillStyle = '#3182ce'; c.fillRect(150, 140, 60, 30); }, 0, 1.3, 0.38);
    scr.material.emissive = new THREE.Color('#ffffff'); scr.material.emissiveMap = scr.material.map; anim(scr, (m, t) => { m.material.emissiveIntensity = Math.sin(t * 13) > -0.7 ? 0.9 : 0.15; });
    box(g, 0.08, 0.14, 0.02, lit('#ffd45c'), 0.33, 0.95, 0.38); box(g, 0.7, 0.2, 0.05, '#0a0f1a', 0, 0.35, 0.38); },
  cave(g) { const r = addMesh(new THREE.DodecahedronGeometry(1.8, 0), std('#6e6a64', { flatShading: true }), 0, 1.1, -0.9, g); r.scale.set(1.3, 0.9, 0.8); addMesh(new THREE.CircleGeometry(0.55, 14), lit('#050403'), 0, 0.6, 0.6, g, false).scale.y = 1.2;
    const eyes = []; for (const s of [-1, 1]) eyes.push(addMesh(new THREE.SphereGeometry(0.05, 8, 6), lit('#ffe066'), s * 0.13, 0.75, 0.62, g, false)); anim(eyes, (e, t) => { const on = Math.sin(t * 0.6) > -0.3 && Math.sin(t * 5) > -0.95; for (const m of e) m.visible = on; });
    const foot = sign(g, 0.5, 0.7, (c, w, h) => { c.fillStyle = '#6e6a64'; c.fillRect(0, 0, w, h); c.fillStyle = '#2a1d14'; c.beginPath(); c.ellipse(w / 2, h * 0.6, 60, 120, 0, 0, 6.3); c.fill(); for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(w / 2 - 60 + i * 30, h * 0.18, 16, 0, 6.3); c.fill(); } }, 0.9, 1.5, 0.45); },
  fort(g) { for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28, l = addMesh(new THREE.CylinderGeometry(0.07, 0.1, 2.6, 6), std(i % 2 ? '#a89a86' : '#8f8170'), Math.cos(a) * 0.55, 1.15, Math.sin(a) * 0.55, g); l.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); }
    cyl(g, 0.015, 0.015, 0.8, '#444', 0, 2.6, 0, 4); const fl = box(g, 0.3, 0.18, 0.01, '#e53e3e', 0.15, 2.85, 0); anim(fl, (m, t) => { m.rotation.y = Math.sin(t * 4) * 0.3; });
    const goose = new THREE.Group(); g.add(goose); sph(goose, 0.22, '#7a6a55', 0, 0.32, 0).scale.set(0.8, 0.75, 1.3); cyl(goose, 0.04, 0.05, 0.4, '#141414', 0, 0.6, -0.24, 6).rotation.x = 0.3; sph(goose, 0.07, '#141414', 0, 0.8, -0.32); goose.position.set(1.4, 0, 1.0); anim(goose, (m, t) => { m.rotation.y = Math.sin(t * 0.5) * 1.2; }); },
  tide(g) { cyl(g, 1.1, 1.3, 0.25, std('#4a4f55', { flatShading: true }), 0, 0.12, 0, 9); addMesh(new THREE.CircleGeometry(0.6, 18), std('#2b9bd6', { roughness: 0.1, emissive: '#0a4a6a', emissiveIntensity: 0.4 }), 0.15, 0.26, 0, g).rotation.x = -Math.PI / 2;
    const star = new THREE.Group(); g.add(star); for (let i = 0; i < 5; i++) { const a = box(star, 0.06, 0.03, 0.22, '#e8590c', 0, 0, 0.1); a.geometry.translate(0, 0, 0); const p = new THREE.Group(); p.rotation.y = i / 5 * 6.28; p.add(a); star.add(p); } star.position.set(-0.75, 0.28, 0.35); anim(star, (m, t) => { m.rotation.y = t * 0.1; }); },
  slalom(g) { box(g, 2.0, 2.1, 1.7, '#7a4a24', 0, 1.05, -0.5); const roof = box(g, 2.3, 0.12, 2.0, '#2d3748', 0, 2.2, -0.5); roof.rotation.x = 0.12; const wnd = box(g, 0.6, 0.45, 0.02, lit('#ffd98a'), 0.45, 1.3, 0.36); pulse(g, 0.4, '#ffd98a', 0.45, 1.3, 0.4);
    sign(g, 0.9, 0.25, (c, w, h) => { c.fillStyle = '#f1e4c8'; c.fillRect(0, 0, w, h); c.fillStyle = '#7a1e1e'; c.font = 'bold 44px Segoe UI'; c.textAlign = 'center'; c.fillText('LIFTIES ONLY', w / 2, 52); }, -0.4, 1.8, 0.37);
    for (const x of [-0.75, -0.62]) { const s = box(g, 0.08, 1.7, 0.02, '#e53e3e', x, 0.85, 0.45); s.rotation.z = 0.12; } },
  gullpac(g) { cyl(g, 0.22, 0.25, 1.6, '#5a4632', 0, 0.8, 0, 10); const gull = new THREE.Group(); g.add(gull); sph(gull, 0.16, '#f4f4f4', 0, 0, 0).scale.set(0.8, 0.8, 1.3); box(gull, 0.36, 0.02, 0.18, '#9aa5b1', 0, 0.05, 0.02);
    const head = sph(gull, 0.08, '#fafafa', 0, 0.14, -0.15); const bill = addMesh(new THREE.ConeGeometry(0.02, 0.09, 5), std('#f6ad1a'), 0, 0.13, -0.25, gull); bill.rotation.x = -Math.PI / 2;
    const crown = cyl(gull, 0.05, 0.05, 0.06, std('#ffd45c', { metalness: 0.9, roughness: 0.3, emissive: '#7a5a00', emissiveIntensity: 0.5 }), 0, 0.24, -0.15, 6); gull.position.set(0, 1.78, 0); anim(gull, (m, t) => { m.rotation.y = Math.sin(t * 0.7) * 0.9; }); },
  stealth(g) { box(g, 0.6, 0.03, 0.4, '#e53e3e', 0, 0.02, 0); for (let i = 0; i < 9; i++) box(g, 0.01, 0.35, 0.01, '#ccc', -0.29 + i * 0.072, 0.2, 0.2); for (let i = 0; i < 9; i++) box(g, 0.01, 0.35, 0.01, '#ccc', -0.29 + i * 0.072, 0.2, -0.2); box(g, 0.6, 0.02, 0.4, '#ccc', 0, 0.38, 0);
    const wh = addMesh(new THREE.TorusGeometry(0.12, 0.015, 6, 16), std('#3182ce'), 0.15, 0.16, 0, g); anim(wh, (m, t) => { m.rotation.z = t * 6; });
    sign(g, 0.5, 0.65, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#c53030'; c.font = 'bold 40px Segoe UI'; c.textAlign = 'center'; c.fillText('MISSING', w / 2, 50); c.font = '90px Segoe UI Emoji'; c.fillText('🐹', w / 2, 160); c.fillStyle = '#222'; c.font = 'bold 24px Segoe UI'; c.fillText('PROFESSOR', w / 2, 215); c.fillText('NIBBLES', w / 2, 245); c.font = '18px Segoe UI'; c.fillText('answers to "Nibs"', w / 2, 280); }, 0, 0.9, -0.25); cyl(g, 0.02, 0.02, 0.6, '#777', 0, 0.3, -0.27, 4); },
  space(g) { cyl(g, 0.05, 0.07, 1.2, '#4a5568', 0, 0.6, 0); const tube = new THREE.Group(); tube.position.set(0, 1.25, 0); g.add(tube); cyl(tube, 0.11, 0.09, 0.9, std('#2b6cb0', { metalness: 0.5, roughness: 0.4 }), 0, 0.35, 0); const ep = cyl(tube, 0.045, 0.045, 0.06, lit('#9ae6ff'), 0, -0.13, 0.06, 10); tube.rotation.x = -0.35; pulse(tube, 0.15, '#9ae6ff', 0, -0.13, 0.08); box(g, 0.18, 0.12, 0.1, '#718096', 0, 1.05, 0.08); },
  steam(g) { cyl(g, 0.09, 0.09, 1.1, std('#8a6a2f', { metalness: 0.7, roughness: 0.35 }), 0, 0.55, 0); const wheel = addMesh(new THREE.TorusGeometry(0.18, 0.025, 6, 16), std('#b7791f', { metalness: 0.8, roughness: 0.3 }), 0, 0.8, 0.12, g); anim(wheel, (m, t) => { m.rotation.z = Math.floor(t / 4) * 0.7 + Math.min(1, (t % 4)) * 0.7; });
    for (let i = 0; i < 3; i++) { const p = sph(g, 0.1, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.3, depthWrite: false }), 0, 1.2, 0); anim(p, (m, t) => { const k = (t * 0.5 + i / 3) % 1; m.position.set(0, 1.15 + k * 1.2, 0); m.scale.setScalar(0.5 + k * 2); m.material.opacity = 0.35 * (1 - k); }); } },
  word(g) { for (const x of [-0.6, 0.6]) box(g, 0.08, 1.5, 0.08, '#5a3e1b', x, 0.75, 0); sign(g, 1.3, 0.8, (c, w, h) => { c.fillStyle = '#c9a26b'; c.fillRect(0, 0, w, h); for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) { c.fillStyle = r === 0 && i === 2 ? '#38a169' : r === 1 && i === 0 ? '#d69e2e' : '#f1e4c8'; c.fillRect(22 + i * 44, 20 + r * 52, 38, 44); c.fillStyle = '#333'; c.font = 'bold 30px Segoe UI'; c.textAlign = 'center'; c.fillText(r === 2 ? '?' : 'BCRAINVAN'[r * 5 + i] || '?', 41 + i * 44, 54 + r * 52); } }, 0, 1.2, 0.05);
    const raven = new THREE.Group(); g.add(raven); sph(raven, 0.13, '#111', 0, 0, 0).scale.set(0.8, 0.8, 1.4); sph(raven, 0.07, '#111', 0, 0.1, -0.15); raven.position.set(0.35, 1.72, 0); anim(raven, (m, t) => { m.rotation.y = Math.sin(t * 0.4) * 1.4; }); },
  sushi(g) { box(g, 1.3, 0.9, 0.7, '#7a4a24', 0, 0.45, 0); box(g, 1.4, 0.06, 0.8, '#3b2416', 0, 0.92, 0); for (const x of [-0.6, 0.6]) box(g, 0.05, 0.9, 0.05, '#3b2416', x, 1.4, 0.3); box(g, 1.3, 0.06, 0.1, '#3b2416', 0, 1.85, 0.3);
    for (let i = 0; i < 5; i++) { const n = box(g, 0.24, 0.45, 0.01, '#1a3a6a', -0.5 + i * 0.25, 1.6, 0.32); anim(n, (m, t) => { m.rotation.x = Math.sin(t * 1.5 + i) * 0.12; }); }
    sph(g, 0.14, std('#e53e3e', { emissive: '#ff3a2a', emissiveIntensity: 0.8 }), 0.75, 1.6, 0.3).scale.y = 1.25;
    const sl = new THREE.Group(); g.add(sl); sph(sl, 0.2, '#5a4632', 0, 0, 0).scale.set(1, 0.9, 1.2); sph(sl, 0.03, '#111', 0.07, 0.07, 0.17); sph(sl, 0.03, '#111', -0.07, 0.07, 0.17); sl.position.set(-0.95, 0.2, 0.4); anim(sl, (m, t) => { m.position.y = 0.05 + Math.max(0, Math.sin(t * 0.7)) * 0.4; }); },
  cards(g) { box(g, 1.4, 0.06, 0.8, '#7a5a3a', 0, 0.75, 0); for (const x of [-0.6, 0.6]) box(g, 0.08, 0.75, 0.7, '#5a3e1b', x, 0.37, 0); for (const z of [-0.65, 0.65]) box(g, 1.4, 0.05, 0.3, '#7a5a3a', 0, 0.45, z);
    for (let i = 0; i < 5; i++) { const cd = box(g, 0.1, 0.005, 0.14, i === 2 ? '#553c9a' : '#fffaf0', -0.2 + i * 0.06, 0.785 + i * 0.002, 0.05); cd.rotation.y = (i - 2) * 0.25; }
    const sq = new THREE.Group(); g.add(sq); sph(sq, 0.07, '#5a3a22', 0, 0.1, 0).scale.set(1, 1.5, 0.8); sph(sq, 0.045, '#5a3a22', 0, 0.24, 0); for (const s of [-1, 1]) cyl(sq, 0.015, 0.015, 0.1, '#5a3a22', s * 0.04, 0.02, 0, 5); sq.position.set(0.35, 0.78, -0.1); anim(sq, (m, t) => { m.rotation.y = t * 0.6; }); },
  maze(g) { cyl(g, 0.22, 0.28, 0.9, '#a8a294', 0, 0.45, 0, 8); cyl(g, 0.45, 0.45, 0.05, '#8f8a7e', 0, 0.92, 0, 20); const gn = box(g, 0.02, 0.28, 0.32, std('#ffd45c', { metalness: 0.9, roughness: 0.25, emissive: '#b7791f', emissiveIntensity: 0.7 }), 0, 1.06, 0); gn.rotation.x = 0.4; pulse(g, 0.3, '#ffd45c', 0, 1.06, 0);
    for (let i = 0; i < 12; i++) box(g, 0.02, 0.01, 0.08, '#333', Math.cos(i / 12 * 6.28) * 0.37, 0.95, Math.sin(i / 12 * 6.28) * 0.37).rotation.y = -i / 12 * 6.28; },
  mystery(g) { cyl(g, 0.03, 0.05, 1.8, '#3b2416', 0, 0.9, 0, 8); cyl(g, 0.25, 0.3, 0.05, '#3b2416', 0, 0.03, 0, 10); for (let i = 0; i < 4; i++) { const h = cyl(g, 0.012, 0.012, 0.25, '#3b2416', Math.cos(i * 1.57) * 0.1, 1.72, Math.sin(i * 1.57) * 0.1, 4); h.rotation.set(Math.sin(i * 1.57) * 0.9, 0, -Math.cos(i * 1.57) * 0.9); }
    const cap = sph(g, 0.13, '#8a6a3f', 0.18, 1.88, 0); cap.scale.set(1, 0.6, 1.2); box(g, 0.08, 0.01, 0.3, '#7a5a35', 0.18, 1.84, 0);
    const mg = new THREE.Group(); g.add(mg); mg.position.set(-0.12, 1.45, 0.08); addMesh(new THREE.TorusGeometry(0.08, 0.012, 6, 16), std('#b7791f', { metalness: 0.8 }), 0, 0, 0, mg); addMesh(new THREE.CircleGeometry(0.075, 14), new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0.4, side: THREE.DoubleSide }), 0, 0, 0, mg, false); cyl(mg, 0.012, 0.012, 0.14, '#3b2416', 0, -0.15, 0, 5); anim(mg, (m, t) => { m.rotation.z = Math.sin(t * 1.1) * 0.25; }); },
};

function build(id, h) {
  const g = new THREE.Group(); let x, z, lz = 1.3, yaw = Math.random() * 6.28;
  if (h.spot === 'hollowtree' && SPOTS.hollowtree) {   // on the outside of the giant cedar's bark (radius ~4.5 m)
    const s = SPOTS.hollowtree; let a = 0; for (let k = 0; k < 16; k++) { const aa = k * 0.39; if (!blocked(s.x + Math.sin(aa) * 6, s.z + Math.cos(aa) * 6, 1)) { a = aa; break; } }
    x = s.x + Math.sin(a) * 4.45; z = s.z + Math.cos(a) * 4.45; yaw = a; lz = 1.0;
  } else if (id === 'maze') { [x, z] = MAZE.sundial; lz = 0.9; yaw = Math.PI / 2; } else [x, z] = openSpot(...toXZ(...h.at), id === 'slalom' || id === 'cave' ? 2.5 : 1.6);
  g.position.set(x, groundAt(x, z), z); g.rotation.y = yaw; scene.add(g);
  PROPS[id](g); g.updateMatrixWorld(true);
  const v = new THREE.Vector3(0, 0, lz).applyMatrix4(g.matrixWorld);
  spots.push({ id, g, x: v.x, z: v.z, y: g.position.y, h });
}

function nextHint(fromId) { const s = st(); const i = ORDER.indexOf(fromId); for (let k = 1; k <= ORDER.length; k++) { const id = ORDER[(i + k) % ORDER.length]; if (!s.won[id]) return HIDE[id].hint; } return null; }

export function initHidden(player) {
  K.PL = player;
  for (const [id, def] of Object.entries(ALL)) {
    def.end = S => { if (!S.won) return 0; const s = st(); const first = !s.won[id]; s.won[id] = 1; discover(def.secret); pending = { hint: nextHint(id), first }; return pay(first ? def.cash : Math.round(def.cash / 4)); };
    registerGame(id, def);
  }
  for (const id of ORDER) { try { build(id, HIDE[id]); } catch (e) { console.warn('hiddengames:', id, e); } }
}

let animT = 0;
export function updateHidden(dt, player) {
  if (!K.PL) return;
  if (pending && !minigameOpen() && !G.dialogOpen) { const p = pending; pending = null; if (p.hint) setTimeout(() => ui.toast('🗺️ A folded note falls out of your pocket…', `"${p.hint}"`, 7000), 600); }
  animT += dt; for (const a of anims) { let near = false; const o = Array.isArray(a.o) ? a.o[0] : a.o; o.getWorldPosition?.(_v); near = Math.hypot(_v.x - player.x, _v.z - player.z) < 90; if (near) a.f(a.o, G.t); }
}
const _v = new THREE.Vector3();

export function hiddenPrompt(player) {
  let best = null, bd = 2.4;
  for (const s of spots) { if (Math.abs(player.y - s.y) > 3) continue; const d = Math.hypot(s.x - player.x, s.z - player.z); if (d < bd) { bd = d; best = s; } }
  if (!best) return '';
  const lab = `<kbd>E</kbd> ${best.h.label}`; if (!tapped('KeyE')) return lab;
  const s = st(), id = best.id, def = ALL[id];
  if (!s.found[id]) { s.found[id] = 1; beep([660, 990, 1320], 0.08, 'sine', 0.05, 0.08); const n = Object.keys(s.found).length;
    if (n >= ORDER.length) { discover('hg_all'); pay(500); setTimeout(() => ui.toast('🧙 You found ALL 18 hidden games!', 'A golden gnome steps out of a bush, bows, hands you $500 and says: "The city has no more secrets from you. …Probably." Then it walks into a hedge and is gone.', 8000), 400); }
    else ui.toast(`🔎 Hidden game ${n}/${ORDER.length} found`, def.title, 2500); }
  ui.dialog(def.title + (s.won[id] ? ' ✓' : ''), best.h.story, ['Play', 'Not now']).then(i => { if (i === 0) openGame(id); });
  return lab;
}

export const _hidden = { HIDE, ORDER, spots, ALL, st, nextHint };
