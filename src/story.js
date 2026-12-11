// Story system: in-engine cutscenes, branching choices remembered in the save, and phone calls between chapters.
// Cutscene = an async script: `await cutscene(async S => { const a = S.actor(LOOK, x, z); S.shot({ two: [a, S.me] }); await S.say('Name', 'line'); })`.
// Space / Esc skips (the script then runs instantly to the end). window.__skipCutscenes = true skips them all (playtest).
import * as THREE from 'three';
import { G, tapped } from './core.js';
import { walkY } from './city.js';
import { makeHuman } from './people.js';
import { player } from './player.js';
import { ui } from './ui.js';
import { sfx } from './sound.js';

// ---------- remembered story state ----------
export const STORY = { flags: {}, calls: [], heard: [] };
export const flag = (k, d) => (k in STORY.flags ? STORY.flags[k] : d);
export const setFlag = (k, v) => { STORY.flags[k] = v; };
export const addFlag = (k, n = 1) => { STORY.flags[k] = (STORY.flags[k] || 0) + n; };
export const storySave = () => ({ flags: STORY.flags, calls: STORY.calls.map(c => ({ id: c.id, at: c.at })), heard: STORY.heard });
export function storyLoad(s) {
  STORY.flags = { ...(s?.flags || {}) }; STORY.heard = [...(s?.heard || [])]; STORY.calls = [];
  for (const c of s?.calls || []) if (CALLS[c.id]) STORY.calls.push({ id: c.id, at: 20 });   // pending calls ring soon after loading
}
export const adult = () => G.settings?.adult !== false;
export const A = (grown, clean) => (adult() ? grown : clean);   // grown-up line with a clean fallback

// ---------- DOM: letterbox, subtitles, fade ----------
const css = `#csTop,#csBot{position:fixed;left:0;right:0;height:0;background:#000;z-index:60;transition:height .45s ease;pointer-events:none}
#csTop{top:0}#csBot{bottom:0}.cs-on #csTop,.cs-on #csBot{height:11vh}
#csSub{position:fixed;left:50%;bottom:13vh;transform:translateX(-50%);max-width:min(860px,90vw);text-align:center;z-index:61;font:600 20px/1.35 system-ui,sans-serif;color:#fff;text-shadow:0 2px 6px #000,0 0 2px #000;pointer-events:none;opacity:0;transition:opacity .2s}
#csSub b{display:block;font-size:14px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:3px}
#csFade{position:fixed;inset:0;background:#000;opacity:0;z-index:62;pointer-events:none}
#csSkip{position:fixed;right:18px;bottom:3vh;z-index:63;font:12px system-ui;color:#bbb;pointer-events:none;display:none}.cs-on #csSkip{display:block}
#csTitle{position:fixed;left:0;right:0;top:38%;text-align:center;z-index:61;color:#fff;font:700 38px Georgia,serif;text-shadow:0 3px 10px #000;opacity:0;transition:opacity .6s;pointer-events:none}
#csTitle small{display:block;font:500 15px system-ui;letter-spacing:.3em;text-transform:uppercase;color:#ffd45c;margin-bottom:8px}
.cs-on #hud,.cs-on #minimap,.cs-on #objective,.cs-on #prompt{visibility:hidden}`;
let dom = null;
function ensureDom() {
  if (dom) return dom;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const mk = id => { const d = document.createElement('div'); d.id = id; document.body.appendChild(d); return d; };
  dom = { top: mk('csTop'), bot: mk('csBot'), sub: mk('csSub'), fade: mk('csFade'), skip: mk('csSkip'), title: mk('csTitle') };
  dom.skip.textContent = 'SPACE / ESC  skip ▸▸';
  return dom;
}

// ---------- cutscenes ----------
let S = null;   // the running scene
export const cutsceneOn = () => !!S;
const SPEAKER_COL = ['#ffd45c', '#7ad9ff', '#ff8fb1', '#9be37a', '#d6a8ff', '#ffb26b'];

class Actor {
  constructor(look, x, z, yaw, name) {
    this.h = makeHuman(look); this.x = x; this.z = z; this.yaw = yaw; this.name = name;
    this.tx = null; this.speed = 1.5; this.g = null; this.gT = 0; this.y = walkY(x, z);
    this.h.st.kind = 'walk'; this.h.st.amp = 0;
  }
  walkTo(x, z, speed = 1.5) { this.tx = x; this.tz = z; this.speed = speed; return this; }
  face(t) { const tx = t.x ?? t[0], tz = t.z ?? t[1]; this.faceT = Math.atan2(-(tx - this.x), -(tz - this.z)); return this; }
  gesture(kind = 'wave', sec = 2) { this.g = kind; this.gT = sec; return this; }
  step(dt) {
    const st = this.h.st;
    if (this.tx !== null) {
      const dx = this.tx - this.x, dz = this.tz - this.z, d = Math.hypot(dx, dz);
      if (d < 0.15) { this.tx = null; } else {
        const s = Math.min(d, this.speed * dt); this.x += dx / d * s; this.z += dz / d * s; this.faceT = Math.atan2(-dx, -dz);
        st.kind = 'walk'; st.amp = Math.min(0.75, 0.32 * this.speed); st.phase += dt * this.speed * 3.6;
      }
    }
    if (this.tx === null) {
      if (this.gT > 0) { this.gT -= dt; st.kind = this.g; st.amp = 0; st.phase += dt * 3; }
      else { st.kind = 'stand'; st.amp = 0; }
    }
    if (this.faceT !== undefined) { let d = this.faceT - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 6); }
    this.y += (walkY(this.x, this.z, this.y + 1) - this.y) * Math.min(1, dt * 10);
    this.h.grp.position.set(this.x, this.y, this.z); this.h.grp.rotation.set(0, this.yaw, 0); this.h.pose(dt);
  }
  remove() { this.h.grp.parent?.remove(this.h.grp); }
}
// the player as an actor (moves the real player, so nothing pops when the scene ends)
const ME = {
  get x() { return player.x; }, get z() { return player.z; }, get y() { return player.y; }, name: 'You',
  face(t) { const tx = t.x ?? t[0], tz = t.z ?? t[1]; this.faceT = Math.atan2(-(tx - player.x), -(tz - player.z)); return this; },
  walkTo() { return this; }, gesture() { return this; },
  step(dt) { if (this.faceT !== undefined && !player.vehicle) { let d = this.faceT - player.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); player.yaw += d * Math.min(1, dt * 6); } },
};

function makeScene() {
  const sc = {
    t: 0, waits: [], actors: [], shotDef: null, shotT: 0, cut: true, skipped: false, me: ME, speakers: {},
    wait(sec) { if (sc.skipped || sec <= 0) return Promise.resolve(); return new Promise(res => sc.waits.push({ until: sc.t + sec, res })); },
    actor(look, x, z, yaw = 0, name = '') { const a = new Actor(look, x, z, yaw, name); sc.actors.push(a); a.step(0); return a; },
    // a spot `ahead` m in front of the player and `side` m to the right
    rel(ahead, side = 0) { const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw); return { x: player.x + fx * ahead - fz * side, z: player.z + fz * ahead + fx * side }; },
    shot(def) { sc.shotDef = def; sc.shotT = 0; sc.cut = true; },
    async say(name, text, sec) {
      if (sc.skipped) return;
      const d = ensureDom(); if (!(name in sc.speakers)) sc.speakers[name] = SPEAKER_COL[Object.keys(sc.speakers).length % SPEAKER_COL.length];
      d.sub.innerHTML = `<b style="color:${sc.speakers[name]}">${name}</b>${text}`; d.sub.style.opacity = 1;
      const a = sc.actors.find(a => a.name === name); if (a && a.tx === null && !a.gT) a.gesture('wave', 0.6);
      await sc.wait(sec ?? Math.min(6.5, Math.max(2.2, text.length * 0.052 + 1)));
      if (!sc.skipped) d.sub.style.opacity = 0;
    },
    async fade(to, sec = 0.6) {
      const d = ensureDom(); if (sc.skipped) { d.fade.style.opacity = 0; return; }
      const from = +d.fade.style.opacity || 0; const t0 = sc.t;
      sc.fadeAnim = { from, to, t0, sec }; await sc.wait(sec);
    },
    async title(small, big, sec = 2.6) { const d = ensureDom(); if (sc.skipped) return; d.title.innerHTML = `<small>${small}</small>${big}`; d.title.style.opacity = 1; await sc.wait(sec); d.title.style.opacity = 0; },
    skip() { if (sc.skipped) return; sc.skipped = true; for (const w of sc.waits) w.res(); sc.waits = []; const d = ensureDom(); d.sub.style.opacity = 0; d.title.style.opacity = 0; d.fade.style.opacity = 0; },
  };
  return sc;
}

// play one cutscene. opts.keep = actors that stay after the scene (returned from fn) are not removed.
export async function cutscene(fn) {
  if (S) return;   // never two at once
  const d = ensureDom(); const sc = makeScene(); S = sc;
  const prev = { freeze: player.freeze, noJump: player.noJump };
  player.freeze = true; player.noJump = true; G.cutscene = true;
  for (const k in G.keys) G.keys[k] = false;
  if (window.__skipCutscenes) sc.skipped = true;
  document.body.classList.add('cs-on');
  let keep = null;
  try { keep = await fn(sc); }
  catch (e) { console.error('cutscene', e); }
  finally {
    for (const a of sc.actors) if (!(keep && (keep === a || (Array.isArray(keep) && keep.includes(a))))) a.remove();
    document.body.classList.remove('cs-on'); d.sub.style.opacity = 0; d.title.style.opacity = 0; d.fade.style.opacity = 0;
    player.freeze = prev.freeze; player.noJump = prev.noJump; G.cutscene = false; S = null;
  }
  return keep;
}

// camera, called from main.js after the other camera modules
const _p = new THREE.Vector3(), _l = new THREE.Vector3(), _cp = new THREE.Vector3(), _cl = new THREE.Vector3();
const head = a => _l.set(a.x, (a.y ?? walkY(a.x, a.z)) + 1.55, a.z);
function shotPose(def, t) {
  if (def.two) {   // over the shoulder of a, looking at b
    const [a, b] = def.two, ay = (a.y ?? 0), dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, sd = def.side ?? 1;
    _p.set(a.x - ux * 1.4 + uz * 0.7 * sd, ay + 1.78, a.z - uz * 1.4 - ux * 0.7 * sd);
    head(b); _l.y -= 0.1; return;
  }
  if (def.close) { const a = def.close, ay = a.y ?? 0, f = a.yaw ?? 0, fx = -Math.sin(f), fz = -Math.cos(f), s = def.side ?? 0.5, dd = def.d ?? 2.0; _p.set(a.x + fx * dd + fz * s, ay + 1.6, a.z + fz * dd - fx * s); head(a); return; }
  if (def.wide) {   // slow push-in on a group from 9 m
    const c = def.wide, ang = (def.a ?? 0.6) + t * (def.w ?? 0.04), r = (def.r ?? 9) - t * 0.25, cy = c.y ?? walkY(c.x, c.z);
    _p.set(c.x + Math.sin(ang) * r, cy + (def.h ?? 3.2), c.z + Math.cos(ang) * r); _l.set(c.x, cy + 1.3, c.z); return;
  }
  if (def.orbit) { const c = def.orbit, ang = (def.a ?? 0) + t * (def.w ?? 0.18), r = def.r ?? 30, cy = c.y ?? walkY(c.x, c.z); _p.set(c.x + Math.sin(ang) * r, cy + (def.h ?? 15), c.z + Math.cos(ang) * r); _l.set(c.x, cy + (def.lh ?? 4), c.z); return; }
  if (def.pan) { const [f, to] = def.pan, k = Math.min(1, t / (def.dur || 6)), e = k * k * (3 - 2 * k); _p.set(f[0] + (to[0] - f[0]) * e, f[1] + (to[1] - f[1]) * e, f[2] + (to[2] - f[2]) * e); _l.set(...def.look); return; }
}
export function storyCamera(camera, dt) {
  const sc = S; if (!sc) return;
  if (!sc.skipped && (tapped('Space') || tapped('Escape'))) sc.skip();
  sc.t += dt; sc.shotT += dt;
  for (let i = sc.waits.length - 1; i >= 0; i--) if (sc.t >= sc.waits[i].until) { const w = sc.waits.splice(i, 1)[0]; w.res(); }
  for (const a of sc.actors) a.step(dt); ME.step(dt);
  if (sc.fadeAnim && dom) { const f = sc.fadeAnim, k = Math.min(1, (sc.t - f.t0) / f.sec); dom.fade.style.opacity = f.from + (f.to - f.from) * k; if (k >= 1) sc.fadeAnim = null; }
  if (!sc.shotDef || sc.skipped) return;
  shotPose(sc.shotDef, sc.shotT);
  const gy = walkY(_p.x, _p.z, _p.y + 2); if (_p.y < gy + 0.6) _p.y = gy + 0.6;   // never under the ground
  if (sc.cut) { _cp.copy(_p); _cl.copy(_l); sc.cut = false; }
  else { const k = Math.min(1, dt * 5); _cp.lerp(_p, k); _cl.lerp(_l, k); }
  camera.position.copy(_cp); camera.lookAt(_cl);
}

// ---------- choices ----------
// choose(name, text, [{ t: 'label', set: { key: value }, add: { key: n }, karma, money, say: 'reply toast' }]) → index
export async function choose(name, text, opts, { timed = 0, def = opts.length - 1 } = {}) {
  let timer = null;
  if (timed > 0) {
    const end = performance.now() + timed * 1000;
    timer = setInterval(() => {
      const left = Math.max(0, (end - performance.now()) / 1000); const el = document.getElementById('dtext'); if (!el) return;
      let c = el.querySelector('.csCount'); if (!c) { c = document.createElement('div'); c.className = 'csCount'; c.style.cssText = 'margin-top:8px;color:#ffd45c;font-weight:700'; el.appendChild(c); }
      c.textContent = `⏱️ ${left.toFixed(1)} s`; if (left <= 0) { clearInterval(timer); document.querySelectorAll('#dbtns button')[def]?.click(); }
    }, 100);
  }
  const i = await ui.dialog(name, text, opts.map(o => o.t)); if (timer) clearInterval(timer);
  const o = opts[i] || {};
  for (const k in o.set || {}) setFlag(k, o.set[k]);
  for (const k in o.add || {}) addFlag(k, o.add[k]);
  if (o.karma) player.karma += o.karma; if (o.money) player.money += o.money;
  if (o.say) ui.toast(o.say[0], o.say[1] || '', 3200);
  return i;
}

// ---------- phone calls between chapters ----------
let CALLS = {};
export function registerCalls(c) { CALLS = c; }
export function queueCall(id, after = 45) { if (!CALLS[id] || STORY.heard.includes(id) || STORY.calls.some(c => c.id === id)) return; STORY.calls.push({ id, at: after }); }
let ringing = null;
export function updateStory(dt, busy) {
  if (ringing || S || G.dialogOpen || window.__skipCutscenes) return;   // (the mission tester switches calls off too)
  for (const c of STORY.calls) c.at -= dt;
  if (busy) return;
  const c = STORY.calls.find(c => c.at <= 0); if (!c) return;
  const call = CALLS[c.id]; STORY.calls = STORY.calls.filter(x => x !== c);
  if (call.when && !call.when()) { STORY.heard.push(c.id); return; }
  ringing = c.id; sfx.chime?.(); ui.toast('📱 Incoming call', call.from, 2500);
  (async () => {
    try {
      const pick = await ui.dialog('📱 ' + call.from, '<i>ring ring…</i> ' + (call.preview || ''), ['Answer', 'Decline']);
      if (pick === 1) { ui.toast('📱 Call declined', call.declined || `${call.from} left a voicemail. You'll feel guilty later.`, 3000); if (call.onDecline) call.onDecline(); }
      else await call.run();
    } finally { STORY.heard.push(c.id); ringing = null; }
  })();
}
