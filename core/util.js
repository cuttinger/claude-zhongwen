// Small helpers shared by the core modules; not part of the Kotlin API.

/**
 * A Kotlin enum class: a frozen object whose entries are frozen objects with [props] plus name and ordinal,
 * and an `entries` array. [methods] are added to every entry (`this` is the entry).
 */
export function makeEnum(defs, methods = {}) {
  const e = {};
  const entries = Object.entries(defs).map(([name, props], ordinal) => {
    const x = Object.assign({ name, ordinal }, props, methods);
    x.toString = () => name;
    return Object.freeze(x);
  });
  for (const x of entries) e[x.name] = x;
  e.entries = Object.freeze(entries);
  return e;
}

/** Natural order of strings (UTF-16 units, like Kotlin's compareTo) and numbers. */
export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Kotlin compareBy(f1, f2, ...): a comparator over the selectors in turn. */
export const compareBy = (...fs) => (a, b) => {
  for (const f of fs) { const c = cmp(f(a), f(b)); if (c) return c; }
  return 0;
};

/** Kotlin Int.mod: the result has the sign of the divisor. */
export const mod = (a, n) => ((a % n) + n) % n;

/** Kotlin List.distinct(), keeping the first of each. */
export const distinct = a => [...new Set(a)];

/** Kotlin List - element: removes the first occurrence only. */
export function minus(a, x) {
  const i = a.indexOf(x);
  return i < 0 ? a.slice() : a.slice(0, i).concat(a.slice(i + 1));
}

/** Kotlin substringAfterLast(ch): the whole string when ch does not occur. */
export const afterLast = (s, ch) => s.slice(s.lastIndexOf(ch) + 1);
/** Kotlin substringBefore(ch): the whole string when ch does not occur. */
export const before = (s, ch) => { const i = s.indexOf(ch); return i < 0 ? s : s.slice(0, i); };

/** A random source is a function returning a number in [0, 1), like Math.random. */
export const nextInt = (rnd, n) => Math.floor(rnd() * n);

/** Kotlin shuffled(random): the same Fisher-Yates walk from the end. */
export function shuffled(a, rnd = Math.random) {
  const out = Array.from(a);
  for (let i = out.length - 1; i >= 1; i--) {
    const j = nextInt(rnd, i + 1);
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}

export const randomOrNull = (a, rnd = Math.random) => (a.length ? a[nextInt(rnd, a.length)] : null);

/** A seeded random source (mulberry32), for tests and repeatable games. Not Kotlin's sequence. */
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- org.json-like reading of JSON.parse results ----------
export const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/** JSONObject(text): throws when the text is not a JSON object. */
export function parseObject(text) {
  const o = JSON.parse(text);
  if (!isObj(o)) throw new SyntaxError('A JSONObject text must begin with {');
  return o;
}
/** JSONObject.optString: "" when missing. */
export function optString(v) {
  if (v === undefined) return '';
  if (typeof v === 'string') return v;
  if (v === null) return 'null';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
/** JSONObject.optInt: numbers and numeric strings as an Int, otherwise 0. */
export function optInt(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) | 0 : 0;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Math.trunc(Number(v)) | 0;
  return 0;
}
/** JSONObject.optBoolean: true or "true". */
export const optBoolean = v => v === true || (typeof v === 'string' && v.toLowerCase() === 'true');
