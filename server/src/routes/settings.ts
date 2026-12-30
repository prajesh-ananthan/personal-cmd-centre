import { Router } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { AppRepository } from '../db/types.js';

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const patchSettingsSchema = z.object({
  timezone: z.string().min(1).refine(isValidTimeZone, { message: 'Invalid IANA timezone.' }),
});

export function createSettingsRouter(repo: AppRepository): Router {
  const router = Router();

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const settings = await repo.getSettings(user.id, user.email);
    res.json(settings);
  });

  router.patch('/', async (req: AuthenticatedRequest, res) => {
    const parsed = patchSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.', details: parsed.error.flatten() });
      return;
    }

    const user = req.user!;
    const current = await repo.getSettings(user.id, user.email);
    const updated = {
      ...current,
      email: user.email,
      timezone: parsed.data.timezone,
      updatedAt: new Date().toISOString(),
    };
    await repo.saveSettings(user.id, updated);
    res.json(updated);
  });

  return router;
}
