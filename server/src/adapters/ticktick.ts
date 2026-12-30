import type { NormalizedTask, TaskPriority } from '@pcc/shared';
import type { AppConfig } from '../config.js';
import { formatTimeInTimezone, isoDateInTimezone } from '../services/dates.js';
import {
  AuthExpiredError,
  type AdapterContext,
  type DateWindow,
  type TaskFetchResult,
  type TaskProviderAdapter,
} from './types.js';

const TICKTICK_AUTH_URL = 'https://ticktick.com/oauth/authorize';
const TICKTICK_TOKEN_URL = 'https://ticktick.com/oauth/token';
const TICKTICK_API_BASE = 'https://api.ticktick.com/open/v1';
export const TICKTICK_READ_SCOPE = 'tasks:read';

export interface TickTickTokenSet {
  accessToken: string;
  expiresIn?: number;
  scope?: string;
}

export function buildTickTickConnectUrl(config: AppConfig, state: string): string {
  if (!config.TICKTICK_CLIENT_ID) {
    throw new Error('TICKTICK_CLIENT_ID is not configured.');
  }
  const url = new URL(TICKTICK_AUTH_URL);
  url.searchParams.set('client_id', config.TICKTICK_CLIENT_ID);
  url.searchParams.set('redirect_uri', config.ticktickCallbackUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', TICKTICK_READ_SCOPE);
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeTickTickCode(
  config: AppConfig,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TickTickTokenSet> {
  if (!config.TICKTICK_CLIENT_ID || !config.TICKTICK_CLIENT_SECRET) {
    throw new Error('TickTick OAuth credentials are not configured.');
  }

  const basicAuth = Buffer.from(
    `${config.TICKTICK_CLIENT_ID}:${config.TICKTICK_CLIENT_SECRET}`,
    'utf8',
  ).toString('base64');

  const body = new URLSearchParams({
    code,
    grant_type: 'authorization_code',
    redirect_uri: config.ticktickCallbackUrl,
    scope: TICKTICK_READ_SCOPE,
  });

  const res = await fetchImpl(TICKTICK_TOKEN_URL, {
    method: 'POST',
    headers: {
      authorization: `Basic ${basicAuth}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(`TickTick token exchange failed (${res.status}).`);
  }

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!json.access_token) {
    throw new Error('TickTick token response missing access_token.');
  }

  return {
    accessToken: json.access_token,
    expiresIn: json.expires_in,
    scope: json.scope,
  };
}

interface RawTickTickProject {
  id: string;
  name: string;
  closed?: boolean;
}

interface RawTickTickTask {
  id: string;
  title?: string;
  status?: number;
  priority?: number;
  dueDate?: string;
  isAllDay?: boolean;
}

interface RawProjectData {
  tasks?: RawTickTickTask[];
}

function mapPriority(priority: number | undefined): TaskPriority {
  if (priority === 5) return 'high';
  if (priority === 3) return 'medium';
  if (priority === 1) return 'low';
  return 'none';
}

function parseTickTickDueDate(
  rawDue: string,
  isAllDay: boolean,
  timezone: string,
): { dueDate: string; dueTime?: string } {
  // TickTick Open API typically returns e.g. "2026-12-30T19:00:00.000+0000" or ISO string.
  const normalized = rawDue.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const dueDate = isoDateInTimezone(normalized, timezone);
  if (isAllDay) {
    return { dueDate };
  }
  return {
    dueDate,
    dueTime: formatTimeInTimezone(normalized, timezone),
  };
}

export class TickTickAdapter implements TaskProviderAdapter {
  readonly providerId = 'ticktick' as const;
  readonly capabilities = { canRead: true as const, canWrite: false };

  async fetchPendingTasks(ctx: AdapterContext, window: DateWindow): Promise<TaskFetchResult> {
    const fetchImpl = ctx.fetchImpl ?? fetch;
    const headers = { authorization: `Bearer ${ctx.accessToken}` };

    const projectsRes = await fetchImpl(`${TICKTICK_API_BASE}/project`, { headers });
    if (projectsRes.status === 401 || projectsRes.status === 403) {
      throw new AuthExpiredError('TickTick authorization expired. Please reconnect.');
    }
    if (!projectsRes.ok) {
      throw new Error(`TickTick projects fetch failed (${projectsRes.status}).`);
    }

    const projects = ((await projectsRes.json()) as RawTickTickProject[]).filter((p) => !p.closed);

    const projectTargets: Array<{ id: string; name: string }> = [
      ...projects.map((p) => ({ id: p.id, name: p.name })),
      // Attempt Inbox explicitly in case Open API omits it from /project
      { id: 'inbox', name: 'Inbox' },
    ];

    const seenIds = new Set<string>();
    const allPendingTasks: NormalizedTask[] = [];
    const windowTasks: NormalizedTask[] = [];

    const dataResults = await Promise.allSettled(
      projectTargets.map(async (proj) => {
        const res = await fetchImpl(
          `${TICKTICK_API_BASE}/project/${encodeURIComponent(proj.id)}/data`,
          { headers },
        );
        if (res.status === 401 || res.status === 403) {
          throw new AuthExpiredError('TickTick authorization expired. Please reconnect.');
        }
        if (proj.id === 'inbox' && res.status === 404) {
          return { proj, tasks: [] as RawTickTickTask[] };
        }
        if (!res.ok) {
          throw new Error(`TickTick project data fetch failed (${res.status}).`);
        }
        const json = (await res.json()) as RawProjectData;
        return { proj, tasks: json.tasks ?? [] };
      }),
    );

    for (const result of dataResults) {
      if (result.status === 'rejected') {
        if (result.reason instanceof AuthExpiredError) {
          throw result.reason;
        }
        throw result.reason;
      }

      const { proj, tasks } = result.value;
      for (const task of tasks) {
        if (task.status !== 0 && task.status !== undefined) continue;
        if (!task.id || seenIds.has(task.id)) continue;
        seenIds.add(task.id);

        if (!task.dueDate) continue;

        const isAllDay = Boolean(task.isAllDay);
        const { dueDate, dueTime } = parseTickTickDueDate(task.dueDate, isAllDay, ctx.timezone);

        const bucket: NormalizedTask['bucket'] =
          dueDate < window.today ? 'overdue' : dueDate === window.today ? 'today' : 'upcoming';

        const normalized: NormalizedTask = {
          id: `ticktick:${task.id}`,
          sourceId: task.id,
          provider: 'ticktick',
          title: task.title?.trim() || '(Untitled task)',
          projectName: proj.name,
          dueDate,
          dueTime,
          isAllDay,
          priority: mapPriority(task.priority),
          bucket,
        };

        allPendingTasks.push(normalized);
        if (dueDate <= window.endDate) {
          windowTasks.push(normalized);
        }
      }
    }

    const rank = { high: 3, medium: 2, low: 1, none: 0 };
    windowTasks.sort(
      (a, b) => a.dueDate.localeCompare(b.dueDate) || rank[b.priority] - rank[a.priority],
    );

    return { allPendingTasks, windowTasks };
  }
}
