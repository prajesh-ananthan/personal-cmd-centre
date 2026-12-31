import { describe, expect, it } from 'vitest';
import {
  buildSlackCloudBuildMessage,
  evaluateCloudBuildNotification,
  parseCloudBuildPubSubMessage,
  sendSlackWebhook,
} from './cloudBuildNotifier.js';

function encodePubSubData(payload: unknown) {
  return {
    message: {
      data: Buffer.from(JSON.stringify(payload), 'utf8').toString('base64'),
      messageId: 'msg-1',
    },
    subscription: 'projects/test-proj/subscriptions/cloud-build-slack-notifier',
  };
}

describe('cloudBuildNotifier', () => {
  it('parses a valid Cloud Build Pub/Sub push message and rejects malformed payloads', () => {
    const valid = parseCloudBuildPubSubMessage(
      encodePubSubData({
        id: 'build-1',
        status: 'SUCCESS',
        substitutions: { REPO_NAME: 'personal-cmd-centre', BRANCH_NAME: 'main', SHORT_SHA: 'a8ca13c' },
      }),
    );
    expect(valid?.status).toBe('SUCCESS');
    expect(valid?.substitutions?.SHORT_SHA).toBe('a8ca13c');

    expect(parseCloudBuildPubSubMessage({})).toBeNull();
    expect(parseCloudBuildPubSubMessage({ message: { data: 'bm90LWpzb24=' } })).toBeNull();
    expect(parseCloudBuildPubSubMessage(encodePubSubData({ id: 'missing-status' }))).toBeNull();
  });

  it('notifies on SUCCESS, FAILURE, INTERNAL_ERROR, and TIMEOUT and ignores non-terminal states', () => {
    for (const status of ['SUCCESS', 'FAILURE', 'INTERNAL_ERROR', 'TIMEOUT']) {
      const res = evaluateCloudBuildNotification({
        status,
        substitutions: {
          REPO_FULL_NAME: 'prajesh-ananthan/personal-cmd-centre',
          BRANCH_NAME: 'main',
          SHORT_SHA: 'a8ca13c',
        },
      });
      expect(res.action).toBe('notify');
      if (res.action === 'notify') {
        expect(res.summary).toEqual({
          status,
          outcome: status === 'SUCCESS' ? 'success' : 'failure',
          repo: 'prajesh-ananthan/personal-cmd-centre',
          branch: 'main',
          shortSha: 'a8ca13c',
        });
      }
    }

    for (const status of ['QUEUED', 'WORKING', 'PENDING', 'CANCELLED', 'EXPIRED']) {
      const res = evaluateCloudBuildNotification({ status });
      expect(res).toEqual({ action: 'ignored', reason: 'status', status });
    }
  });

  it('extracts repo, branch, and short SHA from fallback source fields', () => {
    const fromRepoSource = evaluateCloudBuildNotification({
      status: 'FAILURE',
      source: {
        repoSource: {
          repoName: 'personal-cmd-centre',
          branchName: 'feat/notifications',
          commitSha: '1234567890abcdef',
        },
      },
    });
    expect(fromRepoSource).toEqual({
      action: 'notify',
      summary: {
        status: 'FAILURE',
        outcome: 'failure',
        repo: 'personal-cmd-centre',
        branch: 'feat/notifications',
        shortSha: '1234567',
      },
    });

    const fromGitUrl = evaluateCloudBuildNotification({
      status: 'SUCCESS',
      source: {
        gitSource: {
          url: 'https://github.com/prajesh-ananthan/personal-cmd-centre.git',
          revision: 'refs/heads/main',
        },
      },
      sourceProvenance: {
        resolvedGitSource: {
          revision: 'abcdef1234567890',
        },
      },
    });
    expect(fromGitUrl).toEqual({
      action: 'notify',
      summary: {
        status: 'SUCCESS',
        outcome: 'success',
        repo: 'prajesh-ananthan/personal-cmd-centre',
        branch: 'refs/heads/main',
        shortSha: 'abcdef1',
      },
    });
  });

  it('applies optional repo filters against repo name, owner/repo suffix, and _SERVICE', () => {
    const filters = ['personal-cmd-centre'];

    const matchFull = evaluateCloudBuildNotification(
      {
        status: 'SUCCESS',
        substitutions: { REPO_FULL_NAME: 'prajesh-ananthan/personal-cmd-centre' },
      },
      filters,
    );
    expect(matchFull.action).toBe('notify');

    const matchService = evaluateCloudBuildNotification(
      {
        status: 'SUCCESS',
        substitutions: { _SERVICE: 'personal-cmd-centre' },
      },
      filters,
    );
    expect(matchService.action).toBe('notify');

    const mismatch = evaluateCloudBuildNotification(
      {
        status: 'SUCCESS',
        substitutions: { REPO_FULL_NAME: 'prajesh-ananthan/other-app' },
      },
      filters,
    );
    expect(mismatch).toEqual({ action: 'ignored', reason: 'repo_filtered', status: 'SUCCESS' });
  });

  it('formats Slack Block Kit messages and escapes special mrkdwn characters', () => {
    const msg = buildSlackCloudBuildMessage({
      status: 'FAILURE',
      outcome: 'failure',
      repo: 'owner/personal-cmd-centre',
      branch: 'feat/<test>&1',
      shortSha: 'a8ca13c',
    });

    expect(msg.text).toBe('❌ Cloud Build Failed — owner/personal-cmd-centre (feat/<test>&1 @ a8ca13c)');
    expect(msg.blocks).toHaveLength(2);
    const fieldsBlock = msg.blocks[1];
    expect(fieldsBlock && 'fields' in fieldsBlock && fieldsBlock.fields[1]?.text).toContain(
      'feat/&lt;test&gt;&amp;1',
    );

    const timeoutMsg = buildSlackCloudBuildMessage({
      status: 'TIMEOUT',
      outcome: 'failure',
      repo: 'personal-cmd-centre',
      branch: 'main',
      shortSha: 'a8ca13c',
    });
    expect(timeoutMsg.text).toContain('⏱️ Cloud Build Timed Out');
  });

  it('throws a sanitized error without leaking the webhook URL when Slack returns non-2xx', async () => {
    const secretUrl = 'https://hooks.slack.com/services/T00000000/B00000000/supersecret123';
    const fakeFetch: typeof fetch = async () => new Response('invalid_payload', { status: 500 });

    const payload = buildSlackCloudBuildMessage({
      status: 'SUCCESS',
      outcome: 'success',
      repo: 'personal-cmd-centre',
      branch: 'main',
      shortSha: 'a8ca13c',
    });

    await expect(sendSlackWebhook(secretUrl, payload, fakeFetch)).rejects.toThrow(
      'Slack webhook request failed with status 500.',
    );
    try {
      await sendSlackWebhook(secretUrl, payload, fakeFetch);
    } catch (err) {
      expect(String(err)).not.toContain('supersecret123');
    }
  });
});
