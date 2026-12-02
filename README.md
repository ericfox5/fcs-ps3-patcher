# FCS mod PS3 patcher

Puts the [FCS mod](https://fcs-mod.online)'s game patches and its 90-man FCS 2026 roster on a **real PS3** running
**HEN or custom firmware (CFW)**. It works on your own files: you copy the game program (`EBOOT.BIN`) and a roster
save off your PS3, the patcher changes them on your PC, and you copy them back. No game files come with it.

Fan project. Not affiliated with EA, the NCAA, or the schools.

What it adds (the same patches as the FCS mod on RPCS3, without the online-league ones):

- 90-man rosters (100-player roster slots, the player table, dynasty capacity and offseason fixes)
- jersey **#0**, and any jersey number (0-99) in Create-a-Player and Edit Player
- the preseason All-Conference crash fix and the long snapper recruiting fix
- optional: the FCS 2026 roster, up to 90 players per team

> **Important**
> - Only for a PS3 with **HEN or CFW**. A normal PS3 will not start the patched game.
> - With these patches on, roster saves and dynasties made **without** them will not load correctly, and saves made
>   **with** them will not load correctly without the patches. Same as on RPCS3.

## What you need

- NCAA Football 14 (BLUS31159) on the PS3 with the **1.02 update** installed, and the FCS mod's files on the PS3.
- A Windows PC.
- A way to move files: **FTP** (webMAN MOD has an FTP server) or a **USB stick** (FAT32).

## Which EBOOT.BIN

The game runs the **update's** program: `/dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN`. This is true for a disc and for a
game folder on the hard drive (`/dev_hdd0/GAMES/...`). The `EBOOT.BIN` inside `PS3_GAME/USRDIR` is the disc's 1.00
program, which the game does not use once the update is installed. The patcher only accepts the 1.02 one and tells
you if you picked another file.

## 1. Copy EBOOT.BIN to your PC

**With FTP (webMAN MOD):** find the PS3's IP address (XMB > Settings > Network Settings > Settings and Connection
Status List). On the PC, open FileZilla (or File Explorer) and connect to `ftp://<PS3 IP>/` (no user name, no
password). Go to `/dev_hdd0/game/BLUS31159/USRDIR/` and copy `EBOOT.BIN` into the folder with the patcher.

**With a USB stick:** with a PS3 file manager (multiMAN, IRISMAN, or webMAN MOD's file manager), copy
`/dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN` to the stick (`/dev_usb000/`), then onto your PC next to the patcher.

## 2. Copy a roster save to a USB stick (only for the FCS 2026 roster)

1. In the game, save a roster under a new name (any roster; it gets replaced). Quit the game.
2. XMB > Game > Saved Data Utility (PS3) > pick that NCAA Football 14 roster save > Triangle > **Copy** > USB device.
3. Plug the stick into the PC. The save is in `PS3\SAVEDATA\BLUS31159-ROSTER-...` on the stick.

(With FTP instead: the save folder is `/dev_hdd0/home/<user number>/savedata/BLUS31159-ROSTER-...`. Copy the whole
folder to the PC, and its files back to the same place afterwards.)

## 3. Run the patcher

1. Download `FCS-PS3-Patcher.exe` and put it in a folder with your `EBOOT.BIN`.
2. Double-click it. Windows may warn that it is from an unknown publisher (it is not code-signed): **More info > Run
   anyway**.
3. It finds `EBOOT.BIN` next to it (or drag the file into the window and press Enter), checks it, patches it and
   signs it again. Your original is kept as `EBOOT.BIN.original`.
4. It looks for a roster save on your USB stick. Type `y` to put the FCS 2026 roster into it. The save as it was is
   kept in the `FCS-PS3-backups` folder next to the patcher.

You can also drag `EBOOT.BIN` and the roster save folder onto the exe.

## 4. Copy back to the PS3

1. On the PS3, rename `/dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN` to `EBOOT.BIN.original` (this is your way back).
2. Copy the patched `EBOOT.BIN` into `/dev_hdd0/game/BLUS31159/USRDIR/`.
3. Roster: XMB > Game > Saved Data Utility (PS3) > USB device > the roster save > Copy, and overwrite.
4. Start the game, **Rosters > Load** the roster (it keeps the name you gave it), then start a new dynasty from it.

## Undo

Delete the patched `/dev_hdd0/game/BLUS31159/USRDIR/EBOOT.BIN` and rename `EBOOT.BIN.original` back to `EBOOT.BIN`.
(The `EBOOT.BIN.original` on your PC is the same file.) Your old roster save is in `FCS-PS3-backups`.

## Not included / known limits

- The online-only patches (league sign-in, commissioner of up to 5 dynasties, generic opponents host).
- The generic opponents' stored rosters inside the game's archives (`qkl_boot.ast`, `qkl_fe2ig.ast`). The FCS mod on
  RPCS3 switches them to the 90-man layout; this patcher does not touch the archives. Without that, generic opponents
  can show the wrong players.
- Tested on a HEN PS3 (firmware 4.90) in December 2026: the patched program starts and plays, and a roster save
  changed this way loads. The exe itself has had less testing than the code inside it, so keep your backups.

## How it works

- **EBOOT.BIN** is a signed, encrypted PS3 program. The patcher decrypts it with the PS3 key it was made with (an
  old firmware 3.42 application key, long public), checks that it is exactly the 1.02 program, writes the patch words
  from the FCS mod's RPCS3 patch file (each one only where the expected original word is), then encrypts and signs it
  again with the same key, keeping the original's layout. HEN and CFW accept programs signed this way.
- **Roster save:** a PS3 save is locked to your console and account by its `PARAM.PFD`. The patcher keeps your save's
  `PARAM.SFO` and every console and account check in `PARAM.PFD` as they are, puts the FCS roster in with the save's
  own file keys, and signs `PARAM.PFD` again. So the PS3 sees its own save.

`FCS-PS3-Patcher.exe check EBOOT.BIN` only says what a file is. Checking the download: each release lists the exe's
SHA-256. In PowerShell: `Get-FileHash FCS-PS3-Patcher.exe -Algorithm SHA256`.

## Building it yourself

Needs Node.js 20 or newer.

```
npm install
npm run build -- --stock <decrypted 01.02 EBOOT.elf>
npm test
```

The build reads files that are not in this repository (`private/`): the FCS mod's RPCS3 patch file
(`rpcs3-patches.yml`), the roster save (`roster/USR-DATA`, `roster/HED-DATA`), and two key files made by
`tools/import-keys.mjs` (from a scetool data folder) and `tools/import-save-keys.mjs` (from pfdtool's `global.conf` /
`games.conf`). It writes `dist/FCS-PS3-Patcher.exe` and its `.sha256`.

- `src/self.mjs`: reads and writes the signed program (SELF).
- `src/patch.mjs`: the patch list and the word checks.
- `src/pfd.mjs`, `src/roster.mjs`: the save protection file and the roster swap.
- `src/core.mjs`, `src/main.mjs`: the steps and the console window.
