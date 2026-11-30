// Replaced by the production build after all output files have been written.
const RELEASE = "sha-c9f645d894ad9038";
const APP_VERSION = "0.2.1";
const PRECACHE = [["assets/GoalMetricChartsModal-BonI5fp-.js","sha256-mY6IPsEc4nwQ9UZw+cQTrV/leDT5/s2cZCDrAXUryPk="],["assets/NoteMarkdown-XLwmmChI.js","sha256-thW3h7qicx5vvYaw2ZpmdrcexEWkAXnhzijsgsoPbsk="],["assets/PastWeeks-DQcverI4.js","sha256-lysf0bjOUgMv1h0Y5KC4yD+5WEBRruoRm5T8jPrH7AA="],["assets/frostglass-DXcS3Lc2.webp","sha256-Ny3bn/AICZmZFaAiGpqLPoRQGoxc44D7DUR7Oete6Uw="],["assets/index-C2VpzwlO.js","sha256-FSaW/FTeXDLNii1CCb1glMrCOgpGRNZ0koOVGnoNUag="],["assets/index-CGbgz7ve.css","sha256-nYwOes+PSgXUGrwL1IJ5y+i8kY3iiQDu0h3v6yPJKLA="],["assets/ring-fine-0HFbcMpz.webp","sha256-scPFZfQ+L/VIlSNhx09mS+fe86A6axYJ38nxvd63eq0="],["assets/slim-blue-DHoeAX9H.webp","sha256-4sEzqipaQUjyTUPKfGF4aMK/YNOA1Y3txOlYM6yJPnM="],["icons/icon-192.png","sha256-ZJ3+y8Y48wNVNihAgcV93+2GC0Me9TC9gLI/Ay5k/qU="],["icons/icon-512.png","sha256-7CmiOSmVzLqTfBWkddj/Pwr8T6o6CLM7JgEx/vB24cE="],["icons/icon.svg","sha256-SyandXCdfgWZ59iCR1j/dPs83Q6ikEHz+54ZXyykrvw="],["index.html","sha256-qjR49uvxniYetXAUNlgQN7LTVmdY5GD1MIgwp2RZsXg="],["manifest.webmanifest","sha256-t8Qpbqb6O0Ka6mksfv4wMt9oC0VyIvGVCDviLaoyAH4="],["sounds/iUiInterfaceButtonA.ogg","sha256-zIQjmbgMDxR28VNce7AMr60BPe3KAUQCdVehECBKivE="],["sounds/uChatScrollButton.ogg","sha256-ypOUzAJYuAmkIF2/Rn84uX7YBgIdLGEu0g5UfM4l6aM="]];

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
