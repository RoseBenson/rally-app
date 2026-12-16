// The classroom side: classes of pupils (known by initials or nicknames), printable answer cards, the fast "enter answers"
// screen for card games, the gradebook for homework result codes, and insights with a printable class report.
import { ctx } from "./ctx.js";
import { h, put, icon, svg, field, notice, plural, bar, download, slug, errorSummary } from "./ui.js";
import { cleanClass, LIMITS as CL, cleanAccess } from "./core.js";
import { cardGrid, MAX_PUPILS, parseEntries, applyEntries } from "./cards.js";
import { isChoice, choiceLabels, choiceCorrect, topicOf, maxPoints, expectedText, LETTERS, SHAPE_NAMES } from "./quiz.js";
import { fingerprint, decodeResult, findCodes, codeKey, cleanInitials, questionStats, reteach, needsHelp, classAverage, distribution, trend, latestPerPupil, percent } from "./results.js";
import { makeId, today, csvCell, oneLine } from "./util.js";
import { notFound } from "./v-play.js";
import { itemAnalysis, misconceptions, interventionGroups, pupilMastery, pupilsIn } from "./analysis.js";
import { shapeIcon } from "./ui.js";

function accessPresets(c) {
  const set = (pid, patch) => { const cls = { ...c, pupils: c.pupils.map((p) => (p.id === pid ? { ...p, access: { ...cleanAccess(p.access), ...patch } } : p)) }; ctx.commit({ ...ctx.data, classes: ctx.data.classes.map((x) => (x.id === c.id ? cls : x)) }); ctx.say("Saved."); };
  return h("details", { class: "card access" }, h("summary", {}, "Access presets for each pupil"), h("p", { class: "muted" }, "Extra time, no timers, dyslexia-friendly text, colour-blind-safe symbols and read aloud. A preset is kept here with the pupil. To use one, apply it on the device that pupil will use."),
    ...c.pupils.map((p) => { const a = cleanAccess(p.access); return h("fieldset", { class: "accrow" }, h("legend", {}, p.name),
      h("label", { class: "field inline" }, h("span", {}, "Time"), h("select", { "aria-label": `${p.name}: time`, onchange: (e) => set(p.id, { time: e.target.value }) }, ...[["normal", "Normal"], ["extended", "Extra time"], ["off", "No timers"]].map(([v, l]) => h("option", { value: v, selected: v === a.time }, l)))),
      ...[["dyslexia", "Dyslexia-friendly"], ["symbols", "Safe symbols"], ["speech", "Read aloud"]].map(([k, l]) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: a[k], "aria-label": `${p.name}: ${l}`, onchange: (e) => set(p.id, { [k]: e.target.checked }) }), l)),
      h("button", { class: "btn ghost small", type: "button", onclick: () => { ctx.commit({ ...ctx.data, settings: { ...ctx.data.settings, access: cleanAccess(p.access) } }); ctx.applyAccess?.(); ctx.say(`${p.name}'s preset is on for this device.`); } }, "Use on this device")); }));
}
const saveClass = (c) => { const list = ctx.data.classes.some((x) => x.id === c.id) ? ctx.data.classes.map((x) => (x.id === c.id ? c : x)) : [...ctx.data.classes, c]; ctx.commit({ ...ctx.data, classes: list }); return c; };
const linesToPupils = (text, existing = []) => { const names = text.split(/\r?\n/).map((s) => oneLine(s, 30)).filter(Boolean).slice(0, CL.pupils); const pool = [...existing]; return names.map((name) => { const i = pool.findIndex((p) => p.name === name); const p = i >= 0 ? pool.splice(i, 1)[0] : null; return { id: p?.id ?? makeId(), name }; }); };

// ---- classes ----
export function viewClasses() {
  const box = h("div", { class: "view" }); const st = { name: "", pupils: "" }; let errors = {};
  function paint() {
    const form = h("form", { class: "card", novalidate: true, onsubmit: (e) => { e.preventDefault(); errors = {}; if (!st.name.trim()) errors.cname = "Give the class a name."; if (Object.keys(errors).length) { paint(); box.querySelector("#err-summary")?.focus(); return; } const c = saveClass({ id: makeId(), name: oneLine(st.name, 40), pupils: linesToPupils(st.pupils) }); ctx.say("Class created."); ctx.go(`#/class/${c.id}`); } },
      h("h2", {}, "New class"), errorSummary(errors, box), field({ id: "cname", label: "Class name", value: st.name, required: true, max: 40, oninput: (e) => (st.name = e.target.value) }, errors),
      field({ id: "cpupils", label: "Pupils (optional, one per line)", type: "textarea", rows: 5, value: st.pupils, hint: "Please use initials or nicknames, not full names. The order sets the number on each answer card.", oninput: (e) => (st.pupils = e.target.value) }), h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Create class")));
    put(box, h("h1", { tabindex: "-1" }, "Classes"), h("p", { class: "lede" }, "A class is just a list of names so results can be matched to pupils. It never leaves this device."),
      ctx.data.classes.length ? h("ul", { class: "quizgrid" }, ...ctx.data.classes.map((c) => h("li", { class: "quizcard" }, h("a", { class: "qc-link", href: `#/class/${c.id}` }, h("span", { class: "qc-title" }, c.name), h("span", { class: "qc-meta" }, plural(c.pupils.length, "pupil"))), h("div", { class: "qc-foot" }, c.id === "ex-class" ? h("span", { class: "chip" }, "example") : null)))) : null,
      form, h("div", { class: "actions" }, h("a", { class: "btn ghost", href: "#/gradebook" }, icon("insights"), "Gradebook for homework codes")));
  }
  paint(); return box;
}
export function viewClass(id) {
  const box = h("div", { class: "view" }); const c = ctx.data.classes.find((x) => x.id === id); if (!c) return notFound(box, "That class is not here.", "#/classes", "All classes");
  const st = { name: c.name, text: c.pupils.map((p) => p.name).join("\n"), quiz: ctx.data.quizzes.find((q) => q.questions.some(isChoice))?.id ?? "" };
  const withResults = ctx.data.quizzes.filter((q) => ctx.data.results.some((r) => r.quizId === q.id && r.classId === c.id));
  put(box, h("a", { class: "btn ghost small", href: "#/classes" }, icon("left"), "All classes"), h("h1", { tabindex: "-1" }, c.name), h("p", { class: "lede" }, `${plural(c.pupils.length, "pupil")}. Pupil numbers (used on the answer cards) follow the order below.`),
    h("section", { class: "card", "aria-labelledby": "cc" }, h("h2", { id: "cc" }, "Run a card game"), h("p", { class: "muted" }, "Print a card for each pupil, hold up the question on screen, and type what you see."),
      h("div", { class: "actions" }, h("a", { class: "btn", href: `#/class/${c.id}/cards` }, icon("print"), "Print the answer cards")),
      ctx.data.quizzes.some((q) => q.questions.some(isChoice)) ? h("div", { class: "row wrap" }, h("div", { class: "field narrow" }, h("label", { for: "eq" }, "Enter answers for"), h("select", { id: "eq", onchange: (e) => (st.quiz = e.target.value) }, ...ctx.data.quizzes.filter((q) => q.questions.some(isChoice)).map((q) => h("option", { value: q.id }, q.title)))), h("button", { class: "btn", type: "button", onclick: () => ctx.go(`#/class/${c.id}/enter/${st.quiz}`), disabled: !c.pupils.length }, icon("pencil"), "Enter answers")) : h("p", { class: "muted" }, "Card games need a quiz with multiple choice or true/false questions.")),
    withResults.length ? h("section", { class: "card", "aria-labelledby": "cr" }, h("h2", { id: "cr" }, "Results for this class"), h("ul", { class: "linklist" }, ...withResults.map((q) => h("li", {}, h("a", { href: `#/insights/${q.id}/${c.id}` }, q.title), h("span", { class: "muted" }, ` ${plural(ctx.data.results.filter((r) => r.quizId === q.id && r.classId === c.id).length, "result")}`))))) : null,
    c.pupils.length ? h("section", { class: "card", "aria-labelledby": "ct" }, h("h2", { id: "ct" }, "Class tools"), h("p", { class: "muted" }, "A fair random picker and a team maker that can keep chosen pupils apart."), h("div", { class: "actions" }, h("a", { class: "btn", href: `#/class/${c.id}/tools` }, icon("users"), "Picker and teams"))) : null,
    c.pupils.length ? accessPresets(c) : null,
    h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); saveClass({ ...c, name: oneLine(st.name, 40) || c.name, pupils: linesToPupils(st.text, c.pupils) }); ctx.say("Class saved."); ctx.refresh(); } }, h("h2", {}, "Edit the class"), field({ id: "cname", label: "Class name", value: st.name, max: 40, oninput: (e) => (st.name = e.target.value) }),
      field({ id: "cpupils", label: "Pupils, one per line", type: "textarea", rows: Math.min(14, Math.max(5, c.pupils.length + 1)), value: st.text, hint: `Initials or nicknames only. Up to ${MAX_PUPILS} pupils. Moving a name changes its card number, so reprint the cards after a reorder.`, oninput: (e) => (st.text = e.target.value) }),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Save"), h("button", { class: "btn ghost danger", type: "button", onclick: () => { if (confirm(`Delete the class "${c.name}"? Its results stay in the gradebook.`)) { ctx.commit({ ...ctx.data, classes: ctx.data.classes.filter((x) => x.id !== c.id) }); ctx.say("Class deleted."); ctx.go("#/classes"); } } }, icon("trash"), "Delete class"))));
  return box;
}

// ---- the paper cards ----
export function cardSvg(n, label) {
  const g = cardGrid(n); const S = 22, O = 45; const kids = [svg("rect", { x: 3, y: 3, width: 194, height: 194, rx: 10, fill: "#fff", stroke: "#000", "stroke-width": 4 })];
  g.forEach((row, y) => row.forEach((v, x) => { if (v) kids.push(svg("rect", { x: O + x * S, y: O + y * S, width: S, height: S, fill: "#000" })); }));
  kids.push(svg("rect", { x: O, y: O, width: S * 5, height: S * 5, fill: "none", stroke: "#000", "stroke-width": 1.5 }));
  [["A", 100, 30, 0], ["B", 170, 100, 90], ["C", 100, 170, 180], ["D", 30, 100, -90]].forEach(([l, x, y, r]) => kids.push(svg("text", { x, y, "text-anchor": "middle", "dominant-baseline": "central", "font-size": 28, "font-weight": 900, "font-family": "Arial, Helvetica, sans-serif", fill: "#000", transform: `rotate(${r} ${x} ${y})` }, l)));
  [[16, 18, 0], [184, 18, 90], [184, 182, 180], [16, 182, -90]].forEach(([x, y, r]) => kids.push(svg("text", { x, y, "text-anchor": "middle", "dominant-baseline": "central", "font-size": 13, "font-weight": 700, "font-family": "Arial, Helvetica, sans-serif", fill: "#000", transform: `rotate(${r} ${x} ${y})` }, String(n))));
  return svg("svg", { viewBox: "0 0 200 200", class: "cardsvg", role: "img", "aria-label": `Answer card ${n}${label ? " for " + label : ""}. Hold it with your answer letter at the top.` }, ...kids);
}
export function viewCardsPrint(classId) {
  const box = h("div", { class: "view" }); const c = ctx.data.classes.find((x) => x.id === classId); if (!c) return notFound(box, "That class is not here.", "#/classes", "All classes");
  const st = { names: false }; const sheet = h("div", { class: "cards" });
  const paint = () => put(sheet, ...c.pupils.slice(0, MAX_PUPILS).map((p, i) => h("figure", { class: "cardfig" }, cardSvg(i + 1, p.name), h("figcaption", {}, h("strong", {}, `No. ${i + 1}`), st.names ? ` ${p.name}` : ""))));
  put(box, h("div", { class: "noprint" }, h("a", { class: "btn ghost small", href: `#/class/${c.id}` }, icon("left"), c.name), h("h1", { tabindex: "-1" }, "Answer cards: ", h("em", {}, c.name)),
    h("p", { class: "lede" }, "Print these on card, one per pupil. Pupils hold their card so the letter of their answer is at the top: A at the top as printed, B turned a quarter to the left, C upside down, D a quarter to the right. For true/false, A is True and B is False. Each pattern is different, and one corner is always empty, so you can tell who is who and which way up."),
    h("div", { class: "card" }, h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => { st.names = e.target.checked; paint(); } }), "Print names under the numbers (leave this off if the cards will be left around)"), h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print"), "Print the cards")))), c.pupils.length ? sheet : notice("soft", "This class has no pupils yet."));
  paint(); return box;
}
export function viewCardsStart(quizId) {
  const box = h("div", { class: "view" }); const quiz = ctx.data.quizzes.find((q) => q.id === quizId); if (!quiz) return notFound(box, "That quiz is not here.");
  const cq = quiz.questions.filter(isChoice).length; const st = { cls: ctx.data.classes[0]?.id ?? "" };
  put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back to the quiz"), h("h1", { tabindex: "-1" }, "Paper cards"), h("p", { class: "lede" }, `${quiz.title}. Project each question, pupils hold up their cards, and you type what you see. It works for the ${plural(cq, "multiple choice or true/false question")} in this quiz${cq < quiz.questions.length ? "; the others are skipped" : ""}.`),
    !cq ? notice("soft", "This quiz has no multiple choice or true/false questions, so it cannot be run with cards.") : !ctx.data.classes.length ? h("div", { class: "card" }, h("p", {}, "You need a class first, so each card has a number."), h("a", { class: "btn", href: "#/classes" }, "Make a class")) :
      h("div", { class: "card" }, h("div", { class: "field narrow" }, h("label", { for: "cls" }, "Class"), h("select", { id: "cls", onchange: (e) => (st.cls = e.target.value) }, ...ctx.data.classes.map((c) => h("option", { value: c.id }, `${c.name} (${c.pupils.length})`)))),
        h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => ctx.go(`#/class/${st.cls}/enter/${quiz.id}`) }, icon("pencil"), "Enter answers"), h("button", { class: "btn ghost", type: "button", onclick: () => ctx.go(`#/class/${st.cls}/cards`) }, icon("print"), "Print the cards"))));
  return box;
}

// ---- entering what you see ----
export function viewEnter(classId, quizId) {
  const box = h("div", { class: "view" }); const c = ctx.data.classes.find((x) => x.id === classId), quiz = ctx.data.quizzes.find((q) => q.id === quizId);
  if (!c || !quiz) return notFound(box, "That class or quiz is not here.", "#/classes", "All classes");
  const items = quiz.questions.map((q, idx) => ({ q, idx })).filter((x) => isChoice(x.q)); if (!items.length) return notFound(box, "This quiz has no multiple choice or true/false questions.", `#/quiz/${quiz.id}`, "Back to the quiz");
  document.body.classList.add("playing"); const answers = items.map(() => ({})); let qi = 0, revealed = false; const letters = (q) => LETTERS.slice(0, choiceLabels(q).length).join("");
  const status = h("p", { class: "hint", role: "status", "aria-live": "polite" }); const gridBox = h("div", { class: "pgrid" }); const tally = h("div", { class: "tally" }); let input;
  function paintGrid() {
    const { q } = items[qi]; const right = LETTERS[choiceCorrect(q)];
    put(gridBox, ...c.pupils.map((p, i) => { const a = answers[qi][i + 1]; const mark = revealed && a ? (a === right ? "right" : "wrong") : ""; return h("div", { class: "pchip " + (a ? "has " : "") + mark }, h("span", { class: "pn" }, String(i + 1)), h("span", { class: "pname" }, p.name), h("span", { class: "pl" }, a ?? "–", mark ? h("span", { class: "sr" }, mark === "right" ? " (right)" : " (wrong)") : null)); }));
    const labels = choiceLabels(q); const counts = labels.map((_, i) => Object.values(answers[qi]).filter((l) => l === LETTERS[i]).length); const maxc = Math.max(1, ...counts);
    put(tally, ...labels.map((l, i) => h("div", { class: "tl-row" + (revealed && i === choiceCorrect(q) ? " right" : "") }, h("span", { class: "tl-l" }, shapeIcon(i, "shape sm"), LETTERS[i]), h("div", { class: "bar" }, h("span", { class: "bar-in", style: `width:${(counts[i] / maxc) * 100}%` })), h("span", { class: "tl-n" }, `${counts[i]}`))));
    const done = Object.keys(answers[qi]).length; status.dataset.n = done;
  }
  function apply(text) { const q = items[qi].q; const { entries, problems } = parseEntries(text, { maxPupil: c.pupils.length, letters: letters(q) }); if (entries.length) { answers[qi] = applyEntries(answers[qi], entries); status.textContent = `Entered ${entries.map((e) => `${e.pupil}${e.letter}`).join(" ")}. ${Object.keys(answers[qi]).length} of ${c.pupils.length} in.`; } if (problems.length) status.textContent = `Could not read: ${problems.join(" ")}. Type a pupil number then a letter, like 7b.`; paintGrid(); }
  function finish() {
    const results = []; c.pupils.forEach((p, i) => { const n = i + 1; if (!answers.some((a) => a[n])) return; let score = 0, max = 0; const outcomes = new Array(quiz.questions.length).fill("-"); const wrong = {};
      items.forEach(({ q, idx }, k) => { const l = answers[k][n]; if (!l) return; max += q.points; const li = LETTERS.indexOf(l); if (li === choiceCorrect(q)) { score += q.points; outcomes[idx] = "1"; } else { outcomes[idx] = "0"; wrong[idx] = choiceLabels(q)[li] ?? ""; } });
      results.push({ id: makeId(), quizId: quiz.id, classId: c.id, pupilId: p.id, who: p.name, date: today(), mode: "cards", score, max, outcomes: outcomes.join(""), wrong, code: "" }); });
    if (!results.length) { status.textContent = "No answers have been entered yet."; input.focus(); return; }
    const days = [...new Set([...ctx.data.days, today()])]; ctx.commit({ ...ctx.data, results: [...ctx.data.results, ...results].slice(-20000), days }); ctx.say(`Saved results for ${plural(results.length, "pupil")}.`); ctx.go(`#/insights/${quiz.id}/${c.id}`);
  }
  function paint() {
    const { q } = items[qi]; const labels = choiceLabels(q); const last = qi === items.length - 1; revealed = revealed && true;
    input = h("input", { id: "entry", type: "text", class: "bigin", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-describedby": "entry-h", "aria-label": "Type pupil number then letter, for example 7b", oninput: () => { const v = input.value; const m = /^([\s\S]*[a-fA-F])([^a-fA-F]*)$/.exec(v); if (m) { apply(m[1]); input.value = m[2].replace(/[^\d\s]/g, "").trimStart(); } } });
    put(box, h("div", { class: "playbar" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Leave"), h("span", { class: "pscore" }, `${c.name}: question ${qi + 1} of ${items.length}`)), h("h1", { class: "sr" }, `Enter answers: ${quiz.title}`),
      h("div", { class: "hostq" }, h("h2", { class: "qprompt xl", tabindex: "-1" }, q.prompt), h("div", { class: "tiles host n" + labels.length, role: "list", "aria-label": "Answer choices" }, ...labels.map((l, i) => h("div", { class: "tile static" + (revealed ? (i === choiceCorrect(q) ? " right" : " dim") : ""), role: "listitem", "data-i": i }, shapeIcon(i), h("span", { class: "tl" }, LETTERS[i]), h("span", { class: "tt" }, l))))),
      h("form", { class: "card entrycard", onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) { apply(input.value + " "); input.value = ""; return; } if (last) finish(); else go(1); } },
        h("label", { for: "entry" }, "Pupil number, then their letter"), h("p", { class: "hint", id: "entry-h" }, `Type like 7b or 12 d. Each answer saves as you type its letter. Type it again to correct it. Press Enter on an empty box for the next question. Valid letters: ${letters(q)}.`), input, status,
        h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", disabled: qi === 0, onclick: () => go(-1) }, icon("left"), "Previous"), h("button", { class: "btn", type: "button", "aria-pressed": String(revealed), onclick: () => { revealed = !revealed; paint(); box.querySelector("#entry").focus(); ctx.say(revealed ? `The answer is ${LETTERS[choiceCorrect(q)]}.` : "Answer hidden."); } }, revealed ? "Hide the answer" : "Show the answer"),
          last ? h("button", { class: "btn good", type: "button", onclick: finish }, icon("check"), "Finish and save") : h("button", { class: "btn", type: "button", onclick: () => go(1) }, "Next", icon("right")))),
      revealed ? h("p", { class: "fb-answer", role: "status" }, "The answer: ", h("strong", {}, expectedText(q)), q.explain ? ` ${q.explain}` : "") : null, tally, h("h3", {}, "Who has answered"), gridBox);
    paintGrid(); input.focus();
  }
  function go(d) { qi = Math.max(0, Math.min(items.length - 1, qi + d)); revealed = false; paint(); window.scrollTo(0, 0); ctx.say(`Question ${qi + 1} of ${items.length}.`); }
  paint(); return box;
}

// ---- gradebook ----
export function viewGradebook() {
  const box = h("div", { class: "view" }); const st = { text: "", cls: "", quiz: "", msgs: [] }; const resultsBox = h("div"); const msgBox = h("div", { "aria-live": "polite" });
  function add() {
    const codes = findCodes(st.text); const msgs = []; const cls = ctx.data.classes.find((x) => x.id === st.cls); const have = ctx.data.results; const newRes = []; const seen = new Set();
    if (!codes.length) msgs.push(["bad", "No result codes were found in that text. They start with R1-."]);
    for (const code of codes) {
      const r = decodeResult(code); if (!r.ok) { msgs.push(["bad", `${code}: ${r.error}`]); continue; }
      const quiz = ctx.data.quizzes.find((q) => fingerprint(q.id) === r.fp); if (!quiz) { msgs.push(["bad", `${code}: no quiz here matches this code. Open the quiz in Rally on this device first (import its file, or create it from the same link).`]); continue; }
      if (r.n !== quiz.questions.length) { msgs.push(["bad", `${code}: made from a different version of "${quiz.title}" (${r.n} questions, now ${quiz.questions.length}).`]); continue; }
      const key = codeKey(r); if (seen.has(key) || have.some((x) => x.quizId === quiz.id && x.code === key)) { msgs.push(["soft", `${r.initials} on "${quiz.title}" was already added. (Two pupils with the same initials and identical answers look the same: ask one to add a number.)`]); continue; } seen.add(key);
      const p = cls?.pupils.find((x) => x.name.toUpperCase() === r.initials || cleanInitials(x.name) === r.initials); let max = 0; [...r.outcomes].forEach((o, i) => { if (o !== "-") max += quiz.questions[i].points; });
      newRes.push({ id: makeId(), quizId: quiz.id, classId: cls?.id ?? "", pupilId: p?.id ?? "", who: p?.name ?? r.initials, date: today(), mode: "homework", score: Math.min(r.score, max), max, outcomes: r.outcomes, wrong: {}, code: key });
      msgs.push(["good", `${p?.name ?? r.initials}: ${quiz.title}, ${max ? Math.round((Math.min(r.score, max) / max) * 100) : 0}%.${cls && !p ? " (Not in the chosen class, so added by initials.)" : ""}`]);
    }
    if (newRes.length) ctx.commit({ ...ctx.data, results: [...ctx.data.results, ...newRes].slice(-20000) });
    st.msgs = msgs; paintMsgs(); paintResults(); if (newRes.length) { st.text = ""; box.querySelector("#codes").value = ""; ctx.say(`${plural(newRes.length, "result")} added.`); }
  }
  function paintMsgs() { put(msgBox, st.msgs.length ? h("ul", { class: "msglist" }, ...st.msgs.slice(0, 60).map(([k, m]) => h("li", { class: "notice " + k, role: k === "bad" ? "alert" : false }, m))) : null); }
  function paintResults() {
    const quizzes = ctx.data.quizzes.filter((q) => ctx.data.results.some((r) => r.quizId === q.id)); if (!st.quiz || !quizzes.some((q) => q.id === st.quiz)) st.quiz = quizzes[0]?.id ?? "";
    const quiz = quizzes.find((q) => q.id === st.quiz); if (!quiz) return put(resultsBox, h("p", { class: "notice soft" }, "No results yet. Add codes above, or run a card game."));
    let rs = latestPerPupil(ctx.data.results.filter((r) => r.quizId === quiz.id && (!st.cls || r.classId === st.cls))).sort((a, b) => a.who.localeCompare(b.who));
    const exportCsv = () => { const head = ["Pupil", "Date", "Mode", "Score", "Max", "Percent", ...quiz.questions.map((_, i) => "Q" + (i + 1))]; const rows = rs.map((r) => [r.who, r.date, r.mode, r.score, r.max, percent(r), ...[...r.outcomes].map((o) => (o === "1" ? "right" : o === "p" ? "partly" : o === "0" ? "wrong" : "")).concat([])]); download(`${slug(quiz.title)}-gradebook.csv`, [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n", "text/csv"); ctx.say("Gradebook downloaded."); };
    put(resultsBox, h("div", { class: "row wrap" }, h("div", { class: "field narrow" }, h("label", { for: "gq" }, "Quiz"), h("select", { id: "gq", onchange: (e) => { st.quiz = e.target.value; paintResults(); } }, ...quizzes.map((q) => h("option", { value: q.id, selected: q.id === st.quiz }, q.title)))),
      ctx.data.classes.length ? h("div", { class: "field narrow" }, h("label", { for: "gc" }, "Class"), h("select", { id: "gc", onchange: (e) => { st.cls = e.target.value; paintResults(); } }, h("option", { value: "" }, "Everyone"), ...ctx.data.classes.map((c) => h("option", { value: c.id, selected: c.id === st.cls }, c.name)))) : null),
      rs.length ? h("div", { class: "tablewrap", tabindex: "0", role: "region", "aria-label": "Gradebook table. Scrolls sideways on small screens." }, h("table", { class: "grid" }, h("caption", {}, `${quiz.title}: latest result for each pupil`), h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Pupil"), h("th", { scope: "col" }, "Score"), ...quiz.questions.map((_, i) => h("th", { scope: "col", class: "qn" }, `Q${i + 1}`)))),
        h("tbody", {}, ...rs.map((r) => h("tr", {}, h("th", { scope: "row" }, r.who, h("span", { class: "tiny muted" }, ` ${r.mode}`)), h("td", {}, h("strong", {}, `${percent(r)}%`), h("span", { class: "tiny muted" }, ` ${r.score}/${r.max}`)), ...[...r.outcomes].map((o) => h("td", { class: "oc o" + (o === "-" ? "n" : o) }, o === "1" ? h("span", {}, icon("check"), h("span", { class: "sr" }, "right")) : o === "0" ? h("span", {}, icon("x"), h("span", { class: "sr" }, "wrong")) : o === "p" ? h("span", {}, "½", h("span", { class: "sr" }, "partly")) : h("span", {}, "·", h("span", { class: "sr" }, "not answered")))))))) ) : h("p", { class: "muted" }, "No results for that choice yet."),
      h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: exportCsv, disabled: !rs.length }, icon("download"), "Download as CSV"), h("a", { class: "btn ghost", href: `#/insights/${quiz.id}${st.cls ? "/" + st.cls : ""}` }, icon("insights"), "Insights for this quiz")));
  }
  put(box, h("h1", { tabindex: "-1" }, "Gradebook"), h("p", { class: "lede" }, "Pupils who played from your link give you a result code. Paste any number of them here, together or one per line."),
    notice("soft", h("strong", {}, "Honest limit: "), "a result code has a check that catches typing slips and casual edits, but it is not secure. A determined pupil could make a code with a score they did not earn. Use it for revision and homework, not for anything that really counts."),
    h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); add(); } }, field({ id: "codes", label: "Result codes", type: "textarea", rows: 5, hint: "For example: R1-3H7QK-AB-0A-1F-…", spellcheck: false, oninput: (e) => (st.text = e.target.value) }),
      ctx.data.classes.length ? h("div", { class: "field narrow" }, h("label", { for: "gcls" }, "Match initials to this class (optional)"), h("select", { id: "gcls", onchange: (e) => { st.cls = e.target.value; paintResults(); } }, h("option", { value: "" }, "None"), ...ctx.data.classes.map((c) => h("option", { value: c.id }, c.name)))) : null, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Add to the gradebook"))), msgBox, h("section", { "aria-labelledby": "gh" }, h("h2", { id: "gh" }, "Results"), resultsBox));
  paintResults(); return box;
}

// ---- insights ----
/** item analysis, popular wrong answers, suggested groups, and one pupil's mastery. All fixed rules from the saved results; a prompt for judgement, not a verdict. */
function deeper(quiz, rs, qText) {
  const ia = itemAnalysis(quiz, rs); const mc = misconceptions(quiz, rs); const ig = interventionGroups(quiz, rs); const who = pupilsIn(rs);
  const pc = (x) => (x == null ? "n/a" : Math.round(x * 100) + "%"); const hold = h("div", { "aria-live": "polite" });
  const showPupil = (key) => { const label = who.find((p) => p.key === key)?.who ?? key; const m = pupilMastery(ctx.data.quizzes, ctx.data.results, key); put(hold, !key ? null : m.length ? h("ul", { class: "linklist" }, ...m.map((t) => h("li", {}, h("strong", {}, t.topic), ` latest ${t.latest}%`, t.series.length > 1 ? h("span", { class: "muted" }, `, ${t.change >= 0 ? "up" : "down"} ${Math.abs(t.change)} points since ${t.series[0].date}`) : null))) : h("p", { class: "muted" }, `Nothing recorded for ${label} yet.`)); };
  return h("section", { class: "card deeper", "aria-labelledby": "dl" }, h("h2", { id: "dl" }, "A deeper look"), h("p", { class: "muted" }, "Rule-based prompts for your judgement. They need a fair few results to say much, and they cannot see why a pupil answered as they did."),
    h("h3", {}, "Item analysis"), ia.enoughForDiscrimination ? null : h("p", { class: "muted" }, "With fewer than six pupils, the separation figure is not shown."),
    h("div", { class: "tablewrap", tabindex: "0", role: "region", "aria-label": "Item analysis table" }, h("table", {}, h("caption", { class: "sr" }, "Item analysis"), h("thead", {}, h("tr", {}, ...["Question", "Got it right", "Separates strong from weak", "Note"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, ...ia.items.map((it) => h("tr", {}, h("th", { scope: "row" }, `Q${it.index + 1}`), h("td", {}, pc(it.facility)), h("td", {}, it.discrimination == null ? "n/a" : it.discrimination.toFixed(2)), h("td", {}, it.flags.join(" ") || "Fine")))))),
    ...ia.items.filter((it) => it.distractors?.notes.length).map((it) => h("p", { class: "muted" }, `Q${it.index + 1}: ${it.distractors.notes.join(" ")}`)),
    h("h3", {}, "Common wrong answers"), mc.length ? h("ul", { class: "linklist" }, ...mc.slice(0, 6).map((m) => h("li", {}, h("strong", {}, `Q${m.index + 1}: "${m.text}"`), ` by ${m.count} pupils (${m.who.slice(0, 8).join(", ")}). `, h("span", { class: "muted" }, m.move)))) : h("p", { class: "muted" }, "No wrong answer was repeated by two or more pupils."),
    h("h3", {}, "Groups to reteach"), ig.enough ? (ig.groups.length ? h("ul", { class: "linklist" }, ...ig.groups.map((g) => h("li", {}, h("strong", {}, g.pupils.join(", ")), " ", h("span", { class: "muted" }, g.note)))) : h("p", { class: "muted" }, "Nobody missed the same hard questions, so no group stands out.")) : h("p", { class: "muted" }, "Needs results from at least three pupils."),
    who.length ? h("div", { class: "field narrow" }, h("label", { for: "pm" }, "One pupil's mastery by topic"), h("select", { id: "pm", onchange: (e) => showPupil(e.target.value) }, h("option", { value: "" }, "Choose a pupil"), ...who.map((p) => h("option", { value: p.key }, p.who)))) : null, hold,
    h("p", { class: "noprint" }, h("a", { class: "btn ghost small", href: "#/starter" }, "Open a retrieval starter from past work")));
}
export function viewInsights(quizId, classId) {
  const box = h("div", { class: "view" });
  if (!quizId) {
    const qs = ctx.data.quizzes.filter((q) => ctx.data.results.some((r) => r.quizId === q.id));
    put(box, h("h1", { tabindex: "-1" }, "Insights"), h("p", { class: "lede" }, "See which questions the class found hard, what they got wrong, and who needs a hand. These come from card games, team games, solo play on this device and homework codes."),
      qs.length ? h("ul", { class: "quizgrid" }, ...qs.map((q) => { const rs = ctx.data.results.filter((r) => r.quizId === q.id); const a = classAverage(rs); return h("li", { class: "quizcard" }, h("a", { class: "qc-link", href: `#/insights/${q.id}` }, h("span", { class: "qc-title" }, q.title), h("span", { class: "qc-meta" }, topicOf(q))), h("div", { class: "qc-foot" }, h("span", { class: "chip" }, plural(rs.length, "result")), a != null ? h("span", { class: "chip" }, `average ${a}%`) : null)); })) : h("p", { class: "notice soft" }, "No results yet. Play a quiz, run a card game, or add homework codes in the gradebook."),
      h("div", { class: "actions" }, h("a", { class: "btn ghost", href: "#/gradebook" }, "Gradebook")));
    return box;
  }
  const quiz = ctx.data.quizzes.find((q) => q.id === quizId); if (!quiz) return notFound(box, "That quiz is not here.", "#/insights", "All insights");
  const cls = classId ? ctx.data.classes.find((c) => c.id === classId) : null; const rs = ctx.data.results.filter((r) => r.quizId === quiz.id && (!classId || r.classId === classId));
  const stats = questionStats(quiz, rs); const weak = reteach(stats, 3); const help = needsHelp(rs); const avg = classAverage(rs); const dist = distribution(rs); const tr = trend(rs); const pupils = latestPerPupil(rs).length;
  const qText = (s) => { const q = quiz.questions[s.index]; return q.type === "cloze" ? expectedText(q) : q.prompt; };
  put(box, h("div", { class: "noprint" }, h("a", { class: "btn ghost small", href: "#/insights" }, icon("left"), "All insights"), h("h1", { tabindex: "-1" }, "Insights: ", h("em", {}, quiz.title)),
    h("div", { class: "row wrap" }, h("div", { class: "field narrow" }, h("label", { for: "icls" }, "Show"), h("select", { id: "icls", onchange: (e) => ctx.go(`#/insights/${quiz.id}${e.target.value ? "/" + e.target.value : ""}`) }, h("option", { value: "" }, "Everyone"), ...ctx.data.classes.map((c) => h("option", { value: c.id, selected: c.id === classId }, c.name)))), h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print"), "Print a class report"))),
    h("header", { class: "reportbar" }, h("p", { class: "printonly reporttitle" }, `Class report: ${quiz.title}`), h("p", { class: "muted" }, `${cls ? cls.name + ". " : ""}${today()}. ${plural(rs.length, "result")} from ${plural(pupils, "pupil")}.`)),
    !rs.length ? h("p", { class: "notice soft" }, "No results for this quiz yet.") : [
      h("div", { class: "statrow" }, h("div", { class: "stat" }, h("strong", {}, avg != null ? avg + "%" : "–"), h("span", {}, "average (latest per pupil)")), h("div", { class: "stat" }, h("strong", {}, String(pupils)), h("span", {}, "pupils")), h("div", { class: "stat" }, h("strong", {}, String(help.length)), h("span", {}, "may need help"))),
      h("section", { class: "card", "aria-labelledby": "rt" }, h("h2", { id: "rt" }, "Reteach these"), weak.length ? [h("p", { class: "muted" }, "The questions the fewest pupils got right, with at least two answers each."), h("ol", { class: "reteach" }, ...weak.map((s) => h("li", {}, h("strong", {}, `${s.pct}% right`), ` Q${s.index + 1}: ${qText(s)}`, h("br"), h("span", { class: "muted" }, "Answer: ", expectedText(quiz.questions[s.index])), s.wrong.length ? h("span", { class: "muted" }, ` Common wrong answer${s.wrong.length > 1 ? "s" : ""}: ${s.wrong.map((w) => `${w.text} (${w.count})`).join(", ")}`) : null)))] : h("p", { class: "muted" }, "Every question was answered correctly by at least 80% of pupils, or there is too little data yet. Nothing to reteach.")),
      h("section", { class: "card", "aria-labelledby": "qd" }, h("h2", { id: "qd" }, "Question by question"), h("ol", { class: "diff" }, ...stats.map((s) => h("li", {}, h("div", { class: "d-top" }, h("span", { class: "d-q" }, `Q${s.index + 1}. ${qText(s)}`), h("strong", { class: "d-p" }, s.pct == null ? "no data" : `${s.pct}%`)), s.pct != null ? bar(s.pct, `${s.pct}% right`, s.pct < 50 ? "low" : s.pct < 80 ? "mid" : "high") : null, h("p", { class: "tiny muted" }, `${plural(s.n, "answer")}${s.wrong.length ? ". Common wrong answers: " + s.wrong.map((w) => `${w.text} (${w.count})`).join(", ") : ""}`))))),
      h("div", { class: "twocols" }, h("section", { class: "card", "aria-labelledby": "nh" }, h("h2", { id: "nh" }, "Who may need help"), help.length ? [h("p", { class: "muted" }, "Under 50% on their latest attempt."), h("ul", { class: "linklist" }, ...help.map((x) => h("li", {}, h("strong", {}, x.who), ` ${x.pct}%`, x.weak.length ? h("span", { class: "muted" }, ` missed ${x.weak.slice(0, 6).map((i) => "Q" + (i + 1)).join(", ")}`) : null)))] : h("p", { class: "muted" }, "Nobody is under 50%.")),
        h("section", { class: "card", "aria-labelledby": "ds" }, h("h2", { id: "ds" }, "Spread of scores"), h("ul", { class: "dist" }, ...dist.map((n, i) => h("li", {}, h("span", { class: "dl" }, `${i * 20}–${i === 4 ? 100 : i * 20 + 19}%`), bar(pupils ? (n / pupils) * 100 : 0, `${n} pupils`), h("span", { class: "dn" }, String(n))))))),
      deeper(quiz, rs, qText),
      tr.length > 1 ? h("section", { class: "card", "aria-labelledby": "tv" }, h("h2", { id: "tv" }, "Over time"), h("ol", { class: "trend" }, ...tr.map((t) => h("li", {}, h("span", { class: "dl" }, t.date), bar(t.pct, `${t.pct}% average`), h("span", { class: "dn" }, `${t.pct}%`)))), h("p", { class: "muted tiny" }, "Average score on each day this quiz was played.")) : null,
      h("p", { class: "tiny muted printonly" }, "Made with Rally. Everything on this page was worked out on this device.")]);
  return box;
}
void cleanClass;
