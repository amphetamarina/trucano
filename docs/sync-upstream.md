# Bringing the upstream into the fork

The fork adds two kinds of change to the upstream: the Trajectory, which is real code in a few
files the upstream also edits, and the Truca/Trucano brand, which is a rewrite of names, paths and
icons across the tree. The brand is not a patch to carry by hand: it is a transformation that can
be regenerated, so every upstream wording change used to turn into a conflict in a file nobody here
wrote.

`scripts/sync-upstream.sh` treats it that way. It merges `upstream/main` into the current branch,
keeps the upstream side of any conflict in a file the brand rewrites, and re-applies the brand in a
commit of its own. A conflict in a declared seam (`fork/seams.md`, the Trajectory) stops the script
and is resolved by a person.

```bash
nix develop
scripts/sync-upstream.sh --dry-run     # what it would bring and where it would stop
scripts/sync-upstream.sh               # do it, then typecheck, tests and the stories
scripts/sync-upstream.sh --no-checks   # only the merge and the brand
scripts/sync-upstream.sh --continue    # after resolving the seams by hand
```

## What it does, in order

1. Fetches the upstream remote (or uses the refs already on disk with `--offline`).
2. Refuses to run on a dirty tree, on a detached HEAD, on `main`, or in the middle of another
   merge. `main` is where the fork mirrors the upstream's release; the fork's work lives on
   `trucano`.
3. Merges, never rebases: a rebase would replay the fork's commits one by one and multiply the
   conflicts. `rerere` is switched on for this repository, so a resolution that repeats is kept.
4. Works out which files are the brand's by applying `scripts/fork-brand.mjs` to an unpacked copy of
   the upstream ref and seeing what it touches. A conflict in one of those files is resolved by
   taking the upstream side; the brand goes back on top afterwards. This uses the script's
   documented interface only: nothing here reads `fork/brand.json`.
5. Prints, for every other conflict, the file, whether it is a seam, and the line ranges of each
   conflict, then exits with code 3 and leaves the merge in progress. It never guesses at the
   Trajectory's code. Resolve the files, `git add` them, run `--continue`.
6. Commits the merge, runs `scripts/fork-brand.mjs --apply`, and commits the result as
   "Reapply the fork's brand after the upstream merge". Nothing in that commit is a decision: it is
   the same rewrite the script always does.
7. Runs `scripts/fork-check-seams.mjs`, `npm run typecheck`, `npm test`, the build and the
   screenshot stories (`--stories`, default `trajectory,tour`; `none` skips them; `all` runs every
   story). It prints the commits that came in, what the upstream changed inside the seams, and the
   diff the fork keeps there.

The logs of the checks land in `$TMPDIR/trucano-sync-logs/` and are kept.

## What it does not do

- **It never pushes.** It ends with the merge committed and the checks run; the push is a
  person's decision.
- It does not resolve a seam conflict. That is the Trajectory's code meeting the upstream's, and
  the person who knows what the fork wants there decides it.
- It does not touch `src/**` by hand, add a brand rule, or edit `fork/seams.md`. The first is the
  brand script's output; the other two are the seams check's input.
- Without `scripts/fork-brand.mjs` (the generated brand) it still merges, but every conflict is
  left to a person, and it says so. Without `scripts/fork-check-seams.mjs` it skips the seam check.
- The stories need Docker for the tour's computer section; a machine without it (the NixOS dev
  shell, for one) skips that section, and the report says it was skipped instead of verified.

## The interface it expects

| Command | What it does |
| --- | --- |
| `node scripts/fork-brand.mjs --apply` | Rewrites the tree into the brand, idempotently |
| `node scripts/fork-brand.mjs --check` | Exits non-zero when the tree is not in the brand |
| `node scripts/fork-brand.mjs --revert` | Gives the upstream's tree back |
| `node scripts/fork-check-seams.mjs` | Exits non-zero when the diff leaves `fork/seams.md` |

Both print human-readable messages on stdout and use the exit code alone to say whether they
passed.
