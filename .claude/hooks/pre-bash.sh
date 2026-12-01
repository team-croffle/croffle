#!/bin/sh
# Claude Code PreToolUse hook for Bash. Exit 2 refuses the command; stderr goes back to Claude.
# bash-command.mjs refuses every `gh pr merge` (a person merges) and a push of master, and accepts a
# push only in one exact form. Before such a push, the commits that change DESIGN.md are checked
# for their Spec-check line and the gates run for the areas the pushed commits change.
# Tests: scripts/test/bash-command.test.mjs, scripts/test/pre-bash.test.mjs.
refuse() { echo "hook: $1" >&2; exit 2; }
command -v node >/dev/null 2>&1 || refuse "node is missing; the push check needs it"
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
hooks="$root/.claude/hooks"
verdict=$(node "$hooks/bash-command.mjs") || refuse "the command check failed to run"
set -f
set -- $verdict
case "$1" in
  none | commit) exit 0 ;;
  refuse) shift; refuse "$*" ;;
  push)
    cd "$root" || exit 2
    branch=${3#refs/heads/}
    local_sha=$(git rev-parse --verify --quiet "refs/heads/$branch^{commit}") ||
      refuse "no local branch $branch to check"
    # Commits that change DESIGN.md name what they were compared with (amended and rebased commits
    # too, which the commit-msg hook does not see).
    if [ -f scripts/check-design-commit-msg.mjs ]; then
      node scripts/check-design-commit-msg.mjs --range "$2/master..$local_sha" || exit 2
    fi
    # The gates get the ref line git would give its pre-push hook, so they run only for the areas
    # the pushed commits change (a new branch counts from its merge base with master). They check
    # the work tree, so the line is given only when the pushed branch is HEAD; otherwise every
    # area counts.
    remote_sha=$(git rev-parse --verify --quiet "refs/remotes/$2/$branch^{commit}") ||
      remote_sha=0000000000000000000000000000000000000000
    if [ "$local_sha" = "$(git rev-parse HEAD)" ]; then
      printf 'refs/heads/%s %s refs/heads/%s %s\n' "$branch" "$local_sha" "$branch" "$remote_sha" |
        sh .agents/harness/run-gates.sh pre-push "$2" >/dev/null 2>&1
    else
      sh .agents/harness/run-gates.sh pre-push "$2" </dev/null >/dev/null 2>&1
    fi || refuse "gates failed before push: see .loctx/reports/gates/$(git rev-parse HEAD^{tree}).log" ;;
  *) refuse "unexpected answer from the command check: $verdict" ;;
esac
exit 0
