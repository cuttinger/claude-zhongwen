// A reminder to export the progress: a web app on the iPad can neither write a file by itself nor run while it
// is closed, so once a day it asks, and a tap brings up the share sheet. Until then a line stays on 今天.
import { h } from "./dom.js";
import { Icon } from "./icons.js";
import { t } from "./lang.js";
import { Dialog } from "./widgets.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** 2026-12-24 as 12 月 24 日 / Dec 24. */
const nice = day => { const [, m, d] = day.split("-").map(Number); return t(`${m} 月 ${d} 日`, `${MONTHS[m - 1]} ${d}`); };

export const lastExport = model => model.exportDay ? t(`上次导出：${nice(model.exportDay)}`, `Last export: ${nice(model.exportDay)}`) : t("还没有导出过", "Not exported yet");

/** The day's work is done: ask, the first time each day. */
export function askExport(model) {
  if (!model.exportDue() || model.exportAsked === model.today()) return;
  model.exportAsked = model.today();
  model.showOverlay(() => h(Dialog, {
    title: t("导出今天的进度", "Export today’s progress"),
    text: t("点“导出”，再选“存储到‘文件’”，存进 iCloud 云盘。以后 iPad 坏了，或者图标删了，进度也还在。", "Tap Export, then Save to Files, into iCloud Drive. The progress is then safe if the iPad breaks or the icon is deleted."),
    ok: t("导出", "Export"), cancel: t("以后再说", "Later"),
    onOk: () => model.export(), onClose: () => model.showOverlay(null),
  }));
}

/** On 今天, while there is something learned since the last export; null when there is nothing to do. */
export function ExportCard(model) {
  if (!model.exportDue()) return null;
  return h("button", { class: "exportcard", key: "export", onClick: () => model.export() },
    h("span", { class: "grow" },
      h("b", null, t("该导出进度了", "Time to export the progress")),
      h("span", null, lastExport(model))),
    h("span", { class: "go" }, t("导出", "Export"), h(Icon, { name: "right", size: 20 })));
}
