// Small pure helpers shared by every module: ids, seeded randomness, dates, text normalising and edit distance.
// No DOM, no storage, no network.

export const makeId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const ID_RE = /^[\w-]{1,40}$/;
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const str = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, max) : "");
export const oneLine = (v, max) => str(v, max * 2).replace(/\s+/g, " ").trim().slice(0, max);
export const int = (v, lo, hi, def) => { const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v; return Number.isFinite(n) ? clamp(Math.round(n), lo, hi) : def; };
export const plural = (n, w, ws) => `${n} ${n === 1 ? w : ws ?? w + "s"}`;

// a small seeded generator (mulberry32) so tests and "same notes, same suggestions" are repeatable
export function rng(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffle(arr, r = Math.random) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const hashStr = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };

// ---- dates (ISO yyyy-mm-dd, local) ----
const pad = (n) => String(n).padStart(2, "0");
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const isIso = (s) => { if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const t = Date.parse(s + "T00:00:00Z"); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s; };
export const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

// ---- text comparison ----
// lower-case, drop apostrophes, turn other punctuation into spaces, collapse whitespace. Accents are kept (they matter in languages).
export const norm = (s) => String(s ?? "").normalize("NFC").toLowerCase().replace(/['’‘`]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export const stripAccents = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");
// optimal-string-alignment distance: insert, delete, substitute and swap two neighbours each cost 1
export function editDistance(a, b) {
  if (a === b) return 0; const al = [...a], bl = [...b]; if (!al.length) return bl.length; if (!bl.length) return al.length;
  const d = Array.from({ length: al.length + 1 }, (_, i) => { const r = new Array(bl.length + 1).fill(0); r[0] = i; return r; });
  for (let j = 0; j <= bl.length; j++) d[0][j] = j;
  for (let i = 1; i <= al.length; i++) for (let j = 1; j <= bl.length; j++) {
    const c = al[i - 1] === bl[j - 1] ? 0 : 1; d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && al[i - 1] === bl[j - 2] && al[i - 2] === bl[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[al.length][bl.length];
}
// "1,000", "£5", "50%", "1/2", ".5" all become numbers; anything else is NaN
export function parseNum(s) {
  let t = String(s ?? "").trim().replace(/[£$€\s]/g, "").replace(/%$/, "");
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  const f = /^([-+]?\d+)\/(\d+)$/.exec(t); if (f) return Number(f[2]) === 0 ? NaN : Number(f[1]) / Number(f[2]);
  return /^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
}
export const csvCell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
// a real CSV reader: quotes, doubled quotes, commas and line breaks inside quotes, CRLF
export function parseCsv(text, maxRows = 2000) {
  const rows = []; let row = [], cell = "", q = false; const t = String(text).replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === "") q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x !== "")) rows.push(row); row = []; if (rows.length > maxRows) break; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); if (row.some((x) => x !== "")) rows.push(row); }
  return rows.map((r) => r.map((x) => (/^'[=+\-@]/.test(x) ? x.slice(1) : x)));
}
