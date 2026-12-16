// Results: the homework "result code" (tamper-evident, NOT secure), the gradebook, and the insights teachers read.
// A code carries a quiz fingerprint, initials, how many questions, the score and each question's outcome. The last four
// characters are a checksum: they catch typing slips and casual edits, but anyone who reads this file can make a valid code.
import { hashStr, isObj, ID_RE, oneLine, str, int, isIso } from "./util.js";

const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const enc = (n, len) => { let s = ""; do { s = B32[n % 32] + s; n = Math.floor(n / 32); } while (n > 0); return s.padStart(len || 1, "0"); };
const dec = (s) => { let n = 0; for (const c of s) { const i = B32.indexOf(c); if (i < 0) return NaN; n = n * 32 + i; } return n; };
const fix32 = (s) => s.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");
export const fingerprint = (quizId) => enc(hashStr("quiz:" + quizId) & 0x1ffffff, 5);
const sum = (body) => enc(hashStr(body + "|rally-v1") & 0xfffff, 4);
export const OUTCOME_CHARS = "01p-"; // wrong, right, partly right, not answered
export const cleanInitials = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "X";

export function encodeResult({ quizId, initials, outcomes, score }) {
  const n = outcomes.length; if (n > 100) throw new RangeError("too many questions");
  let bits = ""; for (const c of outcomes) bits += ["00", "01", "10", "11"][Math.max(0, OUTCOME_CHARS.indexOf(c))];
  while (bits.length % 5) bits += "0"; let o = ""; for (let i = 0; i < bits.length; i += 5) o += B32[parseInt(bits.slice(i, i + 5), 2)];
  const body = ["R1", fingerprint(quizId), cleanInitials(initials), enc(n, 2), enc(Math.max(0, Math.min(99999, Math.round(score))), 1), o || "0"].join("-");
  return body + "-" + sum(body);
}
export function decodeResult(code) {
  const bad = (error) => ({ ok: false, error });
  const t = String(code ?? "").trim().replace(/[\s_]+/g, "-"); if (t.length > 120) return bad("That is too long to be a result code.");
  const p = t.split("-"); if (p.length !== 7 || p[0].toUpperCase() !== "R1") return bad("That does not look like a Rally result code.");
  const fp = fix32(p[1]), ini = p[2].toUpperCase(), nS = fix32(p[3]), scS = fix32(p[4]), oc = fix32(p[5]), ck = fix32(p[6]);
  if (!/^[A-Z0-9]{1,4}$/.test(ini)) return bad("The initials part is not right.");
  const body = ["R1", fp, ini, nS, scS, oc].join("-"); if (sum(body) !== ck) return bad("The check characters do not match. It may have been mistyped or changed.");
  const n = dec(nS), score = dec(scS); if (!(n >= 0 && n <= 100) || !(score >= 0)) return bad("The numbers in that code are not right.");
  if (oc.length !== Math.ceil((2 * n) / 5) && !(n === 0 && oc === "0")) return bad("The answers part is the wrong length.");
  let bits = ""; for (const c of oc) { const i = B32.indexOf(c); if (i < 0) return bad("The answers part is not right."); bits += i.toString(2).padStart(5, "0"); }
  const outcomes = []; for (let i = 0; i < n; i++) outcomes.push(OUTCOME_CHARS[parseInt(bits.slice(i * 2, i * 2 + 2), 2)]);
  if (/1/.test(bits.slice(n * 2))) return bad("The answers part is not right.");
  return { ok: true, fp, initials: ini, n, score, outcomes: outcomes.join("") };
}
// every R1-… code in a pasted blob (one per line, or separated by spaces or commas)
export const findCodes = (text) => [...String(text ?? "").slice(0, 200000).matchAll(/\bR1[-_ ][A-Za-z0-9]{5}[-_ ][A-Za-z0-9]{1,4}[-_ ][A-Za-z0-9]{2}[-_ ][A-Za-z0-9]{1,5}[-_ ][A-Za-z0-9]+[-_ ][A-Za-z0-9]{4}\b/gi)].map((m) => m[0]);
export const codeKey = (r) => `${r.fp}|${r.initials}|${r.n}|${r.score}|${r.outcomes}`; // two codes with the same key are the same result

// ---- result records ----
export const MODES = ["solo", "team", "pass", "cards", "homework", "revise", "board", "ladder", "race", "goal", "bingo", "learn", "test", "starter"]; // older Rally builds read the newer modes as "solo"
export const cleanResult = (r) => {
  if (!isObj(r) || !ID_RE.test(r.id ?? "") || !ID_RE.test(r.quizId ?? "")) return null;
  const wrong = {}; if (isObj(r.wrong)) for (const [k, v] of Object.entries(r.wrong).slice(0, 100)) if (/^\d{1,3}$/.test(k)) wrong[k] = oneLine(v, 120);
  return { id: r.id, quizId: r.quizId, classId: ID_RE.test(r.classId ?? "") ? r.classId : "", pupilId: ID_RE.test(r.pupilId ?? "") ? r.pupilId : "", who: oneLine(r.who, 40), date: isIso(r.date) ? r.date : "2000-01-01",
    mode: MODES.includes(r.mode) ? r.mode : "solo", score: int(r.score, 0, 99999, 0), max: int(r.max, 0, 99999, 0), outcomes: str(r.outcomes, 100).replace(/[^01p-]/g, ""), wrong, code: oneLine(r.code, 120) };
};
export const percent = (r) => (r.max > 0 ? Math.round((r.score / r.max) * 100) : 0);
export const outcomeValue = (c) => (c === "1" ? 1 : c === "p" ? 0.5 : 0);

// ---- insights ----
// per question: how many answered, share right, and the commonest wrong answers
export function questionStats(quiz, results) {
  return quiz.questions.map((q, i) => {
    let n = 0, right = 0; const wrong = new Map();
    for (const r of results) { const c = r.outcomes[i]; if (c == null || c === "-") continue; n++; right += outcomeValue(c); if (c === "0" && r.wrong?.[i]) wrong.set(r.wrong[i], (wrong.get(r.wrong[i]) ?? 0) + 1); }
    return { index: i, id: q.id, prompt: q.type === "cloze" ? q.text : q.prompt, n, pct: n ? Math.round((right / n) * 100) : null, wrong: [...wrong].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([text, count]) => ({ text, count })) };
  });
}
// the questions to teach again: lowest scoring first, ignoring any that too few pupils have met
export const reteach = (stats, k = 3, minN = 2) => stats.filter((s) => s.n >= minN && s.pct != null && s.pct < 80).sort((a, b) => a.pct - b.pct || b.n - a.n).slice(0, k);
// the latest result per person, then who is struggling
export function latestPerPupil(results) { const m = new Map(); for (const r of [...results].filter((x) => !(!x.pupilId && /^Class \(/.test(x.who))).sort((a, b) => a.date.localeCompare(b.date))) m.set(r.pupilId || "w:" + r.who, r); return [...m.values()]; }
export function needsHelp(results, { below = 50, max = 8 } = {}) {
  return latestPerPupil(results).filter((r) => r.max > 0 && percent(r) < below).sort((a, b) => percent(a) - percent(b)).slice(0, max).map((r) => ({ who: r.who, pct: percent(r), weak: [...r.outcomes].map((c, i) => (c === "0" ? i : -1)).filter((i) => i >= 0) }));
}
export const classAverage = (results) => { const l = latestPerPupil(results).filter((r) => r.max > 0); return l.length ? Math.round(l.reduce((s, r) => s + percent(r), 0) / l.length) : null; };
export const distribution = (results) => { const b = [0, 0, 0, 0, 0]; for (const r of latestPerPupil(results)) if (r.max > 0) b[Math.min(4, Math.floor(percent(r) / 20))]++; return b; };
// mastery over time: one point per day with the average score of that day's results
export function trend(results) { const by = new Map(); for (const r of results) if (r.max > 0) { const a = by.get(r.date) ?? { s: 0, n: 0 }; a.s += percent(r); a.n++; by.set(r.date, a); } return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([date, a]) => ({ date, pct: Math.round(a.s / a.n), n: a.n })); }
