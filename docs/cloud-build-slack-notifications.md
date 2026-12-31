# Cloud Build → Slack Notifications Setup

Automated Slack notifications for Google Cloud Build **Success** and **Failure** (`FAILURE`, `INTERNAL_ERROR`, `TIMEOUT`) events, designed to stay within both the **Slack Free plan** and **Google Cloud Always Free tier**.

## How It Works
1. Google Cloud Build automatically publishes build status events to the project's `cloud-builds` Pub/Sub topic.
2. A filtered Pub/Sub push subscription forwards terminal success/failure events to `POST /webhooks/cloud-build` on the existing `personal-cmd-centre` Cloud Run service, signed with a Google OIDC JWT.
3. `@pcc/server` verifies the OIDC JWT signature, audience, and push service account email via `google-auth-library`, filters to `personal-cmd-centre`, and posts a Block Kit summary (status, repo, branch, short commit SHA) to your Slack Incoming Webhook.

> **Always Free Tier:** Secret Manager stays at **6/6** free active versions because `SLACK_WEBHOOK_URL` is configured once as a Cloud Run environment variable and preserved across deploys via `--update-env-vars` in `cloudbuild.yaml`. Never commit your live webhook URL to Git.

---

## Step 1: Create a Slack Incoming Webhook (Slack Free Plan)
Standard Slack App Incoming Webhooks work on the **Slack Free plan** (uses 1 of 10 allowed app integrations; unlike Workflow Builder webhooks, no paid plan is required):

1. Open [api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From scratch**.
2. Name the app (e.g., `Cloud Build Notifier`), pick your workspace, and click **Create App**.
3. Under **Features**, open **Incoming Webhooks** and toggle **Activate Incoming Webhooks** to **On**.
4. Click **Add New Webhook to Workspace**, select your target channel, and click **Allow**.
5. Copy the generated `https://hooks.slack.com/services/...` URL.

---

## Step 2: Deploy the Updated App Once
Merge and deploy this branch (or run `gcloud builds submit`) so Cloud Run has the `/webhooks/cloud-build` route and `cloudbuild.yaml` uses `--update-env-vars` (ensuring future deploys never overwrite your Slack env vars).

---

## Step 3: Configure GCP Pub/Sub & Cloud Run
Run the commands below in **Google Cloud Shell** (or any Bash terminal authenticated with `gcloud`). Replace `YOUR_SLACK_WEBHOOK_URL` with the URL from Step 1.

```bash
PROJECT_ID=$(gcloud config get-value project)
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
REGION="asia-southeast1"
SERVICE="personal-cmd-centre"
APP_URL="https://personal-cmd-centre-47540158133.asia-southeast1.run.app"
PUSH_SA="pcc-pubsub-invoker@${PROJECT_ID}.iam.gserviceaccount.com"
SLACK_WEBHOOK_URL="https://hooks.slack.com/services/YOUR/WEBHOOK/URL"

# 1. Enable Pub/Sub API and ensure the Google-managed Pub/Sub service agent exists
gcloud services enable pubsub.googleapis.com --project="$PROJECT_ID"

# 2. Ensure the cloud-builds topic exists (safe if Cloud Build already created it)
gcloud pubsub topics describe cloud-builds --project="$PROJECT_ID" >/dev/null 2>&1 || \
  gcloud pubsub topics create cloud-builds --project="$PROJECT_ID"

# 3. Create a dedicated zero-privilege service account for Pub/Sub push OIDC auth
gcloud iam service-accounts create pcc-pubsub-invoker \
  --display-name="Pub/Sub Cloud Build Notifier Push Invoker" \
  --project="$PROJECT_ID"

# 4. Allow Google's Pub/Sub service agent to mint OIDC tokens for pcc-pubsub-invoker
gcloud iam service-accounts add-iam-policy-binding "$PUSH_SA" \
  --member="serviceAccount:service-${PROJECT_NUMBER}@gcp-sa-pubsub.iam.gserviceaccount.com" \
  --role="roles/iam.serviceAccountTokenCreator" \
  --project="$PROJECT_ID"

# 5. Store Slack webhook & push SA email on Cloud Run (preserves 6/6 Secret Manager free limit)
gcloud run services update "$SERVICE" \
  --region="$REGION" \
  --project="$PROJECT_ID" \
  --update-env-vars="SLACK_WEBHOOK_URL=${SLACK_WEBHOOK_URL},CLOUD_BUILD_PUBSUB_SA_EMAIL=${PUSH_SA},CLOUD_BUILD_REPO_FILTER=personal-cmd-centre"

# 6. Create the filtered Pub/Sub push subscription
gcloud pubsub subscriptions create cloud-build-slack-notifier \
  --topic=cloud-builds \
  --push-endpoint="${APP_URL}/webhooks/cloud-build" \
  --push-auth-service-account="$PUSH_SA" \
  --push-auth-token-audience="${APP_URL}/webhooks/cloud-build" \
  --message-filter='attributes.status = "SUCCESS" OR attributes.status = "FAILURE" OR attributes.status = "INTERNAL_ERROR" OR attributes.status = "TIMEOUT"' \
  --ack-deadline=20 \
  --min-retry-delay=10s \
  --max-retry-delay=600s \
  --project="$PROJECT_ID"
```

---

## Step 4: Verify End-to-End

### 1. Confirm unauthenticated requests are rejected (`401`)
```bash
curl -i -X POST "${APP_URL}/webhooks/cloud-build" \
  -H "Content-Type: application/json" \
  -d '{}'
```

### 2. Publish a synthetic test event to `cloud-builds`
```bash
# Test SUCCESS notification
gcloud pubsub topics publish cloud-builds \
  --project="$PROJECT_ID" \
  --attribute="status=SUCCESS" \
  --message='{"status":"SUCCESS","substitutions":{"REPO_NAME":"personal-cmd-centre","BRANCH_NAME":"main","SHORT_SHA":"test123"}}'

# Test FAILURE notification
gcloud pubsub topics publish cloud-builds \
  --project="$PROJECT_ID" \
  --attribute="status=FAILURE" \
  --message='{"status":"FAILURE","substitutions":{"REPO_NAME":"personal-cmd-centre","BRANCH_NAME":"main","SHORT_SHA":"test123"}}'
```

Both messages should appear in your Slack channel within a few seconds.
