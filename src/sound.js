// Tiny sound effects made in code with the Web Audio API. Off until someone switches them on; never loud; no files, no network.
let ac = null, on = false;
export const soundOn = () => on;
export function setSound(v) { on = !!v; }
function ctx() { try { if (!ac && navigator.userActivation && !navigator.userActivation.hasBeenActive) return null; ac ??= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); return ac; } catch { return null; } }
function tone(freq, start, dur, type = "sine", vol = 0.07) {
  const a = ctx(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = freq; const t = a.currentTime + start;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}
export const SOUNDS = { tap: () => tone(520, 0, 0.07, "triangle"), right: () => { tone(660, 0, 0.12, "triangle"); tone(880, 0.1, 0.18, "triangle"); }, wrong: () => tone(180, 0, 0.22, "sine", 0.06), tick: () => tone(900, 0, 0.04, "square", 0.025),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.25, "triangle")), buzz: () => tone(330, 0, 0.12, "square", 0.04) };
export const play = (name) => { if (on) SOUNDS[name]?.(); };
