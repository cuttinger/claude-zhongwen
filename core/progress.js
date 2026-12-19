// One learner's progress and progress.json, the file shared with the web version.
import { isObj, parseObject, optString, optBoolean, afterLast, distinct } from './util.js';
import { StudyEngine } from './studyEngine.js';

/** A char's place on the forgetting curve; [last] is "" when it was never answered. */
export class SrsEntry {
  constructor(stage, due, last) { this.stage = stage; this.due = due; this.last = last; }
}

/** One of today's answers, with what it takes to undo it. [prev]: SrsEntry or null; [was]: string or null. */
export class Grade {
  constructor(prev, ok, was = null) { this.prev = prev; this.ok = ok; this.was = was; }
}

/**
 * Today's record. [queue] and [fresh] are null until they are picked for the day.
 * `new Review(date, { chars, parts, graded, queue, retry, fresh, studied })`, the Kotlin named arguments.
 */
export class Review {
  constructor(date, { chars = [], parts = new Map(), graded = new Map(), queue = null, retry = [], fresh = null, studied = [] } = {}) {
    this.date = date;
    /** @type {string[]} */ this.chars = chars;
    /** @type {Map<string, string[]>} */ this.parts = parts;
    /** @type {Map<string, Grade>} */ this.graded = graded;
    /** @type {string[]|null} */ this.queue = queue;
    /** @type {string[]} */ this.retry = retry;
    /** @type {string[]|null} */ this.fresh = fresh;
    /** @type {string[]} */ this.studied = studied;
  }
}

/** One learner's progress. `new UserProgress({ known, learning, history, review, srs, reviews })`. */
export class UserProgress {
  constructor({ known = new Set(), learning = [], history = new Map(), review = new Review(''), srs = new Map(), reviews = new Map() } = {}) {
    /** @type {Set<string>} */ this.known = known;
    /** @type {string[]} */ this.learning = learning;
    /** @type {Map<string, string[]>} */ this.history = history;
    /** @type {Review} */ this.review = review;
    /** @type {Map<string, SrsEntry>} */ this.srs = srs;
    /** @type {Map<string, string[]>} */ this.reviews = reviews;
  }
}

const STATES = new Set(['known', 'learning', 'none']);
const PARTS = new Set(['strokes', 'words']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isChar = s => s.length === 1;
const strings = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string') : []);
const entries = o => (isObj(o) ? Object.entries(o) : []);
const isInt = x => typeof x === 'number' && Number.isInteger(x);

function entry(x) {
  if (!Array.isArray(x) || x.length !== 3) return null;
  const [stage, due, last] = x;
  if (!isInt(stage) || typeof due !== 'string' || typeof last !== 'string') return null;
  const ok = stage >= 0 && stage <= 20 && DAY.test(due) && (last.length === 0 || DAY.test(last));
  return ok ? new SrsEntry(stage, due, last) : null;
}

function requireArray(o, key) {
  if (!Array.isArray(o[key])) throw new TypeError(`JSONObject["${key}"] is not a JSONArray`);
  return o[key];
}

function user(o) {
  const p = new UserProgress();
  for (const s of strings(requireArray(o, 'known'))) if (isChar(s)) p.known.add(s);
  p.learning = distinct(strings(requireArray(o, 'learning')).filter(s => isChar(s) && !p.known.has(s)));
  for (const [c, v] of entries(o.history)) {
    const ok = strings(v).filter(s => STATES.has(afterLast(s, ' ')) && s.length > 11);
    if (isChar(c) && ok.length > 0) p.history.set(c, ok);
  }
  for (const [c, v] of entries(o.srs)) { const e = entry(v); if (e !== null && isChar(c)) p.srs.set(c, e); }
  for (const [c, v] of entries(o.reviews)) {
    const ok = distinct(strings(v).filter(s => DAY.test(s.slice(0, 10)) && (s.slice(10) === '' || s.slice(10) === ' forgot'))).sort();
    if (isChar(c) && ok.length > 0) p.reviews.set(c, ok);
  }
  const r = o.review;
  if (isObj(r)) {
    const chars = key => (Array.isArray(r[key]) ? strings(r[key]).filter(isChar) : null);
    const rv = new Review(optString(r.date), {
      chars: chars('chars') ?? [],
      queue: chars('queue'),
      retry: chars('retry') ?? [],
      fresh: chars('fresh'),
      studied: chars('studied') ?? [],
    });
    for (const [c, v] of entries(r.parts)) {
      const ok = strings(v).filter(s => PARTS.has(s));
      if (isChar(c) && ok.length > 0) rv.parts.set(c, ok);
    }
    for (const [c, g] of entries(r.graded)) {
      if (!isObj(g)) continue;
      const was = optString(g.was);
      if (isChar(c)) rv.graded.set(c, new Grade(entry(g.prev), optBoolean(g.ok), was === 'known' || was === 'learning' ? was : null));
    }
    p.review = rv;
  }
  return p;
}

const jsonEntry = e => [e.stage, e.due, e.last];
const jsonMap = (m, f) => { const o = {}; for (const [k, v] of m) o[k] = f(v); return o; };

function json(p) {
  const r = p.review;
  const review = { date: r.date, chars: [...r.chars], parts: jsonMap(r.parts, a => [...a]) };
  if (r.queue !== null) review.queue = [...r.queue];
  review.retry = [...r.retry];
  if (r.fresh !== null) review.fresh = [...r.fresh];
  review.studied = [...r.studied];
  review.graded = jsonMap(r.graded, g => {
    const o = { prev: g.prev ? jsonEntry(g.prev) : null, ok: g.ok };
    if (g.was !== null && g.was !== undefined) o.was = g.was;
    return o;
  });
  return {
    known: [...p.known],
    learning: [...p.learning],
    history: jsonMap(p.history, a => [...a]),
    review,
    srs: jsonMap(p.srs, jsonEntry),
    reviews: jsonMap(p.reviews, a => [...a]),
  };
}

/**
 * progress.json, in the layout of the web version's server.py, so the file can go back and forth:
 * {"updated": ..., "users": {"Helena": {"known": [...], "learning": [...], "history": {...},
 *                                       "review": {...}, "srs": {...}, "reviews": {...}}, ...}}
 * Malformed entries are dropped the same way server.py does it.
 */
export const ProgressJson = Object.freeze({
  /** Map<name, UserProgress>. Throws when [text] is not a progress file. */
  parse(text) {
    const root = parseObject(text);
    const out = new Map();
    const users = root.users;
    if (isObj(users)) {
      for (const [name, u] of Object.entries(users)) {
        if (name.length === 0) continue;
        if (!isObj(u)) throw new TypeError(`JSONObject["${name}"] is not a JSONObject`);
        out.set(name, user(u));
      }
    } else {
      requireArray(root, 'known');   // an older file: the first learner's progress at the top level
      out.set(StudyEngine.DEFAULT_USERS[0], user(root));
    }
    return out;
  },

  /** [users]: Map<name, UserProgress>. Indented by one space, as org.json's toString(1). */
  write(users, updated) {
    const u = {};
    for (const [name, p] of users) u[name] = json(p);
    return JSON.stringify({ updated, users: u }, null, 1);
  },
});
