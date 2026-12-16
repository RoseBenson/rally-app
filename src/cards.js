// Paper answer cards, in the spirit of classroom response cards: each pupil has a card with a pattern that is theirs alone, and
// they hold it with their answer letter at the top. The teacher reads the room and types what they see. No scanning, no devices.
// This file makes the patterns and reads the teacher's quick entries. No DOM.
import { hashStr } from "./util.js";

export const MAX_PUPILS = 63;
const CORNERS = new Set(["0,0", "0,4", "4,0", "4,4"]);
// A 5x5 grid. Three corners are filled and one is empty, so the card can only be read one way up. The pupil number is written
// in six cells in binary and again, inverted, in six more, so no two pupils ever share a pattern.
export function cardGrid(n) {
  if (!Number.isInteger(n) || n < 1 || n > MAX_PUPILS) throw new RangeError("pupil number 1 to " + MAX_PUPILS);
  const g = Array.from({ length: 5 }, () => new Array(5).fill(0)); g[0][0] = 1; g[0][4] = 1; g[4][4] = 1; g[4][0] = 0;
  const cells = []; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (!CORNERS.has(`${y},${x}`)) cells.push([y, x]);
  const bits = []; for (let i = 5; i >= 0; i--) bits.push((n >> i) & 1); const inv = bits.map((b) => 1 - b); const h = hashStr("card" + n);
  const all = [...bits, ...inv]; for (let i = 0; i < cells.length - 12; i++) all.push((h >> i) & 1);
  cells.forEach(([y, x], i) => (g[y][x] = all[i]));
  return g;
}
export const rotate = (g, turns = 1) => { let r = g; for (let t = 0; t < ((turns % 4) + 4) % 4; t++) r = r[0].map((_, x) => r.map((row) => row[x]).reverse()); return r; };
export const gridKey = (g) => g.map((r) => r.join("")).join("");

// "1a 2c 12 b 7D": a pupil number followed by a letter. Returns what was understood and anything that was not.
export function parseEntries(text, { maxPupil = MAX_PUPILS, letters = "ABCD" } = {}) {
  const entries = [], problems = []; const ok = new RegExp(`^(\\d{1,2})\\s*([${letters}])$`, "i");
  const toks = String(text ?? "").slice(0, 5000).replace(/([a-z])(?=\d)/gi, "$1 ").split(/[\s,;]+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    let t = toks[i]; if (/^\d{1,2}$/.test(t) && /^[a-z]$/i.test(toks[i + 1] ?? "")) { t += toks[i + 1]; i++; }
    const m = ok.exec(t); if (!m) { problems.push(t); continue; }
    const pupil = Number(m[1]); if (pupil < 1 || pupil > maxPupil) { problems.push(t); continue; } entries.push({ pupil, letter: m[2].toUpperCase() });
  }
  return { entries, problems };
}
// the latest entry for each pupil wins, so a correction is just typing it again
export const applyEntries = (answers, entries) => { const a = { ...answers }; for (const e of entries) a[e.pupil] = e.letter; return a; };
