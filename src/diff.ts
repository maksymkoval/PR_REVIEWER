// "@@ -12,7 +14,9 @@": the new file's part of this hunk starts at line 14.
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
const NUMBER_WIDTH = 4;

// Prefixes every added and context line with its line number in the new file ("+   9 | code"),
// so the model copies line numbers instead of counting them. Removed lines get no number:
// they don't exist in the new file, so a review comment can't point at them.
export const numberDiffLines = (diff: string): string => {
  let nextLine: number | null = null;

  return diff
    .split('\n')
    .map((line) => {
      const hunk = HUNK_HEADER.exec(line);
      if (hunk) {
        nextLine = Number(hunk[1]);
        return line;
      }
      // Outside a hunk ("diff --git", "--- a/…", "+++ b/…"): file headers, not code.
      if (line.startsWith('diff --git ')) nextLine = null;
      if (nextLine === null) return line;

      const [marker, code] = [line.slice(0, 1), line.slice(1)];
      if (marker === '-') return `-${' '.repeat(NUMBER_WIDTH)} | ${code}`;
      if (marker === '+' || marker === ' ') return `${marker}${String(nextLine++).padStart(NUMBER_WIDTH)} | ${code}`;
      return line;
    })
    .join('\n');
};

// "+++ b/src/a.ts": the file's path in the new version ("+++ /dev/null" for a deleted file).
const NEW_FILE_HEADER = /^\+\+\+ b\/(.+)$/;

// The new-file lines of each file that appear in the diff (added or context lines). GitHub accepts an
// inline review comment only on these lines and rejects the whole review if one comment points elsewhere.
export const commentableLines = (diff: string): Map<string, Set<number>> => {
  const linesByFile = new Map<string, Set<number>>();
  let file: Set<number> | null = null;
  let nextLine: number | null = null;

  for (const line of diff.split('\n')) {
    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      nextLine = Number(hunk[1]);
      continue;
    }
    if (line.startsWith('diff --git ')) {
      file = null;
      nextLine = null;
      continue;
    }
    if (nextLine === null) {
      const header = NEW_FILE_HEADER.exec(line);
      if (header) {
        file = new Set();
        linesByFile.set(header[1]!, file);
      }
      continue;
    }
    if (line.startsWith('+') || line.startsWith(' ')) file?.add(nextLine++);
  }
  return linesByFile;
};

// Files that change in a pull request but are not written by hand: lockfiles, minified or generated
// output, snapshots. A dependency bump alone can add thousands of lockfile lines, which would cost
// more than the rest of the review and pull the model's attention away from the code.
const GENERATED_FILE = [
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|Gemfile\.lock|composer\.lock|go\.sum)$/,
  /\.(min\.js|min\.css|map|snap)$/,
  /(^|\/)(dist|build|coverage)\//,
];
const FILE_HEADER = /^diff --git a\/.+ b\/(.+)$/m;
const BINARY = /^Binary files .* differ$/m;

// Splits the diff by file and drops generated and binary files, returning their paths so the review can
// say what it skipped.
export const withoutGeneratedFiles = (diff: string): { diff: string; skipped: string[] } => {
  const files = diff.split(/^(?=diff --git )/m);
  const isSkipped = (file: string) => {
    const path = FILE_HEADER.exec(file)?.[1];
    return path !== undefined && (BINARY.test(file) || GENERATED_FILE.some((pattern) => pattern.test(path)));
  };
  return {
    diff: files.filter((file) => !isSkipped(file)).join(''),
    skipped: files.filter(isSkipped).map((file) => FILE_HEADER.exec(file)?.[1] ?? ''),
  };
};
