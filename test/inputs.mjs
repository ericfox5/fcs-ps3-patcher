// Where the tests find files that are not in git (game files and keys stay on the builder's PC). Tests that need a
// missing file are skipped, not failed. Override any path with an environment variable.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const blaze = path.join(root, '..', 'football-sim-project', 'spike', 'blaze');
export const P = {
  root,
  stockSelf: process.env.FCS_STOCK_SELF ?? path.join(blaze, 'private', 'console-backup-2026-11-03-np-test', 'EBOOT.BIN'),
  stockElf: process.env.FCS_STOCK_ELF ?? path.join(blaze, 'private', 'EBOOT.elf'),
  discSelf: process.env.FCS_DISC_SELF ?? path.join(blaze, 'private', 'mounted-disc-eboot-recheck.bin'),
  consoleSelf: path.join(blaze, 'private', 'console-sync-2026-11-17', 'BLUS31159-cloud-efox-all-patches.BIN'),
  reference: path.join(root, 'private', 'reference', 'offline-ps3-eboot.elf'),
  selfKeys: path.join(root, 'private', 'self-keys.json'),
  saveKeys: path.join(root, 'private', 'save-keys.json'),
  payload: path.join(root, 'generated', 'payload.json'),
  // a roster save the console wrote, and the same files decrypted by pfdtool 0.2.3
  consoleSave: path.join(blaze, 'private', 'console-sync-2026-11-17', 'console-roster-I'),
  consolePlain: path.join(blaze, 'private', 'console-sync-2026-11-17', 'console-plain'),
  rosterBuild: path.join(root, 'private', 'roster'),
};
export const have = (...names) => names.every((n) => fs.existsSync(P[n]));
export const json = (n) => JSON.parse(fs.readFileSync(P[n], 'utf8'));
export const saveKeys = () => { const k = json('saveKeys'); return { sysconManagerKey: Buffer.from(k.sysconManagerKey, 'hex'), keygenKey: Buffer.from(k.keygenKey, 'hex'), secureFileId: Buffer.from(k.secureFileId, 'hex') }; };
