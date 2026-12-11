// HER OWN SKELETON, BOUND AND POSED (World, card #329 step 2b; her words 2026-12-11: "a setting where you can have the
// dog without any joints at all and rig all yourself. Or you can choose for the app to put them up for you and then
// change"). The Rig view (rigedit.js) makes the bones; here:
//   skeletonOf(rig)   her bones as a skeleton the Bones view's maths (bones.js) can pose
//   bind(...)         "Parent with automatic weights": every point of his skin gets the bones nearest to it, measured
//                     THROUGH THE INSIDE of his body (small cubes fill the body; the way from a bone to a point runs
//                     from cube to cube), so a leg's bone does not pull the belly or the other leg across the gap
//   makeMineView(...) his body on her bones, the bones drawn as in the Rig view, picked and turned as in the Bones view
import { V, fk } from "./walk.js";
import { makeBoneShapes } from "./rigedit.js";
import { evalDoc } from "./bones.js";
const { add, sub, qrot } = V;

// her bones stand unturned in Egon's own space: a bone's turn is told in that space, as the Bones view's keys are
export function skeletonOf(rig) {
  const n = rig.bones.length, joints = rig.bones.map((_, i) => i);
  const order = [], seen = new Set();
  const visit = (i) => { if (seen.has(i)) return; seen.add(i); const p = rig.bones[i].parent; if (p >= 0) visit(p); order.push(i); };
  joints.forEach(visit);
  const sk = { joints, order, parent: {}, byName: {}, nameOf: {}, restR: {}, restT: {}, restWR: {}, restWP: {}, tails: {},
               ground: { F: 0, H: 0 }, movers: new Set(), mine: true };
  for (let i = 0; i < n; i++) {
    const b = rig.bones[i], p = b.parent >= 0 && b.parent < n ? b.parent : -1;
    sk.parent[i] = p; sk.byName[b.name] = i; sk.nameOf[i] = b.name;
    sk.restR[i] = [0, 0, 0, 1]; sk.restWR[i] = [0, 0, 0, 1];
    sk.restT[i] = p >= 0 ? sub(b.head, rig.bones[p].head) : b.head.slice();
    sk.restWP[i] = b.head.slice();
    sk.tails[i] = sub(b.tail, b.head);
    if (p < 0) sk.movers.add(b.name);
  }
  return sk;
}

// ---- the skin as it stands (world space), from the game's Egon in his rest pose ----
export function restSkin(THREE, mesh) {
  mesh.updateMatrixWorld(true);
  const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, n = P.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), acc = new THREE.Matrix4(), tmp = new THREE.Matrix4(), n3 = new THREE.Matrix3();
  const skinned = mesh.isSkinnedMesh && mesh.skeleton;
  const SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const mats = skinned ? mesh.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i])) : null;
  for (let i = 0; i < n; i++) {
    if (skinned) {
      acc.elements.fill(0);
      let tot = 0;
      for (let k = 0; k < 4; k++) {
        const w = SW.getComponent(i, k);
        if (!w) continue;
        const e = mats[SI.getComponent(i, k)].elements;
        for (let c = 0; c < 16; c++) acc.elements[c] += e[c] * w;
        tot += w;
      }
      if (tot > 0) { for (let c = 0; c < 16; c++) acc.elements[c] /= tot; m.multiplyMatrices(acc, mesh.bindMatrix); }
      else m.copy(mesh.matrixWorld);
    } else m.copy(mesh.matrixWorld);
    v.fromBufferAttribute(P, i).applyMatrix4(m);
    pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    if (N) {
      n3.setFromMatrix4(tmp.copy(m));
      v.fromBufferAttribute(N, i).applyMatrix3(n3).normalize();
      nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z;
    }
  }
  const index = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i);
  return { pos, nor: N ? nor : null, uv: g.attributes.uv ? g.attributes.uv.array : null, index, material: mesh.material };
}

// ---- the small cubes that fill his body ----
function cubes(skins) {
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const s of skins) for (let i = 0; i < s.pos.length; i += 3) for (let c = 0; c < 3; c++) {
    lo[c] = Math.min(lo[c], s.pos[i + c]); hi[c] = Math.max(hi[c], s.pos[i + c]);
  }
  const vol = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]);
  const h = Math.max(0.009, Math.cbrt(vol / 220000));
  lo = lo.map((x) => x - 2 * h);
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 2, ny = Math.ceil((hi[1] - lo[1]) / h) + 2, nz = Math.ceil((hi[2] - lo[2]) / h) + 2;
  const N = nx * ny * nz, kind = new Uint8Array(N);            // 0 unknown, 1 skin, 2 outside
  const at = (x, y, z) => {
    const i = Math.floor((x - lo[0]) / h), j = Math.floor((y - lo[1]) / h), k = Math.floor((z - lo[2]) / h);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k);
  };
  // the skin: every triangle, sampled finer than a cube
  for (const s of skins) {
    const p = s.pos, ix = s.index;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const e = Math.max(Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]), Math.hypot(p[a] - p[c], p[a + 1] - p[c + 1], p[a + 2] - p[c + 2]),
                         Math.hypot(p[b] - p[c], p[b + 1] - p[c + 1], p[b + 2] - p[c + 2]));
      const m = Math.max(1, Math.ceil(e / (h * 0.45)));
      for (let u = 0; u <= m; u++) for (let w = 0; w <= m - u; w++) {
        const fu = u / m, fw = w / m, fa = 1 - fu - fw;
        const q = at(p[a] * fa + p[b] * fu + p[c] * fw, p[a + 1] * fa + p[b + 1] * fu + p[c + 1] * fw, p[a + 2] * fa + p[b + 2] * fu + p[c + 2] * fw);
        if (q >= 0) kind[q] = 1;
      }
    }
  }
  // the air round him, from a corner; what is neither skin nor air is his inside
  const stack = [0]; kind[0] = 2;
  const step = [1, -1, nx, -nx, nx * ny, -nx * ny];
  while (stack.length) {
    const q = stack.pop(), i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / (nx * ny));
    const ok = [i + 1 < nx, i > 0, j + 1 < ny, j > 0, k + 1 < nz, k > 0];
    for (let d = 0; d < 6; d++) { if (!ok[d]) continue; const r = q + step[d]; if (!kind[r]) { kind[r] = 2; stack.push(r); } }
  }
  const solid = new Uint8Array(N);
  let count = 0;
  for (let q = 0; q < N; q++) if (kind[q] !== 2) { solid[q] = 1; count++; }
  const centre = (q) => [lo[0] + (q % nx + 0.5) * h, lo[1] + (Math.floor(q / nx) % ny + 0.5) * h, lo[2] + (Math.floor(q / (nx * ny)) + 0.5) * h];
  return { lo, h, nx, ny, nz, N, solid, at, centre, count };
}
const segDist = (p, a, b) => {
  const ab = sub(b, a), l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-12;
  const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2));
  return Math.hypot(p[0] - a[0] - ab[0] * k, p[1] - a[1] - ab[1] * k, p[2] - a[2] - ab[2] * k);
};
// how far every cube of his inside is from one bone, going only through his inside
function wayFrom(G, a, b) {
  const { N, nx, ny, nz, h, solid } = G, D = new Float32Array(N).fill(1e9);
  const heapQ = [], heapD = [];
  const push = (q, d) => {
    let i = heapQ.length; heapQ.push(q); heapD.push(d);
    while (i > 0) { const p = (i - 1) >> 1; if (heapD[p] <= d) break; heapQ[i] = heapQ[p]; heapD[i] = heapD[p]; i = p; }
    heapQ[i] = q; heapD[i] = d;
  };
  const pop = () => {
    const q = heapQ[0], d = heapD[0], lq = heapQ.pop(), ld = heapD.pop(), n = heapQ.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heapD[c + 1] < heapD[c]) c++; if (heapD[c] >= ld) break; heapQ[i] = heapQ[c]; heapD[i] = heapD[c]; i = c; }
      heapQ[i] = lq; heapD[i] = ld;
    }
    return [q, d];
  };
  // (distances are kept as 32-bit numbers: compare them rounded the same way, or a cube is taken again and again)
  const seed = (q) => { if (q < 0 || !solid[q]) return false; const d = Math.fround(segDist(G.centre(q), a, b)); if (d < D[q]) { D[q] = d; push(q, d); } return true; };
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), m = Math.max(1, Math.ceil(len / (h * 0.5)));
  let any = false;
  for (let s = 0; s <= m; s++) {
    const p = [a[0] + (b[0] - a[0]) * s / m, a[1] + (b[1] - a[1]) * s / m, a[2] + (b[2] - a[2]) * s / m];
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      any = seed(G.at(p[0] + dx * h, p[1] + dy * h, p[2] + dz * h)) || any;
  }
  if (!any) {                           // a bone drawn outside his body: it starts at the nearest piece of him
    let best = -1, bd = 1e9;
    for (let q = 0; q < N; q++) if (solid[q]) { const d = segDist(G.centre(q), a, b); if (d < bd) { bd = d; best = q; } }
    if (best >= 0) { D[best] = bd; push(best, D[best]); }
  }
  const COST = [0, h, Math.SQRT2 * h, Math.sqrt(3) * h];
  while (heapQ.length) {
    const [q, d] = pop();
    if (d > D[q]) continue;
    const i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / (nx * ny));
    for (let dz = -1; dz <= 1; dz++) { const z = k + dz; if (z < 0 || z >= nz) continue;
      for (let dy = -1; dy <= 1; dy++) { const y = j + dy; if (y < 0 || y >= ny) continue;
        for (let dx = -1; dx <= 1; dx++) { const x = i + dx; if (x < 0 || x >= nx || !(dx || dy || dz)) continue;
          const r = x + nx * (y + ny * z);
          if (!solid[r]) continue;
          const nd = Math.fround(d + COST[Math.abs(dx) + Math.abs(dy) + Math.abs(dz)]);
          if (nd < D[r]) { D[r] = nd; push(r, nd); }
        } } }
  }
  return D;
}

// "Parent with automatic weights". skins: restSkin() of every part of his body. Returns per skin { index, weight }
// (four bones a point), and how many points each bone holds most. `tick(i, n)` may wait between bones (a promise).
export async function bind(rig, skins, tick) {
  const G = cubes(skins), nb = rig.bones.length;
  const SOFT = 0.018;                   // m: how wide a joint's bend is spread over the skin
  const best = skins.map((s) => ({ d: new Float32Array(s.pos.length / 3 * 4).fill(1e9), b: new Int16Array(s.pos.length / 3 * 4).fill(-1) }));
  for (let bi = 0; bi < nb; bi++) {
    if (tick) await tick(bi, nb);
    const D = wayFrom(G, rig.bones[bi].head, rig.bones[bi].tail);
    skins.forEach((s, si) => {
      const p = s.pos, B = best[si];
      for (let v = 0; v < p.length / 3; v++) {
        const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
        let d = 1e9;
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const q = G.at(x + dx * G.h, y + dy * G.h, z + dz * G.h);
          if (q < 0 || !G.solid[q] || D[q] > 1e8) continue;
          const c = G.centre(q), e = D[q] + Math.hypot(x - c[0], y - c[1], z - c[2]);
          if (e < d) d = e;
        }
        // keep the four nearest bones
        let slot = -1;
        for (let k = 0; k < 4; k++) if (d < B.d[v * 4 + k]) { slot = k; break; }
        if (slot < 0) continue;
        for (let k = 3; k > slot; k--) { B.d[v * 4 + k] = B.d[v * 4 + k - 1]; B.b[v * 4 + k] = B.b[v * 4 + k - 1]; }
        B.d[v * 4 + slot] = d; B.b[v * 4 + slot] = bi;
      }
    });
  }
  const holds = new Array(nb).fill(0);
  const out = best.map((B) => {
    const n = B.d.length / 4, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) {
      const d0 = B.d[v * 4];
      let tot = 0;
      for (let k = 0; k < 4; k++) {
        const b = B.b[v * 4 + k];
        const w = b < 0 ? 0 : Math.exp(-(B.d[v * 4 + k] - d0) / SOFT);
        weight[v * 4 + k] = w < 0.02 ? 0 : w; index[v * 4 + k] = b < 0 ? 0 : b; tot += weight[v * 4 + k];
      }
      if (tot <= 0) { weight[v * 4] = 1; tot = 1; }
      for (let k = 0; k < 4; k++) weight[v * 4 + k] /= tot;
      if (B.b[v * 4] >= 0) holds[B.b[v * 4]]++;
    }
    return { index, weight };
  });
  return { skin: out, holds, cubes: G.count, cube: G.h };
}

// ---- the view: his body on her bones ----
export function makeMineView({ THREE, scene, camera, stage, layer }) {
  let sk = null, rig = null, picked = null, ends = {}, text = "";
  const root = new THREE.Group(), group = new THREE.Group();
  root.visible = false; group.visible = false;
  scene.add(root, group);
  const shapes = makeBoneShapes({ THREE, group, layer });
  let bones = [], meshes = [];
  const v3 = new THREE.Vector3();
  function screen(p) {
    v3.set(p[0], p[1], p[2]).project(camera);
    return [(v3.x + 1) / 2 * stage.clientWidth, (1 - v3.y) / 2 * stage.clientHeight, v3.z];
  }
  function clear() {
    for (const m of meshes) { root.remove(m); m.geometry.dispose(); if (m.skeleton) m.skeleton.dispose(); }
    for (const b of bones) if (b.parent) b.parent.remove(b);
    meshes = []; bones = [];
  }
  return {
    group,
    get ready() { return !!sk; },
    get sk() { return sk; },
    get rig() { return rig; },
    get text() { return text; },           // the rig (as text) the skin is bound to
    get picked() { return picked; },
    set picked(n) { picked = n; },
    get more() { return true; },
    set more(m) { /* her own skeleton shows every bone */ },
    get clipNames() { return []; },
    // rig2: her bones; skins: restSkin() per body part; w: bind()'s answer
    start(rig2, rigText, skins, w) {
      clear();
      rig = rig2; text = rigText; sk = skeletonOf(rig); picked = null;
      bones = rig.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
      rig.bones.forEach((b, i) => {
        const t = sk.restT[i];
        bones[i].position.set(t[0], t[1], t[2]);
        if (sk.parent[i] >= 0) bones[sk.parent[i]].add(bones[i]); else root.add(bones[i]);
      });
      root.updateMatrixWorld(true);
      skins.forEach((s, si) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(s.pos, 3));
        if (s.nor) g.setAttribute("normal", new THREE.BufferAttribute(s.nor, 3));
        if (s.uv) g.setAttribute("uv", new THREE.BufferAttribute(s.uv, 2));
        g.setIndex(s.index);
        g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(w.skin[si].index, 4));
        g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(w.skin[si].weight, 4));
        const m = new THREE.SkinnedMesh(g, s.material);
        m.frustumCulled = false;
        root.add(m);
        m.bind(new THREE.Skeleton(bones));
        meshes.push(m);
      });
    },
    stop() { clear(); sk = null; rig = null; text = ""; picked = null; ends = {}; },
    show(on) { root.visible = on; group.visible = on; },
    frame(doc, t) {
      const o = evalDoc(sk, doc, t);
      ends = {};
      const list = [];
      for (const j of sk.joints) {
        const r = o.R[j], p = o.T[j];
        bones[j].quaternion.set(r[0], r[1], r[2], r[3]);
        bones[j].position.set(p[0], p[1], p[2]);
        const a = o.WP[j], b = add(a, qrot(o.WR[j], sk.tails[j])), n = sk.nameOf[j];
        ends[n] = [a, b];
        list.push({ a, b, name: n, on: n === picked });
      }
      shapes.draw(list);
      return o;
    },
    pickAt(x, y, reach = 26) {
      let best = null, bd = reach;
      for (const n in ends) {
        const a = screen(ends[n][0]), b = screen(ends[n][1]);
        const ux = b[0] - a[0], uy = b[1] - a[1], l2 = ux * ux + uy * uy || 1;
        const k = Math.max(0.08, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / l2));
        const d = Math.hypot(x - a[0] - ux * k, y - a[1] - uy * k) - (n === picked ? 4 : 0);
        if (d < bd) { bd = d; best = n; }
      }
      return best;
    },
    screen,
    ends: () => ends,
    label: (n) => n,
    shown: (n) => sk && sk.byName[n] !== undefined,
  };
}
