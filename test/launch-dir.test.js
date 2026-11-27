#!/usr/bin/env node
'use strict';

/**
 * Clicking a row must open the folder the session was launched in, never the
 * subfolder its shell has since `cd`-ed into — the editor cannot find the
 * session from there. Pure, so it is tested here rather than through a window.
 */

const { launchDirOf } = require('../src/paths');

const results = [];
const check = (label, actual, expected) =>
  results.push({ label, actual: JSON.stringify(actual), expected: JSON.stringify(expected) });

const T = '/Users/me/.claude/projects/-Users-me-dev-my-repo/0b9c.jsonl';

check('the launch folder stays put', launchDirOf('/Users/me/dev/my-repo', T), '/Users/me/dev/my-repo');
check('a subfolder walks back up', launchDirOf('/Users/me/dev/my-repo/src', T), '/Users/me/dev/my-repo');
check(
  'a deep subfolder walks back up',
  launchDirOf('/Users/me/dev/my-repo/packages/app/src', T),
  '/Users/me/dev/my-repo',
);
check('a trailing slash is ignored', launchDirOf('/Users/me/dev/my-repo/src/', T), '/Users/me/dev/my-repo');
check(
  'dots and underscores encode as dashes too',
  launchDirOf('/Users/me/dev/a.b_c/lib', '/x/.claude/projects/-Users-me-dev-a-b-c/s.jsonl'),
  '/Users/me/dev/a.b_c',
);
check(
  'a Windows path, forward-slashed by the hook',
  launchDirOf('C:/Users/me/dev/proj/src', 'C:\\Users\\me\\.claude\\projects\\c--Users-me-dev-proj\\s.jsonl'),
  'C:/Users/me/dev/proj',
);

// It never moves anywhere but up, and gives up rather than guessing.
check(
  'no matching ancestor leaves the path alone',
  launchDirOf('/somewhere/else', T),
  '/somewhere/else',
);
check('no transcript leaves the path alone', launchDirOf('/Users/me/dev/my-repo/src', null), '/Users/me/dev/my-repo/src');
check('no path is null', launchDirOf(null, T), null);

let failed = 0;
for (const r of results) {
  const ok = r.actual === r.expected;
  if (!ok) failed++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${r.label}${ok ? '' : `  (got ${r.actual}, want ${r.expected})`}`);
}
console.log(failed ? `\n${failed} failing` : '\nall passing');
process.exit(failed ? 1 : 0);
