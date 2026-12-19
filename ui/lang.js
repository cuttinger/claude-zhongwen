// The language of the interface. What is being learned, and what is read aloud, stays Chinese.

export const Lang = { english: false };

/** The text for the language in use. */
export const t = (zh, en) => (Lang.english ? en : zh);

/** "1 character", "2 characters". */
export const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** An enum entry with zh and en, such as View or CardOrder. */
export const label = e => t(e.zh, e.en);

const STROKE_WORDS = { 点: "dot", 横: "across", 竖: "down", 撇: "sweep left", 捺: "sweep right", 提: "flick up", 折: "turn", 钩: "hook", 弯: "bend", 斜: "slant", 卧: "lying" };

/** A stroke's name; the Chinese one is what the app says aloud, so it stays in English too: 横折 across, turn. */
export function strokeLabel(name) {
  if (!name) return "";
  const words = [];
  for (const ch of name) { const w = STROKE_WORDS[ch]; if (w && words[words.length - 1] !== w) words.push(w); }
  return t(name, `${name} ${words.join(", ")}`);
}

/** 扌 is "Hand" in English and 提手旁 in Chinese, each with the other as its note. */
export const radicalTitle = r => t(r.name, r.english.charAt(0).toUpperCase() + r.english.slice(1));
export const radicalNote = r => t(`${r.about}　${r.english}`, r.name);
