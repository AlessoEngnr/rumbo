# Estado de los datos de Rumbo — 29/10/2026

Todo se carga con `scripts/cargar-datos.mjs`. Las instrucciones están al final.

| Dato | Archivo | Estado |
|---|---|---|
| Instituciones (96 licenciadas) | `data/catalogo/revisado/institucion.csv` | Completo |
| Carreras (727) | `data/catalogo/revisado/carrera.csv` | Completo |
| Ofertas (3537) | `data/catalogo/revisado/oferta.csv` | La Libertad completa: 206/206 con enlace |
| Fichas de familias (8) | `data/catalogo/revisado/familia.csv` | Completo |
| Ítems Mini-IP (30) | `data/test/item_test.csv` | Completo; 28 con traducción provisional (ver abajo) |

## Correcciones hechas sobre lo que entregó el equipo

- **Webs de las instituciones:** se agregó `https://` a las 96. Sin ese prefijo, el script las descartaba.
- **Siglas repetidas:** la Universidad Nacional del Altiplano pasó a `UNA Puno`, porque `UNAP` ya identifica a la Amazonía Peruana.
- **Duración de Medicina:** pasó de 5 a 7 años. Es Medicina Humana (UCV, UNT, UNSA, UNFV, UPC).
- **`carrera.enlace_ponte`:** se vació. Todas las carreras tenían el mismo enlace genérico, así que la app usa el de la familia.
- **Enlaces que faltaban en La Libertad (13):**
  - UNT (7): página de cada carrera en el sitio de admisión de la UNT (`admisionunt.info/carreraDetalle/…`).
  - UPN (2): página de Comunicación y Publicidad y brochure oficial de Administración Bancaria y Financiera.
  - UPAO (4): Educación Primaria, Ingeniería de Software, Telecomunicaciones y Redes, e Industrias Alimentarias. **No tienen página de admisión** y no aparecen en la lista de carreras de sus facultades: probablemente están licenciadas pero sin admisión vigente. Se enlazó la página de su facultad y se mantienen en el catálogo porque así figuran en SUNEDU.

## Ítems del Mini-IP

- Los 30 ítems, su número y su dimensión salen del reporte técnico del Mini-IP (Rounds et al., 2016, apéndice A). Van intercalados R-I-A-S-E-C, 5 por dimensión.
- **Ítems 1 y 2:** texto oficial en español de Mi Próximo Paso, tomado de la documentación de O*NET Web Services.
- **Ítems 3 a 30:** traducción provisional del inglés, en el mismo estilo. O*NET publica el texto oficial en español, pero solo a través de su API, que requiere clave.
- **Para usar el texto oficial (opcional, unos 5 minutos):**
  1. Regístrate gratis en O*NET Web Services (services.onetcenter.org).
  2. Agrega `ONET_API_KEY=tu_clave` en `.env.local`.
  3. Vuelve a correr el script. Descarga los 30 ítems oficiales, reemplaza el CSV y los carga.

  Hazlo antes de la evaluación del 24/11, para que el instrumento coincida con lo que dice el documento.
- **Opciones de respuesta** (oficiales, valores 1–5): Me disgusta mucho · Me disgusta · No estoy seguro · Me gusta · Me gusta mucho.
- **Atribución obligatoria** (CC BY 4.0), para el documento y el pie del test: "O*NET Interest Profiler (Mini-IP), U.S. Department of Labor, Employment and Training Administration, CC BY 4.0".

## Supuestos para el documento (no hay que llenar nada)

- **Duración:** 725 carreras usan 5 años por defecto (Ley 30220); Medicina y Medicina Humana usan 7. La duración real puede variar según la universidad.
- **Fuente del catálogo:** datos abiertos de SUNEDU, corte al 28/08/2024.
- **Ofertas fuera de La Libertad:** no tienen enlace propio. La app muestra la web de la institución.

## Cómo cargar

En PowerShell, desde la carpeta del proyecto:

```powershell
node --env-file=.env.local scripts/cargar-datos.mjs --dry-run
node --env-file=.env.local scripts/cargar-datos.mjs
```

- El primer comando solo revisa. Si termina en "todo está correcto", corre el segundo, que carga todo.
- No abras los CSV con Excel: cambia el separador y daña las tildes.
