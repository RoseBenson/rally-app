// The question bank: every question across all quizzes, searchable by words, topic, difficulty, skill and kind; seeded random draws;
// building a quiz from picks; A and B paper variants with matching answer keys; merging quizzes without duplicates. No DOM.
import { rng, shuffle, norm, makeId } from "./util.js";
import { LIMITS, expectedText, LETTERS, DIFFS, cleanQuiz } from "./quiz.js";

const textOf = (q) => (q.type === "cloze" ? q.text : q.prompt);
export const questionText = textOf;
/** one flat list of every question, remembering where it lives. Topic falls back to the quiz's topic. */
export function bankItems(data) {
  const out = []; for (const quiz of data.quizzes) for (const q of quiz.questions) out.push({ key: `${quiz.id}.${q.id}`, quizId: quiz.id, quizTitle: quiz.title, folder: quiz.folder ?? "", q, topic: q.topic || quiz.topic || "", diff: q.diff || 0, skill: q.skill || "", subject: quiz.subject || "", text: textOf(q) });
  return out;
}
/** filter by every word typed (in the question, its answer and its tags), and by topic, difficulty (0 for any), skill, kind and quiz */
export function searchBank(items, { text = "", topic = "", diff = 0, skill = "", type = "", quizId = "" } = {}) {
  const words = norm(text).split(" ").filter(Boolean);
  return items.filter((it) => (!topic || it.topic === topic) && (!diff || it.diff === diff) && (!skill || it.skill === skill) && (!type || it.q.type === type) && (!quizId || it.quizId === quizId)
    && words.every((w) => norm(`${it.text} ${expectedText(it.q)} ${it.topic} ${it.skill} ${it.quizTitle}`).includes(w)));
}
export const facets = (items) => ({ topics: [...new Set(items.map((i) => i.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b)), skills: [...new Set(items.map((i) => i.skill).filter(Boolean))].sort(), types: [...new Set(items.map((i) => i.q.type))] });
/** the same question written twice (same words once punctuation and case are ignored) counts as one */
export function dedupe(items) { const seen = new Set(); return items.filter((it) => { const k = norm(textOf(it.q)) + "|" + norm(expectedText(it.q)); if (seen.has(k)) return false; seen.add(k); return true; }); }
/** n questions drawn at random from the matches. `balance` deals one topic at a time so no topic crowds the rest. Same seed, same draw. */
export function drawFromBank(items, { n = 10, seed = 1, balance = false, ...filters } = {}) {
  const pool = dedupe(searchBank(items, filters)); const r = rng(seed); const mixed = shuffle(pool, r); if (!balance) return mixed.slice(0, n);
  const by = new Map(); for (const it of mixed) { const k = it.topic || "~"; if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
  const lanes = shuffle([...by.values()], r); const out = []; while (out.length < n && lanes.some((l) => l.length)) for (const l of lanes) if (l.length && out.length < n) out.push(l.shift());
  return out;
}
/** a new quiz from picks: copies with fresh ids, so editing it never changes the originals */
export function quizFromPicks(picks, { title = "Quiz from the bank", subject = "", topic = "" } = {}) {
  const used = new Set(); const qs = picks.slice(0, LIMITS.questions).map((it) => ({ ...structuredClone(it.q), id: makeId() + used.size, img: it.q.img })); qs.forEach((q) => used.add(q.id));
  return cleanQuiz({ id: makeId(), title, subject, topic, questions: qs });
}
/** merge quizzes into one: questions kept in order, repeats dropped, ids renewed, capped at the quiz limit */
export function mergeQuizzes(quizzes, { title } = {}) {
  const items = quizzes.flatMap((qz) => qz.questions.map((q) => ({ q, topic: qz.topic }))); const seen = new Set(); const qs = []; let dropped = 0;
  for (const { q } of items) { const k = norm(textOf(q)) + "|" + norm(expectedText(q)); if (seen.has(k) || qs.length >= LIMITS.questions) { dropped++; continue; } seen.add(k); qs.push({ ...structuredClone(q), id: makeId() + qs.length }); }
  const subjects = [...new Set(quizzes.map((z) => z.subject).filter(Boolean))]; const topics = [...new Set(quizzes.map((z) => z.topic).filter(Boolean))];
  return { quiz: cleanQuiz({ id: makeId(), title: title || quizzes.map((z) => z.title).join(" + ").slice(0, 80), subject: subjects.length === 1 ? subjects[0] : "", topic: topics.length === 1 ? topics[0] : "", questions: qs }), dropped };
}

// ---- A and B paper variants ----
/** a shuffled copy for print: question order and the order of choices change, and the key says where each right answer went */
export function variantOf(quiz, label, seed) {
  const r = rng(seed); const order = shuffle(quiz.questions.map((_, i) => i), r);
  const questions = order.map((i) => {
    const q = structuredClone(quiz.questions[i]);
    if (q.type === "mc") { const idx = shuffle(q.options.map((_, k) => k), r); q.options = idx.map((k) => quiz.questions[i].options[k]); q.correct = idx.indexOf(quiz.questions[i].correct); }
    else if (q.type === "multi") { const idx = shuffle(q.options.map((_, k) => k), r); q.options = idx.map((k) => quiz.questions[i].options[k]); q.correctSet = quiz.questions[i].correctSet.map((c) => idx.indexOf(c)).sort((a, b) => a - b); }
    else if (q.type === "match") q.pairs = shuffle(q.pairs, r);
    return { ...q, was: i };
  });
  return { label, questions, key: questions.map((q, n) => ({ n: n + 1, was: q.was + 1, answer: keyText(q) })) };
}
export function keyText(q) { if (q.type === "mc") return `${LETTERS[q.correct]}. ${q.options[q.correct]}`; if (q.type === "multi") return q.correctSet.map((i) => `${"ABCDEFGH"[i]}. ${q.options[i]}`).join("; "); return expectedText(q); }
/** A and B differ in order (when there are at least two questions) and, if they can, in where the first answer's choices sit */
export function twoVariants(quiz, seed = 1) {
  const a = variantOf(quiz, "A", seed * 2 + 1); let b = variantOf(quiz, "B", seed * 2 + 2);
  for (let t = 0; t < 20 && quiz.questions.length > 1 && a.questions.every((q, i) => q.was === b.questions[i].was); t++) b = variantOf(quiz, "B", seed * 2 + 2 + 100 * (t + 1));
  return [a, b];
}
export const diffLabel = (n) => DIFFS[n] ?? "";
