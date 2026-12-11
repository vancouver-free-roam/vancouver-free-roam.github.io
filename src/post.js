// Picture polish: a soft glow (bloom) on bright things (lit windows, street lamps, neon, the sun on the water), stronger
// at night. Bloom only on "high" graphics quality. (Clouds live in clouds.js.)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G, renderer, scene, camera, sun, R, SKY_LOOK } from './core.js';
import { updateClouds } from './clouds.js';

let composer = null, bloom = null;
function setup() {
  // 4× MSAA in the composer's render target: without it, High quality (the only one with bloom) lost the canvas's own
  // antialiasing and every building edge, pole and wire had staircase "jaggies" (a big part of the cheap-game look)
  const rt = new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  // (GTAO ambient occlusion was tried: it looked nice but cost ~40% of the frame rate, because it re-draws the whole city)
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.25, 0.45, 0.82); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  addEventListener('resize', () => composer.setSize(innerWidth, innerHeight));
}
export function renderWorld() {
  if ((G.settings?.quality || 'high') !== 'high') { renderer.render(scene, camera); return; }
  if (!composer) setup();
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
  const n = G.night || 0; bloom.strength = 0.12 + 0.54 * n * (1 - 0.75 * SKY_LOOK.gold.value); bloom.threshold = 1.4 - 0.72 * n; bloom.radius = 0.4 + 0.2 * n;
  // (by day only really bright things glow: the sun, sun glints. A lower threshold made the whole bright sky bloom into a white haze over everything)
  composer.render();
}

// For the shader warm-up (main.js warmShaders): on High the world is drawn into the composer's off-screen target, and
// three.js builds slightly different shaders for off-screen targets (no tone mapping, linear colour), so the warm-up has
// to compile with an off-screen target set. Any half-float target gives the same shaders. Null = draws to the screen.
let warmRT = null;
export function warmTarget() { if ((G.settings?.quality || 'high') !== 'high') return null; return warmRT || (warmRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })); }

// ---------- clouds ----------
// The old flat cumulus sprites and mountain wisps were replaced by real volumetric clouds (clouds.js): puffy cumulus,
// grey decks, low cloud on the North Shore slopes and cirrus, all lit by the sun. main.js still calls updateCumulus.
export function updateCumulus(dt) { updateClouds(dt); }
