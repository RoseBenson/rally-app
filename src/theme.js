// Themes. Midnight is the play look, Lights up is a very large, pure-contrast look for projectors, Calm is a light look for homework.
export const THEMES = { midnight: "Midnight", lights: "Lights up", calm: "Calm" };
export const THEME_HELP = { midnight: "Deep violet with bright accents. The default.", lights: "Pure black and white, very large type. For projectors and whole-class screens.", calm: "A light, quiet look for homework and solo revision." };
const KEY = "rally.theme";
export const getTheme = () => { try { const t = localStorage.getItem(KEY); return t in THEMES ? t : "midnight"; } catch { return "midnight"; } };
export function setTheme(t) { if (!(t in THEMES)) t = "midnight"; try { localStorage.setItem(KEY, t); } catch { /* lasts for this visit */ } document.documentElement.dataset.theme = t; const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = { midnight: "#1a1033", lights: "#000000", calm: "#f5f3fb" }[t]; }
export const applyTheme = () => setTheme(getTheme());
