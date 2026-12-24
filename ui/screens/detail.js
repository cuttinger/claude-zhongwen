// Characters to leaf through, one to a page: swipe with a finger, or the arrows for a pencil or keyboard.
// As Detail.kt.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, Lang } from "../lang.js";
import { Glyph, TianZiGe, C } from "../glyph.js";
import { Heading, Panel, IconBtn, Tool, Scroll, statusColors } from "../widgets.js";
import { Reading, StrokeCaption, WordList } from "./session.js";
import { HookPanel, CompareSheet } from "./parts.js";
import { StudyEngine } from "../../core/studyEngine.js";
import { parseDay } from "./today.js";

/** Scroll [node] into view when [on] turns true: what is being read may be off screen. */
const follow = on => node => {
  if (on && !node.__on) node.scrollIntoView({ block: "nearest", behavior: "smooth" });
  node.__on = on;
};

let keysOn = false;
/** The arrow keys turn the pages of the detail screen on top. */
function arrowKeys(model) {
  if (keysOn) return;
  keysOn = true;
  addEventListener("keydown", e => {
    const top = model.top;
    if ((top?.type !== "detail" && top?.type !== "write") || model.overlay || e.target.matches?.("input, textarea")) return;
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    top.turn?.(d);
  }, true);
}

export function DetailScreen(model, route) {
  const ui = model.ui;
  const repo = model.repo;
  if (!ui || !repo) return null;
  arrowKeys(model);
  route.sid ??= Math.random().toString(36).slice(2);
  const page = Math.max(0, Math.min(route.page, route.list.length - 1));
  route.page = page;
  const index = route.list[page];
  const card = repo.cards[index];
  // Show this card in the engine. Coming back from another screen is not turning a page: stay silent.
  if (!route.opened || ui.card.char !== card.char) {
    const back = route.opened && route.shown === page;
    route.opened = true; route.shown = page;
    queueMicrotask(() => { if (model.top === route) model.act(e => e.go(index, !back)); });
  }
  const many = route.list.length > 1;
  const turn = d => {
    const to = route.page + d;
    if (to < 0 || to >= route.list.length || route.busy) return;
    const track = document.getElementById("pager-" + route.sid);
    if (!track || !model.motion) { route.page = to; model.refresh(); return; }
    slide(track, route, d, model);
  };
  route.turn = turn;
  const pages = [];
  for (let p = Math.max(0, page - 1); p <= Math.min(route.list.length - 1, page + 1); p++) pages.push(p);
  const curCard = ui.card.char === card.char ? ui : null;
  return h("div", { style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } },
    h("div", { class: "row", style: { padding: "4px 8px", gap: "4px" } },
      h(IconBtn, { icon: "back", label: t("返回", "Back"), onClick: () => model.back() }),
      h("div", { class: "grow" }),
      many ? [
        h(IconBtn, { key: "prev", icon: "left", label: t("上一个", "Previous"), disabled: page === 0, onClick: () => turn(-1) }),
        h("div", { key: "count", class: "muted", style: { fontSize: "15px", minWidth: "64px", textAlign: "center" } }, `${page + 1} / ${route.list.length}`),
        h(IconBtn, { key: "next", icon: "right", label: t("下一个", "Next"), disabled: page === route.list.length - 1, onClick: () => turn(1) }),
      ] : null),
    h("div", { class: "pager", ref: node => setupSwipe(node, route, model) },
      h("div", { class: "track", id: "pager-" + route.sid, hook: node => { if (!route.busy) { node.style.transition = "none"; node.style.transform = ""; } } },
        pages.map(p => {
          const i = route.list[p];
          const c = repo.cards[i];
          return h("div", { key: "p" + i, class: "pagewrap", style: { left: (p - page) * 100 + "%" }, "aria-hidden": p === page ? null : "true" },
            h(Scroll, { model, id: `detail-${route.sid}-${i}` }, Page(model, ui, c, p === page && ui.card.char === c.char)));
        }))),
    StatusBar(model, curCard));
}

/** Slide the track one page over, then turn the page. */
function slide(track, route, d, model, from = 0) {
  const w = track.offsetWidth;
  route.busy = true;
  track.style.transition = "none";
  track.style.transform = `translateX(${from}px)`;
  track.offsetWidth;   // apply the start before the transition
  track.style.transition = "transform .26s cubic-bezier(.2,.7,.3,1)";
  track.style.transform = `translateX(${-d * w}px)`;
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    route.busy = false;
    route.page += d;
    model.refresh();
  };
  track.addEventListener("transitionend", end, { once: true });
  setTimeout(end, 400);
}

/** A finger dragging sideways moves the pages; up and down stays the page's own scrolling. */
function setupSwipe(node, route, model) {
  let start = null, dx = 0, lock = null, last = 0, lastT = 0, v = 0, moved = false;
  const track = () => node.firstChild;
  node.addEventListener("pointerdown", e => {
    if (route.busy || e.button > 0 || e.pointerType === "pen") return;   // the pencil uses the arrows
    start = [e.clientX, e.clientY]; dx = 0; lock = null; last = e.clientX; lastT = e.timeStamp; v = 0; moved = false;
  });
  node.addEventListener("pointermove", e => {
    if (!start) return;
    const x = e.clientX - start[0], y = e.clientY - start[1];
    if (!lock) {
      if (Math.hypot(x, y) < 8) return;
      lock = Math.abs(x) > Math.abs(y) * 1.2 ? "x" : "y";
      if (lock === "y") { start = null; return; }
      try { node.setPointerCapture(e.pointerId); } catch { }
    }
    moved = true;
    const n = route.list.length;
    // Past the first or last page it only gives a little.
    dx = (route.page === 0 && x > 0) || (route.page === n - 1 && x < 0) ? x / 3 : x;
    v = (e.clientX - last) / Math.max(1, e.timeStamp - lastT) * 1000; last = e.clientX; lastT = e.timeStamp;
    const tr = track();
    tr.style.transition = "none";
    tr.style.transform = `translateX(${dx}px)`;
  });
  const up = e => {
    if (!start) return;
    start = null;
    if (lock !== "x") return;
    if (e.type === "pointercancel") { dx = 0; v = 0; }
    const w = node.offsetWidth, n = route.list.length;
    const d = dx < -w * .25 || (v < -600 && dx < 0) ? 1 : dx > w * .25 || (v > 600 && dx > 0) ? -1 : 0;
    const tr = track();
    if (d && route.page + d >= 0 && route.page + d < n) { slide(tr, route, d, model, dx); return; }
    tr.style.transition = "transform .22s ease-out";
    tr.style.transform = "";
  };
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", up);
  // A drag is not a tap on what it started on.
  node.addEventListener("click", e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}

/** Writing a character of a list: the write screen can go on to its neighbours, and this page follows. */
function writeRoute(model, char) {
  const from = model.top?.type === "detail" ? model.top : null;
  const page = from ? from.list.indexOf(model.repo.pos.get(char)) : -1;
  return page >= 0 ? { type: "write", char, list: from.list, page, from } : { type: "write", char };
}

function Page(model, ui, card, current) {
  const strokes = model.strokes.get(card.char);
  const play = current && model.strokePlay?.char === card.char ? model.strokePlay : null;
  return h("div", { class: "detail" },
    h("div", { class: "detail-left" },
      Reading(model, card, current),
      h("div", { hook: follow(!!play && !play.finished), style: { borderRadius: "14px" } },
        h(TianZiGe, { strokes, play, size: 236, label: card.char, onClick: () => model.act(e => e.speakChar()) })),
      current ? StrokeCaption(model, card.char) : null,
      h("div", { class: "row", style: { width: "100%", justifyContent: "space-evenly", gap: "4px" } },
        h(Tool, { icon: "sound", name: t("读音", "Sound"), active: current && model.speaking.spellPart >= 0, onClick: () => model.act(e => e.speakChar()) }),
        h(Tool, { icon: "play", name: t("笔顺", "Strokes"), active: !!play && !play.finished, onClick: () => model.act(e => e.playStrokes()) }),
        h(Tool, { icon: "brush", name: t("写字", "Write"), onClick: () => model.open(writeRoute(model, card.char)) }),
        h(Tool, { icon: "playlist", name: t("连读", "Read all"), onClick: () => model.act(e => e.readNext()) }))),
    h("div", { class: "detail-right" },
      h(Panel, null,
        h("div", { class: "row between" },
          h(Heading, { zh: "词组", en: "Words", style: { paddingLeft: "10px" } }),
          card.words.length ? h(IconBtn, { icon: "sound", label: t("全部读", "Read all the words"), tint: "var(--sealInk)", onClick: () => model.act(e => e.readWords()) }) : null),
        WordList(model, card, current)),
      HookPanel(model, card),
      Relatives(model, card, current),
      current ? History(model, ui) : null));
}

function Relatives(model, card, current) {
  const rel = model.repo.related.get(card.char);
  const phon = model.repo.phonetic.get(card.char);
  const rows = [
    [t("近义字", "Similar"), 0, rel?.synonyms ?? ""], [t("反义字", "Opposite"), 1, rel?.antonyms ?? ""], [t("声旁", "Sound part"), 9, phon?.char ?? ""],
    [t("形近字", "Look-alike"), 2, rel?.shape ?? ""], [t("音近字", "Sounds like"), 3, rel?.sound ?? ""],
  ].filter(r => r[2].length);
  if (!rows.length) return null;
  return h(Panel, null,
    h("div", { class: "row between", style: { minHeight: "44px" } },
      h(Heading, { zh: "相关的字", en: "Related", style: { paddingLeft: "10px" } }),
      rel?.shape ? h("button", { class: "textbtn", onClick: () => CompareSheet(model, [card.char, ...rel.shape]) }, t("比一比", "Compare")) : null),
    rows.map(([name, kind, chars]) => h("div", { key: "rel" + kind, class: "row", style: { padding: "5px 0", gap: "0" } },
      h("div", { class: "muted", style: { width: Lang.english ? "92px" : "62px", paddingLeft: "10px", fontSize: "14px", flex: "none" } }, name),
      h("div", { class: "hscroll", style: { gap: "7px" } }, [...chars].map((c, k) => {
        const other = model.repo.card(c);
        const on = current && model.speaking.relatedKind === kind && model.speaking.related === k;
        const g = model.strokes.get(c);
        return h("button", {
          key: c + k, class: "relchar", hook: follow(on), style: { background: on ? "var(--sealSoft)" : "var(--paper)" }, "aria-label": c,
          onClick: () => { if (other) model.openChar(c); else if (phon) model.speakPhonetic(phon); },
        },
          g.length ? h(Glyph, { strokes: g, size: 34, ink: other ? C.ink : C.muted })
            : h("span", { style: { fontSize: "27px", lineHeight: "34px", color: "var(--muted)" } }, c),
          h("span", { class: "muted", style: { fontSize: "12px", lineHeight: "15px" } }, other?.pinyin ?? phon?.pinyin ?? ""));
      })))));
}

function History(model, ui) {
  if (ui.status === "none" && !ui.history.length) return null;
  const m = model.memory(ui.card.char);
  return h(Panel, null,
    h(Heading, { zh: "学习记录", en: "History", style: { paddingLeft: "10px", paddingBottom: "4px" } }),
    m ? MemoryLadder(m, model.today()) : null,
    ui.canReview ? h("button", { class: "row between checkrow", role: "checkbox", "aria-checked": ui.reviewed ? "true" : "false", onClick: () => model.act(e => e.toggleReviewed()) },
      h("span", { style: { fontSize: "16px" } }, t("今天复习过了", "Reviewed today")),
      h("span", { class: "checkbox" + (ui.reviewed ? " on" : "") }, ui.reviewed ? h(Icon, { name: "check", size: 20 }) : null)) : null,
    [...ui.history].reverse().map((x, k) => {
      const [text, color] = x.what === "known" ? [t("学会了", "Learned"), "var(--jadeInk)"]
        : x.what === "learning" ? [t("开始学习", "Started learning"), "var(--amberInk)"]
          : x.what === "none" ? [t("移出列表", "Taken off the list"), "var(--muted)"]
            : x.what === "forgot" ? [t("复习，没记住", "Reviewed: forgot"), "var(--amberInk)"]
              : [t("复习，记得", "Reviewed: remembered"), "var(--ink)"];
      return h("div", { key: k, class: "row between", style: { padding: "5px 10px", fontSize: "15px" } },
        h("span", { style: { color } }, text),
        h("span", { class: "muted" }, x.date.slice(5).replace("-", "/")));
    }));
}

/** The steps of the forgetting curve behind the character, and when it comes back. */
function MemoryLadder(m, today) {
  const S = StudyEngine.SRS_DAYS.length;
  const bars = [];
  for (let k = 1; k <= S; k++) bars.push(h("div", { key: k, style: { flex: 1, height: 6 + 2.5 * k + "px", borderRadius: "4px", background: k <= m.stage ? "var(--jade)" : "var(--line)" } }));
  const days = m.due ? Math.round((parseDay(m.due) - parseDay(today)) / 864e5) : 0;
  return h("div", { style: { display: "flex", flexDirection: "column", gap: "6px", padding: "10px" } },
    h("div", { class: "row", style: { gap: "4px", alignItems: "flex-end" } }, bars),
    h("div", { class: "muted", style: { fontSize: "15px" } },
      t(`记忆第 ${m.stage} 级，共 ${S} 级　`, `Memory level ${m.stage} of ${S}, `) +
      (days <= 0 ? t("该复习了", "time to review") : days === 1 ? t("明天再复习", "next review tomorrow") : t(`${days} 天后再复习`, `next review in ${days} days`))));
}

/** Where the character stands: one tap to move it. */
function StatusBar(model, ui) {
  return h("div", { class: "statusbar" },
    h("div", { class: "seg", role: "radiogroup" },
      [["none", t("待学习", "To learn")], ["learning", t("学习中", "Learning")], ["known", t("学会了", "Learned")]].map(([st, name]) => {
        const on = ui?.status === st;
        return h("button", {
          key: st, role: "radio", "aria-checked": on ? "true" : "false", onClick: () => { if (ui) model.act(e => e.mark(st)); },
          style: on ? { background: statusColors(st)[0], color: st === "none" ? "var(--card)" : "#fff", fontWeight: 600 } : null,
        }, name);
      })));
}
