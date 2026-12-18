import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { z } from 'zod';
import { toGithubReview } from './githubReview.js';
import { missingApiKeys, reviewDiff } from './review.js';

// Entry point of the GitHub Action: reviews the pull request that triggered the workflow and posts the
// findings as one review. GITHUB_* variables are set by the Actions runner, the keys by action.yml.
const execFileAsync = promisify(execFile);

const eventSchema = z.object({
  pull_request: z.object({
    number: z.number(),
    base: z.object({ sha: z.string() }),
    head: z.object({ sha: z.string() }),
  }),
});

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run this as a GitHub Action on a pull_request event.`);
  return value;
};

// Pull requests from forks get no secrets, so the keys are empty there. That is expected, not a failure.
const missing = missingApiKeys();
if (missing.length > 0) {
  console.log(`::notice::PR Reviewer skipped: ${missing.join(' and ')} not available (e.g. a pull request from a fork).`);
  process.exit(0);
}

const event = eventSchema.safeParse(JSON.parse(await readFile(env('GITHUB_EVENT_PATH'), 'utf8')));
if (!event.success) throw new Error('PR Reviewer runs only on pull_request events.');
const { number, base, head } = event.data.pull_request;
const repoPath = env('GITHUB_WORKSPACE');

// base...head: only the pull request's own changes, from where it branched off. Line numbers refer to
// the head commit, which is what the workflow checks out and what the review comments are anchored to.
const { stdout: diff } = await execFileAsync('git', ['-C', repoPath, 'diff', `${base.sha}...${head.sha}`], {
  maxBuffer: 10 * 1024 * 1024,
});
if (!diff.trim()) {
  console.log('::notice::PR Reviewer skipped: the pull request has no changes.');
  process.exit(0);
}

const review = await reviewDiff({ diff, repoPath });
const githubReview = toGithubReview(review, diff, head.sha);

const response = await fetch(
  `${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${env('GITHUB_REPOSITORY')}/pulls/${number}/reviews`,
  {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env('GITHUB_TOKEN')}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify(githubReview),
  },
);
if (!response.ok) {
  throw new Error(`Posting the review failed: ${response.status} ${await response.text()}`);
}

console.log(
  `PR Reviewer: ${review.findings.length} findings, ${githubReview.comments.length} inline. ${review.summary}`,
);
