// The real starry sky (2026-12-06). Everything here is J2000 catalogue data turned into the scene by core.js ASTRO.astro.j2k
// (sidereal time + precession), so it matches the real sky over Vancouver for the game's date and time:
//  - 8,874 Hipparcos stars brighter than magnitude 6.5 (skydata.js, made by tools/fetch-sky.mjs), with real B−V colours
//  - what you can actually see: limiting magnitude from twilight (sun −4° … −18°), light pollution (downtown ≈ mag 4, the
//    mountains ≈ 6.5), moonlight, and extinction near the horizon (airmass), stars twinkle more down low
//  - the real Milky Way outline (5 brightness levels), naked-eye deep-sky objects (Andromeda Galaxy, Orion Nebula, Double
//    Cluster, Beehive, M13…; the Magellanic Clouds are in the list but never rise at 49° N, like in real life)
//  - optional constellation stick figures + names (Settings → "✨ Constellation lines & star names")
//  - stargazing: look up at night and hold still → the name of what's in the middle of the screen
//  - satellites: the ISS (bright, ~5 min across the sky, only while it's in sunlight after dusk / before dawn), a handful of
//    fainter satellites, and the surprise: a rare "Starlink train" of 24 dots in a row soon after dusk
// Satellites move in REAL seconds (stars move with game time): a pass looks as fast as a real one.
import * as THREE from 'three';
import { G, scene, camera, clamp, smooth, sunDir, moonDir, moonInfo, ECLIPSE, ASTRO, canvasTex } from './core.js';
import { STARS, NAMES, CONST, MW } from './skydata.js';

const D2R = Math.PI / 180, R = 340000;
const v3 = (raDeg, decDeg, r = R) => { const a = raDeg * D2R, d = decDeg * D2R; return [Math.cos(d) * Math.cos(a) * r, Math.cos(d) * Math.sin(a) * r, Math.sin(d) * r]; };
const sky = new THREE.Group(); sky.matrixAutoUpdate = false;   // J2000 → scene, centred on the camera
const glowTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, false);

// B−V colour index → RGB (Ballesteros 2012 temperature, then a blackbody-ish ramp), softened toward white like the eye sees them
function bvColor(bv) {
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), t = T / 100;
  let r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332), g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755), b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
  const c = [r, g, b].map(x => clamp(x, 0, 255) / 255), m = Math.max(...c); return c.map(x => 0.45 + 0.55 * x / m);
}
// one shader for stars + satellites: brightness from magnitude vs the limiting magnitude, extinction by airmass, twinkle
const STAR_U = { uLim: { value: 6.5 }, uExt: { value: 0.3 }, uA: { value: 0 }, uPx: { value: 1 }, uT: { value: 0 } };
const starMat = new THREE.ShaderMaterial({
  uniforms: STAR_U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aMag; attribute vec3 aCol; uniform float uLim, uExt, uPx, uT; varying vec3 vC; varying float vA;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vec3 dir = normalize(wp.xyz - cameraPosition); float s = max(dir.y, 0.0);
  float X = 1.0 / (s + 0.025 * exp(-11.0 * s));                       // airmass (1 overhead, ~38 at the horizon)
  float m = aMag + uExt * (X - 1.0);
  float tw = 1.0 + 0.35 * sin(uT * (11.0 + fract(aMag * 37.1) * 9.0) + position.x * 0.001) * clamp((X - 1.2) / 4.0, 0.0, 1.0);   // twinkling grows near the horizon
  vA = clamp((uLim - m) / 1.1 + 0.08, 0.0, 1.0) * clamp(0.5 + 0.26 * (6.5 - m), 0.5, 2.4) * tw * smoothstep(-0.015, 0.01, dir.y);
  vC = aCol; gl_PointSize = vA <= 0.0 ? 0.0 : uPx * clamp(1.6 + 0.85 * (4.2 - m), 1.6, 8.5);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`,
  fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uA; varying vec3 vC; varying float vA;
void main() {
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.12, d) * vA * uA; if (a < 0.004) discard; gl_FragColor = vec4(vC * a, 1.0); }`,
});
const NSTAR = STARS.length / 4, starInfo = [];
const stars = (() => {
  const P = new Float32Array(NSTAR * 3), M = new Float32Array(NSTAR), C = new Float32Array(NSTAR * 3);
  for (let i = 0; i < NSTAR; i++) {
    const ra = STARS[i * 4] / 100 + 180, dec = STARS[i * 4 + 1] / 100, mag = STARS[i * 4 + 2] / 100, bv = STARS[i * 4 + 3] / 100;
    P.set(v3(ra, dec), i * 3); M[i] = mag; C.set(bvColor(bv), i * 3);
    if (NAMES[i]) { const [name, con] = NAMES[i].split('|'); starInfo.push({ name, con, mag, bv, v: new THREE.Vector3(...v3(ra, dec, 1)) }); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aMag', new THREE.BufferAttribute(M, 1)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 3));
  const p = new THREE.Points(g, starMat); p.frustumCulled = false; p.renderOrder = -1; return p;
})();
sky.add(stars);
const CON = Object.fromEntries(CONST.map(c => [c[0], c[1]]));

// ---------- the Milky Way from its real outline ----------
const milky = (() => {
  const n = MW.length / 3, P = new Float32Array(n * 3), C = new Float32Array(n * 3), P2 = [], C2 = [];
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const ra = MW[i * 3] / 100 + 180, dec = MW[i * 3 + 1] / 100, lev = MW[i * 3 + 2], q = 0.0019 * (0.7 + 0.12 * lev);
    P.set(v3(ra, dec, 345000), i * 3); C.set([q * 0.92, q * 0.95, q], i * 3);
    for (let k = 0; k < lev; k++) { P2.push(...v3(ra + (rnd() - 0.5) * 2.4, dec + (rnd() - 0.5) * 2.4, 344000)); const b = 0.03 + 0.04 * rnd() + 0.015 * lev; C2.push(b * 0.95, b * 0.94, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const haze = new THREE.Points(g, new THREE.PointsMaterial({ size: 110, sizeAttenuation: false, map: glowTex, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3));
  const dots = new THREE.Points(g2, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  haze.frustumCulled = dots.frustumCulled = false; haze.renderOrder = dots.renderOrder = -2; const grp = new THREE.Group(); grp.add(haze, dots); return grp;
})();
sky.add(milky);

// ---------- deep-sky objects you can see by eye (J2000 RA°, Dec°, magnitude, size°, PA°, name, note) ----------
const DSO = [
  [10.68, 41.27, 3.4, 3.2, 35, 'Andromeda Galaxy (M31)', '2.5 million light-years away: the farthest thing you can see with your own eyes.'],
  [83.82, -5.39, 4.0, 1.0, 0, 'Orion Nebula (M42)', 'A cloud of glowing gas 1,344 light-years away where new stars are being born, in Orion’s sword.'],
  [56.75, 24.12, 1.6, 1.8, 0, 'Pleiades (M45, Seven Sisters)', 'A young star cluster 444 light-years away. Most people see six stars; dark skies show more.'],
  [130.1, 19.67, 3.1, 1.4, 0, 'Beehive Cluster (M44)', 'A swarm of about 1,000 stars in Cancer, a fuzzy patch to the eye, lovely in binoculars.'],
  [34.75, 57.13, 3.7, 1.0, 70, 'Double Cluster (NGC 869/884)', 'Two star clusters side by side in Perseus, about 7,500 light-years away.'],
  [250.42, 36.46, 5.8, 0.35, 0, 'Hercules Cluster (M13)', 'A ball of ~300,000 ancient stars. In 1974 Arecibo beamed a radio message toward it.'],
  [23.46, 30.66, 5.7, 1.0, 23, 'Triangulum Galaxy (M33)', 'Another spiral galaxy, 2.7 million light-years away: a tough naked-eye test on a very dark night.'],
  [270.9, -24.38, 5.0, 1.2, 0, 'Lagoon Nebula (M8)', 'A glowing star-forming cloud low in the south in summer, in Sagittarius.'],
  [268.47, -34.79, 3.3, 1.3, 0, 'Ptolemy Cluster (M7)', 'Ptolemy described it in 130 AD. It barely clears the southern horizon from Vancouver.'],
  [80.89, -69.76, 0.9, 9, 0, 'Large Magellanic Cloud', 'A neighbour galaxy. It never rises at Vancouver’s latitude: you’d need to go south of the equator.'],
  [13.19, -72.83, 2.7, 5, 0, 'Small Magellanic Cloud', 'Never visible from Vancouver.'],
];
const dsoTex = canvasTex(64, 32, (c, w, h) => { const g = c.createRadialGradient(32, 16, 0, 32, 16, 16); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.save(); c.scale(2, 1); c.translate(-16, 0); c.fillStyle = g; c.fillRect(0, 0, 64, 32); c.restore(); }, false);
const dsos = DSO.map(([ra, dec, mag, size, pa, name, note]) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: pa ? dsoTex : glowTex, color: 0xdfe6ff, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  s.position.set(...v3(ra, dec, 339000)); const k = 2 * 339000 * Math.tan(size * D2R / 2); s.scale.set(k * (pa ? 1 : 1), k * (pa ? 0.36 : 1), 1); s.renderOrder = -1;
  sky.add(s); return { s, mag, pa, name, note, v: new THREE.Vector3(...v3(ra, dec, 1)) };
});

// ---------- constellation figures + labels ----------
const lines = (() => {
  const P = []; for (const c of CONST) { const s = c[4]; for (let i = 0; i < s.length; i += 2) P.push(...v3(s[i] / 100, s[i + 1] / 100, 338000)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x6f95d6, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); l.frustumCulled = false; l.renderOrder = -1; l.visible = false; return l;
})();
sky.add(lines);
let labels = null;
function label(text, col, h, centerX = 0.5) {
  const t = canvasTex(256, 48, (c, w, hh) => { c.font = '600 26px system-ui, sans-serif'; c.textAlign = centerX < 0.5 ? 'left' : 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 6; c.fillStyle = col; c.fillText(text, centerX < 0.5 ? 4 : 128, 24); }, false);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, fog: false, sizeAttenuation: false })); s.scale.set(h * 256 / 48, h, 1); s.center.set(centerX, 0.5); s.renderOrder = 0; return s;
}
function buildLabels() {
  labels = new THREE.Group();
  for (const c of CONST) { const s = label(c[1].toUpperCase(), 'rgba(150,180,235,0.9)', 0.032); s.position.set(...v3(c[2] / 100, c[3] / 100, 337000)); labels.add(s); }
  for (const st of starInfo.filter(x => x.mag < 1.9)) { const s = label(st.name, 'rgba(255,240,210,0.95)', 0.03, -0.03); s.position.copy(st.v).multiplyScalar(336000); labels.add(s); }
  sky.add(labels);
}

// ---------- satellites ----------
const NSAT = 40, satPos = new Float32Array(NSAT * 3), satMag = new Float32Array(NSAT).fill(99), satCol = new Float32Array(NSAT * 3).fill(1);
const satPts = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(satPos, 3)); g.setAttribute('aMag', new THREE.BufferAttribute(satMag, 1)); g.setAttribute('aCol', new THREE.BufferAttribute(satCol, 3)); const p = new THREE.Points(g, starMat); p.frustumCulled = false; p.renderOrder = -1; return p; })();
// circular orbits: inclination, altitude km, RAAN, argument of latitude, base magnitude (at 1,000 km range, sunlit)
const SATS = [{ id: 'iss', name: 'International Space Station', inc: 51.64, alt: 420, raan: Math.random() * 360, u: Math.random() * 360, mag: -1.3 }];
for (let i = 0; i < 12; i++) SATS.push({ id: 'sat', name: 'a satellite', inc: [53, 70, 82, 86, 97.6, 98.2][i % 6] + Math.random(), alt: 500 + Math.random() * 600, raan: Math.random() * 360, u: Math.random() * 360, mag: 3.4 + Math.random() * 1.6 });
const TRAIN = { on: false, night: -1, n: 24 };
const RE = 6378;
const _o = new THREE.Vector3(), _s = new THREE.Vector3(), _sunEq = new THREE.Vector3(), _inv = new THREE.Matrix4();
function satECI(o, out) {
  const r = RE + o.alt, i = o.inc * D2R, W = o.raan * D2R, u = o.u * D2R;
  return out.set(Math.cos(W) * Math.cos(u) - Math.sin(W) * Math.sin(u) * Math.cos(i), Math.sin(W) * Math.cos(u) + Math.cos(W) * Math.sin(u) * Math.cos(i), Math.sin(u) * Math.sin(i)).multiplyScalar(r);
}
const seen = {};
function updateSats(rdt, pl, lim) {
  const A = ASTRO.astro, lat = ASTRO.AST.LAT, st = A.lst;
  _o.set(Math.cos(lat) * Math.cos(st), Math.cos(lat) * Math.sin(st), Math.sin(lat)).multiplyScalar(RE);   // you, in Earth-centred equatorial coordinates
  _inv.copy(A.eq2scene).invert(); _sunEq.copy(sunDir).applyMatrix4(_inv).normalize();
  const all = TRAIN.on ? SATS.concat(TRAIN.cars) : SATS; let k = 0, iss = null;
  for (const o of all) {
    o.u = (o.u + rdt * 360 / (5064 * Math.pow((RE + o.alt) / RE, 1.5))) % 360; o.raan -= rdt * 9.96 * Math.pow(RE / (RE + o.alt), 3.5) * Math.cos(o.inc * D2R) / 86400;
    if (k >= NSAT) break;
    satECI(o, _s); const p = _s.clone(); const rel = _s.sub(_o), d = rel.length(); rel.divideScalar(d); rel.applyMatrix4(A.eq2scene);
    const along = p.dot(_sunEq), lit = along > 0 || p.clone().addScaledVector(_sunEq, -along).length() > RE;   // in Earth's shadow?
    let m = 99; if (lit && rel.y > 0.02) m = o.mag + 5 * Math.log10(d / 1000) - (o.flare || 0);
    if (o.id === 'iss' && m < 2 && rel.y > 0.17) iss = o;
    satPos.set([camera.position.x + rel.x * 330000, camera.position.y + rel.y * 330000, camera.position.z + rel.z * 330000], k * 3); satMag[k] = m; k++;
  }
  for (; k < NSAT; k++) satMag[k] = 99;
  satPts.geometry.attributes.position.needsUpdate = satPts.geometry.attributes.aMag.needsUpdate = true;
  if (iss && lim > 1 && (G.cloud || 0) < 0.5 && !seen.iss) { seen.iss = 1; hooks.toast?.('🛰️ The International Space Station', 'That steady bright dot gliding across the sky is the ISS, 420 km up, doing 28,000 km/h with 7 people aboard. It shines because it is still in sunlight while you are in the dark.', 9000); hooks.discover?.('iss'); }
  if (TRAIN.on && lim > 2 && (G.cloud || 0) < 0.5 && TRAIN.cars.some((c, i) => satMag[SATS.length + i] < 5) && !seen.train) { seen.train = 1; hooks.toast?.('🛰️ A "train" of lights!', 'A line of dots marching across the sky in single file: a batch of freshly launched internet satellites, still close together on their way up to their final orbit. People often report them as UFOs!', 10000); hooks.discover?.('starlinktrain'); }
}
// rare surprise: once per night ~6% chance soon after dusk, a fresh satellite batch passes over (window.__forceStarlink = true to test)
// find an orbit position (RAAN, u) that is rising ~12° above the horizon now and climbs high (for the surprises / tests)
function altOf(o) { const A = ASTRO.astro, lat = ASTRO.AST.LAT, st = A.lst; _o.set(Math.cos(lat) * Math.cos(st), Math.cos(lat) * Math.sin(st), Math.sin(lat)).multiplyScalar(RE); satECI(o, _s); return _s.sub(_o).normalize().applyMatrix4(A.eq2scene).y; }
function risingPass(o) {
  let best = null, bs = -9;
  for (let W = 0; W < 360; W += 6) for (let u = 0; u < 360; u += 2) { const t = { ...o, raan: W, u }, y = altOf(t); if (y < 0.17 || y > 0.26) continue; const peak = Math.max(altOf({ ...t, u: u + 10 }), altOf({ ...t, u: u + 15 })); if (peak > y && peak > bs) { bs = peak; best = { raan: W, u }; } }
  return best || { raan: o.raan, u: o.u };
}
function rollTrain() {
  if (window.__forceISS) { window.__forceISS = false; Object.assign(SATS[0], risingPass(SATS[0])); seen.iss = 0; }
  const night = (G.doy ?? 0) * 2 + ((G.hour ?? 12) > 12 ? 1 : 0);
  if (window.__forceStarlink || (night !== TRAIN.night && sunDir.y < -0.1 && Math.random() < 0.06)) {
    TRAIN.night = night; const st = ASTRO.astro.lst / D2R, fresh = !!window.__forceStarlink; window.__forceStarlink = false;
    const rp = risingPass({ inc: 53, alt: 330 }), raan = rp.raan, u0 = rp.u;   // a pass that is just rising, high across the sky
    TRAIN.cars = Array.from({ length: TRAIN.n }, (_, i) => ({ id: 'train', inc: 53, alt: 330, raan, u: u0 - i * 0.55, mag: 1.6 + Math.random() * 0.8 })); TRAIN.on = true; TRAIN.t = 600; seen.train = 0;
  } else if (night !== TRAIN.night && sunDir.y < -0.1) TRAIN.night = night;
}

// ---------- stargazing name tag ----------
let tag = null, still = 0, lastFwd = new THREE.Vector3(), tagT = 0;
const _f = new THREE.Vector3(), _c = new THREE.Vector3();
function updateTag(dt, lim, want) {
  if (!tag) { tag = document.createElement('div'); tag.id = 'stargaze'; tag.style.cssText = 'position:fixed;left:50%;top:56%;transform:translateX(-50%);color:#e8eeff;font:600 14px system-ui,sans-serif;text-align:center;text-shadow:0 1px 4px #000;pointer-events:none;opacity:0;transition:opacity .4s;max-width:420px'; document.body.appendChild(tag); }
  camera.getWorldDirection(_f); still = _f.distanceTo(lastFwd) < 0.004 * Math.max(1, dt * 60) ? still + dt : 0; lastFwd.copy(_f);
  const look = _f.y > 0.3 && lim > 1.5 && (G.cloud || 0) < 0.6 && (want || still > 1.2);
  tagT -= dt; if (tagT > 0 && look) return; tagT = 0.25;
  let best = null, bd = (want ? 4 : 2.5) * D2R;
  const test = (vScene, item) => { const a = Math.acos(clamp(vScene.dot(_f), -1, 1)); if (a < bd && vScene.y > 0) { bd = a; best = item; } };
  if (look) {
    for (const s of starInfo) if (s.mag < lim) test(_c.copy(s.v).applyMatrix4(ASTRO.astro.j2k).normalize(), { t: s.name, sub: `star in ${CON[s.con] || s.con} · magnitude ${s.mag.toFixed(1)}` });
    for (const d of dsos) if (d.mag < lim + 0.5) test(_c.copy(d.v).applyMatrix4(ASTRO.astro.j2k).normalize(), { t: d.name, sub: d.note });
    for (const p of (hooks.planets?.() || [])) if (p.vis > 0.2) test(p.dir, { t: p.name, sub: `planet · magnitude ${p.m.toFixed(1)} · ${(p.r * 149.6).toFixed(0)} million km away` });
    if (moonDir.y > 0) test(moonDir, { t: 'The Moon', sub: `${Math.round(moonInfo.lit * 100)}% lit · ${Math.round(moonInfo.dist || 384400).toLocaleString()} km away · libration ${(moonInfo.lib?.l ?? 0).toFixed(1)}°, ${(moonInfo.lib?.b ?? 0).toFixed(1)}°` });
  }
  if (best) { tag.innerHTML = `${best.t}<br><span style="font-weight:400;font-size:12px;opacity:.85">${best.sub}</span>`; tag.style.opacity = 1; } else tag.style.opacity = 0;
}

// ---------- per frame ----------
export const hooks = {};   // { toast, discover, planets } set by skyevents.js
export const SKY = { lim: 6.5 };
let built = false;
export function updateStarSky(dt, dark, pl) {
  if (!built) { built = true; scene.add(sky, satPts); }
  const rdt = Math.min(0.1, Math.max(0, (performance.now() - (SKY.lastT ?? performance.now())) / 1000)); SKY.lastT = performance.now();
  sky.matrix.copy(ASTRO.astro.j2k).setPosition(camera.position); sky.matrixWorldNeedsUpdate = true;
  // what the eye can see: twilight, light pollution, moonlight
  const sunAlt = Math.asin(clamp(sunDir.y, -1, 1)) / D2R, alt = pl?.y ?? 0;
  const twi = sunAlt > -3 ? -2 + (-3 - sunAlt) * 0.5 : sunAlt > -18 ? -1.5 + (-3 - sunAlt) * (8 / 15) : 6.5;
  const sitePol = dark ? (alt > 700 ? 6.5 : 6.0) : 4.2;
  const moonW = moonDir.y > 0 ? 1.4 * (moonInfo.lit ** 2) * smooth(0, 0.35, moonDir.y) : 0;
  let lim = Math.min(twi, sitePol - moonW);
  if (ECLIPSE.sun > 0.97) lim = Math.max(lim, 2.5);   // totality: bright stars and planets come out
  lim -= 4 * (G.cloud || 0) ** 2;
  SKY.lim = lim; SKY.dark = dark;
  STAR_U.uLim.value = lim; STAR_U.uExt.value = dark ? 0.28 : 0.42; STAR_U.uT.value += dt; STAR_U.uPx.value = Math.min(2, window.devicePixelRatio || 1);
  STAR_U.uA.value = (lim > -1.6 ? 1 : 0) * (1 - 0.92 * (G.cloud || 0)); stars.visible = satPts.visible = STAR_U.uA.value > 0.01;
  // Milky Way: needs a properly dark sky
  const mwA = clamp((lim - 4.3) / 1.8, 0, 1) * (1 - (G.cloud || 0)) * (dark ? 1 : 0.35);
  for (const m of milky.children) m.material.opacity = mwA; milky.visible = mwA > 0.01;
  for (const d of dsos) { d.s.material.opacity = clamp((lim - d.mag) / 2.2, 0, 1) * 0.26 * (1 - (G.cloud || 0)); d.s.visible = d.s.material.opacity > 0.005; }
  // Andromeda's long axis: turn the sprite to the galaxy's position angle (north on screen + PA)
  // constellation figures
  const want = !!G.settings?.constellations, cA = want ? clamp((lim - 0.5) / 2, 0, 1) * (1 - (G.cloud || 0)) : 0;
  lines.visible = cA > 0.01; lines.material.opacity = 0.38 * cA;
  if (want && !labels) buildLabels();
  if (labels) { labels.visible = cA > 0.01; for (const s of labels.children) s.material.opacity = 0.85 * cA; }
  for (const d of dsos) if (d.pa && d.s.visible) {
    const n = _c.set(0, 0, 1).applyMatrix4(ASTRO.astro.j2k), dir = _f.copy(d.v).applyMatrix4(ASTRO.astro.j2k).normalize(); n.addScaledVector(dir, -n.dot(dir));
    const cr = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), cu = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    d.s.material.rotation = Math.atan2(n.dot(cu), n.dot(cr)) + d.pa * D2R - Math.PI / 2 + Math.PI / 2;   // texture long axis = x; PA from north toward east
  }
  rollTrain(); if (TRAIN.on && (TRAIN.t -= rdt) < 0) TRAIN.on = false;
  updateSats(rdt, pl, lim);
  updateTag(dt, lim, want);
}
export const _stars = { STAR_U, starInfo, dsos, SATS, TRAIN, lines, SKY, bvColor };
