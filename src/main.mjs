// FCS-PS3-Patcher.exe: the FCS mod's offline game patches for a real PS3 (HEN or CFW), made from the user's own
// EBOOT.BIN, plus the FCS 2026 90-man roster put into one of the user's own roster saves.
//   FCS-PS3-Patcher.exe                      asks for each step (double-click)
//   FCS-PS3-Patcher.exe <EBOOT.BIN> [<roster save folder>] [--yes]    (or drag them onto the exe)
//   FCS-PS3-Patcher.exe check <EBOOT.BIN>    only says what the file is
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import payload from '../generated/payload.json' with { type: 'json' };
import { identifyEboot, writePatchedEboot, writeConsoleRoster, findRosterSaves } from './core.mjs';

const args = process.argv.slice(2).filter((a) => a !== '--yes');
const yes = process.argv.includes('--yes');
const isSea = (() => { try { return require('node:sea').isSea(); } catch { return false; } })();
const here = isSea ? path.dirname(process.execPath) : process.cwd();
const say = (s = '') => console.log(s);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const lines = []; let waiting = null;
rl.on('line', (l) => { if (waiting) { const w = waiting; waiting = null; w(l); } else lines.push(l); });
rl.on('close', () => { if (waiting) { const w = waiting; waiting = null; w(null); } });
const ask = (q) => { process.stdout.write(q); return lines.length ? Promise.resolve(lines.shift()) : new Promise((r) => { waiting = r; }); };
const unquote = (s) => (s ?? '').trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').trim();
const rule = () => say('-'.repeat(78));

const WARNING = [
  'IMPORTANT',
  '- This patched game only runs on a PS3 with HEN or custom firmware (CFW).',
  '- With these patches on, roster saves and dynasties made WITHOUT them will not load correctly, and saves made',
  '  WITH them will not load correctly in the unpatched game (the same as the RPCS3 patches).',
  '- The online-only patches (league sign-in, 5 dynasties, generic opponents host) are NOT included.',
];

function intro() {
  say(`FCS mod PS3 patcher ${payload.version}  -  NCAA Football 14 (BLUS31159), update 01.02`);
  say('Fan project. Not affiliated with EA or the NCAA. No game files are included: it patches your own copy.');
  rule(); for (const l of WARNING) say(l); rule();
}

async function ebootStep(given) {
  say('STEP 1: the game program (EBOOT.BIN)');
  let p = given;
  if (!p && fs.existsSync(path.join(here, 'EBOOT.BIN'))) { p = path.join(here, 'EBOOT.BIN'); say(`Found ${p}`); }
  if (!p && !yes) {
    say('Copy EBOOT.BIN from your PS3 first: /dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN (see README).');
    p = unquote(await ask('Drag your EBOOT.BIN into this window and press Enter (or just Enter to skip): '));
  }
  if (!p) { say('Skipped.'); return null; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'EBOOT.BIN');
  if (!fs.existsSync(p)) { say(`Not found: ${p}`); return false; }
  try {
    const r = writePatchedEboot(p, payload);
    if (r.status === 'already') { say(r.message); say(`Nothing changed. ${r.target}`); return r; }
    say(`Done: ${payload.patches.length} patches (${r.words} words) applied and the program signed again.`);
    say(`  Patched:  ${r.target}`);
    say(`  Original: ${r.backup}  (keep it: this is how you undo)`);
    return r;
  } catch (e) { say(`NOT patched: ${e.message}`); return false; }
}

async function rosterStep(given) {
  say('STEP 2 (optional): the FCS 2026 90-man roster');
  let dir = given;
  if (!dir) {
    const found = findRosterSaves([here]);
    if (found.length === 1) { dir = found[0]; say(`Found roster save ${dir}`); if (!yes && !/^y/i.test((await ask('Put the FCS 2026 roster into this save? It replaces that roster. (y/N): ')) ?? '')) { say('Skipped.'); return null; } }
    else if (found.length > 1 && !yes) {
      found.forEach((f, i) => say(`  ${i + 1}. ${f}`));
      const n = Number(await ask('Which roster save gets the FCS 2026 roster? Number (Enter to skip): '));
      dir = found[n - 1];
    } else if (!yes) {
      say('To add the roster: in the game save a roster (any name), copy that save to a USB stick with the XMB');
      say('(Game > Saved Data Utility > Triangle > Copy), plug the stick into this PC (see README).');
      dir = unquote(await ask('Drag the roster save folder (BLUS31159-ROSTER-...) here and press Enter (or just Enter to skip): '));
    }
  }
  if (!dir) { say('Skipped.'); return null; }
  if (!fs.existsSync(path.join(dir, 'PARAM.PFD'))) { say(`Not a PS3 save folder (no PARAM.PFD): ${dir}`); return false; }
  try {
    const r = writeConsoleRoster(dir, payload, path.join(here, 'FCS-PS3-backups'));
    say(`Done: ${r.name} now holds the FCS 2026 roster (${payload.roster.label}).`);
    say(`  The save as it was: ${r.backup}`);
    return r;
  } catch (e) { say(`Roster NOT written: ${e.message}`); return false; }
}

function nextSteps(eboot, roster) {
  rule(); say('NEXT, ON THE PS3 (full guide: README)');
  let n = 1;
  if (eboot && eboot.status === 'patched') {
    say(`${n++}. Back up the PS3's own file: rename /dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN to EBOOT.BIN.original`);
    say('   (FTP with webMAN, or a file manager such as multiMAN / IRISMAN).');
    say(`${n++}. Copy the patched EBOOT.BIN into /dev_hdd0/game/BLUS31159/USRDIR/`);
  }
  if (roster) say(`${n++}. XMB > Game > Saved Data Utility (PS3) > USB device: copy ${roster.name} back to the PS3 (overwrite).`);
  if (eboot || roster) say(`${n++}. Start the game. Rosters > Load ${roster ? `"${roster.subtitle}"` : 'your 90-man roster'}, then start a new dynasty from it.`);
  say('UNDO: put EBOOT.BIN.original back as /dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN.');
  rule();
}

async function main() {
  if (args[0] === 'check') {
    const p = unquote(args[1]); if (!p) throw new Error('usage: check <EBOOT.BIN>');
    say(identifyEboot(fs.readFileSync(p), payload).message); return 0;
  }
  if (args[0] === 'version' || args[0] === '--version') { say(payload.version); return 0; }
  intro();
  let ebootArg = null, rosterArg = null;
  for (const a of args.map(unquote)) {
    if (fs.existsSync(a) && fs.statSync(a).isDirectory() && fs.existsSync(path.join(a, 'PARAM.PFD'))) rosterArg = a;
    else ebootArg = a;
  }
  const e = await ebootStep(ebootArg); rule();
  const r = await rosterStep(rosterArg);
  nextSteps(e, r);
  return e === false || r === false ? 1 : 0;
}

main().then(async (code) => {
  process.exitCode = code;
  if (!yes && process.stdin.isTTY) await ask('Press Enter to close.');
  rl.close();
}, async (e) => { console.error(e.message); process.exitCode = 1; if (!yes && process.stdin.isTTY) await ask('Press Enter to close.'); rl.close(); });
