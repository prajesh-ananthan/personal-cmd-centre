import crypto from 'node:crypto';
import { Router } from 'express';
import type { AppConfig } from '../config.js';
import type { AppRepository } from '../db/types.js';
import type { DashboardService } from '../services/dashboard.js';
import { generatePkcePair } from '../auth/googleAuth.js';
import {
  createOAuthStateToken,
  getOAuthStateCookieOptions,
  verifyOAuthStateToken,
} from '../auth/session.js';
import { createRequireAuth, noStore, type AuthenticatedRequest } from '../auth/middleware.js';
import { encryptToken } from '../crypto/tokens.js';
import {
  buildCalendarConnectUrl,
  exchangeCalendarCode,
  GOOGLE_CALENDAR_READONLY_SCOPE,
} from '../adapters/googleCalendar.js';
import {
  buildTickTickConnectUrl,
  exchangeTickTickCode,
  TICKTICK_READ_SCOPE,
} from '../adapters/ticktick.js';

const GCAL_STATE_COOKIE = 'pcc_gcal_state';
const TICKTICK_STATE_COOKIE = 'pcc_tt_state';

export function createIntegrationsRouter(
  config: AppConfig,
  repo: AppRepository,
  dashboard: DashboardService,
  fetchImpl: typeof fetch = fetch,
): Router {
  const router = Router();
  const isProd = config.NODE_ENV === 'production';
  const requireAuth = createRequireAuth(config);

  router.use(noStore);

  // Google Calendar Connect (read-only)
  router.get('/google/calendar/connect', requireAuth, (_req, res) => {
    const pkce = generatePkcePair();
    const stateToken = createOAuthStateToken(pkce.state, pkce.codeVerifier, config.SESSION_SECRET);
    res.cookie(GCAL_STATE_COOKIE, stateToken, getOAuthStateCookieOptions(isProd));
    res.redirect(302, buildCalendarConnectUrl(config, pkce));
  });

  router.get('/google/calendar/callback', requireAuth, async (req: AuthenticatedRequest, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stateCookie = req.cookies?.[GCAL_STATE_COOKIE] as string | undefined;
    res.clearCookie(GCAL_STATE_COOKIE, { path: '/auth' });

    if (!code || !state) {
      res.status(400).json({ error: 'Missing OAuth code or state.' });
      return;
    }

    const stored = verifyOAuthStateToken(stateCookie, config.SESSION_SECRET);
    if (!stored || stored.state !== state) {
      res.status(400).json({ error: 'Invalid or expired OAuth state.' });
      return;
    }

    try {
      const tokens = await exchangeCalendarCode(config, code, stored.codeVerifier, fetchImpl);
      const user = req.user!;
      const existing = await repo.getIntegration(user.id, 'google_calendar');

      await repo.saveIntegration(user.id, {
        provider: 'google_calendar',
        connected: true,
        scopes: [GOOGLE_CALENDAR_READONLY_SCOPE],
        encryptedAccessToken: encryptToken(tokens.accessToken, config.TOKEN_ENCRYPTION_KEY),
        encryptedRefreshToken: tokens.refreshToken
          ? encryptToken(tokens.refreshToken, config.TOKEN_ENCRYPTION_KEY)
          : existing?.encryptedRefreshToken,
        tokenExpiresAt: tokens.expiresIn
          ? new Date(Date.now() + tokens.expiresIn * 1000).toISOString()
          : undefined,
        status: 'live',
        lastAttemptAt: new Date().toISOString(),
        lastError: undefined,
      });

      await dashboard.syncCalendar(user.id, user.email);
      res.redirect(302, `${config.APP_BASE_URL}?connected=google_calendar`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google Calendar connection failed.';
      res.status(502).json({ error: message });
    }
  });

  // TickTick Connect (read-only)
  router.get('/ticktick/connect', requireAuth, (_req, res) => {
    if (!config.TICKTICK_CLIENT_ID || !config.TICKTICK_CLIENT_SECRET) {
      res.status(503).json({
        error: 'TickTick OAuth credentials are not configured in server/.env yet.',
      });
      return;
    }
    const state = crypto.randomBytes(16).toString('hex');
    const stateToken = createOAuthStateToken(state, 'ticktick', config.SESSION_SECRET);
    res.cookie(TICKTICK_STATE_COOKIE, stateToken, getOAuthStateCookieOptions(isProd));
    res.redirect(302, buildTickTickConnectUrl(config, state));
  });

  router.get('/ticktick/callback', requireAuth, async (req: AuthenticatedRequest, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stateCookie = req.cookies?.[TICKTICK_STATE_COOKIE] as string | undefined;
    res.clearCookie(TICKTICK_STATE_COOKIE, { path: '/auth' });

    if (!code || !state) {
      res.status(400).json({ error: 'Missing OAuth code or state.' });
      return;
    }

    const stored = verifyOAuthStateToken(stateCookie, config.SESSION_SECRET);
    if (!stored || stored.state !== state) {
      res.status(400).json({ error: 'Invalid or expired OAuth state.' });
      return;
    }

    try {
      const tokens = await exchangeTickTickCode(config, code, fetchImpl);
      const user = req.user!;

      await repo.saveIntegration(user.id, {
        provider: 'ticktick',
        connected: true,
        scopes: [TICKTICK_READ_SCOPE],
        encryptedAccessToken: encryptToken(tokens.accessToken, config.TOKEN_ENCRYPTION_KEY),
        tokenExpiresAt: tokens.expiresIn
          ? new Date(Date.now() + tokens.expiresIn * 1000).toISOString()
          : undefined,
        status: 'live',
        lastAttemptAt: new Date().toISOString(),
        lastError: undefined,
      });

      await dashboard.syncTickTick(user.id, user.email);
      res.redirect(302, `${config.APP_BASE_URL}?connected=ticktick`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TickTick connection failed.';
      res.status(502).json({ error: message });
    }
  });

  return router;
}
