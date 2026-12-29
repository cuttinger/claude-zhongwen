// One question of the practice games, with its answers in the lower half; and the bar that comes up once it is
// answered. As Questions.kt. Every kind: Listen, Sound, Blank, Spot, Build, Recall.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t } from "../lang.js";
import { Glyph, PartGlyph, BuildPad, TianZiGe, WritePad, Writing, C } from "../glyph.js";
import { BigButton, IconBtn } from "../widgets.js";
import { padSize } from "./session.js";

// The layout is worked out from the window: draw again when it changes (an iPad turned round).
let resizing = 0;
addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(() => window.model?.refresh(), 80); });

/** How much bigger than on a phone things can be drawn: 1 on a phone or a landscape iPad, up to 1.4. */
export function roomScale() {
  return Math.max(1, Math.min(1.4, innerWidth / 480, innerHeight / 840));
}

// ---------- answer tiles ----------
/** How an answer tile looks once the question is answered. */
export const Mark = Object.freeze({ OPEN: "open", RIGHT: "right", WRONG: "wrong", OUT: "out" });

/** The ink for a glyph on a tile of [mark]. */
export function markInk(m) {
  return m === Mark.RIGHT || m === Mark.WRONG ? "#fff" : m === Mark.OUT ? C.muted : C.ink;
}

/** A sideways shake, played whenever [n] grows (used as a hook). */
export function shaker(model, n) {
  return node => {
    const was = node.__shakes ?? n;
    node.__shakes = n;
    if (n > was && model.motion && node.animate)
      node.animate([{ transform: "translateX(0)" }, { transform: "translateX(9px)" }, { transform: "translateX(-9px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }], { duration: 280 });
  };
}

export function AnswerTile({ mark, name, enabled = true, onClick, style, class: cls, key, children }) {
  return h("button", { key, class: `answer ${mark} ${cls || ""}`, "aria-label": name, disabled: !enabled, onClick, style }, children);
}

/** Four answers, two by two, under the thumbs. */
function Four(s, options, answer, verdict, height, onPick, content) {
  return h("div", { class: "four", key: "four" }, options.map(o => {
    const mark = verdict === null ? Mark.OPEN : o === answer ? Mark.RIGHT : o === s.picked ? Mark.WRONG : Mark.OUT;
    return h(AnswerTile, { key: o, mark, name: o, enabled: verdict === null, style: { height: height + "px" }, onClick: () => { s.picked = o; onPick(o); } },
      content(o, markInk(mark)));
  }));
}

const Ask = (zh, en) => h("div", { class: "ask", key: "ask" }, h("b", null, t(zh, en)), h("span", null, t(en, zh)));

/** A word with [char] left out, its pinyin above and its meaning below. [shown]: fill the gap in. */
export function GapWord(model, word, char, shown, size = 58, hidePinyin = false) {
  const text = [...word.text];
  const py = word.pinyin.split(" ");
  return h("div", { class: "gapword", key: "gap-" + word.text },
    h("div", { class: "row", style: { gap: "8px", alignItems: "flex-end" } }, text.map((x, i) => {
      const gap = x === char;
      return h("div", { key: i, style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" } },
        h("div", { style: { fontSize: Math.max(15, size * .26) + "px", lineHeight: 1.25, minHeight: "1.25em", color: gap ? "var(--sealInk)" : "var(--muted)" } },
          py.length === text.length && !(hidePinyin && gap) ? py[i] : ""),
        h("div", { class: "gapbox" + (gap ? " gap" : ""), style: { width: size + "px", height: size + "px" } },
          !gap || shown ? h(Glyph, { strokes: model.strokes.get(x), size: Math.round(size * .8), ink: gap ? C.sealInk : C.ink })
            : h("span", { style: { fontSize: Math.max(22, size * .4) + "px", color: "var(--sealInk)" } }, "?")));
    })),
    word.english ? h("div", { class: "muted", style: { fontSize: "15px", textAlign: "center" } }, word.english) : null);
}

// ---------- one question ----------
// What a question keeps while it is on screen (the tile picked, the parts placed...). A question that comes back
// later in a round starts afresh: [key] changes with it.
const states = new WeakMap();
let serial = 0;
function stateOf(q, key) {
  let s = states.get(q);
  if (!s || s.key !== key) { s = { key, id: ++serial }; states.set(q, s); }
  return s;
}

/**
 * One question, with its answers in the lower half. [verdict] is null until it is answered; [onAnswer] is called
 * once, with whether it was right the first time. [again]: it was missed before, so writing becomes tracing.
 * [key]: changes when the same question is asked again.
 */
export function QuestionView(model, q, verdict, onAnswer, again = false, key = "") {
  if (!q) return null;
  const s = stateOf(q, key);
  const decide = ok => { if (verdict === null && !s.decided) { s.decided = true; onAnswer(ok); } };
  const k = roomScale();
  let body;
  switch (q.type) {
    case "Listen": {
      if (!s.said) { s.said = true; model.sayInWord(q.char, q.word); }
      const r = Math.round(116 * Math.min(k, 1.2));
      body = [
        h("div", { key: "top", class: "qtop", style: { gap: "20px" } },
          Ask("听一听，是哪个字？", "Listen and pick the character"),
          h("button", { key: "hear", class: "hear pulse", "aria-label": t("再听一遍", "Hear it again"), style: { width: r + "px", height: r + "px" }, onClick: () => model.sayInWord(q.char, q.word) },
            h("div", null, h(Icon, { name: "sound", size: Math.round(r * .4) })))),
        Four(s, q.options, q.char, verdict, Math.round(104 * k), o => decide(o === q.char), (o, ink) => h(Glyph, { strokes: model.strokes.get(o), size: Math.round(76 * k), ink })),
      ];
      break;
    }
    case "Sound": {
      const size = Math.min(Math.round(210 * k), Math.max(120, innerHeight - 160 * k - 330));
      body = [
        h("div", { key: "top", class: "qtop", style: { gap: "16px" } },
          Ask("这个字怎么读？", "How is it read?"),
          h(TianZiGe, { strokes: model.strokes.get(q.char), size, label: q.char })),
        h("div", { key: "sp", style: { height: "16px", flex: "none" } }),
        Four(s, q.options, q.answer, verdict, Math.round(74 * k), o => decide(o === q.answer), (o, ink) => h("span", { style: { fontSize: Math.round(28 * k) + "px", color: ink } }, o)),
      ];
      break;
    }
    case "Blank":
      body = [
        h("div", { key: "top", class: "qtop", style: { gap: "20px" } },
          Ask("空格里是哪个字？", "Which character is missing?"),
          GapWord(model, q.word, q.char, verdict !== null, Math.round(74 * k))),
        Four(s, q.options, q.char, verdict, Math.round(104 * k), o => decide(o === q.char), (o, ink) => h(Glyph, { strokes: model.strokes.get(o), size: Math.round(76 * k), ink })),
      ];
      break;
    case "Spot": body = SpotView(model, q, s, verdict, decide, k); break;
    case "Build": body = BuildView(model, q, s, verdict, decide, k); break;
    case "Recall": body = RecallView(model, q, s, verdict, again, decide, k); break;
    default: body = null;
  }
  return h("div", { class: "qview", key: "q" + s.id }, body);
}

function SpotView(model, q, s, verdict, decide, k) {
  s.found ??= []; s.wrong ??= []; s.shakes ??= 0;
  const total = q.cells.filter(c => c === q.char).length;
  const card = model.repo?.card(q.char);
  if (!s.said) { s.said = true; if (card) model.sayReading(q.char, card.pinyin); }
  // Four rows of three, as big as the room allows (with space for the bar that comes up after).
  const w = Math.min(innerWidth - 36, 420 * k);
  const cellW = Math.floor(Math.min((w - 20) / 3, (innerHeight - 330 - 30) / 4 * 1.12));
  const cellH = Math.round(cellW / 1.12);
  return [
    h("div", { key: "head", class: "row", style: { padding: "6px 0 12px", gap: "14px", flex: "none" } },
      h("div", { class: "gapbox gap", style: { width: "76px", height: "76px", border: "none" } }, h(Glyph, { strokes: model.strokes.get(q.char), size: 62, ink: C.sealInk })),
      h("div", null,
        h("div", { style: { fontSize: "20px", fontWeight: 600 } }, t("找出所有的它", "Find every one like this")),
        h("div", { class: "muted", style: { fontSize: "13px" } }, t("Find every one like this", "找出所有的它")),
        h("div", { style: { fontSize: "17px", color: "var(--sealInk)" } }, `${card?.pinyin ?? ""}　${s.found.length} / ${total}`))),
    h("div", { key: "cells", class: "qtop" },
      h("div", { class: "spotgrid", hook: shaker(model, s.shakes), style: { gridTemplateColumns: `repeat(3, ${cellW}px)` } }, q.cells.map((c, i) => {
        const mark = s.found.includes(i) || verdict !== null && c === q.char ? Mark.RIGHT : s.wrong.includes(i) ? Mark.WRONG : verdict !== null ? Mark.OUT : Mark.OPEN;
        return h(AnswerTile, {
          key: i, mark, name: c, enabled: verdict === null && mark === Mark.OPEN, style: { width: cellW + "px", height: cellH + "px" },
          onClick: () => {
            if (c === q.char) {
              s.found.push(i);
              model.ring(true, s.found.length - 1);
              if (s.found.length === total) decide(s.wrong.length === 0);
            } else { s.wrong.push(i); s.shakes++; model.ring(false); }
            model.refresh();
          },
        }, h(Glyph, { strokes: model.strokes.get(c), size: Math.round(Math.min(90 * k, cellH * .7)), ink: markInk(mark) }));
      }))),
  ];
}

function BuildView(model, q, s, verdict, decide, k) {
  s.placed ??= new Map(); s.misses ??= 0; s.wrong ??= [];   // placed: part -> the tile that filled it
  const strokes = model.strokes.get(q.char);
  const pinyin = model.repo?.card(q.char)?.pinyin ?? "";
  if (!s.said) { s.said = true; model.sayInWord(q.char, q.word); }
  const parts = q.split.parts;
  const done = verdict === false ? new Set(parts.map((_, i) => i)) : new Set(s.placed.keys());
  const used = new Set(s.placed.values());
  const size = Math.min(Math.round(220 * k * k), Math.max(140, innerHeight - 200 * k - 380));
  const tileW = Math.min(420 * k, innerWidth - 36);
  return [
    h("div", { key: "top", class: "qtop", style: { gap: "12px" } },
      h("button", { key: "say", class: "row", style: { gap: "8px", padding: "6px", borderRadius: "14px" }, onClick: () => model.sayInWord(q.char, q.word) },
        h("span", { style: { fontSize: "21px", fontWeight: 600 } }, t(`拼出“${pinyin}”`, `Build “${pinyin}”`)),
        h(Icon, { name: "sound", size: 22, label: t("再听一遍", "Hear it again"), style: { color: "var(--sealInk)" } })),
      h("div", { key: "pad", hook: shaker(model, s.misses) }, h(BuildPad, { strokes, parts: parts.map(p => p.strokes), done, size })),
      q.word ? GapWord(model, q.word, q.char, verdict !== null, Math.round(40 * k)) : null),
    h("div", { key: "sp", style: { height: "14px", flex: "none" } }),
    h("div", { key: "tiles", class: "buildgrid", style: { width: tileW + "px" } }, q.tiles.map((tile, i) => {
      const isUsed = used.has(i);
      const mark = s.wrong.includes(i) ? Mark.WRONG : isUsed || verdict !== null ? Mark.OUT : Mark.OPEN;
      return h(AnswerTile, {
        key: i, mark, name: tile.part, enabled: verdict === null && !isUsed && !s.wrong.includes(i), style: { height: Math.round(80 * k) + "px" },
        onClick: () => {
          const slot = parts.findIndex((p, j) => !s.placed.has(j) && p.name === tile.part);
          if (slot < 0) { s.misses++; s.wrong.push(i); model.ring(false); } else {
            s.placed.set(slot, i);
            model.ring(true, s.placed.size - 1);
            if (s.placed.size === parts.length) decide(s.misses === 0);
          }
          model.refresh();
        },
      }, isUsed ? null : h(PartGlyph, { strokes: model.strokes.get(tile.host), which: tile.strokes, size: Math.round(58 * k), ink: markInk(mark) }));
    })),
  ];
}

function RecallView(model, q, s, verdict, again, decide, k) {
  const strokes = model.strokes.get(q.char);
  // The strokes may come in after the first drawing: start the writing again with them.
  if (!s.writing || (s.writing.strokes.length !== strokes.length && s.writing.done === 0)) s.writing = new Writing(strokes);
  const w = s.writing;
  if (!s.said) { s.said = true; model.sayInWord(q.char, q.word); }
  if (verdict === false && !s.shown) { s.shown = true; model.drawStrokes(q.char); }
  const play = verdict !== null && model.strokePlay?.char === q.char ? model.strokePlay : null;
  const size = padSize(q.word ? 400 : 340, Math.round(320 * k * 1.15));
  return [
    h("div", { key: "top", class: "qtop", style: { gap: "12px" } },
      h("div", { key: "ask", style: { fontSize: "20px", fontWeight: 600 } }, again ? t("照着描一遍", "Trace it once") : t("写出这个字", "Write the character")),
      q.word ? GapWord(model, q.word, q.char, false, Math.round(44 * k)) : h("div", { key: "py", style: { fontSize: "26px", color: "var(--sealInk)" } }, model.repo?.card(q.char)?.pinyin ?? ""),
      verdict === false ? h(TianZiGe, { key: "show", strokes, play, size })
        : h(WritePad, { key: "pad", writing: w, outline: again, size, onStroke: () => { }, onFinish: () => decide(again || w.good) })),
    verdict === null && !again
      ? h("button", { key: "cant", class: "textbtn", onClick: () => decide(false) }, t("不会写，教我", "I can’t, show me"))
      : null,
  ];
}

// ---------- after the answer ----------
/** What comes up from below once a question is answered. [onNext] is used after a wrong answer. */
export function Feedback(model, q, ok, onNext) {
  const card = model.repo?.card(q.char);
  if (!card) return null;
  const word = q.word ?? card.words[0] ?? null;
  return h("div", { key: "feedback-" + q.char + ok, class: "feedback " + (ok ? "ok" : "no") },
    h("div", { class: "row", style: { gap: "14px", width: "100%", maxWidth: "520px" } },
      h(Glyph, { strokes: model.strokes.get(q.char), size: 62, ink: ok ? C.jadeInk : C.amberInk }),
      h("div", { class: "grow" },
        h("div", { style: { fontSize: "20px", fontWeight: 600, color: ok ? "var(--jadeInk)" : "var(--amberInk)" } },
          ok ? t(`对了！　${card.pinyin}`, `Right!  ${card.pinyin}`) : t(`是这个字　${card.pinyin}`, `It is this one:  ${card.pinyin}`),
          card.meanings[0] ? h("span", { lang: "en", style: { fontSize: "16px", fontWeight: 400, paddingLeft: "10px" } }, card.meanings[0]) : null),
        word ? h("div", { style: { fontSize: "15px", lineHeight: 1.35 } }, `${word.text}　${word.pinyin}　${word.english}`) : null),
      ok ? null : h(IconBtn, { icon: "search", label: t("看看这个字", "Look at this character"), tint: C.amberInk, onClick: () => model.openChar(q.char) })),
    ok ? null : h(BigButton, { zh: "记住了，继续", en: "Continue", fill: C.amber, style: { maxWidth: "520px" }, onClick: onNext }));
}
