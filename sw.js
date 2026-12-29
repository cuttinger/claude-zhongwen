// The offline copy. The app's own files (shell.js lists them) are kept per version of the app. The data is kept in
// one cache per group (base, strokes, sounds, stories, words) and per version of that group, served from the cache
// first: when a group's files change, tools/build.py gives it a new version, and only that group is fetched anew.
// The page asks for whole groups to be fetched ahead.
importScripts("shell.js?v=e7905bcd3898");

const DATA = self.DATA || {};
const SHELL_CACHE = "shell-" + self.VERSION + "-" + Object.values(DATA).join("").slice(0, 12);
const BASE = new URL("./", self.location).href;
const dataCache = group => "data-" + group + "-" + (DATA[group] || "0");
const KEEP = () => new Set([SHELL_CACHE, ...Object.keys(DATA).map(dataCache)]);

/** The group a data file belongs to: the same rules as GROUPS in tools/build.py. */
function groupOf(path) {
  if (/^data\/strokes\/[^/]+\.json$/.test(path)) return "strokes";
  if (/^data\/audio\/(syllables|initials|finals|strokes)\//.test(path)) return "sounds";
  if (path.startsWith("data/audio/stories/")) return "stories";
  if (path.startsWith("data/audio/words/")) return "words";
  return "base";
}

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll([...self.SHELL, "data/files.json"].map(f => new Request(f, { cache: "reload" })));
    const groups = await (await cache.match("data/files.json")).json();
    await fill(await caches.open(dataCache("base")), groups.base.map(f => f[0]));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    // Older app versions, and groups of data that have a newer version now (also the single "data-v1" of before).
    const keep = KEEP();
    for (const k of await caches.keys()) if (!keep.has(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(BASE)) return;
  const path = decodeURI(url.href.slice(BASE.length).split(/[?#]/)[0]);
  if (path.startsWith("data/") && path !== "data/files.json") e.respondWith(fromData(e.request, path));
  else e.respondWith(fromShell(e.request, path));
});

/** Data does not change within a version of its group: the cache first, and keep what was fetched. */
async function fromData(req, path) {
  const cache = await caches.open(dataCache(groupOf(path)));
  const hit = await cache.match(path);
  if (hit) return hit;
  // Past the browser's own HTTP cache, which may still hold the file of the version before.
  const res = await fetch(req, { cache: "no-cache" });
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

const cachedPaths = async cache => new Set((await cache.keys()).map(r => decodeURI(r.url.slice(BASE.length))));

/** Fetch what the cache does not have yet, a few at a time; report progress to the asking page. */
async function fill(cache, paths, report) {
  const have = await cachedPaths(cache);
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
          const res = await fetch(p, { cache: "no-cache" });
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

const fileList = async () => (await (await caches.open(SHELL_CACHE)).match("data/files.json") || await fetch("data/files.json")).json();

let filling = null;
self.addEventListener("message", e => {
  const msg = e.data || {};
  if (msg.type === "fill" && !filling) {
    filling = (async () => {
      const groups = await fileList();
      for (const g of msg.groups) {
        const list = (groups[g] || []).map(f => f[0]);
        const failed = await fill(await caches.open(dataCache(g)), list, (done, failed) => broadcast({ type: "progress", group: g, done, total: list.length, failed }));
        broadcast({ type: "group-done", group: g, failed });
      }
    })().finally(() => { filling = null; broadcast({ type: "fill-done" }); });
  }
  if (msg.type === "status") status().then(s => e.source.postMessage({ type: "status", ...s }));
});

async function broadcast(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

/** How much of each group is in its cache. */
async function status() {
  const groups = await fileList();
  const out = {};
  for (const g in groups) {
    const have = await cachedPaths(await caches.open(dataCache(g)));
    out[g] = { have: groups[g].filter(f => have.has(f[0])).length, total: groups[g].length, bytes: groups[g].reduce((a, f) => a + f[1], 0) };
  }
  return { version: self.VERSION, groups: out };
}
