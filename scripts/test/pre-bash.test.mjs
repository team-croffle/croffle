// The PreToolUse hook (.claude/hooks/pre-bash.sh): a merge and a push of master are refused; before
// a push the gates get the ref line of the pushed branch so they run by area.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

import { SCRIPTS, removeTempRepos, tempRepo } from './support.mjs';

const HOOKS = join(SCRIPTS, '../.claude/hooks');
const ZERO = '0'.repeat(40);

/** A stand-in for run-gates.sh: records its arguments and stdin. */
const FAKE_GATES = `#!/bin/sh
{ echo "args: $*"; cat; } > .gates-call
`;

/** master with one commit (also origin/master), then branch feat with two commits checked out. */
function repo() {
  const r = tempRepo();
  for (const file of ['pre-bash.sh', 'bash-command.mjs']) {
    r.write(`.claude/hooks/${file}`, readFileSync(join(HOOKS, file), 'utf8'));
  }
  r.write('.agents/harness/run-gates.sh', FAKE_GATES);
  r.write('.gitignore', '.gates-call\n');
  r.git('add', '.');
  r.git('commit', '-q', '-m', 'base');
  r.git('branch', '-m', 'master');
  r.git('update-ref', 'refs/remotes/origin/master', 'HEAD');
  r.git('switch', '-q', '-c', 'feat');
  for (const n of [1, 2]) {
    r.write(`f${n}.txt`, `${n}\n`);
    r.git('add', '.');
    r.git('commit', '-q', '-m', `c${n}`);
  }
  return r;
}

const hook = (r, command) =>
  spawnSync('sh', ['.claude/hooks/pre-bash.sh'], {
    cwd: r.dir,
    input: JSON.stringify({ tool_input: { command } }),
    encoding: 'utf8',
  });
const pushOf = (branch) => ['git', 'push', '-u', 'origin', branch].join(' ');

const call = (r) => readFileSync(join(r.dir, '.gates-call'), 'utf8');

after(removeTempRepos);

describe('pre-bash hook', () => {
  test('gives the gates the ref line of a new branch at HEAD and the remote name', () => {
    const r = repo();
    const result = hook(r, pushOf('feat'));
    assert.equal(result.status, 0, result.stderr);
    const head = r.git('rev-parse', 'HEAD').trim();
    assert.equal(
      call(r),
      `args: pre-push origin\nrefs/heads/feat ${head} refs/heads/feat ${ZERO}\n`,
    );
  });

  test('gives the remote branch as the base when it exists', () => {
    const r = repo();
    r.git('update-ref', 'refs/remotes/origin/feat', 'HEAD~1');
    assert.equal(hook(r, pushOf('feat')).status, 0);
    const [head, base] = r.git('rev-parse', 'HEAD', 'HEAD~1').trim().split('\n');
    assert.match(call(r), new RegExp(`refs/heads/feat ${head} refs/heads/feat ${base}\n$`));
  });

  test('gives no ref line when the pushed branch is not HEAD', () => {
    const r = repo();
    r.git('branch', 'other', 'HEAD~1');
    assert.equal(hook(r, pushOf('other')).status, 0);
    assert.equal(call(r), 'args: pre-push origin\n');
  });

  test('asks for no gate run per commit: commits without a log go out', () => {
    const r = repo();
    const result = hook(r, pushOf('feat'));
    assert.equal(result.status, 0, result.stderr);
  });

  test('refuses when the gates fail', () => {
    const r = repo();
    r.write('.agents/harness/run-gates.sh', 'exit 1\n');
    const result = hook(r, pushOf('feat'));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /gates failed before push/);
  });

  test('refuses a merge and a push of master without running the gates', () => {
    const r = repo();
    for (const command of [['gh', 'pr', 'merge', '5', '--rebase'].join(' '), pushOf('master')]) {
      const result = hook(r, command);
      assert.equal(result.status, 2, command);
      assert.match(result.stderr, /a person merges/, command);
    }
    assert.throws(() => call(r));
  });
});
