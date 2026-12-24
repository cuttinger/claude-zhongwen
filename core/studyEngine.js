// The learning logic of the cards: lists, daily review on the forgetting curve, new characters, history.
import { CardOrder } from './cards.js';
import { UserProgress, Review, SrsEntry, Grade, ProgressJson } from './progress.js';
import { makeEnum, compareBy, cmp, mod, minus, distinct, afterLast, before } from './util.js';

const view = makeEnum({
  TODAY: { id: 'today', zh: '今日复习', en: 'Today' },
  NEW: { id: 'new', zh: '学新字', en: 'New' },
  ALL: { id: 'all', zh: '全部', en: 'All' },
  LEARNING: { id: 'learning', zh: '学习中', en: 'Learning' },
  KNOWN: { id: 'known', zh: '学会了', en: 'Learned' },
  TODO: { id: 'todo', zh: '待学习', en: 'To learn' },
});
/** View.of(id): the view with this id, ALL when none. */
view.of = id => view.entries.find(v => v.id === id) ?? view.ALL;
export const View = Object.freeze(view);

/** Where a card stands while it is still to be answered. */
export const Recall = Object.freeze(makeEnum({ HIDDEN: {}, SHOWN: {}, ANSWERED: {} }));

class Segment { constructor(part, done, left) { this.part = part; this.done = done; this.left = left; } get type() { return 'Segment'; } }
class ReviewDone { constructor(count) { this.count = count; } get type() { return 'ReviewDone'; } }
class NewDone { constructor(count) { this.count = count; } get type() { return 'NewDone'; } }
/** The Kotlin sealed interface: `c instanceof Celebration.Segment`, or switch on `c.type`. */
export const Celebration = Object.freeze({ Segment, ReviewDone, NewDone });

/**
 * @typedef {Object} Effects  What the engine asks of the app around it.
 * @property {(zh: string, en: string) => void} toast
 * @property {(char: string, isNew: boolean, reviewedToday: number) => void} cheer  A char was reviewed ([isNew]: learned); [reviewedToday] counts today's reviews.
 * @property {(c: Segment|ReviewDone|NewDone) => void} celebrate
 * @property {() => void} speakChar
 * @property {() => void} playStrokes
 * @property {() => void} readWords
 * @property {(index: number) => void} speakWord
 * @property {(kind: number) => void} speakRelated  Read a related list aloud, its name first: 0 近义字, 1 反义字, 2 形近字.
 * @property {() => void} save  The progress changed and should be saved soon.
 * @property {(action: () => void) => void} later  Move on from a card that was just answered, after a moment.
 * @property {() => void} changed  Something on screen changed.
 */

/**
 * @typedef {Object} EnginePrefs  What is remembered between runs besides the progress itself.
 * @property {string|null} user    read and written
 * @property {number} index        read and written
 * @property {string|null} view    read and written
 * @property {string|null} order   read and written
 * @property {boolean} autoSpeak   read only
 * @property {(view: object) => number} lastPos
 * @property {(view: object, pos: number) => void} setLastPos
 */

// ---------- dates: "yyyy-MM-dd" days and local time ----------
const pad = (n, w = 2) => String(n).padStart(w, '0');
const localDay = d => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = d => `${localDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
/** A day as a UTC midnight, so day arithmetic does not meet daylight saving. */
const dayMs = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const utcDay = ms => { const d = new Date(ms); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const plusDays = (day, n) => utcDay(dayMs(day) + n * 86400000);
const daysBetween = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 86400000);
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

const READ_CYCLE = [['笔画', 'Strokes'], ['常用词组', 'Common words'], ['近义字', 'Similar meaning'],
  ['反义字', 'Opposites'], ['形近字', 'Looks alike'], ['单字发音', 'The character']];

/** [stage] on the forgetting curve, the [due] and [last] day, and the [ink] left: 1 just reviewed, 0 due. */
export class Memory {
  constructor(stage, due, last, ink) { this.stage = stage; this.due = due; this.last = last; this.ink = ink; }
}

/** A character in the library grid. */
export class GridItem {
  constructor(index, char, pinyin, status, reviewed, ink) {
    this.index = index; this.char = char; this.pinyin = pinyin; this.status = status; this.reviewed = reviewed; this.ink = ink;
  }
}

/** [what]: known / learning / none (a status change) or reviewed / forgot (a review). */
export class HistoryRow {
  constructor(date, what) { this.date = date; this.what = what; }
}

const step = type => Object.freeze({ type });
class Lesson { constructor(step) { this.step = step; } get type() { return 'Lesson'; } }
class NewAllDone { constructor(count) { this.count = count; } get type() { return 'NewAllDone'; } }
/**
 * The next thing to do on a card. The data objects are singletons (`next === NextStep.Answer`);
 * the data classes are tested with `instanceof NextStep.Lesson`. Every one has a `type` name.
 */
export const NextStep = Object.freeze({
  None: step('None'), ShowAnswer: step('ShowAnswer'), Answer: step('Answer'), AfterForgot: step('AfterForgot'),
  Lesson, Studied: step('Studied'), NewAllDone,
});

/**
 * The learning logic of the cards: lists, daily review on the forgetting curve, new characters, history.
 * A port of the web version's index.html that must keep behaving the same, since both work on the same
 * progress file; the replay test replays sessions recorded from the web page against it.
 *
 * [clock] returns the current time as a Date or epoch milliseconds; days and times are taken in local time.
 */
export class StudyEngine {
  /** @param {import('./cards.js').CardRepo} repo @param {EnginePrefs} prefs @param {Effects} fx */
  constructor(repo, prefs, fx, clock = () => new Date()) {
    this.repo = repo;
    this._prefs = prefs;
    this._fx = fx;
    this._clock = clock;
    this._data = repo.cards;
    /** @type {Map<string, UserProgress>} */
    this.users = new Map();
    this.user = prefs.user ?? StudyEngine.DEFAULT_USERS[0];
    this._p = new UserProgress();
    this.idx = clamp(prefs.index, 0, this._data.length - 1);
    this.view = View.of(prefs.view);
    this.order = CardOrder.of(prefs.order);
    this._all = this.order.arrange(this._data);
    this._lastIn = new Map();   // view -> the card last shown at its last position
    this._recallChar = null;
    this._recall = Recall.HIDDEN;
    this._lessonChar = null;
    this._lesson = 0;
    this._cycleChar = null;
    this._cycle = -1;
  }

  get card() { return this._data[this.idx]; }
  get _cur() { return this.card.char; }

  // ---------- time ----------
  _date() { const t = this._clock(); return t instanceof Date ? t : new Date(t); }
  _now() { return localTime(this._date()); }
  today() { return localDay(this._date()); }

  // ---------- learners ----------
  /** [loaded]: Map<name, UserProgress>, as ProgressJson.parse gives it. */
  load(loaded) {
    this.users.clear();
    for (const [k, v] of loaded) this.users.set(k, v);
    for (const u of StudyEngine.DEFAULT_USERS) if (!this.users.has(u)) this.users.set(u, new UserProgress());
    // Added learners come after the first two (a name like "7" would jump to the front of the JSON object).
    for (const u of [...this.users.keys()].filter(StudyEngine.isAdded)) { const p = this.users.get(u); this.users.delete(u); this.users.set(u, p); }
    if (!this.users.has(this.user)) this.user = StudyEngine.DEFAULT_USERS[0];
    this._loadUser(this.user);
    this.switchView(this.view);
  }

  _loadUser(name) {
    this.user = name;
    if (!this.users.has(name)) this.users.set(name, new UserProgress());
    const p = this._p = this.users.get(name);
    const r = this.todayReview();
    // Chars reviewed today by an older version have no review day yet.
    for (const c of r.chars) if (!(p.reviews.get(c) ?? []).some(d => d.startsWith(r.date))) {
      const forgot = r.graded.get(c)?.ok === false;
      p.reviews.set(c, [...(p.reviews.get(c) ?? []), forgot ? `${r.date} forgot` : r.date].sort());
    }
    for (const c of [...p.history.keys()]) this._setHistory(c, p.history.get(c));
  }

  switchUser(name) {
    if (name === this.user) return;
    this._loadUser(name);
    this._prefs.user = name;
    this.switchView(this.view);
    this._fx.toast(`现在是 ${name} 的学习进度`, `Now showing ${name}'s progress`);
  }

  // Adding and removing learners is not in the Android app; it reads and keeps the file all the same.
  /**
   * Add a learner with no progress yet; nobody else's is touched. Returns { name } as it was kept, or
   * { error } when the name is "empty", "long" or "taken" (whatever the case of its letters).
   */
  addUser(text) {
    const name = String(text).normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
    if (name.length === 0 || name === '__proto__') return { error: 'empty' };
    if ([...name].length > StudyEngine.NAME_MAX) return { error: 'long' };
    const same = n => n.toLocaleLowerCase() === name.toLocaleLowerCase();
    if ([...this.users.keys()].some(same)) return { error: 'taken' };
    this.users.set(name, new UserProgress());
    return { name };
  }

  /** Remove an added learner and give back the progress; null for the first two, who always stay. */
  removeUser(name) {
    if (!StudyEngine.isAdded(name) || !this.users.has(name)) return null;
    if (this.user === name) this.switchUser(StudyEngine.DEFAULT_USERS[0]);
    const p = this.users.get(name);
    this.users.delete(name);
    return p;
  }

  /** The progress of every learner as it should be saved. */
  snapshot() {
    this.todayReview();
    return ProgressJson.write(this.users, this._now());
  }

  // ---------- status and history ----------
  statusOf(c) { return this._p.known.has(c) ? 'known' : this._p.learning.includes(c) ? 'learning' : 'none'; }
  isKnown(c) { return this._p.known.has(c); }
  isLearning(c) { return this._p.learning.includes(c); }
  _canReview(c) { return this._p.known.has(c) || this._p.learning.includes(c); }

  /** Only a day's last status stays, and a day that ends where the previous one did is dropped. */
  _setHistory(c, entries) {
    const out = [];
    for (const e of entries) {
      if (out.length > 0 && out[out.length - 1].slice(0, 10) === e.slice(0, 10)) out.pop();
      const prev = out.length > 0 ? afterLast(out[out.length - 1], ' ') : 'none';
      if (afterLast(e, ' ') !== prev) out.push(e);
    }
    if (out.length > 0) this._p.history.set(c, out); else this._p.history.delete(c);
  }

  _recordStatus(c) {
    this._setHistory(c, [...(this._p.history.get(c) ?? []), `${this._now()} ${this.statusOf(c)}`]);
  }

  _setStatus(c, st) {
    const p = this._p;
    p.known.delete(c);
    p.learning = minus(p.learning, c);
    if (st === 'known') p.known.add(c); else if (st === 'learning') p.learning = [c, ...p.learning];
    this._recordStatus(c);
  }

  /** The 学会了 button: on, or back to 学习中. */
  toggleKnown() {
    const c = this._cur;
    this._setStatus(c, this._p.known.has(c) ? 'learning' : 'known');
    this._fx.save(); this._render(false);
  }

  /** The 学习中 button: on, or out of both lists. */
  toggleLearning() {
    const c = this._cur;
    this._setStatus(c, this._p.learning.includes(c) ? 'none' : 'learning');
    this._fx.save(); this._render(false);
  }

  // ---------- lists ----------
  /** Card indices of a view's list. */
  viewList(v = this.view) {
    const pos = this.repo.pos, p = this._p;
    const idxOf = cs => cs.map(c => pos.get(c)).filter(i => i !== undefined);
    switch (v) {
      case View.TODAY: return idxOf(this.todayReview().queue);
      case View.NEW: return idxOf(this.todayReview().fresh);
      case View.ALL: return this._all;
      case View.LEARNING: return idxOf(p.learning);
      case View.KNOWN: return this._all.filter(i => p.known.has(this._data[i].char));
      case View.TODO: {
        const l = new Set(p.learning);
        return this._all.filter(i => { const c = this._data[i].char; return !p.known.has(c) && !l.has(c); });
      }
      default: throw new Error(`unknown view ${v}`);
    }
  }

  _setView(v) { this.view = v; this._prefs.view = v.id; }

  switchView(v) {
    this._setView(v);
    const list = this.viewList();
    if (list.length > 0 && !list.includes(this.idx)) this.idx = list[Math.min(this._prefs.lastPos(v), list.length - 1)];
    this._render(false);
    if (this._lessonActive()) this._fx.speakChar();   // the first step of a new char is hearing it
  }

  changeOrder(o) {
    this.order = o;
    this._prefs.order = o.id;
    this._all = o.arrange(this._data);
    this._render(false);
  }

  /** Position in the current list, or where the list was left when the card is not in it. */
  _anchor(list) {
    const i = list.indexOf(this.idx);
    return i >= 0 ? i : Math.min(this._prefs.lastPos(this.view), Math.max(list.length - 1, 0));
  }

  _render(say) {
    const pos = this.viewList().indexOf(this.idx);
    if (pos >= 0) { this._prefs.setLastPos(this.view, pos); this._lastIn.set(this.view, this.idx); }
    this._prefs.index = this.idx;
    this._fx.changed();
    // A char waiting to be recalled stays silent; a new char being studied is always read.
    if (say && (this._prefs.autoSpeak || this._lessonActive()) && !this.isHidden()) this._fx.speakChar();
  }

  go(i, say = true) { this.idx = i; this._render(say); }
  _goTo(c) {
    const i = this.repo.pos.get(c);
    if (i === undefined) throw new Error(`no card ${c}`);
    this.go(i);
  }

  /** Open a card; the current list stays, and paging goes on from where it was left. */
  jumpTo(c) {
    const i = this.repo.pos.get(c);
    if (i === undefined) return false;
    this.go(i);
    return true;
  }

  _toastEmpty() { this._fx.toast(`“${this.view.zh}”里还没有字`, `No characters in “${this.view.en}” yet`); }

  step(d) {
    if (d > 0 && this._nextPending()) return;   // in 今日复习 / 小测, next is the next char still to be answered
    const list = this.viewList();
    if (list.length === 0) { this._toastEmpty(); return; }
    const pos = list.indexOf(this.idx);
    const lp = this._prefs.lastPos(this.view);
    const at = lp >= 0 && lp < list.length ? list[lp] : null;
    const last = this._lastIn.has(this.view) ? this._lastIn.get(this.view) : null;
    let base;
    if (pos >= 0) base = pos + d;
    // Jumped to a card outside this list: go on from the last one shown in it.
    else if (at === last) base = lp + d;
    // The card just left this list: the next one has moved into its place.
    else base = d > 0 ? lp : lp - 1;
    this.go(list[mod(base, list.length)]);
  }

  stepPage(d) {
    const list = this.viewList();
    if (list.length === 0) { this._toastEmpty(); return; }
    const G = StudyEngine.GROUP_SIZE;
    const pages = Math.trunc((list.length + G - 1) / G);
    this.go(list[mod(Math.trunc(this._anchor(list) / G) + d, pages) * G]);
  }

  openGroup(g) { const i = this.viewList()[g * StudyEngine.GROUP_SIZE]; if (i !== undefined) this.go(i); }
  random() { const l = this.viewList(); if (l.length) this.go(l[Math.floor(Math.random() * l.length)]); }

  // ---------- daily review on the forgetting curve ----------
  // Remembered at stage s: stage s + 1, due again SRS_DAYS[s] days later; forgotten: back to stage 0,
  // due tomorrow. Each day's queue holds DAILY_REVIEW chars of 学习中 and 学会了, the most overdue and
  // weakest first, filled up with the ones due soonest.

  /** Today's record; a new day starts empty, with a new queue and new chars to learn. */
  todayReview() {
    const today = this.today();
    if (this._p.review.date !== today) this._p.review = new Review(today);
    const r = this._p.review;
    if (r.queue === null) this._buildQueue(r); else this._tidyQueue(r);
    if (r.fresh === null) { r.fresh = this._pickNew(StudyEngine.NEW_PER_DAY, new Set()); this._fx.save(); }
    return r;
  }

  _srsEntry(c) {
    let e = this._p.srs.get(c);
    if (e === undefined) {
      // Learned chars start at the one-week stage, spread over 7 days so they do not all fall due at once.
      e = this._p.known.has(c) ? new SrsEntry(3, plusDays(this.today(), c.charCodeAt(0) % 7), '') : new SrsEntry(0, this.today(), '');
      this._p.srs.set(c, e);
    }
    return e;
  }
  _isDue(c) { return this._canReview(c) && this._srsEntry(c).due <= this.today(); }

  _pickReview(n, have) {
    if (n <= 0) return [];
    return [...this._p.learning, ...this._p.known].filter(c => this.repo.pos.has(c) && !have.has(c))
      .map(c => [c, this._srsEntry(c)])
      .sort(compareBy(x => x[1].due, x => x[1].stage))
      .slice(0, n).map(x => x[0]);
  }

  _pickNew(n, have) {
    const out = [];
    for (const i of this.viewList(View.TODO)) {
      if (out.length >= n) break;
      const c = this._data[i].char;
      if (!have.has(c)) out.push(c);
    }
    return out;
  }

  _buildQueue(r) {
    // Chars reviewed today before the queue was made count as remembered and stay out of it.
    r.queue = [];
    const seen = new Set(r.chars);
    for (const c of r.chars) if (!r.graded.has(c) && this._isDue(c)) this._grade(c, true);
    r.queue = this._pickReview(StudyEngine.DAILY_REVIEW, seen);
    this._fx.save();
  }

  /** A char that left 学习中 / 学会了 leaves the queue, which is topped up again. */
  _tidyQueue(r) {
    const old = r.queue;
    const q = old.filter(c => this._canReview(c));
    if (q.length === old.length) return;
    const full = [...q, ...this._pickReview(StudyEngine.DAILY_REVIEW - q.length, new Set([...q, ...r.chars]))];
    r.queue = full;
    r.retry = r.retry.filter(c => full.includes(c));
    this._fx.save();
  }

  moreReview() {
    const r = this.todayReview();
    const more = this._pickReview(StudyEngine.EXTRA_REVIEW, new Set([...r.queue, ...r.chars]));
    if (more.length === 0) {
      this._fx.toast('学习中和学会了的字都复习过了', 'Every learning and learned character is done'); return;
    }
    r.queue = [...r.queue, ...more];
    this._fx.save();
    this._setView(View.TODAY);
    this._goTo(more[0]);
    this._fx.toast(`再来 ${more.length} 个！`, `${more.length} more!`);
  }

  /** Record an answer; a char can move between 学习中 and 学会了 with it. Undone by _ungrade. */
  _grade(c, ok) {
    const r = this.todayReview();
    this._ungrade(c);
    const p = this._p;
    const prev = p.srs.get(c) ?? null;
    const stage = this._srsEntry(c).stage;
    const S = StudyEngine.SRS_DAYS;
    const days = S[Math.min(stage, S.length - 1)];
    const today = this.today();
    p.srs.set(c, ok ? new SrsEntry(Math.min(stage + 1, S.length), plusDays(today, days), today)
      : new SrsEntry(0, plusDays(today, 1), today));
    let move = null;
    if (ok && days >= StudyEngine.PROMOTE_DAYS && p.learning.includes(c)) move = ['learning', 'known'];
    else if (!ok && p.known.has(c)) move = ['known', 'learning'];
    const g = new Grade(prev, ok, move ? move[0] : null);
    r.graded.set(c, g);
    if (move) this._setStatus(c, move[1]);
    return g;
  }

  _ungrade(c) {
    const g = this.todayReview().graded.get(c);
    if (g === undefined) return;
    if (g.prev !== null) this._p.srs.set(c, g.prev); else this._p.srs.delete(c);
    if (g.was !== null) this._setStatus(c, g.was);
    this.todayReview().graded.delete(c);
  }

  // ---------- recall first ----------
  // A char still to be answered shows only itself. The learner says it, then asks for the answer, and
  // only then chooses 记得 / 没记住.
  recallState() {
    if (this._recallChar !== this._cur) { this._recallChar = this._cur; this._recall = Recall.HIDDEN; }
    return this._recall;
  }

  _isFresh(c) { return this.todayReview().fresh.includes(c) && !this._canReview(c); }
  _quizPhase() { const r = this.todayReview(); return r.fresh.every(c => this._canReview(c) || r.studied.includes(c)); }
  recallPending(c = this._cur) {
    const r = this.todayReview();
    switch (this.view) {
      case View.TODAY: return r.queue.includes(c) && !r.chars.includes(c);
      case View.NEW: return this._quizPhase() && this._isFresh(c);
      default: return false;
    }
  }
  isHidden() { return this.recallPending() && this.recallState() === Recall.HIDDEN; }

  reveal() {
    if (!this.isHidden()) return false;
    this._recall = Recall.SHOWN;
    this._fx.changed();
    this._fx.speakChar();
    return true;
  }

  _nextPending() {
    const r = this.todayReview();
    let q;
    if (this.view === View.NEW) q = r.fresh; else if (this.view === View.TODAY) q = r.queue; else return false;
    const k = q.indexOf(this._cur);
    for (let j = 1; j <= q.length; j++) {
      const c = q[mod(k + j, q.length)];
      if (this.recallPending(c)) { this._recallChar = null; this._goTo(c); return true; }
    }
    return false;
  }

  /** 记得 / 没记住. A forgotten char goes to the end of today's queue and is asked once more. */
  answer(ok) {
    const c = this._cur;
    const r = this.todayReview();
    if (!this.recallPending(c) || this.recallState() !== Recall.SHOWN) return;
    if (this.view === View.NEW) { this._answerNew(c, ok); return; }
    const second = r.retry.includes(c);
    const g = second ? (r.graded.get(c) ?? null) : this._grade(c, ok);
    if (!second) this._noteReviewDay(c, true, ok);
    if (ok) {
      r.retry = minus(r.retry, c);
      r.chars = [...r.chars, c];
    } else {
      if (!second) r.retry = [...r.retry, c];
      r.queue = [...r.queue.filter(x => x !== c), c];
      this._recall = Recall.ANSWERED;
    }
    this._fx.save(); this._render(false);
    if (!ok) {
      this._fx.toast(g?.was != null ? `“${c}”先回到“学习中”，等一下再考一次` : `没关系，“${c}”等一下再考一次`,
        `That's OK, “${c}” will come back in a while`);
      return;
    }
    if (!second && g?.was != null) this._fx.toast(`“${c}”一直记得，移到“学会了” ★`, `“${c}” moves to Learned`);
    const queue = r.queue;
    const done = queue.filter(x => r.chars.includes(x)).length;
    if (done === queue.length) this._fx.celebrate(new ReviewDone(done));
    else if (done % StudyEngine.SEGMENT === 0) this._fx.celebrate(new Segment(done / StudyEngine.SEGMENT, done, queue.length - done));
    else {
      this._cheer(c, false);
      this._fx.later(() => { if (this._cur === c && this.view === View.TODAY) this._nextPending(); });
    }
  }

  continueReview() { this._nextPending(); }

  // ---------- new chars (学新字) ----------
  // Each new char is studied in three steps (hear it, watch the strokes, read its words); then a quiz.
  _lessonActive(c = this._cur) { return this.view === View.NEW && this._isFresh(c) && !this.todayReview().studied.includes(c); }
  _lessonStep() {
    if (this._lessonChar !== this._cur) { this._lessonChar = this._cur; this._lesson = 0; }
    return this._lesson;
  }

  _lessonNext() {
    const c = this._cur;
    const r = this.todayReview();
    switch (this._lessonStep()) {
      case 0: this._lesson = 1; this.playStrokes(); this._fx.changed(); return;
      case 1: this._lesson = 2; this.readWords(); this._fx.changed(); return;
    }
    r.studied = [...r.studied, c];
    this._fx.save();
    const next = this._nextToStudy();
    if (next !== null) { this._goTo(next); return; }
    this._fx.toast('小测开始：先自己读出来，再看答案', 'Quiz time: say it first, then check');
    this._recallChar = null;
    const first = r.fresh.find(x => this._isFresh(x));
    if (first === undefined) throw new Error('List contains no element matching the predicate.');
    this._goTo(first);
  }

  _nextToStudy() { const r = this.todayReview(); return r.fresh.find(c => this._isFresh(c) && !r.studied.includes(c)) ?? null; }

  _answerNew(c, ok) {
    const r = this.todayReview();
    if (!ok) {
      r.fresh = [...r.fresh.filter(x => x !== c), c];
      this._recall = Recall.ANSWERED;
      this._fx.save(); this._render(false);
      this._fx.toast(`没关系，再看看“${c}”，等一下再考一次`, `That's OK, look at “${c}” again; it will come back`);
      return;
    }
    this._setStatus(c, 'learning');
    this._p.srs.set(c, new SrsEntry(0, plusDays(this.today(), 1), this.today()));
    this._fx.save(); this._render(false);
    if (r.fresh.some(x => this._isFresh(x))) {
      this._cheer(c, true);
      this._fx.later(() => { if (this._cur === c && this.view === View.NEW) this._nextPending(); });
    } else {
      this._fx.celebrate(new NewDone(r.fresh.length));
    }
  }

  moreNew() {
    const r = this.todayReview();
    const more = this._pickNew(StudyEngine.NEW_PER_DAY, new Set(r.fresh));
    if (more.length === 0) { this._fx.toast('没有待学习的字了', 'No more characters to learn'); return; }
    r.fresh = [...r.fresh, ...more];
    this._fx.save();
    this._setView(View.NEW);
    this._goTo(more[0]);
  }

  /** The step button: the next thing to do on this card. */
  advance() {
    if (this.isHidden()) { this.reveal(); return; }
    if (this._lessonActive()) { this._lessonNext(); return; }
    if (this.view === View.NEW && !this._quizPhase()) { const n = this._nextToStudy(); if (n !== null) this._goTo(n); return; }
    if (!this._nextPending() && (this.view === View.TODAY || this.view === View.NEW)) this._render(false);
  }

  // ---------- marking as reviewed ----------
  _noteReviewDay(c, on, ok = true) {
    const t = this.today();
    const days = (this._p.reviews.get(c) ?? []).filter(d => d.slice(0, 10) !== t);
    if (on) days.push(ok ? t : `${t} forgot`);
    if (days.length > 0) this._p.reviews.set(c, days.sort()); else this._p.reviews.delete(c);
  }

  _setReviewed(c, on) {
    const r = this.todayReview();
    const before = this.statusOf(c);
    r.chars = minus(r.chars, c);
    r.retry = minus(r.retry, c);
    if (on) r.chars = [...r.chars, c]; else r.parts.delete(c);
    // Reviewing a due char another way counts as remembering it.
    if (on && !r.graded.has(c) && (r.queue.includes(c) || this._isDue(c))) this._grade(c, true);
    if (!on) this._ungrade(c);
    this._noteReviewDay(c, on, r.graded.get(c)?.ok !== false);
    this._fx.save();
    if (this.statusOf(c) !== before) this._render(false); else this._fx.changed();
    if (on) this._cheer(c, false);
  }

  _cheer(c, isNew) {
    this._fx.cheer(c, isNew, this.todayReview().chars.filter(x => this._canReview(x)).length);
  }

  /** Once both the strokes and a word were played today, a char outside the queue is reviewed. */
  notePart(part) {
    const c = this._cur;
    const r = this.todayReview();
    if (!this._canReview(c) || r.chars.includes(c) || r.queue.includes(c)) return;
    r.parts.set(c, distinct([...(r.parts.get(c) ?? []), part]));
    if (r.parts.get(c).length === 2) this._setReviewed(c, true); else { this._fx.save(); this._fx.changed(); }
  }

  playStrokes() {
    this.notePart('strokes');
    this._fx.playStrokes();
  }

  speakWord(index) {
    if (!(index >= 0 && index < this.card.words.length)) return;
    this.notePart('words');
    this._fx.speakWord(index);
  }

  readWords() {
    if (this.card.words.length === 0) return;
    this.notePart('words');
    this._fx.readWords();
  }

  /** The 复习 button; on a char still to be answered it shows the answer, then counts as 记得. */
  toggleReviewed() {
    const c = this._cur;
    if (!this._canReview(c)) return;
    if (this.recallPending(c)) { if (!this.reveal()) this.answer(true); return; }
    this._setReviewed(c, !this.todayReview().chars.includes(c));
  }

  /** Read the character; while it is still to be recalled this shows the answer instead. */
  speakChar() { if (!this.reveal()) this._fx.speakChar(); }

  // Each call reads the next part of the card: strokes, words, the related lists, the char; then over again.
  readNext() {
    if (this._cycleChar !== this._cur) { this._cycleChar = this._cur; this._cycle = -1; }
    const rel = this.repo.related.get(this._cur);
    const card = this.card;
    const has = [card.strokeCodes.length > 0, card.words.length > 0, !!rel?.synonyms, !!rel?.antonyms, !!rel?.shape, true];
    do this._cycle = (this._cycle + 1) % has.length; while (!has[this._cycle]);
    const [zh, en] = READ_CYCLE[this._cycle];
    this._fx.toast(zh, en);
    switch (this._cycle) {
      case 0: this.playStrokes(); break;
      case 1: this.readWords(); break;
      case 5: this.speakChar(); break;
      default: this._fx.speakRelated(this._cycle - 2);
    }
  }

  /** The web version's keyboard shortcuts, for tablets with a keyboard. False when [k] is not one. */
  key(k) {
    if (k === 'ArrowRight') this.step(1);
    else if (k === 'ArrowLeft') this.step(-1);
    else if (k === ']') this.stepPage(1);
    else if (k === '[') this.stepPage(-1);
    else if (this.isHidden()) { if (k === ' ' || k === 'Enter' || '0123456789rswv'.includes(k)) this.reveal(); else return false; }
    else if (k === 'Enter') this.advance();
    else if (k === ' ' || k === 'r') this.speakChar();
    else if (k === '0') this.readNext();
    else if (k.length === 1 && k[0] >= '1' && k[0] <= '9') this.speakWord(k.charCodeAt(0) - 49);
    else if (k === 's') this.playStrokes();
    else if (k === 'w') this.readWords();
    else if (k === 'v') this.toggleReviewed();
    else if (k === 'y') this.answer(true);
    else if (k === 'n') this.answer(false);
    else if (k === 'k') this.toggleKnown();
    else if (k === 'l') this.toggleLearning();
    else return false;
    return true;
  }

  /** Start the new day when the app stays open past midnight. */
  checkDay() { if (this._p.review.date.length > 0 && this._p.review.date !== this.today()) this._render(false); }

  // ---------- streak and calendar ----------
  /** Date -> number of chars reviewed that day (Map). */
  reviewDays() {
    const m = new Map();
    for (const l of this._p.reviews.values()) for (const d of l) { const k = d.slice(0, 10); m.set(k, (m.get(k) ?? 0) + 1); }
    return m;
  }

  /** The last day any learner learned or reviewed something, '' when nobody has yet. */
  lastStudied() {
    let last = '';
    const see = l => { const d = l.length > 0 ? l[l.length - 1].slice(0, 10) : ''; if (d > last) last = d; };
    for (const p of this.users.values()) { for (const l of p.reviews.values()) see(l); for (const l of p.history.values()) see(l); }
    return last;
  }

  /** Days in a row with a review, up to today (or yesterday while today's is still to come). */
  streak(days = this.reviewDays()) {
    let d = this.today();
    if (!days.has(d)) d = plusDays(d, -1);
    let n = 0;
    while (days.has(d)) { n++; d = plusDays(d, -1); }
    return n;
  }

  // ---------- sessions: the review and the lesson as screens of their own ----------
  /** Open today's review at the first char still to be answered. */
  enterReview() {
    this._setView(View.TODAY);
    this._recallChar = null;
    const c = this.todayReview().queue.find(x => this.recallPending(x));
    if (c !== undefined) this._goTo(c); else this._fx.changed();
  }

  /** Open the lesson at the next char to study, or at the quiz when all are studied. */
  enterLesson() {
    this._setView(View.NEW);
    this._recallChar = null;
    this._lessonChar = null;
    const c = this._nextToStudy() ?? this.todayReview().fresh.find(x => this.recallPending(x)) ?? null;
    if (c !== null) this._goTo(c); else this._fx.changed();
  }

  /** The char the review goes on with, or null. */
  nextInQueue() { const r = this.todayReview(); return r.queue.find(c => !r.chars.includes(c)) ?? null; }

  leaveSession() { this._setView(View.ALL); this._fx.changed(); }

  /** Ask [c] again, after its answer was taken back. */
  askAgain(c) { this._recallChar = null; this._goTo(c); }

  /** Put the card in a list: known / learning / none. */
  mark(status) {
    if (this.statusOf(this._cur) === status) return;
    this._setStatus(this._cur, status);
    this._fx.save(); this._render(false);
  }

  grid(v) {
    const done = new Set(this.todayReview().chars);
    const learning = new Set(this._p.learning);
    return this.viewList(v).map(i => {
      const c = this._data[i];
      const st = this._p.known.has(c.char) ? 'known' : learning.has(c.char) ? 'learning' : 'none';
      return new GridItem(i, c.char, c.pinyin, st, done.has(c.char), this.memory(c.char)?.ink ?? 1);
    });
  }

  /** Chars forgotten in the last week, the latest first. */
  recentlyForgotten() {
    const from = plusDays(this.today(), -7);
    const out = [];
    for (const [c, days] of this._p.reviews) {
      const d = days.findLast(x => x.endsWith(' forgot') && x.slice(0, 10) >= from);
      if (d !== undefined && this.repo.pos.has(c)) out.push([c, d]);
    }
    return out.sort((a, b) => cmp(b[1], a[1])).map(x => x[0]);
  }

  // ---------- memory ----------
  /** Every char in 学习中 or 学会了. */
  met() { return [...this._p.learning, ...this._p.known].filter(c => this.repo.pos.has(c)); }

  metOf(name) {
    const u = this.users.get(name);
    return u ? [...u.learning, ...u.known].filter(c => this.repo.pos.has(c)) : [];
  }

  /** How fresh [c] is in memory; null for a char not learned yet. Changes nothing. */
  memory(c) {
    if (!this._canReview(c)) return null;
    const e = this._p.srs.get(c);
    if (e === undefined) return new Memory(0, '', '', this._p.known.has(c) ? 0.8 : 0.5);
    const left = daysBetween(this.today(), e.due);
    // The whole wait: from the last answer to the due day; a char never answered counts from the one-week stage.
    const wait = e.last.length === 0 ? 7 : daysBetween(e.last, e.due);
    return new Memory(e.stage, e.due, e.last, clamp(left / Math.max(wait, 1), 0, 1));
  }

  /** How many chars fall due on each of the next [n] days; today's includes everything overdue. */
  forecast(n) {
    const start = this.today();
    const count = new Array(n).fill(0);
    for (const c of this.met()) {
      const due = this._p.srs.get(c)?.due;
      if (due === undefined) continue;
      const d = Math.max(daysBetween(start, due), 0);
      if (d < n) count[d]++;
    }
    return count;
  }

  /** Chars at each step of the forgetting curve, 0 to SRS_DAYS.length. */
  stages() {
    const S = StudyEngine.SRS_DAYS.length;
    const n = new Array(S + 1).fill(0);
    for (const c of this.met()) n[clamp(this._p.srs.get(c)?.stage ?? 0, 0, S)]++;
    return n;
  }

  /** The last [n] days that had a review: [date, chars remembered, chars reviewed] (the Kotlin Triple). */
  recall(n) {
    const m = new Map();
    for (const l of this._p.reviews.values()) for (const d of l) {
      const k = d.slice(0, 10);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(d);
    }
    const keys = [...m.keys()].sort();
    return keys.slice(Math.max(keys.length - n, 0)).map(d => {
      const l = m.get(d);
      return [d, l.filter(x => !x.endsWith(' forgot')).length, l.length];
    });
  }

  /** Times each char was forgotten (Map). */
  forgotten() {
    const out = new Map();
    for (const [c, l] of this._p.reviews) {
      const k = l.filter(x => x.endsWith(' forgot')).length;
      if (k > 0 && this.repo.pos.has(c)) out.set(c, k);
    }
    return out;
  }

  /** The longest run of days with a review. */
  bestStreak(days = this.reviewDays()) {
    let best = 0, run = 0, last = null;
    for (const d of [...days.keys()].sort()) {
      run = last !== null && plusDays(last, 1) === d ? run + 1 : 1;
      best = Math.max(best, run); last = d;
    }
    return best;
  }

  /** Put new chars in 学习中, e.g. those of a school list; chars already learned stay where they are. */
  startLearning(chars) {
    const todo = chars.filter(c => this.repo.pos.has(c) && !this._canReview(c));
    for (const c of todo) this._setStatus(c, 'learning');
    if (todo.length > 0) { this._fx.save(); this._render(false); }
    return todo.length;
  }

  // ---------- what to show ----------
  /** UiState: a plain object with the fields of the Kotlin data class. */
  state() {
    const r = this.todayReview();
    const p = this._p;
    const done = new Set(r.chars);
    const c = this._cur;
    const list = this.viewList();
    const pos = list.indexOf(this.idx);
    const pending = this.recallPending();
    const st = this.recallState();
    const queue = r.queue;
    const fresh = r.fresh;
    const inLesson = this._lessonActive();
    let next;
    if (pending && st === Recall.HIDDEN) next = NextStep.ShowAnswer;
    else if (pending && st === Recall.SHOWN) next = NextStep.Answer;
    else if (pending) next = NextStep.AfterForgot;
    else if (inLesson) next = new Lesson(this._lessonStep());
    else if (this.view === View.NEW && this._isFresh(c)) next = NextStep.Studied;
    else if (this.view === View.NEW && fresh.length > 0 && !fresh.some(x => this._isFresh(x))) next = new NewAllDone(fresh.length);
    else next = NextStep.None;
    const history = [
      ...(p.history.get(c) ?? []).map(e => [before(e, ' '), new HistoryRow(e.slice(0, 10), afterLast(e, ' '))]),
      ...(p.reviews.get(c) ?? []).map(e => [e.slice(0, 10) + 'T99', new HistoryRow(e.slice(0, 10), e.endsWith(' forgot') ? 'forgot' : 'reviewed')]),
    ].sort((a, b) => cmp(a[0], b[0]));
    return {
      user: this.user,
      users: [...this.users.keys()],
      card: this.card,
      view: this.view,
      order: this.order,
      counts: new Map(View.entries.map(v => [v, this.viewList(v).length])),
      pos,
      size: list.length,
      status: this.statusOf(c),
      hidden: pending && st === Recall.HIDDEN,
      next,
      canReview: this._canReview(c) && !pending,
      reviewed: done.has(c),
      parts: r.parts.get(c) ?? [],
      history: history.map(x => x[1]),
      reviewDayCount: p.reviews.get(c)?.length ?? 0,
      queueDone: queue.filter(x => done.has(x)).length,
      queueSize: queue.length,
      retry: r.retry.length,
      freshDone: fresh.filter(x => this._canReview(x)).length,
      /** New chars whose study steps are done but not yet the quiz. */
      freshStudied: fresh.filter(x => r.studied.includes(x) && !this._canReview(x)).length,
      freshSize: fresh.length,
      streak: this.streak(),
      reviewedLearning: p.learning.filter(x => done.has(x)).length,
      reviewedKnown: [...p.known].filter(x => done.has(x)).length,
    };
  }
}

StudyEngine.DEFAULT_USERS = Object.freeze(['Helena', 'Miki']);
/** Was this learner added on the device? Only those can be removed. */
StudyEngine.isAdded = name => !StudyEngine.DEFAULT_USERS.includes(name);
StudyEngine.NAME_MAX = 12;
StudyEngine.GROUP_SIZE = 100;
StudyEngine.SRS_DAYS = Object.freeze([1, 2, 4, 7, 15, 30, 60, 120, 240]);
StudyEngine.DAILY_REVIEW = 50;
StudyEngine.EXTRA_REVIEW = 10;
StudyEngine.SEGMENT = 10;
/** A 学习中 char whose next interval reaches this many days becomes 学会了. */
StudyEngine.PROMOTE_DAYS = 15;
StudyEngine.NEW_PER_DAY = 5;
