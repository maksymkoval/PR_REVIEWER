import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { reviewDiff } from './review.js';

// The client starts this server from any directory, so load .env from the project root, not the cwd.
// quiet: stdout is the MCP protocol channel, so nothing else may be printed to it.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const execFileAsync = promisify(execFile);
const MAX_BUFFER = 10 * 1024 * 1024;

// A new file as a diff against nothing. `git diff --no-index` exits with 1 when the paths differ, which is
// always the case here, so only other exit codes are errors.
const diffNewFile = (repoPath: string, file: string) =>
  new Promise<string>((resolvePromise, reject) => {
    execFile(
      'git',
      ['-C', repoPath, 'diff', '--no-index', '--', '/dev/null', file],
      { maxBuffer: MAX_BUFFER },
      (error, stdout) => (error && error.code !== 1 ? reject(error) : resolvePromise(stdout)),
    );
  });

// `git diff` covers only files git already tracks, but a new feature is mostly new files. Untracked files
// are added as new files (ignored ones stay out), so nobody has to remember to stage them first.
const diffWorkingTree = async (repoPath: string, base: string) => {
  // execFile, not a shell: base goes to git as one argument, so it can't inject shell commands.
  // -C instead of cwd: for a missing directory git says so, where a bad cwd gives a misleading "spawn git ENOENT".
  const { stdout: tracked } = await execFileAsync('git', ['-C', repoPath, 'diff', base], { maxBuffer: MAX_BUFFER });
  const { stdout: untracked } = await execFileAsync(
    'git',
    ['-C', repoPath, 'ls-files', '--others', '--exclude-standard', '-z'],
    { maxBuffer: MAX_BUFFER },
  );
  const newFiles = await Promise.all(
    untracked
      .split('\0')
      .filter(Boolean)
      .map((file) => diffNewFile(repoPath, file)),
  );
  return tracked + newFiles.join('');
};

const server = new McpServer({ name: 'pr-reviewer', version: '1.0.0' });

server.registerTool(
  'review_diff',
  {
    title: 'Review a git diff',
    description:
      "Review the changes in a git repository against the team's rules: retrieves the relevant rules, runs ESLint and the tests, and returns structured findings (file, line, rule id, problem, fix). The server runs `git diff <base>` itself, so pass the repo path, not the diff. Untracked files are included as new files; ignored files are not.",
    inputSchema: {
      repoPath: z.string().describe('Absolute path to the git repository with the changes'),
      base: z
        .string()
        // A value like "--output=/some/file" would reach git as an option and write a file.
        .regex(/^[^-]/, 'base must be a git ref, not an option')
        .default('HEAD')
        .describe("Git ref to diff against: 'HEAD' for uncommitted changes, or e.g. 'main' for a whole branch"),
    },
  },
  async ({ repoPath, base }) => {
    const diff = await diffWorkingTree(repoPath, base);
    if (!diff.trim()) {
      return { content: [{ type: 'text', text: `No changes between ${base} and the working tree in ${repoPath}.` }], isError: true };
    }

    const { summary, findings, skippedFiles, failedChecks } = await reviewDiff({ diff, repoPath });
    return {
      content: [{ type: 'text', text: JSON.stringify({ summary, findings, skippedFiles, failedChecks }, null, 2) }],
    };
  },
);

await server.connect(new StdioServerTransport());
