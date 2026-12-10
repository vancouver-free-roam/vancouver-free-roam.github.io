// Real-looking clouds: a volumetric cloud layer that is ray-marched through a 3D noise texture at low resolution
// (a fraction of the screen, then stretched back up), so clouds have lit tops, shaded bellies, silver linings, sunset
// undersides and real parallax from the ground and from a plane. Kinds of cloud (all in one pass):
//   - cumulus: puffy fair-weather towers (flat bases ~1.3 km), building over the mountains on sunny afternoons
//   - stratocumulus / stratus decks on grey and wet days (lower, lumpy rolls, solid in the rain)
//   - low cloud hugging the North Shore slopes (wet days, misty mornings) using a height map of the mountains
//   - cirrus streaks high up (8.5 km), drawn in the composite pass
// The cloud picture is drawn into a small render target right before the main scene draws it (onBeforeRender), then a
// full-screen pass blends it over the scene with a per-pixel depth (where the cloud starts), so buildings, mountains and
// planes in front of a cloud hide it, and clouds in front of a mountain hide the mountain.
// Surprises: a rare cloud shaped like an orca or a bear on fair days, a lenticular "UFO" cap cloud over Mt Baker on some
// days, and crepuscular sun rays through gaps when you look toward the sun.
import * as THREE from 'three';
import { G, renderer, scene, camera, sun, hemi, sunDir, moonDir, moonInfo, SKY_LOOK, toXZ, clamp, smooth } from './core.js';
import { heightAt } from './terrain.js';
import { W } from './weather.js';
import { ui } from './ui.js';

// ---------- 3D noise (64³, tiles in all directions): R = billowy perlin-worley, G = worley fbm, B = value fbm, A = low value fbm ----------
const NS = 64;
function makeNoise() {
  let seed = 1234567; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const N = NS, data = new Uint8Array(N * N * N * 4);
  const octs = [4, 8, 16].map(c => { const p = new Float32Array(c * c * c * 3); for (let i = 0; i < p.length; i++) p[i] = rnd(); return { c, p }; });
  const worley = (x, y, z, o) => {
    const c = o.c, px = x * c, py = y * c, pz = z * c, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz); let best = 9;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx, cy = iy + dy, cz = iz + dz, k = ((((cz % c) + c) % c) * c + (((cy % c) + c) % c)) * c + (((cx % c) + c) % c);
      const fx = cx + o.p[k * 3] - px, fy = cy + o.p[k * 3 + 1] - py, fz = cz + o.p[k * 3 + 2] - pz, d = fx * fx + fy * fy + fz * fz;
      if (d < best) best = d;
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
  const H = new Float32Array(32 * 32 * 32 * 2); for (let i = 0; i < H.length; i++) H[i] = rnd();
  const vh = (i, j, k, P, s) => H[((((k % P) + P) % P) * 32 + (((j % P) + P) % P)) * 32 + (((i % P) + P) % P) + s * 32768];
  const vn = (x, y, z, P, s) => {
    const X = x * P, Y = y * P, Z = z * P, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
    let u = X - i, v = Y - j, w = Z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(vh(i, j, k, P, s), vh(i + 1, j, k, P, s), u), l(vh(i, j + 1, k, P, s), vh(i + 1, j + 1, k, P, s), u), v),
             l(l(vh(i, j, k + 1, P, s), vh(i + 1, j, k + 1, P, s), u), l(vh(i, j + 1, k + 1, P, s), vh(i + 1, j + 1, k + 1, P, s), u), v), w);
  };
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = (x + 0.5) / N, Y = (y + 0.5) / N, Z = (z + 0.5) / N;
    const wf = worley(X, Y, Z, octs[0]) * 0.625 + worley(X, Y, Z, octs[1]) * 0.25 + worley(X, Y, Z, octs[2]) * 0.125;
    const pf = (vn(X, Y, Z, 4, 0) * 0.5 + vn(X, Y, Z, 8, 0) * 0.25 + vn(X, Y, Z, 16, 0) * 0.125 + vn(X, Y, Z, 32, 0) * 0.0625) / 0.9375;
    const bf = (vn(X, Y, Z, 4, 1) * 0.5 + vn(X, Y, Z, 8, 1) * 0.3 + vn(X, Y, Z, 16, 1) * 0.2);
    const af = (vn(X, Y, Z, 2, 1) * 0.6 + vn(X, Y, Z, 4, 0) * 0.4);
    const pw = clamp((pf - (wf - 1)) / (2 - wf), 0, 1);   // perlin "dilated" by worley: round billows
    const i = ((z * N + y) * N + x) * 4;
    data[i] = clamp((pw - 0.35) * 1.6, 0, 1) * 255; data[i + 1] = wf * 255; data[i + 2] = bf * 255; data[i + 3] = af * 255;
  }
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
const t0 = performance.now();
const noiseTex = makeNoise();
const noiseMs = performance.now() - t0;

// ---------- mountain height map around the camera (256² over 64 km, 12 m steps) so clouds stop at mountains and hug their slopes ----------
const HM_N = 256, HM_S = 64000;
const hmTex = new THREE.DataTexture(new Uint8Array(HM_N * HM_N), HM_N, HM_N, THREE.RedFormat, THREE.UnsignedByteType);
hmTex.minFilter = hmTex.magFilter = THREE.LinearFilter; hmTex.wrapS = hmTex.wrapT = THREE.ClampToEdgeWrapping; hmTex.needsUpdate = true;
const HM = { cx: 1e9, cz: 1e9, next: null, row: 0, nx: 0, nz: 0 };
function hmStart(cx, cz) { HM.next = new Uint8Array(HM_N * HM_N); HM.row = 0; HM.nx = Math.round(cx / 2000) * 2000; HM.nz = Math.round(cz / 2000) * 2000; }
function hmWork(rows) {
  const step = HM_S / HM_N, x0 = HM.nx - HM_S / 2 + step / 2, z0 = HM.nz - HM_S / 2 + step / 2;
  for (let n = 0; n < rows && HM.row < HM_N; n++, HM.row++) {
    const z = z0 + HM.row * step;
    for (let i = 0; i < HM_N; i++) { const h = heightAt(x0 + i * step, z); HM.next[HM.row * HM_N + i] = clamp(Math.round((h > 0 ? h : 0) / 12), 0, 255); }
  }
  if (HM.row >= HM_N) { hmTex.image.data = HM.next; hmTex.needsUpdate = true; HM.cx = HM.nx; HM.cz = HM.nz; HM.next = null; }
}

// ---------- the ray-march pass (low resolution) ----------
const MARCH_V = `in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const MARCH_F = `precision highp float; precision highp sampler3D; precision highp sampler2D;
uniform sampler3D uNoise; uniform sampler2D uHM; uniform vec2 uHMc; uniform float uHMs;
uniform vec3 uCam; uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform vec3 uSunD; uniform vec3 uWind;
uniform vec4 uCu; uniform vec4 uSt; uniform vec3 uOro; uniform vec2 uSlab; uniform float uSteps; uniform float uMaxD; uniform float uLight;
uniform vec4 uTune; uniform vec4 uShp; uniform vec3 uShpAx; uniform vec2 uShpK; uniform vec4 uLens;
in vec2 vUv; out vec4 outC;
float rm(float x, float a, float b) { return clamp((x - a) / max(b - a, 1e-4), 0.0, 1.0); }
float terrainH(vec2 xz) { return texture(uHM, (xz - uHMc) / uHMs + 0.5).r * 3060.0; }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }
float sdE(vec3 p, vec3 r) { return (length(p / r) - 1.0) * min(r.x, min(r.y, r.z)); }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float shapeSDF(vec3 p) {   // x = head direction, y = up, z = side (metres)
  if (uShpK.x < 1.5) {   // orca
    float d = sdE(p, vec3(820.0, 240.0, 270.0));
    d = smin(d, sdE(p - vec3(-780.0, 30.0, 0.0), vec3(400.0, 130.0, 150.0)), 120.0);
    d = smin(d, sdE(p - vec3(-1180.0, 60.0, 0.0), vec3(170.0, 85.0, 480.0)), 80.0);
    vec3 q = p - vec3(60.0, 400.0, 0.0); q.x += q.y * 0.5; d = smin(d, sdE(q, vec3(170.0, 420.0, 90.0)), 90.0);
    vec3 f = p - vec3(380.0, -180.0, 0.0); f.z = abs(f.z) - 260.0; d = smin(d, sdE(f, vec3(220.0, 45.0, 120.0)), 80.0);
    return d;
  }
  float d = sdE(p, vec3(720.0, 380.0, 330.0));   // bear
  d = smin(d, sdE(p - vec3(250.0, 240.0, 0.0), vec3(320.0, 230.0, 280.0)), 150.0);
  d = smin(d, sdE(p - vec3(820.0, 170.0, 0.0), vec3(260.0, 240.0, 230.0)), 140.0);
  d = smin(d, sdE(p - vec3(1080.0, 110.0, 0.0), vec3(200.0, 115.0, 120.0)), 90.0);
  vec3 e = p - vec3(760.0, 410.0, 0.0); e.z = abs(e.z) - 150.0; d = smin(d, sdE(e, vec3(85.0, 95.0, 70.0)), 60.0);
  vec3 l = p - vec3(0.0, -440.0, 0.0); l.x = abs(l.x) - 430.0; l.z = abs(l.z) - 170.0; d = smin(d, sdE(l, vec3(150.0, 340.0, 135.0)), 120.0);
  return d;
}
float density(vec3 p, float th, float tc, bool fine) {
  vec3 q = p + uWind;
  vec4 wm = texture(uNoise, vec3(q.xz * (1.0 / 26000.0), 0.31));
  float d = 0.0;
  float hc = (p.y - uCu.y) / (uCu.z - uCu.y);
  if (uCu.x > 0.002 && hc > 0.0 && hc < 1.0) {   // cumulus
    float cov = clamp(uCu.x + (wm.a - 0.5) * 0.9 + uOro.y * smoothstep(250.0, 1100.0, th), 0.0, 1.0);
    float prof = smoothstep(0.0, 0.06, hc) * smoothstep(1.0, 0.2, hc);
    float n = texture(uNoise, q * (1.0 / 3400.0)).r * 0.6 + texture(uNoise, q * (1.0 / 7700.0) + 0.37).g * 0.4;
    float c = rm(n * prof, 1.0 - cov, 1.0 - cov + uTune.z);
    if (fine && c > 0.0) { float e = texture(uNoise, q * (1.0 / 640.0)).g; c = rm(c, e * 0.36 * (1.0 - hc * 0.4) * (1.0 - 0.6 * smoothstep(3000.0, 16000.0, tc)), 1.0); }
    d = c * uCu.w;
  }
  float hs = (p.y - uSt.y) / (uSt.z - uSt.y);
  if (uSt.x > 0.002 && hs > 0.0 && hs < 1.0) {   // stratocumulus / stratus deck
    float cov = clamp(uSt.x + (wm.b - 0.5) * 0.6, 0.0, 1.0);
    float prof = smoothstep(0.0, 0.22, hs) * smoothstep(1.0, 0.5, hs);
    vec4 n = texture(uNoise, q * vec3(1.0 / 5200.0, 1.0 / 1700.0, 1.0 / 5200.0) + vec3(0.13));
    float c = rm(mix(n.b, n.g, 0.45) * prof, 1.0 - cov, 1.0 - cov + uTune.z * 1.4);
    if (fine && c > 0.0) { float e = texture(uNoise, q * (1.0 / 900.0)).r; c = rm(c, e * 0.3, 1.0); }
    d = max(d, c * uSt.w);
  }
  if (uOro.z > 0.01 && p.y > 260.0 && p.y < 640.0) {   // ragged scud (fractus) under rain clouds
    float b = (p.y - 260.0) / 380.0;
    float n = texture(uNoise, q * vec3(1.0 / 2100.0, 1.0 / 700.0, 1.0 / 2100.0) + vec3(0.21, 0.6, 0.05)).r;
    d = max(d, rm(n * smoothstep(0.0, 0.3, b) * smoothstep(1.0, 0.5, b), 1.0 - uOro.z * 0.55, 1.0) * 0.7);
  }
  if (uOro.x > 0.01 && th > 200.0) {   // low cloud hanging on the mountainsides
    float b = (p.y - th) / 240.0;
    if (b > -0.25 && b < 1.0) {
      float n = texture(uNoise, q * vec3(1.0 / 1500.0, 1.0 / 520.0, 1.0 / 1500.0) + vec3(0.5)).r;
      float prof = smoothstep(-0.25, 0.2, b) * smoothstep(1.0, 0.3, b) * smoothstep(200.0, 480.0, th);
      d = max(d, rm(n * prof, 1.0 - uOro.x * 0.85, 1.0) * 0.8);
    }
  }
  if (uShpK.y > 0.01) {   // the rare animal-shaped cloud
    vec3 r = p - uShp.xyz;
    if (dot(r, r) < uShp.w * uShp.w) {
      vec3 sd = vec3(-uShpAx.z, 0.0, uShpAx.x);
      float s = shapeSDF(vec3(dot(r, uShpAx), r.y, dot(r, sd)));
      float n = fine ? texture(uNoise, q * (1.0 / 520.0)).g : 0.5;
      d = max(d, clamp((-s + (n - 0.5) * 100.0) / 90.0, 0.0, 1.0) * 0.9 * uShpK.y);
    }
  }
  return d * smoothstep(0.0, 70.0, tc);   // flying through: no wall of cloud stuck to the lens
}
void main() {
  vec4 v = uInvProj * vec4(vUv * 2.0 - 1.0, 0.5, 1.0);
  vec3 dir = normalize((uCamWorld * vec4(v.xyz / v.w, 0.0)).xyz);
  if (abs(dir.y) < 1e-5) dir.y = 1e-5;
  float ta = (uSlab.x - uCam.y) / dir.y, tb = (uSlab.y - uCam.y) / dir.y;
  float t0 = max(min(ta, tb), 0.0), t1 = min(max(ta, tb), uMaxD);
  float T = 1.0, S = 0.0, A = 0.0, front = -1.0;
  float cosT = dot(dir, uSunD);
  float ph = mix(hg(cosT, 0.62), hg(cosT, -0.25), 0.4);   // bright silver lining toward the sun, softer glow away from it
  if (t1 > t0) {
    float dt0 = min((t1 - t0) / uSteps, 300.0);
    float dt = clamp(max(dt0, 0.075 * t0), 16.0, 1500.0);
    float t = t0 + dt * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    float far0 = uMaxD * 0.7;
    for (int i = 0; i < 96; i++) {
      if (float(i) >= uSteps || t > t1 || T < 0.015) break;
      vec3 p = uCam + dir * t;
      float th = terrainH(p.xz);
      if (p.y < th) break;   // the ray hit a mountain
      if (density(p, th, t, false) > 0.0) {
        float dd = t < 9000.0 ? density(p, th, t, true) : density(p, th, t, false);   // far away: no fine erosion detail (too small to see)
        if (dd > 0.0) {
          float sig = dd * uTune.x;   // extinction per metre
          float ls = 0.0, lst = 55.0, lt = 0.0;
          float nl = t < 6000.0 ? uLight : 1.0;
          for (int j = 0; j < 3; j++) { if (float(j) >= nl) break; vec3 lp = p + uSunD * (lt + lst * 0.5); ls += density(lp, th, 1e4, false) * lst; lt += lst; lst *= 2.4; }
          float od = ls * uTune.x;
          float Tl = exp(-od) * ph + (0.5 * exp(-od * 0.3) + uTune.y * exp(-od * 0.08)) * (0.75 + 0.25 * min(ph, 3.0));   // direct light gets the sharp silver-lining peak; light scattered many times is softer and keeps cores from going black
          float powder = 1.0 - exp(-sig * 140.0);
          float hf = clamp((p.y - uSlab.x) / max(uSlab.y - uSlab.x, 1.0), 0.0, 1.0);
          float a = (1.0 - exp(-sig * dt)) * (1.0 - smoothstep(far0, uMaxD, t));
          S += T * a * Tl * mix(1.0, powder, 0.45);
          A += T * a * mix(0.32, 1.0, hf);
          T *= 1.0 - a;
          if (front < 0.0 && T < 0.92) front = t;
        }
      }
      t += dt; dt = clamp(max(dt0, 0.075 * t), 16.0, 1500.0);   // steps grow with distance: fine detail close by, coarse far away
    }
  }
  if (uLens.w > 0.01 && T > 0.015) {   // lenticular cap cloud: three stacked smooth lenses
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      vec3 c = vec3(uLens.x + fk * 160.0, uLens.y + fk * 120.0, uLens.z - fk * 90.0), r = vec3(2900.0 - fk * 650.0, 80.0 - fk * 8.0, 2200.0 - fk * 480.0);
      vec3 o = (uCam - c) / r, dd = dir / r; float aa = dot(dd, dd), b = dot(o, dd), cc = dot(o, o) - 1.0, disc = b * b - aa * cc;
      if (disc > 0.0) { float sq = sqrt(disc), te = (-b - sq) / aa, tx = (-b + sq) / aa;
        if (tx > 0.0) { float al = (1.0 - exp(-(tx - max(te, 0.0)) * 0.0022)) * uLens.w; vec3 hp = uCam + dir * max(te, 0.0); float top = clamp((hp.y - c.y) / r.y * 0.5 + 0.5, 0.0, 1.0);
          S += T * al * (0.8 + 0.7 * top) * max(ph, 0.9); A += T * al * (0.7 + 0.3 * top); if (front < 0.0) front = max(te, 0.0); T *= 1.0 - al; } }
    }
  }
  outC = vec4(S, A, 1.0 - T, (front < 0.0 ? t1 : front) * 0.001);
}`;
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const U = {
  uNoise: { value: noiseTex }, uHM: { value: hmTex }, uHMc: { value: new THREE.Vector2() }, uHMs: { value: HM_S },
  uCam: { value: new THREE.Vector3() }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
  uSunD: { value: new THREE.Vector3(0, 1, 0) }, uWind: { value: new THREE.Vector3() },
  uCu: { value: new THREE.Vector4(0.4, 1300, 2700, 1) }, uSt: { value: new THREE.Vector4(0, 900, 1700, 1) }, uOro: { value: new THREE.Vector3() },
  uSlab: { value: new THREE.Vector2(200, 2700) }, uSteps: { value: 48 }, uMaxD: { value: 40000 }, uLight: { value: 3 },
  uTune: { value: new THREE.Vector4(0.04, 0.18, 0.22, 0) }, uShp: { value: new THREE.Vector4(0, -1e5, 0, 1) }, uShpAx: { value: new THREE.Vector3(1, 0, 0) }, uShpK: { value: new THREE.Vector2(1, 0) }, uLens: { value: new THREE.Vector4(0, 0, 0, 0) },
};
const marchMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: MARCH_V, fragmentShader: MARCH_F, uniforms: U, depthTest: false, depthWrite: false });
const marchScene = new THREE.Scene(); const marchQuad = new THREE.Mesh(tri, marchMat); marchQuad.frustumCulled = false; marchScene.add(marchQuad);
const marchCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
let rt = null;

// ---------- composite: blend the cloud picture over the scene (+ cirrus, sun rays), with depth ----------
const COMP_F = `precision highp sampler3D;
uniform sampler2D uCloud; uniform sampler3D uNoise;
uniform vec3 uSunC; uniform vec3 uAmbC; uniform vec3 uGlow; uniform vec3 uFogC; uniform vec3 uSunD; uniform vec3 uCam; uniform vec3 uFwd; uniform vec3 uWind;
uniform float uFogD; uniform float uLogFC; uniform float uCirrus; uniform float uRays; uniform float uVis; uniform float uRayOut; uniform vec2 uSunUV;
uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  if (uVis < 0.5) discard;
  // soft 5-tap blur while stretching the small cloud picture up (hides the ray-march dither)
  vec4 c = texture2D(uCloud, vUv) * 0.36 + (texture2D(uCloud, vUv + uTexel * vec2(0.9, 0.5)) + texture2D(uCloud, vUv + uTexel * vec2(-0.5, 0.9)) + texture2D(uCloud, vUv + uTexel * vec2(-0.9, -0.5)) + texture2D(uCloud, vUv + uTexel * vec2(0.5, -0.9))) * 0.16;
  vec4 v = uInvProj * vec4(vUv * 2.0 - 1.0, 0.5, 1.0); vec3 dir = normalize((uCamWorld * vec4(v.xyz / v.w, 0.0)).xyz);
  float al = clamp(c.b, 0.0, 1.0), d = c.a * 1000.0;
  vec3 col = uSunC * c.r + uAmbC * c.g + uGlow * al;
  float f = clamp(1.0 - exp(-pow(uFogD * d, 2.0)) + (1.0 - exp(-d / 70000.0)) * 0.55, 0.0, 1.0);   // distance haze (same colour as the scene fog)
  col = mix(col, uFogC * al, f);
  float ca = 0.0; vec3 ccol = vec3(0.0);
  if (uCirrus > 0.01 && dir.y > 0.005 && uCam.y < 8300.0) {   // cirrus: thin ice streaks combed out by the jet stream
    float t = (8500.0 - uCam.y) / dir.y; vec2 p = (uCam.xz + dir.xz * t + uWind.xz * 2.5);
    vec2 sp = vec2(p.x * 0.8 + p.y * 0.6, -p.x * 0.6 + p.y * 0.8);
    float n = texture(uNoise, vec3(sp.x / 52000.0, sp.y / 9000.0, 0.71)).a * 0.55 + texture(uNoise, vec3(sp.x / 15000.0, sp.y / 1600.0, 0.23)).g * 0.3 + texture(uNoise, vec3(sp.x / 4000.0, sp.y / 600.0, 0.57)).b * 0.15;
    ca = smoothstep(0.62 - uCirrus * 0.2, 0.9, n) * 0.85 * uCirrus * smoothstep(0.005, 0.1, dir.y) * exp(-pow(uFogD * t * 0.35, 2.0));
    ccol = (uSunC * 0.75 + uAmbC * 0.9) * ca;
  }
  vec3 rays = vec3(0.0);
  if (uRays > 0.01) {   // crepuscular rays: march toward the sun on screen, adding up the gaps between clouds
    vec2 dl = (uSunUV - vUv) / 18.0, uv = vUv; float acc = 0.0, w = 1.0, sw = 0.0;
    for (int i = 0; i < 18; i++) { uv += dl; float g = 1.0 - texture2D(uCloud, clamp(uv, 0.0, 1.0)).b; acc += g * w; sw += w; w *= 0.93; }
    float gap = acc / sw;
    rays = uSunC * 0.09 * uRays * gap * pow(max(dot(dir, uSunD), 0.0), 5.0) * (1.0 - gap * 0.5);
  }
  float aTot = al + ca * (1.0 - al);
  float rl = rays.r + rays.g + rays.b;
  if (aTot < 0.003 && rl < 0.002) discard;
  float fz = (al > 0.02 ? max(d, 30.0) : 3e5) * max(dot(dir, uFwd), 0.05);
  gl_FragDepth = log2(1.0 + fz) * uLogFC * 0.5;
  gl_FragColor = vec4((col + ccol * (1.0 - al)) / max(aTot, 1e-3), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = gl_FragColor.rgb * aTot + (uRayOut > 0.5 ? rays : sqrt(rays * 0.6));
  gl_FragColor.a = aTot;
}`;
const CU = {
  uCloud: { value: null }, uNoise: { value: noiseTex }, uSunC: { value: new THREE.Vector3() }, uAmbC: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() },
  uFogC: { value: new THREE.Vector3() }, uSunD: U.uSunD, uCam: U.uCam, uFwd: { value: new THREE.Vector3() }, uWind: U.uWind,
  uFogD: { value: 0 }, uLogFC: { value: 1 }, uCirrus: { value: 0 }, uRays: { value: 0 }, uVis: { value: 0 }, uRayOut: { value: 1 }, uSunUV: { value: new THREE.Vector2() },
  uInvProj: U.uInvProj, uCamWorld: U.uCamWorld, uTexel: { value: new THREE.Vector2() },
};
const compMat = new THREE.ShaderMaterial({
  glslVersion: null, uniforms: CU, transparent: true, depthTest: true, depthWrite: false, fog: false,
  vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: COMP_F, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
});
const comp = new THREE.Mesh(tri, compMat); comp.frustumCulled = false; comp.renderOrder = -0.5;   // after the stars and moon (-1), before everything else see-through
comp.userData.noRefl = true;

// ---------- weather → cloud look ----------
// cu/st = coverage, b/t = base/top height (m), oro = low cloud on the slopes, ci = cirrus, dk = extra darkness (thick rain clouds)
const LOOK = {
  clear:   { cu: 0.07, cuB: 1500, cuT: 2400, st: 0, stB: 1100, stT: 1600, oro: 0, ci: 0.3, dk: 0 },
  fair:    { cu: 0.42, cuB: 1300, cuT: 2800, st: 0, stB: 1100, stT: 1600, oro: 0.05, ci: 0.35, dk: 0 },
  cloudy:  { cu: 0.12, cuB: 1300, cuT: 2300, st: 0.66, stB: 950, stT: 1750, oro: 0.35, ci: 0.05, dk: 0.1 },
  drizzle: { cu: 0.08, cuB: 1200, cuT: 2200, st: 0.86, stB: 750, stT: 1850, oro: 0.6, ci: 0, dk: 0.25 },
  rain:    { cu: 0.15, cuB: 1100, cuT: 2600, st: 0.96, stB: 600, stT: 2000, oro: 0.8, ci: 0, dk: 0.4 },
  storm:   { cu: 0.6, cuB: 900, cuT: 5200, st: 0.85, stB: 650, stT: 1900, oro: 0.7, ci: 0, dk: 0.55 },
  fog:     { cu: 0, cuB: 1300, cuT: 2200, st: 0.6, stB: 380, stT: 950, oro: 1, ci: 0, dk: 0.1 },
  snow:    { cu: 0.1, cuB: 1100, cuT: 2200, st: 0.95, stB: 550, stT: 1900, oro: 0.8, ci: 0, dk: 0.3 },
};
const cur = Object.assign({}, LOOK.fair);
const drift = new THREE.Vector3();
const SHAPE = { kind: 0, x: 0, y: 1900, z: 0, ax: 1, az: 0, k: 0, life: 0, told: false, next: 90 };
const [BAKER_X, BAKER_Z] = toXZ(48.7767, -121.8144);
const LENS = { k: 0, day: -1, told: -1 };
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export function initClouds() { scene.add(comp); }
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _c = new THREE.Color(), _pink = new THREE.Color(1.0, 0.42, 0.32), _moon = new THREE.Color(0.62, 0.7, 0.86);
export function updateClouds(dt) {
  if (!comp.parent) initClouds();
  const L = LOOK[W.type] || LOOK.fair, k = Math.min(1, dt * 0.1);
  for (const p in L) cur[p] += (L[p] - cur[p]) * k;
  const hr = G.hour ?? 12, morning = hr > 5 && hr < 10.5 ? 1 - Math.abs(hr - 7.5) / 3 : 0;
  const summerPM = (G.season === 'summer' || G.season === 'spring') && hr > 12 && hr < 19 && (W.type === 'clear' || W.type === 'fair') ? smooth(12, 15, hr) * smooth(19, 16.5, hr) : 0;
  const storm = W.type === 'storm' ? 1 : 0, wind = 10 + storm * 10 + (G.wet || 0) * 5;
  drift.x += dt * wind; drift.z += dt * wind * 0.22; drift.y += dt * 1.6;   // a west-southwesterly breeze; the noise slowly "boils" too
  U.uWind.value.set(-drift.x, -drift.y, -drift.z);
  U.uCu.value.set(cur.cu + 0.12 * SKY_LOOK.gold.value * (cur.st < 0.5 ? 1 : 0), cur.cuB, cur.cuT, 1 + cur.dk);   // a few more clouds at golden hour to catch the colours
  U.uSt.value.set(cur.st, cur.stB, cur.stT, 1 + cur.dk * 1.5);
  U.uOro.value.set(Math.min(1, cur.oro + morning * 0.45 * (1 - storm)), 0.22 * summerPM, Math.min(1, (G.wet || 0) * 1.1));
  const oroOn = U.uOro.value.x > 0.02;
  U.uSlab.value.set(Math.min(cur.stB, cur.cuB, oroOn ? 200 : 1e5, U.uOro.value.z > 0.01 ? 260 : 1e5), Math.max(cur.cuT, cur.stT, oroOn ? 2200 : 0));
  if (SHAPE.k > 0) U.uSlab.value.set(Math.min(U.uSlab.value.x, SHAPE.y - 800), Math.max(U.uSlab.value.y, SHAPE.y + 950));
  CU.uCirrus.value = cur.ci;
  // mountain height map follows the camera
  const cx = camera.position.x, cz = camera.position.z;
  if (!HM.next && Math.max(Math.abs(cx - HM.cx), Math.abs(cz - HM.cz)) > 9000) { hmStart(cx, cz); if (HM.cx > 1e8) hmWork(HM_N); }
  if (HM.next) hmWork(12);
  U.uHMc.value.set(HM.cx, HM.cz);
  // surprise 1: a cloud shaped like an orca or a bear, now and then on fair days
  const S = SHAPE;
  if (S.k <= 0 && S.life <= 0) {
    S.next -= dt;
    const okDay = (W.type === 'fair' || W.type === 'clear') && (G.night || 0) < 0.3;
    if (window.__forceShape || (S.next < 0 && okDay)) {
      S.next = 120;
      if (window.__forceShape || Math.random() < 0.12) {
        camera.getWorldDirection(_f); const a = Math.atan2(_f.z, _f.x) + (window.__forceShape ? 0 : (Math.random() - 0.5) * 1.2), d = 6500 + Math.random() * 2500;
        S.kind = window.__forceShape === 'bear' ? 2 : window.__forceShape === 'orca' ? 1 : (Math.random() < 0.5 ? 1 : 2); window.__forceShape = null;
        S.x = cx + Math.cos(a) * d; S.z = cz + Math.sin(a) * d; S.y = Math.max(1900, cur.cuB + 500); S.ax = -Math.sin(a); S.az = Math.cos(a); S.life = 170; S.told = false;
      }
    }
  }
  if (S.life > 0) {
    S.life -= dt; S.x += dt * wind; S.z += dt * wind * 0.22;
    S.k = Math.min(1, S.k + dt / 12) * Math.min(1, S.life / 15);
    _v.set(S.x - cx, S.y - camera.position.y, S.z - cz); const dist = _v.length(); camera.getWorldDirection(_f);
    if (!S.told && S.k > 0.7 && _v.normalize().dot(_f) > 0.88 && dist < 12000) { S.told = true; ui.toast(S.kind === 1 ? '☁️ Look up! An orca cloud' : '☁️ Look up! A bear cloud', S.kind === 1 ? 'That cloud looks exactly like a killer whale. It even has a dorsal fin!' : 'A big fluffy bear is walking across the sky. Locals call that a good omen.', 5000); }
  } else S.k = 0;
  U.uShp.value.set(S.x, S.y, S.z, 1800); U.uShpAx.value.set(S.ax, 0, S.az); U.uShpK.value.set(S.kind, S.k);
  // surprise 2: a lenticular "UFO" cloud parked on Mt Baker on some dry days
  const doy = G.doy ?? 200;
  if (LENS.day !== doy) { LENS.day = doy; LENS.on = hash(doy) < 0.35; }
  const lensWant = LENS.on && (W.type === 'clear' || W.type === 'fair' || W.type === 'cloudy') ? 1 : 0;
  LENS.k += (lensWant - LENS.k) * Math.min(1, dt * 0.2);
  if (LENS.y == null) LENS.y = Math.max(3100, heightAt(BAKER_X, BAKER_Z)) + 230;   // just above the drawn summit
  U.uLens.value.set(BAKER_X, LENS.y, BAKER_Z, LENS.k);
  updateShadow(dt);
  if (LENS.k > 0.8 && LENS.told !== doy) {
    _v.set(BAKER_X - cx, LENS.y - camera.position.y, BAKER_Z - cz); const dist = _v.length(); camera.getWorldDirection(_f);
    if (dist < 160000 && _v.normalize().dot(_f) > 0.985 && (G.night || 0) < 0.5) { LENS.told = doy; ui.toast('🛸 A "UFO" over Mt Baker', 'That smooth stacked lens is a lenticular cloud: strong wind flowing over the volcano makes a standing wave of cloud that stays put.', 7000); }
  }
}

// ---------- cloud shadows: when a cloud drifts in front of the sun where you are, the sunlight dims ----------
// (the same noise and cloud shapes as the shader, sampled on the CPU along the ray from you toward the sun; sun.intensity
// gets a multiplier through a getter, so core.js keeps setting it as before)
const ND = noiseTex.image.data;
function tex3(x, y, z, ch) {
  const u = x * NS - 0.5, v = y * NS - 0.5, w = z * NS - 0.5, i = Math.floor(u), j = Math.floor(v), k = Math.floor(w), fu = u - i, fv = v - j, fw = w - k, M = NS - 1;
  const at = (a, b, c) => ND[((((c & M) * NS) + (b & M)) * NS + (a & M)) * 4 + ch];
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(at(i, j, k), at(i + 1, j, k), fu), l(at(i, j + 1, k), at(i + 1, j + 1, k), fu), fv),
           l(l(at(i, j, k + 1), at(i + 1, j, k + 1), fu), l(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), fu), fv), fw) / 255;
}
const rm = (x, a, b) => clamp((x - a) / Math.max(b - a, 1e-4), 0, 1), ss = (a, b, x) => smooth(a, b, x);
function densityCPU(px, py, pz) {
  const Wd = U.uWind.value, qx = px + Wd.x, qy = py + Wd.y, qz = pz + Wd.z, cu = U.uCu.value, st = U.uSt.value, ez = U.uTune.value.z;
  let d = 0;
  const hc = (py - cu.y) / (cu.z - cu.y);
  if (cu.x > 0.002 && hc > 0 && hc < 1) {
    const cov = clamp(cu.x + (tex3(qx / 26000, qz / 26000, 0.31, 3) - 0.5) * 0.9, 0, 1);
    const n = tex3(qx / 3400, qy / 3400, qz / 3400, 0) * 0.6 + tex3(qx / 7700 + 0.37, qy / 7700 + 0.37, qz / 7700 + 0.37, 1) * 0.4;
    d = rm(n * ss(0, 0.06, hc) * ss(1, 0.2, hc), 1 - cov, 1 - cov + ez) * cu.w;
  }
  const hs = (py - st.y) / (st.z - st.y);
  if (st.x > 0.002 && hs > 0 && hs < 1) {
    const cov = clamp(st.x + (tex3(qx / 26000, qz / 26000, 0.31, 2) - 0.5) * 0.6, 0, 1);
    const X = qx / 5200 + 0.13, Y = qy / 1700 + 0.13, Z = qz / 5200 + 0.13, n = tex3(X, Y, Z, 2) * 0.55 + tex3(X, Y, Z, 1) * 0.45;
    d = Math.max(d, rm(n * ss(0, 0.22, hs) * ss(1, 0.5, hs), 1 - cov, 1 - cov + ez * 1.4) * st.w);
  }
  return d;
}
const SHADOW = { k: 1, target: 1 };
{ let base = sun.intensity; Object.defineProperty(sun, 'intensity', { get() { return base * SHADOW.k; }, set(v) { base = v; }, configurable: true }); }
function updateShadow(dt) {
  const s = sunDir, slab = U.uSlab.value;
  let T = 1;
  if (s.y > 0.03 && camera.position.y < slab.y) {
    const fx = camera.position.x, fy = Math.min(camera.position.y, slab.x - 1), fz = camera.position.z;
    const ta = Math.max(0, (slab.x - fy) / s.y), tb = (slab.y - fy) / s.y, n = 14, dt0 = (tb - ta) / n;
    let od = 0;
    for (let i = 0; i < n; i++) { const t = ta + (i + 0.5) * dt0; od += densityCPU(fx + s.x * t, fy + s.y * t, fz + s.z * t) * dt0; }
    T = Math.exp(-od * U.uTune.value.x * 0.6);
  }
  SHADOW.target = 0.12 + 0.88 * T;
  SHADOW.k += (SHADOW.target - SHADOW.k) * Math.min(1, dt * 1.2);   // a soft-edged shadow sliding over you
}

// draw the cloud picture right before the main scene draws the composite (so it uses the final camera of the frame)
export const TUNE = { sun: 2.0, amb: 2.4 };
// [screen fraction, max pixels in the cloud picture, march steps, light steps]: the pixel cap keeps big/high-DPI screens cheap
const QUAL = { high: [0.4, 110000, 52, 2], medium: [0.33, 75000, 40, 2], low: [0.25, 40000, 28, 1] };
const _bs = new THREE.Vector2();
comp.onBeforeRender = (r, _scene, cam) => {
  if (cam !== camera) { CU.uVis.value = 0; return; }   // the water reflection pass and other cameras: no clouds (they'd smear)
  CU.uVis.value = 1;
  const q = QUAL[G.settings?.quality || 'high'] || QUAL.high;
  renderer.getDrawingBufferSize(_bs); const sc = Math.min(q[0], Math.sqrt(q[1] / (_bs.x * _bs.y))), w = Math.max(32, Math.round(_bs.x * sc)), h = Math.max(32, Math.round(_bs.y * sc));
  if (!rt) { rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter; CU.uCloud.value = rt.texture; }
  else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
  CU.uTexel.value.set(1 / w, 1 / h);
  U.uSteps.value = q[2]; U.uLight.value = q[3];
  U.uCam.value.copy(cam.position); U.uInvProj.value.copy(cam.projectionMatrixInverse); U.uCamWorld.value.copy(cam.matrixWorld);
  cam.getWorldDirection(CU.uFwd.value);
  CU.uLogFC.value = 2 / (Math.log(cam.far + 1) / Math.LN2);
  // light on the clouds: the sun (still lighting cloud bellies a little after it set for the ground), else the moon
  const elev = Math.asin(clamp(sunDir.y, -1, 1)) * 57.2958;
  let I;
  if (elev > -5) {
    U.uSunD.value.copy(sunDir); I = 5.6 * smooth(-5, 8, elev);
    _c.setHSL(0.075 + 0.04 * smooth(2, 30, elev), (0.95 - 0.55 * smooth(5, 35, elev)) * (1 - (G.cloud || 0) * 0.3), 0.55 + 0.38 * smooth(0, 25, elev));
    // the fiery undersides of a Vancouver sunset (VIBES 31, 35, 36): hot pink-magenta on vivid evenings, peach in the morning
    const vv = SKY_LOOK.vivid.value; _pink.setRGB(1.0, 0.42 - 0.1 * (vv - 1) + 0.12 * SKY_LOOK.morn.value, 0.32 + 0.16 * (vv - 1));
    _c.lerp(_pink, Math.min(0.85, smooth(9, -3, elev) * 0.55 * vv));
  } else { U.uSunD.value.copy(moonDir.y > 0 ? moonDir : sunDir); I = moonDir.y > 0 ? 0.6 * moonInfo.lit * smooth(0, 0.2, moonDir.y) : 0; _c.copy(_moon); }
  const gold = SKY_LOOK.gold.value;
  CU.uSunC.value.set(_c.r, _c.g, _c.b).multiplyScalar(I / Math.PI * TUNE.sun * (1 + 1.1 * gold));   // low sun: the direct light dominates (glowing undersides)
  const amb = hemi.intensity / Math.PI * TUNE.amb * (1 - 0.5 * gold), dusk = SKY_LOOK.dusk.value;
  CU.uAmbC.value.set(hemi.color.r, hemi.color.g, hemi.color.b).multiplyScalar(amb).add(_v.set(0.35, 0.16, 0.22).multiplyScalar(dusk * 0.25));
  const dc = Math.hypot(cam.position.x, cam.position.z - 2000);
  CU.uGlow.value.set(0.9, 0.55, 0.3).multiplyScalar(0.045 * (G.night || 0) * (1 - smooth(18000, 45000, dc)));   // orange city glow on night clouds
  const fc = scene.fog.color; CU.uFogC.value.set(fc.r, fc.g, fc.b); CU.uFogD.value = scene.fog.density;
  CU.uRayOut.value = (G.settings?.quality || 'high') === 'high' ? 1 : 0;
  // sun rays: daytime, sun in front of you, broken cloud
  _v.copy(cam.position).addScaledVector(sunDir, 1e5).project(cam);
  const broken = Math.min(1, Math.max(cur.cu * 2.2, cur.st > 0.2 && cur.st < 0.92 ? 1 : 0)) * (1 - (G.wet || 0) * 0.7);
  CU.uRays.value = elev > -1 && _v.z < 1 && Math.abs(_v.x) < 1.6 && Math.abs(_v.y) < 1.6 ? broken * smooth(-1, 4, elev) : 0;
  CU.uSunUV.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
  // draw the clouds into the small picture (a nested render, like three's Reflector does)
  const old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
  r.setRenderTarget(rt); r.render(marchScene, marchCam); r.setRenderTarget(old); r.autoClear = ac;
};

export const _clouds = { SHADOW, densityCPU, TUNE, U, CU, cur, LOOK, SHAPE, LENS, HM, comp, noiseMs, get rt() { return rt; }, QUAL };
