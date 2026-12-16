// Delight that never gets in the way: confetti on a canvas, a countdown ring, the podium rise. All decoration, hidden from
// screen readers, and skipped when the device asks for reduced motion.
export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const COLS = ["#b8f34a", "#ff5c7a", "#5cc8ff", "#ffd23f", "#c9a7ff", "#ff9f43"];
export function confetti(ms = 2800) {
  if (reduced()) return; const c = document.createElement("canvas"); c.className = "confetti"; c.setAttribute("aria-hidden", "true"); c.width = innerWidth; c.height = innerHeight; document.body.append(c);
  const g = c.getContext("2d"); const bits = Array.from({ length: 160 }, (_, i) => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.5, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, w: 6 + Math.random() * 8, h: 4 + Math.random() * 6, col: COLS[i % COLS.length] }));
  const t0 = performance.now(); const tick = (t) => { g.clearRect(0, 0, c.width, c.height); const age = t - t0; for (const b of bits) { b.x += b.vx; b.y += b.vy; b.vy += 0.04; b.r += b.vr; g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.col; g.globalAlpha = Math.max(0, 1 - Math.max(0, age - ms + 800) / 800); g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore(); } if (age < ms) requestAnimationFrame(tick); else c.remove(); }; requestAnimationFrame(tick);
}
// a countdown ring: returns { el, stop, left } ; calls onTick(secondsLeft) and onEnd(). "seconds" of 0 draws nothing.
export function ring(seconds, { onEnd, onTick, size = 84 } = {}) {
  const NS = "http://www.w3.org/2000/svg"; const R = 36, C = 2 * Math.PI * R; const el = document.createElement("div"); el.className = "ring"; el.setAttribute("role", "timer"); el.setAttribute("aria-label", `${seconds} seconds on the clock`);
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 84 84"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("width", size); svg.setAttribute("height", size);
  const bg = document.createElementNS(NS, "circle"), fg = document.createElementNS(NS, "circle"); for (const [c, cls] of [[bg, "ring-bg"], [fg, "ring-fg"]]) { c.setAttribute("cx", 42); c.setAttribute("cy", 42); c.setAttribute("r", R); c.setAttribute("class", cls); c.setAttribute("fill", "none"); } fg.setAttribute("stroke-dasharray", C); fg.setAttribute("transform", "rotate(-90 42 42)");
  const num = document.createElement("span"); num.className = "ring-n"; num.setAttribute("aria-hidden", "true"); svg.append(bg, fg); el.append(svg, num);
  const start = performance.now(); let stopped = false, last = -1; const total = seconds * 1000;
  const frame = () => { if (stopped) return; const left = Math.max(0, total - (performance.now() - start)); const s = Math.ceil(left / 1000); fg.setAttribute("stroke-dashoffset", C * (1 - left / total)); if (s !== last) { last = s; num.textContent = String(s); el.classList.toggle("low", s <= 5); onTick?.(s); } if (left <= 0) { stopped = true; onEnd?.(); } else setTimeout(frame, 100); };
  frame();
  return { el, stop: () => { stopped = true; }, left: () => Math.max(0, total - (performance.now() - start)) / total };
}
