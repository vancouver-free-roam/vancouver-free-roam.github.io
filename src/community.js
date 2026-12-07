// 📌 Community board: real people's events, meetups, workshops, pop-ups, lost pets… shown in the game at their real spot.
//  - Posts come from src/posts.js (POSTS), which is filled from the approved posts of the "Community Board" artifact
//    (see CLAUDE.md "Community board"): only approved posts ever reach the game.
//  - Each post with a place gets a paper poster on a little post on the nearest sidewalk (within 400 m of you).
//  - Corkboards at libraries, community centres and busy corners: E = browse everything posted nearby.
//  - Card: title, when, where, text, "Open link" (https only), "Take me there" (waypoint), "Copy share link".
//  - Share links (?p=<id>) drop you right in front of that poster when the game starts.
//  - 📌 minimap markers, expired posts disappear by themselves. Surprises: a crow pecks at posters, the wind flaps
//    them, and reading 5 posts = secret `localhero`.
import * as THREE from 'three';
import { G, scene, std, tapped, toXZ, pick, hash2 } from './core.js';
import { groundY } from './terrain.js';
import { walkY, buildingAt, nearestRoad, inRoadway } from './city.js';
import { setWaypoint, discover } from './missions.js';
import { POSTS } from './posts.js';
import { ui } from './ui.js';
import { sfx } from './sound.js';

const KIND = { event: ['🎉', '#e53e3e'], concert: ['🎸', '#805ad5'], workshop: ['🛠️', '#dd6b20'], meetup: ['👋', '#3182ce'], popup: ['🛍️', '#d53f8c'], sport: ['⚽', '#38a169'], market: ['🥕', '#2f855a'], lost: ['🐾', '#b7791f'], sale: ['🏷️', '#718096'], other: ['📌', '#4a5568'] };
// corkboards at real community spots (libraries, community centres, busy corners)
const BOARDS = [
  ['Central Library', 49.2798, -123.1158], ['Commercial Drive', 49.2690, -123.0697], ['Kitsilano (W 4th Ave)', 49.2682, -123.1550],
  ['Mount Pleasant (Main & Broadway)', 49.2627, -123.1005], ['Granville Island', 49.2712, -123.1342], ['Waterfront Station', 49.2858, -123.1118],
  ['Lonsdale Quay', 49.3100, -123.0830], ['Strathcona Community Centre', 49.2783, -123.0899], ['Kerrisdale', 49.2340, -123.1555],
  ['Metrotown', 49.2266, -123.0003], ['Hastings-Sunrise', 49.2810, -123.0440], ['Richmond Centre', 49.1666, -123.1370],
];
let pl = null, posts = [], boards = [], posterGrp = null, built = 0, read = new Set(), card = null, shareDone = false, crowT = 30;

const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const ymd = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? +m[1] * 10000 + +m[2] * 100 + +m[3] : null; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeLink = u => /^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : null;
function whenText(p) {
  if (!p.date) return p.time || 'Any time';
  const d = new Date(p.date + 'T12:00'); const s = d.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' });
  return s + (p.time ? ' · ' + p.time : '') + (p.end && p.end !== p.date ? ' → ' + new Date(p.end + 'T12:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }) : '');
}

// a spot on the sidewalk near (x, z): not inside a building or in a driving lane
function sidewalkSpot(x, z) {
  for (let r = 0; r <= 24; r += 2) for (let a = 0; a < 6.28; a += r ? 0.6 : 7) {
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (buildingAt(px, pz) || inRoadway(px, pz, 0.6)) continue;
    // face the street: step toward where the nearest road gets closer
    const dAt = (qx, qz) => nearestRoad(qx, qz, 30)?.d ?? 30, gx = dAt(px + 1, pz) - dAt(px - 1, pz), gz = dAt(px, pz + 1) - dAt(px, pz - 1);
    const yaw = gx || gz ? Math.atan2(-gx, -gz) : 0;
    return { x: px, z: pz, yaw };
  }
  return { x, z, yaw: 0 };
}

// ---------- poster texture (canvas) ----------
function posterTex(p, big) {
  const W = 256, H = big ? 256 : 340, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const [emo, col] = KIND[p.kind] || KIND.other;
  g.fillStyle = '#fbf6e9'; g.fillRect(0, 0, W, H); g.fillStyle = col; g.fillRect(0, 0, W, 64);
  g.font = '40px Segoe UI Emoji, Apple Color Emoji, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emo, 34, 34);
  g.fillStyle = '#fff'; g.font = 'bold 20px Arial, sans-serif'; g.textAlign = 'left'; g.fillText((p.kind || 'post').toUpperCase(), 64, 34);
  g.fillStyle = '#1a202c'; g.font = 'bold 26px Georgia, serif'; let y = 98;
  const wrap = (t, font, lh, max, maxLines) => { g.font = font; const words = String(t || '').split(/\s+/); let line = '', n = 0; for (const w of words) { const test = line ? line + ' ' + w : w; if (g.measureText(test).width > max && line) { g.fillText(line, 14, y); y += lh; line = w; if (++n >= maxLines - 1) break; } else line = test; } if (line) { g.fillText(line, 14, y); y += lh; } };
  wrap(p.title, 'bold 26px Georgia, serif', 30, W - 28, 3);
  g.fillStyle = '#c53030'; g.font = 'bold 18px Arial, sans-serif'; g.fillText(whenText(p), 14, y + 4); y += 30;
  g.fillStyle = '#2d3748'; wrap(p.place || '', '16px Arial, sans-serif', 20, W - 28, 2);
  if (!big) { g.fillStyle = '#4a5568'; y += 4; wrap(p.text || '', '15px Arial, sans-serif', 19, W - 28, 5); }
  g.fillStyle = '#718096'; g.font = '13px Arial, sans-serif'; g.fillText('Walk up · press E', 14, H - 14);
  // tear-off tabs at the bottom like a real flyer
  if (!big) { g.strokeStyle = '#cbd5e0'; for (let x = 14; x < W - 20; x += 24) { g.beginPath(); g.moveTo(x, H - 30); g.lineTo(x, H - 2); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------- build ----------
function livePosts() {
  const t = today();
  return POSTS.filter(p => p && p.id && p.title && (ymd(p.end || p.date) === null || ymd(p.end || p.date) >= t)).map(p => {
    const q = { ...p }; if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) { const [x, z] = toXZ(p.lat, p.lon); q.x = x; q.z = z; } return q;
  });
}
export function initCommunity(player) {
  pl = player; posts = livePosts();
  for (const [name, la, lo] of BOARDS) { const [x, z] = toXZ(la, lo); boards.push({ name, x, z, built: false }); }
}
const POLE = new THREE.CylinderGeometry(0.05, 0.06, 2.6, 8), BOARD = new THREE.BoxGeometry(2.2, 1.5, 0.08), FRAME = new THREE.BoxGeometry(2.4, 1.7, 0.06), ROOF = new THREE.BoxGeometry(2.6, 0.08, 0.5);
const wood = std('#7a5534', { roughness: 0.85 }), cork = std('#b9875a', { roughness: 0.95 }), metal = std('#4a5568', { metalness: 0.6, roughness: 0.4 });
function buildPoster(p) {
  const s = sidewalkSpot(p.x, p.z), y = walkY(s.x, s.z, groundY(s.x, s.z) + 1);
  const g = new THREE.Group(); g.position.set(s.x, y, s.z); g.rotation.y = s.yaw;
  const pole = new THREE.Mesh(POLE, metal); pole.position.y = 1.3; g.add(pole);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.82), new THREE.MeshStandardMaterial({ map: posterTex(p), roughness: 0.9, side: THREE.DoubleSide })); m.position.set(0, 1.55, 0.07); g.add(m);
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ color: '#e2e8f0' })); tape.position.set(0, 1.97, 0.075); g.add(tape);
  g.userData = { p, paper: m }; p.at = { x: s.x, z: s.z, y }; scene.add(g); return g;
}
function buildBoard(b) {
  const s = sidewalkSpot(b.x, b.z), y = walkY(s.x, s.z, groundY(s.x, s.z) + 1); b.x = s.x; b.z = s.z; b.y = y;
  const g = new THREE.Group(); g.position.set(s.x, y, s.z); g.rotation.y = s.yaw;
  for (const sx of [-1.15, 1.15]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.4, 0.1), wood); leg.position.set(sx, 1.2, 0); g.add(leg); }
  const fr = new THREE.Mesh(FRAME, wood); fr.position.y = 1.55; g.add(fr); const bd = new THREE.Mesh(BOARD, cork); bd.position.set(0, 1.55, 0.05); g.add(bd);
  const rf = new THREE.Mesh(ROOF, wood); rf.position.set(0, 2.45, 0.1); g.add(rf);
  const title = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.24), new THREE.MeshBasicMaterial({ map: signTex('📌 COMMUNITY BOARD') })); title.position.set(0, 2.2, 0.1); g.add(title);
  // the nearest posts pinned on it as little flyers
  const near = postsNear(s.x, s.z).slice(0, 6);
  near.forEach((p, i) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshStandardMaterial({ map: posterTex(p, true), roughness: 0.9 })); f.position.set(-0.7 + (i % 3) * 0.7, 1.82 - Math.floor(i / 3) * 0.6, 0.1); f.rotation.z = (hash2(i, b.name.length) - 0.5) * 0.12; g.add(f); });
  if (!near.length) { const f = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5), new THREE.MeshBasicMaterial({ map: signTex('Nothing posted yet — be the first!') })); f.position.set(0, 1.5, 0.1); g.add(f); }
  scene.add(g); b.g = g; b.built = true;
}
function signTex(text) { const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#2d3748'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#fefcbf'; g.font = 'bold 30px Arial, Segoe UI Emoji, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 34); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function postsNear(x, z) { return posts.filter(p => p.x !== undefined).map(p => ({ p, d: Math.hypot(p.x - x, p.z - z) })).sort((a, b) => a.d - b.d).map(o => o.p).concat(posts.filter(p => p.x === undefined)); }

// ---------- the card ----------
function openCard(list, title) {
  closeCard(); G.dialogOpen = true; document.exitPointerLock?.();
  card = document.createElement('div'); card.id = 'commcard';
  card.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;width:min(520px,92vw);max-height:80vh;overflow:auto;background:#fbf6e9;color:#1a202c;border-radius:14px;box-shadow:0 10px 40px #000a;font:15px Segoe UI,Arial,sans-serif;padding:16px 18px';
  const show = i => {
    const p = list[i]; if (!p) return; read.add(p.id); if (read.size >= 5) discover('localhero');
    const [emo, col] = KIND[p.kind] || KIND.other, link = safeLink(p.link);
    card.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><span style="background:${col};color:#fff;border-radius:6px;padding:2px 8px;font-weight:bold">${emo} ${esc((p.kind || 'post').toUpperCase())}</span><button data-a="x" style="border:0;background:none;font-size:22px;cursor:pointer">✕</button></div>
      <h2 style="margin:10px 0 4px;font-family:Georgia,serif">${esc(p.title)}</h2>
      <div style="color:#c53030;font-weight:bold">${esc(whenText(p))}</div><div style="color:#2d3748;margin:2px 0 8px">📍 ${esc(p.place || '')}</div>
      <div style="white-space:pre-wrap;line-height:1.45">${esc(p.text || '')}</div>
      ${p.price ? `<div style="margin-top:6px">💲 ${esc(p.price)}</div>` : ''}${p.by ? `<div style="margin-top:6px;color:#718096;font-size:13px">Posted by ${esc(p.by)}${p.sponsored ? ' · <b>Sponsored</b>' : p.example ? ' · example post' : ' · Community'}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${link ? `<button data-a="link" style="${BTN}#2b6cb0">🔗 Open link</button>` : ''}${p.x !== undefined ? `<button data-a="go" style="${BTN}#2f855a">🧭 Take me there</button>` : ''}<button data-a="share" style="${BTN}#805ad5">📤 Copy share link</button></div>
      ${list.length > 1 ? `<div style="display:flex;justify-content:space-between;margin-top:12px"><button data-a="prev" style="${BTN}#718096">◀</button><span style="color:#718096">${i + 1} / ${list.length} · ${esc(title)}</span><button data-a="next" style="${BTN}#718096">▶</button></div>` : ''}
      <div style="margin-top:10px;font-size:12px;color:#718096">Want your event here? Post it on the Community Board page (see Help).</div>`;
    card.onclick = e => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (a === 'x') closeCard();
      else if (a === 'link' && link) window.open(link, '_blank', 'noopener');
      else if (a === 'go') { setWaypoint(p.at?.x ?? p.x, p.at?.z ?? p.z, p.title); ui.toast('🧭 Waypoint set', p.title, 2000); closeCard(); }
      else if (a === 'share') { const u = location.origin + location.pathname + '?p=' + encodeURIComponent(p.id); navigator.clipboard?.writeText(u).then(() => ui.toast('📤 Link copied', 'Anyone who opens it lands right at this poster.', 2600), () => ui.toast('📤 Share link', u, 6000)); }
      else if (a === 'prev') show((i + list.length - 1) % list.length); else if (a === 'next') show((i + 1) % list.length);
    };
  };
  document.body.appendChild(card); show(0); sfx.bump?.();
}
const BTN = 'border:0;border-radius:8px;padding:7px 12px;color:#fff;cursor:pointer;font-weight:bold;background:';
function closeCard() { if (card) { card.remove(); card = null; G.dialogOpen = false; } }

// ---------- prompt / update / markers ----------
export function communityPrompt(player) {
  if (player.vehicle || player.transit || card) return '';
  for (const b of boards) if (b.built && Math.hypot(player.x - b.x, player.z - b.z) < 3.2) {
    if (tapped('KeyE')) { const list = postsNear(b.x, b.z); if (list.length) openCard(list, b.name); else ui.toast('📌 ' + b.name, 'Nothing posted yet. Be the first: post on the Community Board page!', 3000); }
    return `<kbd>E</kbd> 📌 Read the community board (${posts.length} post${posts.length === 1 ? '' : 's'})`;
  }
  for (const p of posts) if (p.at && Math.hypot(player.x - p.at.x, player.z - p.at.z) < 3) {
    if (tapped('KeyE')) openCard([p], 'poster');
    return `<kbd>E</kbd> ${(KIND[p.kind] || KIND.other)[0]} Read the poster: ${esc(p.title)}`;
  }
  return '';
}
export function updateCommunity(dt, player) {
  if (!pl) return;
  if (card && tapped('Escape')) closeCard();
  // share link (?p=id): jump to that poster once the game is running
  if (!shareDone && !G.preview) { shareDone = true; const id = new URLSearchParams(location.search).get('p'), p = id && posts.find(q => q.id === id);
    if (p && p.x !== undefined) { player.teleport(p.x + 2, p.z + 2); setTimeout(() => { const g = posters.get(p.id); openCard([p], 'shared post'); }, 1500); discover('sharedpost'); } }
  built -= dt; if (built > 0) return; built = 1;
  for (const b of boards) { const d = Math.hypot(player.x - b.x, player.z - b.z); if (!b.built && d < 350) buildBoard(b); if (b.g) b.g.visible = d < 600; }
  for (const p of posts) { if (p.x === undefined) continue; const d = Math.hypot(player.x - p.x, player.z - p.z); let g = posters.get(p.id); if (!g && d < 400) { g = buildPoster(p); posters.set(p.id, g); } if (g) g.visible = d < 500; }
  // surprises: the wind flaps a poster, a crow pecks at one you're near
  for (const g of posters.values()) if (g.visible) g.userData.paper.rotation.y = Math.sin(G.t * 3 + g.position.x) * 0.06 * (1 + (G.wet || 0) * 3);
  crowT -= 1; if (crowT < 0) { crowT = 60 + Math.random() * 90; for (const g of posters.values()) if (g.visible && Math.hypot(player.x - g.position.x, player.z - g.position.z) < 15) { ui.toast('🐦‍⬛ A crow is pecking at a poster', pick(['It seems very interested in the free pizza part.', 'It tears off one of the little phone-number tabs and flies away.', 'Vancouver crows: always first to every event.']), 3000); break; } }
}
const posters = new Map();
export function communityMarkers() { return posts.filter(p => p.at || p.x !== undefined).map(p => ({ x: p.at?.x ?? p.x, z: p.at?.z ?? p.z, icon: '📌' })).concat(boards.filter(b => b.built).map(b => ({ x: b.x, z: b.z, icon: '📋' }))); }
export const _community = { get posts() { return posts; }, boards, posters, openCard, closeCard };
