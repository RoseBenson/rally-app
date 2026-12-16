// A small QR code encoder written for Rally (no libraries): byte mode, versions 1 to 40, error correction L/M/Q/H, all eight
// masks scored. encodeQr(text) returns { size, modules, version, ecc, mask } where modules[y][x] is true for a dark square.
// Follows ISO/IEC 18004; the tests read the symbol back (format bits, unmasking, Reed-Solomon) to prove it.

const ECC_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]];
const NUM_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]];
export const LEVELS = { L: 0, M: 1, Q: 2, H: 3 };
const FORMAT_BITS = [1, 0, 3, 2]; // L, M, Q, H as written into the format information

export const rawModules = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
export const dataCodewords = (v, lvl) => Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[lvl][v] * NUM_BLOCKS[lvl][v];
const charCountBits = (v) => (v <= 9 ? 8 : 16);

// ---- Reed-Solomon over GF(256), polynomial 0x11D ----
const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
export function rsDivisor(degree) { const r = new Array(degree).fill(0); r[degree - 1] = 1; let root = 1; for (let i = 0; i < degree; i++) { for (let j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = gfMul(root, 2); } return r; }
export function rsRemainder(data, divisor) { const r = new Array(divisor.length).fill(0); for (const b of data) { const f = b ^ r.shift(); r.push(0); divisor.forEach((c, i) => (r[i] ^= gfMul(c, f))); } return r; }

export const utf8 = (s) => [...new TextEncoder().encode(s)];
function dataBits(bytes, v) {
  const bits = []; const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, charCountBits(v)); for (const b of bytes) put(b, 8); return { bits, put };
}
export function minVersion(bytes, lvl) {
  for (let v = 1; v <= 40; v++) if (4 + charCountBits(v) + bytes.length * 8 <= dataCodewords(v, lvl) * 8) return v;
  return 0;
}
// blocks, ecc and interleaving: returns the final codeword sequence
export function interleave(data, v, lvl) {
  const nb = NUM_BLOCKS[lvl][v], eccLen = ECC_PER_BLOCK[lvl][v], raw = Math.floor(rawModules(v) / 8), nShort = nb - (raw % nb), shortLen = Math.floor(raw / nb);
  const div = rsDivisor(eccLen); const blocks = []; let k = 0;
  for (let i = 0; i < nb; i++) { const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1)); k += dat.length; const ecc = rsRemainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ecc)); }
  const out = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= nShort) out.push(b[i]); }); return out;
}
const alignPositions = (v) => { if (v === 1) return []; const n = Math.floor(v / 7) + 2, size = v * 4 + 17, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2; const r = [6]; for (let p = size - 7; r.length < n; p -= step) r.splice(1, 0, p); return r; };

// which modules belong to patterns rather than data
export function buildFunctionGrid(v) {
  const size = v * 4 + 17; const mod = Array.from({ length: size }, () => new Array(size).fill(false)); const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const ap = alignPositions(v);
  ap.forEach((cx, i) => ap.forEach((cy, j) => { if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const drawFormat = (bits, target = mod) => { // bits = null reserves the area
    const b = (i) => (bits == null ? false : ((bits >>> i) & 1) === 1);
    const set = (x, y, dark) => { target[y][x] = dark; fn[y][x] = true; };
    for (let i = 0; i <= 5; i++) set(8, i, b(i)); set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, b(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, b(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, b(i)); set(8, size - 8, true);
  };
  drawFormat(null);
  if (v >= 7) { let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25); const bits = (v << 12) | rem; for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), b = Math.floor(i / 3), d = ((bits >>> i) & 1) === 1; set(a, b, d); set(b, a, d); } }
  return { size, mod, fn, drawFormat };
}
export function formatBits(lvl, mask) { const data = (FORMAT_BITS[lvl] << 3) | mask; let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537); return ((data << 10) | rem) ^ 0x5412; }
export const maskFn = (m) => [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0][m];
export function placeCodewords(grid, codewords) {
  const { size, mod, fn } = grid; let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert; if (!fn[y][x] && i < codewords.length * 8) { mod[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; } } }
}
function penalty(m, size) {
  let score = 0;
  for (let pass = 0; pass < 2; pass++) for (let a = 0; a < size; a++) {
    let run = 1; let hist = "";
    for (let b = 0; b < size; b++) { const c = pass ? m[b][a] : m[a][b]; hist += c ? "1" : "0"; if (b > 0) { const p = pass ? m[b - 1][a] : m[a][b - 1]; if (c === p) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1; } }
    for (const pat of ["10111010000", "00001011101"]) { let i = hist.indexOf(pat); while (i >= 0) { score += 40; i = hist.indexOf(pat, i + 1); } }
  }
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3; }
  let dark = 0; for (const r of m) for (const c of r) if (c) dark++; const total = size * size; score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10; return score;
}

export function encodeQr(text, { ecc = "M", minEcc = "L" } = {}) {
  const bytes = typeof text === "string" ? utf8(text) : [...text];
  let lvl = LEVELS[ecc] ?? 1; let v = minVersion(bytes, lvl);
  while (!v && lvl > LEVELS[minEcc]) { lvl--; v = minVersion(bytes, lvl); }
  if (!v) throw new RangeError("That is too much to fit in one QR code.");
  const { bits, put } = dataBits(bytes, v); const cap = dataCodewords(v, lvl) * 8;
  put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  const grid = buildFunctionGrid(v); placeCodewords(grid, interleave(data, v, lvl));
  const { size, mod, fn } = grid; let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const f = maskFn(mask); const trial = mod.map((r) => r.slice());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && f(x, y)) trial[y][x] = !trial[y][x];
    grid.drawFormat(formatBits(lvl, mask), trial);
    const sc = penalty(trial, size); if (!best || sc < best.sc) best = { sc, mask, modules: trial };
  }
  return { size, modules: best.modules, version: v, ecc: "LMQH"[lvl], mask: best.mask };
}
// a single SVG path for the dark squares, with a quiet zone of 4 modules around it
export function qrPath(qr, margin = 4) { let d = ""; for (let y = 0; y < qr.size; y++) { let x = 0; while (x < qr.size) { if (qr.modules[y][x]) { let w = 1; while (x + w < qr.size && qr.modules[y][x + w]) w++; d += `M${x + margin},${y + margin}h${w}v1h-${w}z`; x += w; } else x++; } } return d; }
export const qrBox = (qr, margin = 4) => qr.size + margin * 2;
// how the codewords are split into blocks (used by the tests to read a symbol back)
export const blockInfo = (v, lvl) => { const nb = NUM_BLOCKS[lvl][v], eccLen = ECC_PER_BLOCK[lvl][v], raw = Math.floor(rawModules(v) / 8); return { nb, eccLen, raw, nShort: nb - (raw % nb), shortLen: Math.floor(raw / nb) }; };
