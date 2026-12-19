// Replays sessions recorded from the web version (HanziCards/tools/record_replay.js): after every action the
// engine must be in the same state as the page was, down to the history and the forgetting-curve schedule.
// A port of EngineReplayTest.kt. The recordings stay in the Android project (they hold children's names);
// set HANZI_REPLAY_DIR to read them from elsewhere.

// The sessions were recorded in Pacific time: their day boundaries only match there.
process.env.TZ = 'America/Los_Angeles';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CardRepo } from '../core/cards.js';
import { ProgressJson } from '../core/progress.js';
import { StudyEngine, View, Celebration } from '../core/studyEngine.js';
import { CardOrder } from '../core/cards.js';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
const DIR = process.env.HANZI_REPLAY_DIR ?? fileURLToPath(new URL('../../HanziCards/app/src/test/resources/', import.meta.url));
const REPO = CardRepo.parse(readFileSync(DATA + 'cards.json', 'utf8'), readFileSync(DATA + 'related.json', 'utf8'));

class FakePrefs {
  user = null; index = 0; view = null; order = null; autoSpeak = true;
  #pos = new Map();
  lastPos(view) { return this.#pos.get(view) ?? 0; }
  setLastPos(view, pos) { this.#pos.set(view, pos); }
}

class FakeEffects {
  pending = []; modal = null; log = [];
  toast(zh) { this.log.push(`toast ${zh}`); }
  cheer(char) { this.log.push(`cheer ${char}`); }
  celebrate(c) { this.modal = c; }
  speakChar() { this.log.push('speakChar'); }
  playStrokes() { this.log.push('strokes'); }
  readWords() { this.log.push('words'); }
  speakWord(i) { this.log.push(`word ${i}`); }
  speakRelated(k) { this.log.push(`related ${k}`); }
  save() {}
  later(action) { this.pending.push(action); }
  changed() {}
}

const keysSorted = m => [...m.keys()].sort();
const sorted = (m, f) => keysSorted(m).map(k => `${k}=${f(m.get(k))}`).join(';');
const entry = e => (e ? `${e.stage},${e.due},${e.last}` : 'null');
const text = l => (l === null ? 'null' : l.join(''));

function canon(e) {
  const users = keysSorted(e.users).map(n => {
    const u = e.users.get(n), r = u.review;
    return [n, [...u.known].join(''), text(u.learning), sorted(u.history, h => h.join(',')),
      sorted(u.srs, entry), sorted(u.reviews, d => d.join(',')),
      r.date, text(r.chars), text(r.queue), text(r.retry), text(r.fresh), text(r.studied),
      sorted(r.parts, a => a.join(',')),
      sorted(r.graded, g => `${entry(g.prev)}/${g.ok}/${g.was ?? ''}`)].join('|');
  });
  return [...users, e.idx, e.view.id, e.user, e.isHidden(), e.streak()].join('\n');
}

const digest = t => createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 16);

function replay(file) {
  const rec = JSON.parse(readFileSync(DIR + file, 'utf8'));
  let now = rec.start;
  const fx = new FakeEffects();
  const e = new StudyEngine(REPO, new FakePrefs(), fx, () => now);
  e.load(ProgressJson.parse(JSON.stringify(rec.initial)));
  const check = (step, what, want) => {
    e.todayReview();
    const got = canon(e);
    assert.equal(digest(got), want, `${file} step ${step}: ${what}\n${got}`);
    e.state();   // what the screen shows must be computable, and must not change anything
    assert.equal(canon(e), got, 'state() changed the progress');
  };
  check(-1, 'load', rec.first);
  rec.steps.forEach(([what, arg, want], i) => {
    switch (what) {
      case 'key': e.key(arg); break;
      case 'view': e.switchView(View.of(arg)); break;
      case 'user': e.switchUser(arg); break;
      case 'order': e.changeOrder(CardOrder.of(arg)); break;
      case 'search': e.jumpTo(arg); break;
      case 'group': e.openGroup(parseInt(arg, 10)); break;
      case 'more': e.moreReview(); break;
      case 'moreNew': e.moreNew(); break;
      case 'wait': now += Number(arg) * 60000; break;
      case 'modal': {
        const m = fx.modal;
        fx.modal = null;
        if (arg === 'next') e.continueReview();
        else if (arg === 'more') { if (m instanceof Celebration.NewDone) e.moreNew(); else e.moreReview(); }
        break;
      }
      default: throw new Error(what);
    }
    while (fx.pending.length) fx.pending.shift()();
    check(i, `${what} ${arg}`, want);
  });
  // The saved file reads back as the same progress.
  const saved = e.snapshot();
  assert.equal(ProgressJson.write(ProgressJson.parse(saved), JSON.parse(saved).updated), saved);
  return rec.steps.length;
}

const files = existsSync(DIR) ? readdirSync(DIR).filter(f => f.startsWith('replay-')).sort() : [];

test('same state as the web version after every action', { skip: files.length ? false : `no recorded sessions in ${DIR}` }, t => {
  for (const f of files) t.diagnostic(`${f}: ${replay(f)} steps match`);
});
