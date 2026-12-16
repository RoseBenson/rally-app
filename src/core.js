// Rally's data: its shape, cleaning, backup (JSON with pictures) and merge. Nothing here touches the DOM or storage.
// Restoring only ever adds: a merge never deletes anything you already have.
import { makeId, ID_RE, isObj, oneLine, int, isIso } from "./util.js";
import { cleanQuiz } from "./quiz.js";
import { cleanResult } from "./results.js";
import { cleanPrint } from "./printprefs.js";

export const VERSION = 2; // 1: the first Rally. 2: tags, folders, boards, new question types, print options, access presets, learn mode. Older data loads as is.
export const LIMITS = { folders: 40, learn: 30000, quizzes: 300, classes: 40, pupils: 60, results: 20000, cards: 30000, days: 800, history: 400, file: 40e6 };
export const TIMERS = { normal: "Normal", extended: "Extra time (double)", off: "No timers" };
export const ACCESS_TIMES = ["normal", "extended", "off"];
export const cleanAccess = (a) => { const o = isObj(a) ? a : {}; return { time: ACCESS_TIMES.includes(o.time) ? o.time : "normal", dyslexia: o.dyslexia === true, symbols: o.symbols === true, speech: o.speech === true }; };
export const newData = () => ({ v: VERSION, quizzes: [], folders: [], classes: [], results: [], cards: {}, learn: {}, days: [], history: [], prefs: { print: cleanPrint({}) }, settings: { sound: false, timers: "normal", shuffle: true, initials: "", shareBase: "", access: cleanAccess({}), voice: "", rate: 1 }, meta: { example: false } });

export function cleanClass(c) {
  if (!isObj(c)) return null;
  const pupils = (Array.isArray(c.pupils) ? c.pupils : []).slice(0, LIMITS.pupils).map((p) => (isObj(p) ? { id: ID_RE.test(p.id ?? "") ? p.id : makeId(), name: oneLine(p.name, 30), access: cleanAccess(p.access) } : null)).filter((p) => p && p.name);
  return { id: ID_RE.test(c.id ?? "") ? c.id : makeId(), name: oneLine(c.name, 40) || "Class", pupils: pupils.filter((p, i) => pupils.findIndex((x) => x.id === p.id) === i) };
}
export function cleanData(raw) {
  const d = newData(); if (!isObj(raw)) return d;
  const seen = new Set();
  for (const q of (Array.isArray(raw.quizzes) ? raw.quizzes : []).slice(0, LIMITS.quizzes)) { const c = cleanQuiz(q); if (c && !seen.has(c.id)) { seen.add(c.id); d.quizzes.push(c); } }
  for (const c of (Array.isArray(raw.classes) ? raw.classes : []).slice(0, LIMITS.classes)) { const x = cleanClass(c); if (x && !d.classes.some((y) => y.id === x.id)) d.classes.push(x); }
  const rs = new Set(); for (const r of (Array.isArray(raw.results) ? raw.results : []).slice(0, LIMITS.results)) { const x = cleanResult(r); if (x && !rs.has(x.id)) { rs.add(x.id); d.results.push(x); } }
  if (isObj(raw.cards)) for (const [k, c] of Object.entries(raw.cards).slice(0, LIMITS.cards)) if (/^[\w-]{1,40}\.[\w-]{1,40}$/.test(k) && isObj(c) && isIso(c.due)) d.cards[k] = { box: int(c.box, 1, 5, 1), due: c.due, last: isIso(c.last) ? c.last : "", seen: int(c.seen, 0, 99999, 0), right: int(c.right, 0, 99999, 0) };
  for (const f of (Array.isArray(raw.folders) ? raw.folders : []).slice(0, LIMITS.folders)) if (isObj(f) && ID_RE.test(f.id ?? "") && !d.folders.some((x) => x.id === f.id)) d.folders.push({ id: f.id, name: oneLine(f.name, 40) || "Folder" });
  for (const q of d.quizzes) if (q.folder && !d.folders.some((f) => f.id === q.folder)) q.folder = "";
  if (isObj(raw.learn)) for (const [k, c] of Object.entries(raw.learn).slice(0, LIMITS.learn)) if (/^[\w-]{1,40}\.[\w-]{1,40}$/.test(k) && isObj(c) && isIso(c.due)) d.learn[k] = { stage: int(c.stage, 0, 3, 0), streak: int(c.streak, 0, 99, 0), due: c.due, seen: int(c.seen, 0, 99999, 0) };
  d.prefs = { print: cleanPrint(isObj(raw.prefs) ? raw.prefs.print : null) };
  d.days = [...new Set((Array.isArray(raw.days) ? raw.days : []).filter(isIso))].sort().slice(-LIMITS.days);
  d.history = (Array.isArray(raw.history) ? raw.history : []).filter((h) => isObj(h) && isIso(h.date)).slice(-LIMITS.history).map((h) => ({ date: h.date, m: int(h.m, 0, 99999, 0), t: int(h.t, 0, 99999, 0) }));
  const s = isObj(raw.settings) ? raw.settings : {};
  d.settings = { sound: s.sound === true, timers: Object.hasOwn(TIMERS, s.timers) ? s.timers : "normal", shuffle: s.shuffle !== false, initials: oneLine(s.initials, 4).toUpperCase(), access: cleanAccess(s.access), voice: oneLine(s.voice, 120), rate: Math.min(1.5, Math.max(0.6, Number.isFinite(s.rate) ? s.rate : 1)), shareBase: /^https?:\/\/[^\s#"'<>]{1,300}$/.test(s.shareBase ?? "") ? s.shareBase : "" };
  d.meta = { example: isObj(raw.meta) && raw.meta.example === true };
  return d;
}
export const exportJson = (data, images = {}) => JSON.stringify({ app: "rally", v: VERSION, data, images });
// the whole file is checked: size, JSON, shape, and every picture must be a small data URL for an image
export function parseImport(text) {
  if (typeof text !== "string" || text.length > LIMITS.file) return { ok: false, error: "That file is too large to be a Rally backup." };
  let raw; try { raw = JSON.parse(text); } catch { return { ok: false, error: "That file is not valid JSON, so it cannot be a Rally backup." }; }
  if (!isObj(raw)) return { ok: false, error: "That file does not look like a Rally backup." };
  const body = raw.app === "rally" && isObj(raw.data) ? raw.data : Array.isArray(raw.quizzes) ? raw : null;
  if (!body) return { ok: false, error: "That file does not look like a Rally backup or quiz." };
  const images = {}; if (isObj(raw.images)) for (const [k, v] of Object.entries(raw.images).slice(0, 600)) if (ID_RE.test(k) && typeof v === "string" && v.length < 900000 && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) images[k] = v;
  return { ok: true, data: cleanData(body), images };
}
// a single shared quiz file: { rally: 1, quiz, images }
export const quizFile = (quiz, images = {}) => JSON.stringify({ app: "rally", v: VERSION, data: { ...newData(), quizzes: [quiz] }, images });
export function mergeData(cur, inc) {
  const d = cleanData(cur); let added = 0;
  for (const q of inc.quizzes) { const i = d.quizzes.findIndex((x) => x.id === q.id); if (i < 0) { d.quizzes.push(q); added++; } else if ((q.updated || "") > (d.quizzes[i].updated || "")) { d.quizzes[i] = q; added++; } }
  for (const c of inc.classes) { const x = d.classes.find((y) => y.id === c.id); if (!x) { d.classes.push(c); added++; } else for (const p of c.pupils) if (!x.pupils.some((y) => y.id === p.id) && x.pupils.length < LIMITS.pupils) { x.pupils.push(p); added++; } }
  const ids = new Set(d.results.map((r) => r.id)); for (const r of inc.results) if (!ids.has(r.id)) { d.results.push(r); added++; }
  for (const f of inc.folders) if (!d.folders.some((x) => x.id === f.id) && d.folders.length < LIMITS.folders) { d.folders.push(f); added++; }
  for (const [k, c] of Object.entries(inc.learn)) { const x = d.learn[k]; if (!x) { d.learn[k] = c; added++; } else if (c.seen > x.seen) d.learn[k] = c; }
  for (const [k, c] of Object.entries(inc.cards)) { const x = d.cards[k]; if (!x) { d.cards[k] = c; added++; } else if (c.last > x.last) d.cards[k] = c; }
  const dayCount = d.days.length; d.days = [...new Set([...d.days, ...inc.days])].sort(); added += d.days.length - dayCount;
  for (const h of inc.history) if (!d.history.some((x) => x.date === h.date)) d.history.push(h); d.history.sort((a, b) => a.date.localeCompare(b.date));
  return { data: cleanData(d), added };
}
export const usedImages = (data) => { const s = new Set(); for (const q of data.quizzes) for (const x of q.questions) if (x.img) s.add(x.img); return s; };
