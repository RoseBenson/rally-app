// Read aloud with the voices already on this device (the browser's speechSynthesis). Rally never calls an online voice:
// voices that are not local are skipped, and if there are none the button is simply not shown. Nothing is recorded or sent.
import { h, icon } from "./ui.js";
import { ctx } from "./ctx.js";

export const localVoices = (list = (typeof speechSynthesis !== "undefined" ? speechSynthesis.getVoices() : [])) => list.filter((v) => v && v.localService === true);
export const pickVoice = (voices, lang = "en-GB") => voices.find((v) => v.lang === lang) ?? voices.find((v) => /^en/i.test(v.lang)) ?? voices[0] ?? null;
export const speechAvailable = () => typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined" && localVoices().length > 0;
export function speak(text, rate = 1) {
  if (!speechAvailable()) return false; const v = pickVoice(localVoices()); const u = new SpeechSynthesisUtterance(String(text).slice(0, 1200)); u.voice = v; u.lang = v.lang; u.rate = Math.max(0.6, Math.min(1.4, rate)); speechSynthesis.cancel(); speechSynthesis.speak(u); return true;
}
export const stopSpeaking = () => { try { speechSynthesis.cancel(); } catch { /* none */ } };
/** a button that reads text() aloud, or null when no local voice exists. Voices can load late, so the button appears when they do. */
export function readButton(text, label = "Read aloud") {
  const slot = h("span", { class: "readslot" }); const paint = () => { slot.replaceChildren(...(speechAvailable() ? [h("button", { class: "btn ghost small", type: "button", onclick: () => speak(text(), ctx.data?.settings?.rate ?? 1) }, icon("sound"), label)] : [])); };
  paint(); if (typeof speechSynthesis !== "undefined") speechSynthesis.addEventListener?.("voiceschanged", paint, { once: true }); return slot;
}
