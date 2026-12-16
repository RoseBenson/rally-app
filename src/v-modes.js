// Whole-class game shows on one shared screen: category board, ladder, race, class goal and bingo.
// All the rules live in modes.js and bingo.js (pure, tested). These views only draw them. Everything works from the keyboard,
// and Z (or the Oops button) undoes the last scoring step.
import { ctx } from "./ctx.js";
import { h, put, icon, shapeIcon, imgEl, plural, seg, notice } from "./ui.js";
import { isChoice, choiceLabels, choiceCorrect, expectedText, LETTERS, maxPoints } from "./quiz.js";
import { today, makeId } from "./util.js";
import * as M from "./modes.js";
import * as B from "./bingo.js";
import { podiumView } from "./v-team.js";
import { notFound } from "./v-play.js";
import { hostExtras } from "./v-types.js";
import { confetti } from "./motion.js";
import { play } from "./sound.js";

const NAMES = ["Triangles", "Diamonds", "Circles", "Squares", "Stars", "Hexagons"];
const seedNow = () => (Date.now() % 100000) + 1;
const quizOf = (id) => ctx.data.quizzes.find((q) => q.id === id);

function saveMode(quiz, mode, who, score, max, outcomes) {
  const o = outcomes ?? "-".repeat(quiz.questions.length);
  const rec = { id: makeId(), quizId: quiz.id, classId: "", pupilId: "", who, date: today(), mode, score, max, outcomes: o.padEnd(quiz.questions.length, "-").slice(0, quiz.questions.length), wrong: {}, code: "" };
  ctx.commit({ ...ctx.data, results: [...ctx.data.results, rec].slice(-20000), days: [...new Set([...ctx.data.days, today()])] });
}
const outcomesFor = (quiz, pairs) => { const o = new Array(quiz.questions.length).fill("-"); for (const [qid, v] of pairs) { const i = quiz.questions.findIndex((q) => q.id === qid); if (i >= 0) o[i] = v; } return o.join(""); };

/** a pausable countdown for the host. It never announces itself every second: only the end is spoken. */
export function hostTimer(seconds = 30) {
  let left = seconds, run = false, id = null; const out = h("output", { class: "hosttimer", "aria-label": "Countdown" }, String(left));
  const paint = () => { out.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; out.classList.toggle("low", left <= 5 && left > 0); };
  const stop = () => { run = false; clearInterval(id); btn.textContent = left ? "Start clock" : "Reset clock"; };
  const btn = h("button", { class: "btn ghost small", type: "button", onclick: () => { if (run) return stop(); if (!left) left = seconds; run = true; btn.textContent = "Pause clock"; id = setInterval(() => { left = Math.max(0, left - 1); paint(); if (!left) { stop(); ctx.say("Time is up."); play("wrong"); } }, 1000); } }, "Start clock");
  const len = h("select", { "aria-label": "Clock length", onchange: (e) => { stop(); seconds = left = Number(e.target.value); paint(); } }, ...[15, 30, 45, 60, 90].map((s) => h("option", { value: s, selected: s === seconds }, `${s} seconds`)));
  paint(); const el = h("div", { class: "timerpanel" }, out, btn, len); return { el, stop, reset: () => { stop(); left = seconds; paint(); } };
}

/** the question as a big host card; choice tiles are static unless onPick is given (then they are buttons) */
function questionBlock(q, { reveal = false, hidden = [], onPick = null, label = "" } = {}) {
  const choice = isChoice(q), labels = choice ? choiceLabels(q) : [], right = choice ? choiceCorrect(q) : -1;
  const tiles = choice ? h("div", { class: "tiles host n" + labels.length, role: "list", "aria-label": "Answer choices" }, ...labels.map((l, i) => {
    const gone = hidden.includes(i); const cls = "tile" + (onPick && !reveal ? "" : " static") + (reveal ? (i === right ? " right" : " dim") : "") + (gone ? " gone" : "");
    const kids = [shapeIcon(i), h("span", { class: "tl" }, LETTERS[i]), h("span", { class: "tt" }, gone ? "removed" : l)];
    return onPick && !reveal && !gone ? h("div", { role: "listitem" }, h("button", { class: cls, type: "button", "data-i": i, onclick: () => onPick(i) }, ...kids)) : h("div", { class: cls, role: "listitem", "data-i": i, "aria-hidden": gone ? "true" : false }, ...kids);
  })) : null;
  return h("div", { class: "hostq" }, label ? h("p", { class: "eyebrow" }, label) : null, h("h2", { class: "qprompt xl", tabindex: "-1" }, q.type === "cloze" ? (q.prompt || "Fill the gap: " + q.text.replace(/\{\{[^}]*\}\}/g, "_____")) : q.prompt),
    q.img && q.type !== "hotspot" ? imgEl(q.img, "Picture for the question") : null, hostExtras(q), tiles,
    reveal ? h("div", { class: "revealbox", "aria-live": "polite" }, h("p", { class: "fb-answer" }, "The answer: ", h("strong", {}, expectedText(q))), q.explain ? h("p", { class: "muted" }, q.explain) : null) : null);
}

const scoreboard = (teams, turn = -1, key = "score") => h("ol", { class: "scoreboard", "aria-label": "Scores" }, ...teams.map((t, i) => h("li", { class: "sc" + (i === turn ? " turn" : ""), "data-i": i }, shapeIcon(i, "shape sm"), h("span", { class: "sc-name" }, t.name), h("strong", { class: "sc-n" }, String(t[key])))));

/** shared setup form + undo wiring. build(cfg) returns { g, draw } ; the shell owns the box, undo and Z. */
function shell(box, quiz, title, blurb, { teams = [2, 6, 3], extra = () => [], names = true, start }) {
  const cfg = { n: teams[2], names: [...NAMES] }; let hist = M.makeUndo(), g = null, onKey = null, clock = null;
  const stop = () => { clock?.stop(); if (onKey) document.removeEventListener("keydown", onKey); onKey = null; document.body.classList.remove("playing"); };
  box.cleanup = stop;
  const api = {
    cfg, get g() { return g; }, set g(v) { g = v; },
    commit(fn) { hist.push(g); const r = fn(g); api.draw(); return r; },
    undo() { const p = hist.pop(); if (!p) { ctx.say("Nothing to undo."); return; } g = p; ctx.say("Undone."); api.draw(); },
    get canUndo() { return hist.size > 0; },
    clock() { clock?.stop(); clock = hostTimer(30); return clock; },
    frame(...kids) { return [h("div", { class: "playbar" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Leave"), h("span", { class: "pscore" }, title), h("button", { class: "btn ghost small", type: "button", disabled: !hist.size, onclick: () => api.undo(), "aria-keyshortcuts": "Z" }, "Oops, undo", h("kbd", { "aria-hidden": "true" }, "Z"))), h("h1", { class: "sr" }, `${title}: ${quiz.title}`), ...kids]; },
    draw() {}, stop,
  };
  function setup() {
    stop(); document.body.classList.remove("playing"); const nameBox = h("div", { class: "teamnames" });
    const paint = () => put(nameBox, ...Array.from({ length: cfg.n }, (_, i) => h("div", { class: "field teamfield" }, h("label", { for: "tn" + i }, h("span", { class: "tbadge", "data-i": i }, shapeIcon(i)), `Team ${i + 1}`), h("input", { id: "tn" + i, type: "text", maxlength: "20", value: cfg.names[i], oninput: (e) => (cfg.names[i] = e.target.value) }))));
    paint(); const extras = extra(cfg);
    put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back"), h("h1", { tabindex: "-1" }, title), h("p", { class: "lede" }, blurb),
      h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); begin(); } },
        names ? [h("div", { class: "field" }, h("span", { class: "label" }, "How many teams?"), seg("Number of teams", Array.from({ length: teams[1] - teams[0] + 1 }, (_, i) => [String(i + teams[0]), String(i + teams[0])]), String(cfg.n), (v) => { cfg.n = Number(v); paint(); })), nameBox] : null, ...extras,
        h("div", { class: "actions" }, h("button", { class: "btn big", type: "submit" }, icon("play"), "Start"))));
  }
  function begin() {
    hist = M.makeUndo(); const tn = Array.from({ length: cfg.n }, (_, i) => (cfg.names[i] || NAMES[i]).trim().slice(0, 20)); g = start(cfg, tn); document.body.classList.add("playing");
    onKey = (e) => { if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return; if (e.key.toLowerCase() === "z") { e.preventDefault(); api.undo(); } };
    document.addEventListener("keydown", onKey); api.draw();
  }
  api.setup = setup; api.restart = begin; return api;
}
const guard = (quiz, box, min = 1) => (!quiz ? notFound(box, "That quiz is not here.") : quiz.questions.length < min ? notFound(box, min > 1 ? `This needs at least ${min} questions.` : "That quiz has no questions yet.", `#/quiz/${quiz.id}/edit`, "Add some questions") : null);
const again = (api, quiz) => h("div", { class: "actions center" }, h("button", { class: "btn big", type: "button", onclick: () => api.restart() }, icon("play"), "Play again"), h("a", { class: "btn ghost", href: `#/quiz/${quiz.id}` }, "Back to the quiz"));
const endFocus = (box, msg) => { const t = box.querySelector("h1.playtitle, h1.sumhead"); if (t) { t.tabIndex = -1; t.focus(); } ctx.say(msg); };

// ================= BOARD =================
export function viewBoard(id) {
  const quiz = quizOf(id); const box = h("div", { class: "view boardview" }); const bad = guard(quiz, box, 4); if (bad) return bad;
  const conf = M.boardConfig(quiz);
  if (!conf) return notFound(box, "A board needs at least two categories with a question or two each. Give questions a topic tag, or build the board by hand.", `#/quiz/${quiz.id}/boardedit`, "Build a board");
  const api = shell(box, quiz, "Category board", `${quiz.title}. Teams take turns to pick a tile. One tile hides a bonus stake. Everything is read from topic and difficulty tags unless you build the board by hand.`, {
    teams: [2, 6, 3], extra: (cfg) => [h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => (cfg.steal = e.target.checked) }), "Steal: other teams can answer for half the points if the first team is wrong"), h("label", { class: "check" }, h("input", { type: "checkbox", checked: true, onchange: (e) => (cfg.bonus = e.target.checked ? 1 : 0) }), "Hide one bonus tile"), h("p", { class: "muted" }, h("a", { href: `#/quiz/${quiz.id}/boardedit` }, "Build the board by hand"))],
    start: (cfg, tn) => M.newBoard({ quiz, teams: tn, seed: seedNow(), bonus: cfg.bonus ?? 1, steal: !!cfg.steal }),
  });
  api.draw = () => {
    const g = api.g; if (g.phase === "end") return end(); const t = g.tiles[g.active]; const q = t ? g.qs[t.qid] : null;
    const grid = h("div", { class: "boardgrid", role: "group", "aria-label": "Board", style: `--cols:${g.cats.length}` }, ...g.cats.map((c, ci) => h("div", { class: "boardcol" }, h("div", { class: "boardhead" }, c.name), ...g.values.map((v, row) => {
      const i = M.tileAt(g, ci, row); if (i < 0) return h("div", { class: "boardtile gap", "aria-hidden": "true" }); const tl = g.tiles[i]; const open = tl.state === "open";
      return h("button", { class: "boardtile" + (open ? "" : " " + tl.state) + (i === g.active ? " active" : ""), type: "button", disabled: !open || g.phase !== "pick", "data-i": i, "aria-label": `${c.name}, ${v} points${open ? "" : tl.state === "won" ? ", won by " + g.teams[tl.by].name : ", missed"}`, onclick: () => { api.commit((x) => M.pickTile(x, i)); } }, open ? String(v) : tl.state === "won" ? "✓" : "–"); }))));
    const judge = () => g.phase === "question" ? h("div", { class: "judgebox", role: "group", "aria-label": "Judge the answer" }, h("p", { class: "muted" }, t.bonus ? `${g.teams[g.turn].name} answer alone for a stake of ${g.wager}. Right wins it, wrong loses half.` : g.tried.length ? "Wrong. Another team can answer for half the points." : `${g.teams[g.turn].name} choose. Who answered?`),
      ...g.teams.map((tm, ti) => (t.bonus && ti !== g.turn) || g.tried.includes(ti) ? null : h("div", { class: "judgerow" }, h("span", { class: "tr-name" }, shapeIcon(ti, "shape sm"), tm.name), h("button", { class: "btn good", type: "button", onclick: () => api.commit((x) => { const r = M.judgeTile(x, ti, true); if (r.ok) play("right"); }) }, icon("check"), "Correct"), h("button", { class: "btn bad", type: "button", onclick: () => api.commit((x) => { const r = M.judgeTile(x, ti, false); if (r.ok) play("wrong"); }) }, icon("x"), "Wrong"))),
      h("button", { class: "btn ghost", type: "button", onclick: () => api.commit((x) => M.revealTile(x)) }, "Nobody knows: show the answer")) : null;
    const wager = () => g.phase === "wager" ? h("form", { class: "card wagerbox", onsubmit: (e) => { e.preventDefault(); const v = e.target.elements.stake.value; api.commit((x) => M.setWager(x, v)); } }, h("h2", { tabindex: "-1" }, "Bonus tile"), h("p", {}, `${g.teams[g.turn].name}, name your stake. A right answer wins it; a wrong one loses half of it. You cannot go below zero.`), h("div", { class: "field" }, h("label", { for: "stake" }, `Stake (5 to ${M.maxWager(g)})`), h("input", { id: "stake", name: "stake", type: "number", inputmode: "numeric", min: 5, max: M.maxWager(g), step: 5, value: Math.min(M.maxWager(g), 200) })), h("button", { class: "btn big", type: "submit" }, "Lock in the stake")) : null;
    const reveal = () => g.phase === "reveal" ? h("div", { class: "hostbar" }, h("p", { class: "fb-head", role: "status" }, g.last.by >= 0 ? [icon("check"), h("strong", {}, `${g.teams[g.last.by].name} ${g.last.delta >= 0 ? "win" : "lose"} ${Math.abs(g.last.delta)}`)] : [icon("x"), h("strong", {}, g.tiles[g.last.tile].bonus && g.last.delta < 0 ? `${g.teams[g.turn].name} lose ${Math.abs(g.last.delta)}` : "Nobody scored")]), h("button", { class: "btn big", type: "button", id: "next", onclick: () => api.commit((x) => M.nextPick(x)) }, M.openTiles(g) ? "Next team picks" : "Final scores", icon("right"))) : null;
    const adj = h("details", { class: "keys" }, h("summary", {}, "Correct a score by hand"), h("div", { class: "adjgrid" }, ...g.teams.map((tm, ti) => h("div", { class: "adjrow" }, h("span", {}, tm.name), h("button", { class: "btn ghost small", type: "button", "aria-label": `${tm.name}: take off 100`, onclick: () => api.commit((x) => { x.teams[ti].score = Math.max(0, x.teams[ti].score - 100); }) }, "−100"), h("button", { class: "btn ghost small", type: "button", "aria-label": `${tm.name}: add 100`, onclick: () => api.commit((x) => { x.teams[ti].score += 100; }) }, "+100")))));
    put(box, ...api.frame(scoreboard(g.teams, g.turn), g.phase === "pick" ? h("p", { class: "turnline", role: "status" }, h("strong", {}, g.teams[g.turn].name), ", pick a tile.") : null,
      g.phase === "pick" || g.phase === "reveal" ? grid : null, wager(), q && (g.phase === "question" || g.phase === "reveal") ? questionBlock(q, { reveal: g.phase === "reveal", label: `${g.cats[t.cat].name} for ${t.bonus ? "a bonus stake" : t.value}` }) : null, g.phase === "question" ? api.clock().el : null, judge(), reveal(), adj));
    const f = box.querySelector(g.phase === "reveal" ? "#next" : g.phase === "pick" ? ".boardtile:not(:disabled)" : g.phase === "wager" ? "#stake" : ".qprompt"); f?.focus();
  };
  function end() {
    const g = api.g; api.stop(); document.body.classList.add("playing"); const open = g.tiles.filter((t) => t.state === "won");
    saveMode(quiz, "board", "Class (board)", open.reduce((s, t) => s + t.value, 0), g.tiles.reduce((s, t) => s + t.value, 0), outcomesFor(quiz, g.tiles.map((t) => [t.qid, t.state === "won" ? "1" : t.state === "missed" ? "0" : "-"])));
    put(box, h("h1", { class: "playtitle" }, "Final scores"), podiumView(g.teams.map((t, i) => ({ name: t.name, score: t.score, shape: i }))), again(api, quiz)); endFocus(box, "Board complete. Final scores are on screen.");
  }
  api.setup(); return box;
}

// ---- the board editor: pick a question for every tile ----
export function viewBoardEdit(id) {
  const quiz = quizOf(id); const box = h("div", { class: "view" }); if (!quiz) return notFound(box, "That quiz is not here.");
  const start = quiz.board ? structuredClone(quiz.board) : M.autoBoard(quiz) ?? { values: [100, 200, 300], cats: [{ name: "Category 1", qids: [] }, { name: "Category 2", qids: [] }] };
  const st = { values: [...start.values], cats: start.cats.map((c) => ({ name: c.name, qids: [...c.qids] })) }; const out = h("div");
  const qOpts = (cur) => [h("option", { value: "" }, "(empty)"), ...quiz.questions.map((q, i) => h("option", { value: q.id, selected: q.id === cur }, `${i + 1}. ${(q.type === "cloze" ? q.text : q.prompt).slice(0, 50)}`))];
  const paint = () => put(out, h("div", { class: "boardedit" }, ...st.cats.map((c, ci) => h("fieldset", { class: "card" }, h("legend", {}, `Category ${ci + 1}`), h("div", { class: "field" }, h("label", { for: "cn" + ci }, "Name"), h("input", { id: "cn" + ci, type: "text", maxlength: "30", value: c.name, oninput: (e) => (c.name = e.target.value) })),
    ...st.values.map((v, r) => h("div", { class: "field" }, h("label", { for: `bq${ci}_${r}` }, `${v} points`), h("select", { id: `bq${ci}_${r}`, onchange: (e) => (c.qids[r] = e.target.value) }, ...qOpts(c.qids[r])))),
    st.cats.length > 2 ? h("button", { class: "btn ghost small", type: "button", onclick: () => { st.cats.splice(ci, 1); paint(); } }, `Remove category ${ci + 1}`) : null))));
  const used = () => st.cats.flatMap((c) => c.qids.filter(Boolean)); void used;
  paint();
  put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), quiz.title), h("h1", { tabindex: "-1" }, "Build a board"), h("p", { class: "lede" }, "Up to six categories, up to five rows. Choose a question for each tile, easiest at the top. Leave a tile empty to skip it."),
    h("div", { class: "field" }, h("span", { class: "label" }, "Rows"), seg("Rows", [3, 4, 5].map((n) => [String(n), String(n)]), String(st.values.length), (v) => { st.values = M.BOARD_VALUES.slice(0, Number(v)); paint(); })), out,
    h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", disabled: false, onclick: () => { if (st.cats.length < 6) { st.cats.push({ name: `Category ${st.cats.length + 1}`, qids: [] }); paint(); } } }, icon("plus"), "Add a category"),
      h("button", { class: "btn", type: "button", onclick: () => { const cats = st.cats.map((c) => ({ name: (c.name || "Category").trim().slice(0, 30), qids: st.values.map((_, r) => c.qids[r] || "") })); const ok = cats.filter((c) => c.qids.some(Boolean)).length >= 2; if (!ok) { ctx.say("Fill at least two categories."); box.querySelector("#bemsg").textContent = "Fill at least two categories with a question each."; return; } ctx.commit({ ...ctx.data, quizzes: ctx.data.quizzes.map((x) => (x.id === quiz.id ? { ...x, board: { values: st.values, cats }, updated: today() } : x)) }); ctx.say("Board saved."); ctx.go(`#/board/${quiz.id}`); } }, "Save and play"),
      quiz.board ? h("button", { class: "btn ghost danger", type: "button", onclick: () => { ctx.commit({ ...ctx.data, quizzes: ctx.data.quizzes.map((x) => (x.id === quiz.id ? { ...x, board: null } : x)) }); ctx.go(`#/quiz/${quiz.id}`); } }, "Use tags instead") : null), h("p", { id: "bemsg", class: "err", role: "status" }));
  return box;
}

// ================= LADDER =================
export function viewLadder(id) {
  const quiz = quizOf(id); const box = h("div", { class: "view ladderview" }); const bad = guard(quiz, box, 4); if (bad) return bad; let shown = null;
  const api = shell(box, quiz, "Ladder", `${quiz.title}. The whole class climbs together, easy questions first. Three lifelines: 50:50, ask the class (you tally a show of hands) and skip. A wrong answer drops you to the last safe step.`, {
    names: false, extra: (cfg) => [h("div", { class: "field" }, h("span", { class: "label" }, "Rungs"), seg("Rungs", [5, 8, 10, 12].filter((n) => n <= quiz.questions.length).concat(quiz.questions.length < 5 ? [quiz.questions.length] : []).map((n) => [String(n), String(n)]), String(cfg.rungs ?? Math.min(10, quiz.questions.length)), (v) => (cfg.rungs = Number(v))))],
    start: (cfg) => { shown = null; return M.newLadder({ questions: quiz.questions, rungs: cfg.rungs ?? Math.min(10, quiz.questions.length), seed: seedNow(), safeEvery: 5 }); },
  });
  const answer = (correct) => api.commit((g) => { const q = M.ladderQ(g); shown = { q, correct }; M.ladderAnswer(g, correct); play(correct ? "right" : "wrong"); });
  api.draw = () => {
    const g = api.g; const q = M.ladderQ(g); if (g.phase !== "ask" && !shown) return end(); if (g.phase !== "ask") return feedback();
    const steps = h("ol", { class: "rungs", "aria-label": "The ladder, summit first" }, ...Array.from({ length: g.rungs }, (_, i) => g.rungs - 1 - i).map((i) => h("li", { class: "rung" + (i === g.rung ? " here" : i < g.rung ? " done" : "") + ((i + 1) % g.safeEvery === 0 || i === g.rungs - 1 ? " safe" : ""), "aria-current": i === g.rung ? "step" : false }, h("span", { class: "rn" }, String(i + 1)), (i + 1) % g.safeEvery === 0 && i < g.rungs - 1 ? h("span", { class: "chip" }, "safe step") : i === g.rungs - 1 ? h("span", { class: "chip" }, "summit") : null)));
    const life = h("div", { class: "lifelines", role: "group", "aria-label": "Lifelines" }, h("button", { class: "btn ghost", type: "button", disabled: !g.lifelines.fifty || q.type !== "mc" || q.options.length < 3, onclick: () => api.commit((x) => M.useFifty(x)) }, "50:50"), h("button", { class: "btn ghost", type: "button", disabled: !g.lifelines.ask, onclick: () => api.commit((x) => M.useAsk(x)) }, "Ask the class"), h("button", { class: "btn ghost", type: "button", disabled: !g.lifelines.skip || !g.spares.length, onclick: () => api.commit((x) => M.useSkip(x)) }, "Skip"));
    const choice = isChoice(q); const poll = g.poll && g.poll.counts.length ? (() => { const sh = M.pollShares(g.poll.counts); return h("div", { class: "pollbox card" }, h("h2", {}, "Show of hands"), h("p", { class: "muted" }, "Count the hands for each answer and tap to tally. This is the class, not a guess."), ...g.poll.counts.map((c, i) => h("div", { class: "pollrow" }, h("span", { class: "tl" }, LETTERS[i]), h("button", { class: "btn ghost small", type: "button", "aria-label": `Take one off ${LETTERS[i]}`, onclick: () => api.commit((x) => M.pollAdd(x, i, -1)) }, "−"), h("strong", {}, String(c)), h("button", { class: "btn ghost small", type: "button", "aria-label": `Add one to ${LETTERS[i]}`, onclick: () => api.commit((x) => M.pollAdd(x, i, 1)) }, "+"), h("span", { class: "muted" }, `${sh[i]}%`)))); })() : null;
    const open = box.dataset.showAns === g.rung + ":" + q.id;
    put(box, ...api.frame(h("div", { class: "ladderlayout" }, steps, h("div", {}, questionBlock(q, { hidden: g.hidden, label: `Rung ${g.rung + 1} of ${g.rungs}`, onPick: choice ? (i) => answer(i === (q.type === "tf" ? M.choiceRight(q) : M.choiceRight(q))) : null }), api.clock().el, !choice ? (open ? h("div", { class: "judgebox" }, h("p", { class: "fb-answer" }, "The answer: ", h("strong", {}, expectedText(q))), h("button", { class: "btn good", type: "button", onclick: () => answer(true) }, icon("check"), "The class got it"), h("button", { class: "btn bad", type: "button", onclick: () => answer(false) }, icon("x"), "Not this time")) : h("button", { class: "btn", type: "button", onclick: () => { box.dataset.showAns = g.rung + ":" + q.id; api.draw(); } }, "Show the answer")) : null, life, poll))));
    box.querySelector(".qprompt")?.focus();
  };
  function feedback() {
    const g = api.g; const { q, correct } = shown; shown = null; const fell = g.phase === "fell", won = g.phase === "won";
    put(box, ...api.frame(h("div", { class: "hostq" }, h("h2", { class: "qprompt xl", tabindex: "-1" }, correct ? (won ? "That is the summit." : "Right. Up one rung.") : "Not this time."), h("p", { class: "fb-answer" }, "The answer: ", h("strong", {}, expectedText(q))), q.explain ? h("p", { class: "muted" }, q.explain) : null, fell ? h("p", {}, `Back to ${g.secured ? `safe step ${g.secured}` : "the bottom"}.`) : null, h("button", { class: "btn big", type: "button", id: "cont", onclick: () => (g.phase === "ask" ? api.draw() : end()) }, g.phase === "ask" ? "Next rung" : "See how far you got", icon("right")))));
    box.querySelector("#cont")?.focus(); ctx.say(correct ? "Right." : "Not this time.");
  }
  function end() {
    const g = api.g; api.stop(); document.body.classList.add("playing"); const won = g.phase === "won"; const got = won ? g.rungs : g.secured; if (won) confetti();
    saveMode(quiz, "ladder", "Class (ladder)", g.history.filter((x) => x.correct).length, g.history.length || 1, outcomesFor(quiz, g.history.map((x, i) => [g.qs[x.rung]?.id, x.correct ? "1" : "0"])));
    put(box, h("h1", { class: "playtitle" }, won ? "The summit" : `Safe on step ${got || "the bottom"}`), h("p", { class: "lede" }, `${g.history.filter((x) => x.correct).length} right out of ${g.history.length} questions. ${won ? "The whole ladder, climbed together." : "Nothing is lost: have another go and see if the class can climb higher."}`), again(api, quiz)); endFocus(box, "Ladder over.");
  }
  api.setup(); return box;
}

// ================= RACE =================
export function viewRace(id) {
  const quiz = quizOf(id); const box = h("div", { class: "view raceview" }); const bad = guard(quiz, box, 3); if (bad) return bad; let marks = new Set();
  const api = shell(box, quiz, "Race", `${quiz.title}. Teams answer together on whiteboards. Tick every team that got it right and they move. Teams further behind get a catch-up step, so it stays close.`, {
    teams: [2, 4, 3], extra: (cfg) => [h("div", { class: "field" }, h("span", { class: "label" }, "Track length"), seg("Track length", [10, 15, 20].map((n) => [String(n), `${n} squares`]), String(cfg.track ?? 15), (v) => (cfg.track = Number(v)))), h("label", { class: "check" }, h("input", { type: "checkbox", checked: true, onchange: (e) => (cfg.catchup = e.target.checked) }), "Catch-up: a team 3 or more squares behind gets a bonus step")],
    start: (cfg, tn) => { marks = new Set(); return M.newRace({ questions: quiz.questions, teams: tn, track: cfg.track ?? 15, seed: seedNow(), catchup: cfg.catchup !== false }); },
  });
  api.draw = () => {
    const g = api.g; if (g.phase === "end") return end(); const q = M.raceQ(g); const reveal = g.phase === "reveal";
    const track = h("div", { class: "racetrack", role: "list", "aria-label": "The track" }, ...g.teams.map((t, i) => h("div", { class: "lane", role: "listitem", "data-i": i, "aria-label": `${t.name}: square ${t.pos} of ${g.track}` }, h("span", { class: "tr-name" }, shapeIcon(i, "shape sm"), t.name), h("div", { class: "cells", "aria-hidden": "true" }, ...Array.from({ length: g.track + 1 }, (_, c) => h("span", { class: "cell" + (c === t.pos ? " me" : c === g.track ? " finish" : "") }, c === t.pos ? shapeIcon(i, "shape sm") : c === g.track ? "⚑" : ""))), h("strong", { class: "sc-n" }, `${t.pos}/${g.track}`))));
    const boxes = !reveal ? h("fieldset", { class: "judgebox" }, h("legend", {}, "Which teams got it right?"), ...g.teams.map((t, i) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: marks.has(i), onchange: (e) => (e.target.checked ? marks.add(i) : marks.delete(i)) }), `${i + 1}. ${t.name}`)), h("p", { class: "muted tiny" }, "Keys 1 to 6 tick a team. Enter scores the round."), h("button", { class: "btn big", type: "button", id: "score", onclick: () => score() }, "Show the answer and move the teams")) : h("div", { class: "hostbar" }, h("p", { class: "fb-head", role: "status" }, g.round.length ? g.round.map((r) => `${g.teams[r.team].name} +${r.steps}`).join(", ") : "Nobody moved this time."), h("button", { class: "btn big", type: "button", id: "next", onclick: () => api.commit((x) => M.raceNext(x)) }, "Next question", icon("right")));
    put(box, ...api.frame(track, questionBlock(q, { reveal, label: `Question ${g.qi + 1}` }), reveal ? null : api.clock().el, boxes));
    box.querySelector(reveal ? "#next" : ".qprompt")?.focus();
  };
  function score() { const picked = [...marks]; marks = new Set(); api.commit((g) => { M.raceRound(g, picked); play(picked.length ? "right" : "wrong"); }); }
  const onKey = (e) => { if (!box.isConnected || api.g?.phase !== "ask" || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(document.activeElement?.tagName)) { if (e.key === "Enter" && api.g?.phase === "ask" && document.activeElement?.type === "checkbox") { e.preventDefault(); score(); } return; } const n = Number(e.key); if (n >= 1 && n <= api.g.teams.length) { const cb = box.querySelectorAll(".judgebox input")[n - 1]; if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event("change")); } } else if (e.key === "Enter") { e.preventDefault(); score(); } };
  document.addEventListener("keydown", onKey); const prev = box.cleanup; box.cleanup = () => { prev(); document.removeEventListener("keydown", onKey); };
  function end() {
    const g = api.g; api.stop(); document.body.classList.add("playing"); const w = g.winners.map((i) => g.teams[i]); confetti();
    saveMode(quiz, "race", "Class (race)", Math.max(...g.teams.map((t) => t.pos)), g.track);
    put(box, h("h1", { class: "playtitle" }, w.length > 1 ? "A dead heat" : `${w[0].name} win the race`), podiumView(g.teams.map((t, i) => ({ name: t.name, score: t.pos, shape: i })), "squares"), again(api, quiz)); endFocus(box, "Race over.");
  }
  api.setup(); return box;
}

// ================= CLASS GOAL =================
export function viewGoal(id) {
  const quiz = quizOf(id); const box = h("div", { class: "view goalview" }); const bad = guard(quiz, box, 3);
  if (bad) return bad;
  const api = shell(box, quiz, "Class goal", `${quiz.title}. Everyone works towards one target together. After each question, mark how the class did. Nothing is ever taken away, and nobody is ranked.`, { names: false, start: () => M.newCoop({ questions: quiz.questions, seed: seedNow() }) });
  api.draw = () => {
    const g = api.g; if (g.phase === "end") return end(); const q = M.coopQ(g); const reveal = g.phase === "reveal"; const pct = M.coopPct(g);
    const prog = h("div", { class: "goalbar" }, h("div", { class: "bar", role: "img", "aria-label": `${g.points} of the ${g.goal} points needed, ${pct} per cent` }, h("span", { class: "bar-in", style: `width:${pct}%` })), h("p", { class: "muted" }, `${g.points} of ${g.goal} points. ${"★".repeat(M.coopStars(g))}${"☆".repeat(3 - M.coopStars(g))}`));
    put(box, ...api.frame(prog, questionBlock(q, { reveal, label: `Question ${g.qi + 1} of ${g.qs.length}` }), reveal ? null : api.clock().el, reveal ? h("div", { class: "hostbar" }, h("p", { class: "fb-head", role: "status" }, { yes: "The class got it.", nearly: "Nearly there. Half the points.", no: "Not yet. We will come back to it." }[g.marks[g.qi]]), h("button", { class: "btn big", type: "button", id: "next", onclick: () => api.commit((x) => M.coopNext(x)) }, g.qi + 1 >= g.qs.length ? "See the result" : "Next question", icon("right"))) : h("div", { class: "judgebox", role: "group", "aria-label": "How did the class do?" }, h("button", { class: "btn good", type: "button", onclick: () => api.commit((x) => { M.coopMark(x, "yes"); play("right"); }) }, icon("check"), "Got it"), h("button", { class: "btn", type: "button", onclick: () => api.commit((x) => M.coopMark(x, "nearly")) }, "Nearly"), h("button", { class: "btn ghost", type: "button", onclick: () => api.commit((x) => M.coopMark(x, "no")) }, "Not yet"))));
    box.querySelector(reveal ? "#next" : ".qprompt")?.focus();
  };
  function end() {
    const g = api.g; api.stop(); document.body.classList.add("playing"); const stars = M.coopStars(g); if (stars === 3) confetti();
    saveMode(quiz, "goal", "Class (goal)", g.points, g.max, outcomesFor(quiz, g.qs.map((q, i) => [q.id, g.marks[i] === "yes" ? "1" : g.marks[i] === "nearly" ? "p" : "0"])));
    put(box, h("h1", { class: "playtitle" }, stars === 3 ? "Goal reached" : "Well worked"), h("p", { class: "stars", "aria-label": `${stars} of 3 stars` }, "★".repeat(stars) + "☆".repeat(3 - stars)), h("p", { class: "lede" }, `${g.points} points out of the ${g.goal} needed. ${stars === 3 ? "The class did it together." : "Mark what was missed, teach it again, and try for the goal next time."}`), again(api, quiz)); endFocus(box, "Class goal finished.");
  }
  api.setup(); return box;
}

// ================= BINGO =================
/** a bingo grid as a real table (rows of cells), laid out with CSS grid */
const grid = (n, label, cells, extra = "") => h("div", { class: "bingocard " + extra, style: `--n:${n}`, role: "table", "aria-label": label }, ...Array.from({ length: n }, (_, r) => h("div", { class: "brow", role: "row" }, ...cells.slice(r * n, r * n + n))));
const bingoCfg = (quiz) => { const pool = B.poolOf(quiz); return { pool, size: B.chooseSize(pool.length) }; };
export function viewBingo(id) {
  const quiz = quizOf(id); const box = h("div", { class: "view bingoview" }); if (!quiz) return notFound(box, "That quiz is not here.");
  const { pool, size: auto } = bingoCfg(quiz);
  if (!auto) return notFound(box, `Bingo needs at least 8 questions with a short answer that fits on a card. This quiz has ${pool.length}.`, `#/quiz/${quiz.id}/edit`, "Add questions");
  const st = { size: auto, n: 30, seed: seedNow(), mode: "line" }; let called = new Set(), order = [], at = -1; let onKey = null;
  box.cleanup = () => { if (onKey) document.removeEventListener("keydown", onKey); document.body.classList.remove("playing"); };
  const printHref = () => `#/bingo/${quiz.id}/${st.seed}/${st.size}/${st.n}`;
  function setup() {
    const need = B.cellsNeeded(st.size); const link = h("a", { class: "btn", href: printHref() }, icon("print"), "Print the cards");
    put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back"), h("h1", { tabindex: "-1" }, "Bingo"), h("p", { class: "lede" }, `${quiz.title}. Each pupil gets a different card of answers. You read the questions; they tick the answers. ${pool.length} answers can go on a card.`),
      h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); start(); } }, h("div", { class: "field" }, h("span", { class: "label" }, "Card size"), seg("Card size", Object.keys(B.SIZES).map(Number).filter((s) => B.cellsNeeded(s) <= pool.length).map((s) => [String(s), B.SIZES[s]]), String(st.size), (v) => { st.size = Number(v); setup(); })),
        h("div", { class: "field" }, h("label", { for: "bn" }, "How many different cards? (1 to 40)"), h("input", { id: "bn", type: "number", min: 1, max: 40, value: st.n, oninput: (e) => { st.n = Math.max(1, Math.min(40, Number(e.target.value) || 1)); link.href = printHref(); } })),
        h("div", { class: "field" }, h("span", { class: "label" }, "A card wins with"), seg("Win condition", [["line", "A line"], ["full", "A full house"]], st.mode, (v) => (st.mode = v))),
        need > pool.length - 1 ? notice("soft", "The pool has almost exactly as many answers as the card holds, so cards will mostly differ in arrangement.") : null,
        h("div", { class: "actions" }, link, h("button", { class: "btn big", type: "submit" }, icon("play"), "Start calling"))));
  }
  function start() {
    called = new Set(); order = B.callOrder(pool.length, st.seed); at = -1; document.body.classList.add("playing"); const cards = B.makeCards({ poolLen: pool.length, size: st.size, seed: st.seed, n: st.n }).cards;
    onKey = (e) => { if (e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return; if (e.key === "n" || e.key === "N" || e.key === " " && document.activeElement === document.body) { e.preventDefault(); call(); } };
    document.addEventListener("keydown", onKey); draw();
    function call() { if (at + 1 >= order.length) return; at++; called.add(order[at]); draw(); }
    function draw() {
      const cur = at >= 0 ? pool[order[at]] : null; const q = cur ? quiz.questions[cur.qi] : null; const chk = h("div", { class: "checkbox", "aria-live": "polite" });
      const verify = (e) => { e.preventDefault(); const no = Number(e.target.elements.cardno.value); const card = cards.find((c) => c.n === no); if (!card) return put(chk, h("p", { class: "err" }, `There is no card ${no}. Cards run from 1 to ${cards.length}.`)); const r = B.checkCard(card, st.size, called, st.mode); const t = B.ticked(card, called);
        put(chk, h("p", { class: r.won ? "fb-head" : "muted", role: "status" }, r.won ? `Card ${no} is a winner. Check the squares below match what was called.` : `Card ${no} is not there yet. It needs ${r.missing} more.`), grid(st.size, `Card ${no}`, B.cardLabel(pool, card).map((c, i) => h("div", { class: "bcell" + (t[i] ? " on" : ""), role: "cell" }, c, t[i] && card.cells[i] >= 0 ? h("span", { class: "sr" }, " (called)") : null)), "small")); };
      put(box, h("div", { class: "playbar" }, h("button", { class: "btn ghost small", type: "button", onclick: () => { document.removeEventListener("keydown", onKey); document.body.classList.remove("playing"); setup(); } }, icon("left"), "Stop"), h("span", { class: "pscore" }, `Called ${called.size} of ${pool.length}`)), h("h1", { class: "sr" }, "Bingo: " + quiz.title),
        h("div", { class: "hostq" }, cur ? [h("p", { class: "eyebrow" }, `Call ${at + 1}`), h("h2", { class: "qprompt xl", tabindex: "-1" }, q.type === "cloze" ? q.text.replace(/\{\{[^}]*\}\}/g, "_____") : q.prompt), q.img && q.type !== "hotspot" ? imgEl(q.img, "Picture for the question") : null] : h("h2", { class: "qprompt xl", tabindex: "-1" }, "Ready when you are")),
        h("div", { class: "actions" }, h("button", { class: "btn big", type: "button", id: "callnext", disabled: at + 1 >= order.length, onclick: call, "aria-keyshortcuts": "N" }, at + 1 >= order.length ? "All called" : at < 0 ? "Call the first question" : "Call the next question", h("kbd", { "aria-hidden": "true" }, "N"))),
        h("details", { class: "keys" }, h("summary", {}, "Answers called so far (for checking a winner)"), h("ol", { class: "plainlist" }, ...[...order.slice(0, at + 1)].map((i) => h("li", {}, `${pool[i].text}`)))),
        h("form", { class: "card", onsubmit: verify }, h("h2", {}, "Check a card"), h("div", { class: "field inline" }, h("label", { for: "cardno" }, "Card number"), h("input", { id: "cardno", name: "cardno", type: "number", min: 1, max: cards.length, inputmode: "numeric" }), h("button", { class: "btn", type: "submit" }, "Check")), chk));
      const f = box.querySelector("#callnext:not(:disabled)"); f?.focus(); if (cur) ctx.say(`Question ${at + 1}: ${q.prompt ?? ""}`);
    }
  }
  setup(); return box;
}

export function viewBingoPrint(id, seed, size, n) {
  const quiz = quizOf(id); const box = h("div", { class: "view" }); if (!quiz) return notFound(box, "That quiz is not here.");
  const pool = B.poolOf(quiz); const sz = [3, 4, 5].includes(Number(size)) ? Number(size) : B.chooseSize(pool.length); if (!sz || B.cellsNeeded(sz) > pool.length) return notFound(box, "This quiz cannot fill a card of that size.", `#/quiz/${quiz.id}/bingo`, "Back to bingo");
  const count = Math.max(1, Math.min(40, Number(n) || 30)); const r = B.makeCards({ poolLen: pool.length, size: sz, seed: Number(seed) || 1, n: count });
  put(box, h("div", { class: "noprint" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}/bingo` }, icon("left"), "Bingo setup"), h("h1", { tabindex: "-1" }, "Bingo cards"), h("p", { class: "lede" }, `${plural(r.cards.length, "card")}, each one different.${r.shortfall ? ` Only ${r.cards.length} different cards could be made from this pool.` : ""} Print two to a page, cut them out and give one to each pupil. Keep the number in the corner: you will use it to check a winner.`), h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print"), "Print the cards"))),
    h("div", { class: "bingosheet" }, ...r.cards.map((c) => h("figure", { class: "bingofig" }, h("figcaption", {}, h("strong", {}, "Bingo"), h("span", { class: "bno" }, `Card ${c.n}`)), grid(sz, `Card ${c.n}`, B.cardLabel(pool, c).map((t) => h("div", { class: "bcell" + (t === "FREE" ? " free" : ""), role: "cell" }, t))), h("p", { class: "tiny" }, quiz.title)))));
  return box;
}

void maxPoints;
