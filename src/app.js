// Rally: routing, the dock, home, the You page (settings, backup, example) and wiring everything together.
import { ctx } from "./ctx.js";
import { load, save, persistent } from "./store.js";
import { newData, exportJson, parseImport, mergeData, usedImages, TIMERS } from "./core.js";
import { exportImages, importImages, clearImages, putImage, imagesPersistent } from "./images.js";
import { buildExample } from "./demo.js";
import { h, icon, put, plural, download, field, notice, logo, seg } from "./ui.js";
import { today } from "./util.js";
import { THEMES, THEME_HELP, getTheme, setTheme, applyTheme } from "./theme.js";
import { setSound } from "./sound.js";
import { dueQueue, streak, masteredCount, mastery } from "./leitner.js";
import { viewPlay, viewRevise, viewHomework } from "./v-play.js";
import { viewTeam, viewPass } from "./v-team.js";
import { viewNewQuiz, viewEditQuiz, viewQuestion, viewNotes } from "./v-edit.js";
import { viewQuizzes, viewQuiz, viewImport, viewPrint, quizCard } from "./v-quizzes.js";
import { viewShare } from "./v-share.js";
import { viewClasses, viewClass, viewCardsPrint, viewCardsStart, viewEnter, viewGradebook, viewInsights } from "./v-class.js";
import { viewAbout } from "./v-about.js";
import { viewBoard, viewBoardEdit, viewLadder, viewRace, viewGoal, viewBingo, viewBingoPrint } from "./v-modes.js";
import { viewBank, viewCheck, viewStarter, viewFlash, viewLearn, viewTest, viewTools } from "./v-tools.js";
import { openPalette, showShortcuts, startTour, tourSeen, markTour, closeAny } from "./dialogs.js";
import { cleanAccess } from "./core.js";
import { speechAvailable } from "./speech.js";

const $ = (id) => document.getElementById(id);
const NAV = [["#/", "Home", "home"], ["#/quizzes", "Quizzes", "quizzes"], ["#/revise", "Revise", "revise"], ["#/classes", "Class", "class"], ["#/insights", "Insights", "insights"], ["#/you", "You", "you"]];

ctx.data = load();
ctx.commit = (d) => { ctx.data = d; save(d); };
ctx.say = (m) => { const l = $("live"); l.textContent = ""; setTimeout(() => (l.textContent = m), 30); };
ctx.go = (hash) => { if (location.hash === hash) render(true); else location.hash = hash; };
ctx.refresh = () => render(false);
ctx.setSound = (on) => { setSound(on); ctx.commit({ ...ctx.data, settings: { ...ctx.data.settings, sound: on } }); };
setSound(ctx.data.settings.sound);

const isEmpty = (d) => !d.quizzes.length && !d.classes.length && !d.results.length;

// ---- home ----
function viewHome() {
  const d = ctx.data; const box = h("div", { class: "view home" }); const t = today();
  if (isEmpty(d)) {
    put(box, h("section", { class: "hero" }, h("p", { class: "eyebrow" }, "Quizzes and revision games"), h("h1", { tabindex: "-1" }, "Make a quiz. ", h("em", {}, "Play it like a game.")), h("p", { class: "lede" }, "Build questions in seconds, or paste your notes and let Rally suggest some. Then play solo, in teams on one screen, with paper cards, or send it home with a QR code."),
      h("div", { class: "actions" }, h("a", { class: "btn big", href: "#/quiz/new" }, icon("plus"), "Build a quiz"), h("a", { class: "btn big alt", href: "#/notes" }, icon("wand"), "Turn my notes into a quiz"), h("button", { class: "btn ghost big", type: "button", onclick: loadExample }, icon("spark"), "Explore an example")),
      h("div", { class: "heroTiles", "aria-hidden": "true" }, ...["Triangle", "Diamond", "Circle", "Square"].map((s, i) => h("div", { class: "tile static", "data-i": i }, h("span", { class: "tl" }, "ABCD"[i]), s)))),
      h("section", { class: "triple" }, ...[["quizzes", "Six question types", "Multiple choice, true or false, short answer, ordering, matching and fill the gap."], ["class", "Five ways to play", "Solo revision, team buzz, pass the device, paper cards and homework codes."], ["you", "Private by design", "No accounts, no server. Everything stays in this browser."]].map(([ic, a, b]) => h("div", { class: "feat" }, icon(ic), h("h2", {}, a), h("p", { class: "muted" }, b)))));
    return box;
  }
  const { queue, dueCount } = dueQueue(d, t, {}); const st = streak(d.days, t); const mc = masteredCount(d); const hour = new Date().getHours(); const greet = hour < 5 ? "Still up?" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const recent = [...d.quizzes].sort((a, b) => (b.updated || "").localeCompare(a.updated || "")).slice(0, 4); const top = mastery(d).slice(0, 3);
  put(box, h("p", { class: "eyebrow" }, d.meta.example ? "Example data (invented)" : "Welcome back"), h("h1", { tabindex: "-1" }, greet, h("em", {}, ".")),
    d.meta.example ? notice("soft", "You are looking at an invented example: four quizzes, a class of twelve pupils known by initials, and made-up results. Clear it any time from the You page.") : null,
    h("section", { class: "todaycard", "aria-labelledby": "td" }, h("div", {}, h("h2", { id: "td" }, "Today's revision"), h("p", { class: "muted" }, dueCount ? `${plural(dueCount, "question")} due, and some new ones to meet.` : queue.length ? "Nothing is due. A few new questions are waiting." : "All caught up. Come back tomorrow."), h("p", { class: "streakline" }, icon("flame"), h("strong", {}, plural(st, "day")), " streak. ", `${mc.m} of ${mc.t} mastered.`)),
      h("a", { class: "btn big", href: "#/revise" }, icon("play"), queue.length ? "Start" : "Open")),
    h("div", { class: "actions" }, h("a", { class: "btn", href: "#/quiz/new" }, icon("plus"), "New quiz"), h("a", { class: "btn ghost", href: "#/notes" }, icon("wand"), "Notes to quiz"), h("a", { class: "btn ghost", href: "#/gradebook" }, icon("insights"), "Gradebook")),
    h("section", { "aria-labelledby": "rq" }, h("h2", { id: "rq" }, "Your quizzes"), h("ul", { class: "quizgrid" }, ...recent.map(quizCard)), d.quizzes.length > 4 ? h("p", {}, h("a", { href: "#/quizzes" }, `See all ${d.quizzes.length}`)) : null),
    top.length ? h("section", { class: "card", "aria-labelledby": "mp" }, h("h2", { id: "mp" }, "Mastery"), h("ul", { class: "mastery" }, ...top.map((m) => h("li", {}, h("div", { class: "m-top" }, h("strong", {}, m.topic), h("span", { class: "muted" }, `${m.mastered} of ${m.total}`)), h("div", { class: "stack", role: "img", "aria-label": `${m.mastered} of ${m.total} mastered` }, h("span", { class: "s-m", style: `width:${(m.mastered / m.total) * 100}%` }), h("span", { class: "s-l", style: `width:${(m.learning / m.total) * 100}%` })))))) : null);
  return box;
}
async function loadExample() { const { data, images } = buildExample(today()); for (const [k, v] of Object.entries(images)) await putImage(k, v); ctx.commit({ ...data, settings: { ...data.settings, ...ctx.data.settings }, meta: { example: true } }); ctx.say("Example loaded."); ctx.go("#/"); }
async function startFresh() { await clearImages(); ctx.commit({ ...newData(), settings: ctx.data.settings }); ctx.say("Cleared."); ctx.go("#/"); }

// ---- you ----
let deferred = null; addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
function viewYou() {
  const d = ctx.data; const box = h("div", { class: "view formview" }); const status = h("p", { class: "muted", role: "status" }); const note = (t) => { status.textContent = t; ctx.say(t); };
  const set = (patch) => ctx.commit({ ...ctx.data, settings: { ...ctx.data.settings, ...patch } });
  const exportBtn = h("button", { class: "btn", type: "button", onclick: async () => { const imgs = await exportImages([...usedImages(ctx.data)]); download(`rally-backup-${today()}.json`, exportJson(ctx.data, imgs), "application/json"); note("Backup downloaded."); } }, icon("download"), "Download a backup");
  const importIn = h("input", { id: "restore", type: "file", accept: "application/json,.json", onchange: async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 40e6) { note("That file is too large to be a Rally backup."); return; } const r = parseImport(await f.text()); if (!r.ok) { note(r.error); return; } await importImages(r.images); const m = mergeData(ctx.data, r.data); ctx.commit(m.data); note(m.added ? `Restored. ${plural(m.added, "item")} added.` : "Restored. Everything in that file was already here."); } });
  const themeBox = h("div", { class: "themes" }); const paintThemes = () => put(themeBox, ...Object.entries(THEMES).map(([k, l]) => h("button", { class: "themebtn", type: "button", "data-t": k, "aria-pressed": String(k === getTheme()), onclick: () => { setTheme(k); paintThemes(); ctx.say(`${l} theme on.`); } }, h("strong", {}, l), h("span", {}, THEME_HELP[k])))); paintThemes();
  put(box, h("h1", { tabindex: "-1" }, "You and ", h("em", {}, "your settings")), h("p", { class: "lede" }, "Everything lives in this browser. A backup keeps a copy you can restore anywhere."),
    h("section", { class: "card", "aria-labelledby": "s1" }, h("h2", { id: "s1" }, "Looks"), themeBox),
    h("section", { class: "card", "aria-labelledby": "s2" }, h("h2", { id: "s2" }, "Playing"),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: d.settings.sound, onchange: (e) => { ctx.setSound(e.target.checked); ctx.say(e.target.checked ? "Sound on." : "Sound off."); if (e.target.checked) import("./sound.js").then((m) => m.play("right")); } }), "Sound effects (small beeps made in code; off until you choose)"),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: d.settings.shuffle, onchange: (e) => set({ shuffle: e.target.checked }) }), "Mix up the order of questions"),
      h("div", { class: "field" }, h("span", { class: "label" }, "Timers"), seg("Timers", Object.entries(TIMERS), d.settings.timers, (v) => { set({ timers: v }); ctx.say(`Timers: ${TIMERS[v]}.`); }), h("p", { class: "hint" }, "Extra time doubles every countdown. No timers hides them completely. Good for pupils who need longer.")),
      field({ id: "ini", label: "Default initials for results", value: d.settings.initials, max: 4, hint: "Initials or a nickname, up to 4 letters or numbers. Never a full name.", oninput: (e) => set({ initials: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) }) })),
    accessCard(set),
    h("section", { class: "card", "aria-labelledby": "s3" }, h("h2", { id: "s3" }, "Back up and restore"), h("p", { class: "muted" }, "A backup holds your quizzes, pictures, classes, results and revision progress. Restoring adds what is missing and never removes anything you already have."), h("div", { class: "actions" }, exportBtn), h("div", { class: "field" }, h("label", { for: "restore" }, "Restore from a backup or quiz file"), importIn), status,
      !persistent ? notice("soft", "This browser is blocking storage, so changes will be lost when you close the tab. Download a backup before you leave.") : !imagesPersistent() ? notice("soft", "Pictures cannot be saved in this browser, so they will be lost when you close the tab.") : null),
    installCard(),
    h("section", { class: "card", "aria-labelledby": "s5" }, h("h2", { id: "s5" }, "A fresh start"), h("p", { class: "muted" }, "Explore a lived-in example with invented quizzes and a sample class, or clear everything and begin with your own."),
      h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: () => { if (isEmpty(ctx.data) || confirm("Replace what is here with the example? Download a backup first if you want to keep it.")) loadExample(); } }, icon("spark"), "Explore an example"), h("button", { class: "btn danger", type: "button", onclick: () => { if (confirm("Delete everything in Rally on this device? This cannot be undone.")) startFresh(); } }, icon("trash"), "Clear everything"))),
    h("p", {}, h("a", { href: "#/about" }, "About Rally, privacy and honest limits")));
  return box;
}
function accessCard(set) {
  const a = cleanAccess(ctx.data.settings.access); const upd = (p) => { set({ access: { ...cleanAccess(ctx.data.settings.access), ...p } }); applyAccess(); ctx.say("Saved."); };
  const speech = h("label", { class: "check" }, h("input", { type: "checkbox", checked: a.speech, onchange: (e) => upd({ speech: e.target.checked }) }), "Show a Read aloud button on questions");
  return h("section", { class: "card", "aria-labelledby": "acc-h" }, h("h2", { id: "acc-h" }, "Access on this device"), h("p", { class: "muted" }, "Presets for the person using this device. Each pupil's own preset is kept in the class page and can be applied here."),
    h("div", { class: "field" }, h("span", { class: "label" }, "Time"), seg("Time", [["normal", "Normal"], ["extended", "Extra time"], ["off", "No timers"]], a.time, (v) => upd({ time: v }))),
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: a.dyslexia, onchange: (e) => upd({ dyslexia: e.target.checked }) }), "Dyslexia-friendly text: wider spacing, a plain font, left aligned"),
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: a.symbols, onchange: (e) => upd({ symbols: e.target.checked }) }), "Colour-blind-safe symbols: bigger shapes and a tick or cross with every result"),
    speechSupported() ? speech : h("p", { class: "muted tiny" }, "Read aloud appears here when this device has a voice installed. Rally only uses voices on the device and never an online one."));
}
const speechSupported = () => speechAvailable();
function installCard() {
  const standalone = matchMedia("(display-mode: standalone)").matches;
  return h("section", { class: "card", "aria-labelledby": "in-h" }, h("h2", { id: "in-h" }, "Install Rally"), h("p", { class: "muted" }, standalone ? "Rally is installed on this device." : "Add Rally to your home screen or desktop to open it like an app. Once visited, it also opens without a connection."),
    !standalone ? (deferred ? h("button", { class: "btn", type: "button", onclick: async () => { deferred.prompt(); await deferred.userChoice; deferred = null; render(false); } }, icon("download"), "Install the app") : h("p", { class: "small muted" }, "On an iPhone or iPad, open Share and choose Add to Home Screen. On Android or desktop Chrome and Edge, use the install option in the browser menu.")) : null);
}

// ---- routing ----
const ROUTES = [
  [/^$/, () => viewHome(), "home", "Home"], [/^quizzes$/, () => viewQuizzes(), "quizzes", "My quizzes"], [/^quiz\/new$/, () => viewNewQuiz(), "quizzes", "New quiz"],
  [/^quiz\/([\w-]+)$/, (m) => viewQuiz(m[1]), "quizzes", "Quiz"], [/^quiz\/([\w-]+)\/edit$/, (m) => viewEditQuiz(m[1]), "quizzes", "Edit quiz"], [/^quiz\/([\w-]+)\/q\/([\w-]+)$/, (m) => viewQuestion(m[1], m[2]), "quizzes", "Question"],
  [/^quiz\/([\w-]+)\/notes$/, (m) => viewNotes(m[1]), "quizzes", "Notes to quiz"], [/^notes$/, () => viewNotes(null), "quizzes", "Notes to quiz"], [/^quiz\/([\w-]+)\/import$/, (m) => viewImport(m[1]), "quizzes", "Import"], [/^import$/, () => viewImport(null), "quizzes", "Import"],
  [/^quiz\/([\w-]+)\/share$/, (m) => viewShare(m[1]), "quizzes", "Share"], [/^quiz\/([\w-]+)\/print$/, (m) => viewPrint(m[1]), "quizzes", "Print"], [/^quiz\/([\w-]+)\/cards$/, (m) => viewCardsStart(m[1]), "quizzes", "Paper cards"],
  [/^play\/([\w-]+)$/, (m) => viewPlay(m[1]), "quizzes", "Play"], [/^team\/([\w-]+)$/, (m) => viewTeam(m[1]), "quizzes", "Team buzz"], [/^pass\/([\w-]+)$/, (m) => viewPass(m[1]), "quizzes", "Pass the device"], [/^s(?:\/(.*))?$/, (m) => viewHomework(m[1] ?? ""), "home", "Homework"],
  [/^revise$/, () => viewRevise(), "revise", "Revise"], [/^classes$/, () => viewClasses(), "class", "Classes"], [/^class\/([\w-]+)$/, (m) => viewClass(m[1]), "class", "Class"], [/^class\/([\w-]+)\/cards$/, (m) => viewCardsPrint(m[1]), "class", "Answer cards"],
  [/^class\/([\w-]+)\/enter\/([\w-]+)$/, (m) => viewEnter(m[1], m[2]), "class", "Enter answers"], [/^gradebook$/, () => viewGradebook(), "class", "Gradebook"],
  [/^insights$/, () => viewInsights(null), "insights", "Insights"], [/^insights\/([\w-]+)$/, (m) => viewInsights(m[1], null), "insights", "Insights"], [/^insights\/([\w-]+)\/([\w-]+)$/, (m) => viewInsights(m[1], m[2]), "insights", "Insights"],
  [/^board\/([\w-]+)$/, (m) => viewBoard(m[1]), "quizzes", "Category board"], [/^quiz\/([\w-]+)\/boardedit$/, (m) => viewBoardEdit(m[1]), "quizzes", "Build a board"], [/^ladder\/([\w-]+)$/, (m) => viewLadder(m[1]), "quizzes", "Ladder"], [/^race\/([\w-]+)$/, (m) => viewRace(m[1]), "quizzes", "Race"], [/^goal\/([\w-]+)$/, (m) => viewGoal(m[1]), "quizzes", "Class goal"],
  [/^quiz\/([\w-]+)\/bingo$/, (m) => viewBingo(m[1]), "quizzes", "Bingo"], [/^bingo\/([\w-]+)\/(\d+)\/(\d)\/(\d+)$/, (m) => viewBingoPrint(m[1], m[2], m[3], m[4]), "quizzes", "Bingo cards"],
  [/^bank$/, () => viewBank(), "quizzes", "Question bank"], [/^quiz\/([\w-]+)\/check$/, (m) => viewCheck(m[1]), "quizzes", "Question check"], [/^starter$/, () => viewStarter(), "revise", "Retrieval starter"], [/^flash\/([\w-]+)$/, (m) => viewFlash(m[1]), "revise", "Flashcards"],
  [/^learn$/, () => viewLearn(null), "revise", "Learn"], [/^learn\/([\w-]+)$/, (m) => viewLearn(m[1]), "revise", "Learn"], [/^test\/([\w-]+)\/(\d+)\/(\d+)$/, (m) => viewTest(m[1], m[2], m[3]), "revise", "Test"], [/^class\/([\w-]+)\/tools$/, (m) => viewTools(m[1]), "class", "Class tools"],
  [/^you$/, () => viewYou(), "you", "You"], [/^about$/, () => viewAbout(), "you", "About"],
];
function route() { const path = location.hash.replace(/^#\/?/, "").replace(/\/+$/, ""); for (const [re, view, nav, title] of ROUTES) { const m = re.exec(path); if (m) return { view: () => view(m), nav, title }; } return { view: () => h("div", { class: "view" }, h("h1", { tabindex: "-1" }, "Not here"), h("p", { class: "lede" }, "That page does not exist."), h("a", { class: "btn", href: "#/" }, "Go home")), nav: "home", title: "Not found" }; }
let currentView = null;
function paintChrome(active) { put($("nav"), ...NAV.map(([href, label, ic]) => h("li", {}, h("a", { href, "aria-current": ic === active ? "page" : false, class: ic === active ? "on" : "" }, icon(ic), h("span", {}, label))))); }
function render(announce) {
  closeAny();
  currentView?.cleanup?.(); document.body.classList.remove("playing"); document.querySelectorAll("canvas.confetti").forEach((c) => c.remove());
  const r = route(); const main = $("main"); const el = r.view(); currentView = el; put(main, el); paintChrome(r.nav); document.title = r.title === "Home" ? "Rally: quizzes and revision games" : `${r.title} · Rally`;
  const target = main.querySelector(".qcard .qprompt, h2.qprompt, .handover h2, .sumhead") ?? main.querySelector("h1"); if (target) { target.tabIndex = -1; if (announce !== false) target.focus({ preventScroll: true }); }
  if (announce !== false) window.scrollTo(0, 0);
}
function tools() { put($("tools"), h("button", { class: "toolbtn", type: "button", "aria-keyshortcuts": "Control+K Meta+K", onclick: () => openPalette(commands()) }, icon("spark"), h("span", {}, "Search")), h("button", { class: "toolbtn", type: "button", "aria-label": "Keyboard shortcuts", "aria-keyshortcuts": "?", onclick: () => showShortcuts() }, h("span", {}, "?")), h("a", { class: "toolbtn", href: "#/about" }, icon("info"), h("span", {}, "About"))); }
export function applyAccess() { const a = cleanAccess(ctx.data.settings.access); document.body.classList.toggle("acc-dyslexia", a.dyslexia); document.body.classList.toggle("acc-symbols", a.symbols); }
ctx.applyAccess = applyAccess; ctx.startTour = () => startTour();
function commands() {
  const go = (h2) => () => ctx.go(h2); const c = [["Home", "#/"], ["My quizzes", "#/quizzes"], ["New quiz", "#/quiz/new"], ["Question bank", "#/bank"], ["Notes to quiz", "#/notes"], ["Revise", "#/revise"], ["Retrieval starter", "#/starter"], ["Learn mode", "#/learn"], ["Classes", "#/classes"], ["Gradebook", "#/gradebook"], ["Insights", "#/insights"], ["You and settings", "#/you"], ["About Rally", "#/about"]].map(([label, hh]) => ({ label, hint: "Go to", run: go(hh) }));
  for (const q of ctx.data.quizzes.slice(0, 60)) c.push({ label: q.title, hint: "Open quiz", run: go("#/quiz/" + q.id) }, { label: "Check " + q.title, hint: "Question quality checker", run: go(`#/quiz/${q.id}/check`) }, { label: "Play team buzz: " + q.title, hint: "Game", run: go("#/team/" + q.id) }, { label: "Ladder: " + q.title, hint: "Game", run: go("#/ladder/" + q.id) }, { label: "Flashcards: " + q.title, hint: "Practise", run: go("#/flash/" + q.id) });
  for (const k of ctx.data.classes) c.push({ label: k.name, hint: "Open class", run: go("#/class/" + k.id) });
  c.push({ label: "Keyboard shortcuts", hint: "Help", run: () => showShortcuts() }, { label: "Replay the tour", hint: "Help", run: () => startTour() }, { label: "Switch theme", hint: "Midnight, projector or calm", run: go("#/you") });
  return c;
}
const GO = { h: "#/", q: "#/quizzes", b: "#/bank", r: "#/revise", c: "#/classes", i: "#/insights", y: "#/you" }; let gAt = 0;
addEventListener("keydown", (e) => {
  if (document.querySelector(".modal")) return; const t = document.activeElement?.tagName; const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t) || document.activeElement?.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(commands()); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "?") { e.preventDefault(); showShortcuts(); return; }
  if (document.body.classList.contains("playing")) return;
  if (e.key === "g") { gAt = Date.now(); return; }
  if (Date.now() - gAt < 1200 && GO[e.key]) { gAt = 0; e.preventDefault(); ctx.go(GO[e.key]); }
});

applyTheme(); applyAccess(); $("brandlogo").append(logo()); tools();
addEventListener("hashchange", () => render(true)); render(true);
if (!tourSeen()) { setTimeout(() => { if (!document.querySelector(".modal") && !/^#\/(play|team|pass|board|ladder|race|goal|test)/.test(location.hash)) { startTour(); } else markTour(); }, 600); }
if ("serviceWorker" in navigator && (location.protocol === "https:" || ["127.0.0.1", "localhost"].includes(location.hostname))) navigator.serviceWorker.register("sw.js").catch(() => {});
