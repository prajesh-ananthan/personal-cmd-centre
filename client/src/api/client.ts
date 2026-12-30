import type {
  AuthMeResponse,
  DashboardResponse,
  PinnedPriority,
  UserSettingsResponse,
} from '@pcc/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // Keep fallback message.
    }
    throw new ApiError(res.status, message);
  }

  return (await res.json()) as T;
}

export const api = {
  getMe: () => request<AuthMeResponse>('/auth/me'),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  getDashboard: () => request<DashboardResponse>('/api/dashboard'),
  refreshDashboard: () => request<DashboardResponse>('/api/dashboard/refresh', { method: 'POST' }),
  updateTimezone: (timezone: string) =>
    request<UserSettingsResponse>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ timezone }),
    }),
  savePriorities: (items: PinnedPriority[]) =>
    request<{ items: PinnedPriority[]; updatedAt: string }>('/api/priorities', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),
  saveCalendarSelection: (selectedCalendarIds: string[] | null) =>
    request<DashboardResponse>('/api/calendars/selection', {
      method: 'PUT',
      body: JSON.stringify({ selectedCalendarIds }),
    }),
};
