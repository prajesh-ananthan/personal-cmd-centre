import type {
  NormalizedCalendar,
  NormalizedEvent,
  NormalizedTask,
  ProviderId,
} from '@pcc/shared';

export interface SourceCapabilities {
  canRead: true;
  canWrite: boolean;
}

export interface AdapterContext {
  accessToken: string;
  timezone: string;
  fetchImpl?: typeof fetch;
}

export interface DateWindow {
  today: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (today + 7)
  windowDays: string[]; // 8-day array
}

export interface TaskFetchResult {
  allPendingTasks: NormalizedTask[];
  windowTasks: NormalizedTask[];
}

export interface TaskProviderAdapter {
  readonly providerId: ProviderId;
  readonly capabilities: SourceCapabilities;
  fetchPendingTasks(ctx: AdapterContext, window: DateWindow): Promise<TaskFetchResult>;
}

export interface CalendarProviderAdapter {
  readonly providerId: ProviderId;
  readonly capabilities: SourceCapabilities;
  listCalendars(
    ctx: AdapterContext,
    selectedCalendarIds: string[] | null,
  ): Promise<NormalizedCalendar[]>;
  fetchEvents(
    ctx: AdapterContext,
    window: DateWindow,
    calendars: NormalizedCalendar[],
  ): Promise<NormalizedEvent[]>;
}

export class AuthExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthExpiredError';
  }
}
