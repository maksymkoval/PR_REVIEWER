import { describe, expect, it } from 'vitest';
import { MARKER, toGithubReview } from './githubReview.js';
import type { Finding, Review } from './review.js';

const diff = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,2 +1,2 @@',
  ' const kept = 1;',
  '+const added = 2;',
].join('\n');

const finding = (line: number): Finding => ({
  file: 'src/a.ts',
  line,
  severity: 'major',
  problem: 'Problem.',
  fix: 'Fix it.',
  kind: 'rule',
  ruleId: 'R10',
});

const review = (findings: Finding[], failedChecks: string[] = []): Review => ({
  summary: 'Summary.',
  findings,
  rejected: [],
  skippedFiles: [],
  failedChecks,
});

describe('toGithubReview', () => {
  it('comments inline on diff lines and lists the other findings in the body', () => {
    const result = toGithubReview(review([finding(2), finding(30)], ['runTests']), diff, 'abc123');

    expect(result.commit_id).toBe('abc123');
    expect(result.comments).toEqual([
      { path: 'src/a.ts', line: 2, side: 'RIGHT', body: `**MAJOR** · R10: Problem.\n\n**Fix:** Fix it.\n${MARKER}` },
    ]);
    expect(result.body).toContain('Summary.');
    expect(result.body).toContain('`src/a.ts:30` **MAJOR** · R10: Problem.');
    expect(result.body).toContain('Checks that failed to run: runTests');
  });

  it('posts only the summary when there are no findings', () => {
    const result = toGithubReview(review([]), diff, 'abc123');

    expect(result.comments).toEqual([]);
    expect(result.body).toBe(`### PR Reviewer\n\nSummary.\n\n${MARKER}`);
  });
});
