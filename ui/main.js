// The app: tabs at the bottom, screens opened on top of them, the celebration, the message. As App.kt.
import { h, patch } from "./dom.js";
import { Icon } from "./icons.js";
import { t } from "./lang.js";
import { readColors } from "./glyph.js";
import { Model, Tab } from "./model.js";
import { startOffline } from "./offline.js";
import { TodayTab } from "./screens/today.js";
import { SessionScreen, WriteScreen, CelebrationScreen } from "./screens/session.js";
import { DetailScreen } from "./screens/detail.js";
import { LibraryTab } from "./screens/library.js";
import { FamilyScreen } from "./screens/parts.js";
import { PlayTab, RoundScreen } from "./screens/play.js";
import { MatchScreen, DictationScreen, DuelScreen } from "./screens/games.js";
import { ReadTab, ReaderScreen } from "./screens/read.js";
import { SealsScreen } from "./screens/seals.js";
import { MeTab } from "./screens/me.js";

const root = document.getElementById("app");
const model = new Model(render);
window.model = model;   // for a look from the console

readColors();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { readColors(); model.refresh(); });

const TABS = [
  [Tab.TODAY, "home", "今天", "Today"], [Tab.PLAY, "puzzle", "练一练", "Practice"], [Tab.READ, "book", "读一读", "Read"],
  [Tab.LIBRARY, "grid", "字库", "Library"], [Tab.ME, "person", "我的", "Me"],
];

function Tabs() {
  const body = { [Tab.TODAY]: TodayTab, [Tab.PLAY]: PlayTab, [Tab.READ]: ReadTab, [Tab.LIBRARY]: LibraryTab, [Tab.ME]: MeTab }[model.tab];
  return h("div", { class: "screen", key: "tabs" },
    h("div", { key: "tab-" + model.tab, style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } }, body(model)),
    h("nav", { class: "tabbar" }, TABS.map(([tab, icon, zh, en]) =>
      h("button", { class: model.tab === tab ? "on" : "", onClick: () => { model.stopPlaying(); model.setTab(tab); }, "aria-current": model.tab === tab ? "page" : null },
        h("div", { class: "pill" }, h(Icon, { name: icon })), t(zh, en)))));
}

function Screen(route) {
  switch (route.type) {
    case "review": case "learn": return SessionScreen(model);
    case "detail": return DetailScreen(model, route);
    case "write": return WriteScreen(model, route);
    case "round": return RoundScreen(model, route);
    case "match": return MatchScreen(model, route);
    case "dictation": return DictationScreen(model, route);
    case "duel": return DuelScreen(model, route);
    case "reader": return ReaderScreen(model, route);
    case "family": return FamilyScreen(model, route);
    case "seals": return SealsScreen(model);
  }
  return null;
}

let shownMessage = null;
function Message() {
  const m = model.message;
  if (!m) return null;
  if (shownMessage !== m) { shownMessage = m; setTimeout(() => model.messageShown(m), 2400); }
  return h("div", { class: "toast", key: "toast-" + m.id, role: "status" }, t(m.zh, m.en), h("span", null, t(m.en, m.zh)));
}

function render() {
  if (!model.ui) return;
  const top = model.top;
  const depth = model.stack.length;
  const tree = [
    top ? h("div", { class: "screen enter", key: `s${depth}-${top.type}` }, Screen(top)) : Tabs(),
    model.celebration ? CelebrationScreen(model, model.celebration) : null,
    model.overlay ? model.overlay() : null,
    Message(),
  ];
  patch(root, tree.filter(Boolean));
}

/** A sheet or dialog over the screen: set a function that draws it, or null. */
model.overlay = null;
model.showOverlay = f => { model.overlay = f; model.refresh(); };

// Safari plays sound only from a touch: unlock it on the first one.
addEventListener("pointerdown", () => model.audio.unlock(), { once: true, capture: true });
// Back gesture / keyboard: Escape goes back.
addEventListener("keydown", e => {
  if (e.target.matches?.("input, textarea")) return;
  if (e.key === "Escape") { if (model.overlay) model.showOverlay(null); else if (model.stack.length) model.back(); else model.setTab(Tab.TODAY); return; }
  if (model.key?.(e.key === "Enter" ? "Enter" : e.key.toLowerCase())) e.preventDefault();
});

model.init().then(() => startOffline(model)).catch(e => {
  console.error(e);
  root.textContent = t("加载失败：", "Could not load: ") + e.message;
});

// The offline copy: Safari allows it on https and on localhost only.
// While working on it locally, only with ?offline, so edits show at once.
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.search.includes("offline"))) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(e => console.warn("no offline copy", e));
}
