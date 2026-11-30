// Replaced by the production build after all output files have been written.
const RELEASE = "sha-e9736ff3dfd7cabd";
const APP_VERSION = "0.1.7";
const PRECACHE = [["assets/GoalMetricChartsModal-BlGo44xT.js","sha256-dgtAVWshQQKfgUjro6r6lXMJzJr/RyIkg9vP6NAvUcQ="],["assets/NoteMarkdown-D_Pxk13j.js","sha256-gNpYwyFqItVCF0bbMvACGc7bN1rCbrSL1ojKaei4q2U="],["assets/ReviewTab-DWuC7DPb.js","sha256-WLHMRLoT3oKCZG072BVj6YaNgj0NCgEE6xj7rzbdF1c="],["assets/frostglass-DXcS3Lc2.webp","sha256-Ny3bn/AICZmZFaAiGpqLPoRQGoxc44D7DUR7Oete6Uw="],["assets/index-B-oosdkF.css","sha256-9Xst4hLjDrz+Cmtw2wHetclyDaii9jLYADUMOReUroc="],["assets/index-BNCUBvGH.js","sha256-TVuaMNo34W23i8ODb1j/Vb4Ppdp9JbNKEmbgqZuozi4="],["assets/ring-fine-0HFbcMpz.webp","sha256-scPFZfQ+L/VIlSNhx09mS+fe86A6axYJ38nxvd63eq0="],["assets/slim-blue-DHoeAX9H.webp","sha256-4sEzqipaQUjyTUPKfGF4aMK/YNOA1Y3txOlYM6yJPnM="],["icons/icon-192.png","sha256-ZJ3+y8Y48wNVNihAgcV93+2GC0Me9TC9gLI/Ay5k/qU="],["icons/icon-512.png","sha256-7CmiOSmVzLqTfBWkddj/Pwr8T6o6CLM7JgEx/vB24cE="],["icons/icon.svg","sha256-SyandXCdfgWZ59iCR1j/dPs83Q6ikEHz+54ZXyykrvw="],["index.html","sha256-eKT+MRy7TYnSTEI/G16Fg4ZzRDKeXnddRcUmmPCtATc="],["manifest.webmanifest","sha256-t8Qpbqb6O0Ka6mksfv4wMt9oC0VyIvGVCDviLaoyAH4="],["sounds/iUiInterfaceButtonA.ogg","sha256-zIQjmbgMDxR28VNce7AMr60BPe3KAUQCdVehECBKivE="],["sounds/uChatScrollButton.ogg","sha256-ypOUzAJYuAmkIF2/Rn84uX7YBgIdLGEu0g5UfM4l6aM="]];

const PREFIX = "wow-goals-";
const CACHE_NAME = `${PREFIX}${RELEASE}`;
const scope = new URL(self.registration.scope);
const releaseAssets = new Map(PRECACHE.map(([asset, integrity]) => [new URL(asset, scope).href, integrity]));
const index = new URL("index.html", scope);

async function installRelease() {
  const cache = await caches.open(CACHE_NAME);
  // Wait for every request to settle before deleting an incomplete cache.
  const results = await Promise.allSettled([...releaseAssets].map(async ([url, integrity]) => {
    const request = new Request(url, { cache: "reload", integrity });
    const response = await fetch(request);
    if (!response.ok || response.redirected)
      throw new Error(`Could not cache release asset: ${url}`);
    await cache.put(request, response);
  }));
  if (results.some((result) => result.status === "rejected")) {
    await caches.delete(CACHE_NAME);
    throw new Error("The new WowGoals release could not be cached.");
  }
}

self.addEventListener("install", (event) => event.waitUntil(installRelease()));

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const previous = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE_NAME);
    // Old open clients can still request a previous release's lazy chunks
    // between controllerchange and their next navigation.
    await Promise.all(previous.slice(0, -1).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  const message = event.data;
  if (message?.type === "GET_VERSION") {
    event.ports?.[0]?.postMessage({ cacheName: CACHE_NAME, version: RELEASE, appVersion: APP_VERSION });
  } else if (message?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function serve(request, key, previousAsset = false) {
  // Prefer the active release's shell even online: a freshly deployed shell
  // could otherwise refer to chunks that have not been staged yet.
  try {
    const cached = await caches.match(key, { cacheName: CACHE_NAME });
    if (cached) return cached;
    if (previousAsset) {
      const previous = (await caches.keys()).filter((name) => name !== CACHE_NAME && name.startsWith(PREFIX));
      for (const name of previous.reverse()) {
        const cached = await caches.match(key, { cacheName: name });
        if (cached) return cached;
      }
    }
  } catch {
    // Cache storage can be unavailable; never discard a usable network response.
  }
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname))
    return;
  if (request.mode === "navigate" && (url.pathname === scope.pathname || url.pathname === index.pathname)) {
    event.respondWith(serve(request, index.href));
  } else if (releaseAssets.has(url.href)) {
    event.respondWith(serve(request, url.href));
  } else if (url.pathname.startsWith(`${scope.pathname}assets/`)) {
    event.respondWith(serve(request, url.href, true));
  }
});
