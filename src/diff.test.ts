import { describe, expect, it } from 'vitest';
import { numberDiffLines } from './diff.js';

describe('numberDiffLines', () => {
  it('numbers added and context lines by their line in the new file, and leaves removed lines unnumbered', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -10,3 +10,3 @@ export const a = () => {',
      ' const kept = 1;',
      '-const removed = 2;',
      '+const added = 2;',
      ' const alsoKept = 3;',
    ].join('\n');

    expect(numberDiffLines(diff)).toBe(
      [
        'diff --git a/src/a.ts b/src/a.ts',
        '--- a/src/a.ts',
        '+++ b/src/a.ts',
        '@@ -10,3 +10,3 @@ export const a = () => {',
        '   10 | const kept = 1;',
        '-     | const removed = 2;',
        '+  11 | const added = 2;',
        '   12 | const alsoKept = 3;',
      ].join('\n'),
    );
  });

  it('restarts numbering for each hunk and does not number the next file headers', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,1 +1,1 @@',
      '+first',
      '@@ -40,1 +40,1 @@',
      '+second',
      'diff --git a/src/b.ts b/src/b.ts',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/src/b.ts',
      '@@ -0,0 +1,1 @@',
      '+third',
    ].join('\n');

    expect(numberDiffLines(diff)).toBe(
      [
        'diff --git a/src/a.ts b/src/a.ts',
        '--- a/src/a.ts',
        '+++ b/src/a.ts',
        '@@ -1,1 +1,1 @@',
        '+   1 | first',
        '@@ -40,1 +40,1 @@',
        '+  40 | second',
        'diff --git a/src/b.ts b/src/b.ts',
        'new file mode 100644',
        '--- /dev/null',
        '+++ b/src/b.ts',
        '@@ -0,0 +1,1 @@',
        '+   1 | third',
      ].join('\n'),
    );
  });
});
