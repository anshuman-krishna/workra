import { existsSync } from 'node:fs';
import { z } from 'zod';

if (process.env.NODE_ENV !== 'test' && existsSync('.env')) process.loadEnvFile('.env');

// an empty line in .env means "not set", not "set to the empty string".
const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z.string(),
    ACCESS_TOKEN_SECRET: z
      .string('make one, the line above it in .env.example says how')
      .min(32, 'must be at least 32 characters')
      // version one's example had one in it, long enough to pass. it is on github.
      .refine((v) => !v.startsWith('replace_me'), 'still the one from the example, make your own'),
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
    WEB_ORIGIN: z.url().default('http://localhost:3000'),
    COOKIE_DOMAIN: z.string().optional(),
    // how many reverse proxies sit in front. with 0, X-Forwarded-For is ignored, so nobody
    // can invent an address to get around the per-ip limits.
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

    STORAGE_DRIVER: z.enum(['s3', 'local']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('./uploads'),
    STORAGE_BUCKET: z.string().optional(),
    STORAGE_REGION: z.string().default('auto'),
    STORAGE_ENDPOINT: z.url().optional(),
    STORAGE_ACCESS_KEY: z.string().optional(),
    STORAGE_SECRET_KEY: z.string().optional(),
    STORAGE_SIGNED_URL_TTL: z.coerce.number().int().min(10).max(3600).default(120),
    STORAGE_MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(25 * 1024 * 1024),
    STORAGE_ROOM_QUOTA_BYTES: z.coerce.number().int().positive().default(1024 ** 3),

    ANTHROPIC_API_KEY: z.string().optional(),
    AI_MODEL: z.string().default('claude-haiku-4-5'),
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
    AI_DAILY_LIMIT_PER_USER: z.coerce.number().int().min(0).default(40),
    AI_DAILY_LIMIT_TOTAL: z.coerce.number().int().min(0).default(400),
  })
  .superRefine((v, ctx) => {
    if (v.STORAGE_DRIVER !== 's3') return;
    for (const key of ['STORAGE_BUCKET', 'STORAGE_ACCESS_KEY', 'STORAGE_SECRET_KEY'] as const) {
      if (!v[key]) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'required when STORAGE_DRIVER=s3' });
      }
    }
  });

const parsed = envSchema.safeParse(raw);

if (!parsed.success) {
  console.error(`invalid environment:\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}

// what version one read and this one doesn't. better said once than quietly ignored.
const RETIRED: Record<string, string> = {
  ACCESS_TOKEN_TTL: ', it is ACCESS_TOKEN_TTL_MINUTES now',
  REFRESH_TOKEN_TTL: ', it is SESSION_TTL_DAYS now',
  REFRESH_TOKEN_SECRET: '',
  STORAGE_PUBLIC_URL: '',
  AI_MAX_TOKENS: '',
  SENTRY_DSN: '',
};
for (const [name, successor] of Object.entries(RETIRED)) {
  if (raw[name]) console.warn(`${name} does nothing any more${successor}`);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';

// the sign-in cookie only travels over https, except from a production build tried out on one's
// own machine. safari doesn't keep such a cookie from http://localhost, the others do.
export const cookieNeedsHttps = isProd && !/^http:\/\/localhost(:|\/|$)/.test(env.WEB_ORIGIN);
