// Learn mode, flashcards and seeded tests, with no DOM. Learn is staged: RECOGNISE the answer from choices, then TYPE it, then it is
// MASTERED and comes back after a gap. A wrong answer only steps back one stage. Questions are rewritten for each stage by rules.
import { addDays, rng, shuffle, norm, parseNum } from "./util.js";
import { cleanQuestion, expectedText, clozeGaps, topicOf } from "./quiz.js";
import { keyOf } from "./leitner.js";

export const STAGES = ["Recognise", "Type it", "Mastered"];
export const newLearn = (today) => ({ stage: 0, streak: 0, due: today, seen: 0 });
/** one answer in learn mode. Two right in a row moves a stage up; mastered questions return after a week, then two. */
export function learnReview(state, correct, today) {
  const s = state ?? newLearn(today); const seen = s.seen + 1;
  if (!correct) return { stage: s.stage >= 2 ? 1 : s.stage, streak: 0, due: today, seen };
  const streak = s.streak + 1;
  if (s.stage === 0 && streak >= 2) return { stage: 1, streak: 0, due: addDays(today, 1), seen };
  if (s.stage === 1 && streak >= 2) return { stage: 2, streak: 0, due: addDays(today, 7), seen };
  if (s.stage === 2) return { stage: 2, streak: Math.min(9, streak), due: addDays(today, streak >= 2 ? 14 : 7), seen };
  return { stage: s.stage, streak, due: today, seen };
}
/** what to ask now: due questions (lowest stage first), then a few new ones */
export function learnQueue(data, today, { quizIds = null, newLimit = 6, max = 12 } = {}) {
  const due = [], fresh = [];
  for (const quiz of data.quizzes) { if (quizIds && !quizIds.includes(quiz.id)) continue; for (const q of quiz.questions) { if (q.type === "hotspot" && !q.img) continue; const k = keyOf(quiz.id, q.id); const s = data.learn?.[k]; if (!s) fresh.push({ quizId: quiz.id, qid: q.id, key: k, stage: 0, isNew: true }); else if (s.due <= today) due.push({ quizId: quiz.id, qid: q.id, key: k, stage: s.stage, isNew: false, due: s.due }); } }
  due.sort((a, b) => a.stage - b.stage || a.due.localeCompare(b.due));
  return { queue: [...due, ...fresh.slice(0, newLimit)].slice(0, max), dueCount: due.length, newCount: fresh.length };
}
export function learnSummary(data, quizIds = null) { let m = 0, l = 0, u = 0; for (const quiz of data.quizzes) { if (quizIds && !quizIds.includes(quiz.id)) continue; for (const q of quiz.questions) { const s = data.learn?.[keyOf(quiz.id, q.id)]; if (!s) u++; else if (s.stage >= 2) m++; else l++; } } return { mastered: m, learning: l, unseen: u }; }

const kindOf = (s) => (!Number.isNaN(parseNum(s)) ? "number" : /\s/.test(String(s).trim()) ? "phrase" : "word");
/** the single short answer of a question, when it has one that a pupil could pick from a list */
export const shortAnswer = (q) => (q.type === "short" ? q.answers[0] : q.type === "unit" ? `${q.answers[0]} ${q.unit}` : q.type === "cloze" && clozeGaps(q.text).length === 1 ? clozeGaps(q.text)[0].answers[0] : null);
/** stage 0 for typed questions: the same question as a four-way choice, using other answers from the same quiz. Null when there are too few. */
export function recognitionOf(q, quiz, seed = 1) {
  const right = shortAnswer(q); if (!right) return null; const k = kindOf(right); const others = [];
  for (const o of quiz.questions) { if (o.id === q.id) continue; const a = o.type === "mc" ? o.options[o.correct] : shortAnswer(o); if (a && norm(a) !== norm(right) && kindOf(a) === k && !others.some((x) => norm(x) === norm(a))) others.push(a); }
  if (others.length < 2) return null; const opts = shuffle([right, ...shuffle(others, rng(seed)).slice(0, 3)], rng(seed + 1));
  const prompt = q.type === "cloze" ? `Which word fills the gap? ${q.text.replace(/\{\{[^}]*\}\}/g, "_____")}` : q.prompt;
  return cleanQuestion({ ...q, id: q.id, type: "mc", prompt, options: opts, correct: opts.indexOf(right), explain: q.explain });
}
/** stage 1: multiple choice becomes a typed answer */
export function typedFrom(q) { if (q.type !== "mc") return q; return cleanQuestion({ id: q.id, type: "short", prompt: q.prompt, answers: [q.options[q.correct]], explain: q.explain, points: q.points, time: 0, img: q.img }); }
/** the question to show for a stage; the second value says what kind of step it is */
export function stageQuestion(q, stage, quiz, seed = 1) {
  if (stage <= 0) { const rec = recognitionOf(q, quiz, seed); return rec ? { q: rec, step: "recognise" } : q.type === "mc" || q.type === "tf" ? { q, step: "recognise" } : { q, step: "recall" }; }
  return { q: typedFrom(q), step: stage === 1 ? "type" : "review" };
}

// ---- flashcards ----
/** cards for a quiz: { front, back }. Matching gives one card per pair, sorting one per item, a timeline one per event. Hotspots need a picture and are skipped. */
export function flashcardsOf(quiz) {
  const out = []; const add = (q, front, back) => out.push({ id: `${q.id}:${out.length}`, qid: q.id, front, back });
  for (const q of quiz.questions) {
    if (q.type === "mc") add(q, q.prompt, q.options[q.correct]); else if (q.type === "tf") add(q, q.prompt, q.answer ? "True" : "False"); else if (q.type === "short" || q.type === "unit") add(q, q.prompt, expectedText(q));
    else if (q.type === "cloze") add(q, q.text.replace(/\{\{[^}]*\}\}/g, "_____"), expectedText(q)); else if (q.type === "multi") add(q, q.prompt, expectedText(q)); else if (q.type === "order") add(q, q.prompt, q.items.map((s, i) => `${i + 1}. ${s}`).join("  "));
    else if (q.type === "match") for (const p of q.pairs) add(q, `${q.prompt ? q.prompt + ": " : ""}${p.a}`, p.b); else if (q.type === "sort") for (const g of q.groups) for (const it of g.items) add(q, `Which group: ${it}?`, g.name);
    else if (q.type === "timeline") for (const e of q.events) add(q, `When: ${e.label}?`, expectedYear(e.year));
  }
  return out.map((c) => ({ ...c, front: c.front.slice(0, 300), back: c.back.slice(0, 300) }));
}
const expectedYear = (y) => (y < 0 ? `${-y} BC` : String(y));
// ---- tests with a seed ----
/** a test: n questions chosen by seed, optionally from one topic. The same quiz, seed and count always give the same test. */
export function makeTest(quiz, { n = 10, seed = 1, topic = "" } = {}) {
  const idx = quiz.questions.map((q, i) => ({ q, i })).filter((x) => (!topic || topicOf(quiz) === topic || x.q.topic === topic) && !(x.q.type === "hotspot" && !x.q.img));
  const picked = shuffle(idx, rng(seed * 4099 + 5)).slice(0, Math.max(1, Math.min(n, idx.length))).sort((a, b) => a.i - b.i);
  return { seed, items: picked.map((x) => ({ q: x.q, idx: x.i })) };
}
export const testLink = (quizId, seed, n) => `#/test/${quizId}/${seed}/${n}`;
