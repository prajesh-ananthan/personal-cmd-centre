import http from 'node:http';
import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { MemoryRepository } from './db/memory.js';
import { createApp } from './app.js';
import { createSessionToken, SESSION_COOKIE_NAME } from './auth/session.js';
import { isAllowedGoogleUser } from './auth/googleAuth.js';

const servers: http.Server[] = [];

function makeTestConfig() {
  return loadConfig({
    PORT: '3000',
    NODE_ENV: 'test',
    APP_BASE_URL: 'http://localhost:5173',
    API_BASE_URL: 'http://localhost:3000',
    ALLOWED_GOOGLE_EMAIL: 'owner@example.com',
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    SESSION_SECRET: 'a'.repeat(40),
    TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    STORE_MODE: 'memory',
  });
}

async function startServer(app: ReturnType<typeof createApp>): Promise<string> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      servers.push(server);
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (s) =>
        new Promise<void>((resolve) => {
          s.close(() => resolve());
        }),
    ),
  );
});

describe('Phase 2 API & Auth', () => {
  it('allows only verified matching email(s) for Google login', () => {
    expect(
      isAllowedGoogleUser(
        { sub: '1', email: 'OWNER@example.com', email_verified: true },
        'owner@example.com',
      ),
    ).toBe(true);
    expect(
      isAllowedGoogleUser(
        { sub: '2', email: 'partner@example.com', email_verified: true },
        'owner@example.com, partner@example.com',
      ),
    ).toBe(true);
    expect(
      isAllowedGoogleUser(
        { sub: '3', email: 'owner@example.com', email_verified: false },
        'owner@example.com',
      ),
    ).toBe(false);
    expect(
      isAllowedGoogleUser(
        { sub: '4', email: 'intruder@example.com', email_verified: true },
        'owner@example.com, partner@example.com',
      ),
    ).toBe(false);
  });

  it('serves /healthz without auth and protects /api/dashboard with 401', async () => {
    const config = makeTestConfig();
    const app = createApp({ config, repo: new MemoryRepository() });
    const baseUrl = await startServer(app);

    const health = await fetch(`${baseUrl}/healthz`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });

    const dash = await fetch(`${baseUrl}/api/dashboard`);
    expect(dash.status).toBe(401);
    expect(dash.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 403 for non-allowlisted session email and persists settings & priorities for owner', async () => {
    const config = makeTestConfig();
    const repo = new MemoryRepository();
    const app = createApp({ config, repo });
    const baseUrl = await startServer(app);

    const intruderCookie = `${SESSION_COOKIE_NAME}=${createSessionToken(
      { id: 'u2', email: 'other@example.com' },
      config.SESSION_SECRET,
    )}`;
    const forbidden = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { cookie: intruderCookie },
    });
    expect(forbidden.status).toBe(403);

    const ownerCookie = `${SESSION_COOKIE_NAME}=${createSessionToken(
      { id: 'u1', email: 'owner@example.com' },
      config.SESSION_SECRET,
    )}`;

    // CSRF rejection without Origin
    const badOrigin = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { cookie: ownerCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ timezone: 'Asia/Tokyo' }),
    });
    expect(badOrigin.status).toBe(403);

    // Valid timezone update
    const patchRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: {
        cookie: ownerCookie,
        origin: 'http://localhost:5173',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ timezone: 'Asia/Tokyo' }),
    });
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as { timezone: string };
    expect(patchJson.timezone).toBe('Asia/Tokyo');

    // Valid priorities save & cap check
    const savePrio = await fetch(`${baseUrl}/api/priorities`, {
      method: 'PUT',
      headers: {
        cookie: ownerCookie,
        origin: 'http://localhost:5173',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        items: [
          {
            taskId: 'ticktick:1',
            provider: 'ticktick',
            snapshot: { title: 'Test task', dueDate: '2026-12-30', priority: 'high' },
          },
        ],
      }),
    });
    expect(savePrio.status).toBe(200);

    const dash = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { cookie: ownerCookie },
    });
    expect(dash.status).toBe(200);
    const data = (await dash.json()) as {
      timezone: string;
      priorities: Array<{ taskId: string }>;
    };
    expect(data.timezone).toBe('Asia/Tokyo');
    expect(data.priorities).toHaveLength(1);
    expect(data.priorities[0]?.taskId).toBe('ticktick:1');
  });
});
