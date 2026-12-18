import { commentableLines } from './diff.js';
import { type Finding, findingSource, type Review } from './review.js';

export type GithubReview = {
  commit_id: string;
  event: 'COMMENT';
  body: string;
  comments: { path: string; line: number; side: 'RIGHT'; body: string }[];
};

// Hidden in the rendered comment. It marks what this tool posted, so the next run can replace it.
export const MARKER = '<!-- pr-reviewer -->';

const findingTitle = (finding: Finding) => `**${finding.severity.toUpperCase()}** · ${findingSource(finding)}`;

const commentBody = (finding: Finding) =>
  `${findingTitle(finding)}: ${finding.problem}\n\n**Fix:** ${finding.fix}\n${MARKER}`;

const listItem = (finding: Finding) =>
  `- \`${finding.file}:${finding.line}\` ${findingTitle(finding)}: ${finding.problem}\n  **Fix:** ${finding.fix}`;

// Findings on lines in the diff become inline comments. The rest go into the review body: GitHub rejects
// the whole review if a single comment points at a line outside the diff.
export const toGithubReview = (review: Review, diff: string, commitId: string): GithubReview => {
  const linesByFile = commentableLines(diff);
  const isInline = (finding: Finding) => linesByFile.get(finding.file)?.has(finding.line) ?? false;
  const inline = review.findings.filter(isInline);
  const elsewhere = review.findings.filter((finding) => !isInline(finding));

  const body = [
    '### PR Reviewer',
    review.summary,
    elsewhere.length > 0 ? `**Findings outside the changed lines**\n\n${elsewhere.map(listItem).join('\n')}` : '',
    review.failedChecks.length > 0 ? `_Checks that failed to run: ${review.failedChecks.join(', ')}._` : '',
    review.skippedFiles.length > 0 ? `_Not reviewed (generated or binary): ${review.skippedFiles.join(', ')}._` : '',
    MARKER,
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    commit_id: commitId,
    event: 'COMMENT',
    body,
    comments: inline.map((finding) => ({
      path: finding.file,
      line: finding.line,
      side: 'RIGHT',
      body: commentBody(finding),
    })),
  };
};
