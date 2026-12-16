// Classroom tools with no DOM: a fair random picker (everyone is picked once before anyone is picked again), a team maker that is
// seeded, fair and respects "keep these two apart", and a small undo/redo history. Pupils are only ever initials.
import { rng, shuffle } from "./util.js";

/** a picker over ids: shuffles, hands out one at a time, reshuffles when everyone has had a turn (never repeating the last pick back to back) */
export function makePicker(ids, seed = 1) { return { ids: [...new Set(ids)], seed, round: 0, queue: [], picked: [], count: 0 }; }
export function pick(p, absent = []) {
  const here = p.ids.filter((x) => !absent.includes(x)); if (!here.length) return null;
  p.queue = p.queue.filter((x) => here.includes(x));
  if (!p.queue.length) { let q = shuffle(here, rng(p.seed * 1009 + p.round * 7 + 1)); p.round++; const last = p.picked.at(-1); if (q.length > 1 && q[0] === last) q = [...q.slice(1), q[0]]; p.queue = q; p.cycle = []; }
  const who = p.queue.shift(); p.picked.push(who); p.count++; (p.cycle ??= []).push(who); return who;
}
export const turnsLeft = (p, absent = []) => p.queue.filter((x) => !absent.includes(x)).length;

/** split pupils into k teams of fair size (sizes differ by at most one). `apart` is a list of [idA, idB] pairs to keep in different teams.
 *  Optional `levels` (id to number) deals strongest to weakest in a snake so teams are balanced. Same seed, same teams. */
export function makeTeams(ids, k, { seed = 1, apart = [], levels = null, tries = 300 } = {}) {
  const people = [...new Set(ids)]; if (!people.length) return { teams: [], violations: 0, apartBroken: [] }; k = Math.max(1, Math.min(k, people.length || 1)); const pairs = apart.filter(([a, b]) => a !== b && people.includes(a) && people.includes(b));
  const violations = (teams) => pairs.filter(([a, b]) => teams.some((t) => t.includes(a) && t.includes(b))).length;
  const deal = (r) => {
    const order = levels ? [...shuffle(people, r)].sort((a, b) => (levels[b] ?? 0) - (levels[a] ?? 0)) : shuffle(people, r); const teams = Array.from({ length: k }, () => []);
    order.forEach((id, i) => { const row = Math.floor(i / k), col = i % k; teams[levels && row % 2 ? k - 1 - col : col].push(id); }); return teams;
  };
  let best = null, bestV = Infinity; const r = rng(seed);
  for (let t = 0; t < tries && bestV > 0; t++) { const teams = deal(r); const v = violations(teams); if (v < bestV) { best = teams; bestV = v; } }
  return { teams: best ?? [], violations: bestV, apartBroken: pairs.filter(([a, b]) => best?.some((t) => t.includes(a) && t.includes(b))) };
}

/** undo and redo over whole-state snapshots */
export function makeHistory(limit = 60) {
  let past = [], future = [];
  return { record(state) { past.push(JSON.stringify(state)); if (past.length > limit) past.shift(); future = []; }, undo(current) { if (!past.length) return null; future.push(JSON.stringify(current)); return JSON.parse(past.pop()); }, redo(current) { if (!future.length) return null; past.push(JSON.stringify(current)); return JSON.parse(future.pop()); }, get canUndo() { return past.length > 0; }, get canRedo() { return future.length > 0; }, clear() { past = []; future = []; } };
}
