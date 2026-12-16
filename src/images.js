// Photos live in this browser's IndexedDB, not in the main data, so the planner stays fast and a few hundred pictures fit easily.
// Pictures are shrunk before they are stored. Nothing is uploaded anywhere.
const DB = "rally-images", STORE = "img";
let dbp = null; const mem = new Map(); let ok = true;
const open = () => (dbp ??= new Promise((res, rej) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
const tx = (db, mode, fn) => new Promise((res, rej) => { const t = db.transaction(STORE, mode); const r = fn(t.objectStore(STORE)); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
export const imagesPersistent = () => ok;
export async function putImage(id, url) { mem.set(id, url); try { await tx(await open(), "readwrite", (s) => s.put(url, id)); } catch { ok = false; } }
export async function getImage(id) { if (mem.has(id)) return mem.get(id); try { const v = await tx(await open(), "readonly", (s) => s.get(id)); if (v) mem.set(id, v); return v ?? null; } catch { ok = false; return null; } }
export async function deleteImage(id) { mem.delete(id); try { await tx(await open(), "readwrite", (s) => s.delete(id)); } catch { /* nothing to do */ } }
export async function allImageIds() { try { return await tx(await open(), "readonly", (s) => s.getAllKeys()); } catch { return [...mem.keys()]; } }
export async function clearImages() { mem.clear(); try { await tx(await open(), "readwrite", (s) => s.clear()); } catch { /* ignore */ } }
export async function importImages(map) { for (const [k, v] of Object.entries(map)) await putImage(k, v); }
export async function exportImages(ids) { const out = {}; for (const id of ids) { const v = await getImage(id); if (v) out[id] = v; } return out; }
// photos nothing points at any more (for example an upload that was never saved)
export async function tidyImages(used) { for (const id of await allImageIds()) if (!used.has(id)) await deleteImage(id); }

// shrink a chosen photo to a sensible size and return it as a JPEG data URL
export async function fileToDataUrl(file, max = 640, quality = 0.72) {
  if (!file || !/^image\//.test(file.type)) throw new Error("Please choose a picture file.");
  if (file.size > 25e6) throw new Error("That picture is too large. Try one under 25 MB.");
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("That picture could not be read. Try a JPEG or PNG.");
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c.toDataURL("image/jpeg", quality);
}
