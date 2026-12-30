import type { CreateIssueInput, GitHubServiceResponse, Issue, IssueComment, UpdateIssueInput } from '../types';
import { githubRequest, REPO_PARAMS } from './github-request';
import { mapComment, mapIssue } from './mappers';

export async function createIssue({ title, body, labels, assignees }: CreateIssueInput): Promise<GitHubServiceResponse<Issue>> {
  return githubRequest('create issue', async (octokit) => {
    const { data } = await octokit.issues.create({ ...REPO_PARAMS, title, body, labels: labels && [...labels], assignees: assignees && [...assignees] });
    return mapIssue(data);
  });
}

export async function getIssue(issueNumber: number): Promise<GitHubServiceResponse<Issue>> {
  return githubRequest(`get issue #${issueNumber}`, async (octokit) => {
    const { data } = await octokit.issues.get({ ...REPO_PARAMS, issue_number: issueNumber });
    return mapIssue(data);
  });
}

export async function updateIssue(issueNumber: number, { title, body, state, labels, assignees }: UpdateIssueInput): Promise<GitHubServiceResponse<Issue>> {
  return githubRequest(`update issue #${issueNumber}`, async (octokit) => {
    const { data } = await octokit.issues.update({
      ...REPO_PARAMS,
      issue_number: issueNumber,
      title,
      body,
      state,
      labels: labels && [...labels],
      assignees: assignees && [...assignees],
    });
    return mapIssue(data);
  });
}

export async function listIssues(state: 'open' | 'closed' = 'open', labels?: readonly string[]): Promise<GitHubServiceResponse<readonly Issue[]>> {
  return githubRequest('list issues', async (octokit) => {
    const { data } = await octokit.issues.listForRepo({ ...REPO_PARAMS, state, labels: labels?.join(',') });
    return data.map(mapIssue);
  });
}

export async function createIssueComment(issueNumber: number, body: string): Promise<GitHubServiceResponse<IssueComment>> {
  return githubRequest(`comment on issue #${issueNumber}`, async (octokit) => {
    const { data } = await octokit.issues.createComment({ ...REPO_PARAMS, issue_number: issueNumber, body });
    return mapComment(data);
  });
}

export async function addLabels(issueNumber: number, labels: string[]): Promise<GitHubServiceResponse<string[]>> {
  return githubRequest(`add labels to #${issueNumber}`, async (octokit) => {
    const { data } = await octokit.issues.addLabels({ ...REPO_PARAMS, issue_number: issueNumber, labels });
    return data.map((label) => label.name);
  });
}
