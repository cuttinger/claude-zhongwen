// The page's side of the offline copy: what is kept on this iPad, fetching the rest, asking Safari to keep it.
import { h } from "./dom.js";
import { t } from "./lang.js";
import { Heading, Panel, BigButton } from "./widgets.js";
import { C } from "./glyph.js";

/** Fetched on the first day without asking: what every screen needs (about 18 MB). */
const AHEAD = ["strokes", "sounds", "stories"];

export const offline = { status: null, progress: null, persisted: null, busy: false };

export function startOffline(model) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  keepUpToDate(model, sw);
  sw.addEventListener("message", e => {
    const m = e.data || {};
    if (m.type === "status") { offline.status = m; }
    if (m.type === "progress") { offline.progress = m; offline.busy = true; }
    if (m.type === "group-done") ask();
    if (m.type === "fill-done") { offline.busy = false; offline.progress = null; ask(); }
    model.refresh();
  });
  const ask = () => sw.controller?.postMessage({ type: "status" });
  sw.ready.then(async reg => {
    // Ask Safari not to clear the data of a page added to the home screen.
    offline.persisted = await navigator.storage?.persist?.().catch(() => false) ?? null;
    const go = () => { ask(); reg.active?.postMessage({ type: "fill", groups: AHEAD }); };
    if (sw.controller) go(); else sw.addEventListener("controllerchange", go, { once: true });
  });
}

const HOUR = 3_600_000;
/**
 * A home-screen app may stay open for days, and a page goes on with the code it was loaded with. So look for a
 * new version when the app comes back to the front, and once it is here start again with it: only on 今天 with
 * nothing open, where there is nothing to lose. The progress is saved first.
 */
function keepUpToDate(model, sw) {
  let looked = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - looked < HOUR) return;
    looked = Date.now();
    sw.ready.then(reg => reg.update()).catch(() => { });   // no network: next time
  });
  let first = !sw.controller, wait = 0;
  sw.addEventListener("controllerchange", () => {
    if (first) { first = false; return; }   // the very first visit: what takes over is the version already running
    const go = () => {
      if (model.tab !== "today" || model.stack.length || model.overlay || model.celebration || model.sharing) return;
      clearInterval(wait);
      model.flush();
      location.reload();
    };
    clearInterval(wait);
    wait = setInterval(go, 2000);
    go();
  });
}

export function fetchAll() {
  navigator.serviceWorker?.controller?.postMessage({ type: "fill", groups: [...AHEAD, "words"] });
  offline.busy = true;
}

const mb = b => (b / 1e6).toFixed(b < 1e7 ? 1 : 0) + " MB";

/** 我的 → 离线使用: how much is kept, and the button to fetch the word recordings too. */
export function OfflinePanel(model) {
  const s = offline.status?.groups;
  const names = { strokes: t("笔顺", "Strokes"), sounds: t("拼音读音", "Syllables"), stories: t("短文朗读", "Story readings"), words: t("词组录音", "Word recordings") };
  const p = offline.progress;
  const all = s && Object.values(s).every(g => g.have === g.total);
  return h(Panel, null,
    h(Heading, { zh: "离线使用", en: "Offline" }),
    !navigator.serviceWorker ? h("div", { class: "muted small" }, t("这个浏览器不能离线使用。", "This browser cannot keep an offline copy."))
      : !s ? h("div", { class: "muted small" }, t("正在准备离线副本……", "Preparing the offline copy…"))
        : [
          h("div", { class: "muted small", style: { lineHeight: 1.45 } }, all ? t("全部内容都已存在这台设备上，没有网络也能用。", "Everything is kept on this device; it works without a network.")
            : t("笔顺和读音会自动存下；词组录音用到哪个存哪个，也可以一次全部下载。", "Strokes and sounds are kept automatically; word recordings as they are used, or all at once.")),
          Object.entries(s).filter(([g]) => g !== "base").map(([g, v]) => h("div", { key: g, class: "row between", style: { fontSize: "15px", minHeight: "32px" } },
            h("span", null, names[g] || g),
            h("span", { style: { color: v.have === v.total ? "var(--jadeInk)" : "var(--muted)" } },
              v.have === v.total ? t("已存好", "Kept") + " · " + mb(v.bytes) : `${v.have} / ${v.total}` + (p?.group === g ? " …" : "")))),
          !all && !offline.busy ? h(BigButton, { zh: "全部下载（约 90 MB）", en: "Download everything (about 90 MB)", fill: C.sealSoft, ink: C.sealInk, onClick: () => { fetchAll(); model.refresh(); } }) : null,
          offline.persisted === false ? h("div", { class: "muted small" }, t("提示：添加到主屏幕后打开，Safari 不会自动清掉这些数据。", "Tip: open it from the home screen, so Safari keeps this data.")) : null,
        ]);
}
