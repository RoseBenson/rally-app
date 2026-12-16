// Deeper insights, with no DOM: item analysis (how hard each question was, whether it separated stronger from weaker pupils, which wrong
// answers were chosen), clusters of common wrong answers, groups of pupils who missed the same things, and mastery over time.
// Everything is arithmetic on the results saved on this device. It suggests; the teacher decides. Pupils are initials only.
import { norm, editDistance, parseNum } from "./util.js";
import { latestPerPupil, outcomeValue } from "./results.js";

const MIN_FOR_D = 6;
const pupilKey = (r) => r.pupilId || "w:" + r.who;
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const round = (x, d = 2) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

/** Per question: facility (the share of marks earned), discrimination (upper 27% minus lower 27% by total score; needs 6 or more pupils)
 *  and distractor counts for choice questions. Uses each pupil's latest result so nobody counts twice. */
export function itemAnalysis(quiz, results, { minN = MIN_FOR_D } = {}) {
  const latest = latestPerPupil(results.filter((r) => r.quizId === quiz.id)).filter((r) => r.max > 0); const n = latest.length;
  const total = (r) => { let s = 0; for (const c of r.outcomes) if (c !== "-") s += outcomeValue(c); return s; };
  const ranked = [...latest].sort((a, b) => total(b) - total(a) || String(a.who).localeCompare(String(b.who))); const k = Math.max(1, Math.round(n * 0.27)); const upper = ranked.slice(0, k), lower = ranked.slice(-k);
  const items = quiz.questions.map((q, i) => {
    const vals = latest.map((r) => r.outcomes[i]).filter((c) => c != null && c !== "-").map(outcomeValue); const fac = mean(vals);
    const gv = (g) => mean(g.map((r) => r.outcomes[i]).filter((c) => c != null && c !== "-").map(outcomeValue));
    const canD = n >= minN && k * 2 <= n; const D = canD && gv(upper) != null && gv(lower) != null ? gv(upper) - gv(lower) : null;
    const flags = []; if (fac != null && vals.length >= 3) { if (fac < 0.3) flags.push("Very hard: fewer than a third got it. Check it is taught and worded fairly."); else if (fac > 0.9) flags.push("Very easy: nearly everyone got it. Good for confidence, but it will not tell you much."); }
    if (D != null) { if (D < 0) flags.push("Weaker pupils did better than stronger ones. Check the answer key and the wording."); else if (D < 0.1 && fac != null && fac > 0.15 && fac < 0.9) flags.push("Does not separate stronger from weaker pupils."); }
    return { index: i, id: q.id, type: q.type, n: vals.length, facility: round(fac), discrimination: round(D), distractors: distractors(q, latest, i), flags };
  });
  return { n, groupSize: k, enoughForDiscrimination: n >= minN, items };
}
/** which choices pupils picked, for multiple choice and true/false: counts come from the wrong answers saved with each result */
export function distractors(q, rs, i) {
  if (q.type !== "mc" && q.type !== "tf") return null; const labels = q.type === "tf" ? ["True", "False"] : q.options; const right = q.type === "tf" ? (q.answer ? 0 : 1) : q.correct;
  const counts = labels.map(() => 0); let answered = 0, unmatched = 0;
  for (const r of rs) { const c = r.outcomes[i]; if (c == null || c === "-") continue; answered++; if (c === "1") counts[right]++; else if (r.wrong?.[i] != null) { const at = labels.findIndex((l) => norm(l) === norm(r.wrong[i])); if (at >= 0) counts[at]++; else unmatched++; } else unmatched++; }
  const notes = []; const wrongTotal = counts.reduce((s, c, k) => s + (k === right ? 0 : c), 0);
  labels.forEach((l, k) => { if (k === right) return; if (answered >= 6 && counts[k] === 0 && labels.length > 2) notes.push(`"${l}" was never chosen, so it is not doing any work as a wrong answer.`); else if (answered >= 6 && counts[k] > counts[right] && counts[k] >= 3) notes.push(`More pupils chose "${l}" than the right answer. It may point to a common misconception.`); });
  return { options: labels.map((label, k) => ({ label, count: counts[k], correct: k === right, pct: answered ? Math.round((counts[k] / answered) * 100) : 0 })), answered, unmatched, wrongTotal, notes };
}

// ---- misconception clusters ----
const sameSlip = (a, b, exact) => { if (a === b) return true; if (exact || a[0] === "#" || b[0] === "#") return false; return Math.min(a.length, b.length) >= 5 && editDistance(a, b) <= (Math.max(a.length, b.length) >= 8 ? 2 : 1); };
/** group the same (or nearly the same) wrong answer given by several pupils, per question. A cluster needs two pupils. */
export function misconceptions(quiz, results, { minCount = 2 } = {}) {
  const latest = latestPerPupil(results.filter((r) => r.quizId === quiz.id)); const out = [];
  quiz.questions.forEach((q, i) => {
    const groups = []; for (const r of latest) { if (r.outcomes[i] !== "0" || !r.wrong?.[i]) continue; const nn = parseNum(r.wrong[i]); const t = Number.isNaN(nn) ? norm(r.wrong[i]) : "#" + nn; if (!t) continue; const g = groups.find((x) => sameSlip(x.key, t, q.type === "mc" || q.type === "tf")); if (g) { g.count++; g.who.push(r.who); } else groups.push({ key: t, text: r.wrong[i], count: 1, who: [r.who] }); }
    for (const g of groups) if (g.count >= minCount) out.push({ index: i, prompt: q.type === "cloze" ? q.text : q.prompt, type: q.type, text: g.text, count: g.count, who: g.who, move: teachingMove(q, g.text) });
  });
  return out.sort((a, b) => b.count - a.count || a.index - b.index);
}
/** a first thing to try, from a template: it names the pattern, it does not diagnose the pupil */
export function teachingMove(q, wrong) {
  const num = !Number.isNaN(parseNum(wrong)); const yr = /^\d{3,4}$/.test(String(wrong).trim());
  if (q.type === "short" && q.numeric || (num && q.type !== "mc")) return `Several pupils gave ${wrong}. Look at their working: was it the wrong operation, a unit slip or a place-value slip?`;
  if (yr) return `Several pupils chose ${wrong}. A timeline or a "before and after" sort can help fix dates in order.`;
  if (q.type === "mc" || q.type === "tf") return `"${wrong}" looks right to several pupils. Ask them why it seems right, then show what separates it from the answer.`;
  return `Several pupils wrote "${wrong}". Compare it with the answer side by side and ask what is the same and what is different.`;
}

// ---- intervention groups ----
/** Group pupils who missed the same hard questions. Works from the weakest questions: the pair of weak questions missed by the most pupils
 *  forms the first group, then the next, and anyone left who missed a weak question is listed to check in with. Each pupil appears once. */
export function interventionGroups(quiz, results, { weakBelow = 0.7, minN = 3, maxWeak = 6 } = {}) {
  const latest = latestPerPupil(results.filter((r) => r.quizId === quiz.id)).filter((r) => r.max > 0); if (latest.length < 3) return { groups: [], enough: false };
  const pct = quiz.questions.map((_, i) => { const v = latest.map((r) => r.outcomes[i]).filter((c) => c != null && c !== "-").map(outcomeValue); return { i, n: v.length, f: mean(v) }; });
  const weak = pct.filter((p) => p.n >= minN && p.f < weakBelow).sort((a, b) => a.f - b.f || a.i - b.i).slice(0, maxWeak).map((p) => p.i);
  const missed = new Map(latest.map((r) => [r.who + "|" + pupilKey(r), weak.filter((i) => r.outcomes[i] === "0")])); let free = new Set([...missed].filter(([, m]) => m.length).map(([k]) => k)); const groups = [];
  for (;;) {
    let best = null; for (let a = 0; a < weak.length; a++) for (let b = a + 1; b < weak.length; b++) { const who = [...free].filter((k) => missed.get(k).includes(weak[a]) && missed.get(k).includes(weak[b])); if (who.length >= 2 && (!best || who.length > best.who.length)) best = { qs: [weak[a], weak[b]], who }; }
    if (!best) break; groups.push({ questions: best.qs, pupils: best.who.map((k) => k.split("|")[0]).sort(), kind: "shared" }); best.who.forEach((k) => free.delete(k));
  }
  for (const i of weak) { const who = [...free].filter((k) => missed.get(k).includes(i)); if (who.length >= 2) { groups.push({ questions: [i], pupils: who.map((k) => k.split("|")[0]).sort(), kind: "shared" }); who.forEach((k) => free.delete(k)); } }
  if (free.size) groups.push({ questions: [], pupils: [...free].map((k) => k.split("|")[0]).sort(), kind: "individual" });
  return { groups: groups.map((g) => ({ ...g, note: g.kind === "individual" ? "Each missed a different question, so a quick one-to-one check is likely to help more than a group." : `Missed ${g.questions.map((i) => "question " + (i + 1)).join(" and ")}. A short re-teach of the idea behind ${g.questions.length > 1 ? "them" : "it"} could suit this group.` })), enough: true, weak };
}

// ---- mastery over time ----
/** one pupil's average score by topic on each day, from every result with their initials or id */
export function pupilMastery(quizzes, results, who) {
  const topicOf = (q) => q.topic || q.subject || q.title; const byQuiz = new Map(quizzes.map((q) => [q.id, topicOf(q)])); const out = new Map();
  for (const r of results) { if (pupilKey(r) !== who && r.who !== who) continue; const t = byQuiz.get(r.quizId); if (!t || !(r.max > 0)) continue; if (!out.has(t)) out.set(t, new Map()); const days = out.get(t); const d = days.get(r.date) ?? { s: 0, n: 0 }; d.s += (r.score / r.max) * 100; d.n++; days.set(r.date, d); }
  return [...out].map(([topic, days]) => { const series = [...days].sort((a, b) => a[0].localeCompare(b[0])).map(([date, d]) => ({ date, pct: Math.round(d.s / d.n) })); return { topic, series, change: series.length > 1 ? series.at(-1).pct - series[0].pct : 0, latest: series.at(-1).pct }; }).sort((a, b) => a.topic.localeCompare(b.topic));
}
export const pupilsIn = (results) => { const m = new Map(); for (const r of results) if (r.who) m.set(pupilKey(r), r.who); return [...m].map(([key, who]) => ({ key, who })).sort((a, b) => a.who.localeCompare(b.who)); };
