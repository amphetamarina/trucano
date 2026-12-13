# Nix

`flake.nix` gives a shell with everything this repo needs on NixOS (and on any Linux with Nix):
Node 24, Electron 44, Xvfb for the screenshot harness, and the environment variables that make the
app open.

```bash
nix develop
npm ci
npm run dev
```

Inside the shell, the usual commands work: `npm run typecheck`, `npm run build`, `npx vitest run`,
`npm run i18n:check`, `node scripts/screens.mjs <area>`.

## What the shell sets, and why

| Variable | Why |
| --- | --- |
| `ELECTRON_OVERRIDE_DIST_PATH` | Points the `electron` npm package, and Playwright with it, at the Electron from Nix. The binary npm downloads is linked against the FHS and does not start on NixOS. With this set, `npm ci` can skip that download (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`). |
| `ELECTRON_EXEC_PATH` | The same, for electron-vite, which starts the app for `npm run dev` and `npm start`. It reads this name, not the one above. |
| `ELECTRON_DISABLE_SANDBOX` | The `chrome-sandbox` in the store is not setuid, so Chromium's sandbox dies at startup with an illegal instruction. A system with `security.chromiumSuidSandbox.enable = true` can drop this line. |
| `TMPDIR` | `~/.cache/trucano/tmp`. `gio trash`, which the harness uses to recycle its temporary data, refuses `/tmp` on NixOS ("Trashing on system internal mounts is not supported"); a folder on the home filesystem can be trashed. |

## Screenshots

The harness opens the app with Playwright, so it needs a display:

```bash
Xvfb :99 -screen 0 1600x1000x24 &
DISPLAY=:99 node scripts/screens.mjs refresh-models --out out/screens
```

Read [screens-harness.md](screens-harness.md) before writing a story.

## The tests that still fail here

Seven tests fail on NixOS, for the system and not for the shell: `test/mac.test.ts` (five) and
`test/node-server.test.ts` (two) hardcode `/bin/bash`, which NixOS does not have, and one of them
also expects `/usr/bin` in the login shell's `PATH`. Nothing else in the suite depends on the
layout of the system.

## Updating

`nix flake update` moves nixpkgs. The shell pins `pkgs.electron_44` because `package.json` asks for
`^44.9.1`: when nixpkgs drops that attribute, point it at whatever major `package.json` wants then.

Not covered: macOS and Windows (the flake has the two Linux systems), Go for `native/whatsapp`, and
packaging (`npm run dist`).
