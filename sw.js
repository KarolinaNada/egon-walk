// Keeps every file of the page on the iPad, so the app opens without internet (World, #319).
// VERSION changes with every update (egon_walk_publish.py writes it): when the iPad is online and opens the app,
// the new files are fetched and kept; the next start uses them.
const VERSION = "egon-walk-a91c56ebf9";
const FILES = ["./", "./index.html", "./app.js", "./rig.js", "./bones.js", "./rigedit.js", "./myrig.js", "./walk.js", "./walk_data.js", "./video.js", "./egon_glb.txt", "./egon_shepherd_glb.txt",
  "./manifest.json", "./icon-180.png", "./icon-512.png", "./vendor/three/build/three.module.js",
  "./vendor/three/examples/jsm/loaders/GLTFLoader.js", "./vendor/three/examples/jsm/controls/OrbitControls.js",
  "./vendor/three/examples/jsm/utils/SkeletonUtils.js", "./vendor/three/examples/jsm/utils/BufferGeometryUtils.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request))));
});
