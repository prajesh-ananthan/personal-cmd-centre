import { Router } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { AppRepository } from '../db/types.js';

const pinnedPrioritySchema = z.object({
  taskId: z.string().min(1),
  provider: z.literal('ticktick'),
  pinnedAt: z.string().datetime().optional(),
  snapshot: z.object({
    title: z.string().min(1).max(300),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dueTime: z.string().max(40).optional(),
    priority: z.enum(['high', 'medium', 'low', 'none']),
  }),
});

const putPrioritiesSchema = z
  .object({
    items: z.array(pinnedPrioritySchema).max(3),
  })
  .refine((data) => new Set(data.items.map((i) => i.taskId)).size === data.items.length, {
    message: 'Duplicate task IDs are not allowed in priorities.',
  });

export function createPrioritiesRouter(repo: AppRepository): Router {
  const router = Router();

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const doc = await repo.getPriorities(user.id);
    res.json(doc);
  });

  router.put('/', async (req: AuthenticatedRequest, res) => {
    const parsed = putPrioritiesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid priorities payload.', details: parsed.error.flatten() });
      return;
    }

    const user = req.user!;
    const now = new Date().toISOString();
    const doc = {
      items: parsed.data.items.map((item) => ({
        ...item,
        pinnedAt: item.pinnedAt ?? now,
      })),
      updatedAt: now,
    };
    await repo.savePriorities(user.id, doc);
    res.json(doc);
  });

  return router;
}
