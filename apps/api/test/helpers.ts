// Outils de test : application branchée sur la base cecaw360_test (garde vérifiée),
// seed « small », connexion par cookies comme le ferait un navigateur.
import {
  assertDatabaseKind,
  createPrismaClient,
  loadRootEnv,
  requireEnv,
  resetTestDatabase,
  type PrismaClient,
} from '@cecaw/database';
import { runSeed } from '@cecaw/database/seed';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

loadRootEnv();

export const TEST_URL = requireEnv('TEST_DATABASE_URL');
export const DEMO_PASSWORD = requireEnv('DEMO_PASSWORD');

export interface TestContext {
  app: FastifyInstance;
  prisma: PrismaClient;
}

export async function setupTestApp(
  options: { rateLimit?: boolean; fresh?: boolean } = {},
): Promise<TestContext> {
  await assertDatabaseKind(TEST_URL, 'TEST');
  // Jeu de données neuf (base de test vidée puis regénérée) : pour les chiffres exacts.
  if (options.fresh) await resetTestDatabase(TEST_URL);
  await runSeed({ url: TEST_URL, profile: 'small', quiet: true, anchor: 'today' });
  const prisma = createPrismaClient(TEST_URL);
  // Base _test uniquement (garde vérifiée ci-dessus) : chaîne d'audit repartant de zéro.
  // TRUNCATE ne déclenche pas les triggers de ligne append-only.
  await prisma.$executeRaw`TRUNCATE TABLE "AuditEvent"`;
  const config = loadConfig({ ...process.env, DATABASE_URL: TEST_URL, LOG_LEVEL: 'silent' });
  const app = await buildApp({
    config,
    prisma,
    rateLimit: options.rateLimit ?? false,
    logger: false,
  });
  await app.ready();
  return { app, prisma };
}

export async function teardown(ctx: TestContext | undefined) {
  await ctx?.app.close();
  await ctx?.prisma.$disconnect();
}

/** Extrait les cookies posés par une réponse (nom -> valeur, attributs bruts). */
export function cookiesOf(res: LightMyRequestResponse) {
  const map = new Map<string, { value: string; raw: string }>();
  const header = res.headers['set-cookie'];
  for (const raw of Array.isArray(header) ? header : header ? [header] : []) {
    const [pair] = raw.split(';');
    const idx = pair!.indexOf('=');
    map.set(pair!.slice(0, idx), { value: pair!.slice(idx + 1), raw });
  }
  return map;
}

export interface Session {
  employeeCode: string;
  cookies: Record<string, string>;
  csrf: string;
  body: { user: { id: string; roles: string[]; agency: { id: string } | null } };
}

export async function login(app: FastifyInstance, employeeCode: string, password = DEMO_PASSWORD) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier: employeeCode, password },
  });
  if (res.statusCode !== 200)
    throw new Error(`Connexion ${employeeCode} : ${res.statusCode} ${res.body}`);
  const cookies = Object.fromEntries([...cookiesOf(res)].map(([k, v]) => [k, v.value]));
  const body = res.json();
  return { employeeCode, cookies, csrf: body.csrfToken, body } as Session;
}

export function get(app: FastifyInstance, session: Session | null, url: string) {
  return app.inject({ method: 'GET', url, cookies: session?.cookies ?? {} });
}

export function post(
  app: FastifyInstance,
  session: Session | null,
  url: string,
  options: {
    payload?: unknown;
    csrf?: boolean;
    headers?: Record<string, string>;
    method?: 'POST' | 'PATCH' | 'PUT';
  } = {},
) {
  return app.inject({
    method: options.method ?? 'POST',
    url,
    cookies: session?.cookies ?? {},
    headers: {
      ...(options.csrf === false || !session ? {} : { 'x-csrf-token': session.csrf }),
      ...(options.headers ?? {}),
    },
    ...(options.payload === undefined ? {} : { payload: options.payload as object }),
  });
}
