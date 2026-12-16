// The builder: quiz details, the question list, one form for every question type (also reused to edit suggestions), and the
// "Turn my notes into a quiz" screen. Builder screens are deliberately plainer than the play screens.
import { ctx } from "./ctx.js";
import { h, put, icon, field, errorSummary, notice, photoField, seg, plural, imgEl } from "./ui.js";
import { TYPES, LIMITS, blankQuestion, cleanQuestion, validateQuestion, clozeGaps, expectedText, LETTERS, cleanQuiz, DIFFS, SKILLS } from "./quiz.js";
import { NEW_TYPES } from "./qx.js";
import { newTypeForm } from "./v-types.js";
import { makeId, today, oneLine } from "./util.js";
import { makeHistory } from "./tools.js";
import { questionView, notFound } from "./v-play.js";
import { suggest, KINDS } from "./nlp.js";

const TIMES = [0, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300]; const POINTS = [5, 10, 20, 50, 100];
const TYPE_BLURB = { mc: "Pick one from two to six choices", tf: "A statement that is true or false", short: "Type the answer, with typo tolerance and number ranges", order: "Put the steps in the right order", match: "Match each term to its meaning", cloze: "A sentence with gaps to fill", multi: "Several choices can be right, with partial credit", sort: "Sort items into named groups", hotspot: "Label a picture by placing pins on it", timeline: "Put events in time order, with BC and AD years", unit: "A number and its unit, with equivalent units if you allow them" };
// every save of an existing quiz is remembered (this session only), so the editor can undo and redo any change, whichever screen made it
const HIST = new Map(); const histOf = (id) => { if (!HIST.has(id)) HIST.set(id, makeHistory(60)); return HIST.get(id); };
export const saveQuiz = (quiz, { remember = true } = {}) => { const before = ctx.data.quizzes.find((x) => x.id === quiz.id); if (before && remember) histOf(quiz.id).record(before); const q = { ...quiz, updated: today(), created: quiz.created || today() }; const list = ctx.data.quizzes.some((x) => x.id === q.id) ? ctx.data.quizzes.map((x) => (x.id === q.id ? q : x)) : [...ctx.data.quizzes, q]; ctx.commit({ ...ctx.data, quizzes: list }); return q; };
export const newQuiz = (o = {}) => ({ id: makeId(), title: "Untitled quiz", subject: "", topic: "", description: "", questions: [], created: today(), updated: today(), example: false, ...o });

// ---- the question form, for any type. draft is edited in place; call read() for a cleaned question ----
export function questionForm(draft, { errors = {}, p = "qf" } = {}) {
  const box = h("div", { class: "qform" }); const E = errors;
  const ed = (id, label, key, opts = {}) => field({ id, label, value: draft[key] ?? "", type: opts.type, rows: opts.rows, hint: opts.hint, max: opts.max, required: opts.required, oninput: (e) => (draft[key] = e.target.value) }, E);
  const list = (cls) => h("div", { class: "rows " + cls });
  const sections = [];
  if (draft.type !== "cloze") sections.push(ed("prompt", "The question", "prompt", { type: "textarea", rows: 2, max: LIMITS.prompt, required: true }));
  if (draft.type === "mc") {
    const rows = list("opts"); const paint = () => { put(rows, ...draft.options.map((o, i) => h("div", { class: "row optrow" }, h("input", { type: "radio", name: p + "-correct", id: i === 0 ? "correct" : null, "aria-label": `Choice ${LETTERS[i]} is the correct answer`, checked: draft.correct === i, onchange: () => (draft.correct = i) }),
      h("input", { type: "text", id: i === 0 ? "options" : null, "aria-label": `Choice ${LETTERS[i]}`, "aria-invalid": E.options && i < 2 ? "true" : false, value: o, maxlength: LIMITS.option, placeholder: i < 2 ? "Required" : "Optional extra choice", oninput: (e) => (draft.options[i] = e.target.value) }),
      h("button", { class: "btn ghost small", type: "button", disabled: draft.options.length <= 2, "aria-label": `Remove choice ${LETTERS[i]}`, onclick: () => { draft.options.splice(i, 1); if (draft.correct >= draft.options.length) draft.correct = 0; else if (draft.correct > i) draft.correct--; paint(); } }, icon("x"))))); add.disabled = draft.options.length >= LIMITS.options; };
    const add = h("button", { class: "btn ghost small", type: "button", onclick: () => { draft.options.push(""); paint(); rows.querySelectorAll("input[type=text]")[draft.options.length - 1].focus(); } }, icon("plus"), "Add a choice");
    paint(); sections.push(h("fieldset", { class: "field" }, h("legend", {}, "Answer choices"), h("p", { class: "hint" }, "Fill in at least two, and tick the correct one. Pupils see them in a shuffled order."), rows, E.options ? h("p", { class: "err" }, E.options) : null, E.correct ? h("p", { class: "err" }, E.correct) : null, add));
  } else if (draft.type === "tf") {
    sections.push(h("div", { class: "field" }, h("span", { class: "label" }, "The statement is"), seg("The statement is", [["true", "True"], ["false", "False"]], String(draft.answer), (v) => (draft.answer = v === "true"))));
  } else if (draft.type === "short") {
    const rows = list("ans"); const paint = () => { put(rows, ...draft.answers.map((a, i) => h("div", { class: "row" }, h("input", { type: "text", id: i === 0 ? "answers" : null, "aria-label": i === 0 ? "Accepted answer 1" : `Another accepted answer ${i + 1}`, value: a, maxlength: LIMITS.option, oninput: (e) => (draft.answers[i] = e.target.value) }), h("button", { class: "btn ghost small", type: "button", disabled: draft.answers.length <= 1, "aria-label": `Remove accepted answer ${i + 1}`, onclick: () => { draft.answers.splice(i, 1); paint(); } }, icon("x"))))); add.disabled = draft.answers.length >= LIMITS.answers; };
    const add = h("button", { class: "btn ghost small", type: "button", onclick: () => { draft.answers.push(""); paint(); rows.querySelectorAll("input")[draft.answers.length - 1].focus(); } }, icon("plus"), "Add another accepted answer"); paint();
    sections.push(h("fieldset", { class: "field" }, h("legend", {}, "Accepted answers"), h("p", { class: "hint" }, "Case, punctuation and spacing are ignored. Small typos in longer words are forgiven unless you turn that off."), rows, E.answers ? h("p", { class: "err" }, E.answers) : null, add),
      h("div", { class: "grid2" }, h("label", { class: "check" }, h("input", { type: "checkbox", checked: draft.numeric, onchange: (e) => { draft.numeric = e.target.checked; tolwrap.hidden = !draft.numeric; } }), "The answer is a number"), h("label", { class: "check" }, h("input", { type: "checkbox", checked: draft.strict, onchange: (e) => (draft.strict = e.target.checked) }), "Strict spelling (no typo allowance)")));
    const tolwrap = field({ id: "tol", label: "Accept answers within this much of the number", type: "number", step: "any", min: "0", value: draft.tolerance || 0, hint: "0 means it must be exact. 0.5 accepts anything from 0.5 below to 0.5 above.", oninput: (e) => (draft.tolerance = Number(e.target.value) || 0) }); tolwrap.hidden = !draft.numeric; sections.push(tolwrap);
  } else if (draft.type === "order") {
    const rows = list("items"); const paint = () => { put(rows, ...draft.items.map((s, i) => h("div", { class: "row" }, h("span", { class: "rownum", "aria-hidden": "true" }, `${i + 1}.`), h("input", { type: "text", id: i === 0 ? "items" : null, "aria-label": `Step ${i + 1}`, value: s, maxlength: LIMITS.option, oninput: (e) => (draft.items[i] = e.target.value) }),
      h("button", { class: "btn ghost small", type: "button", disabled: i === 0, "aria-label": `Move step ${i + 1} up`, onclick: () => { [draft.items[i - 1], draft.items[i]] = [draft.items[i], draft.items[i - 1]]; paint(); rows.children[i - 1].querySelector("input").focus(); } }, icon("up")),
      h("button", { class: "btn ghost small", type: "button", disabled: i === draft.items.length - 1, "aria-label": `Move step ${i + 1} down`, onclick: () => { [draft.items[i + 1], draft.items[i]] = [draft.items[i], draft.items[i + 1]]; paint(); rows.children[i + 1].querySelector("input").focus(); } }, icon("down")),
      h("button", { class: "btn ghost small", type: "button", disabled: draft.items.length <= 2, "aria-label": `Remove step ${i + 1}`, onclick: () => { draft.items.splice(i, 1); paint(); } }, icon("x"))))); add.disabled = draft.items.length >= LIMITS.items; };
    const add = h("button", { class: "btn ghost small", type: "button", onclick: () => { draft.items.push(""); paint(); rows.querySelectorAll("input")[draft.items.length - 1].focus(); } }, icon("plus"), "Add a step"); paint();
    sections.push(h("fieldset", { class: "field" }, h("legend", {}, "The steps, in the correct order"), h("p", { class: "hint" }, "Write them in the right order. Pupils see them mixed up."), rows, E.items ? h("p", { class: "err" }, E.items) : null, add));
  } else if (draft.type === "match") {
    const rows = list("pairs"); const paint = () => { put(rows, ...draft.pairs.map((pr, i) => h("div", { class: "row pairrow" }, h("input", { type: "text", id: i === 0 ? "pairs" : null, "aria-label": `Pair ${i + 1}, term`, value: pr.a, maxlength: LIMITS.option, placeholder: "Term", oninput: (e) => (pr.a = e.target.value) }), h("span", { "aria-hidden": "true" }, "="), h("input", { type: "text", "aria-label": `Pair ${i + 1}, match`, value: pr.b, maxlength: LIMITS.option, placeholder: "Its match", oninput: (e) => (pr.b = e.target.value) }),
      h("button", { class: "btn ghost small", type: "button", disabled: draft.pairs.length <= 2, "aria-label": `Remove pair ${i + 1}`, onclick: () => { draft.pairs.splice(i, 1); paint(); } }, icon("x"))))); add.disabled = draft.pairs.length >= LIMITS.pairs; };
    const add = h("button", { class: "btn ghost small", type: "button", onclick: () => { draft.pairs.push({ a: "", b: "" }); paint(); rows.querySelectorAll("input")[draft.pairs.length * 2 - 2].focus(); } }, icon("plus"), "Add a pair"); paint();
    sections.push(h("fieldset", { class: "field" }, h("legend", {}, "The pairs"), h("p", { class: "hint" }, "Pupils see the matches shuffled."), rows, E.pairs ? h("p", { class: "err" }, E.pairs) : null, add));
  } else if (draft.type === "cloze") {
    const f = field({ id: "text", label: "The sentence", type: "textarea", rows: 3, required: true, max: LIMITS.text, value: draft.text, hint: "Put {{double braces}} around each word to hide, like: Plants take in {{carbon dioxide}}. Give alternatives with a bar: {{colour|color}}.", oninput: (e) => { draft.text = e.target.value; count(); } }, E);
    const ta = f.querySelector("textarea"); const info = h("p", { class: "hint", "aria-live": "polite" }); const count = () => (info.textContent = `${plural(clozeGaps(draft.text).length, "gap")} so far.`); count();
    sections.push(f, h("div", { class: "row" }, h("button", { class: "btn ghost small", type: "button", onclick: () => { const a = ta.selectionStart, b = ta.selectionEnd; if (a === b) { info.textContent = "Select a word in the sentence first, then press this."; return; } ta.value = ta.value.slice(0, a) + "{{" + ta.value.slice(a, b) + "}}" + ta.value.slice(b); draft.text = ta.value; count(); ta.focus(); } }, icon("wand"), "Hide the selected words"), info),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: draft.strict, onchange: (e) => (draft.strict = e.target.checked) }), "Strict spelling (no typo allowance)"), ed("prompt", "Instruction (optional)", "prompt", { max: LIMITS.prompt, hint: "For example: Fill in the missing words." }));
  }
  if (Object.hasOwn(NEW_TYPES, draft.type)) sections.push(...newTypeForm(draft, E, box).filter(Boolean));
  const timeSel = field({ id: "time", label: "Time limit", type: "select", value: String(draft.time), options: [...new Set([...TIMES, draft.time])].sort((a, b) => a - b).map((t) => [String(t), t === 0 ? "No limit" : t >= 60 && t % 60 === 0 ? `${t / 60} min` : `${t} seconds`]), onchange: (e) => (draft.time = Number(e.target.value)), hint: "Pupils can be given extra time or none at all in settings." }, E);
  const ptSel = field({ id: "points", label: "Points", type: "select", value: String(draft.points), options: [...new Set([...POINTS, draft.points])].sort((a, b) => a - b).map((n) => [String(n), String(n)]), onchange: (e) => (draft.points = Number(e.target.value)) }, E);
  const tags = h("details", { class: "tagsbox" }, h("summary", {}, "Tags (topic, difficulty, skill)"), h("p", { class: "hint" }, "Optional. Tags make the question bank searchable, let a board group questions by topic and order them easy to hard, and help the ladder."),
    h("div", { class: "grid3" }, ed("topic", "Topic", "topic", { max: LIMITS.topic }), field({ id: "diff", label: "Difficulty", type: "select", value: String(draft.diff ?? 0), options: DIFFS.map((d, i) => [String(i), d]), onchange: (e) => (draft.diff = Number(e.target.value)) }), h("div", { class: "field" }, h("label", { for: "skill" }, "Skill"), h("input", { id: "skill", type: "text", list: "skill-list", maxlength: 24, autocomplete: "off", value: draft.skill ?? "", oninput: (e) => (draft.skill = e.target.value) }), h("datalist", { id: "skill-list" }, ...SKILLS.map((s) => h("option", { value: s }))))));
  box.append(...sections, ...(draft.type === "hotspot" ? [] : [photoField(draft, { id: "pic", hint: "Shrunk and kept on this device. It does not travel in share links." })]), h("div", { class: "grid2" }, timeSel, ptSel), tags, ed("explain", "Explanation after answering (optional)", "explain", { type: "textarea", rows: 2, max: LIMITS.explain, hint: "Shown once a pupil has answered. A line of why helps it stick." }));
  return box;
}

// ---- creating a quiz ----
export function viewNewQuiz() {
  const box = h("div", { class: "view formview" }); const st = { title: "", subject: "", topic: "" }; let errors = {};
  function paint() {
    const form = h("form", { class: "card", novalidate: true, onsubmit: (e) => { e.preventDefault(); errors = {}; if (!st.title.trim()) errors.title = "Give the quiz a title."; if (Object.keys(errors).length) { paint(); box.querySelector("#err-summary")?.focus(); return; } const q = saveQuiz(newQuiz({ title: oneLine(st.title, LIMITS.title), subject: oneLine(st.subject, LIMITS.subject), topic: oneLine(st.topic, LIMITS.topic) })); ctx.say("Quiz created."); ctx.go(`#/quiz/${q.id}/edit`); } },
      errorSummary(errors, box), field({ id: "title", label: "Quiz title", value: st.title, required: true, max: LIMITS.title, oninput: (e) => (st.title = e.target.value) }, errors),
      h("div", { class: "grid2" }, field({ id: "subject", label: "Subject (optional)", value: st.subject, max: LIMITS.subject, oninput: (e) => (st.subject = e.target.value) }, {}), field({ id: "topic", label: "Topic (optional)", value: st.topic, max: LIMITS.topic, hint: "Revision progress is grouped by topic.", oninput: (e) => (st.topic = e.target.value) }, {})),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Create and add questions"), h("a", { class: "btn ghost", href: "#/quizzes" }, "Cancel")));
    put(box, h("h1", { tabindex: "-1" }, "New quiz"), h("p", { class: "lede" }, "Name it, then add questions one by one, paste a list, or turn your notes into questions."), form);
    if (Object.keys(errors).length) box.querySelector("#err-summary")?.focus();
  }
  paint(); return box;
}

// ---- the quiz page for editing: details and the question list ----
export function viewEditQuiz(id) {
  const box = h("div", { class: "view" }); const find = () => ctx.data.quizzes.find((q) => q.id === id); let quiz = find();
  if (!quiz) return notFound(box, "That quiz is not here.");
  const stepHist = (dir) => { const cur = find(); const prev = dir < 0 ? histOf(id).undo(cur) : histOf(id).redo(cur); if (!prev) { ctx.say(dir < 0 ? "Nothing to undo." : "Nothing to redo."); return; } quiz = saveQuiz(prev, { remember: false }); ctx.say(dir < 0 ? "Undone." : "Redone."); paint(); };
  const onKey = (e) => { if (!box.isConnected) return document.removeEventListener("keydown", onKey); if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector(".modal")) return; const k = e.key.toLowerCase(); if (k === "z" && !e.shiftKey) { e.preventDefault(); stepHist(-1); } else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); stepHist(1); } };
  document.addEventListener("keydown", onKey); box.cleanup = () => document.removeEventListener("keydown", onKey);
  function mutate(fn) { const next = { ...find(), questions: [...find().questions] }; fn(next); quiz = saveQuiz(next); paint(); }
  function paint(focusSel) {
    const q = quiz; const det = { title: q.title, subject: q.subject, topic: q.topic, description: q.description };
    const detForm = h("form", { class: "card", novalidate: true, onsubmit: (e) => { e.preventDefault(); if (!det.title.trim()) { ctx.say("Give the quiz a title."); box.querySelector("#title").focus(); return; } mutate((n) => Object.assign(n, { title: oneLine(det.title, LIMITS.title), subject: oneLine(det.subject, LIMITS.subject), topic: oneLine(det.topic, LIMITS.topic), description: det.description.slice(0, LIMITS.desc) })); ctx.say("Details saved."); } },
      h("h2", {}, "Details"), field({ id: "title", label: "Title", value: det.title, required: true, max: LIMITS.title, oninput: (e) => (det.title = e.target.value) }), h("div", { class: "grid2" }, field({ id: "subject", label: "Subject", value: det.subject, max: LIMITS.subject, oninput: (e) => (det.subject = e.target.value) }), field({ id: "topic", label: "Topic", value: det.topic, max: LIMITS.topic, hint: "Revision progress is grouped by topic.", oninput: (e) => (det.topic = e.target.value) })),
      field({ id: "desc", label: "Description (optional)", type: "textarea", rows: 2, value: det.description, max: LIMITS.desc, oninput: (e) => (det.description = e.target.value) }), h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Save details")));
    const move = (i, d) => mutate((n) => { const j = i + d; [n.questions[i], n.questions[j]] = [n.questions[j], n.questions[i]]; });
    const list = h("ol", { class: "qlist" }, ...q.questions.map((x, i) => h("li", { class: "qitem", "data-id": x.id }, h("div", { class: "qi-top" }, h("span", { class: "qi-n" }, `${i + 1}`), h("span", { class: "chip type" }, TYPES[x.type]), x.time ? h("span", { class: "chip" }, `${x.time}s`) : null, h("span", { class: "chip" }, `${x.points} pts`), x.img ? h("span", { class: "chip" }, "picture") : null),
      h("p", { class: "qi-text" }, x.type === "cloze" ? x.text : x.prompt), h("p", { class: "qi-ans" }, "Answer: ", expectedText(x)),
      h("div", { class: "qi-actions", role: "group", "aria-label": `Question ${i + 1} actions` }, h("a", { class: "btn small", href: `#/quiz/${q.id}/q/${x.id}` }, icon("pencil"), "Edit", h("span", { class: "sr" }, ` question ${i + 1}`)),
        h("button", { class: "btn ghost small", type: "button", disabled: i === 0, "aria-label": `Move question ${i + 1} up`, onclick: () => { move(i, -1); box.querySelector(`[data-id="${x.id}"] [aria-label^="Move question"]`)?.focus(); ctx.say(`Moved question to position ${i}.`); } }, icon("up")),
        h("button", { class: "btn ghost small", type: "button", disabled: i === q.questions.length - 1, "aria-label": `Move question ${i + 1} down`, onclick: () => { move(i, 1); ctx.say(`Moved question to position ${i + 2}.`); } }, icon("down")),
        h("button", { class: "btn ghost small", type: "button", "aria-label": `Duplicate question ${i + 1}`, onclick: () => { mutate((n) => n.questions.splice(i + 1, 0, { ...structuredClone(x), id: makeId() })); ctx.say("Question duplicated."); } }, icon("copy")),
        h("button", { class: "btn ghost small danger", type: "button", "aria-label": `Delete question ${i + 1}`, onclick: () => { if (confirm("Delete this question?")) { mutate((n) => n.questions.splice(i, 1)); ctx.say("Question deleted."); box.querySelector("h2.qh")?.focus(); } } }, icon("trash"))))));
    put(box, h("a", { class: "btn ghost small", href: `#/quiz/${q.id}` }, icon("left"), "Back to the quiz"), h("h1", { tabindex: "-1" }, "Edit: ", h("em", {}, q.title)), h("div", { class: "actions undobar", role: "group", "aria-label": "Undo and redo" }, h("button", { class: "btn ghost small", type: "button", id: "undo", disabled: !histOf(id).canUndo, "aria-keyshortcuts": "Control+Z Meta+Z", onclick: () => stepHist(-1) }, icon("left"), "Undo"), h("button", { class: "btn ghost small", type: "button", id: "redo", disabled: !histOf(id).canRedo, "aria-keyshortcuts": "Control+Shift+Z Control+Y", onclick: () => stepHist(1) }, "Redo", icon("right")), h("span", { class: "muted tiny" }, "Covers every change to this quiz made in this session.")), detForm,
      h("section", { "aria-labelledby": "qh" }, h("h2", { id: "qh", class: "qh", tabindex: "-1" }, plural(q.questions.length, "question")), q.questions.length ? list : h("p", { class: "notice soft" }, "No questions yet. Add one below, paste a list, or turn your notes into questions."),
        q.questions.length >= LIMITS.questions ? notice("soft", `A quiz can hold up to ${LIMITS.questions} questions.`) : h("div", null, h("h3", {}, "Add a question"), h("div", { class: "typegrid" }, ...Object.entries(TYPES).map(([k, l]) => h("a", { class: "typecard", href: `#/quiz/${q.id}/q/new-${k}` }, h("strong", {}, l), h("span", { class: "muted" }, TYPE_BLURB[k])))))),
      h("section", { class: "card", "aria-labelledby": "fast" }, h("h2", { id: "fast" }, "Faster ways to fill a quiz"), h("div", { class: "actions" }, h("a", { class: "btn", href: `#/quiz/${q.id}/notes` }, icon("wand"), "Turn my notes into questions"), h("a", { class: "btn ghost", href: `#/quiz/${q.id}/import` }, icon("download"), "Paste a list or import a file"))));
    if (focusSel) box.querySelector(focusSel)?.focus();
  }
  paint(); return box;
}

// ---- one question ----
export function viewQuestion(quizId, qid) {
  const box = h("div", { class: "view formview" }); const quiz = ctx.data.quizzes.find((q) => q.id === quizId); if (!quiz) return notFound(box, "That quiz is not here.");
  const isNew = qid.startsWith("new-"); const type = isNew ? qid.slice(4) : null; if (isNew && !Object.hasOwn(TYPES, type)) return notFound(box, "That kind of question does not exist.", `#/quiz/${quizId}/edit`, "Back to the quiz");
  const existing = isNew ? null : quiz.questions.find((q) => q.id === qid); if (!isNew && !existing) return notFound(box, "That question is not here.", `#/quiz/${quizId}/edit`, "Back to the quiz");
  const draft = isNew ? blankQuestion(type) : structuredClone(existing); let errors = {}; let showPreview = false;
  const cleaned = () => cleanQuestion({ ...draft, answers: draft.answers?.map((a) => String(a)), tolerance: Number(draft.tolerance) || 0 });
  function save(another) {
    const c = cleaned(); errors = c ? validateQuestion(c) : { prompt: "Something is missing." };
    if (Object.keys(errors).length) { paint(); box.querySelector("#err-summary")?.focus(); ctx.say(`${plural(Object.keys(errors).length, "thing")} to fix.`); return; }
    const next = { ...quiz, questions: isNew ? [...quiz.questions, c] : quiz.questions.map((x) => (x.id === c.id ? c : x)) }; saveQuiz(next); ctx.say("Question saved.");
    ctx.go(another ? `#/quiz/${quizId}/q/new-${draft.type}` : `#/quiz/${quizId}/edit`);
  }
  function paint() {
    const form = questionForm(draft, { errors });
    const prev = h("div", { class: "preview" });
    const pbtn = h("button", { class: "btn ghost", type: "button", "aria-expanded": String(showPreview), onclick: () => { showPreview = !showPreview; const c = cleaned(); const err = c ? validateQuestion(c) : { x: 1 }; if (showPreview && Object.keys(err).length) { showPreview = false; errors = err; paint(); box.querySelector("#err-summary")?.focus(); return; } pbtn.setAttribute("aria-expanded", String(showPreview)); pbtn.textContent = showPreview ? "Hide preview" : "Preview as a pupil"; renderPrev(); } }, showPreview ? "Hide preview" : "Preview as a pupil");
    const renderPrev = () => { prev.replaceChildren(); if (!showPreview) return; const c = cleaned(); const view = questionView(c, { keys: false, seconds: 0, onNext: renderPrev, nextLabel: "Try again" }); prev.append(h("p", { class: "hint" }, "This is how pupils will see it. Nothing here is saved."), h("div", { class: "previewframe" }, view)); };
    put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quizId}/edit` }, icon("left"), "Back to the quiz"), h("h1", { tabindex: "-1" }, isNew ? "New " : "Edit ", TYPES[draft.type].toLowerCase(), " question"), h("p", { class: "lede" }, TYPE_BLURB[draft.type] + "."),
      h("form", { class: "card", novalidate: true, onsubmit: (e) => { e.preventDefault(); save(false); } }, errorSummary(errors, box), form,
        h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Save question"), isNew ? h("button", { class: "btn ghost", type: "button", onclick: () => save(true) }, "Save and add another") : null, pbtn, h("a", { class: "btn ghost", href: `#/quiz/${quizId}/edit` }, "Cancel"))), prev);
    renderPrev();
  }
  paint(); return box;
}

// ---- notes to quiz ----
export function viewNotes(quizId) {
  const box = h("div", { class: "view" }); const target = quizId ? ctx.data.quizzes.find((q) => q.id === quizId) : null; if (quizId && !target) return notFound(box, "That quiz is not here.");
  const st = { text: "", kinds: new Set(Object.keys(KINDS)), max: 20, result: null, accepted: new Map(), rejected: new Set(), editing: null, dest: quizId ?? "new" };
  function paint() {
    const input = h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); if (st.text.trim().length < 40) { ctx.say("Paste a little more text first."); box.querySelector("#notes").focus(); return; } st.result = suggest(st.text, { kinds: [...st.kinds], max: st.max, seed: Math.floor(Math.random() * 1e6), existing: (ctx.data.quizzes.find((q) => q.id === st.dest)?.questions ?? []).map((q) => (q.type === "cloze" ? q.text.replace(/\{\{([^}|]*)[^}]*\}\}/g, "$1") : q.prompt)) }); st.accepted = new Map(); st.rejected = new Set(); st.editing = null; paint(); box.querySelector("#sugg-h")?.focus(); ctx.say(`${plural(st.result.suggestions.length, "suggestion")} made.`); } },
      field({ id: "notes", label: "Your notes", type: "textarea", rows: 9, value: st.text, max: 60000, hint: "Paste a few paragraphs of your own notes, a text from the lesson or a revision sheet. Full sentences work best. A numbered list becomes an ordering question.", spellcheck: true, oninput: (e) => (st.text = e.target.value) }),
      h("fieldset", { class: "field" }, h("legend", {}, "Kinds of question to try"), h("div", { class: "checkrow" }, ...Object.entries(KINDS).map(([k, l]) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: st.kinds.has(k), onchange: (e) => (e.target.checked ? st.kinds.add(k) : st.kinds.delete(k)) }), l)))),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, icon("wand"), st.result ? "Make fresh suggestions" : "Suggest questions")));
    const r = st.result; const acc = st.accepted.size;
    put(box, target ? h("a", { class: "btn ghost small", href: `#/quiz/${target.id}/edit` }, icon("left"), "Back to the quiz") : null, h("h1", { tabindex: "-1" }, "Turn my notes into a quiz"),
      notice("soft", h("strong", {}, "How this works. "), "Rally looks for key words, names, dates and definitions in your text using built-in rules, then fills in question templates. It is not generative AI and nothing leaves this device. It will sometimes make awkward or even wrong questions, especially true/false swaps. Nothing is added until you accept it, and you should read every one."), input,
      r ? h("section", { "aria-labelledby": "sugg-h" }, h("h2", { id: "sugg-h", tabindex: "-1" }, plural(r.suggestions.length, "suggestion")), h("p", { class: "muted" }, `Read from ${plural(r.stats.sentences, "sentence")}, ${plural(r.stats.terms, "repeated key term")} and ${plural(r.stats.definitions, "definition")}.`), r.notes.map((n) => notice("soft", n)),
        h("ul", { class: "sugglist" }, ...r.suggestions.map((s) => suggCard(s))),
        r.suggestions.length ? h("div", { class: "card stickybar" }, h("p", {}, h("strong", {}, `${acc} accepted`), st.rejected.size ? `, ${st.rejected.size} rejected` : ""),
          !target ? h("div", { class: "field narrow" }, h("label", { for: "dest" }, "Add them to"), h("select", { id: "dest", onchange: (e) => (st.dest = e.target.value) }, h("option", { value: "new" }, "A new quiz"), ...ctx.data.quizzes.map((q) => h("option", { value: q.id, selected: q.id === st.dest }, q.title)))) : null,
          h("div", { class: "actions" }, h("button", { class: "btn", type: "button", disabled: !acc, onclick: addAccepted }, `Add ${plural(acc, "question")} to the quiz`))) : null) : null);
  }
  function suggCard(s) {
    const state = st.accepted.has(s.id) ? "accepted" : st.rejected.has(s.id) ? "rejected" : ""; const q = st.accepted.get(s.id) ?? s.question; const editing = st.editing === s.id;
    return h("li", { class: "sugg " + state, "data-id": s.id }, h("div", { class: "qi-top" }, h("span", { class: "chip type" }, KINDS[s.kind]), state ? h("span", { class: "chip " + (state === "accepted" ? "good" : "") }, state === "accepted" ? "Accepted" : "Rejected") : null),
      editing ? editor(s) : [h("p", { class: "qi-text" }, q.type === "cloze" ? q.text : q.prompt), q.type === "mc" ? h("ul", { class: "optlist" }, ...q.options.map((o, i) => h("li", { class: i === q.correct ? "isright" : "" }, `${LETTERS[i]}. ${o}`, i === q.correct ? h("span", { class: "chip good" }, "correct") : null))) : h("p", { class: "qi-ans" }, "Answer: ", expectedText(q)),
        h("p", { class: "muted tiny" }, s.reason), h("details", {}, h("summary", {}, "Where this came from"), h("p", { class: "tiny" }, s.source)),
        h("div", { class: "qi-actions", role: "group", "aria-label": "Review this suggestion" }, h("button", { class: "btn small", type: "button", "aria-pressed": String(state === "accepted"), onclick: () => { if (state === "accepted") st.accepted.delete(s.id); else { st.accepted.set(s.id, structuredClone(q)); st.rejected.delete(s.id); } keep(s.id); } }, icon("check"), state === "accepted" ? "Accepted" : "Accept"),
          h("button", { class: "btn ghost small", type: "button", onclick: () => { st.editing = s.id; paint(); box.querySelector(`[data-id="${s.id}"] #prompt, [data-id="${s.id}"] #text`)?.focus(); } }, icon("pencil"), "Edit"),
          h("button", { class: "btn ghost small", type: "button", "aria-pressed": String(state === "rejected"), onclick: () => { if (state === "rejected") st.rejected.delete(s.id); else { st.rejected.add(s.id); st.accepted.delete(s.id); } keep(s.id); } }, icon("x"), state === "rejected" ? "Rejected" : "Reject"))]);
  }
  function keep(id) { const y = window.scrollY; paint(); window.scrollTo(0, y); box.querySelector(`[data-id="${id}"] .qi-actions button`)?.focus(); }
  function editor(s) {
    const draft = structuredClone(st.accepted.get(s.id) ?? s.question); let errors = {}; const wrap = h("div", { class: "inline-editor" });
    const draw = () => put(wrap, errorSummary(errors, wrap), questionForm(draft, { errors }), h("div", { class: "actions" }, h("button", { class: "btn small", type: "button", onclick: () => { const c = cleanQuestion(draft); errors = c ? validateQuestion(c) : { prompt: "Something is missing." }; if (Object.keys(errors).length) { draw(); wrap.querySelector("#err-summary")?.focus(); return; } st.accepted.set(s.id, c); st.rejected.delete(s.id); st.editing = null; keep(s.id); ctx.say("Edited and accepted."); } }, "Save and accept"), h("button", { class: "btn ghost small", type: "button", onclick: () => { st.editing = null; keep(s.id); } }, "Cancel")));
    draw(); return wrap;
  }
  function addAccepted() {
    const qs = [...st.accepted.values()].map((q) => ({ ...q, id: makeId() })); let quiz;
    if (st.dest === "new") quiz = newQuiz({ title: "Quiz from my notes", questions: [] }); else quiz = ctx.data.quizzes.find((q) => q.id === st.dest); if (!quiz) return;
    const room = LIMITS.questions - quiz.questions.length; const saved = saveQuiz({ ...quiz, questions: [...quiz.questions, ...qs.slice(0, room)] }); ctx.say(`${plural(Math.min(qs.length, room), "question")} added.`); ctx.go(`#/quiz/${saved.id}/edit`);
  }
  paint(); return box;
}
void imgEl; void cleanQuiz;
