{
  description = "Trucano: a team of AI agents on your computer";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      # Tucano ships for Linux x64 and arm64 (build.linux in package.json). The shell is the only
      # output, so other systems cost nothing to leave out until someone needs them.
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      devShells = forAllSystems (
        system:
        let
          pkgs = import nixpkgs { inherit system; };
          # The major package.json asks for (`^44.9.1`). The copy npm downloads is linked against
          # a fixed FHS loader and does not start on NixOS, so the shell points Electron at the
          # Nix build instead: both the `electron` npm package and Playwright honour
          # ELECTRON_OVERRIDE_DIST_PATH.
          electron = pkgs.electron_44;
        in
        {
          default = pkgs.mkShell {
            name = "trucano";
            packages = with pkgs; [
              nodejs_24
              electron
              # The screenshot harness (scripts/screens.mjs) opens the app with Playwright.
              xvfb-run
              # `gio`, which the harness uses to recycle its temporary data.
              glib
              git
            ];
            env = {
              # Two names for the same thing, because two tools read different ones: the
              # `electron` npm package (and Playwright with it) reads ELECTRON_OVERRIDE_DIST_PATH,
              # and electron-vite, which starts the app for `npm run dev` and `npm start`, reads
              # ELECTRON_EXEC_PATH.
              ELECTRON_OVERRIDE_DIST_PATH = "${electron}/libexec/electron";
              ELECTRON_EXEC_PATH = "${electron}/libexec/electron/electron";
              # The SUID sandbox helper in the store is not setuid, so Chromium's sandbox dies at
              # startup on NixOS. Turning it off here is what makes the window open; a system with
              # `security.chromiumSuidSandbox.enable = true` can drop this line.
              ELECTRON_DISABLE_SANDBOX = "1";
            };
            shellHook = ''
              # `gio trash`, which the screenshot harness uses to recycle its temporary data,
              # refuses /tmp on NixOS ("Trashing on system internal mounts is not supported").
              # A temp folder on the home filesystem can be trashed, so the tests and the stories
              # get one of their own.
              export TMPDIR="$HOME/.cache/trucano/tmp"
              mkdir -p "$TMPDIR"

              echo "Trucano: node $(node --version), Electron ${electron.version} from Nix."
              echo "First run: npm ci && npm run build. Then: npm run dev, or node scripts/screens.mjs <area>."
            '';
          };
        }
      );
    };
}
