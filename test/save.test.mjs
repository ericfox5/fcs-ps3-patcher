import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Pfd, fileCipher, fileHashKey } from '../src/pfd.mjs';
import { makeConsoleRoster, readSfo } from '../src/roster.mjs';
import { readSaveFolder, writeConsoleRoster, findRosterSaves } from '../src/core.mjs';
import { P, have, json, saveKeys } from './inputs.mjs';

test('file cipher: block-wise, position dependent, round trip (no keys needed)', () => {
  const key = crypto.randomBytes(16), data = Buffer.alloc(64);
  const enc = fileCipher(key, data, true);
  assert.notDeepEqual(enc.subarray(0, 16), enc.subarray(16, 32));
  assert.ok(fileCipher(key, enc, false).equals(data));
  const one = Buffer.from(data); one[0] = 1;
  const e1 = fileCipher(key, one, true);
  assert.ok(!e1.subarray(0, 16).equals(enc.subarray(0, 16)) && e1.subarray(16).equals(enc.subarray(16)));
  assert.throws(() => fileCipher(key, Buffer.alloc(10), true));
  assert.deepEqual([...fileHashKey(Buffer.alloc(16, 0xaa))].map((v, i) => [1, 2, 5, 8].includes(i) ? v : 0), [0, 11, 15, 0, 0, 14, 0, 0, 10, ...Array(11).fill(0)]);
});

const roster = () => ({ 'USR-DATA': fs.readFileSync(path.join(P.rosterBuild, 'USR-DATA')), 'HED-DATA': fs.readFileSync(path.join(P.rosterBuild, 'HED-DATA')) });

test('a save the PS3 wrote: PFD verifies and its files decrypt to what pfdtool 0.2.3 gave', { skip: !have('saveKeys', 'consoleSave', 'consolePlain') }, () => {
  const f = readSaveFolder(P.consoleSave), pfd = new Pfd(f['PARAM.PFD'], saveKeys());
  assert.deepEqual(pfd.verify(), { top: true, bottom: true, badSignatures: [] });
  for (const n of ['USR-DATA', 'HED-DATA']) {
    assert.ok(pfd.fileHashOk(n, f[n]));
    assert.ok(pfd.decryptFile(n, f[n]).equals(fs.readFileSync(path.join(P.consolePlain, n))));
  }
  // re-signing without changes gives back the same file
  assert.ok(new Pfd(f['PARAM.PFD'], saveKeys()).resign().equals(f['PARAM.PFD']));
});

test('roster swap: our files decrypt to the FCS roster, the PFD verifies, PARAM.SFO and its entry untouched', { skip: !have('saveKeys', 'consoleSave', 'rosterBuild') }, () => {
  const f = readSaveFolder(P.consoleSave), r = makeConsoleRoster(f, roster(), saveKeys());
  assert.deepEqual(Object.keys(r.files).sort(), ['HED-DATA', 'PARAM.PFD', 'USR-DATA']);
  const pfd = new Pfd(r.files['PARAM.PFD'], saveKeys());
  assert.deepEqual(pfd.verify(), { top: true, bottom: true, badSignatures: [] });
  for (const n of ['USR-DATA', 'HED-DATA']) assert.ok(pfd.decryptFile(n, r.files[n]).equals(roster()[n]));
  assert.equal(r.files['HED-DATA'].length, 32);
  // only the two file entries, their bucket signatures and the hashes over them changed
  const a = new Pfd(f['PARAM.PFD'], saveKeys());
  for (const name of ['PARAM.SFO']) { const i = a.entry(name); assert.ok(a.b.subarray(a.entryOffset(i), a.entryOffset(i) + 0x110).equals(pfd.b.subarray(pfd.entryOffset(i), pfd.entryOffset(i) + 0x110))); }
  assert.ok(a.b.subarray(0, 0x20).equals(pfd.b.subarray(0, 0x20)));
  assert.equal(readSfo(f['PARAM.SFO']).SAVEDATA_DIRECTORY, 'BLUS31159-ROSTER-I');
});

test('roster swap refuses: an RPCS3 save, a damaged PFD, a file that does not match its PFD', { skip: !have('saveKeys', 'consoleSave', 'rosterBuild') }, () => {
  const f = readSaveFolder(P.consoleSave);
  const rpcs3 = { ...f, 'PARAM.SFO': fs.readFileSync(path.join(P.rosterBuild, 'PARAM.SFO')) };
  assert.throws(() => makeConsoleRoster(rpcs3, roster(), saveKeys()), /RPCS3/);
  const badPfd = Buffer.from(f['PARAM.PFD']); badPfd[0x300] ^= 1;
  assert.throws(() => makeConsoleRoster({ ...f, 'PARAM.PFD': badPfd }, roster(), saveKeys()), /does not check out/);
  const badUsr = Buffer.from(f['USR-DATA']); badUsr[1000] ^= 1;
  assert.throws(() => makeConsoleRoster({ ...f, 'USR-DATA': badUsr }, roster(), saveKeys()), /does not match/);
  const wrongKey = { ...saveKeys(), secureFileId: Buffer.alloc(16, 1) };
  assert.throws(() => makeConsoleRoster(f, roster(), wrongKey), /does not match|decrypt/);
});

test('roster in place on a "USB stick": backup first, then the three files; found by the drive scan', { skip: !have('saveKeys', 'consoleSave', 'rosterBuild', 'payload') }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fcs-usb-'));
  try {
    const dir = path.join(tmp, 'PS3', 'SAVEDATA', 'BLUS31159-ROSTER-I'); fs.mkdirSync(dir, { recursive: true });
    for (const n of fs.readdirSync(P.consoleSave)) fs.copyFileSync(path.join(P.consoleSave, n), path.join(dir, n));
    assert.deepEqual(findRosterSaves([tmp]), [dir]);
    const r = writeConsoleRoster(dir, json('payload'), path.join(tmp, 'backups'));
    for (const n of fs.readdirSync(P.consoleSave)) assert.ok(fs.readFileSync(path.join(r.backup, n)).equals(fs.readFileSync(path.join(P.consoleSave, n))));
    for (const n of ['PARAM.SFO', 'ICON0.PNG']) assert.ok(fs.readFileSync(path.join(dir, n)).equals(fs.readFileSync(path.join(P.consoleSave, n))));
    const pfd = new Pfd(fs.readFileSync(path.join(dir, 'PARAM.PFD')), saveKeys());
    assert.ok(pfd.decryptFile('USR-DATA', fs.readFileSync(path.join(dir, 'USR-DATA'))).equals(roster()['USR-DATA']));
    assert.deepEqual(fs.readdirSync(dir).sort(), fs.readdirSync(P.consoleSave).sort());
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
