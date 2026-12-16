// Browser storage. Everything stays in this browser; nothing is sent anywhere.
import { newData, cleanData } from "./core.js";

const KEY = "rally.v1";
let memory = null; // used when the browser blocks storage, so the app still works for this visit
export let persistent = true;
function read() { try { const raw = localStorage.getItem(KEY); if (!raw) return newData(); return cleanData(JSON.parse(raw)?.data ?? JSON.parse(raw)); } catch { return null; } }
export function load() { if (memory) return memory; const s = read(); if (s) return (memory = s); persistent = false; return (memory = newData()); }
export function save(data) { memory = data; if (!persistent) return false; try { localStorage.setItem(KEY, JSON.stringify({ v: 2, data })); return true; } catch { persistent = false; return false; } }
