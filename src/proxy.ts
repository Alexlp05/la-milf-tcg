import { withAuth } from 'next-auth/middleware';
import { NextResponse } from 'next/server';

/** Pages de jeu : réservées aux comptes approuvés. */
const GAME_PATHS = ['/open-pack', '/collection', '/shop', '/trades', '/leaderboard', '/players', '/duel'];
const isGamePath = (path: string) => path === '/' || GAME_PATHS.some((p) => path.startsWith(p));

// Next 16 : l'ancien « middleware » s'appelle désormais « proxy ».
// Vérification optimiste (JWT) uniquement : chaque route API revérifie la session et le statut en base.
export default withAuth(
  function proxy(req) {
    const token = req.nextauth.token;
    const path = req.nextUrl.pathname;

    if (path.startsWith('/admin') && token?.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/', req.url));
    }
    if (isGamePath(path) && token?.status && token.status !== 'APPROVED') {
      return NextResponse.redirect(new URL('/waiting-approval', req.url));
    }
    return NextResponse.next();
  },
  {
    pages: { signIn: '/login' },
    // Toutes les routes ci-dessous exigent une connexion ; sinon redirection vers /login.
    callbacks: { authorized: ({ token }) => !!token },
  },
);

export const config = {
  matcher: ['/', '/admin/:path*', '/open-pack/:path*', '/collection/:path*', '/shop/:path*', '/trades/:path*', '/leaderboard/:path*', '/players/:path*', '/duel/:path*'],
};
