// Generated at build time by pwa/serviceWorker.ts. Do not edit.
const PREFIX = 'vazante:' + self.registration.scope + ':';
const CACHE = PREFIX + "ed51aa088b93";
const FILES = ["./","./index.html","./assets/barlow-vietnamese-400-normal-Dpl4UHAZ.woff2","./assets/barlow-latin-ext-400-normal-HxX4XjxC.woff2","./assets/barlow-latin-400-normal-qiz4-Cze.woff2","./assets/barlow-vietnamese-500-normal-zTViEIzf.woff2","./assets/barlow-latin-ext-500-normal-DOaysfXq.woff2","./assets/barlow-latin-500-normal-BPAOfeC8.woff2","./assets/barlow-vietnamese-600-normal-DcjprdFV.woff2","./assets/barlow-latin-ext-600-normal-B8NK_A3D.woff2","./assets/barlow-latin-600-normal-DILqtrty.woff2","./assets/barlow-condensed-vietnamese-600-normal-A5AYRdjN.woff2","./assets/barlow-condensed-latin-ext-600-normal-18ESti3H.woff2","./assets/barlow-condensed-latin-600-normal-DepVgxBB.woff2","./assets/barlow-condensed-vietnamese-500-normal-DjeaNLFD.woff2","./assets/barlow-condensed-latin-500-normal-BgYH2mbd.woff2","./assets/barlow-condensed-latin-ext-500-normal-yA5ONLQ9.woff2","./assets/barlow-condensed-vietnamese-700-normal-DYeBwlKR.woff2","./assets/barlow-condensed-latin-ext-700-normal-CwuXbfVR.woff2","./assets/barlow-condensed-latin-700-normal-v1xN8_Wq.woff2","./assets/barlow-latin-ext-400-normal-CvBsJvxq.woff","./assets/barlow-latin-400-normal-fsAxiSwU.woff","./assets/barlow-vietnamese-500-normal-GNfB7rCE.woff","./assets/barlow-vietnamese-400-normal-BFeobeCK.woff","./assets/barlow-latin-ext-500-normal-CJPcKP2Q.woff","./assets/barlow-latin-500-normal-C1h8hMer.woff","./assets/barlow-vietnamese-600-normal-CA_GiK2e.woff","./assets/barlow-latin-ext-600-normal-DMVRjfRT.woff","./assets/barlow-condensed-vietnamese-600-normal-CNlPk46_.woff","./assets/barlow-condensed-latin-ext-600-normal-Clv9cIcR.woff","./assets/barlow-condensed-latin-600-normal-BFJEwTuo.woff","./assets/barlow-latin-600-normal-CNwfPWQD.woff","./assets/barlow-condensed-latin-500-normal-HIEiP5Ov.woff","./assets/barlow-condensed-vietnamese-700-normal-DhIzd8Tb.woff","./assets/barlow-condensed-latin-ext-500-normal-B1RE8WP7.woff","./assets/barlow-condensed-latin-ext-700-normal-BIHFfxf0.woff","./assets/barlow-condensed-latin-700-normal-Dmwat-ge.woff","./assets/barlow-condensed-vietnamese-500-normal-CsrJDWc5.woff","./assets/index-BWztiybT.css","./assets/react-BYqCGoBQ.js","./assets/three-idJoE_L6.js","./assets/index-BeQlUJXY.js","./assets/sim.worker-D2RiKVnd.js","./apple-touch-icon.png","./audio/bite_1.ogg","./audio/bite_2.ogg","./audio/bite_3.ogg","./audio/break_1.ogg","./audio/break_2.ogg","./audio/debris_1.ogg","./audio/dry_1.ogg","./audio/engine_loop.ogg","./audio/explosion_1.ogg","./audio/explosion_2.ogg","./audio/explosion_3.ogg","./audio/groan_1.ogg","./audio/groan_10.ogg","./audio/groan_2.ogg","./audio/groan_3.ogg","./audio/groan_4.ogg","./audio/groan_5.ogg","./audio/groan_6.ogg","./audio/groan_7.ogg","./audio/groan_8.ogg","./audio/groan_9.ogg","./audio/lmg_1.ogg","./audio/lmg_2.ogg","./audio/lmg_3.ogg","./audio/metal_1.ogg","./audio/metal_2.ogg","./audio/metal_3.ogg","./audio/pump_1.ogg","./audio/punch_1.ogg","./audio/punch_2.ogg","./audio/reload_1.ogg","./audio/reload_2.ogg","./audio/reload_3.ogg","./audio/rifle_1.ogg","./audio/rifle_2.ogg","./audio/rifle_3.ogg","./audio/rifle_4.ogg","./audio/roar_1.ogg","./audio/roar_2.ogg","./audio/scream_1.ogg","./audio/scream_2.ogg","./audio/scream_3.ogg","./audio/scream_4.ogg","./audio/scream_5.ogg","./audio/shotgun_1.ogg","./audio/shotgun_2.ogg","./audio/shotgun_3.ogg","./audio/shotgun_4.ogg","./audio/splat_1.ogg","./audio/splat_2.ogg","./audio/splat_3.ogg","./audio/splat_4.ogg","./audio/static_1.ogg","./favicon.svg","./icon-192.png","./icon-512.png","./icon-maskable-512.png","./manifest.webmanifest","./models/infected.glb","./models/props/Barrier_Large.glb","./models/props/Container_Long.glb","./models/props/Debris_BrokenCar.glb","./models/props/SackTrench.glb","./models/props/Tank.glb","./models/soldier.glb","./vfx/vz_ammo_out_atlas.png","./vfx/vz_arrival_atlas.png","./vfx/vz_bile_burst_atlas.png","./vfx/vz_blood_atlas.png","./vfx/vz_capture_atlas.png","./vfx/vz_dawn_atlas.png","./vfx/vz_defeat_atlas.png","./vfx/vz_delivery_atlas.png","./vfx/vz_dust_atlas.png","./vfx/vz_explosion_atlas.png","./vfx/vz_heal_atlas.png","./vfx/vz_muzzle_atlas.png","./vfx/vz_order_atlas.png","./vfx/vz_panic_atlas.png","./vfx/vz_scream_atlas.png","./vfx/vz_settle_atlas.png","./vfx/vz_sparks_atlas.png","./vfx/vz_turn_atlas.png","./vfx/vz_victory_atlas.png","./vfx/vz_wave_pulse_atlas.png"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.open(CACHE).then((cache) => cache.match('./index.html')),
      ),
    );
    return;
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(request, { ignoreSearch: true, ignoreVary: true }))
      .then((hit) => hit || fetch(request)),
  );
});
