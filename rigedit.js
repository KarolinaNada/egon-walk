// RIG VIEW (World, card #329 step 2a, her wish 2026-12-11: "I wanna be to rig ... the armature just like this in our
// app"; she learns from a Blender video, so Blender's order and words): her OWN bones on Egon's body.
//   Add bone   drag on the body: where the pen goes down is the bone's head, where it lifts its tail
//   Extrude    with a bone picked: drag, the next bone grows from its tail (its child, joined to it)
//   Name       a tap on a name, or typed; left and right bones end in .L / .R as in Blender
//   Symmetrize every .L bone gets its .R twin across his middle (and the other way round)
//   Parent     a loose bone made the child of another (keeps its place), Delete
// A bone drawn in the side view lies in the MIDDLE of the body part under the pen (so a leg's bones lie inside the
// near leg), the front view corrects sideways. Step 2b (not here yet): "Parent with automatic weights" binds the skin.
//
// The rig: { bones: [{ name, head: [x, y, z], tail: [x, y, z], parent: index or -1, joined: bool }] } in Egon's own
// space (m; up = +Y, nose = +Z, his left = +X). Text: EGONRIG1 {...}.

export const NAMES = ["Hips", "Spine", "Chest", "Neck", "Head", "Jaw", "Tail", "Ear.L", "Shoulder.L",
  "Front upper leg.L", "Front lower leg.L", "Front paw.L", "Hind upper leg.L", "Hind lower leg.L", "Hind paw.L"];
const r4 = (v) => v.map((x) => +x.toFixed(4));
export function toText(rig) {
  return "EGONRIG1 " + JSON.stringify({ b: rig.bones.map((b) => [b.name, ...r4(b.head), ...r4(b.tail), b.parent, b.loose ? 2 : b.joined ? 1 : 0]) });
}
export function fromText(text) {
  const s = String(text).trim();
  if (!s.startsWith("EGONRIG1 ")) throw new Error("This is not a rig from the Rig view (it starts with EGONRIG1).");
  let o;
  try { o = JSON.parse(s.slice(9)); } catch (e) { throw new Error("The rig text is cut off or changed: copy it again, whole."); }
  const bones = (o.b || []).filter((b) => Array.isArray(b) && b.length >= 9 && b.slice(1, 8).every((x) => isFinite(+x)))
    .map((b) => ({ name: String(b[0]).slice(0, 40), head: b.slice(1, 4).map(Number), tail: b.slice(4, 7).map(Number), parent: +b[7], joined: +b[8] === 1, loose: +b[8] === 2 }));
  for (const b of bones) if (!(b.parent >= 0 && b.parent < bones.length)) { b.parent = -1; b.joined = false; }
  return { bones };
}
// Blender's way with a name that is taken: Bone, Bone.001, Bone.002 (a side ending stays last: Leg.001.L)
export function freeName(rig, want, but = -1) {
  const taken = new Set(rig.bones.filter((_, i) => i !== but).map((b) => b.name));
  if (!taken.has(want)) return want;
  const m = /^(.*?)(\.[LR])?$/.exec(want), base = m[1].replace(/\.\d{3}$/, ""), side = m[2] || "";
  for (let k = 1; k < 999; k++) { const n = base + "." + String(k).padStart(3, "0") + side; if (!taken.has(n)) return n; }
  return want;
}
const twinName = (n) => (/\.L$/.test(n) ? n.replace(/\.L$/, ".R") : /\.R$/.test(n) ? n.replace(/\.R$/, ".L") : null);
const flip = (p) => [-p[0], p[1], p[2]];
// every bone with a side gets its twin on the other side (an existing twin is laid anew); returns how many
export function symmetrize(rig) {
  const at = () => Object.fromEntries(rig.bones.map((b, i) => [b.name, i]));
  let made = 0;
  const src = rig.bones.map((b, i) => i).filter((i) => {
    const t = twinName(rig.bones[i].name);
    if (!t) return false;
    // both sides drawn: the left one leads (as Blender's Symmetrize in its usual direction)
    return /\.L$/.test(rig.bones[i].name) || at()[t] === undefined;
  });
  for (const i of src) {
    const b = rig.bones[i], t = twinName(b.name);
    let k = at()[t];
    if (k === undefined) { rig.bones.push({ name: t, head: [0, 0, 0], tail: [0, 0, 0], parent: -1, joined: false }); k = rig.bones.length - 1; }
    Object.assign(rig.bones[k], { head: flip(b.head), tail: flip(b.tail), joined: b.joined, loose: !!b.loose });
    made++;
  }
  for (const i of src) {               // the twins' parents: the parent's own twin, or the same middle bone
    const b = rig.bones[i], k = at()[twinName(b.name)];
    if (b.parent < 0) { rig.bones[k].parent = -1; continue; }
    const pt = twinName(rig.bones[b.parent].name);
    rig.bones[k].parent = pt && at()[pt] !== undefined ? at()[pt] : b.parent;
  }
  return made;
}
export function remove(rig, i) {
  const gone = rig.bones[i];
  rig.bones.splice(i, 1);
  for (const b of rig.bones) {
    if (b.parent === i) { b.parent = gone.parent; b.joined = false; }
    if (b.parent > i) b.parent--;
  }
}
const under = (rig, i, k) => { for (let p = k; p >= 0; p = rig.bones[p].parent) if (p === i) return true; return false; };
export function setParent(rig, child, parent) {
  if (child === parent || under(rig, child, parent)) return false;      // never its own child's child
  rig.bones[child].parent = parent;
  rejoin(rig);
  return true;
}
// ---- joints that are joined (her wish 2026-12-11: "when I put the bone joints close to each other, they will have to
// connect"; her photo: joints put together in the side view lay at different depths). Two joints are joined when they
// are at the very same place in all three directions; a bone's start on its parent's tip is Blender's "Connected".
const near = (a, b, e = 1e-3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e;
export function rejoin(rig) {
  for (const b of rig.bones) b.joined = b.parent >= 0 && !b.loose && near(b.head, rig.bones[b.parent].tail);
}
// move a joint. weld: every joint at the same place goes along (a start that was disconnected stays behind);
// without: only the bones connected to it (parent's tip and its connected children)
export function moveJoint(rig, i, part, to, weld = true) {
  const b = rig.bones[i], old = b[part].slice();
  if (weld && !(part === "head" && b.loose)) {
    for (const c of rig.bones) for (const pt of ["head", "tail"])
      if (near(c[pt], old) && !(pt === "head" && c.loose && c !== b)) c[pt] = to.slice();
  } else if (part === "tail") {
    b.tail = to.slice();
    rig.bones.forEach((c) => { if (c.parent === i && c.joined) c.head = to.slice(); });
  } else {
    b.head = to.slice();
    if (b.joined && b.parent >= 0) {
      rig.bones[b.parent].tail = to.slice();
      rig.bones.forEach((c, k) => { if (k !== i && c.parent === b.parent && c.joined) c.head = to.slice(); });
    }
  }
  rejoin(rig);
}
export function subtree(rig, i) {
  const out = new Set([i]);
  let grew = true;
  while (grew) { grew = false; rig.bones.forEach((c, k) => { if (!out.has(k) && out.has(c.parent)) { out.add(k); grew = true; } }); }
  return out;
}
// joint (i, part) was dropped on joint (k, kp): it takes that joint's exact place; a start on a tip becomes that
// bone's connected child, a tip on a loose bone's start takes that bone as its child
export function connect(rig, i, part, k, kp) {
  const to = rig.bones[k][kp].slice();
  if (part === "head") rig.bones[i].loose = false;
  moveJoint(rig, i, part, to, true);
  rig.bones[i][part] = to.slice();
  if (part === "head") {
    const order = kp === "tail" ? [k, ...rig.bones.keys()] : [...rig.bones.keys()];
    for (const t of order) if (t !== i && near(rig.bones[t].tail, to) && setParent(rig, i, t)) break;
  } else {
    rig.bones.forEach((c, m) => { if (m !== i && c.parent < 0 && near(c.head, to)) { c.loose = false; setParent(rig, m, i); } });
  }
  rejoin(rig);
}
// a picked bone let go of its parent's tip (Blender's Disconnect Bone): it keeps its parent, its start moves alone
export function disconnect(rig, i) { rig.bones[i].loose = true; rejoin(rig); }
// every pair of joints that are close is joined at once (repairs a rig drawn before): closer than `d` m, or on top of
// each other in the side view and less than `depth` m apart sideways; never a left bone with a right one
export function connectAll(rig, d = 0.025, depth = 0.09) {
  const J = [];
  rig.bones.forEach((b, i) => { for (const part of ["head", "tail"]) J.push({ i, part, p: b[part] }); });
  const side = (n) => (/\.L$/.test(n) ? 1 : /\.R$/.test(n) ? -1 : 0);
  const root = J.map((_, k) => k), find = (k) => (root[k] === k ? k : (root[k] = find(root[k])));
  let made = 0;
  for (let a = 0; a < J.length; a++) for (let b = a + 1; b < J.length; b++) {
    const A = J[a], B = J[b];
    if (A.i === B.i || near(A.p, B.p)) continue;
    if (side(rig.bones[A.i].name) * side(rig.bones[B.i].name) < 0) continue;
    const flat = Math.hypot(A.p[1] - B.p[1], A.p[2] - B.p[2]), dx = Math.abs(A.p[0] - B.p[0]);
    if (!(Math.hypot(flat, dx) < d || (flat < d * 0.6 && dx < depth))) continue;
    if (find(a) !== find(b)) { root[find(b)] = find(a); made++; }
  }
  if (!made) return 0;
  const groups = {};
  J.forEach((j, k) => (groups[find(k)] = groups[find(k)] || []).push(j));
  for (const g of Object.values(groups)) {
    if (g.length < 2) continue;
    const tip = g.find((j) => j.part === "tail"), to = (tip || g[0]).p.slice();
    for (const j of g) { rig.bones[j.i][j.part] = to.slice(); if (j.part === "head") rig.bones[j.i].loose = false; }
    if (tip) for (const j of g) if (j.part === "head" && j.i !== tip.i && rig.bones[j.i].parent !== tip.i) setParent(rig, j.i, tip.i);
  }
  rejoin(rig);
  return made;
}

// Blender's octahedral bones with a ball at each end, drawn from a list [{ a, b, name, on }] (also used by myrig.js)
export function makeBoneShapes({ THREE, group, layer }) {
  const w = 0.1, P = [[0, 0, 0], [w, w, w], [w, w, -w], [-w, w, -w], [-w, w, w], [0, 1, 0]];
  const F = [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]];
  const pos = [];
  for (const f of F) for (const i of f) pos.push(...P[i]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const edgeGeo = new THREE.EdgesGeometry(geo), ballGeo = new THREE.SphereGeometry(1, 14, 10);
  const GREY = 0xb9bcbe, PICK = 0xffb347, LEFT = 0x9cc7ee, RIGHT = 0xf0a3b4;
  const colourOf = (n) => (/\.L$/.test(n) ? LEFT : /\.R$/.test(n) ? RIGHT : GREY);
  const pool = [];
  function shape(k) {
    while (pool.length <= k) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ flatShading: true }));
      const edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x1b1d1f }));
      mesh.add(edges);
      const balls = [0, 1].map(() => new THREE.Mesh(ballGeo, new THREE.MeshLambertMaterial({ color: 0xe9e2d0 })));
      for (const o of [mesh, edges, ...balls]) { o.layers.set(layer); o.frustumCulled = false; }
      group.add(mesh, ...balls);
      pool.push({ mesh, balls });
    }
    return pool[k];
  }
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  function draw(list) {
    pool.forEach((s, k) => { const v = k < list.length; s.mesh.visible = v; s.balls[0].visible = s.balls[1].visible = v; });
    list.forEach((it, k) => {
      const s = shape(k), a = it.a, b = it.b;
      const len = Math.max(0.004, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      s.mesh.visible = true;
      s.mesh.position.set(a[0], a[1], a[2]);
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      s.mesh.quaternion.setFromUnitVectors(up, dir);
      const wide = Math.max(0.05, Math.min(0.15, len));
      s.mesh.scale.set(wide, len, wide);
      s.mesh.material.color.setHex(it.on ? PICK : colourOf(it.name));
      s.mesh.material.emissive.setHex(it.on ? 0x553300 : 0x000000);
      [a, b].forEach((p, e) => {
        const ball = s.balls[e];
        ball.visible = true;
        ball.position.set(p[0], p[1], p[2]);
        ball.scale.setScalar(it.on ? 0.012 : 0.007);
        ball.material.color.setHex(it.on ? 0xffd9a0 : 0xe9e2d0);
      });
    });
  }
  return { draw };
}

// move a whole bone (Blender's G): the bones that hang on it go along; it lets go of its parent's tip
export function moveBone(rig, i, d) {
  const go = (k) => {
    const b = rig.bones[k];
    b.head = b.head.map((x, c) => x + d[c]); b.tail = b.tail.map((x, c) => x + d[c]);
    rig.bones.forEach((c, m) => { if (c.parent === k) go(m); });
  };
  go(i);
  rejoin(rig);
}
// one more joint in the middle of a bone (Blender's Subdivide): returns the new bone's place in the list
export function subdivide(rig, i) {
  const b = rig.bones[i], mid = b.head.map((x, c) => (x + b.tail[c]) / 2);
  rig.bones.push({ name: "", head: mid.slice(), tail: b.tail.slice(), parent: i, joined: true });
  const k = rig.bones.length - 1;
  rig.bones.forEach((c, m) => { if (m !== k && c.parent === i) c.parent = k; });
  b.tail = mid;
  rig.bones[k].name = freeName(rig, b.name);
  return k;
}

// ---- the view (the page only) ----
export function makeRigView({ THREE, scene, camera, stage, layer }) {
  let rig = { bones: [] }, picked = -1, bodies = [];
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const shapes = makeBoneShapes({ THREE, group, layer });
  const v3 = new THREE.Vector3();
  let ghost = null;                                     // a bone being drawn: [head, tail]
  let mark = null;                                      // the joint a drop would join now: it lights up
  const markBall = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: 0.85 }));
  markBall.layers.set(layer); markBall.frustumCulled = false; markBall.visible = false;
  group.add(markBall);
  function draw() {
    const list = rig.bones.map((b, i) => ({ a: b.head, b: b.tail, name: b.name, on: i === picked }));
    if (ghost) list.push({ a: ghost[0], b: ghost[1], name: "", on: true });
    shapes.draw(list);
    markBall.visible = !!mark;
    if (mark) markBall.position.set(mark[0], mark[1], mark[2]);
  }
  function screen(p) {
    v3.set(p[0], p[1], p[2]).project(camera);
    return [(v3.x + 1) / 2 * stage.clientWidth, (1 - v3.y) / 2 * stage.clientHeight];
  }
  // what is under the pen: a joint of the picked bone first (to move it), else the nearest bone
  function pickAt(x, y, reach = 24) {
    if (picked >= 0 && rig.bones[picked]) {
      for (const part of ["tail", "head"]) {
        const s = screen(rig.bones[picked][part]);
        if (Math.hypot(x - s[0], y - s[1]) < reach * 0.7) return { bone: picked, part };
      }
    }
    let best = -1, bd = reach;
    rig.bones.forEach((b, i) => {
      const a = screen(b.head), c = screen(b.tail), ux = c[0] - a[0], uy = c[1] - a[1], l2 = ux * ux + uy * uy || 1;
      const k = Math.max(0.1, Math.min(0.9, ((x - a[0]) * ux + (y - a[1]) * uy) / l2));
      const d = Math.hypot(x - a[0] - ux * k, y - a[1] - uy * k) - (i === picked ? 4 : 0);
      if (d < bd) { bd = d; best = i; }
    });
    return best >= 0 ? { bone: best, part: "body" } : null;
  }
  // the joint nearest to a point of the picture, within `reach` px; skip(p, bone, part) leaves joints out
  function jointNear(x, y, reach, skip) {
    let best = null, bd = reach;
    rig.bones.forEach((b, i) => { for (const part of ["tail", "head"]) {
      if (skip && skip(b[part], i, part)) continue;
      const s = screen(b[part]), d = Math.hypot(x - s[0], y - s[1]);
      if (d < bd - 0.01) { bd = d; best = { bone: i, part, p: b[part].slice() }; }
    } });
    return best;
  }
  // the point in the MIDDLE of the body part under the pen (x, y in px of the stage); null where there is no body
  const ray = new THREE.Raycaster();
  function inside(x, y) {
    ray.setFromCamera(new THREE.Vector2((x / stage.clientWidth) * 2 - 1, -(y / stage.clientHeight) * 2 + 1), camera);
    const sides = bodies.map((m) => [].concat(m.material).map((mt) => mt.side));
    bodies.forEach((m) => [].concat(m.material).forEach((mt) => (mt.side = THREE.DoubleSide)));
    const hits = ray.intersectObjects(bodies, false).map((h) => h.distance);
    bodies.forEach((m, i) => [].concat(m.material).forEach((mt, k) => (mt.side = sides[i][k])));
    if (hits.length < 2) return null;
    // in and out of the nearest part that is thicker than a tuft of fur; else the widest stretch inside
    let pair = null;
    for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 0.03) { pair = [hits[i], hits[i + 1]]; break; }
    if (!pair) { pair = [hits[0], hits[1]]; for (let i = 0; i + 1 < hits.length; i++) if (hits[i + 1] - hits[i] > pair[1] - pair[0]) pair = [hits[i], hits[i + 1]]; }
    const p = ray.ray.at((pair[0] + pair[1]) / 2, new THREE.Vector3());
    return [p.x, p.y, p.z];
  }
  // the point under the pen at the same depth (seen from the camera) as `through`
  const plane = new THREE.Plane(), hit = new THREE.Vector3(), cdir = new THREE.Vector3();
  function atDepth(x, y, through) {
    camera.getWorldDirection(cdir);
    plane.setFromNormalAndCoplanarPoint(cdir, new THREE.Vector3(...through));
    ray.setFromCamera(new THREE.Vector2((x / stage.clientWidth) * 2 - 1, -(y / stage.clientHeight) * 2 + 1), camera);
    return ray.ray.intersectPlane(plane, hit) ? [hit.x, hit.y, hit.z] : null;
  }

  return {
    group, draw, pickAt, inside, atDepth, screen, jointNear,
    set mark(p) { mark = p; },
    get rig() { return rig; },
    set rig(r) { rig = r; if (picked >= rig.bones.length) picked = -1; },
    get picked() { return picked; },
    set picked(i) { picked = i; },
    set ghost(g) { ghost = g; },
    setBodies(list) { bodies = list; },
    show(on) { group.visible = on; },
  };
}
