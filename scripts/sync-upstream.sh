#!/bin/sh
# Brings upstream's main into the fork: the brand is resolved by the script, the seams are a
# person's.
#
# The fork carries two kinds of change on top of the upstream. The Trajectory is real code, in a
# handful of files the upstream also edits; the Truca/Trucano brand is a deterministic rewrite of
# names, paths and icons across the tree. Carrying the brand as hand-edited text turned every
# upstream wording change into a conflict in a file nobody here wrote. This script treats the
# brand as generated: where a merge conflicts in a file the brand rewrites, it keeps the upstream
# side and re-applies the brand in a commit of its own. Where the conflict is in a declared seam
# (fork/seams.md, the Trajectory), it stops and prints the files and the lines, and never guesses.
#
#   scripts/sync-upstream.sh                fetch, merge, brand, checks, report
#   scripts/sync-upstream.sh --dry-run      the same, read-only: what it would do
#   scripts/sync-upstream.sh --continue     after resolving the seams by hand
#   scripts/sync-upstream.sh --no-checks    skip typecheck, tests and stories
#   scripts/sync-upstream.sh --stories a,b  which screenshot stories to run (default trajectory,tour)
#
# It never pushes. It ends with the merge committed and the checks run; the push stays a person's
# decision. See docs/sync-upstream.md.
set -eu
cd "$(dirname "$0")/.."

REMOTE=upstream
REF=main
DRY_RUN=0
CONTINUE_MERGE=0
RUN_CHECKS=1
FETCH=1
STORIES=trajectory,tour

usage() {
  cat <<'USAGE'
usage: scripts/sync-upstream.sh [options]

Brings <remote>/<ref> (upstream/main by default) into the current branch, as a merge. The files
the brand rewrites are resolved automatically (upstream side, then the brand re-applied in its own
commit); conflicts in fork/seams.md stop the script for a person. Nothing is pushed.

  --dry-run          fetch and report what would happen; change nothing
  --continue         commit a merge that was stopped for manual resolution
  --no-checks        skip typecheck, tests and the screenshot stories
  --stories a,b      stories to run: names (trajectory,tour...), "all" or "none" (default trajectory,tour)
  --remote <name>    the remote with the upstream (default upstream)
  --ref <branch>     the branch on that remote (default main)
  --offline          skip the fetch, use the remote-tracking refs as they are
  -h, --help         this text

Run it inside the dev shell (nix develop): it needs node for the brand and the checks.
USAGE
}

say() { printf '%s\n' "$@"; }
note() { printf '  %s\n' "$@"; }
warn() { printf 'sync-upstream: %s\n' "$*" >&2; }
die() { printf 'sync-upstream: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --continue) CONTINUE_MERGE=1 ;;
    --no-checks) RUN_CHECKS=0 ;;
    --offline) FETCH=0 ;;
    --stories)
      [ $# -ge 2 ] || die "--stories needs a value"
      STORIES=$2
      shift
      ;;
    --stories=*) STORIES=${1#*=} ;;
    --remote)
      [ $# -ge 2 ] || die "--remote needs a value"
      REMOTE=$2
      shift
      ;;
    --remote=*) REMOTE=${1#*=} ;;
    --ref)
      [ $# -ge 2 ] || die "--ref needs a value"
      REF=$2
      shift
      ;;
    --ref=*) REF=${1#*=} ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      die "unknown option: $1"
      ;;
  esac
  shift
done

if [ "$DRY_RUN" = 1 ] && [ "$CONTINUE_MERGE" = 1 ]; then
  die "--dry-run and --continue are different moments; pick one"
fi

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not inside a git repository"

# A newline-separated set, and a membership test that copes with an empty one (POSIX sh has no
# arrays worth the trouble here).
has_line() {
  [ -n "$1" ] || return 1
  printf '%s\n' "$1" | grep -Fxq -- "$2"
}

join_by() { # separator, then lines on stdin
  sep=$1
  out=
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    if [ -z "$out" ]; then out=$line; else out="$out$sep$line"; fi
  done
  printf '%s' "$out"
}

# The files the fork declares as seams (fork/seams.md): a conflict here is a person's, because the
# Trajectory's changes in them are real code to reconcile, not a rewrite to redo. Only the table
# rows of the seam sections count (`| `file` | why | budget |`); files listed under "ignorados"
# are not seams.
seam_files() {
  [ -f fork/seams.md ] || return 0
  awk '
    /^## / { in_seams = (tolower($0) ~ /costura/); next }
    in_seams && /^\|[[:space:]]*`[^`]+`[[:space:]]*\|/ && /\|[[:space:]]*[0-9]+[[:space:]]*\|[[:space:]]*$/ {
      line = $0
      sub(/^\|[[:space:]]*`/, "", line)
      sub(/`.*/, "", line)
      print line
    }
  ' fork/seams.md | LC_ALL=C sort -u
}

# The brand's renames (fork/brand.json `renames`), one "from<TAB>to" per line. A conflict caused by
# upstream editing a file the fork renamed needs this pair to put the tree back in order before the
# brand is applied again.
brand_renames() {
  [ -f scripts/fork-brand.mjs ] || return 0
  if ! command -v node >/dev/null 2>&1; then
    die "node is not on PATH: run this inside the dev shell (nix develop)"
  fi
  if ! node -e '
    const fs = require("node:fs");
    let brand;
    try {
      brand = JSON.parse(fs.readFileSync("fork/brand.json", "utf8"));
    } catch (e) {
      process.stderr.write(`fork/brand.json: ${e.message}\n`);
      process.exit(1);
    }
    for (const r of brand.renames ?? []) {
      if (!r || typeof r.from !== "string" || typeof r.to !== "string") {
        process.stderr.write("fork/brand.json: a rename entry is missing from/to\n");
        process.exit(1);
      }
      process.stdout.write(r.from + "\t" + r.to + "\n");
    }
  ' >"$SCRATCH/renames" 2>"$SCRATCH/renames.err"; then
    cat "$SCRATCH/renames.err" >&2 || true
    die "could not read the renames from fork/brand.json; refusing to merge"
  fi
  cat "$SCRATCH/renames"
}

rename_target() { # path -> the `to` side of a brand rename, if the path is its `from`
  [ -n "$renames" ] || return 0
  printf '%s\n' "$renames" | awk -F '\t' -v from="$1" '$1 == from { print $2; exit }'
}

# The files the brand rewrites, taken from the brand script itself: the upstream ref is unpacked
# into a scratch folder, the script is applied there, and whatever it touched is the brand's. This
# is the documented interface only (--apply), so nothing here has to know how its rules are written.
brand_files() {
  ref=$1
  [ -f scripts/fork-brand.mjs ] || return 0
  if ! command -v node >/dev/null 2>&1; then
    warn "node is not on PATH, so the brand's files can't be worked out; every conflict will be left to a person"
    return 0
  fi
  dir=$SCRATCH/brand
  rm -rf "$dir"
  mkdir -p "$dir"
  if ! git archive "$ref" 2>/dev/null | tar -x -C "$dir" 2>/dev/null; then
    warn "could not unpack $ref to work out the brand's files; every conflict will be left to a person"
    rm -rf "$dir"
    return 0
  fi
  mkdir -p "$dir/scripts" "$dir/fork"
  cp scripts/fork-brand.mjs "$dir/scripts/fork-brand.mjs"
  if [ -d fork ]; then cp -R fork/. "$dir/fork/"; fi
  snapshot() { # "checksum-size path", sorted by path
    cd "$1" || return 1
    find . -type f -print | LC_ALL=C sort | while IFS= read -r f; do
      printf '%s %s\n' "$(cksum <"$f" | awk '{ print $1 "-" $2 }')" "${f#./}"
    done
  }
  snapshot "$dir" >"$SCRATCH/brand-before"
  if ! (cd "$dir" && node scripts/fork-brand.mjs --apply) >"$LOGS/brand-apply.log" 2>&1; then
    sed 's/^/  /' "$LOGS/brand-apply.log" >&2 || true
    die "scripts/fork-brand.mjs --apply failed on a copy of $ref; the brand's files can't be worked out and the merge was not started (log: $LOGS/brand-apply.log)"
  fi
  snapshot "$dir" >"$SCRATCH/brand-after"
  # A path is the brand's when it appeared, disappeared or changed in that copy.
  awk '
    NR == FNR { before[$2] = $1; next }
    { if (!($2 in before) || before[$2] != $1) print $2; delete before[$2] }
    END { for (path in before) print path }
  ' "$SCRATCH/brand-before" "$SCRATCH/brand-after" | LC_ALL=C sort -u
  rm -rf "$dir"
}

# Where each conflict sits in one file, from the markers git left in it.
conflict_ranges() {
  awk '
    /^<<<<<<< / { if (open) printf "    lines %d-%d\n", start, NR - 1; open = 1; start = NR; next }
    /^>>>>>>> / { if (open) printf "    lines %d-%d\n", start, NR; open = 0 }
    END { if (open) printf "    lines %d-%d (open to the end)\n", start, NR }
  ' "$1"
}

report_manual() { # newline-separated "kind|path" lines
  say ""
  say "== stopped: these conflicts are a person's to resolve"
  note "The script does not guess here. A seam is the Trajectory's real code; 'other' is a file that"
  note "is neither in fork/seams.md nor rewritten by the brand, so its conflict is not ours to assume"
  note "either."
  say ""
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    kind=${line%%|*}
    path=${line#*|}
    say "  [$kind] $path"
    if grep -q '^<<<<<<< ' "$path" 2>/dev/null; then
      conflict_ranges "$path"
    else
      note "(no conflict markers: this one is a deletion or a rename to settle by hand)"
    fi
  done <<MANUAL
$manual
MANUAL
  say ""
  say "  Resolve each file, \`git add\` it, then:"
  say "    scripts/sync-upstream.sh --continue"
  say "  Everything else in this merge is already staged. \`git merge --abort\` undoes it all."
  say "  Logs: $LOGS"
}

# Each run gets its own log folder: two syncs at once (two clones) must not erase each other's
# logs. Logs are kept after the script ends; only the scratch folder is removed.
SCRATCH=${TMPDIR:-/tmp}/trucano-sync.$$
rm -rf "$SCRATCH"
mkdir -p "$SCRATCH"
if ! LOGS=$(mktemp -d "${TMPDIR:-/tmp}/trucano-sync-logs.XXXXXX"); then
  die "could not create a log folder under ${TMPDIR:-/tmp}"
fi
trap 'rm -rf "$SCRATCH"' EXIT
trap 'rm -rf "$SCRATCH"; exit 130' INT TERM

branch=$(git rev-parse --abbrev-ref HEAD)
if [ "$branch" = HEAD ]; then
  die "detached HEAD: check out the branch to sync first"
fi
if [ "$branch" = main ]; then
  die "this is main, where the fork mirrors the upstream's release: switch to the fork's branch (trucano) and run it there"
fi

gitdir=$(git rev-parse --git-dir)
merge_head=$gitdir/MERGE_HEAD

seams=$(seam_files)
brand=
renames=
ahead=0
behind=0
base=
target=

if [ -f "$merge_head" ] && [ "$CONTINUE_MERGE" = 0 ]; then
  die "a merge is already in progress: finish it and run with --continue, or \`git merge --abort\`"
fi

if [ "$CONTINUE_MERGE" = 1 ]; then
  [ -f "$merge_head" ] || die "no merge in progress: there is nothing to continue"
  target=$(cat "$merge_head")
  sha=$(git rev-parse --short "$target")
  base=$(git merge-base HEAD "$target")
  counts=$(git rev-list --left-right --count "HEAD...$target")
  ahead=$(printf '%s' "$counts" | cut -f1)
  behind=$(printf '%s' "$counts" | cut -f2)
  unmerged=$(git diff --name-only --diff-filter=U)
  if [ -n "$unmerged" ]; then
    warn "these files still have conflicts:"
    printf '%s\n' "$unmerged" | sed 's/^/  /' >&2
    die "resolve them and \`git add\` them before --continue"
  fi
  if [ -n "$(git diff --name-only)" ]; then
    warn "these resolved files are not staged yet:"
    git diff --name-only | sed 's/^/  /' >&2
    die "\`git add\` them before --continue"
  fi
  say "== continuing the merge of $sha into $branch"
else
  if [ -n "$(git status --porcelain)" ]; then
    warn "the working tree is not clean:"
    git status --short | sed 's/^/  /' >&2
    die "commit or stash these before syncing"
  fi

  target=$REMOTE/$REF
  git rev-parse --verify -q "$target^{commit}" >/dev/null ||
    die "$target does not exist: is the $REMOTE remote configured and fetched? (--offline skips only the fetch)"

  if [ "$FETCH" = 1 ]; then
    say "== fetching $REMOTE"
    if ! git fetch "$REMOTE" --prune; then
      die "git fetch $REMOTE failed; with no network, --offline uses the refs already here"
    fi
  fi

  sha=$(git rev-parse --short "$target")
  counts=$(git rev-list --left-right --count "HEAD...$target")
  ahead=$(printf '%s' "$counts" | cut -f1)
  behind=$(printf '%s' "$counts" | cut -f2)
  base=$(git merge-base HEAD "$target")

  if [ "$behind" = 0 ]; then
    say "== nothing to bring: $branch already contains $target ($sha)"
    note "($ahead commits of the fork are not in the upstream, and none of the upstream's are missing here.)"
    exit 0
  fi

  if [ "$DRY_RUN" = 1 ]; then
    say "== dry run: $branch is $ahead ahead and $behind behind $target ($sha)"
    say ""
    say "== commits that would come in"
    git log --oneline --no-merges "HEAD..$target" | sed 's/^/  /'
    brand=$(brand_files "$target")
    # What a plain merge would conflict on, from git itself: no index, no working tree touched.
    if git merge-tree --write-tree --name-only HEAD "$target" >"$SCRATCH/tree" 2>/dev/null; then
      conflicted=
    else
      conflicted=$(awk 'NR == 1 { next } /^[[:space:]]*$/ { exit } /[^[:space:]]/ { print }' "$SCRATCH/tree")
    fi
    say ""
    say "== conflicts a plain merge would hit, and what this script would do with each"
    if [ -z "$conflicted" ]; then
      note "(none)"
    else
      while IFS= read -r path; do
        [ -n "$path" ] || continue
        if has_line "$seams" "$path"; then
          say "  [would stop]    $path (seam)"
        elif has_line "$brand" "$path"; then
          say "  [would resolve] $path (brand: keep the upstream side, then re-apply the brand)"
        else
          say "  [would stop]    $path (neither a seam nor the brand's)"
        fi
      done <<CONFLICTS
$conflicted
CONFLICTS
    fi
    say ""
    say "== the diff the fork would keep on the seams"
    if [ -n "$seams" ]; then
      git diff --stat "$target..HEAD" -- $seams | sed 's/^/  /'
    else
      note "(fork/seams.md has no seams yet)"
    fi
    say ""
    say "== dry run: nothing changed. Run it without --dry-run to do it."
    exit 0
  fi

  if ! command -v node >/dev/null 2>&1; then
    die "node is not on PATH: run this inside the dev shell (nix develop)"
  fi

  # Resolutions that repeat (the same upstream line landing in the same seam) are kept once.
  git config --local rerere.enabled true

  brand=$(brand_files "$target")
  renames=$(brand_renames)

  say "== merging $target ($sha) into $branch: $behind commits from the upstream"
  if git merge --no-ff --no-commit --no-edit "$target" >"$SCRATCH/merge.log" 2>&1; then
    conflicts=
  else
    conflicts=$(git diff --name-only --diff-filter=U)
    if [ -z "$conflicts" ]; then
      cat "$SCRATCH/merge.log" >&2
      die "git merge failed and no file is in conflict"
    fi
  fi

  manual=
  auto=
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    if has_line "$seams" "$path"; then
      manual="$manual
seam|$path"
    elif has_line "$brand" "$path"; then
      # The upstream side, then the brand on top of it. A path the upstream deleted goes with it.
      failed=0
      if git cat-file -e ":3:$path" 2>/dev/null; then
        if ! git checkout --theirs -- "$path" || ! git add -- "$path"; then
          failed=1
        fi
      else
        rm -f -- "$path"
        git add -A -- "$path" 2>/dev/null || true
      fi
      # If the upstream edited a file the fork renamed (Tuca.tsx -> Truca.tsx) and git could not
      # follow the rename, the conflict is a modify/delete on the old name while the fork's renamed
      # copy is still in the tree. Drop that copy from the index and the working tree so the brand
      # commit renames the upstream's file again; otherwise --apply fails with "both exist".
      renamed_to=$(rename_target "$path")
      if [ -n "$renamed_to" ]; then
        if [ -e "$renamed_to" ] || git ls-files --error-unmatch -- "$renamed_to" >/dev/null 2>&1; then
          rm -f -- "$renamed_to"
          if ! git rm -q --cached --ignore-unmatch -- "$renamed_to" >/dev/null 2>&1; then
            failed=1
          fi
        fi
      fi
      if [ "$failed" = 0 ]; then
        auto="$auto $path"
      else
        manual="$manual
brand-failed|$path"
      fi
    else
      manual="$manual
other|$path"
    fi
  done <<CONFLICTS
$conflicts
CONFLICTS

  manual=$(printf '%s\n' "$manual" | sed '/^$/d')
  if [ -n "$auto" ]; then
    say "  resolved by keeping the upstream side (the brand goes back on in the next commit):$auto"
  fi
  if [ -n "$manual" ]; then
    report_manual
    exit 3
  fi
fi

if [ -n "$(git diff --name-only --diff-filter=U)" ]; then
  die "there are still conflicted files; nothing was committed"
fi
say "== committing the merge"
if ! git commit -q -m "Merge $REMOTE/$REF ($sha) into $branch" \
  -m "Brings the upstream's $behind commits. The files the brand rewrites were resolved by keeping the upstream side; the brand is re-applied in the commit that follows."; then
  die "git commit failed; the merge is still staged"
fi
say "  merge commit $(git rev-parse --short HEAD)"

if [ -f scripts/fork-brand.mjs ]; then
  say "== re-applying the brand"
  if ! node scripts/fork-brand.mjs --apply; then
    die "scripts/fork-brand.mjs --apply failed; the merge is committed but the tree may not be in the brand"
  fi
  if [ -n "$(git status --porcelain)" ]; then
    git add -A
    git commit -q -m "Reapply the fork's brand after the upstream merge" \
      -m "scripts/fork-brand.mjs --apply, the same rewrite it always does: no wording of ours is decided here."
    say "  brand commit $(git rev-parse --short HEAD)"
  else
    say "  the tree was already in the brand"
  fi
else
  say "== no scripts/fork-brand.mjs yet: the brand was not re-applied"
fi

seam_status=0
if [ -f scripts/fork-check-seams.mjs ]; then
  say "== seams"
  if node scripts/fork-check-seams.mjs; then
    say "  the diff stays inside fork/seams.md"
  else
    seam_status=1
    say "  the diff left fork/seams.md: see the message above"
  fi
else
  say "== no scripts/fork-check-seams.mjs yet: the seams were not checked"
fi

check_status=0
unverified=
add_unverified() {
  if [ -z "$unverified" ]; then unverified=$1; else unverified="$unverified
$1"; fi
}
if [ "$RUN_CHECKS" = 0 ]; then
  add_unverified "checks were skipped (--no-checks)"
fi
if [ "$RUN_CHECKS" = 1 ] && ! command -v node >/dev/null 2>&1; then
  warn "node is not on PATH: the checks were not run"
  check_status=1
  RUN_CHECKS=0
  add_unverified "checks were skipped (node is not on PATH)"
fi

if [ "$RUN_CHECKS" = 1 ]; then
  say ""
  say "== typecheck"
  if npm run typecheck >"$LOGS/typecheck.log" 2>&1; then
    say "  ok"
  else
    check_status=1
    say "  FAILED (log: $LOGS/typecheck.log)"
    tail -20 "$LOGS/typecheck.log" | sed 's/^/    /'
  fi

  say "== tests"
  tests_failed=0
  if npm test >"$LOGS/tests.log" 2>&1; then
    say "  ok"
  else
    tests_failed=1
    check_status=1
    say "  FAILED (log: $LOGS/tests.log)"
  fi
  grep -E '^( *Test Files| *Tests) ' "$LOGS/tests.log" | sed 's/^/  /' || true
  if [ "$tests_failed" = 1 ] && [ ! -x /bin/bash ]; then
    say "  (on NixOS without /bin/bash, test/mac.test.ts and test/node-server.test.ts fail by the system's own limits: see docs/nix.md)"
  fi
else
  say ""
  say "== checks skipped (--no-checks)"
fi

if [ "$RUN_CHECKS" = 1 ] && [ "$STORIES" = none ]; then
  add_unverified "the screenshot stories were skipped (--stories none)"
fi

if [ "$RUN_CHECKS" = 1 ] && [ "$STORIES" != none ]; then
  if [ "$STORIES" = all ]; then
    stories=$(ls scripts/screens-*.mjs | sed 's|^scripts/screens-||; s|\.mjs$||' | join_by ' ')
  else
    stories=$(printf '%s' "$STORIES" | tr ',' ' ')
  fi
  say "== build, for the stories"
  if npm run build >"$LOGS/build.log" 2>&1; then
    say "  ok"
  else
    check_status=1
    say "  FAILED (log: $LOGS/build.log)"
    tail -20 "$LOGS/build.log" | sed 's/^/    /'
    stories=
  fi
  no_docker=0
  if ! command -v docker >/dev/null 2>&1; then
    no_docker=1
    say "  docker is not installed here: the tour's computer section is skipped, not verified"
  fi
  # Electron needs an X display. With DISPLAY set, use it as it is. Without one (a shell with no
  # graphical session, as an agent runs in), use the dev shell's xvfb-run; if that is missing too,
  # the stories are skipped, not verified (the same way the tour's Docker section is).
  story_runner=plain
  if [ -z "${DISPLAY:-}" ]; then
    if command -v xvfb-run >/dev/null 2>&1; then
      story_runner=xvfb
    else
      story_runner=skip
    fi
  fi
  if [ "$story_runner" = skip ]; then
    say "  no DISPLAY and no xvfb-run here: the stories are skipped, not verified"
    add_unverified "the screenshot stories were skipped (no DISPLAY and no xvfb-run)"
  else
    case " $stories " in
      *" tour "*)
        if [ "$no_docker" = 1 ]; then
          add_unverified "the tour's computer section was skipped (docker is not installed)"
        fi
        ;;
    esac
  fi
  if [ "$story_runner" != skip ]; then
    for area in $stories; do
      [ -n "$area" ] || continue
      say "== story $area"
      story_status=0
      # The frames go beside this run's logs, not into the checkout: `frames/` is tracked in the
      # upstream, and new folders there would dirty the tree and the seams check would call them
      # files outside the list. `--out` takes an absolute path as it is.
      story_out="$LOGS/frames/$area"
      if [ "$story_runner" = xvfb ]; then
        xvfb-run -a node scripts/screens.mjs "$area" --out "$story_out" >"$LOGS/story-$area.log" 2>&1 || story_status=$?
      else
        node scripts/screens.mjs "$area" --out "$story_out" >"$LOGS/story-$area.log" 2>&1 || story_status=$?
      fi
      if [ "$story_status" = 0 ]; then
        say "  ok"
      else
        check_status=1
        say "  FAILED (log: $LOGS/story-$area.log)"
      fi
      if [ -d "$story_out" ]; then
        say "  frames: $story_out"
      else
        say "  frames: none (the story wrote no frames)"
      fi
      tail -3 "$LOGS/story-$area.log" | sed 's/^/    /'
    done
  fi
fi

say ""
say "== what came from the upstream"
git log --oneline --no-merges "$base..$target" | sed 's/^/  /'
say "  $(git rev-list --count --no-merges "$base..$target") commits, $(git diff --shortstat "$base..$target" | sed 's/^ *//')"

say ""
say "== what the upstream changed in the seams"
if [ -n "$seams" ]; then
  git diff --stat "$base..$target" -- $seams | sed 's/^/  /'
else
  say "  (no seams declared yet)"
fi

say ""
say "== the diff the fork keeps on the seams"
if [ -n "$seams" ]; then
  git diff --stat "$target..HEAD" -- $seams | sed 's/^/  /'
else
  say "  (no seams declared yet)"
fi

say ""
if [ "$check_status" != 0 ] || [ "$seam_status" != 0 ]; then
  say "== done, with something to look at. Logs: $LOGS"
  exit 1
fi
if [ -n "$unverified" ]; then
  say ""
  say "== not verified"
  printf '%s\n' "$unverified" | sed 's/^/  - /'
  summary=$(printf '%s\n' "$unverified" | join_by '; ')
  say "== done: merge committed, brand re-applied, but not everything was verified ($summary). Logs: $LOGS. Nothing was pushed: review and push when you're ready."
  exit 0
fi
say "== done: merge committed, brand re-applied, checks green. Nothing was pushed: review and push when you're ready."
