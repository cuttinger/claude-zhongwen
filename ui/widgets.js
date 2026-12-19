// Pieces shared by the screens, as in Theme.kt of the Android app.
import { h } from "./dom.js";
import { Icon } from "./icons.js";
import { t } from "./lang.js";
import { Glyph, C } from "./glyph.js";

/** The main action of a screen. The other language stays as small print. */
export const BigButton = ({ zh, en, fill, ink, enabled = true, onClick, class: cls, style }) =>
  h("button", { class: "big " + (cls || ""), disabled: !enabled, onClick, style: { background: fill, color: ink, ...style } },
    h("b", null, t(zh, en)), h("span", null, t(en, zh)));

export const Heading = ({ zh, en, class: cls, style }) =>
  h("div", { class: "heading " + (cls || ""), style }, h("b", null, t(zh, en)), h("span", null, t(en, zh)));

export const Panel = ({ class: cls, style, onClick, children }) =>
  h(onClick ? "button" : "div", { class: "panel " + (cls || ""), style: onClick ? { textAlign: "left", ...style } : style, onClick }, children);

/** A round tool with its name under it. */
export const Tool = ({ icon, name, active, onClick }) =>
  h("button", { class: "tool" + (active ? " on" : ""), onClick, "aria-label": name },
    h("div", { class: "dot" }, h(Icon, { name: icon })), h("div", null, name));

export const IconBtn = ({ icon, label, tint, onClick, size = 24, class: cls, disabled }) =>
  h("button", { class: "iconbtn " + (cls || ""), "aria-label": label, onClick, style: tint ? { color: tint } : null, disabled }, h(Icon, { name: icon, size }));

export const Chip = ({ text, small, on, onClick }) =>
  h("button", { class: "chip" + (on ? " on" : ""), role: "radio", "aria-checked": on ? "true" : "false", onClick }, text, small != null ? h("small", null, small) : null);

export const Seg = ({ items, value, onChange, class: cls, style }) =>
  h("div", { class: "seg " + (cls || ""), role: "radiogroup", style },
    items.map(([v, name]) => h("button", { class: v === value ? "on" : "", role: "radio", "aria-checked": v === value ? "true" : "false", onClick: () => onChange(v) }, name)));

export const Toggle = ({ name, note, on, onChange }) =>
  h("button", { class: "toggle", role: "switch", "aria-checked": on ? "true" : "false", onClick: () => onChange(!on) },
    h("div", { class: "grow" }, h("div", null, name), note ? h("div", { class: "muted", style: { fontSize: "13px", lineHeight: "1.3" } }, note) : null),
    h("div", { class: "switch" + (on ? " on" : "") }));

export const Line = ({ name, onClick }) =>
  h("button", { class: "line", onClick }, h("span", null, name), h(Icon, { name: "right", class: "muted" }));

/** A character on its own little practice paper. */
export function Tile({ model, char, size, fill, ink, onClick, children }) {
  const strokes = model.strokes.get(char);
  return h("button", { class: "tile", "aria-label": char, onClick, style: { width: size + "px", height: size + "px", background: fill || C.card } },
    strokes.length ? h(Glyph, { strokes, size: size * 0.82, ink: ink || C.ink }) : h("span", { style: { fontSize: size * 0.6 + "px", color: ink } }, char),
    children);
}

/** The learner's seal: an initial cut into a square stone. */
export const Avatar = ({ name, size, on = true, onClick }) =>
  h("button", {
    "aria-label": name, onClick, style: {
      width: size + "px", height: size + "px", borderRadius: size / 4 + "px", background: on ? "var(--seal)" : "var(--line)", padding: size / 14 + "px", flex: "none",
    },
  }, h("div", {
    style: {
      width: "100%", height: "100%", borderRadius: size / 6 + "px", border: `1.5px solid ${on ? "rgba(255,255,255,.8)" : "var(--muted)"}`,
      display: "flex", alignItems: "center", justifyContent: "center", color: on ? "#fff" : "var(--ink)", fontWeight: 700, fontSize: size * 0.44 + "px",
    },
  }, [...name][0]));

/** A bottom sheet over the screen; a tap outside closes it. */
export const Sheet = ({ onClose, children, class: cls }) =>
  h("div", { class: "scrim", onClick: e => { if (e.target === e.currentTarget) onClose(); } },
    h("div", { class: "sheet " + (cls || ""), role: "dialog" }, children));

/** A question with two answers. */
export const Dialog = ({ title, text, ok, cancel, onOk, onClose }) =>
  h("div", { class: "scrim middle", onClick: e => { if (e.target === e.currentTarget) onClose(); } },
    h("div", { class: "dialog", role: "alertdialog" },
      h("div", { style: { fontSize: "21px", fontWeight: 600 } }, title),
      text ? h("div", { style: { fontSize: "16px", lineHeight: "1.45" } }, text) : null,
      h("div", { class: "actions" },
        h("button", { class: "muted", onClick: onClose, style: { color: "var(--muted)" } }, cancel || t("取消", "Cancel")),
        h("button", { onClick: () => { onClose(); onOk(); } }, ok))));

export function statusColors(status) {   // fill, soft, text
  if (status === "known") return [C.jade, C.jadeSoft, C.jadeInk];
  if (status === "learning") return [C.amber, C.amberSoft, C.amberInk];
  return [C.muted, C.card, C.ink];
}

/** A scroll box that keeps its place in model.scrolls under [id], across redraws and screens. */
export const Scroll = ({ model, id, class: cls, children, style }) =>
  h("div", {
    class: "scroll " + (cls || ""), style, key: "scroll-" + id,
    ref: node => { node.addEventListener("scroll", () => { if (node.__placed) model.scrolls[id] = node.scrollTop; }, { passive: true }); },
    // Put back the saved place once the node is on the page (setting it before has no effect).
    hook: node => { if (!node.__placed && node.isConnected) { node.__placed = true; node.scrollTop = model.scrolls[id] || 0; } },
  }, children);
