// The "Explore an example" content. Everything here is invented: four small quizzes, a class of twelve pupils known only by
// initials, and made-up results, so a visitor can see Rally lived in. Questions are original and written for this app.
import { newData, cleanAccess } from "./core.js";
import { cleanQuiz, choiceLabels } from "./quiz.js";
import { rng, addDays } from "./util.js";
import { keyOf } from "./leitner.js";

const mc = (prompt, options, correct, explain = "", extra = {}) => ({ type: "mc", prompt, options, correct, explain, ...extra });
const tf = (prompt, answer, explain = "") => ({ type: "tf", prompt, answer, explain });
const sa = (prompt, answers, explain = "", extra = {}) => ({ type: "short", prompt, answers, explain, ...extra });
const num = (prompt, answer, tolerance = 0, explain = "", extra = {}) => ({ type: "short", prompt, answers: [String(answer)], numeric: true, tolerance, explain, ...extra });
const order = (prompt, items, explain = "") => ({ type: "order", prompt, items, explain });
const match = (prompt, pairs, explain = "") => ({ type: "match", prompt, pairs: pairs.map(([a, b]) => ({ a, b })), explain });
const gap = (text, explain = "") => ({ type: "cloze", text, explain });

const multi = (prompt, options, correctSet, explain = "") => ({ type: "multi", prompt, options, correctSet, explain });
const sortq = (prompt, groups, explain = "") => ({ type: "sort", prompt, groups: groups.map(([name, items]) => ({ name, items })), explain });
const timeline = (prompt, events, explain = "") => ({ type: "timeline", prompt, events: events.map(([label, year]) => ({ label, year })), explain });
const unit = (prompt, answers, u, extra = {}) => ({ type: "unit", prompt, answers, unit: u, ...extra });
// a small invented diagram for the label-the-diagram question: drawn here so the example needs no picture files
const FLOWER = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='#eaf6e0'/><rect x='194' y='130' width='12' height='150' fill='#3a8a3a'/><ellipse cx='150' cy='200' rx='40' ry='16' fill='#4cae4c'/><ellipse cx='252' cy='215' rx='40' ry='16' fill='#4cae4c'/>" + [[200, 62], [233, 81], [233, 119], [200, 138], [167, 119], [167, 81]].map(([x, y]) => "<circle cx='" + x + "' cy='" + y + "' r='20' fill='#ff8da4'/>").join("") + "<circle cx='200' cy='100' r='22' fill='#ffd23f'/></svg>");
const CAPITALS = [["France", "Paris"], ["Spain", "Madrid"], ["Italy", "Rome"], ["Germany", "Berlin"], ["Portugal", "Lisbon"], ["Greece", "Athens"], ["Ireland", "Dublin"], ["Austria", "Vienna"], ["Poland", "Warsaw"], ["Norway", "Oslo"], ["Sweden", "Stockholm"], ["Finland", "Helsinki"], ["Denmark", "Copenhagen"], ["Belgium", "Brussels"], ["Hungary", "Budapest"], ["Netherlands", "Amsterdam"], ["Switzerland", "Bern"], ["Czechia", "Prague"], ["Japan", "Tokyo"], ["Egypt", "Cairo"]];

export const EXAMPLE_QUIZZES = [
  { id: "ex-plants", title: "Plants and photosynthesis", subject: "Science", topic: "Plants", description: "A quick check on how plants make food.", questions: [
    mc("Which gas do plants take in for photosynthesis?", ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"], 1, "Plants take in carbon dioxide through tiny holes in their leaves.", { time: 20 }),
    tf("Photosynthesis happens mainly in the roots of a plant.", false, "It happens mainly in the leaves, where most of the chlorophyll is."),
    sa("What is the name of the green pigment that absorbs light in leaves?", ["chlorophyll"], "Chlorophyll gives leaves their colour and captures light energy.", { time: 30 }),
    gap("Plants use light energy to turn carbon dioxide and {{water}} into {{glucose|sugar}} and oxygen."),
    order("Put the stages of germination in order.", ["The seed soaks up water", "The root grows downwards", "The shoot grows upwards", "The first leaves open"]),
    match("Match each plant part to its job.", [["Roots", "Take in water and minerals"], ["Stem", "Holds the plant up"], ["Leaf", "Makes food using light"], ["Flower", "Makes seeds"]]),
    num("Roughly what percentage of the air is oxygen?", 21, 1, "About a fifth of the air, so 21%."),
    mc("Which tiny openings let gases in and out of a leaf?", ["Veins", "Stomata", "Petals", "Roots"], 1, "Stomata open and close to control the gases.", { time: 20 }),
  ] },
  { id: "ex-matter", title: "States of matter", subject: "Science", topic: "Matter", description: "Solids, liquids and gases.", questions: [
    mc("In which state of matter are the particles furthest apart?", ["Solid", "Liquid", "Gas"], 2, "Gas particles are spread out and move freely."),
    tf("A liquid has a fixed shape.", false, "A liquid has a fixed volume but takes the shape of its container."),
    num("At what temperature, in degrees Celsius, does pure water freeze?", 0),
    gap("When a gas cools and turns into a liquid, this is called {{condensation}}."),
    order("Order these from the most to the least energetic particles.", ["Gas", "Liquid", "Solid"]),
    sa("What is the word for a solid turning straight into a gas?", ["sublimation"], "Dry ice does this: it never becomes a liquid.", { time: 30 }),
  ] },
  { id: "ex-romans", title: "The Romans in Britain", subject: "History", topic: "Romans", description: "Invasion, roads and walls.", questions: [
    mc("In which year did the Roman invasion of Britain under Emperor Claudius begin?", ["55 BC", "AD 43", "AD 122", "AD 410"], 1, "Julius Caesar raided in 55 and 54 BC, but the conquest began in AD 43.", { time: 20 }),
    sa("Which emperor ordered a great wall to be built across northern England?", ["Hadrian", "Emperor Hadrian"], "Building began in about AD 122.", { time: 30 }),
    tf("Boudicca led a revolt against the Romans.", true, "She was queen of the Iceni, and the revolt was around AD 60 or 61."),
    match("Match each Roman word to its meaning.", [["Legion", "A large group of soldiers"], ["Forum", "A public meeting place"], ["Aqueduct", "A bridge that carries water"], ["Villa", "A large country house"]]),
    order("Put these events in order, earliest first.", ["Julius Caesar raids Britain (55 BC)", "Claudius invades (AD 43)", "Boudicca's revolt (about AD 60)", "Hadrian's Wall begun (AD 122)", "Romans leave Britain (AD 410)"]),
    gap("The Romans built long, straight {{roads}} so that soldiers could march quickly across the country."),
    mc("What did the Romans call Britain?", ["Albion", "Hibernia", "Britannia", "Caledonia"], 2, "Hibernia was Ireland and Caledonia was the north of Scotland."),
    sa("Which English city has famous Roman baths and was once called Aquae Sulis?", ["Bath"], "The hot springs there were sacred to the goddess Sulis Minerva.", { time: 30 }),
  ] },
  { id: "ex-number", title: "Fractions, decimals and percentages", subject: "Maths", topic: "Number", description: "Moving between the three.", questions: [
    mc("What is 25% of 80?", ["16", "20", "25", "40"], 1, "25% is a quarter. 80 divided by 4 is 20.", { time: 30 }),
    num("Write 3/4 as a decimal.", 0.75, 0, "3 divided by 4 is 0.75."),
    tf("One third is larger than one half.", false, "Thirds are smaller pieces than halves."),
    match("Match each fraction to its partner.", [["1/2", "0.5"], ["1/4", "25%"], ["3/10", "0.3"], ["1/5", "20%"]]),
    gap("To find 10% of a number, divide it by {{10}}."),
    order("Put these in order, smallest first.", ["0.4", "1/2", "60%", "0.75"], "As decimals: 0.4, 0.5, 0.6, 0.75."),
    num("What is 15% of 200?", 30, 0, "10% is 20 and 5% is 10, so 30.", { time: 45 }),
    mc("Which fraction is the same as 0.2?", ["1/2", "2/5", "1/5", "1/20"], 2, "0.2 is two tenths, which simplifies to one fifth."),
  ] },
  { id: "ex-spanish", title: "Spanish: food and drink", subject: "Languages", topic: "Spanish vocabulary", description: "Vocabulary practice. Accents are marked kindly.", questions: [
    mc("What does \"el queso\" mean?", ["Ham", "Cheese", "Bread", "Milk"], 1, "", { time: 15 }),
    sa("How do you say \"water\" in Spanish?", ["agua", "el agua"], "Agua is feminine but takes \"el\" because it starts with a stressed a.", { time: 20 }),
    sa("How do you say \"the tea\" in Spanish?", ["el té"], "Remember the accent on té.", { time: 20 }),
    match("Match the Spanish to the English.", [["el pan", "bread"], ["la leche", "milk"], ["la manzana", "apple"], ["el pollo", "chicken"]]),
    gap("Quiero un vaso de {{agua}}, por favor."),
    tf("\"La naranja\" means orange.", true),
    sa("How do you say \"fish\" (to eat) in Spanish?", ["pescado", "el pescado"], "Live fish are \"pez\", but on the plate it is pescado.", { time: 25 }),
    mc("Which word means \"I drink\"?", ["como", "bebo", "tengo", "quiero"], 1, "Como is \"I eat\".", { time: 15 }),
  ] },
  { id: "ex-showcase", title: "Showcase: every kind of question", subject: "Science", topic: "Showcase", description: "One of each newer kind of question, with tags, for trying the games and the checker.", folder: "ex-f1", age: 11, questions: [
    multi("Which of these are sources of light?", ["The Sun", "A candle", "The Moon", "A mirror", "A torch"], [0, 1, 4], "The Moon and a mirror only reflect light.", ),
    sortq("Sort these into conductors and insulators.", [["Conductors", ["Copper wire", "Iron nail", "Aluminium foil"]], ["Insulators", ["Rubber band", "Wooden spoon", "Plastic ruler"]]], "Metals conduct electricity well."),
    timeline("Put these inventions in order on a timeline.", [["The printing press", 1440], ["The steam engine", 1712], ["The telephone", 1876], ["The World Wide Web", 1989]]),
    unit("A pencil is 15 cm long. How long is it in millimetres?", ["150"], "mm", { convert: true, explain: "There are 10 mm in each centimetre." }),
    { type: "hotspot", prompt: "Label the parts of the flower.", img: "ex-flower", alt: "A flower with pink petals around a yellow centre, a green stem and two leaves.", radius: 90, pins: [{ label: "Petal", x: 500, y: 207 }, { label: "Stem", x: 500, y: 800 }, { label: "Leaf", x: 375, y: 667 }], explain: "" },
    mc("Which of these is a good conductor of heat?", ["Wood", "Copper", "Wool", "Plastic"], 1, "Metals feel cold because they carry heat away from your hand."),
    multi("Which of these are forms of energy?", ["Light", "Sound", "Colour", "Heat", "Weight"], [0, 1, 3], "Colour and weight are properties, not forms of energy."),
    unit("A bag of flour has a mass of 1.5 kg. Give this in grams.", ["1500"], "g", { convert: true }),
  ] },
  { id: "ex-capitals", title: "Capital cities", subject: "Geography", topic: "Capital cities", description: "Twenty short answers: enough for bingo with printed cards.", folder: "ex-f2", questions: CAPITALS.map(([c, a], i) => sa("What is the capital of " + c + "?", [a], "", { time: 20, topic: i < 10 ? "Western Europe" : i < 18 ? "Northern and Central Europe" : "Beyond Europe", diff: i % 3 === 0 ? 1 : i % 3 === 1 ? 2 : 3, skill: "Recall" })) },
];
const WRONG = { "ex-plants": { 2: ["chlorophil", "carotene", "chloroplast", "melanin"], 6: ["50", "78", "16"] }, "ex-matter": { 2: ["100", "32", "10"], 5: ["evaporation", "melting"] }, "ex-romans": { 1: ["Caesar", "Claudius", "Nero"], 7: ["York", "London"] }, "ex-number": { 1: [".34", "0.34", "3.4"], 6: ["3", "15", "300"] }, "ex-spanish": { 1: ["aqua", "la agua"], 2: ["el te", "la té"], 6: ["pez", "peixe"] } };

export function buildExample(today) {
  const d = newData(); const r = rng(2026);
  d.folders = [{ id: "ex-f1", name: "Science" }, { id: "ex-f2", name: "Humanities" }];
  d.quizzes = EXAMPLE_QUIZZES.map((q) => cleanQuiz({ ...q, questions: q.questions.map((x, i) => ({ ...x, id: `${q.id}-${i + 1}` })), created: addDays(today, -20), updated: addDays(today, -20), example: true }));
  d.classes = [{ id: "ex-class", name: "Class 8B (example)", pupils: ["AM", "BK", "CL", "DR", "EH", "FJ", "GN", "HP", "IS", "JT", "KW", "LY"].map((name, i) => ({ id: "ex-p" + (i + 1), name, access: cleanAccess({}) })) }];
  // tags: topics and difficulty so the board, the bank and the item analysis have something to work with
  const tagPlan = { "ex-plants": [["Photosynthesis", 1], ["Photosynthesis", 1], ["Plant structure", 2], ["Photosynthesis", 2], ["Growth", 2], ["Plant structure", 2], ["Air", 3], ["Plant structure", 3]], "ex-matter": [["States", 1], ["States", 1], ["Temperature", 2], ["Changes of state", 2], ["States", 2], ["Changes of state", 3]], "ex-showcase": [["Light", 2], ["Electricity", 2], ["Inventions", 3], ["Measures", 1], ["Plants", 2], ["Electricity", 1], ["Energy", 2], ["Measures", 2]] };
  for (const quiz of d.quizzes) { const tp = tagPlan[quiz.id]; if (tp) quiz.questions.forEach((q, i) => { if (tp[i]) { q.topic = tp[i][0]; q.diff = tp[i][1]; if (!q.skill) q.skill = q.type === "short" ? "Recall" : "Apply"; } }); }
  d.quizzes.find((q) => q.id === "ex-plants").age = 11;
  // invented results: stronger and weaker pupils, easier and harder questions, so the insights have something to say
  const ability = [0.95, 0.9, 0.82, 0.75, 0.7, 0.66, 0.6, 0.55, 0.5, 0.42, 0.34, 0.28];
  const plan = [["ex-plants", -9], ["ex-romans", -6], ["ex-number", -3], ["ex-plants", -2]];
  plan.forEach(([qid, off], pi) => { const quiz = d.quizzes.find((q) => q.id === qid); const ease = quiz.questions.map((_, i) => [1, 0.95, 0.7, 0.8, 0.75, 0.6, 0.45, 0.85][i % 8] ?? 0.7);
    d.classes[0].pupils.forEach((p, k) => {
      if (r() < 0.06) return; let score = 0, max = 0; let outcomes = ""; const wrong = {};
      quiz.questions.forEach((q, i) => { max += q.points; const ok = r() < Math.min(0.97, ability[k] * ease[i] * 1.2 + 0.05); if (ok) { score += q.points; outcomes += "1"; } else { outcomes += "0"; const pool = WRONG[qid]?.[i]; if (pool) wrong[i] = pool[Math.floor(r() * pool.length)]; else if (q.type === "mc" || q.type === "tf") { const lab = choiceLabels(q); const opts = lab.filter((_, j) => j !== (q.type === "tf" ? (q.answer ? 0 : 1) : q.correct)); wrong[i] = opts[Math.floor(r() * opts.length)]; } else if (q.type === "short") wrong[i] = "(not sure)"; } });
      d.results.push({ id: `ex-r${pi}-${k}`, quizId: qid, classId: "ex-class", pupilId: p.id, who: p.name, date: addDays(today, off), mode: pi === 1 ? "homework" : "cards", score, max, outcomes, wrong, code: "" });
    }); });
  // a learner's own revision history: some cards in each box, some due today
  const own = d.quizzes[0]; own.questions.forEach((q, i) => { const box = [4, 3, 2, 5, 1, 2, 3, 1][i]; d.cards[keyOf(own.id, q.id)] = { box, due: addDays(today, i % 3 === 0 ? -1 : i % 3 === 1 ? 0 : 3), last: addDays(today, -4), seen: 3 + i, right: 2 + (i % 3) }; });
  d.quizzes[2].questions.slice(0, 4).forEach((q, i) => { d.cards[keyOf(d.quizzes[2].id, q.id)] = { box: [4, 4, 3, 1][i], due: addDays(today, i === 3 ? 0 : 5), last: addDays(today, -2), seen: 4, right: 3 }; });
  // learn mode: a few questions part-way up the steps
  const lq = d.quizzes[1]; lq.questions.forEach((q, i) => { d.learn[keyOf(lq.id, q.id)] = { stage: [2, 1, 1, 0, 2, 0][i], streak: i % 2, due: addDays(today, i % 2 ? 0 : 3), seen: 2 + i }; });
  // a few whole-class game results, so the gradebook shows every kind of play
  const sc = d.quizzes[0]; d.results.push({ id: "ex-g1", quizId: sc.id, classId: "", pupilId: "", who: "Class (board)", date: addDays(today, -4), mode: "board", score: 1800, max: 3000, outcomes: "10110010".slice(0, sc.questions.length).padEnd(sc.questions.length, "-"), wrong: {}, code: "" }, { id: "ex-g2", quizId: sc.id, classId: "", pupilId: "", who: "Class (ladder)", date: addDays(today, -1), mode: "ladder", score: 6, max: 8, outcomes: "11111010".slice(0, sc.questions.length).padEnd(sc.questions.length, "-"), wrong: {}, code: "" });
  d.days = [-1, -3, -4, -5, -7, -8, -9, -11].map((n) => addDays(today, n)).sort();
  d.history = [[-24, 0], [-21, 1], [-16, 2], [-12, 3], [-8, 4], [-5, 5], [-3, 6], [-1, 7]].map(([n, m]) => ({ date: addDays(today, n), m, t: 32 }));
  d.settings.initials = "";
  d.meta.example = true; return { data: d, images: { "ex-flower": FLOWER } };
}
