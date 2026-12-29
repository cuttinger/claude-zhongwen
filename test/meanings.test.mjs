// The English meanings: every line fits a card, and the common characters have one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CardRepo } from '../core/cards.js';

const read = f => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');
const TEXT = read('../data/meanings.txt');
const REPO = CardRepo.parse(read('../data/cards.json'), read('../data/related.json'));

test('every line is for a card, with a meaning for each of its readings', () => {
  assert.equal(TEXT, read('../tools/meanings.txt'), 'run tools/build.py after changing tools/meanings.txt');
  const seen = new Set();
  for (const line of TEXT.trim().split('\n').filter(l => !l.startsWith('#'))) {
    const [char, rest] = [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)];
    const card = REPO.card(char);
    assert.ok(card, `no card: ${line}`);
    assert.ok(!seen.has(char), `twice: ${char}`); seen.add(char);
    const m = rest.split('|');
    assert.equal(m.length, card.readings.length, line);
    assert.ok(m.some(x => x), line);
    for (const x of m) assert.ok(x === x.trim() && x.length <= 32 && !/[;,]$/.test(x), line);
  }
  assert.ok(seen.size > 2450, `${seen.size}`);
});

test('meanings go with the reading', () => {
  assert.ok(REPO.cards.every(c => c.meanings.length === c.readings.length && c.meanings.every(m => m === '')));
  REPO.setMeanings(TEXT);
  assert.match(REPO.card('日').meanings[0], /^sun/);
  assert.equal(REPO.card('水').meanings[0], 'water');
  const of = (c, r) => REPO.card(c).meanings[REPO.card(c).readings.indexOf(r)];
  assert.match(of('长', 'zhǎng'), /grow/); assert.equal(of('长', 'cháng'), 'long');
  assert.equal(of('种', 'zhòng'), 'plant'); assert.match(of('种', 'zhǒng'), /kind/);
  assert.deepEqual(REPO.card('吗').meanings, ['', '']);   // only grammar
});
