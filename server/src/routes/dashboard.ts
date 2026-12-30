import { Router } from 'express';
import type { DashboardResponse, SourceHealth } from '@pcc/shared';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { AppRepository } from '../db/types.js';

function todayInTimezone(timezone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

function buildWindowDays(startDate: string, count = 8): string[] {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(startMs + i * 86_400_000).toISOString().slice(0, 10),
  );
}

export function createDashboardRouter(repo: AppRepository): Router {
  const router = Router();

  async function buildResponse(userId: string, email: string): Promise<DashboardResponse> {
    const [settings, prioritiesDoc, ticktickIntegration, gcalIntegration] = await Promise.all([
      repo.getSettings(userId, email),
      repo.getPriorities(userId),
      repo.getIntegration(userId, 'ticktick'),
      repo.getIntegration(userId, 'google_calendar'),
    ]);

    const today = todayInTimezone(settings.timezone);
    const sources: SourceHealth[] = [
      {
        provider: 'ticktick',
        label: 'TickTick',
        status: ticktickIntegration?.status ?? 'disconnected',
        connected: ticktickIntegration?.connected ?? false,
        scopeLabel: 'Read-only (Phase 4)',
        lastSuccessAt: ticktickIntegration?.lastSuccessAt ?? null,
        summaryLine: ticktickIntegration?.connected
          ? 'Connected — awaiting sync adapter'
          : 'Not connected yet (wired in Phase 4)',
        manageUrl: 'https://ticktick.com/webapp/',
      },
      {
        provider: 'google_calendar',
        label: 'Google Calendar',
        status: gcalIntegration?.status ?? 'disconnected',
        connected: gcalIntegration?.connected ?? false,
        scopeLabel: 'Read-only (Phase 3)',
        lastSuccessAt: gcalIntegration?.lastSuccessAt ?? null,
        summaryLine: gcalIntegration?.connected
          ? 'Connected — awaiting sync adapter'
          : 'Not connected yet (wired in Phase 3)',
        manageUrl: 'https://calendar.google.com/calendar/u/0/r',
      },
    ];

    return {
      today,
      timezone: settings.timezone,
      windowDays: buildWindowDays(today, 8),
      generatedAt: new Date().toISOString(),
      needsRefresh: false,
      heroSummary:
        'You are signed in securely. Connect Google Calendar (Phase 3) and TickTick (Phase 4) to populate live tasks and schedule.',
      tasks: [],
      events: [],
      calendars: [],
      priorities: prioritiesDoc.items,
      lastAutoCleared: prioritiesDoc.lastAutoCleared,
      sources,
    };
  }

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    res.json(await buildResponse(user.id, user.email));
  });

  router.post('/refresh', async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    res.json(await buildResponse(user.id, user.email));
  });

  return router;
}
