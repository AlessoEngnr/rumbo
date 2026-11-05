# Plantillas de hechos y tarjetas

Aquí están las dos plantillas para cargar los datos que usa la guía de Rumbo:

- **`hechos.csv`**: datos verificados de las carreras, ofertas y familias (sueldos, duración, SERUMS…). La guía **solo** muestra cifras que estén aquí, siempre con su fuente.
- **`tarjetas.csv`**: las tarjetas «Lo duro» y «Lo que engancha» que el alumno ve en la fase 2.

Las plantillas solo traen la cabecera. **No cambies ni el nombre ni el orden de las columnas.**

## Cómo trabajar

1. Copia las plantillas a `data/hechos.csv` y `data/tarjetas.csv` (o ábrelas en Excel o Google Sheets y guarda como **CSV UTF-8**).
2. Llena una fila por hecho y una por tarjeta.
3. Revisa sin guardar nada:
   ```
   node --env-file=.env.local scripts/cargar-hechos.mjs --dry-run
   ```
4. Si la tabla final no muestra rechazados, carga de verdad:
   ```
   node --env-file=.env.local scripts/cargar-hechos.mjs
   ```

Para usar otros archivos: `--hechos ruta.csv` y `--tarjetas ruta.csv`.

El script carga primero los hechos y luego las tarjetas. Al final muestra una tabla con cada fila: **insertado**, **actualizado** o **rechazado**, con la columna y el motivo. Una fila rechazada no se guarda, pero las demás sí. Corrige la fila y vuelve a correr el script: es seguro repetirlo, porque las filas se identifican por su `ref_externa` y no se duplican.

Todo lo que carga este script queda **aprobado** y visible en la guía. Lo que tú firmas en `verificado_por` es que revisaste el dato en su fuente.

> **No uses el prefijo `PRUEBA-` en `ref_externa`.** Está reservado para los datos de prueba, y `scripts/borrar-guia-prueba.mjs` borra todo lo que lo lleve.

---

## `hechos.csv`

Ejemplo:

```
ref_externa,atributo_clave,entidad_tipo,entidad_ref,valor,texto_corto,cita,fuente_clave,url,fecha_fuente,vence_el,verificado_por
H001,ingreso_egresados,carrera,Medicina Humana,"{""min"":930,""max"":6100}",S/ 930 – 6 100 al mes,"De S/930 a S/6 100",ponte_en_carrera,https://ponteencarrera.minedu.gob.pe/...,2020-12-31,2027-11-01,Damer
```

| Columna | Qué va | Obligatoria |
|---|---|---|
| `ref_externa` | Un código único que tú eliges: `H001`, `H002`… Sin espacios (letras, números, `-`, `_`, `.`). **Para corregir un hecho, usa el mismo código**: la fila se actualiza en vez de crearse otra. | Sí |
| `atributo_clave` | Qué dato es. Ver la tabla de atributos más abajo. | Sí |
| `entidad_tipo` | A qué se refiere: `familia`, `carrera`, `oferta`, `institucion` o `programa`. Tiene que ser el que corresponde al atributo (por ejemplo, `duracion_anios` siempre es de una `oferta`). | Sí |
| `entidad_ref` | Cuál familia, carrera u oferta. Ver «Cómo escribir `entidad_ref`». | Sí |
| `valor` | El dato en formato JSON. Ver «Cómo escribir `valor`». | Sí |
| `texto_corto` | Cómo lo verá el alumno, en pocas palabras: `S/ 930 – 6 100 al mes`, `7 años`, `SERUMS: 12 meses al titularte`. Máx. 200 caracteres. La IA solo puede decir los números que estén aquí. | Sí |
| `cita` | La frase **tal cual** aparece en la fuente, para poder revisarla después. | No, pero recomendada |
| `fuente_clave` | De dónde sale: `ponte_en_carrera`, `minsa`, `web_universidad`, `sunedu`, `pronabec`, `el_peruano` o `equipo_rumbo`. Cada atributo acepta solo ciertas fuentes (ver tabla). | Sí |
| `url` | Enlace exacto a la página de donde sacaste el dato (con `https://`). | No, pero recomendada |
| `fecha_fuente` | Fecha del dato en la fuente (no la de hoy), con formato `AAAA-MM-DD`: `2020-12-31`. No puede ser futura. | No |
| `vence_el` | Hasta cuándo se puede mostrar, `AAAA-MM-DD`. Si la dejas vacía, se calcula sola: hoy más la vigencia del atributo (ver tabla). No puede ser una fecha pasada. | No |
| `verificado_por` | Tu nombre. | No, pero recomendada |

### Atributos

| `atributo_clave` | `entidad_tipo` | Tipo de `valor` | Fuentes aceptadas | Vence a los |
|---|---|---|---|---|
| `perfil_estudios` | familia | opción: `cortos`, `largos_ok`, `mixto` | equipo_rumbo | — |
| `perfil_ingresos` | familia | opción: `estables`, `altos_con_riesgo`, `mixto` | equipo_rumbo | — |
| `perfil_lugar` | familia | opción: `cerca_familia`, `dispuesto_mudarse`, `mixto` | equipo_rumbo | — |
| `perfil_horario` | familia | opción: `predecible`, `variable_ok`, `mixto` | equipo_rumbo | — |
| `perfil_personas` | familia | opción: `personas_ok`, `datos_cosas`, `mixto` | equipo_rumbo | — |
| `perfil_autonomia` | familia | opción: `instrucciones_claras`, `decidir_solo`, `mixto` | equipo_rumbo | — |
| `ingreso_egresados` | carrera | rango (S/ al mes) | ponte_en_carrera | 365 días |
| `servicio_post_egreso` | carrera | texto | minsa | 730 días |
| `duracion_anios` | oferta | número (años) | web_universidad | 730 días |
| `pension_ciclo` | oferta | rango (S/ por ciclo) | web_universidad | 365 días |
| `modalidades_admision` | oferta | texto | web_universidad | 365 días |

Los `perfil_*` dicen cómo suele ser el estilo de vida de cada familia. Usa `mixto` cuando depende mucho de la carrera o del trabajo.

### Cómo escribir `entidad_ref`

Mayúsculas y tildes no importan (`medicina humana` = `Medicina Humana`), pero el nombre tiene que ser el completo, igual al del catálogo. El script avisa si no encuentra nada o si encuentra más de uno.

- **familia**: su código (`ing`, `sal`, `neg`, `der`, `edu`, `art`, `soc`, `nat`) o su nombre (`Ciencias de la salud`).
- **carrera**: su nombre en el catálogo: `Medicina Humana`, `Derecho`, `Enfermería`. Ojo: `Medicina` y `Medicina Humana` son carreras distintas en el catálogo.
- **oferta** (una carrera en una universidad y sede): `carrera | universidad | departamento | local`, separados con `|`. La universidad puede ir por siglas, nombre o código de SUNEDU. El departamento y el local solo hacen falta si sin ellos hay más de una coincidencia. Ejemplos:
  - `Medicina Humana | UPAO | La Libertad` (UPAO también dicta Medicina en Piura: sin el departamento, el script te avisa que hay 2).
  - Si la universidad tiene varios locales en el mismo departamento, el script te lista los que coinciden con su código de local y su id. Usa uno de los dos: `Enfermería | UNT | La Libertad | SL01`, o directamente el id.
- **institucion**: siglas, nombre o código de SUNEDU.
- **programa**: su clave (`beca_18`).

También puedes poner el id (uuid) de la carrera o la oferta.

### Cómo escribir `valor`

Va en JSON. En Excel o Google Sheets escribe lo de la columna «En la celda»; al guardar como CSV, el programa añade las comillas dobles extra por su cuenta.

| Tipo | En la celda | Ejemplo |
|---|---|---|
| número | el número, con punto decimal | `7` · `5.5` |
| rango | `{"min": …, "max": …}` | `{"min":930,"max":6100}` |
| texto | el texto **entre comillas** | `"SERUMS · 12 meses"` |
| opción | la opción **entre comillas** | `"largos_ok"` |
| sí/no | `true` o `false` | `true` |

En el rango van solo números, sin `S/` ni separadores de miles, y `min` no puede ser mayor que `max`.

### Otras reglas

- Solo puede haber **un hecho aprobado por atributo y entidad** (por ejemplo, un solo `ingreso_egresados` de Medicina Humana). Si cargas otro con un `ref_externa` distinto, se rechaza: para reemplazar un dato, usa el `ref_externa` del que ya existe.
- No puede haber dos filas con el mismo `ref_externa` en el archivo.

---

## `tarjetas.csv`

Ejemplo:

```
ref_externa,familia,carrera,tipo,titulo,texto,eje,hechos_refs,orden
T001,sal,Medicina Humana,duro,Un año lejos de casa,"Al titularte haces el SERUMS: 12 meses de servicio, normalmente en una zona rural o alejada. Es obligatorio para trabajar en el sector público y para postular a una especialidad.",lugar,H010,1
```

| Columna | Qué va | Obligatoria |
|---|---|---|
| `ref_externa` | Código único que tú eliges: `T001`, `T002`… Igual que en los hechos, el mismo código actualiza la tarjeta. | Sí |
| `familia` | Código o nombre de la familia (`sal`). | Sí |
| `carrera` | Nombre de la carrera en el catálogo. **Vacío = tarjeta de la familia**, que se usa cuando la carrera no tiene tarjetas propias. La carrera tiene que ser de esa familia. | No |
| `tipo` | `duro` («Lo duro») o `engancha` («Lo que engancha»). | Sí |
| `titulo` | Corto, como un titular: `Un año lejos de casa`. Máx. 80 caracteres. | Sí |
| `texto` | La tarjeta. Máx. 3 frases (ver reglas abajo). Si tiene comas, Excel la guarda entre comillas solo. | Sí |
| `eje` | El tema de estilo de vida con el que se relaciona: `estudios`, `ingresos`, `lugar`, `horario`, `personas` o `autonomia`. Ayuda a la IA a elegir la pregunta siguiente. | No |
| `hechos_refs` | Los `ref_externa` de los hechos que respaldan la tarjeta, separados con `\|`: `H010` o `H010\|H011`. Deben estar ya cargados o venir en el `hechos.csv` de la misma corrida. **Obligatoria si la tarjeta tiene una cifra.** | Si hay cifra |
| `orden` | Número entero para ordenar las tarjetas (1, 2…). Vacío = 0. | No |

Cada carrera (o familia) debería tener al menos una tarjeta `duro` y una `engancha`.

### Tarjetas de grupo

Algunas carreras del catálogo son casi la misma con otro nombre (Estomatología y Odontología, Agronomía e Ingeniería Agronómica). Están agrupadas en `data/catalogo/grupos-carrera.csv` (`grupo,carrera_id,nombre`).

Si en la columna `carrera` escribes el **nombre de un grupo**, el script copia la tarjeta a cada carrera del grupo:

- con la **familia de cada carrera** (la columna `familia` de la fila se revisa, pero no se usa en las copias);
- con `ref_externa` = `{tu ref}-{carrera_id}`. Por eso, en una tarjeta de grupo la `ref_externa` puede tener **hasta 23 caracteres**.

Si una copia tiene un error, no se guarda ninguna y el error sale una sola vez, en la fila de la tarjeta. Para usar otro archivo de grupos: `--grupos ruta.csv`.

### Reglas para escribir tarjetas

1. **Máximo 3 frases.** El script cuenta las frases y rechaza las más largas.
2. **Un solo dato por tarjeta**, y ese dato tiene que estar en un hecho de `hechos_refs`. Si el texto tiene un número (12 meses, 7 años, S/ 930), el script exige `hechos_refs`.
3. **Sin exagerar ni asustar.** Cuenta cómo es, no lo peor que podría pasar.
4. **En segunda persona** («haces», «te toca», «puedes»), tuteando.
5. **«Lo duro» describe un costo real, no un defecto de la carrera.** Bien: «Buena parte del trabajo es leer expedientes y redactar escritos». Mal: «Derecho es aburrido».
6. **«Lo que engancha»** cuenta algo concreto que se vive en la carrera, no un elogio general («es una carrera muy bonita»).
7. No hables del alumno («encaja con tu test»): la tarjeta es la misma para todos.

Ejemplos buenos:

| tipo | titulo | texto |
|---|---|---|
| duro | Más papel que juicios | Buena parte del trabajo es leer expedientes y redactar escritos con plazos estrictos. Los juicios como los de las series son una parte pequeña. |
| engancha | Defender a alguien | Cuando un caso sale bien, cambiaste la situación de una persona o de una familia. |

---

## Lo mínimo para el piloto

- Los 6 `perfil_*` de las 8 familias (48 hechos).
- Tarjetas `duro` y `engancha` de las 10 a 12 carreras más elegidas, y 2 por familia como respaldo.
- `ingreso_egresados` y `servicio_post_egreso` de esas carreras.
- `duracion_anios` de sus ofertas.
