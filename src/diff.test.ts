import { describe, expect, it } from 'vitest';
import { commentableLines, numberDiffLines, withoutGeneratedFiles } from './diff.js';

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

describe('commentableLines', () => {
  it('collects added and context lines per file, but not removed lines or deleted files', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -10,3 +10,3 @@',
      ' const kept = 1;',
      '-const removed = 2;',
      '+const added = 2;',
      ' const alsoKept = 3;',
      '@@ -40,1 +40,2 @@',
      ' const far = 4;',
      '+const new = 5;',
      'diff --git a/src/gone.ts b/src/gone.ts',
      'deleted file mode 100644',
      '--- a/src/gone.ts',
      '+++ /dev/null',
      '@@ -1,1 +0,0 @@',
      '-const gone = 1;',
      'diff --git a/src/b.ts b/src/b.ts',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/src/b.ts',
      '@@ -0,0 +1,2 @@',
      '+line one',
      '+line two',
    ].join('\n');

    expect(commentableLines(diff)).toEqual(
      new Map([
        ['src/a.ts', new Set([10, 11, 12, 40, 41])],
        ['src/b.ts', new Set([1, 2])],
      ]),
    );
  });
});

describe('withoutGeneratedFiles', () => {
  const file = (path: string, body = ['@@ -1,1 +1,1 @@', '-old', '+new']) =>
    [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, ...body, ''].join('\n');

  it('drops lockfiles, generated output and binary files, and keeps the code', () => {
    const code = file('src/a.ts');
    const diff = [
      code,
      file('package-lock.json'),
      file('apps/web/pnpm-lock.yaml'),
      file('dist/index.js'),
      file('src/__snapshots__/a.test.ts.snap'),
      file('assets/logo.png', ['Binary files a/assets/logo.png and b/assets/logo.png differ']),
    ].join('');

    expect(withoutGeneratedFiles(diff)).toEqual({
      diff: code,
      skipped: [
        'package-lock.json',
        'apps/web/pnpm-lock.yaml',
        'dist/index.js',
        'src/__snapshots__/a.test.ts.snap',
        'assets/logo.png',
      ],
    });
  });

  it('keeps files whose names only look similar', () => {
    const diff = file('src/build-info.ts') + file('src/lockfile.ts');
    expect(withoutGeneratedFiles(diff)).toEqual({ diff, skipped: [] });
  });
});
