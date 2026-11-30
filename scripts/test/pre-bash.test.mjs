// The PreToolUse hook (.claude/hooks/pre-bash.sh) before a push: the gates get the ref line of the
// pushed branch so they run by area, and every commit sent needs a clean passing gate run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

import { SCRIPTS, removeTempRepos, tempRepo } from './support.mjs';

const HOOKS = join(SCRIPTS, '../.claude/hooks');
const ZERO = '0'.repeat(40);

/** A stand-in for run-gates.sh: records its arguments and stdin, writes a passing log for HEAD. */
const FAKE_GATES = `#!/bin/sh
{ echo "args: $*"; cat; } > .gates-call
t=$(git rev-parse HEAD^{tree})
mkdir -p .loctx/reports/gates
printf '== now stage: %s worktree: clean\\nexit: 0\\n' "$1" >> .loctx/reports/gates/$t.log
`;

/** master with one commit (also origin/master), then branch feat with two commits checked out. */
function repo() {
  const r = tempRepo();
  for (const file of ['pre-bash.sh', 'bash-command.mjs']) {
    r.write(`.claude/hooks/${file}`, readFileSync(join(HOOKS, file), 'utf8'));
  }
  r.write('.agents/harness/run-gates.sh', FAKE_GATES);
  r.write('.gitignore', '.gates-call\n.loctx/\n');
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

/** Marks a commit's tree as checked by a clean passing run. */
function pass(r, rev) {
  const tree = r.git('rev-parse', `${rev}^{tree}`).trim();
  r.write(
    `.loctx/reports/gates/${tree}.log`,
    '== then stage: pre-commit worktree: clean\nexit: 0\n',
  );
}

const hook = (r, branch) =>
  spawnSync('sh', ['.claude/hooks/pre-bash.sh'], {
    cwd: r.dir,
    input: JSON.stringify({
      tool_input: { command: ['git', 'push', '-u', 'origin', branch].join(' ') },
    }),
    encoding: 'utf8',
  });

const call = (r) => readFileSync(join(r.dir, '.gates-call'), 'utf8');

after(removeTempRepos);

describe('pre-bash hook before a push', () => {
  test('gives the gates the ref line of a new branch at HEAD and the remote name', () => {
    const r = repo();
    pass(r, 'HEAD~1');
    const result = hook(r, 'feat');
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
    pass(r, 'HEAD~1');
    assert.equal(hook(r, 'feat').status, 0);
    const [head, base] = r.git('rev-parse', 'HEAD', 'HEAD~1').trim().split('\n');
    assert.match(call(r), new RegExp(`refs/heads/feat ${head} refs/heads/feat ${base}\n$`));
  });

  test('gives no ref line when the pushed branch is not HEAD', () => {
    const r = repo();
    r.git('branch', 'other', 'HEAD~1');
    pass(r, 'HEAD~1');
    assert.equal(hook(r, 'other').status, 0);
    assert.equal(call(r), 'args: pre-push origin\n');
  });

  test('refuses a commit sent without a clean passing gate run', () => {
    const r = repo();
    const result = hook(r, 'feat');
    assert.equal(result.status, 2);
    const first = r.git('rev-parse', '--short', 'HEAD~1').trim();
    assert.match(result.stderr, new RegExp(`without a clean passing gate run: ${first}`));
  });

  test('refuses when the gates fail', () => {
    const r = repo();
    r.write('.agents/harness/run-gates.sh', 'exit 1\n');
    const result = hook(r, 'feat');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /gates failed before push/);
  });
});
