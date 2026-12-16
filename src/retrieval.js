// The retrieval starter: five questions from past quizzes to open a lesson, picked by spaced-repetition rules. Questions that are overdue
// or in the lowest Leitner boxes come first; topics are interleaved (no two in a row from the same topic when there is a choice), and no
// quiz supplies more than two. Seeded jitter only breaks ties, so the same day and seed give the same five. No DOM.
import { rng } from "./util.js";
import { keyOf } from "./leitner.js";
import { daysBetween } from "./util.js";

const topicOf = (quiz, q) => q.topic || quiz.topic || quiz.subject || quiz.title;
/** how urgently a question wants revisiting: days overdue plus a boost for low boxes. Not-yet-due questions score below zero. */
export const priority = (card, today) => { const late = daysBetween(card.due, today); return (late >= 0 ? late : late * 0.5) + (6 - card.box) * 0.7; };
export function retrievalStarter(data, today, { n = 5, seed = 1, quizIds = null, maxPerQuiz = 2 } = {}) {
  const r = rng(seed * 977 + 13); const cands = [];
  for (const quiz of data.quizzes) {
    if (quizIds && !quizIds.includes(quiz.id)) continue; const hasResults = data.results.some((x) => x.quizId === quiz.id);
    for (const q of quiz.questions) {
      if (q.type === "hotspot" && !q.img) continue; const c = data.cards[keyOf(quiz.id, q.id)]; const base = { quizId: quiz.id, quizTitle: quiz.title, qid: q.id, topic: topicOf(quiz, q), jitter: r() * 0.3 };
      if (c) { if (c.last === today) continue; const p = priority(c, today); cands.push({ ...base, tier: c.due <= today ? 0 : 1, p, box: c.box, reason: c.due <= today ? (daysBetween(c.due, today) > 0 ? `Due ${daysBetween(c.due, today)} day${daysBetween(c.due, today) === 1 ? "" : "s"} ago, box ${c.box} of 5` : `Due today, box ${c.box} of 5`) : `Not due yet, box ${c.box} of 5` }); }
      else if (hasResults) cands.push({ ...base, tier: 2, p: 0, box: 0, reason: "From a quiz you have played, not yet revised" });
    }
  }
  cands.sort((a, b) => a.tier - b.tier || b.p + b.jitter - (a.p + a.jitter));
  const chosen = []; const perQuiz = new Map(); const pool = [...cands];
  while (chosen.length < n && pool.length) {
    const last = chosen.at(-1); const capped = (c) => (perQuiz.get(c.quizId) ?? 0) >= maxPerQuiz; const tierNow = pool[0].tier;
    // best candidate: from the most urgent tier first, a different topic than the last pick, within the per-quiz limit
    let i = pool.findIndex((c) => c.tier === tierNow && !capped(c) && c.topic !== last?.topic);
    if (i < 0) i = pool.findIndex((c) => !capped(c) && c.topic !== last?.topic && c.tier <= tierNow + 1);
    if (i < 0) i = pool.findIndex((c) => !capped(c)); if (i < 0) i = 0;
    const [c] = pool.splice(i, 1); chosen.push(c); perQuiz.set(c.quizId, (perQuiz.get(c.quizId) ?? 0) + 1);
  }
  const items = chosen.map(({ jitter, p, tier, ...rest }) => { void jitter; void p; void tier; return rest; });
  return { items, shortfall: Math.max(0, n - items.length), pool: cands.length };
}
