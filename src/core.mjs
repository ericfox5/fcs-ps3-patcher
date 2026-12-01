// What the tool does, without the console prompts (main.mjs asks, this module checks and writes).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseSelf, decryptSelf, encryptSelf, verifySignature, checkKeyPair } from './self.mjs';
import { applyPatches, sha256, STOCK_ELF_SHA256 } from './patch.mjs';
import { makeConsoleRoster, ROSTER_FILES } from './roster.mjs';

export const hex = (s) => Buffer.from(s, 'hex');
export function saveKeys(p) { return { sysconManagerKey: hex(p.saveKeys.sysconManagerKey), keygenKey: hex(p.saveKeys.keygenKey), secureFileId: hex(p.saveKeys.secureFileId) }; }

// ---- EBOOT
// what a given EBOOT.BIN is: { kind: 'stock' | 'patched' | 'other' | 'disc' | 'wrong-key' | 'not-self', elf?, message }
export function identifyEboot(self, payload) {
  let info;
  try { info = parseSelf(self); } catch { return { kind: 'not-self', message: 'This is not a PS3 program file (EBOOT.BIN).' }; }
  if (payload.discSelfSha256.includes(sha256(self)))
    return { kind: 'disc', message: 'This is the EBOOT.BIN from the game disc (version 01.00, PS3_GAME\\USRDIR). The game runs the 01.02 update\'s EBOOT.BIN instead: copy /dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN from the PS3.' };
  if (info.header.keyRevision !== 4)
    return { kind: 'wrong-key', message: `This EBOOT.BIN is not NCAA Football 14's 01.02 update (key revision ${info.header.keyRevision}, the update uses 4). If it came from PS3_GAME\\USRDIR (disc or GAMES folder), that is the 01.00 program: copy /dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN instead.` };
  let elf;
  try { elf = decryptSelf(self, payload.selfKeys.app04).elf; } catch (e) { return { kind: 'other', message: `This EBOOT.BIN could not be read (${e.message}).` }; }
  const h = sha256(elf);
  if (h === STOCK_ELF_SHA256) return { kind: 'stock', elf, message: 'NCAA Football 14 update 01.02, unmodified.' };
  if (h === payload.patchedElfSha256) return { kind: 'patched', elf, message: 'This EBOOT.BIN already has the FCS mod patches from this tool.' };
  return { kind: 'other', elf, message: `This EBOOT.BIN is not the unmodified 01.02 program (it was changed by another mod or tool; program SHA-256 ${h.slice(0, 16)}...). Use the original 01.02 EBOOT.BIN (an EBOOT.BIN.original or a backup) or reinstall update 1.02.` };
}

// stock SELF in -> patched SELF out, every step checked; nothing is written here
export function patchEboot(self, payload) {
  const id = identifyEboot(self, payload);
  if (id.kind !== 'stock') throw new Error(id.message);
  const { app04 } = payload.selfKeys, curve = payload.selfKeys.curve;
  if (!checkKeyPair(curve, app04)) throw new Error('internal: the signing key does not match its public key');
  const { elf: patched, words } = applyPatches(id.elf, payload.patches);
  if (sha256(patched) !== payload.patchedElfSha256) throw new Error('internal: the patched program is not the expected build');
  const out = encryptSelf(self, patched, app04, curve);
  // read our own output back the way the console will: signature, then every block's hash, decrypted ELF
  if (!verifySignature(out, app04, curve)) throw new Error('internal: the new EBOOT.BIN signature does not verify');
  if (!decryptSelf(out, app04).elf.equals(patched)) throw new Error('internal: the new EBOOT.BIN does not decrypt back to the patched program');
  return { self: out, elf: patched, words };
}

// writes <dir>/EBOOT.BIN (patched) and keeps the original as <dir>/EBOOT.BIN.original
export function writePatchedEboot(inputPath, payload) {
  const dir = path.dirname(path.resolve(inputPath)), target = path.join(dir, 'EBOOT.BIN'), backup = path.join(dir, 'EBOOT.BIN.original');
  let self = fs.readFileSync(inputPath), id = identifyEboot(self, payload);
  if (id.kind === 'patched' && fs.existsSync(backup)) {
    const b = identifyEboot(fs.readFileSync(backup), payload);
    if (b.kind === 'stock') return { status: 'already', target, backup, message: id.message };
  }
  if (id.kind === 'patched') return { status: 'already', target, backup: null, message: id.message };
  if (id.kind !== 'stock') throw new Error(id.message);
  if (fs.existsSync(backup)) {
    const b = fs.readFileSync(backup);
    if (!b.equals(self) && identifyEboot(b, payload).kind !== 'stock') throw new Error(`${backup} already exists and is not the original 01.02 EBOOT.BIN. Move it somewhere else and run this again.`);
  }
  if (path.resolve(inputPath) !== target && path.resolve(inputPath) !== backup && fs.existsSync(target) && !['stock', 'patched'].includes(identifyEboot(fs.readFileSync(target), payload).kind))
    throw new Error(`${target} already exists and is another file. Move it somewhere else and run this again.`);
  const r = patchEboot(self, payload);
  if (!fs.existsSync(backup)) fs.writeFileSync(backup, self, { flag: 'wx' });
  if (!fs.readFileSync(backup).equals(self) && identifyEboot(fs.readFileSync(backup), payload).kind !== 'stock') throw new Error('could not keep a copy of the original EBOOT.BIN');
  const tmp = target + '.new';
  fs.writeFileSync(tmp, r.self);
  if (!fs.readFileSync(tmp).equals(r.self)) throw new Error('the new EBOOT.BIN did not write correctly (disk full?)');
  fs.renameSync(tmp, target);
  return { status: 'patched', target, backup, words: r.words, sha256: sha256(r.self), size: r.self.length };
}

// ---- roster save
export function readSaveFolder(dir) {
  const files = {};
  for (const n of fs.readdirSync(dir)) { const p = path.join(dir, n); if (fs.statSync(p).isFile()) files[n] = fs.readFileSync(p); }
  return files;
}
export function rosterPlain(payload) { return Object.fromEntries(ROSTER_FILES.map((n) => [n, Buffer.from(payload.roster.files[n], 'base64')])); }

// swaps the FCS roster into the save folder in place; the folder as it was goes to backupRoot/<stamp>/<name> first
export function writeConsoleRoster(dir, payload, backupRoot) {
  const files = readSaveFolder(dir);
  const r = makeConsoleRoster(files, rosterPlain(payload), saveKeys(payload));
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`;
  const backup = path.join(backupRoot, stamp, path.basename(dir));
  fs.mkdirSync(backup, { recursive: true });
  for (const [n, b] of Object.entries(files)) { fs.writeFileSync(path.join(backup, n), b, { flag: 'wx' }); if (!fs.readFileSync(path.join(backup, n)).equals(b)) throw new Error('backup copy failed'); }
  for (const [n, b] of Object.entries(r.files)) { const tmp = path.join(dir, n + '.new'); fs.writeFileSync(tmp, b); fs.renameSync(tmp, path.join(dir, n)); }
  for (const [n, b] of Object.entries(r.files)) if (!fs.readFileSync(path.join(dir, n)).equals(b)) throw new Error(`${n} did not write correctly; the original is in ${backup}`);
  return { name: r.sfo.SAVEDATA_DIRECTORY, subtitle: r.sfo.SUB_TITLE, backup };
}

// roster saves on USB sticks / card readers (X:\PS3\SAVEDATA\BLUS31159-ROSTER-*) and next to the tool
export function findRosterSaves(extraDirs = []) {
  const roots = [];
  if (process.platform === 'win32') for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ') roots.push(`${l}:\\PS3\\SAVEDATA`);
  for (const d of extraDirs) { roots.push(d); roots.push(path.join(d, 'PS3', 'SAVEDATA')); }
  const out = [];
  for (const r of roots) {
    let names; try { names = fs.readdirSync(r); } catch { continue; }
    for (const n of names) if (/^BLUS31159-ROSTER/i.test(n) && fs.existsSync(path.join(r, n, 'PARAM.PFD'))) out.push(path.join(r, n));
  }
  return [...new Set(out.map((p) => path.resolve(p)))];
}

export const digest = (b) => crypto.createHash('sha256').update(b).digest('hex');
