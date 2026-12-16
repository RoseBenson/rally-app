// The heart of Rally, with no DOM: what a question is, how it is cleaned and checked, how answers are marked and scored,
// and how quizzes are read from and written to plain text and CSV. Everything that arrives from outside (imports, share
// links, backups) passes through cleanQuiz, which builds fresh objects from known fields only.
import { makeId, ID_RE, isObj, str, oneLine, int, clamp, norm, stripAccents, editDistance, parseNum, csvCell, parseCsv, isIso } from "./util.js";
import { NEW_TYPES, cleanNew, validateNew, blankNew, checkNew, expectedNew, newToText, parseYearLine, splitUnitAnswer } from "./qx.js";

export const BASIC_TYPES = { mc: "Multiple choice", tf: "True or false", short: "Short answer", order: "Put in order", match: "Match pairs", cloze: "Fill the gap" };
export const TYPES = { ...BASIC_TYPES, ...NEW_TYPES };
export const DIFFS = ["Not set", "Easy", "Medium", "Hard"];
export const SKILLS = ["Recall", "Understand", "Apply", "Analyse", "Vocabulary", "Method"];
export const LIMITS = { title: 80, subject: 40, topic: 40, desc: 300, prompt: 400, option: 120, explain: 500, questions: 100, options: 6, items: 8, pairs: 6, answers: 10, gaps: 6, text: 600, maxTime: 300 };
export const SHAPES = ["triangle", "diamond", "circle", "square", "star", "hexagon"];
export const SHAPE_NAMES = ["Triangle", "Diamond", "Circle", "Square", "Star", "Hexagon"];
export const LETTERS = ["A", "B", "C", "D", "E", "F"];

// ---- cloze: "Plants take in {{carbon dioxide|CO2}} for {{photosynthesis}}." ----
const GAP_RE = /\{\{([^{}]{1,120})\}\}/g;
export function clozeParts(text) {
  const parts = []; let last = 0; const t = String(text ?? "");
  for (const m of t.matchAll(GAP_RE)) { if (m.index > last) parts.push({ t: "text", v: t.slice(last, m.index) }); parts.push({ t: "gap", answers: m[1].split("|").map((s) => s.trim()).filter(Boolean) }); last = m.index + m[0].length; }
  if (last < t.length) parts.push({ t: "text", v: t.slice(last) });
  return parts;
}
export const clozeGaps = (text) => clozeParts(text).filter((p) => p.t === "gap");

// ---- building a clean question from anything ----
export function cleanQuestion(raw) {
  if (!isObj(raw)) return null;
  const type = Object.hasOwn(TYPES, raw.type) ? raw.type : null; if (!type) return null;
  const q = { id: ID_RE.test(raw.id ?? "") ? raw.id : makeId(), type, prompt: str(raw.prompt, LIMITS.prompt).trim(), img: ID_RE.test(raw.img ?? "") ? raw.img : "",
    time: (() => { const t = int(raw.time, 0, LIMITS.maxTime, 0); return t === 0 ? 0 : clamp(t, 5, LIMITS.maxTime); })(), points: int(raw.points, 1, 100, 10), explain: str(raw.explain, LIMITS.explain).trim(), topic: oneLine(raw.topic, LIMITS.topic), diff: int(raw.diff, 0, 3, 0), skill: oneLine(raw.skill, 24) };
  const list = (v, max, len) => (Array.isArray(v) ? v.slice(0, max).map((x) => oneLine(typeof x === "string" || typeof x === "number" ? String(x) : "", len)) : []);
  if (type === "mc") { q.options = list(raw.options, LIMITS.options, LIMITS.option).filter(Boolean); q.correct = int(raw.correct, 0, 5, 0); }
  else if (type === "tf") q.answer = raw.answer === true || raw.answer === "true";
  else if (type === "short") { q.answers = list(raw.answers, LIMITS.answers, LIMITS.option).filter(Boolean); q.numeric = raw.numeric === true; q.tolerance = Number.isFinite(raw.tolerance) ? clamp(raw.tolerance, 0, 1e9) : 0; q.strict = raw.strict === true; }
  else if (type === "order") q.items = list(raw.items, LIMITS.items, LIMITS.option).filter(Boolean);
  else if (type === "match") q.pairs = (Array.isArray(raw.pairs) ? raw.pairs : []).slice(0, LIMITS.pairs).map((p) => ({ a: oneLine(p?.a, LIMITS.option), b: oneLine(p?.b, LIMITS.option) })).filter((p) => p.a && p.b);
  else if (type === "cloze") { q.text = str(raw.text, LIMITS.text).replace(/\s+/g, " ").trim(); q.strict = raw.strict === true; }
  else if (Object.hasOwn(NEW_TYPES, type)) cleanNew(type, raw, q);
  return q;
}
// what is still wrong with a question (an empty object means it is ready)
export function validateQuestion(q) {
  const e = {};
  if (q.type !== "cloze" && !q.prompt) e.prompt = "Write the question.";
  if (q.type === "mc") { if (q.options.length < 2) e.options = "Add at least two answer choices."; else if (new Set(q.options.map(norm)).size < q.options.length) e.options = "Two of the choices are the same."; if (!(q.correct >= 0 && q.correct < q.options.length)) e.correct = "Mark which choice is correct."; }
  if (q.type === "short") { if (!q.answers.length) e.answers = "Add at least one accepted answer."; else if (q.numeric && q.answers.every((a) => Number.isNaN(parseNum(a)))) e.answers = "A number is needed for a numeric answer."; }
  if (q.type === "order" && q.items.length < 2) e.items = "Add at least two steps.";
  if (q.type === "match" && q.pairs.length < 2) e.pairs = "Add at least two pairs.";
  if (Object.hasOwn(NEW_TYPES, q.type)) validateNew(q, e);
  if (q.type === "cloze") { const g = clozeGaps(q.text); if (!q.text) e.text = "Write the sentence."; else if (!g.length) e.text = "Put {{double braces}} around the word or words to hide."; else if (g.length > LIMITS.gaps) e.text = `Use at most ${LIMITS.gaps} gaps.`; }
  return e;
}
export const isReady = (q) => Object.keys(validateQuestion(q)).length === 0;
export function blankQuestion(type) {
  const base = { id: makeId(), type, prompt: "", img: "", time: 0, points: 10, explain: "" };
  return { mc: { ...base, options: ["", "", "", ""], correct: 0 }, tf: { ...base, answer: true }, short: { ...base, answers: [""], numeric: false, tolerance: 0, strict: false },
    order: { ...base, items: ["", "", ""] }, match: { ...base, pairs: [{ a: "", b: "" }, { a: "", b: "" }, { a: "", b: "" }] }, cloze: { ...base, text: "", strict: false } }[type] ?? blankNew(type, base);
}

// a category board: 2 to 6 categories, 2 to 6 point values, and which question sits in each tile (empty tiles are skipped when playing)
export function cleanBoard(raw, qs) {
  if (!isObj(raw)) return null; const ids = new Set(qs.map((q) => q.id));
  const values = (Array.isArray(raw.values) ? raw.values : []).slice(0, 6).map((v) => int(v, 1, 1000, 0)).filter((v) => v > 0); if (values.length < 2) return null;
  const used = new Set(); const cats = (Array.isArray(raw.cats) ? raw.cats : []).slice(0, 6).map((c) => ({ name: oneLine(isObj(c) ? c.name : "", 30), qids: values.map((_, i) => { const id = Array.isArray(c?.qids) ? c.qids[i] : ""; if (typeof id === "string" && ids.has(id) && !used.has(id)) { used.add(id); return id; } return ""; }) })).filter((c) => c.name);
  return cats.length >= 2 ? { cats, values } : null;
}
export function cleanQuiz(raw) {
  if (!isObj(raw)) return null;
  const qs = []; let dropped = 0;
  for (const r of Array.isArray(raw.questions) ? raw.questions.slice(0, LIMITS.questions * 2) : []) { const q = cleanQuestion(r); if (q && isReady(q) && qs.length < LIMITS.questions && !qs.some((x) => x.id === q.id)) qs.push(q); else dropped++; }
  const quiz = { id: ID_RE.test(raw.id ?? "") ? raw.id : makeId(), title: oneLine(raw.title, LIMITS.title) || "Untitled quiz", subject: oneLine(raw.subject, LIMITS.subject), topic: oneLine(raw.topic, LIMITS.topic),
    description: str(raw.description, LIMITS.desc).trim(), folder: ID_RE.test(raw.folder ?? "") ? raw.folder : "", age: int(raw.age, 0, 18, 0), board: cleanBoard(raw.board, qs), questions: qs, created: isIso(raw.created) ? raw.created : "", updated: isIso(raw.updated) ? raw.updated : "", example: raw.example === true };
  Object.defineProperty(quiz, "dropped", { value: dropped, enumerable: false });
  return quiz;
}
export const topicOf = (quiz) => quiz.topic || quiz.subject || quiz.title;

// ---- marking ----
// compare typed text with accepted answers: ignores case, punctuation and spacing; allows small typos for longer words
export function checkText(answers, input, { strict = false } = {}) {
  const got = norm(input); if (!got) return { ok: false };
  const gotPlain = stripAccents(got);
  for (const a of answers) if (norm(a) === got) return { ok: true };
  for (const a of answers) { const n = norm(a); if (stripAccents(n) === gotPlain && n !== got) return { ok: true, note: "accent" }; }
  if (strict) return { ok: false };
  for (const a of answers) {
    const n = stripAccents(norm(a)); if (/\d/.test(n)) continue; // dates and numbers must be exact
    const allow = n.length <= 3 ? 0 : n.length <= 7 ? 1 : 2; if (allow && editDistance(n, gotPlain) <= allow) return { ok: true, note: "typo" };
  }
  return { ok: false };
}
export function checkNumber(answers, input, tolerance = 0) {
  const x = parseNum(input); if (Number.isNaN(x)) return { ok: false };
  return { ok: answers.some((a) => { const y = parseNum(a); return !Number.isNaN(y) && Math.abs(x - y) <= tolerance + 1e-9 * Math.max(1, Math.abs(y)); }) };
}
// resp: mc index, tf boolean, short string, order array of item indexes, match array of b-indexes (one per pair), cloze array of strings
export function checkAnswer(q, resp) {
  const done = (correct, partial = correct ? 1 : 0, note) => ({ correct, partial: correct ? 1 : partial, note });
  switch (q.type) {
    case "mc": return done(resp === q.correct);
    case "tf": return done(resp === q.answer);
    case "short": { const r = q.numeric ? checkNumber(q.answers, resp, q.tolerance) : checkText(q.answers, resp, { strict: q.strict }); return done(r.ok, 0, r.note); }
    case "order": { if (!Array.isArray(resp)) return done(false); const hit = q.items.filter((_, i) => resp[i] === i).length; return done(hit === q.items.length && resp.length === q.items.length, hit / q.items.length); }
    case "match": { if (!Array.isArray(resp)) return done(false); const hit = q.pairs.filter((_, i) => resp[i] === i).length; return done(hit === q.pairs.length, hit / q.pairs.length); }
    case "multi": case "sort": case "hotspot": case "timeline": case "unit": return checkNew(q, resp);
    case "cloze": { const gaps = clozeGaps(q.text); if (!Array.isArray(resp)) return done(false); let note, hit = 0; gaps.forEach((g, i) => { const r = checkText(g.answers, resp[i] ?? "", { strict: q.strict }); if (r.ok) { hit++; note ||= r.note; } }); return done(hit === gaps.length, hit / gaps.length, note); }
  }
  return done(false);
}
// the right answer, as text for feedback, answer sheets and mark schemes
export function expectedText(q) {
  switch (q.type) {
    case "mc": return q.options[q.correct];
    case "tf": return q.answer ? "True" : "False";
    case "short": return q.numeric && q.tolerance ? `${q.answers[0]} (within ${q.tolerance})` : q.answers.join(" or ");
    case "order": return q.items.map((s, i) => `${i + 1}. ${s}`).join("  ");
    case "match": return q.pairs.map((p) => `${p.a} = ${p.b}`).join("; ");
    case "cloze": return clozeParts(q.text).map((p) => (p.t === "gap" ? p.answers[0] : p.v)).join("");
    default: return expectedNew(q);
  }
  return "";
}
// marks for one question: full points when right, a share of half the points for partly right, and an optional speed bonus
export function pointsFor(q, res, { timeFrac = 0, bonus = false } = {}) {
  if (res.correct) return q.points + (bonus ? Math.round(q.points * 0.5 * clamp(timeFrac, 0, 1)) : 0);
  return res.partial > 0 ? Math.floor(q.points * 0.5 * res.partial) : 0;
}
export const maxPoints = (quiz) => quiz.questions.reduce((s, q) => s + q.points, 0);
// the question as pupils see it when it asks for a choice: tf and mc share tiles. Returns option labels.
export const choiceLabels = (q) => (q.type === "tf" ? ["True", "False"] : q.type === "mc" ? q.options : null);
export const choiceCorrect = (q) => (q.type === "tf" ? (q.answer ? 0 : 1) : q.correct);
export const choiceIndexToResp = (q, i) => (q.type === "tf" ? i === 0 : i);
export const isChoice = (q) => q.type === "mc" || q.type === "tf";

// ---- plain-text format ----
export const TEXT_FORMAT_HELP = `Title: Photosynthesis
Subject: Science
Topic: Plants

Q: Which gas do plants take in?
A: Oxygen
*B: Carbon dioxide
C: Nitrogen
Why: Plants use carbon dioxide to make sugars.
Time: 20

TF: Plants make their own food.
Answer: true

SA: What is the green pigment in leaves?
Answer: chlorophyll | chlorophyl

NUM: How many legs has an insect?
Answer: 6

ORDER: Put the water cycle in order
1. Evaporation
2. Condensation
3. Precipitation

MATCH: Match the organ to its job
Heart = pumps blood
Lungs = take in oxygen

GAP: Plants take in {{carbon dioxide}} for {{photosynthesis}}.`;
const MARK = /^(Q|MC|TF|SA|NUM|ORDER|MATCH|GAP|CLOZE|MULTI|SORT|TIMELINE|UNIT)\s*:\s*(.*)$/i;
export const diffFrom = (v) => { const t = String(v ?? "").trim().toLowerCase(); const i = ["", "easy", "medium", "hard"].indexOf(t); return i >= 0 ? i : /^[1-3]$/.test(t) ? Number(t) : 0; };
const truthy = (s) => /^(t|true|yes|y|1)$/i.test(s.trim());
export function parseQuizText(text) {
  const problems = []; const meta = {}; const qs = []; let cur = null;
  const lines = String(text).slice(0, 400000).split(/\r?\n/);
  const finish = () => {
    if (!cur) return; const c = cur; cur = null; let q;
    const bad = (m) => problems.push({ line: c.line, msg: m });
    if (c.kind === "TF") q = { type: "tf", prompt: c.prompt, answer: truthy(c.answer ?? "true") };
    else if (c.kind === "ORDER") q = { type: "order", prompt: c.prompt, items: c.items };
    else if (c.kind === "MATCH") q = { type: "match", prompt: c.prompt, pairs: c.pairs };
    else if (c.kind === "MULTI") { const set = c.opts.map((o, i) => (o.star ? i : -1)).filter((i) => i >= 0); q = { type: "multi", prompt: c.prompt, options: c.opts.map((o) => o.text), correctSet: set }; }
    else if (c.kind === "SORT") q = { type: "sort", prompt: c.prompt, groups: c.groups };
    else if (c.kind === "TIMELINE") q = { type: "timeline", prompt: c.prompt, events: c.events };
    else if (c.kind === "UNIT") { const u = splitUnitAnswer(c.answer ?? ""); q = { type: "unit", prompt: c.prompt, answers: u.answers, unit: u.unit, tolerance: Number(c.tol) || 0, convert: !!c.convert }; }
    else if (c.kind === "GAP" || c.kind === "CLOZE") q = { type: "cloze", prompt: "", text: c.prompt };
    else if (c.kind === "NUM") q = { type: "short", prompt: c.prompt, numeric: true, answers: [c.answer ?? ""], tolerance: Number(c.tol) || 0 };
    else if (c.opts.length) { let correct = c.opts.findIndex((o) => o.star); if (correct < 0 && c.answer) { const m = /^[A-F]$/i.exec(c.answer.trim()); correct = m ? "ABCDEF".indexOf(m[0].toUpperCase()) : c.opts.findIndex((o) => norm(o.text) === norm(c.answer)); } if (correct < 0) { bad("No correct choice marked. Put * before the right one, or add an Answer: line."); return; } q = { type: "mc", prompt: c.prompt, options: c.opts.map((o) => o.text), correct }; }
    else if (c.answer != null) q = { type: "short", prompt: c.prompt, answers: c.answer.split("|").map((s) => s.trim()).filter(Boolean) };
    else { bad("This question has no answer. Add choices, or an Answer: line."); return; }
    Object.assign(q, { explain: c.why ?? "", time: c.time ?? 0, points: c.points ?? 10, topic: c.tag ?? "", diff: c.diff ?? 0, skill: c.skill ?? "" });
    const cq = cleanQuestion(q); const err = cq ? validateQuestion(cq) : { x: "unreadable" };
    if (!cq || Object.keys(err).length) bad(Object.values(err)[0] ?? "Could not read this question."); else qs.push(cq);
  };
  lines.forEach((raw, i) => {
    const line = raw.trim(); const ln = i + 1; if (!line || line.startsWith("#")) return;
    const m = MARK.exec(line);
    if (m) { finish(); cur = { kind: m[1].toUpperCase() === "Q" || m[1].toUpperCase() === "MC" ? "MC" : m[1].toUpperCase(), prompt: m[2].trim(), opts: [], items: [], pairs: [], groups: [], events: [], line: ln }; return; }
    const kv = /^(Title|Subject|Topic|Description|Answer|Answers|Why|Explain|Explanation|Time|Points|Tolerance|Convert|Tag|Difficulty|Skill)\s*:\s*(.*)$/i.exec(line);
    if (kv) {
      const k = kv[1].toLowerCase(), v = kv[2].trim();
      if (!cur) { if (["title", "subject", "topic", "description"].includes(k)) meta[k] = v; else problems.push({ line: ln, msg: `"${kv[1]}:" comes before any question.` }); return; }
      if (k === "answer" || k === "answers") cur.answer = v; else if (["why", "explain", "explanation"].includes(k)) cur.why = v; else if (k === "time") cur.time = Number(v.replace(/s$/i, "")) || 0; else if (k === "points") cur.points = Number(v) || 10; else if (k === "tolerance") cur.tol = v; else if (k === "convert") cur.convert = truthy(v); else if (k === "tag") cur.tag = v; else if (k === "difficulty") cur.diff = diffFrom(v); else if (k === "skill") cur.skill = v;
      else problems.push({ line: ln, msg: `"${kv[1]}:" is not used inside a question.` }); return;
    }
    if (!cur) { problems.push({ line: ln, msg: "This line is outside any question and was skipped." }); return; }
    if (cur.kind === "MC") { const o = /^(\*)?\s*([A-F])\s*[:.)]\s*(.+)$/i.exec(line); if (o) { let t = o[3].trim(), star = !!o[1]; if (/\((correct|right)\)\s*$|✓\s*$/i.test(t)) { star = true; t = t.replace(/\s*(\((correct|right)\)|✓)\s*$/i, ""); } cur.opts.push({ text: t, star }); return; } }
    if (cur.kind === "MULTI") { const o = /^(\*)?\s*([A-H])\s*[:.)]\s*(.+)$/i.exec(line); if (o) { cur.opts.push({ text: o[3].trim(), star: !!o[1] }); return; } }
    if (cur.kind === "SORT") { const o = /^(.{1,40}?)\s*:\s*(.+)$/.exec(line); if (o) { cur.groups.push({ name: o[1].trim(), items: o[2].split("|").map((x) => x.trim()).filter(Boolean) }); return; } }
    if (cur.kind === "TIMELINE") { const o = parseYearLine(line); if (o) { cur.events.push(o); return; } }
    if (cur.kind === "ORDER") { const o = /^\d+\s*[.)]\s*(.+)$/.exec(line); if (o) { cur.items.push(o[1].trim()); return; } }
    if (cur.kind === "MATCH") { const o = /^(.+?)\s*(?:=>|->|=)\s*(.+)$/.exec(line); if (o) { cur.pairs.push({ a: o[1].trim(), b: o[2].trim() }); return; } }
    problems.push({ line: ln, msg: "This line was not understood and was skipped." });
  });
  finish();
  if (qs.length > LIMITS.questions) { problems.push({ line: 0, msg: `Only the first ${LIMITS.questions} questions were kept.` }); qs.length = LIMITS.questions; }
  return { meta, questions: qs, problems };
}
export function quizToText(quiz) {
  let skipped = 0; const out = [`Title: ${quiz.title}`]; if (quiz.subject) out.push(`Subject: ${quiz.subject}`); if (quiz.topic) out.push(`Topic: ${quiz.topic}`); if (quiz.description) out.push(`Description: ${quiz.description.replace(/\s+/g, " ")}`); out.push("");
  for (const q of quiz.questions) {
    const one = (s) => String(s).replace(/\s+/g, " ");
    if (q.type === "mc") { out.push(`Q: ${one(q.prompt)}`); q.options.forEach((o, i) => out.push(`${i === q.correct ? "*" : ""}${LETTERS[i]}: ${one(o)}`)); }
    else if (q.type === "tf") out.push(`TF: ${one(q.prompt)}`, `Answer: ${q.answer}`);
    else if (q.type === "short") out.push(`${q.numeric ? "NUM" : "SA"}: ${one(q.prompt)}`, `Answer: ${q.answers.join(" | ")}`, ...(q.numeric && q.tolerance ? [`Tolerance: ${q.tolerance}`] : []));
    else if (q.type === "order") { out.push(`ORDER: ${one(q.prompt)}`); q.items.forEach((s, i) => out.push(`${i + 1}. ${one(s)}`)); }
    else if (q.type === "match") { out.push(`MATCH: ${one(q.prompt)}`); q.pairs.forEach((p) => out.push(`${one(p.a)} = ${one(p.b)}`)); }
    else if (q.type === "cloze") out.push(`GAP: ${one(q.text)}`);
    else if (q.type === "hotspot") { skipped++; continue; }
    else out.push(...newToText(q, one));
    if (q.topic) out.push(`Tag: ${one(q.topic)}`); if (q.diff) out.push(`Difficulty: ${DIFFS[q.diff].toLowerCase()}`); if (q.skill) out.push(`Skill: ${one(q.skill)}`);
    if (q.explain) out.push(`Why: ${one(q.explain)}`); if (q.time) out.push(`Time: ${q.time}`); if (q.points !== 10) out.push(`Points: ${q.points}`); out.push("");
  }
  if (skipped) out.push(`# ${skipped} label-the-diagram question${skipped === 1 ? "" : "s"} left out: they need a picture, so they are kept only in the JSON quiz file.`);
  return out.join("\n");
}

// ---- CSV ----
export const CSV_HEADER = ["type", "question", "answer", "wrong1", "wrong2", "wrong3", "wrong4", "wrong5", "explanation", "time", "points", "tolerance"]; // other apps check this header, so it never changes
export const CSV_HEADER_TAGS = [...CSV_HEADER, "tag", "difficulty", "skill"]; // used only when a quiz has tags
export const CSV_HELP = "type,question,answer,wrong1,wrong2,wrong3,explanation,time,points\nmc,Which gas do plants take in?,Carbon dioxide,Oxygen,Nitrogen,,Used in photosynthesis,20,10\ntf,Plants make their own food,true\nshort,What is the green pigment in leaves?,chlorophyll | chlorophyl";
export function quizToCsv(quiz) {
  const tagged = quiz.questions.some((q) => q.topic || q.diff || q.skill); const HEAD = tagged ? CSV_HEADER_TAGS : CSV_HEADER; const rows = [HEAD];
  for (const q of quiz.questions) {
    const r = Object.fromEntries(CSV_HEADER_TAGS.map((k) => [k, ""])); r.type = q.type === "short" && q.numeric ? "num" : q.type; r.question = q.type === "cloze" ? q.text : q.prompt; r.explanation = q.explain; r.time = q.time || ""; r.points = q.points; r.tag = q.topic; r.difficulty = q.diff ? DIFFS[q.diff].toLowerCase() : ""; r.skill = q.skill;
    if (q.type === "mc") { r.answer = q.options[q.correct]; q.options.filter((_, i) => i !== q.correct).forEach((o, i) => (r["wrong" + (i + 1)] = o)); }
    else if (q.type === "tf") r.answer = String(q.answer);
    else if (q.type === "short") { r.answer = q.answers.join(" | "); r.tolerance = q.numeric && q.tolerance ? q.tolerance : ""; }
    else if (q.type === "order") r.answer = q.items.join(" > ");
    else if (q.type === "match") r.answer = q.pairs.map((p) => `${p.a} = ${p.b}`).join(" ; ");
    else if (q.type === "multi") { r.answer = q.correctSet.map((i) => q.options[i]).join(" | "); q.options.filter((_, i) => !q.correctSet.includes(i)).forEach((o, i) => (r["wrong" + (i + 1)] = o)); }
    else if (q.type === "sort") r.answer = q.groups.map((g) => `${g.name} = ${g.items.join(" | ")}`).join(" ; ");
    else if (q.type === "timeline") r.answer = q.events.map((e) => `${e.year} = ${e.label}`).join(" ; ");
    else if (q.type === "unit") { r.answer = `${q.answers.join(" | ")} ${q.unit}`; r.tolerance = q.tolerance || ""; }
    else if (q.type === "hotspot") continue;
    rows.push(HEAD.map((k) => r[k]));
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
export function parseQuizCsv(text) {
  const rows = parseCsv(text); const problems = []; const questions = [];
  if (rows.length < 2) return { questions, problems: [{ line: 1, msg: "Needs a header row and at least one question." }] };
  const alias = { question: ["question", "prompt", "q"], answer: ["answer", "correct", "answers", "correct answer"], explanation: ["explanation", "why", "explain"] };
  const head = rows[0].map((h) => h.trim().toLowerCase()); const col = (k) => { for (const n of alias[k] ?? [k]) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  const cQ = col("question"), cA = col("answer"); if (cQ < 0 || cA < 0) return { questions, problems: [{ line: 1, msg: 'The header row needs "question" and "answer" columns.' }] };
  const cT = col("type"), cE = col("explanation"), cTime = col("time"), cPts = col("points"), cTol = col("tolerance"), cTag = col("tag"), cDiff = col("difficulty"), cSkill = col("skill");
  const wrongCols = head.map((h, i) => (/^(wrong|incorrect|distractor)\s*\d*$/.test(h) ? i : -1)).filter((i) => i >= 0);
  rows.slice(1).forEach((r, ri) => {
    const g = (i) => (i >= 0 ? (r[i] ?? "").trim() : ""); const ln = ri + 2; const question = g(cQ), answer = g(cA); const wrongs = wrongCols.map(g).filter(Boolean);
    let type = g(cT).toLowerCase(); if (type === "multiple choice" || type === "q") type = "mc"; if (type === "number" || type === "numeric") type = "num";
    if (!type) type = wrongs.length ? "mc" : /^(true|false)$/i.test(answer) ? "tf" : /\{\{.+\}\}/.test(question) ? "cloze" : "short";
    const base = { prompt: question, explain: g(cE), time: Number(g(cTime)) || 0, points: Number(g(cPts)) || 10, topic: g(cTag), diff: diffFrom(g(cDiff)), skill: g(cSkill) }; let q;
    if (type === "mc") q = { ...base, type, options: [answer, ...wrongs], correct: 0 };
    else if (type === "tf") q = { ...base, type, answer: truthy(answer) };
    else if (type === "short" || type === "num") q = { ...base, type: "short", numeric: type === "num", tolerance: Number(g(cTol)) || 0, answers: answer.split("|").map((s) => s.trim()).filter(Boolean) };
    else if (type === "order") q = { ...base, type, items: answer.split(">").map((s) => s.trim()).filter(Boolean) };
    else if (type === "match") q = { ...base, type, pairs: answer.split(";").map((s) => { const i = s.indexOf("="); return i < 0 ? null : { a: s.slice(0, i).trim(), b: s.slice(i + 1).trim() }; }).filter(Boolean) };
    else if (type === "cloze") q = { ...base, type, prompt: "", text: question };
    else if (type === "multi") { const right = answer.split("|").map((x) => x.trim()).filter(Boolean); q = { ...base, type, options: [...right, ...wrongs], correctSet: right.map((_, i) => i) }; }
    else if (type === "sort") q = { ...base, type, groups: answer.split(";").map((x) => { const i = x.indexOf("="); return i < 0 ? null : { name: x.slice(0, i).trim(), items: x.slice(i + 1).split("|").map((y) => y.trim()).filter(Boolean) }; }).filter(Boolean) };
    else if (type === "timeline") q = { ...base, type, events: answer.split(";").map((x) => { const i = x.indexOf("="); return i < 0 ? null : { year: Number(x.slice(0, i).trim()), label: x.slice(i + 1).trim() }; }).filter((e) => e && Number.isFinite(e.year)) };
    else if (type === "unit") { const u = splitUnitAnswer(answer); q = { ...base, type, answers: u.answers, unit: u.unit, tolerance: Number(g(cTol)) || 0 }; }
    else { problems.push({ line: ln, msg: `Unknown type "${type}".` }); return; }
    const cq = cleanQuestion(q); const err = cq ? validateQuestion(cq) : { x: "unreadable" };
    if (!cq || Object.keys(err).length) problems.push({ line: ln, msg: Object.values(err)[0] ?? "Could not read this row." }); else questions.push(cq);
  });
  return { questions: questions.slice(0, LIMITS.questions), problems };
}
