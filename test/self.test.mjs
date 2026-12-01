import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseSelf, decryptSelf, decryptHeader, encryptSelf, verifySignature, checkKeyPair, ecdsaSign, ecdsaVerify } from '../src/self.mjs';
import { applyPatches, parsePatchYml, wordsWithOriginals, sha256, STOCK_ELF_SHA256, OFFLINE_PATCHES } from '../src/patch.mjs';
import { identifyEboot, patchEboot, writePatchedEboot } from '../src/core.mjs';
import { P, have, json } from './inputs.mjs';

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const keys = () => json('selfKeys');

test('signing key pair and ECDSA round trip', { skip: !have('selfKeys') }, () => {
  const k = keys();
  assert.ok(checkKeyPair(k.curve, k.app04));
  const d = crypto.createHash('sha1').update('fcs').digest();
  const sig = ecdsaSign(k.curve, k.app04.priv, d);
  assert.equal(sig.length, 42);
  assert.ok(ecdsaVerify(k.curve, k.app04.pub, d, sig));
  assert.ok(!ecdsaVerify(k.curve, k.app04.pub, crypto.createHash('sha1').update('fcs!').digest(), sig));
});

test('the stock 01.02 EBOOT decrypts to the known program, and its own signature verifies', { skip: !have('selfKeys', 'stockSelf') }, () => {
  const self = fs.readFileSync(P.stockSelf), k = keys();
  assert.equal(sha(self), '0fe9530fc77c7980e54a4d3c942c59d3b9130a1e80e27a6929b9e3a6f6b74e5a');
  assert.equal(sha(decryptSelf(self, k.app04).elf), STOCK_ELF_SHA256);
  assert.ok(verifySignature(self, k.app04, k.curve));
});

test('the patch file\'s 8 offline entries give the same program as ps3-eboot.mjs with the offline flags', { skip: !have('stockElf', 'reference') }, () => {
  const stock = fs.readFileSync(P.stockElf);
  const yml = fs.readFileSync(path.join(P.root, 'private', 'rpcs3-patches.yml'), 'utf8');
  const entries = parsePatchYml(yml);
  assert.ok(entries.some((e) => e.name === 'Online Dynasty: commissioner of up to 5 dynasties'));
  const patches = wordsWithOriginals(stock, entries, OFFLINE_PATCHES);
  assert.deepEqual(patches.map((p) => p.name), OFFLINE_PATCHES);
  assert.ok(!patches.some((p) => /commissioner|generic opponents host/i.test(p.name)));
  const { elf, words } = applyPatches(stock, patches);
  assert.equal(words, 1017);
  assert.ok(elf.equals(fs.readFileSync(P.reference)));
});

test('patching refuses a program whose words are not the expected ones, and writes nothing then', { skip: !have('stockElf', 'payload') }, () => {
  const stock = fs.readFileSync(P.stockElf), p = json('payload');
  assert.throws(() => applyPatches(Buffer.concat([stock.subarray(0, 100), Buffer.from([stock[100] ^ 1]), stock.subarray(101)]), p.patches), /not the unmodified/);
  const bad = structuredClone(p.patches); bad[2].words[5][1] ^= 1;
  assert.throws(() => applyPatches(stock, bad), /expected .* at 0x/);
});

test('sign: the new EBOOT keeps the original layout, verifies, decrypts to the patched program; tampering is caught', { skip: !have('selfKeys', 'stockSelf', 'payload') }, () => {
  const self = fs.readFileSync(P.stockSelf), p = json('payload'), k = keys();
  const r = patchEboot(self, p);
  assert.equal(sha(r.elf), p.patchedElfSha256);
  const a = decryptHeader(self, k.app04), b = decryptHeader(r.self, k.app04);
  assert.equal(b.info.header.keyRevision, 4);
  assert.deepEqual(b.sections.map((s) => [s.type, s.index, s.hashed, s.encrypted, s.compressed, s.keyIndex, s.ivIndex, s.sha1Index]),
    a.sections.map((s) => [s.type, s.index, s.hashed, s.encrypted, s.compressed, s.keyIndex, s.ivIndex, s.sha1Index]));
  // everything before the metadata (SCE/app/ELF/program headers, control info) is the original's except offsets and the ELF digest
  assert.ok(r.self.subarray(0x70, 0x290).equals(self.subarray(0x70, 0x290)));
  assert.ok(verifySignature(r.self, k.app04, k.curve));
  assert.ok(decryptSelf(r.self, k.app04).elf.equals(r.elf));
  // the ELF digest in the control info is the patched program's
  const c = parseSelf(r.self).ext.control;
  assert.equal(r.self.subarray(c + 0x30 + 0x24, c + 0x30 + 0x38).toString('hex'), crypto.createHash('sha1').update(r.elf).digest('hex'));
  const flipData = Buffer.from(r.self); flipData[flipData.length - 5000] ^= 1;
  assert.throws(() => decryptSelf(flipData, k.app04), /fails its hash|invalid|incorrect|inflat/i);
  const flipHeader = Buffer.from(r.self); flipHeader[0x100] ^= 1;
  assert.equal(verifySignature(flipHeader, k.app04, k.curve), false);
  // two runs give different keys (fresh randomness) but the same program
  const r2 = patchEboot(self, p);
  assert.ok(!r2.self.equals(r.self));
  assert.ok(decryptSelf(r2.self, k.app04).elf.equals(r.elf));
});

test('identify: stock, patched, disc, someone else\'s build, not an EBOOT', { skip: !have('selfKeys', 'stockSelf', 'payload') }, () => {
  const p = json('payload'), self = fs.readFileSync(P.stockSelf);
  assert.equal(identifyEboot(self, p).kind, 'stock');
  assert.equal(identifyEboot(patchEboot(self, p).self, p).kind, 'patched');
  assert.equal(identifyEboot(Buffer.from('hello world'.repeat(100)), p).kind, 'not-self');
  if (have('discSelf')) assert.equal(identifyEboot(fs.readFileSync(P.discSelf), p).kind, 'disc');
  if (have('consoleSelf')) { const id = identifyEboot(fs.readFileSync(P.consoleSelf), p); assert.equal(id.kind, 'other'); assert.throws(() => patchEboot(fs.readFileSync(P.consoleSelf), p), /not the unmodified/); }
});

test('files: EBOOT.BIN patched in place, EBOOT.BIN.original kept, a second run changes nothing', { skip: !have('selfKeys', 'stockSelf', 'payload') }, () => {
  const p = json('payload'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcs-ps3-'));
  try {
    const self = fs.readFileSync(P.stockSelf); fs.writeFileSync(path.join(dir, 'EBOOT.BIN'), self);
    const r = writePatchedEboot(path.join(dir, 'EBOOT.BIN'), p);
    assert.equal(r.status, 'patched');
    assert.ok(fs.readFileSync(path.join(dir, 'EBOOT.BIN.original')).equals(self));
    assert.equal(identifyEboot(fs.readFileSync(path.join(dir, 'EBOOT.BIN')), p).kind, 'patched');
    const before = fs.readFileSync(path.join(dir, 'EBOOT.BIN'));
    assert.equal(writePatchedEboot(path.join(dir, 'EBOOT.BIN'), p).status, 'already');
    assert.ok(fs.readFileSync(path.join(dir, 'EBOOT.BIN')).equals(before));
    // the backup is used as the source when the user points at it
    assert.equal(writePatchedEboot(path.join(dir, 'EBOOT.BIN.original'), p).status, 'patched');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['EBOOT.BIN', 'EBOOT.BIN.original']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
