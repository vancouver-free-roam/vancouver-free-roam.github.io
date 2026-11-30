// The night sky, made accurate (2026-11-29). core.js already places the sun, moon and ~2,600 stars from real astronomy;
// this adds what makes a real dark sky worth looking up at:
//  - the five naked-eye planets at their real positions (Keplerian orbits, JPL elements) with real colours / brightness
//  - the Milky Way band along the real galactic plane (bright toward Sagittarius, the Great Rift dark lane), faint over the city
//  - shooting stars: a few an hour on clear nights, real annual showers from their real radiants (Quadrantids, Lyrids,
//    Perseids, Orionids, Leonids, Geminids) and the odd fireball
//  - a rare comet with its tail pointing away from the sun (visible for ~10 game nights)
//  - eclipses: the real ones (the moon model hits the real March 3, 2026 total lunar eclipse within minutes) plus, very
//    rarely, an extra one at a new / full moon (ECLIPSE.nudge pulls the moon onto the ecliptic for a few hours)
import * as THREE from 'three';
import { G, scene, camera, clamp, smooth, sunDir, moonDir, moonInfo, ECLIPSE, ASTRO, canvasTex } from './core.js';
import { maskAt, heightAt } from './terrain.js';
import { ui } from './ui.js';
import { discover } from './missions.js';

const { D2R } = ASTRO, R = 335000;
const dark = p => maskAt(p.x, p.z) === -1 && heightAt(p.x, p.z) > -1;   // away from the painted city (its lights wash out faint things)
const said = {};
function once(id, title, text, ms = 8000) { if (said[id]) return; said[id] = 1; ui.toast(title, text, ms); if (id) discover(id); }
const vecRaDec = (ra, dec, out) => ASTRO.eqVec(ra, dec, out);
function eclVec(lam, bet, out) { const [ra, dec] = ASTRO.eclToEq(lam, bet); return vecRaDec(ra, dec, out); }
const glowTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, false);

// ---------- planets (JPL "approximate positions of the planets", elements at J2000 + rates per century) ----------
const EL = {   // a, e, I, L, long. perihelion, long. node | rates
  mercury: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  venus: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255, 0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
  earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  mars: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
};
function helio(k, T) {
  const e0 = EL[k], a = e0[0] + e0[6] * T, e = e0[1] + e0[7] * T, I = (e0[2] + e0[8] * T) * D2R, L = e0[3] + e0[9] * T, wb = e0[4] + e0[10] * T, Om = (e0[5] + e0[11] * T) * D2R;
  const w = wb * D2R - Om; let M = ((L - wb) % 360) * D2R, E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E), cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(Om), sO = Math.sin(Om), cI = Math.cos(I), sI = Math.sin(I);
  return [(cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp, (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp, sw * sI * xp + cw * sI * yp];
}
const PLANETS = [['mercury', '#d8d0c4', 0.1, 'Mercury'], ['venus', '#fff6dc', -4.2, 'Venus'], ['mars', '#ff9a5c', 0.6, 'Mars'], ['jupiter', '#fff0d0', -2.3, 'Jupiter'], ['saturn', '#ffe6a8', 0.6, 'Saturn']].map(([k, col, mag, name]) => ({ k, col, mag, name, dir: new THREE.Vector3(), r: 1 }));
const planetPts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false, map: glowTex, blending: THREE.AdditiveBlending }));
planetPts.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3)); planetPts.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(15), 3));
planetPts.frustumCulled = false; planetPts.renderOrder = -1;
let planetT = -1;
function updatePlanets() {
  const d = ASTRO.astro.d, T = d / 36525;
  if (Math.abs(d - planetT) > 0.02) {   // (they barely move: refresh every half hour of game time)
    planetT = d; const E = helio('earth', T);
    for (const p of PLANETS) { const h = helio(p.k, T), x = h[0] - E[0], y = h[1] - E[1], z = h[2] - E[2]; p.r = Math.hypot(x, y, z); eclVec(Math.atan2(y, x), Math.asin(z / p.r), p.dir); p.hr = Math.hypot(...h); }
  }
  const pos = planetPts.geometry.attributes.position, col = planetPts.geometry.attributes.color, c = new THREE.Color(), cl = 1 - 0.95 * (G.cloud || 0);
  PLANETS.forEach((p, i) => {
    pos.setXYZ(i, camera.position.x + p.dir.x * R, camera.position.y + p.dir.y * R, camera.position.z + p.dir.z * R);
    const mag = p.k === 'mars' ? 1.6 - 1.7 * clamp(1.5 - p.r, -0.3, 1.0) : p.mag;   // Mars brightens a lot near opposition
    const vis = smooth(mag < -1 ? 0.12 : 0.35, mag < -1 ? 0.45 : 0.75, G.night ?? 0) * cl * (p.dir.y > -0.02 ? 1 : 0);
    const k = clamp(1.3 - mag * 0.25, 0.3, 1.6) * vis; c.set(p.col); col.setXYZ(i, c.r * k, c.g * k, c.b * k);
  });
  pos.needsUpdate = col.needsUpdate = true;
  planetPts.material.size = 5.5;
}

// ---------- the Milky Way: ~16,000 faint points along the galactic plane ----------
const milky = (() => {
  const P = [], C = []; let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(); return (s - 2) / 0.58; };
  const G2 = [], C2 = [];   // + a soft haze layer of big faint glows, so the band reads as a glow, not as dots
  for (let n = 0; n < 30000; n++) {
    const l = rnd() * Math.PI * 2, ld = ((l / D2R) + 360) % 360, toC = Math.cos(l) * 0.5 + 0.5;   // denser + wider toward the galactic centre (Sagittarius)
    const b = gauss() * (4 + 9 * toC * toC) * D2R * (0.6 + 0.4 * rnd());
    if (ld > 15 && ld < 70 && Math.abs(b) < 2.5 * D2R && rnd() < 0.8) continue;   // the Great Rift: dust clouds split the band (Cygnus → Aquila)
    if (rnd() > 0.35 + 0.65 * toC) continue;
    const xg = Math.cos(b) * Math.cos(l), yg = Math.cos(b) * Math.sin(l), zg = Math.sin(b);
    const x = -0.0548755604 * xg + 0.4941094279 * yg - 0.8676661490 * zg, y = -0.8734370902 * xg - 0.4448296300 * yg - 0.1980763734 * zg, z = -0.4838350155 * xg + 0.7469822445 * yg + 0.4559837762 * zg;
    if (n % 5 === 0) { G2.push(x * 346000, y * 346000, z * 346000); const q = 0.007 + 0.013 * toC; C2.push(q * 0.95, q * 0.92, q); continue; }
    P.push(x * 345000, y * 345000, z * 345000); const k = 0.1 + 0.16 * rnd() + 0.14 * toC; C.push(k * 0.95, k * 0.93, k);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(G2, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3));
  const haze = new THREE.Points(g2, new THREE.PointsMaterial({ size: 80, sizeAttenuation: false, map: glowTex, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  haze.frustumCulled = false; m.add(haze); m.userData.haze = haze;
  m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = -2; return m;
})();
function updateMilky(pl) {
  milky.matrix.copy(ASTRO.astro.eq2scene).setPosition(camera.position); milky.matrixWorldNeedsUpdate = true;
  const moonWash = moonDir.y > 0 ? moonInfo.lit * 0.75 : 0;
  const a = smooth(0.75, 0.97, G.night ?? 0) * (1 - (G.cloud || 0)) * (dark(pl) ? 0.95 : 0.22) * (1 - moonWash);
  milky.material.opacity = a; milky.userData.haze.material.opacity = a; milky.visible = a > 0.01;
}

// ---------- shooting stars, meteor showers, fireballs ----------
const SHOWERS = [   // peak day of year, RA h, Dec °, peak "mean seconds between meteors" in the game
  { n: 'Quadrantids', doy: 3, ra: 15.33, dec: 49, gap: 9 }, { n: 'Lyrids', doy: 112, ra: 18.07, dec: 34, gap: 18 },
  { n: 'Perseids', doy: 224, ra: 3.07, dec: 58, gap: 5 }, { n: 'Orionids', doy: 294, ra: 6.33, dec: 16, gap: 14 },
  { n: 'Leonids', doy: 321, ra: 10.2, dec: 22, gap: 15 }, { n: 'Geminids', doy: 348, ra: 7.47, dec: 33, gap: 4 },
];
const MAXM = 8, meteors = [];
const metGeo = new THREE.BufferGeometry(); metGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXM * 6), 3)); metGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAXM * 6), 3));
const metLines = new THREE.LineSegments(metGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
metLines.frustumCulled = false; metLines.renderOrder = -1;
const fireGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#b8ffcf', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); fireGlow.visible = false; fireGlow.renderOrder = -1;
let metT = 10;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _rad = new THREE.Vector3();
function activeShower() { const doy = G.doy ?? 200; for (const s of SHOWERS) { let dd = Math.abs(doy - s.doy); dd = Math.min(dd, 365 - dd); if (dd <= 2) return { ...s, k: 1 - dd * 0.35 }; } return null; }
function spawnMeteor(sh, fireball) {
  const m = { t: 0, life: fireball ? 2.4 : 0.35 + Math.random() * 0.8, len: (fireball ? 14 : 4 + Math.random() * 8) * D2R, speed: (fireball ? 9 : 22 + Math.random() * 20) * D2R, fire: fireball, start: new THREE.Vector3(), axis: new THREE.Vector3() };
  const el = (22 + Math.random() * 55) * D2R, az = Math.random() * 6.28; m.start.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
  if (sh) { vecRaDec(sh.ra * 15 * D2R, sh.dec * D2R, _rad); if (_rad.y < -0.05) return; m.axis.crossVectors(_rad, m.start).normalize(); const ang = 5 + Math.random() * 40; m.start.copy(_rad).applyAxisAngle(m.axis, ang * D2R); if (m.start.y < 0.25) return; m.sh = sh.n; }   // streaks fly away from the radiant
  else { _w.set(Math.random() - 0.5, -Math.random() * 0.6, Math.random() - 0.5); m.axis.crossVectors(m.start, _w).normalize(); }
  meteors.push(m);
  if (fireball) once('fireball', '☄️ Fireball!', 'A huge green-white meteor lit up the whole sky and broke apart! A rock the size of a grapefruit just burned up 80 km above you.');
  else if (sh) once('meteorshower', `🌠 The ${sh.n} meteor shower!`, `Shooting stars keep coming from one spot in the sky, the "radiant". Earth is ploughing through the dust trail of a comet tonight. Best after midnight, away from city lights.`);
  else once('shootingstar', '🌠 Shooting star!', 'Make a wish! That was a speck of space dust, smaller than a grain of sand, burning up 100 km above you at 60 km a second.', 6000);
}
function updateMeteors(dt, pl) {
  const night = (G.night ?? 0) > 0.8 && (G.cloud || 0) < 0.45 && !pl.inside;
  if (night) {
    const sh = activeShower(), mean = sh ? Math.max(sh.gap, sh.gap / sh.k) : 50;
    metT -= dt * (dark(pl) ? 1 : 0.45);
    if (metT <= 0 || window.__forceMeteor) { metT = -Math.log(Math.random()) * mean; const fire = Math.random() < 0.035 || window.__forceMeteor === 'fire'; window.__forceMeteor = false; if (meteors.length < MAXM) spawnMeteor(sh && Math.random() < 0.85 ? sh : null, fire); }
  }
  const pos = metGeo.attributes.position, col = metGeo.attributes.color; let n = 0; fireGlow.visible = false;
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i]; m.t += dt; if (m.t > m.life) { meteors.splice(i, 1); continue; }
    const travel = m.speed * m.t, a = Math.sin(Math.PI * m.t / m.life) * (m.fire ? 1.6 : 1);
    _v.copy(m.start).applyAxisAngle(m.axis, travel); _w.copy(m.start).applyAxisAngle(m.axis, Math.max(0, travel - m.len));
    const c = camera.position;
    pos.setXYZ(n * 2, c.x + _v.x * R, c.y + _v.y * R, c.z + _v.z * R); pos.setXYZ(n * 2 + 1, c.x + _w.x * R, c.y + _w.y * R, c.z + _w.z * R);
    const hc = m.fire ? [0.7 * a, 1.0 * a, 0.8 * a] : [a, a, 0.95 * a]; col.setXYZ(n * 2, ...hc); col.setXYZ(n * 2 + 1, 0, 0, 0); n++;
    if (m.fire) { fireGlow.visible = true; fireGlow.position.set(c.x + _v.x * R, c.y + _v.y * R, c.z + _v.z * R); fireGlow.scale.setScalar(9000 * a); fireGlow.material.opacity = Math.min(1, a); }
  }
  for (let k = n; k < MAXM; k++) { pos.setXYZ(k * 2, 0, 0, 0); pos.setXYZ(k * 2 + 1, 0, 0, 0); }
  pos.needsUpdate = col.needsUpdate = true; metGeo.setDrawRange(0, n * 2); metLines.visible = n > 0;
}

// ---------- a rare comet ----------
const COMET = { on: false, until: -1, ra: 0, dec: 0, lastDoy: -1, name: '' };
const comet = new THREE.Group(); comet.visible = false; comet.renderOrder = -1;
const cHead = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#dff6ff', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); comet.add(cHead);
const TAIL = 48, tailPts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 14, sizeAttenuation: false, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
tailPts.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * 3), 3)); tailPts.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TAIL * 3), 3)); tailPts.frustumCulled = false; comet.add(tailPts);
const NAMES = ['Comet Seawall (C/2026 V1)', 'Comet Nakamura–Chen', 'Comet Grouse-Grinder', 'Comet Kitsilano'];
function updateComet() {
  const doy = G.doy ?? 200;
  if (doy !== COMET.lastDoy) {
    COMET.lastDoy = doy;
    if (COMET.on && doy >= COMET.until) COMET.on = false;
    if (!COMET.on && (Math.random() < 1 / 90 || window.__forceComet)) {   // roughly once every 90 game days
      window.__forceComet = false; const lam = ASTRO.sunEcl(ASTRO.astro.d) + (Math.random() < 0.5 ? 1 : -1) * (28 + Math.random() * 20) * D2R, bet = (8 + Math.random() * 18) * D2R, [ra, dec] = ASTRO.eclToEq(lam, bet);
      Object.assign(COMET, { on: true, until: doy + 10, ra, dec, name: NAMES[Math.floor(Math.random() * NAMES.length)] });
    }
  }
  if (!COMET.on) { comet.visible = false; return; }
  vecRaDec(COMET.ra, COMET.dec, _v);
  const vis = smooth(0.35, 0.75, G.night ?? 0) * (1 - (G.cloud || 0)) * (_v.y > 0 ? 1 : 0);
  comet.visible = vis > 0.02; if (!comet.visible) return;
  const c = camera.position; cHead.position.set(c.x + _v.x * R, c.y + _v.y * R, c.z + _v.z * R); cHead.scale.setScalar(2600); cHead.material.opacity = vis;
  _w.crossVectors(sunDir, _v).normalize();   // the tail points straight away from the sun, along the great circle sun → comet
  const pos = tailPts.geometry.attributes.position, col = tailPts.geometry.attributes.color;
  for (let i = 0; i < TAIL; i++) {
    const f = i / (TAIL - 1), d = _rad.copy(_v).applyAxisAngle(_w, f * 13 * D2R), k = vis * (1 - f) * (1 - f) * 0.55;
    pos.setXYZ(i, c.x + d.x * R, c.y + d.y * R, c.z + d.z * R); col.setXYZ(i, k * 0.85, k * 0.95, k);
  }
  pos.needsUpdate = col.needsUpdate = true; tailPts.material.size = 16;
  if (vis > 0.4) once('comet', '☄️ ' + COMET.name, 'A comet! A dirty snowball from the edge of the solar system, its tail of gas and dust always points away from the sun. It’ll be in the sky for about 10 nights.', 9000);
}

// ---------- eclipses ----------
const silh = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#05060a'; c.beginPath(); c.arc(32, 32, 31, 0, 6.29); c.fill(); }, false), transparent: true, depthWrite: false, fog: false })); silh.visible = false; silh.renderOrder = 0;
const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (c, w, h) => { const g = c.createRadialGradient(64, 64, 14, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.3, 'rgba(220,235,255,0.45)'); g.addColorStop(1, 'rgba(200,220,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28; c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2; c.beginPath(); c.moveTo(64 + Math.cos(a) * 16, 64 + Math.sin(a) * 16); c.lineTo(64 + Math.cos(a) * (40 + Math.random() * 24), 64 + Math.sin(a) * (40 + Math.random() * 24)); c.stroke(); } }, false), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); corona.visible = false; corona.renderOrder = -1;
const EX = { lastPhaseDay: -1, extra: null };   // extra = 'new' | 'full' chosen for this lunation
const _eclN = new THREE.Vector3(), _topo = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _anti = new THREE.Vector3(), _mg = new THREE.Vector3();
function angle(a, b) { return Math.acos(clamp(a.dot(b), -1, 1)) / D2R; }
function updateEclipses() {
  const ph = moonInfo.phase ?? 0, dNew = Math.min(ph, 1 - ph), dFull = Math.abs(ph - 0.5), doy = G.doy ?? 200;
  // once per game day: roll for a rare extra eclipse at the coming new/full moon (about 1 lunation in 30)
  if (doy !== EX.lastPhaseDay) { EX.lastPhaseDay = doy; if (dNew > 0.1 && dFull > 0.1) EX.extra = Math.random() < 1 / 30 ? (Math.random() < 0.5 ? 'new' : 'full') : null; if (window.__forceEclipse) { EX.extra = window.__forceEclipse; window.__forceEclipse = null; } }
  const tgt = EX.extra === 'new' ? smooth(0.035, 0.012, dNew) : EX.extra === 'full' ? smooth(0.035, 0.012, dFull) : 0;
  ECLIPSE.nudge += (tgt - ECLIPSE.nudge) * 0.05;
  // solar: the moon seen from Vancouver (topocentric: ~1° parallax matters) against the sun
  _topo.copy(moonDir).multiplyScalar(60.3).sub(_up).normalize();
  const sep = angle(_topo, sunDir), rs = 0.267, rm = 0.274;
  const cov = sunDir.y > -0.02 ? clamp((rs + rm - sep) / (2 * rs), 0, 1) : 0;
  ECLIPSE.sun = cov;
  if (EX.extra === 'new' && dNew < 0.06) { eclVec(0, Math.PI / 2, _eclN); const perp = (_topo.x - sunDir.x) * _eclN.x + (_topo.y - sunDir.y) * _eclN.y + (_topo.z - sunDir.z) * _eclN.z; ECLIPSE.bOff = clamp(ECLIPSE.bOff - perp * 0.25, -0.04, 0.04); } else ECLIPSE.bOff *= 0.95;
  silh.visible = cov > 0; corona.visible = cov > 0.985 && (G.cloud || 0) < 0.8;
  if (silh.visible) { const c = camera.position; silh.position.set(c.x + _topo.x * 300000, c.y + _topo.y * 300000, c.z + _topo.z * 300000); silh.scale.setScalar(300000 * 2 * Math.tan(rm * D2R)); corona.position.copy(silh.position).addScaledVector(_topo, 2000); corona.scale.setScalar(silh.scale.x * 7); }
  if (cov > 0.2 && sunDir.y > 0) once('solareclipse', '🌑 Solar eclipse!', cov > 0.98 ? 'TOTALITY! The moon covers the whole sun: the sky goes dark, stars and planets appear and the sun’s silvery corona flares out. (Never look at the sun without eclipse glasses unless it’s 100% covered.)' : 'The moon is sliding in front of the sun! Daylight goes strange and dim, and the shadows of leaves turn into little crescents. (Don’t look straight at the sun!)', 10000);
  // lunar: how deep the moon sits in Earth's shadow (umbra 0.7°, penumbra 1.25° radius)
  eclVec(ASTRO.sunEcl(ASTRO.astro.d) + Math.PI, 0, _anti); eclVec(moonInfo.lam ?? 0, moonInfo.bet ?? 0, _mg);
  const ls = angle(_anti, _mg);
  ECLIPSE.moon = clamp((0.70 + 0.26 - ls) / 0.52, 0, 1); ECLIPSE.pen = clamp((1.25 + 0.26 - ls) / 0.55, 0, 1);
  if (ECLIPSE.moon > 0.6 && moonDir.y > 0 && (G.night ?? 0) > 0.5) once('bloodmoon', '🔴 Blood moon! (total lunar eclipse)', 'The moon is in Earth’s shadow and glows copper-red: that’s the light of every sunrise and sunset on Earth at once, bent through our atmosphere onto the moon.', 10000);
}

let built = false;
export function updateSkyEvents(dt, pl) {
  if (!built) { built = true; scene.add(planetPts, milky, metLines, fireGlow, comet, silh, corona); }
  updatePlanets(); updateMilky(pl); updateMeteors(dt, pl); updateComet(); updateEclipses();
  const bright = PLANETS.filter(p => p.dir.y > 0.1 && (p.k === 'venus' || p.k === 'jupiter')); if (bright.length && (G.night ?? 0) > 0.5 && (G.cloud || 0) < 0.3 && dark(pl)) once('planets', '🪐 Planet spotting', `That bright "star" that doesn’t twinkle is ${bright[0].name}. ${bright[0].k === 'venus' ? 'Venus is the brightest thing in the sky after the sun and moon.' : 'Jupiter: binoculars would show its four big moons in a row.'}`, 7000);
}
export const _sky = { PLANETS, SHOWERS, COMET, EX, meteors, activeShower, spawnMeteor };
