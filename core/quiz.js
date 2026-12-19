// The practice games' questions, each with exactly one right answer.
import { Pinyin } from './pinyin.js';
import { PartsRepo, Tile } from './parts.js';
import { makeEnum, shuffled, randomOrNull, nextInt, distinct, compareBy, seededRandom } from './util.js';

export { seededRandom };

/** Hear it, pick the character. [word]: Word or null. */
class Listen { constructor(char, word, options) { this.char = char; this.word = word; this.options = options; } get type() { return 'Listen'; } }
/** See it, pick the reading. */
class Sound { constructor(char, answer, options) { this.char = char; this.answer = answer; this.options = options; } get type() { return 'Sound'; } }
/** Pick the character missing from a word. */
class Blank { constructor(char, word, options) { this.char = char; this.word = word; this.options = options; } get type() { return 'Blank'; } }
/** Find every copy among look-alikes. */
class Spot { constructor(char, cells) { this.char = char; this.cells = cells; } get type() { return 'Spot'; } }
/** Put the character together from its parts. [word]: Word or null. */
class Build { constructor(char, word, split, tiles) { this.char = char; this.word = word; this.split = split; this.tiles = tiles; } get type() { return 'Build'; } }
/** Write it from memory. [word]: Word or null. */
class Recall { constructor(char, word) { this.char = char; this.word = word; } get type() { return 'Recall'; } }

/**
 * One question of the practice games; each has exactly one right answer.
 * The Kotlin sealed interface: test with `q instanceof Question.Listen`, or switch on `q.type` ("Listen", ...).
 */
export const Question = Object.freeze({ Listen, Sound, Blank, Spot, Build, Recall });

export const Kind = Object.freeze(makeEnum({ LISTEN: {}, SOUND: {}, BLANK: {}, SPOT: {}, BUILD: {}, RECALL: {} }));

/** A word to write down: [write] are the positions to write by hand, the rest is printed. */
export class Dictated {
  constructor(word, write) { this.word = word; this.write = write; }
}

const SWAPS = [['zh-', 'z-'], ['ch-', 'c-'], ['sh-', 's-'], ['n-', 'l-'], ['b-', 'p-'], ['d-', 't-'], ['g-', 'k-'], ['j-', 'q-'], ['q-', 'x-'], ['in', 'ing'], ['en', 'eng'], ['an', 'ang'], ['ou', 'uo']];
const STARTERS = '天地人你我他一二三四五上下口耳目羊鸟兔日月火木禾竹六七八九十爸妈马土大小山水';

const count = (s, c) => { let n = 0; for (let i = 0; i < s.length; i++) if (s[i] === c) n++; return n; };

function swap(s, a, b) {
  if (a.endsWith('-')) {
    const x = a.slice(0, -1);
    return s.startsWith(x) && (x.length > 1 || s[1] !== 'h') ? b.slice(0, -1) + s.slice(x.length) : null;
  }
  if (s.endsWith(a) && !(a === 'in' && s.endsWith('ing'))) return s.slice(0, s.length - a.length) + b;
  return null;
}

const groupBy = (pairs) => { const m = new Map(); for (const [k, v] of pairs) { if (!m.has(k)) m.set(k, []); m.get(k).push(v); } return m; };

/**
 * Makes questions about characters. [known] are the learner's own (an array or Set), the best wrong answers
 * being ones they have met. [rnd]: a random source returning [0, 1), Math.random by default.
 */
export class QuizMaker {
  constructor(repo, parts, known, rnd = Math.random) {
    this._repo = repo;
    this._parts = parts;
    this._rnd = rnd;
    this._known = Array.from(known).filter(c => repo.pos.has(c));
    this._spare = STARTERS.split('').filter(c => repo.pos.has(c));
    this._knownSet = new Set(this._known);
    this._allWords = null;
    this._byReading = null;
    this._readingsByPlain = null;
  }

  _readings(c) { return this._repo.card(c)?.readings ?? []; }

  /** A common word that shows how [c] is used, in its main reading; null when there is none. */
  word(c) {
    const words = (this._repo.card(c)?.groups[0] ?? []).filter(w => w.text.length >= 2 && w.text.length <= 4 && count(w.text, c) === 1);
    // Rather a word that says it in full, not in the neutral tone, and whose other characters are known too.
    let full = words.filter(w => this._saysInFull(w, c));
    if (full.length === 0) full = words;
    const best = full.filter(w => w.text.split('').every(x => x === c || this._knownSet.has(x)));
    return randomOrNull(best.length ? best : full, this._rnd);
  }

  _saysInFull(w, c) {
    const p = w.pinyin.split(' ');
    return p.length === w.text.length && p[w.text.indexOf(c)] === this._repo.card(c).pinyin;
  }

  _wrong(c, n, ok) {
    const repo = this._repo;
    const rel = repo.related.get(c);
    const near = shuffled(((rel?.shape ?? '') + (rel?.sound ?? '')).split(''), this._rnd)
      .sort(compareBy(x => (this._knownSet.has(x) ? 0 : 1)));
    const out = new Set();
    const add = (from, upTo) => { for (const x of from) { if (out.size >= upTo) break; if (x !== c && repo.pos.has(x) && ok(x)) out.add(x); } };
    add(near, 2);
    add(shuffled(this._known, this._rnd), n);
    add(shuffled(this._spare, this._rnd), n);
    return out.size === n ? [...out] : null;
  }

  /** A question of [kind] about [c], or null when that kind does not fit it. */
  make(c, kind) {
    const card = this._repo.card(c);
    if (!card) return null;
    const rnd = this._rnd;
    switch (kind) {
      case Kind.LISTEN: {
        const w = this._wrong(c, 3, x => !this._readings(x).includes(card.pinyin));
        return w ? new Listen(c, this.word(c), shuffled([...w, c], rnd)) : null;
      }
      case Kind.BLANK: {
        const w = this.word(c);
        if (!w || !this._saysInFull(w, c)) return null;
        // The word's pinyin is shown, so a wrong answer must not share the reading.
        const all = this._words();
        const wr = this._wrong(c, 3, x => !this._readings(x).some(r => card.readings.includes(r)) && !all.has(w.text.split(c).join(x)));
        return wr ? new Blank(c, w, shuffled([...wr, c], rnd)) : null;
      }
      case Kind.SOUND: {
        const o = this._soundOptions(card);
        return o ? new Sound(c, card.pinyin, o) : null;
      }
      case Kind.SPOT: {
        const alike = (this._repo.related.get(c)?.shape ?? '').split('').filter(x => x !== c && this._repo.pos.has(x)).slice(0, 2);
        if (alike.length === 0) return null;
        const n = 3 + nextInt(rnd, 3);
        const cells = [];
        for (let i = 0; i < n; i++) cells.push(c);
        for (let i = 0; i < 12 - n; i++) cells.push(alike[i % alike.length]);
        return new Spot(c, shuffled(cells, rnd));
      }
      case Kind.BUILD: return this._parts.canBuild(c) ? this._buildQuestion(c) : null;
      case Kind.RECALL: return card.strokeCodes.length === 0 ? null : new Recall(c, this.word(c));
      default: throw new Error(`unknown kind ${kind}`);
    }
  }

  _soundOptions(card) {
    const rnd = this._rnd;
    const plain = Pinyin.toneless(card.pinyin);
    const swapped = new Set();
    for (const [a, b] of SWAPS) for (const s of [swap(plain, a, b), swap(plain, b, a)]) if (s !== null) swapped.add(s);
    const all = this._plainReadings();
    const tones = shuffled(all.get(plain) ?? [], rnd);
    const near = shuffled([...swapped].flatMap(s => all.get(s) ?? []), rnd);
    const out = new Set();
    const add = (from, upTo) => { for (const x of from) { if (out.size >= upTo) break; if (!card.readings.includes(x)) out.add(x); } };
    add(tones, 1);
    add(near, 2);
    add(shuffled(this._known, rnd).map(c => this._repo.card(c).pinyin), 3);
    add(shuffled(this._spare, rnd).map(c => this._repo.card(c).pinyin), 3);
    out.add(card.pinyin);
    return out.size === 4 ? shuffled([...out], rnd) : null;
  }

  _buildQuestion(c) {
    const parts = this._parts;
    const split = parts.splits.get(c);
    const tiles = split.parts.map(p => new Tile(p.name, c, p.strokes));
    // With 女 and 亻 both on the table, 也 would make 她 as well as 他: leave out what completes a character that sounds the same.
    const own = new Set(split.parts.map(p => p.name));
    const byReading = this._readingChars();
    const rival = new Set();
    for (const r of this._readings(c)) for (const x of byReading.get(r) ?? []) {
      if (x === c) continue;
      const rest = parts.splits.get(x)?.parts.map(p => p.name).filter(n => !own.has(n));
      if (rest && rest.length === 1) rival.add(rest[0]);
    }
    const add = name => {
      if (tiles.length >= 6 || tiles.some(t => PartsRepo.sameLook(t.part, name))) return;
      if (rival.has(name)) return;
      const t = parts.tile(name);
      if (t && t.strokes.length > 1) tiles.push(t);
    };
    for (const p of split.parts) for (const ch of (PartsRepo.CONFUSED.get(p.name) ?? '').split('')) add(ch);
    for (const x of shuffled(this._known, this._rnd)) if (parts.canBuild(x)) for (const p of parts.splits.get(x).parts) if (p.name.length === 1) add(p.name);
    for (const r of shuffled(parts.named, this._rnd)) add(r.part);
    return tiles.length === 6 ? new Build(c, this.word(c), split, shuffled(tiles, this._rnd)) : null;
  }

  /** [chars] as questions of [kinds], taking turns; a character no kind fits is left out. */
  run(chars, kinds) {
    let turn = nextInt(this._rnd, kinds.length);
    const out = [];
    for (const c of chars) {
      for (let k = 0; k < kinds.length; k++) {
        const q = this.make(c, kinds[(turn + k) % kinds.length]);
        if (q) { out.push(q); break; }
      }
      turn++;
    }
    return out;
  }

  /** Characters for a round: those with a higher [need] come more often. */
  pick(from, n, need = () => 1.0) {
    return distinct(Array.from(from).filter(c => this._repo.pos.has(c)))
      .map(c => [c, Math.pow(this._rnd(), 1 / Math.max(need(c), 0.01))])
      .sort((a, b) => b[1] - a[1])
      .slice(0, n).map(p => p[0]);
  }

  /** Characters with readings that cannot be mistaken for each other, for 连连看. */
  pairs(from, n) {
    const used = new Set();
    return from.filter(c => {
      const r = this._readings(c);
      const ok = !r.some(x => used.has(x));
      if (ok) for (const x of r) used.add(x);
      return ok;
    }).slice(0, n);
  }

  /** A word for each of [chars]; characters the learner does not know are printed, not asked. */
  dictation(chars) {
    const ask = new Set([...this._knownSet, ...chars]);
    const seen = new Set();
    const out = [];
    for (const c of chars) {
      const w = this.word(c);
      if (!w) continue;
      const d = new Dictated(w, w.text.split('').map((x, i) => (ask.has(x) ? i : -1)).filter(i => i >= 0));
      if (seen.has(w.text)) continue;
      seen.add(w.text);
      out.push(d);
    }
    return out;
  }

  _words() { return this._allWords ??= new Set(this._repo.cards.flatMap(c => c.words.map(w => w.text))); }
  _readingChars() { return this._byReading ??= groupBy(this._repo.cards.flatMap(c => c.readings.map(r => [r, c.char]))); }
  _plainReadings() { return this._readingsByPlain ??= groupBy(distinct(this._repo.cards.flatMap(c => c.readings)).map(r => [Pinyin.toneless(r), r])); }
}
