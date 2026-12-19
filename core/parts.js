// How characters are put together from parts, the named radicals, and memory hooks.
import { CardOrder } from './cards.js';
import { parseObject, optString, compareBy } from './util.js';

/** A named part such as 氵 三点水: what it has to do with. */
export class Radical {
  constructor(part, name, about, english) { this.part = part; this.name = name; this.about = about; this.english = english; }
}

/** One part of a character and the strokes of that character it is made of. */
export class Part {
  constructor(name, strokes) { this.name = name; this.strokes = strokes; }
}

/** How a character is put together. [shape] is an IDS sign (⿰ side by side, ⿱ one above the other ...). */
export class Split {
  constructor(shape, parts, meaning) { this.shape = shape; this.parts = parts; this.meaning = meaning; }
}

/** A part as it looks in [host], so it can be drawn although no font has it. */
export class Tile {
  constructor(part, host, strokes) { this.part = part; this.host = host; this.strokes = strokes; }
}

export class Hook {
  constructor(zh, en) { this.zh = zh; this.en = en; }
}

/** Parts that look the same or nearly so when they stand alone. */
const LOOK_ALIKE = ['月⺼', '王玉', '土士', '日曰', '八丷', '口囗', '艹廾卄廿', '己已巳', '刀⺈', '夂攵攴', '厂⺁', '示礻', '衣衤', '手扌', '水氵', '心忄⺗', '火灬', '人亻入', '犬犭', '金钅', '食饣', '言讠', '竹⺮', '足⻊', '丶⺀'];
const lookGroup = new Map();
LOOK_ALIKE.forEach((s, g) => { for (const ch of s.split('')) lookGroup.set(ch, g); });

export class PartsRepo {
  /** splits: Map<char, Split>; radicals: Map<part, Radical>; hooks: Map<char, Hook>; repo: CardRepo. */
  constructor(splits, radicals, hooks, repo) {
    this.splits = splits;
    this.radicals = radicals;
    this.hooks = hooks;
    this._repo = repo;
    this._order = CardOrder.RECOMMENDED.arrange(repo.cards).map(i => repo.cards[i].char);
    this._byPart = new Map();
    for (const c of this._order) {
      const parts = new Set((splits.get(c)?.parts ?? []).map(p => p.name));
      const ph = repo.phonetic.get(c);
      if (ph) parts.add(ph.char);
      for (const p of parts) {
        if (!this._byPart.has(p)) this._byPart.set(p, []);
        this._byPart.get(p).push(c);
      }
    }
    /** Parts worth a page of their own: the named ones, the largest families first. */
    this.named = [...radicals.values()].filter(r => this.family(r.part).length >= 3)
      .sort(compareBy(r => -this.family(r.part).length));
  }

  /** Every character with this part, the easier ones first. */
  family(part) { return this._byPart.get(part) ?? []; }

  /** The part as it looks in the first character that has it, or null. */
  tile(part) {
    for (const c of this.family(part)) {
      const p = this.splits.get(c)?.parts.find(x => x.name === part);
      if (p) return new Tile(part, c, p.strokes);
    }
    return null;
  }

  /** Can a child put it together from its parts? Not when a part is a stray stroke or two without a name. */
  canBuild(c) {
    const s = this.splits.get(c);
    if (!s) return false;
    return s.parts.reduce((n, p) => n + p.strokes.length, 0) >= 4 &&
      s.parts.every(p => p.strokes.length >= 3 || this.radicals.has(p.name) || (this._repo.pos.has(p.name) && p.strokes.length >= 2));
  }

  static sameLook(a, b) {
    if (a === b) return true;
    const g = lookGroup.get(a);
    return g !== undefined && g === lookGroup.get(b);
  }

  /** The non-empty, non-comment lines of a text file, trimmed. */
  static rows(text) {
    return text.split(/\r\n|\n|\r/).map(s => s.trim()).filter(s => s.length > 0 && s[0] !== '#');
  }

  static parse(partsJson, radicals, hooks, repo) {
    const o = parseObject(partsJson);
    const splits = new Map(Object.entries(o).map(([c, a]) => [c, new Split(
      optString(a[0])[0],
      a[1].map(p => new Part(optString(p[0]), p[1].map(x => Math.trunc(x)))),
      optString(a[2]),
    )]));
    const rad = new Map();
    for (const r of PartsRepo.rows(radicals).map(s => s.split('|'))) rad.set(r[0], new Radical(r[0], r[1], r[2], r[3]));
    const hk = new Map();
    for (const r of PartsRepo.rows(hooks).map(s => s.split('|'))) hk.set(r[0], new Hook(r[1], r[2]));
    return new PartsRepo(splits, rad, hk, repo);
  }
}

/** Parts children mix up: the best wrong answers. */
PartsRepo.CONFUSED = new Map(Object.entries({
  '氵': '冫讠', '冫': '氵讠', '讠': '氵冫', '亻': '彳扌', '彳': '亻犭', '扌': '犭木', '犭': '扌彳',
  '木': '禾米', '禾': '木米', '米': '禾木', '目': '日月', '日': '目口', '⺼': '目日', '月': '目日', '口': '日田',
  '田': '目口', '礻': '衤禾', '衤': '礻禾', '宀': '穴广', '穴': '宀雨', '广': '厂疒', '厂': '广尸', '疒': '广厂',
  '尸': '户厂', '户': '尸广', '艹': '⺮宀', '⺮': '艹羽', '忄': '扌亻', '心': '灬皿', '灬': '心皿', '皿': '灬心',
  '钅': '饣车', '饣': '钅讠', '纟': '饣钅', '女': '又子', '又': '女攵', '刂': '寸斤', '力': '刀又', '刀': '力又',
  '攵': '欠又', '欠': '攵页', '页': '贝欠', '贝': '页见', '土': '王工', '王': '土田', '阝': '页刂', '隹': '页鸟',
  '鸟': '隹马', '马': '鸟车', '车': '牛马', '牛': '车羊', '羊': '牛米', '石': '口足', '足': '石走', '走': '辶足', '辶': '走彳',
}));
