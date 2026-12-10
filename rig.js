// EGON POSED BY HAND, WITH KEYS (World, card #316, 2026-12-10). Like Blender's posing, for fingers.
// One file used twice: by the page (pose.js, live) and by bake.mjs (Node, into egon_tripo.glb), so the page and the
// game play the very same motion.
//
// A walk here ("doc") is a loop of `frames` pictures (30 a second) and, per channel, a list of keys {t, v}
// (t = part of the loop, 0..1). Between keys the values go smoothly (a looping cubic through the keys), so the step
// loops by itself (the last picture runs into the first). The channels:
//   "root"         the whole dog: [x, y, z] moved (m) and [qx, qy, qz, qw] turned
//   "paw:FL" ..    a paw: [x, y, z] where it is (m, Egon's own space: up = +Y, nose = +Z, his left = +X),
//                  the wrist / hock fold (degrees), the toes (degrees, + = up) and the paw's own tilt (degrees, + = toes
//                  up; her wish 2026-12-10: the paw by itself). The leg follows (walk.js solveLeg). Walks saved before
//                  the tilt have 5 numbers here: the 6th counts as 0.
//   "bone:<name>"  any other bone turned: [qx, qy, qz, qw], a turn in Egon's own space (as Blender's turn() in
//                  rig_tripo_animal.py), so mirroring is plain
// The shoulder blades are left to the leg solver (they swing with the front legs).
import { pose, defaults, loopSeconds, solveLeg, fk, V, HEAD_YAW } from "./walk.js";
const { add, sub, scl, dot, cross, norm, qmul, qinv, qrot, qaxis, RAD } = V;

export const FPS = 30;
export const LEGS = ["FL", "FR", "HL", "HR"];
const AUTO = new Set(["Spine_4", "bone_17"]);           // shoulder blades: the leg solver moves them
const STRAIGHT = qaxis([0, 1, 0], -HEAD_YAW * RAD);    // Tripo turned his head; this turns it straight
// left <-> right, for "paste mirrored"
const MIRROR = { bone_29: "bone_35", bone_35: "bone_29", bone_8: "Head_3", Head_3: "bone_8", FL: "FR", FR: "FL",
                 HL: "HR", HR: "HL" };

export function fkBones(sk) {
  return Object.keys(sk.byName).filter((n) => n !== "Root" && !/Limb_/.test(n) && !AUTO.has(n));
}

// ---- small maths ----
function qfromto(a, b) {               // the turn that brings direction a onto direction b
  const u = norm(a), w = norm(b), c = dot(u, w);
  if (c < -0.9999) { const ax = norm(Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 1, 0])); return [...ax, 0]; }
  const x = cross(u, w), q = [x[0], x[1], x[2], 1 + c], l = Math.hypot(...q);
  return q.map((k) => k / l);
}
function qpow(q, k) {                  // part k of a turn
  const w = Math.max(-1, Math.min(1, q[3])), a = Math.acos(w) * 2, s = Math.sin(a / 2);
  if (s < 1e-9) return [0, 0, 0, 1];
  return qaxis([q[0] / s, q[1] / s, q[2] / s], a * k);
}
const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const qnorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((k) => k / l); };
const qmirror = (q) => [q[0], -q[1], -q[2], q[3]];     // the same turn seen in a mirror (left <-> right)

// a turn q in Egon's own space <-> the bone's own rotation
const toLocal = (sk, j, q) => { const W = sk.restWR[j]; return qmul(sk.restR[j], qmul(qmul(qinv(W), q), W)); };
const fromLocal = (sk, j, R) => { const W = sk.restWR[j]; return qmul(qmul(W, qmul(qinv(sk.restR[j]), R)), qinv(W)); };

// ---- the values between the keys ----
function rest(sk, ch) {
  if (ch === "root") return [0, 0, 0, 0, 0, 0, 1];
  if (ch.startsWith("paw:")) {
    const leg = ch.slice(4), p = sk.restWP[sk.legs[leg][3]];
    return [p[0], sk.ground[leg[0]], p[2], 0, 0, 0];
  }
  return [0, 0, 0, 1];
}
const DOWN = 0.003;                    // a paw this near the ground (m) is down
const QAT = (ch) => (ch === "root" ? 3 : ch.startsWith("bone:") ? 0 : -1);   // where a quaternion starts, if any

export function value(sk, doc, ch, t) {
  let keys = doc.ch[ch];
  if (!keys || !keys.length) return rest(sk, ch);
  const R0 = rest(sk, ch);
  if (keys.some((k) => k.v.length < R0.length)) keys = keys.map((k) => ({ t: k.t, v: k.v.concat(R0.slice(k.v.length)) }));
  if (keys.length === 1) return keys[0].v.slice();
  const n = keys.length, fm = ((t % 1) + 1) % 1;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (keys[k].t <= fm) i = k;
  const K = (o) => {                   // the key o places on from i, its time carried round the loop
    const m = i + o, w = Math.floor(m / n), k = keys[((m % n) + n) % n];
    return { t: k.t + w, v: k.v };
  };
  const k0 = K(-1), k1 = K(0), k2 = K(1), k3 = K(2);
  let x = fm; if (x < k1.t) x += 1;
  const vs = [k0.v, k1.v, k2.v, k3.v].map((v) => v.slice());
  const qa = QAT(ch);
  if (qa >= 0) for (const v of [vs[0], vs[2], vs[3]]) {     // quaternions on the same side as key i
    if (v[qa] * vs[1][qa] + v[qa + 1] * vs[1][qa + 1] + v[qa + 2] * vs[1][qa + 2] + v[qa + 3] * vs[1][qa + 3] < 0)
      for (let c = qa; c < qa + 4; c++) v[c] = -v[c];
  }
  const h = k2.t - k1.t, s = h > 0 ? (x - k1.t) / h : 0;
  if (ch.startsWith("paw:")) {       // a paw down at both keys stands: it goes straight from one to the other
    const g = sk.ground[ch[4]] + DOWN;
    if (vs[1][1] <= g && vs[2][1] <= g) return vs[1].map((a, c) => a + (vs[2][c] - a) * s);
  }
  const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = -2 * s ** 3 + 3 * s ** 2, h11 = s ** 3 - s ** 2;
  const out = vs[1].map((a, c) => {
    const m1 = (vs[2][c] - vs[0][c]) / ((k2.t - k0.t) || 1), m2 = (vs[3][c] - vs[1][c]) / ((k3.t - k1.t) || 1);
    return h00 * a + h10 * h * m1 + h01 * vs[2][c] + h11 * h * m2;
  });
  if (qa >= 0) { const q = qnorm(out.slice(qa, qa + 4)); for (let c = 0; c < 4; c++) out[qa + c] = q[c]; }
  return out;
}

// ---- the whole pose at part t of the loop ----
export function evalDoc(sk, doc, t) {
  const R = {}, T = {};
  for (const j of sk.joints) { R[j] = sk.restR[j].slice(); T[j] = sk.restT[j].slice(); }
  const j0 = sk.byName.Root, rv = value(sk, doc, "root", t);
  T[j0] = add(sk.restT[j0], qrot(sk.restR[j0], qrot(qinv(sk.restWR[j0]), rv.slice(0, 3))));
  R[j0] = toLocal(sk, j0, rv.slice(3, 7));
  for (const ch in doc.ch) {
    if (!ch.startsWith("bone:") || !doc.ch[ch].length) continue;
    const j = sk.byName[ch.slice(5)];
    if (j !== undefined) R[j] = toLocal(sk, j, value(sk, doc, ch, t));
  }
  const { WR, WP } = fk(sk, R, T);
  const rootD = qmul(WR[j0], qinv(sk.restWR[j0]));
  const f = qrot(rootD, [0, 0, 1]), side = qrot(rootD, [1, 0, 0]);
  let miss = 0;
  const paws = {};
  for (const leg of LEGS) {
    const v = value(sk, doc, "paw:" + leg, t);
    const P = [v[0], doc.g ? Math.max(v[1], sk.ground[leg[0]]) : v[1], v[2]];
    paws[leg] = P;
    const [l0] = sk.legs[leg], l3 = sk.legs[leg][3];
    const wide = dot(sub(P, WP[l0]), side) - (sk.restWP[l3][0] - sk.restWP[l0][0]);
    const r = solveLeg(sk, R, T, WR, WP, leg, P, v[3], wide, f, rootD);
    miss = Math.max(miss, r.miss);
    if (v[5]) {                        // the paw tilted by itself
      const l3 = sk.legs[leg][3], pa = sk.parent[l3];
      R[l3] = qmul(qinv(WR[pa]), qmul(qaxis(r.n, -v[5] * RAD), WR[l3]));
      fk(sk, R, T, WR, WP, l3);
    }
    if (v[4]) {                        // the toes
      const l4 = sk.toes[leg], pa = sk.parent[l4];
      R[l4] = qmul(qinv(WR[pa]), qmul(qaxis(r.n, -v[4] * RAD), WR[l4]));
      fk(sk, R, T, WR, WP, l4);
    }
  }
  return { R, T, WR, WP, miss, paws };
}

export function prepare(sk) {          // what rig.js needs besides walk.js's skeleton
  sk.toes = {};
  for (const leg of LEGS) sk.toes[leg] = sk.byName[`${leg[0] === "F" ? 0 : 1}_${leg[1] === "L" ? "Left" : "Right"}_Limb_4`];
  return sk;
}

// ---- keys ----
export function snap(doc, t) { return (Math.round((((t % 1) + 1) % 1) * doc.frames) % doc.frames) / doc.frames; }
const wrap = (t) => ((t % 1) + 1) % 1;
export function setKey(doc, ch, t, v) {
  const keys = (doc.ch[ch] = doc.ch[ch] || []), half = 0.5 / doc.frames;
  const at = keys.findIndex((k) => Math.abs(k.t - t) < half || Math.abs(k.t - t) > 1 - half);
  t = wrap(t);
  const k = { t, v: v.map((x) => +x.toFixed(5)) };
  if (at >= 0) keys[at] = k; else { keys.push(k); keys.sort((a, b) => a.t - b.t); }
}
export function deleteKey(doc, chs, t) {
  const half = 0.5 / doc.frames;
  let gone = 0;
  for (const ch of chs) {
    const keys = doc.ch[ch] || [];
    const left = keys.filter((k) => !(Math.abs(k.t - t) < half || Math.abs(k.t - t) > 1 - half));
    gone += keys.length - left.length;
    doc.ch[ch] = left;
  }
  return gone;
}
export function keyTimes(doc, chs) {
  const s = new Set();
  for (const ch of chs || Object.keys(doc.ch)) for (const k of doc.ch[ch] || []) s.add(Math.round(k.t * doc.frames));
  return [...s].sort((a, b) => a - b).map((f) => f / doc.frames);
}
export function allChannels(sk) {
  return ["root", ...LEGS.map((l) => "paw:" + l), ...fkBones(sk).map((n) => "bone:" + n)];
}
export function poseAt(sk, doc, t) {   // every channel that moves, at t (for Copy pose)
  const out = {};
  for (const ch of allChannels(sk)) if (ch === "root" || ch.startsWith("paw:") || (doc.ch[ch] || []).length) out[ch] = value(sk, doc, ch, t);
  return out;
}
export function pastePose(doc, vals, t) { for (const ch in vals) setKey(doc, ch, t, vals[ch]); }

// left <-> right. Tripo turned his head, so the head's own turns are mirrored about the straightened head.
const UNDER_HEAD = new Set(["bone_8", "bone_10", "Head_3"]);
export function mirrorPose(vals) {
  const out = {};
  for (const ch in vals) {
    const v = vals[ch];
    if (ch === "root") out.root = [-v[0], v[1], v[2], ...qmirror(v.slice(3, 7))];
    else if (ch.startsWith("paw:")) out["paw:" + MIRROR[ch.slice(4)]] = [-v[0], ...v.slice(1)];
    else {
      const n = ch.slice(5), m = MIRROR[n] || n;
      let q;
      if (n === "Head_2") q = qmul(qmirror(qmul(v, qinv(STRAIGHT))), STRAIGHT);
      else if (UNDER_HEAD.has(n)) q = qmul(qmul(qinv(STRAIGHT), qmirror(qmul(qmul(STRAIGHT, v), qinv(STRAIGHT)))), STRAIGHT);
      else q = qmirror(v);
      out["bone:" + m] = q;
    }
  }
  return out;
}

// ---- starting points ----
export function standing(sk) {
  const doc = { v: 2, frames: 26, g: true, ch: {} };
  setKey(doc, "root", 0, rest(sk, "root"));
  setKey(doc, "bone:Head_2", 0, STRAIGHT);
  for (const leg of LEGS) setKey(doc, "paw:" + leg, 0, rest(sk, "paw:" + leg));
  return doc;
}
// a walk from the sliders' maths (her film, her sheets, or her slider walk) as keys on the handles
export function fromWalk(sk, p) {
  const frames = Math.max(8, Math.round(loopSeconds(p) * FPS));
  const doc = { v: 2, frames, g: true, ch: {} };
  const j0 = sk.byName.Root, bones = fkBones(sk);
  const all = Array.from({ length: frames }, (_, f) => pose(sk, p, f / frames));
  const moves = (j) => all.some((o) => 1 - Math.abs(dot4(o.R[j], sk.restR[j])) > 1e-9);
  const moving = bones.filter((n) => moves(sk.byName[n]));
  // the body and the bones: a key every second picture
  for (let f = 0; f < frames; f += 2) {
    const o = all[f], t = f / frames;
    setKey(doc, "root", t, [...sub(o.T[j0], sk.restT[j0]), ...fromLocal(sk, j0, o.R[j0])]);
    for (const n of moving) setKey(doc, "bone:" + n, t, fromLocal(sk, sk.byName[n], o.R[sk.byName[n]]));
  }
  // a paw: a key where it lands and where it lifts (it stands straight between them), where the heel peels off,
  // and every picture while it is in the air (a swing is quick: 4 to 8 pictures)
  for (const leg of LEGS) {
    const g = sk.ground[leg[0]] + DOWN, down = all.map((o) => o.legs[leg].P[1] <= g);
    const want = new Set();
    for (let f = 0; f < frames; f++) {
      const prev = down[(f - 1 + frames) % frames], next = down[(f + 1) % frames];
      if (down[f] && (!prev || !next)) want.add(f);            // lands or lifts
      if (down[f] && Math.abs(all[f].legs[leg].bend) > 0.5) want.add(f);   // the heel peels off: the wrist folds
    }
    for (let f = 0; f < frames; f++) if (!down[f]) want.add(f);
    if (!want.size) want.add(0);
    for (const f of want) { const L = all[f].legs[leg]; setKey(doc, "paw:" + leg, f / frames, [...L.P, L.bend, 0, 0]); }
  }
  return doc;
}
export function fromBase(sk, base) { return fromWalk(sk, defaults(base)); }

// ---- how fast the ground goes, and how far a planted paw slides on it ----
export function groundInfo(sk, doc, samples = 120) {
  const loopS = doc.frames / FPS, dt = 1 / samples;
  let vSum = 0, vN = 0;
  const tracks = {};
  for (const leg of LEGS) {
    const tr = [];
    for (let i = 0; i < samples; i++) {
      const v = value(sk, doc, "paw:" + leg, i * dt), g = sk.ground[leg[0]];
      tr.push({ z: v[2], low: (doc.g ? Math.max(v[1], g) : v[1]) - g < DOWN + 0.002 });
    }
    for (let i = 0; i < samples; i++) tr[i].down = tr[i].low && tr[(i + 1) % samples].z - tr[i].z <= 1e-5;
    tracks[leg] = tr;
    for (let i = 0; i < samples; i++) {
      const a = tr[i], b = tr[(i + 1) % samples];
      if (a.down && b.down) { vSum += -(b.z - a.z) / dt; vN++; }
    }
  }
  const vLoop = vN ? vSum / vN : 0;   // m per loop
  let slide = 0;
  for (const leg of LEGS) {
    const tr = tracks[leg];
    if (tr.every((s) => s.down)) {     // never lifted: the whole loop is one stand
      const zs = tr.map((s, i) => s.z + vLoop * i * dt);
      slide = Math.max(slide, Math.max(...zs) - Math.min(...zs));
      continue;
    }
    let start = tr.findIndex((s, i) => s.down && !tr[(i - 1 + samples) % samples].down);
    if (start < 0) continue;
    for (let k = 0; k < samples; k++) {
      const i = (start + k) % samples;
      if (!(tr[i].down && !tr[(i - 1 + samples) % samples].down)) continue;
      let lo = Infinity, hi = -Infinity;
      for (let m = 0; m < samples && tr[(i + m) % samples].down; m++) {
        const z = tr[(i + m) % samples].z + vLoop * m * dt;
        lo = Math.min(lo, z); hi = Math.max(hi, z);
      }
      slide = Math.max(slide, hi - lo);
    }
  }
  return { metresPerLoop: vLoop, speed: vLoop / loopS, slide };
}

// ---- the text she copies and pastes ----
export function toText2(doc) {
  const c = {};
  for (const ch in doc.ch) if (doc.ch[ch].length) c[ch] = doc.ch[ch].map((k) => [+k.t.toFixed(5), ...k.v.map((x) => +x.toFixed(4))]);
  return "EGONWALK2 " + JSON.stringify({ f: doc.frames, g: doc.g ? 1 : 0, c });
}
export function fromText2(text) {
  const s = String(text).trim();
  if (!s.startsWith("EGONWALK2 ")) throw new Error("This is not a posed walk from this page (it starts with EGONWALK2).");
  let o;
  try { o = JSON.parse(s.slice(10)); } catch (e) { throw new Error("The walk text is cut off or changed: copy it again, whole."); }
  const doc = { v: 2, frames: Math.max(4, Math.min(120, Math.round(+o.f || 26))), g: !!o.g, ch: {} };
  for (const ch in o.c || {}) {
    const keys = (o.c[ch] || []).filter((k) => Array.isArray(k) && k.every((x) => isFinite(+x)))
      .map((k) => ({ t: ((+k[0] % 1) + 1) % 1, v: k.slice(1).map(Number) }));
    keys.sort((a, b) => a.t - b.t);
    doc.ch[ch] = keys;
  }
  return doc;
}

// ---- moving things with a finger (used by the page only) ----
// The chains a handle bends: the bones that turn, and the point that is brought to her finger.
export const CHAINS = {
  chest: { bones: ["Spine_0", "Spine_1", "Spine_2"], end: "Spine_3" },
  head: { bones: ["Head_0", "Head_1", "Head_2"], end: "bone_10" },
  tail: { bones: ["bone_23", "Tail_0", "Tail_1", "Tail_2", "Tail_3"], end: "Tail_4" },
};
// bend a chain so its end goes to `target`; returns the new turns of its bones (Egon's own space)
export function reach(sk, doc, t, chain, target) {
  const o = evalDoc(sk, doc, t), { R, T, WR, WP } = o;
  const js = chain.bones.map((n) => sk.byName[n]), end = sk.byName[chain.end];
  for (let it = 0; it < 14; it++) {
    for (let i = js.length - 1; i >= 0; i--) {
      const j = js[i], a = sub(WP[end], WP[j]), b = sub(target, WP[j]);
      if (Math.hypot(...a) < 1e-4 || Math.hypot(...b) < 1e-4) continue;
      const q = qpow(qfromto(a, b), 0.5);
      const pa = sk.parent[j];
      R[j] = qmul(qinv(WR[pa]), qmul(q, WR[j]));
      fk(sk, R, T, WR, WP, j);
    }
    if (Math.hypot(...sub(WP[end], target)) < 0.002) break;
  }
  const out = {};
  for (const n of chain.bones) out["bone:" + n] = fromLocal(sk, sk.byName[n], R[sk.byName[n]]);
  return out;
}
// the leg by itself: the fold that brings the wrist / hock nearest to W, the paw staying at P (as solveLeg places it)
export function foldFor(sk, leg, P, W) {
  const rp = sk.restWP[sk.legs[leg][3]], rw = sk.restWP[sk.legs[leg][2]];
  const r = sub(rw, rp), a0 = Math.atan2(r[1], -r[2]);
  const a1 = Math.atan2(W[1] - P[1], -(W[2] - P[2]));
  let d = (a1 - a0) / RAD;
  while (d > 180) d -= 360; while (d < -180) d += 360;
  return Math.max(-80, Math.min(150, d));
}
// turn one bone by the world turn r (about its own joint)
export function turnBone(sk, doc, t, name, r) {
  const { R, WR } = evalDoc(sk, doc, t), j = sk.byName[name], pa = sk.parent[j];
  return fromLocal(sk, j, qmul(qinv(WR[pa]), qmul(r, WR[j])));
}
// turn the whole dog by r about the point c
export function turnRoot(sk, doc, t, r, c) {
  const v = value(sk, doc, "root", t), j0 = sk.byName.Root;
  const at = add(sk.restT[j0], v.slice(0, 3));
  const moved = add(c, qrot(r, sub(at, c)));
  return [...sub(moved, sk.restT[j0]), ...qnorm(qmul(r, v.slice(3, 7)))];
}
export { qfromto, qmul, qaxis, qrot, sub, add, scl, norm, cross, RAD };
