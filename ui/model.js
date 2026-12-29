// The app around the learning engine: navigation, saving, sound, the games. Ported from CardsModel.kt,
// Practice.kt, Settings.kt and the two stores of the Android app. Everything the screens show is read from
// here; after any change, refresh() schedules one redraw.
import { CardRepo } from "../core/cards.js";
import { Pinyin } from "../core/pinyin.js";
import { ProgressJson } from "../core/progress.js";
import { StudyEngine, View } from "../core/studyEngine.js";
import { PartsRepo } from "../core/parts.js";
import { QuizMaker, Kind } from "../core/quiz.js";
import { Story } from "../core/stories.js";
import { PlayLog, sealGoals } from "../core/playLog.js";
import { StrokeRepo, C } from "./glyph.js";
import { Audio, delay } from "./audio.js";
import { Lang } from "./lang.js";

export const Tab = Object.freeze({ TODAY: "today", PLAY: "play", READ: "read", LIBRARY: "library", ME: "me" });

export const Game = Object.freeze(Object.fromEntries([
  // Without RECALL, writing a character from memory, which the Android app has here: too hard for the children.
  ["MIX", "mix", "今日闯关", "Daily challenge", ["LISTEN", "BLANK", "BUILD", "SOUND", "SPOT"], 10],
  ["LISTEN", "listen", "听音选字", "Hear and pick", ["LISTEN"], 10],
  ["BLANK", "blank", "选字填词", "Fill the word", ["BLANK"], 10],
  ["BUILD", "build", "拼字", "Build it", ["BUILD"], 8],
  ["SPOT", "spot", "火眼金睛", "Sharp eyes", ["SPOT"], 6],
  ["MATCH", "match", "连连看", "Match up", [], 0],
  ["DICTATION", "dictation", "听写本", "Dictation", [], 0],
  ["DUEL", "duel", "拔河", "Tug of war", [], 0],
].map(([name, id, zh, en, kinds, rounds]) => [name, Object.freeze({ name, id, zh, en, kinds: kinds.map(k => Kind[k]), rounds })])));

// ---------- storage ----------
// localStorage: progress.json and play.json as text, the settings, and dated copies of progress.json.
const KEY = { progress: "hz.progress", play: "hz.play", settings: "hz.settings", backups: "hz.backups" };
const MAX_BACKUPS = 40;
const pad2 = n => String(n).padStart(2, "0");
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const stamp = (d = new Date()) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;

/** progress.json, with a copy kept before the first save of each day and before an import or restore. */
class ProgressStore {
  load() {
    const text = localStorage.getItem(KEY.progress);
    if (!text) return new Map();
    try { return ProgressJson.parse(text); } catch (e) {
      console.error("progress is damaged", e);
      // Never overwrite it: keep it as a backup, and take the newest good one.
      this.keep(`damaged-${stamp()}`, text);
      // Not the one of a removed learner: it holds nobody else.
      for (const b of this.backups().filter(n => !n.startsWith("deleted-"))) { try { return ProgressJson.parse(this.read(b)); } catch { } }
      return new Map();
    }
  }
  save(text) {
    this.backup(`${localDate()}`);
    this.put(KEY.progress, text);
  }
  /** Store [text]; when the storage is full, the oldest backups make room: the progress itself comes first. */
  put(key, text) {
    for (;;) {
      try { localStorage.setItem(key, text); return; } catch (e) {
        const list = this.backups(), old = list.pop();
        if (old === undefined) throw e;
        localStorage.removeItem("hz.backup." + old);
        localStorage.setItem(KEY.backups, JSON.stringify(list));
      }
    }
  }
  backupNow() { this.backup(`manual-${stamp()}`); }
  /** Names, newest first. */
  backups() { return JSON.parse(localStorage.getItem(KEY.backups) || "[]"); }
  read(name) { return localStorage.getItem("hz.backup." + name) || ""; }
  backup(name) {
    const cur = localStorage.getItem(KEY.progress);
    if (!cur || this.backups().includes(name)) return;
    this.keep(name, cur);
  }
  keep(name, text) {
    try {
      this.put("hz.backup." + name, text);
      const list = [name, ...this.backups().filter(n => n !== name)];
      for (const old of list.splice(MAX_BACKUPS)) localStorage.removeItem("hz.backup." + old);
      localStorage.setItem(KEY.backups, JSON.stringify(list));
    } catch (e) { console.warn("backup not kept", e); }
  }
}

/** Device settings and where the learner left off. */
class Settings {
  constructor() {
    try { this.v = JSON.parse(localStorage.getItem(KEY.settings) || "{}"); } catch { this.v = {}; }
  }
  get(k, d) { return k in this.v ? this.v[k] : d; }
  set(k, x) { this.v[k] = x; localStorage.setItem(KEY.settings, JSON.stringify(this.v)); }
}

/** The engine's preferences, kept in the settings. */
function enginePrefs(s) {
  return {
    get user() { return s.get("user", null); }, set user(v) { s.set("user", v); },
    get index() { return s.get("index", 0); }, set index(v) { s.set("index", v); },
    get view() { return s.get("view", null); }, set view(v) { s.set("view", v); },
    get order() { return s.get("order", null); }, set order(v) { s.set("order", v); },
    get autoSpeak() { return s.get("autoSpeak", true); },
    lastPos(view) { return s.get("pos." + view.id, 0); },
    setLastPos(view, pos) { s.set("pos." + view.id, pos); },
  };
}

// ---------- game states (Practice.kt) ----------
const shuffled = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/** Which kind a question is. */
export function kindOf(q) { return q.kind ?? Kind[q.type?.toUpperCase?.()] ?? null; }

/** A round of questions. A missed one comes back at the end until it is right; only first answers count. */
export class RoundState {
  constructor(questions) {
    this.total = questions.length; this.queue = [...questions];
    this.serial = 0; this.verdict = null; this.run = 0; this.missed = []; this.saved = false;
  }
  get current() { return this.queue[0] ?? null; }
  get done() { return this.total - new Set(this.queue.map(q => q.char)).size; }
  get stars() { return PlayLog.rate(this.missed.length, this.total); }
  get first() { return !this.missed.includes(this.current?.char); }
  answer(ok) {
    if (this.verdict !== null) return;
    this.verdict = ok;
    if (ok) this.run++; else { this.run = 0; const c = this.current?.char; if (c && !this.missed.includes(c)) this.missed.push(c); }
  }
  next() {
    const q = this.queue.shift(); if (!q) return;
    if (this.verdict === false) this.queue.push(q);
    this.verdict = null; this.serial++;
  }
}

export class MatchState {
  constructor(chars) {
    this.chars = chars;
    /** Twelve tiles: a character or (second = true) its reading. */
    this.tiles = shuffled(chars.flatMap(c => [[c, false], [c, true]]));
    this.gone = []; this.chosen = -1; this.wrong = null; this.mistakes = 0; this.seconds = 0; this.saved = false;
  }
  get finished() { return this.gone.length === this.chars.length; }
}

export class DictationState {
  constructor(items) { this.items = items; this.item = 0; this.place = 0; this.hint = false; this.written = new Map(); this.saved = false; }
  get finished() { return this.item >= this.items.length; }
  /** key of (word, position) */
  static key(w, i) { return w + ":" + i; }
  put(hand) { this.written.set(DictationState.key(this.item, this.items[this.item].write[this.place]), hand); }
  next() { if (this.place + 1 < this.items[this.item].write.length) this.place++; else { this.place = 0; this.item++; this.hint = false; } }
}

export class DuelSide {
  constructor(name, chars, quiz) { this.name = name; this.chars = chars; this.quiz = quiz; this.bag = []; this.chosen = null; this.right = 0; this.question = this.draw(); }
  draw() {
    for (let guard = 0; guard < 500; guard++) {
      if (!this.bag.length) this.bag = shuffled(this.chars);
      const c = this.bag.shift();
      // Both play at once, so nothing is read aloud.
      const q = this.quiz.make(c, Math.random() < 0.5 ? Kind.SOUND : Kind.BLANK) ?? this.quiz.make(c, Kind.SOUND);
      if (q) return q;
    }
    return null;
  }
  next() { this.chosen = null; this.question = this.draw(); }
}

export class DuelState {
  constructor(sides) { this.sides = sides; this.rope = 0; this.started = false; }
  get winner() { return this.rope <= -DuelState.WIN ? this.sides[0] : this.rope >= DuelState.WIN ? this.sides[1] : null; }
  reset() { this.rope = 0; this.sides.forEach(s => { s.right = 0; s.next(); }); }
}
DuelState.WIN = 5;

// ---------- the model ----------
export class Model {
  constructor(render) {
    this.render = render;
    this.settings = new Settings();
    Lang.english = this.settings.get("english", false);
    this.store = new ProgressStore();
    this.audio = new Audio();
    this.strokes = new StrokeRepo(() => this.refresh());
    this.engine = null; this.parts = null; this.stories = []; this.logs = new Map();
    this.ui = null; this.strokePlay = null; this.speaking = {}; this.message = null; this.celebration = null;
    this.tab = Tab.TODAY; this.filter = View.ALL; this.query = ""; this.byPart = false;
    this.stack = []; this.undo = null; this.source = { type: "met" };
    this.playVersion = 0; this.backupVersion = 0;
    this.scrolls = {};   // tab or grid -> scrollTop, kept while a screen is open on top
    this.playing = null; this.saving = 0; this.moving = 0; this.unsaved = false; this.shownChar = null;
    this.frame = 0;
  }

  // settings, as properties the screens read
  get motion() { return this.settings.get("motion", true); }
  get speed() { return this.settings.get("speed", 0.7); }
  get spell() { return this.settings.get("spell", true); }
  get autoSpeak() { return this.settings.get("autoSpeak", true); }
  get effects() { return this.settings.get("effects", true); }
  get checked() { return this.settings.get("checked", false); }
  get exportRemind() { return this.settings.get("exportRemind", true); }
  changeLanguage(v) { Lang.english = v; this.settings.set("english", v); document.documentElement.lang = v ? "en" : "zh-CN"; this.refresh(); }
  changeEffects(v) { this.settings.set("effects", v); this.refresh(); }
  changeExportRemind(v) { this.settings.set("exportRemind", v); this.refresh(); }
  changeChecked(v) { this.settings.set("checked", v); this.refresh(); }
  changeSpeed(v) { this.settings.set("speed", v); this.refresh(); }
  changeMotion(v) { this.settings.set("motion", v); document.documentElement.classList.toggle("reduce", !v); this.refresh(); }
  changeSpell(v) { this.settings.set("spell", v); this.refresh(); }
  changeAutoSpeak(v) { this.settings.set("autoSpeak", v); this.refresh(); }

  async init() {
    const text = n => fetch("data/" + n).then(r => { if (!r.ok) throw new Error(n + ": " + r.status); return r.text(); });
    const [cards, related, partsJson, radicals, memory, stories] = await Promise.all(
      ["cards.json", "related.json", "parts.json", "radicals.txt", "memory.txt", "stories.txt"].map(text));
    const repo = CardRepo.parse(cards, related);
    repo.setMeanings(await text("meanings.txt").catch(() => ""));   // the cards work without them
    this.parts = PartsRepo.parse(partsJson, radicals, memory, repo);
    this.stories = Story.parse(stories, repo);
    try { this.logs = PlayLog.parse(localStorage.getItem(KEY.play) || '{"users":{}}'); } catch { this.logs = new Map(); }
    this.engine = new StudyEngine(repo, enginePrefs(this.settings), this);
    this.engine.load(this.store.load().size ? this.store.load() : await this.seed());
    this.engine.leaveSession();
    document.documentElement.classList.toggle("reduce", !this.motion);
    this.changed();
    setInterval(() => this.engine?.checkDay(), 60_000);
    // Save when the app goes to the background: Safari may end it there.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") { this.stopPlaying(); this.flush(); } else this.engine?.checkDay();
    });
    addEventListener("pagehide", () => this.flush());
  }

  /**
   * The first time on a device, the progress published with the app (progress.json next to index.html);
   * from then on only what is kept on the device. Nothing published, or no network: start empty.
   */
  async seed() {
    try {
      const r = await fetch("progress.json", { cache: "no-store" });
      if (!r.ok) return new Map();
      const text = await r.text();
      const users = ProgressJson.parse(text);
      localStorage.setItem(KEY.progress, text);
      return users;
    } catch { return new Map(); }
  }

  /** Draw again, once, on the next frame. */
  refresh() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  get repo() { return this.engine?.repo ?? null; }
  /** Run something on the engine, once the cards are loaded. */
  act(f) { if (this.engine) { const r = f(this.engine); this.refresh(); return r; } }

  // ---------- navigation ----------
  get top() { return this.stack[this.stack.length - 1] ?? null; }
  open(route) {
    this.stopPlaying();
    this.stack.push(route);
    if (route.type === "review") this.act(e => e.enterReview());
    if (route.type === "learn") this.act(e => e.enterLesson());
    this.refresh();
  }
  back() {
    const top = this.stack.pop();
    if (!top) return;
    this.stopPlaying();
    if (top.type === "review" || top.type === "learn") {
      clearTimeout(this.moving); this.celebration = null; this.undo = null;
      this.act(e => e.leaveSession());
    }
    this.refresh();
  }
  setTab(tab) { this.tab = tab; this.refresh(); }
  openCards(list, page) { this.open({ type: "detail", list, page }); }
  openFamily(part) { if (this.parts.family(part).length) this.open({ type: "family", part }); }
  openChar(char) { const i = this.repo?.pos.get(char); if (i !== undefined) this.openCards([i], 0); }

  // ---------- practice ----------
  get play() {
    const u = this.ui?.user ?? "";
    if (!this.logs.has(u)) this.logs.set(u, new PlayLog());
    return this.logs.get(u);
  }
  met() { return this.engine?.met() ?? []; }
  memory(c) { return this.engine?.memory(c) ?? null; }
  quiz(known = this.met()) { return new QuizMaker(this.repo, this.parts, known); }
  notePlay(change) {
    change(this.play);
    this.playVersion++;
    try { localStorage.setItem(KEY.play, PlayLog.write(this.logs)); } catch (e) { console.warn(e); }
    this.refresh();
  }
  /** Forgotten in a review or missed in a game, the worst first. */
  hard() {
    const forgot = this.engine?.forgotten() ?? new Map();
    const missed = this.play.missed();
    const worst = [...forgot.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([c]) => c);
    return [...new Set([...missed, ...worst])];
  }
  sourceChars(s = this.source) {
    if (s.type === "met") return this.met();
    if (s.type === "hard") return this.hard();
    const l = this.play.lists.find(x => x.name === s.name);
    return l ? [...l.chars].filter(c => this.repo.pos.has(c)) : [];
  }
  /** Characters for a game, the shaky ones more often. */
  pick(n, from = this.sourceChars()) {
    const forgot = this.engine?.forgotten() ?? new Map();
    return this.quiz().pick(from, n, c => {
      const m = this.play.misses.get(c);
      const shaky = m ? Math.min(3, Math.max(0, m.wrong - m.rightSince)) : 0;
      return 1 + 4 * shaky + (forgot.get(c) ?? 0) + 2 * (1 - (this.memory(c)?.ink ?? 1));
    });
  }
  /** Start a game; false when there is nothing to ask yet. */
  startGame(g) {
    const q = this.quiz();
    if (g === Game.DUEL) {
      const e = this.engine; if (!e) return false;
      const sides = this.players().map(u => { const met = e.metOf(u); return new DuelSide(u, met, new QuizMaker(this.repo, this.parts, met)); });
      if (sides.length < 2 || sides.some(s => s.chars.length < 4)) { this.toast("两个人都要先学会几个字", "Both players need a few characters first"); return false; }
      this.open({ type: "duel", state: new DuelState(sides) });
    } else if (g === Game.MATCH) {
      const six = q.pairs(this.pick(60), 6);
      if (six.length < 3) { this.tooFew(); return false; }
      this.open({ type: "match", state: new MatchState(six) });
    } else if (g === Game.DICTATION) {
      const items = q.dictation(this.pick(6));
      if (!items.length) { this.tooFew(); return false; }
      this.open({ type: "dictation", state: new DictationState(items) });
    } else {
      // Not every character fits every game: ask for more and keep the first ten.
      const questions = q.run(this.pick(g === Game.MIX ? g.rounds : 80), g.kinds).filter(x => g === Game.MIX || g.kinds.includes(kindOf(x))).slice(0, g.rounds);
      if (questions.length < Math.min(3, g.rounds)) { this.tooFew(); return false; }
      this.open({ type: "round", game: g, state: new RoundState(questions) });
    }
    return true;
  }
  /** Who plays 拔河: whoever is learning now, and the first of the others who knows enough characters. */
  players() {
    const all = this.ui.users, me = this.ui.user;
    if (all.length <= 2) return all;
    const others = all.filter(u => u !== me);
    const other = others.find(u => this.engine.metOf(u).length >= 4) ?? others[0];
    return all.filter(u => u === me || u === other);
  }
  tooFew() { this.toast("这里的字太少了，先学几个新字", "Not enough characters yet: learn a few first"); }
  /** The note for the run-th right answer in a row, or the thud of a wrong one. */
  ring(ok, run = 0) { if (this.effects) this.audio.effect(ok ? run : -1); }
  seals() {
    const e = this.engine; const d = e.reviewDays();
    let reviews = 0; for (const n of d.values()) reviews += n;
    return sealGoals(this.met().length, e.bestStreak(d), reviews, this.play, new Set(this.stories.filter(s => s.poem).map(s => s.id)));
  }

  // ---------- answering ----------
  answer(ok) {
    const e = this.engine; if (!e) return;
    this.undo = { progress: e.snapshot(), char: e.card.char };
    e.answer(ok);
    this.refresh();
  }
  undoAnswer() {
    const e = this.engine, u = this.undo; if (!e || !u) return;
    this.undo = null; clearTimeout(this.moving); this.celebration = null;
    e.load(ProgressJson.parse(u.progress));
    e.askAgain(u.char);
    this.save();
    this.toast("已撤销，再答一次", "Answer taken back");
  }
  get canUndo() { return !!this.undo; }
  continueCelebration() {
    const c = this.celebration; this.celebration = null;
    if (c?.part !== undefined) this.engine?.continueReview(); else this.back();
    this.refresh();
  }
  moreCelebration() {
    const c = this.celebration; this.celebration = null; this.undo = null;
    if (isNewDone(c)) this.engine?.moreNew(); else this.engine?.moreReview();
    this.refresh();
  }
  calendar() { const e = this.engine; const d = e.reviewDays(); return [d, e.streak(d)]; }
  today() { return this.engine.today(); }
  grid(v) { return this.engine?.grid(v) ?? []; }
  recentlyForgotten() { return this.engine?.recentlyForgotten() ?? []; }

  // ---------- engine effects ----------
  changed() {
    const e = this.engine; if (!e) return;
    if (e.card.char !== this.shownChar) { this.shownChar = e.card.char; this.stopPlaying(); }
    this.ui = e.state();
    this.refresh();
  }
  toast(zh, en) { this.message = { zh, en, id: performance.now() }; this.refresh(); }
  cheer(char, isNew, reviewedToday) {
    // In a session the stamp on the card says it.
    if (this.top?.type === "detail") this.toast(`“${char}”今天复习好了`, `“${char}” reviewed, ${reviewedToday} today`);
  }
  celebrate(c) { this.celebration = c; this.refresh(); }
  later(action) { clearTimeout(this.moving); this.moving = setTimeout(() => { action(); this.refresh(); }, 60); }
  messageShown(m) { if (this.message === m) { this.message = null; this.refresh(); } }

  // ---------- saving ----------
  save() {
    this.unsaved = true;
    clearTimeout(this.saving);
    this.saving = setTimeout(() => this.saveNow(), 300);
  }
  flush() { if (this.unsaved) { clearTimeout(this.saving); this.saveNow(); } }
  saveNow() {
    const e = this.engine; if (!e) return;
    const text = e.snapshot();
    this.unsaved = false; clearTimeout(this.saving);
    try { this.store.save(text); } catch (x) {
      this.unsaved = true;
      this.toast("学习状态保存失败：" + x.message, "Could not save progress");
    }
  }

  // ---------- learners ----------
  /** Add a learner and switch to them; the reason why not ("empty", "long", "taken"), or null. */
  addLearner(text) {
    const e = this.engine; if (!e) return "empty";
    const { name, error } = e.addUser(text);
    if (error) return error;
    this.logs.delete(name);   // nothing left over from someone of that name before
    e.switchUser(name); e.leaveSession();
    this.source = { type: "met" };
    this.save(); this.flush();
    this.toast(`加了 ${name}，从头开始学`, `${name} is added and starts from the beginning`);
    return null;
  }
  /**
   * Remove an added learner. Their progress is kept as a backup of its own, so bringing it back
   * leaves everyone else as they are.
   */
  removeLearner(name) {
    const e = this.engine; if (!e) return;
    const p = e.removeUser(name);
    if (!p) return;
    this.store.keep(`deleted-${stamp()}-${name}`, ProgressJson.write(new Map([[name, p]]), new Date().toISOString().slice(0, 19)));
    this.undo = null; this.source = { type: "met" };
    this.logs.delete(name);
    this.notePlay(() => { });
    this.save(); this.flush();
    this.backupVersion++;
    e.leaveSession();
    this.toast(`删除了 ${name}`, `${name} is removed`);
  }

  // ---------- progress file ----------
  /** Take over the learners of a progress file. Learners it does not have keep their progress. */
  replaceProgress(text, done) {
    let users;
    try { users = ProgressJson.parse(text); } catch { this.toast("这不是学习进度文件，没有改动", "Not a progress file; nothing was changed"); return; }
    try {
      this.flush();
      this.store.backupNow();
      clearTimeout(this.moving);
      for (const [name, p] of this.engine.users) if (!users.has(name)) users.set(name, p);
      this.engine.load(users);
      this.engine.leaveSession();
      this.undo = null;
      this.saveNow();
      this.backupVersion++;
      this.message = { ...done, id: performance.now() };
      this.changed();
    } catch (x) { this.toast("导入失败：" + x.message, "Import failed"); }
  }
  /** Take over a progress.json, e.g. the web or Android version's. */
  async import(file) {
    let text;
    try { text = await file.text(); } catch { this.toast("读不了这个文件", "Could not read the file"); return; }
    this.replaceProgress(text, { zh: "已导入学习进度", en: "Progress imported" });
  }
  /** Share or download the progress, a file for each day. Call it from a tap: Safari shares only then. */
  async export() {
    const text = this.engine.snapshot(), name = `progress-${this.today()}.json`;
    const file = new File([text], name, { type: "application/json" });
    const done = () => { this.settings.set("exportDay", this.today()); this.toast("已导出学习进度", "Progress exported"); };
    try {
      if (navigator.canShare?.({ files: [file] })) { this.sharing = true; await navigator.share({ files: [file] }); done(); return; }
    } catch (e) { if (e.name === "AbortError") return; }   // the share sheet was closed: not exported
    finally { this.sharing = false; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    done();
  }
  /** The day of the last export, '' when there was none. */
  get exportDay() { return this.settings.get("exportDay", ""); }
  get exportAsked() { return this.settings.get("exportAsked", ""); }
  set exportAsked(day) { this.settings.set("exportAsked", day); }
  /** Is there something learned on a later day than the last export, and may the app say so? */
  exportDue() {
    if (!this.exportRemind || !this.engine) return false;
    return this.engine.lastStudied() > this.exportDay;
  }
  backups() { return this.store.backups(); }
  restore(name) {
    const who = /^deleted-\d{8}_\d{6}-(.+)$/.exec(name)?.[1];
    this.replaceProgress(this.store.read(name), who ? { zh: `${who} 回来了`, en: `${who} is back` } : { zh: "已恢复 " + name, en: "Backup restored" });
  }

  // ---------- sound ----------
  stopPlaying() {
    this.playing?.abort(); this.playing = null;
    this.audio.stop();
    this.speaking = {}; this.strokePlay = null;
    this.refresh();
  }
  /** Start reading something; whatever was playing stops. block gets the abort signal. */
  start(block) {
    this.stopPlaying();
    const ctl = new AbortController();
    this.playing = ctl;
    Promise.resolve(block(ctl.signal)).catch(e => console.warn(e)).finally(() => {
      if (this.playing === ctl) { this.playing = null; this.speaking = {}; this.refresh(); }
    });
  }
  setSpeaking(s) { this.speaking = s; this.refresh(); }
  async say(text, signal) {
    const rec = this.audio.wordRecording(text);
    if (rec && await this.audio.play(rec, this.speed, signal)) return;
    if (!signal?.aborted) await this.audio.speak(text, this.speed, signal);
  }
  async saySyllable(char, pinyin, signal) {
    if (!await this.audio.play(Pinyin.syllableAudio(pinyin), 1, signal) && !signal?.aborted) await this.audio.speak(char, this.speed, signal);
  }
  /** The character in every reading, the main one first, each spelled out when 拼读 is on. */
  speakChar() { if (this.ui) this.speakReadings(this.ui.card.readings.map((_, i) => i)); }
  speakReadings(which) {
    const card = this.ui?.card; if (!card) return;
    this.start(async signal => {
      for (const r of which) {
        const py = card.readings[r];
        const parts = this.spell ? (Pinyin.split(py) ?? []) : [];
        for (let k = 0; k < parts.length && !signal.aborted; k++) { this.setSpeaking({ reading: r, spellPart: k }); await this.audio.play(parts[k].audio, 1, signal); }
        if (signal.aborted) return;
        this.setSpeaking({ reading: r, spellPart: parts.length });
        await this.saySyllable(card.char, py, signal);
      }
    });
  }
  readWords() {
    const words = this.ui?.card?.words; if (!words) return;
    this.start(async signal => { for (let k = 0; k < words.length && !signal.aborted; k++) { this.setSpeaking({ word: k }); await this.say(words[k].text, signal); } });
  }
  speakWord(index) {
    const w = this.ui?.card?.words?.[index]; if (!w) return;
    this.start(async signal => { this.setSpeaking({ word: index }); await this.say(w.text, signal); });
  }
  speakRelated(kind) {
    const rel = this.repo?.related.get(this.ui?.card?.char); if (!rel) return;
    const [name, chars] = [["近义字", rel.synonyms], ["反义字", rel.antonyms], ["形近字", rel.shape]][kind];
    this.start(async signal => {
      await this.say(name, signal);
      for (let k = 0; k < chars.length && !signal.aborted; k++) {
        this.setSpeaking({ relatedKind: kind, related: k });
        const c = this.repo.card(chars[k]);
        if (c) await this.saySyllable(c.char, c.pinyin, signal);
      }
    });
  }
  /** Say a character the way a teacher does in dictation: 明，明天的明. */
  sayInWord(char, word) {
    const card = this.repo?.card(char); if (!card) return;
    this.start(async signal => { await this.saySyllable(char, card.pinyin, signal); if (word && !signal.aborted) { await delay(180, signal); await this.say(word.text, signal); } });
  }
  sayWord(text) { this.start(signal => this.say(text, signal)); }
  sayReading(char, pinyin) { this.start(signal => this.saySyllable(char, pinyin, signal)); }
  /** Read a story from sentence `from` on, or only that one. */
  readStory(s, from, only) {
    this.start(async signal => {
      for (let k = from; k < (only ? from + 1 : s.sentences.length) && !signal.aborted; k++) {
        this.setSpeaking({ sentence: k });
        if (!await this.audio.play(`audio/stories/${s.id}-${k}.m4a`, Math.min(this.speed + 0.3, 1.2), signal) && !signal.aborted) await this.audio.speak(s.sentences[k].text, this.speed, signal);
        if (!only) await delay(350, signal);
      }
    });
  }
  /** A sound part that has no card of its own. */
  speakPhonetic(p) { this.start(signal => this.saySyllable(p.char, p.pinyin, signal)); }
  playStrokes() { if (this.ui?.card) this.drawStrokes(this.ui.card.char); }
  /** Draw the strokes one by one, saying each one's name while it is drawn. */
  async drawStrokes(char) {
    const card = this.repo?.card(char); if (!card) return;
    const data = await this.strokes.load(card.char);
    if (!data.length) { this.toast("这个字暂时没有笔顺", "No stroke order for this character yet"); return; }
    const names = card.strokeNames.length === data.length ? card.strokeNames : [];
    const id = performance.now();
    this.start(async signal => {
      for (let i = 0; i < data.length && !signal.aborted; i++) {
        this.strokePlay = { char: card.char, current: i, count: data.length, names, id, finished: false };
        this.refresh();
        await Promise.all([delay(data[i].millis + 250, signal), names[i] ? this.sayStroke(names[i], signal) : null]);
      }
      if (!signal.aborted) { this.strokePlay = { char: card.char, current: data.length, count: data.length, names, id, finished: true }; this.refresh(); }
    });
  }
  /** A stroke just written by hand. */
  sayStrokeName(name) { this.start(signal => this.sayStroke(name, signal)); }
  async sayStroke(name, signal) {
    // One-syllable names have their own recordings in the textbook tone.
    const file = { 点: "dian", 横: "heng", 竖: "shu", 撇: "pie", 捺: "na", 提: "ti" }[name];
    if (!file || !await this.audio.play(`audio/strokes/${file}.wav`, 1, signal)) { if (!signal?.aborted) await this.say(name, signal); }
  }
}

/** Which celebration: a part of the review, the whole review, or the new characters. */
export const isSegment = c => c?.type === "Segment";
export const isNewDone = c => c?.type === "NewDone";
