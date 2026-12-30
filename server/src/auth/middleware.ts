import type { NextFunction, Request, Response } from 'express';
import type { AuthUser } from '@pcc/shared';
import type { AppConfig } from '../config.js';
import { SESSION_COOKIE_NAME, verifySessionToken } from './session.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function noStore(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export function createRequireAuth(config: AppConfig) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const user = verifySessionToken(token, config.SESSION_SECRET);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.email.toLowerCase() !== config.ALLOWED_GOOGLE_EMAIL.trim().toLowerCase()) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    req.user = user;
    next();
  };
}

export function createRequireCsrfOrigin(config: AppConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    const origin = req.header('origin');
    const referer = req.header('referer');

    let sourceOrigin: string | null = null;
    if (origin) {
      sourceOrigin = origin;
    } else if (referer) {
      try {
        sourceOrigin = new URL(referer).origin;
      } catch {
        sourceOrigin = null;
      }
    }

    if (!sourceOrigin || !config.allowedOrigins.has(sourceOrigin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    next();
  };
}
