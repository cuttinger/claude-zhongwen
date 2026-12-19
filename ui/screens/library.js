// 字库: every character, searched, filtered by list, in groups of 100; the parts page; the order. As Library.kt.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, label } from "../lang.js";
import { LazyGlyph, C } from "../glyph.js";
import { Heading, IconBtn, Chip, Scroll, Sheet, statusColors } from "../widgets.js";
import { local } from "./session.js";
import { PartsGrid, alpha } from "./parts.js";
import { View, StudyEngine } from "../../core/studyEngine.js";
import { CardOrder } from "../../core/cards.js";

/** The characters shown: the list's, or those found. Worked out again only when something changed. */
function itemsOf(model) {
  const memo = local(model, "library", () => ({}));
  const { ui, filter, query } = model;
  if (memo.ui !== ui || memo.filter !== filter || memo.query !== query) {
    Object.assign(memo, { ui, filter, query });
    if (!query.trim()) memo.items = model.grid(filter);
    else {
      const all = new Map(model.grid(View.ALL).map(x => [x.char, x]));
      memo.items = (model.repo?.search(query) ?? []).map(c => all.get(c.char)).filter(Boolean);
    }
  }
  return memo.items;
}

export function LibraryTab(model) {
  const ui = model.ui;
  if (!ui) return null;
  const q = model.query;
  const blank = !q.trim();
  const filter = model.filter;
  const items = itemsOf(model);
  const open = k => { document.activeElement?.blur?.(); model.openCards(items.map(x => x.index), k); };
  return h("div", { style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } },
    h("div", { class: "libtop" },
      h("div", { class: "row", style: { gap: "4px" } },
        h("label", { class: "search grow" },
          h(Icon, { name: "search", class: "muted" }),
          h("input", {
            type: "search", value: q, placeholder: t("猫 或 mao", "猫 or mao"), enterkeyhint: "search", autocomplete: "off", autocorrect: "off", autocapitalize: "off", spellcheck: "false",
            "aria-label": t("查字", "Search"),
            onInput: e => { model.query = e.target.value; model.refresh(); },
            onKeydown: e => { if (e.key === "Enter") e.target.blur(); },
          }),
          q ? h(IconBtn, { icon: "close", label: t("清空", "Clear"), tint: "var(--muted)", onClick: e => { e.preventDefault(); model.query = ""; model.refresh(); } }) : null),
        h(IconBtn, { icon: "shuffle", label: t("随机一个字", "A random character"), tint: "var(--muted)", onClick: () => { if (items.length) open(Math.floor(Math.random() * items.length)); } }),
        h(IconBtn, { icon: "sort", label: t("排列顺序", "Order"), tint: "var(--muted)", onClick: () => OrderSheet(model) })),
      blank ? h("div", { class: "hscroll", role: "tablist", style: { paddingTop: "10px" } },
        h(Chip, { key: "parts", text: t("部件", "Parts"), on: model.byPart, onClick: () => { model.byPart = true; model.refresh(); } }),
        [View.ALL, View.LEARNING, View.KNOWN, View.TODO].map(v => h(Chip, {
          key: v.id, text: label(v), small: " " + (ui.counts.get(v) ?? 0), on: v === filter && !model.byPart,
          onClick: () => { model.filter = v; model.byPart = false; model.refresh(); },
        }))) : null),
    model.byPart && blank ? h("div", { key: "parts", class: "libbody" }, PartsGrid(model))
      : h("div", { key: "chars", class: "libbody" },
        blank && (filter === View.LEARNING || filter === View.KNOWN) ? h("div", { class: "muted libnote" },
          t("墨色越淡，越该复习了。复习一次，又会变浓。", "The paler the ink, the sooner it needs a review.")) : null,
        !items.length ? h("div", { class: "empty" },
          h("div", { style: { fontSize: "18px" } }, blank ? t("这里还没有字", "Nothing here yet") : t(`没有找到“${q}”`, `Nothing found for “${q}”`)),
          h("div", { class: "muted", style: { fontSize: "15px" } }, blank ? t("去“今天”学几个新字吧", "Learn a few characters under Today")
            : t(`字库里有 ${model.repo.cards.length} 个常用字`, `The library has ${model.repo.cards.length} common characters`)))
          : h(Scroll, { model, id: blank ? "lib-" + filter.id : "lib-search:" + q }, Grid(model, items, open))));
}

/** The grid in groups of 100; a group far off screen is not laid out, a character far off screen not drawn. */
function Grid(model, items, open) {
  const size = StudyEngine.GROUP_SIZE;
  const groups = [];
  for (let g = 0; g * size < items.length; g++) {
    const part = items.slice(g * size, (g + 1) * size);
    groups.push(h("div", { key: "g" + g, class: "libgroup" },
      items.length > size ? h("div", { class: "muted libhead" }, `${g * size + 1} – ${g * size + part.length}`) : null,
      h("div", { class: "libgrid" }, part.map((x, k) => Cell(model, x, () => open(g * size + k))))));
  }
  return h("div", { class: "libpage" }, groups);
}

function Cell(model, x, onClick) {
  const [fill, soft, ink] = statusColors(x.status);
  // The ink dries up as the next review draws near.
  const color = x.status === "none" ? ink : alpha(C.ink, .34 + .66 * x.ink);
  return h("button", { key: x.index, class: "libcell", style: { background: soft }, onClick, "aria-label": `${x.char} ${x.pinyin}` },
    h(LazyGlyph, { repo: model.strokes, char: x.char, size: 36, ink: color }),
    h("span", { class: "muted", style: { fontSize: "12px", lineHeight: "15px" } }, x.pinyin),
    // Reviewed today.
    x.reviewed ? h("span", { class: "libdot", style: { background: fill } }) : null);
}

function OrderSheet(model) {
  const close = () => model.showOverlay(null);
  model.showOverlay(() => {
    const order = model.ui.order;
    return h(Sheet, { onClose: close },
      h(Heading, { zh: "排列顺序", en: "Order", style: { paddingLeft: "6px" } }),
      h("div", { class: "muted", style: { fontSize: "14px", padding: "0 6px 8px" } }, t("学新字也按这个顺序挑字", "New characters are picked in this order too")),
      CardOrder.entries.map(o => h("button", {
        key: o.id, class: "row orderrow", role: "radio", "aria-checked": o === order ? "true" : "false",
        onClick: () => { model.act(e => e.changeOrder(o)); close(); },
      },
        h("span", { class: "grow", style: { fontSize: "17px", fontWeight: o === order ? 600 : 400 } }, label(o)),
        o === order ? h(Icon, { name: "check", label: t("现在", "Current"), style: { color: "var(--sealInk)" } }) : null)));
  });
}
