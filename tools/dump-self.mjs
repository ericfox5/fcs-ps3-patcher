// Prints a SELF's layout (no key material): node tools/dump-self.mjs FILE...
import fs from 'node:fs';
import crypto from 'node:crypto';
import { decryptHeader, decryptSelf, verifySignature } from '../src/self.mjs';
const K = JSON.parse(fs.readFileSync(new URL('../private/self-keys.json', import.meta.url)));
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f), d = decryptHeader(b, K.app04);
  console.log('==', f, b.length, crypto.createHash('sha256').update(b).digest('hex').slice(0, 16));
  console.log('header', d.info.header, 'shdr@', d.info.ext.shdr, 'meta', d.metadataHeader, 'keysAt', d.keysAt, 'plainLen', d.plain.length);
  for (const s of d.sections) console.log('  sec', JSON.stringify(s));
  console.log('  sectionInfo', JSON.stringify(d.info.sectionInfo));
  console.log('  phdrs', JSON.stringify(d.info.phdrs));
  const tail = d.plain.subarray(d.metadataHeader.sigInputLength); console.log('  sig area len', tail.length, 'after sig42:', tail.subarray(42).toString('hex'));
  console.log('  elf', d.info.elf);
  const { elf } = decryptSelf(b, K.app04);
  console.log('  ELF', elf.length, crypto.createHash('sha256').update(elf).digest('hex'), 'sha1', crypto.createHash('sha1').update(elf).digest('hex'));
  console.log('  signature ok:', verifySignature(b, K.app04, K.curve));
}
