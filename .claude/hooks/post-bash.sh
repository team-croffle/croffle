#!/bin/sh
# Claude Code PostToolUse hook for Bash. It used to run every gate after each commit; since
# 2026-12-01 the gates run in the husky pre-commit hook (`run-gates.sh pre-commit`, by area) and
# before a push (pre-bash.sh, by area, with the check that every commit sent has a passing run).
# It stays registered in .claude/settings.json and does nothing.
exit 0
