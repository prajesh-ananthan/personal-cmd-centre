import { z } from 'zod';

const optionalNonEmptyString = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    schema.optional(),
  );

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),
  API_BASE_URL: z.string().url().optional(),
  ALLOWED_GOOGLE_EMAIL: z
    .string()
    .transform((val) =>
      val
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    )
    .refine(
      (emails) => emails.length > 0 && emails.every((e) => z.string().email().safeParse(e).success),
      'ALLOWED_GOOGLE_EMAIL must contain one or more valid comma-separated email addresses',
    ),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  TICKTICK_CLIENT_ID: z.string().optional(),
  TICKTICK_CLIENT_SECRET: z.string().optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)'),
  STORE_MODE: z.enum(['firestore', 'memory']).default('firestore'),
  GOOGLE_CLOUD_PROJECT: z.string().optional(),
  FIRESTORE_EMULATOR_HOST: z.string().optional(),
  SLACK_WEBHOOK_URL: optionalNonEmptyString(
    z
      .string()
      .url()
      .refine(
        (url) => url.startsWith('https://hooks.slack.com/services/'),
        'SLACK_WEBHOOK_URL must be an https://hooks.slack.com/services/... URL',
      ),
  ),
  CLOUD_BUILD_PUBSUB_SA_EMAIL: optionalNonEmptyString(z.string().email()),
  CLOUD_BUILD_WEBHOOK_AUDIENCE: optionalNonEmptyString(z.string().url()),
  CLOUD_BUILD_REPO_FILTER: optionalNonEmptyString(z.string()),
});

export type AppConfig = z.infer<typeof envSchema> & {
  allowedGoogleEmails: Set<string>;
  googleCallbackUrl: string;
  googleCalendarCallbackUrl: string;
  ticktickCallbackUrl: string;
  cloudBuildWebhookAudience: string;
  cloudBuildRepoFilters: string[];
  allowedOrigins: Set<string>;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);
  const apiBase = (parsed.API_BASE_URL ?? parsed.APP_BASE_URL).replace(/\/$/, '');
  const googleCallbackUrl = `${apiBase}/auth/google/callback`;
  const googleCalendarCallbackUrl = `${apiBase}/auth/google/calendar/callback`;
  const ticktickCallbackUrl = `${apiBase}/auth/ticktick/callback`;
  const cloudBuildWebhookAudience =
    parsed.CLOUD_BUILD_WEBHOOK_AUDIENCE ?? `${apiBase}/webhooks/cloud-build`;
  const cloudBuildRepoFilters = parsed.CLOUD_BUILD_REPO_FILTER
    ? parsed.CLOUD_BUILD_REPO_FILTER.split(',')
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean)
    : [];

  const allowedOrigins = new Set<string>([new URL(parsed.APP_BASE_URL).origin]);
  if (parsed.API_BASE_URL) {
    allowedOrigins.add(new URL(parsed.API_BASE_URL).origin);
  }

  const allowedGoogleEmails = new Set<string>(parsed.ALLOWED_GOOGLE_EMAIL);

  return {
    ...parsed,
    allowedGoogleEmails,
    googleCallbackUrl,
    googleCalendarCallbackUrl,
    ticktickCallbackUrl,
    cloudBuildWebhookAudience,
    cloudBuildRepoFilters,
    allowedOrigins,
  };
}
