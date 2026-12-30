import type {
  DashboardResponse,
  NormalizedCalendar,
  NormalizedEvent,
  NormalizedTask,
  SourceHealth,
} from '@pcc/shared';
import type { AppConfig } from '../config.js';
import type { AppRepository, IntegrationDoc } from '../db/types.js';
import { decryptToken, encryptToken } from '../crypto/tokens.js';
import {
  AuthExpiredError,
  type CalendarProviderAdapter,
  type DateWindow,
  type TaskProviderAdapter,
} from '../adapters/types.js';
import {
  GoogleCalendarAdapter,
  refreshGoogleAccessToken,
} from '../adapters/googleCalendar.js';
import { TickTickAdapter } from '../adapters/ticktick.js';
import { buildWindowDays, todayInTimezone } from './dates.js';
import { buildHeroSummary } from './heroSummary.js';
import { reconcilePriorities } from './priorities.js';

export const STALE_TTL_MS = 5 * 60 * 1000;

interface CalendarCachePayload {
  calendars: NormalizedCalendar[];
  events: NormalizedEvent[];
}

export interface DashboardServiceOptions {
  config: AppConfig;
  repo: AppRepository;
  ticktickAdapter?: TaskProviderAdapter;
  calendarAdapter?: CalendarProviderAdapter;
  fetchImpl?: typeof fetch;
}

export class DashboardService {
  private readonly config: AppConfig;
  private readonly repo: AppRepository;
  private readonly ticktick: TaskProviderAdapter;
  private readonly calendar: CalendarProviderAdapter;
  private readonly fetchImpl: typeof fetch;

  constructor(options: DashboardServiceOptions) {
    this.config = options.config;
    this.repo = options.repo;
    this.ticktick = options.ticktickAdapter ?? new TickTickAdapter();
    this.calendar = options.calendarAdapter ?? new GoogleCalendarAdapter();
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private getWindow(timezone: string): DateWindow {
    const today = todayInTimezone(timezone);
    const windowDays = buildWindowDays(today, 8);
    return {
      today,
      endDate: windowDays[windowDays.length - 1] ?? today,
      windowDays,
    };
  }

  private isStale(fetchedAt: string | undefined, timezone: string): boolean {
    if (!fetchedAt) return true;
    const ageMs = Date.now() - Date.parse(fetchedAt);
    if (Number.isNaN(ageMs) || ageMs > STALE_TTL_MS) return true;
    void timezone;
    return false;
  }

  private async ensureGoogleAccessToken(
    userId: string,
    integration: IntegrationDoc,
  ): Promise<string> {
    const expiresAtMs = integration.tokenExpiresAt ? Date.parse(integration.tokenExpiresAt) : 0;
    const isNearExpiry = !expiresAtMs || Date.now() >= expiresAtMs - 60_000;

    if (!isNearExpiry) {
      return decryptToken(integration.encryptedAccessToken, this.config.TOKEN_ENCRYPTION_KEY);
    }

    if (!integration.encryptedRefreshToken) {
      return decryptToken(integration.encryptedAccessToken, this.config.TOKEN_ENCRYPTION_KEY);
    }

    const refreshToken = decryptToken(
      integration.encryptedRefreshToken,
      this.config.TOKEN_ENCRYPTION_KEY,
    );
    const refreshed = await refreshGoogleAccessToken(this.config, refreshToken, this.fetchImpl);

    const updated: IntegrationDoc = {
      ...integration,
      encryptedAccessToken: encryptToken(refreshed.accessToken, this.config.TOKEN_ENCRYPTION_KEY),
      tokenExpiresAt: refreshed.expiresIn
        ? new Date(Date.now() + refreshed.expiresIn * 1000).toISOString()
        : integration.tokenExpiresAt,
      status: 'live',
      lastError: undefined,
    };
    await this.repo.saveIntegration(userId, updated);
    return refreshed.accessToken;
  }

  async syncCalendar(userId: string, email: string): Promise<void> {
    const integration = await this.repo.getIntegration(userId, 'google_calendar');
    if (!integration?.connected) return;

    const settings = await this.repo.getSettings(userId, email);
    const window = this.getWindow(settings.timezone);
    const nowIso = new Date().toISOString();

    try {
      const accessToken = await this.ensureGoogleAccessToken(userId, integration);
      const ctx = { accessToken, timezone: settings.timezone, fetchImpl: this.fetchImpl };
      const calendars = await this.calendar.listCalendars(ctx, settings.selectedCalendarIds);
      const events = await this.calendar.fetchEvents(ctx, window, calendars);

      await this.repo.saveCache<CalendarCachePayload>(userId, {
        provider: 'google_calendar',
        fetchedAt: nowIso,
        timezone: settings.timezone,
        meta: {
          itemCount: events.length,
          calendarsChecked: calendars.filter((c) => c.included).length,
          windowStart: window.today,
          windowEnd: window.endDate,
        },
        data: { calendars, events },
      });

      const latestIntegration = await this.repo.getIntegration(userId, 'google_calendar');
      await this.repo.saveIntegration(userId, {
        ...(latestIntegration ?? integration),
        status: 'live',
        lastSuccessAt: nowIso,
        lastAttemptAt: nowIso,
        lastError: undefined,
      });
    } catch (err) {
      const status = err instanceof AuthExpiredError ? 'auth_expired' : 'error';
      const message = err instanceof Error ? err.message : 'Google Calendar sync failed.';
      await this.repo.saveIntegration(userId, {
        ...integration,
        status,
        lastAttemptAt: nowIso,
        lastError: message,
      });
    }
  }

  async syncTickTick(userId: string, email: string): Promise<void> {
    const integration = await this.repo.getIntegration(userId, 'ticktick');
    if (!integration?.connected) return;

    const settings = await this.repo.getSettings(userId, email);
    const window = this.getWindow(settings.timezone);
    const nowIso = new Date().toISOString();

    try {
      const accessToken = decryptToken(
        integration.encryptedAccessToken,
        this.config.TOKEN_ENCRYPTION_KEY,
      );
      const ctx = { accessToken, timezone: settings.timezone, fetchImpl: this.fetchImpl };
      const { allPendingTasks, windowTasks } = await this.ticktick.fetchPendingTasks(ctx, window);

      await this.repo.saveCache<NormalizedTask[]>(userId, {
        provider: 'ticktick',
        fetchedAt: nowIso,
        timezone: settings.timezone,
        meta: {
          itemCount: windowTasks.length,
          windowStart: window.today,
          windowEnd: window.endDate,
        },
        data: windowTasks,
      });

      const currentPriorities = await this.repo.getPriorities(userId);
      const reconciled = reconcilePriorities(currentPriorities, allPendingTasks, nowIso);
      if (reconciled.changed) {
        await this.repo.savePriorities(userId, reconciled.next);
      }

      await this.repo.saveIntegration(userId, {
        ...integration,
        status: 'live',
        lastSuccessAt: nowIso,
        lastAttemptAt: nowIso,
        lastError: undefined,
      });
    } catch (err) {
      const status = err instanceof AuthExpiredError ? 'auth_expired' : 'error';
      const message = err instanceof Error ? err.message : 'TickTick sync failed.';
      await this.repo.saveIntegration(userId, {
        ...integration,
        status,
        lastAttemptAt: nowIso,
        lastError: message,
      });
    }
  }

  async getDashboard(userId: string, email: string): Promise<DashboardResponse> {
    const [settings, prioritiesDoc, ttInt, gcalInt, ttCache, gcalCache] = await Promise.all([
      this.repo.getSettings(userId, email),
      this.repo.getPriorities(userId),
      this.repo.getIntegration(userId, 'ticktick'),
      this.repo.getIntegration(userId, 'google_calendar'),
      this.repo.getCache<NormalizedTask[]>(userId, 'ticktick'),
      this.repo.getCache<CalendarCachePayload>(userId, 'google_calendar'),
    ]);

    const window = this.getWindow(settings.timezone);
    const tasks = ttCache?.data ?? [];
    const calendars = gcalCache?.data.calendars ?? [];
    const events = gcalCache?.data.events ?? [];

    const ttNeedsRefresh = Boolean(
      ttInt?.connected &&
        ttInt.status !== 'auth_expired' &&
        (this.isStale(ttCache?.fetchedAt, settings.timezone) ||
          ttCache?.timezone !== settings.timezone),
    );
    const gcalNeedsRefresh = Boolean(
      gcalInt?.connected &&
        gcalInt.status !== 'auth_expired' &&
        (this.isStale(gcalCache?.fetchedAt, settings.timezone) ||
          gcalCache?.timezone !== settings.timezone),
    );

    const sources: SourceHealth[] = [
      {
        provider: 'ticktick',
        label: 'TickTick',
        status: !ttInt?.connected
          ? 'disconnected'
          : ttInt.status === 'live' && ttNeedsRefresh
            ? 'stale'
            : ttInt.status,
        connected: Boolean(ttInt?.connected),
        scopeLabel: 'Read-only (tasks:read)',
        lastSuccessAt: ttInt?.lastSuccessAt ?? null,
        summaryLine: ttInt?.connected
          ? `${tasks.length} pending dated task${tasks.length === 1 ? '' : 's'} in window`
          : 'Not connected yet',
        errorMessage: ttInt?.lastError,
        manageUrl: 'https://ticktick.com/webapp/',
      },
      {
        provider: 'google_calendar',
        label: 'Google Calendar',
        status: !gcalInt?.connected
          ? 'disconnected'
          : gcalInt.status === 'live' && gcalNeedsRefresh
            ? 'stale'
            : gcalInt.status,
        connected: Boolean(gcalInt?.connected),
        scopeLabel: 'Read-only (calendar.readonly)',
        lastSuccessAt: gcalInt?.lastSuccessAt ?? null,
        summaryLine: gcalInt?.connected
          ? `${calendars.filter((c) => c.included).length} selected calendar${calendars.filter((c) => c.included).length === 1 ? '' : 's'} checked`
          : 'Not connected yet',
        errorMessage: gcalInt?.lastError,
        manageUrl: 'https://calendar.google.com/calendar/u/0/r',
      },
    ];

    const heroSummary = buildHeroSummary({
      today: window.today,
      tasks,
      events,
      priorities: prioritiesDoc.items,
      sources,
    });

    const lastTimestamps = [ttCache?.fetchedAt, gcalCache?.fetchedAt].filter(
      (x): x is string => Boolean(x),
    );
    const generatedAt = lastTimestamps.sort().at(-1) ?? new Date().toISOString();

    return {
      today: window.today,
      timezone: settings.timezone,
      windowDays: window.windowDays,
      generatedAt,
      needsRefresh: ttNeedsRefresh || gcalNeedsRefresh,
      heroSummary,
      tasks,
      events,
      calendars,
      priorities: prioritiesDoc.items,
      lastAutoCleared: prioritiesDoc.lastAutoCleared,
      sources,
    };
  }

  async refreshDashboard(userId: string, email: string): Promise<DashboardResponse> {
    await Promise.allSettled([this.syncTickTick(userId, email), this.syncCalendar(userId, email)]);
    return this.getDashboard(userId, email);
  }
}
