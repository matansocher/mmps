export type Issue = {
  readonly id: number;
  readonly number: number;
  readonly title: string;
  readonly body: string | null;
  readonly state: 'open' | 'closed';
  readonly labels: readonly string[];
  readonly assignees: readonly { readonly login: string }[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly url: string;
};

export type PullRequest = {
  readonly id: number;
  readonly number: number;
  readonly title: string;
  readonly body: string | null;
  readonly state: 'open' | 'closed' | 'merged';
  readonly labels: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly url: string;
};

export type IssueComment = {
  readonly id: number;
  readonly body?: string;
  readonly createdAt: string;
  readonly url: string;
};

export type CreateIssueInput = {
  readonly title: string;
  readonly body?: string;
  readonly labels?: readonly string[];
  readonly assignees?: readonly string[];
};

export type UpdateIssueInput = {
  readonly title?: string;
  readonly body?: string;
  readonly state?: 'open' | 'closed';
  readonly labels?: readonly string[];
  readonly assignees?: readonly string[];
};

export type PullRequestFile = {
  readonly filename: string;
  readonly status: string;
  readonly additions: number;
  readonly deletions: number;
  readonly changes: number;
};

export type PullRequestReview = {
  readonly id: number;
  readonly user: string | null;
  readonly state: string;
  readonly body: string;
  readonly submittedAt: string | null;
  readonly url: string;
};

export type PullRequestCheck = {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly url: string | null;
};

export type GitHubServiceResponse<T> = {
  readonly success: boolean;
  readonly data?: T;
  readonly error?: string;
};

export type TriggerWorkflowResult = {
  readonly workflow: string;
  readonly ref: string;
};

export type MergePullRequestResult = {
  readonly merged: boolean;
  readonly message: string;
  readonly sha?: string;
};

export type WorkflowRun = {
  readonly id: number;
  readonly runNumber: number;
  readonly name: string | null;
  readonly workflowPath: string;
  readonly event: string;
  readonly branch: string | null;
  readonly headSha: string;
  readonly status: string | null;
  readonly conclusion: string | null;
  readonly createdAt: string;
  readonly url: string;
};

export type WorkflowJob = {
  readonly id: number;
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly failedSteps: readonly string[];
  readonly url: string | null;
};

export type CheckAnnotation = {
  readonly jobId: number;
  readonly path: string;
  readonly startLine: number;
  readonly level: string | null;
  readonly title: string | null;
  readonly message: string | null;
};

export type WorkflowRunDetails = {
  readonly run: WorkflowRun;
  readonly jobs: readonly WorkflowJob[];
  readonly annotations: readonly CheckAnnotation[];
};

export type ListWorkflowRunsInput = {
  readonly workflow?: string;
  readonly branch?: string;
  readonly status?: string;
  readonly limit?: number;
};

export type JobLogExcerpt = {
  readonly jobId: number;
  readonly totalLines: number;
  readonly errorLines: readonly string[];
  readonly excerpt: string;
  readonly truncated: boolean;
};
