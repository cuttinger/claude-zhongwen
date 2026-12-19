// 印谱: the seals won, and how far the others still are. As Seals.kt.
import { h } from "../dom.js";
import { t } from "../lang.js";
import { Seal, C } from "../glyph.js";
import { Heading, IconBtn, Scroll } from "../widgets.js";

/** Kotlin's String.hashCode, so a seal leans the same way as on Android. */
export function hashCode(s) {
  let x = 0;
  for (let i = 0; i < s.length; i++) x = (Math.imul(x, 31) + s.charCodeAt(i)) | 0;
  return x;
}

/** The slight angle a won seal is pressed at: -12 to 4 degrees, as `hashCode() % 9 - 4`. */
export const sealAngle = text => hashCode(text) % 9 - 4;

export function SealsScreen(model) {
  const ui = model.ui;
  if (!ui) return null;
  const all = model.seals();
  return h("div", { style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } },
    h("div", { class: "row", style: { padding: "4px 8px" } },
      h(IconBtn, { icon: "back", label: t("返回", "Back"), onClick: () => model.back() }),
      h("div", { class: "grow", style: { fontSize: "20px", fontWeight: 600 } }, t(`${ui.user} 的印谱`, `${ui.user}’s seals`)),
      h("div", { class: "muted", style: { paddingRight: "18px", fontSize: "16px" } }, `${all.filter(s => s.won).length} / ${all.length}`)),
    h(Scroll, { model, id: "seals" },
      h("div", { class: "page", style: { maxWidth: "820px", gap: "18px" } },
        [true, false].map(won => {
          const part = all.filter(s => s.won === won);
          if (!part.length) return null;
          return h("div", { key: String(won), style: { display: "flex", flexDirection: "column", gap: "14px" } },
            won ? h(Heading, { zh: "已经盖上的", en: "Won" }) : h(Heading, { zh: "还在刻的", en: "Still to come" }),
            h("div", { class: "sealgrid" }, part.map(s => SealCell(model, s))));
        }))));
}

function SealCell(model, s) {
  return h("div", { key: s.text, class: "sealcell" },
    h(Seal, { glyphs: [...s.text].map(c => model.strokes.get(c)), size: 76, color: s.won ? C.seal : C.muted, angle: s.won ? sealAngle(s.text) : 0, style: s.won ? null : { opacity: .4 } }),
    h("div", { style: { fontSize: "13px", lineHeight: "17px", textAlign: "center" } }, t(s.zh, s.en)),
    s.won ? null : h("div", { style: { width: "64px", height: "5px", borderRadius: "3px", background: "var(--line)", overflow: "hidden" } },
      h("div", { style: { height: "100%", width: Math.max(0, Math.min(1, s.have / s.goal)) * 100 + "%", background: "var(--amber)" } })));
}
