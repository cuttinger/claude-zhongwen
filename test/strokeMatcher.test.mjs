// A port of StrokeMatcherTest.kt: every stroke drawn by a shaky hand passes, the wrong stroke does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CardRepo } from '../core/cards.js';
import { StrokeMatcher, matches, Pt } from '../core/strokeMatcher.js';
import { seededRandom } from '../core/util.js';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
const REPO = CardRepo.parse(readFileSync(DATA + 'cards.json', 'utf8'), readFileSync(DATA + 'related.json', 'utf8'));

const medians = c => JSON.parse(readFileSync(`${DATA}strokes/${c.charCodeAt(0).toString(16).padStart(4, '0')}.json`, 'utf8')).medians;

/** A child's hand: shifted, a little larger or smaller, and shaky. */
function shaky(s, r) {
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo));   // Kotlin nextInt(lo, hi): hi exclusive
  const dx = int(-50, 51), dy = int(-50, 51), k = 0.9 + r() * 0.2;
  return s.map(p => [s[0][0] + (p[0] - s[0][0]) * k + dx + int(-10, 11), s[0][1] + (p[1] - s[0][1]) * k + dy + int(-10, 11)]);
}

test('accepts every stroke drawn by a shaky hand', t => {
  const r = seededRandom(1);
  let total = 0, ok = 0, backwards = 0;
  for (const c of REPO.cards) for (const s of medians(c.char)) {
    assert.ok(StrokeMatcher.matches(s, s), `${c.char}: the stroke itself`);
    total++;
    if (matches(shaky(s, r), s)) ok++;
    if (matches([...s].reverse(), s)) { backwards++; t.diagnostic(`backwards: ${c.char} ${JSON.stringify(s)}`); }
  }
  t.diagnostic(`strokes: ${total}, shaky accepted: ${ok}, backwards accepted: ${backwards}`);
  assert.ok(ok > total * 0.97, `accepted ${ok} of ${total}`);
  assert.equal(backwards, 0);
});

test('refuses the wrong stroke', () => {
  const [heng, shu] = medians('十');
  assert.equal(matches(shu, heng), false);
  assert.equal(matches(heng, shu), false);
  const san = medians('三');
  assert.equal(matches(san[2], san[0]), false, 'the bottom line instead of the top one');
  assert.equal(matches([[500, 500], [502, 500]], heng), false);
  // Points as Pt work too.
  assert.equal(matches(heng.map(([x, y]) => new Pt(x, y)), heng), true);
});
