// Configuration de l'API : lue depuis l'environnement (.env racine), validée par Zod.
// Aucun secret dans le code (règle 12).
import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65_535);

export const envSchema = z.object({
  APP_MODE: z.enum(['DEMO', 'PRODUCTION']),
  DATABASE_URL: z.string().min(1),
  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: port.default(4000),
  WEB_ORIGIN: z.url(),
  MOBILE_ORIGIN: z.url(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET doit contenir au moins 32 caractères.'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(43_200),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET doit contenir au moins 32 caractères.'),
  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
  /** Tentatives de connexion par minute et par adresse IP (§5.3). */
  LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(10_000).default(10),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  EVIDENCE_STORAGE_DIR: z.string().min(1).default('./storage/evidence'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type AppConfig = z.infer<typeof envSchema> & {
  /** Cookies `Secure` dès que les origines sont servies en HTTPS. */
  cookieSecure: boolean;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')} : ${i.message}`)
      .join('\n');
    throw new Error(`Configuration invalide (voir .env.example) :\n${issues}`);
  }
  const c = parsed.data;
  return {
    ...c,
    cookieSecure: c.WEB_ORIGIN.startsWith('https://') || c.MOBILE_ORIGIN.startsWith('https://'),
  };
}
