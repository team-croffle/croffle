// The Bash command classifier of the Claude Code hooks (.claude/hooks/bash-command.mjs).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import { classify } from '../../.claude/hooks/bash-command.mjs';

const CLI = join(import.meta.dirname, '../../.claude/hooks/bash-command.mjs');

/** Commands with an exact verdict. */
const EXACT = [
  ['git push -u origin feat/x', 'push origin feat/x'],
  ['git push -q -u origin feat/x', 'push origin feat/x'],
  ['git push --force-with-lease origin feat/x', 'push origin feat/x'],
  ['  git push origin feat/x  ', 'push origin feat/x'],
  ['\x1cgit push origin feat/x\x85', 'push origin feat/x'],
  ['gh pr view 146 --json mergedBy,mergeCommit', 'none'],
  ['git merge-base master x', 'none'],
  ['git merge feat/x', 'none'],
  ['git branch --merged', 'none'],
  ['echo hello', 'none'],
  ['git status; git log', 'none'],
  ['echo "unbalanced', 'none'],
  ['git commitx', 'none'],
  // Text that mentions a push or a merge is not a command.
  ['gh pr create --title "chore: the hooks run before a push" --body-file b.md', 'none'],
  ['gh pr comment 146 --body "please gh pr merge later"', 'none'],
  ['echo "git push origin master"', 'none'],
  ['git log --grep push', 'none'],
  ['echo "unbalanced push', 'none'],
  // Known limit: a command assembled from variables is not seen.
  ['x=pu; git ${x}sh origin master', 'none'],
  ['git -C /x commit -F msg.txt', 'commit'],
  ['git add a && git commit -F m.txt', 'commit'],
  ['env A=1 git commit -m y', 'commit'],
  ['git commit --amend --no-edit', 'commit'],
  ['git commit -m "docs: git push origin feature"', 'commit'],
  ['git commit -m "see $(date)"', 'commit'],
  ['ls > out.txt; git status', 'none'],
  ['git log 2>/dev/null | head', 'none'],
];

/** Commands that must be refused, with a fragment of the reason. */
const REFUSED = [
  ['git push origin master', 'a person merges'],
  ['git push -u origin refs/heads/master', 'a person merges'],
  ['git push --force-with-lease origin master', 'a person merges'],
  ['git push origin HEAD', 'instead of HEAD'],
  ['gh pr merge 8', 'a person merges every pull request'],
  ['gh pr merge 5 --rebase --delete-branch', 'a person merges every pull request'],
  ["gh pr 'merge' 141", 'a person merges every pull request'],
  ['gh -R team/repo pr merge 5', 'a person merges every pull request'],
  ['cd x && gh pr merge 5 --rebase', 'a person merges every pull request'],
  ["eval 'gh pr merge 3'", 'a person merges every pull request'],
  ['timeout 5 gh pr merge 3', 'a person merges every pull request'],
  ['2>/dev/null gh pr merge 146', 'a person merges every pull request'],
  ['git push', 'run the push alone'],
  ['git push origin', 'run the push alone'],
  ['git push --all origin', 'run the push alone'],
  ['git push --force origin feat/x', 'run the push alone'],
  ['git push origin :master', 'run the push alone'],
  ['git push --delete origin feat/x', 'run the push alone'],
  ['git push origin "HEAD:master"', 'run the push alone'],
  ['git -C "/tmp/a b" push origin HEAD:master', 'run the push alone'],
  ['git -c push.default=matching push origin', 'run the push alone'],
  ["bash -lc 'git push origin feat/x'", 'run the push alone'],
  ["env bash -c 'git push origin feat/x'", 'run the push alone'],
  ['env FOO=1 git push origin feat/x', 'run the push alone'],
  ['command git push origin feat/y', 'run the push alone'],
  ['sudo -u x git push origin feat/z', 'run the push alone'],
  ['> /dev/null git push origin feat/x', 'run the push alone'],
  ['git pu\\\nsh origin feat/x', 'run the push alone'],
  ['git push -q -u origin x 2>&1 | tail -1', 'run the push alone'],
  ['git commit -F m && git push origin feat/x', 'run the push alone'],
  ['git push origin feat/x # comment', 'run the push alone'],
  ['echo ";" git push origin feat/x', 'run the push alone'],
  ['﻿git push origin feat/x﻿', 'run the push alone'],
  // Review 1 of #156: substitutions inside double quotes run; redirections sit anywhere; more
  // git global options take a value.
  ['echo "$(git push origin master)"', 'run the push alone'],
  ['echo "`git push origin feat/x`"', 'run the push alone'],
  ['git commit -m "$(gh pr merge 156)"', 'a person merges every pull request'],
  ['git > /dev/null push origin master', 'run the push alone'],
  ['git 2>/dev/null push origin feat/x', 'run the push alone'],
  ['gh pr > /dev/null merge 156', 'a person merges every pull request'],
  ['git --config-env foo=BAR push origin master', 'run the push alone'],
  // Review 2 of #156: a substitution is not parsed; with one, the words decide.
  [`echo "$(printf ')'; git push origin master)"`, 'run the push alone'],
  [`echo "$( (printf ')'); gh pr merge 156)"`, 'a person merges every pull request'],
  ['x=$(git rev-parse HEAD); echo $x push', 'run the push alone'],
  // The price of not parsing: text in single quotes is refused too when the command has `$(`.
  ["echo '$(git push origin x)'", 'run the push alone'],
];

const cli = (input) => execFileSync(process.execPath, [CLI], { input, encoding: 'utf8' });

describe('bash command classifier', () => {
  test('classifies allowed pushes, commits and neutral commands', () => {
    for (const [cmd, verdict] of EXACT) {
      assert.equal(classify(cmd), verdict, cmd);
    }
  });

  test('refuses every merge, a push of master and a push not in the exact form', () => {
    for (const [cmd, fragment] of REFUSED) {
      const verdict = classify(cmd);
      assert.ok(verdict.startsWith('refuse '), `${cmd} → ${verdict}`);
      assert.ok(verdict.includes(fragment), `${cmd} → ${verdict}`);
    }
  });

  test('cli refuses non-json and missing command input on stdin', () => {
    const prefix = 'refuse cannot read the Bash command from the hook input (';
    for (const input of ['not json', '{"tool_input":{}}', '{"tool_input":{"command":12}}', '']) {
      assert.ok(cli(input).startsWith(prefix), JSON.stringify(input));
    }
    assert.equal(cli('{"tool_input":{"command":"echo hi"}}'), 'none\n');
    assert.equal(
      cli('{"tool_input":{"command":"git push origin feat/x"}}'),
      'push origin feat/x\n',
    );
  });
});
