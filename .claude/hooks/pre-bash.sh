#!/bin/sh
# Claude Code PreToolUse hook for Bash. Exit 2 refuses the command; stderr goes back to Claude.
# - A merge needs a review of the head it is bound to (premerge-review-check.sh).
# - A push runs the harness gates; a push of master also needs a review of what it sends.
# bash-command.mjs does not parse shell grammar: it accepts a merge and a push only in one exact
# form, alone on the line, and refuses any other command in which the word "push" or "merge"
# appears. It cannot see a command assembled from variables or run from a script file.
refuse() { echo "hook: $1" >&2; exit 2; }
command -v node >/dev/null 2>&1 || refuse "node is missing; the merge and push checks need it"
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
hooks="$root/.claude/hooks"
verdict=$(node "$hooks/bash-command.mjs") || refuse "the command check failed to run"
set -f
set -- $verdict
case "$1" in
  none | commit) exit 0 ;;
  refuse) shift; refuse "$*" ;;
  merge)
    sh "$hooks/premerge-review-check.sh" pr "$2" "${3:-}" || exit 2 ;;
  push)
    cd "$root" || exit 2
    if [ "$3" = master ] || [ "$3" = refs/heads/master ]; then
      sh "$hooks/premerge-review-check.sh" master "$3" || exit 2
    fi
    # Commits that change DESIGN.md name the spec items they were compared with (amended and
    # rebased commits too, which the commit-msg hook does not see).
    if [ -f scripts/check-design-commit-msg.mjs ]; then
      node scripts/check-design-commit-msg.mjs --range "origin/master..$3" || exit 2
    fi
    # The gates get the ref line git would give its pre-push hook, so they run only for the areas
    # the pushed commits change (a new branch counts from its merge base with master). They check
    # the work tree, so the line is given only when the pushed branch is HEAD; otherwise every
    # area counts.
    branch=${3#refs/heads/}
    local_sha=$(git rev-parse --verify --quiet "refs/heads/$branch^{commit}") ||
      refuse "no local branch $branch to check"
    remote_sha=$(git rev-parse --verify --quiet "refs/remotes/$2/$branch^{commit}") ||
      remote_sha=0000000000000000000000000000000000000000
    if [ "$local_sha" = "$(git rev-parse HEAD)" ]; then
      printf 'refs/heads/%s %s refs/heads/%s %s\n' "$branch" "$local_sha" "$branch" "$remote_sha" |
        sh .agents/harness/run-gates.sh pre-push "$2" >/dev/null 2>&1
    else
      sh .agents/harness/run-gates.sh pre-push "$2" </dev/null >/dev/null 2>&1
    fi || refuse "gates failed before push: see .loctx/reports/gates/$(git rev-parse HEAD^{tree}).log"
    # Every commit sent has a clean passing gate run on its tree: the husky pre-commit hook runs
    # the gates for each commit, and the run above covers the head.
    checked() {
      awk '/^== /{clean=($0 ~ /worktree: clean/)} /^exit: /{if (clean && $2==0) ok=1} END{exit ok?0:1}' "$1" 2>/dev/null
    }
    list=$(git rev-list "$2/master..$local_sha" 2>&1) ||
      refuse "cannot list the commits since $2/master ($list)"
    missing=""
    for c in $list; do
      checked ".loctx/reports/gates/$(git rev-parse "$c^{tree}").log" || missing="$missing $(git rev-parse --short "$c")"
    done
    [ -z "$missing" ] ||
      refuse "commits without a clean passing gate run:$missing — fill them with run-gates.sh audit on each commit" ;;
  *) refuse "unexpected answer from the command check: $verdict" ;;
esac
exit 0
