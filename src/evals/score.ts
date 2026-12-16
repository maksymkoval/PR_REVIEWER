import { z } from 'zod';
import { type Finding, findingSource } from '../review.js';

export const expectedFindingSchema = z.object({
  file: z.string(),
  // A rule id ("R8") or a universal category ("secret"): what the finding must cite.
  source: z.string(),
  // Acceptable lines; omitted when the finding is about the whole file (e.g. missing tests).
  lines: z.array(z.number().int()).optional(),
  // Good to report, but not required: it doesn't count towards recall, and reporting it is not noise.
  optional: z.boolean().optional(),
});

export type ExpectedFinding = z.infer<typeof expectedFindingSchema>;

export type RunScore = {
  expected: { finding: ExpectedFinding; found: boolean; lineCorrect: boolean }[];
  // Findings that match nothing expected: noise, or a real problem missing from expected.json.
  unexpected: Finding[];
};

const matches = (finding: Finding, expected: ExpectedFinding) =>
  finding.file === expected.file && findingSource(finding) === expected.source;

// Several findings may match one expected finding (e.g. R8 reported at the declaration and at the export):
// that is not noise, so they count as expected, not unexpected.
export const scoreRun = (expectedFindings: ExpectedFinding[], findings: Finding[]): RunScore => ({
  expected: expectedFindings.map((expected) => {
    const found = findings.filter((finding) => matches(finding, expected));
    return {
      finding: expected,
      found: found.length > 0,
      lineCorrect: found.some(({ line }) => !expected.lines || expected.lines.includes(line)),
    };
  }),
  unexpected: findings.filter((finding) => !expectedFindings.some((expected) => matches(finding, expected))),
});
