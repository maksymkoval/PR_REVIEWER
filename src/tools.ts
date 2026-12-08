import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { tool } from 'ai';
import { z } from 'zod';

const execFileAsync = promisify(execFile);

type EslintFileResult = {
  filePath: string;
  messages: { line: number; ruleId: string | null; message: string }[];
};

const resolveInsideRepo = (repoRoot: string, relativePath: string): string => {
  const absolutePath = resolve(repoRoot, relativePath);
  if (!absolutePath.startsWith(repoRoot + sep)) {
    throw new Error(`Path "${relativePath}" is outside the repository.`);
  }
  return absolutePath;
};

// ESLint exits with code 1 when it finds problems, which execFile treats as a failure.
// The JSON report is still on stdout, so we recover it from the error.
const runEslintJson = async (repoRoot: string, files: string[]): Promise<string> => {
  const args = ['--no-install', 'eslint', '--format', 'json', ...files];
  try {
    const { stdout } = await execFileAsync('npx', args, { cwd: repoRoot });
    return stdout;
  } catch (error) {
    const stdout = (error as { stdout?: string }).stdout;
    if (stdout) return stdout;
    throw error;
  }
};

export const createTools = (repoPath: string) => {
  const repoRoot = resolve(repoPath);

  return {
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
      inputSchema: z.object({
        paths: z.array(z.string()).min(1).describe('Paths relative to the repository root'),
      }),
      execute: async ({ paths }) => {
        const files = paths.map((path) => resolveInsideRepo(repoRoot, path));
        const report: EslintFileResult[] = JSON.parse(await runEslintJson(repoRoot, files));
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
  };
};
