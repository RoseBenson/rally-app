// Share a quiz without a server: a link with the quiz inside it, a printable QR code made right here, or a file.
import { ctx } from "./ctx.js";
import { h, put, icon, svg, field, notice, copyText, download, slug } from "./ui.js";
import { pack, shareUrl, QR_LIMIT, omittedForLink } from "./share.js";
import { encodeQr, qrPath, qrBox, utf8 } from "./qr.js";
import { quizFile } from "./core.js";
import { exportImages } from "./images.js";
import { notFound } from "./v-play.js";
import { plural } from "./util.js";

export function qrSvg(url, label) {
  const qr = encodeQr(url, { ecc: "M", minEcc: "L" }); const n = qrBox(qr);
  return { qr, el: svg("svg", { viewBox: `0 0 ${n} ${n}`, class: "qr", role: "img", "aria-label": label, "shape-rendering": "crispEdges" }, svg("rect", { width: n, height: n, fill: "#fff" }), svg("path", { d: qrPath(qr), fill: "#000" })) };
}
const SCAFFOLD = () => (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://127.0.0.1:4241/" : "https://rosebenson.github.io/scaffold-app/");
const defaultBase = () => location.origin + location.pathname;
const isLocal = (u) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/i.test(u) || /^file:/i.test(u);

export function viewShare(id) {
  const box = h("div", { class: "view" }); const quiz = ctx.data.quizzes.find((q) => q.id === id); if (!quiz) return notFound(box, "That quiz is not here.");
  if (!quiz.questions.length) return notFound(box, "That quiz has no questions yet.", `#/quiz/${quiz.id}/edit`, "Add some questions");
  const st = { base: ctx.data.settings.shareBase || defaultBase(), payload: "" }; const out = h("div", { "aria-live": "polite" });
  async function build() {
    put(out, h("p", { class: "muted", role: "status" }, "Packing the quiz…")); st.payload = await pack(quiz); const url = shareUrl(st.base, st.payload); const bytes = utf8(url).length; const imgs = quiz.questions.filter((q) => q.img).length;
    let qrPart; if (bytes <= QR_LIMIT) { try { const { qr, el } = qrSvg(url, `QR code. Scan it to open the quiz ${quiz.title}.`); qrPart = h("div", { class: "qrblock" }, h("div", { class: "qrframe" }, el), h("p", { class: "muted tiny" }, `QR version ${qr.version}, error correction ${qr.ecc}. ${qr.version > 25 ? "This is a dense code: print it large, and scan it from a phone held steady." : "Easy to scan from across a desk."}`), h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print"), "Print the QR code")); } catch { qrPart = notice("soft", "That is too much to fit in one QR code. Use the link or the file instead."); } }
    else qrPart = notice("soft", `The link is ${bytes} characters, more than a single QR code can hold (about ${QR_LIMIT}). Share the link or the file, or split the quiz into two shorter ones.`);
    put(out, imgs ? h("div", { class: "noprint" }, notice("soft", `${plural(imgs, "picture")} will not travel in the link, to keep it small. Pupils will see the questions without them. Share as a file to keep pictures.`)) : null,
      isLocal(st.base) ? h("div", { class: "noprint" }, notice("soft", h("strong", {}, "Heads up: "), "this address only works on this computer or your own network, so pupils at home cannot open it. Put Rally on a school or hosting address and enter it above, or share the quiz as a file.")) : null,
      h("section", { class: "card noprint", "aria-labelledby": "lk" }, h("h2", { id: "lk" }, "The link"), h("p", { class: "muted" }, `${plural(bytes, "character")}. The whole quiz is inside the link (after the #), so it never touches a server.`), h("textarea", { id: "lnk", class: "linkbox", readonly: true, rows: 4, "aria-label": "Share link", onfocus: (e) => e.target.select() }, url),
        h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: async (e) => { const ok = await copyText(url); e.currentTarget.lastChild.textContent = ok ? "Copied" : "Press Ctrl+C"; ctx.say(ok ? "Link copied." : "Select the link and copy it."); if (!ok) box.querySelector("#lnk").select(); } }, icon("copy"), h("span", {}, "Copy the link")), h("a", { class: "btn ghost", href: `#/s/${st.payload}` }, icon("play"), "Try it as a pupil"))),
      h("section", { class: "card noprint", "aria-labelledby": "sc" }, h("h2", { id: "sc" }, "Send to Scaffold"), h("p", { class: "muted" }, "Open this quiz in Scaffold, the lesson planner, as a printable question set with a separate answer key. It opens in a new tab and nothing is uploaded; the quiz travels inside the address."), h("div", { class: "actions" }, h("a", { class: "btn", href: SCAFFOLD() + "#/import/rally/" + st.payload, target: "_blank", rel: "noopener" }, icon("right"), "Send to Scaffold")), omittedForLink(quiz) ? h("p", { class: "muted small" }, `${plural(omittedForLink(quiz), "picture question")} will be left out, because pictures cannot travel in the link.`) : null),
      h("section", { class: "card qrcard noprint", "aria-labelledby": "qh2" }, h("h2", { id: "qh2" }, "QR code"), qrPart),
      h("section", { class: "qrposter", "aria-hidden": "true" }, h("h2", {}, quiz.title), bytes <= QR_LIMIT ? (() => { try { return qrSvg(url, "").el; } catch { return null; } })() : null, h("p", { class: "big" }, "Scan to play"), h("p", {}, "Type your initials, play the quiz, then give your teacher the result code."), h("p", { class: "tiny urltxt" }, url.length > 160 ? url.slice(0, 90) + "…" : url)));
  }
  put(box, h("div", { class: "noprint" }, h("a", { class: "btn ghost small", href: `#/quiz/${quiz.id}` }, icon("left"), "Back to the quiz"), h("h1", { tabindex: "-1" }, "Homework link and QR"),
    h("p", { class: "lede" }, "Pupils open the link, play on their own device, and finish with a result code to give you. You paste the codes into the gradebook. No accounts, no server."),
    out,
    h("div", { class: "card noprint" }, field({ id: "base", label: "Address pupils will use", value: st.base, hint: "Where this copy of Rally lives on the web. It is remembered on this device.", oninput: (e) => (st.base = e.target.value.trim()) }),
      h("div", { class: "actions" }, h("button", { class: "btn small", type: "button", onclick: () => { if (!/^https?:\/\/[^\s#"'<>]{1,300}$/.test(st.base)) { ctx.say("That does not look like a web address."); box.querySelector("#base").focus(); return; } ctx.commit({ ...ctx.data, settings: { ...ctx.data.settings, shareBase: st.base === defaultBase() ? "" : st.base } }); build(); ctx.say("Address saved and link rebuilt."); } }, "Use this address"))),
    h("section", { class: "card noprint", "aria-labelledby": "fl" }, h("h2", { id: "fl" }, "Or send it as a file"), h("p", { class: "muted" }, "A quiz file keeps pictures. Pupils or colleagues open it from Rally's You page."), h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: async () => { const imgs = await exportImages([...new Set(quiz.questions.map((q) => q.img).filter(Boolean))]); download(`${slug(quiz.title)}.rally.json`, quizFile(quiz, imgs), "application/json"); ctx.say("Quiz file downloaded."); } }, icon("download"), "Download the quiz file")))));
  build(); return box;
}
