// A small virtual DOM: h() builds a tree, patch() brings the page in line with it, keeping the nodes it can
// (so scroll positions, focus and canvases survive a redraw). No component state: state lives in the model.
//
// Props: class, style (object or string), on* (event handlers), value/checked/disabled (as properties),
// key (to keep a node across reorders), ref(node) (called once, on creation),
// hook(node) (called after every patch: canvases draw themselves here), any other attribute.

const SVG = "http://www.w3.org/2000/svg";

export function h(tag, props, ...children) {
  props = props || {};
  if (typeof tag === "function") return tag({ ...props, children: flat(children) });
  return { tag, props, key: props.key, children: flat(children) };
}

function flat(list, out = []) {
  for (const c of list) {
    if (c === null || c === undefined || c === false || c === true) continue;
    if (Array.isArray(c)) flat(c, out);
    else out.push(typeof c === "object" ? c : String(c));
  }
  return out;
}

/** Make the children of [parent] match [vnodes]. */
export function patch(parent, vnodes, svg = false) {
  const old = parent.__v || [];
  const nodes = Array.from(parent.childNodes).filter(n => n.__vn !== undefined);
  const byKey = new Map();
  old.forEach((v, i) => { if (typeof v === "object" && v.key !== undefined && nodes[i]) byKey.set(v.key, [v, nodes[i]]); });
  const used = new Set();
  const result = [];
  vnodes.forEach((v, i) => {
    let prev, node;
    if (typeof v === "object" && v.key !== undefined) {
      const hit = byKey.get(v.key);
      if (hit && hit[0].tag === v.tag) [prev, node] = hit;
    } else {
      const o = old[i], n = nodes[i];
      if (n && !used.has(n) && o !== undefined && sameKind(o, v)) { prev = o; node = n; }
    }
    if (node) used.add(node);
    result.push(update(node, prev, v, svg || v.tag === "svg"));
  });
  // Put the nodes in order, then drop the rest.
  let at = parent.firstChild;
  for (const n of result) {
    while (at && at.__vn === undefined) at = at.nextSibling;   // leave nodes not made by us alone
    if (n !== at) parent.insertBefore(n, at); else at = at.nextSibling;
  }
  const keep = new Set(result);
  for (const n of nodes) if (!keep.has(n)) n.remove();
  parent.__v = vnodes;
  for (let i = 0; i < vnodes.length; i++) if (typeof vnodes[i] === "object" && vnodes[i].props.hook) vnodes[i].props.hook(result[i]);
}

function sameKind(a, b) {
  if (typeof a !== "object" || typeof b !== "object") return typeof a === typeof b;
  return a.tag === b.tag && a.key === b.key;
}

function update(node, prev, v, svg) {
  if (typeof v !== "object") {
    if (node && node.nodeType === 3) { if (node.data !== v) node.data = v; return node; }
    const t = document.createTextNode(v); t.__vn = 1; return t;
  }
  let created = false;
  if (!node) {
    node = svg ? document.createElementNS(SVG, v.tag) : document.createElement(v.tag);
    node.__vn = 1; created = true;
  }
  setProps(node, prev ? prev.props : {}, v.props, svg);
  if (!v.props.html) patch(node, v.children, svg && v.tag !== "foreignObject");
  if (created && v.props.ref) v.props.ref(node);
  return node;
}

function setProps(node, old, props, svg) {
  for (const k in old) if (!(k in props)) setProp(node, k, undefined, old[k], svg);
  for (const k in props) if (props[k] !== old[k] || k === "value" || k === "checked") setProp(node, k, props[k], old[k], svg);
}

function setProp(node, k, v, was, svg) {
  if (k === "key" || k === "ref" || k === "hook" || k === "children") return;
  if (k === "html") { if (node.innerHTML !== v) node.innerHTML = v ?? ""; return; }
  if (k.startsWith("on")) {
    const type = k.slice(2).toLowerCase();
    node.__h = node.__h || {};
    if (!node.__h[type]) node.addEventListener(type, e => node.__h[type]?.(e), type.startsWith("touch") || type === "wheel" ? { passive: false } : undefined);
    node.__h[type] = v;
    return;
  }
  if (k === "style") {
    if (typeof v === "string" || v == null) { node.style.cssText = v ?? ""; return; }
    if (typeof was === "string") node.style.cssText = "";
    for (const s in (typeof was === "object" && was) || {}) if (!(s in v)) node.style.removeProperty(s.startsWith("--") ? s : kebab(s));
    for (const s in v) {
      const val = v[s] == null ? "" : String(v[s]);
      if (s.startsWith("--")) node.style.setProperty(s, val); else node.style[s] = val;
    }
    return;
  }
  if (k === "class") { svg ? node.setAttribute("class", v ?? "") : (node.className = v ?? ""); return; }
  if (!svg && (k === "value" || k === "checked" || k === "disabled" || k === "selected" || k === "hidden")) {
    if (node[k] !== (v ?? (k === "value" ? "" : false))) node[k] = v ?? (k === "value" ? "" : false);
    if (k === "disabled" || k === "hidden") v ? node.setAttribute(k, "") : node.removeAttribute(k);
    return;
  }
  if (v === undefined || v === null || v === false) node.removeAttribute(k);
  else node.setAttribute(k, v === true ? "" : v);
}

const kebab = s => s.replace(/[A-Z]/g, m => "-" + m.toLowerCase());
