// Verification (b): our patched program vs the program inside the EBOOT installed on the test PS3 on 2026-11-17
// (decrypted by the tool's own reader). Prints where they differ, grouped. No key material printed.
//   node tools/compare-console.mjs <our EBOOT.BIN> <console EBOOT.BIN> <adapter manifest.json>
import fs from 'node:fs';
import { decryptSelf, decryptHeader, verifySignature } from '../src/self.mjs';
import { loadSegments } from '../src/patch.mjs';
const K = JSON.parse(fs.readFileSync(new URL('../private/self-keys.json', import.meta.url)));
const [oursP, consoleP, manifestP] = process.argv.slice(2);
const ours = fs.readFileSync(oursP), cons = fs.readFileSync(consoleP);
for (const [n, b] of [['ours', ours], ['console', cons]]) {
  const d = decryptHeader(b, K.app04), i = d.info;
  console.log(n, { size: b.length, keyRevision: i.header.keyRevision, headerLength: i.header.headerLength, metaOffset: i.header.metaOffset, sections: d.metadataHeader.sectionCount, keys: d.metadataHeader.keyCount, sigAt: d.metadataHeader.sigInputLength, authId: i.app.authId.toString(16), selfType: i.app.selfType, signatureValid: verifySignature(b, K.app04, K.curve),
    layout: d.sections.map((s) => `${s.type}/${s.index}:${s.compressed === 2 ? 'z' : '-'}${s.encrypted === 3 ? 'e' : '-'}`).join(' ') });
}
const a = decryptSelf(ours, K.app04).elf, b = decryptSelf(cons, K.app04).elf;
const m = JSON.parse(fs.readFileSync(manifestP, 'utf8'));
const segsOf = (elf) => { const s = loadSegments(elf).find((x) => x.va <= 0x341460 && 0x341460 < x.va + x.size); return s.va - s.offset; };
const inAdapter = (o) => m.adapterRanges.some((r) => o >= r.offset && o < r.offset + r.length);
const online = new Map(m.writes.map((w) => [w.offset, w.reason]));
// the five-dynasty word is part of the adapter's baseline, so the manifest lists it among the baseline words, not its writes
online.set(0x341460 - segsOf(a), 'Online Dynasty: commissioner of up to 5 dynasties');
const segs = loadSegments(a);
const va = (o) => { const s = segs.find((s) => o >= s.offset && o < s.offset + s.size); return s ? '0x' + (s.va + o - s.offset).toString(16) : 'file 0x' + o.toString(16); };
const groups = {}; let other = [];
if (a.length !== b.length) throw new Error('sizes differ');
for (let o = 0; o < a.length; o += 4) {
  if (a.readUInt32BE(o) === b.readUInt32BE(o)) continue;
  if (inAdapter(o) || inAdapter(o + 1) || inAdapter(o + 2) || inAdapter(o + 3)) { groups['no-PSN adapter / league sign-in (hooks, code cave, headers)'] = (groups['no-PSN adapter / league sign-in (hooks, code cave, headers)'] ?? 0) + 1; continue; }
  const r = online.get(o);
  if (r) { const k = r.replace(/ \(after.*$/, ''); groups[k] = (groups[k] ?? 0) + 1; continue; }
  other.push(va(o));
}
console.log('words that differ, by cause:', groups);
console.log('unexplained differences:', other.length ? other : 'none');
