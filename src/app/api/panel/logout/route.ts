import { cookies } from 'next/headers';
import { COOKIE_SESION, opcionesCookie } from '@/lib/panel-sesion';

export const dynamic = 'force-dynamic';

// POST /api/panel/logout → borra la cookie de sesión. Responde igual aunque no haya sesión.
export async function POST() {
  (await cookies()).set(COOKIE_SESION, '', { ...opcionesCookie, maxAge: 0 });
  return Response.json({ ok: true });
}
