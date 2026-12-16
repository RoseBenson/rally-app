// Sharing without a server: a quiz is squeezed into text that lives in the link itself (after the #). No pictures travel in
// links, only words, so they stay small enough for a QR code. Everything arriving this way is untrusted: it is size-limited
// before and after unpacking, then rebuilt field by field by cleanQuiz.
import { cleanQuiz, LIMITS } from "./quiz.js";
import { isObj } from "./util.js";

export const MAX_HASH = 24000;       // characters of payload we will even look at
export const MAX_JSON = 250000;      // bytes after unpacking: guards against "zip bomb" payloads
export const QR_LIMIT = 2900;        // bytes a single QR code can carry at its biggest

const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64 = (t) => { const s = atob(t.replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
export const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

// only what a pupil needs to play: no pictures, no teacher-only dates. Label-the-diagram questions cannot travel without their picture.
export const omittedForLink = (quiz) => quiz.questions.filter((q) => q.type === "hotspot").length;
export function sharable(quiz) {
  const qs = quiz.questions.filter((q) => q.type !== "hotspot").map((q) => { const { img, ...rest } = q; void img; return { ...rest, time: q.time || undefined, explain: q.explain || undefined, points: q.points === 10 ? undefined : q.points, topic: q.topic || undefined, diff: q.diff || undefined, skill: q.skill || undefined }; });
  return { id: quiz.id, title: quiz.title, subject: quiz.subject || undefined, topic: quiz.topic || undefined, description: quiz.description || undefined, questions: qs };
}
async function pipe(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(); const out = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > limit) { await reader.cancel(); throw new RangeError("too large"); } out.push(value); }
  const all = new Uint8Array(n); let o = 0; for (const c of out) { all.set(c, o); o += c.length; } return all;
}
// "c" + deflated, or "p" + plain when this browser cannot compress
export async function pack(quiz, { compress = true } = {}) {
  const json = new TextEncoder().encode(JSON.stringify(sharable(quiz)));
  if (compress && canCompress()) { try { return "c" + b64(await pipe(json, new CompressionStream("deflate-raw"))); } catch { /* fall through to plain */ } }
  return "p" + b64(json);
}
export async function unpack(payload) {
  const fail = (error) => ({ ok: false, error });
  if (typeof payload !== "string" || payload.length < 2) return fail("This link has no quiz in it.");
  if (payload.length > MAX_HASH) return fail("This link is too big to be a Rally quiz, so it was not opened.");
  if (!/^[cp][A-Za-z0-9_-]+$/.test(payload)) return fail("This link is damaged: it has characters a Rally quiz never uses.");
  let json;
  try {
    const bytes = unb64(payload.slice(1));
    if (payload[0] === "p") { if (bytes.length > MAX_JSON) return fail("This link is too big to open."); json = bytes; }
    else { if (!canCompress()) return fail("This browser cannot open compressed links. Ask for the quiz as a file instead."); json = await pipe(bytes, new DecompressionStream("deflate-raw"), MAX_JSON); }
  } catch (e) { return fail(e instanceof RangeError ? "This link unpacks to far more than a quiz should, so it was not opened." : "This link is damaged or incomplete. Ask for it to be sent again."); }
  let raw; try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json)); } catch { return fail("This link is damaged or incomplete. Ask for it to be sent again."); }
  if (!isObj(raw) || !Array.isArray(raw.questions)) return fail("This link does not hold a Rally quiz.");
  const quiz = cleanQuiz(raw); if (!quiz || !quiz.questions.length) return fail("There were no usable questions in this link.");
  quiz.created = ""; quiz.updated = ""; quiz.example = false;
  return { ok: true, quiz, dropped: quiz.dropped, tooMany: raw.questions.length > LIMITS.questions };
}
export const shareUrl = (base, payload) => `${base.replace(/#.*$/, "")}#/s/${payload}`;
export const payloadFromHash = (hash) => { const m = /^#\/s\/([^/?]*)/.exec(hash); return m ? m[1] : null; };
