// Parts of characters: how to remember one (怎么记), the family sharing a part, the parts page of the
// library, and the look-alikes side by side (比一比). As Parts.kt.
import { h } from "../dom.js";
import { Icon } from "../icons.js";
import { t, radicalTitle, radicalNote } from "../lang.js";
import { Glyph, PartGlyph, C } from "../glyph.js";
import { Heading, Panel, IconBtn, Sheet, Scroll } from "../widgets.js";
import { Pinyin } from "../../core/pinyin.js";

/** A colour with an alpha (0..1), for the #rrggbb colours of the palette. */
export const alpha = (color, a) => /^#[0-9a-f]{6}$/i.test(color) ? color + Math.round(a * 255).toString(16).padStart(2, "0") : color;

/** How to remember a character: a picture in words, its meaning part, and its sound part with the family it leads to. */
export function HookPanel(model, card) {
  const parts = model.parts;
  const split = parts.splits.get(card.char);
  const hook = parts.hooks.get(card.char);
  const sound = model.repo?.phonetic.get(card.char);
  // The parts worth naming: 偏旁 with a meaning, and the sound part.
  const seen = new Set();
  const rows = (split?.parts ?? []).filter(p => !seen.has(p.name) && seen.add(p.name))
    .filter(p => p.name === sound?.char || parts.radicals.has(p.name));
  if (!hook && !rows.length) return null;
  const strokes = model.strokes.get(card.char);
  return h(Panel, { class: "hook" },
    h(Heading, { zh: "怎么记", en: "How to remember", style: { paddingLeft: "10px", paddingBottom: "6px" } }),
    hook ? h("div", { style: { padding: "4px 10px" } },
      h("div", { style: { fontSize: "18px", lineHeight: "26px" } }, t(hook.zh, hook.en)),
      h("div", { class: "muted", style: { fontSize: "14px", lineHeight: "19px" } }, t(hook.en, hook.zh))) : null,
    rows.map(p => {
      const isSound = p.name === sound?.char;
      const rad = parts.radicals.get(p.name);
      const n = parts.family(p.name).length;
      return h("button", { key: "part-" + p.name, class: "row partrow", onClick: () => model.openFamily(p.name) },
        // The character with this part in red: where it sits matters as much as what it is.
        h("div", { class: "partbox" }, h(Glyph, { strokes, size: 46, color: i => p.strokes.includes(i) ? C.sealInk : C.ghost })),
        h("div", { class: "grow" },
          isSound ? [
            h("div", { class: "one", style: { fontSize: "17px", fontWeight: 600 } }, t(`声旁 ${p.name} ${sound.pinyin}`, `Sound: ${p.name} ${sound.pinyin}`)),
            h("div", { class: "muted", style: { fontSize: "14px", lineHeight: "19px" } },
              Pinyin.toneless(sound.pinyin) === Pinyin.toneless(card.pinyin) ? t(`和“${card.char}”读音很像`, `Sounds much like “${card.char}”`)
                : t(`提示读音，“${card.char}”读 ${card.pinyin}`, `A hint: “${card.char}” is ${card.pinyin}`)),
          ] : [
            h("div", { style: { fontSize: "17px", fontWeight: 600 } }, radicalTitle(rad)),
            h("div", { class: "muted", style: { fontSize: "14px", lineHeight: "19px" } }, radicalNote(rad)),
          ]),
        h("span", { style: { fontSize: "14px", color: "var(--sealInk)", whiteSpace: "nowrap" } }, t(`${n} 个字`, `${n} chars`)),
        h(Icon, { name: "right", style: { color: "var(--sealInk)" } }));
    }));
}

/** Everyone who shares a part. Learned characters are in ink, the others still pale. */
export function FamilyScreen(model, route) {
  if (!model.ui) return null;
  const part = route.part;
  const family = model.parts.family(part);
  const known = new Set(model.met());
  const rad = model.parts.radicals.get(part);
  const card = model.repo?.card(part);
  const tile = model.parts.tile(part);
  const have = family.filter(c => known.has(c)).length;
  return h("div", { style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } },
    h("div", { class: "row", style: { padding: "4px 8px" } }, h(IconBtn, { icon: "back", label: t("返回", "Back"), onClick: () => model.back() })),
    h(Scroll, { model, id: "family-" + part },
      h("div", { class: "page", style: { maxWidth: "820px", paddingTop: "4px" } },
        h("div", { class: "row", style: { gap: "16px", paddingBottom: "10px" } },
          h("div", { style: { width: "96px", height: "96px", background: "var(--seal)", borderRadius: "20px", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" } },
            tile ? h(PartGlyph, { strokes: model.strokes.get(tile.host), which: tile.strokes, size: 74, ink: "#fff" })
              : h(Glyph, { strokes: model.strokes.get(part), size: 74, ink: "#fff" })),
          h("div", { class: "grow" },
            h("div", { style: { fontSize: "24px", fontWeight: 700, lineHeight: 1.25 } }, rad ? radicalTitle(rad) : `${part}　${card?.pinyin ?? ""}`),
            h("div", { class: "muted", style: { fontSize: "15px", lineHeight: "21px" } }, rad ? radicalNote(rad) : t("这些字里都有它，读音常常也像", "All of these contain it, and many sound like it")),
            h("div", { style: { fontSize: "16px", color: "var(--jadeInk)", fontWeight: 600 } }, t(`认识 ${have} / ${family.length}`, `You know ${have} of ${family.length}`)))),
        h("div", { class: "famgrid" }, family.map((c, k) => {
          const on = known.has(c);
          const which = (model.parts.splits.get(c)?.parts ?? []).filter(p => p.name === part).flatMap(p => p.strokes);
          return h("button", { key: c, class: "famcell", "aria-label": c,
            onClick: () => model.openCards(family.map(x => model.repo.pos.get(x)), k) },
            h(Glyph, { strokes: model.strokes.get(c), size: 50, color: i => alpha(which.includes(i) ? C.sealInk : C.ink, on ? 1 : .38) }),
            h("div", { class: "muted", style: { fontSize: "13px" } }, model.repo.card(c)?.pinyin ?? ""));
        })))));
}

/** The named parts as a page of the library. */
export function PartsGrid(model) {
  if (!model.ui) return null;
  const known = new Set(model.met());
  return h(Scroll, { model, id: "lib-parts" },
    h("div", { class: "partsgrid" }, model.parts.named.map(r => {
      const family = model.parts.family(r.part);
      const tile = model.parts.tile(r.part);
      return h("button", { key: r.part, class: "partcell", onClick: () => model.openFamily(r.part), "aria-label": t(r.name, r.english) },
        tile ? h(PartGlyph, { strokes: model.strokes.get(tile.host), which: tile.strokes, size: 50, ink: C.sealInk }) : h("div", { style: { height: "50px" } }),
        h("div", { class: "one", style: { fontSize: "15px", fontWeight: 600, maxWidth: "100%" } }, t(r.name, r.english)),
        h("div", { class: "muted", style: { fontSize: "13px" } }, `${family.filter(c => known.has(c)).length} / ${family.length}`));
    })));
}

/** Characters that are easily taken for one another, side by side with a word each. Shown as a sheet. */
export function CompareSheet(model, chars) {
  const close = () => model.showOverlay(null);
  model.showOverlay(() => h(Sheet, { onClose: close },
    h(Heading, { zh: "比一比", en: "Look-alikes", style: { padding: "0 6px 4px" } }),
    chars.map(c => {
      const card = model.repo?.card(c);
      if (!card) return null;
      return h("button", { key: c, class: "row comparerow", onClick: () => model.sayInWord(c, card.words[0]) },
        h(Glyph, { strokes: model.strokes.get(c), size: 78 }),
        h("div", { class: "grow" },
          h("div", { style: { fontSize: "24px", color: "var(--sealInk)" } }, card.pinyin, card.meanings[0] ? h("span", { class: "meaning", lang: "en", style: { paddingLeft: "10px" } }, card.meanings[0]) : null),
          card.words.slice(0, 2).map(w => h("div", { style: { fontSize: "16px", lineHeight: "22px" } }, `${w.text}　${w.english}`))),
        h(Icon, { name: "sound", style: { color: "var(--sealInk)" } }));
    })));
}
