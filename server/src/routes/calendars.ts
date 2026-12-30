import { Router } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { AppRepository } from '../db/types.js';
import type { DashboardService } from '../services/dashboard.js';

const selectionSchema = z.object({
  selectedCalendarIds: z.array(z.string().min(1)).nullable(),
});

export function createCalendarsRouter(
  repo: AppRepository,
  dashboard: DashboardService,
): Router {
  const router = Router();

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const data = await dashboard.getDashboard(user.id, user.email);
    res.json({ calendars: data.calendars });
  });

  router.put('/selection', async (req: AuthenticatedRequest, res) => {
    const parsed = selectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid calendar selection payload.' });
      return;
    }

    const user = req.user!;
    const current = await repo.getSettings(user.id, user.email);
    await repo.saveSettings(user.id, {
      ...current,
      selectedCalendarIds: parsed.data.selectedCalendarIds,
      updatedAt: new Date().toISOString(),
    });

    await dashboard.syncCalendar(user.id, user.email);
    res.json(await dashboard.getDashboard(user.id, user.email));
  });

  return router;
}
