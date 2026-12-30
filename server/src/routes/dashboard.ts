import { Router } from 'express';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { DashboardService } from '../services/dashboard.js';

export function createDashboardRouter(dashboard: DashboardService): Router {
  const router = Router();

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    res.json(await dashboard.getDashboard(user.id, user.email));
  });

  router.post('/refresh', async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    res.json(await dashboard.refreshDashboard(user.id, user.email));
  });

  return router;
}
