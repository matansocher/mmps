import type { GitHubServiceResponse, IssueComment, MergePullRequestResult, PullRequest, PullRequestCheck, PullRequestFile, PullRequestReview } from '../types';
import { githubRequest, REPO_PARAMS } from './github-request';
import { mapComment, mapPullRequest } from './mappers';

export async function listPullRequests(state: 'open' | 'closed' = 'open'): Promise<GitHubServiceResponse<readonly PullRequest[]>> {
  return githubRequest('list pull requests', async (octokit) => {
    const { data } = await octokit.pulls.list({ ...REPO_PARAMS, state });
    return data.map(mapPullRequest);
  });
}

export async function getPullRequest(prNumber: number): Promise<GitHubServiceResponse<PullRequest>> {
  return githubRequest(`get PR #${prNumber}`, async (octokit) => {
    const { data } = await octokit.pulls.get({ ...REPO_PARAMS, pull_number: prNumber });
    return mapPullRequest(data);
  });
}

export async function listPRFiles(prNumber: number): Promise<GitHubServiceResponse<readonly PullRequestFile[]>> {
  return githubRequest(`list files for PR #${prNumber}`, async (octokit) => {
    const { data } = await octokit.pulls.listFiles({ ...REPO_PARAMS, pull_number: prNumber });
    return data.map(({ filename, status, additions, deletions, changes }) => ({ filename, status, additions, deletions, changes }));
  });
}

export async function getPRReviews(prNumber: number): Promise<GitHubServiceResponse<readonly PullRequestReview[]>> {
  return githubRequest(`get reviews for PR #${prNumber}`, async (octokit) => {
    const { data } = await octokit.pulls.listReviews({ ...REPO_PARAMS, pull_number: prNumber });
    return data.map((review) => ({
      id: review.id,
      user: review.user?.login ?? null,
      state: review.state,
      body: review.body,
      submittedAt: review.submitted_at ?? null,
      url: review.html_url,
    }));
  });
}

export async function getPRChecks(prNumber: number): Promise<GitHubServiceResponse<readonly PullRequestCheck[]>> {
  return githubRequest(`get PR checks for #${prNumber}`, async (octokit) => {
    const pr = await octokit.pulls.get({ ...REPO_PARAMS, pull_number: prNumber });
    const { data } = await octokit.checks.listForRef({ ...REPO_PARAMS, ref: pr.data.head.sha });
    return data.check_runs.map((run) => ({
      name: run.name,
      status: run.status,
      conclusion: run.conclusion ?? null,
      startedAt: run.started_at ?? null,
      completedAt: run.completed_at ?? null,
      url: run.html_url ?? null,
    }));
  });
}

export async function createPullRequestComment(prNumber: number, body: string): Promise<GitHubServiceResponse<IssueComment>> {
  return githubRequest(`comment on PR #${prNumber}`, async (octokit) => {
    const { data } = await octokit.issues.createComment({ ...REPO_PARAMS, issue_number: prNumber, body });
    return mapComment(data);
  });
}

export async function mergePullRequest(prNumber: number, mergeMethod: 'merge' | 'squash' | 'rebase' = 'squash'): Promise<GitHubServiceResponse<MergePullRequestResult>> {
  return githubRequest(`merge PR #${prNumber}`, async (octokit) => {
    const { data } = await octokit.pulls.merge({ ...REPO_PARAMS, pull_number: prNumber, merge_method: mergeMethod });
    return { merged: data.merged, message: data.message, sha: data.sha };
  });
}
