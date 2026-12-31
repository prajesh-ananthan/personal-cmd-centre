import http from 'node:http';
import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.js';
import { MemoryRepository } from '../db/memory.js';
import { createApp } from '../app.js';

const servers: http.Server[] = [];

const TEST_WEBHOOK_URL = 'https://hooks.slack.com/services/T00000000/B00000000/testtoken123456';
const TEST_PUSH_SA = 'pcc-pubsub-invoker@test-project.iam.gserviceaccount.com';

function makeConfig(overrides: Record<string, string | undefined> = {}) {
  return loadConfig({
    PORT: '3000',
    NODE_ENV: 'test',
    APP_BASE_URL: 'https://personal-cmd-centre.run.app',
    ALLOWED_GOOGLE_EMAIL: 'owner@example.com',
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    SESSION_SECRET: 'a'.repeat(40),
    TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    STORE_MODE: 'memory',
    SLACK_WEBHOOK_URL: TEST_WEBHOOK_URL,
    CLOUD_BUILD_PUBSUB_SA_EMAIL: TEST_PUSH_SA,
    CLOUD_BUILD_REPO_FILTER: 'personal-cmd-centre',
    ...overrides,
  });
}

function makePubSubBody(build: Record<string, unknown>) {
  return {
    message: {
      data: Buffer.from(JSON.stringify(build), 'utf8').toString('base64'),
      messageId: '12345',
    },
    subscription: 'projects/test-project/subscriptions/cloud-build-slack-notifier',
  };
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

describe('POST /webhooks/cloud-build', () => {
  it('rejects non-Slack URLs in loadConfig', () => {
    expect(() =>
      makeConfig({ SLACK_WEBHOOK_URL: 'https://example.com/not-a-slack-webhook' }),
    ).toThrow(/SLACK_WEBHOOK_URL/);
  });

  it('returns 503 when Slack notifications are not configured', async () => {
    const config = makeConfig({
      SLACK_WEBHOOK_URL: '',
      CLOUD_BUILD_PUBSUB_SA_EMAIL: '',
    });
    const app = createApp({ config, repo: new MemoryRepository() });
    const baseUrl = await startServer(app);

    const res = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(makePubSubBody({ status: 'SUCCESS' })),
    });

    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 401 when bearer token is missing or invalid, and 403 for wrong service account', async () => {
    const config = makeConfig();
    const verifyPubSubToken = vi.fn(async (token: string) => {
      if (token === 'bad-token') throw new Error('Invalid signature');
      if (token === 'wrong-sa') {
        return { email: 'other-sa@test-project.iam.gserviceaccount.com', email_verified: true };
      }
      if (token === 'unverified-sa') {
        return { email: TEST_PUSH_SA, email_verified: false };
      }
      return { email: TEST_PUSH_SA, email_verified: true };
    });

    const app = createApp({ config, repo: new MemoryRepository(), verifyPubSubToken });
    const baseUrl = await startServer(app);

    const missingAuth = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(makePubSubBody({ status: 'SUCCESS' })),
    });
    expect(missingAuth.status).toBe(401);

    const badToken = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer bad-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify(makePubSubBody({ status: 'SUCCESS' })),
    });
    expect(badToken.status).toBe(401);

    const wrongSa = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer wrong-sa',
        'content-type': 'application/json',
      },
      body: JSON.stringify(makePubSubBody({ status: 'SUCCESS' })),
    });
    expect(wrongSa.status).toBe(403);

    const unverifiedSa = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer unverified-sa',
        'content-type': 'application/json',
      },
      body: JSON.stringify(makePubSubBody({ status: 'SUCCESS' })),
    });
    expect(unverifiedSa.status).toBe(403);
  });

  it('returns 400 on malformed Pub/Sub body and 204 for ignored status or filtered repo', async () => {
    const config = makeConfig();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    const verifyPubSubToken = vi.fn(async () => ({ email: TEST_PUSH_SA, email_verified: true }));

    const app = createApp({
      config,
      repo: new MemoryRepository(),
      fetchImpl: fetchMock as unknown as typeof fetch,
      verifyPubSubToken,
    });
    const baseUrl = await startServer(app);

    const badBody = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
      body: JSON.stringify({ notAMessage: true }),
    });
    expect(badBody.status).toBe(400);

    const workingStatus = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
      body: JSON.stringify(
        makePubSubBody({
          status: 'WORKING',
          substitutions: { REPO_NAME: 'personal-cmd-centre', BRANCH_NAME: 'main', SHORT_SHA: 'a8ca13c' },
        }),
      ),
    });
    expect(workingStatus.status).toBe(204);

    const otherRepo = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
      body: JSON.stringify(
        makePubSubBody({
          status: 'SUCCESS',
          substitutions: { REPO_NAME: 'unrelated-repo', BRANCH_NAME: 'main', SHORT_SHA: 'a8ca13c' },
        }),
      ),
    });
    expect(otherRepo.status).toBe(204);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts to Slack on SUCCESS and FAILURE and returns 502 if Slack fails', async () => {
    const config = makeConfig();
    let slackStatus = 200;
    const slackRequests: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      slackRequests.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      });
      return new Response(slackStatus === 200 ? 'ok' : 'error', { status: slackStatus });
    });
    const verifyPubSubToken = vi.fn(async (_token: string, audience: string) => {
      expect(audience).toBe('https://personal-cmd-centre.run.app/webhooks/cloud-build');
      return { email: TEST_PUSH_SA, email_verified: true };
    });

    const app = createApp({
      config,
      repo: new MemoryRepository(),
      fetchImpl: fetchMock as unknown as typeof fetch,
      verifyPubSubToken,
    });
    const baseUrl = await startServer(app);

    const successRes = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
      body: JSON.stringify(
        makePubSubBody({
          status: 'SUCCESS',
          substitutions: {
            REPO_FULL_NAME: 'prajesh-ananthan/personal-cmd-centre',
            BRANCH_NAME: 'main',
            SHORT_SHA: 'a8ca13c',
          },
        }),
      ),
    });
    expect(successRes.status).toBe(200);
    expect(successRes.headers.get('cache-control')).toBe('no-store');
    expect(await successRes.json()).toEqual({ ok: true, notified: true });
    expect(slackRequests[0]?.url).toBe(TEST_WEBHOOK_URL);
    expect(slackRequests[0]?.body.text).toBe(
      '✅ Cloud Build Succeeded — prajesh-ananthan/personal-cmd-centre (main @ a8ca13c)',
    );

    const failureRes = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
      body: JSON.stringify(
        makePubSubBody({
          status: 'FAILURE',
          substitutions: {
            REPO_NAME: 'personal-cmd-centre',
            BRANCH_NAME: 'feat/test',
            SHORT_SHA: 'deadbee',
          },
        }),
      ),
    });
    expect(failureRes.status).toBe(200);
    expect(slackRequests[1]?.body.text).toBe(
      '❌ Cloud Build Failed — personal-cmd-centre (feat/test @ deadbee)',
    );

    slackStatus = 500;
    const slackFailRes = await fetch(`${baseUrl}/webhooks/cloud-build`, {
      method: 'POST',
      headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
      body: JSON.stringify(
        makePubSubBody({
          status: 'FAILURE',
          substitutions: {
            REPO_NAME: 'personal-cmd-centre',
            BRANCH_NAME: 'main',
            SHORT_SHA: 'a8ca13c',
          },
        }),
      ),
    });
    expect(slackFailRes.status).toBe(502);
  });
});
