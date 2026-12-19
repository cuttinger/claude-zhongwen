// The games that are not rounds of questions: 连连看, 听写本 and 拔河. As Games.kt.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, count } from "../lang.js";
import { Glyph, HandGlyph, TianZiGe, WritePad, Writing, Seal, C } from "../glyph.js";
import { BigButton, IconBtn, Tool } from "../widgets.js";
import { Game, DictationState, DuelState } from "../model.js";
import { PlayLog } from "../../core/playLog.js";
import { Beads } from "./today.js";
import { padSize } from "./session.js";
import { GameOver } from "./play.js";
import { GapWord, AnswerTile, Mark, markInk, shaker, roomScale } from "./questions.js";

// ---------- 连连看 ----------
/** Characters and readings, six pairs; a right pair is read aloud and leaves the table. */
export function MatchScreen(model, route) {
  const st = route.state;
  if (st.finished) {
    const stars = st.mistakes === 0 ? 3 : st.mistakes <= 2 ? 2 : 1;
    const full = st.chars.length === 6;
    const secs = Math.floor(st.seconds);
    if (!st.saved) {
      st.saved = true;
      st.best = model.play.bestMatch;   // the record before this game
      model.notePlay(p => {
        p.won(Game.MATCH.id, stars);
        if (full && (p.bestMatch === 0 || st.seconds < p.bestMatch)) p.bestMatch = Math.max(1, secs);
      });
    }
    const best = st.best;
    return GameOver(model, stars, t(`用了 ${secs} 秒`, `Done in ${count(secs, "second")}`),
      !full ? t(`错了 ${st.mistakes} 次`, count(st.mistakes, "mistake"))
        : best === 0 || st.seconds < best ? t("新纪录！", "New best time!") : t(`最快 ${best} 秒`, `Best: ${count(best, "second")}`),
      [], () => { model.back(); model.startGame(Game.MATCH); });
  }
  clock(model, route);
  const k = roomScale();
  const w = Math.min(innerWidth, 480 * k) - 36;
  const cellW = (w - 24) / 3, cellH = (innerHeight - 56 - 36 - 36) / 4;
  const glyph = Math.round(Math.min(74 * k, cellH * .75, cellW * .75));
  const pick = (i, c, reading, py) => {
    const other = st.chosen;
    if (other < 0) st.chosen = i;
    else if (other === i) st.chosen = -1;
    else if (st.tiles[other][1] === reading) st.chosen = i;   // two of the same kind: choose again
    else if (st.tiles[other][0] === c) {
      st.chosen = -1; st.gone.push(c);
      model.ring(true, st.gone.length - 1); model.sayReading(c, py);
      model.notePlay(p => p.answered(c, true, model.today()));
    } else {
      st.chosen = -1; st.wrong = [other, i]; st.mistakes++;
      model.ring(false);
      model.notePlay(p => p.answered(reading ? st.tiles[other][0] : c, false, model.today()));
      setTimeout(() => { st.wrong = null; model.refresh(); }, 450);
    }
    model.refresh();
  };
  return h("div", { class: "gamescreen" },
    h("div", { class: "row", style: { width: "100%", padding: "4px 6px", flex: "none" } },
      h(IconBtn, { icon: "close", label: t("退出", "Leave"), onClick: () => model.back() }),
      h("div", { class: "grow", style: { fontSize: "17px", fontWeight: 600, textAlign: "center" } }, t("字和拼音，一对一对点", "Match characters and pinyin")),
      h("div", { class: "muted", style: { width: "60px", fontSize: "16px" } }, t(`${Math.floor(st.seconds)} 秒`, `${Math.floor(st.seconds)} s`))),
    h("div", { class: "matchgrid", hook: shaker(model, st.mistakes), style: { width: w + 36 + "px" } }, st.tiles.map(([c, reading], i) => {
      if (st.gone.includes(c)) return h("div", { key: i + (reading ? "r" : "c") + "-gone" });
      const py = model.repo?.card(c)?.pinyin ?? "";
      const bad = !!st.wrong && (st.wrong[0] === i || st.wrong[1] === i);
      const mark = bad ? Mark.WRONG : Mark.OPEN;
      return h(AnswerTile, {
        key: i + (reading ? "r" : "c"), mark, name: reading ? py : c, enabled: st.wrong === null, class: st.chosen === i ? "chosen" : "",
        onClick: () => pick(i, c, reading, py),
      }, reading ? h("span", { style: { fontSize: Math.round(25 * k) + "px", color: markInk(mark) } }, py) : h(Glyph, { strokes: model.strokes.get(c), size: glyph, ink: markInk(mark) }));
    })));
}

/** The seconds of a 连连看, counted while it is on screen and the app is in front. */
function clock(model, route) {
  const st = route.state;
  if (st.timer) return;
  let last = performance.now();
  st.timer = setInterval(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (st.finished || model.top !== route) { clearInterval(st.timer); st.timer = null; return; }
    if (document.hidden) return;
    const was = Math.floor(st.seconds);
    st.seconds += Math.min(dt, 0.5);
    if (Math.floor(st.seconds) !== was) model.refresh();
  }, 200);
}

// ---------- 听写本 ----------
export function DictationScreen(model, route) {
  const st = route.state;
  if (st.finished) return DictationPaper(model, st);
  const d = st.items[st.item];
  const text = [...d.word.text];
  const at = d.write[st.place];
  const c = text[at];
  const strokes = model.strokes.get(c);
  // The writing of this place, and whether the answer was asked for.
  const key = st.item + ":" + st.place;
  if (!st.here || st.here.key !== key) st.here = { key, writing: new Writing(strokes), shown: false };
  if (st.here.writing.strokes.length !== strokes.length && st.here.writing.done === 0) st.here.writing = new Writing(strokes);
  const here = st.here, writing = here.writing;
  if (st.said !== st.item) {
    st.said = st.item;
    const item = st.item;
    setTimeout(() => { if (st.item === item && model.top?.state === st) model.sayWord(d.word.text); }, 250);
  }
  const finish = () => {
    if (here.done) return;
    here.done = true;
    const ok = writing.good && !here.shown;
    st.put(writing.hand(ok));
    model.ring(ok, st.written.size - 1);
    model.notePlay(p => p.answered(c, ok, model.today()));
    setTimeout(() => { st.next(); model.refresh(); }, 650);
  };
  const k = roomScale();
  const box = Math.round(56 * Math.min(k, 1.25));
  const py = d.word.pinyin.split(" ");
  const play = model.strokePlay?.char === c && !model.strokePlay.finished ? model.strokePlay : null;
  const size = padSize(400, 560);
  return h("div", { class: "gamescreen" },
    h("div", { class: "row", style: { width: "100%", padding: "4px 6px", gap: "4px", flex: "none" } },
      h(IconBtn, { icon: "close", label: t("退出", "Leave"), onClick: () => model.back() }),
      h("div", { class: "grow" }, Beads(st.item, st.items.length, C.seal, C.line, 1)),
      h("div", { class: "muted", style: { width: "52px", fontSize: "15px", textAlign: "center" } }, `${st.item + 1}/${st.items.length}`)),
    h("div", { class: "dictbody" },
      h("button", { class: "row hearbtn", "aria-label": t("再听一遍", "Hear it again"), onClick: () => model.sayWord(d.word.text) },
        h(Icon, { name: "sound", size: 26 }), h("span", null, t("再听一遍", "Hear it again"))),
      h("div", { class: "muted", style: { fontSize: "16px", minHeight: "1.4em" } }, d.word.english || " "),
      // The word so far: printed where it was not asked, by hand where it was.
      h("div", { class: "row", style: { gap: "8px", alignItems: "flex-end" } }, text.map((x, i) => {
        const now = i === at;
        const hand = st.written.get(DictationState.key(st.item, i));
        return h("div", { key: st.item + "-" + i, style: { display: "flex", flexDirection: "column", alignItems: "center" } },
          h("div", { class: "muted", style: { fontSize: "16px", lineHeight: 1.25, minHeight: "1.25em" } }, (st.hint || !d.write.includes(i)) && py.length === text.length ? py[i] : ""),
          h("div", { class: "gapbox", style: { width: box + "px", height: box + "px", borderRadius: "12px", border: now ? "2px solid var(--sealInk)" : "1px solid var(--line)" } },
            hand ? h(HandGlyph, { hand, size: Math.round(box * .82) })
              : !d.write.includes(i) ? h(Glyph, { strokes: model.strokes.get(x), size: Math.round(box * .82), ink: C.muted }) : null));
      })),
      h("div", { style: { width: size + "px", height: size + "px", flex: "none" } },
        play ? h(TianZiGe, { key: "play", strokes, play, size })
          : h(WritePad, { key: "pad-" + key, writing, outline: here.shown, size, onStroke: () => { }, onFinish: finish })),
      h("div", { class: "row", style: { gap: "18px", justifyContent: "center" } },
        h(Tool, { icon: "search", name: t("看拼音", "Pinyin"), active: st.hint, onClick: () => { st.hint = true; model.refresh(); } }),
        h(Tool, { icon: "play", name: t("不会写", "Show me"), onClick: () => { here.shown = true; writing.restart(); model.drawStrokes(c); model.refresh(); } }),
        h(Tool, { icon: "replay", name: t("重写", "Start over"), onClick: () => { model.stopPlaying(); writing.restart(); model.refresh(); } }))));
}

/** The finished paper, marked in red the way a teacher does. */
function DictationPaper(model, st) {
  const entries = [...st.written.entries()];
  const charAt = key => { const [w, i] = key.split(":").map(Number); return [...st.items[w].word.text][i]; };
  const wrong = [...new Set(entries.filter(([, hand]) => !hand.ok).map(([key]) => charAt(key)))];
  const right = entries.filter(([, hand]) => hand.ok).length;
  const stars = PlayLog.rate(wrong.length, st.written.size);
  if (!st.saved) { st.saved = true; model.notePlay(p => { p.won(Game.DICTATION.id, stars); if (!wrong.length) p.perfect++; }); }
  const paper = h("div", { key: "paper", class: "paper" }, st.items.map((d, w) =>
    h("button", { key: w, class: "row paperword", onClick: () => model.sayWord(d.word.text) }, [...d.word.text].map((x, i) => {
      const hand = st.written.get(DictationState.key(w, i));
      return h("div", { key: i, class: "papercell" },
        hand ? h(HandGlyph, { hand, size: 46 }) : h(Glyph, { strokes: model.strokes.get(x), size: 44, ink: C.muted + "99" }),
        hand && !hand.ok ? h("svg", { class: "redring", viewBox: "0 0 52 52", "aria-label": t("错", "Wrong") },
          h("ellipse", { cx: 26, cy: 26, rx: 23, ry: 21, fill: "none", stroke: "var(--sealInk)", "stroke-width": 2.5, transform: "rotate(-12 26 26)" })) : null);
    }))));
  return GameOver(model, stars,
    wrong.length === 0 ? t("听写满分！", "A perfect paper!") : t(`写了 ${st.written.size} 个字，对了 ${right} 个`, `${right} of ${st.written.size} right`),
    t("点一个词，再听一遍", "Tap a word to hear it"),
    wrong, () => { model.back(); model.startGame(Game.DICTATION); }, paper);
}

// ---------- 拔河 ----------
/** Two players face each other across the tablet, each with questions about their own characters. */
export function DuelScreen(model, route) {
  const st = route.state;
  const winner = st.winner;
  if (winner && !st.rung) { st.rung = true; for (let k = 0; k <= 5; k++) setTimeout(() => model.ring(true, k), 90 * k); }
  const at = Math.max(-1, Math.min(1, st.rope / DuelState.WIN));
  const halfH = (innerHeight - 74) / 2;
  return h("div", { class: "duel" },
    Half(model, st, 0, C.seal, halfH, true),
    h("div", { class: "rope", key: "rope" },
      h("div", { class: "cord" }),
      h("div", { class: "flag", style: { left: "10%", background: "var(--seal)" } }),
      h("div", { class: "flag", style: { left: "90%", background: "var(--jade)" } }),
      h("div", { class: "knot", style: { left: `${50 + 40 * at}%` } })),
    Half(model, st, 1, C.jade, halfH, false),
    !st.started || winner ? h("div", { class: "duelcover", key: "cover" },
      winner ? [
        h(Seal, { key: "win", class: "press", glyphs: [model.strokes.get("胜")], size: 130, color: winner === st.sides[0] ? C.seal : C.jade }),
        h("div", { key: "sp", style: { height: "10px" } }),
        h("div", { key: "who", style: { fontSize: "30px", fontWeight: 700 } }, t(`${winner.name} 赢了！`, `${winner.name} wins!`)),
        h("div", { key: "score", class: "muted", style: { fontSize: "17px" } }, st.sides.map(s => t(`${s.name} ${s.right} 题`, `${s.name} ${s.right} right`)).join("　")),
      ] : [
        h("div", { key: "name", style: { fontSize: "34px", fontWeight: 700 } }, t("拔河", "Tug of war")),
        h("div", { key: "how", style: { fontSize: "17px", lineHeight: 1.55, textAlign: "center", whiteSpace: "pre-line" } },
          t("把平板平放在中间，两个人面对面坐。\n答对一题，把绳结往自己的颜色那边拉一步；答错要停一下。", "Lay the tablet flat between you and sit face to face.\nA right answer pulls the knot one step to your side; a wrong one makes you wait.")),
        h("div", { key: "seats", class: "muted", style: { fontSize: "16px", textAlign: "center" } },
          t(`${st.sides[0].name} 坐上面（红），${st.sides[1].name} 坐下面（绿）`, `${st.sides[0].name} sits at the top (red), ${st.sides[1].name} at the bottom (green)`)),
      ],
      h("div", { key: "sp2", style: { height: "10px" } }),
      h("div", { key: "buttons", style: { width: "100%", maxWidth: "480px", display: "flex", flexDirection: "column", gap: "10px" } },
        h(BigButton, { zh: winner ? "再比一次" : "开始", en: winner ? "Again" : "Start", onClick: () => { st.reset(); st.rung = false; st.started = true; model.refresh(); } }),
        h(BigButton, { zh: "不玩了", en: "Leave", fill: C.card, ink: C.ink, onClick: () => model.back() }))) : null);
}

/** One player's half: their question and four answers. The top one is turned round to face its player. */
function Half(model, st, k, color, height, flipped) {
  const side = st.sides[k];
  const q = side.question;
  if (!q) return h("div", { class: "half", key: "half" + k });
  const [options, answer] = q.type === "Blank" ? [q.options, q.char] : [q.options, q.answer];
  const chosen = side.chosen;
  const roomy = height > 330;
  const s = Math.max(1, Math.min(1.5, height / 380));
  const big = Math.round((roomy ? 96 : 72) * s);
  const choose = o => {
    if (side.chosen !== null) return;
    side.chosen = o;
    const ok = o === answer;
    model.ring(ok, side.right % 6);
    if (ok) { side.right++; st.rope += k === 0 ? -1 : 1; }
    // A wrong answer costs time to look at the right one.
    setTimeout(() => { if (side.question === q && st.winner === null) { side.next(); model.refresh(); } }, ok ? 350 : 1600);
    model.refresh();
  };
  return h("div", { class: "half" + (flipped ? " flipped" : ""), key: "half" + k },
    h("div", { class: "row", style: { flex: 1, gap: "14px", justifyContent: "center", minHeight: 0 } },
      h("div", { style: { fontSize: "15px", color, fontWeight: 700 } }, side.name),
      h("div", { key: "q" + side.right + q.char + q.type }, q.type === "Blank" ? GapWord(model, q.word, q.char, chosen !== null, Math.round(big * .62))
        : h(Glyph, { strokes: model.strokes.get(q.char), size: big, ink: C.ink, label: q.char })),
      h("div", { style: { fontSize: "24px", color, fontWeight: 700 } }, side.right)),
    h("div", { class: "four", style: { width: "100%", maxWidth: Math.round(560 * s) + "px" } }, options.map(o => {
      const mark = chosen === null ? Mark.OPEN : o === answer ? Mark.RIGHT : o === chosen ? Mark.WRONG : Mark.OUT;
      return h(AnswerTile, {
        key: o, mark, name: o, enabled: chosen === null && st.started && st.winner === null, style: { height: Math.round((roomy ? 66 : 56) * s) + "px" },
        onClick: () => choose(o),
      }, q.type === "Sound" ? h("span", { style: { fontSize: Math.round(24 * s) + "px", color: markInk(mark) } }, o)
        : h(Glyph, { strokes: model.strokes.get(o), size: Math.round(50 * s), ink: markInk(mark) }));
    })));
}
