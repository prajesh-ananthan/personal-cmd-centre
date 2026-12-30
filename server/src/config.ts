import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),
  API_BASE_URL: z.string().url().optional(),
  ALLOWED_GOOGLE_EMAIL: z.string().email(),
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
});

export type AppConfig = z.infer<typeof envSchema> & {
  googleCallbackUrl: string;
  googleCalendarCallbackUrl: string;
  ticktickCallbackUrl: string;
  allowedOrigins: Set<string>;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);
  const apiBase = (parsed.API_BASE_URL ?? parsed.APP_BASE_URL).replace(/\/$/, '');
  const googleCallbackUrl = `${apiBase}/auth/google/callback`;
  const googleCalendarCallbackUrl = `${apiBase}/auth/google/calendar/callback`;
  const ticktickCallbackUrl = `${apiBase}/auth/ticktick/callback`;

  const allowedOrigins = new Set<string>([new URL(parsed.APP_BASE_URL).origin]);
  if (parsed.API_BASE_URL) {
    allowedOrigins.add(new URL(parsed.API_BASE_URL).origin);
  }

  return {
    ...parsed,
    googleCallbackUrl,
    googleCalendarCallbackUrl,
    ticktickCallbackUrl,
    allowedOrigins,
  };
}
