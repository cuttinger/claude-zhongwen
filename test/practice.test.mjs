// A port of PracticeTest.kt: questions, rounds, parts, stories and the play log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CardRepo, CardOrder } from '../core/cards.js';
import { Pinyin } from '../core/pinyin.js';
import { PartsRepo } from '../core/parts.js';
import { QuizMaker, Question, Kind, seededRandom } from '../core/quiz.js';
import { Story } from '../core/stories.js';
import { PlayLog, CharList, Miss, sealGoals } from '../core/playLog.js';
import { shuffled } from '../core/util.js';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
const read = f => readFileSync(DATA + f, 'utf8');
const REPO = CardRepo.parse(read('cards.json'), read('related.json'));
const parts = PartsRepo.parse(read('parts.json'), read('radicals.txt'), read('memory.txt'), REPO);
const order = CardOrder.RECOMMENDED.arrange(REPO.cards).map(i => REPO.cards[i].char);
const words = new Set(REPO.cards.flatMap(c => c.words.map(w => w.text)));
const single = (a, f) => { const m = a.filter(f); assert.equal(m.length, 1, `not exactly one of ${a}`); return m[0]; };
const sortedEq = (a, b) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

/** Every kind of question about every character, for a beginner and for someone further on. */
test('every question has exactly one right answer', t => {
  const made = new Map();
  for (const [seed, met] of [[1, 5], [2, 40], [3, 300]]) {
    const quiz = new QuizMaker(REPO, parts, order.slice(0, met), seededRandom(seed));
    for (const c of order) for (const kind of Kind.entries) {
      const q = quiz.make(c, kind);
      if (q === null) continue;
      made.set(kind, (made.get(kind) ?? 0) + 1);
      assert.equal(q.char, c);
      const card = REPO.card(c);
      if (q instanceof Question.Listen) {
        assert.equal(new Set(q.options).size, 4);
        assert.equal(single(q.options, o => REPO.card(o).readings.includes(card.pinyin)), c);
      } else if (q instanceof Question.Sound) {
        assert.equal(new Set(q.options).size, 4);
        assert.equal(single(q.options, o => card.readings.includes(o)), card.pinyin);
      } else if (q instanceof Question.Blank) {
        assert.equal(new Set(q.options).size, 4);
        assert.equal(single(q.options, o => words.has(q.word.text.split(c).join(o))), c);
        assert.equal(q.word.pinyin.split(' ')[q.word.text.indexOf(c)], card.pinyin);
      } else if (q instanceof Question.Spot) {
        assert.equal(q.cells.length, 12);
        const n = q.cells.filter(x => x === c).length;
        assert.ok(n >= 3 && n <= 5);
      } else if (q instanceof Question.Build) {
        assert.equal(q.tiles.length, 6);
        // The parts are all there, and nothing else on the table looks like one of them.
        for (const p of q.split.parts)
          assert.equal(q.tiles.filter(x => x.part === p.name).length, q.split.parts.filter(x => x.name === p.name).length, `${c} ${p.name}`);
        const need = q.split.parts.map(p => p.name);
        // No other character of the same sound can be made by swapping one part.
        const table = q.tiles.map(x => x.part);
        for (const [x, s] of parts.splits)
          if (x !== c && REPO.card(x).readings.some(r => card.readings.includes(r)) && s.parts.filter(p => need.includes(p.name)).length >= s.parts.length - 1)
            assert.ok(s.parts.some(p => !table.includes(p.name)) || sortedEq(s.parts.map(p => p.name), need), `${c} could be ${x}`);
        for (const x of q.tiles) if (!need.includes(x.part)) assert.ok(!need.some(n => PartsRepo.sameLook(n, x.part)), `${c} ${x.part}`);
      } else if (q instanceof Question.Recall) {
        // nothing more to check
      } else assert.fail(`unknown question ${q}`);
    }
  }
  t.diagnostic(`questions made: ${[...made].map(([k, n]) => `${k.name}=${n}`).join(', ')}`);
  for (const k of [Kind.LISTEN, Kind.SOUND, Kind.RECALL]) assert.equal(made.get(k), 3 * REPO.cards.length, k.name);
  assert.ok(made.get(Kind.BLANK) > 3 * 2400 && made.get(Kind.BUILD) > 3 * 1900 && made.get(Kind.SPOT) > 3 * 1200);
});

test('rounds, pairs and dictation', () => {
  const met = order.slice(0, 60);
  const quiz = new QuizMaker(REPO, parts, met, seededRandom(4));
  const ten = quiz.pick(met, 10, c => (c === met[0] ? 1000.0 : 1.0));
  assert.equal(new Set(ten).size, 10);
  assert.ok(ten.includes(met[0]));
  const run = quiz.run(ten, Kind.entries);
  assert.deepEqual(run.map(q => q.char), ten);
  assert.ok(new Set(run.map(q => q.constructor)).size >= 4);
  for (let i = 0; i < 50; i++) {
    const six = quiz.pairs(shuffled(met, seededRandom(i)), 6);
    assert.equal(six.length, 6);
    const r = six.flatMap(c => REPO.card(c).readings);
    assert.equal(new Set(r).size, r.length);
  }
  for (const d of quiz.dictation(met)) {
    assert.ok(d.write.length > 0, d.word.text);
    for (const i of d.write) assert.ok(met.includes(d.word.text[i]));
  }
});

test('parts fit the strokes', () => {
  assert.equal(parts.splits.get('明').parts.length, 2);
  for (const [c, s] of parts.splits) {
    const n = REPO.card(c).strokeCodes.length;
    assert.deepEqual(s.parts.flatMap(p => p.strokes).sort((a, b) => a - b), [...Array(n).keys()], c);
  }
  for (const r of parts.radicals.values()) { assert.notEqual(parts.tile(r.part), null, r.part); assert.ok(parts.family(r.part).length >= 2, r.part); }
  for (const c of parts.hooks.keys()) assert.ok(REPO.pos.has(c), c);
  const qing = parts.family('青');
  assert.ok(['清', '请', '情', '晴'].every(c => qing.includes(c)));
});

test('stories', t => {
  const all = Story.parse(read('stories.txt'), REPO);   // throws for a character without a reading
  assert.equal(new Set(all.map(s => s.id)).size, all.length);
  for (const s of all) {
    assert.equal(s.author.length > 0, s.poem, s.id);
    assert.ok(s.english.length > 0 && s.sentences.every(x => x.english.length > 0), s.id);
    s.sentences.forEach((_, k) => {
      const f = `${DATA}audio/stories/${s.id}-${k}.m4a`;
      assert.ok(existsSync(f) && statSync(f).size > 1000, `${s.id}-${k}`);
    });
    if (!s.poem) assert.equal(new Set(s.check.answers.map(a => a.map(c => c.char).join(''))).size, 3, s.id);
  }
  // A reading that no card gives must be one the recordings have.
  const odd = all.flatMap(s => s.sentences.flatMap(x => x.cells)).filter(c => c.pinyin.length > 0 && !existsSync(DATA + Pinyin.syllableAudio(c.pinyin)));
  t.diagnostic(`readings without a recording: ${[...new Set(odd.map(c => c.char + c.pinyin))]}`);
  assert.ok(all[0].readable(new Set()) === 0 && all[0].readable(all[0].chars) === 1);
});

test('play log round trip', () => {
  const p = new PlayLog({ lists: [new CharList('第一周', '天地人')] });
  p.answered('天', false, '2026-12-16'); p.answered('地', true, '2026-12-16'); p.won('mix', 3);
  for (let i = 0; i < 2; i++) p.answered('天', true, '2026-12-17');
  const q = PlayLog.parse(PlayLog.write(new Map([['Helena', p]]))).get('Helena');
  assert.deepEqual(q.missed(), ['天']); assert.deepEqual(q.misses.get('天'), new Miss(1, 2, '2026-12-16'));
  assert.deepEqual(q.days, new Map([['2026-12-16', 1], ['2026-12-17', 2]])); assert.equal(q.totalStars, 3); assert.equal(q.lists[0].chars, '天地人');
  q.answered('天', true, '2026-12-18'); assert.deepEqual(q.missed(), []);
  assert.equal(PlayLog.parse('{}').size, 0);
  // Not in the Kotlin test: the worst first, and the seals.
  q.answered('地', false, '2026-12-18'); q.answered('人', false, '2026-12-19'); q.answered('人', false, '2026-12-19');
  assert.deepEqual(q.missed(), ['人', '地']);
  const seals = sealGoals(12, 3, 100, q, new Set());
  assert.deepEqual(seals.filter(s => s.won).map(s => s.text), ['开始', '十字', '三日', '用功', '摘星']);
  assert.equal(PlayLog.rate(0, 10), 3); assert.equal(PlayLog.rate(2, 10), 2); assert.equal(PlayLog.rate(3, 10), 1);
});
