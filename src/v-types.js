// The five newer question types as screens: editor forms, the pupil's answering view, what the host shows on a shared screen, and the paper
// version. Also the picture-with-pins component (tap or click to place, or use the arrow keys), shared by the editor and play.
import { h, put, icon, field, imgEl, photoField, plural } from "./ui.js";
import { LIMITS, LETTERS } from "./quiz.js";
import { XLIMITS, PIN_RADIUS, sortItems, timelineOrder, yearLabel, pinHit } from "./qx.js";
import { shuffle } from "./util.js";
import { play } from "./sound.js";

const SVG = "http://www.w3.org/2000/svg";
const pct = (v) => `${v / 10}%`;

// ================= picture with pins =================
/** A picture you can mark. opts: { img, alt, pins: [{x,y,label?}], marks: [{x,y,n,ok?}], radius, onPlace(x,y), label }.
 *  Click or tap to place; or focus the picture and use the arrow keys (Shift for big steps) and Enter or Space. Positions are 0 to 1000. */
export function pinStage(o) {
  const stage = h("div", { class: "pinstage" + (o.onPlace ? " live" : ""), tabindex: o.onPlace ? "0" : false, role: o.onPlace ? "group" : "img", "aria-label": o.label ?? (o.onPlace ? "Picture. Use the arrow keys to move the cross, then Enter to place." : o.alt || "A picture with numbered pins"), "aria-describedby": o.onPlace ? "pin-help" : false });
  const img = String(o.img).startsWith("data:") ? h("img", { class: "qimg", src: o.img, alt: "" }) : imgEl(o.img, o.alt || ""); img.classList.add("pinimg"); if (!o.alt) img.setAttribute("alt", ""); const layer = h("div", { class: "pinlayer", "aria-hidden": "true" }); stage.append(img, layer);
  const cursor = { x: 500, y: 500 }; const cross = h("span", { class: "cross", style: `left:${pct(500)};top:${pct(500)}` }); const status = h("p", { class: "sr", role: "status", "aria-live": "polite" });
  const dot = (p, cls, text) => h("span", { class: "pin " + cls, style: `left:${pct(p.x)};top:${pct(p.y)}` }, text != null ? h("span", { class: "pin-n" }, String(text)) : null);
  const ring = (p, r, cls) => h("span", { class: "pinring " + cls, style: `left:${pct(p.x)};top:${pct(p.y)};width:${r / 5}%;aspect-ratio:1` });
  const paint = () => { layer.replaceChildren(...(o.rings ?? []).map((p) => ring(p, o.radius, p.ok ? "ok" : "no")), ...(o.pins ?? []).map((p, i) => dot(p, "teacher", i + 1)), ...(o.marks ?? []).map((m) => dot(m, "mark" + (m.ok === true ? " ok" : m.ok === false ? " no" : ""), m.n)), ...(o.onPlace ? [cross] : [])); };
  const place = (x, y) => { o.onPlace(Math.round(Math.max(0, Math.min(1000, x))), Math.round(Math.max(0, Math.min(1000, y)))); };
  if (o.onPlace) {
    stage.addEventListener("pointerdown", (e) => { if (e.button > 0) return; const r = stage.getBoundingClientRect(); if (!r.width) return; e.preventDefault(); stage.focus({ preventScroll: true }); place(((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 1000); });
    stage.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 100 : 20; const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d) { e.preventDefault(); cursor.x = Math.max(0, Math.min(1000, cursor.x + d[0])); cursor.y = Math.max(0, Math.min(1000, cursor.y + d[1])); cross.style.left = pct(cursor.x); cross.style.top = pct(cursor.y); status.textContent = `Cross at ${Math.round(cursor.x / 10)} percent across, ${Math.round(cursor.y / 10)} percent down.`; }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); place(cursor.x, cursor.y); }
    });
    stage.addEventListener("focus", () => stage.classList.add("kb")); stage.addEventListener("blur", () => stage.classList.remove("kb"));
  }
  paint(); const wrap = h("div", { class: "pinwrap" }, stage, status, o.onPlace ? h("p", { class: "hint", id: "pin-help" }, "Tap or click the picture. With a keyboard: focus the picture, move the cross with the arrow keys (Shift for bigger steps), then press Enter.") : null);
  wrap.repaint = (next) => { Object.assign(o, next); paint(); }; wrap.cursor = cursor; return wrap;
}
void SVG;

// ================= editor forms =================
/** sections for the question form of a new type. `draft` is edited in place; `E` holds errors. */
export function newTypeForm(draft, E, root) {
  const list = (cls) => h("div", { class: "rows " + cls }); const err = (k) => (E[k] ? h("p", { class: "err" }, E[k]) : null);
  if (draft.type === "multi") {
    const rows = list("opts"); const paint = () => { put(rows, ...draft.options.map((o, i) => h("div", { class: "row optrow" }, h("input", { type: "checkbox", id: i === 0 ? "correct" : null, "aria-label": `Choice ${LETTERS[i]} is correct`, checked: draft.correctSet.includes(i), onchange: (e) => { draft.correctSet = e.target.checked ? [...new Set([...draft.correctSet, i])].sort((a, b) => a - b) : draft.correctSet.filter((k) => k !== i); } }),
      h("input", { type: "text", id: i === 0 ? "options" : null, "aria-label": `Choice ${LETTERS[i]}`, value: o, maxlength: LIMITS.option, placeholder: i < 3 ? "Required" : "Optional extra choice", oninput: (e) => (draft.options[i] = e.target.value) }),
      h("button", { class: "btn ghost small", type: "button", disabled: draft.options.length <= 3, "aria-label": `Remove choice ${LETTERS[i]}`, onclick: () => { draft.options.splice(i, 1); draft.correctSet = draft.correctSet.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)); paint(); } }, icon("x"))))); add.disabled = draft.options.length >= XLIMITS.multiOptions; };
    const add = h("button", { class: "btn ghost small", type: "button", onclick: () => { draft.options.push(""); paint(); rows.querySelectorAll("input[type=text]")[draft.options.length - 1].focus(); } }, icon("plus"), "Add a choice"); paint();
    return [h("fieldset", { class: "field" }, h("legend", {}, "Choices"), h("p", { class: "hint" }, "Tick every correct choice (at least one, and at least one must be wrong). Marking: each right pick earns a share, each wrong pick takes one share off, never below nothing. Only the exact set counts as fully correct."), rows, err("options"), err("correct"), add)];
  }
  if (draft.type === "sort") {
    const wrap = h("div", { class: "rows groups" }); const paint = () => { put(wrap, ...draft.groups.map((g, gi) => h("fieldset", { class: "groupedit" }, h("legend", {}, `Group ${gi + 1}`),
      h("div", { class: "row" }, h("input", { type: "text", id: gi === 0 ? "groups" : null, "aria-label": `Name of group ${gi + 1}`, value: g.name, maxlength: 40, placeholder: "Group name", oninput: (e) => (g.name = e.target.value) }), h("button", { class: "btn ghost small", type: "button", disabled: draft.groups.length <= 2, "aria-label": `Remove group ${gi + 1}`, onclick: () => { draft.groups.splice(gi, 1); paint(); } }, icon("x"))),
      ...g.items.map((it, ii) => h("div", { class: "row" }, h("input", { type: "text", "aria-label": `Group ${gi + 1}, item ${ii + 1}`, value: it, maxlength: 60, placeholder: "An item that belongs here", oninput: (e) => (g.items[ii] = e.target.value) }), h("button", { class: "btn ghost small", type: "button", disabled: g.items.length <= 1, "aria-label": `Remove item ${ii + 1} from group ${gi + 1}`, onclick: () => { g.items.splice(ii, 1); paint(); } }, icon("x")))),
      h("button", { class: "btn ghost small", type: "button", disabled: draft.groups.reduce((s, x) => s + x.items.length, 0) >= XLIMITS.sortItems, onclick: () => { g.items.push(""); paint(); wrap.querySelectorAll("fieldset")[gi].querySelectorAll("input")[g.items.length].focus(); } }, icon("plus"), "Add an item to this group"))), addG); addG.disabled = draft.groups.length >= XLIMITS.groups; };
    const addG = h("button", { class: "btn ghost small", type: "button", onclick: () => { draft.groups.push({ name: "", items: [""] }); paint(); wrap.querySelectorAll("fieldset")[draft.groups.length - 1].querySelector("input").focus(); } }, icon("plus"), "Add a group"); paint();
    return [h("fieldset", { class: "field" }, h("legend", {}, "Groups and their items"), h("p", { class: "hint" }, `Two to ${XLIMITS.groups} groups, up to ${XLIMITS.sortItems} items in all. Pupils see the items mixed up and place each in a group.`), wrap, err("groups"))];
  }
  if (draft.type === "timeline") {
    const rows = list("events"); const paint = () => { put(rows, ...draft.events.map((e, i) => h("div", { class: "row eventrow" }, h("input", { type: "text", id: i === 0 ? "events" : null, "aria-label": `Event ${i + 1}`, value: e.label, maxlength: 100, placeholder: "What happened", oninput: (x) => (e.label = x.target.value) }),
      h("input", { type: "number", class: "yearin", "aria-label": `Year of event ${i + 1} (negative for BC)`, value: e.year, min: -100000, max: 100000, step: 1, oninput: (x) => (e.year = Number(x.target.value) || 0) }),
      h("button", { class: "btn ghost small", type: "button", disabled: draft.events.length <= 3, "aria-label": `Remove event ${i + 1}`, onclick: () => { draft.events.splice(i, 1); paint(); } }, icon("x"))))); add.disabled = draft.events.length >= XLIMITS.events; };
    const add = h("button", { class: "btn ghost small", type: "button", onclick: () => { draft.events.push({ label: "", year: 0 }); paint(); rows.querySelectorAll("input[type=text]")[draft.events.length - 1].focus(); } }, icon("plus"), "Add an event"); paint();
    return [h("fieldset", { class: "field" }, h("legend", {}, "Events and their years"), h("p", { class: "hint" }, "Any order. Use a negative year for BC (-55 is 55 BC). Pupils put the events in time order; events with the same year can go either way."), rows, err("events"), add)];
  }
  if (draft.type === "unit") {
    const ans = field({ id: "answers", label: "The correct number", value: draft.answers[0] ?? "", hint: "Just the number. Fractions like 3/4 and amounts like 1,200 work.", max: 24, oninput: (e) => (draft.answers = [e.target.value]) }, E);
    const unit = field({ id: "unit", label: "The unit", value: draft.unit, max: XLIMITS.unit, hint: "For example cm, kg, litres, m². Capital letters, plurals and dots are ignored.", oninput: (e) => (draft.unit = e.target.value) }, E);
    const tol = field({ id: "tol", label: "Accept answers within this much", type: "number", step: "any", min: "0", value: draft.tolerance || 0, hint: "In the unit above. 0 means exact.", oninput: (e) => (draft.tolerance = Number(e.target.value) || 0) });
    return [h("div", { class: "grid2" }, ans, unit), tol, h("label", { class: "check" }, h("input", { type: "checkbox", checked: draft.convert, onchange: (e) => (draft.convert = e.target.checked) }), "Accept equivalent units (for example 1.2 m for 120 cm). It works for length, mass, volume, time and area."),
      h("p", { class: "hint" }, "Marking: the right number with the right unit is full marks; the right number with the unit missing or wrong earns half the points.")];
  }
  if (draft.type === "hotspot") {
    const holder = h("div", { class: "pinedit" }); const rows = list("pins"); let stage = null;
    const redraw = () => { stage = draft.img ? pinStage({ img: draft.img, alt: draft.alt, pins: draft.pins, radius: draft.radius, rings: [], onPlace: (x, y) => { if (draft.pins.length >= XLIMITS.pins) { status.textContent = `A question holds up to ${XLIMITS.pins} pins.`; return; } draft.pins.push({ label: "", x, y }); rowsPaint(); stage.repaint({ pins: draft.pins }); status.textContent = `Pin ${draft.pins.length} placed. Now name it.`; rows.querySelectorAll("input[type=text]")[draft.pins.length - 1]?.focus(); }, label: "Picture. Click to place a pin, or use the arrow keys and Enter." }) : null; put(holder, stage ?? h("p", { class: "notice soft" }, "Choose a picture first, then click on it to place pins.")); };
    const status = h("p", { class: "hint", role: "status", "aria-live": "polite" });
    const rowsPaint = () => put(rows, ...draft.pins.map((p, i) => h("div", { class: "row pinrow" }, h("span", { class: "rownum", "aria-hidden": "true" }, `${i + 1}.`), h("input", { type: "text", id: i === 0 ? "pins" : null, "aria-label": `Label for pin ${i + 1}`, value: p.label, maxlength: 60, placeholder: "What this pin points to", oninput: (e) => (p.label = e.target.value) }),
      h("input", { type: "number", class: "yearin", "aria-label": `Pin ${i + 1}, percent across`, min: 0, max: 100, value: Math.round(p.x / 10), oninput: (e) => { p.x = Math.max(0, Math.min(1000, Number(e.target.value) * 10 || 0)); stage?.repaint({ pins: draft.pins }); } }),
      h("input", { type: "number", class: "yearin", "aria-label": `Pin ${i + 1}, percent down`, min: 0, max: 100, value: Math.round(p.y / 10), oninput: (e) => { p.y = Math.max(0, Math.min(1000, Number(e.target.value) * 10 || 0)); stage?.repaint({ pins: draft.pins }); } }),
      h("button", { class: "btn ghost small", type: "button", "aria-label": `Remove pin ${i + 1}`, onclick: () => { draft.pins.splice(i, 1); rowsPaint(); stage?.repaint({ pins: draft.pins }); } }, icon("x")))));
    const photo = photoField(draft, { id: "img", label: "The picture", hint: "Needed for this kind of question. Kept on this device only: it cannot travel in a share link, so this question is left out of links (it stays in quiz files and backups).", onChange: () => { redraw(); rowsPaint(); } });
    redraw(); rowsPaint();
    const radius = field({ id: "radius", label: "How close a tap must be", type: "select", options: Object.entries(PIN_RADIUS).map(([v, l]) => [v, l]), value: String(Object.keys(PIN_RADIUS).includes(String(draft.radius)) ? draft.radius : 70), onchange: (e) => { draft.radius = Number(e.target.value); } });
    const alt = field({ id: "alt", label: "Describe the picture (for screen readers)", value: draft.alt ?? "", max: 300, hint: "A sentence about what the picture shows. A pupil who cannot see it should be given a different question.", oninput: (e) => (draft.alt = e.target.value) });
    return [photo, err("img"), h("fieldset", { class: "field" }, h("legend", {}, "Pins"), h("p", { class: "hint" }, "Click the picture to drop a pin, or focus it and use the arrow keys and Enter. You can also type the position for each pin."), holder, status, rows, err("pins")), h("div", { class: "grid2" }, radius, alt)].filter(Boolean);
  }
  return [];
}

// ================= the pupil's view =================
/** answering a newer type. api: { finish(resp), isDone() }. Returns { area, current: { partial }, revealIn(res, resp) }. */
export function newTypePlay(q, api) {
  if (q.type === "multi") return playMulti(q, api); if (q.type === "sort") return playSort(q, api); if (q.type === "timeline") return playTimeline(q, api); if (q.type === "unit") return playUnit(q, api); if (q.type === "hotspot") return playHotspot(q, api);
  return { area: h("p", {}, "This kind of question cannot be shown."), current: { partial: () => null }, revealIn: () => {} };
}
function playMulti(q, api) {
  const order = shuffle(q.options.map((_, i) => i)); const chosen = new Set(); const btns = [];
  const status = h("p", { class: "hint", "aria-live": "polite" }, `Choose every answer that applies. There ${q.correctSet.length === 1 ? "is" : "are"} ${q.correctSet.length} right.`);
  const check = h("button", { class: "btn big", type: "button", disabled: true, onclick: () => api.finish([...chosen].sort((a, b) => a - b)) }, "Check", icon("check"));
  const paint = () => { btns.forEach((b) => { const on = chosen.has(Number(b.dataset.orig)); b.setAttribute("aria-pressed", String(on)); b.classList.toggle("picked", on); b.querySelector(".num").textContent = on ? "✓" : ""; }); check.disabled = !chosen.size; status.textContent = chosen.size ? `${plural(chosen.size, "choice")} selected.` : `Choose every answer that applies. There ${q.correctSet.length === 1 ? "is" : "are"} ${q.correctSet.length} right.`; };
  const area = h("div", { class: "pick" }, h("div", { class: "tiles list", role: "group", "aria-label": "Choices: select all that apply" }, ...order.map((orig, di) => { const b = h("button", { class: "tile slim", type: "button", "aria-pressed": "false", "data-orig": orig, onclick: () => { if (api.isDone()) return; play("tap"); chosen.has(orig) ? chosen.delete(orig) : chosen.add(orig); paint(); } }, h("span", { class: "num", "aria-hidden": "true" }), h("span", { class: "tl", "aria-hidden": "true" }, LETTERS[di]), h("span", { class: "tt" }, q.options[orig])); btns.push(b); return b; })), status, h("div", { class: "qactions inline" }, h("button", { class: "btn ghost", type: "button", onclick: () => { chosen.clear(); paint(); } }, "Clear"), check));
  const revealIn = () => { btns.forEach((b) => { b.disabled = true; const o = Number(b.dataset.orig); const right = q.correctSet.includes(o), got = chosen.has(o); b.classList.add(right ? (got ? "right" : "missed") : got ? "wrong" : "dim"); if (right || got) b.append(h("span", { class: "badge" }, icon(right ? "check" : "x"), h("span", { class: "sr" }, right ? (got ? " Right, and you chose it" : " Right, but you missed it") : " Wrong choice"))); }); check.disabled = true; };
  paint(); return { area, current: { partial: () => (chosen.size ? [...chosen] : null) }, revealIn };
}
function playSort(q, api) {
  const items = sortItems(q).map((it, k) => ({ ...it, k })); const order = shuffle(items.map((x) => x.k)); const place = new Array(items.length).fill(-1); let sel = -1;
  const status = h("p", { class: "hint", "aria-live": "polite" }, "Tap an item, then tap the group it belongs to. Tap a placed item to take it back.");
  const check = h("button", { class: "btn big", type: "button", disabled: true, onclick: () => api.finish(place.slice()) }, "Check", icon("check")); const pool = h("div", { class: "tiles list sortpool", role: "group", "aria-label": "Items to sort" }); const gbox = h("div", { class: "sortgroups" });
  const paint = () => {
    put(pool, ...order.filter((k) => place[k] < 0).map((k) => h("button", { class: "tile slim" + (sel === k ? " sel" : ""), type: "button", "aria-pressed": String(sel === k), onclick: () => { if (api.isDone()) return; play("tap"); sel = sel === k ? -1 : k; paint(); } }, h("span", { class: "tt" }, items[k].text))));
    put(gbox, ...q.groups.map((g, gi) => h("section", { class: "sortgroup", "aria-label": `Group: ${g.name}` }, h("button", { class: "groupbtn", type: "button", disabled: sel < 0, "aria-label": sel >= 0 ? `Put "${items[sel].text}" in ${g.name}` : `${g.name} (choose an item first)`, onclick: () => { if (sel < 0 || api.isDone()) return; play("tap"); place[sel] = gi; sel = -1; paint(); } }, shapeless(g.name)),
      h("ul", { class: "plain placed" }, ...items.filter((x) => place[x.k] === gi).map((x) => h("li", {}, h("button", { class: "chipbtn", type: "button", "aria-label": `Take "${x.text}" out of ${g.name}`, onclick: () => { if (api.isDone()) return; place[x.k] = -1; paint(); } }, x.text, " ", icon("x"))))))));
    const left = place.filter((x) => x < 0).length; check.disabled = left > 0; status.textContent = sel >= 0 ? `Now choose the group for "${items[sel].text}".` : left ? `${left} to place. Tap an item, then its group.` : "All placed. Check when you are happy.";
  };
  const area = h("div", { class: "pick" }, pool, gbox, status, h("div", { class: "qactions inline" }, h("button", { class: "btn ghost", type: "button", onclick: () => { place.fill(-1); sel = -1; paint(); } }, "Start again"), check));
  const revealIn = () => { check.disabled = true; sel = -1; put(pool); put(gbox, ...q.groups.map((g, gi) => h("section", { class: "sortgroup" }, h("p", { class: "groupbtn static" }, g.name), h("ul", { class: "plain placed" }, ...items.filter((x) => place[x.k] === gi).map((x) => h("li", { class: x.group === gi ? "right" : "wrong" }, h("span", { class: "chipbtn static" }, x.text, " ", icon(x.group === gi ? "check" : "x"), h("span", { class: "sr" }, x.group === gi ? " correct" : ` wrong, it belongs in ${q.groups[x.group].name}`)))), ...items.filter((x) => x.group === gi && place[x.k] !== gi).map((x) => h("li", { class: "missed" }, h("span", { class: "chipbtn static" }, x.text, " (belongs here)"))))))); };
  paint(); return { area, current: { partial: () => (place.some((x) => x >= 0) ? place.slice() : null) }, revealIn };
}
const shapeless = (t) => h("span", { class: "gname" }, t);
function playTimeline(q, api) {
  const order = shuffle(q.events.map((_, i) => i)); const picked = []; const btns = [];
  const status = h("p", { class: "hint", "aria-live": "polite" }, "Tap the events in time order, earliest first. Tap a placed event to take it back.");
  const check = h("button", { class: "btn big", type: "button", disabled: true, onclick: () => api.finish(picked.slice()) }, "Check", icon("check")); const track = h("ol", { class: "timeline", "aria-label": "Your timeline, earliest first" });
  const paint = () => { btns.forEach((b) => { const orig = Number(b.dataset.orig); const pos = picked.indexOf(orig); b.setAttribute("aria-pressed", String(pos >= 0)); b.classList.toggle("picked", pos >= 0); b.querySelector(".num").textContent = pos >= 0 ? String(pos + 1) : ""; });
    put(track, ...q.events.map((_, pos) => h("li", { class: "tl-slot" + (picked[pos] != null ? " filled" : "") }, h("span", { class: "tl-dot", "aria-hidden": "true" }), h("span", { class: "tl-text" }, picked[pos] != null ? q.events[picked[pos]].label : `Slot ${pos + 1}`))));
    check.disabled = picked.length !== q.events.length; status.textContent = picked.length === q.events.length ? "All placed. Check when you are happy." : `${picked.length} of ${q.events.length} placed, earliest first.`; };
  const area = h("div", { class: "pick" }, h("div", { class: "tiles list", role: "group", "aria-label": "Events to put in time order" }, ...order.map((orig) => { const b = h("button", { class: "tile slim", type: "button", "aria-pressed": "false", "data-orig": orig, onclick: () => { if (api.isDone()) return; play("tap"); const k = picked.indexOf(orig); if (k >= 0) picked.splice(k, 1); else picked.push(orig); paint(); } }, h("span", { class: "num", "aria-hidden": "true" }), h("span", { class: "tt" }, q.events[orig].label)); btns.push(b); return b; })), track, status, h("div", { class: "qactions inline" }, h("button", { class: "btn ghost", type: "button", onclick: () => { picked.length = 0; paint(); } }, "Start again"), check));
  const revealIn = () => { btns.forEach((b) => (b.disabled = true)); check.disabled = true; const sorted = timelineOrder(q); put(track, ...q.events.map((_, pos) => { const ev = picked[pos]; const ok = ev != null && q.events[ev].year === sorted[pos].year; return h("li", { class: "tl-slot filled " + (ok ? "right" : "wrong") }, h("span", { class: "tl-dot", "aria-hidden": "true" }), h("span", { class: "tl-text" }, ev != null ? q.events[ev].label : "(empty)", " ", h("strong", {}, ev != null ? yearLabel(q.events[ev].year) : ""), ok ? h("span", { class: "sr" }, " in the right place") : h("span", { class: "sr" }, ` in the wrong place; the right one is ${sorted[pos].label}, ${yearLabel(sorted[pos].year)}`))); })); };
  paint(); return { area, current: { partial: () => (picked.length ? Array.from({ length: q.events.length }, (_, i) => picked[i] ?? -1) : null) }, revealIn };
}
function playUnit(q, api) {
  const input = h("input", { id: "ans", type: "text", class: "bigin", autocomplete: "off", autocapitalize: "off", spellcheck: "false", inputmode: "text", "aria-label": "Your answer, with its unit", "aria-describedby": "unit-hint", placeholder: "A number and its unit" });
  const form = h("form", { class: "ansform", onsubmit: (e) => { e.preventDefault(); if (!input.value.trim()) { input.focus(); return; } api.finish(input.value); } }, input, h("button", { class: "btn big", type: "submit" }, "Check", icon("check")));
  return { area: h("div", {}, form, h("p", { class: "hint", id: "unit-hint" }, "Write the number and its unit, like 12 cm.")), current: { partial: () => (input.value.trim() ? input.value : null) }, revealIn: () => { input.disabled = true; form.querySelector("button").disabled = true; } };
}
function playHotspot(q, api) {
  const taps = new Array(q.pins.length).fill(null); let at = 0;
  const ask = h("p", { class: "pinask", "aria-live": "polite" }); const check = h("button", { class: "btn big", type: "button", disabled: true, onclick: () => api.finish(taps.slice()) }, "Check", icon("check"));
  const marks = () => taps.map((t, i) => (t ? { x: t.x, y: t.y, n: i + 1 } : null)).filter(Boolean);
  const stage = pinStage({ img: q.img, alt: q.alt, marks: [], onPlace: (x, y) => { if (api.isDone()) return; play("tap"); taps[at] = { x, y }; const next = taps.findIndex((t) => !t); at = next >= 0 ? next : Math.min(at, taps.length - 1); paint(); } });
  const paint = () => { stage.repaint({ marks: marks() }); const done = taps.every(Boolean); check.disabled = !done; ask.textContent = done ? "All placed. Check when you are happy, or tap the picture to move the current pin." : `Tap where you find: ${q.pins[at].label} (${taps.filter(Boolean).length} of ${q.pins.length} placed)`; };
  const chips = h("div", { class: "pinchips", role: "group", "aria-label": "Which pin to place" });
  const paintChips = () => put(chips, ...q.pins.map((p, i) => h("button", { class: "chipbtn" + (at === i ? " on" : "") + (taps[i] ? " done" : ""), type: "button", "aria-pressed": String(at === i), onclick: () => { if (api.isDone()) return; at = i; paint(); paintChips(); } }, `${i + 1}. ${p.label}`)));
  const area = h("div", { class: "pick" }, ask, stage, chips, h("div", { class: "qactions inline" }, h("button", { class: "btn ghost", type: "button", onclick: () => { taps.fill(null); at = 0; paint(); paintChips(); } }, "Start again"), check));
  const origPaint = paint; const both = () => { origPaint(); paintChips(); }; stage.addEventListener("pointerup", () => setTimeout(paintChips, 0)); stage.addEventListener("keyup", () => setTimeout(paintChips, 0));
  const revealIn = () => { check.disabled = true; chips.replaceChildren(...q.pins.map((p, i) => h("span", { class: "chip " + (pinHit(p, taps[i], q.radius) ? "good" : ""), }, `${i + 1}. ${p.label}`, pinHit(p, taps[i], q.radius) ? " ✓" : " ✗"))); stage.repaint({ pins: q.pins, rings: q.pins.map((p, i) => ({ x: p.x, y: p.y, ok: pinHit(p, taps[i], q.radius) })), marks: taps.map((t, i) => (t ? { x: t.x, y: t.y, n: i + 1, ok: pinHit(q.pins[i], t, q.radius) } : null)).filter(Boolean) }); };
  both(); return { area, current: { partial: () => (taps.some(Boolean) ? taps.slice() : null) }, revealIn };
}

// ================= on a shared screen and on paper =================
/** what the host shows beside the question for a newer type (answers are never shown here) */
export function hostExtras(q) {
  if (q.type === "multi") return h("ol", { class: "plainlist letters" }, ...q.options.map((o, i) => h("li", { "data-l": LETTERS[i] }, o)));
  if (q.type === "sort") return h("div", { class: "twocol" }, h("ul", {}, ...q.groups.map((g) => h("li", {}, h("strong", {}, g.name)))), h("ul", {}, ...shuffle(sortItems(q)).map((x) => h("li", {}, x.text))));
  if (q.type === "timeline") return h("ol", { class: "plainlist" }, ...shuffle(q.events).map((e) => h("li", {}, e.label)));
  if (q.type === "hotspot") return h("div", {}, pinStage({ img: q.img, alt: q.alt, pins: q.pins.map((p) => ({ x: p.x, y: p.y })) }), h("ol", { class: "plainlist" }, ...q.pins.map((p, i) => h("li", { class: "sr" }, `Pin ${i + 1}`))), h("p", { class: "hint" }, "Teams name what each numbered pin points to."));
  return null;
}
/** the paper version of a newer type: the part under the question line */
export function paperBody(q) {
  if (q.type === "multi") return h("ul", { class: "pq-opts" }, ...q.options.map((o, k) => h("li", {}, `[  ] ${LETTERS[k]}. ${o}`)), h("li", { class: "pq-note" }, "Tick every correct answer."));
  if (q.type === "sort") return h("div", { class: "pq-match" }, h("ul", {}, ...q.groups.map((g, k) => h("li", {}, `${LETTERS[k]}. ${g.name}`))), h("ul", {}, ...shuffle(sortItems(q)).map((x, k) => h("li", {}, `${k + 1}. ${x.text}   ____`))), h("p", { class: "pq-note" }, "Write the group letter next to each item."));
  if (q.type === "timeline") return h("ul", { class: "pq-opts" }, ...[...q.events].sort((a, b) => a.label.localeCompare(b.label)).map((e) => h("li", {}, `[  ] ${e.label}`)), h("li", { class: "pq-note" }, "Write 1, 2, 3 in the boxes: 1 is the earliest."));
  if (q.type === "unit") return h("p", { class: "pq-line" }, "Answer: ____________  unit: ________");
  if (q.type === "hotspot") return h("div", { class: "pq-pins" }, pinStage({ img: q.img, alt: q.alt, pins: q.pins.map((p) => ({ x: p.x, y: p.y })) }), h("ol", { class: "pq-opts" }, ...q.pins.map((p, i) => h("li", {}, `${i + 1}. ______________________`))));
  return null;
}
