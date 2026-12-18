import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { type Finding, findingSource, reviewDiff, SEVERITIES } from './review.js';
import { withAppliedDiff } from './workspace.js';

const { values } = parseArgs({
  options: {
    diff: { type: 'string' },
    repo: { type: 'string' },
    // The repo is the base without the change: review a temporary copy with the diff applied.
    apply: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
  },
});

if (!values.diff || !values.repo) {
  console.error('Usage: npx tsx src/index.ts --diff <file> --repo <dir> [--apply] [--json]');
  process.exit(1);
}

const diff = await readFile(values.diff, 'utf8');
const review = (repoPath: string) => reviewDiff({ diff, repoPath });
const { summary, findings, rejected, skippedFiles } = await (values.apply
  ? withAppliedDiff(values.repo, diff, review)
  : review(values.repo)
);

if (rejected.length > 0) {
  console.error(`✗ dropped ${rejected.length} finding(s) citing unretrieved rules:`, rejected.map(({ ruleId }) => ruleId));
}

const FIX_INDENT = ' '.repeat(6);

const formatFinding = (finding: Finding): string => {
  const fix = finding.fix.replaceAll('\n', `\n${FIX_INDENT}     `);
  return `  ${finding.severity.toUpperCase()}  line ${finding.line}  [${findingSource(finding)}]  ${finding.problem}\n${FIX_INDENT}fix: ${fix}`;
};

// Most severe first, then by line; grouping keeps that order, so the file with the worst finding comes first.
const formatReview = (reviewFindings: Finding[]): string => {
  const sorted = reviewFindings.toSorted(
    (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.line - b.line,
  );
  const sections = [...Map.groupBy(sorted, ({ file }) => file)].map(([file, fileFindings]) =>
    [file, ...fileFindings.map(formatFinding)].join('\n'),
  );
  const skipped = skippedFiles.length > 0 ? [`Not reviewed (generated or binary): ${skippedFiles.join(', ')}`] : [];
  return [summary, ...skipped, ...(sections.length > 0 ? sections : ['No findings.'])].join('\n\n');
};

// --json is the machine-readable contract (MCP server, evals); the default is for a human in the terminal.
console.log(values.json ? JSON.stringify({ summary, findings, skippedFiles }, null, 2) : formatReview(findings));
