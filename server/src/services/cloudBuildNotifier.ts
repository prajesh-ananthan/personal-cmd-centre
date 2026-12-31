import { z } from 'zod';

const pubSubPushEnvelopeSchema = z.object({
  message: z.object({
    data: z.string().min(1),
    attributes: z.record(z.string()).optional(),
    messageId: z.string().optional(),
  }),
  subscription: z.string().optional(),
});

const cloudBuildPayloadSchema = z.object({
  id: z.string().optional(),
  projectId: z.string().optional(),
  status: z.string().min(1),
  substitutions: z.record(z.string()).optional(),
  source: z
    .object({
      repoSource: z
        .object({
          repoName: z.string().optional(),
          branchName: z.string().optional(),
          tagName: z.string().optional(),
          commitSha: z.string().optional(),
        })
        .optional(),
      gitSource: z
        .object({
          url: z.string().optional(),
          revision: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
  sourceProvenance: z
    .object({
      resolvedRepoSource: z
        .object({
          repoName: z.string().optional(),
          commitSha: z.string().optional(),
        })
        .optional(),
      resolvedGitSource: z
        .object({
          url: z.string().optional(),
          revision: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

export type CloudBuildPayload = z.infer<typeof cloudBuildPayloadSchema>;

const FAILURE_STATUSES = new Set(['FAILURE', 'INTERNAL_ERROR', 'TIMEOUT']);

export interface CloudBuildNotificationSummary {
  status: string;
  outcome: 'success' | 'failure';
  repo: string;
  branch: string;
  shortSha: string;
}

export type CloudBuildEvaluationResult =
  | { action: 'notify'; summary: CloudBuildNotificationSummary }
  | { action: 'ignored'; reason: 'status' | 'repo_filtered'; status: string };

export interface SlackWebhookMessage {
  text: string;
  blocks: Array<
    | {
        type: 'section';
        text: { type: 'mrkdwn'; text: string };
      }
    | {
        type: 'section';
        fields: Array<{ type: 'mrkdwn'; text: string }>;
      }
  >;
}

function parseRepoFromGitUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    const cleaned = parsed.pathname.replace(/^\/+/, '').replace(/\.git$/i, '');
    return cleaned || undefined;
  } catch {
    return undefined;
  }
}

function toShortSha(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 7);
}

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const val of values) {
    if (val && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function escapeSlackMrkdwn(input: string): string {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function parseCloudBuildPubSubMessage(body: unknown): CloudBuildPayload | null {
  const envelope = pubSubPushEnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    return null;
  }

  let decodedJson: unknown;
  try {
    const raw = Buffer.from(envelope.data.message.data, 'base64').toString('utf8');
    decodedJson = JSON.parse(raw);
  } catch {
    return null;
  }

  const parsedBuild = cloudBuildPayloadSchema.safeParse(decodedJson);
  if (!parsedBuild.success) {
    return null;
  }

  return parsedBuild.data;
}

function matchesRepoFilter(
  repo: string,
  serviceName: string | undefined,
  repoFilters: string[],
): boolean {
  if (repoFilters.length === 0) {
    return true;
  }

  const normalizedRepo = repo.trim().toLowerCase();
  const normalizedService = serviceName?.trim().toLowerCase();

  return repoFilters.some((filter) => {
    if (!filter) return false;
    if (normalizedRepo === filter || normalizedRepo.endsWith(`/${filter}`)) {
      return true;
    }
    if (normalizedService && normalizedService === filter) {
      return true;
    }
    return false;
  });
}

export function evaluateCloudBuildNotification(
  build: CloudBuildPayload,
  repoFilters: string[] = [],
): CloudBuildEvaluationResult {
  const status = build.status.trim().toUpperCase();
  const isSuccess = status === 'SUCCESS';
  const isFailure = FAILURE_STATUSES.has(status);

  if (!isSuccess && !isFailure) {
    return { action: 'ignored', reason: 'status', status };
  }

  const subs = build.substitutions;
  const repoSource = build.source?.repoSource;
  const gitSource = build.source?.gitSource;
  const resolvedRepo = build.sourceProvenance?.resolvedRepoSource;
  const resolvedGit = build.sourceProvenance?.resolvedGitSource;

  const repo =
    firstNonEmpty(
      subs?.REPO_FULL_NAME,
      subs?.REPO_NAME,
      repoSource?.repoName,
      resolvedRepo?.repoName,
      parseRepoFromGitUrl(gitSource?.url),
      parseRepoFromGitUrl(resolvedGit?.url),
      subs?._SERVICE,
    ) ?? 'unknown';

  const branch =
    firstNonEmpty(
      subs?.BRANCH_NAME,
      subs?.TAG_NAME ? `tag:${subs.TAG_NAME}` : undefined,
      repoSource?.branchName,
      repoSource?.tagName ? `tag:${repoSource.tagName}` : undefined,
      gitSource?.revision,
    ) ?? 'n/a';

  const shortSha =
    firstNonEmpty(
      subs?.SHORT_SHA,
      toShortSha(subs?.COMMIT_SHA),
      toShortSha(resolvedRepo?.commitSha),
      toShortSha(resolvedGit?.revision),
      toShortSha(repoSource?.commitSha),
    ) ?? 'n/a';

  if (!matchesRepoFilter(repo, subs?._SERVICE, repoFilters)) {
    return { action: 'ignored', reason: 'repo_filtered', status };
  }

  return {
    action: 'notify',
    summary: {
      status,
      outcome: isSuccess ? 'success' : 'failure',
      repo,
      branch,
      shortSha,
    },
  };
}

export function buildSlackCloudBuildMessage(
  summary: CloudBuildNotificationSummary,
): SlackWebhookMessage {
  const emoji =
    summary.status === 'SUCCESS' ? '✅' : summary.status === 'TIMEOUT' ? '⏱️' : '❌';
  const headline =
    summary.status === 'SUCCESS'
      ? 'Cloud Build Succeeded'
      : summary.status === 'TIMEOUT'
        ? 'Cloud Build Timed Out'
        : 'Cloud Build Failed';

  const safeRepo = escapeSlackMrkdwn(summary.repo);
  const safeBranch = escapeSlackMrkdwn(summary.branch);
  const safeSha = escapeSlackMrkdwn(summary.shortSha);
  const safeStatus = escapeSlackMrkdwn(summary.status);

  return {
    text: `${emoji} ${headline} — ${summary.repo} (${summary.branch} @ ${summary.shortSha})`,
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `${emoji} *${headline}*`,
        },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Repo:*\n${safeRepo}` },
          { type: 'mrkdwn', text: `*Branch:*\n\`${safeBranch}\`` },
          { type: 'mrkdwn', text: `*Commit:*\n\`${safeSha}\`` },
          { type: 'mrkdwn', text: `*Status:*\n\`${safeStatus}\`` },
        ],
      },
    ],
  };
}

export async function sendSlackWebhook(
  webhookUrl: string,
  payload: SlackWebhookMessage,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchImpl(webhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(`Slack webhook request failed with status ${res.status}.`);
  }
}
