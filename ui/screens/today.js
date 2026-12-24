// 今天: who is learning, the day's four stamps, this week, the review and the new characters. As Today.kt.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, count } from "../lang.js";
import { Glyph, Seal, C } from "../glyph.js";
import { BigButton, Heading, Panel, Tile, Avatar, Scroll, IconBtn, Dialog } from "../widgets.js";
import { Tab } from "../model.js";
import { ExportCard } from "../export.js";
import { StudyEngine } from "../../core/studyEngine.js";

export function TodayTab(model) {
  const ui = model.ui;
  const hr = new Date().getHours();
  const forgotten = model.recentlyForgotten();
  return h(Scroll, { model, id: "today" }, h("div", { class: "page" },
    h("div", { class: "row between" },
      h("div", null,
        h("div", { class: "muted", style: { fontSize: "15px" } }, hr < 11 ? t("早上好", "Good morning") : hr < 13 ? t("中午好", "Good afternoon") : hr < 18 ? t("下午好", "Good afternoon") : t("晚上好", "Good evening")),
        h("div", { class: "title" }, ui.user)),
      h(Avatar, { name: ui.user, size: 54, onClick: () => LearnerSheet(model) })),
    ExportCard(model),
    Stamps(model, ui),
    Week(model),
    ReviewCard(model, ui),
    NewCard(model, ui),
    forgotten.length ? h("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } },
      h(Heading, { zh: "再看一眼", en: "Forgotten this week", style: { paddingLeft: "4px" } }),
      h("div", { class: "hscroll" }, forgotten.map((c, k) => h(Tile, { model, char: c, size: 66, key: c, onClick: () => model.openCards(forgotten.map(x => model.repo.pos.get(x)).filter(x => x !== undefined), k) })))) : null,
  ));
}

/** The day's four stamps: 温 the review, 新 the new characters, 练 a round of practice, 读 something to read. */
function Stamps(model, ui) {
  const practised = (model.play.days.get(model.today()) ?? 0) >= 10;
  const read = model.play.readOn === model.today();
  const stamps = [
    ["温", t("复习", "Review"), ui.queueSize > 0 && ui.queueDone === ui.queueSize, () => { if (ui.queueDone < ui.queueSize) model.open({ type: "review" }); }],
    ["新", t("新字", "New"), ui.freshSize > 0 && ui.freshDone === ui.freshSize, () => { if (ui.freshDone < ui.freshSize) model.open({ type: "learn" }); }],
    ["练", t("练一练", "Practice"), practised, () => model.setTab(Tab.PLAY)],
    ["读", t("读一读", "Read"), read, () => model.setTab(Tab.READ)],
  ];
  return h("div", { class: "row between", style: { padding: "0 4px" } }, stamps.map(([char, name, done, go], k) => {
    const strokes = model.strokes.get(char);
    return h("button", { key: char, onClick: go, "aria-label": name + (done ? t("，完成", ", done") : t("，还没做", ", not yet")),
      style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", padding: "6px", borderRadius: "16px" } },
      done ? h(Seal, { glyphs: [strokes], size: 66, angle: [-7, 5, -4, 8][k] })
        : h("div", { style: { width: "66px", height: "66px", border: "1.5px solid color-mix(in srgb, var(--muted) 45%, transparent)", borderRadius: "14px", display: "flex", alignItems: "center", justifyContent: "center" } },
          h(Glyph, { strokes, size: 48, ink: C.muted + "8c" })),
      h("div", { style: { fontSize: "14px", color: done ? "var(--sealInk)" : "var(--muted)" } }, name));
  }));
}

const WEEK = () => t("一二三四五六日", "MTWTFSS");
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseDay = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

/** This week, one seal for each day with a review. */
function Week(model) {
  const [days, streak] = model.calendar();
  const today = parseDay(model.today());
  const monday = new Date(today); monday.setDate(today.getDate() - (today.getDay() + 6) % 7);
  return h("button", { class: "panel", onClick: () => model.setTab(Tab.ME), "aria-label": t("日历", "Calendar"),
    style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: "14px 16px" } },
    [0, 1, 2, 3, 4, 5, 6].map(k => {
      const d = new Date(monday); d.setDate(monday.getDate() + k);
      const isToday = ymd(d) === ymd(today);
      return h("div", { key: k, style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "6px" } },
        h("div", { style: { fontSize: "13px", color: isToday ? "var(--sealInk)" : "var(--muted)" } }, WEEK()[k]),
        DaySeal(d, days.has(ymd(d)), isToday, 34));
    }),
    h("div", { style: { width: "60px", display: "flex", flexDirection: "column", alignItems: "center" } },
      h("div", { class: "row", style: { gap: "2px" } }, h(Icon, { name: "fire", size: 20, style: { color: streak > 0 ? "var(--sealInk)" : "var(--muted)" } }),
        h("b", { style: { fontSize: "24px" } }, streak)),
      h("div", { class: "muted", style: { fontSize: "12px", whiteSpace: "nowrap" } }, t("连续", "in a row"))));
}

/** A day of the calendar; pressed with a seal, a little crooked, when something was reviewed. */
export function DaySeal(day, lit, today, size) {
  return h("div", { style: { width: size + "px", height: size + "px", position: "relative", display: "flex", alignItems: "center", justifyContent: "center" } },
    lit ? h("div", { style: { position: "absolute", inset: 0, borderRadius: "8px", background: "var(--seal)", transform: `rotate(${day.getDate() * 37 % 11 - 5}deg)` } })
      : today ? h("div", { style: { position: "absolute", inset: 0, borderRadius: "8px", border: "1.5px solid var(--sealInk)" } }) : null,
    h("span", { style: { position: "relative", fontSize: "14px", fontWeight: lit || today ? 700 : 400, color: lit ? "#fff" : today ? "var(--sealInk)" : "var(--muted)" } }, day.getDate()));
}

function ReviewCard(model, ui) {
  const left = ui.queueSize - ui.queueDone;
  if (ui.queueSize > 0 && left === 0) {
    return h(Panel, null,
      h("div", { class: "row" },
        h("div", { class: "grow" },
          h("div", { style: { fontSize: "23px", fontWeight: 700 } }, t("今日复习完成", "Today’s review is done")),
          h("div", { class: "muted", style: { fontSize: "15px" } }, t(`${ui.queueSize} 个字都记过了`, `${count(ui.queueSize, "character")} reviewed`))),
        h(Seal, { glyphs: [model.strokes.get("好")], size: 66 })),
      h(BigButton, { zh: `再来 ${StudyEngine.EXTRA_REVIEW} 个`, en: `${StudyEngine.EXTRA_REVIEW} more`, fill: C.sealSoft, ink: C.sealInk,
        onClick: () => { model.act(e => e.moreReview()); if ((model.ui.queueSize ?? 0) > ui.queueDone) model.open({ type: "review" }); } }),
      AskBy(model, C.ink, C.paper, C.card));
  }
  let next = "";
  if (left > 0) model.act(e => { next = e.nextInQueue() ?? ""; });
  return h("div", { style: { background: "var(--seal)", borderRadius: "24px", padding: "20px", color: "#fff", display: "flex", flexDirection: "column", gap: "0" } },
    h("div", { class: "row" },
      h("div", { class: "grow" },
        h("div", { style: { fontSize: "17px", opacity: .9 } }, t("今日复习", "Today’s review")),
        left > 0 ? h("div", { class: "row", style: { alignItems: "baseline", gap: "4px" } },
          h("span", { style: { fontSize: "56px", lineHeight: 1.05, fontWeight: 700 } }, left),
          h("span", { style: { fontSize: "18px" } }, t(" 个字等你", " to review")))
          : h("div", { style: { fontSize: "19px", padding: "8px 0" } }, t("学会新字以后，明天开始复习", "Learn new characters first; reviews start tomorrow"))),
      left > 0 ? CardStack(model, next) : null),
    left > 0 ? [
      h("div", { style: { height: "12px" } }),
      Beads(ui.queueDone, ui.queueSize, "#fff", "rgba(255,255,255,.3)"),
      h("div", { style: { height: "14px" } }),
      h(BigButton, { zh: ui.queueDone === 0 ? "开始复习" : "接着复习", en: ui.queueDone === 0 ? "Start review" : "Continue", fill: "#fff", ink: "#B02E18", onClick: () => model.open({ type: "review" }) }),
      AskBy(model, "#fff", "rgba(0,0,0,.16)", "rgba(255,255,255,.22)"),
    ] : null);
}

/** How to be asked: turn the card and judge for oneself, or answer a question the app checks. */
function AskBy(model, ink, back, chosen) {
  return h("div", { class: "row", role: "radiogroup", style: { marginTop: "12px", background: back, borderRadius: "14px", padding: "4px", gap: 0 } },
    [[false, t("翻卡，自己判断", "I judge myself")], [true, t("答题，app 判断", "The app checks")]].map(([checked, name]) => {
      const on = model.checked === checked;
      return h("button", { key: name, role: "radio", "aria-checked": on ? "true" : "false", onClick: () => model.changeChecked(checked),
        style: { flex: 1, minHeight: "46px", borderRadius: "11px", background: on ? chosen : "transparent", color: ink, opacity: on ? 1 : .8, fontWeight: on ? 600 : 400, fontSize: "15px" } }, name);
    }));
}

/** The pile of cards waiting, the next one on top. */
function CardStack(model, char) {
  const card = (rot, bg, child) => h("div", { style: { position: "absolute", width: "74px", height: "74px", borderRadius: "14px", background: bg, transform: `rotate(${rot}deg)`, display: "flex", alignItems: "center", justifyContent: "center" } }, child);
  return h("div", { style: { width: "96px", height: "96px", position: "relative", display: "flex", alignItems: "center", justifyContent: "center" } },
    card(13, "rgba(255,255,255,.35)"), card(4, "rgba(255,255,255,.6)"),
    card(-5, "#FFFDF9", char ? h(Glyph, { strokes: model.strokes.get(char), size: 60, ink: "#26221D" }) : null));
}

/** One bar for every seg characters. */
export function Beads(done, total, on, off, seg = StudyEngine.SEGMENT, style) {
  const bars = [];
  for (let s = 0; s < Math.ceil(total / seg); s++) {
    const size = Math.min(seg, total - s * seg);
    const part = Math.max(0, Math.min(1, (done - s * seg) / size));
    bars.push(h("div", { key: s, style: { flex: size, height: "7px", borderRadius: "4px", background: off, overflow: "hidden" } },
      h("div", { style: { height: "100%", width: part * 100 + "%", background: on } })));
  }
  return h("div", { style: { display: "flex", gap: "5px", width: "100%", ...style } }, bars);
}

function NewCard(model, ui) {
  let fresh = [];
  model.act(e => { fresh = e.todayReview().fresh ?? []; });
  if (!fresh.length) return null;
  const done = ui.freshDone === ui.freshSize;
  return h(Panel, null,
    h("div", { class: "row between" },
      h(Heading, { zh: "学新字", en: "New characters" }),
      h("b", { style: { color: "var(--jadeInk)", fontSize: "16px" } }, `${ui.freshDone} / ${ui.freshSize}`)),
    h("div", { style: { display: "flex", flexWrap: "wrap", gap: "10px", padding: "6px 0" } }, fresh.map(c => {
      let learned = false; model.act(e => { learned = e.statusOf(c) !== "none"; });
      return h(Tile, { model, char: c, size: 80, key: c, fill: learned ? C.jade : C.paper, ink: learned ? "#fff" : C.ink, onClick: () => model.openChar(c) });
    })),
    done ? h(BigButton, { zh: `再学 ${StudyEngine.NEW_PER_DAY} 个`, en: `${StudyEngine.NEW_PER_DAY} more`, fill: C.jadeSoft, ink: C.jadeInk,
      onClick: () => { model.act(e => e.moreNew()); if ((model.ui?.freshSize ?? 0) > ui.freshSize) model.open({ type: "learn" }); } })
      : h(BigButton, { zh: ui.freshDone === 0 ? "开始学" : "接着学", en: "Learn", fill: C.jade, onClick: () => model.open({ type: "learn" }) }));
}

/** Who is learning: a sheet of the learners, where one can be added and an added one removed. */
export function LearnerSheet(model) {
  const close = () => model.showOverlay(null);
  model.showOverlay(() => {
    const ui = model.ui;
    return h("div", { class: "scrim", onClick: e => { if (e.target === e.currentTarget) close(); } },
      h("div", { class: "sheet" },
        h(Heading, { zh: "谁在学？", en: "Who is learning?", style: { padding: "0 6px 8px" } }),
        ui.users.map(u => {
          const pick = () => { if (u !== ui.user) model.act(e => { e.switchUser(u); e.leaveSession(); }); close(); };
          return h("div", { key: "u-" + u, class: "learner" + (u === ui.user ? " on" : "") },
            h("button", { class: "row grow", onClick: pick, "aria-current": u === ui.user ? "true" : null },
              h(Badge, { name: u, on: u === ui.user }),
              h("span", { class: "grow name" }, u),
              u === ui.user ? h(Icon, { name: "check", style: { color: "var(--sealInk)" } }) : null),
            StudyEngine.isAdded(u) ? h(IconBtn, { icon: "delete", label: t(`删除 ${u}`, `Remove ${u}`), tint: "var(--muted)", onClick: () => RemoveLearner(model, u) }) : null);
        }),
        h("button", { key: "add", class: "learner add", onClick: () => AddLearner(model) },
          h("span", { class: "plus" }, h(Icon, { name: "plus" })), h("span", { class: "grow name" }, t("加一个学习者", "Add a learner")))));
  });
}

/** An avatar that is only a picture: the whole row is the button. */
const Badge = ({ name, on }) => h("span", { class: "badge" + (on ? " on" : ""), "aria-hidden": "true" }, h("span", null, [...name][0]));

/** A name to type, at the top of the screen where the keyboard does not cover it. */
function AddLearner(model) {
  const st = { name: "", error: null };
  const back = () => LearnerSheet(model);
  const why = {
    empty: () => t("先写一个名字", "Type a name first"),
    long: () => t(`名字最多 ${StudyEngine.NAME_MAX} 个字`, `At most ${StudyEngine.NAME_MAX} characters`),
    taken: () => t("已经有叫这个名字的人了", "There is already a learner of that name"),
  };
  const add = e => {
    e.preventDefault();
    st.error = model.addLearner(st.name);
    if (st.error) { model.refresh(); return; }
    document.activeElement?.blur?.();
    model.showOverlay(null);
  };
  model.showOverlay(() => h("div", { class: "scrim top", key: "add-learner", onClick: e => { if (e.target === e.currentTarget) back(); } },
    h("form", { class: "dialog", role: "dialog", onSubmit: add },
      h("div", { style: { fontSize: "21px", fontWeight: 600 } }, t("新的学习者", "A new learner")),
      h("input", {
        id: "learner-name", class: "field", type: "text", value: st.name, autocomplete: "off", autocapitalize: "words", autocorrect: "off", spellcheck: "false", enterkeyhint: "done",
        placeholder: t("名字", "Name"), "aria-label": t("名字", "Name"),
        onInput: e => { st.name = e.target.value; if (st.error) { st.error = null; model.refresh(); } },
        // iPad leaves the page shifted up after the keyboard goes away.
        onBlur: () => setTimeout(() => scrollTo(0, 0), 50),
      }),
      h("div", { class: "small", role: "status", style: { color: st.error ? "var(--sealInk)" : "var(--muted)", minHeight: "20px" } },
        st.error ? why[st.error]() : t("从零开始学，不影响其他人的进度。", "Starts from the beginning; nobody else’s progress changes.")),
      h("div", { class: "actions" },
        h("button", { type: "button", onClick: back, style: { color: "var(--muted)" } }, t("取消", "Cancel")),
        h("button", { type: "submit" }, t("添加", "Add"))))));
  // Drawn and focused within the tap itself: only then does the iPad bring up the keyboard.
  model.render();
  document.getElementById("learner-name")?.focus();
}

function RemoveLearner(model, name) {
  model.showOverlay(() => h(Dialog, {
    title: t(`删除 ${name}？`, `Remove ${name}?`),
    text: t(`${name} 的学习进度、练习记录和字单会从这台设备上删除。学习进度会留一份备份，可以在“我的 → 恢复备份”里找回；练习记录和字单找不回来。其他人的进度不变。`,
      `${name}’s progress, practice records and lists are removed from this device. The progress is kept as a backup (Me → Restore a backup); the records and lists are not. Everyone else’s progress stays as it is.`),
    ok: t("删除", "Remove"), onOk: () => model.removeLearner(name), onClose: () => LearnerSheet(model),
  }));
}
