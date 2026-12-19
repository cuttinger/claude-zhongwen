// The offline copy. The app's own files (shell.js lists them) are kept per version; the data is kept once and
// served from the cache first. The page asks for whole groups of data (strokes, recordings) to be fetched ahead.
importScripts("shell.js");

const SHELL_CACHE = "shell-" + self.VERSION;
const DATA_CACHE = "data-v1";
const BASE = new URL("./", self.location).href;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(self.SHELL.map(f => new Request(f, { cache: "reload" })));
    const groups = await (await fetch("data/files.json", { cache: "reload" })).json();
    const data = await caches.open(DATA_CACHE);
    await fill(data, ["data/files.json", ...groups.base.map(f => f[0])]);
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("shell-") && k !== SHELL_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(BASE)) return;
  const path = url.href.slice(BASE.length).split(/[?#]/)[0];
  if (path.startsWith("data/") && path !== "data/files.json") e.respondWith(fromData(e.request, path));
  else e.respondWith(fromShell(e.request, path));
});

/** Data never changes under the same name: the cache first, and keep what was fetched. */
async function fromData(req, path) {
  const cache = await caches.open(DATA_CACHE);
  const hit = await cache.match(path);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(path, res.clone());
  return res;
}

/** The app's own files: this version's copy; anything else from the network, then whatever copy there is. */
async function fromShell(req, path) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(path || "./") || await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try { return await fetch(req); } catch (e) {
    return (await caches.match(req, { ignoreSearch: true })) || (await cache.match("index.html")) || Response.error();
  }
}

/** Fetch what the cache does not have yet, a few at a time; report progress to the asking page. */
async function fill(cache, paths, report) {
  const have = new Set((await cache.keys()).map(r => decodeURI(r.url.slice(BASE.length))));
  const todo = paths.filter(p => !have.has(p));
  let done = paths.length - todo.length, failed = 0;
  report?.(done, failed);
  const next = async () => {
    while (todo.length) {
      const p = todo.shift();
      // A few tries: thousands of small files in a row now and then meet a dropped request.
      let ok = false;
      for (let t = 0; t < 3 && !ok; t++) {
        try {
          const res = await fetch(p);
          if (res.ok) { await cache.put(p, res); ok = true; }
        } catch { }
        if (!ok) await new Promise(z => setTimeout(z, 500 * (t + 1)));
      }
      if (!ok) failed++;
      done++;
      if (done % 25 === 0 || !todo.length) report?.(done, failed);
    }
  };
  await Promise.all(Array.from({ length: 6 }, next));
  return failed;
}

let filling = null;
self.addEventListener("message", e => {
  const msg = e.data || {};
  if (msg.type === "fill" && !filling) {
    filling = (async () => {
      const groups = await (await caches.match("data/files.json") || await fetch("data/files.json")).json();
      const cache = await caches.open(DATA_CACHE);
      for (const g of msg.groups) {
        const list = (groups[g] || []).map(f => f[0]);
        const failed = await fill(cache, list, (done, failed) => broadcast({ type: "progress", group: g, done, total: list.length, failed }));
        broadcast({ type: "group-done", group: g, failed });
      }
    })().finally(() => { filling = null; broadcast({ type: "fill-done" }); });
  }
  if (msg.type === "status") status().then(s => e.source.postMessage({ type: "status", ...s }));
});

async function broadcast(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

/** How much of each group is in the cache. */
async function status() {
  const groups = await (await caches.match("data/files.json") || await fetch("data/files.json")).json();
  const have = new Set((await (await caches.open(DATA_CACHE)).keys()).map(r => decodeURI(r.url.slice(BASE.length))));
  const out = {};
  for (const g in groups) out[g] = { have: groups[g].filter(f => have.has(f[0])).length, total: groups[g].length, bytes: groups[g].reduce((a, f) => a + f[1], 0) };
  return { version: self.VERSION, groups: out };
}
