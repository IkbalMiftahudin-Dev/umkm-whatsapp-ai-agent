import path from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

// Load workspace root .env first, then allow local src/api/.env to override
loadDotenv({ path: path.resolve(process.cwd(), '../../.env') });
loadDotenv();

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3002),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://127.0.0.1:3000'),

  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),

  WA_PROVIDER: z.enum(['waha', 'meta_cloud']).default('waha'),
  WAHA_BASE_URL: z.string().url().optional(),
  WAHA_API_KEY: z.string().optional(),
  WAHA_SESSION: z.string().default('default'),

  META_WA_TOKEN: z.string().optional(),
  META_WA_VERIFY_TOKEN: z.string().optional(),
  META_WA_APP_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

export const env: Env = parseEnv();
