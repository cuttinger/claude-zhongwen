// What the games and the reading leave behind, and the seals there are to collect.
import { isObj, parseObject, optInt, optString, cmp } from './util.js';

/** A character answered wrongly in a game; it leaves the 错字本 after [PlayLog.CLEAR] right answers in a row. */
export class Miss {
  constructor(wrong, rightSince, last) { this.wrong = wrong; this.rightSince = rightSince; this.last = last; }
}

/** Characters the family picked, such as this week's school words. */
export class CharList {
  constructor(name, chars) { this.name = name; this.chars = chars; }
}

const ints = o => { const m = new Map(); if (isObj(o)) for (const k of Object.keys(o)) m.set(k, optInt(o[k])); return m; };
const merge = (m, k, n) => m.set(k, (m.get(k) ?? 0) + n);

/**
 * What the games and the reading leave behind, for one learner. Kept apart from progress.json, which belongs
 * to the review schedule and goes back and forth with the web version.
 * `new PlayLog({ misses, days, stars, read, lists, perfect, bestMatch, readOn })`, the Kotlin named arguments.
 */
export class PlayLog {
  constructor({ misses = new Map(), days = new Map(), stars = new Map(), read = new Map(), lists = [], perfect = 0, bestMatch = 0, readOn = '' } = {}) {
    /** @type {Map<string, Miss>} */ this.misses = misses;
    /** Date -> questions answered right that day. @type {Map<string, number>} */ this.days = days;
    /** Game -> stars won in it. @type {Map<string, number>} */ this.stars = stars;
    /** Story -> times read to the end. @type {Map<string, number>} */ this.read = read;
    /** @type {CharList[]} */ this.lists = lists;
    /** Dictations without a mistake. */ this.perfect = perfect;
    /** Seconds of the fastest 连连看. */ this.bestMatch = bestMatch;
    /** The last day a text was read to the end. */ this.readOn = readOn;
  }

  get totalStars() { let n = 0; for (const v of this.stars.values()) n += v; return n; }

  answered(c, ok, today) {
    const m = this.misses.get(c);
    if (!ok) this.misses.set(c, new Miss((m?.wrong ?? 0) + 1, 0, today));
    else if (m && m.rightSince + 1 >= PlayLog.CLEAR) this.misses.delete(c);
    else if (m) this.misses.set(c, new Miss(m.wrong, m.rightSince + 1, m.last));
    if (ok) merge(this.days, today, 1);
  }

  won(game, n) { merge(this.stars, game, n); }

  /** The 错字本, the worst first. */
  missed() {
    // By (wrong - rightSince) descending, then by the last miss descending.
    return [...this.misses.entries()]
      .sort(([, a], [, b]) => (b.wrong - b.rightSince) - (a.wrong - a.rightSince) || cmp(b.last, a.last))
      .map(([c]) => c);
  }

  /** Stars for a round: three without a mistake, two for a few, one for finishing. */
  static rate(mistakes, questions) { return mistakes === 0 ? 3 : mistakes * 5 <= questions ? 2 : 1; }

  /** Map<user, PlayLog>; empty when there is no "users". */
  static parse(text) {
    const out = new Map();
    const root = parseObject(text).users;
    if (!isObj(root)) return out;
    for (const u of Object.keys(root)) {
      const o = root[u];
      if (!isObj(o)) continue;
      const misses = new Map();
      if (isObj(o.misses)) for (const c of Object.keys(o.misses)) {
        const a = o.misses[c];
        if (Array.isArray(a)) misses.set(c, new Miss(optInt(a[0]), optInt(a[1]), optString(a[2])));
      }
      const lists = Array.isArray(o.lists) ? o.lists.map(a => {
        if (!Array.isArray(a)) throw new TypeError('JSONArray[i] is not a JSONArray');
        return new CharList(optString(a[0]), optString(a[1]));
      }) : [];
      out.set(u, new PlayLog({ misses, days: ints(o.days), stars: ints(o.stars), read: ints(o.read), lists,
        perfect: optInt(o.perfect), bestMatch: optInt(o.bestMatch), readOn: optString(o.readOn) }));
    }
    return out;
  }

  /** [users]: Map<user, PlayLog>. Compact JSON, as org.json's toString(). */
  static write(users) {
    const root = {};
    const obj = m => Object.fromEntries(m);
    for (const [u, p] of users) {
      const misses = {};
      for (const [c, x] of p.misses) misses[c] = [x.wrong, x.rightSince, x.last];
      root[u] = { misses, days: obj(p.days), stars: obj(p.stars), read: obj(p.read),
        lists: p.lists.map(l => [l.name, l.chars]), perfect: p.perfect, bestMatch: p.bestMatch, readOn: p.readOn };
    }
    return JSON.stringify({ users: root });
  }
}
PlayLog.CLEAR = 3;

/** A seal of the 印谱: two or four characters cut into stone once [have] reaches [goal]. */
export class SealGoal {
  constructor(text, zh, en, have, goal) { this.text = text; this.zh = zh; this.en = en; this.have = have; this.goal = goal; }
  get won() { return this.have >= this.goal; }
}

/** Everything there is to collect, from what the learner has done so far. [poems]: Set of story ids. */
export function sealGoals(met, bestStreak, reviews, play, poems) {
  const out = [];
  for (const [n, text] of [[1, '开始'], [10, '十字'], [50, '半百'], [100, '百字'], [200, '二百'], [300, '三百'], [500, '五百'], [800, '八百'], [1000, '千字'], [1500, '博学'], [2507, '状元']])
    out.push(new SealGoal(text, `认识 ${n} 个字`, n === 1 ? '1 character' : `${n} characters`, met, n));
  for (const [n, text] of [[3, '三日'], [7, '一周'], [14, '两周'], [30, '满月'], [100, '百日']])
    out.push(new SealGoal(text, `连续复习 ${n} 天`, `${n} days in a row`, bestStreak, n));
  for (const [n, text] of [[100, '用功'], [1000, '千回'], [5000, '铁笔']])
    out.push(new SealGoal(text, `复习 ${n} 次`, `${n} reviews`, reviews, n));
  for (const [n, text] of [[3, '摘星'], [30, '星河'], [100, '满天']])
    out.push(new SealGoal(text, `练习得到 ${n} 颗星`, `${n} stars`, play.totalStars, n));
  let stories = 0, poemsRead = 0;
  for (const k of play.read.keys()) if (poems.has(k)) poemsRead++; else stories++;
  out.push(new SealGoal('读书', '读完 1 篇短文', 'Read a story', stories, 1));
  out.push(new SealGoal('书虫', '读完 10 篇短文', 'Read 10 stories', stories, 10));
  out.push(new SealGoal('诗人', '读完 5 首古诗', 'Read 5 poems', poemsRead, 5));
  out.push(new SealGoal('满分', '听写全对一次', 'A perfect dictation', play.perfect, 1));
  out.push(new SealGoal('听写', '听写全对 10 次', '10 perfect dictations', play.perfect, 10));
  return out;
}
