// Characters drawn from their stroke data (a regular-script look that no system font gives), the 田字格,
// stroke-order animation, the writing pad and the seals. Ported from Glyph.kt of the Android app.
import { h } from "./dom.js";
import { matches } from "../core/strokeMatcher.js";

// ---------- colours ----------
/** The palette, read from the CSS variables, so the canvases follow light and dark mode. */
export const C = {};
export function readColors() {
  const s = getComputedStyle(document.documentElement);
  for (const k of ["paper", "card", "ink", "muted", "line", "seal", "sealInk", "sealSoft", "grid", "ghost", "jade", "jadeInk", "jadeSoft", "amber", "amberInk", "amberSoft"])
    C[k] = s.getPropertyValue("--" + k).trim();
  C.version = (C.version || 0) + 1;
}

// ---------- stroke data ----------
/** One stroke in the 1024-unit, y-up space of hanzi-writer-data: its outline and the line the brush follows. */
class Stroke {
  constructor(d, pts, radical) {
    this.outline = new Path2D(d);
    this.points = pts;
    this.median = new Path2D();
    this.median.moveTo(...pts[0]);
    for (const p of pts.slice(1)) this.median.lineTo(...p);
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    this.length = len;
    this.radical = radical;
    let box = [1e9, 1e9, -1e9, -1e9];
    // The outline's bounds, from the numbers of its path: enough for placing parts.
    const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) box = [Math.min(box[0], nums[i]), Math.min(box[1], nums[i + 1]), Math.max(box[2], nums[i]), Math.max(box[3], nums[i + 1])];
    this.box = box;
  }
  /** How long drawing it takes, as in Hanzi Writer. */
  get millis() { return (this.length + 600) / 3 * 1.5; }
}

/** Stroke data, fetched as needed. get() answers at once: [] until the data is in, then onLoad() is called. */
export class StrokeRepo {
  constructor(onLoad) { this.cache = new Map(); this.loading = new Map(); this.onLoad = onLoad; }
  get(ch) {
    const hit = this.cache.get(ch);
    if (hit) return hit;
    this.load(ch);
    return [];
  }
  /** Resolves when the data is in; [] when there is none. */
  load(ch) {
    if (this.cache.has(ch)) return Promise.resolve(this.cache.get(ch));
    if (!this.loading.has(ch)) {
      const hex = ch.codePointAt(0).toString(16).padStart(4, "0");
      this.loading.set(ch, fetch(`data/strokes/${hex}.json`).then(r => r.ok ? r.json() : null).catch(() => null).then(o => {
        const list = o ? o.strokes.map((d, i) => new Stroke(d, o.medians[i], o.rad.includes(i))) : [];
        this.cache.set(ch, list);
        this.loading.delete(ch);
        if (list.length) this.onLoad?.(ch);
        return list;
      }));
    }
    return this.loading.get(ch);
  }
}

// ---------- drawing helpers ----------
const PAD = 0.08;
const dpr = () => window.devicePixelRatio || 1;

/** Size the canvas for [css] pixels; true when it had to change. */
function fit(canvas, w, hgt = w) {
  const k = dpr(), W = Math.round(w * k), H = Math.round(hgt * k);
  if (canvas.width === W && canvas.height === H) return false;
  canvas.width = W; canvas.height = H;
  return true;
}

/** Into the glyph space (1024 units, y up) of a square of side w, with pad around. */
function glyphSpace(ctx, w, pad) {
  const s = w * (1 - 2 * pad) / 1024;
  ctx.setTransform(s, 0, 0, -s, w * pad, w * pad + 900 * s);
}

function tianZiGe(ctx, w) {
  const k = dpr();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, w);
  const r = 14 * k, e = 2 * k;
  ctx.fillStyle = C.card;
  ctx.beginPath(); ctx.roundRect(0, 0, w, w, r); ctx.fill();
  ctx.strokeStyle = C.grid; ctx.lineWidth = k; ctx.setLineDash([5 * k, 5 * k]);
  ctx.beginPath();
  ctx.moveTo(0, w / 2); ctx.lineTo(w, w / 2); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, w);
  ctx.moveTo(w * .03, w * .03); ctx.lineTo(w * .97, w * .97); ctx.moveTo(w * .97, w * .03); ctx.lineTo(w * .03, w * .97);
  ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = C.sealInk; ctx.lineWidth = e;
  ctx.beginPath(); ctx.roundRect(e / 2, e / 2, w - e, w - e, r); ctx.stroke();
}

/** The part of a stroke the brush has covered at progress (0..1), clipped to its outline, and the brush tip. */
function brush(ctx, s, progress, color, tip) {
  ctx.save();
  ctx.clip(s.outline);
  ctx.strokeStyle = color; ctx.lineWidth = 200; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.setLineDash([Math.max(0.01, s.length * progress), s.length + 400]);
  ctx.stroke(s.median);
  ctx.restore();
  if (tip) {
    let left = s.length * progress, p = s.points[0];
    for (let k = 1; k < s.points.length; k++) {
      const a = s.points[k - 1], b = s.points[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (left <= d) { const t = d > 0 ? left / d : 0; p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; break; }
      left -= d; p = b;
    }
    ctx.fillStyle = tip; ctx.beginPath(); ctx.arc(p[0], p[1], 26, 0, Math.PI * 2); ctx.fill();
  }
}

/** Ink as written: triples of x, y, width in glyph space. */
function drawHand(ctx, p, color) {
  if (p.length < 3) return;
  ctx.fillStyle = ctx.strokeStyle = color; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(p[0], p[1], p[2] / 2, 0, Math.PI * 2); ctx.fill();
  for (let i = 3; i < p.length; i += 3) {
    ctx.lineWidth = (p[i - 1] + p[i + 2]) / 2;
    ctx.beginPath(); ctx.moveTo(p[i - 3], p[i - 2]); ctx.lineTo(p[i], p[i + 1]); ctx.stroke();
  }
}

// ---------- animation ----------
// Canvases that move register a frame function; one loop runs them while there are any.
const movers = new Set();
let looping = false;
export function animate(fn) {
  movers.add(fn);
  if (!looping) {
    looping = true;
    const tick = now => {
      for (const f of [...movers]) if (!f(now)) movers.delete(f);
      if (movers.size) requestAnimationFrame(tick); else looping = false;
    };
    requestAnimationFrame(tick);
  }
}

// ---------- components ----------
/** Redraw a canvas only when what it shows changed. */
function drawn(node, key, draw) {
  const k = key + "|" + C.version + "|" + dpr();
  if (node.__k === k) return;
  node.__k = k;
  draw(node.getContext("2d"));
}

/** A character in regular script, drawn from its strokes. color(i) may colour each stroke. */
export function Glyph({ strokes, size, color, ink, pad = 0.03, class: cls, style, label }) {
  return h("canvas", {
    class: "glyph " + (cls || ""), style: { width: size + "px", height: size + "px", ...style }, role: label ? "img" : null, "aria-label": label || null,
    hook: node => {
      fit(node, size);
      const colors = typeof color === "function" ? strokes.map((_, i) => color(i)) : null;
      drawn(node, `${strokes.length}:${strokes[0]?.points[0]}:${ink}:${colors}:${size}`, ctx => {
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, node.width, node.height);
        glyphSpace(ctx, node.width, pad);
        strokes.forEach((s, i) => { ctx.fillStyle = colors ? colors[i] : (ink || C.ink); ctx.fill(s.outline); });
      });
    },
  });
}

function bounds(strokes, which) {
  let b = null;
  for (const i of which) {
    const s = strokes[i]; if (!s) continue;
    b = b ? [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])] : [...s.box];
  }
  return b || [0, 0, 1024, 1024];
}

/** Some strokes of a character, such as 氵, moved to the middle and enlarged a little. */
export function PartGlyph({ strokes, which, size, ink, class: cls }) {
  return h("canvas", {
    class: "glyph " + (cls || ""), style: { width: size + "px", height: size + "px" },
    hook: node => {
      fit(node, size);
      drawn(node, `${strokes.length}:${strokes[0]?.points[0]}:${which}:${ink}`, ctx => {
        const w = node.width, b = bounds(strokes, which);
        const k = Math.min(w / Math.max(b[2] - b[0], b[3] - b[1]), w / 720);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, w);
        ctx.setTransform(k, 0, 0, -k, w / 2 - (b[0] + b[2]) / 2 * k, w / 2 + (b[1] + b[3]) / 2 * k);
        ctx.fillStyle = ink || C.ink;
        for (const i of which) if (strokes[i]) ctx.fill(strokes[i].outline);
      });
    },
  });
}

/** The 田字格 while a character is put together: done parts in ink, a dashed box where each of the others goes. */
export function BuildPad({ strokes, parts, done, size, class: cls }) {
  return h("canvas", {
    class: "pad " + (cls || ""), style: { width: size + "px", height: size + "px" },
    hook: node => {
      fit(node, size);
      drawn(node, `${strokes.length}:${strokes[0]?.points[0]}:${[...done]}:${size}`, ctx => {
        const w = node.width;
        tianZiGe(ctx, w);
        glyphSpace(ctx, w, PAD);
        parts.forEach((which, k) => {
          if (done.has(k)) { ctx.fillStyle = C.ink; which.forEach(i => ctx.fill(strokes[i].outline)); return; }
          const b = bounds(strokes, which);
          ctx.fillStyle = C.sealInk + "12"; ctx.strokeStyle = C.sealInk + "8c"; ctx.lineWidth = 9; ctx.setLineDash([34, 26]);
          ctx.beginPath(); ctx.roundRect(b[0], b[1], b[2] - b[0], b[3] - b[1], 50); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
        });
      });
    },
  });
}

/** A character as the child wrote it, on its own or on the 田字格. */
export function HandGlyph({ hand, size, pad = false, class: cls }) {
  return h("canvas", {
    class: (pad ? "pad " : "glyph ") + (cls || ""), style: { width: size + "px", height: size + "px" },
    hook: node => {
      fit(node, size);
      drawn(node, `${hand.strokes.length}:${hand.strokes[0]?.[0]}:${size}:${pad}`, ctx => {
        const w = node.width;
        if (pad) tianZiGe(ctx, w); else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, w); }
        glyphSpace(ctx, w, pad ? PAD : 0.03);
        hand.strokes.forEach(s => drawHand(ctx, s, C.ink));
      });
    },
  });
}

/**
 * The 田字格 with the character, or its stroke order while play ({ char, current, count, names, id }) is set.
 * The brush runs on the animation frames, so the stroke order is drawn even with reduced motion.
 */
export function TianZiGe({ strokes, play, size, class: cls, onClick, label }) {
  return h("canvas", {
    class: "pad " + (cls || ""), style: { width: size + "px", height: size + "px" }, onClick, role: onClick ? "button" : null, "aria-label": label || null,
    hook: node => {
      fit(node, size);
      const key = `${strokes.length}:${strokes[0]?.points[0]}:${play ? play.id + "/" + play.current : "-"}:${size}`;
      if (node.__k === key + C.version) return;
      node.__k = key + C.version;
      const cur = play && strokes[play.current];
      const start = performance.now();
      const frame = now => {
        if (node.__k !== key + C.version) return false;
        const ctx = node.getContext("2d"), w = node.width;
        tianZiGe(ctx, w);
        glyphSpace(ctx, w, PAD);
        if (!play) { ctx.fillStyle = C.ink; strokes.forEach(s => ctx.fill(s.outline)); return false; }
        const p = cur ? Math.min(1, (now - start) / cur.millis) : 1;
        strokes.forEach((s, i) => {
          if (i > play.current || (i === play.current && p < 1)) { ctx.fillStyle = C.ghost; ctx.fill(s.outline); }
          else { ctx.fillStyle = s.radical ? C.sealInk : C.ink; ctx.fill(s.outline); }
        });
        if (cur && p < 1) { brush(ctx, cur, p, C.sealInk, C.seal); return true; }
        return false;
      };
      if (frame(start)) animate(frame);
    },
  });
}

/** Progress of writing one character by hand. */
export class Writing {
  constructor(strokes) { this.strokes = strokes; this.restart(); }
  restart() { this.done = 0; this.mistakes = 0; this.missesHere = 0; this.helped = false; this.mine = []; this.hintStart = 0; }
  get finished() { return this.strokes.length > 0 && this.done >= this.strokes.length; }
  /** Written from memory: no stroke had to be shown, and only a slip or two. */
  get good() { return !this.helped && this.mistakes <= Math.max(1, Math.floor(this.strokes.length / 4)); }
  hand(ok = this.good) { return { strokes: this.mine.slice(), ok }; }
}

// While a pencil is in use, fingers and palms on a pad are ignored; a few seconds after it, fingers write again.
const pen = { last: -1e9 };
const PALM_MS = 4000;
export const usingPen = () => performance.now() - pen.last < PALM_MS;
/** Milliseconds since the pencil last touched or moved over a pad. */
export const penIdle = () => performance.now() - pen.last;

/**
 * Write the character stroke by stroke, with a finger or a pencil. outline: trace it (描红); otherwise from memory.
 * A right stroke turns into ink; after two misses the brush shows where the stroke goes.
 * The live ink goes straight onto its own canvas in the event handler, so it is not held up by the page.
 */
export function WritePad({ writing, outline, size, onStroke, onFinish, onMiss, class: cls, label }) {
  const props = { writing, outline, size, onStroke, onFinish, onMiss };
  return h("div", {
    class: "writepad " + (cls || ""), style: { width: size + "px", height: size + "px" }, role: "img", "aria-label": label || "写字格",
    ref: node => setupPad(node),
    hook: node => { node.__p = props; drawPadBase(node); },
  }, h("canvas", { class: "base" }), h("canvas", { class: "ink" }));
}

function drawPadBase(node) {
  const { writing: w, outline, size } = node.__p;
  const [base, ink] = node.children;
  fit(base, size); if (fit(ink, size)) node.__clear?.();
  const next = w.strokes[w.done];
  const hint = next && w.missesHere >= 2;
  const key = `${w.strokes.length}:${w.strokes[0]?.points[0]}:${w.done}:${outline}:${hint}:${size}:${C.version}:${w.hintStart}`;
  if (base.__k === key) return;
  base.__k = key;
  const frame = now => {
    if (base.__k !== key) return false;
    const ctx = base.getContext("2d"), W = base.width;
    tianZiGe(ctx, W);
    glyphSpace(ctx, W, PAD);
    if (outline) { ctx.fillStyle = C.ghost; w.strokes.slice(w.done).forEach(s => ctx.fill(s.outline)); }
    ctx.fillStyle = C.ink; w.strokes.slice(0, w.done).forEach(s => ctx.fill(s.outline));
    if (!hint) return false;
    const t = (now - w.hintStart) % (next.millis + 700);
    brush(ctx, next, Math.min(1, t / next.millis), C.sealInk + "8c", C.seal);
    return true;
  };
  if (frame(performance.now())) animate(frame);
}

function setupPad(node) {
  const [, ink] = node.children;
  const ctx = ink.getContext("2d", { desynchronized: true });
  let stroke = null, rect = null, fade = 0;
  const clear = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ink.width, ink.height); };
  node.__clear = clear;

  function width(e, x, y, prev) {
    const W = node.__p.size;
    if (e.pointerType === "pen" && e.pressure > 0) {
      const want = W * (0.025 + 0.055 * Math.min(1, e.pressure / 0.7));
      return prev ? prev[2] + (want - prev[2]) * 0.4 : want;
    }
    // A finger: the brush spreads when it lingers and thins out when it hurries.
    const far = prev ? Math.hypot(x - prev[0], y - prev[1]) / W : 0;
    const speed = prev ? far * 1000 / Math.max(e.timeStamp - prev[3], 1) : 0;
    const want = W * (0.085 - 0.05 * Math.min(1, speed / 2.2));
    return prev ? prev[2] + (want - prev[2]) * 0.3 : W * 0.05;
  }
  function add(e) {
    const p = stroke.pts, prev = p[p.length - 1];
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (prev && Math.hypot(x - prev[0], y - prev[1]) < 0.6) return;
    p.push([x, y, width(e, x, y, prev), e.timeStamp]);
    segment(p.length - 1);
  }
  // A curve through the midpoints, so fast strokes stay round.
  function segment(i) {
    const p = stroke.pts, k = dpr();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.strokeStyle = ctx.fillStyle = C.ink; ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (i === 0) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], p[0][2] / 2, 0, Math.PI * 2); ctx.fill(); return; }
    const a = p[i - 2] ?? p[i - 1], b = p[i - 1], c = p[i];
    const m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
    ctx.lineWidth = (b[2] + c[2]) / 2;
    ctx.beginPath(); ctx.moveTo(...(i === 1 ? b : m1)); ctx.quadraticCurveTo(b[0], b[1], m2[0], m2[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
  }

  ink.addEventListener("pointerdown", e => {
    if (e.pointerType === "pen") pen.last = performance.now();
    else if (usingPen()) return;                              // a palm resting while the pencil writes
    const w = node.__p.writing;
    if (stroke || w.finished || !w.strokes.length) return;
    e.preventDefault();
    try { ink.setPointerCapture(e.pointerId); } catch { }     // keep the stroke when the pen slips off the pad
    clearTimeout(fade); clear();
    rect = ink.getBoundingClientRect();
    stroke = { id: e.pointerId, pts: [] };
    add(e);
  });
  ink.addEventListener("pointermove", e => {
    if (e.pointerType === "pen") pen.last = performance.now();
    if (!stroke || e.pointerId !== stroke.id) return;
    const list = e.getCoalescedEvents?.() ?? [];
    for (const c of list.length ? list : [e]) add(c);
  });
  ink.addEventListener("pointerup", e => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const pts = stroke.pts; stroke = null;
    judge(pts);
  });
  ink.addEventListener("pointercancel", e => { if (stroke && e.pointerId === stroke.id) { stroke = null; clear(); } });
  // Safari: no scrolling, loupe or double-tap zoom while writing.
  for (const t of ["touchstart", "touchmove", "touchend"]) ink.addEventListener(t, e => e.preventDefault(), { passive: false });

  function judge(pts) {
    const { writing: w, outline, size, onStroke, onFinish, onMiss } = node.__p;
    const target = w.strokes[w.done];
    if (!target) { clear(); return; }
    const s = size * (1 - 2 * PAD) / 1024;
    const g = pts.map(p => [(p[0] - size * PAD) / s, 900 - (p[1] - size * PAD) / s]);
    if (matches(g, target.points, !outline)) {
      w.mine.push(g.flatMap((q, i) => [q[0], q[1], pts[i][2] / s]));
      w.done++; w.missesHere = 0;
      clear();
      drawPadBase(node);
      onStroke?.(w.done - 1);
      if (w.finished) onFinish?.();
    } else {
      w.mistakes++; w.missesHere++;
      if (w.missesHere >= 2) { w.helped = true; if (w.missesHere === 2) w.hintStart = performance.now(); }
      // The wrong stroke turns red and fades, so the child sees what was not accepted.
      ctx.globalCompositeOperation = "source-in"; ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = C.seal + "b3"; ctx.fillRect(0, 0, ink.width, ink.height);
      ctx.globalCompositeOperation = "source-over";
      fade = setTimeout(clear, 450);
      drawPadBase(node);
      onMiss?.();
    }
  }
}

/** A red seal with characters cut into it, pressed on at a slight angle. */
export function Seal({ glyphs, size, color, angle = -8, class: cls, style }) {
  return h("canvas", {
    class: "seal " + (cls || ""), style: { width: size + "px", height: size + "px", transform: `rotate(${angle}deg)`, ...style },
    hook: node => {
      fit(node, size);
      drawn(node, `${glyphs.map(g => g.length).join()}:${color}:${size}`, ctx => {
        const w = node.width;
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, w);
        ctx.fillStyle = color || C.seal; ctx.beginPath(); ctx.roundRect(0, 0, w, w, w * .16); ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = w * .02;
        ctx.beginPath(); ctx.roundRect(w * .06, w * .06, w * .88, w * .88, w * .12); ctx.stroke();
        ctx.fillStyle = "#fff";
        if (glyphs.length === 1) { glyphSpace(ctx, w, 0.14); glyphs[0].forEach(s => ctx.fill(s.outline)); return; }
        // Two characters side by side, each in its half.
        glyphs.forEach((g, i) => {
          const s = w * 0.42 / 1024 * 0.94;
          ctx.setTransform(s, 0, 0, -s, w * (0.08 + 0.43 * i), w * 0.29 + 900 * s);
          g.forEach(st => ctx.fill(st.outline));
        });
      });
    },
  });
}

// ---------- long lists ----------
// The library has 2507 characters: a tile fetches and draws its strokes only once it scrolls into view.
let seen = null;
function watch(node) {
  seen ??= new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { seen.unobserve(e.target); e.target.__show?.(); }
  }, { rootMargin: "300px" });
  seen.observe(node);
}

/** A character drawn from its strokes, but only once it is near the screen. */
export function LazyGlyph({ repo, char, size, ink, class: cls }) {
  return h("canvas", {
    class: "glyph " + (cls || ""), style: { width: size + "px", height: size + "px" }, "aria-label": char,
    ref: node => { node.__show = () => { node.__visible = true; node.__draw?.(); }; watch(node); },
    hook: node => {
      node.__draw = () => {
        repo.load(char).then(strokes => {
          fit(node, size);
          drawn(node, `${char}:${ink}:${size}`, ctx => {
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, node.width, node.height);
            glyphSpace(ctx, node.width, 0.03);
            ctx.fillStyle = ink || C.ink;
            strokes.forEach(s => ctx.fill(s.outline));
          });
        });
      };
      if (node.__visible) node.__draw();
    },
  });
}
