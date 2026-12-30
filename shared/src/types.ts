export type TaskPriority = 'high' | 'medium' | 'low' | 'none';
export type TaskBucket = 'overdue' | 'today' | 'upcoming';
export type SourceStatus = 'live' | 'stale' | 'auth_expired' | 'error' | 'disconnected';
export type ProviderId = 'ticktick' | 'google_calendar';

export interface NormalizedTask {
  id: string;
  sourceId: string;
  provider: 'ticktick';
  title: string;
  projectName?: string;
  dueDate: string; // YYYY-MM-DD in active timezone
  dueTime?: string; // e.g. "7:00 PM"
  isAllDay: boolean;
  priority: TaskPriority;
  bucket: TaskBucket;
}

export interface NormalizedCalendar {
  id: string;
  summary: string;
  primary: boolean;
  googleSelected: boolean;
  included: boolean;
  backgroundColor?: string;
}

export interface NormalizedEvent {
  id: string;
  provider: 'google_calendar';
  title: string;
  calendarId: string;
  calendarName: string;
  allDay: boolean;
  date: string; // YYYY-MM-DD
  exclusiveEnd?: string; // YYYY-MM-DD (all-day events only)
  startTime?: string; // e.g. "9:00 PM"
  endTime?: string; // e.g. "10:00 PM"
  startIso: string;
}

export interface SourceHealth {
  provider: ProviderId;
  label: string;
  status: SourceStatus;
  connected: boolean;
  scopeLabel: string;
  lastSuccessAt: string | null;
  summaryLine: string;
  errorMessage?: string;
  manageUrl: string;
}

export interface PinnedPriority {
  taskId: string;
  provider: 'ticktick';
  pinnedAt: string;
  snapshot: {
    title: string;
    dueDate: string;
    dueTime?: string;
    priority: TaskPriority;
  };
}

export interface AutoClearedNotice {
  taskId: string;
  title: string;
  clearedAt: string;
}

export interface DashboardResponse {
  today: string; // YYYY-MM-DD in active timezone
  timezone: string;
  windowDays: string[]; // 8-day rolling window (today .. today+7)
  generatedAt: string; // ISO 8601
  needsRefresh: boolean;
  heroSummary: string;
  tasks: NormalizedTask[];
  events: NormalizedEvent[];
  calendars: NormalizedCalendar[];
  priorities: PinnedPriority[];
  lastAutoCleared?: AutoClearedNotice[];
  sources: SourceHealth[];
}

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  picture?: string;
}

export interface AuthMeResponse {
  user: AuthUser;
}

export interface UserSettingsResponse {
  email: string;
  timezone: string;
  selectedCalendarIds: string[] | null;
  updatedAt: string;
}
