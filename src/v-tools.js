// The question bank, the quality checker, flashcards, learn mode, seeded tests, the retrieval starter and the class tools
// (random picker, team maker). The rules are in bank.js, quality.js, learn.js, retrieval.js and tools.js; these views draw them.
import { ctx } from "./ctx.js";
import { h, put, icon, plural, seg, field, notice } from "./ui.js";
import { bankItems, searchBank, facets, drawFromBank, quizFromPicks, mergeQuizzes, diffLabel } from "./bank.js";
import { checkQuiz, applyQuizFix, suggestDistractors, addOption } from "./quality.js";
import { retrievalStarter } from "./retrieval.js";
import { learnQueue, learnSummary, learnReview, stageQuestion, flashcardsOf, makeTest, testLink, STAGES } from "./learn.js";
import { makePicker, pick, turnsLeft, makeTeams } from "./tools.js";
import { keyOf, review } from "./leitner.js";
import { runSession, summaryView, notFound } from "./v-play.js";
import { saveQuiz } from "./v-edit.js";
import { TYPES, DIFFS, expectedText } from "./quiz.js";
import { today, makeId, plural as pl } from "./util.js";
import { speechAvailable, readButton } from "./speech.js";

const quizOf = (id) => ctx.data.quizzes.find((q) => q.id === id);
const seedNow = () => (Date.now() % 100000) + 1;

// ================= the bank =================
export function viewBank() {
  const box = h("div", { class: "view bankview" }); const items = bankItems(ctx.data); const F = facets(items);
  const f = { text: "", topic: "", diff: 0, skill: "", type: "", quizId: "" }; const sel = new Set(); const list = h("div"), status = h("p", { class: "muted", role: "status" }); const bar = h("div", { class: "actions" });
  const opt = (v, l, cur) => h("option", { value: v, selected: String(v) === String(cur) }, l);
  const sel_ = (id, label, key, opts) => h("div", { class: "field" }, h("label", { for: id }, label), h("select", { id, onchange: (e) => { f[key] = key === "diff" ? Number(e.target.value) : e.target.value; paint(); } }, opt("", "Any", ""), ...opts));
  function chosen() { return items.filter((it) => sel.has(it.key)); }
  function paint() {
    const found = searchBank(items, f); const shown = found.slice(0, 120);
    put(status, `${plural(found.length, "question")} found${found.length > shown.length ? `, showing the first ${shown.length}` : ""}. ${sel.size} selected.`);
    put(list, h("ul", { class: "qlist bank" }, ...shown.map((it) => h("li", { class: "qitem" }, h("label", { class: "check" }, h("input", { type: "checkbox", checked: sel.has(it.key), onchange: (e) => { if (e.target.checked) sel.add(it.key); else sel.delete(it.key); paintBar(); put(status, `${plural(found.length, "question")} found. ${sel.size} selected.`); } }), h("span", {}, h("span", { class: "chip type" }, TYPES[it.q.type]), " ", it.text.slice(0, 160))), h("p", { class: "muted tiny" }, [it.quizTitle, it.topic, it.diff ? DIFFS[it.diff] : "", it.skill].filter(Boolean).join(" · "), " ", h("a", { href: `#/quiz/${it.quizId}/q/${it.q.id}` }, "Open"))))));
    paintBar();
  }
  function paintBar() {
    const n = sel.size; put(bar, h("button", { class: "btn", type: "button", disabled: !n, onclick: () => { const q = saveQuiz(quizFromPicks(chosen(), { title: "Quiz from the bank" })); ctx.say("New quiz made from the bank."); ctx.go(`#/quiz/${q.id}/edit`); } }, icon("plus"), `Make a quiz from ${n || "the"} selected`),
      ctx.data.quizzes.length ? h("span", { class: "inline" }, h("label", { class: "sr", for: "addto" }, "Add to quiz"), h("select", { id: "addto" }, ...ctx.data.quizzes.map((z) => h("option", { value: z.id }, z.title))), h("button", { class: "btn ghost", type: "button", disabled: !n, onclick: () => { const id = box.querySelector("#addto").value; const z = quizOf(id); const add = chosen().map((it) => ({ ...structuredClone(it.q), id: makeId() })); saveQuiz({ ...z, questions: [...z.questions, ...add] }); ctx.say(`${plural(add.length, "question")} added to ${z.title}.`); sel.clear(); paint(); } }, "Add to quiz")) : null,
      h("button", { class: "btn ghost", type: "button", disabled: !n, onclick: () => { sel.clear(); paint(); } }, "Clear selection"));
  }
  const draw = { n: 10, seed: seedNow(), balance: true };
  put(box, h("h1", { tabindex: "-1" }, "Question ", h("em", {}, "bank")), h("p", { class: "lede" }, "Every question from every quiz, in one searchable place. Tick some to build a new quiz, or draw a random set. Copies are made, so editing the new quiz never changes the originals."),
    h("form", { class: "card filters", role: "search", onsubmit: (e) => e.preventDefault() }, field({ id: "bsearch", label: "Search", value: "", type: "search", hint: "Looks in the question, the answer and the tags.", oninput: (e) => { f.text = e.target.value; paint(); } }),
      h("div", { class: "grid3" }, sel_("btopic", "Topic", "topic", F.topics.map((t) => opt(t, t, ""))), sel_("bdiff", "Difficulty", "diff", [1, 2, 3].map((d) => opt(d, DIFFS[d], ""))), sel_("btype", "Kind", "type", F.types.map((t) => opt(t, TYPES[t] ?? t, ""))), sel_("bskill", "Skill", "skill", F.skills.map((t) => opt(t, t, ""))), sel_("bquiz", "Quiz", "quizId", ctx.data.quizzes.map((z) => opt(z.id, z.title, ""))))),
    h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); const picks = drawFromBank(items, { ...f, n: draw.n, seed: draw.seed, balance: draw.balance }); sel.clear(); picks.forEach((p) => sel.add(p.key)); paint(); ctx.say(`${plural(picks.length, "question")} drawn.`); } }, h("h2", {}, "Draw at random"),
      h("div", { class: "grid3" }, h("div", { class: "field" }, h("label", { for: "dn" }, "How many"), h("input", { id: "dn", type: "number", min: 1, max: 60, value: draw.n, oninput: (e) => (draw.n = Math.max(1, Number(e.target.value) || 10)) })), h("div", { class: "field" }, h("label", { for: "dseed" }, "Seed"), h("input", { id: "dseed", type: "number", min: 1, value: draw.seed, oninput: (e) => (draw.seed = Number(e.target.value) || 1) }), h("p", { class: "hint" }, "The same seed and filters give the same draw.")), h("label", { class: "check" }, h("input", { type: "checkbox", checked: true, onchange: (e) => (draw.balance = e.target.checked) }), "Spread across topics")),
      h("button", { class: "btn", type: "submit" }, icon("wand"), "Draw")),
    status, bar, list,
    ctx.data.quizzes.length > 1 ? h("details", { class: "card" }, h("summary", {}, "Merge quizzes"), h("p", { class: "muted" }, "Combine quizzes into one new quiz. Repeated questions are left out."), (() => { const picks = new Set(); return h("form", { onsubmit: (e) => { e.preventDefault(); const qs = ctx.data.quizzes.filter((z) => picks.has(z.id)); if (qs.length < 2) return ctx.say("Choose at least two quizzes."); const r = mergeQuizzes(qs); const z = saveQuiz(r.quiz); ctx.say(`Merged. ${plural(r.dropped, "repeat")} left out.`); ctx.go(`#/quiz/${z.id}`); } }, ...ctx.data.quizzes.map((z) => h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => (e.target.checked ? picks.add(z.id) : picks.delete(z.id)) }), z.title)), h("button", { class: "btn", type: "submit" }, "Merge into a new quiz")); })()) : null);
  paint(); return box;
}

// ================= the quality checker =================
export function viewCheck(id) {
  const quiz0 = quizOf(id); const box = h("div", { class: "view checkview" }); if (!quiz0) return notFound(box, "That quiz is not here.");
  const undo = []; const out = h("div"); const bank = bankItems(ctx.data); let sugg = {};
  const cur = () => quizOf(id);
  const write = (questions, msg) => { undo.push(cur().questions); saveQuiz({ ...cur(), questions }); ctx.say(msg); paint(); box.querySelector("#undofix").focus(); };
  const bar = () => h("div", { class: "actions" }, h("button", { class: "btn ghost", id: "undofix", type: "button", disabled: !undo.length, onclick: () => { const p = undo.pop(); saveQuiz({ ...cur(), questions: p }); ctx.say("Fix undone."); paint(); } }, icon("left"), `Undo last fix${undo.length ? ` (${undo.length})` : ""}`));
  function paint() {
    const quiz = cur(); const r = checkQuiz(quiz); const flagged = r.items.filter((x) => x.issues.length);
    put(out, bar(), h("p", { class: "muted", role: "status" }, r.count ? `${plural(r.count, "thing")} to look at in ${quiz.questions.length} questions. There is no score: these are prompts for your judgement, and you know your class.` : "Nothing to flag. That does not mean it is perfect, only that none of the usual snags showed up."),
      r.quizLevel.length ? h("section", { class: "card" }, h("h2", {}, "Across the quiz"), h("ul", { class: "issues" }, ...r.quizLevel.map((x) => h("li", { class: "issue " + x.severity }, h("p", {}, x.message), x.fix ? h("button", { class: "btn small", type: "button", onclick: () => write(applyQuizFix(quiz, x.fix, seedNow()), "Fixed.") }, x.fix.label) : null)))) : null,
      ...flagged.map((it) => { const q = quiz.questions[it.index]; return h("section", { class: "card", "aria-label": `Question ${it.index + 1}` }, h("h2", {}, `Question ${it.index + 1}`), h("p", { class: "qi-text" }, q.type === "cloze" ? q.text : q.prompt),
        h("ul", { class: "issues" }, ...it.issues.map((x) => h("li", { class: "issue " + x.severity }, h("p", {}, h("span", { class: "chip" }, x.severity === "fix" ? "Worth fixing" : "Consider"), " ", x.message), x.fix ? h("button", { class: "btn small", type: "button", onclick: () => write(quiz.questions.map((z) => (z.id === q.id ? x.fix.apply(z) : z)), "Fixed.") }, x.fix.label) : null))),
        q.type === "mc" && q.options.length < 6 ? suggestBlock(quiz, q) : null, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}/q/${q.id}` }, icon("pencil"), "Edit this question")); }));
    const f = box.querySelector("#undofix"); void f;
  }
  function suggestBlock(quiz, q) {
    const got = sugg[q.id]; return h("div", { class: "suggest" }, h("button", { class: "btn ghost small", type: "button", onclick: () => { sugg[q.id] = suggestDistractors(q, bank, { n: 4, seed: seedNow() }); paint(); } }, icon("wand"), got ? "Suggest others" : "Suggest wrong answers"),
      got ? (got.length ? h("ul", { class: "plainlist" }, ...got.map((t) => h("li", {}, h("span", {}, t), " ", h("button", { class: "btn small", type: "button", "aria-label": `Add ${t} as a choice`, onclick: () => { sugg[q.id] = got.filter((x) => x !== t); write(quiz.questions.map((z) => (z.id === q.id ? addOption(z, t) : z)), "Choice added."); } }, "Add")))) : h("p", { class: "muted" }, "No good suggestions from your other questions. Think of a mistake a pupil might really make.")) : null, h("p", { class: "muted tiny" }, "Suggestions come from answers in your own other questions, and common number slips. Check each one is wrong but believable."));
  }
  put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz0.id}` }, icon("left"), quiz0.title), h("h1", { tabindex: "-1" }, "Question ", h("em", {}, "check")), h("p", { class: "lede" }, "A read-through for the usual snags: giveaway wording, near-identical choices, negative stems, answers that sit in the same place. Rule-based, not generative AI, so it can miss things. You decide."),
    h("div", { class: "field narrow" }, h("label", { for: "agei" }, "Pupils' age"), h("select", { id: "agei", onchange: (e) => { saveQuiz({ ...cur(), age: Number(e.target.value) }); paint(); } }, ...[8, 9, 10, 11, 12, 13, 14, 15, 16].map((a) => h("option", { value: a, selected: (cur().age || 12) === a }, String(a))))), out);
  paint(); return box;
}

// ================= retrieval starter =================
export function viewStarter() {
  const box = h("div", { class: "view" }); const st = { n: 5, seed: seedNow() }; const out = h("div");
  const build = () => retrievalStarter(ctx.data, today(), { n: st.n, seed: st.seed });
  function paint() {
    const r = build(); put(out, r.items.length ? h("ol", { class: "plainlist starter" }, ...r.items.map((it) => { const z = quizOf(it.quizId); const q = z?.questions.find((x) => x.id === it.qid); return q ? h("li", { class: "card" }, h("p", { class: "qi-text" }, q.type === "cloze" ? q.text.replace(/\{\{[^}]*\}\}/g, "_____") : q.prompt), h("p", { class: "muted tiny" }, `${it.quizTitle} · ${it.reason}`)) : null; })) : notice("soft", "Nothing to draw on yet. Play or revise a quiz first."),
      r.items.length ? h("div", { class: "actions" }, h("button", { class: "btn big", type: "button", onclick: () => play(r) }, icon("play"), "Play the starter"), h("button", { class: "btn ghost", type: "button", onclick: () => window.print() }, icon("print"), "Print it"), h("button", { class: "btn ghost", type: "button", onclick: () => { st.seed = seedNow(); paint(); } }, "Draw again")) : null,
      r.items.length ? h("div", { class: "paper printonly" }, h("h2", {}, "Retrieval starter"), h("p", {}, "Five minutes, no notes."), h("ol", {}, ...r.items.map((it) => { const q = quizOf(it.quizId)?.questions.find((x) => x.id === it.qid); return q ? h("li", {}, q.type === "cloze" ? q.text.replace(/\{\{[^}]*\}\}/g, "_____") : q.prompt, h("div", { class: "pq-line" }, "Answer: ______________________")) : null; }))) : null);
  }
  function play(r) {
    document.body.classList.add("playing"); const items = r.items.map((it) => { const z = quizOf(it.quizId); const idx = z.questions.findIndex((x) => x.id === it.qid); return { q: z.questions[idx], idx, quizId: it.quizId }; }).filter((x) => x.q);
    runSession(box, { title: "Retrieval starter", kicker: "Starter", items, mode: "starter", quitHref: "#/starter", bonus: false, onAnswer: (it, a) => { const k = keyOf(it.quizId, it.q.id); const cards = { ...ctx.data.cards }; cards[k] = review(cards[k], a.res.correct, today()); ctx.commit({ ...ctx.data, cards }); return null; },
      onFinish: (sum) => { put(box, h("h1", { class: "playtitle" }, "Retrieval starter"), summaryView(sum, { quiz: null, headline: "Starter done", actions: [h("a", { class: "btn big", href: "#/starter" }, "Another starter"), h("a", { class: "btn ghost", href: "#/" }, "Home")] })); box.querySelector(".sumhead")?.focus(); } });
  }
  put(box, h("h1", { tabindex: "-1" }, "Retrieval ", h("em", {}, "starter")), h("p", { class: "lede" }, "A few questions from earlier lessons to open a lesson with: the ones due for revision first, mixed across topics, never more than two from one quiz."), h("div", { class: "field narrow" }, h("span", { class: "label" }, "How many"), seg("How many", [3, 5, 8].map((n) => [String(n), String(n)]), String(st.n), (v) => { st.n = Number(v); paint(); })), out);
  paint(); return box;
}

// ================= flashcards =================
export function viewFlash(id) {
  const quiz = quizOf(id); const box = h("div", { class: "view flashview" }); if (!quiz) return notFound(box, "That quiz is not here."); const cards = flashcardsOf(quiz); if (!cards.length) return notFound(box, "This quiz has nothing that works as a flashcard yet.", `#/quiz/${quiz.id}`, "Back");
  let i = 0, flipped = false;
  function paint() {
    const c = cards[i]; const face = h("div", { class: "flashcard" + (flipped ? " back" : ""), role: "group", "aria-label": `Card ${i + 1} of ${cards.length}` }, h("p", { class: "eyebrow" }, flipped ? "Answer" : "Question"), h("p", { class: "fc-text", id: "fctext" }, flipped ? c.back : c.front));
    put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Leave"), h("h1", { tabindex: "-1" }, "Flashcards"), h("p", { class: "muted" }, `Card ${i + 1} of ${cards.length}. Space flips, arrow keys move.`), face,
      h("div", { class: "actions center" }, h("button", { class: "btn ghost", type: "button", disabled: i === 0, onclick: () => { i--; flipped = false; paint(); } }, icon("left"), "Previous card"), h("button", { class: "btn big", id: "flip", type: "button", "aria-pressed": String(flipped), onclick: () => { flipped = !flipped; paint(); } }, flipped ? "Show the question" : "Flip the card"), h("button", { class: "btn ghost", type: "button", disabled: i === cards.length - 1, onclick: () => { i++; flipped = false; paint(); } }, "Next", icon("right"))),
      h("div", { class: "actions center" }, readButton(() => (flipped ? c.back : c.front)), h("button", { class: "btn ghost small", type: "button", onclick: () => { cards.sort(() => Math.random() - 0.5); i = 0; flipped = false; paint(); ctx.say("Cards shuffled."); } }, "Shuffle")));
    box.querySelector("#flip").focus();
  }
  const onKey = (e) => { if (!box.isConnected) return document.removeEventListener("keydown", onKey); if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return; if (e.key === "ArrowRight" && i < cards.length - 1) { i++; flipped = false; paint(); } else if (e.key === "ArrowLeft" && i > 0) { i--; flipped = false; paint(); } else if (e.key === " " && document.activeElement?.id !== "flip") { e.preventDefault(); flipped = !flipped; paint(); } };
  document.addEventListener("keydown", onKey); box.cleanup = () => document.removeEventListener("keydown", onKey); paint(); return box;
}

// ================= learn mode =================
export function viewLearn(id) {
  const box = h("div", { class: "view" }); const quiz = id ? quizOf(id) : null; if (id && !quiz) return notFound(box, "That quiz is not here."); const ids = quiz ? [quiz.id] : null; const t = today();
  const sm = learnSummary(ctx.data, ids); const { queue, dueCount, newCount } = learnQueue(ctx.data, t, { quizIds: ids });
  function go() {
    document.body.classList.add("playing"); const items = queue.map((c) => { const z = quizOf(c.quizId); const q = z?.questions.find((x) => x.id === c.qid); if (!q) return null; const sq = stageQuestion(q, c.stage, z, seedNow()); return { q: sq.q, idx: z.questions.indexOf(q), quizId: c.quizId, orig: q, step: sq.step, stage: c.stage }; }).filter(Boolean);
    runSession(box, { title: quiz ? quiz.title : "All quizzes", kicker: "Learn", items, mode: "learn", quitHref: quiz ? `#/learn/${quiz.id}` : "#/learn", bonus: false,
      onAnswer: (it, a) => { const k = keyOf(it.quizId, it.orig.id); const learn = { ...ctx.data.learn, [k]: learnReview(ctx.data.learn[k], a.res.correct, t) }; ctx.commit({ ...ctx.data, learn }); return null; },
      onFinish: (sum) => { const after = learnSummary(ctx.data, ids); put(box, h("h1", { class: "playtitle" }, "Learn"), summaryView(sum, { quiz: null, headline: "That is a good session", actions: [h("a", { class: "btn big", href: quiz ? `#/learn/${quiz.id}` : "#/learn" }, "Back to Learn"), h("a", { class: "btn ghost", href: quiz ? `#/quiz/${quiz.id}` : "#/" }, quiz ? "Back to the quiz" : "Home")], extra: h("p", { class: "muted" }, `${after.mastered} mastered, ${after.learning} learning, ${after.unseen} not met yet.`) })); box.querySelector(".sumhead")?.focus(); } });
  }
  put(box, quiz ? h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), quiz.title) : null, h("h1", { tabindex: "-1" }, "Learn ", h("em", {}, "it properly")), h("p", { class: "lede" }, `Each question climbs three steps: ${STAGES.join(", then ")}. Two right in a row moves it up. A miss only steps it back once. Mastered ones come back after a week, then two.`),
    h("div", { class: "statrow" }, h("div", { class: "stat" }, h("strong", {}, String(sm.mastered)), h("span", {}, "mastered")), h("div", { class: "stat" }, h("strong", {}, String(sm.learning)), h("span", {}, "learning")), h("div", { class: "stat" }, h("strong", {}, String(sm.unseen)), h("span", {}, "not met yet"))),
    queue.length ? h("div", { class: "actions" }, h("button", { class: "btn big", type: "button", onclick: go }, icon("play"), `Start (${queue.length})`)) : notice("soft", "Nothing is due. Come back tomorrow."), h("p", { class: "muted tiny" }, `${dueCount} due, ${newCount} new.`));
  return box;
}

// ================= seeded test =================
export function viewTest(id, seed, n) {
  const quiz = quizOf(id); const box = h("div", { class: "view" }); if (!quiz) return notFound(box, "That quiz is not here.");
  const test = makeTest(quiz, { n: Number(n) || 10, seed: Number(seed) || 1 });
  put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), quiz.title), h("h1", { tabindex: "-1" }, "Test ", h("em", {}, `${test.items.length} questions`)), h("p", { class: "lede" }, "No hints and no second tries. The same link gives the same questions, so a class can sit the same test."),
    h("p", { class: "muted tiny" }, `Link: ${location.origin}${location.pathname}${testLink(quiz.id, test.seed, test.items.length)}`),
    h("div", { class: "actions" }, h("button", { class: "btn big", type: "button", onclick: () => { document.body.classList.add("playing"); runSession(box, { title: quiz.title, kicker: "Test", items: test.items, mode: "test", quitHref: `#/quiz/${quiz.id}`, bonus: false,
      onFinish: (sum) => { const o = new Array(quiz.questions.length).fill("-"); for (const l of sum.log) o[l.item.idx] = l.res.correct ? "1" : l.res.partial ? "p" : "0"; ctx.commit({ ...ctx.data, results: [...ctx.data.results, { id: makeId(), quizId: quiz.id, classId: "", pupilId: "", who: ctx.data.settings.initials || "X", date: today(), mode: "test", score: sum.score, max: sum.max, outcomes: o.join(""), wrong: {}, code: "" }].slice(-20000) }); put(box, h("h1", { class: "playtitle" }, "Test"), summaryView(sum, { quiz, headline: "Test finished", actions: [h("a", { class: "btn big", href: `#/quiz/${quiz.id}` }, "Back to the quiz"), h("a", { class: "btn ghost", href: "#/" }, "Home")] })); box.querySelector(".sumhead")?.focus(); } }); } }, icon("play"), "Start the test"), h("a", { class: "btn ghost", href: `#/test/${quiz.id}/${seedNow()}/${test.items.length}` }, "A different set")));
  return box;
}

// ================= class tools: picker and team maker =================
export function viewTools(classId) {
  const c = ctx.data.classes.find((x) => x.id === classId); const box = h("div", { class: "view toolsview" }); if (!c) return notFound(box, "That class is not here.", "#/classes", "All classes");
  const ids = c.pupils.map((p) => p.id); const nameOf = (id) => c.pupils.find((p) => p.id === id)?.name ?? "?"; const absent = new Set(); let picker = makePicker(ids, seedNow()); let teams = null; const apart = []; const out = h("div", { class: "pickout", "aria-live": "polite" }), teamOut = h("div");
  const roster = h("fieldset", { class: "card" }, h("legend", {}, "Who is here?"), h("div", { class: "checks" }, ...c.pupils.map((p) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: true, onchange: (e) => (e.target.checked ? absent.delete(p.id) : absent.add(p.id)) }), p.name))));
  const doPick = () => { const r = pick(picker, [...absent]); put(out, r ? h("p", { class: "bigname" }, nameOf(r)) : h("p", { class: "muted" }, "Nobody left to pick.")); if (r) ctx.say(`${nameOf(r)}.`); };
  const makeIt = (k, seed) => { const here = ids.filter((i) => !absent.has(i)); const r = makeTeams(here, k, { seed, apart: apart.map((p) => [...p]) }); teams = { r, k, seed }; paintTeams(); };
  function paintTeams() {
    if (!teams) return put(teamOut); const t = teams.r; const list = t.teams ?? t;
    put(teamOut, h("ul", { class: "teamlist" }, ...list.map((g, i) => h("li", { class: "card" }, h("h3", {}, h("span", { class: "tbadge", "data-i": i }, icon("users")), `Team ${i + 1}`), h("p", {}, g.map(nameOf).join(", "))))), t.violations ? notice("soft", `Could not keep ${plural(t.violations, "pair")} apart with these team sizes.`) : null, h("button", { class: "btn ghost", type: "button", onclick: () => makeIt(teams.k, seedNow()) }, "Shuffle again"));
  }
  const a = h("select", { id: "apa", "aria-label": "First pupil" }, ...c.pupils.map((p) => h("option", { value: p.id }, p.name))), b = h("select", { id: "apb", "aria-label": "Second pupil" }, ...c.pupils.map((p, i) => h("option", { value: p.id, selected: i === 1 }, p.name)));
  const apartList = h("ul", { class: "plainlist" }); const paintApart = () => put(apartList, ...apart.map((p, i) => h("li", {}, `${nameOf(p[0])} and ${nameOf(p[1])} `, h("button", { class: "btn ghost small", type: "button", onclick: () => { apart.splice(i, 1); paintApart(); } }, "Remove"))));
  const kin = { k: 4 };
  put(box, h("a", { class: "btn ghost small", href: `#/class/${c.id}` }, icon("left"), c.name), h("h1", { tabindex: "-1" }, "Class ", h("em", {}, "tools")), h("p", { class: "lede" }, "A fair random picker and a team maker. Pupils are shown by initials only, and none of this leaves the device."),
    c.pupils.length < 2 ? notice("soft", "Add at least two pupils to the class first.") : [roster,
      h("section", { class: "card" }, h("h2", {}, "Random picker"), h("p", { class: "muted" }, "Everyone gets a turn before anyone goes twice, and nobody is picked back to back."), h("div", { class: "actions" }, h("button", { class: "btn big", type: "button", onclick: doPick }, icon("wand"), "Pick someone"), h("button", { class: "btn ghost", type: "button", onclick: () => { picker = makePicker(ids, seedNow()); put(out); ctx.say("Round restarted."); } }, "Start a new round")), out),
      h("section", { class: "card" }, h("h2", {}, "Team maker"), h("div", { class: "field" }, h("span", { class: "label" }, "How many teams?"), seg("Teams", [2, 3, 4, 5, 6].map((n) => [String(n), String(n)]), "4", (v) => (kin.k = Number(v)))),
        h("details", { class: "keys" }, h("summary", {}, "Keep two pupils apart"), h("div", { class: "grid3" }, h("div", { class: "field" }, h("label", { for: "apa" }, "First"), a), h("div", { class: "field" }, h("label", { for: "apb" }, "Second"), b)), h("button", { class: "btn ghost small", type: "button", onclick: () => { if (a.value !== b.value) { apart.push([a.value, b.value]); paintApart(); } } }, "Keep these two apart"), apartList),
        h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => makeIt(kin.k, seedNow()) }, "Make the teams")), teamOut)]);
  void pl; void speechAvailable; return box;
}
