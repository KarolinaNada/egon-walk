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
const KEY = "egon_walk_v1", KEY2 = "egon_walk_v2", KEYMODE = "egon_walk_mode";
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
                set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* fine without */ } } };

// ---- the slider walk (#315) ----
let walk = defaults("film");
try { const s = store.get(KEY); if (s) walk = fromText(s); } catch (e) { /* start fresh */ }
const remember = () => store.set(KEY, toText(walk));

// ---- which tab ----
let mode = query.get("mode") || store.get(KEYMODE) || "pose";
if (query.get("walk")) mode = query.get("walk").startsWith("EGONWALK2") ? "pose" : "sliders";
if (query.get("walk") && mode === "sliders") walk = fromText(query.get("walk"));
function setMode(m) {
  mode = m;
  document.body.classList.remove("mode-pose", "mode-sliders");
  document.body.classList.add("mode-" + m);
  $("tabPose").classList.toggle("on", m === "pose");
  $("tabSliders").classList.toggle("on", m === "sliders");
  store.set(KEYMODE, m);
  if (sk) { showInfo(); drawTimeline(); }
}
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
function view(name) {
  const v = VIEWS[name];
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
  if (!playing && mode === "pose" && doc) phase = Rig.snap(doc, phase);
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

function snapshot() { return Rig.toText2(doc); }
function docChanged(save = true) {
  gInfo = Rig.groundInfo(sk, doc);
  if (save) store.set(KEY2, Rig.toText2(doc));
  drawTimeline();
  showInfo();
  refreshButtons();
}
function change(fn) {        // every change: undo can bring back what was before
  undoStack.push(snapshot());
  if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
  fn();
  docChanged();
}
$("undo").addEventListener("click", () => {
  if (!undoStack.length) return;
  redoStack.push(snapshot()); doc = Rig.fromText2(undoStack.pop()); docChanged();
});
$("redo").addEventListener("click", () => {
  if (!redoStack.length) return;
  undoStack.push(snapshot()); doc = Rig.fromText2(redoStack.pop()); docChanged();
});
$("moveTurn").addEventListener("click", () => { turnMode = !turnMode; refreshButtons(); });

function refreshButtons() {
  $("undo").disabled = !undoStack.length;
  $("redo").disabled = !redoStack.length;
  $("moveTurn").textContent = turnMode ? "Turn" : "Move";
  $("moveTurn").classList.toggle("on", turnMode);
  $("sBones").classList.toggle("on", showBones);
  $("sGhost").classList.toggle("on", showGhosts);
  $("sAll").classList.toggle("on", everyBone);
  if (doc) {
    $("sGround").classList.toggle("on", !!doc.g);
    $("fNum").textContent = doc.frames + " pictures (" + (doc.frames / Rig.FPS).toFixed(2) + " s)";
  }
  for (const h of HANDLES) if (h.el) h.el.classList.toggle("on", h === picked);
  showInfo();
}
function hintText() {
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
function here() { return Rig.snap(doc, phase); }
$("kDel").addEventListener("click", () => {
  const t = here(), chs = picked ? channelsOf(picked) : Object.keys(doc.ch);
  let n = 0;
  change(() => { n = Rig.deleteKey(doc, chs, t); });
  if (!n) { undoStack.pop(); refreshButtons(); }
  say(n ? "Key deleted" + (picked ? " for " + picked.label + "." : " (all parts) at this picture.") : "No key here" + (picked ? " for " + picked.label : "") + ".");
});
$("kCopy").addEventListener("click", () => { clip = Rig.poseAt(sk, doc, here()); say("Pose copied. Go to another picture and tap Paste pose."); });
$("kPaste").addEventListener("click", () => {
  if (!clip) return say("Copy a pose first.");
  change(() => Rig.pastePose(doc, clip, here())); say("Pose pasted at this picture.");
});
$("kMirror").addEventListener("click", () => {
  const t = here(), m = Rig.mirrorPose(Rig.poseAt(sk, doc, t)), t2 = Rig.snap(doc, t + 0.5);
  change(() => Rig.pastePose(doc, m, t2));
  phase = t2; setPlaying(false);
  say("This pose, mirrored, is now a key half a step later (picture " + Math.round(t2 * doc.frames) + ").");
});
$("fMinus").addEventListener("click", () => change(() => { doc.frames = Math.max(8, doc.frames - 1); }));
$("fPlus").addEventListener("click", () => change(() => { doc.frames = Math.min(60, doc.frames + 1); }));
$("sBones").addEventListener("click", () => { showBones = !showBones; refreshButtons(); });
$("sGhost").addEventListener("click", () => { showGhosts = !showGhosts; refreshButtons(); });
$("sAll").addEventListener("click", () => { everyBone = !everyBone; refreshButtons(); });
$("sGround").addEventListener("click", () => change(() => { doc.g = !doc.g; }));
// smaller circles for a pen (remembered)
const setPen = (on) => { document.body.classList.toggle("pen", on); $("sPen").classList.toggle("on", on); store.set("egon_pen", on ? "1" : "0"); };
setPen(store.get("egon_pen") !== "0");
$("sPen").addEventListener("click", () => setPen(!document.body.classList.contains("pen")));
function say(t) { $("msg").textContent = t; }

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

// ---- the timeline over one step ----
function drawTimeline() {
  const tl = $("tl");
  if (!tl || !doc) return;
  const w = tl.clientWidth, pad = 14, n = doc.frames;
  const x = (f) => pad + (w - 2 * pad - 50) * (f / n);
  let html = "";
  for (let f = 0; f <= n; f++) html += `<div class="tick" style="left:${x(f).toFixed(1)}px;${f % 5 ? "" : "height:16px;top:28px;background:#9aa3a8"}"></div>`;
  const mine = picked ? new Set(Rig.keyTimes(doc, channelsOf(picked)).map((t) => Math.round(t * n))) : null;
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
  const tl = $("tl"), r = tl.getBoundingClientRect(), pad = 14, w = r.width;
  const u = (e.clientX - r.left - pad) / (w - 2 * pad - 50);
  return Rig.snap(doc, Math.max(0, Math.min(doc.frames - 1, Math.round(u * doc.frames))) / doc.frames);
}
let tlDrag = null;
$("tl").addEventListener("pointerdown", (e) => {
  if (!doc) return;
  tlDrag = e.pointerId;
  try { $("tl").setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  setPlaying(false); phase = timeFromTl(e);
});
$("tl").addEventListener("pointermove", (e) => { if (tlDrag === e.pointerId) phase = timeFromTl(e); });
$("tl").addEventListener("pointerup", () => { tlDrag = null; });
$("tl").addEventListener("pointercancel", () => { tlDrag = null; });

// ---- keep and load ----
$("copy").addEventListener("click", () => {
  const text = mode === "pose" ? Rig.toText2(doc) : toText(walk);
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
  const text = mode === "pose" ? Rig.toText2(doc) : toText(walk);
  const d = new Date(), two = (n) => String(n).padStart(2, "0");
  const name = "egon_walk_" + d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + "_" + two(d.getHours()) + two(d.getMinutes()) + ".txt";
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
    if (text.startsWith("EGONWALK2")) { const d = Rig.fromText2(text); change(() => { doc = d; }); setMode("pose"); }
    else { walk = fromText(text); show(); remember(); setMode("sliders"); }
    say("Walk loaded.");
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
    const loopS = mode === "pose" ? doc.frames / Rig.FPS : loopSeconds(walk);
    if (playing) {
      phase += dt * rate / loopS;
      while (phase >= 1) { phase -= 1; loops += 1; }
      $("scrub").value = Math.round(phase * 1000);
    }
    let metres;
    if (mode === "pose") {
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
