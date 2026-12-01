// The FCS 2026 roster as a console save: the user's own NCAA Football 14 roster save (copied off the PS3 to a USB
// stick with the XMB) keeps its PARAM.SFO and its PARAM.PFD, so every console- and account-bound hash stays the
// console's own; only USR-DATA (the roster) and HED-DATA are swapped for the FCS roster's, encrypted with the save's
// own file keys, and the PFD is signed again. The XMB then copies the folder back like any save of that user.
import { Pfd } from './pfd.mjs';

export const ROSTER_FILES = ['USR-DATA', 'HED-DATA'];

// PARAM.SFO (little endian): the strings this tool looks at
export function readSfo(b) {
  if (b.length < 20 || b.readUInt32BE(0) !== 0x00505346) throw new Error('PARAM.SFO is not a PS3 parameter file');
  const kt = b.readUInt32LE(8), dt = b.readUInt32LE(12), n = b.readUInt32LE(16), out = {};
  for (let i = 0; i < n; i++) {
    const o = 20 + i * 16, ko = b.readUInt16LE(o), fmt = b.readUInt16LE(o + 2), len = b.readUInt32LE(o + 4), doff = b.readUInt32LE(o + 12);
    const key = b.toString('latin1', kt + ko, b.indexOf(0, kt + ko));
    const d = b.subarray(dt + doff, dt + doff + len);
    out[key] = fmt === 0x0404 ? d.readUInt32LE(0) : fmt === 0x0204 ? d.toString('utf8').replace(/\0+$/, '') : d;
  }
  return out;
}

// files: { 'PARAM.SFO', 'PARAM.PFD', 'USR-DATA', 'HED-DATA' } from the user's save; roster: plain { 'USR-DATA', 'HED-DATA' }
// returns { files: { 'PARAM.PFD', 'USR-DATA', 'HED-DATA' } to write, sfo, before: { plain USR-DATA size } }
export function makeConsoleRoster(files, roster, keys) {
  for (const n of ['PARAM.SFO', 'PARAM.PFD', ...ROSTER_FILES]) if (!files[n]) throw new Error(`the save folder has no ${n}`);
  const sfo = readSfo(files['PARAM.SFO']);
  const dir = String(sfo.SAVEDATA_DIRECTORY || '');
  if (!dir.startsWith('BLUS31159-')) throw new Error(`this is not an NCAA Football 14 (BLUS31159) save (${dir || 'no save name'})`);
  if (!/^BLUS31159-ROSTER/.test(dir)) throw new Error(`${dir} is not a roster save. Save a roster in the game first (it is named BLUS31159-ROSTER-...)`);
  if (sfo.RPCS3_BLIST !== undefined) throw new Error('this save was made by RPCS3, not by a PS3. Copy a roster save from your PS3 (see the guide)');
  const pfd = new Pfd(files['PARAM.PFD'], keys);
  const v = pfd.verify();
  if (!v.top || !v.bottom || v.badSignatures.length) throw new Error('the save\'s PARAM.PFD does not check out (damaged or not made by a PS3)');
  if (!pfd.entries().has('PARAM.SFO')) throw new Error('the save\'s PARAM.PFD lists no PARAM.SFO');
  for (const n of ROSTER_FILES) if (!pfd.fileHashOk(n, files[n])) throw new Error(`${n} does not match the save's PARAM.PFD (damaged copy?)`);
  // proves the game key: the roster file is a database ("DB" header) once decrypted
  const before = pfd.decryptFile('USR-DATA', files['USR-DATA']);
  if (before.toString('latin1', 0, 2) !== 'DB') throw new Error('USR-DATA does not decrypt to a roster database (wrong game key?)');
  const out = {};
  for (const n of ROSTER_FILES) out[n] = pfd.replaceFile(n, roster[n]);
  out['PARAM.PFD'] = pfd.resign();
  // read back what will be written
  const check = new Pfd(out['PARAM.PFD'], keys), cv = check.verify();
  if (!cv.top || !cv.bottom || cv.badSignatures.length) throw new Error('internal check failed: the new PARAM.PFD does not verify');
  for (const n of ROSTER_FILES) {
    if (!check.fileHashOk(n, out[n])) throw new Error(`internal check failed: ${n} hash`);
    if (!check.decryptFile(n, out[n]).equals(roster[n])) throw new Error(`internal check failed: ${n} does not decrypt back`);
  }
  // the PARAM.SFO entry (and with it every console/account hash) is unchanged
  const a = new Pfd(files['PARAM.PFD'], keys), i = a.entry('PARAM.SFO');
  if (!a.b.subarray(a.entryOffset(i), a.entryOffset(i) + 0x110).equals(check.b.subarray(check.entryOffset(i), check.entryOffset(i) + 0x110))) throw new Error('internal check failed: PARAM.SFO entry changed');
  return { files: out, sfo, before: { size: before.length } };
}
