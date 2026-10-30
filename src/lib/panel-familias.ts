// Lectura de familia_carrera para el panel (servidor). Los numeric de Postgres
// llegan como texto o número según el driver: se pasan a number.
import type { FamiliaPanel } from '@/lib/panel-catalogo';

export const COLUMNAS_FAMILIA =
  'id, nombre, descripcion, peso_r, peso_i, peso_a, peso_s, peso_e, peso_c, que_se_hace, cursos_tipicos, donde_se_trabaja, orden';

export type FilaFamilia = Omit<FamiliaPanel, 'carreras_activas'>;

export function aFamiliaPanel(f: FilaFamilia, carrerasActivas: number): FamiliaPanel {
  return {
    ...f,
    peso_r: Number(f.peso_r),
    peso_i: Number(f.peso_i),
    peso_a: Number(f.peso_a),
    peso_s: Number(f.peso_s),
    peso_e: Number(f.peso_e),
    peso_c: Number(f.peso_c),
    carreras_activas: carrerasActivas,
  };
}
