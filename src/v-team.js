// Whole-class play on ONE screen: Team buzz (teams answer with their own keys or on-screen buttons, with a steal rule),
// and Pass the device. Pupils' own devices are deliberately not involved: that would need a server, which Rally does not have.
import { ctx } from "./ctx.js";
import { h, put, icon, shapeIcon, imgEl, plural, seg, field } from "./ui.js";
import { newTeamGame, nextQuestion, teamChoose, teamBuzz, hostJudge, timeUp, ranking, whoPressed, buzzKey, keyFor, teamsLeft, outcomeString, currentQ, newPassGame, passAnswer, passNext, turnPlayer } from "./game.js";
import { isChoice, choiceLabels, choiceCorrect, expectedText, LETTERS, SHAPE_NAMES, maxPoints } from "./quiz.js";
import { shuffle, today, makeId, plural as pl } from "./util.js";
import { ring, confetti } from "./motion.js";
import { play } from "./sound.js";
import { questionView, notFound, timeFor, wrongText } from "./v-play.js";
import { review, keyOf } from "./leitner.js";
import { hostExtras } from "./v-types.js";
import { makeUndo, snap } from "./modes.js";

const TEAM_NAMES = ["Triangles", "Diamonds", "Circles", "Squares", "Stars", "Hexagons"];

// ---- the podium: third place rises first, then second, then first ----
export function podiumView(items, unit = "points") {
  const ranked = ranking(items); const top = ranked.filter((x) => x.rank <= 3).slice(0, 3); const by = (r) => top.filter((x) => x.rank === r);
  const col = (place, who) => h("div", { class: "pod p" + place }, h("div", { class: "pod-who" }, who.map((w) => h("span", { class: "pod-name" }, w.shape != null ? shapeIcon(w.shape, "shape sm") : null, w.name))), h("div", { class: "pod-plinth" }, h("span", { class: "pod-place" }, place === 1 ? "1st" : place === 2 ? "2nd" : "3rd"), h("span", { class: "pod-score" }, String(who[0].score))));
  const cols = [2, 1, 3].map((p) => (by(p).length ? col(p, by(p)) : h("div", { class: "pod empty p" + p }))).filter((c) => !c.classList.contains("empty") || true);
  setTimeout(confetti, 1900); play("win");
  return h("div", { class: "podiumwrap" }, h("div", { class: "podium", "aria-hidden": "true" }, ...cols),
    h("ol", { class: "ranklist", "aria-label": "Final scores" }, ...ranked.map((r) => h("li", { class: "rank r" + Math.min(r.rank, 4) }, h("span", { class: "rk-n" }, `${r.rank}.`), r.shape != null ? shapeIcon(r.shape, "shape sm") : null, h("strong", {}, r.name), h("span", { class: "rk-s" }, `${r.score} ${unit}`)))));
}

function saveGame(quiz, g, who, mode, outcomes, score, max, wrong = {}) {
  const rec = { id: makeId(), quizId: quiz.id, classId: "", pupilId: "", who, date: today(), mode, score, max, outcomes, wrong, code: "" };
  const days = [...new Set([...ctx.data.days, today()])]; ctx.commit({ ...ctx.data, results: [...ctx.data.results, rec].slice(-20000), days }); void g;
}
function pickQuestions(quiz, cfg) { let items = quiz.questions.map((q, idx) => ({ q, idx })); if (cfg.shuffleQ) items = shuffle(items); if (cfg.count !== "all") items = items.slice(0, Number(cfg.count)); return items; }

// ---- Team buzz ----
export function viewTeam(id) {
  const quiz = ctx.data.quizzes.find((q) => q.id === id); const box = h("div", { class: "view" });
  if (!quiz) return notFound(box, "That quiz is not here."); if (!quiz.questions.length) return notFound(box, "That quiz has no questions yet.", `#/quiz/${quiz.id}/edit`, "Add some questions");
  const cfg = { teams: 3, names: [...TEAM_NAMES], steal: true, count: "all", shuffleQ: true, fallback: 0 };
  function setup() {
    document.body.classList.remove("playing");
    const names = h("div", { class: "teamnames" });
    const paintNames = () => put(names, ...Array.from({ length: cfg.teams }, (_, i) => h("div", { class: "field teamfield" }, h("label", { for: "tn" + i }, h("span", { class: "tbadge", "data-i": i }, shapeIcon(i)), `Team ${i + 1}`), h("input", { id: "tn" + i, type: "text", maxlength: "20", value: cfg.names[i], oninput: (e) => (cfg.names[i] = e.target.value) }))));
    paintNames();
    put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back"), h("h1", { tabindex: "-1" }, "Team buzz"), h("p", { class: "lede" }, `${quiz.title}. Teams sit at the front. Each team has a row of keys, or big buttons on screen. Project this page and you are away.`),
      h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); start(); } },
        h("div", { class: "field" }, h("span", { class: "label" }, "How many teams?"), seg("Number of teams", [2, 3, 4, 5, 6].map((n) => [String(n), String(n)]), String(cfg.teams), (v) => { cfg.teams = Number(v); paintNames(); })), names,
        h("div", { class: "field" }, h("span", { class: "label" }, "Questions"), seg("Number of questions", [["all", "All"], ...[5, 10].filter((n) => n < quiz.questions.length).map((n) => [String(n), String(n)])], "all", (v) => (cfg.count = v))),
        h("div", { class: "field" }, h("span", { class: "label" }, "Countdown for questions with no time set"), seg("Countdown", [["0", "None"], ["20", "20s"], ["30", "30s"], ["60", "60s"]], "0", (v) => (cfg.fallback = Number(v)))),
        h("label", { class: "check" }, h("input", { type: "checkbox", checked: true, onchange: (e) => (cfg.steal = e.target.checked) }), "Steal: if a team gets it wrong, the other teams can try for half the points"),
        h("label", { class: "check" }, h("input", { type: "checkbox", checked: true, onchange: (e) => (cfg.shuffleQ = e.target.checked) }), "Mix up the question order"),
        h("details", { class: "keys" }, h("summary", {}, "Which keys does each team use?"), h("ul", {}, h("li", {}, "Team 1: 1 2 3 4 5 6"), h("li", {}, "Team 2: Q W E R T Y"), h("li", {}, "Team 3: A S D F G H"), h("li", {}, "Team 4: Z X C V B N"), h("li", {}, "Teams 5 and 6 use the on-screen buttons.")), h("p", { class: "muted" }, "On a question the host has to judge aloud (short answer, ordering and so on), a team's first key means \"buzz\".")),
        h("div", { class: "actions" }, h("button", { class: "btn big", type: "submit" }, icon("play"), "Start the game"))));
  }
  function start() {
    const items = pickQuestions(quiz, cfg); const teamNames = Array.from({ length: cfg.teams }, (_, i) => (cfg.names[i] || TEAM_NAMES[i]).trim().slice(0, 20));
    const g = newTeamGame({ questions: items.map((x) => x.q), teams: teamNames, steal: cfg.steal }); document.body.classList.add("playing"); let timer = null, onKey = null; const hist = makeUndo(); const mark = () => hist.push(g);
    function undo() { const p = hist.pop(); if (!p) { ctx.say("Nothing to undo."); return; } for (const k of Object.keys(g)) delete g[k]; Object.assign(g, p); ctx.say("Undone."); draw(); }
    const stop = () => { timer?.stop(); if (onKey) document.removeEventListener("keydown", onKey); onKey = null; };
    box.cleanup = stop;
    function draw(fresh = false) {
      timer?.stop?.(); const q = currentQ(g); const score = h("ol", { class: "scoreboard", "aria-label": "Scores" }, ...g.teams.map((t, i) => h("li", { class: "sc" + (g.awaiting === i ? " buzzed" : "") + (g.tried.includes(i) && g.phase === "open" ? " out" : ""), "data-i": i }, shapeIcon(i, "shape sm"), h("span", { class: "sc-name" }, t.name), h("strong", { class: "sc-n" }, String(t.score)))));
      const choice = isChoice(q); const labels = choiceLabels(q); const right = choice ? choiceCorrect(q) : -1; const open = g.phase === "open", judging = g.phase === "judging", reveal = g.phase === "reveal";
      const tiles = choice ? h("div", { class: "tiles host n" + labels.length, "aria-label": "Answer choices", role: "list" }, ...labels.map((l, i) => h("div", { class: "tile static" + (reveal ? (i === right ? " right" : " dim") : ""), role: "listitem", "data-i": i }, shapeIcon(i), h("span", { class: "tl" }, LETTERS[i]), h("span", { class: "tt" }, l), reveal && i === right ? h("span", { class: "badge" }, icon("check"), h("span", { class: "sr" }, " Correct answer")) : null))) : null;
      const seconds = timeFor(q, cfg.fallback); const tbox = h("div", { class: "timerbox" });
      if (seconds > 0 && (open || judging) && fresh) { timer = ring(seconds, { size: 96, onEnd: () => { timeUp(g); draw(); } }); tbox.append(timer.el); }
      const controls = h("div", { class: "teamrows" }, ...g.teams.map((t, ti) => { const tried = g.tried.includes(ti); const dis = !open || tried;
        return h("div", { class: "teamrow" + (tried ? " tried" : ""), "data-i": ti }, h("span", { class: "tr-name" }, shapeIcon(ti, "shape sm"), t.name, tried && !reveal ? h("span", { class: "chip" }, "tried") : null),
          choice ? h("div", { class: "tr-btns", role: "group", "aria-label": `${t.name} answers` }, ...labels.map((_, ci) => h("button", { class: "tilebtn", type: "button", disabled: dis, "data-i": ci, "aria-label": `${t.name}: ${LETTERS[ci]}${keyFor(ti, ci) ? ` (key ${keyFor(ti, ci).toUpperCase()})` : ""}`, onclick: () => choose(ti, ci) }, shapeIcon(ci), h("span", {}, LETTERS[ci]), keyFor(ti, ci) ? h("kbd", { "aria-hidden": "true" }, keyFor(ti, ci).toUpperCase()) : null)))
            : h("div", { class: "tr-btns" }, h("button", { class: "btn", type: "button", disabled: dis, onclick: () => buzz(ti), "aria-label": `${t.name}: buzz${keyFor(ti, 0) ? ` (key ${keyFor(ti, 0).toUpperCase()})` : ""}` }, "Buzz", keyFor(ti, 0) ? h("kbd", { "aria-hidden": "true" }, keyFor(ti, 0).toUpperCase()) : null))); }));
      const host = h("div", { class: "hostbar" }, judging ? h("div", { class: "judge", role: "group", "aria-label": "Judge the answer" }, h("p", {}, h("strong", {}, g.teams[g.awaiting].name), " buzzed. What did they say?"), h("button", { class: "btn big good", type: "button", onclick: () => { mark(); hostJudge(g, true, timer?.left() ?? 0); draw(); } }, icon("check"), "Correct"), h("button", { class: "btn big", type: "button", onclick: () => { mark(); hostJudge(g, false); draw(); } }, icon("x"), "Not quite")) : null,
        open || judging ? h("button", { class: "btn ghost", type: "button", onclick: () => { mark(); timeUp(g); draw(); } }, "Show the answer") : null,
        reveal ? h("div", { class: "revealbox", "aria-live": "polite" }, h("p", { class: "fb-head" }, g.current.by >= 0 ? [icon("check"), h("strong", {}, `${g.teams[g.current.by].name} score ${g.current.points}${g.current.steal ? " (a steal)" : ""}`)] : [icon("x"), h("strong", {}, "Nobody got it")]), h("p", { class: "fb-answer" }, "The answer: ", h("strong", {}, expectedText(q))), q.explain ? h("p", { class: "fb-why" }, q.explain) : null,
          h("button", { class: "btn big", type: "button", id: "next", onclick: () => advance() }, g.qi === g.qs.length - 1 ? "Final scores" : "Next question", icon("right"))) : null);
      put(box, h("div", { class: "playbar" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Leave"), h("span", { class: "pscore" }, `Question ${g.qi + 1} of ${g.qs.length}`), h("button", { class: "btn ghost small", type: "button", disabled: !hist.size, onclick: () => undo(), "aria-keyshortcuts": "Control+Z Meta+Z" }, "Oops, undo")), h("h1", { class: "sr" }, "Team buzz: " + quiz.title), score,
        h("div", { class: "hostq" }, h("h2", { class: "qprompt xl", tabindex: "-1" }, q.type === "cloze" ? (q.prompt || "Fill the gap: " + q.text.replace(/\{\{[^}]*\}\}/g, "_____")) : q.prompt), q.img && q.type !== "hotspot" ? imgEl(q.img, "Picture for the question") : null, hostExtras(q), q.type === "order" ? h("ol", { class: "plainlist" }, ...shuffle(q.items).map((s) => h("li", {}, s))) : null, q.type === "match" ? h("div", { class: "twocol" }, h("ul", {}, ...q.pairs.map((p) => h("li", {}, p.a))), h("ul", {}, ...shuffle(q.pairs).map((p) => h("li", {}, p.b)))) : null, tbox),
        tiles, host, controls);
      if (fresh || reveal) { const t = box.querySelector(reveal ? "#next" : ".qprompt"); t?.focus(); if (reveal) ctx.say(g.current.by >= 0 ? `${g.teams[g.current.by].name} scored.` : "Nobody got it."); }
      if (judging) box.querySelector(".judge .good")?.focus();
    }
    function choose(ti, ci) { const before = snap(g); const r = teamChoose(g, ti, ci, timer?.left() ?? 0); if (!r.ok) return; hist.push(before); play(r.correct ? "right" : "wrong"); if (g.phase === "reveal") timer?.stop(); draw(); if (!r.correct && g.phase === "open") ctx.say(`${g.teams[ti].name} got it wrong. ${plural(teamsLeft(g).length, "team")} can still steal.`); }
    function buzz(ti) { const before = snap(g); const r = teamBuzz(g, ti); if (!r.ok) return; hist.push(before); play("buzz"); timer?.stop(); draw(); }
    function advance(first) { if (!first) mark(); nextQuestion(g); if (g.phase === "end") return end(); draw(true); }
    function end() {
      stop(); const solved = g.qs.reduce((s, q, i) => s + (g.outcomes[i] === "1" || g.outcomes[i] === "p" ? q.points : 0), 0); const outcomes = new Array(quiz.questions.length).fill("-"); items.forEach((it, i) => (outcomes[it.idx] = g.outcomes[i] ?? "-"));
      saveGame(quiz, g, "Class (teams)", "team", outcomes.join(""), solved, g.qs.reduce((s, q) => s + q.points, 0));
      put(box, h("h1", { class: "playtitle" }, "Final scores"), podiumView(g.teams.map((t, i) => ({ name: t.name, score: t.score, shape: i }))), h("div", { class: "actions center" }, h("button", { class: "btn big", type: "button", onclick: () => start() }, icon("play"), "Play again"), h("a", { class: "btn ghost", href: `#/quiz/${quiz.id}` }, "Back to the quiz"), h("a", { class: "btn ghost", href: `#/insights/${quiz.id}` }, "See the insights")));
      box.querySelector("h1").tabIndex = -1; box.querySelector("h1").focus(); ctx.say("Game over. Final scores are on screen.");
    }
    onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || g.phase !== "open") return; const q = currentQ(g); if (!q || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
      if (isChoice(q)) { const w = whoPressed(e.key, choiceLabels(q).length); if (w && w.team < g.teams.length) { e.preventDefault(); choose(w.team, w.choice); } }
      else { const t = buzzKey(e.key); if (t >= 0 && t < g.teams.length) { e.preventDefault(); buzz(t); } }
    };
    document.addEventListener("keydown", onKey); advance(true);
  }
  setup(); return box;
}

// ---- Pass the device ----
export function viewPass(id) {
  const quiz = ctx.data.quizzes.find((q) => q.id === id); const box = h("div", { class: "view" });
  if (!quiz) return notFound(box, "That quiz is not here."); if (!quiz.questions.length) return notFound(box, "That quiz has no questions yet.", `#/quiz/${quiz.id}/edit`, "Add some questions");
  const cfg = { n: 3, names: ["Player 1", "Player 2", "Player 3", "Player 4", "Player 5", "Player 6"], count: "all" }; let current = null;
  box.cleanup = () => current?.stop?.();
  function setup() {
    document.body.classList.remove("playing"); const names = h("div", { class: "teamnames" });
    const paint = () => put(names, ...Array.from({ length: cfg.n }, (_, i) => h("div", { class: "field teamfield" }, h("label", { for: "pn" + i }, h("span", { class: "tbadge", "data-i": i }, shapeIcon(i)), `Player ${i + 1}`), h("input", { id: "pn" + i, type: "text", maxlength: "20", value: cfg.names[i], oninput: (e) => (cfg.names[i] = e.target.value) }))));
    paint();
    put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back"), h("h1", { tabindex: "-1" }, "Pass the device"), h("p", { class: "lede" }, "One device, a few players. Each question goes to the next player in turn. The screen hides the question until it is your go, so nobody gets a head start. Use first names or nicknames."),
      h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); start(); } }, h("div", { class: "field" }, h("span", { class: "label" }, "How many players?"), seg("Number of players", [2, 3, 4, 5, 6].map((n) => [String(n), String(n)]), String(cfg.n), (v) => { cfg.n = Number(v); paint(); })), names,
        h("div", { class: "field" }, h("span", { class: "label" }, "Questions"), seg("Number of questions", [["all", "All"], ...[5, 10].filter((n) => n < quiz.questions.length).map((n) => [String(n), String(n)])], "all", (v) => (cfg.count = v))), h("div", { class: "actions" }, h("button", { class: "btn big", type: "submit" }, icon("play"), "Start"))));
  }
  function start() {
    const items = pickQuestions(quiz, { ...cfg, shuffleQ: true }); const players = Array.from({ length: cfg.n }, (_, i) => (cfg.names[i] || `Player ${i + 1}`).trim().slice(0, 20)); const g = newPassGame({ questions: items.map((x) => x.q), players }); document.body.classList.add("playing");
    const board = () => h("ol", { class: "scoreboard", "aria-label": "Scores" }, ...g.players.map((p, i) => h("li", { class: "sc", "data-i": i }, shapeIcon(i, "shape sm"), h("span", { class: "sc-name" }, p.name), h("strong", { class: "sc-n" }, String(p.score)))));
    function handover() {
      const who = turnPlayer(g.qi, g.players.length); const p = g.players[who];
      put(box, h("div", { class: "playbar" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Leave"), h("span", { class: "pscore" }, `Question ${g.qi + 1} of ${g.qs.length}`)), h("h1", { class: "sr" }, "Pass the device: " + quiz.title), board(),
        h("div", { class: "handover" }, h("div", { class: "bigshape", "data-i": who }, shapeIcon(who, "shape xl")), h("h2", { tabindex: "-1" }, `Pass to ${p.name}`), h("p", { class: "lede" }, "Hand over the device. The question stays hidden until you are ready."), h("button", { class: "btn big", type: "button", id: "ready", onclick: ask }, `${p.name} is ready`)));
      box.querySelector("h2").focus(); ctx.say(`Pass the device to ${p.name}.`); window.scrollTo(0, 0);
    }
    function ask() {
      const q = g.qs[g.qi]; const who = turnPlayer(g.qi, g.players.length);
      current = questionView(q, { index: g.qi, total: g.qs.length, bonus: true, onNext: () => { current.stop(); if (passNext(g)) handover(); else end(); }, nextLabel: g.qi === g.qs.length - 1 ? "Final scores" : "Done, pass it on",
        onAnswer: (a) => { const r = passAnswer(g, a.resp ?? (q.type === "short" ? "" : null), a.timeFrac); void r; const sc = box.querySelector(".sc-n.cur"); if (sc) sc.textContent = String(g.players[who].score); } });
      put(box, h("div", { class: "playbar" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Leave"), h("span", { class: "pscore" }, `${g.players[who].name}'s turn`)), h("h1", { class: "sr" }, "Pass the device: " + quiz.title), board(), current); current.focusPrompt(); window.scrollTo(0, 0);
    }
    function end() {
      const outcomes = new Array(quiz.questions.length).fill("-"); items.forEach((it, i) => (outcomes[it.idx] = g.outcomes[i] ?? "-")); const total = g.players.reduce((s, p) => s + p.score, 0);
      saveGame(quiz, g, "Class (pass the device)", "pass", outcomes.join(""), total, g.qs.reduce((s, q) => s + q.points, 0));
      put(box, h("h1", { class: "playtitle", tabindex: "-1" }, "Final scores"), podiumView(g.players.map((p, i) => ({ name: p.name, score: p.score, shape: i }))), h("div", { class: "actions center" }, h("button", { class: "btn big", type: "button", onclick: () => start() }, icon("play"), "Play again"), h("a", { class: "btn ghost", href: `#/quiz/${quiz.id}` }, "Back to the quiz"))); box.querySelector("h1").focus(); ctx.say("Game over.");
    }
    handover();
  }
  setup(); return box;
}
void field; void wrongText; void review; void keyOf; void pl; void maxPoints; void outcomeString; void SHAPE_NAMES;
