// Whether a drawn stroke is the stroke asked for: right place, right direction, about the right shape.
// A line-for-line port of StrokeMatcher.kt in the Android app; points are [x, y] in the 1024-unit, y-up space
// (a Pt, or any {x, y}, is taken as well).
const N = 16;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const length = p => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i], p[i - 1]); return s; };

// N points evenly spaced along the line.
function resample(p) {
  const step = length(p) / (N - 1);
  const out = [p[0]];
  let prev = p[0], i = 1, left = step;
  while (i < p.length && out.length < N) {
    const d = dist(prev, p[i]);
    if (d >= left && d > 0) {
      const t = left / d;
      prev = [prev[0] + (p[i][0] - prev[0]) * t, prev[1] + (p[i][1] - prev[1]) * t];
      out.push(prev);
      left = step;
    } else {
      left -= d;
      prev = p[i++];
    }
  }
  while (out.length < N) out.push(p[p.length - 1]);
  return out;
}

/** A point in the 1024-unit, y-up space of the stroke data. */
export class Pt {
  constructor(x, y) { this.x = x; this.y = y; }
}

const xy = p => p.map(q => (Array.isArray(q) ? q : [q.x, q.y]));

// free: no outline to trace on the screen, so the place may be off a little more.
export function matches(drawn, median, free = false) {
  if (drawn.length && !Array.isArray(drawn[0])) drawn = xy(drawn);
  if (median.length && !Array.isArray(median[0])) median = xy(median);
  const len = length(drawn), want = length(median);
  if (drawn.length < 2 || len < 25 || len < want * 0.4 || len > want * 2.2 + 150) return false;
  const a = resample(drawn), b = resample(median);
  const slack = free ? 1.35 : 1;
  let mean = 0;
  for (let i = 0; i < N; i++) mean += dist(a[i], b[i]);
  if (mean / N > 140 * slack) return false;
  if (dist(a[0], b[0]) > 220 * slack || dist(a[N - 1], b[N - 1]) > 220 * slack) return false;
  // Begun at the right end: a short or doubling-back stroke passes the checks above both ways round.
  if (dist(a[0], b[0]) > dist(a[0], b[N - 1])) return false;
  // Same direction along the way; a stroke drawn backwards fails here even when it is short.
  let dot = 0, norm = 0;
  for (let i = 1; i < N; i++) {
    const ax = a[i][0] - a[i - 1][0], ay = a[i][1] - a[i - 1][1];
    const bx = b[i][0] - b[i - 1][0], by = b[i][1] - b[i - 1][1];
    dot += ax * bx + ay * by;
    norm += Math.hypot(ax, ay) * Math.hypot(bx, by);
  }
  return norm > 0 && dot / norm > 0.5;
}

/** Decides whether a finger stroke is the stroke asked for: right place, right direction, about the right shape. */
export const StrokeMatcher = Object.freeze({ matches });
