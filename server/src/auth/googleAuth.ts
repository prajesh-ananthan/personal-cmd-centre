import crypto from 'node:crypto';
import type { AuthUser } from '@pcc/shared';
import type { AppConfig } from '../config.js';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

export interface PkcePair {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
}

export function generatePkcePair(): PkcePair {
  const state = crypto.randomBytes(16).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { state, codeVerifier, codeChallenge };
}

export function buildGoogleLoginUrl(config: AppConfig, pkce: PkcePair): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set('client_id', config.GOOGLE_CLIENT_ID);
  url.searchParams.set('redirect_uri', config.googleCallbackUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', pkce.state);
  url.searchParams.set('code_challenge', pkce.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
  picture?: string;
}

export async function exchangeGoogleCodeForUser(
  config: AppConfig,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleUserInfo> {
  const body = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    client_secret: config.GOOGLE_CLIENT_SECRET,
    code,
    code_verifier: codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: config.googleCallbackUrl,
  });

  const tokenRes = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`Google token exchange failed (${tokenRes.status}).`);
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error('Google token response missing access_token.');
  }

  const userRes = await fetchImpl(GOOGLE_USERINFO_URL, {
    headers: { authorization: `Bearer ${tokenJson.access_token}` },
  });

  if (!userRes.ok) {
    throw new Error(`Google userinfo fetch failed (${userRes.status}).`);
  }

  return (await userRes.json()) as GoogleUserInfo;
}

export function isAllowedGoogleUser(
  info: GoogleUserInfo,
  allowedEmails: string | Set<string>,
): boolean {
  if (!info.email_verified) return false;
  const email = info.email.trim().toLowerCase();
  if (allowedEmails instanceof Set) {
    return allowedEmails.has(email);
  }
  return allowedEmails
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email);
}

export function toAuthUser(info: GoogleUserInfo): AuthUser {
  return {
    id: info.sub,
    email: info.email,
    name: info.name,
    picture: info.picture,
  };
}
