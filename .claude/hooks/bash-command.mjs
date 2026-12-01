#!/usr/bin/env node
// Reads the Bash command of a Claude Code hook input (stdin, JSON) and says what it is.
//
// It splits the command into words the way a shell would for quotes, backslashes and the
// separators ; & | ( ) and newlines, and looks at what each `git` and `gh` runs. A quoted
// argument is one word, so a commit message or a PR title that mentions a push or a merge is not
// a command. A string given to `sh -c`, `bash -c`, `zsh -c` or `eval`, and a command substitution
// (`$(…)`, backticks) inside double quotes, are read as commands too. Redirections and their
// targets are skipped wherever they stand.
//
// - `git push` is accepted only in one exact form, alone on the line, naming a branch other than
//   master: the gates need to know the branch. Any other `git push` is refused.
// - `gh pr merge` is always refused: a person merges every pull request.
//
// What it cannot see: a command built from variables (`x=pu; git ${x}sh`) or run from a script
// file. The hooks guard against the agent's mistakes, not against a deliberate way around them.
//
// Output, one line:
//   none                      nothing to check
//   commit                    the command commits (no check: the husky pre-commit hook runs the gates)
//   push <remote> <branch>    git push of one named branch
//   refuse <reason>           the command must not run
//
// Tests: scripts/test/bash-command.test.mjs.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const NAME = '[A-Za-z0-9._][A-Za-z0-9._/-]*';
const PUSH = new RegExp(
  `^git push(?: (?:-u|--set-upstream|-q|--quiet|--force-with-lease))* (${NAME}) (${NAME})$`,
);
const PUSH_FORM = 'git push [-u] [-q] [--force-with-lease] <remote> <branch>';
const MASTER = new Set(['master', 'refs/heads/master']);

// Python's str.isspace() characters, the set str.strip() removes.
const PY_SPACE =
  '\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const EDGE_SPACE = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, 'g');
const strip = (text) => text.replace(EDGE_SPACE, '');

/** Invisible characters that can sit inside a word without changing what is meant. */
const INVISIBLE = /[​-‍⁠﻿]/g;

/**
 * The command as a list of simple commands, each a list of words. Quotes and backslashes are
 * removed; a line continuation joins the lines.
 */
export function split(cmd) {
  const commands = [];
  let words = [];
  let word = null;
  const end = () => {
    if (word !== null) {
      words.push(word.replace(INVISIBLE, ''));
    }
    word = null;
  };
  const next = () => {
    end();
    if (words.length) {
      commands.push(words);
    }
    words = [];
  };
  // A redirection (`>`, `2>&1`, `<`, …) and its target are not words of the command.
  let target = false;
  const endOrDrop = () => {
    if (target && word !== null) {
      word = null;
      target = false;
      return;
    }
    end();
  };
  const nextCommand = () => {
    endOrDrop();
    target = false;
    next();
  };
  // Command substitutions inside double quotes still run: read them as commands too.
  const subs = [];
  const text = cmd.replace(/\\\n/g, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if ((c === '<' || c === '>') && (word === null || /^[0-9&]*$/.test(word))) {
      word = null;
      while (i + 1 < text.length && '<>&|'.includes(text[i + 1])) {
        i++;
      }
      target = true;
    } else if (c === "'") {
      const close = text.indexOf("'", i + 1);
      const stop = close === -1 ? text.length : close;
      word = (word ?? '') + text.slice(i + 1, stop);
      i = stop;
    } else if (c === '"') {
      let s = '';
      let j = i + 1;
      for (; j < text.length && text[j] !== '"'; j++) {
        if (text[j] === '\\' && j + 1 < text.length && '"\\$`'.includes(text[j + 1])) {
          j++;
        } else if (text[j] === '$' && text[j + 1] === '(') {
          let depth = 0;
          let k = j + 1;
          for (; k < text.length; k++) {
            if (text[k] === '(') {
              depth++;
            } else if (text[k] === ')' && --depth === 0) {
              break;
            }
          }
          subs.push(text.slice(j + 2, k));
        } else if (text[j] === '`') {
          const close = text.indexOf('`', j + 1);
          subs.push(text.slice(j + 1, close === -1 ? text.length : close));
        }
        s += text[j];
      }
      word = (word ?? '') + s;
      i = j;
    } else if (c === '\\' && i + 1 < text.length) {
      word = (word ?? '') + text[++i];
    } else if (';&|()`\n'.includes(c)) {
      nextCommand();
    } else if (c === '#' && word === null) {
      const nl = text.indexOf('\n', i);
      i = nl === -1 ? text.length : nl - 1;
    } else if (/\s/.test(c)) {
      endOrDrop();
    } else {
      word = (word ?? '') + c;
    }
  }
  next();
  for (const sub of subs) {
    commands.push(...split(sub));
  }
  return commands;
}

const GIT_OPTS_WITH_VALUE = new Set([
  '-C',
  '-c',
  '--config-env',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--super-prefix',
]);
const GH_OPTS_WITH_VALUE = new Set(['-R', '--repo', '--hostname']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);
const base = (w) => w.slice(w.lastIndexOf('/') + 1);

/** The words after `at` that are not options, skipping the values of the options that take one. */
function operands(words, at, withValue) {
  const out = [];
  for (let i = at; i < words.length; i++) {
    const w = words[i];
    if (w.startsWith('-')) {
      if (withValue.has(w)) {
        i++;
      }
      continue;
    }
    out.push(w);
  }
  return out;
}

/** What one simple command runs (`push`, `merge`, `commit`); a nested shell string is read too. */
function kinds(words, depth = 0) {
  const found = [];
  words.forEach((w, i) => {
    const name = base(w);
    if (name === 'git') {
      const sub = operands(words, i + 1, GIT_OPTS_WITH_VALUE)[0];
      if (sub === 'push' || sub === 'commit') {
        found.push(sub);
      }
    } else if (name === 'gh') {
      const [a, b] = operands(words, i + 1, GH_OPTS_WITH_VALUE);
      if (a === 'pr' && b === 'merge') {
        found.push('merge');
      }
    } else if (depth < 3 && name === 'eval') {
      for (const c of split(words.slice(i + 1).join(' '))) {
        found.push(...kinds(c, depth + 1));
      }
    } else if (depth < 3 && SHELLS.has(name)) {
      const at = words.findIndex((x, j) => j > i && /^-[a-z]*c[a-z]*$/.test(x));
      if (at > 0 && words[at + 1]) {
        for (const c of split(words[at + 1])) {
          found.push(...kinds(c, depth + 1));
        }
      }
    }
  });
  return found;
}

/** One-line verdict for a Bash command (see the header). */
export function classify(cmd) {
  const push = PUSH.exec(strip(cmd));
  if (push) {
    const [, remote, branch] = push;
    if (branch === 'HEAD' || branch === 'refs/heads/HEAD') {
      return `refuse name the branch instead of HEAD: ${PUSH_FORM}`;
    }
    if (MASTER.has(branch)) {
      return 'refuse master changes only through a pull request that a person merges';
    }
    return `push ${remote} ${branch}`;
  }
  const found = split(cmd).flatMap((words) => kinds(words));
  if (found.includes('merge')) {
    return 'refuse a person merges every pull request; open it and report instead';
  }
  if (found.includes('push')) {
    return (
      `refuse run the push alone as \`${PUSH_FORM}\` (single spaces, nothing before or ` +
      'after it, a branch other than master)'
    );
  }
  return found.includes('commit') ? 'commit' : 'none';
}

/** Reads the hook input and returns the verdict; any unreadable input is refused. */
export function classifyHookInput(text) {
  let cmd;
  try {
    cmd = JSON.parse(text).tool_input.command;
    if (typeof cmd !== 'string') {
      throw new TypeError('command is not a string');
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return `refuse cannot read the Bash command from the hook input (${detail})`;
  }
  return classify(cmd);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${classifyHookInput(readFileSync(0, 'utf8'))}\n`);
}
