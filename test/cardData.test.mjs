// A port of CardDataTest.kt: every card has its recordings and strokes, and pinyin is spelled right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CardRepo, STROKE_NAMES } from '../core/cards.js';
import { Pinyin } from '../core/pinyin.js';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
const REPO = CardRepo.parse(readFileSync(DATA + 'cards.json', 'utf8'), readFileSync(DATA + 'related.json', 'utf8'));
const missing = paths => [...new Set(paths)].filter(p => !existsSync(DATA + p));

test('every sound of every card has a recording', () => {
  const readings = REPO.cards.flatMap(c => c.readings);
  assert.deepEqual(missing(readings.map(Pinyin.syllableAudio)), []);
  assert.deepEqual(missing(readings.flatMap(r => Pinyin.split(r) ?? []).map(p => p.audio)), []);
  assert.deepEqual(missing(REPO.cards.flatMap(c => c.words).map(w => `audio/words/${w.text}.m4a`)), []);
  assert.deepEqual(missing([...STROKE_NAMES.values()].filter(n => n.length > 1).map(n => `audio/words/${n}.m4a`)), []);
  assert.deepEqual(missing(['近义字', '反义字', '形近字'].map(n => `audio/words/${n}.m4a`)), []);
});

test('every card has its strokes and their names', () => {
  for (const c of REPO.cards) {
    const file = `${DATA}strokes/${c.char.charCodeAt(0).toString(16).padStart(4, '0')}.json`;
    const n = JSON.parse(readFileSync(file, 'utf8')).strokes.length;
    assert.equal(c.strokeNames.length, n, c.char);
  }
});

const spell = py => Pinyin.split(py)?.map(p => p.label).join('·') ?? null;

test('spelling', () => {
  assert.equal(spell('nián'), 'n·i·án');
  assert.equal(spell('rén'), 'r·én');
  assert.equal(spell('jú'), 'j·ǘ');
  assert.equal(spell('xuǎn'), 'x·ü·ǎn');
  assert.equal(spell('zhuāng'), 'zh·u·āng');
  assert.equal(spell('le'), 'l·e');
  assert.equal(spell('yuè'), null);
  assert.equal(spell('ài'), null);
  assert.equal(Pinyin.kind('shì'), Pinyin.Kind.WHOLE);
  assert.equal(Pinyin.kind('ài'), Pinyin.Kind.NO_INITIAL);
  assert.equal(Pinyin.syllableAudio('nǚ'), 'audio/syllables/nv3.m4a');
  assert.equal(Pinyin.syllableAudio('le'), 'audio/syllables/le0.m4a');
});

test('search', () => {
  assert.deepEqual(REPO.search('猫狗').map(c => c.char), ['猫', '狗']);
  assert.ok(REPO.search('mao').some(c => c.char === '猫'));
  assert.ok(REPO.search('nv').some(c => c.char === '女'));
  assert.ok(!REPO.search('māo').some(c => c.char === '毛'));
});
