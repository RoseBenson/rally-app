// Dialogs: a small accessible modal helper, the command palette (Ctrl or Cmd + K), the keyboard shortcuts help ("?") and the first-run tour.
// Each traps focus, closes with Escape and gives focus back to where it came from. The page behind is made inert while one is open.
import { h, put } from "./ui.js";
import { ctx } from "./ctx.js";

let open = null; const BEHIND = "header.top, main, footer.foot, nav.dock, .skip";
/** Opens a modal. `build(close)` returns the content. Returns the close function. */
export function modal(label, build, { wide = false } = {}) {
  if (open) open.close(); const from = document.activeElement; const back = h("div", { class: "modal-back" }); const box = h("div", { class: `modal${wide ? " wide" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": label });
  const close = () => { document.removeEventListener("keydown", onKey, true); back.remove(); for (const el of document.querySelectorAll(BEHIND)) el.removeAttribute("inert"); open = null; if (from?.isConnected) from.focus(); };
  const focusables = () => [...box.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((e) => !e.closest("[hidden]"));
  function onKey(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === "Tab") { const f = focusables(); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } else if (!box.contains(document.activeElement)) { e.preventDefault(); a.focus(); } } }
  box.append(build(close)); back.append(box); back.addEventListener("mousedown", (e) => { if (e.target === back) close(); }); document.body.append(back);
  for (const el of document.querySelectorAll(BEHIND)) el.setAttribute("inert", ""); document.addEventListener("keydown", onKey, true); open = { close };
  (box.querySelector("[data-first]") ?? focusables()[0] ?? box).focus(); return close;
}
export const isOpen = () => !!open;
export const closeAny = () => open?.close();

export const SHORTCUTS = [["Ctrl or Cmd + K", "Open the command palette: jump anywhere or start something"], ["?", "Show this list of shortcuts"], ["g then h", "Go to Home"], ["g then q", "Go to My quizzes"], ["g then b", "Go to the question bank"], ["g then r", "Go to Revise"], ["g then c", "Go to Class"], ["g then i", "Go to Insights"], ["Esc", "Close a dialogue"],
  ["Answering a question", "Press 1 to 6 or A to F to pick a choice. Enter checks a typed answer."], ["Team games", "Team 1 uses 1 to 6, team 2 Q to Y, team 3 A to H, team 4 Z to N. In team buzz, the Oops, undo button or Ctrl or Cmd + Z takes back the last step. In the board, ladder, race and class goal, Z does."], ["Question editor", "Ctrl or Cmd + Z undoes, Ctrl or Cmd + Shift + Z or Y redoes."], ["Pictures with pins", "Arrow keys move the cross, Shift makes bigger steps, Enter or Space places the pin."]];
export function showShortcuts() {
  return modal("Keyboard shortcuts", (close) => h("div", {}, h("h2", { "data-first": "", tabindex: "-1" }, "Keyboard shortcuts"), h("dl", { class: "keylist" }, ...SHORTCUTS.map(([k, d]) => h("div", {}, h("dt", {}, k), h("dd", {}, d)))), h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: close }, "Close"))));
}
/** commands: [{ label, hint, run }]. Matches when every typed word appears in the label or hint. */
export function openPalette(commands) {
  return modal("Command palette", (close) => {
    let results = commands.slice(0, 10), at = 0; const list = h("ul", { id: "pal-list", class: "plain pal-list", role: "listbox", "aria-label": "Matching commands" }); const status = h("p", { class: "sr", role: "status" });
    const input = h("input", { id: "pal-in", type: "text", role: "combobox", "aria-expanded": "true", "aria-controls": "pal-list", "aria-autocomplete": "list", "aria-label": "Type to find a page or action", placeholder: "Type to find a page, quiz or action", autocomplete: "off", "data-first": "" });
    const choose = (c) => { close(); c.run(); };
    function paint() {
      put(list, ...results.map((c, i) => h("li", { id: `pal-${i}`, role: "option", class: i === at ? "on" : "", "aria-selected": String(i === at), onmousedown: (e) => { e.preventDefault(); choose(c); } }, h("span", {}, c.label), c.hint ? h("span", { class: "muted small" }, c.hint) : null)));
      input.setAttribute("aria-activedescendant", results.length ? `pal-${at}` : ""); status.textContent = results.length ? `${results.length} ${results.length === 1 ? "match" : "matches"}` : "No matches"; list.children[at]?.scrollIntoView?.({ block: "nearest" });
    }
    input.addEventListener("input", () => { results = filterCommands(commands, input.value); at = 0; paint(); });
    input.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); at = Math.min(results.length - 1, at + 1); paint(); } else if (e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, at - 1); paint(); } else if (e.key === "Enter" && results[at]) { e.preventDefault(); choose(results[at]); } });
    paint(); return h("div", {}, h("h2", { class: "sr" }, "Command palette"), input, status, list, h("p", { class: "muted small" }, "Up and down to choose, Enter to go, Esc to close."));
  });
}
/** every typed word must appear in the label or hint; labels that start with the first word rank higher */
export function filterCommands(commands, text, limit = 12) {
  const t = String(text).toLowerCase().split(/\s+/).filter(Boolean); if (!t.length) return commands.slice(0, 10);
  return commands.map((c, i) => ({ c, i, s: (c.label.toLowerCase().startsWith(t[0]) ? 0 : 1) })).filter(({ c }) => t.every((w) => `${c.label} ${c.hint ?? ""}`.toLowerCase().includes(w))).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, limit).map((x) => x.c);
}

export const TOUR = [
  ["Welcome to Rally", "A quiz and revision game builder for teachers and pupils. Everything is made and kept on this device, nothing is uploaded, and the helpful parts use built-in rules rather than generative AI. This tour takes about a minute and you can skip it at any time."],
  ["Build and check", "Build a quiz with eleven kinds of question, from multiple choice to labelling a diagram. The question checker flags weak items, such as near-identical answers or a right answer that is much longer than the rest, and offers one-click fixes you can undo."],
  ["Play it your way", "Team buzz, a category board, a ladder with lifelines, a race, a class goal, bingo with printed cards, pass the device, paper cards or homework with a link. All of them work on one shared screen, from the keyboard, and with a projector theme."],
  ["Practise and revise", "Pupils can use flashcards, learn mode (recognise, then type, then mastered), a seeded test, or the retrieval starter: five questions from past quizzes, picked by spaced-repetition rules, to open a lesson."],
  ["Insights, print and keep safe", "Item analysis, common wrong answers and suggested groups show where to reteach. Print papers with A and B variants, a mark scheme and a dyslexia-friendly option. Back up from You. Press ? for shortcuts, or Ctrl or Cmd + K to jump anywhere. You can replay this tour from About."],
];
export const TOUR_KEY = "rally.tour";
export const tourSeen = () => { try { return !!localStorage.getItem(TOUR_KEY); } catch { return true; } };
export const markTour = () => { try { localStorage.setItem(TOUR_KEY, "done"); } catch { /* ignore */ } };
export function startTour() {
  let i = 0;
  return modal("Tour of Rally", (close) => {
    const body = h("div", {}); const finish = () => { markTour(); close(); };
    function paint() {
      const [t, p] = TOUR[i]; put(body, h("p", { class: "eyebrow" }, `Step ${i + 1} of ${TOUR.length}`), h("h2", { id: "tour-h", tabindex: "-1" }, t), h("p", {}, p),
        h("div", { class: "actions" }, i > 0 ? h("button", { class: "btn ghost", type: "button", onclick: () => { i--; paint(); document.getElementById("tour-h")?.focus(); } }, "Back") : null, i < TOUR.length - 1 ? h("button", { class: "btn", type: "button", "data-first": "", onclick: () => { i++; paint(); document.getElementById("tour-h")?.focus(); } }, "Next") : h("button", { class: "btn", type: "button", "data-first": "", onclick: finish }, "Finish"), h("button", { class: "linkbtn", type: "button", onclick: finish }, "Skip the tour")));
      ctx.say(`Tour step ${i + 1} of ${TOUR.length}: ${t}.`);
    }
    paint(); return body;
  });
}
