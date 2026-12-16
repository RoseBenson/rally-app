// The rules of four whole-class game shows on one screen, with no DOM so they can be tested: a category BOARD (pick a tile, answer for its
// points, one tile hides a bonus stake), a LADDER (climb to the summit with lifelines, nothing to win but pride), a RACE along a track with
// catch-up rules, and a class GOAL where everyone works towards one target together. Marking of non-choice questions is the host's call.
import { rng, shuffle, clamp, norm } from "./util.js";
import { isChoice, choiceCorrect, TYPES } from "./quiz.js";

// ---- history for undo: whole-state snapshots, cheap at this size ----
export const snap = (g) => JSON.parse(JSON.stringify(g));
export function makeUndo(limit = 40) {
  const past = []; return { push(g) { past.push(JSON.stringify(g)); if (past.length > limit) past.shift(); }, pop() { const s = past.pop(); return s ? JSON.parse(s) : null; }, get size() { return past.length; } };
}

// ================= BOARD =================
export const BOARD_VALUES = [100, 200, 300, 400, 500];
/** a board made from question tags: categories are topics (or kinds of question), rows go easy to hard. Needs two categories of two questions. */
export function autoBoard(quiz, { maxCats = 5, maxRows = 5 } = {}) {
  const by = new Map(); for (const q of quiz.questions) { const k = q.topic || TYPES[q.type]; if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
  const cats = [...by].filter(([, qs]) => qs.length >= 2).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, maxCats);
  if (cats.length < 2) return null; const rows = Math.min(maxRows, ...cats.map(([, qs]) => qs.length)); const values = BOARD_VALUES.slice(0, rows);
  return { values, cats: cats.map(([name, qs]) => ({ name: name.slice(0, 30), qids: [...qs].sort((a, b) => (a.diff || 2) - (b.diff || 2) || a.points - b.points).slice(0, rows).map((q) => q.id) })) };
}
/** the board the teacher built, or one made from tags. Returns null if neither can make a board of at least 2 by 2. */
export const boardConfig = (quiz) => (quiz.board && quiz.board.cats.filter((c) => c.qids.filter(Boolean).length >= 1).length >= 2 ? quiz.board : autoBoard(quiz));
export function newBoard({ quiz, config = boardConfig(quiz), teams, seed = 1, bonus = 1, steal = false }) {
  if (!config) return null; const byId = new Map(quiz.questions.map((q) => [q.id, q])); const tiles = [];
  config.cats.forEach((c, ci) => c.qids.forEach((id, row) => { if (id && byId.has(id)) tiles.push({ cat: ci, row, qid: id, value: config.values[row], state: "open", by: -1, bonus: false }); }));
  const r = rng(seed); const pickable = shuffle(tiles.map((_, i) => i).filter((i) => tiles[i].row >= 1 || tiles.length < 6), r); // a bonus tile is never in the cheapest row when avoidable
  for (const i of pickable.slice(0, Math.min(bonus, Math.max(0, tiles.length - 1)))) tiles[i].bonus = true;
  return { kind: "board", cats: config.cats.map((c) => ({ name: c.name })), values: config.values, tiles, qs: Object.fromEntries(quiz.questions.filter((q) => tiles.some((t) => t.qid === q.id)).map((q) => [q.id, q])), teams: teams.map((name) => ({ name, score: 0 })), turn: 0, phase: "pick", active: -1, wager: 0, tried: [], steal, last: null };
}
export const openTiles = (g) => g.tiles.filter((t) => t.state === "open").length;
export const tileAt = (g, cat, row) => g.tiles.findIndex((t) => t.cat === cat && t.row === row);
export const maxWager = (g) => Math.max(g.teams[g.turn].score, ...g.values);
export function pickTile(g, i) { const t = g.tiles[i]; if (g.phase !== "pick" || !t || t.state !== "open") return false; g.active = i; g.tried = []; g.wager = 0; g.phase = t.bonus ? "wager" : "question"; return true; }
export function setWager(g, amount) { if (g.phase !== "wager") return false; g.wager = clamp(Math.round(Number(amount) || 0), 5, maxWager(g)); g.phase = "question"; return true; }
/** the host rules on a team's answer. Bonus tile: the picking team alone answers, wins the stake or loses half of it (never below zero). */
export function judgeTile(g, team, correct) {
  if (g.phase !== "question" || g.active < 0 || team < 0 || team >= g.teams.length || g.tried.includes(team)) return { ok: false }; const t = g.tiles[g.active]; g.tried.push(team);
  const T = g.teams[team];
  if (t.bonus) { if (team !== g.turn) { g.tried.pop(); return { ok: false }; } const delta = correct ? g.wager : -Math.min(T.score, Math.floor(g.wager / 2)); T.score += delta; return finishTile(g, t, correct ? "won" : "missed", correct ? team : -1, delta); }
  if (correct) { const delta = g.tried.length === 1 ? t.value : Math.floor(t.value / 2); T.score += delta; return finishTile(g, t, "won", team, delta); }
  if (g.steal && g.tried.length < g.teams.length) return { ok: true, correct: false, steal: true };
  return finishTile(g, t, "missed", -1, 0);
}
function finishTile(g, t, state, by, delta) { t.state = state; t.by = by; g.phase = "reveal"; g.last = { tile: g.active, by, delta }; return { ok: true, correct: by >= 0, delta }; }
/** the host gives up on a tile (time, or nobody knows) */
export function revealTile(g) { if (g.phase !== "question" && g.phase !== "wager") return false; const t = g.tiles[g.active]; t.state = "missed"; t.by = -1; g.phase = "reveal"; g.last = { tile: g.active, by: -1, delta: 0 }; return true; }
/** after the reveal the pick passes to the next team, so every team gets a turn at choosing */
export function nextPick(g) { if (g.phase !== "reveal") return false; g.active = -1; g.turn = (g.turn + 1) % g.teams.length; g.phase = openTiles(g) ? "pick" : "end"; return true; }

// ================= LADDER =================
export const LIFELINES = { fifty: "50:50", ask: "Ask the class", skip: "Skip" };
/** rungs easy to hard (by difficulty tag, then points), with a few spares for the skip lifeline. Every fifth rung is a safe step. */
export function newLadder({ questions, rungs = 10, seed = 1, safeEvery = 5, team = "The class" }) {
  const r = rng(seed); const ordered = shuffle(questions, r).sort((a, b) => (a.diff || 2) - (b.diff || 2) || a.points - b.points);
  const n = Math.min(rungs, ordered.length); const step = ordered.length / n; const picked = Array.from({ length: n }, (_, i) => ordered[Math.floor(i * step)]); const used = new Set(picked.map((q) => q.id));
  const spares = shuffle(ordered.filter((q) => !used.has(q.id)), r).slice(0, 2);
  return { kind: "ladder", team, qs: picked, spares, rungs: n, safeEvery: Math.max(1, safeEvery), rung: 0, phase: "ask", lifelines: { fifty: true, ask: true, skip: true }, hidden: [], poll: null, seed, secured: 0, history: [] };
}
export const ladderQ = (g) => g.qs[g.rung];
export const safeRung = (g, rung = g.rung) => Math.floor(rung / g.safeEvery) * g.safeEvery;
/** answer the question on the rung: a right answer climbs; a wrong one drops you to the last safe step and ends the climb */
export function ladderAnswer(g, correct) {
  if (g.phase !== "ask") return false; g.history.push({ rung: g.rung, correct });
  if (correct) { g.rung++; g.hidden = []; g.poll = null; if (g.rung >= g.rungs) { g.phase = "won"; g.secured = g.rungs; } return true; }
  g.secured = safeRung(g); g.phase = "fell"; return true;
}
/** 50:50 on a multiple-choice question keeps the right answer and one wrong one (chosen from the seed) */
export function useFifty(g) {
  const q = ladderQ(g); if (g.phase !== "ask" || !g.lifelines.fifty || !q || q.type !== "mc" || q.options.length < 3) return false;
  const wrong = q.options.map((_, i) => i).filter((i) => i !== q.correct); const keep = wrong[Math.floor(rng(g.seed * 31 + g.rung)() * wrong.length)];
  g.hidden = wrong.filter((i) => i !== keep); g.lifelines.fifty = false; return true;
}
export function useAsk(g) { const q = ladderQ(g); if (g.phase !== "ask" || !g.lifelines.ask || !q) return false; g.lifelines.ask = false; g.poll = { counts: new Array(isChoice(q) ? (q.type === "tf" ? 2 : q.options.length) : 0).fill(0) }; return true; }
export function pollAdd(g, i, d = 1) { if (!g.poll || i < 0 || i >= g.poll.counts.length) return false; g.poll.counts[i] = clamp(g.poll.counts[i] + d, 0, 99); return true; }
/** the class's show of hands as shares of the total (whole percentages that add to 100 when there is any vote) */
export function pollShares(counts) { const t = counts.reduce((a, b) => a + b, 0); if (!t) return counts.map(() => 0); const raw = counts.map((c) => (c / t) * 100); const fl = raw.map(Math.floor); let left = 100 - fl.reduce((a, b) => a + b, 0); raw.map((v, i) => [v - fl[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left-- > 0) fl[i]++; }); return fl; }
export function useSkip(g) { if (g.phase !== "ask" || !g.lifelines.skip || !g.spares.length) return false; g.qs[g.rung] = g.spares.shift(); g.lifelines.skip = false; g.hidden = []; g.poll = null; return true; }

// ================= RACE =================
/** steps for one correct answer: one square, plus a catch-up bonus of one square for every 3 behind the leader (at most 2) */
export function raceSteps(pos, leader, { catchup = true } = {}) { return 1 + (catchup ? clamp(Math.floor((leader - pos) / 3), 0, 2) : 0); }
export function newRace({ questions, teams, track = 15, seed = 1, catchup = true }) { return { kind: "race", qs: shuffle(questions, rng(seed)), teams: teams.map((name) => ({ name, pos: 0, streak: 0 })), track: clamp(track, 6, 40), catchup, qi: 0, phase: "ask", marks: [], round: [], winners: [] }; }
export const raceQ = (g) => g.qs[g.qi % g.qs.length];
/** a round: every team in `correct` moves. The leader is taken at the start of the round, so simultaneous answers are treated alike. */
export function raceRound(g, correct) {
  if (g.phase !== "ask") return false; const leader = Math.max(...g.teams.map((t) => t.pos)); g.round = [];
  g.teams.forEach((t, i) => { const ok = correct.includes(i); if (ok) { const s = raceSteps(t.pos, leader, { catchup: g.catchup }); t.pos = Math.min(g.track, t.pos + s); t.streak++; g.round.push({ team: i, steps: s }); } else t.streak = 0; });
  g.winners = g.teams.map((t, i) => (t.pos >= g.track ? i : -1)).filter((i) => i >= 0); g.phase = g.winners.length ? "end" : "reveal"; return true;
}
export function raceNext(g) { if (g.phase !== "reveal") return false; g.qi++; g.round = []; g.phase = "ask"; return true; }

// ================= CLASS GOAL =================
export const COOP_STARS = [0.5, 0.75, 1];
export function newCoop({ questions, seed = 1, shuffleQ = true }) { const qs = shuffleQ ? shuffle(questions, rng(seed)) : [...questions]; const max = qs.reduce((s, q) => s + q.points, 0); return { kind: "coop", qs, qi: 0, goal: Math.ceil(max * 0.8), max, points: 0, phase: "ask", marks: [] }; }
export const coopQ = (g) => g.qs[g.qi];
/** the class mark for a question: "yes" earns the points, "nearly" half (rounded down), "not yet" none. Nothing is ever taken away. */
export function coopMark(g, mark) { if (g.phase !== "ask") return false; const q = coopQ(g); const pts = mark === "yes" ? q.points : mark === "nearly" ? Math.floor(q.points / 2) : 0; g.points += pts; g.marks[g.qi] = mark; g.phase = "reveal"; return true; }
export function coopNext(g) { if (g.phase !== "reveal") return false; g.qi++; g.phase = g.qi >= g.qs.length ? "end" : "ask"; return true; }
export const coopStars = (g) => COOP_STARS.filter((f) => g.points >= Math.ceil(g.goal * f)).length;
export const coopPct = (g) => Math.min(100, Math.round((g.points / Math.max(1, g.goal)) * 100));
export const choiceRight = (q) => (isChoice(q) ? choiceCorrect(q) : -1);
export const sameAnswer = (a, b) => norm(a) === norm(b);
