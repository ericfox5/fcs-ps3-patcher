// Builds dist/FCS-PS3-Patcher.exe (Node single executable) from inputs that are not in git (see README):
//   private/rpcs3-patches.yml      the FCS mod's RPCS3 patch file (the words of the 8 offline entries are taken from it)
//   private/self-keys.json         APP key revision 0004 + its loader curve (tools/import-keys.mjs)
//   private/save-keys.json         save keys for BLUS31159 (tools/import-save-keys.mjs)
//   private/roster/                the FCS 2026 roster save (USR-DATA, HED-DATA)
//   --stock <EBOOT.elf>            the decrypted stock 01.02 program, only to read each patch word's original value
//   npm run build -- [--stock <file>] [--version 1.0.0] [--no-exe]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { parsePatchYml, wordsWithOriginals, applyPatches, sha256, OFFLINE_PATCHES } from './src/patch.mjs';
import { writeChecksum } from './checksum.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const run = (cmd, a) => { const r = spawnSync(cmd, a, { cwd: root, stdio: 'inherit' }); if (r.status !== 0) throw new Error(`${cmd} ${a.join(' ')} failed`); };
const priv = (...p) => path.join(root, 'private', ...p);

const version = opt('version', JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
const stockPath = opt('stock', path.join(root, '..', 'football-sim-project', 'spike', 'blaze', 'private', 'EBOOT.elf'));
const stock = fs.readFileSync(stockPath);
const yml = fs.readFileSync(opt('patches', priv('rpcs3-patches.yml')), 'utf8');
const patches = wordsWithOriginals(stock, parsePatchYml(yml), OFFLINE_PATCHES);
const { elf: patched, words } = applyPatches(stock, patches);
const patchedElfSha256 = sha256(patched);
// the existing tool's build of the same patches (spike/blaze/tools/ps3-eboot.mjs, offline flags), when present
const ref = priv('reference', 'offline-ps3-eboot.elf');
if (fs.existsSync(ref) && !fs.readFileSync(ref).equals(patched)) throw new Error('the patched program differs from ps3-eboot.mjs\'s offline build');
console.log(`patches: ${patches.length} entries, ${words} words; patched program ${patchedElfSha256}${fs.existsSync(ref) ? ' (= ps3-eboot.mjs offline build)' : ''}`);

const selfKeys = JSON.parse(fs.readFileSync(priv('self-keys.json'), 'utf8'));
const saveKeys = JSON.parse(fs.readFileSync(priv('save-keys.json'), 'utf8'));
const rosterFiles = {};
for (const n of ['USR-DATA', 'HED-DATA']) rosterFiles[n] = fs.readFileSync(priv('roster', n)).toString('base64');
if (Buffer.from(rosterFiles['USR-DATA'], 'base64').length !== 0x1c0000) throw new Error('USR-DATA is not a 90-man roster (0x1c0000 bytes)');
const payload = {
  version, builtAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
  patches: patches.map((p) => ({ name: p.name, words: p.words })), patchedElfSha256,
  // SHA-256 of the disc's own EBOOT.BIN (01.00), only to name it when someone picks it
  // (the copy read from a PS3's mounted BLUS31159 disc folder, key revision 0x1c, 12,985,984 bytes)
  discSelfSha256: ['27fb330ac0134ed94ae3a7eb4f0096fc398e8752ed6d23ee41b32aa3cefe117a'],
  selfKeys: { app04: { erk: selfKeys.app04.erk, riv: selfKeys.app04.riv, pub: selfKeys.app04.pub, priv: selfKeys.app04.priv }, curve: selfKeys.curve },
  saveKeys: { sysconManagerKey: saveKeys.sysconManagerKey, keygenKey: saveKeys.keygenKey, secureFileId: saveKeys.secureFileId },
  roster: { label: opt('roster-label', 'FCS 2026, up to 90 players per team'), files: rosterFiles, sha256: Object.fromEntries(Object.entries(rosterFiles).map(([n, b]) => [n, sha256(Buffer.from(b, 'base64'))])) },
};
fs.mkdirSync(path.join(root, 'generated'), { recursive: true });
fs.writeFileSync(path.join(root, 'generated', 'payload.json'), JSON.stringify(payload));

const dist = path.join(root, 'dist'); fs.mkdirSync(dist, { recursive: true });
const bundle = path.join(dist, 'fcs-ps3-patcher.cjs');
await build({ entryPoints: [path.join(root, 'src', 'main.mjs')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, logLevel: 'warning', legalComments: 'none' });
console.log(`bundle: ${bundle} (${(fs.statSync(bundle).size / 1024).toFixed(0)} KB)`);
if (args.includes('--no-exe')) process.exit(0);

const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const seaCfg = path.join(dist, 'sea-config.json'), blob = path.join(dist, 'sea-prep.blob');
fs.writeFileSync(seaCfg, JSON.stringify({ main: rel(bundle), output: rel(blob), disableExperimentalSEAWarning: true }));
run(process.execPath, ['--experimental-sea-config', seaCfg]);
const exe = path.join(dist, 'FCS-PS3-Patcher.exe');
fs.copyFileSync(process.execPath, exe);
run(process.execPath, [path.join(root, 'node_modules', 'postject', 'dist', 'cli.js'), exe, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2']);
fs.rmSync(blob); fs.rmSync(seaCfg);
const sum = writeChecksum(exe);
console.log(`exe: ${exe} (${(fs.statSync(exe).size / 1048576).toFixed(1)} MB); sha256 ${sum.sha256}`);
