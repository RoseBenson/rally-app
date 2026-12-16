// Print options for paper quizzes, mark schemes, bingo cards and retrieval starters: a system font stack, size, spacing, tinted paper
// and alignment, with a dyslexia-friendly preset. Pure: it only turns a saved preference into CSS custom properties. No DOM, no storage.
export const FONTS = {
  sans: ["Clear sans-serif", 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'],
  arial: ["Arial or Helvetica", 'Arial, Helvetica, "Liberation Sans", sans-serif'],
  verdana: ["Verdana or Tahoma (wide letters)", 'Verdana, Tahoma, "DejaVu Sans", Geneva, sans-serif'],
  friendly: ["Rounded and friendly", '"Trebuchet MS", "Comic Sans MS", "Comic Neue", "Segoe UI", sans-serif'],
  serif: ["Serif", 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif'],
};
export const PAPERS = { white: ["White", "#ffffff"], cream: ["Cream", "#fbf3dc"], blue: ["Pale blue", "#e3f0fb"], green: ["Pale green", "#e4f4e4"] };
export const PRINT_DEFAULT = { font: "sans", size: 12, line: 1.5, spacing: 0, paper: "white", left: false, noItalic: false, large: false };
export const DYSLEXIA_PRESET = { font: "verdana", size: 14, line: 1.9, spacing: 0.06, paper: "cream", left: true, noItalic: true, large: false };
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : d; };
export function cleanPrint(p) {
  const o = p && typeof p === "object" && !Array.isArray(p) ? p : {}; const d = PRINT_DEFAULT;
  return { font: Object.hasOwn(FONTS, o.font) ? o.font : d.font, size: num(o.size, 9, 28, d.size), line: num(o.line, 1.2, 2.4, d.line), spacing: num(o.spacing, 0, 0.16, d.spacing), paper: Object.hasOwn(PAPERS, o.paper) ? o.paper : d.paper, left: o.left === true, noItalic: o.noItalic === true, large: o.large === true };
}
/** The CSS custom properties for a print preference. Large print adds 6 points on top of the chosen size. */
export function printVars(prefs) {
  const p = cleanPrint(prefs); const size = p.large ? Math.min(32, p.size + 6) : p.size;
  return { "--pp-font": FONTS[p.font][1], "--pp-size": `${size}pt`, "--pp-line": String(p.large ? Math.max(p.line, 1.6) : p.line), "--pp-spacing": `${p.spacing}em`, "--pp-paper": PAPERS[p.paper][1], "--pp-align": p.left ? "left" : "start", "--pp-style": p.noItalic ? "normal" : "italic" };
}
export const isDyslexiaPreset = (prefs) => { const p = cleanPrint(prefs); return Object.keys(DYSLEXIA_PRESET).every((k) => p[k] === DYSLEXIA_PRESET[k]); };
