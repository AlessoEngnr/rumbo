# Cómo actualizar los datos de Rumbo

Esta guía es para el equipo. El código del MVP no necesita cambios para actualizar datos: todo se hace con archivos CSV, el panel del evaluador y los scripts de `scripts/`. Todos los comandos se corren en la raíz del proyecto.

> **Regla de oro:** la guía solo muestra cifras que estén en un **hecho aprobado y vigente**, con su fuente. Si un dato no está, el alumno ve «Sin dato verificado». Es mejor un hueco que un dato inventado.

---

## 1. Qué dato vive dónde

| Dato | Dónde se edita | Cómo se carga |
|---|---|---|
| Universidades, carreras y ofertas (catálogo SUNEDU) | Panel del evaluador → `/panel/catalogo` | Desde el panel (se guarda solo) |
| Fichas de las 8 familias (qué se hace, cursos, dónde se trabaja) | Panel del evaluador → `/panel/catalogo` | Desde el panel |
| Hechos verificados: duración, pensión, admisión, ingresos, SERUMS, perfiles de familia | `data/hechos.csv` (y archivos extra en `data/borradores/`) | `scripts/cargar-hechos.mjs` |
| Tarjetas «Lo duro» y «Lo que engancha» | `data/tarjetas.csv` | `scripts/cargar-hechos.mjs` |
| Departamentos, provincias y trayectos | `data/geo/` | `scripts/cargar-geo.mjs` y `scripts/calcular-trayectos.mjs` (ver `data/geo/README.md`) |

El formato de cada columna de `hechos.csv` y `tarjetas.csv`, los atributos aceptados y sus fuentes están en **`data/plantillas/README.md`**.

---

## 2. Agregar o corregir hechos y tarjetas

1. Edita `data/hechos.csv` o `data/tarjetas.csv`. En Excel o Google Sheets, guarda como **CSV UTF-8**.
   - **Dato nuevo:** una fila con un `ref_externa` nuevo (`H130`, `T300`…).
   - **Corregir un dato:** usa **el mismo `ref_externa`** que ya tiene; la fila se actualiza en vez de duplicarse.
   - Solo puede haber **un hecho aprobado por atributo y entidad** (por ejemplo, un solo `ingreso_egresados` de Derecho). Si ya existe, corrige ese, no crees otro.
2. Revisa sin guardar nada:
   ```
   node --env-file=.env.local scripts/cargar-hechos.mjs --dry-run
   ```
3. Si no hay rechazados (o entiendes por qué los hay), carga:
   ```
   node --env-file=.env.local scripts/cargar-hechos.mjs
   ```
4. La guía guarda los datos en memoria **5 minutos**. Para verlos al instante en local, reinicia `npm run dev`; en Railway, espera 5 minutos o vuelve a desplegar.

Para cargar otro archivo, por ejemplo uno de `data/borradores/`:
```
node --env-file=.env.local scripts/cargar-hechos.mjs --hechos data/borradores/archivo.csv --tarjetas data/plantillas/tarjetas.csv
```
(`data/plantillas/tarjetas.csv` está vacía: sirve para no volver a cargar las tarjetas).

---

## 3. Revisar los datos que cargó Claude

Para probar la fase 4, Claude cargó **75 hechos** desde fuentes oficiales, firmados como **`Claude (por revisar)`** en `verificado_por`. Están en `data/borradores/hechos-fase4-claude.csv` y el script que los generó, con las fuentes documentadas, es `scripts/datos-fase4-claude.mjs`.

| Prefijo | Qué es | Fuente | Qué revisar |
|---|---|---|---|
| `CL-I` (52) | `ingreso_egresados` por carrera | Ponte en Carrera (MINEDU–PRONABEC / MTPE), egresados 2017–2019, publicado en 2020 | El dato es por **familia de carreras**, no por carrera exacta: confirmen que cada carrera del catálogo está bien emparejada con su familia. Es un dato antiguo. |
| `CL-P` (9) | `pension_ciclo` de UTP Trujillo | Guía del Estudiante UTP Trujillo, agosto 2026 | Es la pensión con **carga completa (12–22 horas)**; un ingresante podría pagar distinto. Confirmen el grupo (ingeniería y arquitectura frente a gestión y humanidades). |
| `CL-M` (14) | `modalidades_admision` de la UNT | Reglamento de Admisión UNT (R. 0299-2018/UNT, mod. 2019) | Hay una versión 2023 del reglamento: confirmen que las modalidades no cambiaron. |

**Para aprobar un dato revisado:** abre el CSV, cambia `verificado_por` por tu nombre y vuelve a cargar ese archivo; el mismo `ref_externa` actualiza la fila.
**Para corregirlo:** cambia el valor y el texto en la misma fila y vuelve a cargar.
**Para quitarlo:** en Supabase → Table Editor → `hecho`, busca su `ref_externa` y cambia `estado` a `rechazado`; deja de mostrarse.

Para ver en Supabase qué falta revisar (SQL Editor):
```sql
select ref_externa, atributo_clave, texto_corto, url
from hecho
where verificado_por = 'Claude (por revisar)'
order by ref_externa;
```

---

## 4. Qué datos faltan (la guía dice «Sin dato verificado»)

- **Pensiones** de UCV, UPN, UPAO, UCT y de las universidades de Lima. La UCV publica 5 cuotas, pero el monto depende de una categoría por alumno; las demás no publicaron tarifas 2026 que pudiéramos encontrar. Se piden en la oficina de admisión y se cargan como `pension_ciclo` (un rango `{"min":…,"max":…}` por ciclo).
- **Pensión de Psicología en UTP:** no está claro en qué grupo de pensiones cae.
- **Admisión** de las universidades privadas fuera de UTP (`modalidades_admision`).
- **Becas y créditos:** la fase 5 solo remite a PRONABEC. La propuesta para cargarlos está en `docs/guia-ia.md`, sección 14.
- Los hechos **vencen** (`vence_el`). Un hecho vencido deja de mostrarse solo: renuévalo con el mismo `ref_externa` y una fuente nueva.

---

## 5. Configuración que el equipo debe conocer

**Migraciones** (Supabase → SQL Editor, en orden, una sola vez): `0001` a `0007` en `supabase/migrations/`. Si falta alguna, la guía muestra un error que dice cuál aplicar.

**Variables de entorno** (`.env.local` en local y en Railway):

| Variable | Valor recomendado | Para qué |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | (las del proyecto) | Base de datos |
| `GEMINI_API_KEY` | (de Google AI Studio) | IA del chat y de las sugerencias. Sin ella, la guía funciona con textos fijos. |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Medido: 1,5–6 s por turno. `gemini-3.5-flash` pasaba los 25 s o daba error por demanda. |
| `GEMINI_TIMEOUT_MS` | `15000` (por defecto) | Si la IA tarda más, la guía sigue con el texto fijo. |
| `EVALUADOR_CLAVE`, `SESSION_SECRET` | (las del proyecto) | Panel del evaluador |

Cada alumno tiene **40 llamadas a la IA**; después, la guía sigue con las sugerencias y los controles.

---

## 6. Comprobar que todo funciona

Con `npm run dev` corriendo en otra terminal:
```
node --env-file=.env.local scripts/sembrar-guia-prueba.mjs
node --env-file=.env.local scripts/probar-guia.mjs http://localhost:3000 --ver-chat
node --env-file=.env.local scripts/borrar-guia-prueba.mjs
```
El segundo comando recorre las 5 fases, el chat con IA y la encuesta SUS (31 pasos) y borra al participante de prueba al final. **No olviden el tercero:** los datos `PRUEBA-` tienen cifras ficticias y no deben quedar visibles para los alumnos.

Los tests sin base de datos: `npm test`.
