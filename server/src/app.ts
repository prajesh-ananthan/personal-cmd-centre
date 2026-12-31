import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import type { AppRepository } from './db/types.js';
import {
  createRequireAuth,
  createRequireCsrfOrigin,
  noStore,
} from './auth/middleware.js';
import { createAuthRouter } from './routes/auth.js';
import { createIntegrationsRouter } from './routes/integrations.js';
import { createSettingsRouter } from './routes/settings.js';
import { createPrioritiesRouter } from './routes/priorities.js';
import { createCalendarsRouter } from './routes/calendars.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createWebhooksRouter, type PubSubTokenVerifier } from './routes/webhooks.js';
import { DashboardService } from './services/dashboard.js';
import type { CalendarProviderAdapter, TaskProviderAdapter } from './adapters/types.js';

export interface CreateAppOptions {
  config: AppConfig;
  repo: AppRepository;
  staticDir?: string;
  fetchImpl?: typeof fetch;
  ticktickAdapter?: TaskProviderAdapter;
  calendarAdapter?: CalendarProviderAdapter;
  verifyPubSubToken?: PubSubTokenVerifier;
}

export function createApp({
  config,
  repo,
  staticDir,
  fetchImpl,
  ticktickAdapter,
  calendarAdapter,
  verifyPubSubToken,
}: CreateAppOptions) {
  const app = express();
  const dashboard = new DashboardService({
    config,
    repo,
    fetchImpl,
    ticktickAdapter,
    calendarAdapter,
  });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  // Server-to-server Pub/Sub push webhooks (OIDC-authenticated, higher body limit for Cloud Build JSON)
  app.use(
    '/webhooks',
    noStore,
    express.json({ limit: '512kb' }),
    createWebhooksRouter(config, fetchImpl, verifyPubSubToken),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  const requireAuth = createRequireAuth(config);
  const requireCsrfOrigin = createRequireCsrfOrigin(config);

  app.use('/auth', noStore, requireCsrfOrigin, createAuthRouter(config, fetchImpl));
  app.use(
    '/auth',
    noStore,
    requireCsrfOrigin,
    createIntegrationsRouter(config, repo, dashboard, fetchImpl),
  );

  const api = express.Router();
  api.use(noStore, requireCsrfOrigin, requireAuth);
  api.use('/settings', createSettingsRouter(repo));
  api.use('/priorities', createPrioritiesRouter(repo));
  api.use('/calendars', createCalendarsRouter(repo, dashboard));
  api.use('/dashboard', createDashboardRouter(dashboard));
  app.use('/api', api);

  // Serve built React static assets when present (single-container Cloud Run mode)
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/auth/') ||
        req.path.startsWith('/webhooks/')
      ) {
        next();
        return;
      }
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // Fallback error handler (never leaks secrets or stack traces in production)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      void next;
      const message =
        config.NODE_ENV === 'production'
          ? 'Internal server error.'
          : err instanceof Error
            ? err.message
            : 'Internal server error.';
      res.status(500).json({ error: message });
    },
  );

  return app;
}
