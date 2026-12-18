import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { tool } from 'ai';
import { z } from 'zod';
import { searchRules } from './rag.js';

type EslintFileResult = {
  filePath: string;
  messages: { line: number; ruleId: string | null; message: string }[];
};

type VitestReport = {
  numTotalTests: number;
  numFailedTests: number;
  testResults: {
    assertionResults: { status: string; fullName: string; failureMessages: string[] }[];
  }[];
};

const resolveInsideRepo = (repoRoot: string, relativePath: string): string => {
  const absolutePath = resolve(repoRoot, relativePath);
  if (!absolutePath.startsWith(repoRoot + sep)) {
    throw new Error(`Path "${relativePath}" is outside the repository.`);
  }
  return absolutePath;
};

// Linters and test runners exit non-zero when they find problems, which is a normal result for us.
// So this never rejects on the exit code: callers decide from the output whether the run itself failed.
const SECRET_NAME = /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i;

// ESLint configs and tests are code from the change under review, so they must not see our API keys or,
// in CI, tokens such as GITHUB_TOKEN. `npm run -s` also sets npm_config_loglevel=silent, which npx
// inherits and then hides why it failed (e.g. "missing packages"), so that is dropped too.
export const childEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(env).filter(([name]) => !SECRET_NAME.test(name) && name !== 'npm_config_loglevel'),
  );

const runInRepo = (repoRoot: string, args: string[]) =>
  new Promise<{ stdout: string; stderr: string }>((resolvePromise) => {
    execFile(
      'npx',
      ['--no-install', ...args],
      { cwd: repoRoot, env: childEnv(process.env) },
      (_error, stdout, stderr) => resolvePromise({ stdout, stderr }),
    );
  });

const pathsSchema = z.object({
  paths: z.array(z.string()).min(1).describe('Paths relative to the repository root'),
});

export const createTools = (repoPath: string) => {
  const repoRoot = resolve(repoPath);

  return {
    searchRules: tool({
      description:
        "Search the team's review rules. Pass short plain-language queries that describe what the changed code does, including code that looks fine (e.g. 'does arithmetic on a numeric field', 'reads a record from the database', 'logs a value', 'renders a list of items', 'exports a constant'), plus any concern you already notice. Also search for each universal problem you intend to report (e.g. 'missing tests'), so a team rule that covers it can be cited. Returns the matching rules with their ids.",
      inputSchema: z.object({
        queries: z
          .array(z.string())
          .min(1)
          .describe('One query per thing the changed code does, in plain English'),
      }),
      execute: async ({ queries }) => searchRules(queries),
    }),

    readFile: tool({
      description:
        'Read a file from the repository under review. Use it to see the full context of a changed file or the code it imports (types, helpers, the db client).',
      inputSchema: z.object({
        path: z.string().describe('Path relative to the repository root, e.g. src/lib/db.ts'),
      }),
      execute: async ({ path }) => readFile(resolveInsideRepo(repoRoot, path), 'utf8'),
    }),

    runEslint: tool({
      description:
        "Run the repository's own ESLint config on the given files. Returns objective lint violations (file, line, rule). Run it on the changed files and treat its output as facts.",
      inputSchema: pathsSchema,
      execute: async ({ paths }) => {
        const files = paths.map((path) => resolveInsideRepo(repoRoot, path));
        const { stdout, stderr } = await runInRepo(repoRoot, ['eslint', '--format', 'json', ...files]);
        if (!stdout) throw new Error(`ESLint failed: ${stderr}`);

        const report: EslintFileResult[] = JSON.parse(stdout);
        return report.flatMap(({ filePath, messages }) =>
          messages.map(({ line, ruleId, message }) => ({
            file: relative(repoRoot, filePath),
            line,
            rule: ruleId,
            message,
          })),
        );
      },
    }),

    runTests: tool({
      description:
        'Run the tests that import the given source files (vitest related). Returns how many tests cover them and which failed. totalTests = 0 means no test covers these files.',
      inputSchema: pathsSchema,
      execute: async ({ paths }) => {
        const files = paths.map((path) => resolveInsideRepo(repoRoot, path));
        const outputDir = await mkdtemp(join(tmpdir(), 'pr-reviewer-'));
        const outputFile = join(outputDir, 'report.json');

        try {
          const { stderr } = await runInRepo(repoRoot, [
            'vitest', 'related', '--run', '--passWithNoTests',
            '--reporter=json', `--outputFile=${outputFile}`, ...files,
          ]);
          const report: VitestReport = JSON.parse(
            await readFile(outputFile, 'utf8').catch(() => {
              throw new Error(`Vitest failed: ${stderr}`);
            }),
          );
          return {
            totalTests: report.numTotalTests,
            failedTests: report.numFailedTests,
            failures: report.testResults
              .flatMap(({ assertionResults }) => assertionResults)
              .filter(({ status }) => status === 'failed')
              .map(({ fullName, failureMessages }) => ({ test: fullName, error: failureMessages[0]?.split('\n')[0] })),
          };
        } finally {
          await rm(outputDir, { recursive: true, force: true });
        }
      },
    }),
  };
};
