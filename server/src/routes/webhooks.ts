import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import type { AppConfig } from '../config.js';
import {
  buildSlackCloudBuildMessage,
  evaluateCloudBuildNotification,
  parseCloudBuildPubSubMessage,
  sendSlackWebhook,
} from '../services/cloudBuildNotifier.js';

export interface PubSubTokenPayload {
  email?: string;
  email_verified?: boolean;
}

export type PubSubTokenVerifier = (
  idToken: string,
  audience: string,
) => Promise<PubSubTokenPayload | null>;

function createDefaultPubSubTokenVerifier(): PubSubTokenVerifier {
  const oauthClient = new OAuth2Client();
  return async (idToken: string, audience: string) => {
    const ticket = await oauthClient.verifyIdToken({
      idToken,
      audience,
    });
    const payload = ticket.getPayload();
    if (!payload) return null;
    return {
      email: payload.email,
      email_verified: payload.email_verified,
    };
  };
}

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match?.[1] ?? null;
}

export function createWebhooksRouter(
  config: AppConfig,
  fetchImpl: typeof fetch = fetch,
  verifyPubSubToken: PubSubTokenVerifier = createDefaultPubSubTokenVerifier(),
): Router {
  const router = Router();

  router.post('/cloud-build', async (req, res) => {
    if (!config.SLACK_WEBHOOK_URL || !config.CLOUD_BUILD_PUBSUB_SA_EMAIL) {
      res.status(503).json({ error: 'Cloud Build Slack notifications are not configured.' });
      return;
    }

    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      res.status(401).json({ error: 'Missing authentication token.' });
      return;
    }

    let tokenPayload: PubSubTokenPayload | null;
    try {
      tokenPayload = await verifyPubSubToken(token, config.cloudBuildWebhookAudience);
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }

    const expectedEmail = config.CLOUD_BUILD_PUBSUB_SA_EMAIL.trim().toLowerCase();
    const tokenEmail = tokenPayload?.email?.trim().toLowerCase();
    if (!tokenPayload?.email_verified || !tokenEmail || tokenEmail !== expectedEmail) {
      res.status(403).json({ error: 'Unauthorized push service account.' });
      return;
    }

    const build = parseCloudBuildPubSubMessage(req.body);
    if (!build) {
      res.status(400).json({ error: 'Invalid Cloud Build Pub/Sub payload.' });
      return;
    }

    const evaluation = evaluateCloudBuildNotification(build, config.cloudBuildRepoFilters);
    if (evaluation.action === 'ignored') {
      res.status(204).send();
      return;
    }

    try {
      const message = buildSlackCloudBuildMessage(evaluation.summary);
      await sendSlackWebhook(config.SLACK_WEBHOOK_URL, message, fetchImpl);
      res.status(200).json({ ok: true, notified: true });
    } catch {
      res.status(502).json({ error: 'Failed to deliver Slack notification.' });
    }
  });

  return router;
}
