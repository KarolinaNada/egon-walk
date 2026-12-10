// EGON'S WALK, MADE FROM NUMBERS (World, card #315, 2026-12-10). One file used twice: by the page (index.html, live,
// while she moves the sliders) and by bake.mjs (Node: the same walk, picture by picture, into egon_tripo.glb as
// "walk_mine"). So the page and the game play the very same motion.
// The walks are the ones from blender/sheet_walk.py (her painted sheets) and blender/film_walk.py (her example film),
// ported; the legs are solved here with a plain two-bone reach (each leg bends in its own upright plane).
// Everything is in the .glb's own space: up = +Y, Egon looks along +Z, his left = +X.
import { FILM } from "./walk_data.js";

// ---- small vector / quaternion helpers ([x, y, z] and [x, y, z, w]) ----
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => scl(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
function qmul(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
          a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
          a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
          a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
function qrot(q, v) { return qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q)).slice(0, 3); }
function qaxis(axis, rad) { const s = Math.sin(rad / 2), n = norm(axis); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(rad / 2)]; }
const RAD = Math.PI / 180;

// ---- the two walks' own numbers (as in the .py files) ----
const SHEET = {
  name: "sheet", units: 187.0, seconds: 20 / 30,
  land: { FL: 0.0, FR: 0.5, HL: 6.5 / 8, HR: 2.5 / 8 }, duty: { F: 0.75, H: 0.62 }, v: 215.0, heel: 0.72,
  swing: { F: [[0, 1, 0], [0.25, 0.25, 24], [0.5, -0.78, 46], [0.75, -1.02, 20], [1, -1, 0]],
           H: [[0, 1, 0], [0.18, 0.65, 24], [0.51, 0, 20], [0.84, -0.78, 12], [1, -1, 0]] },
  bend: { F: [[0, 35], [0.25, 85], [0.5, 4], [0.75, -4], [1, 0]],
          H: [[0, 30], [0.18, 55], [0.51, 25], [0.84, 0], [1, 0]] },
  neckDown: 0, low: 7, step: 1,
};
const FILMWALK = {
  name: "film", units: 152.0, seconds: 26 / 30,
  land: { FR: 0.0, FL: 22 / 44, HR: 37 / 44, HL: 15 / 44 }, duty: { F: 31 / 44, H: 31 / 44 }, v: 123.0 / (31 / 44),
  heel: 0.8,
  swing: { F: [[0, 1, 0], [0.08, 0.86, 5], [0.23, 0.5, 8], [0.38, -0.08, 10], [0.54, -0.52, 15], [0.69, -0.8, 10],
               [0.85, -0.94, 5], [1, -1, 0]],
           H: [[0, 1, 0], [0.15, 0.9, 12], [0.31, 0.62, 10], [0.46, 0.26, 12], [0.62, -0.12, 10], [0.77, -0.48, 6],
               [0.92, -0.76, 3], [1, -1, 0]] },
  bend: { F: [[0, 35], [0.23, 95], [0.38, 90], [0.54, 40], [0.69, 5], [0.85, -3], [1, 0]],
          H: [[0, 30], [0.15, 60], [0.31, 55], [0.46, 40], [0.62, 20], [0.77, 5], [1, 0]] },
  neckDown: 8, low: 7, step: 0.85,
};
export const BASES = { film: FILMWALK, sheet: SHEET };
// Tripo's Egon stands on fully straight legs with the shoulder high: lowered 7 cm (legs bent) and, for the film's
// longer stride, 0.85 of its step, his paws reach the ground ahead and behind (to ~1.5 cm).
const WITHERS_M = 0.6302;           // Egon's withers (m), as rig_tripo_animal.py measures them
const HEAD_YAW = 17.26;             // Tripo turned his head this far; it is turned straight in every pose

// ---- the sliders: plain words; "k" multiplies the walk's own amount, the others are amounts ----
export const SLIDERS = [
  { key: "step", label: "Step length", min: 0.4, max: 1.6, step: 0.01, base: (b) => b.step },
  { key: "liftF", label: "How high the front paws lift", min: 0, max: 2.5, step: 0.01, k: true },
  { key: "liftH", label: "How high the hind paws lift", min: 0, max: 2.5, step: 0.01, k: true },
  { key: "fold", label: "How much the wrists fold", min: 0, max: 1.8, step: 0.01, k: true },
  { key: "down", label: "How long a paw stays down", min: 0.5, max: 0.85, step: 0.005, base: (b) => b.duty.F },
  { key: "lag", label: "Time between hind and front paw", min: 0, max: 0.35, step: 0.005,
    base: (b) => ((b.land.FR - b.land.HR) % 1 + 1) % 1 },
  { key: "width", label: "How far apart the paws (cm)", min: -4, max: 6, step: 0.1, base: () => 0 },
  { key: "low", label: "Body lower (cm): bends the legs", min: 0, max: 12, step: 0.1, base: (b) => b.low },
  { key: "tempo", label: "Speed of the whole step", min: 0.5, max: 1.6, step: 0.01, k: true },
  { key: "bob", label: "Body bob", min: 0, max: 3, step: 0.01, k: true },
  { key: "sway", label: "Hips sway", min: 0, max: 3, step: 0.01, k: true },
  { key: "bend", label: "Back bends side to side", min: 0, max: 3, step: 0.01, k: true },
  { key: "headUp", label: "Head height (degrees down)", min: -15, max: 35, step: 0.5, base: (b) => b.neckDown },
  { key: "nod", label: "Head nod", min: 0, max: 3, step: 0.01, k: true },
  { key: "tail", label: "Tail swing", min: 0, max: 3, step: 0.01, k: true },
  { key: "tailUp", label: "Tail height (degrees)", min: -25, max: 20, step: 0.5, base: () => -3 },
];

export function defaults(base) {
  const b = BASES[base], p = { base };
  for (const s of SLIDERS) p[s.key] = s.k ? 1 : s.base(b);
  return p;
}

// ---- the text she copies and pastes (versioned) ----
export function toText(p) {
  return "EGONWALK1 " + p.base + " " + SLIDERS.map((s) => s.key + "=" + (+p[s.key]).toFixed(3).replace(/\.?0+$/, "")).join(" ");
}
export function fromText(text) {
  const w = String(text).trim().split(/\s+/);
  if (w[0] !== "EGONWALK1" || !BASES[w[1]]) throw new Error("This is not a walk from this page (it starts with EGONWALK1).");
  const p = defaults(w[1]);
  for (const kv of w.slice(2)) {
    const [k, v] = kv.split("=");
    if (k in p && k !== "base" && isFinite(+v)) p[k] = +v;
  }
  return p;
}

// ---- the walk at a part of the loop ----
function pchip(pts, u, col) {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[col]), n = xs.length;
  const d = []; for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  m.push(d[n - 2]);
  let i = 0; while (i < n - 2 && u > xs[i + 1]) i++;
  const h = xs[i + 1] - xs[i], s = (u - xs[i]) / h;
  return (2 * s ** 3 - 3 * s ** 2 + 1) * ys[i] + (s ** 3 - 2 * s ** 2 + s) * h * m[i] + (-2 * s ** 3 + 3 * s ** 2) * ys[i + 1]
    + (s ** 3 - s ** 2) * h * m[i + 1];
}
const fmod = (a) => ((a % 1) + 1) % 1;

function landing(b, p) {           // when each paw lands: the fronts as the walk has them, the hinds `lag` before
  return { FL: b.land.FL, FR: b.land.FR, HL: fmod(b.land.FL - p.lag), HR: fmod(b.land.FR - p.lag) };
}
function dutyOf(b, p, e) { return e === "F" ? p.down : Math.max(0.3, Math.min(0.9, p.down + b.duty.H - b.duty.F)); }

function legAt(b, p, leg, t) {     // [behind(+)/ahead(-), height, bend] in the walk's own units
  const e = leg[0], duty = dutyOf(b, p, e), half = b.v * p.step * duty / 2;
  const ph = fmod(t - landing(b, p)[leg]);
  if (ph < duty) {
    const u = ph / duty;
    const bend = u < b.heel ? 0 : b.bend[e][0][1] * p.fold * ((u - b.heel) / (1 - b.heel)) ** 2;
    return [half * (2 * u - 1), 0, bend];
  }
  const u = (ph - duty) / (1 - duty);
  const lift = e === "F" ? p.liftF : p.liftH;
  return [half * pchip(b.swing[e], u, 1), Math.max(0, pchip(b.swing[e], u, 2)) * lift, pchip(b.bend[e], u, 1) * p.fold];
}

function at(series, t) { const x = fmod(t) * 44, i = Math.floor(x), f = x - i; return series[i % 44] * (1 - f) + series[(i + 1) % 44] * f; }

function bodyAt(b, t) {            // as sheet_walk.body / film_walk.body, plus the tail (degrees, to his left)
  if (b.name === "sheet") {
    const w = Math.sin(2 * Math.PI * (t - 0.06));
    return { bob: -3.0 * Math.cos(4 * Math.PI * (t + 1 / 16)), pitch: 0, roll: 1.2 * w, yaw: 1.0 * w, side: 0,
             chest: -1.6 * w, neck: 2.5 * Math.cos(4 * Math.PI * t), head: -1.0 * Math.cos(4 * Math.PI * t),
             tail: (i) => 7 * (0.5 + 0.25 * i) * Math.sin(2 * Math.PI * (t - 0.1 * i)) };
  }
  const F = FILM, hip = at(F.T_HIP, t), sh = at(F.T_SH, t), head = at(F.T_HEAD, t);
  const yaw = Math.atan2(sh - hip, 75) / RAD;
  const W = [0.3, 0.25, 0.2, 0.15, 0.1];
  return { bob: (at(F.WITHERS, t) + at(F.HIP, t)) / 2, pitch: Math.atan2(at(F.HIP, t) - at(F.WITHERS, t), 125) / RAD,
           roll: 0, yaw, side: at(F.T_MID, t) * 0.735, chest: Math.atan2(head - sh, 55) / RAD - yaw,
           neck: Math.atan2(-(at(F.NOSE, t) - at(F.WITHERS, t)), 80) / RAD, head: 0,
           tail: (i) => Math.atan2(at(F.T_TAIL, t - 0.03 * i) - at(F.T_HIP, t - 0.03 * i), 60) / RAD * W[i] };
}

// ---- the skeleton, from the .glb's own list of nodes ----
export function makeSkeleton(gltfJson) {
  const nodes = gltfJson.nodes, joints = gltfJson.skins[0].joints;
  const parent = {}, isJoint = new Set(joints);
  nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
  const byName = {};
  for (const j of joints) byName[(nodes[j].name || "").replace(/^tripo::/, "")] = j;
  const order = [];
  const visit = (j) => { order.push(j); for (const c of nodes[j].children || []) if (isJoint.has(c)) visit(c); };
  for (const j of joints) if (!isJoint.has(parent[j])) visit(j);
  const restR = {}, restT = {};
  for (const j of joints) { restR[j] = nodes[j].rotation || [0, 0, 0, 1]; restT[j] = nodes[j].translation || [0, 0, 0]; }
  const sk = { joints, order, parent: Object.fromEntries(joints.map((j) => [j, isJoint.has(parent[j]) ? parent[j] : -1])),
               byName, restR, restT };
  const rest = fk(sk, restR, restT);
  sk.restWR = rest.WR; sk.restWP = rest.WP;
  const L = (e, s, k) => byName[`${e === "F" ? 0 : 1}_${s === "L" ? "Left" : "Right"}_Limb_${k}`];
  sk.legs = {};
  for (const leg of ["FL", "FR", "HL", "HR"]) sk.legs[leg] = [0, 1, 2, 3].map((k) => L(leg[0], leg[1], k));
  sk.middle = {}; sk.ground = {};
  for (const e of "FH") {
    const a = sk.restWP[sk.legs[e + "L"][3]], b = sk.restWP[sk.legs[e + "R"][3]];
    sk.middle[e] = (a[2] + b[2]) / 2;
    sk.ground[e] = Math.min(a[1], b[1]);          // Tripo left one paw of each pair lifted a little
  }
  return sk;
}

function fk(sk, R, T, WR = {}, WP = {}, from = null) {
  const list = from === null ? sk.order : subtree(sk, from);
  for (const j of list) {
    const p = sk.parent[j];
    if (p < 0) { WR[j] = R[j]; WP[j] = T[j]; }
    else { WR[j] = qmul(WR[p], R[j]); WP[j] = add(WP[p], qrot(WR[p], T[j])); }
  }
  return { WR, WP };
}
function subtree(sk, j) {
  if (!sk._sub) sk._sub = {};
  if (!sk._sub[j]) {
    const out = [], kids = {};
    for (const k of sk.joints) if (sk.parent[k] >= 0) (kids[sk.parent[k]] = kids[sk.parent[k]] || []).push(k);
    const walk = (k) => { out.push(k); for (const c of kids[k] || []) walk(c); };
    walk(j); sk._sub[j] = out;
  }
  return sk._sub[j];
}

// ---- the pose: local rotation and place of every bone at part t of the loop ----
export function pose(sk, p, t) {
  const b = BASES[p.base], SK = WITHERS_M / b.units;
  const R = {}, T = {};
  for (const j of sk.joints) { R[j] = sk.restR[j].slice(); T[j] = sk.restT[j].slice(); }
  const basis = {};
  // a turn about the model's axes given as Blender's (x+ = nose down, y = roll, z+ = to his left), as turn() there
  const turn = (name, x = 0, y = 0, z = 0) => {
    const j = sk.byName[name];
    const q = qmul(qmul(qaxis([1, 0, 0], x * RAD), qaxis([0, 0, 1], -y * RAD)), qaxis([0, 1, 0], z * RAD));
    const W = sk.restWR[j];
    basis[j] = qmul(qmul(qmul(qinv(W), q), W), basis[j] || [0, 0, 0, 1]);
  };
  const body = bodyAt(b, t);
  const j0 = sk.byName["Root"];
  const dRoot = [body.side * SK * p.sway, body.bob * SK * p.bob - p.low / 100, 0];
  T[j0] = add(sk.restT[j0], qrot(sk.restR[j0], qrot(qinv(sk.restWR[j0]), dRoot)));
  turn("Root", body.pitch * p.bob, body.roll * p.sway, body.yaw * p.sway);
  turn("Spine_3", 0, 0, body.chest * p.bend);
  turn("Head_0", body.neck * p.nod + p.headUp);
  turn("Head_2", 0, 0, -HEAD_YAW);
  turn("Head_2", body.head * p.nod);
  for (let i = 0; i < 5; i++) turn("Tail_" + i, i === 0 ? p.tailUp : p.tailUp * 0.15, 0, body.tail(i) * p.tail);
  for (const j in basis) R[j] = qmul(sk.restR[j], basis[j]);
  let { WR, WP } = fk(sk, R, T);

  const rootD = qmul(WR[j0], qinv(sk.restWR[j0]));
  const f = qrot(rootD, [0, 0, 1]);
  let miss = 0;
  const legs = {};
  for (const leg of ["FL", "FR", "HL", "HR"]) {
    const [dx, h, bendDeg] = legAt(b, p, leg, t);
    const rp = sk.restWP[sk.legs[leg][3]], side = Math.sign(rp[0]) || 1;
    const P = [rp[0] + side * p.width / 100, sk.ground[leg[0]] + h * SK, sk.middle[leg[0]] - dx * SK];
    legs[leg] = { P, bend: bendDeg };
    miss = Math.max(miss, solveLeg(sk, R, T, WR, WP, leg, P, bendDeg, side * p.width / 100, f, rootD).miss);
  }
  return { R, T, WR, WP, miss, legs };
}

// ---- one leg: its paw to P, the wrist / hock folded `bendDeg`, leaning out `wide` m (also used by rig.js, #316) ----
export function solveLeg(sk, R, T, WR, WP, leg, P, bendDeg, wide, f, rootD) {
  const setWorld = (j, q) => { const pa = sk.parent[j]; R[j] = qmul(qinv(WR[pa]), q); fk(sk, R, T, WR, WP, j); };
  {
    const [l0, l1, l2, l3] = sk.legs[leg], e = leg[0];
    const rp = sk.restWP[l3], rw = sk.restWP[l2];
    // the wrist / hock over the paw, the lower leg turned `bend` forward (sheet_walk.wrist_from)
    const r = sub(rw, rp), by = -r[2], bz = r[1], a = bendDeg * RAD;
    const Wt = [P[0], P[1] + (by * Math.sin(a) + bz * Math.cos(a)), P[2] - (by * Math.cos(a) - bz * Math.sin(a))];
    // the paws wider or narrower: the whole leg leans out from the shoulder / hip
    let S = WP[l0];
    const tall = Math.max(0.1, S[1] - P[1]);
    const beta = Math.atan2(wide, tall);
    if (beta) setWorld(l0, qmul(qaxis(f, beta), WR[l0]));
    const n = qrot(qaxis(f, beta), qrot(rootD, [1, 0, 0]));
    const up = cross(f, n);
    const two = (v) => [dot(v, f), dot(v, up)];
    const ang = (v) => Math.atan2(v[1], v[0]);
    const rel = (a2, b2) => [a2[0] - b2[0], a2[1] - b2[1]];
    // a front leg: the shoulder blade swings the shoulder towards where the paw goes (Tripo's shoulder sits high,
    // so a straight leg alone barely reaches the ground ahead or behind)
    if (e === "F") {
      const sc = sk.parent[l0], v = two(sub(S, WP[sc])), lv = Math.hypot(...v);
      const dz = Math.max(-0.07, Math.min(0.07, 0.5 * (dot(sub(Wt, S), f))));
      const delta = Math.asin(Math.max(-0.6, Math.min(0.6, dz / lv)));
      setWorld(sc, qmul(qaxis(n, -delta), WR[sc]));
      S = WP[l0];
    }
    // upper and lower leg: the elbow / knee stays on the side it is on at rest
    const E2 = two(sub(WP[l1], S)), Wr2 = two(sub(WP[l2], S));
    let T2 = two(sub(Wt, S));
    const la = Math.hypot(...E2), lb = Math.hypot(...rel(Wr2, E2));
    // too far for the upper and lower leg: the wrist / hock goes as near as it can, still the lower leg's length
    // from the paw (the lower leg leans to reach)
    if (Math.hypot(...T2) > la + lb - 1e-3) {
      const P2s = two(sub(P, S)), lc = Math.hypot(...rel(two(sub(WP[l3], S)), Wr2));
      const toS = rel([0, 0], P2s), k = lc / (Math.hypot(...toS) || 1);
      T2 = [P2s[0] + toS[0] * k, P2s[1] + toS[1] * k];
    }
    const d = Math.min(la + lb - 1e-4, Math.max(Math.abs(la - lb) + 1e-4, Math.hypot(...T2)));
    const sgn = Math.sign(Wr2[0] * E2[1] - Wr2[1] * E2[0]) || 1;
    const th = Math.acos(Math.max(-1, Math.min(1, (la * la + d * d - lb * lb) / (2 * la * d))));
    const want = ang(T2) + sgn * th;
    setWorld(l0, qmul(qaxis(n, -(want - ang(E2))), WR[l0]));
    const E2n = two(sub(WP[l1], S)), W2n = two(sub(WP[l2], S));
    setWorld(l1, qmul(qaxis(n, -(ang(rel(T2, E2n)) - ang(rel(W2n, E2n)))), WR[l1]));
    // the lower leg (pastern) points at the paw's place
    const Wn = two(sub(WP[l2], S)), Pn = two(sub(WP[l3], S)), P2 = two(sub(P, S));
    setWorld(l2, qmul(qaxis(n, -(ang(rel(P2, Wn)) - ang(rel(Pn, Wn)))), WR[l2]));
    return { n, miss: Math.hypot(...sub(WP[l3], P)) };
  }
}

// helpers for rig.js (#316)
export const V = { add, sub, scl, dot, cross, norm, qmul, qinv, qrot, qaxis, RAD };
export { fk, HEAD_YAW, WITHERS_M };

export function loopSeconds(p) { return BASES[p.base].seconds / p.tempo; }
export function speed(p) {          // m/s: how fast a planted paw goes back under him
  const b = BASES[p.base];
  return b.v * p.step * (WITHERS_M / b.units) / loopSeconds(p);
}
