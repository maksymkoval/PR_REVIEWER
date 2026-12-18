import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { findingSource, reviewDiff } from '../review.js';
import { withAppliedDiff } from '../workspace.js';
import { type ExpectedFinding, expectedFindingSchema, type RunScore, scoreRun } from './score.js';

const CASES_DIR = 'evals/cases';
const BASE_REPO = 'demo-repo';
// The cases expect the demo team's rules (R1, R2, ...), whatever RULES_FILE the .env sets for reviews.
process.env.RULES_FILE = fileURLToPath(new URL('../../review-rules.md', import.meta.url));

const { values } = parseArgs({
  options: {
    // The agent is not deterministic, so each case runs several times and we report rates.
    runs: { type: 'string', default: '3' },
    case: { type: 'string' },
    concurrency: { type: 'string', default: '1' },
  },
});
const runsPerCase = Number(values.runs);

type EvalCase = { name: string; diff: string; expected: ExpectedFinding[] };

const loadCase = async (name: string): Promise<EvalCase> => {
  const dir = join(CASES_DIR, name);
  const expectedJson: unknown = JSON.parse(await readFile(join(dir, 'expected.json'), 'utf8'));
  return {
    name,
    diff: await readFile(join(dir, 'change.diff'), 'utf8'),
    expected: z.object({ findings: z.array(expectedFindingSchema) }).parse(expectedJson).findings,
  };
};

const caseNames = values.case ? [values.case] : (await readdir(CASES_DIR)).toSorted();
const cases = await Promise.all(caseNames.map(loadCase));

// Runs tasks at most `limit` at a time: the workers pull from one shared iterator, so each task runs once.
const allSettledWithLimit = async <T>(tasks: (() => Promise<T>)[], limit: number) => {
  const results: PromiseSettledResult<T>[] = [];
  const queue = tasks.entries();
  const worker = async () => {
    for (const [index, task] of queue) {
      results[index] = await task().then(
        (value) => ({ status: 'fulfilled', value }) as const,
        (reason: unknown) => ({ status: 'rejected', reason }) as const,
      );
      console.error(`[eval] ${results.filter(Boolean).length}/${tasks.length} runs done`);
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
};

// Each run gets its own temp copy of the repo, so runs never interfere. Concurrency is limited
// only by API rate limits (the embedding API's free tier allows just a few requests a minute).
const runs = cases.flatMap((evalCase) => Array.from({ length: runsPerCase }, () => evalCase));
const settledRuns = await allSettledWithLimit(
  runs.map((evalCase) => () =>
    withAppliedDiff(BASE_REPO, evalCase.diff, (repoPath) => reviewDiff({ diff: evalCase.diff, repoPath })),
  ),
  Number(values.concurrency),
);
const results = cases.map((evalCase) => settledRuns.filter((_, index) => runs[index] === evalCase));

const percent = (part: number, whole: number) => (whole === 0 ? '  n/a' : `${Math.round((part / whole) * 100)}%`.padStart(5));

const totals = { expected: 0, found: 0, lineCorrect: 0, findings: 0, unexpected: 0 };

for (const [index, evalCase] of cases.entries()) {
  const settled = results[index] ?? [];
  const completed = settled.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  const failures = settled.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
  // Only runs where every tool worked measure the agent; the rest measure the infrastructure.
  const reviews = completed.filter(({ failedChecks }) => failedChecks.length === 0);
  const degraded = completed.filter(({ failedChecks }) => failedChecks.length > 0);
  const scores: RunScore[] = reviews.map(({ findings }) => scoreRun(evalCase.expected, findings));

  // Recall and line accuracy count required findings only; optional ones only keep precision honest.
  const found = scores.flatMap(({ expected }) => expected.filter((entry) => entry.found && !entry.finding.optional));
  const findingsCount = reviews.reduce((sum, { findings }) => sum + findings.length, 0);
  const unexpected = scores.flatMap((score) => score.unexpected);
  const rejected = reviews.flatMap((review) => review.rejected);
  const requiredCount = evalCase.expected.filter((expected) => !expected.optional).length;

  const caseTotals = {
    expected: requiredCount * reviews.length,
    found: found.length,
    lineCorrect: found.filter((entry) => entry.lineCorrect).length,
    findings: findingsCount,
    unexpected: unexpected.length,
  };
  totals.expected += caseTotals.expected;
  totals.found += caseTotals.found;
  totals.lineCorrect += caseTotals.lineCorrect;
  totals.findings += caseTotals.findings;
  totals.unexpected += caseTotals.unexpected;

  console.log(`\n=== ${evalCase.name}: ${reviews.length}/${settled.length} runs scored`);
  for (const failure of failures) console.log(`  failed run: ${failure instanceof Error ? failure.message : String(failure)}`);
  if (degraded.length > 0) {
    const failedTools = Map.groupBy(degraded.flatMap(({ failedChecks }) => failedChecks), (name) => name);
    const toolSummary = [...failedTools].map(([name, list]) => `${name} ×${list.length}`).join(', ');
    console.log(`  degraded runs (not scored): ${degraded.length}, tool errors: ${toolSummary}`);
  }
  console.log(
    `  findings ${caseTotals.findings}   recall ${percent(caseTotals.found, caseTotals.expected)}   precision ${percent(caseTotals.findings - caseTotals.unexpected, caseTotals.findings)}   lines ${percent(caseTotals.lineCorrect, caseTotals.found)}   hallucinated rules ${rejected.length}`,
  );

  for (const [i, expected] of evalCase.expected.entries()) {
    const entries = scores.map((score) => score.expected[i]).filter((entry) => entry !== undefined);
    const hits = entries.filter((entry) => entry.found).length;
    const lineHits = entries.filter((entry) => entry.lineCorrect).length;
    const marker = expected.optional ? '?' : hits === reviews.length ? ' ' : '!';
    console.log(`  ${marker} ${expected.source.padEnd(14)} ${basename(expected.file).padEnd(20)} found ${hits}/${reviews.length}   line ok ${lineHits}/${hits}`);
  }

  const unexpectedCounts = Map.groupBy(unexpected, (finding) => `${findingSource(finding)} @ ${basename(finding.file)}:${finding.line}`);
  for (const [label, list] of unexpectedCounts) console.log(`  + unexpected ${label}  (${list.length}×)`);
}

console.log(
  `\n=== TOTAL   recall ${percent(totals.found, totals.expected)}   precision ${percent(totals.findings - totals.unexpected, totals.findings)}   lines ${percent(totals.lineCorrect, totals.found)}`,
);
