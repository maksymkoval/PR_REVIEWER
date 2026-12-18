import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { z } from 'zod';
import { MARKER, toGithubReview } from './githubReview.js';
import { DiffTooLargeError, missingApiKeys, reviewDiff } from './review.js';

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

// A change too large to review is reported on the pull request, where its author will see it, not only
// in the workflow log.
const review = await reviewDiff({ diff, repoPath }).catch((error: unknown) => {
  if (error instanceof DiffTooLargeError) return error;
  throw error;
});
const githubReview =
  review instanceof DiffTooLargeError
    ? { commit_id: head.sha, event: 'COMMENT', body: `### PR Reviewer\n\n${review.message}\n\n${MARKER}`, comments: [] }
    : toGithubReview(review, diff, head.sha);

const repoApi = `${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${env('GITHUB_REPOSITORY')}`;
const token = env('GITHUB_TOKEN');

const github = async (method: string, path: string, body?: unknown): Promise<unknown> => {
  const response = await fetch(`${repoApi}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`GitHub API ${method} ${path} failed: ${response.status} ${await response.text()}`);
  return response.status === 204 ? undefined : response.json();
};

const PAGE_SIZE = 100;
const listAll = async <T>(path: string, item: z.ZodType<T>): Promise<T[]> => {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const items = z.array(item).parse(await github('GET', `${path}?per_page=${PAGE_SIZE}&page=${page}`));
    all.push(...items);
    if (items.length < PAGE_SIZE) return all;
  }
};

// Post first, then clean up: if posting fails, the pull request keeps the previous review.
const posted = z.object({ id: z.number() }).parse(await github('POST', `/pulls/${number}/reviews`, githubReview));

// Every push reviews the pull request again. Earlier inline comments are deleted, and earlier review bodies,
// which GitHub doesn't let us delete, are replaced, so the pull request shows only the latest review.
const SUPERSEDED = `_Superseded by a newer PR Reviewer review._\n${MARKER}`;
const comments = await listAll(
  `/pulls/${number}/comments`,
  z.object({ id: z.number(), body: z.string(), pull_request_review_id: z.number().nullable() }),
);
for (const comment of comments) {
  if (comment.body.includes(MARKER) && comment.pull_request_review_id !== posted.id) {
    await github('DELETE', `/pulls/comments/${comment.id}`);
  }
}
const reviews = await listAll(`/pulls/${number}/reviews`, z.object({ id: z.number(), body: z.string() }));
for (const old of reviews) {
  if (old.body.includes(MARKER) && old.id !== posted.id && old.body !== SUPERSEDED) {
    await github('PUT', `/pulls/${number}/reviews/${old.id}`, { body: SUPERSEDED });
  }
}

console.log(
  review instanceof DiffTooLargeError
    ? `PR Reviewer: ${review.message}`
    : `PR Reviewer: ${review.findings.length} findings, ${githubReview.comments.length} inline. ${review.summary}`,
);
