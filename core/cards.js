// The card data: characters, their readings and words, related characters, and the card orders.
import { Pinyin } from './pinyin.js';
import { makeEnum, compareBy, distinct, optString, isObj, parseObject } from './util.js';

export class Word {
  constructor(text, pinyin, english) { this.text = text; this.pinyin = pinyin; this.english = english; }
}

/** One card. [groups] holds one list of words per reading, the main reading first. */
export class Card {
  constructor(char, pinyin, others, groups, strokeCodes) {
    this.char = char;
    this.pinyin = pinyin;
    this.others = others;
    this.groups = groups;
    this.strokeCodes = strokeCodes;
    this.readings = [pinyin, ...others];
    this.words = groups.flat();
    /** The English meaning in each reading, '' for none; see CardRepo.setMeanings. */
    this.meanings = this.readings.map(() => '');
    this.strokeNames = [];
    for (let i = 0; i < strokeCodes.length; i++) {
      const n = STROKE_NAMES.get(strokeCodes[i]);
      if (n !== undefined) this.strokeNames.push(n);
    }
  }
}

/** Related characters, each list written as one string of characters. */
export class Related {
  constructor(synonyms, antonyms, shape, sound) {
    this.synonyms = synonyms; this.antonyms = antonyms; this.shape = shape; this.sound = sound;
  }
}

/** The sound part (声旁) of a sound-meaning character. */
export class Phonetic {
  constructor(char, pinyin) { this.char = char; this.pinyin = pinyin; }
}

const arr = (v, what) => { if (!Array.isArray(v)) throw new TypeError(`${what} is not a JSONArray`); return v; };
const str = (v, what) => { if (v === undefined || v === null) throw new TypeError(`${what} not found`); return optString(v); };

export class CardRepo {
  /** cards: Card[]; related: Map<string, Related>; phonetic: Map<string, Phonetic>. */
  constructor(cards, related, phonetic) {
    this.cards = cards;
    this.related = related;
    this.phonetic = phonetic;
    /** char -> index in cards. */
    this.pos = new Map(cards.map((c, i) => [c.char, i]));
  }

  /**
   * Give the cards their English meanings (not in the Android app). [text]: lines of 字=meaning, with one
   * meaning for each reading of the card between |; # starts a comment.
   */
  setMeanings(text) {
    for (const line of text.split('\n')) {
      const at = line.indexOf('=');
      const card = line[0] === '#' || at < 1 ? null : this.card(line.slice(0, at));
      if (card === null) continue;
      const m = line.slice(at + 1).split('|');
      card.meanings = card.readings.map((_, i) => (m[i] ?? '').trim());
    }
  }

  /** The card of a char, or null. */
  card(char) { const i = this.pos.get(char); return i === undefined ? null : this.cards[i]; }

  /** Cards whose character occurs in [query], or whose reading matches it as pinyin (tones optional). */
  search(query) {
    const q = query.trim().toLowerCase();
    if (q.length === 0) return [];
    let han = '';
    for (let i = 0; i < q.length; i++) if (q[i] >= '一' && q[i] <= '鿿') han += q[i];
    if (han.length > 0) return distinct(han.split('')).map(c => this.card(c)).filter(c => c !== null);
    const plain = q.replaceAll('v', 'ü');
    return this.cards.filter(c => c.readings.some(r => r === plain || Pinyin.toneless(r) === plain));
  }

  static parse(cardsJson, relatedJson) {
    const a = arr(JSON.parse(cardsJson), 'cards');
    const cards = a.map((d, i) => {
      arr(d, `card ${i}`);
      return new Card(
        str(d[0], 'char'),
        str(d[1], 'pinyin'),
        arr(d[2], 'others').map(o => str(o, 'reading')),
        arr(d[3], 'groups').map(g => arr(g, 'group').map(x => {
          arr(x, 'word');
          return new Word(str(x[0], 'word'), str(x[1], 'word pinyin'), optString(x[2]));
        })),
        optString(d[5]),
      );
    });
    const root = parseObject(relatedJson);
    if (!isObj(root.related) || !isObj(root.phonetic)) throw new TypeError('related.json: no related / phonetic');
    const related = new Map(Object.entries(root.related).map(([c, x]) =>
      [c, new Related(optString(x[0]), optString(x[1]), optString(x[2]), optString(x[3]))]));
    const phonetic = new Map(Object.entries(root.phonetic).map(([c, x]) =>
      [c, new Phonetic(str(x[0], 'phonetic'), str(x[1], 'phonetic pinyin'))]));
    return new CardRepo(cards, related, phonetic);
  }
}

/** The stroke-type codes of the card data -> textbook stroke names. */
export const STROKE_NAMES = new Map([
  ['k', '点'], ['j', '横'], ['f', '竖'], ['s', '撇'], ['l', '捺'], ['i', '提'], ['c', '横折'], ['r', '横折钩'],
  ['g', '竖钩'], ['h', '竖提'], ['u', '竖弯钩'], ['b', '竖弯'], ['t', '弯钩'], ['Y', '斜钩'], ['W', '卧钩'],
  ['n', '撇折'], ['m', '撇点'], ['p', '横折提'], ['E', '横撇'], ['G', '横钩'], ['O', '横折弯钩'], ['S', '横折斜钩'],
  ['a', '横折折撇'], ['z', '竖折折钩'], ['X', '竖折撇'], ['Z', '竖折折'], ['A', '横撇弯钩'], ['B', '横折折折钩'],
  ['v', '横折弯'], ['V', '横折折'], ['q', '横折折折'],
]);

/** First-grade textbook characters, roughly in the order the book introduces them. */
const STARTER =
  '天地人你我他一二三四五上下口耳目羊鸟兔日月火木禾竹六七八九十爸妈马土不画打棋鸡字词语句子桌纸文数学音乐妹奶白皮小桥台雪儿草家是车走也秋气了树叶片大飞会个的船两头在里看见闪星江南可采莲鱼东西北尖说春青蛙夏弯就冬男女开关正反远有色近听无声去还来多少黄牛只猫边鸭苹果杏桃书包尺作业本笔刀课早校明力尘从众双林森条心升国旗中红歌起么美丽立午晚昨今年影前后黑狗左右它好朋友比尾巴谁长短把伞最公写诗点要过给当串们以成彩半空问到方没更绿出睡那海真老师吗同什才亮时候觉得自己很穿衣服快蓝又笑着向和贝娃挂活金哥姐弟叔爷群竿牙照';

const order = makeEnum({
  RECOMMENDED: { id: 'rec', zh: '推荐顺序', en: 'Recommended' },
  STROKES: { id: 'strokes', zh: '笔画少的在前', en: 'Fewest strokes' },
  FREQUENCY: { id: 'freq', zh: '常见度', en: 'Frequency' },
}, {
  /** Card indices in this order; the card data itself is in word-frequency order. */
  arrange(cards) {
    const idx = cards.map((_, i) => i);
    if (this.name === 'FREQUENCY') return idx;
    // How many card words contain each character: a measure of how common it is for children.
    const kid = new Map();
    for (const c of cards) for (const w of c.words) for (const x of new Set(w.text.split(''))) kid.set(x, (kid.get(x) ?? 0) + 1);
    const strokes = i => cards[i].strokeCodes.length || 12;
    const score = idx.map(i => Math.log(i + 2.0) + 0.25 * strokes(i) - Math.log(1.0 + (kid.get(cards[i].char[0]) ?? 0)));
    const start = new Map();
    for (let k = 0; k < STARTER.length; k++) start.set(STARTER[k], k);
    const rec = idx.slice().sort(compareBy(
      i => start.get(cards[i].char[0]) ?? 2147483647,
      i => (start.has(cards[i].char[0]) ? 0.0 : score[i]),
    ));
    if (this.name === 'RECOMMENDED') return rec;
    const rank = new Array(cards.length);
    rec.forEach((i, k) => { rank[i] = k; });
    return idx.slice().sort(compareBy(i => strokes(i), i => rank[i]));
  },
});
/** CardOrder.of(id): the order with this id, RECOMMENDED when none. */
order.of = id => order.entries.find(o => o.id === id) ?? order.RECOMMENDED;
export const CardOrder = Object.freeze(order);
