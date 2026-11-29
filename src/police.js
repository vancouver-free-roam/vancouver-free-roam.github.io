// Police, the realistic way: nothing happens until somebody actually CALLS 911 (a witness has to see it, run, and
// phone in: 10–30 s later), then a unit is dispatched to the REPORTED spot (ETA 45–100 s, faster when it's serious).
// Officers search around that spot; they only chase you if they spot you (closer if your gun is away). Lose them and
// the search winds down. Caught = BUSTED (fine, the gun in your hand is seized, released outside VPD HQ).
// The HUD is a little police-radio scanner (bottom left), not a rating: QUIET → CALL IN → UNITS EN ROUTE → SEARCHING
// → PURSUIT. guns.js calls addCrime / heardShot / hurtCop; WANTED.cops are hittable people.
import * as THREE from 'three';
import { G, scene, std, addMesh, toXZ, pick, R, clamp } from './core.js';
import { walkY, nearestRoad, NX, NZ, buildingAt } from './city.js';
import { isWater } from './terrain.js';
import { makeHuman, say, peds } from './people.js';
import { makeVehicle, removeVehicle } from './vehicles.js';
import { ui } from './ui.js';
import { beep, noise } from './sound.js';

// heat: how serious the reported incidents are (decays when things calm down). level: 0 quiet, 1 call in, 2 en route,
// 3 searching, 4 pursuit
export const WANTED = { heat: 0, level: 0, calls: [], cops: [], cars: [], search: null, eta: 0, busted: 0, lastSeen: -99, sirenT: 0, calmT: 0 };
let player = null, hud = null, onBusted = null;
const COP_LOOK = () => ({ skin: pick(['#f1c9a5', '#e0ac7e', '#c68c5e', '#8d5a3b', '#5c3a24']), hair: pick(['#1b1b1b', '#3b2416', '#6b4423', '#a8763e']), shirt: '#1d2b4a', pants: '#141c2e', hat: '#121a2d', shoes: '#111' });
const HQ = toXZ(49.2655, -123.1146);   // VPD headquarters, Cambie St
const where = (x, z) => { const nr = nearestRoad(x, z, 80, r => r.t <= 6 && r.n !== undefined && r.n >= 0); const nm = nr && window.MAP?.names?.[nr.road?.n]; return nm ? 'near ' + nm : 'in the area'; };
export function initPolice(pl, bustedFn) { player = pl; onBusted = bustedFn; }

// a crime: level 1 = assault / shooting at a car, 2 = a killing, 3 = an officer killed. Someone has to see it and call.
export function addCrime(level, x, z, what = 'shots fired') {
  // an officer who sees it reacts right away
  const cop = WANTED.cops.find(c => c.hp > 0 && c.state !== 'sleep' && c.state !== 'dead' && Math.hypot(c.x - x, c.z - z) < 60);
  if (cop) { WANTED.heat += level; WANTED.lastSeen = G.t; WANTED.search = { x: player.x, z: player.z, r: 60, until: G.t + 120 }; for (const c of WANTED.cops) if (c.hp > 0) c.mode = 'chase'; return; }
  // otherwise a witness has to notice, get to safety and phone it in
  let wit = null; for (const p of peds) { if (p.state === 'dead' || p.x > 1e5) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < 55 && Math.random() < 0.75) { wit = p; break; } }
  if (!wit) { if (G.t - (WANTED.noWit || -99) > 90) { WANTED.noWit = G.t; ui.toast('🤫 Nobody saw that', 'No witnesses, no 911 call. (Your karma saw it, though.)', 2500); } return; }
  const pend = WANTED.calls.find(c => !c.done && Math.hypot(c.x - x, c.z - z) < 150);
  if (pend) { pend.level = Math.max(pend.level, level); pend.extra = (pend.extra || 0) + 0.5; return; }   // more calls about the same thing
  WANTED.calls.push({ x, z, level, what, at: G.t + R(10, 30) * (level >= 2 ? 0.7 : 1), wit });
}
// a gunshot an officer could hear: they come and look
export function heardShot(x, z) { for (const c of WANTED.cops) if (c.hp > 0 && c.mode === 'search' && Math.hypot(c.x - x, c.z - z) < 160) { c.tx = x + R(-15, 15); c.tz = z + R(-15, 15); } }
function siren(vol = 0.025) { beep([960, 760, 960, 760], 0.28, 'sawtooth', vol, 0.3); }
function roadSpot(cx, cz, dist) {
  for (let k = 0; k < 20; k++) {
    const a = R(0, 6.28), x = cx + Math.cos(a) * dist, z = cz + Math.sin(a) * dist, nr = nearestRoad(x, z, 50, r => r.t <= 6);
    if (!nr) continue; const e = nr.e, X = NX(e.a) + (NX(e.b) - NX(e.a)) * nr.t, Z = NZ(e.a) + (NZ(e.b) - NZ(e.a)) * nr.t;
    if (!isWater(X, Z) && Math.hypot(X - player.x, Z - player.z) > 45) return { x: X, z: Z, yaw: Math.atan2(-(NX(e.b) - NX(e.a)), -(NZ(e.b) - NZ(e.a))) };
  }
  return null;
}
const barM = [std('#e53e3e', { emissive: '#ff2020', emissiveIntensity: 2 }), std('#3182ce', { emissive: '#2060ff', emissiveIntensity: 2 })];
function dispatch(n) {
  const S = WANTED.search; if (!S) return;
  const s = roadSpot(S.x, S.z, R(40, 80)); if (!s) return;
  let car = null; try { car = makeVehicle('car', s.x, s.z, s.yaw, { color: '#f4f4f4', y: walkY(s.x, s.z) + 0.2 }); car.keep = true; car.police = true;
    const bar = new THREE.Group(); bar.position.set(0, 1.55, 0.1); car.g.add(bar); car.bar = [addMesh(new THREE.BoxGeometry(0.5, 0.12, 0.22), barM[0], -0.27, 0, 0, bar), addMesh(new THREE.BoxGeometry(0.5, 0.12, 0.22), barM[1], 0.27, 0, 0, bar)];
    addMesh(new THREE.BoxGeometry(1.9, 0.05, 0.5), std('#1d2b4a'), 0, 0.75, 0.3, car.g); WANTED.cars.push(car); } catch (e) { car = null; }
  for (let i = 0; i < n; i++) {
    const m = makeHuman(COP_LOOK()), x = s.x + R(-2, 2), z = s.z + R(-2, 2);
    const c = { m, x, z, y: walkY(x, z), yaw: 0, hp: 100, cop: true, state: 'run', mode: 'search', t: 0, grab: 0, car, sc: 1, visible: true, tx: S.x + R(-20, 20), tz: S.z + R(-20, 20) };
    m.grp.position.set(x, c.y, z); WANTED.cops.push(c);
  }
  if (Math.hypot(s.x - player.x, s.z - player.z) < 250) siren(0.03);
}
function removeCop(c) { scene.remove(c.m.grp); const i = WANTED.cops.indexOf(c); if (i >= 0) WANTED.cops.splice(i, 1); }
export function hurtCop(c, kind, dmg) {
  if (c.hp <= 0) return;
  WANTED.lastSeen = G.t; for (const o of WANTED.cops) if (o.hp > 0 && o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 120) o.mode = 'chase';
  if (kind === 'sleep') { c.state = 'sleep'; c.t = 20; say(c, 'zzz… backup… zzz', 1500); WANTED.heat += 1; return; }
  if (kind === 'stun') { c.state = 'stun'; c.t = 6; say(c, '*cough* MY EYES! *cough*', 1500); WANTED.heat += 1; return; }
  c.hp -= dmg; if (c.hp <= 0) { c.state = 'dead'; c.t = 40; WANTED.heat += 4; } else { c.state = 'stun'; c.t = 1.5; say(c, 'Officer down! Requesting backup!', 1500); WANTED.heat += 1; }
  if (!WANTED.search) WANTED.search = { x: c.x, z: c.z, r: 80, until: G.t + 150 }; else WANTED.search.until = G.t + 150;
}
function busted() {
  const fine = 150 + 100 * Math.round(WANTED.heat); player.money = Math.max(0, player.money - fine); const lost = onBusted?.();
  reset(); WANTED.busted++;
  player.teleport?.(HQ[0], HQ[1]);
  ui.toast('🚔 BUSTED!', `A night in a VPD cell and a $${fine} fine${lost ? ', and your ' + lost + ' was seized as evidence' : ''}. They let you out on Cambie St in the morning.`, 6500);
  G.hour = 8;
}
function reset() { WANTED.heat = 0; WANTED.calls = []; WANTED.search = null; WANTED.eta = 0; for (const c of [...WANTED.cops]) removeCop(c); for (const v of WANTED.cars) removeVehicle(v); WANTED.cars = []; }
// can this officer see you? (close enough, and no building in between)
function sees(c, d) {
  const range = player.gunOut ? 55 : 30; if (d > range || player.transit) return false;
  for (let k = 1; k < 6; k++) { const f = k / 6, x = c.x + (player.x - c.x) * f, z = c.z + (player.z - c.z) * f, b = buildingAt(x, z); if (b && b.top > (c.y || 0) + 2) return false; }
  return true;
}
export function updatePolice(dt) {
  if (!player) return;
  makeHud();
  // 911 calls come in after a delay
  for (const call of WANTED.calls) if (!call.done && G.t > call.at) {
    call.done = true; WANTED.heat += call.level + (call.extra || 0);
    WANTED.search = { x: call.x + R(-25, 25), z: call.z + R(-25, 25), r: 90 + call.level * 30, until: G.t + 150 + call.level * 40 };
    WANTED.eta = G.t + clamp(100 - WANTED.heat * 12, 30, 100) * R(0.8, 1.1);
    scanner(`911: ${call.what} ${where(call.x, call.z)}`); beep([1200, 900], 0.06, 'square', 0.02, 0.08);
  }
  WANTED.calls = WANTED.calls.filter(c => !c.done || G.t - c.at < 5);
  // units arrive when the ETA is up; more for serious incidents
  const alive = WANTED.cops.filter(c => c.hp > 0 && c.state !== 'sleep' && c.state !== 'dead');
  const want = WANTED.heat >= 6 ? 6 : WANTED.heat >= 3 ? 4 : WANTED.heat > 0 ? 2 : 0;
  if (WANTED.search && WANTED.eta && G.t > WANTED.eta && alive.length < want) { dispatch(Math.min(2, want - alive.length)); WANTED.eta = G.t + 25; if (alive.length === 0) scanner('Unit on scene ' + where(WANTED.search.x, WANTED.search.z)); }
  // sirens + light bars
  const ph = Math.floor(G.t * 6) % 2; for (const v of WANTED.cars) if (v.bar) { v.bar[0].visible = ph === 0; v.bar[1].visible = ph === 1; }
  WANTED.sirenT -= dt; if (WANTED.level >= 4 && WANTED.sirenT < 0) { WANTED.sirenT = 3.2; siren(); }
  // officers: walk to the reported spot and look around; run at you only once they've spotted you
  let chasing = false;
  for (const c of [...WANTED.cops]) {
    const d = Math.hypot(player.x - c.x, player.z - c.z), m = c.m;
    if (c.state === 'dead' || c.state === 'sleep' || c.state === 'stun') {
      c.t -= dt; m.grp.rotation.set(c.state === 'stun' ? 0 : -Math.PI / 2, c.yaw, 0, 'YXZ'); m.grp.position.set(c.x, c.y + (c.state === 'stun' ? 0 : 0.15), c.z); m.st.amp = 0; m.pose(dt);
      if (c.t < 0) { if (c.state === 'dead') { removeCop(c); continue; } c.state = 'run'; m.grp.rotation.set(0, c.yaw, 0); }
      continue;
    }
    if (d > 400 && !WANTED.search) { removeCop(c); continue; }
    if (sees(c, d)) { if (c.mode !== 'chase') { c.mode = 'chase'; say(c, pick(['VPD! Stop right there!', 'Police! Hands where I can see them!', 'There! That\'s our suspect!']), 2200); scanner('Suspect spotted, in foot pursuit!'); } WANTED.lastSeen = G.t; c.lostT = 0; }
    else if (c.mode === 'chase') { c.lostT = (c.lostT || 0) + dt; if (c.lostT > 8) { c.mode = 'search'; c.tx = player.x + R(-30, 30); c.tz = player.z + R(-30, 30); say(c, pick(['Lost visual!', 'Where\'d they go?', 'Check the alley!']), 1800); } }
    let tx = c.tx, tz = c.tz, sp = 1.6;
    if (c.mode === 'chase') { tx = player.x; tz = player.z; sp = player.vehicle ? 7.5 : 6.2; chasing = true; }
    else if (Math.hypot(tx - c.x, tz - c.z) < 3) { const S = WANTED.search || { x: c.x, z: c.z, r: 40 }; c.tx = S.x + R(-S.r, S.r) * 0.6; c.tz = S.z + R(-S.r, S.r) * 0.6; c.pause = R(2, 5); }
    if (c.pause > 0) { c.pause -= dt; sp = 0; }
    const dx = tx - c.x, dz = tz - c.z, L = Math.hypot(dx, dz) || 1;
    if (sp && (c.mode !== 'chase' || d > 1.3)) { c.x += dx / L * sp * dt; c.z += dz / L * sp * dt; c.yaw = Math.atan2(-dx, -dz); }
    c.y = walkY(c.x, c.z, c.y + 1);
    m.st.kind = 'walk'; m.st.amp = sp > 3 ? 0.95 : sp > 0 ? 0.5 : 0; m.st.phase += dt * (sp > 3 ? 11 : 5);
    if (c.mode === 'chase' && d < 1.7 && !player.vehicle) { c.grab += dt; if (c.grab > 1.2) { busted(); return; } } else c.grab = Math.max(0, c.grab - dt);
    if (c.mode === 'chase' && Math.random() < dt * 0.25) say(c, pick(['STOP! POLICE!', 'Drop it!', 'You can\'t outrun the radio!']), 1800);
    m.grp.position.set(c.x, c.y, c.z); m.grp.rotation.set(0, c.yaw, 0); m.pose(dt);
  }
  // calming down: no sighting for a while = the search winds down, heat cools
  if (WANTED.search && G.t > WANTED.search.until && G.t - WANTED.lastSeen > 45) { WANTED.search = null; WANTED.eta = 0; scanner('Search called off. All units resume patrol.'); for (const c of WANTED.cops) if (c.mode !== 'chase') { c.mode = 'leave'; c.tx = c.x + R(-200, 200); c.tz = c.z + R(-200, 200); } }
  if (!WANTED.search && !WANTED.calls.length) { WANTED.calmT += dt; if (WANTED.calmT > 40 && WANTED.heat > 0) { WANTED.calmT = 0; WANTED.heat = Math.max(0, WANTED.heat - 1); } } else WANTED.calmT = 0;
  for (const v of [...WANTED.cars]) if (!WANTED.search && Math.hypot(v.x - player.x, v.z - player.z) > 220 && v.driver !== 'player') { removeVehicle(v); WANTED.cars.splice(WANTED.cars.indexOf(v), 1); }
  // the scanner
  WANTED.level = chasing ? 4 : WANTED.search && WANTED.cops.some(c => c.hp > 0) ? 3 : WANTED.search && WANTED.eta ? 2 : WANTED.calls.some(c => !c.done) ? 1 : 0;
  drawHud();
}
// ---------- the police-radio scanner (bottom left) ----------
let lastMsg = '', msgT = -99;
function scanner(msg) { lastMsg = msg; msgT = G.t; noise(0.15, 0.03, 2400); }
function makeHud() { if (hud) return; hud = document.createElement('div'); hud.style.cssText = 'position:fixed;left:14px;bottom:150px;width:230px;background:rgba(12,16,12,.82);border:1px solid #3a5a3a;border-radius:8px;padding:6px 9px;font:600 12px Consolas,monospace;color:#7dff7d;z-index:30;pointer-events:none;display:none;text-shadow:0 0 4px #2a8a2a'; document.body.appendChild(hud); }
const LEVELS = ['QUIET', 'CALL COMING IN', 'UNITS EN ROUTE', 'UNITS SEARCHING', 'IN PURSUIT'];
function drawHud() {
  const show = WANTED.level > 0 || G.t - msgT < 8; hud.style.display = show ? 'block' : 'none'; if (!show) return;
  const L = WANTED.level, eta = WANTED.level === 2 ? Math.max(0, Math.ceil(WANTED.eta - G.t)) : 0, bars = '▮'.repeat(L) + '▯'.repeat(4 - L);
  hud.style.borderColor = L >= 4 ? '#c53030' : '#3a5a3a'; hud.style.color = L >= 4 ? '#ff8a8a' : '#7dff7d';
  hud.innerHTML = `📻 VPD SCANNER <span style="float:right">${bars}</span><br>${LEVELS[L]}${eta ? ' · ETA ' + Math.floor(eta / 60) + ':' + String(eta % 60).padStart(2, '0') : ''}${G.t - msgT < 8 ? '<br><span style="opacity:.8;font-weight:400">' + lastMsg + '</span>' : ''}`;
}
export function copTalkers() { return WANTED.cops; }
export const _police = { WANTED, dispatch, busted, addCrime, reset };
