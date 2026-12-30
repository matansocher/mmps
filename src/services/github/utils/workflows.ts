import type { Octokit } from '@octokit/rest';
import { getErrorMessage, Logger } from '@core/utils';
import { HEROKU_DEPLOY_DEFAULT_REF } from '../constants';
import type { CheckAnnotation, GitHubServiceResponse, JobLogExcerpt, ListWorkflowRunsInput, TriggerWorkflowResult, WorkflowRun, WorkflowRunDetails } from '../types';
import { extractLogExcerpt } from './extract-log-excerpt';
import { githubRequest, REPO_PARAMS } from './github-request';
import { mapAnnotation, mapWorkflowJob, mapWorkflowRun } from './mappers';

const logger = new Logger('github:workflows');

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;

type RunStatus = NonNullable<Parameters<Octokit['actions']['listWorkflowRunsForRepo']>[0]>['status'];

export async function triggerWorkflow(workflow: string, ref: string = HEROKU_DEPLOY_DEFAULT_REF): Promise<GitHubServiceResponse<TriggerWorkflowResult>> {
  return githubRequest(`trigger workflow '${workflow}' on ref '${ref}'`, async (octokit) => {
    await octokit.actions.createWorkflowDispatch({ ...REPO_PARAMS, workflow_id: workflow, ref });
    return { workflow, ref };
  });
}

export async function listWorkflowRuns({ workflow, branch, status, limit }: ListWorkflowRunsInput = {}): Promise<GitHubServiceResponse<readonly WorkflowRun[]>> {
  return githubRequest(`list workflow runs${workflow ? ` for '${workflow}'` : ''}`, async (octokit) => {
    const params = { ...REPO_PARAMS, branch, status: status as RunStatus, per_page: Math.min(Math.max(limit || DEFAULT_LIMIT, 1), MAX_LIMIT) };
    const { data } = workflow ? await octokit.actions.listWorkflowRuns({ ...params, workflow_id: workflow }) : await octokit.actions.listWorkflowRunsForRepo(params);
    return data.workflow_runs.map(mapWorkflowRun);
  });
}

export async function getWorkflowRun(runId: number): Promise<GitHubServiceResponse<WorkflowRunDetails>> {
  return githubRequest(`get workflow run ${runId}`, async (octokit) => {
    const [run, runJobs] = await Promise.all([
      octokit.actions.getWorkflowRun({ ...REPO_PARAMS, run_id: runId }),
      octokit.actions.listJobsForWorkflowRun({ ...REPO_PARAMS, run_id: runId, per_page: 100 }),
    ]);
    const jobs = runJobs.data.jobs.map(mapWorkflowJob);
    const failedJobs = jobs.filter((job) => job.conclusion === 'failure');
    const annotations = await Promise.all(failedJobs.map((job) => getJobAnnotations(octokit, job.id)));
    return { run: mapWorkflowRun(run.data), jobs, annotations: annotations.flat() };
  });
}

// A job id is also its check-run id, so annotations can be fetched per job
async function getJobAnnotations(octokit: Octokit, jobId: number): Promise<readonly CheckAnnotation[]> {
  try {
    const { data } = await octokit.checks.listAnnotations({ ...REPO_PARAMS, check_run_id: jobId });
    return data.map((annotation) => mapAnnotation(jobId, annotation));
  } catch (err) {
    logger.warn(`Failed to get annotations for job ${jobId}: ${getErrorMessage(err)}`);
    return [];
  }
}

export async function getJobLog(jobId: number, tailLines?: number): Promise<GitHubServiceResponse<JobLogExcerpt>> {
  return githubRequest(`get log for job ${jobId}`, async (octokit) => {
    const { data } = await octokit.actions.downloadJobLogsForWorkflowRun({ ...REPO_PARAMS, job_id: jobId });
    const rawLog = typeof data === 'string' ? data : String(data ?? '');
    return { jobId, ...extractLogExcerpt(rawLog, { tailLines }) };
  });
}
