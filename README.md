<div align="center">

<img src="build/icon.png" width="112" alt="Trucano">

# Trucano

Fork of [Tucano](https://github.com/eduwxyz/tucano) with experimental features. 

</div>

---

## Experimental Features

The features of this fork that Tucano doesn't have (yet). They are tried here first and may change;
when one is accepted upstream, it moves there.

### Trajectory

Trajectory keeps what each agent reply did, step by step, apart from the chat. Every reply leaves a
tree: the prompt that started it, the request sent to the model (system prompt, memories and the
conversation), what came back, each step, and every tool call with its arguments and result. The
payloads are kept whole in the local database, with no pruning, so a reply can be read again and
checked later.

Open it from the **Trajectory** button next to the summary in a conversation, or from the
**Trajectory** tab in the **Operations** hub, which gathers the replies of the whole operation. In
the tree, each node can be marked and commented on, and the **Comments** tab lists every comment
written in what is in view. The page searches titles and details, folds branches, and loads older
steps as you go.

<img src="docs/images/trajectory/tree.png" width="880" alt="The Trajectory page with one reply's tree: the prompt, the agent and the model, what was sent and what came back, a marked tool call with its arguments and result, and a comment on it">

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
