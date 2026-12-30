// Lets the app open without a connection. The newest version always comes from the network when there is one;
// this copy is only the fallback. Recipes aren't cached here: store.js keeps those.
const CACHE = "app";
const FILES = ["/", "/app.js", "/cloud.js", "/cook.js", "/page.js", "/photo.js", "/recipe.js", "/scale.js", "/store.js", "/theme.js", "/timers.js", "/times.js", "/units.js", "/zip.js", "/style.css", "/manifest.webmanifest",
  "/icon.svg", "/icon-180.png", "/icon-192.png", "/icon-512.png", "/icon-maskable.png", "/fonts/instrument-serif.woff2", "/fonts/instrument-serif-italic.woff2", "/fonts/inter.woff2", "/fonts/newsreader.woff2"];

addEventListener("install", e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
addEventListener("activate", e => e.waitUntil(clients.claim()));
addEventListener("fetch", e => {
  const { pathname, origin } = new URL(e.request.url);
  if (e.request.method !== "GET" || origin !== location.origin || !FILES.includes(pathname)) return;
  e.respondWith(fetch(e.request).then(res => {
    // Not a redirect: when a sign-in has expired, Cloudflare Access answers with its login page.
    if (res.ok && !res.redirected) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(pathname, copy))); }
    return res;
  }).catch(async () => await caches.match(pathname) || Response.error()));
});
