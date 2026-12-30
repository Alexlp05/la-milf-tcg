import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Taille du pool de connexions, si l'URL ne la précise pas.
 * Par défaut, Prisma ouvre « cœurs × 2 + 1 » connexions, soit 3 sur une fonction Vercel. Or, avec Fluid, une même
 * instance sert plusieurs joueurs à la fois : 3 est trop peu un soir d'affluence. 10 reste loin des 200 clients
 * acceptés par le pooler Supabase gratuit.
 */
function databaseUrl(): string | undefined {
  const url = process.env.DATABASE_URL;
  if (!url || /[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}connection_limit=10&pool_timeout=20`;
}

const url = databaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(url ? { datasourceUrl: url } : {}),
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export default prisma;
