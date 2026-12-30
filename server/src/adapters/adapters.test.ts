import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { MemoryRepository } from '../db/memory.js';
import { encryptToken } from '../crypto/tokens.js';
import { GoogleCalendarAdapter } from './googleCalendar.js';
import { TickTickAdapter } from './ticktick.js';
import { AuthExpiredError, type DateWindow } from './types.js';
import { reconcilePriorities } from '../services/priorities.js';
import { buildHeroSummary } from '../services/heroSummary.js';
import { DashboardService } from '../services/dashboard.js';

const WINDOW: DateWindow = {
  today: '2026-12-30',
  endDate: '2027-01-06',
  windowDays: [
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
    '2027-01-04',
    '2027-01-05',
    '2027-01-06',
  ],
};

function makeConfig() {
  return loadConfig({
    PORT: '3000',
    NODE_ENV: 'test',
    APP_BASE_URL: 'http://localhost:5173',
    API_BASE_URL: 'http://localhost:3000',
    ALLOWED_GOOGLE_EMAIL: 'owner@example.com',
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec',
    TICKTICK_CLIENT_ID: 'ttid',
    TICKTICK_CLIENT_SECRET: 'ttsec',
    SESSION_SECRET: 's'.repeat(40),
    TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    STORE_MODE: 'memory',
  });
}

describe('Google Calendar & TickTick adapters', () => {
  it('normalizes Google Calendar all-day, multi-day, timed, and excludes cancelled events', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('calendarList')) {
        return new Response(
          JSON.stringify({
            items: [
              { id: 'primary', summary: 'Personal', primary: true, selected: true },
              { id: 'hidden', summary: 'Hidden', primary: false, selected: false },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'e1',
              status: 'confirmed',
              summary: 'Dinner',
              start: { dateTime: '2026-12-30T12:00:00Z' }, // 8:00 PM MYT
              end: { dateTime: '2026-12-30T13:30:00Z' }, // 9:30 PM MYT
            },
            {
              id: 'e2',
              status: 'confirmed',
              summary: 'Trip',
              start: { date: '2027-01-01' },
              end: { date: '2027-01-03' },
            },
            {
              id: 'e3',
              status: 'cancelled',
              summary: 'Cancelled meeting',
              start: { dateTime: '2026-12-30T01:00:00Z' },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const adapter = new GoogleCalendarAdapter();
    const calendars = await adapter.listCalendars(
      { accessToken: 'tok', timezone: 'Asia/Kuala_Lumpur', fetchImpl: mockFetch },
      null,
    );
    expect(calendars).toHaveLength(2);
    expect(calendars[0]?.included).toBe(true);
    expect(calendars[1]?.included).toBe(false);

    const events = await adapter.fetchEvents(
      { accessToken: 'tok', timezone: 'Asia/Kuala_Lumpur', fetchImpl: mockFetch },
      WINDOW,
      calendars,
    );
    expect(events).toHaveLength(2);
    expect(events[0]?.allDay).toBe(true);
    expect(events[0]?.date).toBe('2027-01-01');
    expect(events[0]?.exclusiveEnd).toBe('2027-01-03');
    expect(events[1]?.allDay).toBe(false);
    expect(events[1]?.startTime).toBe('8:00 PM');
  });

  it('normalizes TickTick tasks into overdue/today/upcoming and excludes undated or far-future from window', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/project')) {
        return new Response(JSON.stringify([{ id: 'p1', name: 'Work' }]), { status: 200 });
      }
      if (url.includes('/inbox/data')) {
        return new Response('', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          tasks: [
            {
              id: 't-overdue',
              title: 'Overdue task',
              status: 0,
              priority: 5,
              dueDate: '2026-12-29T01:00:00.000+0000',
              isAllDay: true,
            },
            {
              id: 't-today',
              title: 'Today task',
              status: 0,
              priority: 3,
              dueDate: '2026-12-30T11:00:00.000+0000', // 7:00 PM MYT
              isAllDay: false,
            },
            {
              id: 't-far',
              title: 'Next month task',
              status: 0,
              priority: 1,
              dueDate: '2027-02-01T01:00:00.000+0000',
              isAllDay: true,
            },
            {
              id: 't-undated',
              title: 'Undated task',
              status: 0,
              priority: 0,
            },
            {
              id: 't-done',
              title: 'Completed task',
              status: 2,
              priority: 5,
              dueDate: '2026-12-30T01:00:00.000+0000',
            },
          ],
        }),
        { status: 200 },
      );
    };

    const adapter = new TickTickAdapter();
    const { allPendingTasks, windowTasks } = await adapter.fetchPendingTasks(
      { accessToken: 'tt-tok', timezone: 'Asia/Kuala_Lumpur', fetchImpl: mockFetch },
      WINDOW,
    );

    expect(allPendingTasks).toHaveLength(3);
    expect(windowTasks).toHaveLength(2);
    expect(windowTasks[0]?.bucket).toBe('overdue');
    expect(windowTasks[0]?.priority).toBe('high');
    expect(windowTasks[1]?.bucket).toBe('today');
    expect(windowTasks[1]?.dueTime).toBe('7:00 PM');
  });

  it('reconciles Top 3 priorities: auto-clears completed task and keeps rescheduled pending task', () => {
    const result = reconcilePriorities(
      {
        items: [
          {
            taskId: 'ticktick:done',
            provider: 'ticktick',
            pinnedAt: '2026-12-29T00:00:00Z',
            snapshot: { title: 'Finished', dueDate: '2026-12-30', priority: 'high' },
          },
          {
            taskId: 'ticktick:rescheduled',
            provider: 'ticktick',
            pinnedAt: '2026-12-29T00:00:00Z',
            snapshot: { title: 'Still pending', dueDate: '2026-12-30', priority: 'low' },
          },
        ],
        updatedAt: '2026-12-29T00:00:00Z',
      },
      [
        {
          id: 'ticktick:rescheduled',
          sourceId: 'rescheduled',
          provider: 'ticktick',
          title: 'Still pending',
          dueDate: '2027-02-01',
          isAllDay: true,
          priority: 'medium',
          bucket: 'upcoming',
        },
      ],
      '2026-12-30T10:00:00Z',
    );

    expect(result.changed).toBe(true);
    expect(result.next.items).toHaveLength(1);
    expect(result.next.items[0]?.snapshot.dueDate).toBe('2027-02-01');
    expect(result.next.lastAutoCleared?.[0]?.taskId).toBe('ticktick:done');
  });

  it('handles partial failure: keeps cached TickTick tasks when auth expires while Calendar stays live', async () => {
    const config = makeConfig();
    const repo = new MemoryRepository();
    const userId = 'u1';
    const email = 'owner@example.com';

    await repo.saveIntegration(userId, {
      provider: 'ticktick',
      connected: true,
      scopes: ['tasks:read'],
      encryptedAccessToken: encryptToken('bad-tt-token', config.TOKEN_ENCRYPTION_KEY),
      status: 'live',
    });
    await repo.saveCache(userId, {
      provider: 'ticktick',
      fetchedAt: '2026-12-29T00:00:00Z',
      timezone: 'Asia/Kuala_Lumpur',
      meta: { itemCount: 1 },
      data: [
        {
          id: 'ticktick:cached1',
          sourceId: 'cached1',
          provider: 'ticktick',
          title: 'Cached task stays visible',
          dueDate: '2026-12-30',
          isAllDay: true,
          priority: 'high',
          bucket: 'today',
        },
      ],
    });
    await repo.saveIntegration(userId, {
      provider: 'google_calendar',
      connected: true,
      scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
      encryptedAccessToken: encryptToken('good-gcal-token', config.TOKEN_ENCRYPTION_KEY),
      tokenExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'live',
    });

    const service = new DashboardService({
      config,
      repo,
      ticktickAdapter: {
        providerId: 'ticktick',
        capabilities: { canRead: true, canWrite: false },
        fetchPendingTasks: async () => {
          throw new AuthExpiredError('TickTick authorization expired.');
        },
      },
      calendarAdapter: {
        providerId: 'google_calendar',
        capabilities: { canRead: true, canWrite: false },
        listCalendars: async () => [
          { id: 'primary', summary: 'Personal', primary: true, googleSelected: true, included: true },
        ],
        fetchEvents: async () => [
          {
            id: 'gcal:1',
            provider: 'google_calendar',
            title: 'Live event',
            calendarId: 'primary',
            calendarName: 'Personal',
            allDay: false,
            date: '2026-12-30',
            startTime: '9:00 PM',
            endTime: '10:00 PM',
            startIso: '2026-12-30T13:00:00Z',
          },
        ],
      },
    });

    const dash = await service.refreshDashboard(userId, email);
    const ttSource = dash.sources.find((s) => s.provider === 'ticktick');
    const gcalSource = dash.sources.find((s) => s.provider === 'google_calendar');

    expect(ttSource?.status).toBe('auth_expired');
    expect(dash.tasks).toHaveLength(1);
    expect(dash.tasks[0]?.title).toBe('Cached task stays visible');
    expect(gcalSource?.status).toBe('live');
    expect(dash.events).toHaveLength(1);
    expect(dash.heroSummary).toContain('TickTick needs reconnection');
  });

  it('builds deterministic hero summary', () => {
    const summary = buildHeroSummary({
      today: '2026-12-30',
      tasks: [
        {
          id: 't1',
          sourceId: '1',
          provider: 'ticktick',
          title: 'Task',
          dueDate: '2026-12-30',
          isAllDay: true,
          priority: 'low',
          bucket: 'today',
        },
      ],
      events: [],
      priorities: [],
      sources: [
        {
          provider: 'ticktick',
          label: 'TickTick',
          status: 'live',
          connected: true,
          scopeLabel: 'Read-only',
          lastSuccessAt: '2026-12-30T00:00:00Z',
          summaryLine: '1 task',
          manageUrl: 'https://ticktick.com/webapp/',
        },
        {
          provider: 'google_calendar',
          label: 'Google Calendar',
          status: 'live',
          connected: true,
          scopeLabel: 'Read-only',
          lastSuccessAt: '2026-12-30T00:00:00Z',
          summaryLine: '1 calendar',
          manageUrl: 'https://calendar.google.com/calendar/u/0/r',
        },
      ],
    });
    expect(summary).toContain('Clear calendar today');
    expect(summary).toContain('1 task due');
  });
});
