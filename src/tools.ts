import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { tool } from 'ai';
import { z } from 'zod';

const resolveInsideRepo = (repoRoot: string, relativePath: string): string => {
  const absolutePath = resolve(repoRoot, relativePath);
  if (!absolutePath.startsWith(repoRoot + sep)) {
    throw new Error(`Path "${relativePath}" is outside the repository.`);
  }
  return absolutePath;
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
  };
};
