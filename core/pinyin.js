// Pinyin spelling (拼读): initial, medial, final, then the whole syllable, each with its recording.
import { makeEnum } from './util.js';

const MARKED = 'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
const VOWELS = 'aeiouü';

const INITIALS = ['b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x',
  'zh', 'ch', 'sh', 'r', 'z', 'c', 's', 'y', 'w'];
const FINALS = new Set(['a', 'o', 'e', 'i', 'u', 'ü', 'ai', 'ei', 'ui', 'ao', 'ou', 'iu', 'ie', 'üe', 'er',
  'an', 'en', 'in', 'un', 'ün', 'ang', 'eng', 'ing', 'ong', 'ia', 'iao', 'ian', 'iang', 'iong',
  'ua', 'uo', 'uai', 'uan', 'uang', 'üan', 'ueng']);

/** 三拼音节: a medial i / u / ü is spelled on its own (n-i-án). */
const THREE_PART = new Set(['ia', 'iao', 'ian', 'iang', 'ua', 'uo', 'uai', 'uan', 'uang', 'üan']);

/** 整体认读音节 are read as a whole, not split. */
const WHOLE = new Set(['zhi', 'chi', 'shi', 'ri', 'zi', 'ci', 'si', 'yi', 'wu', 'yu', 'ye', 'yue',
  'yuan', 'yin', 'yun', 'ying']);
const U_TO_V = { 'ū': 'ǖ', 'ú': 'ǘ', 'ǔ': 'ǚ', 'ù': 'ǜ', 'u': 'ü' };

class Part {
  constructor(label, audio) { this.label = label; this.audio = audio; }
}

const Kind = Object.freeze(makeEnum({ SPLIT: {}, WHOLE: {}, NO_INITIAL: {}, OTHER: {} }));

export const Pinyin = Object.freeze({
  Part,
  Kind,

  toneless(py) {
    let s = '';
    for (let i = 0; i < py.length; i++) {
      const k = MARKED.indexOf(py[i]);
      s += k >= 0 ? VOWELS[Math.floor(k / 4)] : py[i];
    }
    return s;
  },

  /** 1-4, or 0 for a neutral tone. */
  tone(py) {
    for (let i = 0; i < py.length; i++) {
      const k = MARKED.indexOf(py[i]);
      if (k >= 0) return (k % 4) + 1;
    }
    return 0;
  },

  kind(py) {
    const plain = Pinyin.toneless(py);
    if (WHOLE.has(plain)) return Kind.WHOLE;
    if (Pinyin.split(py) !== null) return Kind.SPLIT;
    if (FINALS.has(plain)) return Kind.NO_INITIAL;
    return Kind.OTHER;
  },

  /** "nián" -> n · i · án, "rén" -> r · én; null when the syllable is read as a whole. */
  split(py) {
    const plain = Pinyin.toneless(py);
    if (WHOLE.has(plain)) return null;
    let ini = null;
    for (const x of INITIALS) if (plain.startsWith(x) && (ini === null || x.length > ini.length)) ini = x;
    if (ini === null) return null;
    let fin = plain.substring(ini.length);
    let marked = py.substring(ini.length);
    if (fin.length === 0) return null;
    if ('jqx'.includes(ini) && fin[0] === 'u') {   // ju = j + ü
      fin = 'ü' + fin.slice(1);
      marked = (U_TO_V[marked[0]] ?? marked[0]) + marked.slice(1);
    }
    if (!FINALS.has(fin)) return null;
    const tone = Math.max(Pinyin.tone(py), 1);   // a neutral tone is spelled in the first tone
    const final = (f, label, t) => new Part(label, `audio/finals/${f.replaceAll('ü', 'v')}${t}.wav`);
    const first = new Part(ini, `audio/initials/${ini}.wav`);
    if (THREE_PART.has(fin)) {
      // The medial is read lightly in the first tone, the rest carries the tone.
      return [first, final(fin.slice(0, 1), fin.slice(0, 1), 1), final(fin.slice(1), marked.slice(1), tone)];
    }
    return [first, final(fin, marked, tone)];
  },

  /** The recording of a whole syllable in its tone. */
  syllableAudio(py) {
    return `audio/syllables/${Pinyin.toneless(py).replaceAll('ü', 'v')}${Pinyin.tone(py)}.m4a`;
  },
});
