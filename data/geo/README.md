# Geografía y trayectos (HU10)

Sección 13 de `docs/guia-ia.md`.

## `ubigeo.csv`

25 departamentos (código de 2 dígitos) y 196 provincias (4 dígitos) con su capital, las coordenadas de esa capital y su altitud en metros.

```
codigo,nombre,capital,lat,lon,altitud
13,La Libertad,Trujillo,-8.1,-79.030556,74
1306,Otuzco,Otuzco,-7.902222,-78.565556,2701
```

La altitud no se carga en la base: solo la usa `calcular-trayectos.mjs` para el ajuste de horas.

### Fuente

**«UBIGEO Perú aumentado»**, de Jesús M. Castagnetto. Licencia MIT.
- Repositorio: https://github.com/jmcastagnetto/ubigeo-peru-aumentado
- Versión usada: commit `a783fa66effb16fa8f3321b49a3d5e71cab15a5c` (24/01/2022), archivos `ubigeo_departamento.csv` y `ubigeo_provincia.csv`.
- Códigos: ubigeo del INEI (columna `inei`; los 2 o 4 primeros dígitos).
- Coordenadas, altitud y capital: las de la capital legal de la provincia (son las mismas que las de su distrito 01). El autor las recopila de fuentes oficiales (MINSA REUNIS, CEPLAN, INEI) pero no dice de cuál sale cada coordenada. Por eso hay que revisarlas.
- La capital del departamento es la capital de su provincia 01. El script lo comprueba.

### Cambios respecto a la fuente

Los códigos y las coordenadas se copiaron tal cual (redondeadas a 6 decimales, unos 10 cm). La altitud, redondeada al metro. Solo se cambió la ortografía:
- Los nombres venían en mayúsculas y sin tildes (`ANCASH`, `HUANUCO`). Se escribieron con mayúsculas y tildes normales (`Áncash`, `Huánuco`).
- 32 capitales traían letras dañadas (`Hu�nuco`, `Ca�ete`). Se corrigieron (`Huánuco`, `San Vicente de Cañete`).
- `San José De Sisa` → `San José de Sisa`.
- La provincia 1103 venía como `NAZCA`. Se escribió `Nasca`, que es como la escribe hoy el INEI.

### Revisión pendiente

- [ ] Alesso revisa las coordenadas. Una forma rápida de hacerlo: al calcular los trayectos, `calcular-trayectos.mjs` avisa si alguna capital queda a más de 2 km de la carretera más cercana. Esa es la señal de una coordenada mala. En la corrida del 04/11/2026 solo pasó con 4 capitales que de verdad no tienen carretera (ver «Cómo se decide cada par»).

## Carga

```powershell
node --env-file=.env.local scripts/cargar-geo.mjs --dry-run   # solo revisa el CSV (25 y 196)
node --env-file=.env.local scripts/cargar-geo.mjs             # carga (upsert, se puede repetir)
```

Después de la primera carga, en el SQL Editor de Supabase:
```sql
alter table departamento_catalogo validate constraint departamento_catalogo_ubigeo_fk;
```

## Trayectos con OSRM en local

Se usa OSRM (Open Source Routing Machine) en Docker, sobre el extracto de OpenStreetMap del Perú de Geofabrik, con el perfil `car`. No hace falta ninguna API externa ni clave. El contenedor **se levanta solo para el cálculo y luego se apaga**.

Todo queda en `data/geo/osrm/`. Esa carpeta está en `.gitignore`: ni el extracto ni los archivos procesados se suben al repositorio.

Necesitas Docker Desktop abierto (con el motor WSL 2) y unos 4 GB de RAM libres para Docker. En Docker Desktop: Settings > Resources. Los comandos se ejecutan en PowerShell, desde la raíz del proyecto.

### 1. Descargar el extracto (una vez, unos 260 MB)

```powershell
New-Item -ItemType Directory -Force data\geo\osrm
Invoke-WebRequest https://download.geofabrik.de/south-america/peru-latest.osm.pbf -OutFile data\geo\osrm\peru-latest.osm.pbf
```

La fecha del extracto queda en https://download.geofabrik.de/south-america/peru.html. Anótala abajo, en «Corridas».

### 2. Procesar (una vez, de 10 a 20 minutos)

```powershell
$IMG = "ghcr.io/project-osrm/osrm-backend:v26.10.0-debian"
$DIR = "${PWD}\data\geo\osrm"
docker pull $IMG
docker run --rm -t -v "${DIR}:/data" $IMG osrm-extract -p /opt/car.lua /data/peru-latest.osm.pbf
docker run --rm -t -v "${DIR}:/data" $IMG osrm-partition /data/peru-latest.osrm
docker run --rm -t -v "${DIR}:/data" $IMG osrm-customize /data/peru-latest.osrm
```

Cada comando debe terminar sin `[error]`. `--rm` borra cada contenedor al terminar, así que no queda nada corriendo.

### 3. Levantar el servidor

```powershell
docker run -d --rm --name rumbo-osrm -p 127.0.0.1:5000:5000 -v "${DIR}:/data" $IMG osrm-routed --algorithm mld /data/peru-latest.osrm
```

El puerto solo se abre en `127.0.0.1`, así que nadie fuera de tu computadora puede usarlo. Para comprobar que responde (Trujillo → Lima):

```powershell
curl.exe "http://localhost:5000/route/v1/driving/-79.030556,-8.1;-77.030833,-12.045278?overview=false"
```

Si dice `"code":"Ok"`, está listo. Si no conecta, espera unos segundos y revisa `docker logs rumbo-osrm`.

### 4. Calcular

```powershell
node --env-file=.env.local scripts/calcular-trayectos.mjs --origen=13   # primero La Libertad (12 × 25 pares)
node --env-file=.env.local scripts/calcular-trayectos.mjs               # luego todo (196 × 25 = 4900 pares)
```

El script trabaja en dos pasos:
1. **OSRM → `data/geo/trayectos-osrm-crudo.csv`.** Guarda metros y segundos tal como salen de OSRM, sin ajustar. Escribe lote por lote y salta los pares que ya están en el CSV: si se corta, vuelve a correr el mismo comando. Para recalcular un par con OSRM, borra su línea del CSV.
2. **CSV crudo × ajuste → tabla `trayecto`.** Guarda las horas ajustadas con `metodo = 'osrm_local_ajustado'`. Es un upsert, así que se puede repetir.

El CSV crudo **sí se sube al repositorio**. Si algún día cambian los factores o el umbral, basta con editar las constantes del script y correr, sin Docker:

```powershell
node --env-file=.env.local scripts/calcular-trayectos.mjs --sin-osrm
```

Columnas del CSV crudo: `metros` y `segundos` (vacíos si no hay ruta), `sin_ruta` (OSRM no encontró camino), `ferry_largo_s` (segundos en barco de la ruta descartada, ver abajo), `enganche_origen_m` y `enganche_destino_m` (distancia de cada capital a la carretera donde OSRM la ubicó) y `calculado_el`.

### 5. Apagar (siempre)

```powershell
docker stop rumbo-osrm
docker ps          # no debe aparecer rumbo-osrm
```

Como se levantó con `--rm`, al detenerlo se borra el contenedor. La imagen y `data/geo/osrm/` quedan en disco para otra corrida. Para liberar espacio:

```powershell
docker image rm ghcr.io/project-osrm/osrm-backend:v26.10.0-debian
Remove-Item -Recurse -Force data\geo\osrm
```

### Cómo se decide cada par

- Los km son los de la ruta más rápida en auto según OSRM. Las horas son las de OSRM con el ajuste de abajo. Las dos cosas son **estimados**.
- Sin camino por tierra (por ejemplo, Iquitos): `sin_ruta = true`, con `km` y `horas` vacíos.
- Capitales sin carretera: OSRM ubica cada punto en la carretera más cercana, aunque esté lejísimos. Si una de las dos capitales queda a **más de 10 km** de una carretera, el par queda `sin_ruta`. En la corrida del 04/11/2026 eso pasó con Requena (67 km), Contamana (88 km), San Antonio del Estrecho (132 km) y Esperanza, de Purús (157 km).
- Transbordadores: OSM marca como ferry tanto los cruces cortos de río como los viajes por río de varios días. Un ferry de hasta 1 h cuenta como parte del trayecto. Si el trayecto tiene un ferry más largo, se usa la mejor ruta sin ferry; si no hay ninguna, el par queda `sin_ruta`. El script lista estos casos al final.
- Licencia: los datos son de © colaboradores de OpenStreetMap (ODbL). La interfaz muestra «Estimado con datos de © colaboradores de OpenStreetMap».

### Ajuste de horas

OSRM supone que se va al límite de velocidad. En la costa eso se acerca a la realidad, pero en la sierra se queda muy corto: Trujillo → Huaraz da 4,8 h y en bus son unas 8 h. Por eso las horas de OSRM se multiplican por un factor:

| La capital más alta del par está… | Factor |
|---|---|
| a 1000 m o más | **1,5** |
| por debajo de 1000 m | **1,05** |

«Capital más alta del par» quiere decir la más alta entre la capital de la provincia de origen y la del departamento de destino, según la columna `altitud` de `ubigeo.csv`. Las constantes están al inicio de `scripts/calcular-trayectos.mjs` (`ALTITUD_SIERRA_M`, `FACTOR_SIERRA`, `FACTOR_COSTA`).

**Calibración** (noviembre de 2026). Se usaron 7 tiempos en bus que confirmó Alesso. Se prefirieron factores redondos aunque no calcen exacto.

| Trayecto | OSRM | Ajustado | En bus |
|---|---|---|---|
| Trujillo → Lima | 8,8 h | 9,2 h | ~9 h |
| Trujillo → Chiclayo | 3,3 h | 3,5 h | ~3,5 h |
| Trujillo → Piura | 6,3 h | 6,6 h | ~6,5 h |
| Trujillo → Cajamarca | 4,1 h | 6,2 h | ~6,5 h |
| Trujillo → Huaraz | 4,8 h | 7,2 h | ~8 h |
| Otuzco → Trujillo | 1,5 h | 2,2 h | ~2 h |
| Tayabamba → Trujillo | 7,8 h | 11,7 h | ~12 h |

Primero se probó un factor según la velocidad promedio de la ruta (km/h de OSRM), pero no sirvió. OSRM asigna a las carreteras de sierra la misma velocidad que a la Panamericana: Trujillo → Huaraz da 70 km/h y Trujillo → Lima, 64 km/h. Así, la velocidad no separa las rutas que hay que corregir.

**Limitaciones conocidas de la regla**
1. **Rutas de la costa a la selva.** Cruzan los Andes, pero ninguna de sus dos capitales llega a 1000 m (por ejemplo, Trujillo → Pucallpa o Trujillo → Moyobamba). Reciben el factor 1,05, así que probablemente quedan cortas.
2. **Rutas largas por la costa que terminan en la sierra.** El factor 1,5 se aplica a todo el recorrido, aunque solo el final sea de sierra. Por ejemplo, Trujillo → Arequipa queda en unas 34,5 h, cuando en bus serían unas 25 h (cálculo nuestro, sin confirmar), y Trujillo → Moquegua sale más lejos que Trujillo → Tacna.

Para corregirlas habría que aplicar el factor por tramo, según la altitud de cada punto de la ruta. Eso necesita un modelo de elevación (por ejemplo, Copernicus DEM a 90 m) y por ahora se descartó.

La pantalla muestra «más de 14 h por carretera» en vez de la cifra cuando el trayecto pasa de 14 h. Así se esconde buena parte del error de la limitación 2.

### Corridas

| Fecha | Extracto de Geofabrik | Imagen OSRM | Pares | Sin ruta |
|---|---|---|---|---|
| 04/11/2026 | `peru-latest.osm.pbf` del 04/11/2026 (257 251 365 bytes) | `v26.10.0-debian` | 4900 | 386 (194 hacia Iquitos y todos los de 8 capitales: Iquitos, Nauta, Caballococha, Requena, Contamana, San Lorenzo, San Antonio del Estrecho y Esperanza) |
