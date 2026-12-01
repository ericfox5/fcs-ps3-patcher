// The FCS mod's offline game patches, written into NCAA Football 14's 01.02 program (the decrypted EBOOT.BIN).
// The words come from the mod's RPCS3 patch file (build.mjs reads them, in the file's order); each one is written only
// where the program still holds the word it expects there.
import crypto from 'node:crypto';

export const TITLE_ID = 'BLUS31159';
// SHA-256 of the decrypted 01.02 EBOOT.BIN, the only program these patches are made for
export const STOCK_ELF_SHA256 = '144dee9040da9cb1e8337844fbb685a0f06e560b8fee8d9ba1eac87b9e300c1c';
// the entries this tool applies, by their names in the patch file: the offline ones (the same set as the CFBR patch);
// never the online-only ones ("Online Dynasty: commissioner of up to 5 dynasties", "FCS mod: generic opponents host",
// the league sign-in)
export const OFFLINE_PATCHES = [
  'FCS mod: preseason All-Conference crash fix',
  'FCS mod: jersey #0',
  'FCS mod: 100-player rosters',
  'FCS mod: 100-player rosters (capacity)',
  'FCS mod: 100-player rosters (player table)',
  'FCS mod: long snapper recruiting fix',
  'FCS mod: 100-player rosters (offseason)',
  'FCS mod: Create-a-Player and Edit Player any jersey number',
];

export const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

export function loadSegments(elf) {
  if (elf.length < 64 || elf.toString('hex', 0, 6) !== '7f454c460202' || elf.readUInt16BE(18) !== 21) throw new Error('not a PS3 program (ELF64 big-endian PowerPC)');
  const ph = Number(elf.readBigUInt64BE(32)), n = elf.readUInt16BE(56);
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = ph + i * 56;
    if (elf.readUInt32BE(p) !== 1) continue;
    const s = { flags: elf.readUInt32BE(p + 4), offset: Number(elf.readBigUInt64BE(p + 8)), va: Number(elf.readBigUInt64BE(p + 16)), size: Number(elf.readBigUInt64BE(p + 32)) };
    if (s.size) out.push(s);
  }
  return out;
}
export function vaToOffset(segments, va) {
  const m = segments.filter((s) => s.va <= va && va + 4 <= s.va + s.size);
  if (m.length !== 1) throw new Error(`address 0x${va.toString(16)} is not in the program`);
  if (!(m[0].flags & 1)) throw new Error(`address 0x${va.toString(16)} is not code`);
  return m[0].offset + va - m[0].va;
}

// patches: [{ name, words: [[va, original, replacement], ...] }] in order. Returns the patched copy; throws (writing
// nothing) when any word is not what it should be.
export function applyPatches(elf, patches) {
  if (sha256(elf) !== STOCK_ELF_SHA256) throw new Error('not the unmodified 01.02 program');
  const segs = loadSegments(elf), out = Buffer.from(elf);
  let words = 0;
  for (const p of patches) for (const [va, original, replacement] of p.words) {
    const off = vaToOffset(segs, va), now = out.readUInt32BE(off);
    if (now !== original) throw new Error(`"${p.name}": expected ${hex(original)} at 0x${va.toString(16)}, found ${hex(now)}; nothing was written`);
    out.writeUInt32BE(replacement >>> 0, off); words++;
  }
  return { elf: out, words };
}
const hex = (v) => (v >>> 0).toString(16).padStart(8, '0');

// ---- build time: the RPCS3 patch file -> word lists with the original words, read from the stock program
export function parsePatchYml(text) {
  const all = []; let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const h = /^  "(.+)":\s*$/.exec(line);
    if (h) { cur = { name: h[1], words: [] }; all.push(cur); continue; }
    if (!cur) continue;
    if (/^\S/.test(line)) { cur = null; continue; }
    const w = /^\s*- \[\s*(\w+)\s*,\s*(0x[0-9a-fA-F]+)\s*,\s*(0x[0-9a-fA-F]+)\s*\]/.exec(line);
    if (w) { if (w[1] !== 'be32') throw new Error(`"${cur.name}": only be32 words are supported (found ${w[1]})`); cur.words.push([Number(w[2]), Number(w[3])]); }
  }
  return all;
}
export function wordsWithOriginals(stockElf, entries, names = OFFLINE_PATCHES) {
  if (sha256(stockElf) !== STOCK_ELF_SHA256) throw new Error('the stock program is not the 01.02 build');
  const segs = loadSegments(stockElf), cur = Buffer.from(stockElf);
  return names.map((name) => {
    const e = entries.find((x) => x.name === name); if (!e) throw new Error(`patch "${name}" is not in the patch file`);
    if (!e.words.length) throw new Error(`patch "${name}" has no words`);
    return { name, words: e.words.map(([va, value]) => { const off = vaToOffset(segs, va), original = cur.readUInt32BE(off); cur.writeUInt32BE(value >>> 0, off); return [va, original, value >>> 0]; }) };
  });
}
