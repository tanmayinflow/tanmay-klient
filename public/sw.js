// tanmay — service worker. Manual, no build plugin.
// index.html: network-first (always fresh online, cached fallback offline).
// hashed assets + fonts: cache-first (immutable). /api/*: never cached.
// Only caches real app responses (200, same-origin, not an Access redirect).
const VERSION = "tanmay-v4";
const SHELL = "shell-" + VERSION;
const ASSETS = "assets-" + VERSION;

self.addEventListener("install", () => { self.skipWaiting(); });

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      // Only remove obsolete app caches. Account grants and pinned media
      // are managed separately by the account switch and sign-out paths.
      await Promise.all(keys.filter((k) => /^(shell|assets)-/.test(k) && !k.endsWith(VERSION)).map((k) => caches.delete(k)));
    } catch { /* The browser may have disabled Cache Storage. */ }
    await self.clients.claim();
  })());
});

// Only a recently verified account can restore sensitive content offline.
async function offlineOwner() {
  try {
    const grant = await (await caches.open("tm-device-access-v1")).match("/__tm_offline_grant");
    return grant ? await grant.text() : "";
  } catch { return ""; }
}

function cacheable(res) { return res && res.ok && res.status === 200 && !res.redirected; }
function isHtml(res) { return (res.headers.get("content-type") || "").includes("text/html"); }

// Chybějící soubor se na tomhle hostingu nevrací jako 404 — SPA fallback
// pošle index.html se stavem 200. Kdyby se takový dokument uložil pod URL
// obrázku, zůstal by tam i po nasazení opravy a obrázek by byl rozbitý
// natrvalo. Do mezipaměti souborů proto nikdy nepatří HTML.
function ulozitelne(res) { return cacheable(res) && !isHtml(res); }

// A stale or inaccessible dynamic import can return an HTML login or an
// error document with status 200. Only real JavaScript may fill this slot.
function usableAsset(req, res) {
  return ulozitelne(res) && (!/^\/assets\/trenink-data-[\w-]{8,}\.js$/.test(new URL(req.url).pathname)
    || /^(?:application|text)\/(?:java|ecma)script\s*(?:;|$)/i.test(res.headers.get("content-type") || ""));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Private media is network-first. Only a transport failure may use an
  // exact owner-scoped pin; denied access is never replaced by cached data.
  if (url.origin === location.origin && url.pathname.startsWith("/api/")) {
    if (url.pathname.startsWith("/api/files/") && url.pathname !== "/api/files") {
      event.respondWith(privateFile(req));
    }
    return;
  }

  // Google Fonts (stylesheet + font files): cache-first so the brand type works offline.
  if (url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com") {
    event.respondWith(cacheFirst(req, ASSETS, event));
    return;
  }

  // Never intercept the web manifest — it is fetched with credentials and
  // must reach Cloudflare Access directly, not through the cache.
  if (url.origin === location.origin && url.pathname === "/manifest.webmanifest") return;

  if (url.origin !== location.origin || url.pathname.startsWith("/cdn-cgi/")) return;

  // Motion is on demand. Let native HTTP byte ranges work; never pin videos
  // in the generic unbounded asset cache, including cached full responses.
  if (url.pathname.startsWith("/exercise-motion/") || req.headers.has("Range")) return;

  // A verified page stages its own cold-start assets and commits the matching
  // document last. Let those explicit reloads reach the server unchanged.
  if (req.mode === "same-origin" && req.cache === "reload" && req.redirect === "manual" &&
      (url.pathname === "/" || /^\/assets\/[\w.-]+-[\w-]{8,}\.(?:m?js|css)$/.test(url.pathname))) return;

  if (url.pathname === "/verze.txt") return;

  // App navigations: network-first, fall back to cached shell offline.
  if (req.mode === "navigate") {
    event.respondWith(networkFirstDoc(req));
    return;
  }

  // Same-origin hashed assets (JS/CSS/img/fonts): cache-first.
  event.respondWith(cacheFirst(req, ASSETS, event));
});

async function privateFile(req) {
  const owner = new URL(req.url).searchParams.get("owner");
  // Old URLs stay readable online, but cannot identify an offline account.
  if (!/^[a-f0-9]{16}$/.test(owner || "")) return fetch(req);
  const headers = new Headers(req.headers);
  if (headers.has("X-Tanmay-Owner") && headers.get("X-Tanmay-Owner") !== owner) {
    return new Response("", { status: 409 });
  }
  headers.set("X-Tanmay-Owner", owner);
  try {
    return await fetch(new Request(req, { headers, mode: "same-origin", redirect: "manual", cache: "no-store" }));
  } catch (error) {
    if (await offlineOwner() !== owner) throw error;
    const cache = await caches.open("pinned");
    const hit = await cache.match(req);
    if (hit && ulozitelne(hit)) return hit;
    throw error;
  }
}

async function networkFirstDoc(req) {
  const address = new URL(req.url);
  const key = address.pathname === "/" || address.pathname === "/index.html" ? "/index.html" : address.pathname + address.search;
  try {
    const res = await fetch(req);
    // Never let an unverified login or an interrupted release replace the
    // last complete application. Only standalone pages cache on navigation.
    if (key !== "/index.html" && cacheable(res) && isHtml(res)) {
      try {
        const c = await caches.open(SHELL);
        await c.put(key, res.clone());
      } catch { /* A cache write failure is not a network failure. */ }
    }
    return res;
  } catch (e) {
    const c = await caches.open(SHELL);
    const cached = await c.match(key);
    if (cached) return cached;
    throw e;
  }
}

async function cacheFirst(req, cacheName, event) {
  let cache, hit;
  try {
    cache = await caches.open(cacheName);
    hit = await cache.match(req);
  } catch { return fetch(req); }
  if (hit && usableAsset(req, hit)) {
    // A changed Vite bundle always gets a different URL. Mutable media and
    // fonts still need a background refresh, unlike this immutable JS/CSS.
    const url = new URL(req.url);
    if (url.origin === location.origin && /^\/assets\/[^/]+-[\w-]{8,}\.(?:m?js|css)$/.test(url.pathname)) return hit;
    const refresh = fetch(req).then((res) => { if (ulozitelne(res)) return cache.put(req, res); }).catch(() => {});
    event.waitUntil?.(refresh);
    return hit;
  }
  const res = await fetch(req);
  if (usableAsset(req, res)) {
    const store = (async () => { try { await cache.put(req, res.clone()); } catch {} })();
    if (event.waitUntil) event.waitUntil(store);
    else await store;
  }
  return res;
}
