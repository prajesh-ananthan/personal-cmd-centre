import { Router } from 'express';
import type { AppConfig } from '../config.js';
import {
  buildGoogleLoginUrl,
  exchangeGoogleCodeForUser,
  generatePkcePair,
  isAllowedGoogleUser,
  toAuthUser,
} from '../auth/googleAuth.js';
import {
  createOAuthStateToken,
  createSessionToken,
  getOAuthStateCookieOptions,
  getSessionCookieOptions,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifyOAuthStateToken,
  verifySessionToken,
} from '../auth/session.js';
import { noStore } from '../auth/middleware.js';

export function createAuthRouter(
  config: AppConfig,
  fetchImpl: typeof fetch = fetch,
): Router {
  const router = Router();
  const isProd = config.NODE_ENV === 'production';

  router.use(noStore);

  router.get('/me', (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const user = verifySessionToken(token, config.SESSION_SECRET);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    res.json({ user });
  });

  router.get('/google/login', (_req, res) => {
    const pkce = generatePkcePair();
    const stateToken = createOAuthStateToken(pkce.state, pkce.codeVerifier, config.SESSION_SECRET);
    res.cookie(OAUTH_STATE_COOKIE_NAME, stateToken, getOAuthStateCookieOptions(isProd));
    res.redirect(302, buildGoogleLoginUrl(config, pkce));
  });

  router.get('/google/callback', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stateCookie = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(OAUTH_STATE_COOKIE_NAME, { path: '/auth' });

    if (!code || !state) {
      res.status(400).json({ error: 'Missing OAuth code or state.' });
      return;
    }

    const storedState = verifyOAuthStateToken(stateCookie, config.SESSION_SECRET);
    if (!storedState || storedState.state !== state) {
      res.status(400).json({ error: 'Invalid or expired OAuth state.' });
      return;
    }

    try {
      const userInfo = await exchangeGoogleCodeForUser(
        config,
        code,
        storedState.codeVerifier,
        fetchImpl,
      );

      if (!isAllowedGoogleUser(userInfo, config.ALLOWED_GOOGLE_EMAIL)) {
        res.status(403).json({
          error: 'This Google account is not authorized to access this Personal Command Centre.',
        });
        return;
      }

      const sessionToken = createSessionToken(toAuthUser(userInfo), config.SESSION_SECRET);
      res.cookie(SESSION_COOKIE_NAME, sessionToken, getSessionCookieOptions(isProd));
      res.redirect(302, config.APP_BASE_URL);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OAuth login failed.';
      res.status(502).json({ error: message });
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  return router;
}
