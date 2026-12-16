// Spaced revision with Leitner boxes, kept gentle: a wrong answer moves a card back one box, not to the start, and a streak
// can survive a missed day. Cards are keyed "quizId.questionId" and live in data.cards. No DOM.
import { addDays, daysBetween } from "./util.js";
import { topicOf } from "./quiz.js";

export const INTERVALS = [0, 1, 2, 4, 8, 16]; // days until due, by box 1..5 (index 0 unused)
export const MASTERED = 4;                     // box 4 and up counts as mastered
export const keyOf = (quizId, qid) => `${quizId}.${qid}`;

export function review(card, correct, today) {
  const c = card ?? { box: 1, due: today, last: "", seen: 0, right: 0 };
  const box = correct ? Math.min(5, c.box + 1) : Math.max(1, c.box - 1);
  return { box, due: addDays(today, correct ? INTERVALS[box] : 1), last: today, seen: c.seen + 1, right: c.right + (correct ? 1 : 0) };
}
// today's queue: overdue and due cards first (lowest box, then oldest due), then a few new ones
export function dueQueue(data, today, { newLimit = 8, max = 20, quizIds = null } = {}) {
  const due = [], fresh = [];
  for (const quiz of data.quizzes) {
    if (quizIds && !quizIds.includes(quiz.id)) continue;
    for (const q of quiz.questions) { const key = keyOf(quiz.id, q.id), c = data.cards[key]; if (!c) fresh.push({ quizId: quiz.id, qid: q.id, key, box: 0, isNew: true }); else if (c.due <= today) due.push({ quizId: quiz.id, qid: q.id, key, box: c.box, due: c.due, isNew: false }); }
  }
  due.sort((a, b) => a.box - b.box || a.due.localeCompare(b.due));
  return { queue: [...due, ...fresh.slice(0, newLimit)].slice(0, max), dueCount: due.length, newCount: fresh.length };
}
// per topic: how many questions are mastered, being learned, or not yet met
export function mastery(data) {
  const by = new Map();
  for (const quiz of data.quizzes) { const t = topicOf(quiz); const m = by.get(t) ?? { topic: t, total: 0, mastered: 0, learning: 0, unseen: 0 }; for (const q of quiz.questions) { const c = data.cards[keyOf(quiz.id, q.id)]; m.total++; if (!c) m.unseen++; else if (c.box >= MASTERED) m.mastered++; else m.learning++; } by.set(t, m); }
  return [...by.values()].filter((m) => m.total).sort((a, b) => b.mastered / b.total - a.mastered / a.total || a.topic.localeCompare(b.topic));
}
export function masteredCount(data) { let m = 0, t = 0; for (const quiz of data.quizzes) for (const q of quiz.questions) { t++; if ((data.cards[keyOf(quiz.id, q.id)]?.box ?? 0) >= MASTERED) m++; } return { m, t }; }
// consecutive days played, counting back from today (or yesterday if today is not played yet). You start with one free
// missed day, and earn another each time you reach a run of seven, so one lapse never wipes out a good run.
export function streak(days, today) {
  const set = new Set(days); let d = set.has(today) ? today : addDays(today, -1); let count = 0, freezes = 1;
  for (let i = 0; i < 400; i++) { if (set.has(d)) { count++; if (count % 7 === 0) freezes = Math.min(2, freezes + 1); } else if (freezes > 0 && set.has(addDays(d, -1))) freezes--; else break; d = addDays(d, -1); }
  return count;
}
export const daysSince = (iso, today) => (iso ? daysBetween(iso, today) : null);
