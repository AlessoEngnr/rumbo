import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_SESION, ERROR_CONFIGURACION, NO_AUTORIZADO, configPanel, tokenValido } from '@/lib/panel-sesion';

// Protege /panel/* y /api/panel/* (HU05). Las páginas y rutas vuelven a verificar la sesión.
const PUBLICAS = new Set(['/panel/login', '/api/panel/login', '/api/panel/logout']);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLICAS.has(pathname)) return NextResponse.next();

  const api = pathname.startsWith('/api/');
  const config = configPanel();
  if (!config && api) return Response.json({ error: ERROR_CONFIGURACION }, { status: 503 });

  if (config && tokenValido(request.cookies.get(COOKIE_SESION)?.value, config)) return NextResponse.next();
  if (api) return NO_AUTORIZADO();

  const login = new URL('/panel/login', request.url);
  login.searchParams.set('desde', pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/panel/:path*', '/api/panel/:path*'],
};
