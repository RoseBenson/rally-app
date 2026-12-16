// Kind badges: small, private, effort-based. There are no rankings of pupils anywhere; badges are about steady habits and joining in, and the
// only shared goals are for a team or the whole class. Worked out from what is saved on this device. No DOM.
import { streak, masteredCount } from "./leitner.js";

const TEAM_MODES = ["team", "pass", "board", "ladder", "race", "goal", "bingo"];
export const BADGES = [
  { id: "steady3", label: "Three in a row", why: "Revised on three days running (a missed day is forgiven).", test: (c) => c.streak >= 3, next: (c) => `${Math.max(0, 3 - c.streak)} more day(s)` },
  { id: "steady7", label: "A week of habit", why: "A run of seven days.", test: (c) => c.streak >= 7, next: (c) => `${Math.max(0, 7 - c.streak)} more day(s)` },
  { id: "steady14", label: "Fortnight keeper", why: "A run of fourteen days.", test: (c) => c.streak >= 14, next: (c) => `${Math.max(0, 14 - c.streak)} more day(s)` },
  { id: "memory10", label: "Memory builder", why: "Ten questions mastered.", test: (c) => c.mastered >= 10, next: (c) => `${Math.max(0, 10 - c.mastered)} more mastered` },
  { id: "memory25", label: "Knowledge keeper", why: "Twenty-five questions mastered.", test: (c) => c.mastered >= 25, next: (c) => `${Math.max(0, 25 - c.mastered)} more mastered` },
  { id: "bounce", label: "Bounced back", why: "Got a tricky question wrong, kept at it and now know it.", test: (c) => c.bounced >= 1, next: () => "Keep going with ones you miss" },
  { id: "explorer", label: "Explorer", why: "Tried three different ways to play.", test: (c) => c.modes >= 3, next: (c) => `${Math.max(0, 3 - c.modes)} more way(s) to play` },
  { id: "team", label: "Team player", why: "Joined a class game.", test: (c) => c.team >= 1, next: () => "Join a team game" },
  { id: "goal", label: "Class goal reached", why: "The whole class reached its shared goal together.", test: (c) => c.goals >= 1, next: () => "Play the class goal game" },
];
export function badgeContext(data, today) {
  const modes = new Set(data.results.map((r) => r.mode)); if (Object.keys(data.cards).length) modes.add("revise");
  return { streak: streak(data.days, today), mastered: masteredCount(data).m, modes: modes.size, team: data.results.filter((r) => TEAM_MODES.includes(r.mode)).length, goals: data.results.filter((r) => r.mode === "goal" && r.max > 0 && r.score / r.max >= 0.8).length,
    bounced: Object.values(data.cards).filter((c) => c.seen >= 3 && c.seen > c.right && c.box >= 3).length };
}
export const badgesFor = (data, today) => { const c = badgeContext(data, today); return BADGES.map((b) => ({ id: b.id, label: b.label, why: b.why, earned: b.test(c), next: b.test(c) ? "" : b.next(c) })); };
