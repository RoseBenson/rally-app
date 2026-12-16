// The rules of the whole-class games, with no DOM so they can be tested. Team buzz: teams answer with their own keys, the
// first team to answer gets the points, and (if steal is on) a wrong answer hands the question to the other teams for half.
// Also: pass-the-device turns, podium ranking, and the keyboard layouts for teams.
import { checkAnswer, pointsFor, isChoice, choiceCorrect, choiceIndexToResp } from "./quiz.js";
import { clamp } from "./util.js";

// each team's row of the keyboard (first four teams); more teams use the on-screen buttons
export const TEAM_KEYS = [["1", "2", "3", "4", "5", "6"], ["q", "w", "e", "r", "t", "y"], ["a", "s", "d", "f", "g", "h"], ["z", "x", "c", "v", "b", "n"]];
export const keyFor = (teamIdx, choiceIdx) => TEAM_KEYS[teamIdx]?.[choiceIdx] ?? null;
export function whoPressed(key, nChoices) { const k = key.toLowerCase(); for (let t = 0; t < TEAM_KEYS.length; t++) { const c = TEAM_KEYS[t].indexOf(k); if (c >= 0 && c < nChoices) return { team: t, choice: c }; } return null; }
// non-choice questions: the first key of a team's row means "buzz"
export const buzzKey = (key) => { const t = TEAM_KEYS.findIndex((r) => r[0] === key.toLowerCase()); return t >= 0 ? t : -1; };

export function newTeamGame({ questions, teams, steal = true }) {
  return { qs: questions, teams: teams.map((name) => ({ name, score: 0, solved: 0 })), qi: -1, phase: "idle", tried: [], awaiting: null, steal, outcomes: [], current: null, wrong: {} };
}
export const currentQ = (g) => g.qs[g.qi];
export function nextQuestion(g) {
  if (g.phase === "open" || g.phase === "judging") finishQ(g);
  g.qi++; g.tried = []; g.awaiting = null; g.current = { by: -1, points: 0, steal: false };
  if (g.qi >= g.qs.length) { g.phase = "end"; return g; } g.phase = "open"; return g;
}
function finishQ(g) { g.outcomes[g.qi] = g.current.by < 0 ? "0" : g.current.steal ? "p" : "1"; }
function award(g, ti, q, timeFrac) {
  const first = g.tried.length === 1; const full = pointsFor(q, { correct: true, partial: 1 }, { timeFrac, bonus: first });
  const pts = first ? full : Math.ceil(q.points / 2); g.teams[ti].score += pts; g.teams[ti].solved++; g.current = { by: ti, points: pts, steal: !first };
}
function afterWrong(g) { if (g.steal && g.tried.length < g.teams.length) { g.phase = "open"; return; } g.phase = "reveal"; finishQ(g); }
// a team pressed an answer key on a choice question
export function teamChoose(g, ti, choice, timeFrac = 0) {
  const q = currentQ(g); if (g.phase !== "open" || !q || !isChoice(q) || g.tried.includes(ti) || choice < 0) return { ok: false };
  g.tried.push(ti); const right = checkAnswer(q, choiceIndexToResp(q, choice)).correct;
  if (right) { award(g, ti, q, timeFrac); g.phase = "reveal"; finishQ(g); } else { g.wrong[g.qi] ??= choice; afterWrong(g); }
  return { ok: true, correct: right };
}
// a team buzzed on a question the host will judge aloud
export function teamBuzz(g, ti) { const q = currentQ(g); if (g.phase !== "open" || !q || isChoice(q) || g.tried.includes(ti) || ti < 0 || ti >= g.teams.length) return { ok: false }; g.awaiting = ti; g.phase = "judging"; return { ok: true }; }
export function hostJudge(g, correct, timeFrac = 0) {
  if (g.phase !== "judging") return { ok: false }; const ti = g.awaiting; g.awaiting = null; g.tried.push(ti);
  if (correct) { award(g, ti, currentQ(g), timeFrac); g.phase = "reveal"; finishQ(g); } else afterWrong(g); return { ok: true };
}
export function timeUp(g) { if (g.phase === "open" || g.phase === "judging") { g.awaiting = null; g.phase = "reveal"; finishQ(g); } return g; }
export function skipQuestion(g) { return timeUp(g); }
export const teamsLeft = (g) => g.teams.map((_, i) => i).filter((i) => !g.tried.includes(i));
// ranking with shared places for ties, best first
export function ranking(items, scoreOf = (x) => x.score) {
  const sorted = items.map((x, i) => ({ ...x, _i: i })).sort((a, b) => scoreOf(b) - scoreOf(a) || a._i - b._i); let rank = 0, prev = null;
  return sorted.map((x, i) => { if (scoreOf(x) !== prev) { rank = i + 1; prev = scoreOf(x); } return { ...x, rank }; });
}
export const outcomeString = (g) => g.qs.map((_, i) => g.outcomes[i] ?? "-").join("");
export const totalPoints = (g) => g.teams.reduce((s, t) => s + t.score, 0);

// ---- pass the device: question i goes to player i mod n; each is asked in turn ----
export const turnPlayer = (qi, nPlayers) => qi % nPlayers;
export function newPassGame({ questions, players }) { return { qs: questions, players: players.map((name) => ({ name, score: 0, right: 0, asked: 0 })), qi: 0, outcomes: [], wrong: {} }; }
export function passAnswer(g, resp, timeFrac = 0) {
  const q = g.qs[g.qi]; const p = g.players[turnPlayer(g.qi, g.players.length)]; const res = checkAnswer(q, resp); const pts = pointsFor(q, res, { timeFrac: clamp(timeFrac, 0, 1), bonus: true });
  p.score += pts; p.asked++; if (res.correct) p.right++; g.outcomes[g.qi] = res.correct ? "1" : res.partial > 0 ? "p" : "0"; return { res, pts, player: turnPlayer(g.qi, g.players.length) };
}
export const passNext = (g) => { g.qi++; return g.qi < g.qs.length; };
export const choiceOfCorrect = (q) => choiceCorrect(q);
