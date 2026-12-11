// The page: Egon walking on the spot. Two ways to shape his walk (World):
//   "Pose with fingers" (card #316): handles on his paws, body, chest, head and tail; every pose is a key on the
//     timeline over one step (rig.js does the maths, the same file bake.mjs uses for the game);
//   "Sliders" (card #315): the walk from numbers (walk.js).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { SLIDERS, defaults, toText, fromText, makeSkeleton, pose, loopSeconds, speed } from "./walk.js";
import * as Rig from "./rig.js";
import { makeVideo } from "./video.js";
import * as Bn from "./bones.js";
import * as Rg from "./rigedit.js";
import * as My from "./myrig.js";

const $ = (id) => document.getElementById(id);
// as an app on the iPad's home screen: every file kept for use without internet (sw.js). Where that is not allowed
// (inside another page) it quietly does nothing.
// updates arrive by themselves (Planning's wish 2026-12-10): when a newer copy has been fetched and taken over, the
// open app reloads once with it, so she never has to close and reopen twice. The very first visit does not reload.
try {
  if ("serviceWorker" in navigator) {
    const hadOne = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadOne || reloaded) return;
      reloaded = true;
      // just opened: reload at once. Later (she may be working, a film may be loaded): a button, she taps when ready
      if (performance.now() < 15000) { location.reload(); return; }
      const b = document.createElement("button");
      b.id = "newVersion"; b.textContent = "New version - tap to update";
      b.addEventListener("click", () => location.reload());
      document.body.appendChild(b);
    });
    navigator.serviceWorker.register("./sw.js").then((r) => {
      r.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
    }).catch(() => {});
  }
} catch (e) { /* fine */ }
const query = new URLSearchParams(location.search);
const KEY = "egon_walk_v1", KEY2 = "egon_walk_v2", KEYMODE = "egon_walk_mode", KEYB = "egon_bones_v1", KEYR = "egon_rig_v1",
      KEYM = "egon_mine_v1", KEYBOUND = "egon_rig_bound_v1", KEYWHOSE = "egon_whose";
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
                set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* fine without */ } } };

// ---- the slider walk (#315) ----
let walk = defaults("film");
try { const s = store.get(KEY); if (s) walk = fromText(s); } catch (e) { /* start fresh */ }
const remember = () => store.set(KEY, toText(walk));

// ---- which tab ----
let mode = query.get("mode") || store.get(KEYMODE) || "pose";
if (query.get("walk")) mode = query.get("walk").startsWith("EGONRIG1") ? "rig" : query.get("walk").startsWith("EGONMINE1") ? "bones" : query.get("walk").startsWith("EGONBONES1") ? "bones" : query.get("walk").startsWith("EGONWALK2") ? "pose" : "sliders";
if (query.get("walk") && mode === "sliders") walk = fromText(query.get("walk"));
function setMode(m) {
  mode = m;
  const flatNow = (k) => k === "bones" || k === "rig";
  const was = document.body.classList.contains("mode-bones") || document.body.classList.contains("mode-rig");
  document.body.classList.remove("mode-pose", "mode-sliders", "mode-bones", "mode-rig");
  document.body.classList.add("mode-" + m);
  $("tabPose").classList.toggle("on", m === "pose");
  $("tabSliders").classList.toggle("on", m === "sliders");
  $("tabBones").classList.toggle("on", m === "bones");
  $("tabRig").classList.toggle("on", m === "rig");
  store.set(KEYMODE, m);
  // the Bones view (#329): the Egon of the game with his bones as shapes, seen flat; the old Egon and his bubbles away
  // the Rig view (#329 step 2a): the same body standing still, with HER bones on it
  if (egon) egon.visible = !flatNow(m);
  showFlat();
  if (m !== "rig") { rTool = "pick"; RV.ghost = null; }
  if (m === "rig") setPlaying(false);
  if (flatNow(m) !== was) { lens(flatNow(m)); view("side"); }
  if (flatNow(m)) { for (const h of HANDLES) if (h.el) h.el.style.display = "none"; loadBones(); }
  if (sk) { showInfo(); drawTimeline(); refreshButtons(); }
}
$("tabBones").addEventListener("click", () => setMode("bones"));
$("tabRig").addEventListener("click", () => setMode("rig"));
$("tabPose").addEventListener("click", () => setMode("pose"));
$("tabSliders").addEventListener("click", () => setMode("sliders"));

// ---- the scene ----
const stage = $("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: query.has("shot") });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
renderer.setClearColor(0x2b3134, 1);    // the background (drawn in layers, #317)
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.38, 0);
controls.enableDamping = true;
controls.minDistance = 0.6; controls.maxDistance = 8;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
scene.add(new THREE.HemisphereLight(0xfff4e0, 0x59614a, 2.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2, 4, 3);
scene.add(sun);
scene.traverse((o) => { if (o.isLight) o.layers.enableAll(); });
const film = makeVideo({ stage, renderer, controls });     // #317: a film of a real dog to pose over
const B = Bn.makeBonesView({ THREE, scene, camera, renderer, stage });    // #329: the Bones view
let bLoading = false;
const RV = Rg.makeRigView({ THREE, scene, camera, stage, layer: B.LAYER });    // #329 step 2a: her own bones
// #329 step 2b: the Bones view poses either the game's Egon or Egon on HER bones (bound in the Rig view)
const M = My.makeMineView({ THREE, scene, camera, stage, layer: B.LAYER });
let whose = store.get(KEYWHOSE) === "mine" ? "mine" : "game";
const mineOn = () => whose === "mine" && M.ready;
const who = () => (mineOn() ? "mine" : "game");
const A = () => (mineOn() ? M : B);                    // the skeleton the Bones view shows now
const docs = { game: null, mine: null }, stacks = { game: [[], []], mine: [[], []] };
const BD = { get d() { return docs[who()]; }, set d(v) { docs[who()] = v; } };
const bU = () => stacks[who()][0], bR = () => stacks[who()][1];
const emptyDoc = () => ({ v: 2, frames: 26, g: false, ch: {} });
function showFlat() {
  const fl = mode === "bones" || mode === "rig", mn = mode === "bones" && mineOn();
  B.show(fl && !mn, mode === "bones" && !mn);
  M.show(mn);
  RV.show(mode === "rig");
  document.body.classList.toggle("mine", mineOn());
}
const rUndo = [], rRedo = [];
let rTool = "pick";                  // pick | add | extrude | parent
let snapOn = store.get("egon_snap") !== "0";        // "Connect joints that are close" (her choice, on at first)
const inRig = () => mode === "rig";

// the ground: stripes across and lines along, moving under him as fast as his planted paws go back
const TILE = 0.5;
const cv = document.createElement("canvas");
cv.width = cv.height = 256;
const g2 = cv.getContext("2d");
g2.fillStyle = "#58664a"; g2.fillRect(0, 0, 256, 256);
g2.fillStyle = "#6c7b5b"; g2.fillRect(0, 0, 256, 128);
g2.strokeStyle = "#cfd8b0"; g2.lineWidth = 4;
g2.beginPath(); g2.moveTo(0, 2); g2.lineTo(256, 2); g2.moveTo(128, 0); g2.lineTo(128, 256); g2.stroke();
const groundTex = new THREE.CanvasTexture(cv);
groundTex.colorSpace = THREE.SRGBColorSpace;
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
groundTex.repeat.set(8 / TILE / 2, 8 / TILE / 2);
groundTex.anisotropy = 8;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshLambertMaterial({ map: groundTex }));
ground.rotation.x = -Math.PI / 2;
ground.layers.set(1);              // drawn first, so the film (#317) can lie over the ground and under Egon
scene.add(ground);

const VIEWS = { side: [2.6, 0.55, 0.05], front: [0, 0.55, 2.6], above: [0.01, 3.2, 0.2], angle: [1.9, 1.05, 1.9] };
// a flat picture (as Blender's side view) for the Bones view: a long lens from far away
const FLAT = Math.tan(17.5 * Math.PI / 180) / Math.tan(2 * Math.PI / 180);
let flat = false;
function lens(on) {
  flat = on;
  camera.fov = on ? 4 : 35;
  controls.minDistance = on ? 0.6 * FLAT : 0.6; controls.maxDistance = on ? 8 * FLAT : 8;
  camera.far = on ? 200 : 50;
  camera.updateProjectionMatrix();
}
function view(name) {
  // flat: from far away, and the side and front views level with him (the ground is a line, as in Blender)
  const src = flat && (name === "side" || name === "front") ? (name === "side" ? [2.2, 0.38, 0] : [0, 0.38, 2.2]) : VIEWS[name];
  const v = src.map((x, i) => (flat ? (x - [0, 0.38, 0][i]) * FLAT + [0, 0.38, 0][i] : x));
  camera.position.set(v[0], v[1], v[2]);
  controls.target.set(0, 0.38, 0);
  controls.update();
  document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === name));
}
document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => view(b.dataset.view)));
view(query.get("view") || "side");
if (query.get("target")) { controls.target.set(...query.get("target").split(",").map(Number)); controls.update(); }
if (query.get("dist")) { const d = +query.get("dist"); camera.position.sub(controls.target).setLength(d).add(controls.target); controls.update(); }

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  drawTimeline();
}
window.addEventListener("resize", resize);

// ---- Egon ----
let sk = null, bones = {}, egon = null, ghosts = [];
const loader = new GLTFLoader();
// (Planning, #315) The page host serves no .glb: there the model comes as base64 text (egon_glb.txt); on the PC the .glb itself.
const loadEgon = (ok, bad) => {
  if (query.get("model")) return loader.load(query.get("model"), ok, undefined, bad);
  fetch("./egon_glb.txt").then((r) => r.ok ? r.text() : Promise.reject(new Error("no text model")))
    .then((t) => { const b = atob(t.trim()); const u = new Uint8Array(b.length);
      for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); loader.parse(u.buffer, "", ok, bad); })
    .catch(() => loader.load("./egon.glb", ok, undefined, bad));
};
loadEgon((gltf) => {
  egon = gltf.scene;
  sk = Rig.prepare(makeSkeleton(gltf.parser.json));
  egon.traverse((o) => {
    const a = gltf.parser.associations.get(o);
    if (a && a.nodes !== undefined && sk.restR[a.nodes]) bones[a.nodes] = o;
    if (o.isMesh) {
      o.frustumCulled = false;
      for (const m of [].concat(o.material)) { if ("metalness" in m) { m.metalness = 0; m.roughness = 0.85; } }
    }
  });
  scene.add(egon);
  makeGhosts();
  makeBoneLines();
  startPosing();
  $("loading").remove();
  resize();
  if (query.get("check")) check(gltf);
}, (err) => { $("loading").textContent = "Egon could not be loaded: " + (err && err.message || err); console.error(err); });

// the Egon of the game for the Bones view: fetched the first time that view is opened
function loadBones() {
  if (B.ready || bLoading) return;
  bLoading = true;
  const ok = (gltf) => {
    B.start(gltf);
    let text = query.get("walk") && query.get("walk").startsWith("EGONBONES1") ? query.get("walk") : store.get(KEYB);
    try { docs.game = text ? Bn.fromText(text) : null; } catch (e) { docs.game = null; }
    if (!docs.game) docs.game = B.fromClip("stand", 2, true);
    try { const t = store.get(KEYM); docs.mine = t ? Bn.fromText(t) : null; } catch (e) { docs.mine = null; }
    for (const n of B.clipNames) {
      const lab = { stand: "Standing still", walk: "His walk in the game", trot: "His trot", run: "His run", sit: "Sitting", bark: "Barking" }[n];
      if (!lab) continue;
      const b = document.createElement("button");
      b.textContent = lab;
      b.addEventListener("click", () => {
        const d = B.fromClip(n, 2, n === "stand");
        change(() => { BD.d = mineOn() ? toMine(d, M.sk) : d; });
        phase = 0; setPlaying(false); A().picked = null; refreshButtons(); drawTimeline();
      });
      $("bStart").appendChild(b);
    }
    RV.setBodies(B.meshes);
    const rtext = query.get("walk") && query.get("walk").startsWith("EGONRIG1") ? query.get("walk") : store.get(KEYR);
    try { if (rtext) RV.rig = Rg.fromText(rtext); } catch (e) { /* start empty */ }
    if (query.get("bone")) B.picked = query.get("bone");
    if (query.has("more")) B.more = true;
    showFlat();
    docChanged(false);
    const mw = query.get("walk") && query.get("walk").startsWith("EGONMINE1") ? query.get("walk") : null;
    if (mw) loadMine(mw);
    else if (whose === "mine" && store.get(KEYBOUND)) bindSkin(store.get(KEYBOUND), false);
  };
  const bad = (err) => { say("The Egon of the game could not be loaded: " + (err && err.message || err)); bLoading = false; };
  fetch("./egon_shepherd_glb.txt").then((r) => r.ok ? r.text() : Promise.reject(new Error("no text model")))
    .then((t) => { const b = atob(t.trim()); const u = new Uint8Array(b.length);
      for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); loader.parse(u.buffer, "", ok, bad); })
    .catch(() => loader.load("./egon_shepherd.glb", ok, undefined, bad));
}
const inBones = () => mode === "bones";
// the game's names -> the names "Put the bones in for me" gives (and Blender's .L / .R)
const nice = (n) => {
  const m = /^(Front|Hind)_(Upper|Lower|Pastern)_([LR])$/.exec(n);
  if (m) return m[1] + " " + { Upper: "upper leg", Lower: "lower leg", Pastern: "paw" }[m[2]] + "." + m[3];
  return { Neck1: "Neck", Tail1: "Tail" }[n] || n.replace(/_([LR])$/, ".$1");
};
// a walk of the game's Egon on her bones: by name; what she has no bone for is left out
function toMine(d, sk2) {
  const out = { v: 2, frames: d.frames, g: false, ch: {} };
  for (const ch in d.ch) {
    const k = ch.indexOf(":"), n = nice(ch.slice(k + 1));
    if (sk2.byName[n] === undefined) continue;
    if (ch.startsWith("pos:") && !sk2.movers.has(n)) continue;
    out.ch[ch.slice(0, k + 1) + n] = d.ch[ch];
  }
  return out;
}
// "Parent with automatic weights": his skin on the bones of the Rig view (or of `text`), then the Bones view poses them
let skinsAtRest = null, binding = false;
async function bindSkin(text, open = true) {
  if (!B.ready || binding) return;
  const rig = Rg.fromText(text || Rg.toText(RV.rig));
  if (!rig.bones.length) return say("There are no bones yet: draw some first, or tap Put the bones in for me.");
  binding = true;
  say("Binding the skin to " + rig.bones.length + " bones ...");
  $("rBind").disabled = true;
  await new Promise((r) => setTimeout(r, 30));
  try {
    if (!skinsAtRest) { B.frame(REST, 0); skinsAtRest = B.meshes.map((m) => My.restSkin(THREE, m)); }
    const t0 = performance.now();
    const w = await My.bind(rig, skinsAtRest, (i, n) => { say("Binding the skin: bone " + (i + 1) + " of " + n + " ..."); return new Promise((r) => setTimeout(r, 0)); });
    const was = who();
    M.start(rig, Rg.toText(rig), skinsAtRest, w);
    store.set(KEYBOUND, M.text);
    // her keys stay for the bones that are still there by name
    const d = docs.mine || emptyDoc();
    for (const ch in d.ch) if (M.sk.byName[ch.slice(ch.indexOf(":") + 1)] === undefined) delete d.ch[ch];
    docs.mine = d;
    whose = "mine"; store.set(KEYWHOSE, whose);
    if (was !== "mine") stacks.mine = [[], []];
    const none = rig.bones.filter((b, i) => !w.holds[i]).map((b) => b.name);
    console.log("BOUND " + rig.bones.length + " bones, " + w.cubes + " cubes of " + (w.cube * 100).toFixed(1) + " cm, " + Math.round(performance.now() - t0) + " ms");
    if (open) setMode("bones"); else { showFlat(); docChanged(false); }
    say("The skin is bound to your " + rig.bones.length + " bones. Tap a bone and drag to pose it."
      + (none.length ? " (No skin went to: " + none.join(", ") + ".)" : ""));
  } catch (e) { console.error(e); say("The skin could not be bound: " + (e && e.message || e)); }
  binding = false;
  refreshButtons();
}
function setWhose(w) {
  if (w === "mine" && !M.ready) {
    if (store.get(KEYBOUND)) { bindSkin(store.get(KEYBOUND)); return; }
    say("You have no skeleton of your own yet: make one in the Rig tab and tap Bind the skin.");
    setMode("rig");
    return;
  }
  whose = w; store.set(KEYWHOSE, w);
  setPlaying(false); phase = 0;
  showFlat(); docChanged(false); drawTimeline();
}
// her skeleton and its keys in one text (EGONMINE1): the rig and the walk
const mineText = () => "EGONMINE1 " + JSON.stringify({ rig: M.text, walk: Bn.toText(docs.mine || emptyDoc()) });
function loadMine(text) {
  let o;
  try { o = JSON.parse(String(text).trim().slice(10)); } catch (e) { throw new Error("The text is cut off or changed: copy it again, whole."); }
  const r = Rg.fromText(o.rig), d = Bn.fromText(o.walk);
  RV.rig = r; RV.picked = -1; store.set(KEYR, Rg.toText(r));
  docs.mine = d; store.set(KEYM, Bn.toText(d));
  bindSkin(Rg.toText(r));
}
const cur = () => (inBones() ? BD.d : doc);              // the walk the timeline and the key buttons work on

function applyTo(map, out) {
  for (const j in map) {
    const r = out.R[j], p = out.T[j];
    map[j].quaternion.set(r[0], r[1], r[2], r[3]);
    map[j].position.set(p[0], p[1], p[2]);
  }
}
function apply(t) { const out = pose(sk, walk, t); applyTo(bones, out); return out; }

// ghosts: the pose one key before and one after, faint
function makeGhosts() {
  const nameToJ = {};
  for (const j in bones) nameToJ[bones[j].name] = j;
  for (const color of [0x7fc4ff, 0xff9fb6]) {
    const g = SkeletonUtils.clone(egon), map = {};
    g.traverse((o) => {
      if (o.isBone && nameToJ[o.name] !== undefined) map[nameToJ[o.name]] = o;
      if (o.isMesh) {
        o.frustumCulled = false;
        o.material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false });
        o.renderOrder = 2;
      }
    });
    g.visible = false;
    scene.add(g);
    ghosts.push({ g, map });
  }
}

// his bones as thin lines through the body
let boneLines = null;
function makeBoneLines() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(sk.joints.length * 6), 3));
  boneLines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xfff2cc, depthTest: false, transparent: true, opacity: 0.85 }));
  boneLines.renderOrder = 10;
  boneLines.frustumCulled = false;
  scene.add(boneLines);
}
function drawBones(WP) {
  const a = boneLines.geometry.attributes.position.array;
  let i = 0;
  for (const j of sk.joints) {
    // no line to Root (it sits on the ground under him: only a holder, as Blender does not draw it either)
    const p = sk.parent[j], A = WP[j], B = p >= 0 && p !== sk.byName.Root ? WP[p] : WP[j];
    a.set([B[0], B[1], B[2], A[0], A[1], A[2]], i); i += 6;
  }
  boneLines.geometry.attributes.position.needsUpdate = true;
}

// ---- time ----
let playing = !query.has("still"), rate = 1, phase = +(query.get("t") || 0), loops = 0;
const RATES = [1, 0.5, 0.25, 0.125, 1 / 16, 1 / 32];   // her wish 2026-12-10: three slower steps too
function setPlaying(p) { playing = p; $("play").textContent = playing ? "Pause" : "Play"; }
$("play").addEventListener("click", () => {
  setPlaying(!playing);
  if (!playing && mode !== "sliders" && cur()) phase = Rig.snap(cur(), phase);
});
$("rate").addEventListener("click", () => {
  rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
  $("rate").textContent = "Speed " + (rate === 1 ? "1x" : "1/" + Math.round(1 / rate));
});
$("scrub").addEventListener("input", () => { setPlaying(false); phase = $("scrub").value / 1000; });
setPlaying(playing);

// ---- the sliders (#315) ----
const rows = {};
function show() {
  for (const s of SLIDERS) {
    rows[s.key].input.value = walk[s.key];
    rows[s.key].val.textContent = s.k ? Math.round(walk[s.key] * 100) + "%" : (+walk[s.key]).toFixed(s.step < 0.01 ? 3 : s.step < 0.1 ? 2 : 1);
  }
  $("fromFilm").classList.toggle("on", walk.base === "film");
  $("fromSheet").classList.toggle("on", walk.base === "sheet");
  showInfo();
}
for (const s of SLIDERS) {
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = `<div class="lab"><span>${s.label}</span><span class="val"></span><button class="small">Reset</button></div>
    <input type="range" min="${s.min}" max="${s.max}" step="${s.step}">`;
  const input = row.querySelector("input"), val = row.querySelector(".val");
  input.addEventListener("input", () => { walk[s.key] = +input.value; show(); remember(); });
  row.querySelector("button").addEventListener("click", () => { walk[s.key] = defaults(walk.base)[s.key]; show(); remember(); });
  $("sliders").appendChild(row);
  rows[s.key] = { input, val };
}
$("fromFilm").addEventListener("click", () => { walk = defaults("film"); show(); remember(); });
$("fromSheet").addEventListener("click", () => { walk = defaults("sheet"); show(); remember(); });

// ---- posing with fingers (#316) ----
let doc = null, gInfo = { metresPerLoop: 0, speed: 0, slide: 0 };
let picked = null, turnMode = false, showBones = true, showGhosts = query.has("ghost"), everyBone = query.has("all");
const undoStack = [], redoStack = [];
let lastOut = null;

const HANDLES = [
  { id: "body", label: "Body", kind: "root", ch: ["root"] },
  { id: "hips", label: "Hips", kind: "hips", ch: ["root"] },
  { id: "chest", label: "Chest", kind: "chain", chain: "chest", ch: ["Spine_0", "Spine_1", "Spine_2", "Spine_3"].map((n) => "bone:" + n), turn: "Spine_3" },
  { id: "head", label: "Head", kind: "chain", chain: "head", ch: ["Head_0", "Head_1", "Head_2"].map((n) => "bone:" + n), turn: "Head_2" },
  { id: "tail", label: "Tail", kind: "chain", chain: "tail", ch: ["bone_23", "Tail_0", "Tail_1", "Tail_2", "Tail_3", "Tail_4"].map((n) => "bone:" + n), turn: "bone_23" },
  { id: "FL", label: "Front left", kind: "paw", side: "L", ch: ["paw:FL"] },
  { id: "FR", label: "Front right", kind: "paw", side: "R", ch: ["paw:FR"] },
  { id: "HL", label: "Hind left", kind: "paw", side: "L", ch: ["paw:HL"] },
  { id: "HR", label: "Hind right", kind: "paw", side: "R", ch: ["paw:HR"] },
  // the leg by itself (her wish 2026-12-10): a bubble on the wrist / hock; the paw stays where it is
  { id: "legFL", leg: "FL", label: "Front left leg", kind: "leg", side: "L", ch: ["paw:FL"] },
  { id: "legFR", leg: "FR", label: "Front right leg", kind: "leg", side: "R", ch: ["paw:FR"] },
  { id: "legHL", leg: "HL", label: "Hind left leg", kind: "leg", side: "L", ch: ["paw:HL"] },
  { id: "legHR", leg: "HR", label: "Hind right leg", kind: "leg", side: "R", ch: ["paw:HR"] },
  // the paw by itself (her wish 2026-12-10): a bubble in front of the toes, outside the leg; the leg stays still
  { id: "tipFL", leg: "FL", label: "Front left paw tip", kind: "tip", side: "L", ch: ["paw:FL"] },
  { id: "tipFR", leg: "FR", label: "Front right paw tip", kind: "tip", side: "R", ch: ["paw:FR"] },
  { id: "tipHL", leg: "HL", label: "Hind left paw tip", kind: "tip", side: "L", ch: ["paw:HL"] },
  { id: "tipHR", leg: "HR", label: "Hind right paw tip", kind: "tip", side: "R", ch: ["paw:HR"] },
  { id: "earL", label: "Left ear", kind: "bone", bone: "bone_8", side: "L", small: true },
  { id: "earR", label: "Right ear", kind: "bone", bone: "Head_3", side: "R", small: true },
];
const PLAIN = { bone_23: "Tail root", bone_29: "Left hip", bone_35: "Right hip", bone_8: "Left ear", Head_3: "Right ear",
                bone_10: "Jaw / snout", Head_0: "Neck (low)", Head_1: "Neck (high)", Head_2: "Head", Spine_0: "Back (hips)",
                Spine_1: "Back", Spine_2: "Back (middle)", Spine_3: "Chest" };

function handlePos(h, o) {
  const P = (n) => o.WP[sk.byName[n]];
  const up = (v, d) => [v[0], v[1] + d, v[2]];
  switch (h.id) {
    case "body": return up(P("Spine_2"), 0.1);
    case "hips": return up(P("Spine_0"), 0.07);
    case "chest": return P("Spine_3");
    case "head": return P(Rig.CHAINS.head.end);
    case "tail": return P(Rig.CHAINS.tail.end);
  }
  if (h.kind === "paw") return o.paws[h.id];
  if (h.kind === "leg") return o.WP[sk.legs[h.leg][2]];
  if (h.kind === "tip") {         // in front of the toes, a little outside: far enough from the paw bubble for a pen
    const toe = o.WP[sk.toes[h.leg]], paw = o.WP[sk.legs[h.leg][3]];
    let f = Rig.sub(P("Spine_3"), P("Spine_0")); f = Rig.norm([f[0], 0, f[2]]);
    const out = Rig.scl(Rig.norm(Rig.cross([0, 1, 0], f)), h.side === "L" ? 1 : -1);
    let d = Rig.sub(toe, paw); d = Rig.norm([d[0], 0, d[2]]);
    return Rig.add(Rig.add(toe, Rig.scl(Rig.norm(Rig.add(d, f)), 0.09)), Rig.scl(out, 0.05));
  }
  return P(h.bone);
}
function channelsOf(h) { return h.ch || ["bone:" + h.bone]; }

function startPosing() {
  for (const n of Rig.fkBones(sk)) if (!HANDLES.some((h) => h.bone === n))
    HANDLES.push({ id: "b_" + n, label: PLAIN[n] || n, kind: "bone", bone: n, small: true, every: true });
  for (const h of HANDLES) {
    const el = document.createElement("div");
    el.className = "hd" + (h.side ? " " + h.side : "") + (h.small ? " small" : "") + (h.kind === "leg" ? " leg" : "") + (h.kind === "tip" ? " tip" : "");
    el.innerHTML = "<b></b>";
    el.querySelector("b").textContent = h.label;
    el.addEventListener("pointerdown", (e) => grab(e, h));
    $("handles").appendChild(el);
    h.el = el;
  }
  let text = query.get("walk") && query.get("walk").startsWith("EGONWALK2") ? query.get("walk") : store.get(KEY2);
  try { doc = text ? Rig.fromText2(text) : null; } catch (e) { doc = null; }
  if (!doc) doc = Rig.fromBase(sk, "film");
  if (query.get("pick")) picked = HANDLES.find((h) => h.id === query.get("pick")) || null;
  docChanged();
  setMode(mode);
  refreshButtons();
}

function snapshot() { return inRig() ? Rg.toText(RV.rig) : inBones() ? Bn.toText(BD.d) : Rig.toText2(doc); }
function restore(text) { if (inRig()) RV.rig = Rg.fromText(text); else if (inBones()) BD.d = Bn.fromText(text); else doc = Rig.fromText2(text); }
const undos = () => (inRig() ? rUndo : inBones() ? bU() : undoStack), redos = () => (inRig() ? rRedo : inBones() ? bR() : redoStack);
function docChanged(save = true) {
  if (inRig()) {
    if (save) store.set(KEYR, Rg.toText(RV.rig));
    showInfo(); refreshButtons();
    return;
  }
  if (inBones()) {
    if (save && BD.d) store.set(mineOn() ? KEYM : KEYB, Bn.toText(BD.d));
    drawTimeline(); showInfo(); refreshButtons();
    return;
  }
  gInfo = Rig.groundInfo(sk, doc);
  if (save) store.set(KEY2, Rig.toText2(doc));
  drawTimeline();
  showInfo();
  refreshButtons();
}
function change(fn) {        // every change: undo can bring back what was before
  undos().push(snapshot());
  if (undos().length > 200) undos().shift();
  redos().length = 0;
  fn();
  docChanged();
}
$("undo").addEventListener("click", () => {
  if (!undos().length) return;
  redos().push(snapshot()); restore(undos().pop()); docChanged();
});
$("redo").addEventListener("click", () => {
  if (!redos().length) return;
  undos().push(snapshot()); restore(redos().pop()); docChanged();
});
$("moveTurn").addEventListener("click", () => { turnMode = !turnMode; refreshButtons(); });

function refreshButtons() {
  $("undo").disabled = !undos().length;
  $("redo").disabled = !redos().length;
  $("bMore").classList.toggle("on", B.more);
  $("bGame").classList.toggle("on", !mineOn());
  $("bMine").classList.toggle("on", mineOn());
  $("bStale").textContent = mineOn() && M.text !== Rg.toText(RV.rig) ? "The bones in the Rig tab have changed since: tap Bind the skin there to pose the new ones." : "";
  rigButtons();
  $("moveTurn").textContent = turnMode ? "Turn" : "Move";
  $("moveTurn").classList.toggle("on", turnMode);
  $("sBones").classList.toggle("on", showBones);
  $("sGhost").classList.toggle("on", showGhosts);
  $("sAll").classList.toggle("on", everyBone);
  if (doc) $("sGround").classList.toggle("on", !!doc.g);
  if (cur()) $("fNum").textContent = cur().frames + " pictures (" + (cur().frames / Rig.FPS).toFixed(2) + " s)";
  for (const h of HANDLES) if (h.el) h.el.classList.toggle("on", h === picked);
  showInfo();
}
function hintText() {
  if (inRig()) {
    if (!B.ready) return "Egon's body is coming ...";
    const b = RV.rig.bones[RV.picked];
    if (rTool === "add") return "ADD BONE IS ON: put the pen down where the bone starts and drag to where it ends.";
    if (rTool === "extrude") return b ? "EXTRUDE IS ON: drag, one new bone grows from the tip of " + b.name + ". (Tap Extrude again to stop.)" : "Pick a bone first, then Extrude.";
    if (rTool === "parent") return b ? "Parent: now tap the bone that " + b.name + " should hang on." : "Pick a bone first.";
    if (!RV.rig.bones.length) return "No bones yet. Tap Add bone and draw the first one on his body (the hips are a good start).";
    if (!b) return "Tap a bone to pick it. One finger on empty space turns the view, two fingers zoom.";
    return b.name + ": drag the bone to move all of it, or one of its round ends to move that joint.";
  }
  if (inBones()) {
    if (!B.ready) return "The Egon of the game is coming ...";
    const n = A().picked, mv = n && Bn.isMover(n, A().sk);
    if (!n) return "Tap a bone to pick it. One finger on empty space turns the view, two fingers zoom.";
    if (mv && !turnMode) return A().label(n) + ": drag to move it" + (n === "Hips" ? " (the whole dog)" : "") + ". (Tap Move to turn it instead.)";
    return A().label(n) + ": drag to turn it about its joint." + (mv ? " (Tap Turn to go back to Move.)" : "");
  }
  if (!picked) return "Tap a circle to pick a part. One finger on empty space turns the view, two fingers zoom.";
  const what = picked.label;
  if (picked.kind === "bone") return what + ": drag to turn it.";
  if (picked.kind === "leg") return what + ": drag it forward or back; the paw stays where it is.";
  if (picked.kind === "tip") return what + ": the paw by itself. Drag up or down to tilt it, left or right to bend the toes; the leg stays.";
  if (turnMode) {
    if (picked.kind === "paw") return what + " paw by itself: drag up or down to tilt it, left or right to bend the toes.";
    return what + ": drag to turn it. (Tap Turn to go back to Move.)";
  }
  if (picked.kind === "paw") return what + " paw: drag it where you want it; the leg follows.";
  if (picked.kind === "hips") return "Hips: drag up, down or sideways; the body turns about the chest.";
  if (picked.kind === "root") return "Body: drag to move the whole dog; his paws stay where they are.";
  return what + ": drag it; the back, neck or tail bends to follow.";
}
function showInfo() {
  if (!sk) return;
  if (mode === "sliders") {
    $("speed").textContent = "He walks " + speed(walk).toFixed(2) + " m/s, one step loop " + loopSeconds(walk).toFixed(2) + " s.";
    return;
  }
  if (inRig()) {
    const n = RV.rig.bones.length;
    $("speed").textContent = "Your own bones on Egon: " + n + (n === 1 ? " bone." : " bones.");
    $("hint").textContent = hintText();
    return;
  }
  if (inBones()) {
    $("speed").textContent = BD.d ? (mineOn() ? "Egon on your own " + M.rig.bones.length + " bones. One loop " : "The Egon of the game. One loop ") + (BD.d.frames / Rig.FPS).toFixed(2) + " s." : "";
    $("hint").textContent = hintText();
    return;
  }
  const slide = gInfo.slide * 100;
  $("speed").textContent = "He walks " + gInfo.speed.toFixed(2) + " m/s. Planted paws slide " + slide.toFixed(1) + " cm"
    + (slide > 2 ? " (they should stay put: move the paw keys)." : ".");
  $("hint").textContent = hintText();
}

// the buttons in the panel
function startFrom(make) { change(() => { doc = make(); }); phase = 0; setPlaying(false); }
$("pFilm").addEventListener("click", () => startFrom(() => Rig.fromBase(sk, "film")));
$("pSheet").addEventListener("click", () => startFrom(() => Rig.fromBase(sk, "sheet")));
$("pStand").addEventListener("click", () => startFrom(() => Rig.standing(sk)));
$("pSliders").addEventListener("click", () => startFrom(() => Rig.fromWalk(sk, walk)));
let clip = null;
let bClip = null;
function here() { return Rig.snap(cur(), phase); }
const pickedChannels = () => (inBones() ? (A().picked ? Bn.channelsOf(A().picked, A().sk) : null) : picked ? channelsOf(picked) : null);
const pickedLabel = () => (inBones() ? (A().picked ? A().label(A().picked) : "") : picked ? picked.label : "");
$("kDel").addEventListener("click", () => {
  const d = cur(), t = here(), chs = pickedChannels() || Object.keys(d.ch);
  let n = 0;
  change(() => { n = Rig.deleteKey(cur(), chs, t); });
  if (!n) { undos().pop(); refreshButtons(); }
  say(n ? "Key deleted" + (pickedLabel() ? " for " + pickedLabel() + "." : " (all parts) at this picture.") : "No key here" + (pickedLabel() ? " for " + pickedLabel() : "") + ".");
});
$("kCopy").addEventListener("click", () => {
  if (inBones()) bClip = Bn.poseAt(A().sk, BD.d, here()); else clip = Rig.poseAt(sk, doc, here());
  say("Pose copied. Go to another picture and tap Paste pose.");
});
$("kPaste").addEventListener("click", () => {
  const c = inBones() ? bClip : clip;
  if (!c) return say("Copy a pose first.");
  change(() => Rig.pastePose(cur(), c, here())); say("Pose pasted at this picture.");
});
$("kMirror").addEventListener("click", () => {
  const t = here(), t2 = Rig.snap(cur(), t + 0.5);
  const m = inBones() ? Bn.mirrorPose(Bn.poseAt(A().sk, BD.d, t), A().sk) : Rig.mirrorPose(Rig.poseAt(sk, doc, t));
  change(() => Rig.pastePose(cur(), m, t2));
  phase = t2; setPlaying(false);
  say("This pose, mirrored, is now a key half a step later (picture " + Math.round(t2 * cur().frames) + ").");
});
$("fMinus").addEventListener("click", () => change(() => { cur().frames = Math.max(8, cur().frames - 1); }));
$("fPlus").addEventListener("click", () => change(() => { cur().frames = Math.min(inBones() ? 120 : 60, cur().frames + 1); }));
$("bMore").addEventListener("click", () => { B.more = !B.more; refreshButtons(); drawTimeline(); });
$("sBones").addEventListener("click", () => { showBones = !showBones; refreshButtons(); });
$("sGhost").addEventListener("click", () => { showGhosts = !showGhosts; refreshButtons(); });
$("sAll").addEventListener("click", () => { everyBone = !everyBone; refreshButtons(); });
$("sGround").addEventListener("click", () => change(() => { doc.g = !doc.g; }));
// smaller circles for a pen (remembered)
const setPen = (on) => { document.body.classList.toggle("pen", on); $("sPen").classList.toggle("on", on); store.set("egon_pen", on ? "1" : "0"); };
setPen(store.get("egon_pen") !== "0");
$("sPen").addEventListener("click", () => setPen(!document.body.classList.contains("pen")));
// what just happened: in the side panel, and for a few seconds over Egon (the key buttons are down there now)
let saidT = 0;
function say(t) {
  $("msg").textContent = t; $("said").textContent = t;
  clearTimeout(saidT); saidT = setTimeout(() => { $("said").textContent = ""; }, 7000);
}
$("bGame").addEventListener("click", () => setWhose("game"));
$("bMine").addEventListener("click", () => setWhose("mine"));
// "Edit bones": to the Rig view with the skeleton she is posing (her own; else the game's main bones laid in)
$("bEdit").addEventListener("click", () => {
  if (!B.ready) return;
  const had = RV.rig.bones.length;
  setMode("rig");
  if (mineOn() && M.text !== Rg.toText(RV.rig)) say("These are your bones as they are now (changed since you bound the skin).");
  else if (!had) { putBonesIn(); say("Egon's main bones from the game are laid in: add, move or delete bones, then Bind the skin."); }
  else say(whose === "mine" ? "Your bones: add, move or delete, then Bind the skin again." : "Your own bones (the game's Egon keeps his). Change them, then Bind the skin.");
});

// ---- dragging a handle ----
const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3();
let drag = null;
function fingerAt(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  return ray.ray.intersectPlane(plane, hit) ? [hit.x, hit.y, hit.z] : null;
}
function grab(e, h) {
  e.preventDefault();
  e.stopPropagation();
  const again = picked === h;
  picked = h;
  setPlaying(false);
  phase = here();
  const o = Rig.evalDoc(sk, doc, phase), at = handlePos(h, o);
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  plane.setFromNormalAndCoplanarPoint(dir, new THREE.Vector3(...at));
  drag = { h, id: e.pointerId, x: e.clientX, y: e.clientY, at, start: snapshot(), t: phase, moved: false, o, again };
  try { h.el.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  refreshButtons();
  drawTimeline();
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 3) return;
  if (!drag.moved) { undoStack.push(drag.start); if (undoStack.length > 200) undoStack.shift(); redoStack.length = 0; drag.moved = true; }
  const base = Rig.fromText2(drag.start), t = drag.t, h = drag.h;
  const turning = (turnMode && h.kind !== "leg") || h.kind === "bone" || h.kind === "tip";
  if (turning) {
    // a turn: left / right about the screen's up, up / down about the screen's side
    const camQ = camera.quaternion, side = new THREE.Vector3(1, 0, 0).applyQuaternion(camQ);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camQ);
    const r = Rig.qmul(Rig.qaxis([up.x, up.y, up.z], dx * 0.5 * Rig.RAD), Rig.qaxis([side.x, side.y, side.z], dy * 0.5 * Rig.RAD));
    if (h.kind === "paw" || h.kind === "tip") {
      const id = h.leg || h.id, v = Rig.value(sk, base, "paw:" + id, t);
      v[5] = Math.max(-70, Math.min(70, (v[5] || 0) - dy * 0.5));
      v[4] = Math.max(-60, Math.min(60, v[4] + dx * 0.4));
      Rig.setKey(base, "paw:" + id, t, v);
    } else if (h.kind === "root" || h.kind === "hips") {
      Rig.setKey(base, "root", t, Rig.turnRoot(sk, base, t, r, handlePos(HANDLES[0], drag.o)));
    } else {
      const name = h.kind === "bone" ? h.bone : h.turn;
      if (h.kind === "chain") for (const ch of h.ch) Rig.setKey(base, ch, t, Rig.value(sk, base, ch, t));
      Rig.setKey(base, "bone:" + name, t, Rig.turnBone(sk, base, t, name, r));
    }
  } else {
    const P = fingerAt(e);
    if (!P) return;
    const d = Rig.sub(P, drag.at);
    if (h.kind === "paw") {
      const v = Rig.value(sk, base, "paw:" + h.id, t);
      v[0] = drag.at[0] + d[0]; v[1] = drag.at[1] + d[1]; v[2] = drag.at[2] + d[2];
      if (base.g) v[1] = Math.max(v[1], sk.ground[h.id[0]]);
      Rig.setKey(base, "paw:" + h.id, t, v);
    } else if (h.kind === "leg") {
      const v = Rig.value(sk, base, "paw:" + h.leg, t);
      const paw = drag.o.paws[h.leg];
      const W = [drag.at[0] + d[0], drag.at[1] + d[1], drag.at[2] + d[2]];
      v[3] = Rig.foldFor(sk, h.leg, paw, W);
      Rig.setKey(base, "paw:" + h.leg, t, v);
    } else if (h.kind === "root") {
      const v = Rig.value(sk, base, "root", t);
      Rig.setKey(base, "root", t, [v[0] + d[0], v[1] + d[1], v[2] + d[2], ...v.slice(3)]);
    } else if (h.kind === "hips") {
      const pivot = drag.o.WP[sk.byName.Spine_3];
      const r = Rig.qfromto(Rig.sub(drag.at, pivot), Rig.sub(P, pivot));
      Rig.setKey(base, "root", t, Rig.turnRoot(sk, base, t, r, pivot));
    } else if (h.kind === "chain") {
      for (const ch of h.ch) Rig.setKey(base, ch, t, Rig.value(sk, base, ch, t));
      const res = Rig.reach(sk, base, t, Rig.CHAINS[h.chain], P);
      for (const ch in res) Rig.setKey(base, ch, t, res[ch]);
    }
  }
  doc = base;
  gInfo = Rig.groundInfo(sk, doc, 60);
  showInfo();
}
function onUp(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const moved = drag.moved, d = drag;
  drag = null;
  // a second tap on a picked circle picks the one under it, if circles lie on top of each other
  if (!moved && d.again) {
    const near = HANDLES.filter((k) => k.el && k.el.style.display !== "none" && (() => {
      const r = k.el.getBoundingClientRect();
      return Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY) < Math.max(26, r.width / 2 + 4);
    })());
    if (near.length > 1) { picked = near[(near.indexOf(d.h) + 1) % near.length]; refreshButtons(); }
  }
  if (moved) docChanged(); else drawTimeline();
}
window.addEventListener("pointermove", onMove);
window.addEventListener("pointerup", onUp);
window.addEventListener("pointercancel", onUp);
// a tap on empty space (no turning of the view) lets go of the picked part
let downAt = null;
renderer.domElement.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 6 && picked && mode === "pose") { picked = null; refreshButtons(); drawTimeline(); }
  downAt = null;
});

// ---- the Bones view (#329): tap a bone to pick it, drag to turn it (the hips also move) ----
let bDrag = null;
renderer.domElement.addEventListener("pointerdown", (e) => {
  if (!inBones() || !A().ready || !BD.d || bDrag) return;
  const r = renderer.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const n = A().pickAt(x, y, e.pointerType === "touch" ? 30 : 22);
  if (!n) return;                      // empty space: the view turns (and a plain tap lets go, below)
  controls.enabled = false;            // this listener runs before the view's own (capture), so the view stays still
  A().picked = n;
  setPlaying(false);
  phase = here();
  const o = Bn.evalDoc(A().sk, BD.d, phase), j = A().sk.byName[n];
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  plane.setFromNormalAndCoplanarPoint(dir, new THREE.Vector3(...o.WP[j]));
  const joint = A().screen(o.WP[j]);
  bDrag = { n, id: e.pointerId, x, y, sx: e.clientX, sy: e.clientY, joint, start: snapshot(), t: phase, moved: false,
            axis: [dir.x, dir.y, dir.z], at: fingerAt(e), a0: Math.atan2(y - joint[1], x - joint[0]) };
  try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  refreshButtons(); drawTimeline();
}, true);
window.addEventListener("pointermove", (e) => {
  if (!bDrag || e.pointerId !== bDrag.id) return;
  const d = bDrag, r = renderer.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;
  if (!d.moved) { bU().push(d.start); if (bU().length > 200) bU().shift(); bR().length = 0; d.moved = true; }
  const base = Bn.fromText(d.start);
  if (Bn.isMover(d.n, A().sk) && !turnMode) {
    const P = fingerAt(e);
    if (!P || !d.at) return;
    const v = Bn.valueOf(A().sk, base, "pos:" + d.n, d.t);
    Rig.setKey(base, "pos:" + d.n, d.t, [v[0] + P[0] - d.at[0], v[1] + P[1] - d.at[1], v[2] + P[2] - d.at[2]]);
    Rig.setKey(base, "bone:" + d.n, d.t, Bn.valueOf(A().sk, base, "bone:" + d.n, d.t));
  } else {
    // as Blender's R: the bone follows the pen round its joint, about the line of sight
    const a = Math.atan2(y - d.joint[1], x - d.joint[0]);
    Rig.setKey(base, "bone:" + d.n, d.t, Bn.turned(A().sk, base, d.t, d.n, Rig.qaxis(d.axis, a - d.a0)));
    if (Bn.isMover(d.n, A().sk)) Rig.setKey(base, "pos:" + d.n, d.t, Bn.valueOf(A().sk, base, "pos:" + d.n, d.t));
  }
  BD.d = base;
});
const bUp = (e) => {
  if (!bDrag || e.pointerId !== bDrag.id) return;
  const moved = bDrag.moved;
  bDrag = null;
  controls.enabled = true;
  if (moved) docChanged(); else { refreshButtons(); drawTimeline(); }
};
window.addEventListener("pointerup", bUp);
window.addEventListener("pointercancel", bUp);
let bDown = null;
renderer.domElement.addEventListener("pointerdown", (e) => { bDown = bDrag ? null : [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (bDown && inBones() && Math.hypot(e.clientX - bDown[0], e.clientY - bDown[1]) < 6 && A().picked) { A().picked = null; refreshButtons(); drawTimeline(); }
  bDown = null;
});

// ---- the Rig view (#329 step 2a): her own bones, in Blender's order: Add bone, Extrude, Name, Symmetrize ----
const REST = { v: 2, frames: 26, g: false, ch: {} };
function rigButtons() {
  const b = RV.rig.bones[RV.picked];
  $("rAdd").classList.toggle("on", rTool === "add");
  $("rExtrude").classList.toggle("on", rTool === "extrude");
  $("rParent").classList.toggle("on", rTool === "parent");
  for (const id of ["rExtrude", "rParent", "rDelete", "rNameSet", "rCut"]) $(id).disabled = !b;
  $("rSnap").classList.toggle("on", snapOn);
  $("rSnap").textContent = "Connect joints that are close: " + (snapOn ? "on" : "off");
  $("rLoose").disabled = !(b && b.joined);
  $("rJoinAll").disabled = RV.rig.bones.length < 2;
  $("rBind").disabled = binding || !RV.rig.bones.length;
  $("rBind2").disabled = $("rBind").disabled;
  const same = M.ready && M.text === Rg.toText(RV.rig);
  $("rBind").textContent = M.ready && !same ? "Bind the skin again" : "Bind the skin";
  $("rBound").textContent = !RV.rig.bones.length ? "No bones yet." : same ? "The skin is bound to these bones. Pose them in the Bones tab."
    : M.ready ? "The bones have changed since the skin was bound: bind again to pose the new ones." : "The skin is not bound yet.";
  $("rSym").disabled = !RV.rig.bones.some((k) => /\.[LR]$/.test(k.name));
  $("rPicked").textContent = b ? "Picked: " + b.name + (b.parent >= 0 ? " (hangs on " + RV.rig.bones[b.parent].name + ")" : " (hangs on nothing)") : "No bone picked.";
  if (document.activeElement !== $("rName")) $("rName").value = b ? b.name : "";
  document.querySelectorAll("#rNames button").forEach((el) => (el.disabled = !b));
}
const tool = (t) => { rTool = rTool === t ? "pick" : t; RV.ghost = null; refreshButtons(); };
$("rAdd").addEventListener("click", () => tool("add"));
$("rExtrude").addEventListener("click", () => tool("extrude"));
$("rParent").addEventListener("click", () => tool("parent"));
$("rDelete").addEventListener("click", () => {
  if (RV.picked < 0) return;
  const n = RV.rig.bones[RV.picked].name;
  change(() => { Rg.remove(RV.rig, RV.picked); RV.picked = -1; });
  rTool = "pick"; refreshButtons(); say(n + " deleted (Undo brings it back).");
});
$("rCut").addEventListener("click", () => {
  if (RV.picked < 0) return;
  const n = RV.rig.bones[RV.picked].name;
  change(() => { RV.picked = Rg.subdivide(RV.rig, RV.picked); });
  rTool = "pick"; refreshButtons(); say(n + " is two bones now; the new one is " + RV.rig.bones[RV.picked].name + ". Drag the joint between them.");
});
$("rBind").addEventListener("click", () => bindSkin());
$("rBind2").addEventListener("click", () => bindSkin());
$("rSnap").addEventListener("click", () => { snapOn = !snapOn; store.set("egon_snap", snapOn ? "1" : "0"); refreshButtons();
  say(snapOn ? "On: a joint dropped on another joint joins it (the joint lights up green first)." : "Off: joints stay where you drop them."); });
$("rLoose").addEventListener("click", () => {
  if (RV.picked < 0) return;
  const n = RV.rig.bones[RV.picked].name;
  change(() => Rg.disconnect(RV.rig, RV.picked));
  say(n + " is disconnected: its start moves by itself now. Drop it on a joint to connect it again.");
});
$("rJoinAll").addEventListener("click", () => {
  let n = 0;
  change(() => { n = Rg.connectAll(RV.rig); });
  if (!n) { undos().pop(); refreshButtons(); }
  say(n ? n + (n === 1 ? " pair of joints is" : " pairs of joints are") + " joined now, in every view." : "No joints lie close to each other without being joined.");
});
const snapReach = (e) => (e.pointerType === "touch" ? 26 : 18);
const samePlace = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-3;
$("rSym").addEventListener("click", () => {
  let n = 0;
  change(() => { n = Rg.symmetrize(RV.rig); });
  say(n ? n + (n === 1 ? " bone has" : " bones have") + " a twin on the other side now." : "No bone ends in .L or .R yet: name the side bones first.");
});
function nameIt(want) {
  want = String(want).trim().slice(0, 40);
  if (RV.picked < 0 || !want) return;
  const old = RV.rig.bones[RV.picked].name;
  change(() => { RV.rig.bones[RV.picked].name = Rg.freeName(RV.rig, want, RV.picked); });
  const now = RV.rig.bones[RV.picked].name, d = docs.mine;       // her keys go along with the new name
  if (d && now !== old) {
    for (const k of ["bone:", "pos:"]) if (d.ch[k + old]) { d.ch[k + now] = d.ch[k + old]; delete d.ch[k + old]; }
    store.set(KEYM, Bn.toText(d));
  }
  say("Named " + RV.rig.bones[RV.picked].name + ".");
}
for (const n of Rg.NAMES) {
  const b = document.createElement("button");
  b.className = "small"; b.textContent = n;
  b.addEventListener("click", () => nameIt(n));
  $("rNames").appendChild(b);
}
$("rNameSet").addEventListener("click", () => { nameIt($("rName").value); $("rName").blur(); });
$("rName").addEventListener("keydown", (e) => { if (e.key === "Enter") { nameIt($("rName").value); $("rName").blur(); } });
$("rEmpty").addEventListener("click", () => { change(() => { RV.rig = { bones: [] }; RV.picked = -1; }); rTool = "add"; refreshButtons(); say("No bones. Add bone is on: draw the first bone on his body (the hips are a good start)."); });
// "Put the bones in for me": the main bones of the Egon in the game, with Blender-style names
function putBonesIn() {
  const more = B.more; B.more = false; B.frame(REST, 0);
  const e = B.ends(), names = Object.keys(e), at = Object.fromEntries(names.map((n, i) => [n, i]));
  const bones = names.map((n) => {
    let p = B.sk.parent[B.sk.byName[n]];
    while (p >= 0 && at[B.sk.nameOf[p]] === undefined) p = B.sk.parent[p];
    return { name: nice(n), head: e[n][0].slice(), tail: e[n][1].slice(), parent: p >= 0 ? at[B.sk.nameOf[p]] : -1, joined: false };
  });
  for (const b of bones) if (b.parent >= 0) b.joined = Math.hypot(...b.head.map((x, i) => x - bones[b.parent].tail[i])) < 0.004;
  B.more = more;
  change(() => { RV.rig = { bones }; RV.picked = -1; });
  rTool = "pick"; refreshButtons();
}
$("rExample").addEventListener("click", () => {
  if (!B.ready) return;
  putBonesIn();
  say("A simple skeleton is laid in. Move joints, add, cut or delete bones; then Bind the skin.");
});
let rDrag = null;
renderer.domElement.addEventListener("pointerdown", (e) => {
  if (!inRig() || !B.ready || rDrag) return;
  const r = renderer.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const rig = RV.rig, reach = e.pointerType === "touch" ? 30 : 22;
  const take = (d) => {
    controls.enabled = false;         // this listener runs before the view's own (capture), so the view stays still
    rDrag = Object.assign({ id: e.pointerId, x, y, moved: false, start: snapshot() }, d);
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  };
  const p = RV.pickAt(x, y, reach);
  // the round ends of the picked bone always win, whatever tool is on (her words: "I can only extrude")
  if (p && p.part !== "body" && rTool !== "parent") {
    if (rTool !== "pick") { rTool = "pick"; refreshButtons(); }
    return take({ kind: "joint", bone: p.bone, part: p.part, from: rig.bones[p.bone][p.part].slice() });
  }
  if (rTool === "add") {
    const j = snapOn ? RV.jointNear(x, y, snapReach(e)) : null;          // a bone begun on a joint starts exactly there
    return take({ kind: "new", head: j ? j.p : RV.inside(x, y) || RV.atDepth(x, y, [0, 0.38, 0]), parent: -1, headOn: j });
  }
  if (rTool === "extrude" && rig.bones[RV.picked]) return take({ kind: "new", head: rig.bones[RV.picked].tail.slice(), parent: RV.picked });
  if (rTool === "parent" && rig.bones[RV.picked]) {
    if (!p) return;
    const child = rig.bones[RV.picked].name, par = rig.bones[p.bone].name;
    let ok = false;
    change(() => { ok = Rg.setParent(rig, RV.picked, p.bone); });
    if (!ok) undos().pop();
    say(ok ? child + " now hangs on " + par + "." : child + " cannot hang on " + par + " (that one hangs on it).");
    rTool = "pick"; refreshButtons();
    return take({ kind: "none" });
  }
  if (!p) return;                     // empty space: the view turns (and a plain tap lets go, below)
  // the bone itself: picked, and a drag moves the whole bone with what hangs on it (Blender's G)
  RV.picked = p.bone; refreshButtons();
  take({ kind: "bone", bone: p.bone, ref: rig.bones[p.bone].head.slice(), grab: RV.atDepth(x, y, rig.bones[p.bone].head) });
}, true);
window.addEventListener("pointermove", (e) => {
  if (!rDrag || e.pointerId !== rDrag.id || rDrag.kind === "none") return;
  const d = rDrag, r = renderer.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (!d.moved && Math.hypot(x - d.x, y - d.y) < (d.kind === "bone" ? 8 : 4)) return;
  d.moved = true;
  d.snap = null;
  const sr = snapReach(e);
  if (d.kind === "bone") {
    const to = RV.atDepth(x, y, d.ref);
    if (!to || !d.grab) return;
    const base = Rg.fromText(d.start);
    Rg.moveBone(base, d.bone, [to[0] - d.grab[0], to[1] - d.grab[1], to[2] - d.grab[2]]);
    RV.rig = base;
    if (snapOn) {                     // one of its two ends near a joint of another bone
      const mine2 = Rg.subtree(base, d.bone);
      for (const part of ["head", "tail"]) {
        const s2 = RV.screen(base.bones[d.bone][part]);
        const t = RV.jointNear(s2[0], s2[1], sr, (p, k) => mine2.has(k));
        if (t && (!d.snap || Math.hypot(RV.screen(t.p)[0] - s2[0], RV.screen(t.p)[1] - s2[1]) < d.snap.px)) d.snap = { part, t, px: Math.hypot(RV.screen(t.p)[0] - s2[0], RV.screen(t.p)[1] - s2[1]) };
      }
    }
  } else if (d.kind === "new") {
    d.tail = RV.atDepth(x, y, d.head) || d.tail;
    if (snapOn && d.tail) { const t = RV.jointNear(x, y, sr, (p) => samePlace(p, d.head)); if (t) { d.snap = { part: "tail", t }; d.tail = t.p.slice(); } }
    if (d.tail) RV.ghost = [d.head, d.tail];
  } else {
    const to = RV.atDepth(x, y, d.from);              // in this view's plane: its depth stays as it was
    if (!to) return;
    const base = Rg.fromText(d.start);
    Rg.moveJoint(base, d.bone, d.part, to, snapOn);
    RV.rig = base;
    if (snapOn) { const t = RV.jointNear(x, y, sr, (p, k) => samePlace(p, to) || k === d.bone); if (t) d.snap = { part: d.part, t }; }
  }
  RV.mark = d.snap ? d.snap.t.p : null;
});
const rUp = (e) => {
  if (!rDrag || e.pointerId !== rDrag.id) return;
  const d = rDrag;
  let joined = false;
  rDrag = null;
  controls.enabled = true;
  RV.ghost = null; RV.mark = null;
  if (d.kind === "new") {
    const a = d.tail && RV.screen(d.head), b = d.tail && RV.screen(d.tail);
    if (!d.tail || Math.hypot(a[0] - b[0], a[1] - b[1]) < 10) { say("Drag a little further to draw a bone."); return; }
    change(() => {
      RV.rig.bones.push({ name: Rg.freeName(RV.rig, "Bone"), head: d.head.slice(), tail: d.tail.slice(), parent: d.parent, joined: d.parent >= 0 });
      const k = RV.picked = RV.rig.bones.length - 1;
      if (d.headOn) Rg.connect(RV.rig, k, "head", d.headOn.bone, d.headOn.part);
      if (d.snap) Rg.connect(RV.rig, k, "tail", d.snap.t.bone, d.snap.t.part);
      Rg.rejoin(RV.rig);
    });
    joined = !!(d.headOn || d.snap);
    rTool = "pick";                                 // one bone a tap: Extrude does not stay on (it trapped her)
    say((d.parent >= 0 ? "Bone extruded. Name it. Tap Extrude again for the next one." : "Bone added. Name it. Extrude grows the next one from its tip.") + (joined ? " (Joined to the joint you drew it on.)" : ""));
    refreshButtons();
  } else if ((d.kind === "joint" || d.kind === "bone") && d.moved) {
    rUndo.push(d.start); if (rUndo.length > 200) rUndo.shift(); rRedo.length = 0;
    if (d.snap) {                     // dropped on a joint: its exact place in all three directions, and joined
      const rig = RV.rig, b = rig.bones[d.bone], t = d.snap.t;
      if (d.kind === "bone") Rg.moveBone(rig, d.bone, t.p.map((x, c) => x - b[d.snap.part][c]));
      Rg.connect(rig, d.bone, d.snap.part, t.bone, t.part);
      say(b.name + " is joined to " + rig.bones[t.bone].name + " there (Undo takes it apart).");
    }
    docChanged();
  }
};
window.addEventListener("pointerup", rUp);
window.addEventListener("pointercancel", rUp);
let rDown = null, rTapped = false;
renderer.domElement.addEventListener("pointerdown", (e) => { rTapped = !!rDrag; rDown = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (rDown && inRig() && rTool === "pick" && Math.hypot(e.clientX - rDown[0], e.clientY - rDown[1]) < 6 && RV.picked >= 0 && !rTapped) { RV.picked = -1; refreshButtons(); }
  rDown = null;
});
window.__rig3 = () => RV.rig.bones.map((b) => [b.name, b.head, b.tail, b.parent, b.joined, !!b.loose]);
window.__rig = () => RV.rig.bones.map((b) => [b.name, RV.screen(b.head), RV.screen(b.tail), b.parent, b.joined]);

// for the test in a headless browser: where each bone is on the picture
window.__bones = () => { const o = {}, e = A().ends(); for (const n in e) o[n] = [A().screen(e[n][0]), A().screen(e[n][1])]; return o; };
window.__state = () => ({ mode, whose, mine: mineOn(), binding, bound: M.ready ? M.rig.bones.length : 0, keys: BD.d ? Object.keys(BD.d.ch).length : 0 });

// ---- the timeline over one step ----
function drawTimeline() {
  const tl = $("tl");
  const doc = cur();                  // the Bones view has its own walk
  if (!tl || !doc) return;
  const w = tl.clientWidth, pad = 14, n = doc.frames;
  const x = (f) => pad + (w - 2 * pad - 50) * (f / n);
  let html = "";
  for (let f = 0; f <= n; f++) html += `<div class="tick" style="left:${x(f).toFixed(1)}px;${f % 5 ? "" : "height:16px;top:28px;background:#9aa3a8"}"></div>`;
  const mine = pickedChannels() ? new Set(Rig.keyTimes(doc, pickedChannels()).map((t) => Math.round(t * n))) : null;
  for (const t of Rig.keyTimes(doc)) {
    const f = Math.round(t * n);
    if (mine && !mine.has(f)) { html += `<div class="dot" style="left:${x(f).toFixed(1)}px;opacity:.45"></div>`; continue; }
    html += `<div class="dot${mine ? " mine" : ""}" style="left:${x(f).toFixed(1)}px"></div>`;
  }
  html += `<div class="head" id="tlHead"></div><div class="num" id="tlNum"></div>`;
  tl.innerHTML = html;
  tl._x = x;
}
function timeFromTl(e) {
  const tl = $("tl"), r = tl.getBoundingClientRect(), pad = 14, w = r.width, doc = cur();
  const u = (e.clientX - r.left - pad) / (w - 2 * pad - 50);
  return Rig.snap(doc, Math.max(0, Math.min(doc.frames - 1, Math.round(u * doc.frames))) / doc.frames);
}
let tlDrag = null;
$("tl").addEventListener("pointerdown", (e) => {
  if (!cur()) return;
  tlDrag = e.pointerId;
  try { $("tl").setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  setPlaying(false); phase = timeFromTl(e);
});
$("tl").addEventListener("pointermove", (e) => { if (tlDrag === e.pointerId) phase = timeFromTl(e); });
$("tl").addEventListener("pointerup", () => { tlDrag = null; });
$("tl").addEventListener("pointercancel", () => { tlDrag = null; });

// ---- keep and load ----
$("copy").addEventListener("click", () => {
  const text = inRig() ? Rg.toText(RV.rig) : inBones() ? (mineOn() ? mineText() : Bn.toText(BD.d)) : mode === "pose" ? Rig.toText2(doc) : toText(walk);
  $("out").value = text;
  say("Here is your walk. Copy it from the box if it did not go to the clipboard.");
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => say("Copied. Paste it to Claude."), () => {});
    }
  } catch (e) { /* the box shows it anyway */ }
  try { $("out").focus(); $("out").select(); } catch (e) { /* fine */ }
});
// save the walk as a file (on her own website; a page inside claude.ai may not download, so there it stays hidden)
let framed = true;
try { framed = window.top !== window.self; } catch (e) { framed = true; }
if (!framed) $("saveFile").style.display = "";
$("saveFile").addEventListener("click", () => {
  const text = inRig() ? Rg.toText(RV.rig) : inBones() ? (mineOn() ? mineText() : Bn.toText(BD.d)) : mode === "pose" ? Rig.toText2(doc) : toText(walk);
  const d = new Date(), two = (n) => String(n).padStart(2, "0");
  const name = (inRig() ? "egon_rig_" : "egon_walk_") + d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + "_" + two(d.getHours()) + two(d.getMinutes()) + ".txt";
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say("Saved as " + name + " (on the iPad: in Files, Downloads). Send that file to Claude.");
  } catch (e) { say("Could not save a file here: use Copy my walk instead."); }
});
$("load").addEventListener("click", () => {
  const text = $("paste").value.trim();
  try {
    if (text.startsWith("EGONMINE1")) {
      if (!B.ready) { store.set(KEYMODE, "bones"); location.search = "?walk=" + encodeURIComponent(text); return; }
      loadMine(text);
    } else if (text.startsWith("EGONRIG1")) {
      const r = Rg.fromText(text);
      if (!B.ready) { store.set(KEYR, Rg.toText(r)); setMode("rig"); }
      else { setMode("rig"); change(() => { RV.rig = r; RV.picked = -1; }); }
      say("Rig loaded in the Rig view.");
    } else if (text.startsWith("EGONBONES1")) {
      const d = Bn.fromText(text);
      if (!B.ready) { store.set(KEYB, Bn.toText(d)); setMode("bones"); }
      else { if (whose !== "game") setWhose("game"); setMode("bones"); change(() => { BD.d = d; }); }
      say("Walk loaded in the Bones view (the game's Egon).");
    } else if (text.startsWith("EGONWALK2")) {
      const d = Rig.fromText2(text);
      const from = inBones();
      setMode("pose"); change(() => { doc = d; });
      say(from ? "This walk was made on the old Egon with the circles: it is opened there (Pose with fingers). The Bones view cannot play it." : "Walk loaded.");
    } else { walk = fromText(text); show(); remember(); setMode("sliders"); say("Walk loaded."); }
  } catch (e) { say(e.message); }
});
show();

// ---- the loop ----
let last = performance.now();
const v3 = new THREE.Vector3();
function placeHandles(o) {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const hd of HANDLES) {
    if (!hd.el) continue;
    const vis = mode === "pose" && (!hd.every || everyBone || hd === picked);
    if (!vis) { hd.el.style.display = "none"; continue; }
    const p = handlePos(hd, o);
    v3.set(p[0], p[1], p[2]).project(camera);
    if (v3.z > 1) { hd.el.style.display = "none"; continue; }
    hd.el.style.display = "block";
    hd.el.style.left = ((v3.x + 1) / 2 * w).toFixed(1) + "px";
    hd.el.style.top = ((1 - v3.y) / 2 * h).toFixed(1) + "px";
    hd.el.style.zIndex = hd === picked ? 999 : (hd.small ? 600 : 300) + Math.round((1 - v3.z) * 200);
  }
}
function ghostTimes() {
  const n = doc.frames, f = Math.round(here() * n);
  const ks = Rig.keyTimes(doc, picked ? channelsOf(picked) : null).map((t) => Math.round(t * n));
  if (!ks.length) return [];
  const before = [...ks].reverse().find((k) => k < f) ?? ks[ks.length - 1];
  const after = ks.find((k) => k > f) ?? ks[0];
  return [before, after].filter((k) => k !== f).map((k) => k / n);
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  controls.update();
  if (sk) {
    const loopS = inRig() ? 1 : inBones() ? (BD.d ? BD.d.frames : 26) / Rig.FPS : mode === "pose" ? doc.frames / Rig.FPS : loopSeconds(walk);
    if (playing) {
      phase += dt * rate / loopS;
      while (phase >= 1) { phase -= 1; loops += 1; }
      $("scrub").value = Math.round(phase * 1000);
    }
    let metres;
    if (inRig()) {                    // he stands still as he was made; her bones over him
      boneLines.visible = false;
      ghosts.forEach((g) => (g.g.visible = false));
      $("warn").textContent = "";
      metres = 0;
      if (B.ready) { B.frame(REST, 0); RV.draw(); }
    } else if (inBones()) {
      boneLines.visible = false;
      ghosts.forEach((g) => (g.g.visible = false));
      $("warn").textContent = "";
      metres = 0;
      if (A().ready && BD.d) {
        A().frame(BD.d, phase);
        const head = $("tlHead"), tl = $("tl");
        if (head && tl._x) {
          head.style.left = tl._x(phase * BD.d.frames).toFixed(1) + "px";
          $("tlNum").textContent = Math.round(phase * BD.d.frames) % BD.d.frames + " / " + BD.d.frames;
        }
      }
    } else if (mode === "pose") {
      const o = Rig.evalDoc(sk, doc, phase);
      lastOut = o;
      applyTo(bones, o);
      boneLines.visible = showBones;
      if (showBones) drawBones(o.WP);
      placeHandles(o);
      const gt = showGhosts && !playing ? ghostTimes() : [];
      ghosts.forEach((g, i) => {
        g.g.visible = i < gt.length;
        if (g.g.visible) applyTo(g.map, Rig.evalDoc(sk, doc, gt[i]));
      });
      $("warn").textContent = o.miss > 0.025 ? "A paw cannot reach where it is put: move it nearer or lower the body." : "";
      metres = (loops + phase) * gInfo.metresPerLoop;
      const head = $("tlHead"), tl = $("tl");
      if (head && tl._x) {
        head.style.left = tl._x(phase * doc.frames).toFixed(1) + "px";
        $("tlNum").textContent = Math.round(phase * doc.frames) % doc.frames + " / " + doc.frames;
      }
    } else {
      boneLines.visible = false;
      ghosts.forEach((g) => (g.g.visible = false));
      const out = apply(phase);
      $("warn").textContent = out.miss > 0.025 ? "A paw cannot reach the ground: lower his body or shorten the step." : "";
      metres = (loops + phase) * speed(walk) * loopSeconds(walk);
    }
    groundTex.offset.y = -(metres / TILE) % 1;
    film.update(phase);
  }
  // the ground, then the film (if it lies behind Egon), then Egon over both
  renderer.autoClear = false;
  renderer.clear();
  camera.layers.set(1);
  renderer.render(scene, camera);
  if (film.behind()) film.draw();
  renderer.clearDepth();
  camera.layers.set(0);
  renderer.render(scene, camera);
  if (inBones() || inRig()) {         // his bones in front of the body (as Blender's "In Front")
    renderer.clearDepth();
    camera.layers.set(B.LAYER);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- ?check=<baked.glb>: the baked clip "walk_mine" against the page's walk, bone by bone ----
function check() {
  const other = new GLTFLoader();
  other.load(query.get("check"), (g2) => {
    const clip = g2.animations.find((a) => a.name === "walk_mine");
    const mixer = new THREE.AnimationMixer(g2.scene);
    const act = mixer.clipAction(clip); act.play();
    const sk2 = makeSkeleton(g2.parser.json), bones2 = {};
    g2.scene.traverse((o) => { const a = g2.parser.associations.get(o); if (a && a.nodes !== undefined && sk2.restR[a.nodes]) bones2[a.nodes] = o; });
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
    let worst = 0;
    const T = clip.duration;
    const n = Math.round(T * 30), moments = [0, 3, 7, 13, 20, 24].filter((k) => k < n).map((k) => k / n);
    for (const t of moments) {
      mixer.setTime(t * T); g2.scene.updateMatrixWorld(true);
      if (mode === "pose") applyTo(bones, Rig.evalDoc(sk, doc, t)); else apply(t);
      egon.updateMatrixWorld(true);
      for (const j in bones) {
        bones[j].getWorldPosition(v1); bones2[j].getWorldPosition(v2);
        worst = Math.max(worst, v1.distanceTo(v2));
      }
    }
    const msg = "CHECK baked walk_mine vs live walk (" + mode + "): worst bone " + (worst * 1000).toFixed(2) + " mm at " + moments.length + " of its pictures, clip " + T.toFixed(3) + " s";
    console.log(msg);
    document.title = msg;
  });
}
