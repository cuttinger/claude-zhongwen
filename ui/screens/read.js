// 读一读: short stories and poems, the characters drawn with their pinyin over them, read aloud sentence
// by sentence, with a question at the end. As Read.kt.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t } from "../lang.js";
import { Glyph, Seal, C } from "../glyph.js";
import { BigButton, Heading, IconBtn, Chip, Scroll, Sheet } from "../widgets.js";
import { local } from "./session.js";

export function ReadTab(model) {
  const ui = model.ui;
  if (!ui) return null;
  const st = local(model, "read", () => ({ poems: false }));
  const known = new Set(model.met());
  const read = model.play.read;
  // The texts the learner can read most of come first.
  const list = model.stories.filter(s => s.poem === st.poems)
    .map(s => [s, s.readable(known)]).sort((a, b) => b[1] - a[1]);
  const next = list.find(([s]) => !read.has(s.id))?.[0];
  return h(Scroll, { model, id: "read" }, h("div", { class: "page", style: { gap: "12px" } },
    h("div", { class: "title" }, t("读一读", "Read")),
    h("div", { class: "row", style: { gap: "8px" } },
      h(Chip, { text: t("小短文", "Stories"), on: !st.poems, onClick: () => { st.poems = false; model.refresh(); } }),
      h(Chip, { text: t("古诗", "Poems"), on: st.poems, onClick: () => { st.poems = true; model.refresh(); } })),
    h("div", { class: "storylist" }, list.map(([s, r]) => StoryRow(model, s, r, read.get(s.id) ?? 0, s === next)))));
}

function StoryRow(model, s, readable, times, next) {
  const ink = next ? "#fff" : C.ink;
  const soft = next ? "rgba(255,255,255,.88)" : "var(--muted)";
  const c = s.title.find(x => x.pinyin && model.repo.card(x.char))?.char ?? s.title.find(x => x.pinyin)?.char;
  const pct = Math.floor(readable * 100);
  return h("button", { key: s.id, class: "row storyrow", style: { background: next ? "var(--seal)" : "var(--card)" }, onClick: () => model.open({ type: "reader", story: s }) },
    h("div", { class: "storyicon", style: { background: next ? "rgba(255,255,255,.18)" : "var(--paper)" } },
      c ? h(Glyph, { strokes: model.strokes.get(c), size: 46, ink }) : null),
    h("div", { class: "grow" },
      h("div", { style: { fontSize: "20px", fontWeight: 600, color: ink } }, s.poem ? `${s.titleText}　${s.author}` : s.titleText),
      h("div", { style: { fontSize: "14px", color: soft } }, s.english),
      h("div", { style: { fontSize: "14px", color: soft } }, t(`认识其中 ${pct}% 的字`, `You know ${pct}% of it`))),
    times > 0 ? h(Seal, { glyphs: [model.strokes.get("读")], size: 40 }) : next ? h(Icon, { name: "right", style: { color: "#fff" } }) : null);
}

/** Which characters get their pinyin. */
const Ruby = [["NEW", "只标生字", "Pinyin: new"], ["ALL", "全部拼音", "Pinyin: all"], ["NONE", "不标拼音", "Pinyin: none"]];

export function ReaderScreen(model, route) {
  const s = route.story;
  const ui = model.ui;
  if (!ui) return null;
  route.ruby ??= 0;
  route.english ??= false;
  const known = new Set(model.met());
  const ruby = Ruby[route.ruby][0];
  const speaking = model.speaking.sentence ?? -1;
  const big = s.poem ? 40 : 34;
  const choose = c => CharSheet(model, c);
  const finish = () => {
    model.stopPlaying();
    model.notePlay(p => { p.read.set(s.id, (p.read.get(s.id) ?? 0) + 1); p.readOn = model.today(); });
    model.ring(true, 5);
    model.back();
    model.toast(`“${s.titleText}”读完了`, `You read “${s.english}”`);
  };
  return h("div", { style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } },
    h("div", { class: "row", style: { padding: "4px 8px", gap: "4px" } },
      h(IconBtn, { icon: "back", label: t("返回", "Back"), onClick: () => model.back() }),
      h("div", { class: "grow" }),
      h("button", { class: "textbtn", onClick: () => { route.ruby = (route.ruby + 1) % 3; model.refresh(); } }, t(Ruby[route.ruby][1], Ruby[route.ruby][2])),
      h("button", { class: "textbtn", onClick: () => { route.english = !route.english; model.refresh(); } }, route.english ? t("收起英文", "Hide English") : t("看英文", "Show English"))),
    h(Scroll, { model, id: "reader-" + s.id },
      h("div", { class: "page reader" + (s.poem ? " poem" : ""), style: { gap: s.poem ? "8px" : "6px" } },
        Cells(model, s.title, known, "NONE", 44, C.sealInk, choose, { padding: "0 8px" }),
        s.poem ? h("div", { class: "muted", style: { fontSize: "16px" } }, s.author) : null,
        s.sentences.map((x, k) => {
          const on = speaking === k;
          return h("div", {
            key: "s" + k, class: "sentence", style: { background: on ? "var(--sealSoft)" : "transparent" }, role: "button", "aria-label": t("读这一句", "Read this sentence"),
            hook: node => { if (on && !node.__on) node.scrollIntoView({ block: "nearest", behavior: "smooth" }); node.__on = on; },
            onClick: () => model.readStory(s, k, true),
          },
            Cells(model, x.cells, known, ruby, big, C.ink, choose),
            route.english ? h("div", { class: "muted", style: { paddingTop: "2px", fontSize: "15px", lineHeight: "20px" } }, x.english) : null);
        }),
        h("div", { class: "muted", style: { padding: "12px 8px 10px", fontSize: "14px", lineHeight: "19px", textAlign: "left" } },
          t("点一个字看读音，点空白处听这一句。浅色的是还没学的字。", "Tap a character for its sound, or the space beside it to hear the sentence. Pale ones are not learned yet.")))),
    h("div", { class: "row", style: { width: "100%", maxWidth: "640px", margin: "0 auto", padding: "12px 18px", gap: "12px" } },
      speaking >= 0 ? h(BigButton, { key: "stop", zh: "停", en: "Stop", fill: C.sealSoft, ink: C.sealInk, onClick: () => model.stopPlaying() })
        : h(BigButton, { key: "read", zh: "读给我听", en: "Read to me", fill: C.sealSoft, ink: C.sealInk, onClick: () => model.readStory(s, 0, false) }),
      h(BigButton, { key: "done", zh: "我读完了", en: "I read it", onClick: () => { if (s.check) { model.stopPlaying(); CheckSheet(model, s.check, known, finish); } else finish(); } })));
}

/** A line of characters with pinyin over them. A mark stays with the character before it, so no line begins with a comma. */
function Cells(model, cells, known, ruby, size, ink, onChar, style) {
  // ... and an opening quote with the one after.
  const groups = [];
  let open = false;
  for (const c of cells) {
    if (!groups.length || (!open && (c.pinyin || c.char === "“"))) groups.push([c]); else groups[groups.length - 1].push(c);
    open = c.char === "“";
  }
  return h("div", { class: "cells", style }, groups.map((g, gi) => h("span", { key: gi, class: "cellgroup" }, g.map((c, k) => {
    if (!c.pinyin) return h("span", { key: k, class: "mark", style: { fontSize: size * .72 + "px", color: ink, width: "，。！？：、".includes(c.char) ? size * .56 + "px" : null } }, c.char);
    const isNew = !known.has(c.char);
    const color = isNew && ink === C.ink ? C.muted : ink;
    const strokes = model.strokes.get(c.char);
    return h("button", { key: k, class: "cell", "aria-label": c.char, onClick: e => { e.stopPropagation(); onChar(c); } },
      ruby !== "NONE" ? h("span", { class: "ruby", style: { minWidth: size + "px" } }, ruby === "ALL" || isNew ? c.pinyin : "") : null,
      strokes.length ? h(Glyph, { strokes, size, ink: color })
        : h("span", { style: { width: size + "px", height: size + "px", fontSize: size * .8 + "px", lineHeight: size + "px", color, textAlign: "center" } }, c.char));
  }))));
}

/** A tapped character: its reading here, a word, and the way to its card. */
function CharSheet(model, c) {
  model.sayReading(c.char, c.pinyin);
  const close = () => model.showOverlay(null);
  model.showOverlay(() => {
    const card = model.repo?.card(c.char);
    const g = model.strokes.get(c.char);
    const at = card ? Math.max(0, card.readings.indexOf(c.pinyin)) : 0;
    const w = card?.groups[at]?.[0];
    return h(Sheet, { onClose: close },
      h("div", { style: { display: "flex", flexDirection: "column", gap: "14px", padding: "0 2px" } },
        h("div", { class: "row", style: { gap: "16px" } },
          g.length ? h(Glyph, { strokes: g, size: 84 }) : h("span", { style: { fontSize: "70px", lineHeight: "84px" } }, c.char),
          h("div", { class: "grow" },
            h("div", { style: { fontSize: "30px", color: "var(--sealInk)" } }, c.pinyin, card?.meanings[at] ? h("span", { class: "meaning", lang: "en", style: { paddingLeft: "12px" } }, card.meanings[at]) : null),
            w ? h("div", { style: { fontSize: "17px", lineHeight: "23px" } }, `${w.text}　${w.english}`)
              : h("div", { class: "muted", style: { fontSize: "15px" } }, t("这个字没有卡片", "There is no card for this character"))),
          h(IconBtn, { icon: "sound", label: t("读", "Read aloud"), tint: "var(--sealInk)", onClick: () => model.sayReading(c.char, c.pinyin) })),
        card ? h("div", { class: "row", style: { gap: "12px" } },
          model.memory(c.char) === null ? h(BigButton, { key: "learn", zh: "我要学这个字", en: "Learn it", fill: C.jade, onClick: () => {
            model.act(e => e.startLearning([c.char]));
            model.toast(`“${c.char}”加到“学习中”了`, "Added to Learning");
            close();
          } }) : null,
          h(BigButton, { key: "open", zh: "打开字卡", en: "Open card", fill: C.sealSoft, ink: C.sealInk, onClick: () => { close(); model.openChar(c.char); } })) : null));
  });
}

/** One question to see whether it was understood. */
function CheckSheet(model, q, known, onRight) {
  const order = q.answers.map((_, i) => i).sort(() => Math.random() - .5);
  const wrong = new Set();
  const close = () => model.showOverlay(null);
  const right = () => { close(); onRight(); };
  const pick = i => { if (i === 0) right(); else if (!wrong.has(i)) { wrong.add(i); model.ring(false); model.refresh(); } };
  model.showOverlay(() => h(Sheet, { onClose: close },
    h("div", { style: { display: "flex", flexDirection: "column", gap: "12px", padding: "0 2px" } },
      h(Heading, { zh: "读懂了吗？", en: "Did you get it?" }),
      Cells(model, q.question, known, "NEW", 32, C.ink, c => model.sayReading(c.char, c.pinyin)),
      order.map(i => {
        const out = wrong.has(i);
        // The whole row is the button here: characters are not tapped one by one.
        return h("div", { key: "a" + i, class: "checkans", role: "button", "aria-disabled": out ? "true" : null, style: { background: out ? "var(--amberSoft)" : "var(--paper)" }, onClick: () => pick(i) },
          Cells(model, q.answers[i], known, "NEW", 28, C.ink, () => pick(i)));
      }),
      wrong.size ? h("div", { style: { fontSize: "15px", color: "var(--amberInk)" } }, t("再想一想，也可以回去再读一遍", "Think again, or go back and read it once more")) : null)));
}
