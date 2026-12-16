// The badges card on the Revise page: effort and habit only, private to this device, never a ranking.
import { ctx } from "./ctx.js";
import { h, icon } from "./ui.js";
import { badgesFor } from "./badges.js";
import { today } from "./util.js";

export function badgesCard() {
  const list = badgesFor(ctx.data, today()); const got = list.filter((b) => b.earned).length;
  return h("section", { class: "card badges", "aria-labelledby": "bd-h" }, h("h2", { id: "bd-h" }, "Badges"), h("p", { class: "muted" }, `${got} of ${list.length} earned. They are for habits and trying things, never for beating anyone, and they stay on this device.`),
    h("ul", { class: "badgelist" }, ...list.map((b) => h("li", { class: "badgeitem" + (b.earned ? " earned" : "") }, h("span", { class: "badgeicon", "aria-hidden": "true" }, icon(b.earned ? "trophy" : "clock")), h("span", {}, h("strong", {}, b.label), h("span", { class: "sr" }, b.earned ? " (earned)" : " (not yet)"), h("br"), h("span", { class: "muted small" }, b.earned ? b.why : `${b.why} Next: ${b.next}.`))))));
}
