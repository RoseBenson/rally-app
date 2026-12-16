// "Turn my notes into a quiz": local, rule-based question suggestions. This is NOT generative AI. It splits your notes into
// sentences, finds likely key terms (word counts, capitalised names, years and numbers, "X is a Y" definitions), then fills
// templates: gaps, multiple choice with distractors of the same kind, true/false made by swapping a fact for another one from
// your notes, definition matching, and ordering for numbered lists. Every suggestion is only a draft for a teacher to check.
import { makeId, rng, shuffle, norm } from "./util.js";
import { cleanQuestion, validateQuestion, expectedText } from "./quiz.js";

export const KINDS = { gap: "Fill the gap", mc: "Multiple choice", tf: "True or false", define: "Name the term", match: "Match terms to meanings", order: "Put in order" };
const STOP = new Set(("a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours "
  + "however therefore thus often usually also many much may might must shall use used using called known make makes made one two three four five six seven eight nine ten like well way ways thing things example examples include includes including able").split(/\s+/));
const PRONOUN_START = /^(it|its|this|that|these|those|they|he|she|his|her|their|however|also|therefore|thus|then|so|but|and|or|because|such|both|one|another)\b/i;
const MONTHS = new Set("january february march april may june july august september october november december".split(" "));
const GLOSS = /^[A-Z][\w' -]{1,30}?\s*[:=–—]\s+\S.{7,}$/;
const ABBR = /\b(e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|St|approx|ca|no|fig|Prof)\./g;

const cleanSentence = (s) => s.replace(/\s+/g, " ").replace(/^["'(]+|["')]+$/g, "").trim();
export function splitSentences(text) {
  const out = []; const t = String(text ?? "").slice(0, 60000).replace(/\r/g, "").replace(ABBR, (m) => m.replace(/\./g, "\u0001"));
  for (const line of t.split(/\n+/)) {
    const body = line.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, "").trim(); if (!body) continue;
    if (GLOSS.test(body) && body.length <= 160 && !/[.!?]\s+\S/.test(body)) { out.push(cleanSentence(body.replace(/^([^:=–—]+?)\s*=\s*/, "$1: "))); continue; } // a glossary line such as "Stomata: tiny holes in a leaf"
    for (const s of body.split(/(?<=[.!?])\s+(?=["'(]?[A-Z0-9])/)) { const c = cleanSentence(s.replace(/\u0001/g, ".")); if (c.length >= 20 && c.length <= 280 && c.split(" ").length >= 4) out.push(c); }
  }
  return out;
}
// numbered or "Step n" lists become ordering questions
export function findLists(text) {
  const lines = String(text ?? "").slice(0, 60000).split(/\r?\n/); const lists = []; let cur = null, heading = "";
  for (const line of lines) {
    const m = /^\s*(?:step\s*)?(\d{1,2})\s*[.):-]\s+(.{3,100})$/i.exec(line);
    if (m && Number(m[1]) === (cur ? cur.items.length + 1 : 1)) { cur ??= { heading, items: [] }; cur.items.push(m[2].replace(/[.;]$/, "").trim()); }
    else { if (cur && cur.items.length >= 3) lists.push(cur); cur = null; if (line.trim()) heading = line.trim().replace(/[:.]$/, ""); }
  }
  if (cur && cur.items.length >= 3) lists.push(cur); return lists.map((l) => ({ ...l, items: l.items.slice(0, 8) }));
}
const words = (s) => (s.toLowerCase().match(/[a-z][a-z'-]+/g) ?? []);
const isContent = (w) => w.length >= 4 && !STOP.has(w) && !MONTHS.has(w);

// word counts and repeated two-word phrases across all the notes
export function keyTerms(sentences) {
  const uni = new Map(), bi = new Map();
  for (const s of sentences) { const ws = words(s); ws.forEach((w, i) => { if (isContent(w)) { uni.set(w, (uni.get(w) ?? 0) + 1); const n = ws[i + 1]; if (n && isContent(n)) { const k = w + " " + n; bi.set(k, (bi.get(k) ?? 0) + 1); } } }); }
  const terms = new Map(); for (const [w, c] of uni) terms.set(w, c); for (const [p, c] of bi) if (c >= 2) { terms.set(p, c + 1); }
  return terms;
}
// "X is a Y", "X means Y", "X refers to Y", "Y is called X", "X: Y", "X - Y"
export function findDefinitions(sentences) {
  const defs = [];
  const clean = (t) => t.replace(/^(?:the|an?)\s+/i, "").replace(/[,;:.]+$/, "").trim();
  for (const s of sentences) {
    let m, term, def;
    if ((m = /^(?:The term|The word)\s+["“']?(.{2,40}?)["”']?\s+(?:means|refers to|describes)\s+(.{12,})$/i.exec(s))) { term = m[1]; def = m[2]; }
    else if ((m = /^(.{2,40}?),?\s+(?:also\s+)?(?:means|refers to|is defined as|are defined as|can be defined as|can be described as|stands for)\s+(.{8,})$/i.exec(s))) { term = m[1]; def = m[2]; }
    else if ((m = /^(.{3,40}?)\s+\(([A-Z][A-Za-z]{1,7})\)\s+(?:is|are)\s+(.{12,})$/.exec(s))) { term = m[2]; def = `${m[1]}: ${m[3]}`.replace(/^[^:]+:\s*/, ""); }
    else if ((m = /^(.{3,40}?),\s+(?:which|who)\s+(?:is|are|was|were)\s+(?:an?|the)?\s*(.{12,})$/.exec(s)) && /^[A-Z]/.test(m[1]) && m[1].split(" ").length <= 4) { term = m[1]; def = m[2]; }
    else if ((m = /^(.{12,}?)\s+(?:is|are)\s+(?:called|known as|termed)\s+(?:the\s+|an?\s+)?(.{2,40}?)[.!]?$/i.exec(s))) { term = m[2]; def = m[1]; }
    else if ((m = /^((?:The |An? )?[A-Za-z][\w'-]*(?: [A-Za-z][\w'-]*){0,3}?)\s+(?:is|are)\s+(?:an?|the)\s+(.{16,})$/.exec(s)) && !PRONOUN_START.test(m[1].replace(/^(The|An?)\s+/, "")) && !m[1].replace(/^(The|An?)\s+/, "").split(" ").some((w) => STOP.has(w.toLowerCase()))) { term = m[1]; def = m[2]; }
    else if ((m = /^([A-Za-z][\w' -]{1,30}?)\s*[:–—]\s+(.{12,})$/.exec(s)) && m[1].split(" ").length <= 4) { term = m[1]; def = m[2]; }
    if (term && def) { term = clean(term); def = def.replace(/[.!]+$/, "").trim(); if (term && def.split(" ").length >= 3 && term.split(" ").length <= 4 && !/^(it|this|that|they|there|here)$/i.test(term)) defs.push({ term, def, sentence: s }); }
  }
  return defs;
}

// possible answers inside a sentence, each with a kind and a score
export function candidates(s, ctx) {
  const out = []; const add = (text, kind, score, index) => { if (text && !out.some((c) => c.index < index + text.length && index < c.index + c.text.length)) out.push({ text, kind, score, index }); };
  for (const m of s.matchAll(/\b(1[0-9]{3}|20[0-9]{2})\b/g)) add(m[1], "year", 4, m.index);
  for (const m of s.matchAll(/\b\d+(?:[.,]\d+)?\s?(?:%|per cent|percent|km|cm|mm|kg|g|m|°C|degrees|years|days|hours|minutes|million|billion|thousand|miles|metres|litres|ml)(?![A-Za-z])/gi)) add(m[0], "number", 3, m.index);
  for (const m of s.matchAll(/\b\d+(?:\.\d+)?\b/g)) add(m[0], "number", 2, m.index);
  for (const m of s.matchAll(/\b[A-Z][a-z]{2,}(?:\s+(?:of|the|de|van|von)\s+[A-Z][a-z]+|\s+[A-Z][a-z]{2,})*\b/g)) {
    const lc = m[0].toLowerCase(); const multi = m[0].includes(" "); if (MONTHS.has(lc)) continue;
    if (m.index === 0 && !multi && (ctx.capCount.get(lc) ?? 0) < 2) continue; if (STOP.has(lc) && !multi) continue;
    add(m[0], "name", 3 + (multi ? 1 : 0) + Math.min(2, (ctx.capCount.get(lc) ?? 0) * 0.3), m.index);
  }
  for (const [term, c] of ctx.terms) {
    if ((c < 2 && term.length < 8) || /(?:ed|ly|ing)$/.test(term)) continue; const m = new RegExp(`(?<![A-Za-z])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`, "i").exec(s);
    if (m && /^[a-z]/.test(m[0])) { add(m[0], "word", 1 + c * 0.8 + term.length / 12 + (term.includes(" ") ? 1 : 0), m.index); const k = out.find((o) => o.index === m.index && o.kind === "word"); if (k && c >= 2) k.strong = true; }
  }
  return out.sort((a, b) => b.score - a.score);
}
const blank = (s, c, mark) => s.slice(0, c.index) + mark + s.slice(c.index + c.text.length);
const SYNTH = {
  year: (t, r) => { const y = Number(t); const d = (Math.floor(r() * 5) + 1) * (y > 1900 ? 3 : 10); return String(r() < 0.5 ? y - d : y + d); },
  number: (t, r) => { const m = /^(\d+(?:[.,]\d+)?)(.*)$/.exec(t); if (!m) return null; const n = parseFloat(m[1].replace(",", ".")); const f = [0.5, 2, 1.5, 0.75][Math.floor(r() * 4)]; let v = n * f; v = Number.isInteger(n) ? Math.max(0, Math.round(v)) : Math.round(v * 10) / 10; return v === n ? null : String(v) + m[2]; },
};

export function analyse(text) {
  const sentences = splitSentences(text); const terms = keyTerms(sentences); const capCount = new Map();
  for (const s of sentences) for (const m of s.matchAll(/\b[A-Z][a-z]{2,}\b/g)) capCount.set(m[0].toLowerCase(), (capCount.get(m[0].toLowerCase()) ?? 0) + 1);
  const ctx = { terms, capCount }; const defs = findDefinitions(sentences);
  const info = sentences.map((s, i) => { const cands = candidates(s, ctx);
    for (const d of defs) if (d.sentence === s) { const m = new RegExp(`(?<![A-Za-z])${d.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`, "i").exec(s); if (m) { for (let k = cands.length - 1; k >= 0; k--) if (cands[k].index < m.index + m[0].length && m.index < cands[k].index + cands[k].text.length) cands.splice(k, 1); cands.unshift({ text: m[0], kind: "word", score: 8, index: m.index, strong: true, def: true }); } } const standalone = !PRONOUN_START.test(s); return { s, i, cands, standalone, weight: cands.slice(0, 3).reduce((a, c) => a + c.score, 0) + (defs.some((d) => d.sentence === s) ? 3 : 0) + (s.length > 50 && s.length < 170 ? 1 : 0) }; });
  return { sentences, terms, defs, info, ctx };
}
// answers of the same kind found in OTHER sentences; with `near`, those from nearby sentences come first (same topic, so more believable)
function pool(info, kind, exceptIdx, defOnly = false, near = null) { const seen = new Set(), out = []; for (const x of info) if (x.i !== exceptIdx) for (const c of x.cands) if (c.kind === kind && (kind !== "word" || (defOnly ? c.def : c.def || (c.strong && c.text.length >= 7)))) { const k = norm(c.text); if (!seen.has(k)) { seen.add(k); out.push({ text: c.text, d: near == null ? 0 : Math.abs(x.i - near) }); } } return out.sort((a, b) => a.d - b.d).map((o) => o.text); }
const jaccard = (a, b) => { const x = new Set(norm(a).split(" ")), y = new Set(norm(b).split(" ")); let n = 0; for (const w of x) if (y.has(w)) n++; return n / (x.size + y.size - n || 1); };
// carry the capital letter (or lack of one) of the word being replaced over to its replacement
const fitCase = (alt, c) => { if (c.kind !== "word" || /[A-Z].*[A-Z]/.test(alt)) return alt; return (c.index === 0 || /^[A-Z]/.test(c.text) ? alt[0].toUpperCase() : alt[0].toLowerCase()) + alt.slice(1); };
const lenClose = (t) => (a, b) => Math.abs(a.length - t.length) - Math.abs(b.length - t.length);

export function suggest(text, { max = 24, kinds = Object.keys(KINDS), seed = 11, existing = [] } = {}) {
  const r = rng(seed); const had = existing.map((e) => String(e ?? "")).filter(Boolean).slice(0, 400); const answerUse = new Map(); const a = analyse(text); const out = []; const used = new Map(); const prompts = new Set(); const want = new Set(kinds);
  const notes = []; if (a.sentences.length < 3) notes.push("There was very little to work with. A few paragraphs, with full sentences, give better questions.");
  const push = (kind, question, reason, source, si) => {
    const q = cleanQuestion(question); if (!q || Object.keys(validateQuestion(q)).length) return false;
    const key = norm((q.prompt || q.text) + (q.options ?? []).join()); if (prompts.has(key)) return false;
    const stem = q.prompt || q.text.replace(/\{\{[^}]*\}\}/g, " "); if (had.some((e) => jaccard(e, stem) >= 0.7) || [...prompts].some((p) => jaccard(p, key) >= 0.8)) return false;
    const ans = norm(expectedText(q)); if (!["match", "order", "tf"].includes(q.type) && ans.length > 2) { const n = answerUse.get(ans) ?? 0; if (n >= 1) return false; answerUse.set(ans, n + 1); } prompts.add(key); if (si != null) used.set(si, (used.get(si) ?? 0) + 1);
    out.push({ id: makeId(), kind, reason, source, question: q }); return true;
  };
  const good = a.info.filter((x) => x.standalone && x.cands.length).sort((x, y) => y.weight - x.weight || x.i - y.i);

  // gap and multiple choice
  const lists = { gap: [], mc: [], tf: [] };
  for (const x of good) { const c = x.cands[0]; const reason = `Hid "${c.text}"${c.kind === "word" ? " (a key word in your notes)" : c.kind === "year" ? " (a date)" : c.kind === "name" ? " (a name)" : " (a number)"}.`; lists.gap.push({ x, c, reason }); lists.mc.push({ x, c, reason }); lists.tf.push({ x, c }); }
  const gens = [];
  if (want.has("gap")) gens.push(["gap", lists.gap, ({ x, c, reason }) => push("gap", { type: "cloze", text: blank(x.s, c, `{{${c.text}}}`), explain: "", time: 0 }, reason, x.s, x.i)]);
  if (want.has("mc")) gens.push(["mc", lists.mc, ({ x, c, reason }) => {
    const p = pool(a.info, c.kind, x.i, false, x.i).filter((t) => norm(t) !== norm(c.text) && !x.s.toLowerCase().includes(t.toLowerCase())); const rank = new Map(p.map((t, k) => [t, Math.abs(t.length - c.text.length) / 4 + k * 0.5]));
    let ds = shuffle(p.sort((m, n) => rank.get(m) - rank.get(n)).slice(0, 8), r).slice(0, c.kind === "year" || c.kind === "number" ? 2 : 3); let made = false; // dates and numbers: two from the notes, the rest are near misses, so the same few dates do not recur
    if (ds.length < 3 && c.kind === "word") { const more = a.defs.map((d) => d.term).filter((t) => norm(t) !== norm(c.text) && !ds.some((d) => norm(d) === norm(t)) && !x.s.toLowerCase().includes(t.toLowerCase())); ds.push(...shuffle(more, r).slice(0, 3 - ds.length)); }
    if (ds.length < 3 && SYNTH[c.kind]) { for (let k = 0; k < 6 && ds.length < 3; k++) { const v = SYNTH[c.kind](c.text, r); if (v && norm(v) !== norm(c.text) && !ds.some((d) => norm(d) === norm(v))) { ds.push(v); made = true; } } }
    if (ds.length < 2) return false;
    const opts = shuffle([c.text, ...ds], r); return push("mc", { type: "mc", prompt: "Complete the sentence: " + blank(x.s, c, "_____"), options: opts, correct: opts.indexOf(c.text) }, `${reason} The wrong choices ${made ? "include some made up to look similar" : "were taken from other " + (c.kind === "word" ? "key words" : c.kind + "s") + " in your notes"}.`, x.s, x.i);
  }]);
  if (want.has("tf")) gens.push(["tf", lists.tf, ({ x, c }, n) => {
    const makeFalse = n % 2 === 1 && (c.kind !== "word" || c.def); if (!makeFalse) return push("tf", { type: "tf", prompt: x.s, answer: true, explain: "" }, "A true statement taken straight from your notes.", x.s, x.i);
    const p = pool(a.info, c.kind, x.i, c.kind === "word").filter((t) => norm(t) !== norm(c.text) && !x.s.toLowerCase().includes(t.toLowerCase())).sort(lenClose(c.text)); let alt = p.length ? fitCase(p[Math.floor(r() * Math.min(3, p.length))], c) : null, made = false;
    if (!alt && SYNTH[c.kind]) { alt = SYNTH[c.kind](c.text, r); made = true; } if (!alt || norm(alt) === norm(c.text)) return false;
    return push("tf", { type: "tf", prompt: blank(x.s, c, alt), answer: false, explain: `In your notes: ${x.s}` }, `False on purpose: "${c.text}" was swapped for "${alt}"${made ? " (made up)" : " from elsewhere in your notes"}.`, x.s, x.i);
  }]);
  if (want.has("define")) { const defs = a.defs.filter((d) => d.def.length <= 140); gens.push(["define", defs, (d) => push("define", { type: "short", prompt: `Which term means: "${d.def.charAt(0).toUpperCase() + d.def.slice(1)}"?`, answers: [d.term], explain: d.sentence }, `Definition spotted: "${d.term}" is described in your notes.`, d.sentence, null)]); }
  // matching and ordering are rare, so they are made first and placed at the end
  if (want.has("match")) {
    const defs = a.defs.filter((d) => d.def.length <= 60 && d.term.length <= 30); const seen = new Set(); const uniq = defs.filter((d) => !seen.has(norm(d.term)) && seen.add(norm(d.term)));
    for (let i = 0; i + 3 <= uniq.length && i < 12; i += 4) { const g = uniq.slice(i, i + 4); if (g.length >= 3) push("match", { type: "match", prompt: "Match each term to its meaning.", pairs: g.map((d) => ({ a: d.term, b: d.def.charAt(0).toUpperCase() + d.def.slice(1) })) }, `Built from ${g.length} definitions found in your notes.`, g.map((d) => d.sentence).join(" "), null); }
  }
  if (want.has("order")) for (const l of findLists(text)) push("order", { type: "order", prompt: l.heading && l.heading.length <= 120 ? `Put these in order: ${l.heading}` : "Put these steps in the right order.", items: l.items }, "A numbered list in your notes, kept in the order you wrote it.", l.items.join("; "), null);
  const extras = out.splice(0, out.length);
  // interleave kinds so the list is varied, best first within each
  const idx = gens.map(() => 0); let guard = 0;
  while (out.length + extras.length < max && guard++ < 4000 && gens.some((g, k) => idx[k] < g[1].length)) for (let k = 0; k < gens.length && out.length + extras.length < max; k++) { const [, list, fn] = gens[k]; while (idx[k] < list.length) { const item = list[idx[k]++]; const si = item.x?.i; if (si != null && (used.get(si) ?? 0) >= 2) continue; if (fn(item, out.filter((o) => o.kind === gens[k][0]).length)) break; } }
  out.push(...extras.slice(0, Math.max(0, max - out.length)));
  if (!out.length) notes.push("No questions could be made. Try longer sentences with specific names, dates or key terms.");
  return { suggestions: out, notes, stats: { sentences: a.sentences.length, terms: [...a.terms].filter(([, c]) => c >= 2).length, definitions: a.defs.length } };
}
