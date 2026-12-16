import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { closeDb } from './rag.js';
import { type Finding, reviewDiff, SEVERITIES } from './review.js';

const { values } = parseArgs({
  options: {
    diff: { type: 'string' },
    repo: { type: 'string' },
    json: { type: 'boolean', default: false },
  },
});

if (!values.diff || !values.repo) {
  console.error('Usage: npx tsx src/index.ts --diff <file> --repo <dir> [--json]');
  process.exit(1);
}

const diff = await readFile(values.diff, 'utf8');
const { summary, findings, rejected } = await reviewDiff({ diff, repoPath: values.repo }).finally(closeDb);

if (rejected.length > 0) {
  console.error(`✗ dropped ${rejected.length} finding(s) citing unretrieved rules:`, rejected.map(({ ruleId }) => ruleId));
}

const FIX_INDENT = ' '.repeat(6);

const formatFinding = (finding: Finding): string => {
  const source = finding.kind === 'rule' ? finding.ruleId : finding.kind;
  const fix = finding.fix.replaceAll('\n', `\n${FIX_INDENT}     `);
  return `  ${finding.severity.toUpperCase()}  line ${finding.line}  [${source}]  ${finding.problem}\n${FIX_INDENT}fix: ${fix}`;
};

// Most severe first, then by line; grouping keeps that order, so the file with the worst finding comes first.
const formatReview = (reviewFindings: Finding[]): string => {
  const sorted = reviewFindings.toSorted(
    (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.line - b.line,
  );
  const sections = [...Map.groupBy(sorted, ({ file }) => file)].map(([file, fileFindings]) =>
    [file, ...fileFindings.map(formatFinding)].join('\n'),
  );
  return [summary, ...(sections.length > 0 ? sections : ['No findings.'])].join('\n\n');
};

// --json is the machine-readable contract (MCP server, evals); the default is for a human in the terminal.
console.log(values.json ? JSON.stringify({ summary, findings }, null, 2) : formatReview(findings));
