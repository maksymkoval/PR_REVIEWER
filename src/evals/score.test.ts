import { describe, expect, it } from 'vitest';
import type { Finding } from '../review.js';
import { scoreRun } from './score.js';

const ruleFinding = (ruleId: string, line: number, file = 'a.ts'): Finding => ({
  file,
  line,
  severity: 'major',
  problem: 'p',
  fix: 'f',
  kind: 'rule',
  ruleId,
});

describe('scoreRun', () => {
  it('matches by file and source, and checks the line separately', () => {
    const score = scoreRun(
      [
        { file: 'a.ts', source: 'R1', lines: [5] },
        { file: 'a.ts', source: 'R2', lines: [9] },
        { file: 'a.ts', source: 'R3', lines: [1] },
      ],
      [ruleFinding('R1', 5), ruleFinding('R2', 10)],
    );

    expect(score.expected.map(({ found, lineCorrect }) => [found, lineCorrect])).toEqual([
      [true, true],
      [true, false],
      [false, false],
    ]);
    expect(score.unexpected).toEqual([]);
  });

  it('accepts any line when none are expected, and counts a universal category as the source', () => {
    const secret: Finding = { file: 'a.ts', line: 42, severity: 'blocker', problem: 'p', fix: 'f', kind: 'secret' };
    const score = scoreRun([{ file: 'a.ts', source: 'secret' }], [secret]);

    expect(score.expected[0]).toMatchObject({ found: true, lineCorrect: true });
  });

  it('treats several findings for one expected finding as expected, and the rest as unexpected', () => {
    const extra = ruleFinding('R9', 3);
    const otherFile = ruleFinding('R8', 4, 'b.ts');
    const score = scoreRun(
      [{ file: 'a.ts', source: 'R8', lines: [4, 24] }],
      [ruleFinding('R8', 4), ruleFinding('R8', 24), extra, otherFile],
    );

    expect(score.expected[0]).toMatchObject({ found: true, lineCorrect: true });
    expect(score.unexpected).toEqual([extra, otherFile]);
  });
});
