// Lectura de trayectos (HU10). Solo en el servidor (usa la clave secreta).
// Va aparte de guia-lugares.ts para que esa quede sin imports y se pueda usar en
// la pantalla y en los tests de Node.
import { db } from '@/lib/supabase';
import type { Trayecto } from '@/lib/guia-lugares';

/**
 * Trayecto estimado de la capital de la provincia (código INEI de 4 dígitos) a la
 * capital del departamento (2 dígitos). null si ese par no está calculado.
 * Lanza si falla la consulta.
 */
export async function trayecto(provincia: string, departamento: string): Promise<Trayecto | null> {
  const { data, error } = await db
    .from('trayecto')
    .select('origen_provincia, destino_departamento, km, horas, sin_ruta')
    .eq('origen_provincia', provincia)
    .eq('destino_departamento', departamento)
    .maybeSingle<Trayecto>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  // numeric llega como número o como texto según el driver: se normaliza.
  return {
    ...data,
    km: data.km == null ? null : Number(data.km),
    horas: data.horas == null ? null : Number(data.horas),
  };
}
