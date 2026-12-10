// A FILM OF A REAL DOG TO POSE OVER (World, card #317, 2026-12-10).
// She loads a video (on the iPad: from Photos or Files). It is read here in the browser only and never sent anywhere.
// She marks where one step starts and ends; that stretch is cut once into PICS kept pictures (seeking a video picture
// by picture is slow and unsteady in Safari). The picture that belongs to the page's moment of the step is shown
// behind Egon (over the ground) or in its own box, and she can move, size, flip and fade it.
// Her marks and placement are kept (localStorage); the video itself cannot be, so after a reload the page asks for it.
import * as THREE from "three";

const PICS = 36, WIDE = 640, KEYV = "egon_video_v1";
const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
                set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* fine without */ } } };

export function makeVideo({ stage, renderer, controls }) {
  let S = { name: "", start: null, end: null, show: true, where: "behind", x: 0.5, y: 0.45, s: 0.6, flip: false, op: 0.55 };
  try { const t = JSON.parse(store.get(KEYV) || "null"); if (t) S = Object.assign(S, t); } catch (e) { /* fresh */ }
  const keep = () => store.set(KEYV, JSON.stringify(S));
  const vid = $("vid");
  let url = null, pics = [], cutting = false, shown = -1, moving = false;

  // ---- the picture in the 3D view: a flat quad drawn after the ground and before Egon (app.js renders in passes) ----
  const oScene = new THREE.Scene(), oCam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
  oScene.add(quad);
  const box = $("vidBox"), bctx = box.getContext("2d");

  function say(t) { $("vMsg").textContent = t; }
  function fmt(t) { return t == null ? "not set" : t.toFixed(2) + " s"; }
  function refresh() {
    $("vStartAt").textContent = fmt(S.start);
    $("vEndAt").textContent = fmt(S.end);
    $("vShow").classList.toggle("on", S.show);
    $("vBehind").classList.toggle("on", S.where === "behind");
    $("vBox").classList.toggle("on", S.where === "box");
    $("vFlip").classList.toggle("on", S.flip);
    $("vMove").classList.toggle("on", moving);
    $("vOp").value = Math.round(S.op * 100);
    $("vTime").textContent = vid.duration ? vid.currentTime.toFixed(2) + " / " + vid.duration.toFixed(2) + " s" : "";
    $("vControls").style.display = url ? "" : "none";
    $("vPlace").style.display = pics.length ? "" : "none";
    if (!url && S.name) say("Load the video again (" + S.name + ") to see it: your marks and its place are kept.");
    controls.enabled = !moving;
  }

  // ---- loading ----
  $("vFile").addEventListener("change", () => {
    const f = $("vFile").files && $("vFile").files[0];
    if (!f) return;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(f);
    const same = f.name === S.name;
    if (!same) { S.start = null; S.end = null; }
    S.name = f.name;
    pics = []; shown = -1;
    vid.src = url;
    vid.load();
    // iPad Safari shows no picture until the video has played once: play and stop at once (this is her tap)
    const p = vid.play(); if (p && p.then) p.then(() => vid.pause(), () => {});
    say(same && S.end != null ? "The same video: cutting your step again ..." : "Play or slide the video to where one step starts.");
    keep(); refresh();
  });
  vid.addEventListener("loadedmetadata", () => {
    $("vSeek").max = Math.round(vid.duration * 1000);
    if (S.start != null && S.end != null && S.end > S.start && S.end <= vid.duration + 0.01) cut();
    refresh();
  });
  vid.addEventListener("timeupdate", () => { $("vSeek").value = Math.round(vid.currentTime * 1000); refresh(); });

  // ---- marking one step ----
  const PIC = 1 / 30;
  const seekTo = (t) => { vid.pause(); vid.currentTime = Math.max(0, Math.min(vid.duration || 0, t)); };
  $("vSeek").addEventListener("input", () => seekTo($("vSeek").value / 1000));
  $("vBack").addEventListener("click", () => seekTo(vid.currentTime - PIC));
  $("vFwd").addEventListener("click", () => seekTo(vid.currentTime + PIC));
  $("vPlay").addEventListener("click", () => { if (vid.paused) vid.play().catch(() => {}); else vid.pause(); });
  $("vStart").addEventListener("click", () => {
    S.start = vid.currentTime; if (S.end != null && S.end <= S.start) S.end = null;
    keep(); refresh(); say("Now go to where the same paw lands again, one whole step later, and tap Step ends here.");
  });
  $("vEnd").addEventListener("click", () => {
    if (S.start == null || vid.currentTime <= S.start + 0.1) return say("Mark where the step starts first; the end must come after it.");
    S.end = vid.currentTime; keep(); cut();
  });

  // cut the step into PICS kept pictures, one seek after another
  function cut() {
    if (cutting || !url) return;
    cutting = true;
    const k = Math.min(1, WIDE / (vid.videoWidth || WIDE));
    const w = Math.round((vid.videoWidth || WIDE) * k), h = Math.round((vid.videoHeight || WIDE * 0.5625) * k);
    const out = [];
    let i = 0;
    const next = () => {
      if (i >= PICS) {
        vid.removeEventListener("seeked", grab);
        pics = out; shown = -1; cutting = false;
        say("Your step is cut into " + PICS + " pictures. They follow the timeline: drag it, or press Play.");
        refresh();
        return;
      }
      say("Cutting your step into pictures: " + (i + 1) + " of " + PICS + " ...");
      vid.currentTime = S.start + (S.end - S.start) * (i / PICS);
    };
    const grab = () => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(vid, 0, 0, w, h);
      out.push(c); i++; next();
    };
    vid.pause();
    vid.addEventListener("seeked", grab);
    next();
  }

  // ---- placing it ----
  $("vShow").addEventListener("click", () => { S.show = !S.show; keep(); refresh(); });
  $("vBehind").addEventListener("click", () => { S.where = "behind"; keep(); refresh(); });
  $("vBox").addEventListener("click", () => { S.where = "box"; keep(); refresh(); });
  $("vFlip").addEventListener("click", () => { S.flip = !S.flip; keep(); refresh(); });
  $("vMove").addEventListener("click", () => { moving = !moving; refresh(); say(moving ? "Drag the film with one finger, pinch to size it (or + and −). Tap Done when it lies on Egon." : ""); $("vMove").textContent = moving ? "Done" : "Move the film"; });
  $("vBig").addEventListener("click", () => { S.s = Math.min(4, S.s * 1.12); keep(); });
  $("vSmall").addEventListener("click", () => { S.s = Math.max(0.1, S.s / 1.12); keep(); });
  $("vOp").addEventListener("input", () => { S.op = $("vOp").value / 100; keep(); });
  // one finger moves it, two fingers size it, while "Move the film" is on
  const fingers = new Map();
  let startS = null, startD = 0, startXY = null;
  const cv = renderer.domElement;
  cv.addEventListener("pointerdown", (e) => {
    if (!moving) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    startS = S.s; startXY = [S.x, S.y, e.clientX, e.clientY];
    if (fingers.size === 2) { const [a, b] = [...fingers.values()]; startD = Math.hypot(a[0] - b[0], a[1] - b[1]); }
  });
  cv.addEventListener("pointermove", (e) => {
    if (!moving || !fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const r = stage.getBoundingClientRect();
    if (fingers.size >= 2 && startD > 0) {
      const [a, b] = [...fingers.values()];
      S.s = Math.max(0.1, Math.min(4, startS * Math.hypot(a[0] - b[0], a[1] - b[1]) / startD));
    } else if (fingers.size === 1) {
      S.x = startXY[0] + (e.clientX - startXY[2]) / r.width;
      S.y = startXY[1] + (e.clientY - startXY[3]) / r.height;
    }
  });
  const lift = (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.delete(e.pointerId);
    if (fingers.size === 1) { const [p] = [...fingers.values()]; startS = S.s; startXY = [S.x, S.y, p[0], p[1]]; startD = 0; }
    keep();
  };
  cv.addEventListener("pointerup", lift);
  cv.addEventListener("pointercancel", lift);

  // ---- every frame ----
  function update(phase) {
    const on = S.show && pics.length > 0;
    const i = on ? ((Math.round(phase * PICS) % PICS) + PICS) % PICS : -1;
    const w = stage.clientWidth, h = stage.clientHeight;
    box.style.display = on && S.where === "box" ? "block" : "none";
    if (!on) return;
    const pic = pics[i], aspect = pic.width / pic.height;
    if (S.where === "box") {
      const bh = Math.round(h * 0.5 * S.s), bw = Math.round(bh * aspect);
      if (box.width !== bw || box.height !== bh || shown !== i) {
        box.width = bw; box.height = bh;
        bctx.save(); if (S.flip) { bctx.translate(bw, 0); bctx.scale(-1, 1); }
        bctx.drawImage(pic, 0, 0, bw, bh); bctx.restore();
      }
      box.style.left = (S.x * w - bw / 2).toFixed(0) + "px";
      box.style.top = (S.y * h - bh / 2).toFixed(0) + "px";
      box.style.opacity = Math.max(0.15, S.op);
    } else if (shown !== i) {
      tex.image = pic; tex.needsUpdate = true;
    }
    shown = i;
    oCam.right = w; oCam.top = h; oCam.updateProjectionMatrix();
    const qh = h * S.s, qw = qh * aspect;
    quad.scale.set(S.flip ? -qw : qw, qh, 1);
    quad.position.set(S.x * w, (1 - S.y) * h, 0);
    quad.material.opacity = S.op;
  }
  const behind = () => S.show && pics.length > 0 && S.where === "behind";
  const draw = () => renderer.render(oScene, oCam);
  refresh();
  return { update, behind, draw, state: () => S, count: () => pics.length };
}
