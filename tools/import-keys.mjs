// One-off: turn a scetool data folder (keys with one APP revision 0004 record, ldr_curves) into private/self-keys.json.
// The values are not printed. private/ is not in git.
//   node tools/import-keys.mjs <scetool data folder>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const dir = process.argv[2]; if (!dir) throw new Error('usage: node tools/import-keys.mjs <scetool data folder>');
const text = fs.readFileSync(path.join(dir, 'keys'), 'utf8');
const rec = {}; for (const l of text.split(/\r?\n/)) { const m = /^(\w+)=(.*)$/.exec(l.trim()); if (m) rec[m[1]] = m[2].trim(); }
if (rec.self_type !== 'APP' || parseInt(rec.revision, 16) !== 4) throw new Error('expected the APP revision 0004 record');
const curves = fs.readFileSync(path.join(dir, 'ldr_curves'));
if (curves.length !== 7744) throw new Error('ldr_curves must be 7744 bytes');
const ctype = parseInt(rec.ctype, 16), c = Buffer.from(curves.subarray(ctype * 121, ctype * 121 + 121).map((x) => x ^ 0xff));
const hex = (a, b) => c.subarray(a, b).toString('hex');
const out = { note: 'SELF keys for APP key revision 0004 (firmware 3.42) and its loader curve; private, never in git',
  app04: { erk: rec.erk, riv: rec.riv, pub: rec.pub, priv: rec.priv.padStart(42, '0'), version: rec.version },
  curve: { index: ctype, p: hex(0, 20), a: hex(20, 40), b: hex(40, 60), n: hex(60, 81), gx: hex(81, 101), gy: hex(101, 121) },
  sources: { keysSha256: crypto.createHash('sha256').update(text).digest('hex'), ldrCurvesSha256: crypto.createHash('sha256').update(curves).digest('hex') } };
fs.mkdirSync('private', { recursive: true });
fs.writeFileSync('private/self-keys.json', JSON.stringify(out, null, 1), { flag: 'wx' });
console.log('wrote private/self-keys.json; curve', ctype, 'sources', out.sources);
