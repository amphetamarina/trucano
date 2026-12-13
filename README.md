<div align="center">

<img src="build/icon.png" width="112" alt="Trucano">

# Trucano

Fork of [Tucano](https://github.com/eduwxyz/tucano) with experimental features. 

## Development on NixOS

The repo carries a `flake.nix` with the whole toolchain: Node 24, Electron 44, Xvfb and the
environment the app needs to open.

```bash
nix develop
npm ci && npm run build
npm run dev
```

See [docs/nix.md](docs/nix.md) for what the shell sets and for the tests that still fail on NixOS.

## License

[Apache-2.0](LICENSE). Tucano is not affiliated with Anthropic, OpenAI or any of the tools it connects to.

The apps feature runs on [agent-desktop](https://github.com/vercel-labs/agent-desktop) by Vercel Labs (Apache-2.0), installed separately. Thank you!

Agents' drawn avatars come from [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar) by Dominik Scholz (MIT), with its gallery. Thank you!
