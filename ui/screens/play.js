// 练一练: what to practise, the daily challenge, the games; a round of questions and its result. As Play.kt.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, count } from "../lang.js";
import { Glyph, PartGlyph, TianZiGe, Seal, C } from "../glyph.js";
import { BigButton, Heading, Chip, Tile, Sheet, Scroll, IconBtn } from "../widgets.js";
import { Game, kindOf } from "../model.js";
import { View } from "../../core/studyEngine.js";
import { Kind } from "../../core/quiz.js";
import { CharList } from "../../core/playLog.js";
import { Confetti } from "./session.js";
import { QuestionView, Feedback } from "./questions.js";

export const GOLD = "#E0A030";

export function PlayTab(model) {
  const ui = model.ui;
  if (!ui) return null;
  return h(Scroll, { model, id: "play" }, h("div", { class: "page" },
    h("div", { class: "row between" },
      h("div", { class: "title" }, t("练一练", "Practice")),
      h("button", { class: "row starcount", "aria-label": t("印谱", "Seals"), onClick: () => model.open({ type: "seals" }) },
        h(Icon, { name: "star", size: 20, label: t("星星", "Stars"), style: { color: GOLD } }),
        h("b", null, model.play.totalStars))),
    Sources(model),
    Challenge(model),
    h("div", { class: "gamegrid" }, [Game.LISTEN, Game.BUILD, Game.SPOT, Game.BLANK, Game.MATCH, Game.DICTATION].map(g => GameTile(model, g))),
    DuelBanner(model)));
}

// ---------- what the games ask about ----------
const isPicked = (model, name) => model.source.type === "picked" && model.source.name === name;
const choose = (model, source) => { model.source = source; model.refresh(); };

/** What the games ask about: everything met, the hard ones, or a list of one's own. */
function Sources(model) {
  const ui = model.ui;
  const lists = model.play.lists;
  const hard = model.hard().length;
  // A list that is gone, or belongs to the other learner, cannot stay chosen.
  if (model.source.type === "picked" && !lists.some(l => l.name === model.source.name)) model.source = { type: "met" };
  const met = (ui.counts.get(View.LEARNING) ?? 0) + (ui.counts.get(View.KNOWN) ?? 0);
  return h("div", { class: "hscroll", style: { alignItems: "center", margin: "0 -4px", padding: "0 4px" } },
    h(Chip, { key: "met", text: t(`学过的 ${met}`, `Learned ${met}`), on: model.source.type === "met", onClick: () => choose(model, { type: "met" }) }),
    hard > 0 ? h(Chip, { key: "hard", text: t(`错字本 ${hard}`, `Tricky ${hard}`), on: model.source.type === "hard", onClick: () => choose(model, { type: "hard" }) }) : null,
    lists.map(l => h(Chip, {
      key: "l-" + l.name, text: `${l.name} ${[...l.chars].length}`, on: isPicked(model, l.name),
      onClick: () => isPicked(model, l.name) ? ListSheet(model, l) : choose(model, { type: "picked", name: l.name }),
    })),
    h("button", { key: "add", class: "row addlist", onClick: () => ListSheet(model, new CharList("", "")) },
      h(Icon, { name: "plus", size: 19 }), t("字单", "List")));
}

/** Type or paste this week's school words; they become a pile of their own. */
function ListSheet(model, list) {
  const fresh = list.name === "";
  const st = { name: list.name, text: list.chars };
  const close = () => model.showOverlay(null);
  model.showOverlay(() => {
    const pos = model.repo?.pos ?? new Map();
    const chars = [...new Set([...st.text].filter(c => pos.has(c)))];
    const unlearned = chars.filter(c => model.memory(c) === null);
    return h(Sheet, { onClose: close },
      h("div", { style: { display: "flex", flexDirection: "column", gap: "12px", padding: "0 0 4px" } },
        h(Heading, { zh: fresh ? "新的字单" : "改字单", en: fresh ? "New list" : "Edit list" }),
        h("div", { class: "muted", style: { fontSize: "15px", lineHeight: 1.4 } },
          t("比如学校这周要听写的字。直接输入或粘贴，标点会自动去掉。", "This week’s dictation at school, for example. Type or paste; punctuation is dropped.")),
        h("label", { class: "fieldlabel" }, t("字或词", "Characters or words"),
          h("textarea", { class: "field", rows: 2, value: st.text, style: { fontSize: "22px", lineHeight: 1.35 }, onInput: e => { st.text = e.target.value; model.refresh(); } })),
        h("label", { class: "fieldlabel" }, t("名字，比如“第三课”", "Name, such as “Lesson 3”"),
          h("input", { class: "field", value: st.name, maxlength: 8, onInput: e => { st.name = [...e.target.value].slice(0, 8).join(""); model.refresh(); } })),
        h("div", { style: { fontSize: "15px", color: chars.length ? "var(--jadeInk)" : "var(--muted)" } },
          t(`认出 ${chars.length} 个字`, `${count(chars.length, "character")} found`)),
        h(BigButton, {
          zh: "保存", en: "Save", enabled: chars.length > 0, onClick: () => {
            const others = model.play.lists.filter(l => l.name !== list.name);
            let n = st.name.trim() || t(`字单${others.length + 1}`, `List ${others.length + 1}`);
            while (others.some(l => l.name === n)) n += "'";
            model.notePlay(p => { p.lists = [...others, new CharList(n, chars.join(""))]; });
            model.source = { type: "picked", name: n };
            close();
          },
        }),
        unlearned.length && !fresh ? h(BigButton, {
          zh: `把 ${unlearned.length} 个没学的加到“学习中”`, en: `Add ${unlearned.length} new to Learning`, fill: C.jadeSoft, ink: C.jadeInk,
          onClick: () => {
            const n = model.act(e => e.startLearning(unlearned)) ?? 0;
            model.toast(`加了 ${n} 个字，会排进每天的复习`, `${count(n, "character")} added to the daily review`);
            close();
          },
        }) : null,
        fresh ? null : h("button", {
          class: "textbtn", style: { alignSelf: "center" },
          onClick: () => { model.notePlay(p => { p.lists = p.lists.filter(l => l.name !== list.name); }); close(); },
        }, t("删除这个字单", "Delete this list"))));
  });
}

// ---------- the daily challenge and the games ----------
/** The daily mixed round: ten stones across a stream. */
function Challenge(model) {
  const today = model.play.days.get(model.today()) ?? 0;
  return h("div", { class: "challenge", role: "button", onClick: () => model.startGame(Game.MIX) },
    h("div", { style: { fontSize: "24px", fontWeight: 700 } }, t("今日闯关", "Daily challenge")),
    h("div", { style: { fontSize: "15px", opacity: .9 } },
      today === 0 ? t("十道题，听、认、拼、写都有", "Ten questions: listen, read, build, write") : t(`今天已经答对 ${today} 题，再来十题`, `${today} right today. Ten more?`)),
    Path10(0, 10, "#fff", "rgba(255,255,255,.45)", "#fff", 58, 8),
    h(BigButton, { zh: "出发", en: "Go", fill: "#fff", ink: "#B02E18", onClick: e => { e.stopPropagation(); model.startGame(Game.MIX); } }));
}

/** A winding path with a stone for each question; [stone]: the colour of those still to come. */
export function Path10(done, total, on, off, stone, height, pad = 0) {
  const draw = node => {
    const W = node.clientWidth, H = height, k = devicePixelRatio || 1;
    if (!W) { if (!node.__wait) { node.__wait = true; requestAnimationFrame(() => { node.__wait = false; if (node.isConnected) draw(node); }); } return; }
    const key = [done, total, on, off, stone, W, k].join();
    if (node.__k === key) return;
    node.__k = key;
    node.width = Math.round(W * k); node.height = Math.round(H * k);
    const ctx = node.getContext("2d");
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const h2 = H - 2 * pad;
    const at = i => [W * (i + .5) / total, pad + h2 * (.5 + .3 * Math.sin(i * 1.25))];
    ctx.strokeStyle = off; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(...at(0));
    for (let i = 1; i < total; i++) { const a = at(i - 1), b = at(i), m = (a[0] + b[0]) / 2; ctx.bezierCurveTo(m, a[1], m, b[1], b[0], b[1]); }
    ctx.stroke();
    for (let i = 0; i < total; i++) {
      const r = 6.5, [x, y] = at(i);
      ctx.fillStyle = i <= done ? on : stone;
      ctx.beginPath(); ctx.arc(x, y, i === done ? r * 1.25 : r, 0, Math.PI * 2); ctx.fill();
    }
  };
  return h("canvas", { class: "path10", style: { width: "100%", height: height + "px", display: "block" }, "aria-hidden": "true", hook: draw });
}

function GameTile(model, g) {
  return h("button", { key: g.id, class: "gametile", onClick: () => model.startGame(g) },
    h("div", { class: "art" }, Art(model, g)),
    h("div", null,
      h("div", { style: { fontSize: "18px", fontWeight: 600 } }, t(g.zh, g.en)),
      h("div", { class: "muted", style: { fontSize: "13px" } }, t(g.en, g.zh))));
}

/** Each game is drawn with characters doing what the game is about. */
function Art(model, g) {
  const G = (c, s, ink = C.ink) => h(Glyph, { strokes: model.strokes.get(c), size: s, ink });
  switch (g) {
    case Game.LISTEN: return h("div", { class: "row", style: { gap: "10px" } }, h(Icon, { name: "sound", size: 34, style: { color: "var(--sealInk)" } }), G("耳", 58));
    case Game.BUILD: {
      const ming = model.strokes.get("明");
      return h("div", { class: "row", style: { gap: "6px" } },
        h("div", { style: { transform: "rotate(-9deg)" } }, h(PartGlyph, { strokes: ming, which: [0, 1, 2, 3], size: 42, ink: C.sealInk })),
        h("span", { class: "muted", style: { fontSize: "20px" } }, "＋"),
        h("div", { style: { transform: "rotate(8deg)" } }, h(PartGlyph, { strokes: ming, which: [4, 5, 6, 7], size: 46, ink: C.ink })));
    }
    case Game.SPOT: return h("div", { style: { display: "flex", flexDirection: "column", gap: "2px" } },
      ["末末末末", "末末未末"].map((r, k) => h("div", { key: k, class: "row", style: { gap: "3px" } },
        [...r].map((c, i) => h("div", { key: i }, G(c, 27, c === "未" ? C.sealInk : C.muted + "99"))))));
    case Game.BLANK: return h("div", { class: "row", style: { gap: "8px" } },
      G("月", 50),
      h("div", { class: "gapbox gap", style: { width: "50px", height: "50px", border: "none", borderRadius: "12px", fontSize: "24px", color: "var(--sealInk)" } }, "?"));
    case Game.MATCH: return h("div", { class: "row", style: { gap: "6px" } },
      G("山", 42),
      h("svg", { width: 22, height: 18, viewBox: "0 0 22 18" }, h("path", { d: "M1,17 C11,17 11,1 21,1", fill: "none", stroke: "var(--sealInk)", "stroke-width": 3, "stroke-linecap": "round" })),
      h("span", { style: { fontSize: "19px", color: "var(--sealInk)" } }, "shān"));
    case Game.DICTATION: return h("div", { class: "row", style: { gap: "4px" } }, ["写", "字"].map(c =>
      h("div", { key: c, style: { position: "relative", width: "54px", height: "54px", display: "flex", alignItems: "center", justifyContent: "center" } },
        h("div", { style: { position: "absolute", inset: 0 } }, h(TianZiGe, { strokes: [], size: 54 })),
        h("div", { style: { position: "relative" } }, G(c, 43, c === "字" ? C.ghost : C.ink)))));
  }
  return null;
}

function DuelBanner(model) {
  const ui = model.ui;
  if (ui.users.length < 2) return null;
  return h("button", { class: "panel row", style: { flexDirection: "row", textAlign: "left", gap: "12px", padding: "16px" }, onClick: () => model.startGame(Game.DUEL) },
    h("div", { class: "grow" },
      h("div", { style: { fontSize: "20px", fontWeight: 600 } }, t("拔河", "Tug of war")),
      h("div", { class: "muted", style: { fontSize: "14px", lineHeight: 1.35 } },
        t("两个人，一台平板，面对面比一比。各答各的字，公平。", "Two players, one tablet, face to face. Each answers their own characters, so it is fair."))),
    h(Seal, { glyphs: [model.strokes.get("红")], size: 44, angle: -6 }),
    h(Seal, { glyphs: [model.strokes.get("绿")], size: 44, color: C.jade, angle: 7 }));
}

// ---------- a round ----------
export function RoundScreen(model, route) {
  const st = route.state;
  const q = st.current;
  if (!q) return RoundResult(model, route);
  // A right answer moves on by itself.
  if (st.verdict === true && st.autoNext !== st.serial) {
    st.autoNext = st.serial;
    const at = st.serial;
    setTimeout(() => { if (st.serial === at && st.verdict === true) { st.next(); model.refresh(); } }, q.type === "Sound" ? 1300 : 1100);
  }
  const next = () => { st.next(); model.refresh(); };
  return h("div", { class: "roundscreen" },
    h("div", { class: "row", style: { width: "100%", padding: "4px 6px", gap: "4px", flex: "none" } },
      h(IconBtn, { icon: "close", label: t("退出", "Leave"), onClick: () => model.back() }),
      h("div", { class: "grow" }, Path10(st.done, st.total, C.seal, C.line, C.line, 38)),
      h("div", { style: { width: "52px", display: "flex", justifyContent: "center" } },
        st.run >= 2 ? h("div", { class: "row", style: { gap: "0", color: "var(--sealInk)" } },
          h(Icon, { name: "fire", size: 18, label: t("连对", "In a row") }), h("b", { style: { fontSize: "17px" } }, st.run)) : null)),
    h("div", { class: "roundbody", style: { paddingBottom: st.verdict === null ? "18px" : "8px" } },
      QuestionView(model, q, st.verdict, ok => {
        const first = st.first;
        st.answer(ok);
        model.ring(ok, st.run - 1);
        if (first) model.notePlay(p => p.answered(q.char, ok, model.today()));
        if (!ok || q.type === "Sound") {
          const card = model.repo?.card(q.char);
          if (card && kindOf(q) !== Kind.RECALL) model.sayReading(q.char, card.pinyin);
        }
        model.refresh();
      }, !st.first, st.serial)),
    st.verdict !== null ? Feedback(model, q, st.verdict, next) : null);
}

function RoundResult(model, route) {
  const st = route.state;
  if (!st.saved) { st.saved = true; model.notePlay(p => p.won(route.game.id, st.stars)); }
  const right = st.total - st.missed.length;
  return GameOver(model, st.stars,
    st.missed.length === 0 ? t("全部一次答对！", "All right the first time!") : t(`答完 ${st.total} 题`, `${st.total} questions done`),
    st.missed.length === 0 ? t("一题也没错", "Not one mistake") : t(`一次答对 ${right} 题`, `${right} right the first time`),
    st.missed, () => { model.back(); model.startGame(route.game); });
}

// ---------- game over ----------
const rung = new WeakSet();   // the screens whose stars have been rung in

/** Stars, the characters to look at again, and what next. [extra]: a vnode (or a function giving one) under the note. */
export function GameOver(model, stars, title, note, missed, again, extra) {
  const route = model.top;
  if (route && !rung.has(route)) {
    rung.add(route);
    for (let k = 0; k < stars; k++) setTimeout(() => model.ring(true, k * 2), 160 * (k + 1) + 100);
  }
  const more = typeof extra === "function" ? extra() : extra;
  return h("div", { class: "gameover", key: "gameover" },
    model.motion && stars === 3 ? Confetti() : null,
    h("div", { class: "scroll", style: { flex: 1, width: "100%" } },
      h("div", { class: "overbody" },
        h("div", { class: "row", style: { gap: "6px", alignItems: "flex-end" }, role: "img", "aria-label": t(`${stars} 颗星`, count(stars, "star")) },
          [0, 1, 2].map(k => {
            const s = k === 1 ? 84 : 66;
            return h("div", { key: k, style: { position: "relative", width: s + "px", height: s + "px", marginBottom: k === 1 ? "18px" : 0 } },
              h(Icon, { name: "star", size: s, style: { color: "var(--line)", position: "absolute", inset: 0 } }),
              k < stars ? h(Icon, { name: "star", size: s, class: "starpop", style: { color: GOLD, position: "absolute", inset: 0, animationDelay: 160 * (k + 1) + "ms" } }) : null);
          })),
        h("div", { style: { height: "8px" } }),
        h("div", { style: { fontSize: "26px", lineHeight: 1.3, fontWeight: 700, textAlign: "center" } }, title),
        h("div", { class: "muted", style: { fontSize: "15px", textAlign: "center" } }, note),
        more,
        missed.length ? [
          h("div", { key: "sp", style: { height: "12px" } }),
          h("div", { key: "look", class: "muted", style: { fontSize: "15px", textAlign: "center" } }, t("这些再看一眼，已经记进错字本", "Look at these again. They are in your Tricky list now.")),
          h("div", { key: "tiles", class: "hscroll", style: { maxWidth: "100%", gap: "8px" } }, missed.map((c, k) => h(Tile, {
            key: c, model, char: c, size: 62,
            onClick: () => model.openCards(missed.map(x => model.repo?.pos.get(x)).filter(x => x !== undefined), k),
          }))),
        ] : null)),
    h("div", { class: "overbuttons" },
      h(BigButton, { zh: "再来一局", en: "Play again", onClick: again }),
      h(BigButton, { zh: "完成", en: "Done", fill: C.card, ink: C.ink, onClick: () => model.back() })));
}
