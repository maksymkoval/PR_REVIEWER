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
