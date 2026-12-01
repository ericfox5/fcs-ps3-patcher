// One-off: the save keys this tool needs, from pfdtool's config files (global.conf, games.conf as shipped with
// Bruteforce Save Data), into private/save-keys.json. The values are not printed. private/ is not in git.
//   node tools/import-save-keys.mjs <folder with global.conf and games.conf>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const dir = process.argv[2]; if (!dir) throw new Error('usage: node tools/import-save-keys.mjs <pfdtool folder>');
const g = fs.readFileSync(path.join(dir, 'global.conf'), 'latin1'), games = fs.readFileSync(path.join(dir, 'games.conf'), 'latin1');
const gv = (k, len) => { const m = new RegExp('^' + k + '=([0-9A-Fa-f]+)\s*$', 'm').exec(g); if (!m || m[1].length !== len * 2) throw new Error(k + ' missing'); return m[1].toLowerCase(); };
const sec = /\[([^\]]*BLUS31159[^\]]*)\]([^\[]*)/.exec(games); if (!sec) throw new Error('no BLUS31159 section in games.conf');
const sf = /^secure_file_id:\*=([0-9A-Fa-f]{32})\s*$/m.exec(sec[2]); if (!sf) throw new Error('no secure_file_id for BLUS31159');
const out = { note: 'PS3 save keys for NCAA Football 14 (BLUS31159) saves; private, never in git',
  sysconManagerKey: gv('syscon_manager_key', 16), keygenKey: gv('keygen_key', 20), secureFileId: sf[1].toLowerCase(), section: sec[1],
  sources: { globalConfSha256: crypto.createHash('sha256').update(g).digest('hex'), gamesConfSha256: crypto.createHash('sha256').update(games).digest('hex') } };
fs.writeFileSync('private/save-keys.json', JSON.stringify(out, null, 1), { flag: 'wx' });
console.log('wrote private/save-keys.json from section', sec[1], out.sources);
