// Today's review, or the lesson with its quiz: one thing at a time, no tabs. As Session.kt.
// Also the pieces the detail page shares: the reading, the stroke caption, the words, the writing practice.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, count, strokeLabel, Lang } from "../lang.js";
import { TianZiGe, WritePad, HandGlyph, Seal, Writing, C, usingPen, penIdle } from "../glyph.js";
import { BigButton, IconBtn, Tool, Seg } from "../widgets.js";
import { Beads } from "./today.js";
import { QuestionView } from "./questions.js";
import { HookPanel } from "./parts.js";
import { askExport } from "../export.js";
import { isSegment, isNewDone } from "../model.js";
import { View, StudyEngine } from "../../core/studyEngine.js";
import { Pinyin } from "../../core/pinyin.js";
import { Kind } from "../../core/quiz.js";

/** State a screen keeps for itself, by key, while it is open. */
export function local(model, key, init) {
  model.locals = model.locals || new Map();
  if (!model.locals.has(key)) model.locals.set(key, init());
  return model.locals.get(key);
}

/** How big a 田字格 can be in the space left. */
export function padSize(reserveH = 360, maxW = 560, reserveW = 48) {
  return Math.max(220, Math.floor(Math.min(innerWidth - reserveW, innerHeight - reserveH, maxW)));
}

const nextType = n => n?.type ?? n?.constructor?.name ?? n;   // NextStep as the core gives it
const isLesson = n => nextType(n) === "Lesson" || (n && "step" in n);
const is = (n, name) => nextType(n) === name || n === name;

export function SessionScreen(model) {
  const ui = model.ui;
  const learning = ui.view === View.NEW;
  const n = ui.next;
  const progress = isLesson(n) ? `${ui.freshDone + ui.freshStudied + 1}/${ui.freshSize}` : learning ? `${ui.freshDone}/${ui.freshSize}` : `${ui.queueDone}/${ui.queueSize}`;
  return h("div", { style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", minHeight: 0 } },
    h("div", { class: "row", style: { width: "100%", padding: "4px 8px", gap: "6px" } },
      h(IconBtn, { icon: "close", label: t("退出", "Leave"), onClick: () => model.back() }),
      h("div", { class: "grow" },
        // A new char fills half its bar when studied, the rest when it passes the quiz.
        learning ? Beads(ui.freshDone + ui.freshStudied / 2, ui.freshSize, C.jade, C.line, 1) : Beads(ui.queueDone, ui.queueSize, C.seal, C.line)),
      h("div", { class: "muted", style: { minWidth: "52px", textAlign: "center", fontSize: "15px" } }, progress),
      model.canUndo ? h(IconBtn, { icon: "undo", label: t("撤销上一个回答", "Take back the last answer"), onClick: () => model.undoAnswer() }) : h("div", { style: { width: "48px" } })),
    h("div", { style: { flex: 1, width: "100%", maxWidth: "640px", display: "flex", flexDirection: "column", minHeight: 0 } },
      model.checked && (is(n, "ShowAnswer") || is(n, "Answer")) ? Checked(model, ui)
        : isLesson(n) ? Lesson(model, ui, n.step) : Flashcards(model, ui)));
}

// ---------- answers the app checks ----------
/** The same review with a question instead of a card, so 记得 is not just a matter of opinion. */
function Checked(model, ui) {
  const char = ui.card.char;
  const st = local(model, "checked:" + char + ":" + ui.queueDone, () => {
    const m = model.quiz();
    const kinds = [Kind.LISTEN, Kind.BLANK, Kind.SOUND].sort(() => Math.random() - 0.5);
    let q = null;
    for (const k of kinds) { q = m.make(char, k); if (q) break; }
    return { q: q ?? m.make(char, Kind.SOUND), verdict: null };
  });
  return h("div", { key: "checked-" + char, style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0, paddingBottom: "14px" } },
    QuestionView(model, st.q, st.verdict, ok => {
      st.verdict = ok;
      model.ring(ok, ui.queueDone % StudyEngine.SEGMENT);
      model.notePlay(p => p.answered(char, ok, model.today()));
      model.act(e => e.reveal());   // reads it aloud
      setTimeout(() => { model.answer(ok); if (!ok) model.act(e => e.playStrokes()); }, ok ? 1200 : 1500);
    }));
}

// ---------- flashcards ----------
/** Tap to turn the card; then swipe right for 记得, left for 没记住, or use the buttons. */
function Flashcards(model, ui) {
  const card = ui.card;
  const asked = is(ui.next, "Answer");
  const fx = local(model, "card", () => ({ char: null, busy: false, verdict: null }));
  if (fx.char !== card.char || ui.hidden && fx.shown) { fx.char = card.char; fx.busy = false; fx.verdict = null; fx.fresh = true; }
  fx.shown = !ui.hidden;
  const more = ui.view === View.NEW ? ui.freshSize - ui.freshDone - 1 : ui.queueSize - ui.queueDone - 1;

  function decide(ok) {
    if (fx.busy || !asked) return;
    fx.busy = true; fx.verdict = ok;
    model.refresh();
    const el = document.getElementById("flashcard");
    const go = () => {
      model.answer(ok);
      if (!ok) { fx.verdict = null; fx.busy = false; model.act(e => e.playStrokes()); }
    };
    if (!el || !model.motion) { go(); return; }
    setTimeout(() => {
      if (!ok) { el.style.transition = "transform .16s"; el.style.transform = ""; setTimeout(go, 160); return; }
      el.style.transition = "transform .23s ease-in";
      el.style.transform = `translateX(${el.offsetWidth * 1.35}px) rotate(9deg)`;
      setTimeout(go, 230);
    }, 320);
  }

  // Dragging the card sideways, straight on the node, so it follows the finger without a redraw.
  const drag = node => {
    let start = null, x = 0, last = 0, lastT = 0, v = 0;
    node.addEventListener("pointerdown", e => {
      if (!fx.shown || fx.busy || !is(model.ui.next, "Answer")) return;
      start = e.clientX; x = 0; last = e.clientX; lastT = e.timeStamp; v = 0;
      node.style.transition = "none";
    });
    node.addEventListener("pointermove", e => {
      if (start === null) return;
      x = e.clientX - start;
      if (Math.abs(x) > 6) node.setPointerCapture?.(e.pointerId);
      v = (e.clientX - last) / Math.max(1, e.timeStamp - lastT) * 1000; last = e.clientX; lastT = e.timeStamp;
      node.style.transform = `translateX(${x}px) rotate(${x / node.offsetWidth * 9}deg)`;
      const lean = x / (node.offsetWidth * .28);
      const stamp = node.querySelector(".verdict");
      if (stamp) { stamp.style.opacity = Math.max(0, Math.min(1, Math.abs(lean) - .15)) * .8; stamp.dataset.ok = lean > 0; }
    });
    const up = () => {
      if (start === null) return;
      start = null;
      const w = node.offsetWidth;
      if (Math.abs(x) > w * .28 || (Math.abs(v) > 1400 && v * x > 0)) { decide(x > 0); return; }
      node.style.transition = "transform .25s cubic-bezier(.3,1.4,.5,1)"; node.style.transform = "";
      const stamp = node.querySelector(".verdict"); if (stamp && fx.verdict === null) stamp.style.opacity = 0;
    };
    node.addEventListener("pointerup", up);
    node.addEventListener("pointercancel", up);
  };

  const ok = fx.verdict;
  const stampChar = ok === false ? "再" : "会";
  const pile = [];
  for (let k = Math.min(more, 2); k >= 1; k--) pile.push(h("div", { key: "pile" + k, class: "cardface", style: { position: "absolute", inset: 0, transform: `translateY(${9 * k}px) scaleX(${1 - .05 * k})`, opacity: k === 1 ? .75 : .45 } }));
  return [
    h("div", { key: "deck", style: { flex: 1, position: "relative", margin: "10px 18px", minHeight: 0 } },
      pile,
      h("div", {
        key: "card-" + card.char, id: "flashcard", class: "cardface" + (fx.fresh && model.motion ? " rise" : ""), ref: drag,
        role: ui.hidden ? "button" : null, "aria-label": ui.hidden ? t("看答案", "Show answer") : null,
        style: { position: "absolute", inset: 0, touchAction: "pan-y", overflow: "hidden" },
        onClick: () => { if (model.ui.hidden) model.act(e => e.reveal()); },
      },
        h("div", { key: ui.hidden ? "front" : "back", class: ui.hidden ? "face" : "face flip", style: { position: "absolute", inset: 0 } },
          ui.hidden ? Front(model, card) : Back(model, ui)),
        h(Seal, {
          key: "verdict", class: "verdict" + (ok !== null ? " press" : ""), glyphs: [model.strokes.get(stampChar)], size: 140,
          color: ok === false ? C.amber : C.seal, angle: ok === false ? 10 : -12,
          style: { position: "absolute", top: "44px", left: "calc(50% - 70px)", opacity: ok !== null ? 1 : 0, pointerEvents: "none" },
        }))),
    h("div", { key: "buttons", class: "row", style: { padding: "14px 18px", gap: "12px" } }, Buttons(model, ui, card, decide, fx.busy)),
  ].map(x => (fx.fresh = false, x));
}

function Buttons(model, ui, card, decide, busy) {
  const n = ui.next;
  if (is(n, "ShowAnswer")) return h(BigButton, { zh: "看答案", en: "Show answer", onClick: () => model.act(e => e.reveal()) });
  if (is(n, "Answer")) return [
    h(BigButton, { key: "no", zh: "没记住", en: "Forgot", fill: C.amberSoft, ink: C.amberInk, enabled: !busy, onClick: () => decide(false) }),
    h(BigButton, { key: "yes", zh: "记得", en: "Remember", fill: C.jade, enabled: !busy, onClick: () => decide(true) }),
  ];
  if (is(n, "AfterForgot")) return [
    h(BigButton, { key: "w", zh: "写一写", en: "Write it", fill: C.sealSoft, ink: C.sealInk, onClick: () => model.open({ type: "write", char: card.char }) }),
    h(BigButton, { key: "n", zh: "下一个", en: "Next", onClick: () => model.act(e => e.advance()) }),
  ];
  if (is(n, "Studied")) return h(BigButton, { zh: "下一个", en: "Next", onClick: () => model.act(e => e.advance()) });
  return h("div", { style: { height: "62px" } });   // between two cards
}

function Front(model, card) {
  return h("div", { style: { height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-evenly", padding: "20px" } },
    h("div", { class: "muted", style: { fontSize: "18px" } }, t("这个字怎么读？", "How is it read?")),
    h(TianZiGe, { strokes: model.strokes.get(card.char), size: padSize(400, 340), label: card.char }),
    h("div", { class: "muted", style: { fontSize: "16px" } }, t("先自己读出来，再点卡片翻面", "Say it yourself, then tap to turn the card")));
}

function Back(model, ui) {
  const card = ui.card;
  const play = model.strokePlay?.char === card.char ? model.strokePlay : null;
  return h("div", { class: "scroll", style: { height: "100%", padding: "16px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" } },
    Reading(model, card, true),
    h(TianZiGe, { strokes: model.strokes.get(card.char), play, size: Math.min(260, padSize(560, 260)), label: t("笔顺", "Stroke order"), onClick: () => model.act(e => e.playStrokes()) }),
    StrokeCaption(model, card.char),
    Hook(model, card),
    WordList(model, card, true, true));
}

/** 怎么记 inside a card, above the words. */
function Hook(model, card) {
  const panel = HookPanel(model, card);
  return panel ? h("div", { class: "incard", style: { width: "100%" } }, panel) : null;
}

// ---------- pieces shared with the detail page ----------
/** Pinyin, its spelling with the part being said lit up, and the other readings. */
export function Reading(model, card, current) {
  const sp = current ? model.speaking : {};
  const at = card.readings[sp.reading] ? sp.reading : 0;
  const py = card.readings[at];
  const parts = Pinyin.split(py);
  return h("div", { style: { display: "flex", flexDirection: "column", alignItems: "center" } },
    h("button", { class: "row", style: { gap: "8px", padding: "0 12px", borderRadius: "14px", color: "var(--sealInk)" }, "aria-label": t("读", "Read aloud"),
      onClick: e => { e.stopPropagation(); model.act(x => x.speakChar()); } },
      h("span", { style: { fontSize: "40px", lineHeight: 1.2 } }, py), h(Icon, { name: "sound", size: 24 })),
    parts ? h("div", { class: "row", style: { gap: "2px" } }, [...parts.map(p => p.label), py].map((label, k) => [
      k > 0 ? h("span", { class: "muted", style: { padding: "0 3px", fontSize: "15px" } }, k === parts.length ? "→" : "+") : null,
      h("span", { style: { fontSize: "20px", padding: "1px 7px", borderRadius: "8px", background: sp.spellPart === k ? "var(--seal)" : "transparent", color: sp.spellPart === k ? "#fff" : "var(--ink)" } }, label),
    ])) : Pinyin.kind(py) === Pinyin.Kind.WHOLE ? h("div", { class: "muted small" }, t("整体认读", "Read as a whole")) : null,
    // The line keeps its height while a reading without a meaning is said.
    card.meanings.some(m => m) ? h("div", { class: "meaning", lang: "en" }, card.meanings[at] || "\u00a0") : null,
    card.others.length ? h("div", { class: "row", style: { gap: "2px", flexWrap: "wrap", justifyContent: "center" } }, h("span", { class: "muted small" }, t("也读", "Also")),
      card.others.map((r, k) => h("button", { style: { padding: "8px 10px", fontSize: "19px", color: "var(--sealInk)" }, onClick: e => { e.stopPropagation(); model.speakReadings([k + 1]); } },
        r, card.meanings[k + 1] ? h("span", { class: "muted", lang: "en", style: { fontSize: "15px", paddingLeft: "6px" } }, card.meanings[k + 1]) : null))) : null);
}

export function StrokeCaption(model, char) {
  const play = model.strokePlay;
  if (!play || play.char !== char) return null;
  return h("div", { style: { fontSize: Lang.english ? "16px" : "19px", fontWeight: 600, textAlign: "center", color: play.finished ? "var(--muted)" : "var(--sealInk)" } },
    play.finished || !play.names.length ? t(`共 ${play.count} 笔`, count(play.count, "stroke")) : `${play.current + 1}　${strokeLabel(play.names[play.current])}`);
}

/**
 * The common words as rows to tap; the one being read lights up and scrolls into view.
 * twoCols: side by side where there is room (one column on a phone), so a card needs less scrolling.
 */
export function WordList(model, card, current, twoCols = false) {
  let n = 0;
  return h("div", { class: twoCols ? "words two" : "words" }, card.groups.map((group, gi) => [
    card.others.length ? h("div", { class: "reading", style: { padding: "8px 10px 0", fontSize: "16px", color: "var(--sealInk)" } },
      card.readings[gi], card.meanings[gi] ? h("span", { class: "muted", lang: "en", style: { fontSize: "14px", paddingLeft: "8px" } }, card.meanings[gi]) : null) : null,
    group.map(w => {
      const k = n++;
      const on = current && model.speaking.word === k;
      return h("button", {
        key: "w" + k, class: "row", style: { width: "100%", textAlign: "left", padding: "8px 10px", borderRadius: "14px", background: on ? "var(--sealSoft)" : "transparent", gap: "12px" },
        hook: node => { if (on) node.scrollIntoView({ block: "nearest", behavior: "smooth" }); },
        onClick: e => { e.stopPropagation(); model.act(x => x.speakWord(k)); },
      },
        h("span", { style: { minWidth: "90px", fontSize: "26px", lineHeight: 1.25 } }, [...w.text].map(x => h("span", { style: { color: x === card.char ? "var(--sealInk)" : "var(--ink)" } }, x))),
        h("div", { class: "grow" }, h("div", { style: { fontSize: "16px" } }, w.pinyin), w.english ? h("div", { class: "muted", style: { fontSize: "14px" } }, w.english) : null));
    }),
  ]));
}

// ---------- the lesson ----------
function Lesson(model, ui, step) {
  const card = ui.card;
  const written = local(model, "written", () => ({}));
  const steps = [t("听一听", "Listen"), t("写一写", "Write"), t("读词组", "Words")];
  const [zh, en] = step === 0 ? ["看笔顺，写一写", "Next: write it"] : step === 1 ? ["读词组", "Next: words"] : ["学好了", "Got it"];
  const strokes = model.strokes.get(card.char);
  return [
    h("div", { key: "steps", class: "row between", style: { padding: "10px 24px" } }, steps.map((name, k) =>
      h("div", { key: k, class: "row", style: { gap: "8px" } },
        h("div", { style: { width: "30px", height: "30px", borderRadius: "50%", background: k <= step ? "var(--jade)" : "var(--line)", display: "flex", alignItems: "center", justifyContent: "center", color: k === step ? "#fff" : "var(--muted)", fontWeight: 700, fontSize: "14px" } },
          k < step ? h(Icon, { name: "check", size: 18, style: { color: "#fff" } }) : k + 1),
        h("span", { style: { fontSize: "16px", color: k === step ? "var(--ink)" : "var(--muted)", fontWeight: k === step ? 600 : 400 } }, name)))),
    h("div", { key: "lesson-" + card.char + "-" + step, class: "cardface" + (step === 1 ? "" : " scroll"),
      style: { flex: 1, margin: "0 18px", padding: "18px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: step === 2 ? "flex-start" : "center", gap: "14px", minHeight: 0 } },
      step === 0 ? [
        Reading(model, card, true),
        h(TianZiGe, { strokes, size: padSize(430, 420), onClick: () => model.act(e => e.speakChar()) }),
        h("div", { class: "muted" }, t("点字再听一遍，跟着读", "Tap to hear it again, and say it too")),
      ] : step === 1 ? Practice(model, card, true, () => { written[card.char] = true; model.refresh(); }, 470)
        : [
          h("div", { class: "row", style: { gap: "14px" } },
            h(TianZiGe, { strokes, size: 70 }),
            h("span", { style: { fontSize: "32px", color: "var(--sealInk)" } }, card.pinyin),
            card.meanings[0] ? h("span", { class: "meaning", lang: "en" }, card.meanings[0]) : null,
            h(IconBtn, { icon: "replay", label: t("再读一遍", "Read again"), tint: "var(--sealInk)", onClick: () => model.act(e => e.readWords()) })),
          Hook(model, card),
          WordList(model, card, true, true),
        ]),
    h("div", { key: "go", style: { padding: "14px 18px" } },
      h(BigButton, { zh, en, fill: step === 1 && !written[card.char] ? C.jadeSoft : C.jade, ink: step === 1 && !written[card.char] ? C.jadeInk : "#fff", onClick: () => model.act(e => e.advance()) })),
  ];
}

/** How far the writing of a character has got; made anew when its strokes have come in. */
function practiceState(model, card) {
  const strokes = model.strokes.get(card.char);
  return local(model, "practice:" + card.char + ":" + strokes.length, () => ({ writing: new Writing(strokes), memory: false, own: false }));
}

/** Watch the stroke order, then write over it; free practice also offers writing from memory. */
export function Practice(model, card, guided, onWritten, reserveH = 420) {
  const strokes = model.strokes.get(card.char);
  const st = practiceState(model, card);
  const w = st.writing;
  const play = model.strokePlay?.char === card.char && !model.strokePlay.finished ? model.strokePlay : null;
  const size = padSize(reserveH, 520);
  const caption = play ? (play.names.length ? t(`第 ${play.current + 1} 笔　`, `${play.current + 1}　`) + strokeLabel(play.names[play.current]) : t(`第 ${play.current + 1} 笔`, `Stroke ${play.current + 1}`))
    : w.finished ? (w.mistakes === 0 ? t("一笔都没错，真棒！", "Not one slip. Great!") : t("写好了！", "Well done!"))
      : w.missesHere >= 2 ? t("跟着红笔写：", "Follow the red: ") + strokeLabel(card.strokeNames[w.done] ?? "")
        : w.missesHere === 1 ? t("再试一次：", "Try again: ") + strokeLabel(card.strokeNames[w.done] ?? "")
          : usingPen() ? t(`用笔写：第 ${w.done + 1} 笔`, `With the pencil: stroke ${w.done + 1}`) : t(`用手指写：第 ${w.done + 1} 笔`, `Use your finger: stroke ${w.done + 1}`);
  return [
    guided ? null : h(Seg, { key: "mode", style: { width: "min(100%, 360px)" }, items: [[false, t("描红", "Trace")], [true, t("默写", "Recall")]], value: st.memory,
      onChange: v => { st.memory = v; w.restart(); st.own = false; model.stopPlaying(); } }),
    h("div", { key: "caption", style: { fontSize: Lang.english ? "17px" : "20px", fontWeight: 600, textAlign: "center", minHeight: "28px", color: play || w.missesHere > 0 ? "var(--sealInk)" : "var(--ink)" } }, caption),
    h("div", { key: "square", class: "square", style: { position: "relative", width: size + "px", height: size + "px", flex: "none" } },
      play ? h(TianZiGe, { key: "play", strokes, play, size })
        : st.own && w.finished ? h(HandGlyph, { key: "own", hand: w.hand(), size, pad: true })
          : h(WritePad, {
            key: "pad", writing: w, outline: !st.memory, size,
            onStroke: i => { const name = card.strokeNames[i]; if (name) model.sayStrokeName(name); model.refresh(); },
            onFinish: () => { model.act(e => e.notePart("strokes")); onWritten?.(w.mistakes); model.refresh(); },
            onMiss: () => model.refresh(),
          }),
      w.finished && !play && !st.own ? h(Seal, { key: "good", class: "press", glyphs: [model.strokes.get("好")], size: Math.round(size * .24), style: { position: "absolute", right: "4%", bottom: "4%" } }) : null),
    h("div", { key: "tools", class: "row", style: { gap: "18px", justifyContent: "center" } },
      h(Tool, { icon: "play", name: t("看笔顺", "Strokes"), active: !!play, onClick: () => { w.restart(); st.own = false; model.act(e => e.playStrokes()); } }),
      h(Tool, { icon: "replay", name: t("重写", "Start over"), onClick: () => { st.own = false; model.stopPlaying(); w.restart(); model.refresh(); } }),
      w.finished ? h(Tool, { icon: "brush", name: t("我写的", "Mine"), active: st.own, onClick: () => { st.own = !st.own; model.refresh(); } }) : null,
      guided ? null : h(Tool, { icon: "sound", name: t("读音", "Sound"), onClick: () => model.act(e => e.speakChar()) })),
  ];
}

/** Start the writing of a character afresh: what was written the last time is not kept. */
function freshPractice(model, char) {
  for (const k of [...(model.locals?.keys() ?? [])]) if (k.startsWith(`practice:${char}:`)) model.locals.delete(k);
}

/** The write screen moves to the next (d = 1) or previous (-1) character of its list; false at either end. */
function turnWrite(model, route, d) {
  const to = route.page + d;
  if (!route.list || to < 0 || to >= route.list.length) return false;
  const index = route.list[to];
  route.memory = practiceState(model, model.repo.card(route.char)).memory;   // 默写 stays 默写
  route.page = to; route.dir = d; route.char = model.repo.cards[index].char;
  freshPractice(model, route.char);
  // The detail page underneath follows, so going back lands on this character.
  if (route.from) { route.from.page = to; route.from.shown = to; }
  model.act(e => e.go(index));
  return true;
}

/**
 * Writing practice for one character. Opened from a list (the library, a family, the forgotten ones), a swipe
 * left or right outside the square (on it too, once it is written), the arrows at the top or the arrow keys go on
 * to the next or previous one.
 */
export function WriteScreen(model, route) {
  const card = model.repo?.card(route.char);
  if (!card) return null;
  if (!route.started) { route.started = true; freshPractice(model, card.char); }
  const n = route.list?.length ?? 1, many = n > 1;
  const turn = d => {
    if (route.busy) return;
    const body = document.getElementById("writebody");
    if (!many || route.page + d < 0 || route.page + d >= n) return;
    if (!body || !model.motion) { turnWrite(model, route, d); return; }
    leave(body, route, d, model);
  };
  route.turn = turn;
  const st = practiceState(model, card), w = st.writing;
  if (!st.begun) { st.begun = true; if (route.memory) st.memory = true; }
  return h("div", { style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } },
    h("div", { class: "row", style: { padding: "4px 8px", gap: "4px" } },
      h(IconBtn, { icon: "back", label: t("返回", "Back"), onClick: () => model.back() }),
      h("div", { class: "grow writetitle" }, t("写字", "Write")),
      many ? [
        h(IconBtn, { key: "prev", icon: "left", label: t("上一个", "Previous"), disabled: route.page === 0, onClick: () => turn(-1) }),
        h("div", { key: "count", class: "muted", style: { fontSize: "15px", minWidth: "64px", textAlign: "center" } }, `${route.page + 1} / ${n}`),
        h(IconBtn, { key: "next", icon: "right", label: t("下一个", "Next"), disabled: route.page === n - 1, onClick: () => turn(1) }),
      ] : null,
      h("div", { class: "writename" }, h("div", null, card.pinyin), card.meanings[0] ? h("div", { lang: "en" }, card.meanings[0]) : null)),
    h("div", { class: "writeswipe", ref: node => setupWriteSwipe(node, route, model) },
      h("div", { key: "write-" + card.char, id: "writebody", class: "writebody" + (route.dir > 0 ? " from-right" : route.dir < 0 ? " from-left" : "") },
        Practice(model, card, false, null, many ? 360 : 330),
        many ? h("div", { key: "hint", class: "muted", style: { fontSize: "14px", textAlign: "center" } }, w.finished ? t("左右滑动，换上一个或下一个字", "Swipe left or right for the next or previous character")
          : t("在格子外面左右滑动，换上一个或下一个字", "Swipe left or right outside the square for the next or previous character")) : null)));
}

/** Slide the character out to one side, then bring in its neighbour from the other. */
function leave(body, route, d, model, from = 0) {
  route.busy = true;
  const w = body.parentNode.offsetWidth;
  body.style.animation = "none";
  body.style.transition = "none";
  body.style.transform = `translateX(${from}px)`;
  body.offsetWidth;   // apply the start before the transition
  body.style.transition = "transform .16s ease-in, opacity .16s ease-in";
  body.style.transform = `translateX(${-d * w * 0.45}px)`;
  body.style.opacity = "0";
  setTimeout(() => { route.busy = false; if (model.top === route) turnWrite(model, route, d); }, 160);
}

/**
 * A finger (or the pencil) dragging sideways moves on to the neighbouring character: anywhere outside the square,
 * and on it too once the character is finished. A palm resting while the pencil writes is left alone.
 */
function setupWriteSwipe(node, route, model) {
  let start = null, dx = 0, lock = false, last = 0, lastT = 0, v = 0, moved = false;
  const body = () => node.firstChild;
  const can = d => route.list && route.page + d >= 0 && route.page + d < route.list.length;
  node.addEventListener("pointerdown", e => {
    moved = false;
    if (!route.list || route.list.length < 2 || route.busy || e.button > 0) return;
    // On the square a drag is a stroke, until the character is finished (or only being shown).
    const pad = e.target.closest?.(".square")?.querySelector(".writepad");
    if (pad && !pad.__p.writing.finished) return;
    if (e.pointerType === "touch" && penIdle() < 700) return;
    start = [e.clientX, e.clientY]; dx = 0; lock = false; last = e.clientX; lastT = e.timeStamp; v = 0;
  });
  node.addEventListener("pointermove", e => {
    if (!start) return;
    const x = e.clientX - start[0], y = e.clientY - start[1];
    if (!lock) {
      if (Math.hypot(x, y) < 10) return;
      if (Math.abs(x) < Math.abs(y) * 1.2) { start = null; return; }
      lock = true;
      try { node.setPointerCapture(e.pointerId); } catch { }
    }
    moved = true;
    // Past the first or last character it only gives a little.
    dx = can(x < 0 ? 1 : -1) ? x : x / 4;
    v = (e.clientX - last) / Math.max(1, e.timeStamp - lastT) * 1000; last = e.clientX; lastT = e.timeStamp;
    const b = body();
    b.style.animation = "none"; b.style.transition = "none";
    b.style.transform = `translateX(${dx}px)`;
  });
  const up = e => {
    if (!start) return;
    start = null;
    if (!lock) return;
    if (e.type === "pointercancel") { dx = 0; v = 0; }
    const w = node.offsetWidth;
    const d = dx < -w * .18 || (v < -500 && dx < -20) ? 1 : dx > w * .18 || (v > 500 && dx > 20) ? -1 : 0;
    const b = body();
    if (d && can(d)) {
      if (model.motion) leave(b, route, d, model, dx); else turnWrite(model, route, d);
      return;
    }
    b.style.transition = "transform .22s ease-out";
    b.style.transform = "";
  };
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", up);
  // A drag is not a tap on what it started on.
  node.addEventListener("click", e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}

// ---------- celebration ----------
export function CelebrationScreen(model, c) {
  const seg = isSegment(c), fresh = isNewDone(c);
  const [zh, en] = seg ? [`第 ${c.part} 段完成`, `Part ${c.part} done`] : fresh ? [`${c.count} 个新字都学会了`, `${c.count} new characters learned`] : [`今天的 ${c.count} 个字都复习完了`, `All ${c.count} reviewed today`];
  const note = seg ? t(`已经复习 ${c.done} 个，还有 ${c.left} 个`, `${c.done} done, ${c.left} to go`) : fresh ? t("明天开始复习它们", "Their reviews start tomorrow") : t("明天再来！", "See you tomorrow!");
  const n = fresh ? StudyEngine.NEW_PER_DAY : StudyEngine.EXTRA_REVIEW;
  return h("div", { class: "screen enter", key: "celebrate", style: { zIndex: 30, alignItems: "center" } },
    model.motion ? Confetti() : null,
    h("div", { style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "10px", padding: "24px", textAlign: "center" } },
      h(Seal, { class: "press", glyphs: [model.strokes.get("真"), model.strokes.get("好")], size: 180 }),
      h("div", { style: { height: "18px" } }),
      h("div", { style: { fontSize: "28px", fontWeight: 700 } }, t(zh, en)),
      h("div", { class: "muted" }, t(en, zh)),
      h("div", { class: "muted", style: { fontSize: "18px" } }, note)),
    h("div", { style: { width: "min(100% - 48px, 560px)", display: "flex", flexDirection: "column", gap: "10px", paddingBottom: "24px" } },
      seg ? [
        h(BigButton, { key: "c", zh: "继续", en: "Continue", onClick: () => model.continueCelebration() }),
        h(BigButton, { key: "b", zh: "休息一下", en: "Take a break", fill: C.card, ink: C.ink, onClick: () => { model.celebration = null; model.back(); } }),
      ] : [
        h(BigButton, { key: "d", zh: "完成", en: "Done", onClick: () => { model.celebration = null; model.back(); askExport(model); } }),
        h(BigButton, { key: "m", zh: `再来 ${n} 个`, en: `${n} more`, fill: C.card, ink: C.ink, onClick: () => model.moreCelebration() }),
      ]));
}

/** Scraps of red and gold paper, once. */
export function Confetti() {
  return h("canvas", {
    key: "confetti", style: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" },
    ref: node => {
      const k = devicePixelRatio || 1, W = node.offsetWidth, H = node.offsetHeight;
      node.width = W * k; node.height = H * k;
      const ctx = node.getContext("2d"); ctx.scale(k, k);
      const colors = ["#C8371F", "#E0A030", "#D8492F", "#F2C14E", "#2F7D57"];
      const bits = Array.from({ length: 90 }, () => ({ x: Math.random() * W, y: -20 - Math.random() * H * .4, vx: (Math.random() - .5) * 120, vy: 140 + Math.random() * 220, r: Math.random() * 6, vr: (Math.random() - .5) * 8, w: 6 + Math.random() * 8, h: 4 + Math.random() * 6, c: colors[Math.floor(Math.random() * colors.length)] }));
      let t0 = performance.now();
      const frame = now => {
        const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
        ctx.clearRect(0, 0, W, H);
        let alive = false;
        for (const b of bits) {
          b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; b.vy += 60 * dt;
          if (b.y < H + 20) alive = true;
          ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
        }
        if (alive && node.isConnected) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
  });
}
