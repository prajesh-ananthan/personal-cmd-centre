import crypto from 'node:crypto';
import type { AuthUser } from '@pcc/shared';

export const SESSION_COOKIE_NAME = 'pcc_session';
export const OAUTH_STATE_COOKIE_NAME = 'pcc_oauth_state';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes

export interface SessionPayload {
  user: AuthUser;
  exp: number;
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  exp: number;
}

function sign(data: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

function encodeSigned<T extends object>(payload: T, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = sign(body, secret);
  return `${body}.${sig}`;
}

function decodeSigned<T extends { exp: number }>(token: string, secret: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expected = sign(body, secret);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (typeof parsed.exp !== 'number' || Date.now() >= parsed.exp * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createSessionToken(user: AuthUser, secret: string): string {
  const payload: SessionPayload = {
    user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  return encodeSigned(payload, secret);
}

export function verifySessionToken(token: string | undefined, secret: string): AuthUser | null {
  if (!token) return null;
  const payload = decodeSigned<SessionPayload>(token, secret);
  return payload?.user ?? null;
}

export function createOAuthStateToken(state: string, codeVerifier: string, secret: string): string {
  const payload: OAuthStatePayload = {
    state,
    codeVerifier,
    exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SECONDS,
  };
  return encodeSigned(payload, secret);
}

export function verifyOAuthStateToken(
  token: string | undefined,
  secret: string,
): OAuthStatePayload | null {
  if (!token) return null;
  return decodeSigned<OAuthStatePayload>(token, secret);
}

export function getSessionCookieOptions(isProd: boolean) {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_TTL_SECONDS * 1000,
  };
}

export function getOAuthStateCookieOptions(isProd: boolean) {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/auth',
    maxAge: OAUTH_STATE_TTL_SECONDS * 1000,
  };
}
