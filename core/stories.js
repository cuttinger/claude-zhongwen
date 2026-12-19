// Short stories and poems to read, each character with its reading there.
import { PartsRepo } from './parts.js';

/** One character of a text with its reading here; punctuation has none. */
export class Cell {
  constructor(char, pinyin) { this.char = char; this.pinyin = pinyin; }
}

export class Sentence {
  constructor(cells, english) { this.cells = cells; this.english = english; }
  get text() { return this.cells.map(c => c.char).join(''); }
}

/** [answers]: the right one first. */
export class Check {
  constructor(question, answers) { this.question = question; this.answers = answers; }
}

export class Story {
  constructor(id, poem, title, author, english, sentences, check) {
    this.id = id;
    this.poem = poem;
    this.title = title;
    this.author = author;
    this.english = english;
    this.sentences = sentences;
    /** Check or null. */
    this.check = check;
    this.titleText = title.map(c => c.char).join('');
    /** The different characters in it. */
    this.chars = new Set(sentences.flatMap(s => s.cells).filter(c => c.pinyin.length > 0).map(c => c.char));
  }

  /** How much of it someone who knows [known] (a Set) can read, 0 to 1. */
  readable(known) {
    let n = 0;
    for (const c of this.chars) if (known.has(c)) n++;
    return n / this.chars.size;
  }

  /** Text with 字{reading} where the reading is not the card's main one. */
  static cells(text, repo) {
    const out = [];
    let i = 0;
    while (i < text.length) {
      const c = text[i++];
      if (text[i] === '{') {
        const end = text.indexOf('}', i);
        out.push(new Cell(c, text.substring(i + 1, end)));
        i = end + 1;
      } else if (c >= '一' && c <= '鿿') {
        const card = repo.card(c);
        if (!card) throw new Error(`no reading for ${c} in ${text}`);
        out.push(new Cell(c, card.pinyin));
      } else out.push(new Cell(c, ''));
    }
    return out;
  }

  static parse(text, repo) {
    const out = [];
    let head = null;
    let lines = [];
    let check = null;
    const close = () => {
      if (head === null) return;
      const title = head[2].split('·');
      out.push(new Story(head[0], head[1] === 'poem', Story.cells(title[0], repo), (title[1] ?? '').replace(/\{[^}]*\}/g, ''), head[3], lines, check));
    };
    for (const row of PartsRepo.rows(text)) {
      if (row[0] === '@') { close(); head = row.slice(1).split('|'); lines = []; check = null; }
      else if (row[0] === '?') { const p = row.slice(1).split('|'); check = new Check(Story.cells(p[0], repo), p.slice(1).map(x => Story.cells(x, repo))); }
      else { const p = row.split('|'); lines.push(new Sentence(Story.cells(p[0], repo), p[1])); }
    }
    close();
    return out;
  }
}
