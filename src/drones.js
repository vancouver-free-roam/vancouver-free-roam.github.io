// Drones: buy them at Hover & Out drone shop (Kitsilano), rent them at park kiosks, call an owned one from the phone.
// Flying: you stand still holding the remote; the camera follows the drone (chase, C = FPV goggles).
// W/S forward/back, A/D turn, Q/E slide, Space up, X down, Shift = sport mode, P = photo, F or R = land / return home.
// Battery drains (faster in wind and sport mode); low battery = auto Return-To-Home. Range limit from you.
// Buildings, colliders (trees, poles) and the ground stop it; a hard hit crashes it (repair in 6 s at your feet).
// Jobs (SIDE in missions.js call droneJob): ring race, rooftop delivery, landmark photo hunt, North Shore Rescue
// search, wildlife survey, film-shoot aerials. No-drone zones: YVR, and low over crowds = a "Transport Canadoh" fine.
// Surprises: an eagle attacks, gulls chase you, a rare UFO at night, your drone on the BC Place jumbotron.
import * as THREE from 'three';
import { G, scene, camera, std, tapped, key, clamp, lerp, toXZ, wrapAngle } from './core.js';
import { groundY, isWater } from './terrain.js';
import { buildingAt, walkY } from './city.js';
import { blockedAt } from './colliders.js';
import { peds, say } from './people.js';
import { OWN, spend } from './shops.js';
import { ui } from './ui.js';
import { beep, noise } from './sound.js';
import { discover, setWaypoint, activeMission } from './missions.js';
import { W as WEATHER } from './weather.js';
import { WIND } from './boats.js';
import { _fauna } from './fauna.js';

let player = null;
const XZ = (lat, lon) => { const [x, z] = toXZ(lat, lon); return { x, z }; };
const money = n => '$' + Math.round(n).toLocaleString('en-CA');

// ---------- the drones (parody names, real-ish specs) ----------
// spd = top speed m/s (sport ×1.5 of normal cruise), acc, bat = flight minutes (game-scaled), wind = how well it holds
// in wind (0..1), range m, fov = camera, cargo = can carry a parcel, tough = crash speed m/s, size = model scale
export const DRONES = {
  toy:   { name: 'Tumble-Bee Mini', icon: '🐝', price: 60, rent: 5, spd: 7, acc: 6, bat: 3.5, wind: 0.15, range: 120, fov: 78, tough: 5, size: 0.45, col: '#ffcc22', desc: 'Palm-sized toy. Blows away in a breeze, bounces off everything, costs less than a pizza.' },
  cam:   { name: 'DJ-Eye Mavic-ish 3', icon: '📷', price: 1400, rent: 25, spd: 15, acc: 9, bat: 8, wind: 0.75, range: 900, fov: 72, tough: 8, size: 0.8, col: '#59606a', desc: 'The classic camera quad: steady gimbal, 45 min battery (8 game min), holds itself in a stiff breeze.' },
  fpv:   { name: 'Zoomr Banshee 5" FPV', icon: '🏎️', price: 900, rent: 20, spd: 30, acc: 22, bat: 4, wind: 0.55, range: 700, fov: 100, tough: 11, size: 0.6, col: '#e2261f', desc: 'Racing quad: 0-100 km/h in about a second, fish-eye goggles, a battery that lasts one song.' },
  heavy: { name: 'Pelican Hauler X8', icon: '📦', price: 6500, rent: 60, spd: 12, acc: 5, bat: 10, wind: 0.95, range: 1500, fov: 70, tough: 9, size: 1.6, cargo: true, col: '#e8e8e8', desc: 'Eight-rotor delivery drone. Slow, steady, lifts a 5 kg parcel and laughs at the wind.' },
};
const owned = () => (OWN.drones ||= []);

// ---------- places ----------
let SHOP, KIOSKS, RACE, RESCUE;
function places() {
  SHOP = { ...XZ(49.2685, -123.1550), name: 'Hover & Out Drones' };   // W 4th Ave, Kitsilano
  KIOSKS = [
    { ...XZ(49.2985, -123.1380), name: 'Stanley Park (Lost Lagoon) kiosk' },
    { ...XZ(49.2770, -123.2180), name: 'Spanish Banks kiosk' },
    { ...XZ(49.2832, -123.0420), name: 'Hastings Park kiosk' },
    { ...XZ(49.3700, -123.0990), name: 'Grouse Mountain base kiosk' },
    { ...XZ(49.3426, -123.0193), name: 'Lynn Canyon kiosk' },
  ];
  RACE = XZ(49.2790, -123.2150); RESCUE = XZ(49.3800, -123.0820);
}
const ZONES = () => [{ ...XZ(49.1950, -123.1790), r: 4200, name: 'YVR airport' }];
const PHOTO = [['BC Place', 49.2768, -123.1120], ['Science World', 49.2734, -123.1038], ['Canada Place', 49.2888, -123.1111], ['Lions Gate Bridge', 49.3150, -123.1385], ['Granville Island', 49.2712, -123.1342], ['Harbour Centre', 49.2848, -123.1119], ['Burrard Bridge', 49.2752, -123.1373], ['Stanley Park Totems', 49.2990, -123.1205]];

// ---------- model ----------
function droneModel(t) {
  const g = new THREE.Group(), body = std(t.col, { roughness: 0.45, metalness: 0.3 }), dark = std('#1a1c20', { roughness: 0.6 });
  const s = t.size;
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.22 * s, 0.09 * s, 0.32 * s), body); g.add(b);
  const n = t === DRONES.heavy ? 8 : 4; g.props = [];
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2, L = 0.3 * s;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03 * s, 0.02 * s, L), dark); arm.position.set(Math.sin(a) * L / 2, 0, Math.cos(a) * L / 2); arm.rotation.y = a; g.add(arm);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.11 * s, 0.006, 10), new THREE.MeshBasicMaterial({ color: '#888', transparent: true, opacity: 0.35 })); p.position.set(Math.sin(a) * L, 0.05 * s, Math.cos(a) * L); g.add(p); g.props.push(p);
  }
  const cam = new THREE.Mesh(new THREE.SphereGeometry(0.04 * s, 8, 6), dark); cam.position.set(0, -0.05 * s, -0.16 * s); g.add(cam);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.02 * s, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff2a2a' })); led.position.set(0, 0.05 * s, 0.16 * s); g.add(led); g.led = led;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.35), std('#b7884e')); box.position.y = -0.35; box.visible = false; g.add(box); g.box = box;
  return g;
}
let remote = null;
function remoteModel() { const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.1), std('#222')); return m; }

// ---------- state ----------
export const D = { on: false, t: null, id: null, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, bat: 1, rtl: false, crashed: 0, rented: false, fpv: false, mesh: null, fine: 0, job: null, photos: 0 };
let props = [], hud = null, eagle = null, gulls = [], ufo = null, surT = 40, stats = { flown: 0 };

export function initDrones(pl) {
  player = pl; places();
  // step each booth onto open ground (no trees, poles, buildings or water within 7 m)
  for (const p of [SHOP, ...KIOSKS]) { let best = null; for (let r = 0; r < 160 && !best; r += 6) for (let a = 0; a < 6.28 && !best; a += 0.5) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!isWater(x, z) && !buildingAt(x, z) && !blockedAt(x, z, 7)) best = { x, z }; } if (best) { p.x = best.x; p.z = best.z; } }
  const mk = (p, col, label) => {
    const y = walkY(p.x, p.z, 1e9);
    const g = new THREE.Group(); g.position.set(p.x, y, p.z);
    const k = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 1.4), std(col)); k.position.y = 1.1; g.add(k);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.15, 2), std('#f4f4f4')); roof.position.y = 2.3; g.add(roof);
    const d = droneModel(DRONES.cam); d.position.y = 3.2; d.scale.setScalar(2); g.add(d); g.spin = d;   // a hovering demo drone on top
    scene.add(g); props.push(g); return g;
  };
  mk(SHOP, '#2b8be0'); for (const k of KIOSKS) mk(k, '#f08a1c');
  hud = document.createElement('div'); hud.id = 'dronehud';
  hud.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:rgba(10,14,20,.72);color:#bfffcf;font:13px monospace;padding:6px 12px;border-radius:8px;pointer-events:none;display:none;z-index:30;text-align:center';
  document.body.appendChild(hud);
  remote = remoteModel(); remote.visible = false; scene.add(remote);
  player.droneOn = false;
}
export const droneMarkers = () => [{ x: SHOP.x, z: SHOP.z, icon: '🚁' }, ...KIOSKS.filter(k => Math.hypot(k.x - player.x, k.z - player.z) < 3000).map(k => ({ x: k.x, z: k.z, icon: '🛸' }))];

// ---------- launch / land ----------
export function launch(id, rented = false) {
  if (D.on || player.vehicle || player.transit || player.swimming) { ui.toast('Not now', 'Stand on solid ground to launch a drone.', 1500); return false; }
  const t = DRONES[id]; D.t = t; D.id = id; D.rented = rented; D.on = true; D.bat = 1; D.rtl = false; D.crashed = 0; D.vx = D.vy = D.vz = 0;
  D.yaw = G.camYaw ?? 0; D.x = player.x - Math.sin(D.yaw) * 1.5; D.z = player.z - Math.cos(D.yaw) * 1.5; D.y = player.y + 0.3;
  D.mesh = droneModel(t); scene.add(D.mesh); D.mesh.box.visible = !!(D.job && D.job.carry);
  player.droneOn = true; remote.visible = true; hud.style.display = 'block';
  if (!stats.hinted) { stats.hinted = true; ui.toast(t.icon + ' ' + t.name, 'W/S fly · A/D turn · ←/→ slide · Space up · X down · Shift sport · C goggles · P photo · F land', 6500); }
  else ui.toast(t.icon + ' ' + t.name + ' up!', '', 1200);
  beep([440, 660, 880], 0.08, 'sine', 0.04, 0.05); discover('droneup'); return true;
}
export function land(why) {
  if (!D.on) return; D.on = false; scene.remove(D.mesh); D.mesh = null; player.droneOn = false; remote.visible = false; hud.style.display = 'none';
  if (camera.fov !== 65) { camera.fov = 65; camera.updateProjectionMatrix(); }
  if (why) ui.toast('🛬 ' + why, '', 1800);
  if (D.rented && !D.job) { D.rented = false; ui.toast('Rental returned', 'Thanks for flying with us!', 1500); }
}

// ---------- prompts (missions.js chain) ----------
export function dronePrompt(pl) {
  if (D.on || pl.vehicle || G.dialogOpen) return '';
  const near = p => Math.hypot(p.x - pl.x, p.z - pl.z) < 5;
  if (near(SHOP)) { if (tapped('KeyE')) shopDialog(); return '<kbd>E</kbd> 🚁 Hover & Out Drones'; }
  const k = KIOSKS.find(near); if (k) { if (tapped('KeyE')) rentDialog(k); return '<kbd>E</kbd> 🛸 Drone rental (' + k.name + ')'; }
  if (owned().length && tapped('KeyJ')) launch(pickOwned());
  return '';
}
const pickOwned = () => ['fpv', 'cam', 'heavy', 'toy'].find(id => owned().includes(id)) || owned()[0];
async function shopDialog() {
  const ids = Object.keys(DRONES);
  const i = await ui.dialog('🚁 Hover & Out Drones', 'Kits\' finest flying gadgets. Owners can launch any time with <kbd>J</kbd> or the phone Wallet. Rules: under 250 g flies anywhere sensible; bigger ones need a pilot certificate (we\'ll pretend you have one).<br>' + ids.map(id => `<b>${DRONES[id].icon} ${DRONES[id].name}</b> · ${money(DRONES[id].price)}${owned().includes(id) ? ' ✅' : ''}<br><small>${DRONES[id].desc}</small>`).join('<br>'), [...ids.map(id => `${DRONES[id].icon} Buy ${money(DRONES[id].price)}`), '↩️ Just looking']);
  const id = ids[i]; if (!id) return;
  if (owned().includes(id)) return ui.toast('You already own that one', '', 1500);
  if (!spend(DRONES[id].price)) return; owned().push(id); ui.toast('🛍️ ' + DRONES[id].name, 'Press J to launch it anywhere. Phone → Wallet can bring it too.', 4500); discover('droneowner');
}
async function rentDialog(k) {
  const ids = ['toy', 'cam', 'fpv', 'heavy'];
  const i = await ui.dialog('🛸 ' + k.name, 'Rent a drone by the flight (one battery). Or borrow the dented demo one for free, it\'s held together with tape.', [...ids.map(id => `${DRONES[id].icon} ${DRONES[id].name} ${money(DRONES[id].rent)}`), '🩹 Borrow the taped-up demo toy (free)', '↩️ No thanks']);
  if (i < ids.length) { if (spend(DRONES[ids[i]].rent)) launch(ids[i], true); }
  else if (i === ids.length) launch('toy', true);
}

// ---------- flying ----------
function solidAt(x, y, z) {
  const g = Math.max(groundY(x, z), isWater(x, z) ? 0 : -1e9); if (y < g + 0.15) return 'ground';
  const w = walkY(x, z, y + 0.2); if (y < w + 0.1 && y > w - 0.6) return 'ground';
  const b = buildingAt(x, z); if (b && y < b.top + 0.1 && y > (b.base ?? -1e9) - 0.1) return 'building';
  const c = blockedAt(x, z, 0.25); if (c && y < (c.top ?? 1e9)) return 'tree';
  return null;
}
function step(dt) {
  const t = D.t, sport = key('ShiftLeft') || key('ShiftRight');
  if (D.crashed > 0) { D.crashed -= dt; if (D.crashed <= 0) { ui.toast('🔧 Patched up with tape', 'Back in the air.', 1500); D.x = player.x; D.z = player.z; D.y = player.y + 1; D.vx = D.vy = D.vz = 0; D.mesh.rotation.set(0, 0, 0); } return; }
  // inputs (auto return-to-home overrides)
  let f = (key('KeyW') ? 1 : 0) - (key('KeyS') ? 1 : 0), s = (key('ArrowRight') ? 1 : 0) - (key('ArrowLeft') ? 1 : 0), u = (key('Space') ? 1 : 0) - (key('KeyX') ? 1 : 0), turn = (key('KeyA') ? 1 : 0) - (key('KeyD') ? 1 : 0);
  const dxh = player.x - D.x, dzh = player.z - D.z, home = Math.hypot(dxh, dzh);
  if (D.rtl) {
    const want = Math.atan2(-dxh, -dzh); D.yaw += wrapAngle(want - D.yaw) * Math.min(1, dt * 3); turn = 0; s = 0;
    f = home > 4 ? 1 : 0; u = home > 6 ? (D.y < player.y + 25 ? 1 : 0) : -1;
    if (home < 3 && D.y < player.y + 1.2) { land('Auto-landed at your feet'); return; }
  }
  D.yaw += turn * dt * 2.2;
  const top = t.spd * (sport ? 1.5 : 1) * (D.rtl ? 0.8 : 1);
  const fx = -Math.sin(D.yaw), fz = -Math.cos(D.yaw), rx = Math.cos(D.yaw), rz = -Math.sin(D.yaw);
  const tvx = (fx * f + rx * s) * top, tvz = (fz * f + rz * s) * top, tvy = u * Math.min(6, top * 0.5);
  const a = Math.min(1, dt * t.acc * 0.35);
  D.vx = lerp(D.vx, tvx, a); D.vz = lerp(D.vz, tvz, a); D.vy = lerp(D.vy, tvy, Math.min(1, dt * 4));
  // wind (boats.js WIND.yaw = heading INTO the wind, so it pushes the other way) + gusts
  const wind = (WIND.str || 0.5) * (1 + 1.2 * (G.wet || 0)) * (0.7 + 0.5 * Math.sin(G.t * 0.7 + D.x * 0.01)) * (1 - t.wind) * 6 * Math.min(1, (D.y - groundY(D.x, D.z)) / 30 + 0.3);
  D.vx -= Math.sin(WIND.yaw) * wind * dt; D.vz -= Math.cos(WIND.yaw) * wind * dt;
  // move with collisions
  const nx = D.x + D.vx * dt, ny = D.y + D.vy * dt, nz = D.z + D.vz * dt, spd = Math.hypot(D.vx, D.vy, D.vz);
  const hit = solidAt(nx, ny, nz);
  if (hit) {
    if (spd > t.tough) { crash(hit); return; }
    if (hit === 'ground') { D.vy = Math.max(0, D.vy); D.y = Math.max(D.y, ny); D.x = nx; D.z = nz; }
    else { D.vx *= -0.3; D.vz *= -0.3; if (spd > 2) beep([180], 0.05, 'square', 0.03); if (!solidAt(D.x, ny, D.z)) D.y = ny; }   // blocked sideways: can still climb / sink
  } else { D.x = nx; D.y = ny; D.z = nz; }
  D.y = Math.min(D.y, Math.max(groundY(D.x, D.z), player.y) + 122);   // 122 m = the legal ceiling (400 ft)
  // range leash
  const dist = Math.hypot(D.x - player.x, D.z - player.z, D.y - player.y);
  if (dist > t.range && !D.rtl) { D.rtl = true; ui.toast('📡 Signal lost', 'Out of range: Return-To-Home engaged.', 2500); }
  if (D.rtl && dist < t.range * 0.8 && D.bat > 0.15 && D.rtlWhy === 'range') D.rtl = false;
  // battery
  D.bat -= dt / (t.bat * 60) * (sport ? 1.6 : 1) * (1 + wind * 0.08);
  if (D.bat < 0.15 && !D.rtl) { D.rtl = true; D.rtlWhy = 'bat'; ui.toast('🔋 Battery low', 'Returning home automatically.', 2500); beep([880, 660], 0.12, 'square', 0.04, 0.1); }
  if (dist > t.range) D.rtlWhy = D.rtlWhy || 'range';
  if (D.bat <= 0) { ui.toast('🪫 Battery dead', 'It drops like a stone. Ouch.', 2500); D.bat = 0.08; crash('ground'); }
  stats.flown += Math.hypot(D.vx, D.vz) * dt; if (stats.flown > 2000) discover('droneflyer');
  // model
  const m = D.mesh; m.position.set(D.x, D.y, D.z); m.rotation.set(-f * 0.25 * (sport ? 1.4 : 1), D.yaw, -s * 0.2, 'YXZ');
  for (const p of m.props) p.rotation.y += dt * 60; m.led.visible = (G.t * 3 % 1) < 0.5;
  noZones(dt);
}
function crash(what) {
  D.crashed = 6; D.vx = D.vy = D.vz = 0; D.y = Math.max(groundY(D.x, D.z), walkY(D.x, D.z, D.y)) + 0.1;
  D.mesh.position.set(D.x, D.y, D.z); D.mesh.rotation.set(0.4, D.yaw, 2.6);
  noise(0.3, 0.12, 900); ui.toast('💥 CRASH!', (what === 'tree' ? 'Tree 1, drone 0. ' : what === 'building' ? 'Glass is harder than it looks. ' : '') + 'Repairing (6 s)…', 2500);
  stats.crashes = (stats.crashes || 0) + 1; if (stats.crashes >= 5) discover('dronecrash');
  if (D.job) D.job.crashes = (D.job.crashes || 0) + 1;
}
// Transport Canadoh no-drone zones
function noZones(dt) {
  D.fineT = (D.fineT || 0) - dt;
  for (const z of ZONES()) if (Math.hypot(D.x - z.x, D.z - z.z) < z.r && D.fineT <= 0) return fine('🛑 TRANSPORT CANADOH', `You flew into the ${z.name} no-drone zone. That's a $1,000 fine (real ones go up to $25,000).`, 1000);
  const ag = D.y - groundY(D.x, D.z);
  if (ag < 30 && D.t !== DRONES.toy && D.fineT <= 0) {
    let n = 0; for (const p of peds) if ((p.x - D.x) ** 2 + (p.z - D.z) ** 2 < 400) n++;
    if (n >= 8) { for (const p of peds) if ((p.x - D.x) ** 2 + (p.z - D.z) ** 2 < 400 && Math.random() < 0.3) say(p, ['Is that thing filming me?!', 'Get that drone outta here!', '🖕🚁', 'Not cool, dude.'][Math.floor(Math.random() * 4)], 2200); fine('⚠️ Flying over a crowd', 'Transport Canadoh says: no low flights over people. Warning first, then $250.', 250); }
  }
}
function fine(title, text, amt) {
  D.fineT = 30; D.fine = (D.fine || 0) + 1;
  if (D.fine === 1 && amt < 1000) { ui.toast(title, text.replace(/\$\d.*$/, '') + ' (This is your warning.)', 4500); return; }
  player.money = Math.max(0, player.money - amt); player.karma -= 1; ui.toast(title, text + ' −' + money(amt), 5000); beep([300, 200], 0.25, 'sawtooth', 0.05, 0.1); discover('dronefine');
  if (amt >= 1000) { D.rtl = true; D.rtlWhy = 'zone'; }
}

// ---------- camera (main.js, after gunCamera) ----------
export function droneCamera(cam, dt) {
  if (!D.on) return;
  if (tapped('KeyC')) { D.fpv = !D.fpv; ui.toast(D.fpv ? '🥽 FPV goggles' : '🎥 Chase view', 'C to switch', 1000); }
  const t = D.t, back = 2.2 + t.size * 2;
  if (D.fpv) { cam.position.set(D.x - Math.sin(D.yaw) * 0.2, D.y, D.z - Math.cos(D.yaw) * 0.2); cam.rotation.set(-0.12 - Math.hypot(D.vx, D.vz) * 0.006, D.yaw, 0, 'YXZ'); }
  else { cam.position.set(D.x + Math.sin(D.yaw) * back, D.y + 0.9 + t.size, D.z + Math.cos(D.yaw) * back); cam.lookAt(D.x, D.y, D.z); }
  const fov = D.fpv ? t.fov : 65; if (Math.abs(cam.fov - fov) > 0.5) { cam.fov = fov; cam.updateProjectionMatrix(); }
}

// ---------- photo ----------
function photo() {
  beep([1500], 0.04, 'square', 0.04); const fl = document.createElement('div'); fl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:.7;z-index:40;pointer-events:none;transition:opacity .4s'; document.body.appendChild(fl); setTimeout(() => fl.style.opacity = 0, 30); setTimeout(() => fl.remove(), 450);
  D.photos++; if (D.photos >= 10) discover('dronephoto');
  const job = D.job; if (job?.onPhoto) job.onPhoto();
}

// ---------- jobs (returned to missions.js SIDE.run as { ok, why }) ----------
const pay = (n, t, s) => { player.money += n; ui.toast(t, '+' + money(n) + (s ? ' · ' + s : ''), 4000); };
function needDrone(prefer) {
  if (D.on) return true;
  const id = owned().includes(prefer) ? prefer : prefer;   // jobs supply a loaner of the right type
  return launch(id, true);
}
function runJob(job) { return new Promise(res => { D.job = { ...job, res, t: 0 }; }); }
function endJob(ok, why) { const j = D.job; if (!j) return; D.job = null; if (j.clean) j.clean(); if (D.on && D.rented) land(); j.res({ ok, why }); }
const ringMat = new THREE.MeshBasicMaterial({ color: '#ff2fd0' });
let objFn = null;
export async function droneJob(id, objective) {
  objFn = objective || null;
  if (id === 'race') {
    if (!needDrone('fpv')) return { ok: false, why: 'No room to launch' };
    const g = Math.max(0, groundY(RACE.x, RACE.z)), rings = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, r = 70; const x = RACE.x + Math.cos(a) * r, z = RACE.z + Math.sin(a) * r * 0.6; const y = Math.max(g, groundY(x, z), 0) + 6 + (i % 3) * 5;
      const m = new THREE.Mesh(new THREE.TorusGeometry(3, 0.25, 6, 20), ringMat.clone()); m.position.set(x, y, z); m.rotation.y = a; scene.add(m); rings.push(m); }
    let k = 0;
    return runJob({ name: 'race', limit: 75, clean: () => rings.forEach(r => scene.remove(r)), tick(j) {
      const r = rings[k]; r.material.color.set(G.t * 4 % 1 < 0.5 ? '#ff2fd0' : '#fff'); setWaypoint(r.position.x, r.position.z);
      if (D.mesh && D.mesh.position.distanceTo(r.position) < 3.4) { k++; beep([660 + k * 80], 0.08, 'sine', 0.05); r.visible = false; if (k === rings.length) { pay(j.t < 45 ? 150 : 80, '🏁 Race done: ' + j.t.toFixed(1) + ' s', j.t < 45 ? 'Track record!' : 'Under 45 s pays double'); if (j.t < 45) discover('dronerace'); return 'ok'; } }
      return `🏁 Spanish Banks ring race: ring <b>${k + 1}/8</b> · ${j.t.toFixed(1)} s (75 s limit)`; } });
  }
  if (id === 'deliver') {
    if (!needDrone('heavy')) return { ok: false, why: 'No room' };
    D.mesh.box.visible = true; let tgt = null;
    for (let tries = 0; tries < 60 && !tgt; tries++) { const a = Math.random() * 6.28, d = 150 + Math.random() * 250; const x = player.x + Math.cos(a) * d, z = player.z + Math.sin(a) * d, b = buildingAt(x, z); if (b && b.top - groundY(x, z) > 10 && b.top - groundY(x, z) < 110) tgt = { x, z, y: b.top }; }
    if (!tgt) { land(); return { ok: false, why: 'No rooftop nearby. Try downtown.' }; }
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 0.1, 20), new THREE.MeshBasicMaterial({ color: '#ffe14a' })); pad.position.set(tgt.x, tgt.y + 0.06, tgt.z); scene.add(pad);
    return runJob({ name: 'deliver', limit: 150, carry: true, clean: () => scene.remove(pad), tick(j) {
      setWaypoint(tgt.x, tgt.z); pad.material.color.set(G.t * 2 % 1 < 0.5 ? '#ffe14a' : '#ff8a00');
      if (Math.hypot(D.x - tgt.x, D.z - tgt.z) < 2.6 && D.y - tgt.y < 1.5) { D.mesh.box.visible = false; const c = j.crashes || 0; pay(c ? 40 : 90, '📦 Delivered to the rooftop!', c ? 'Bit dented (' + c + ' crash).' : 'Not a scratch. Five stars.'); discover('dronedelivery'); return 'ok'; }
      return `📦 Rooftop delivery: fly the parcel to the <b>yellow pad</b> (${Math.round(Math.hypot(D.x - tgt.x, D.z - tgt.z))} m). Land on it gently.`; } });
  }
  if (id === 'photohunt') {
    if (!needDrone('cam')) return { ok: false, why: '' };
    const list = PHOTO.map(([n, la, lo]) => ({ n, ...XZ(la, lo) })).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z)).slice(0, 3); let got = 0;
    return runJob({ name: 'photohunt', limit: 360, onPhoto() { const it = list[got]; if (it && Math.hypot(D.x - it.x, D.z - it.z) < 160 && D.y - groundY(it.x, it.z) > 25) { got++; pay(40, '📸 Got ' + it.n + '!', got + '/3'); } else ui.toast('📸 Nice shot, wrong subject', 'Get within 160 m and at least 25 m up.', 1800); }, tick() {
      if (got >= 3) { pay(60, '🗞️ The Georgia Straight bought your set!', 'Front page bonus'); discover('dronelandmarks'); return 'ok'; }
      const it = list[got]; setWaypoint(it.x, it.z); return `📸 Aerial photo hunt: <b>${it.n}</b> (${got}/3). Fly within 160 m, 25 m+ up, press <kbd>P</kbd>.`; } });
  }
  if (id === 'rescue') {
    if (!needDrone('cam')) return { ok: false, why: '' };
    const a = Math.random() * 6.28, h = { x: RESCUE.x + Math.cos(a) * 260, z: RESCUE.z + Math.sin(a) * 260 }; h.y = groundY(h.x, h.z);
    const hk = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.7, 0.4), std('#ff6a00')); body.position.y = 0.85; hk.add(body);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.25, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff0' })); fl.position.y = 2.2; hk.add(fl); hk.position.set(h.x, h.y, h.z); scene.add(hk);
    return runJob({ name: 'rescue', limit: 300, clean: () => scene.remove(hk), tick(j) {
      fl.visible = G.t * 2 % 1 < 0.5; setWaypoint(RESCUE.x, RESCUE.z);
      const d = Math.hypot(D.x - h.x, D.z - h.z);
      if (d < 25 && D.y - h.y < 60) { pay(200, '🆘 Hiker found!', 'North Shore Rescue has your GPS fix. Volunteers are on the way.'); discover('dronerescue'); return 'ok'; }
      return `🆘 North Shore Rescue: a hiker is lost within ~300 m of the ⭐ on Grouse. Search the forest (flashing light). ${d < 120 ? '<b>Warmer…</b>' : ''}`; } });
  }
  if (id === 'wildlife') {
    if (!needDrone('cam')) return { ok: false, why: '' };
    let shots = 0, spooked = 0;
    return runJob({ name: 'wildlife', limit: 300, onPhoto() {
      const an = (_fauna?.live || []).map(a => [a, Math.hypot(a.x - D.x, a.z - D.z)]).filter(([a, d]) => d < 70 && !a.down).sort((p, q) => p[1] - q[1])[0];
      if (!an) return ui.toast('No animal in frame', 'Find wildlife first (deer, bears, birds…).', 1500);
      const [a, d] = an; if (d < 15 || D.y - groundY(a.x, a.z) < 12) { spooked++; ui.toast('😱 You spooked it!', 'Stay above 12 m and 15 m away. Real biologists lose their permit for that.', 2500); } else { shots++; pay(35, '🦌 Survey photo #' + shots, a.sp?.name || a.kind || 'wildlife'); }
    }, tick() { if (shots >= 3) { if (!spooked) discover('dronewild'); pay(50, '📋 Survey complete', spooked ? 'Spooked ' + spooked + ' though.' : 'Not one animal disturbed.'); return 'ok'; } if (spooked >= 3) return 'fail'; return `🦌 Wildlife survey: photograph <b>${shots}/3</b> animals with <kbd>P</kbd>. Keep 15 m away and 12 m up (spooked ${spooked}/3).`; } });
  }
  if (id === 'film') {
    if (!needDrone('cam')) return { ok: false, why: '' };
    const c = { x: player.x, z: player.z }; let t = 0;
    return runJob({ name: 'film', limit: 120, tick(j, dt) {
      const d = Math.hypot(D.x - c.x, D.z - c.z), h = D.y - groundY(c.x, c.z), ok = d > 25 && d < 60 && h > 12 && h < 45;
      if (ok) t += dt; setWaypoint(c.x, c.z);
      if (t >= 20) { pay(120, '🎬 "That\'s a wrap!"', 'The director loved the orbit shot.'); discover('dronefilm'); return 'ok'; }
      return `🎬 Film shoot aerials: orbit the set 25–60 m out and 12–45 m up. Rolling: <b>${t.toFixed(0)}/20 s</b> ${ok ? '🔴 REC' : '⏸️'}`; } });
  }
  return { ok: false, why: 'Unknown job' };
}

// ---------- surprises ----------
function surprises(dt) {
  surT -= dt; if (surT > 0 || D.crashed > 0) return; surT = 45 + Math.random() * 60;
  const ag = D.y - groundY(D.x, D.z), r = Math.random();
  if (G.night > 0.6 && r < 0.12) { spawnUfo(); return; }
  if (ag > 40 && !isWater(D.x, D.z) && r < 0.4) { eagle = { t: 0, x: D.x + 80, y: D.y + 40, z: D.z, m: bird('#3a2a1a', 1.8, '#fff') }; ui.toast('🦅 Incoming!', 'A bald eagle thinks your drone is a rival. Dodge it!', 3000); return; }
  if (r < 0.75) { for (let i = 0; i < 5; i++) gulls.push({ t: 0, x: D.x + (Math.random() - 0.5) * 40, y: D.y + 10, z: D.z + (Math.random() - 0.5) * 40, m: bird('#f2f2f2', 0.9, '#999') }); ui.toast('🐦 Seagull squadron!', 'They think the drone has fries.', 2500); return; }
  const bc = XZ(49.2768, -123.1120); if (Math.hypot(D.x - bc.x, D.z - bc.z) < 400) { ui.toast('📺 You\'re on the jumbotron!', 'BC Place\'s big screen shows your drone. 50,000 fans wave at you.', 4000); discover('jumbotron'); }
}
function bird(col, s, tip) { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.3 * s, 0.25 * s, 0.9 * s), std(col)); g.add(b); const w = new THREE.Mesh(new THREE.BoxGeometry(2 * s, 0.04, 0.4 * s), std(col)); g.add(w); g.w = w; const h = new THREE.Mesh(new THREE.BoxGeometry(0.25 * s, 0.25 * s, 0.25 * s), std(tip)); h.position.z = -0.5 * s; g.add(h); scene.add(g); return g; }
function spawnUfo() { const g = new THREE.Group(); const d = new THREE.Mesh(new THREE.SphereGeometry(8, 16, 6), new THREE.MeshBasicMaterial({ color: '#b8ffe0' })); d.scale.y = 0.25; g.add(d); g.position.set(D.x + 120, D.y + 60, D.z - 80); scene.add(g); ufo = { m: g, t: 0 }; ui.toast('🛸 …what is THAT?', 'Something on your drone camera is glowing. Take a photo!', 4000); }
function stepSurprises(dt) {
  if (eagle) { eagle.t += dt; const m = eagle.m, p = D.mesh.position; const dx = p.x - eagle.x, dy = p.y - eagle.y, dz = p.z - eagle.z, d = Math.hypot(dx, dy, dz) || 1, v = 18;
    eagle.x += dx / d * v * dt; eagle.y += dy / d * v * dt; eagle.z += dz / d * v * dt; m.position.set(eagle.x, eagle.y, eagle.z); m.lookAt(p); m.w.rotation.z = Math.sin(G.t * 10) * 0.4;
    if (d < 1.6) { crash('tree'); ui.toast('🦅 TALONS!', 'The eagle grabbed your drone, decided it tastes like plastic and dropped it.', 3500); discover('eagleattack'); scene.remove(m); eagle = null; }
    else if (eagle.t > 14) { ui.toast('🦅 You outflew an eagle!', '', 2000); discover('eagleattack'); scene.remove(m); eagle = null; } }
  for (const gl of gulls) { gl.t += dt; const p = D.mesh.position; const dx = p.x - gl.x + Math.sin(gl.t * 3 + gl.y) * 4, dy = p.y + 2 - gl.y, dz = p.z - gl.z, d = Math.hypot(dx, dy, dz) || 1; gl.x += dx / d * 11 * dt; gl.y += dy / d * 11 * dt; gl.z += dz / d * 11 * dt; gl.m.position.set(gl.x, gl.y, gl.z); gl.m.lookAt(p); gl.m.w.rotation.z = Math.sin(G.t * 14 + gl.t) * 0.5; if (gl.t > 12) { scene.remove(gl.m); gl.done = true; } }
  gulls = gulls.filter(g => !g.done);
  if (ufo) { ufo.t += dt; ufo.m.rotation.y += dt * 3; if (ufo.t > 12) { ufo.m.position.y += dt * 120; } if (ufo.t > 16) { scene.remove(ufo.m); ufo = null; } }
}

// ---------- per frame ----------
export function updateDrones(dt, pl) {
  for (const g of props) if (Math.abs(g.position.x - pl.x) < 300 && Math.abs(g.position.z - pl.z) < 300) { g.spin.position.y = 3.2 + Math.sin(G.t * 2) * 0.15; g.spin.rotation.y += dt * 0.5; }
  if (D.on && (pl.vehicle || pl.transit || pl.swimming)) land('Drone landed');
  if (D.on) {
    if (tapped('KeyF') || tapped('KeyR')) { if (!D.rtl) { D.rtl = true; D.rtlWhy = 'user'; ui.toast('🏠 Returning home', 'F again = drop it where it is', 1500); } else land('Landed'); }
    if (tapped('KeyP')) { photo(); if (ufo && D.mesh.position.distanceTo(ufo.m.position) < 260) { ui.toast('🛸 You got the UFO on camera!', 'Blurry. Of course it\'s blurry.', 4000); discover('droneufo'); } }
    step(dt); if (D.on) stepSurprises(dt); if (D.on) surprises(dt);
    const py = pl.model?.grp.rotation.y || 0; remote.position.set(pl.x + Math.sin(py) * 0.35, pl.y + 1.1, pl.z + Math.cos(py) * 0.35); remote.rotation.y = py;
    if (D.on) { const b = Math.round(D.bat * 100), dist = Math.hypot(D.x - pl.x, D.z - pl.z), alt = D.y - groundY(D.x, D.z);
      hud.innerHTML = `${D.t.icon} ${D.t.name} · 🔋 <b style="color:${b < 20 ? '#ff6a6a' : b < 40 ? '#ffd05a' : '#9fffb0'}">${b}%</b> · ↕ ${alt.toFixed(0)} m · ↔ ${dist.toFixed(0)}/${D.t.range} m · ${(Math.hypot(D.vx, D.vz) * 3.6).toFixed(0)} km/h${D.rtl ? ' · <b>RTH</b>' : ''}${D.crashed > 0 ? ' · 🔧 repairing' : ''}`; }
  }
  const j = D.job; if (j) {
    j.t += dt; if (!D.on && !j.t0) { j.t0 = 1; }
    const r = j.win ? 'ok' : j.tick(j, dt);   // win = test shortcut (tools/playtest.js) if (typeof r === 'string' && r !== 'ok' && r !== 'fail') (objFn || ui.objective)(r);
    if (r === 'ok') endJob(true); else if (r === 'fail') endJob(false, 'Too many spooked animals');
    else if (j.t > j.limit) endJob(false, 'Out of time'); else if (!D.on) endJob(false, 'You landed the drone');
  }
}
export const droneObjective = () => !!D.job;
export const _drones = { D, DRONES, launch, land, droneJob, KIOSKS: () => KIOSKS, SHOP: () => SHOP, spawnUfo, stats, surprise: k => { surT = 0; }, win: () => { if (D.job) D.job.win = true; } };
