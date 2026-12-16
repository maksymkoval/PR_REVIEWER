import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

// The client starts this server from any directory, so load .env from the project root, not the cwd.
// quiet: stdout is the MCP protocol channel, so nothing else may be printed to it.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

// Imported after dotenv: the rules DB pool reads DATABASE_URL when its module loads.
const { reviewDiff } = await import('./review.js');

const execFileAsync = promisify(execFile);

const server = new McpServer({ name: 'pr-reviewer', version: '1.0.0' });

server.registerTool(
  'review_diff',
  {
    title: 'Review a git diff',
    description:
      "Review the changes in a git repository against the team's rules: retrieves the relevant rules, runs ESLint and the tests, and returns structured findings (file, line, rule id, problem, fix). The server runs `git diff <base>` itself, so pass the repo path, not the diff. Untracked files are not part of git diff: stage them first.",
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
    // execFile, not a shell: base goes to git as one argument, so it can't inject shell commands.
    // -C instead of cwd: for a missing directory git says so, where a bad cwd gives a misleading "spawn git ENOENT".
    const { stdout: diff } = await execFileAsync('git', ['-C', repoPath, 'diff', base], { maxBuffer: 10 * 1024 * 1024 });
    if (!diff.trim()) {
      return { content: [{ type: 'text', text: `No changes between ${base} and the working tree in ${repoPath}.` }], isError: true };
    }

    const { summary, findings, toolErrors } = await reviewDiff({ diff, repoPath });
    return { content: [{ type: 'text', text: JSON.stringify({ summary, findings, toolErrors }, null, 2) }] };
  },
);

await server.connect(new StdioServerTransport());
