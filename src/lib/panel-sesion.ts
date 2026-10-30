import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

// Sesión del evaluador (HU05): clave compartida en EVALUADOR_CLAVE y cookie firmada
// con HMAC-SHA256 usando SESSION_SECRET. Solo se usa en el servidor (proxy, rutas y páginas).

export const COOKIE_SESION = 'rumbo_panel';
export const DURACION_SESION_S = 8 * 60 * 60; // 8 horas
export const ERROR_CONFIGURACION = 'El panel no está disponible: falta configurar el acceso en el servidor.';

const SECRETO_MIN = 32;

type Config = { clave: string; secreto: string };

/** Lee la configuración. Si falta algo, lo registra y devuelve null: el panel queda cerrado. */
export function configPanel(): Config | null {
  const clave = process.env.EVALUADOR_CLAVE ?? '';
  const secreto = process.env.SESSION_SECRET ?? '';
  const faltan: string[] = [];
  if (!clave.trim()) faltan.push('EVALUADOR_CLAVE');
  if (secreto.length < SECRETO_MIN) faltan.push(`SESSION_SECRET (mínimo ${SECRETO_MIN} caracteres)`);
  if (faltan.length) {
    console.error(`[panel] Acceso denegado: falta configurar ${faltan.join(' y ')}.`);
    return null;
  }
  return { clave, secreto };
}

const sha256 = (texto: string) => createHash('sha256').update(texto, 'utf8').digest();

/** Compara la clave en tiempo constante (los hash igualan la longitud). */
export function claveCorrecta(intento: string, config: Config) {
  return timingSafeEqual(sha256(intento), sha256(config.clave));
}

// La firma incluye la clave: si se cambia EVALUADOR_CLAVE o SESSION_SECRET, las sesiones abiertas caducan.
const firmar = (exp: number, { clave, secreto }: Config) =>
  createHmac('sha256', secreto).update(`v1.${exp}.`).update(sha256(clave)).digest('base64url');

/** Token "exp.firma", con exp en segundos Unix. */
export function crearToken(config: Config, ahora = Date.now()) {
  const exp = Math.floor(ahora / 1000) + DURACION_SESION_S;
  return `${exp}.${firmar(exp, config)}`;
}

export function tokenValido(token: string | undefined, config: Config, ahora = Date.now()) {
  if (!token) return false;
  const [expTexto, firma, ...resto] = token.split('.');
  if (resto.length || !/^\d{1,12}$/.test(expTexto ?? '') || !firma) return false;
  const exp = Number(expTexto);
  if (exp * 1000 <= ahora) return false;
  const esperada = Buffer.from(firmar(exp, config));
  const recibida = Buffer.from(firma);
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

export const opcionesCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/',
  maxAge: DURACION_SESION_S,
} as const;

/** Verificación dentro de páginas y rutas (además del proxy). */
export async function haySesion() {
  const config = configPanel();
  if (!config) return false;
  return tokenValido((await cookies()).get(COOKIE_SESION)?.value, config);
}

export const NO_AUTORIZADO = () =>
  Response.json({ error: 'Tu sesión del panel no es válida o expiró. Vuelve a ingresar la clave.' }, { status: 401 });

/** Para páginas del panel: sin sesión válida, redirige al acceso con clave. */
export async function exigirSesion(desde: string) {
  if (!(await haySesion())) redirect(`/panel/login?desde=${encodeURIComponent(desde)}`);
}
