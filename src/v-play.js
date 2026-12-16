// How a question looks and plays, for every type, plus the single-player sessions built on it: practice a quiz, daily
// revision across all quizzes (Leitner), and homework from a share link. Team games reuse the pieces exported here.
import { ctx } from "./ctx.js";
import { badgesCard } from "./v-badges.js";
import { readButton } from "./speech.js";
import { h, put, icon, shapeIcon, imgEl, plural, seg } from "./ui.js";
import { checkAnswer, expectedText, pointsFor, clozeParts, clozeGaps, isChoice, choiceLabels, choiceIndexToResp, topicOf, maxPoints, LETTERS, SHAPE_NAMES } from "./quiz.js";
import { shuffle, today, makeId, str } from "./util.js";
import { play, soundOn } from "./sound.js";
import { ring, confetti, reduced } from "./motion.js";
import { review, dueQueue, masteredCount, mastery, streak, keyOf } from "./leitner.js";
import { encodeResult, cleanInitials } from "./results.js";
import { unpack } from "./share.js";
import { copyText } from "./ui.js";
import { NEW_TYPES, wrongNew } from "./qx.js";
import { newTypePlay } from "./v-types.js";

// seconds on the clock for a question, after the pupil's own timer setting
export function timeFor(q, fallback = 0) {
  const t = q.time || fallback; const acc = ctx.data?.settings.access?.time ?? "normal"; const mode = acc !== "normal" ? acc : ctx.data?.settings.timers ?? "normal";
  return mode === "off" ? 0 : mode === "extended" ? t * 2 : t;
}
export const wrongText = (q, resp) => (q.type === "mc" ? q.options[resp] ?? "" : q.type === "tf" ? (resp === true ? "True" : resp === false ? "False" : "") : q.type === "short" ? str(String(resp ?? ""), 120) : q.type === "cloze" && Array.isArray(resp) ? resp.join(" / ").slice(0, 120) : wrongNew(q, resp));

export function promptBlock(q, index, total) {
  const gaps = q.type === "cloze";
  return h("div", { class: "qtext" }, index != null ? h("p", { class: "qcount" }, `Question ${index + 1} of ${total}`) : null,
    h("h2", { class: "qprompt", tabindex: "-1" }, gaps ? (q.prompt || "Fill in the gaps.") : q.prompt), q.img && q.type !== "hotspot" ? imgEl(q.img, "A picture to help with the question") : null, ctx.data?.settings.access?.speech ? readButton(() => (gaps ? (q.prompt || "") + " " + q.text.replace(/\{\{[^}]*\}\}/g, "blank") : q.prompt + (q.options ? ". " + q.options.map((o, i) => LETTERS[i] + ", " + o).join(". ") : ""))) : null);
}
export function feedbackBlock(q, res, { timedOut = false, pts = null } = {}) {
  const kind = res.correct ? "good" : res.partial > 0 ? "part" : "bad";
  const head = timedOut && !res.correct ? "Time's up" : res.correct ? ["Correct!", "Spot on!", "Yes!", "Nailed it!"][Math.floor(Math.random() * 4)] : res.partial > 0 ? `Nearly: ${Math.round(res.partial * 100)}% right` : "Not quite";
  return h("div", { class: "feedback " + kind }, h("p", { class: "fb-head" }, icon(res.correct ? "check" : res.partial > 0 ? "spark" : "x"), h("strong", {}, head), pts != null && pts > 0 ? h("span", { class: "chip" }, `+${pts}`) : null),
    res.correct && res.note === "typo" ? h("p", {}, "Counted, but watch the spelling: ", h("strong", {}, expectedText(q))) : null,
    res.correct && res.note === "accent" ? h("p", {}, "Counted, but check the accents: ", h("strong", {}, expectedText(q))) : null,
    res.correct && res.note === "converted" ? h("p", {}, "Counted: that is an equivalent unit. The answer as set: ", h("strong", {}, expectedText(q))) : null,
    !res.correct && res.note === "unit" ? h("p", {}, "The number is right but the unit is not. Half the points.") : null, !res.correct && res.note === "nounit" ? h("p", {}, "The number is right, but remember the unit. Half the points.") : null,
    !res.correct ? h("p", { class: "fb-answer" }, "The answer: ", h("strong", {}, expectedText(q))) : null, q.explain ? h("p", { class: "fb-why" }, q.explain) : null);
}

// ---- the question, for any type. o: { index, total, shuffle, seconds, keys, onAnswer({resp,res,timeFrac,timedOut,pts}), onNext, nextLabel, bonus } ----
export function questionView(q, o = {}) {
  const root = h("section", { class: "qcard", "aria-label": "Question" }); let done = false, timer = null, answerArea, current = null;
  const fb = h("div", { class: "fb", "aria-live": "polite" }); const actions = h("div", { class: "qactions" });
  const seconds = o.seconds ?? timeFor(q);
  const prompt = promptBlock(q, o.index, o.total);
  const head = h("div", { class: "qhead" }, prompt);
  function finish(resp, timedOut = false) {
    if (done) return; done = true; timer?.stop(); const frac = timer ? timer.left() : 0; document.removeEventListener("keydown", onKey);
    const res = resp == null ? { correct: false, partial: 0 } : checkAnswer(q, resp); const pts = pointsFor(q, res, { timeFrac: frac, bonus: o.bonus });
    root.classList.add("answered", res.correct ? "was-right" : "was-wrong"); timerBox.classList.add("hide");
    revealIn(res, resp); put(fb, feedbackBlock(q, res, { timedOut, pts })); play(res.correct ? "right" : "wrong");
    if (o.onNext) { const nb = h("button", { class: "btn big", type: "button", onclick: () => o.onNext() }, o.nextLabel ?? "Next", icon("right")); put(actions, nb); setTimeout(() => nb.focus(), 30); }
    o.onAnswer?.({ resp, res, timeFrac: frac, timedOut, pts }); ctx.say(`${res.correct ? "Correct" : res.partial > 0 ? "Nearly" : "Not quite"}. ${res.correct ? "" : "The answer: " + expectedText(q)}`);
  }
  const timerBox = h("div", { class: "timerbox" });
  if (seconds > 0) { timer = ring(seconds, { onTick: (s) => { if (s === 10 || s === 5) ctx.say(`${s} seconds left`); }, onEnd: () => finish(current?.partial?.() ?? null, true) }); timerBox.append(timer.el); }
  let revealIn = () => {};
  const onKey = (e) => {
    if (done || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    const labels = choiceLabels(q); if (!labels || !current?.pick) return; const k = e.key.toLowerCase(); let i = /^[1-6]$/.test(k) ? Number(k) - 1 : "abcdef".indexOf(k); if (k.length !== 1 || i < 0 || i >= labels.length) return; e.preventDefault(); current.pick(i);
  };
  if (o.keys !== false) document.addEventListener("keydown", onKey);
  root.cleanup = () => { timer?.stop(); document.removeEventListener("keydown", onKey); };

  if (isChoice(q)) {
    const labels = choiceLabels(q); const order = q.type === "mc" && o.shuffle !== false ? shuffle(labels.map((_, i) => i)) : labels.map((_, i) => i); const btns = [];
    answerArea = h("div", { class: "tiles n" + labels.length, role: "group", "aria-label": "Answer choices" }, ...order.map((orig, di) => {
      const b = h("button", { class: "tile", type: "button", "data-i": di, "data-orig": orig, onclick: () => pick(di) }, shapeIcon(di), h("span", { class: "tl" }, LETTERS[di]), h("span", { class: "tt" }, labels[orig])); btns.push(b); return b; }));
    const pick = (di) => { if (done) return; play("tap"); btns[di].classList.add("chosen"); finish(choiceIndexToResp(q, order[di])); };
    current = { pick, partial: () => null };
    revealIn = (res, resp) => { const right = q.type === "tf" ? (q.answer ? 0 : 1) : q.correct; btns.forEach((b) => { b.disabled = true; const orig = Number(b.dataset.orig); const isRight = orig === right; const chosen = resp != null && orig === (q.type === "tf" ? (resp ? 0 : 1) : resp);
      b.classList.add(isRight ? "right" : chosen ? "wrong" : "dim"); if (isRight || chosen) b.append(h("span", { class: "badge" }, icon(isRight ? "check" : "x"), h("span", { class: "sr" }, isRight ? " Correct answer" : " Your answer"))); }); };
    root.append(head, h("div", { class: "keyhint", "aria-hidden": "true" }, `Tip: press ${labels.map((_, i) => i + 1).join(" ")} or ${labels.map((_, i) => LETTERS[i]).join(" ")}`));
  } else if (q.type === "short") {
    const input = h("input", { id: "ans", type: "text", class: "bigin", autocomplete: "off", autocapitalize: "off", spellcheck: "false", inputmode: q.numeric ? "decimal" : "text", "aria-label": "Your answer", placeholder: q.numeric ? "Type a number" : "Type your answer" });
    const form = h("form", { class: "ansform", onsubmit: (e) => { e.preventDefault(); if (!input.value.trim()) { input.focus(); return; } finish(input.value); } }, input, h("button", { class: "btn big", type: "submit" }, "Check", icon("check")));
    answerArea = form; current = { partial: () => (input.value.trim() ? input.value : null) }; revealIn = () => { input.disabled = true; form.querySelector("button").disabled = true; }; root.append(head);
  } else if (q.type === "cloze") {
    const inputs = []; const parts = clozeParts(q.text); let gi = 0; const total = clozeGaps(q.text).length;
    const line = h("p", { class: "cloze" }, ...parts.map((p) => { if (p.t === "text") return p.v; const n = ++gi; const w = Math.max(5, Math.min(22, Math.max(...p.answers.map((a) => a.length)) + 2)); const inp = h("input", { type: "text", class: "gap", style: `width:${w}ch`, autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": `Gap ${n} of ${total}` }); inputs.push(inp); return inp; }));
    const form = h("form", { class: "ansform col", onsubmit: (e) => { e.preventDefault(); if (inputs.every((i) => !i.value.trim())) { inputs[0].focus(); return; } finish(inputs.map((i) => i.value)); } }, line, h("button", { class: "btn big", type: "submit" }, "Check", icon("check")));
    answerArea = form; current = { partial: () => (inputs.some((i) => i.value.trim()) ? inputs.map((i) => i.value) : null) };
    revealIn = (res) => { const g = clozeGaps(q.text); inputs.forEach((i, k) => { i.disabled = true; const ok = checkAnswer({ ...q, text: `{{${g[k].answers.join("|")}}}` }, [i.value]).correct; i.classList.add(ok ? "right" : "wrong"); if (!ok) i.after(h("span", { class: "gapfix" }, " → ", g[k].answers[0])); }); form.querySelector("button").disabled = true; void res; };
    root.append(head);
  } else if (q.type === "order") {
    const order = shuffle(q.items.map((_, i) => i)); const picked = []; const btns = [];
    const status = h("p", { class: "hint", "aria-live": "polite" }, "Tap the steps in the right order. Tap a step again to take it back.");
    const check = h("button", { class: "btn big", type: "button", disabled: true }, "Check", icon("check"));
    // picked holds item indexes in the order chosen; checkAnswer wants resp[position] = item index
    const paint = () => { btns.forEach((b) => { const orig = Number(b.dataset.orig); const pos = picked.indexOf(orig); b.setAttribute("aria-pressed", String(pos >= 0)); b.querySelector(".num").textContent = pos >= 0 ? String(pos + 1) : ""; b.classList.toggle("picked", pos >= 0); }); check.disabled = picked.length !== q.items.length; status.textContent = picked.length === q.items.length ? "All placed. Check when you are happy." : `${picked.length} of ${q.items.length} placed.`; };
    answerArea = h("div", { class: "pick" }, h("div", { class: "tiles list", role: "group", "aria-label": "Steps to put in order" }, ...order.map((orig, di) => { const b = h("button", { class: "tile slim", type: "button", "data-i": di, "data-orig": orig, "aria-pressed": "false", onclick: () => { if (done) return; play("tap"); const k = picked.indexOf(orig); if (k >= 0) picked.splice(k, 1); else picked.push(orig); paint(); } }, h("span", { class: "num", "aria-hidden": "true" }), h("span", { class: "tt" }, q.items[orig])); btns.push(b); return b; })),
      status, h("div", { class: "qactions inline" }, h("button", { class: "btn ghost", type: "button", onclick: () => { picked.length = 0; paint(); } }, "Start again"), check));
    check.onclick = () => finish(picked.slice()); current = { partial: () => (picked.length ? Array.from({ length: q.items.length }, (_, i) => picked[i] ?? -1) : null) };
    revealIn = () => { btns.forEach((b) => (b.disabled = true)); check.disabled = true; const right = q.items.map((_, i) => picked[i] === i); picked.forEach((it, pos) => { const b = btns.find((x) => Number(x.dataset.orig) === it); b.classList.add(right[pos] ? "right" : "wrong"); }); }; paint(); root.append(head);
  } else if (q.type === "match") {
    const left = q.pairs.map((_, i) => i), right = shuffle(q.pairs.map((_, i) => i)); const link = new Array(q.pairs.length).fill(-1); let sel = -1; const lb = [], rb = [];
    const status = h("p", { class: "hint", "aria-live": "polite" }, "Tap a term, then tap its match.");
    const check = h("button", { class: "btn big", type: "button", disabled: true, onclick: () => finish(link.slice()) }, "Check", icon("check"));
    const paint = () => { lb.forEach((b, i) => { b.classList.toggle("sel", sel === i); b.setAttribute("aria-pressed", String(sel === i)); const m = link[i]; b.querySelector(".num").textContent = m >= 0 ? String(i + 1) : ""; b.classList.toggle("picked", m >= 0); }); rb.forEach((b) => { const r = Number(b.dataset.orig); const from = link.indexOf(r); b.querySelector(".num").textContent = from >= 0 ? String(from + 1) : ""; b.classList.toggle("picked", from >= 0); b.setAttribute("aria-pressed", String(from >= 0)); });
      const n = link.filter((x) => x >= 0).length; check.disabled = n !== q.pairs.length; status.textContent = sel >= 0 ? `Now choose the match for "${q.pairs[sel].a}".` : n === q.pairs.length ? "All matched. Check when you are happy." : `${n} of ${q.pairs.length} matched. Tap a term, then its match.`; };
    answerArea = h("div", { class: "pick" }, h("div", { class: "matchgrid" }, h("div", { class: "tiles list", role: "group", "aria-label": "Terms" }, ...left.map((i) => { const b = h("button", { class: "tile slim", type: "button", "data-i": i, "aria-pressed": "false", onclick: () => { if (done) return; play("tap"); if (link[i] >= 0) { link[i] = -1; sel = -1; } else sel = sel === i ? -1 : i; paint(); } }, h("span", { class: "num", "aria-hidden": "true" }), h("span", { class: "tt" }, q.pairs[i].a)); lb.push(b); return b; })),
      h("div", { class: "tiles list", role: "group", "aria-label": "Matches" }, ...right.map((r, di) => { const b = h("button", { class: "tile slim alt", type: "button", "data-i": di, "data-orig": r, "aria-pressed": "false", onclick: () => { if (done) return; play("tap"); const from = link.indexOf(r); if (from >= 0) { link[from] = -1; } else if (sel >= 0) { link[sel] = r; sel = -1; } paint(); } }, h("span", { class: "num", "aria-hidden": "true" }), h("span", { class: "tt" }, q.pairs[r].b)); rb.push(b); return b; }))), status,
      h("div", { class: "qactions inline" }, h("button", { class: "btn ghost", type: "button", onclick: () => { link.fill(-1); sel = -1; paint(); } }, "Start again"), check));
    current = { partial: () => (link.some((x) => x >= 0) ? link.slice() : null) };
    revealIn = () => { [...lb, ...rb].forEach((b) => (b.disabled = true)); check.disabled = true; link.forEach((r, i) => { const ok = r === i; lb[i].classList.add(ok ? "right" : "wrong"); if (r >= 0) rb.find((b) => Number(b.dataset.orig) === r).classList.add(ok ? "right" : "wrong"); }); }; paint(); root.append(head);
  }
  else if (Object.hasOwn(NEW_TYPES, q.type)) { const r = newTypePlay(q, { finish: (resp) => finish(resp), isDone: () => done }); answerArea = r.area; current = r.current; revealIn = r.revealIn; root.append(head); }
  root.append(h("div", { class: "answerwrap" }, answerArea), timerBox, fb, actions);
  root.focusPrompt = () => prompt.querySelector("h2").focus();
  root.stop = () => { timer?.stop(); root.cleanup(); };
  return root;
}

// ---- a run of questions, one after another, with a progress bar and running score ----
// items: [{ q, idx }]. Calls onAnswer(item, answer) after each (it may return extra items to append) and onFinish(summary).
export function runSession(box, { title, items, mode, onAnswer, onFinish, quitHref = "#/", bonus = true, kicker }) {
  const list = [...items]; let i = 0, score = 0; const log = []; let current = null; let sound = soundOn();
  const head = h("div", { class: "playbar" }, h("a", { class: "btn ghost small", href: quitHref }, icon("left"), "Leave"), h("span", { class: "pscore", "aria-live": "off" }), h("button", { class: "btn ghost small", type: "button", "aria-pressed": String(sound), onclick: (e) => { sound = !sound; ctx.setSound(sound); e.currentTarget.setAttribute("aria-pressed", String(sound)); put(e.currentTarget, icon(sound ? "sound" : "mute"), sound ? "Sound on" : "Sound off"); } }, icon(sound ? "sound" : "mute"), sound ? "Sound on" : "Sound off"));
  const progress = h("div", { class: "progress", role: "progressbar", "aria-label": "Progress", "aria-valuemin": "0", "aria-valuemax": String(list.length), "aria-valuenow": "0" }, h("span", { class: "progress-in" }));
  const stage = h("div", { class: "stage" });
  put(box, head, h("h1", { class: "playtitle" }, kicker ? h("span", { class: "kicker" }, kicker) : null, title), progress, stage);
  const setProgress = () => { progress.setAttribute("aria-valuenow", String(i)); progress.firstChild.style.width = (list.length ? (i / list.length) * 100 : 0) + "%"; head.querySelector(".pscore").textContent = `${score} points`; };
  function show() {
    current?.stop?.(); if (i >= list.length) return finishAll(); setProgress(); const it = list[i];
    current = questionView(it.q, { index: i, total: list.length, bonus, onNext: () => { i++; show(); }, nextLabel: i === list.length - 1 ? "See how I did" : "Next",
      onAnswer: (a) => { score += a.pts; log.push({ item: it, ...a }); head.querySelector(".pscore").textContent = `${score} points`; const extra = onAnswer?.(it, a); if (extra) { list.push(...extra); progress.setAttribute("aria-valuemax", String(list.length)); } } });
    put(stage, current); current.focusPrompt(); window.scrollTo(0, 0);
  }
  function finishAll() { current?.stop?.(); i = list.length; setProgress(); onFinish?.({ log, score, max: log.reduce((s, l) => s + l.item.q.points, 0), mode }); }
  box.cleanup = () => current?.stop?.(); show();
}

// ---- recording what happened ----
export function outcomeChars(total, log) { const out = new Array(total).fill("-"); for (const l of log) { if (l.item.retry) continue; out[l.item.idx] = l.res.correct ? "1" : l.res.partial > 0 ? "p" : "0"; } return out.join(""); }
export function recordSession({ quiz, summary, mode, who = "", classId = "", pupilId = "" }) {
  const d = ctx.data; const wrong = {}; for (const l of summary.log) if (!l.res.correct && !l.item.retry) { const t = wrongText(l.item.q, l.resp); if (t) wrong[l.item.idx] = t; }
  const first = summary.log.filter((l) => !l.item.retry); const score = first.reduce((s, l) => s + l.pts, 0), max = first.reduce((s, l) => s + l.item.q.points, 0);
  const rec = { id: makeId(), quizId: quiz.id, classId, pupilId, who, date: today(), mode, score, max, outcomes: outcomeChars(quiz.questions.length, summary.log), wrong, code: "" };
  const cards = { ...d.cards }; for (const l of first) { const k = keyOf(quiz.id, l.item.q.id); cards[k] = review(cards[k], l.res.correct, today()); }
  const days = [...new Set([...d.days, today()])].slice(-800); const next = { ...d, results: [...d.results, rec].slice(-20000), cards, days }; const mc = masteredCount(next); next.history = [...d.history.filter((x) => x.date !== today()), { date: today(), m: mc.m, t: mc.t }].slice(-400);
  ctx.commit(next); return rec;
}

// ---- the end screen ----
export function summaryView({ log, score, max }, { quiz, actions = [], extra = null, headline }) {
  const right = log.filter((l) => l.res.correct).length, n = log.length; const pct = max ? Math.round((score / max) * 100) : 0;
  const msg = pct >= 90 ? "Brilliant. That is a strong result." : pct >= 70 ? "Really good. Most of it is sticking." : pct >= 40 ? "A solid start. The ones you missed are the ones to look at again." : "Every miss is a chance to learn it. Try again and watch the number climb.";
  const wrongs = log.filter((l) => !l.res.correct && !l.item.retry);
  if (pct >= 70) { confetti(); play("win"); }
  return h("div", { class: "summary" }, h("div", { class: "bigscore", role: "img", "aria-label": `${right} of ${n} right, ${pct} percent` }, h("span", { class: "bs-n", "aria-hidden": "true" }, `${right}/${n}`), h("span", { class: "bs-p", "aria-hidden": "true" }, `${pct}%`)),
    h("h2", { tabindex: "-1", class: "sumhead" }, headline ?? "All done"), h("p", { class: "lede" }, msg, " ", `${score} of ${max} points.`), extra,
    h("div", { class: "actions center" }, ...actions),
    h("h3", {}, "How each question went"), h("ol", { class: "reviewlist" }, ...log.filter((l) => !l.item.retry).map((l) => h("li", { class: l.res.correct ? "ok" : "no" }, h("span", { class: "rl-mark" }, icon(l.res.correct ? "check" : "x"), h("span", { class: "sr" }, l.res.correct ? "Right: " : "Missed: ")), h("span", { class: "rl-q" }, l.item.q.type === "cloze" ? expectedText(l.item.q) : l.item.q.prompt), !l.res.correct ? h("span", { class: "rl-a" }, "Answer: ", expectedText(l.item.q)) : null))),
  );
}

// ---- practice a quiz on your own ----
export function viewPlay(id) {
  const quiz = ctx.data.quizzes.find((q) => q.id === id); const box = h("div", { class: "view playview" });
  if (!quiz) return notFound(box, "That quiz is not here.");
  if (!quiz.questions.length) return notFound(box, "That quiz has no questions yet.", `#/quiz/${quiz.id}/edit`, "Add some questions");
  document.body.classList.add("playing"); const cfg = { count: "all", shuffleQ: ctx.data.settings.shuffle };
  function start(items, kicker) { runSession(box, { title: quiz.title, kicker, items, mode: "solo", quitHref: `#/quiz/${quiz.id}`, onFinish: (sum) => { recordSession({ quiz, summary: sum, mode: "solo", who: ctx.data.settings.initials }); put(box, h("h1", { class: "playtitle" }, quiz.title), summaryView(sum, { quiz, actions: [h("button", { class: "btn big", type: "button", onclick: () => begin() }, icon("play"), "Play again"), missed(sum), h("a", { class: "btn ghost", href: `#/quiz/${quiz.id}` }, "Back to the quiz")].filter(Boolean) })); box.querySelector(".sumhead").focus(); ctx.say("Finished. See your score."); } }); }
  function missed(sum) { const w = sum.log.filter((l) => !l.res.correct && !l.item.retry); return w.length ? h("button", { class: "btn", type: "button", onclick: () => start(w.map((l) => ({ q: l.item.q, idx: l.item.idx, retry: true })), "Missed ones") }, icon("revise"), `Try the ${plural(w.length, "one")} I missed`) : null; }
  function begin() { let items = quiz.questions.map((q, idx) => ({ q, idx })); if (cfg.shuffleQ) items = shuffle(items); if (cfg.count !== "all") items = items.slice(0, Number(cfg.count)); start(items); }
  put(box, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back"), h("h1", { tabindex: "-1" }, quiz.title), h("p", { class: "lede" }, `${plural(quiz.questions.length, "question")}. ${quiz.questions.some((q) => q.time) ? "Some are timed. " : ""}Your score is saved on this device so you can see your progress.`),
    h("div", { class: "card" }, h("h2", {}, "How many questions?"), seg("Number of questions", [["all", "All"], ...[5, 10].filter((n) => n < quiz.questions.length).map((n) => [String(n), String(n)])], "all", (v) => (cfg.count = v)),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: cfg.shuffleQ, onchange: (e) => (cfg.shuffleQ = e.target.checked) }), "Mix up the order")),
    h("div", { class: "actions" }, h("button", { class: "btn big", type: "button", onclick: begin }, icon("play"), "Start")));
  return box;
}
export function notFound(box, msg, href = "#/quizzes", label = "Back to my quizzes") { put(box, h("h1", { tabindex: "-1" }, "Nothing here"), h("p", { class: "lede" }, msg), h("a", { class: "btn", href }, label)); return box; }

// ---- daily revision ----
export function viewRevise() {
  const d = ctx.data; const box = h("div", { class: "view" }); const t = today(); const total = d.quizzes.reduce((s, q) => s + q.questions.length, 0);
  const { queue, dueCount, newCount } = dueQueue(d, t, {}); const st = streak(d.days, t); const ms = mastery(d); const mc = masteredCount(d);
  if (!total) { put(box, h("h1", { tabindex: "-1" }, "Revise"), h("p", { class: "lede" }, "Revision draws on all your quizzes. Add a quiz first, or explore the example."), h("a", { class: "btn", href: "#/quiz/new" }, "Build a quiz")); return box; }
  const filter = { id: "" };
  function go() {
    document.body.classList.add("playing"); const q2 = filter.id ? dueQueue(d, t, { quizIds: [filter.id] }).queue : queue; const quiz = (id) => d.quizzes.find((x) => x.id === id);
    const items = q2.map((c) => { const qz = quiz(c.quizId); const idx = qz.questions.findIndex((x) => x.id === c.qid); return { q: qz.questions[idx], idx, quizId: c.quizId, isNew: c.isNew }; }).filter((x) => x.q);
    runSession(box, { title: "Today's revision", kicker: "Revise", items, mode: "revise", quitHref: "#/revise", bonus: false,
      onAnswer: (it, a) => { const k = keyOf(it.quizId, it.q.id); const cards = { ...ctx.data.cards }; if (!it.retry) cards[k] = review(cards[k], a.res.correct, t); ctx.commit({ ...ctx.data, cards }); return !a.res.correct && !it.retry ? [{ ...it, retry: true }] : null; },
      onFinish: (sum) => { const days = [...new Set([...ctx.data.days, t])]; const nd = { ...ctx.data, days }; const m = masteredCount(nd); nd.history = [...nd.history.filter((x) => x.date !== t), { date: t, m: m.m, t: m.t }]; ctx.commit(nd);
        const first = sum.log.filter((l) => !l.item.retry); const s2 = streak(days, t); put(box, h("h1", { class: "playtitle" }, "Today's revision"), summaryView({ ...sum, log: first, score: first.reduce((s, l) => s + l.pts, 0), max: first.reduce((s, l) => s + l.item.q.points, 0) }, { quiz: null, headline: "Revision done for today", extra: h("p", { class: "streakline" }, icon("flame"), h("strong", {}, plural(s2, "day")), " in a row. A missed day is forgiven, so keep going."), actions: [h("a", { class: "btn big", href: "#/revise" }, "Back to revision"), h("a", { class: "btn ghost", href: "#/" }, "Home")] })); box.querySelector(".sumhead").focus(); ctx.say("Revision finished."); } });
  }
  put(box, h("h1", { tabindex: "-1" }, "Revise ", h("em", {}, "a little, often")), h("p", { class: "lede" }, "Questions you find hard come back sooner; ones you know come back later. A wrong answer only moves a question back one step, and a missed day will not break your streak."),
    h("div", { class: "statrow" }, h("div", { class: "stat" }, h("strong", {}, String(dueCount)), h("span", {}, "due today")), h("div", { class: "stat" }, h("strong", {}, String(newCount)), h("span", {}, "not met yet")), h("div", { class: "stat" }, h("strong", { class: "flame" }, icon("flame"), String(st)), h("span", {}, st === 1 ? "day streak" : "day streak")), h("div", { class: "stat" }, h("strong", {}, `${mc.m}/${mc.t}`), h("span", {}, "mastered"))),
    d.quizzes.length > 1 ? h("div", { class: "field narrow" }, h("label", { for: "rv-q" }, "Revise"), (() => { const s = h("select", { id: "rv-q", onchange: (e) => (filter.id = e.target.value) }, h("option", { value: "" }, "Everything"), ...d.quizzes.filter((q) => q.questions.length).map((q) => h("option", { value: q.id }, q.title))); return s; })()) : null,
    h("div", { class: "actions" }, queue.length ? h("button", { class: "btn big", type: "button", onclick: go }, icon("play"), `Start today's revision (${Math.min(queue.length, 20)})`) : h("p", { class: "notice soft" }, "Nothing is due. Come back tomorrow, or try a quiz for fun.")),
    h("section", { class: "card", "aria-labelledby": "mh" }, h("h2", { id: "mh" }, "Mastery by topic"), h("p", { class: "muted" }, "A question counts as mastered once you have got it right enough times to move into box 4 of 5."),
      h("ul", { class: "mastery" }, ...ms.map((m) => h("li", {}, h("div", { class: "m-top" }, h("strong", {}, m.topic), h("span", { class: "muted" }, `${m.mastered} of ${m.total} mastered`)), h("div", { class: "stack", role: "img", "aria-label": `${m.mastered} mastered, ${m.learning} learning, ${m.unseen} not met` }, h("span", { class: "s-m", style: `width:${(m.mastered / m.total) * 100}%` }), h("span", { class: "s-l", style: `width:${(m.learning / m.total) * 100}%` }))))),
      h("p", { class: "legend" }, h("span", { class: "dot m" }), " Mastered  ", h("span", { class: "dot l" }), " Learning  ", h("span", { class: "dot u" }), " Not met yet")),
    d.history.length > 1 ? historyCard(d.history) : null, badgesCard(),
    h("section", { class: "card", "aria-labelledby": "mo-h" }, h("h2", { id: "mo-h" }, "More ways to practise"), h("div", { class: "actions" }, h("a", { class: "btn", href: "#/learn" }, "Learn mode"), h("a", { class: "btn ghost", href: "#/starter" }, "Retrieval starter"))));
  return box;
}
function historyCard(hist) {
  const W = 320, Ht = 110, max = Math.max(1, ...hist.map((x) => x.t)); const pts = hist.map((x, i) => [(i / (hist.length - 1)) * (W - 20) + 10, Ht - 12 - (x.m / max) * (Ht - 28)]);
  const NS = "http://www.w3.org/2000/svg"; const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", `0 0 ${W} ${Ht}`); s.setAttribute("class", "chart"); s.setAttribute("role", "img"); s.setAttribute("aria-label", `Mastered questions over time: from ${hist[0].m} to ${hist.at(-1).m} of ${hist.at(-1).t}`);
  const line = document.createElementNS(NS, "polyline"); line.setAttribute("points", pts.map((p) => p.join(",")).join(" ")); line.setAttribute("class", "c-line"); line.setAttribute("fill", "none"); s.append(line);
  for (const p of pts) { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", p[0]); c.setAttribute("cy", p[1]); c.setAttribute("r", 3.5); c.setAttribute("class", "c-dot"); s.append(c); }
  return h("section", { class: "card", "aria-labelledby": "hh" }, h("h2", { id: "hh" }, "Mastery over time"), s, h("p", { class: "muted" }, `${hist.at(-1).m} of ${hist.at(-1).t} questions mastered. Started on ${hist[0].date}.`));
}

// ---- homework from a share link ----
export function viewHomework(payload) {
  const box = h("div", { class: "view playview" }); put(box, h("h1", { tabindex: "-1" }, "Opening your quiz…"), h("p", { class: "lede", role: "status" }, "Unpacking the link. Nothing is sent anywhere."));
  unpack(payload).then((r) => {
    if (!r.ok) { put(box, h("h1", { tabindex: "-1" }, "This link did not open"), h("div", { class: "notice bad", role: "alert" }, r.error), h("p", { class: "lede" }, "Ask your teacher to send it again, or to share the quiz as a file."), h("a", { class: "btn", href: "#/" }, "Go to Rally")); box.querySelector("h1").focus(); return; }
    const quiz = r.quiz; const initials = { v: ctx.data.settings.initials };
    const mine = ctx.data.quizzes.find((q) => q.id === quiz.id);
    function begin() {
      const ini = cleanInitials(initials.v); if (initials.v.trim() && ctx.data.settings.initials !== ini) ctx.commit({ ...ctx.data, settings: { ...ctx.data.settings, initials: ini } });
      document.body.classList.add("playing"); let items = quiz.questions.map((q, idx) => ({ q, idx })); if (ctx.data.settings.shuffle) items = shuffle(items);
      runSession(box, { title: quiz.title, kicker: "Homework", items, mode: "homework", quitHref: "#/", bonus: false, onFinish: (sum) => {
        const first = sum.log.filter((l) => !l.item.retry); const outcomes = new Array(quiz.questions.length).fill("-"); for (const l of first) outcomes[l.item.idx] = l.res.correct ? "1" : l.res.partial > 0 ? "p" : "0";
        const score = first.reduce((s, l) => s + l.pts, 0), max = first.reduce((s, l) => s + l.item.q.points, 0); const code = encodeResult({ quizId: quiz.id, initials: ini || "X", outcomes, score });
        const codeBox = h("div", { class: "codebox" }, h("p", { class: "muted" }, "Give this result code to your teacher. They paste it into their gradebook."), h("p", { class: "code", id: "code", tabindex: "0" }, code),
          h("div", { class: "actions center" }, h("button", { class: "btn", type: "button", onclick: async (e) => { const ok = await copyText(code); e.currentTarget.textContent = ok ? "Copied" : "Select the code and copy it"; ctx.say(ok ? "Code copied." : "Could not copy automatically."); } }, icon("copy"), "Copy the code")),
          h("p", { class: "tiny muted" }, "This code is a convenience, not security: it catches typing slips but anyone determined could make one. It holds your initials, your score and which questions you got right, nothing else."));
        put(box, h("h1", { class: "playtitle" }, quiz.title), summaryView({ ...sum, log: first, score, max }, { quiz, extra: codeBox, actions: [h("button", { class: "btn big", type: "button", onclick: () => begin() }, icon("play"), "Play again"), mine ? null : h("button", { class: "btn ghost", type: "button", onclick: (e) => { ctx.commit({ ...ctx.data, quizzes: [...ctx.data.quizzes, { ...quiz, created: today(), updated: today() }] }); e.currentTarget.disabled = true; e.currentTarget.textContent = "Kept in My quizzes"; ctx.say("Quiz kept on this device."); } }, "Keep this quiz on this device"), h("a", { class: "btn ghost", href: "#/" }, "Close")].filter(Boolean) }));
        box.querySelector(".sumhead").focus(); ctx.say("Finished. Your result code is on the screen.");
      } });
    }
    put(box, h("p", { class: "kicker" }, "Homework"), h("h1", { tabindex: "-1" }, quiz.title), h("p", { class: "lede" }, `${plural(quiz.questions.length, "question")} from your teacher. It plays here in your browser; nothing is uploaded.`),
      r.dropped ? h("p", { class: "notice soft" }, `${plural(r.dropped, "question")} could not be read and ${r.dropped === 1 ? "was" : "were"} left out.`) : null,
      h("form", { class: "card", onsubmit: (e) => { e.preventDefault(); begin(); } }, h("div", { class: "field narrow" }, h("label", { for: "hw-ini" }, "Your initials or nickname"), h("p", { class: "hint", id: "hw-ini-h" }, "Up to 4 letters or numbers. Please do not use your full name."), h("input", { id: "hw-ini", type: "text", maxlength: "12", autocomplete: "off", "aria-describedby": "hw-ini-h", value: initials.v, oninput: (e) => (initials.v = e.target.value) })),
        h("div", { class: "actions" }, h("button", { class: "btn big", type: "submit" }, icon("play"), "Start"))));
    box.querySelector("h1").focus();
  });
  return box;
}
