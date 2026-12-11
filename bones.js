// BONES VIEW (World, card #329, her wish 2026-12-11: "rig and animate the armature just like this in our app", her
// picture of a fox in Blender). Step 1: animate. The Egon that is in the game (egon_shepherd: the German Shepherd
// file's bones, CC BY 4.0 vinish.dev) with his bones drawn as Blender's solid shapes in front of the body. Tap a bone
// to pick it, drag to turn it about its joint; the hips can also be moved. Plain turning of bones (no leg solver):
// what is posed here is exactly what the game plays (bake_bones.mjs writes it into the .glb as a clip).
//
// A walk here is a loop of `frames` pictures and, per channel, keys {t, v} (as rig.js, the same smooth looping
// in-between): "bone:<name>" [qx, qy, qz, qw] = the bone's own turn, told in Egon's own space (up = +Y, nose = +Z,
// his left = +X); "pos:Hips" [x, y, z] = the hips moved (m). Text: EGONBONES1 {...}.
import * as Rig from "./rig.js";
import { V, fk } from "./walk.js";
const { add, sub, scl, dot, cross, norm, qmul, qinv, qrot, qaxis, RAD } = V;

export const MOVER = "Hips";
// the bones she sees first (her wish: a simple skeleton, "so I can keep track of what limbs I need to move")
const LEG = (e, s) => ["Upper", "Lower", "Pastern"].map((p) => `${e}_${p}_${s}`);
export const MAIN = ["Hips", "Spine", "Chest", "Neck1", "Head", "Jaw", "Tail1",
  ...LEG("Front", "L"), ...LEG("Front", "R"), ...LEG("Hind", "L"), ...LEG("Hind", "R")];
// where a bone's shape ends: at this bone's joint
const NEXT = { Hips: "Spine", Spine: "Chest", Chest: "Neck1", Neck1: "Neck2", Neck2: "Head", Tail1: "Tail2", Tail2: "Tail3",
  Tail3: "Tail4", Tail4: "Tail5", Shoulder_L: "Front_Upper_L", Shoulder_R: "Front_Upper_R" };
for (const e of ["Front", "Hind"]) for (const s of "LR") {
  NEXT[`${e}_Upper_${s}`] = `${e}_Lower_${s}`; NEXT[`${e}_Lower_${s}`] = `${e}_Pastern_${s}`; NEXT[`${e}_Pastern_${s}`] = `${e}_Paw_${s}`;
}
// a bone with no bone after it: its shape ends this far from its joint (m, as he stands)
const LEAF = { Head: [0.06, -0.05, 0.14], Jaw: [0.025, -0.012, 0.07], Ear_L: [0, 0.085, 0], Ear_R: [0, 0.085, 0], Tail5: [0.006, -0.05, -0.035],
  Front_Paw_L: [0, 0, 0.07], Front_Paw_R: [0, 0, 0.07], Hind_Paw_L: [0, 0, 0.07], Hind_Paw_R: [0, 0, 0.07] };
const SIDE = { L: "left", R: "right" };
export function plain(n, simple) {
  const m = /^(Front|Hind)_(Upper|Lower|Pastern|Paw)_([LR])$/.exec(n);
  if (m) return `${m[1]} ${SIDE[m[3]]}: ${{ Upper: "upper leg", Lower: "lower leg", Pastern: simple ? "paw" : "pastern", Paw: "toes" }[m[2]]}`;
  const o = { Hips: "Hips", Spine: "Back", Chest: "Chest", Neck1: simple ? "Neck" : "Neck (low)", Neck2: "Neck (high)", Head: "Head", Jaw: "Jaw",
    Ear_L: "Left ear", Ear_R: "Right ear", Shoulder_L: "Left shoulder blade", Shoulder_R: "Right shoulder blade", Tail1: simple ? "Tail" : "Tail (root)" };
  return o[n] || n.replace(/^Tail(\d)$/, "Tail $1");
}
const HEAD_YAW = 17.26;                                  // Tripo turned his head; mirrored about the straight head
const STRAIGHT = qaxis([0, 1, 0], -HEAD_YAW * RAD);
const UNDER_HEAD = new Set(["Jaw", "Ear_L", "Ear_R"]);
const qmirror = (q) => [q[0], -q[1], -q[2], q[3]];
const other = (n) => n.replace(/_([LR])$/, (m, s) => "_" + (s === "L" ? "R" : "L"));

// ---- the skeleton from the .glb's own list of nodes (as walk.js makeSkeleton, without the old Egon's legs) ----
export function makeSkeleton(gltfJson) {
  const nodes = gltfJson.nodes, joints = gltfJson.skins[0].joints;
  const parent = {}, isJoint = new Set(joints);
  nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
  const byName = {}, nameOf = {};
  for (const j of joints) { byName[nodes[j].name || ""] = j; nameOf[j] = nodes[j].name || ""; }
  const order = [];
  const visit = (j) => { order.push(j); for (const c of nodes[j].children || []) if (isJoint.has(c)) visit(c); };
  for (const j of joints) if (!isJoint.has(parent[j])) visit(j);
  const restR = {}, restT = {};
  for (const j of joints) { restR[j] = nodes[j].rotation || [0, 0, 0, 1]; restT[j] = nodes[j].translation || [0, 0, 0]; }
  const sk = { joints, order, parent: Object.fromEntries(joints.map((j) => [j, isJoint.has(parent[j]) ? parent[j] : -1])),
               byName, nameOf, restR, restT };
  const rest = fk(sk, restR, restT);
  sk.restWR = rest.WR; sk.restWP = rest.WP;
  sk.ground = { F: 0, H: 0 };                           // rig.js value() asks for it only for the old Egon's paws
  return sk;
}
const toLocal = (sk, j, q) => { const W = sk.restWR[j]; return qmul(sk.restR[j], qmul(qmul(qinv(W), q), W)); };
const fromLocal = (sk, j, R) => { const W = sk.restWR[j]; return qmul(qmul(W, qmul(qinv(sk.restR[j]), R)), qinv(W)); };
const parentWR = (sk, j) => (sk.parent[j] >= 0 ? sk.restWR[sk.parent[j]] : [0, 0, 0, 1]);

// ---- the whole pose at part t of the loop ----
export function evalDoc(sk, doc, t) {
  const R = {}, T = {};
  for (const j of sk.joints) { R[j] = sk.restR[j].slice(); T[j] = sk.restT[j].slice(); }
  for (const ch in doc.ch) {
    if (!doc.ch[ch].length) continue;
    const j = sk.byName[ch.slice(ch.indexOf(":") + 1)];
    if (j === undefined) continue;
    const v = Rig.value(sk, doc, ch, t);
    if (ch.startsWith("bone:")) R[j] = toLocal(sk, j, v);
    else if (ch.startsWith("pos:")) T[j] = add(sk.restT[j], qrot(qinv(parentWR(sk, j)), v.slice(0, 3)));
  }
  const { WR, WP } = fk(sk, R, T);
  return { R, T, WR, WP };
}
// a bone that can also be moved: the hips of the game's Egon; in her own skeleton every bone that hangs on nothing
export function isMover(name, sk) { return sk && sk.movers ? sk.movers.has(name) : name === MOVER; }
export function channelsOf(name, sk) { return isMover(name, sk) ? ["bone:" + name, "pos:" + name] : ["bone:" + name]; }
export function valueOf(sk, doc, ch, t) {
  const v = Rig.value(sk, doc, ch, t);
  return ch.startsWith("pos:") ? v.slice(0, 3) : v;
}
// every channel that has keys, at t (Copy pose)
export function poseAt(sk, doc, t) {
  const out = {};
  for (const ch in doc.ch) if (doc.ch[ch].length) out[ch] = valueOf(sk, doc, ch, t);
  return out;
}
export function mirrorPose(vals, sk) {
  const out = {};
  for (const ch in vals) {
    const v = vals[ch], n = ch.slice(ch.indexOf(":") + 1);
    if (sk && sk.mine) {               // her own skeleton: plain left <-> right by the names' .L / .R
      const o = n.replace(/\.([LR])$/, (m, s) => "." + (s === "L" ? "R" : "L"));
      out[ch.slice(0, ch.indexOf(":") + 1) + o] = ch.startsWith("pos:") ? [-v[0], v[1], v[2]] : qmirror(v);
      continue;
    }
    if (ch.startsWith("pos:")) { out[ch] = [-v[0], v[1], v[2]]; continue; }
    let q;
    if (n === "Head") q = qmul(qmirror(qmul(v, qinv(STRAIGHT))), STRAIGHT);
    else if (UNDER_HEAD.has(n)) q = qmul(qmul(qinv(STRAIGHT), qmirror(qmul(qmul(STRAIGHT, v), qinv(STRAIGHT)))), STRAIGHT);
    else q = qmirror(v);
    out["bone:" + other(n)] = q;
  }
  return out;
}
export function toText(doc) { return Rig.toText2(doc).replace(/^EGONWALK2 /, "EGONBONES1 "); }
export function fromText(text) {
  const s = String(text).trim();
  if (!s.startsWith("EGONBONES1 ")) throw new Error("This is not a walk from the Bones view (it starts with EGONBONES1).");
  return Rig.fromText2("EGONWALK2 " + s.slice(11));
}
// turn one bone by the turn r (Egon's own space) about its joint
export function turned(sk, doc, t, name, r) {
  const { WR } = evalDoc(sk, doc, t), j = sk.byName[name], pa = sk.parent[j];
  const up = pa >= 0 ? WR[pa] : [0, 0, 0, 1];
  return fromLocal(sk, j, qmul(qinv(up), qmul(r, WR[j])));
}
// the local turns and the hips' place, picture by picture (bake_bones.mjs)
export function frames(sk, doc, n) {
  const out = [];
  for (let f = 0; f <= n; f++) { const o = evalDoc(sk, doc, (f % n) / n); out.push({ R: o.R, T: o.T }); }
  return out;
}

// ---- the view (the page only) ----
export function makeBonesView({ THREE, scene, camera, renderer, stage }) {
  const LAYER = 2;
  let sk = null, model = null, map = {}, more = false, picked = null, clips = [];
  const shapes = {};                                   // bone name -> { mesh, edges }
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // Blender's octahedral bone: a point at the joint, a square a tenth along, a point at the end
  const w = 0.1, P = [[0, 0, 0], [w, w, w], [w, w, -w], [-w, w, -w], [-w, w, w], [0, 1, 0]];
  const F = [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]];
  const pos = [];
  for (const f of F) for (const i of f) pos.push(...P[i]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const edgeGeo = new THREE.EdgesGeometry(geo);
  const GREY = 0xb9bcbe, PICK = 0xffb347, LEFT = 0x9cc7ee, RIGHT = 0xf0a3b4;
  const colourOf = (n) => (/_L$/.test(n) ? LEFT : /_R$/.test(n) ? RIGHT : GREY);

  function build() {
    for (const j of sk.joints) {
      const n = sk.nameOf[j];
      if (n === "Root") continue;
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: colourOf(n), flatShading: true }));
      const edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x1b1d1f }));
      mesh.add(edges);
      mesh.layers.set(LAYER); edges.layers.set(LAYER);
      mesh.frustumCulled = false; edges.frustumCulled = false;
      group.add(mesh);
      shapes[n] = { mesh, j };
    }
  }
  const shown = (n) => !!shapes[n] && (more || MAIN.includes(n));
  // where bone n's shape ends, in the pose o
  function tail(n, o) {
    let k = n;
    while (NEXT[k]) {                                   // a hidden helper bone: the shape runs on to the next one shown
      k = NEXT[k];
      if (more || shown(k) || /_Paw_/.test(k)) return o.WP[sk.byName[k]];
    }
    const j = sk.byName[k], d = qmul(o.WR[j], qinv(sk.restWR[j]));
    return add(o.WP[j], qrot(d, LEAF[k] || [0, 0.05, 0]));
  }
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  let ends = {};                                        // bone name -> [joint, end] in the pose last drawn
  function draw(o) {
    ends = {};
    for (const n in shapes) {
      const s = shapes[n];
      s.mesh.visible = shown(n);
      if (!s.mesh.visible) continue;
      const a = o.WP[s.j], b = tail(n, o);
      const len = Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      s.mesh.position.set(a[0], a[1], a[2]);
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      s.mesh.quaternion.setFromUnitVectors(up, dir);
      const wide = Math.max(0.05, Math.min(0.15, len));      // long bones not fatter than a leg
      s.mesh.scale.set(wide, len, wide);
      s.mesh.material.color.setHex(n === picked ? PICK : colourOf(n));
      s.mesh.material.emissive.setHex(n === picked ? 0x553300 : 0x000000);
      ends[n] = [a, b];
    }
  }
  function apply(o) {
    for (const j in map) {
      const r = o.R[j], p = o.T[j];
      map[j].quaternion.set(r[0], r[1], r[2], r[3]);
      map[j].position.set(p[0], p[1], p[2]);
    }
  }
  // the bone nearest to a point of the picture (px), within `reach` px: easy to hit with a pen
  const v3 = new THREE.Vector3();
  function screen(p) {
    v3.set(p[0], p[1], p[2]).project(camera);
    return [(v3.x + 1) / 2 * stage.clientWidth, (1 - v3.y) / 2 * stage.clientHeight, v3.z];
  }
  function pickAt(x, y, reach = 26) {
    let best = null, bd = reach;
    for (const n in ends) {
      const a = screen(ends[n][0]), b = screen(ends[n][1]);
      const ux = b[0] - a[0], uy = b[1] - a[1], l2 = ux * ux + uy * uy || 1;
      const k = Math.max(0.08, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / l2));   // not right on the joint: that is the bone before
      const d = Math.hypot(x - a[0] - ux * k, y - a[1] - uy * k) - (n === picked ? 4 : 0);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // a clip of the game's Egon as keys (a key every `every` pictures)
  function fromClip(name, every = 2, still = false) {
    const clip = clips.find((c) => c.name === name);
    const mixer = new THREE.AnimationMixer(model);
    const act = mixer.clipAction(clip);
    act.play();
    const n = still ? 26 : Math.max(4, Math.round(clip.duration * Rig.FPS));
    const doc = { v: 2, frames: n, g: false, ch: {} };
    const sample = (f) => {
      mixer.setTime(still ? 0 : (f / n) * clip.duration);
      const vals = {};
      for (const j in map) {
        const q = map[j].quaternion, name2 = sk.nameOf[j];
        if (name2 === "Root") continue;
        vals["bone:" + name2] = fromLocal(sk, +j, [q.x, q.y, q.z, q.w]);
        if (name2 === MOVER) {
          const p = map[j].position;
          vals["pos:" + name2] = qrot(parentWR(sk, +j), sub([p.x, p.y, p.z], sk.restT[j]));
        }
      }
      return vals;
    };
    const all = [];
    for (let f = 0; f < n; f += every) { all.push([f, sample(f)]); if (still) break; }
    const moves = (ch) => all.some(([, v]) => v[ch].some((x, c) => Math.abs(x - (ch.startsWith("bone:") && c === 3 ? 1 : 0)) > 2e-4));
    for (const ch in all[0][1]) if (moves(ch)) for (const [f, v] of all) Rig.setKey(doc, ch, f / n, v[ch]);
    act.stop(); mixer.uncacheRoot(model);
    return doc;
  }

  return {
    LAYER, group,
    get ready() { return !!sk; },
    get sk() { return sk; },
    get picked() { return picked; },
    set picked(n) { picked = n; },
    get more() { return more; },
    set more(m) { more = m; if (picked && !shown(picked)) picked = null; },
    get clipNames() { return clips.map((c) => c.name); },
    start(gltf) {
      model = gltf.scene;
      sk = makeSkeleton(gltf.parser.json);
      clips = gltf.animations || [];
      model.traverse((o) => {
        const a = gltf.parser.associations.get(o);
        if (a && a.nodes !== undefined && sk.restR[a.nodes]) map[a.nodes] = o;
        if (o.isMesh) {
          o.frustumCulled = false;
          for (const m of [].concat(o.material)) { if ("metalness" in m) { m.metalness = 0; m.roughness = 0.85; } }
        }
      });
      model.visible = false;
      scene.add(model);
      build();
    },
    show(on, shapes = on) { if (model) model.visible = on; group.visible = shapes; },
    get meshes() { const l = []; if (model) model.traverse((o) => { if (o.isMesh) l.push(o); }); return l; },
    frame(doc, t) { const o = evalDoc(sk, doc, t); apply(o); draw(o); return o; },
    pickAt, screen, fromClip, shown,
    ends: () => ends,
    label(n) { return plain(n, !more); },
  };
}
