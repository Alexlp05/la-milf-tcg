import { getServerSession } from 'next-auth';
import { authOptions } from './auth';
import { prisma } from './db';

/** Vérifie en base que l'utilisateur connecté est administrateur. */
export async function requireAdmin(): Promise<{ id: string } | { error: string; status: number }> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { error: 'Non authentifié', status: 401 };
  const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true } });
  if (!u || u.role !== 'ADMIN') return { error: 'Accès refusé', status: 403 };
  return { id: u.id };
}
