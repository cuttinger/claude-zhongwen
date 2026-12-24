// 我的: the learner, the counts, the language, the seals, how well things stick, the calendar, the settings
// and the progress file. As Me.kt, without the daily reminder (a web app cannot send one) and with the
// offline copy.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, count, Lang } from "../lang.js";
import { Seal, C } from "../glyph.js";
import { Heading, Panel, IconBtn, Toggle, Line, Tile, Avatar, Sheet, Dialog, Scroll } from "../widgets.js";
import { OfflinePanel } from "../offline.js";
import { lastExport } from "../export.js";
import { local } from "./session.js";
import { LearnerSheet, DaySeal, parseDay } from "./today.js";
import { sealAngle } from "./seals.js";
import { View, StudyEngine } from "../../core/studyEngine.js";

export function MeTab(model) {
  const ui = model.ui;
  if (!ui) return null;
  return h(Scroll, { model, id: "me" }, h("div", { class: "page", style: { gap: "14px" } },
    h("div", { class: "row", style: { gap: "14px" } },
      h(Avatar, { name: ui.user, size: 60, onClick: () => LearnerSheet(model) }),
      h("div", { class: "grow", style: { fontSize: "26px", fontWeight: 700 } }, ui.user),
      h("button", { class: "textbtn", onClick: () => LearnerSheet(model) }, t("换人", "Switch"))),
    h(Panel, null, h("div", { class: "row" }, [
      [ui.counts.get(View.KNOWN), t("学会了", "Learned"), "var(--jadeInk)"], [ui.counts.get(View.LEARNING), t("学习中", "Learning"), "var(--amberInk)"],
      [ui.reviewedKnown + ui.reviewedLearning, t("今天复习", "Done today"), "var(--ink)"],
    ].map(([n, name, color]) => h("div", { key: name, class: "grow", style: { display: "flex", flexDirection: "column", alignItems: "center" } },
      h("div", { style: { fontSize: "34px", lineHeight: "40px", fontWeight: 700, color } }, n ?? 0),
      h("div", { class: "muted", style: { fontSize: "14px" } }, name))))),
    LanguagePanel(model),
    SealShelf(model),
    MemoryReport(model, ui),
    Calendar(model),
    h(Panel, null,
      h(Heading, { zh: "声音和动画", en: "Sound and motion" }),
      h("div", { class: "row", style: { minHeight: "54px" } },
        h("span", { style: { fontSize: "16px" } }, t("词组语速", "Word speed")),
        h("input", {
          type: "range", class: "grow slider", min: "0.4", max: "1.2", step: "0.1", value: String(model.speed), "aria-label": t("词组语速", "Word speed"),
          onInput: e => model.changeSpeed(Math.round(Number(e.target.value) * 10) / 10),
        }),
        h("span", { class: "muted", style: { fontSize: "16px", minWidth: "28px" } }, model.speed.toFixed(1))),
      h(Toggle, { name: t("拼读", "Spell it out"), note: t("先读声母、韵母，再读整个字", "Say the initial and the final, then the whole character"), on: model.spell, onChange: v => model.changeSpell(v) }),
      h(Toggle, { name: t("翻到新字时自动读", "Read each new card aloud"), on: model.autoSpeak, onChange: v => model.changeAutoSpeak(v) }),
      h(Toggle, { name: t("答题音效", "Answer sounds"), note: t("答对一声琴音，连着答对会越来越高", "A note for each right answer, rising with every one in a row"), on: model.effects, onChange: v => model.changeEffects(v) }),
      h(Toggle, { name: t("翻卡和盖章动画", "Card and stamp animations"), note: t("笔顺动画一直有，不受这里影响", "Stroke order is always animated"), on: model.motion, onChange: v => model.changeMotion(v) })),
    ProgressPanel(model),
    OfflinePanel(model),
    h("div", { class: "muted", style: { padding: "0 6px", fontSize: "12px", lineHeight: "17px" } },
      t("英文释义：大多为儿童用语手工编写，其余来自 CC-CEDICT（CC BY-SA 4.0）。笔顺：Hanzi Writer / Make Me a Hanzi（Arphic Public License）。",
        "English meanings: mostly written by hand for children, the rest from CC-CEDICT (CC BY-SA 4.0). Stroke order: Hanzi Writer / Make Me a Hanzi (Arphic Public License)."))));
}

/** Both names are always in their own language, so it can be found from either side. */
function LanguagePanel(model) {
  return h(Panel, null,
    h(Heading, { zh: "界面语言", en: "Language" }),
    h("div", { class: "seg", role: "radiogroup", style: { marginTop: "4px" } }, [[false, "中文"], [true, "English"]].map(([english, name]) =>
      h("button", { key: name, class: Lang.english === english ? "on" : "", role: "radio", "aria-checked": Lang.english === english ? "true" : "false", lang: english ? "en" : "zh-CN",
        onClick: () => model.changeLanguage(english) }, name))));
}

/** The newest seals, as the way into the album. */
function SealShelf(model) {
  const all = model.seals();
  const won = all.filter(s => s.won);
  let next = null;
  for (const s of all) if (!s.won && (!next || s.have / s.goal > next.have / next.goal)) next = s;
  return h("button", { class: "panel", style: { textAlign: "left", gap: "12px" }, onClick: () => model.open({ type: "seals" }) },
    h("div", { class: "row", style: { width: "100%" } },
      h(Heading, { zh: "印谱", en: "Seals", class: "grow" }),
      h("span", { class: "muted", style: { fontSize: "15px" } }, `${won.length} / ${all.length}`),
      h(Icon, { name: "right", class: "muted" })),
    won.length ? h("div", { class: "row", style: { gap: "12px" } },
      won.slice(-4).map(s => h(Seal, { key: s.text, glyphs: [...s.text].map(c => model.strokes.get(c)), size: 58, angle: sealAngle(s.text) }))) : null,
    next ? h("div", { class: "muted", style: { fontSize: "15px" } }, t(`下一个：${next.zh}（${next.have} / ${next.goal}）`, `Next: ${next.en} (${next.have} / ${next.goal})`)) : null);
}

/** How well things stick: where the characters stand on the forgetting curve, and what the next week brings. */
function MemoryReport(model, ui) {
  if (!model.met().length) return null;
  const memo = local(model, "me.report", () => ({}));
  if (memo.ui !== ui) {
    memo.ui = ui;
    model.act(e => {
      memo.stages = e.stages(); memo.ahead = e.forecast(7);
      const days = e.recall(7);
      memo.recall = [days.reduce((n, d) => n + d[1], 0), days.reduce((n, d) => n + d[2], 0)];
    });
  }
  const [right, all] = memo.recall;
  const today = parseDay(model.today());
  const dayLabel = k => {
    if (k === 0) return t("今天", "Today");
    const d = new Date(today); d.setDate(today.getDate() + k);
    return t("周" + "日一二三四五六"[d.getDay()], d.toLocaleDateString("en", { weekday: "short" }));
  };
  const hard = model.hard();
  return h(Panel, null,
    h(Heading, { zh: "记得多牢", en: "How well it sticks" }),
    all > 0 ? h("div", { class: "row", style: { gap: "0", alignItems: "flex-end", paddingTop: "6px" } },
      h("span", { style: { fontSize: "34px", lineHeight: "40px", fontWeight: 700 } }, `${Math.floor(right * 100 / all)}%`),
      h("span", { class: "muted", style: { fontSize: "14px", paddingBottom: "6px" } }, t("　最近 7 个复习日，第一次就记得", "  first try, last 7 review days"))) : null,
    h("div", { class: "subhead" }, t("每个字现在能记多久", "How long each character lasts now")),
    Bars(memo.stages, [t("新", "New"), ...StudyEngine.SRS_DAYS.map(d => d < 30 ? t(`${d}天`, `${d}d`) : t(`${d / 30}月`, `${d / 30}mo`))], "var(--jade)"),
    h("div", { class: "subhead" }, t("往后七天要复习的字", "Reviews in the next seven days")),
    Bars(memo.ahead, memo.ahead.map((_, k) => dayLabel(k)), "var(--amber)"),
    hard.length ? [
      h("div", { key: "hh", class: "subhead" }, t("最容易忘的字", "Easiest to forget")),
      h("div", { key: "hl", class: "hscroll" }, hard.map((c, k) => h(Tile, { key: c, model, char: c, size: 54, fill: C.paper,
        onClick: () => model.openCards(hard.map(x => model.repo.pos.get(x)).filter(x => x !== undefined), k) }))),
    ] : null);
}

/** One series, the numbers on the bars themselves. */
function Bars(values, labels, color) {
  const top = Math.max(1, ...values);
  return h("div", { class: "row bars", style: { gap: "4px", alignItems: "flex-end" } }, values.map((v, k) =>
    h("div", { key: k, class: "grow", style: { display: "flex", flexDirection: "column", alignItems: "center" }, "aria-label": `${labels[k]} ${v}` },
      h("div", { style: { fontSize: "12px", lineHeight: "16px", whiteSpace: "nowrap", minHeight: "16px" } }, v > 0 ? v : ""),
      h("div", { style: { width: "100%", maxWidth: "24px", height: (v === 0 ? 1 : 4 + 72 * v / top) + "px", background: v === 0 ? "var(--line)" : color, borderRadius: "4px 4px 0 0" } }),
      h("div", { style: { width: "100%", height: "1px", background: "var(--line)" } }),
      h("div", { class: "muted", style: { fontSize: "11px", lineHeight: "16px", whiteSpace: "nowrap" } }, labels[k]))));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad2 = n => String(n).padStart(2, "0");

function Calendar(model) {
  const [days, streak] = model.calendar();
  const todayS = model.today();
  const now = [Number(todayS.slice(0, 4)), Number(todayS.slice(5, 7))];
  const st = local(model, "me.calendar", () => ({ ym: now }));
  const [y, m] = st.ym;
  const isNow = y === now[0] && m === now[1];
  const move = d => { const x = new Date(y, m - 1 + d, 1); st.ym = [x.getFullYear(), x.getMonth() + 1]; model.refresh(); };
  const first = new Date(y, m - 1, 1);
  const length = new Date(y, m, 0).getDate();
  const cells = [...Array((first.getDay() + 6) % 7).fill(0), ...Array.from({ length }, (_, i) => i + 1)];   // weeks start on Monday
  while (cells.length % 7) cells.push(0);
  const prefix = `${y}-${pad2(m)}`;
  const lit = [...days.keys()].filter(d => d.startsWith(prefix)).length;
  return h(Panel, null,
    h("div", { class: "row", style: { gap: "0" } },
      h("div", { class: "grow", style: { fontSize: "18px", fontWeight: 600 } }, t(`${y} 年 ${m} 月`, `${MONTHS[m - 1]} ${y}`)),
      h(IconBtn, { icon: "left", label: t("上个月", "Previous month"), onClick: () => move(-1) }),
      h(IconBtn, { icon: "right", label: t("下个月", "Next month"), tint: isNow ? "var(--line)" : null, onClick: () => { if (!isNow) move(1); } })),
    h("div", { class: "calgrid" },
      [...t("一二三四五六日", "MTWTFSS")].map((w, k) => h("div", { key: "w" + k, class: "muted", style: { fontSize: "13px", textAlign: "center" } }, w)),
      cells.map((d, k) => {
        if (!d) return h("div", { key: "e" + k });
        const date = `${prefix}-${pad2(d)}`;
        const n = days.get(date);
        return h("div", { key: date, style: { display: "flex", flexDirection: "column", alignItems: "center", padding: "3px 0" } },
          DaySeal(new Date(y, m - 1, d), n !== undefined, date === todayS, 32),
          h("div", { class: "muted", style: { fontSize: "11px", lineHeight: "14px", minHeight: "14px" } }, n !== undefined ? t(`${n} 字`, `${n}`) : ""));
      })),
    h("div", { class: "muted", style: { paddingTop: "6px", fontSize: "15px" } },
      t(`连续 ${streak} 天，这个月复习了 ${lit} 天`, `${count(streak, "day")} in a row, ${count(lit, "day")} this month`)));
}

/** 2026-12-18 / manual-20261218_100200 / damaged-... / deleted-20261218_100200-name, as the backups are named. */
function backupName(n) {
  const gone = /^deleted-(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)\d\d-(.+)$/.exec(n);
  if (gone) { const [, y, mo, d, hh, mi, who] = gone; return t(`${who}，${y}-${mo}-${d} ${hh}:${mi} 删除`, `${who}, removed ${y}-${mo}-${d} ${hh}:${mi}`); }
  const m = /^(manual|damaged)-(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)\d\d$/.exec(n);
  if (!m) return t(`${n} 开始时`, `${n}, start of day`);
  const [, kind, y, mo, d, hh, mi] = m;
  return kind === "manual" ? t(`${y}-${mo}-${d} ${hh}:${mi} 替换前`, `${y}-${mo}-${d} ${hh}:${mi}, before replacing`)
    : t(`${y}-${mo}-${d} ${hh}:${mi} 读不了的进度`, `${y}-${mo}-${d} ${hh}:${mi}, unreadable progress`);
}

/** Import, export and the backups of progress.json. */
function ProgressPanel(model) {
  const confirm = (title, go, text, ok) => model.showOverlay(() => h(Dialog, {
    title, text: text ?? t("文件里有的学习者，进度会换成文件里的；文件里没有的不变。现在的进度会先备份，可以再恢复回来。", "The learners in the file get the progress in the file; the others stay as they are. The current progress is backed up first, so you can get it back."),
    ok: ok ?? t("替换", "Replace"), onOk: go, onClose: () => model.showOverlay(null),
  }));
  return h(Panel, null,
    h(Heading, { zh: "学习进度", en: "Progress file" }),
    h("div", { class: "muted", style: { padding: "4px 0", fontSize: "14px", lineHeight: "20px" } },
      t("和安卓版、电脑网页版的 progress.json 通用。几处不会自动同步。", "The same progress.json as the Android app and the desktop web version. They do not sync by themselves.")),
    h("input", {
      type: "file", accept: ".json,application/json", id: "import-file", style: { display: "none" },
      onChange: e => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) confirm(t("导入这个文件？", "Import this file?"), () => model.import(file));
      },
    }),
    h(Line, { name: t("从文件导入", "Import from a file"), onClick: () => document.getElementById("import-file")?.click() }),
    h(Line, { name: t("导出到文件", "Export to a file"), onClick: () => model.export() }),
    h(Line, { name: t("恢复备份", "Restore a backup"), onClick: () => BackupSheet(model, confirm) }),
    h("div", { style: { padding: "0 6px" } },
      h(Toggle, { name: t("每天提醒导出", "Remind me every day to export"), note: lastExport(model), on: model.exportRemind, onChange: v => model.changeExportRemind(v) })));
}

function BackupSheet(model, confirm) {
  const close = () => model.showOverlay(null);
  model.showOverlay(() => {
    const names = model.backups();
    return h(Sheet, { onClose: close },
      h(Heading, { zh: "恢复备份", en: "Restore", style: { paddingLeft: "6px" } }),
      h("div", { class: "muted", style: { padding: "0 6px 8px", fontSize: "14px" } }, t("每天第一次保存前、每次导入前、删除学习者时自动备份。", "Backed up before the first save of each day, before every import and when a learner is removed.")),
      names.length ? names.slice(0, 60).map(n => h(Line, { key: n, name: backupName(n), onClick: () => {
        const who = /^deleted-\d{8}_\d{6}-(.+)$/.exec(n)?.[1];
        if (who) confirm(t(`让 ${who} 回来？`, `Bring ${who} back?`), () => model.restore(n), t(`只恢复 ${who} 的学习进度，其他人的进度不变。`, `Only ${who}’s progress is restored; everyone else’s stays as it is.`), t("恢复", "Restore"));
        else confirm(t(`恢复到 ${backupName(n)}？`, `Restore ${backupName(n)}?`), () => model.restore(n));
      } }))
        : h("div", { style: { padding: "6px", fontSize: "16px" } }, t("还没有备份", "No backups yet")));
  });
}
