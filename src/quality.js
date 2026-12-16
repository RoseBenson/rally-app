// The question checker. It looks for things that make a question weaker than it should be and says so in plain words, with a one-click fix
// where a fix is safe. It is rule-based: it cannot tell whether a question is true or well taught, and it gives no score out of 100.
import { norm, editDistance, rng, shuffle, parseNum } from "./util.js";
import { expectedText } from "./quiz.js";

const words = (s) => String(s ?? "").match(/[\p{L}\p{N}'’-]+/gu) ?? [];
/** syllables in a word by counting vowel groups, with the usual silent-e adjustment. Rough, and good enough for a reading level. */
export function syllables(word) {
  const w = String(word).toLowerCase().replace(/[^a-z]/g, ""); if (!w) return 0; if (w.length <= 3) return 1;
  let n = (w.replace(/e$/, w.endsWith("le") ? "e" : "").match(/[aeiouy]+/g) ?? []).length; return Math.max(1, n);
}
/** Flesch-Kincaid grade level of a text (about the school year a reader needs, US numbering: grade = age - 5) */
export function gradeLevel(text) {
  const w = words(text); if (w.length < 3) return 0; const sentences = Math.max(1, (String(text).match(/[.!?]+(\s|$)/g) ?? []).length); const syl = w.reduce((s, x) => s + syllables(x), 0);
  return Math.max(0, Math.round((0.39 * (w.length / sentences) + 11.8 * (syl / w.length) - 15.59) * 10) / 10);
}
export const targetGrade = (age) => Math.max(1, (age || 12) - 5);

const ABOVE = /\b(all|none|both|neither)\s+of\s+(the\s+)?(above|these|them|options|answers)\b|\bboth\s+[a-f]\s+(and|&)\s+[a-f]\b|\ball\s+the\s+above\b|\bnone\s+the\s+above\b/i;
const NEG = /\b(not|except|never|least|incorrect|false|isn't|aren't|doesn't|don't|cannot|can't)\b/i;
const ABSOLUTE = /\b(always|never|all|none|only|every|nobody|everyone|completely|entirely)\b/i;
const FILLER = /^(none|nothing|n\/a|no idea|i don'?t know|all|\?+|-+|other|something else)$/i;
const COMMON = new Set(["the", "a", "an", "is", "are", "was", "were", "of", "and", "to", "in", "it", "that", "this", "for", "on", "with", "as", "by", "at", "be", "or"]);
const kindOf = (s) => { const t = String(s).trim(); if (!Number.isNaN(parseNum(t))) return "number"; if (/^(1[0-9]{3}|20[0-9]{2}|\d{1,4}\s?(bc|ad|bce|ce))$/i.test(t)) return "year"; return /\s/.test(t) ? "phrase" : /^\p{Lu}/u.test(t) ? "name" : "word"; };
const near = (a, b) => { const x = norm(a), y = norm(b); if (!x || !y || x === y) return x === y && !!x; const m = Math.max(x.length, y.length); return m >= 5 && editDistance(x, y) <= Math.max(1, Math.floor(m * 0.12)); };
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

// ---- fixes: each takes a question and returns a changed copy. The view keeps the old quiz so any fix can be undone. ----
export function removeOption(q, i) {
  const c = structuredClone(q); const gone = c.options[i]; c.options.splice(i, 1);
  if (c.type === "mc") { if (c.correct > i) c.correct--; else if (c.correct === i) c.correct = 0; } else c.correctSet = c.correctSet.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)); void gone; return c;
}
export function capitaliseNegative(q) { const c = structuredClone(q); c.prompt = c.prompt.replace(new RegExp(NEG.source, "gi"), (m) => (/^(not|never|except|least)$/i.test(m) ? m.toUpperCase() : m)); return c; }
export function addOption(q, text) { const c = structuredClone(q); if (c.options.length < (c.type === "multi" ? 8 : 6)) c.options.push(text); return c; }
export function shorterStem(q) { const c = structuredClone(q); c.prompt = c.prompt.replace(/\s*\([^)]{0,200}\)\s*/g, " ").replace(/\s+/g, " ").trim(); return c; }

/** issues for one question: { code, severity ("fix" or "consider"), message, fix? { label, apply } } */
export function checkQuestion(q, { age = 12, bank = [] } = {}) {
  const out = []; const add = (code, severity, message, fix) => out.push({ code, severity, message, ...(fix ? { fix } : {}) }); const stem = q.type === "cloze" ? q.text.replace(/\{\{[^}]*\}\}/g, "___") : q.prompt;
  const w = words(stem).length;
  if (q.type === "mc" || q.type === "multi") {
    const right = q.type === "mc" ? [q.correct] : q.correctSet; const wrongIdx = q.options.map((_, i) => i).filter((i) => !right.includes(i));
    for (let i = 0; i < q.options.length; i++) if (ABOVE.test(q.options[i])) add("all-above", "fix", `"${q.options[i]}" depends on the other choices, which rewards guessing and makes the question hard to reuse.`, right.includes(i) ? null : { label: `Remove "${q.options[i].slice(0, 40)}"`, apply: (x) => removeOption(x, x.options.findIndex((o) => o === q.options[i])) });
    for (let i = 0; i < q.options.length; i++) for (let j = i + 1; j < q.options.length; j++) if (near(q.options[i], q.options[j])) { const drop = right.includes(j) && !right.includes(i) ? i : j; if (right.includes(i) && right.includes(j)) continue; add("near-duplicate", "fix", `"${q.options[i]}" and "${q.options[j]}" are almost the same, so a pupil may be marked down for a slip of spelling.`, right.includes(drop) ? null : { label: `Remove "${q.options[drop].slice(0, 40)}"`, apply: (x) => removeOption(x, x.options.findIndex((o) => o === q.options[drop])) }); }
    if (q.type === "mc" && wrongIdx.length) { const L = wrongIdx.map((i) => q.options[i].length); const c = q.options[q.correct].length; if (c >= 20 && c > mean(L) * 1.7 && c - mean(L) >= 15) add("length-giveaway", "consider", "The right answer is much longer than the others, which is a common clue. Shorten it or lengthen the wrong ones."); }
    if (q.type === "mc") { const median = [...q.options.map((o) => o.length)].sort((a, b) => a - b)[Math.floor(q.options.length / 2)]; const rk = kindOf(q.options[q.correct]); for (const i of wrongIdx) { const o = q.options[i]; const k = kindOf(o); if (FILLER.test(o.trim())) add("implausible", "consider", `"${o}" is not a believable wrong answer. A good distractor is a mistake a pupil might really make.`, { label: `Remove "${o.slice(0, 40)}"`, apply: (x) => removeOption(x, x.options.findIndex((z) => z === o)) }); else if ((rk === "number" || rk === "year") && k !== rk) add("implausible", "consider", `The right answer is a ${rk} but "${o}" is not, so it can be ruled out at a glance.`); else if (median >= 6 && (o.length < median * 0.3 || o.length > median * 3.2)) add("implausible", "consider", `"${o.slice(0, 40)}" looks very different in length from the other choices.`); } }
    if (q.options.length === 2 && q.type === "mc") add("two-choices", "consider", "With only two choices, a guess is right half the time. Three or four make a result mean more.");
    if (q.type === "mc") { const t = norm(q.options[q.correct]); if (t.length >= 4 && ` ${norm(stem)} `.includes(` ${t} `)) add("answer-in-question", "consider", "The question already contains the right answer, so it can be found without knowing it."); }
  }
  if (q.type === "short") { const t = norm(q.answers[0] ?? ""); if (t.length >= 4 && ` ${norm(stem)} `.includes(` ${t} `)) add("answer-in-question", "consider", "The question already contains the answer."); }
  if (q.type === "tf" && ABSOLUTE.test(stem)) add("absolute", "consider", `Words like "${ABSOLUTE.exec(stem)[0]}" in a true or false statement often give the answer away (they are usually false).`);
  if (q.type === "cloze") for (const m of q.text.matchAll(/\{\{([^{}]+)\}\}/g)) { const a = m[1].split("|")[0].trim().toLowerCase(); if (COMMON.has(a)) add("common-gap", "consider", `The gap hides "${a}", a very common word. Hide a key term instead, so the gap tests the idea.`); }
  if (q.type !== "cloze" && NEG.test(stem) && !/\b(NOT|NEVER|EXCEPT|LEAST)\b/.test(stem) && (q.type === "mc" || q.type === "multi" || q.type === "tf") && /\b(not|except|never|least|incorrect)\b/i.test(stem)) add("negative", "fix", "A negative question (\"which is not...\") is easy to misread. Rewrite it positively, or make the word stand out.", { label: "Make NOT stand out in capitals", apply: capitaliseNegative });
  const longLimit = (age || 12) <= 9 ? 25 : 35; if (w > longLimit || stem.length > 240) add("long-stem", "consider", `The question runs to ${w} words. Shorter stems are easier to read under pressure${(age || 12) <= 9 ? ", especially for younger pupils" : ""}.`, /\([^)]{0,200}\)/.test(stem) && q.type !== "cloze" ? { label: "Cut the bracketed asides", apply: shorterStem } : null);
  if (w >= 8) { const g = gradeLevel(stem); if (g > targetGrade(age) + 3) add("reading-level", "consider", `The wording reads at about grade ${g}, above the ${targetGrade(age)} that suits ${age || 12}-year-olds. Check the longer words are the ones you want to test.`); }
  if (bank.length && q.type === "mc") { /* distractor help is offered by suggestDistractors */ }
  return out.map((o) => (o.fix === null ? { ...o, fix: undefined } : o));
}
/** every question in a quiz, plus quiz-level notes (repeated questions, the right answer always in the same place) */
export function checkQuiz(quiz, { age = quiz.age || 12 } = {}) {
  const items = quiz.questions.map((q, i) => ({ index: i, qid: q.id, issues: checkQuestion(q, { age }) })); const quizLevel = [];
  const seen = new Map(); quiz.questions.forEach((q, i) => { const k = norm(q.type === "cloze" ? q.text : q.prompt); const digits = (t) => (t.match(/\d+/g) ?? []).join(","); const near2 = [...seen.keys()].find((x) => x === k || (k.length > 12 && digits(x) === digits(k) && editDistance(x, k) <= Math.max(2, Math.floor(k.length * 0.1)))); if (near2 != null) quizLevel.push({ code: "repeat", severity: "fix", index: i, message: `Question ${i + 1} repeats question ${seen.get(near2) + 1}.`, fix: { label: `Remove question ${i + 1}`, remove: q.id } }); else seen.set(k, i); });
  const mcs = quiz.questions.filter((q) => q.type === "mc"); if (mcs.length >= 5) { const counts = [0, 0, 0, 0, 0, 0]; mcs.forEach((q) => counts[q.correct]++); const top = Math.max(...counts); if (top / mcs.length >= 0.6) quizLevel.push({ code: "position", severity: "fix", message: `The right answer is choice ${"ABCDEF"[counts.indexOf(top)]} in ${top} of ${mcs.length} multiple-choice questions. Printed papers would show the pattern.`, fix: { label: "Shuffle the order of choices", shuffle: true } }); }
  const count = items.reduce((s, x) => s + x.issues.length, 0) + quizLevel.length; return { items, quizLevel, count };
}
/** apply a quiz-level fix and return the new question list */
export function applyQuizFix(quiz, fix, seed = 1) {
  if (fix.remove) return quiz.questions.filter((q) => q.id !== fix.remove);
  if (fix.shuffle) { const r = rng(seed); return quiz.questions.map((q) => { if (q.type !== "mc") return q; const idx = shuffle(q.options.map((_, i) => i), r); return { ...q, options: idx.map((i) => q.options[i]), correct: idx.indexOf(q.correct) }; }); }
  return quiz.questions;
}

// ---- distractor suggestions ----
/** numbers a pupil might wrongly give: off by one, a power of ten out, double, half, digits swapped */
export function numberSlips(answer) {
  const n = parseNum(answer); if (Number.isNaN(n)) return []; const s = new Set(); const put = (x) => { if (Number.isFinite(x) && x !== n && x >= 0 === n >= 0) s.add(String(Math.round(x * 100) / 100)); };
  put(n + 1); put(n - 1); put(n * 10); put(n / 10); put(n * 2); put(n / 2); const t = String(Math.abs(Math.trunc(n))); if (t.length >= 2) { const sw = t.slice(1) + t[0]; if (sw !== t) put(Number(sw) * Math.sign(n || 1)); }
  return [...s].filter((x) => x !== String(answer).trim() && Number(x) !== n);
}
/** wrong answers worth trying, from the answers already in your other questions of the same kind, or number slips. Never the right answer or a repeat. */
export function suggestDistractors(q, bank, { n = 3, seed = 1 } = {}) {
  const right = q.type === "mc" ? q.options[q.correct] : expectedText(q); const have = new Set([norm(right), ...(q.options ?? []).map(norm)]); const kind = kindOf(right);
  const mine = (q.options ?? []).length; void mine; const out = [];
  if (kind === "number" || kind === "year") for (const x of numberSlips(right)) if (!have.has(norm(x))) out.push(x);
  const pool = []; for (const it of bank) { if (it.q.id === q.id) continue; const cands = it.q.type === "mc" ? [it.q.options[it.q.correct]] : it.q.type === "short" ? [it.q.answers[0]] : []; for (const c of cands) if (c && kindOf(c) === kind && c.length <= Math.max(12, right.length * 2.2) && c.length >= right.length * 0.4 && !have.has(norm(c)) && !near(c, right)) pool.push({ text: c, same: it.topic && it.topic === (q.topic || it.topic) ? 1 : 0 }); }
  const r = rng(seed); const sorted = shuffle(pool, r).sort((a, b) => b.same - a.same); for (const p of sorted) if (!out.some((x) => norm(x) === norm(p.text))) out.push(p.text);
  return out.slice(0, n);
}
