// Learners added on the device: whatever is done with them, the first two keep their progress to the byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CardRepo } from '../core/cards.js';
import { ProgressJson } from '../core/progress.js';
import { StudyEngine, View } from '../core/studyEngine.js';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
const REPO = CardRepo.parse(readFileSync(DATA + 'cards.json', 'utf8'), readFileSync(DATA + 'related.json', 'utf8'));
const [A, B] = StudyEngine.DEFAULT_USERS;

function engine(clock) {
  const pos = new Map();
  const prefs = { user: null, index: 0, view: null, order: null, autoSpeak: false, lastPos: v => pos.get(v) ?? 0, setLastPos: (v, p) => { pos.set(v, p); } };
  const none = () => { };
  const fx = { toast: none, cheer: none, celebrate: none, speakChar: none, playStrokes: none, readWords: none, speakWord: none, speakRelated: none, save: none, changed: none, later: f => f() };
  return new StudyEngine(REPO, prefs, fx, clock);
}
/** Learn the day's new characters: study each, then pass the quiz. */
function learn(e) {
  e.enterLesson();
  for (let i = 0; i < 200 && e.state().next.type === 'Lesson'; i++) e.advance();
  for (let i = 0; i < 50 && e.state().freshDone < e.state().freshSize; i++) { e.reveal(); e.answer(i % 4 !== 1); if (e.state().next.type === 'AfterForgot') e.advance(); }
  e.leaveSession();
}
const of = (e, name) => JSON.stringify(JSON.parse(e.snapshot()).users[name]);

/** Two learners in the middle of things: different characters, a review begun, a day of history behind them. */
function started() {
  const now = { t: new Date(2026, 11, 20, 10, 0, 0) };
  const e = engine(() => now.t);
  e.load(new Map());
  learn(e); e.moreNew(); learn(e);
  e.switchUser(B); learn(e);
  now.t = new Date(2026, 11, 22, 10, 0, 0);
  e.switchUser(A); e.checkDay();
  e.enterReview(); e.reveal(); e.answer(true); e.reveal(); e.answer(false); e.leaveSession();
  e.switchUser(B); e.switchUser(A);
  return { e, now };
}

test('adding, learning as, switching away from and removing a learner leaves the others untouched', () => {
  const { e } = started();
  const a = of(e, A), b = of(e, B);
  assert.ok(JSON.parse(a).known.length + JSON.parse(a).learning.length >= 5 && JSON.parse(b).learning.length + JSON.parse(b).known.length >= 3);

  assert.deepEqual(e.addUser('  小明 '), { name: '小明' });
  assert.equal(of(e, A), a); assert.equal(of(e, B), b);
  assert.deepEqual(e.state().users, [A, B, '小明']);
  assert.deepEqual(e.metOf('小明'), []);

  e.switchUser('小明');
  assert.equal(e.met().length, 0);
  assert.equal(e.state().counts.get(View.KNOWN), 0);
  learn(e);
  const kid = of(e, '小明');
  assert.ok(e.met().length > 0);
  assert.equal(of(e, A), a); assert.equal(of(e, B), b);

  // Through the file and back.
  const text = e.snapshot();
  const again = engine(() => new Date(2026, 11, 22, 10, 0, 0));
  again.load(ProgressJson.parse(text));
  for (const [n, x] of [[A, a], [B, b], ['小明', kid]]) assert.equal(of(again, n), x);

  const gone = e.removeUser('小明');
  assert.ok(gone && gone.learning.length + gone.known.size > 0);
  assert.equal(e.user, A);
  assert.deepEqual(e.state().users, [A, B]);
  assert.equal(of(e, A), a); assert.equal(of(e, B), b);

  // Back again from a file that holds nobody else.
  const file = ProgressJson.parse(ProgressJson.write(new Map([['小明', gone]]), 'x'));
  for (const [n, p] of e.users) if (!file.has(n)) file.set(n, p);
  e.load(file);
  assert.deepEqual(e.state().users, [A, B, '小明']);
  for (const [n, x] of [[A, a], [B, b], ['小明', kid]]) assert.equal(of(e, n), x);
});

test('the first two cannot be removed', () => {
  const { e } = started();
  const text = e.snapshot();
  for (const n of [A, B, 'nobody', '']) assert.equal(e.removeUser(n), null);
  assert.equal(e.snapshot(), text);
});

test('names', () => {
  const { e } = started();
  for (const n of ['', '   ', '\u200b', '__proto__']) assert.deepEqual(e.addUser(n), { error: 'empty' });
  for (const n of [A, B.toLowerCase(), ` ${A.toUpperCase()} `]) assert.deepEqual(e.addUser(n), { error: 'taken' });
  assert.deepEqual(e.addUser('一二三四五六七八九十一二三'), { error: 'long' });
  assert.deepEqual(e.addUser('Anna   Li'), { name: 'Anna Li' });
  assert.deepEqual(e.addUser('anna li'), { error: 'taken' });
  // Names that mean something to a JavaScript object, or that JSON objects list first.
  for (const n of ['7', 'constructor', 'toString']) assert.deepEqual(e.addUser(n), { name: n });
  const again = engine(() => new Date(2026, 11, 22, 10, 0, 0));
  again.load(ProgressJson.parse(e.snapshot()));
  assert.deepEqual(again.state().users.slice(0, 2), [A, B]);
  assert.deepEqual([...again.state().users].sort(), [...e.state().users].sort());
  assert.equal(of(again, A), of(e, A));
});

test('the last day anyone studied', () => {
  const e = engine(() => new Date(2026, 11, 22, 10, 0, 0));
  e.load(new Map());
  assert.equal(e.lastStudied(), '');
  const { e: f, now } = started();
  assert.equal(f.lastStudied(), '2026-12-22');
  now.t = new Date(2026, 11, 25, 9, 0, 0); f.checkDay(); f.snapshot();
  assert.equal(f.lastStudied(), '2026-12-22');   // a new day alone is nothing learned
  f.addUser('小明'); f.switchUser('小明'); learn(f); f.switchUser(A);
  assert.equal(f.lastStudied(), '2026-12-25');   // whoever it was
});
