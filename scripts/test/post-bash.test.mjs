// The PostToolUse hook (.claude/hooks/post-bash.sh) no longer runs the gates: they run in the husky
// pre-commit hook and before a push (pre-bash.sh).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, test } from 'node:test';

const HOOK = join(import.meta.dirname, '../../.claude/hooks/post-bash.sh');

describe('post-bash hook', () => {
  test('exits 0 without output after a commit', () => {
    const result = spawnSync('sh', [HOOK], {
      input: JSON.stringify({ tool_input: { command: 'git commit -F msg.txt' } }),
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout + result.stderr, '');
  });
});
