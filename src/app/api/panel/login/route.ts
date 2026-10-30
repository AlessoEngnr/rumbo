import { cookies } from 'next/headers';
import { COOKIE_SESION, ERROR_CONFIGURACION, claveCorrecta, configPanel, crearToken, opcionesCookie } from '@/lib/panel-sesion';

export const dynamic = 'force-dynamic';

// Límite de intentos fallidos por IP, en memoria (se reinicia con el servidor).
const MAX_FALLOS = 5;
const VENTANA_MS = 60_000;
const fallos = new Map<string, { n: number; desde: number }>();

function ipDe(request: Request) {
  const h = request.headers;
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim() || 'desconocida';
}

function limpiar(ahora: number) {
  for (const [ip, f] of fallos) if (ahora - f.desde >= VENTANA_MS) fallos.delete(ip);
}

// POST /api/panel/login → { clave }
export async function POST(request: Request) {
  const config = configPanel();
  if (!config) return Response.json({ error: ERROR_CONFIGURACION }, { status: 503 });

  const ahora = Date.now();
  limpiar(ahora);
  const ip = ipDe(request);
  const previo = fallos.get(ip);
  if (previo && previo.n >= MAX_FALLOS) {
    const espera = Math.ceil((previo.desde + VENTANA_MS - ahora) / 1000);
    return Response.json(
      { error: `Demasiados intentos. Espera ${espera} segundos y vuelve a intentarlo.` },
      { status: 429, headers: { 'Retry-After': String(espera) } },
    );
  }

  let clave: unknown;
  try {
    clave = ((await request.json()) as { clave?: unknown })?.clave;
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }
  if (typeof clave !== 'string' || !clave || clave.length > 200) {
    return Response.json({ error: 'Escribe la clave del evaluador.' }, { status: 400 });
  }

  if (!claveCorrecta(clave, config)) {
    if (previo) previo.n++;
    else fallos.set(ip, { n: 1, desde: ahora });
    return Response.json({ error: 'Clave incorrecta.' }, { status: 401 });
  }

  fallos.delete(ip);
  (await cookies()).set(COOKIE_SESION, crearToken(config, ahora), opcionesCookie);
  return Response.json({ ok: true });
}
