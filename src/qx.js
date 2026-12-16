// The five newer question types, with no DOM: select all that apply, sort into groups, label the diagram (picture pins),
// order on a timeline, and a number with units. Each has its cleaner, its validator, its marking and its text. quiz.js
// wires these in. Older Rally builds do not know these types and drop such questions safely when they open a link or file.
import { isObj, oneLine, int, clamp, parseNum, norm } from "./util.js";

export const NEW_TYPES = { multi: "Select all that apply", sort: "Sort into groups", hotspot: "Label the diagram", timeline: "Order on a timeline", unit: "Number with units" };
export const XLIMITS = { multiOptions: 8, groups: 4, sortItems: 12, pins: 6, events: 8, unit: 16 };
const list = (v, max, len) => (Array.isArray(v) ? v.slice(0, max).map((x) => oneLine(typeof x === "string" || typeof x === "number" ? String(x) : "", len)) : []);

// ---- units: a small table so "1.2 m" can be accepted for "120 cm" when the teacher allows it ----
// factor is to the base unit of its kind (metre, kilogram, litre, second, square metre); kinds with no factor compare by name only
const U = (kind, factor, ...names) => { const o = { kind, factor }; return names.map((n) => [n, o]); };
const UNIT_TABLE = new Map([
  ...U("length", 0.001, "mm", "millimetre", "millimeter"), ...U("length", 0.01, "cm", "centimetre", "centimeter"), ...U("length", 1, "m", "metre", "meter"), ...U("length", 1000, "km", "kilometre", "kilometer"),
  ...U("mass", 0.001, "g", "gram", "gramme"), ...U("mass", 1, "kg", "kilogram", "kilo", "kilogramme"), ...U("mass", 1000, "t", "tonne"),
  ...U("volume", 0.001, "ml", "millilitre", "milliliter"), ...U("volume", 0.01, "cl", "centilitre", "centiliter"), ...U("volume", 1, "l", "litre", "liter"),
  ...U("time", 1, "s", "sec", "second"), ...U("time", 60, "min", "minute"), ...U("time", 3600, "h", "hr", "hour"),
  ...U("area", 1e-6, "mm2", "squaremillimetre"), ...U("area", 1e-4, "cm2", "squarecm", "squarecentimetre", "squarecentimeter"), ...U("area", 1, "m2", "squarem", "squaremetre", "squaremeter"), ...U("area", 1e6, "km2", "squarekilometre"),
  ...U("temperature", 1, "c", "celsius", "degreesc", "degreescelsius", "degc", "°c"), ...U("angle", 1, "°", "degree", "deg"), ...U("money", 1, "p", "pence", "penny"),
]);
const SUPER = { "²": "2", "³": "3" };
/** A unit as typed ("Centimetres", "cm²", "sq cm") to { key, kind, factor }; key is what two spellings of one unit share. */
export function parseUnit(text) {
  let t = String(text ?? "").toLowerCase().normalize("NFC").replace(/[²³]/g, (c) => SUPER[c]).replace(/\^/g, "").replace(/\./g, "").replace(/\bsq(uare)?\s*/g, "square").replace(/\s+/g, "").replace(/^degrees?(?=[a-z])/, "degrees");
  if (!t) return { key: "", kind: null, factor: 1 };
  let hit = UNIT_TABLE.get(t); if (!hit && t.length > 2 && t.endsWith("s")) hit = UNIT_TABLE.get(t.slice(0, -1)); if (!hit && t.endsWith("es")) hit = UNIT_TABLE.get(t.slice(0, -2));
  if (hit) { const sym = [...UNIT_TABLE].find(([n, v]) => v === hit && n.length <= 4)?.[0] ?? t; return { key: sym, kind: hit.kind, factor: hit.factor }; }
  return { key: t.replace(/(es|s)$/, ""), kind: null, factor: 1 };
}
/** "12 cm", "12cm", "1,200 m", "3/4 kg" to { number, unit } where unit is the raw text after the number. */
export function splitQuantity(text) {
  const m = /^\s*([£$€]?\s*[-+]?(?:\d+\/\d+|\d[\d,]*(?:\.\d*)?|\.\d+))\s*(.*?)\s*$/.exec(String(text ?? "")); if (!m) return { number: NaN, unit: "" };
  return { number: parseNum(m[1]), unit: m[2] };
}
/** Mark "number and unit". Right number and right unit is correct; right number, missing or wrong unit is half credit. */
export function checkUnit(q, input) {
  const { number, unit } = splitQuantity(input); if (Number.isNaN(number)) return { ok: false, partial: 0 };
  const want = parseUnit(q.unit); const got = parseUnit(unit); const targets = q.answers.map((a) => parseNum(a)).filter((n) => !Number.isNaN(n)); if (!targets.length) return { ok: false, partial: 0 };
  const near = (x, y) => Math.abs(x - y) <= (q.tolerance || 0) + 1e-9 * Math.max(1, Math.abs(y));
  let value = number, unitOk = got.key !== "" && got.key === want.key, convertedNote = false;
  if (!unitOk && got.key !== "" && q.convert && want.kind && got.kind === want.kind) { value = (number * got.factor) / want.factor; unitOk = true; convertedNote = true; }
  const numOk = targets.some((t) => near(value, t)); const rawNumOk = targets.some((t) => near(number, t));
  if (numOk && unitOk) return { ok: true, partial: 1, note: convertedNote ? "converted" : undefined };
  if (rawNumOk && !unitOk) return { ok: false, partial: 0.5, note: got.key ? "unit" : "nounit" };
  return { ok: false, partial: 0 };
}

// ---- timeline ----
export const yearLabel = (y) => (y < 0 ? `${-y} BC` : String(y));
/** the events sorted by year, earliest first; events with the same year keep their written order */
export const timelineOrder = (q) => q.events.map((e, i) => ({ ...e, i })).sort((a, b) => a.year - b.year || a.i - b.i);
/** resp is event indexes in the order the pupil put them. Positions with the right year count, so tied years may go either way. */
export function checkTimeline(q, resp) {
  const n = q.events.length; if (!Array.isArray(resp) || resp.length !== n || new Set(resp).size !== n || resp.some((i) => !(i >= 0 && i < n))) return { hit: 0, n, ok: false };
  const sorted = timelineOrder(q); let hit = 0; resp.forEach((ev, pos) => { if (q.events[ev].year === sorted[pos].year) hit++; }); return { hit, n, ok: hit === n };
}

// ---- select all that apply ----
/** Partial credit: each right pick earns a share, each wrong pick takes one share off, never below nothing. Exact is correct. */
export function checkMulti(q, resp) {
  const sel = new Set(Array.isArray(resp) ? resp.filter((i) => Number.isInteger(i) && i >= 0 && i < q.options.length) : []); const want = new Set(q.correctSet);
  let right = 0, wrong = 0; for (const i of sel) want.has(i) ? right++ : wrong++;
  const exact = right === want.size && wrong === 0; return { right, wrong, ok: exact, partial: exact ? 1 : Math.max(0, (right - wrong) / want.size) };
}

// ---- sort into groups ----
export const sortItems = (q) => q.groups.flatMap((g, gi) => g.items.map((text) => ({ text, group: gi })));
export function checkSort(q, resp) { const items = sortItems(q); if (!Array.isArray(resp)) return { hit: 0, n: items.length, ok: false }; const hit = items.filter((it, k) => resp[k] === it.group).length; return { hit, n: items.length, ok: hit === items.length && resp.length === items.length }; }

// ---- hotspot ----
export const PIN_RADIUS = { 40: "Tight", 70: "Normal", 110: "Generous" };
/** A tap counts when it lands within the radius of the pin. Positions are 0 to 1000 across and down the picture. */
export const pinHit = (pin, tap, radius) => !!tap && Math.hypot(pin.x - tap.x, pin.y - tap.y) <= radius;
export function checkHotspot(q, resp) { const n = q.pins.length; if (!Array.isArray(resp)) return { hit: 0, n, ok: false }; const hit = q.pins.filter((p, i) => pinHit(p, resp[i], q.radius)).length; return { hit, n, ok: hit === n }; }

// ---- cleaning, checking, writing ----
export function cleanNew(type, raw, q) {
  if (type === "multi") { q.options = list(raw.options, XLIMITS.multiOptions, 120).filter(Boolean); q.correctSet = [...new Set((Array.isArray(raw.correctSet) ? raw.correctSet : []).map((n) => int(n, -1, 99, -1)).filter((n) => n >= 0 && n < q.options.length))].sort((a, b) => a - b); }
  else if (type === "sort") { q.groups = (Array.isArray(raw.groups) ? raw.groups : []).slice(0, XLIMITS.groups).map((g) => ({ name: oneLine(isObj(g) ? g.name : "", 40), items: list(isObj(g) ? g.items : [], XLIMITS.sortItems, 60).filter(Boolean) })).filter((g) => g.name || g.items.length); let left = XLIMITS.sortItems; for (const g of q.groups) { g.items = g.items.slice(0, left); left -= g.items.length; } }
  else if (type === "hotspot") { q.radius = int(raw.radius, 20, 250, 70); q.alt = oneLine(raw.alt, 300); q.pins = (Array.isArray(raw.pins) ? raw.pins : []).slice(0, XLIMITS.pins).map((p) => ({ label: oneLine(isObj(p) ? p.label : "", 60), x: int(isObj(p) ? p.x : 0, 0, 1000, 500), y: int(isObj(p) ? p.y : 0, 0, 1000, 500) })).filter((p) => p.label); }
  else if (type === "timeline") q.events = (Array.isArray(raw.events) ? raw.events : []).slice(0, XLIMITS.events).map((e) => ({ label: oneLine(isObj(e) ? e.label : "", 100), year: int(isObj(e) ? e.year : 0, -100000, 100000, 0) })).filter((e) => e.label);
  else if (type === "unit") { q.answers = list(raw.answers, 5, 24).filter(Boolean); q.unit = oneLine(raw.unit, XLIMITS.unit); q.tolerance = Number.isFinite(raw.tolerance) ? clamp(raw.tolerance, 0, 1e9) : 0; q.convert = raw.convert === true; }
  return q;
}
export function validateNew(q, e) {
  if (q.type === "multi") { if (q.options.length < 3) e.options = "Add at least three choices."; else if (new Set(q.options.map(norm)).size < q.options.length) e.options = "Two of the choices are the same."; if (q.correctSet.length < 1) e.correct = "Tick every correct choice (at least one)."; else if (q.correctSet.length === q.options.length) e.correct = "At least one choice should be wrong."; }
  if (q.type === "sort") { const named = q.groups.filter((g) => g.name && g.items.length); if (q.groups.length < 2 || named.length < q.groups.length) e.groups = "Give each group a name and at least one item, with at least two groups."; else if (new Set(sortItems(q).map((i) => norm(i.text))).size < sortItems(q).length) e.groups = "The same item appears twice."; }
  if (q.type === "hotspot") { if (!q.img) e.img = "Add the picture to label."; if (!q.pins.length) e.pins = "Place at least one pin on the picture and name it."; }
  if (q.type === "timeline") { if (q.events.length < 3) e.events = "Add at least three events."; else if (new Set(q.events.map((x) => norm(x.label))).size < q.events.length) e.events = "Two events have the same name."; else if (new Set(q.events.map((x) => x.year)).size < 2) e.events = "Give the events different years."; }
  if (q.type === "unit") { if (!q.answers.length || q.answers.every((a) => Number.isNaN(parseNum(a)))) e.answers = "Add the correct number."; if (!q.unit) e.unit = "Say which unit the answer is in."; }
  return e;
}
export function blankNew(type, base) {
  return { multi: { ...base, options: ["", "", "", ""], correctSet: [] }, sort: { ...base, groups: [{ name: "", items: ["", ""] }, { name: "", items: ["", ""] }] }, hotspot: { ...base, pins: [], radius: 70, alt: "" },
    timeline: { ...base, events: [{ label: "", year: 0 }, { label: "", year: 0 }, { label: "", year: 0 }] }, unit: { ...base, answers: [""], unit: "", tolerance: 0, convert: false } }[type];
}
export function checkNew(q, resp) {
  const done = (correct, partial) => ({ correct, partial: correct ? 1 : partial });
  switch (q.type) {
    case "multi": { const r = checkMulti(q, resp); return done(r.ok, r.partial); }
    case "sort": { const r = checkSort(q, resp); return done(r.ok, r.n ? r.hit / r.n : 0); }
    case "hotspot": { const r = checkHotspot(q, resp); return done(r.ok, r.n ? r.hit / r.n : 0); }
    case "timeline": { const r = checkTimeline(q, resp); return done(r.ok, r.n ? r.hit / r.n : 0); }
    case "unit": { const r = checkUnit(q, resp); return { ...done(r.ok, r.partial), note: r.note }; }
  }
  return done(false, 0);
}
export function expectedNew(q) {
  switch (q.type) {
    case "multi": return q.correctSet.map((i) => q.options[i]).join("; ");
    case "sort": return q.groups.map((g) => `${g.name}: ${g.items.join(", ")}`).join(" | ");
    case "hotspot": return q.pins.map((p, i) => `${i + 1}. ${p.label}`).join("  ");
    case "timeline": return timelineOrder(q).map((e, i) => `${i + 1}. ${e.label} (${yearLabel(e.year)})`).join("  ");
    case "unit": return `${q.answers[0]} ${q.unit}${q.tolerance ? ` (within ${q.tolerance})` : ""}${q.convert ? ", equivalent units accepted" : ""}`;
  }
  return "";
}
/** what a pupil wrote or chose, as short text for "common wrong answers" */
export function wrongNew(q, resp) {
  if (q.type === "multi" && Array.isArray(resp)) return resp.filter((i) => q.options[i] != null).map((i) => q.options[i]).join(" + ").slice(0, 120);
  if (q.type === "unit") return String(resp ?? "").slice(0, 120);
  if (q.type === "sort" && Array.isArray(resp)) { const it = sortItems(q); const bad = it.findIndex((x, k) => resp[k] !== x.group); return bad >= 0 ? `${it[bad].text} in ${q.groups[resp[bad]]?.name ?? "no group"}`.slice(0, 120) : ""; }
  if (q.type === "timeline" && Array.isArray(resp)) return resp.map((i) => q.events[i]?.label ?? "").filter(Boolean).join(" > ").slice(0, 120);
  return "";
}
/** a text line for a question in Rally's plain-text format. Hotspot questions need a picture and cannot be written as text. */
export function newToText(q, one) {
  const out = [];
  if (q.type === "multi") { out.push(`MULTI: ${one(q.prompt)}`); q.options.forEach((o, i) => out.push(`${q.correctSet.includes(i) ? "*" : ""}${"ABCDEFGH"[i]}: ${one(o)}`)); }
  else if (q.type === "sort") { out.push(`SORT: ${one(q.prompt)}`); q.groups.forEach((g) => out.push(`${one(g.name)}: ${g.items.map(one).join(" | ")}`)); }
  else if (q.type === "timeline") { out.push(`TIMELINE: ${one(q.prompt)}`); q.events.forEach((e) => out.push(`${e.year}: ${one(e.label)}`)); }
  else if (q.type === "unit") out.push(`UNIT: ${one(q.prompt)}`, `Answer: ${q.answers.join(" | ")} ${q.unit}`.replace(/ \|/g, " |"), ...(q.tolerance ? [`Tolerance: ${q.tolerance}`] : []), ...(q.convert ? ["Convert: yes"] : []));
  return out;
}
const YEAR = /^(-?\d{1,6})\s*(BC|BCE|AD|CE)?\s*[:=\-–]\s*(.+)$/i;
export function parseYearLine(line) { const m = YEAR.exec(line); if (!m) return null; let y = Number(m[1]); if (/^BCE?$/i.test(m[2] ?? "")) y = -Math.abs(y); return { year: y, label: m[3].trim() }; }
/** the part of "12 | 12.0 cm" style unit answers: numbers before the unit, and the unit */
export function splitUnitAnswer(text) { const parts = String(text ?? "").split("|").map((s) => s.trim()).filter(Boolean); const first = splitQuantity(parts[parts.length - 1] ?? ""); const unit = first.unit; const nums = parts.map((p) => splitQuantity(p)).filter((x) => !Number.isNaN(x.number)).map((x) => String(x.number)); return { answers: nums, unit }; }
