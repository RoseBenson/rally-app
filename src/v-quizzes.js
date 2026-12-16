// The quiz library, a quiz's home page (play it, share it, export it, print it), bulk import, and the printable paper quiz.
import { ctx } from "./ctx.js";
import { h, put, icon, field, notice, plural, download, slug, bar, imgEl } from "./ui.js";
import { TYPES, topicOf, maxPoints, expectedText, quizToText, quizToCsv, parseQuizText, parseQuizCsv, TEXT_FORMAT_HELP, CSV_HELP, LIMITS, clozeParts, clozeGaps, LETTERS, cleanQuiz } from "./quiz.js";
import { quizFile, parseImport, mergeData, usedImages } from "./core.js";
import { exportImages, importImages } from "./images.js";
import { makeId, today, oneLine } from "./util.js";
import { saveQuiz, newQuiz } from "./v-edit.js";
import { notFound } from "./v-play.js";
import { paperBody } from "./v-types.js";
import { twoVariants, keyText } from "./bank.js";
import { applyPrint, printOptions } from "./v-printopts.js";
import { latestPerPupil, classAverage, percent } from "./results.js";

export function quizCard(q) {
  const rs = ctx.data.results.filter((r) => r.quizId === q.id); const avg = classAverage(rs);
  return h("li", { class: "quizcard" }, h("a", { class: "qc-link", href: `#/quiz/${q.id}` }, h("span", { class: "qc-title" }, q.title), h("span", { class: "qc-meta" }, [q.subject, q.topic].filter(Boolean).join(" · ") || "No subject yet")),
    h("div", { class: "qc-foot" }, h("span", { class: "chip" }, plural(q.questions.length, "question")), q.example ? h("span", { class: "chip" }, "example") : null, avg != null ? h("span", { class: "chip" }, `class average ${avg}%`) : null));
}
export function viewQuizzes() {
  const box = h("div", { class: "view" }); let filter = ""; let folder = "*"; const listBox = h("div"), folderBox = h("div", { class: "folders" });
  const setFolders = (folders) => ctx.commit({ ...ctx.data, folders });
  const paintFolders = () => { const fs = ctx.data.folders ?? []; if (!fs.length && ctx.data.quizzes.length < 6) return put(folderBox, h("details", { class: "card" }, h("summary", {}, "Folders"), newFolderForm()));
    put(folderBox, h("div", { class: "seg", role: "group", "aria-label": "Show folder" }, ...[["*", "All"], ...fs.map((f) => [f.id, f.name]), ["", "Unfiled"]].map(([v, l]) => h("button", { class: "segbtn", type: "button", "aria-pressed": String(folder === v), onclick: () => { folder = v; paintFolders(); paintList(); } }, l))),
      h("details", { class: "card" }, h("summary", {}, "Manage folders"), newFolderForm(), ...fs.map((f) => h("div", { class: "row wrap" }, h("label", { class: "sr", for: "fr" + f.id }, `Rename ${f.name}`), h("input", { id: "fr" + f.id, type: "text", maxlength: 40, value: f.name, onchange: (e) => { setFolders(ctx.data.folders.map((x) => (x.id === f.id ? { ...x, name: oneLine(e.target.value, 40) || x.name } : x))); ctx.say("Folder renamed."); paintFolders(); } }), h("button", { class: "btn ghost small danger", type: "button", "aria-label": `Delete folder ${f.name}`, onclick: () => { ctx.commit({ ...ctx.data, folders: ctx.data.folders.filter((x) => x.id !== f.id), quizzes: ctx.data.quizzes.map((q) => (q.folder === f.id ? { ...q, folder: "" } : q)) }); if (folder === f.id) folder = "*"; ctx.say("Folder deleted. Its quizzes are unfiled."); paintFolders(); paintList(); } }, icon("trash"))))));
  };
  const newFolderForm = () => h("form", { class: "row wrap", onsubmit: (e) => { e.preventDefault(); const v = oneLine(e.target.elements.fname.value, 40); if (!v) return; setFolders([...(ctx.data.folders ?? []), { id: makeId(), name: v }]); ctx.say(`Folder ${v} made.`); paintFolders(); } }, h("label", { class: "sr", for: "fname" }, "New folder name"), h("input", { id: "fname", name: "fname", type: "text", maxlength: 40, placeholder: "New folder name" }), h("button", { class: "btn ghost small", type: "submit" }, icon("plus"), "Add folder"));
  const paintList = () => { const d = ctx.data.quizzes.filter((q) => (folder === "*" || (q.folder || "") === folder) && (!filter || (q.title + " " + q.subject + " " + q.topic).toLowerCase().includes(filter))); put(listBox, d.length ? h("ul", { class: "quizgrid" }, ...d.map(quizCard)) : h("p", { class: "notice soft" }, ctx.data.quizzes.length ? "No quizzes match that search." : "No quizzes yet. Build one, paste a list, or turn your notes into questions. Or explore the example from the You page.")); };
  put(box, h("h1", { tabindex: "-1" }, "My ", h("em", {}, "quizzes")), h("div", { class: "actions" }, h("a", { class: "btn", href: "#/quiz/new" }, icon("plus"), "New quiz"), h("a", { class: "btn ghost", href: "#/notes" }, icon("wand"), "Notes to quiz"), h("a", { class: "btn ghost", href: "#/import" }, icon("download"), "Paste or import")),
    ctx.data.quizzes.length > 4 ? field({ id: "qsearch", label: "Find a quiz", type: "search", oninput: (e) => { filter = e.target.value.trim().toLowerCase(); paintList(); } }) : null, folderBox, listBox, h("p", {}, h("a", { href: "#/bank" }, "Search every question in the question bank")));
  paintFolders(); paintList(); return box;
}

// ---- one quiz's home ----
export function viewQuiz(id) {
  const box = h("div", { class: "view" }); const quiz = ctx.data.quizzes.find((q) => q.id === id); if (!quiz) return notFound(box, "That quiz is not here.");
  const n = quiz.questions.length; const secs = quiz.questions.reduce((s, q) => s + (q.time || 20), 0); const rs = ctx.data.results.filter((r) => r.quizId === quiz.id);
  const act = (href, ic, title, sub, cls = "") => h("a", { class: "actcard " + cls, href }, icon(ic), h("strong", {}, title), h("span", { class: "muted" }, sub));
  const types = {}; for (const q of quiz.questions) types[q.type] = (types[q.type] ?? 0) + 1;
  put(box, h("a", { class: "btn ghost small", href: "#/quizzes" }, icon("left"), "My quizzes"), h("h1", { tabindex: "-1" }, quiz.title), h("p", { class: "lede" }, [quiz.subject, quiz.topic].filter(Boolean).join(" · "), quiz.description ? (quiz.subject || quiz.topic ? ". " : "") + quiz.description : ""),
    h("p", { class: "chips" }, h("span", { class: "chip" }, plural(n, "question")), h("span", { class: "chip" }, `${maxPoints(quiz)} points`), h("span", { class: "chip" }, `about ${Math.max(1, Math.round(secs / 60))} min`), ...Object.entries(types).map(([t, c]) => h("span", { class: "chip type" }, `${c} ${TYPES[t].toLowerCase()}`))),
    n ? null : notice("soft", "This quiz has no questions yet. ", h("a", { href: `#/quiz/${quiz.id}/edit` }, "Add some"), "."),
    h("section", { "aria-labelledby": "ph" }, h("h2", { id: "ph" }, "Play it"), h("div", { class: "actgrid" },
      act(`#/play/${quiz.id}`, "play", "Solo practice", "Play it yourself and see your score"), act(`#/team/${quiz.id}`, "users", "Team buzz", "Teams on one screen, with a steal rule"), act(`#/pass/${quiz.id}`, "right", "Pass the device", "Take turns on one device"),
      act(`#/board/${quiz.id}`, "trophy", "Category board", "Pick a tile, answer for points, one bonus tile"), act(`#/ladder/${quiz.id}`, "up", "Ladder", "Climb together with three lifelines"), act(`#/race/${quiz.id}`, "flame", "Race", "Along a track with catch-up"), act(`#/goal/${quiz.id}`, "users", "Class goal", "One target, the whole class together"), act(`#/quiz/${quiz.id}/bingo`, "spark", "Bingo", "Printed cards, all different"),
      act(`#/quiz/${quiz.id}/cards`, "class", "Paper cards", "Pupils hold up cards, you type what you see"), act(`#/quiz/${quiz.id}/share`, "share", "Homework link and QR", "Pupils play on their own device and send back a code"))),
    h("section", { "aria-labelledby": "prh" }, h("h2", { id: "prh" }, "Practise"), h("div", { class: "actgrid" }, act(`#/flash/${quiz.id}`, "class", "Flashcards", "Flip through, with read aloud if the device has a voice"), act(`#/learn/${quiz.id}`, "up", "Learn", "Recognise, type it, mastered"), act(`#/test/${quiz.id}/${(Date.now() % 100000) + 1}/${Math.min(10, Math.max(1, n))}`, "clock", "Test", "A seeded test with no hints"))),
    (ctx.data.folders ?? []).length ? h("div", { class: "field narrow" }, h("label", { for: "qfolder" }, "Folder"), h("select", { id: "qfolder", onchange: (e) => { saveQuiz({ ...quiz, folder: e.target.value }); ctx.say("Folder changed."); } }, h("option", { value: "" }, "Unfiled"), ...ctx.data.folders.map((f) => h("option", { value: f.id, selected: f.id === quiz.folder }, f.name)))) : null,
    h("section", { "aria-labelledby": "mh" }, h("h2", { id: "mh" }, "Manage"), h("div", { class: "actgrid" }, act(`#/quiz/${quiz.id}/check`, "check", "Check the questions", "Spot weak wording, with fixes you can undo"),
      act(`#/quiz/${quiz.id}/edit`, "pencil", "Edit questions", "Add, reorder, duplicate"), act(`#/quiz/${quiz.id}/notes`, "wand", "Notes to questions", "Suggest questions from pasted text"), act(`#/quiz/${quiz.id}/print`, "print", "Print", "Paper quiz, answer sheet and mark scheme"),
      act(`#/insights/${quiz.id}`, "insights", "Insights", rs.length ? `${plural(rs.length, "result")} so far` : "No results yet"), act(`#/quiz/${quiz.id}/import`, "download", "Paste or import", "Add questions from text or CSV"))),
    h("section", { class: "card", "aria-labelledby": "xh" }, h("h2", { id: "xh" }, "Export and copies"), h("p", { class: "muted" }, "Files stay on your device. A quiz file keeps pictures, and can be opened in Rally on any device with the You page."),
      h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: async () => { const imgs = await exportImages([...new Set(quiz.questions.map((q) => q.img).filter(Boolean))]); download(`${slug(quiz.title)}.rally.json`, quizFile(quiz, imgs), "application/json"); ctx.say("Quiz file downloaded."); } }, icon("download"), "Quiz file (JSON)"),
        h("button", { class: "btn ghost", type: "button", onclick: () => { download(`${slug(quiz.title)}.csv`, quizToCsv(quiz), "text/csv"); ctx.say("CSV downloaded."); } }, icon("download"), "CSV"), h("button", { class: "btn ghost", type: "button", onclick: () => { download(`${slug(quiz.title)}.txt`, quizToText(quiz), "text/plain"); ctx.say("Text file downloaded."); } }, icon("download"), "Plain text"),
        h("button", { class: "btn ghost", type: "button", onclick: () => { const c = saveQuiz({ ...structuredClone(quiz), id: makeId(), title: quiz.title + " (copy)", example: false, questions: quiz.questions.map((q) => ({ ...structuredClone(q), id: makeId() })) }); ctx.say("Copy made."); ctx.go(`#/quiz/${c.id}`); } }, icon("copy"), "Make a copy"),
        h("button", { class: "btn ghost danger", type: "button", onclick: () => { if (confirm(`Delete "${quiz.title}"? Results for it will stay in the gradebook.`)) { ctx.commit({ ...ctx.data, quizzes: ctx.data.quizzes.filter((q) => q.id !== quiz.id) }); ctx.say("Quiz deleted."); ctx.go("#/quizzes"); } } }, icon("trash"), "Delete"))),
    n ? h("section", { "aria-labelledby": "lh" }, h("h2", { id: "lh" }, "The questions"), h("ol", { class: "qlist compact" }, ...quiz.questions.map((q, i) => h("li", { class: "qitem" }, h("div", { class: "qi-top" }, h("span", { class: "qi-n" }, String(i + 1)), h("span", { class: "chip type" }, TYPES[q.type])), h("p", { class: "qi-text" }, q.type === "cloze" ? q.text : q.prompt))))) : null);
  return box;
}

// ---- paste or import ----
export function viewImport(quizId) {
  const box = h("div", { class: "view" }); const target = quizId ? ctx.data.quizzes.find((q) => q.id === quizId) : null; if (quizId && !target) return notFound(box, "That quiz is not here.");
  const st = { text: "", parsed: null, title: "" }; const out = h("div", { "aria-live": "polite" });
  function check(res, label) { st.parsed = res; paintOut(label); }
  function paintOut(label) {
    const r = st.parsed; if (!r) return put(out);
    put(out, h("section", { class: "card" }, h("h2", { tabindex: "-1", id: "res-h" }, `${plural(r.questions.length, "question")} found${label ? " in " + label : ""}`), r.problems.length ? h("div", { class: "notice soft" }, h("p", {}, h("strong", {}, `${plural(r.problems.length, "thing")} to look at:`)), h("ul", {}, ...r.problems.slice(0, 20).map((p) => h("li", {}, p.line ? `Line ${p.line}: ` : "", p.msg)))) : null,
      r.questions.length ? [h("ol", { class: "qlist compact" }, ...r.questions.slice(0, 50).map((q) => h("li", { class: "qitem" }, h("span", { class: "chip type" }, TYPES[q.type]), h("p", { class: "qi-text" }, q.type === "cloze" ? q.text : q.prompt), h("p", { class: "qi-ans" }, "Answer: ", expectedText(q))))),
        !target ? field({ id: "newtitle", label: "Name the new quiz", value: st.title || r.meta?.title || "", max: LIMITS.title, oninput: (e) => (st.title = e.target.value) }) : null,
        h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: commit }, target ? `Add ${plural(r.questions.length, "question")} to "${target.title}"` : "Create the quiz")) ] : h("p", { class: "muted" }, "Nothing could be read yet. Check the format below.")));
    box.querySelector("#res-h")?.focus();
  }
  function commit() {
    const r = st.parsed; if (!r?.questions.length) return; let saved;
    if (target) { const room = LIMITS.questions - target.questions.length; saved = saveQuiz({ ...target, questions: [...target.questions, ...r.questions.slice(0, room).map((q) => ({ ...q, id: makeId() }))] }); }
    else saved = saveQuiz(newQuiz({ title: oneLine(st.title || r.meta?.title || "Imported quiz", LIMITS.title), subject: r.meta?.subject ?? "", topic: r.meta?.topic ?? "", questions: r.questions }));
    ctx.say(`${plural(r.questions.length, "question")} added.`); ctx.go(`#/quiz/${saved.id}/edit`);
  }
  const ta = field({ id: "paste", label: "Paste your questions", type: "textarea", rows: 10, hint: "Use the format below. Questions can be multiple choice, true/false, short answer, number, ordering, matching or fill-the-gap.", value: "", spellcheck: false, oninput: (e) => (st.text = e.target.value) });
  const file = (id, label, accept, fn) => h("div", { class: "field" }, h("label", { for: id }, label), h("input", { id, type: "file", accept, onchange: async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 5e6 && !/json/.test(accept)) { ctx.say("That file is too large."); return; } fn(f); } }));
  put(box, target ? h("a", { class: "btn ghost small", href: `#/quiz/${target.id}/edit` }, icon("left"), "Back to the quiz") : h("a", { class: "btn ghost small", href: "#/quizzes" }, icon("left"), "My quizzes"), h("h1", { tabindex: "-1" }, "Paste or import questions"),
    h("p", { class: "lede" }, "Nothing is added until you have looked at what was found."),
    h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); const r = parseQuizText(st.text); check(r, "your text"); } }, ta, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Check my text"), h("button", { class: "btn ghost", type: "button", onclick: () => { const t = box.querySelector("#paste"); t.value = TEXT_FORMAT_HELP; st.text = TEXT_FORMAT_HELP; ctx.say("Example text inserted."); } }, "Insert the example"))),
    h("section", { class: "card" }, h("h2", {}, "Or open a file"), h("div", { class: "grid2" },
      file("csvfile", "A CSV file", ".csv,text/csv", async (f) => check(parseQuizCsv(await f.text()), f.name)), file("txtfile", "A text file", ".txt,text/plain", async (f) => check(parseQuizText(await f.text()), f.name))),
      file("jsonfile", "A Rally quiz file (.json)", "application/json,.json", async (f) => { const r = parseImport(await f.text()); if (!r.ok) { check({ questions: [], problems: [{ line: 0, msg: r.error }] }, f.name); return; } await importImages(r.images); const m = mergeData(ctx.data, r.data); ctx.commit(m.data); ctx.say(`${plural(m.added, "item")} added.`); ctx.go(r.data.quizzes[0] ? `#/quiz/${r.data.quizzes[0].id}` : "#/quizzes"); })), out,
    h("section", { class: "card", "aria-labelledby": "fmt" }, h("h2", { id: "fmt" }, "The text format"), h("p", { class: "muted" }, "Start each question with a marker: Q: (multiple choice), TF:, SA: (short answer), NUM: (number), ORDER:, MATCH: or GAP:. Mark the correct choice with * or add an Answer: line. Why:, Time: and Points: are optional. Blank lines are ignored."), h("pre", { class: "codeblock", tabindex: "0", "aria-label": "Example text format" }, TEXT_FORMAT_HELP),
      h("h3", {}, "CSV"), h("p", { class: "muted" }, "A header row, then one question per row. Columns: type, question, answer, wrong1 to wrong5, explanation, time, points. Leave type empty and it is worked out: wrong answers make it multiple choice, true or false makes it true/false, otherwise short answer. Separate alternative short answers with |."), h("pre", { class: "codeblock", tabindex: "0", "aria-label": "Example CSV" }, CSV_HELP)));
  return box;
}

// ---- printable paper quiz, answer sheet and mark scheme ----
export function viewPrint(id) {
  const box = h("div", { class: "view" }); const quiz = ctx.data.quizzes.find((q) => q.id === id); if (!quiz) return notFound(box, "That quiz is not here.");
  const opt = { paper: true, sheet: false, scheme: true, name: true, ab: false, seed: (Date.now() % 9000) + 1 }; const sheet = h("div", { class: "papers" }); applyPrint(sheet);
  const gapLine = (a) => "_".repeat(Math.max(8, Math.min(24, Math.max(...a.map((x) => x.length)) + 4)));
  const qBody = (q, i) => {
    const num = h("span", { class: "pq-n" }, `${i + 1}.`); const pts = h("span", { class: "pq-pts" }, `[${q.points}]`);
    const prompt = q.type === "cloze" ? clozeParts(q.text).map((p) => (p.t === "gap" ? gapLine(p.answers) : p.v)).join("") : q.prompt;
    return h("li", { class: "pq" }, h("div", { class: "pq-head" }, num, h("span", { class: "pq-t" }, prompt), pts), q.img && q.type !== "hotspot" ? imgEl(q.img, "Picture for the question") : null,
      q.type === "mc" ? h("ul", { class: "pq-opts" }, ...q.options.map((o, k) => h("li", {}, `( ) ${LETTERS[k]}. ${o}`))) : q.type === "tf" ? h("p", { class: "pq-opts" }, "( ) True      ( ) False") : q.type === "short" ? h("p", { class: "pq-line" }, "Answer: " + "_".repeat(36))
      : q.type === "order" ? h("ul", { class: "pq-opts" }, ...[...q.items].sort((a, b) => a.localeCompare(b)).map((s) => h("li", {}, `[  ] ${s}`)), h("li", { class: "pq-note" }, "Write 1, 2, 3 in the boxes to show the order.")) : q.type === "match" ? h("div", { class: "pq-match" }, h("ul", {}, ...q.pairs.map((p, k) => h("li", {}, `${k + 1}. ${p.a}`))), h("ul", {}, ...[...q.pairs].sort((a, b) => a.b.localeCompare(b.b)).map((p, k) => h("li", {}, `${LETTERS[k]}. ${p.b}`))), h("p", { class: "pq-note" }, "Write the letter next to each number.")) : paperBody(q));
  };
  function paint() {
    const parts = []; const versions = opt.ab && quiz.questions.length > 1 ? twoVariants(quiz, opt.seed) : [{ label: "", questions: quiz.questions }];
    for (const ver of versions) { const vt = ver.label ? `${quiz.title} (Version ${ver.label})` : quiz.title;
    if (opt.paper) parts.push(h("section", { class: "paper" }, h("header", { class: "paperhead" }, h("h2", {}, vt), opt.name ? h("p", { class: "nameline" }, "Name: ____________________    Date: ______________    Score: ______ / ", maxPoints(quiz)) : null, h("p", { class: "tiny" }, [quiz.subject, quiz.topic].filter(Boolean).join(" · "))), h("ol", { class: "pqlist" }, ...ver.questions.map(qBody))));
    if (opt.sheet) parts.push(h("section", { class: "paper" }, h("header", { class: "paperhead" }, h("h2", {}, `${vt}: answer sheet`), h("p", { class: "nameline" }, "Name: ____________________    Date: ______________")),
      h("ol", { class: "sheetlist" }, ...ver.questions.map((q, i) => h("li", {}, h("span", { class: "sh-n" }, `${i + 1}.`), q.type === "mc" ? h("span", { class: "sh-b" }, ...q.options.map((_, k) => h("span", { class: "bubble" }, LETTERS[k]))) : q.type === "tf" ? h("span", { class: "sh-b" }, h("span", { class: "bubble wide" }, "True"), h("span", { class: "bubble wide" }, "False")) : h("span", { class: "sh-line" }))))));
    if (opt.scheme) parts.push(h("section", { class: "paper" }, h("header", { class: "paperhead" }, h("h2", {}, `${vt}: mark scheme`), h("p", { class: "tiny" }, `Total ${maxPoints(quiz)} marks. Typos in longer short answers are accepted unless noted. Teachers only.`)),
      h("table", { class: "scheme" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "No."), h("th", { scope: "col" }, "Type"), h("th", { scope: "col" }, "Answer"), h("th", { scope: "col" }, "Marks"), h("th", { scope: "col" }, ver.label ? "Notes (original question number)" : "Notes"))), h("tbody", {}, ...ver.questions.map((q, i) => h("tr", {}, h("td", {}, String(i + 1)), h("td", {}, TYPES[q.type]), h("td", {}, q.type === "mc" || q.type === "multi" ? keyText(q) : expectedText(q)), h("td", {}, String(q.points)), h("td", {}, [q.explain || "", ver.label ? `was question ${q.was + 1}` : ""].filter(Boolean).join(" · "))))))));
    }
    put(sheet, ...parts);
  }
  const chk = (key, label) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: opt[key], onchange: (e) => { opt[key] = e.target.checked; paint(); } }), label);
  put(box, h("div", { class: "noprint" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back to the quiz"), h("h1", { tabindex: "-1" }, "Print: ", h("em", {}, quiz.title)), h("p", { class: "lede" }, "Choose what to print, then press Print. Each part starts on a new page. Keep the mark scheme away from pupils. Two versions help when pupils sit close together; each has its own key."), printOptions(sheet),
    h("div", { class: "card" }, h("div", { class: "checkrow" }, chk("paper", "The paper quiz"), chk("name", "Name and date lines"), chk("sheet", "A separate answer sheet"), chk("scheme", "The mark scheme (teachers)"), chk("ab", "Two versions, A and B (different order and choices, with a key for each)")), h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print"), "Print")))), sheet);
  paint(); return box;
}
void topicOf; void bar; void cleanQuiz; void usedImages; void clozeGaps; void today; void latestPerPupil; void percent;
