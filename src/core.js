// Core: renderer, scene, sky + sun + time of day, input, shared helpers.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import * as AST from './astro.js';

export const G = {
  t: 0, dt: 0, hour: 15.5, night: 0, paused: true,
  keys: {}, pressed: new Set(), mouse: { dx: 0, dy: 0, click: false, locked: false, wheel: 0 },
  camYaw: 0, camPitch: 0.25, camDist: 5,
};

// ---------- math helpers ----------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrapAngle = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const rand = mulberry32(604);
export const R = (a, b) => a + (b - a) * Math.random();
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export function hash2(i, j) { let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
export function vnoise(x, y) { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j; const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
export function inPoly(x, z, p) { let ins = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) ins = !ins; } return ins; }

// Same projection as tools/geo.mjs
export const LAT0 = 49.283, LON0 = -123.12;
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KZ = 110574;
export const toXZ = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];

// ---------- renderer / scene ----------
export const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.6;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// ---------- anti-flicker for decals ----------
// The log depth buffer (needed to see from your feet to Mt Baker) makes WebGL IGNORE polygonOffset, so every decal that
// relied on it (car shadow blobs, court lines, ski runs, posters, murals, graffiti…) z-fought with the surface under it
// and flashed. depthBias() pulls a material's depth a tiny RELATIVE amount toward the camera inside the log-depth shader
// (works at any distance). biasDecals() finds every material that asked for polygonOffset and converts it.
export function depthBias(mat, k = 0.0004) {
  if (!mat || mat.userData.depthBias) return; mat.userData.depthBias = k;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
#if defined( USE_LOGDEPTHBUF ) && defined( USE_LOGDEPTHBUF_EXT )
  vFragDepth *= ${(1 - k).toFixed(6)};
#endif`);
  };
  mat.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|db' + k; };
  mat.needsUpdate = true;
}
const _seenMats = new WeakSet();
export function biasDecals(root) {
  root.traverse(o => { const ms = o.material; if (!ms) return; for (const m of Array.isArray(ms) ? ms : [ms]) {
    if (!m || _seenMats.has(m)) continue; _seenMats.add(m);
    if (m.polygonOffset && !m.userData.depthBias) depthBias(m, 0.00025 * Math.max(1, Math.abs(m.polygonOffsetFactor || 1)));
  } });
}

export const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb5c7d3, 0.0000062);
export const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.2, 420000);   // far enough to see Mt Baker, the Olympics and Vancouver Island
// colour grade: Dav's reference photos are VIVID (deep blue sky, rich greens, fiery sunsets), so the colour stays rich. What
// made it look cartoony was flat lighting, not colour: the realism comes from strong sun + real shadows (warm light, cool
// blue shade; see updateSky), a camera-like contrast curve, and a soft lens vignette darkening the corners
renderer.domElement.style.filter = 'saturate(1.15) contrast(1.09)';
{ const v = document.createElement('div'); v.id = 'vignette'; v.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.26) 100%)';
  renderer.domElement.after(v); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- sky, sun, moon ----------
const sky = new Sky(); sky.scale.setScalar(80000); scene.add(sky);
// three's Sky brightens its colour with its own gamma curve (pow 1/2.4) and the renderer then applies sRGB again: the
// double brightening drained the blue (a pale, whitish sky). Undo it with uSkyPow and set brightness with uSkyGain,
// so clear days are deep blue overhead and paler at the horizon, like the reference photos (VANCOUVER_LOOK.md §1)
// At golden hour / blue hour (uGold) the sky is tinted like the photos: orange toward the sun, pink along the horizon,
// purple-blue higher up (the raw model goes olive-teal at low sun)
export const SKY_LOOK = { pow: { value: 1.9 }, gain: { value: 1 }, gold: { value: 0 }, dusk: { value: 0 }, night: { value: 0 }, vivid: { value: 1 }, morn: { value: 0 } };   // pow = colour saturation of the sky; vivid = today's sunset strength (sunsetRoll); morn = 1 before noon
sky.material.uniforms.uSkyPow = SKY_LOOK.pow; sky.material.uniforms.uSkyGain = SKY_LOOK.gain; sky.material.uniforms.uGold = SKY_LOOK.gold; sky.material.uniforms.uDusk = SKY_LOOK.dusk; sky.material.uniforms.uNightSky = SKY_LOOK.night; sky.material.uniforms.uVivid = SKY_LOOK.vivid; sky.material.uniforms.uMorn = SKY_LOOK.morn;
// Each game day rolls how spectacular its sunrise/sunset is (VIBES folder: most evenings glow, some are on fire).
// ~8% of days are "epic" (SUNSET.epic): extra-hot magenta + orange; skyevents.js shows the toast + secret.
export const SUNSET = { day: -1, vivid: 1, epic: false };
function sunsetRoll() {
  const d = (G.year || 2026) * 400 + (G.doy || 0); if (d === SUNSET.day) return; SUNSET.day = d;
  const r = Math.abs(Math.sin(d * 12.9898) * 43758.5453) % 1;   // same answer all day, different every day
  SUNSET.epic = window.__forceEpicSky ? true : r < 0.08; SUNSET.vivid = SUNSET.epic ? 1.75 : 0.8 + 0.5 * (r / 0.92 % 1);
}
sky.material.fragmentShader = 'uniform float uSkyPow; uniform float uSkyGain; uniform float uGold; uniform float uDusk; uniform float uNightSky; uniform float uVivid; uniform float uMorn;\n' + sky.material.fragmentShader.replace(/gl_FragColor = vec4\( retColor, 1\.0 \);/, `float skyLum = dot( retColor, vec3( 0.2126, 0.7152, 0.0722 ) );
      vec3 col = max( vec3( 0.0 ), vec3( skyLum ) + ( retColor - vec3( skyLum ) ) * uSkyPow ) * uSkyGain;   // more colour, same brightness (uSkyPow = saturation)
      { float hgt = clamp( direction.y, 0.0, 1.0 ), horizon = 1.0 - smoothstep( 0.0, 0.42, hgt );
        vec2 dh = normalize( direction.xz + 1e-5 ), sh = normalize( vSunDirection.xz + 1e-5 ); float al = max( 0.0, dot( dh, sh ) );
        // golden hour: the raw model goes dark and olive away from a low sun; real sunset skies keep glowing:
        // a pink band low down (orange toward the sun), purple-blue higher up
        // VIBES photos: evenings = hot orange-gold at the sun, coral-pink along the horizon, a MAGENTA band higher up,
        // violet-blue overhead; mornings = softer peach and lavender (uMorn). uVivid = how fiery today's sunset is.
        vec3 warm = mix( mix( vec3( 1.0, 0.36, 0.5 ), vec3( 0.95, 0.55, 0.55 ), uMorn ), mix( vec3( 1.2, 0.5, 0.14 ), vec3( 1.1, 0.62, 0.32 ), uMorn ), al * al );
        vec3 high = mix( vec3( 0.26, 0.22, 0.62 ), vec3( 0.36, 0.34, 0.66 ), uMorn );
        float band = smoothstep( 0.04, 0.16, hgt ) * ( 1.0 - smoothstep( 0.2, 0.5, hgt ) );   // the magenta streak above the glow
        col *= 1.0 - uGold * ( 0.18 + 0.12 * uVivid ) * ( 1.0 - horizon * 0.7 );   // less milky white glare: the photos' evening skies are rich, not pale
        col += mix( high, warm, horizon ) * uGold * 0.5 * uVivid;
        col += mix( vec3( 0.8, 0.1, 0.42 ), vec3( 0.6, 0.32, 0.5 ), uMorn ) * band * uGold * 0.5 * uVivid * ( 0.45 + 0.55 * al );
        col = mix( col, col * vec3( 1.06, 0.92, 1.0 ), uGold * 0.5 );
        // blue hour (sun just below the horizon): deep saturated blue with a last pink band low down
        float dl = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) ); col = mix( col, vec3( dl ) * vec3( 0.5, 0.74, 1.65 ), uDusk * 0.7 * ( 1.0 - horizon * horizon * 0.6 ) );   // the raw model turns violet at dusk: steer it to deep blue
        col = mix( col, vec3( dl ) * vec3( 0.42, 0.6, 1.5 ), uNightSky * 0.85 );   // and brownish at night: dark navy instead
        col += mix( vec3( 0.03, 0.08, 0.38 ), vec3( 0.55, 0.16, 0.4 ), horizon * horizon * 0.85 ) * uDusk * 0.35 * ( 0.6 + 0.4 * uVivid ); }   // cobalt blue hour over a magenta-pink last band (VIBES 24, 28, 38)
      gl_FragColor = vec4( col, 1.0 );`);
const envSky = new Sky(); envSky.scale.setScalar(1000);
const envScene = new THREE.Scene(); envScene.add(envSky);
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x34444c, side: THREE.BackSide })));
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;
export const sunDir = new THREE.Vector3();
export const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x6b7560, 1.0); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff0d8, 3);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 2000 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.5;
scene.add(sun, sun.target);

// ---------- real astronomy for Vancouver (49.28 N, 123.12 W) ----------
// The game date is G.doy (day of year, 2026; set by the season) and G.hour (local clock time, with daylight saving).
// (2026-12-06: maths moved to astro.js and checked against JPL Horizons, see tools/skycheck.mjs: real year + Vancouver DST rules,
//  precession, a better moon with parallax (topocentric) and real size, light time for planets, refraction near the horizon)
const D2R = AST.D2R, LAT = AST.LAT;
const astro = { lst: 0, d: 0, eq2scene: new THREE.Matrix4(), j2k: new THREE.Matrix4(), pd: -1e9 };   // j2k: J2000 catalogue coordinates → scene (precession included)
const _prec = new THREE.Matrix4();
function astroUpdate() {
  const y = G.year ?? new Date().getFullYear();
  astro.d = AST.dayNumber(y, G.doy ?? 200, G.hour); astro.lst = AST.lst(astro.d);
  // equatorial of date (x: RA 0h, z: celestial north pole) -> scene (x: east, y: up, z: south)
  const cL = Math.cos(astro.lst), sL = Math.sin(astro.lst), cP = Math.cos(LAT), sP = Math.sin(LAT);
  astro.eq2scene.set(-sL, cL, 0, 0, cP * cL, cP * sL, sP, 0, sP * cL, sP * sL, -cP, 0, 0, 0, 0, 1);
  if (Math.abs(astro.d - astro.pd) > 1) { astro.pd = astro.d; const P = AST.precession(astro.d); _prec.set(P[0], P[1], P[2], 0, P[3], P[4], P[5], 0, P[6], P[7], P[8], 0, 0, 0, 0, 1); }
  astro.j2k.multiplyMatrices(astro.eq2scene, _prec);
}
function eqVec(ra, dec, out) { return out.set(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)).applyMatrix4(astro.eq2scene).normalize(); }
const eclToEq = (lam, bet) => AST.eclToEq(lam, bet, AST.obliquity(astro.d));
const sunEcl = AST.sunEcl;
function moonEcl(d) { const m = AST.moon(d); return [m.lam, m.bet]; }
function refractVec(v) { const h = Math.asin(clamp(v.y, -1, 1)); if (h < -0.04) return v; const h2 = AST.refract(h), k = Math.cos(h2) / Math.max(1e-6, Math.cos(h)); v.x *= k; v.z *= k; v.y = Math.sin(h2); return v.normalize(); }
export const moonDir = new THREE.Vector3(); export const moonInfo = { phase: 0, lit: 0, waxing: true, semi: 0.259, chi: 0 };   // moonDir is TOPOCENTRIC (as seen from Vancouver); semi = apparent radius in degrees
// eclipses + the night-sky module (skyevents.js): `nudge` 0..1 pulls the moon onto the ecliptic (a rare extra eclipse at a new/full moon),
// `sun` 0..1 = how much of the sun the moon covers (darkens the day), `moon` 0..1 = how deep the moon is in Earth's shadow (red)
export const ECLIPSE = { nudge: 0, bOff: 0, sun: 0, moon: 0, pen: 0 };   // bOff: extra solar eclipses aim the moon so it lines up as seen from Vancouver (parallax)
export const ASTRO = { astro, eqVec, eclToEq, sunEcl, moonEcl, D2R, AST, refractVec, get moon() { return moon; }, get stars() { return starGroups; } };
// sunrise / sunset / noon height for the current date (the World tab and seasons use these)
let riseDoy = -1;
function computeDayTimes() {
  riseDoy = G.doy ?? 200; const save = G.hour, v = new THREE.Vector3(); let rise = null, set = null, peak = -90;
  for (let h = 0; h < 24; h += 0.05) { G.hour = h; astroUpdate(); const [ra, dec] = eclToEq(sunEcl(astro.d), 0); eqVec(ra, dec, v); const el = Math.asin(v.y) / D2R; if (el > peak) peak = el; if (el > -0.83 && rise === null) rise = h; if (rise !== null && el < -0.83 && set === null && h > rise) set = h; }
  G.hour = save; G.sunRise = rise ?? 6; G.dayLen = (set ?? 18) - G.sunRise; G.sunPeak = peak;
}
// the stars, constellations, deep-sky objects and satellites live in starsky.js (a real 8,900-star catalogue)
const starGroups = [];
// the moon: a disc whose lit part matches the real phase
const moonCanvas = document.createElement('canvas'); moonCanvas.width = moonCanvas.height = 128;
const moonTex = new THREE.CanvasTexture(moonCanvas); moonTex.colorSpace = THREE.SRGBColorSpace;
const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false })); moon.scale.setScalar(10500); moon.renderOrder = -1; scene.add(moon);
let drawnPhase = -1, drawnChi = 9, drawnLib = 0;
// Drawn with lunar north up and the sky's east on the LEFT (as you see it facing south); updateSky turns the sprite so north
// points to the real celestial north. The lit part faces the real sun (bright-limb angle chi); maria shift with libration.
const MARIA = [[-0.50, -0.05, 0.36, 0.33], [-0.18, -0.33, 0.24, 0.3], [0.17, -0.33, 0.17, 0.28], [0.3, -0.1, 0.2, 0.3], [0.62, -0.25, 0.13, 0.3],
  [0.5, 0.17, 0.15, 0.27], [0.27, 0.28, 0.11, 0.22], [-0.2, 0.38, 0.16, 0.26], [-0.43, 0.34, 0.13, 0.22], [0.05, 0.05, 0.08, 0.2], [-0.02, -0.66, 0.24, 0.16]];   // [x, y, r, darkness]: Procellarum, Imbrium, Serenitatis, Tranquillitatis, Crisium, Fecunditatis, Nectaris, Nubium, Humorum, Vaporum/Sinus Medii, Frigoris
function drawMoon(lit, chi, lib = { l: 0, b: 0 }) {
  const c = moonCanvas.getContext('2d'), R = 60, cx = 64, cy = 64; c.clearRect(0, 0, 128, 128);
  c.fillStyle = 'rgba(40,46,60,0.35)'; c.beginPath(); c.arc(cx, cy, R, 0, 6.29); c.fill();   // the dark side, faintly (earthshine)
  c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 6.29); c.clip();
  // lit region in a frame whose +x points at the sun: half-disc + terminator ellipse
  c.save(); c.translate(cx, cy); c.rotate(Math.atan2(-Math.cos(chi), -Math.sin(chi)));
  const k = 1 - 2 * lit; c.beginPath(); c.arc(0, 0, R, -Math.PI / 2, Math.PI / 2, false); c.ellipse(0, 0, Math.abs(k) * R + 0.01, R, 0, Math.PI / 2, -Math.PI / 2, k > 0); c.restore(); c.clip();
  c.fillStyle = '#f2efe6'; c.fillRect(0, 0, 128, 128);
  // libration: the face rotates a few degrees (l > 0 shows more of the eastern limb = features move west, to the right)
  const ox = Math.sin(lib.l * D2R) * R, oy = Math.sin(lib.b * D2R) * R;
  for (const [x, y, r, a] of MARIA) { c.fillStyle = `rgba(120,118,112,${a})`; c.beginPath(); c.ellipse(cx + (x * R + ox), cy + (y * R + oy), r * R, r * R * 0.85, 0.3, 0, 6.29); c.fill(); }
  c.fillStyle = 'rgba(255,255,250,0.55)'; c.beginPath(); c.arc(cx - 0.12 * R + ox, cy + 0.72 * R + oy, 2.2, 0, 6.29); c.fill();   // Tycho
  c.strokeStyle = 'rgba(255,255,250,0.12)'; c.lineWidth = 1.2; for (let i = 0; i < 9; i++) { const q = i * 0.7; c.beginPath(); c.moveTo(cx - 0.12 * R + ox, cy + 0.72 * R + oy); c.lineTo(cx - 0.12 * R + ox + Math.cos(q) * 40, cy + 0.72 * R + oy + Math.sin(q) * 40); c.stroke(); }
  c.restore(); moonTex.needsUpdate = true;
}
const _ncp = new THREE.Vector3(), _cr = new THREE.Vector3(), _cu = new THREE.Vector3();

let lastEnvHour = -99, lastEnvCloud = -1;
const _blood = new THREE.Color(0.62, 0.17, 0.07);
const _su = new THREE.Vector3(), _sv = new THREE.Vector3(), _sf = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function updateSky(focus) {
  if ((G.doy ?? 200) !== riseDoy) computeDayTimes();
  astroUpdate();
  // the sun, from its real position on the ecliptic
  const [sra, sdec] = eclToEq(sunEcl(astro.d), 0); eqVec(sra, sdec, sunDir); refractVec(sunDir);   // (refraction lifts the sun ~0.5° at the horizon)
  const elev = Math.asin(sunDir.y) / D2R;
  G.night = clamp(1 - smooth(-6, 6, elev), 0, 1);
  // the moon: real position + phase
  const M = AST.moon(astro.d), mlam = M.lam, mbet = M.bet * (1 - ECLIPSE.nudge) + ECLIPSE.bOff * ECLIPSE.nudge, [mra0, mdec0] = eclToEq(mlam, mbet);
  const topo = AST.topocentric(AST.radec2v(mra0, mdec0), M.r, astro.lst), mra = Math.atan2(topo.v[1], topo.v[0]), mdec = Math.asin(topo.v[2]);   // seen from Vancouver, not Earth's centre (up to 1° shift)
  eqVec(mra, mdec, moonDir); refractVec(moonDir); moonInfo.lam = mlam; moonInfo.bet = mbet; moonInfo.semi = Math.asin(0.2725 / topo.r) / D2R; moonInfo.dist = topo.r * 6378;
  const elong = (((mlam - sunEcl(astro.d)) / D2R) % 360 + 360) % 360; moonInfo.lit = (1 - Math.cos(elong * D2R)) / 2; moonInfo.waxing = elong < 180; moonInfo.phase = elong / 360;
  const chi = AST.brightLimb(sra, sdec, mra, mdec), lib = AST.libration(astro.d, mlam, mbet); moonInfo.chi = chi; moonInfo.lib = lib;
  if (Math.abs(moonInfo.phase - drawnPhase) > 0.004 || Math.abs(chi - drawnChi) > 0.03 || Math.abs(lib.l + lib.b - drawnLib) > 0.5) { drawnPhase = moonInfo.phase; drawnChi = chi; drawnLib = lib.l + lib.b; drawMoon(moonInfo.lit, chi, lib); }
  moon.position.copy(camera.position).addScaledVector(moonDir, 330000);
  moon.scale.setScalar(2 * 330000 * Math.tan(moonInfo.semi * D2R) * (64 / 60) * (G.moonBoost || 1));   // real apparent size (~0.5°)
  // turn the disc so its north points at the celestial north pole on screen (and so the lit side faces the sun)
  _ncp.set(0, 0, 1).applyMatrix4(astro.eq2scene).addScaledVector(moonDir, -_ncp.dot(moonDir)); _cr.setFromMatrixColumn(camera.matrixWorld, 0); _cu.setFromMatrixColumn(camera.matrixWorld, 1);
  moon.material.rotation = Math.atan2(_ncp.dot(_cu), _ncp.dot(_cr)) - Math.PI / 2;
  moon.visible = moonDir.y > -0.05; moon.material.opacity = clamp(0.35 + G.night, 0, 1) * (1 - 0.85 * (G.cloud || 0));
  moon.material.color.setRGB(1 - 0.25 * ECLIPSE.pen, 1 - 0.25 * ECLIPSE.pen, 1 - 0.2 * ECLIPSE.pen).lerp(_blood, ECLIPSE.moon);   // lunar eclipse: dims in the penumbra, copper-red in the umbra
  // stars turn around the North Star with the sidereal time; they fade in after dusk and hide behind clouds
  const starA = Math.max(clamp((G.night - 0.35) / 0.5, 0, 1), smooth(0.93, 1, ECLIPSE.sun) * 0.9) * (1 - 0.95 * (G.cloud || 0));   // (stars come out in a total solar eclipse)
  G.starA = starA;   // starsky.js draws the stars
  // weather (set by weather.js): cloud 0..1, wet 0..1 (rain), fogW 0..1, flash 0..1 (lightning)
  const cloud = G.cloud || 0, wet = G.wet || 0, fogW = G.fogW || 0, flash = G.flash || 0;
  // golden hour: 0 at midday, 1 when the sun is low (sunrise/sunset glow), fading out after dusk
  const gold = smooth(22, 2, elev) * smooth(-7, -1, elev), grey = cloud * cloud;   // only heavy overcast really greys things out
  for (const s of [sky, envSky]) {
    const u = s.material.uniforms;   // clear = deep blue, low sun = fiery oranges and pinks
    u.sunPosition.value.copy(sunDir); u.turbidity.value = 2.4 + gold * 4.5 + cloud * 9; u.rayleigh.value = Math.max(0.3, 2.8 + gold * 1.4 + G.night - grey * 1.6); u.mieCoefficient.value = 0.003 + gold * 0.006 + cloud * 0.02; u.mieDirectionalG.value = 0.82 - cloud * 0.2;
  }
  sky.position.copy(camera.position);   // the sky travels with you (the map is 100 km long!)
  sunsetRoll(); const fair = 1 - smooth(0.25, 0.75, cloud);   // a few clouds make the best sunsets; overcast kills them
  SKY_LOOK.vivid.value = 1 + (SUNSET.vivid - 1) * fair; SKY_LOOK.morn.value = (G.hour || 12) < 12 ? 1 : 0;
  SKY_LOOK.gold.value = smooth(14, 1, elev) * smooth(-2, 0.5, elev) * (1 - cloud);   // golden hour (sun 14° … 0°)
  SKY_LOOK.dusk.value = smooth(1, -3, elev) * smooth(-11, -5, elev) * (1 - cloud);    // blue hour (sun 0° … -10°)
  SKY_LOOK.gain.value = (0.88 + 0.12 * (SKY_LOOK.gold.value + SKY_LOOK.dusk.value)) * (1 - 0.85 * ECLIPSE.sun ** 6);   // totality: deep twilight sky
  SKY_LOOK.night.value = Math.max(smooth(-7, -13, elev), smooth(0.8, 1, ECLIPSE.sun) * 0.85);   // full night (sun 13° below); eerie twilight in a total eclipse
  SKY_LOOK.pow.value = (1.9 - 1.1 * Math.min(1, cloud * 1.3)) * (1 - SKY_LOOK.night.value) + SKY_LOOK.night.value;   // vivid on clear days, plain grey under overcast, plain at night
  const day = 1 - G.night, eclK = 1 - ECLIPSE.sun * ECLIPSE.sun * 0.97;   // a solar eclipse dims the daylight (barely noticeable until it's nearly total)
  // real sunlight vs skylight: a sunny day is mostly DIRECT sun (shadows ~3-4× darker than sunlit ground). The old balance
  // (sun 4.3, sky fill up to 1.27) made shadows only half as dark: flat "cheap game" lighting. More sun, much less fill.
  sun.intensity = 5.6 * smooth(-2, 10, elev) * (1 - 0.72 * grey - 0.14 * cloud) * eclK;
  sun.color.setHSL(0.075 + 0.04 * smooth(2, 30, elev), (0.95 - 0.55 * smooth(5, 35, elev)) * (1 - cloud * 0.6), 0.55 + 0.38 * smooth(0, 25, elev));   // warm gold-orange low, soft white high
  hemi.intensity = (0.29 + (0.56 + 0.4 * cloud) * day * eclK) * (1 - 0.22 * grey) + flash * 4;   // overcast days stay soft and evenly lit (sky light takes over as the sun fades)
  hemi.color.setHSL(0.6 - 0.05 * gold, 0.68 * (1 - cloud * 0.55), 0.45 + 0.35 * day);
  hemi.groundColor.setHSL(0.18 - 0.08 * gold, 0.32, 0.32 * (0.4 + 0.6 * day));
  renderer.toneMappingExposure = (0.5 + 0.1 * cloud + 0.45 * G.night) * (1 - 0.2 * grey) + flash * 0.8;   // (lower by day since the sun got stronger: no blown-out white sand/water, deeper blue sky)
  // distance fog matches the horizon: soft blue by day, peach-orange at sunrise/sunset, grey only under heavy cloud
  scene.fog.color.setHSL(0.57 - (0.5 + 0.06 * SKY_LOOK.morn.value) * gold * (1 - cloud) + (gold > 0.5 && SKY_LOOK.vivid.value > 1.3 ? -0.03 : 0), Math.min(0.9, (0.42 + 0.25 * gold * SKY_LOOK.vivid.value) * (1 - cloud * 0.75)), (0.08 + 0.66 * day) * (1 - 0.25 * grey) + flash * 0.3);
  scene.fog.density = 0.0000062 * (1 + fogW * 115 + wet * 16);   // rain: misty far away, but you can still see the ground   // clear days: Mt Baker (100 km) shows through the haze
  // at night the moon is the light source (bright when full, faint when a thin crescent)
  const moonUp = moonDir.y > 0.05 && elev < -2;
  if (moonUp) { sun.intensity = 0.55 * moonInfo.lit * smooth(0, 0.2, moonDir.y) * (1 - 0.85 * cloud); sun.color.setHSL(0.6, 0.35, 0.75); hemi.intensity += 0.12 * moonInfo.lit * (1 - cloud); }
  const lightDir = elev > -2 ? sunDir : moonUp ? moonDir : new THREE.Vector3(0.3, 0.8, 0.4).normalize();
  // move the shadow area in whole shadow-pixel steps, so shadow edges don't shimmer while you move or fly
  { const tex = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x, u = _su.crossVectors(lightDir, _up).normalize(), v = _sv.crossVectors(u, lightDir).normalize();
    _sf.set(focus.x, focus.y, focus.z); const a = _sf.dot(u), b = _sf.dot(v); _sf.addScaledVector(u, Math.round(a / tex) * tex - a).addScaledVector(v, Math.round(b / tex) * tex - b);
    sun.target.position.copy(_sf); sun.position.copy(_sf).addScaledVector(lightDir, 800); }
  if (Math.abs(G.hour - lastEnvHour) > 0.25 || Math.abs(cloud - lastEnvCloud) > 0.08) {
    lastEnvHour = G.hour; lastEnvCloud = cloud; if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene); scene.environment = envRT.texture;
  }
}

// ---------- input ----------
const canvas = renderer.domElement;
addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable) return;   // typing in a text box or dropdown never drives the game
  if (!G.keys[e.code]) G.pressed.add(e.code);
  G.keys[e.code] = true;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { G.keys[e.code] = false; });
addEventListener('blur', () => { G.keys = {}; });
export function lockMouse() { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch (e) { /* not allowed right now */ } }
canvas.addEventListener('click', () => { if (!G.paused && !G.mouse.locked) lockMouse(); });
document.addEventListener('pointerlockchange', () => { G.mouse.locked = document.pointerLockElement === canvas; });
addEventListener('mousemove', e => { if (G.mouse.locked) { G.mouse.dx += e.movementX; G.mouse.dy += e.movementY; } });
addEventListener('mousedown', e => { if (G.mouse.locked && e.button === 0) G.mouse.click = true; });
addEventListener('wheel', e => { G.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
export const key = c => !!G.keys[c];
export const tapped = c => G.pressed.has(c);
export function endFrameInput() { G.pressed.clear(); G.mouse.dx = G.mouse.dy = 0; G.mouse.click = false; G.mouse.wheel = 0; }

// ---------- hide things that are very far away (saves a lot of drawing) ----------
const farList = []; let farT = 0;
export function farCull(obj, range) { obj.geometry?.computeBoundingSphere?.(); const c = obj.geometry?.boundingSphere?.center || obj.position; farList.push({ obj, x: c.x, z: c.z, r: range + (obj.geometry?.boundingSphere?.radius || 0) }); }
export function updateFarCull(px, pz) { farT -= G.dt || 0.016; if (farT > 0) return; farT = 0.4; for (const f of farList) f.obj.visible = Math.hypot(f.x - px, f.z - pz) < f.r; }

// ---------- small reusable things ----------
export const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
export function addMesh(geo, mat, x = 0, y = 0, z = 0, parent = scene, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
export function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// Hand control back to the browser for a moment during long loading work (2026-12-03, load speed): it repaints the progress
// bar and handles input, so the page never shows 'Page unresponsive'. Not setTimeout: background tabs slow that to 1 per second.
// Groups a list of things by map cell (cell metres): build one InstancedMesh per group instead of one for the whole map.
// A single instanced mesh with copies all over the region has one huge bounding sphere, so it is drawn every frame (and
// into the shadow map) even when every copy is kilometres away; per-cell meshes get skipped when out of view (2026-12-11).
export function byCell(list, xz, cell = 1000) {
  const m = new Map();
  for (const it of list) { const [x, z] = xz(it), k = Math.floor(x / cell) + ',' + Math.floor(z / cell); let g = m.get(k); if (!g) m.set(k, g = []); g.push(it); }
  return [...m.values()];
}
// Per-cell meshes of tiny things (pier posts, lift ropes…) beyond `dist` metres are smaller than a pixel: skip drawing them.
const FAR_HIDE = []; let farHideT = 0;
export function hideBeyond(mesh, dist) { if (!mesh.boundingSphere) mesh.computeBoundingSphere(); mesh.userData.farHide = dist; FAR_HIDE.push(mesh); }
export function updateFarHide(x, z, dt) {
  farHideT -= dt; if (farHideT > 0) return; farHideT = 0.4;
  for (const m of FAR_HIDE) { const s = m.boundingSphere; m.visible = Math.hypot(s.center.x - x, s.center.z - z) - s.radius < m.userData.farHide; }
}
export const yieldNow =() => new Promise(r => { if (globalThis.scheduler?.yield) globalThis.scheduler.yield().then(r); else { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); } });
