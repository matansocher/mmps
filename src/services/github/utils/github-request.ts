import type { Octokit } from '@octokit/rest';
import { getErrorMessage, Logger } from '@core/utils';
import { GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from '../constants';
import type { GitHubServiceResponse } from '../types';
import { getOctokit } from './octokit';

const logger = new Logger('github');

export const REPO_PARAMS = { owner: GITHUB_REPO_OWNER, repo: GITHUB_REPO_NAME };

// `description` completes the sentence "Failed to ..." in the error the model relays to the user.
export async function githubRequest<T>(description: string, run: (octokit: Octokit) => Promise<T>): Promise<GitHubServiceResponse<T>> {
  try {
    return { success: true, data: await run(getOctokit()) };
  } catch (err) {
    const error = `Failed to ${description}: ${getErrorMessage(err)}`;
    logger.error(error);
    return { success: false, error };
  }
}
