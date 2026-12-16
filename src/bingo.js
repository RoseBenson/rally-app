// Bingo: the teacher calls questions, pupils tick the answer on their own printed card. This file makes the answer pool, builds cards that
// are all different, and decides whether a card has won. Cards are rebuilt from the seed alone (the first n cards are always the same
// n), so the host can check "card 7" without storing anything. No DOM.
import { rng, shuffle, norm } from "./util.js";
import { expectedText } from "./quiz.js";

export const SIZES = { 3: "3 by 3 (8 answers)", 4: "4 by 4 (16 answers)", 5: "5 by 5 (24 answers and a free square)" };
export const cellsNeeded = (size) => size * size - (size % 2 ? 1 : 0);
/** questions that have a short answer a pupil can find on a card, one per distinct answer */
export function poolOf(quiz, { maxLen = 28 } = {}) {
  const seen = new Set(); const pool = [];
  quiz.questions.forEach((q, qi) => {
    let text = ""; if (q.type === "mc") text = q.options[q.correct]; else if (q.type === "short") text = q.answers[0]; else if (q.type === "unit") text = `${q.answers[0]} ${q.unit}`; else if (q.type === "cloze") { const m = /\{\{([^{}|]+)/.exec(q.text); text = q.text.match(/\{\{/g)?.length === 1 && m ? m[1] : ""; } else if (q.type === "tf") text = "";
    text = String(text ?? "").trim(); const k = norm(text); if (!text || text.length > maxLen || seen.has(k)) return; seen.add(k); pool.push({ qi, text });
  });
  return pool;
}
/** the biggest grid the pool can fill with a little spare, so cards differ in more than order */
export function chooseSize(poolLen) { for (const s of [5, 4, 3]) if (poolLen >= cellsNeeded(s) + 2) return s; for (const s of [5, 4, 3]) if (poolLen >= cellsNeeded(s)) return s; return 0; }
/** card number n (from 1) for a seed: pool indexes in reading order, with the free square (-1) in the middle for odd sizes */
export function cardFor(poolLen, size, seed, n) {
  const need = cellsNeeded(size); const order = shuffle(Array.from({ length: poolLen }, (_, i) => i), rng((seed * 7919 + n * 104729) >>> 0)).slice(0, need);
  if (size % 2) order.splice((size * size - 1) / 2, 0, -1); return { n, cells: order };
}
const key = (c) => c.cells.join(","); const setKey = (c) => [...c.cells].filter((x) => x >= 0).sort((a, b) => a - b).join(",");
/** n cards, no two the same arrangement, and (when the pool allows) no two with the same set of answers. Card numbers are 1..n in order. */
export function makeCards({ poolLen, size, seed = 1, n }) {
  const need = cellsNeeded(size); if (!size || poolLen < need) return { cards: [], shortfall: n, distinctSets: false };
  const cards = []; const seenK = new Set(), seenS = new Set(); const mustDifferSets = poolLen > need;
  for (let ref = 1; cards.length < n && ref <= n * 60; ref++) { const c = cardFor(poolLen, size, seed, ref); const k = key(c), st = setKey(c); if (seenK.has(k) || (mustDifferSets && seenS.has(st))) continue; seenK.add(k); seenS.add(st); cards.push({ cells: c.cells, n: cards.length + 1, ref }); }
  return { cards, shortfall: Math.max(0, n - cards.length), distinctSets: mustDifferSets };
}
/** the winning lines on a size by size card, as lists of cell positions */
export function lines(size) {
  const L = []; for (let r = 0; r < size; r++) L.push(Array.from({ length: size }, (_, c) => r * size + c)); for (let c = 0; c < size; c++) L.push(Array.from({ length: size }, (_, r) => r * size + c));
  L.push(Array.from({ length: size }, (_, i) => i * size + i), Array.from({ length: size }, (_, i) => i * size + (size - 1 - i))); return L;
}
/** which cells are ticked, given the set of pool indexes called so far; the free square always counts */
export const ticked = (card, called) => card.cells.map((x) => x < 0 || called.has(x));
/** has the card won? mode "line" (any row, column or diagonal) or "full" (every square). Also how many more calls it needs at best. */
export function checkCard(card, size, called, mode = "line") {
  const t = ticked(card, called);
  if (mode === "full") { const missing = t.filter((x) => !x).length; return { won: missing === 0, lines: missing === 0 ? [0] : [], missing }; }
  const done = lines(size).filter((ln) => ln.every((i) => t[i])); const best = Math.min(...lines(size).map((ln) => ln.filter((i) => !t[i]).length));
  return { won: done.length > 0, lines: done, missing: best };
}
/** the order the host calls the questions in */
export const callOrder = (poolLen, seed) => shuffle(Array.from({ length: poolLen }, (_, i) => i), rng((seed * 31 + 7) >>> 0));
export const cardLabel = (pool, card) => card.cells.map((x) => (x < 0 ? "FREE" : pool[x].text));
export const answerOf = (quiz, pool, i) => expectedText(quiz.questions[pool[i].qi]);
