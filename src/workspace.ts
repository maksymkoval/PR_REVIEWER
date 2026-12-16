import { execFile } from 'node:child_process';
import { cp, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

// Runs `work` on a throwaway copy of the base repo with the diff applied, so the files the agent
// reads, lints and tests are exactly the ones in the diff. node_modules is linked, not copied.
export const withAppliedDiff = async <T>(
  baseRepo: string,
  diff: string,
  work: (repoPath: string) => Promise<T>,
): Promise<T> => {
  // realpath: on macOS tmpdir() is behind a symlink, and tools report real paths.
  const workDir = await realpath(await mkdtemp(join(tmpdir(), 'pr-reviewer-')));
  const repoPath = join(workDir, 'repo');

  try {
    await cp(baseRepo, repoPath, { recursive: true, filter: (source) => !source.endsWith('/node_modules') });
    await symlink(join(await realpath(baseRepo), 'node_modules'), join(repoPath, 'node_modules'));

    const patchFile = join(workDir, 'change.diff');
    await writeFile(patchFile, diff);
    await execFileAsync('git', ['apply', patchFile], { cwd: repoPath });

    return await work(repoPath);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
};
