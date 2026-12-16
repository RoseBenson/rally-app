// Small DOM helpers and shared components. Text only, never HTML, so nothing typed or imported can run as code.
import { makeId, plural } from "./util.js";
import { getImage, putImage, fileToDataUrl } from "./images.js";
import { SHAPES } from "./quiz.js";
export { plural };

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag); const late = {};
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v == null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v; // set through the style object: the page's CSP forbids style attributes
    else if (k === "value" || k === "checked" || k === "selected" || k === "disabled") late[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  for (const [k, v] of Object.entries(late)) el[k] = v;
  return el;
}
const NS = "http://www.w3.org/2000/svg";
export function svg(tag, attrs, ...kids) { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, v); el.append(...kids.flat().map((k) => (k.nodeType ? k : document.createTextNode(String(k))))); return el; }
const ICONS = {
  home: "M3.5 9.5L10 4l6.5 5.5V16h-4.5v-4.5h-4V16H3.5V9.5z", quizzes: "M5 3.5h10v13H5v-13zM7.5 7h5M7.5 10h5M7.5 13h3", revise: "M16 10a6 6 0 11-2-4.5M16 3.5V7h-3.5M10 7v3.2l2 1.3",
  class: "M7 9a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM2.5 16c0-2.6 2-4.5 4.5-4.5s4.5 1.9 4.5 4.5M14 8a2 2 0 100-4M14.5 11.6c1.7.3 3 1.8 3 4.4", insights: "M4 16V9M8 16V5M12 16v-5M16 16V7", you: "M10 10a3 3 0 100-6 3 3 0 000 6zM4 16.5c.4-3 2.9-4.5 6-4.5s5.6 1.5 6 4.5",
  plus: "M10 4v12M4 10h12", check: "M5 10.5l3.2 3.2L15 6.5", x: "M5.5 5.5l9 9M14.5 5.5l-9 9", up: "M5 12l5-5 5 5", down: "M5 8l5 5 5-5", left: "M12 5l-5 5 5 5", right: "M8 5l5 5-5 5", copy: "M7 7h9v9H7V7zM4 13V4h9", download: "M10 3v9M6.5 8.5L10 12l3.5-3.5M4 16h12",
  trash: "M4.5 6h11M8 6V4h4v2M6 6l.7 10h6.6L14 6", pencil: "M4 16l.8-3.4L13.5 4a1.5 1.5 0 012.1 2.1l-8.7 8.6L4 16z", play: "M6 4l10 6-10 6V4z", print: "M6 8V3.5h8V8M6 14H4V8h12v6h-2M6 11.5h8V17H6v-5.5z", share: "M14.5 7a2 2 0 100-4 2 2 0 000 4zM5.5 12a2 2 0 100-4 2 2 0 000 4zM14.5 17a2 2 0 100-4 2 2 0 000 4zM7.2 9.1l5.6-3M7.2 10.9l5.6 3",
  spark: "M10 3l1.4 4.6L16 9l-4.6 1.4L10 15l-1.4-4.6L4 9l4.6-1.4L10 3z", clock: "M10 17a7 7 0 100-14 7 7 0 000 14zM10 6.5V10l2.5 1.5", flame: "M10 17c-3 0-5-2-5-4.7 0-2.6 2-4 2.6-6.3 1.2 1 1.9 2 2 3.2C11 7.6 11.6 5.6 10.6 3c3.2 1.6 4.4 4.7 4.4 7.6C15 14.8 13 17 10 17z",
  sound: "M3.5 8h3l4-3.5v11L6.5 12h-3V8zM13.5 7.5a3.5 3.5 0 010 5M15.5 5.5a6.5 6.5 0 010 9", mute: "M3.5 8h3l4-3.5v11L6.5 12h-3V8zM13.5 8l4 4M17.5 8l-4 4", users: "M7 9a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM2.5 16c0-2.6 2-4.5 4.5-4.5s4.5 1.9 4.5 4.5M14 8a2 2 0 100-4M14.5 11.6c1.7.3 3 1.8 3 4.4",
  trophy: "M6 3.5h8v4a4 4 0 01-8 0v-4zM6 5H3.5c0 2 1 3 2.7 3.3M14 5h2.5c0 2-1 3-2.7 3.3M10 11.5V15M7 16.5h6", wand: "M4 16L13 7M12 4v2.5M15.5 7.5H18M14.5 4.5l-1.5 1.5M5 5v2M4 6h2", qr: "M3.5 3.5h5v5h-5v-5zM11.5 3.5h5v5h-5v-5zM3.5 11.5h5v5h-5v-5zM11.5 11.5h2v2h-2zM15 15h1.5M13.5 16.5V15",
  info: "M10 17a7 7 0 100-14 7 7 0 000 14zM10 9v4.5M10 6.5v.5", file: "M5.5 3h6l3.5 3.5V17h-9.5V3zM11.5 3v4H15",
};
export const icon = (key) => svg("svg", { viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" }, svg("path", { d: ICONS[key] ?? ICONS.spark }));
// answer shapes: every colour also has its own shape so colour is never the only clue
const SHAPE_PATHS = { triangle: "M12 3L22 20H2z", diamond: "M12 2L22 12L12 22L2 12z", circle: "M12 3a9 9 0 110 18 9 9 0 010-18z", square: "M4 4h16v16H4z", star: "M12 2.5l2.9 6.2 6.6.7-5 4.5 1.5 6.6L12 17l-6 3.5 1.5-6.6-5-4.5 6.6-.7z", hexagon: "M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z" };
export const shapeIcon = (i, cls = "shape") => svg("svg", { viewBox: "0 0 24 24", class: cls, "aria-hidden": "true", focusable: "false" }, svg("path", { d: SHAPE_PATHS[SHAPES[i % 6]] ?? SHAPE_PATHS.circle, fill: "currentColor", stroke: "currentColor", "stroke-width": "1.5", "stroke-linejoin": "round" }));
export const logo = () => svg("svg", { viewBox: "0 0 32 32", class: "logo", "aria-hidden": "true", focusable: "false" }, svg("path", { d: "M5 14l5-9 5 9z", fill: "var(--coral)" }), svg("path", { d: "M22 3l6 6-6 6-6-6z", fill: "var(--sky)" }), svg("circle", { cx: 9, cy: 24, r: 5, fill: "var(--sun)" }), svg("rect", { x: 18, y: 19, width: 10, height: 10, rx: 2, fill: "var(--lime)" }));

export const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
export const fmtDate = (iso) => { if (!iso) return ""; const d = new Date(iso + "T00:00:00"); const y = d.getFullYear() !== new Date().getFullYear(); return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(y ? { year: "numeric" } : {}) }); };
export const download = (name, text, type) => { const url = URL.createObjectURL(new Blob([text], { type })); const a = h("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "rally";
export const val = (root, id) => root.querySelector("#" + CSS.escape(id))?.value ?? "";
export const eyebrow = (t) => h("p", { class: "eyebrow" }, t);
export const notice = (kind, ...kids) => h("div", { class: "notice " + kind, role: kind === "bad" ? "alert" : false }, ...kids);
export const copyText = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };

// a labelled form control with its hint and error wired up for screen readers
export function field(o, errors = {}) {
  const err = errors[o.errKey ?? o.id];
  const desc = [o.hint ? o.id + "-hint" : "", err ? o.id + "-err" : ""].filter(Boolean).join(" ") || false;
  const common = { id: o.id, name: o.id, "aria-describedby": desc, "aria-invalid": err ? "true" : false, "aria-required": o.required ? "true" : false, autocomplete: o.autocomplete ?? "off", maxlength: o.max, oninput: o.oninput, onchange: o.onchange };
  let ctl;
  if (o.type === "textarea") ctl = h("textarea", { ...common, rows: o.rows ?? 3, value: o.value ?? "", spellcheck: o.spellcheck });
  else if (o.type === "select") { ctl = h("select", common, ...o.options.map(([v, l]) => h("option", { value: v }, l))); ctl.value = o.value ?? ""; }
  else ctl = h("input", { ...common, type: o.type ?? "text", min: o.min, max: o.maxv, step: o.step, inputmode: o.inputmode, value: o.value ?? "", placeholder: o.placeholder });
  return h("div", { class: "field" + (o.class ? " " + o.class : "") }, h("label", { for: o.id }, o.label, o.required ? h("span", { class: "sr" }, " (required)") : ""), o.hint && h("p", { class: "hint", id: o.id + "-hint" }, o.hint), ctl, err && h("p", { class: "err", id: o.id + "-err" }, err));
}
export const errorSummary = (errors, root) => Object.keys(errors).length > 0 ? h("div", { class: "notice bad", role: "alert", tabindex: "-1", id: "err-summary" }, h("p", {}, h("strong", {}, `Please fix ${plural(Object.keys(errors).length, "thing")}:`)),
  h("ul", {}, ...Object.entries(errors).map(([k, m]) => h("li", {}, h("a", { href: "#", onclick: (e) => { e.preventDefault(); (root ?? document).querySelector("#" + CSS.escape(k))?.focus(); } }, m))))) : null;
export const seg = (name, options, value, onPick) => h("div", { class: "seg", role: "group", "aria-label": name }, ...options.map(([v, l]) => h("button", { class: "segbtn", type: "button", "aria-pressed": String(v === value), onclick: (e) => { for (const b of e.currentTarget.parentElement.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); onPick(v); } }, l)));
export const bar = (pct, label, cls = "") => h("div", { class: "bar " + cls, role: "img", "aria-label": label ?? `${pct}%` }, h("span", { class: "bar-in", style: `width:${Math.max(0, Math.min(100, pct))}%` }));

// a picture for a question: shrunk and kept on this device
export function imgEl(id, alt = "") { const img = h("img", { class: "qimg", alt, decoding: "async" }); getImage(id).then((u) => { if (u) img.src = u; else img.remove(); }); return img; }
export function photoField(state, { id, label = "Picture (optional)", hint, key = "img", onChange }) {
  const wrap = h("div", { class: "field photofield" }); let busy = false, err = "";
  function paint() {
    put(wrap, h("label", { for: id }, label), hint && h("p", { class: "hint", id: id + "-hint" }, hint),
      h("div", { class: "pf" }, state[key] ? h("div", { class: "pf-thumb" }, imgEl(state[key], "The picture you chose")) : null,
        h("div", { class: "pf-actions" }, h("input", { id, type: "file", accept: "image/*", "aria-describedby": [hint ? id + "-hint" : "", err ? id + "-err" : ""].filter(Boolean).join(" ") || false, "aria-invalid": err ? "true" : false, onchange: handle }),
          state[key] ? h("button", { class: "btn ghost small", type: "button", onclick: () => { state[key] = ""; paint(); onChange?.(); wrap.querySelector("#" + CSS.escape(id))?.focus(); } }, "Remove picture") : null)),
      busy ? h("p", { class: "hint", role: "status" }, "Preparing your picture…") : null, err ? h("p", { class: "err", id: id + "-err", role: "alert" }, err) : null);
  }
  async function handle(e) { const f = e.target.files[0]; if (!f) return; busy = true; err = ""; paint(); try { const url = await fileToDataUrl(f); const iid = makeId(); await putImage(iid, url); state[key] = iid; } catch (x) { err = x.message; } busy = false; paint(); onChange?.(); wrap.querySelector("#" + CSS.escape(id))?.focus(); }
  paint(); return wrap;
}
