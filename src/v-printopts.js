// The "Print options" panel above every printable sheet. Choices are saved on this device and applied to the sheet as CSS custom
// properties, so what you see is what prints. Includes a dyslexia-friendly preset and a large-print switch.
import { ctx } from "./ctx.js";
import { h, put, field } from "./ui.js";
import { FONTS, PAPERS, PRINT_DEFAULT, DYSLEXIA_PRESET, cleanPrint, printVars, isDyslexiaPreset } from "./printprefs.js";

export const applyPrint = (el) => { const p = cleanPrint(ctx.data.prefs.print); for (const [k, v] of Object.entries(printVars(p))) el.style.setProperty(k, v); el.classList.toggle("pp-left", p.left); el.classList.toggle("pp-noital", p.noItalic); el.classList.toggle("pp-large", p.large); };
export function printOptions(sheet) {
  const box = h("details", { class: "card printopts noprint" }); const set = (patch, say) => { ctx.data.prefs.print = cleanPrint({ ...ctx.data.prefs.print, ...patch }); ctx.commit(ctx.data); applyPrint(sheet); if (say) ctx.say(say); };
  function paint() {
    const p = cleanPrint(ctx.data.prefs.print); const sel = (id, label, obj, val, key) => field({ id, label, type: "select", options: Object.entries(obj).map(([k, v]) => [k, v[0]]), value: val, onchange: (e) => set({ [key]: e.target.value }) });
    put(box, h("summary", {}, h("span", { class: "h2like" }, "Print options")), h("p", { class: "muted small" }, "Make this sheet easier to read. Saved on this device and used for paper quizzes, answer sheets and mark schemes."),
      h("div", { class: "actions" }, h("button", { class: "btn small", type: "button", "aria-pressed": String(isDyslexiaPreset(p)), onclick: () => { set(DYSLEXIA_PRESET, "Dyslexia-friendly preset applied."); paint(); box.querySelector("summary")?.focus(); } }, "Dyslexia-friendly preset"), h("button", { class: "btn ghost small", type: "button", onclick: () => { set(PRINT_DEFAULT, "Print options reset."); paint(); } }, "Reset to standard")),
      h("div", { class: "grid3" }, sel("po-font", "Font", FONTS, p.font, "font"), field({ id: "po-size", label: "Text size (points)", type: "number", min: 9, max: 28, step: 1, value: p.size, onchange: (e) => set({ size: e.target.value }) }), field({ id: "po-line", label: "Line spacing", type: "number", min: 1.2, max: 2.4, step: 0.1, value: p.line, onchange: (e) => set({ line: e.target.value }) }),
        field({ id: "po-sp", label: "Letter spacing (em)", type: "number", min: 0, max: 0.16, step: 0.02, value: p.spacing, hint: "0 to 0.16", onchange: (e) => set({ spacing: e.target.value }) }), sel("po-paper", "Paper tint", PAPERS, p.paper, "paper")),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: p.large, onchange: (e) => set({ large: e.target.checked }, e.target.checked ? "Large print on." : "Large print off.") }), "Large print (adds 6 points to the text size)"),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: p.left, onchange: (e) => set({ left: e.target.checked }) }), "Always left-aligned"), h("label", { class: "check" }, h("input", { type: "checkbox", checked: p.noItalic, onchange: (e) => set({ noItalic: e.target.checked }) }), "No italics"),
      h("p", { class: "muted small" }, "Tinted paper shows on screen and prints as chosen in Chrome and Edge. In other browsers, turn on Background graphics in the print dialogue."));
  }
  paint(); return box;
}
