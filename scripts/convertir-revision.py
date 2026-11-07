# Convierte las planillas revisadas por el equipo (HU10) a los CSV que lee scripts/cargar-hechos.mjs.
#
# ⚠ YA NO HACE FALTA CORRERLO: data/tarjetas.csv es ahora la fuente de verdad.
#   Después de la conversión se aplicaron a mano las correcciones de las 93 tarjetas pendientes
#   (data/revision/correcciones-tarjetas.csv). Si vuelves a convertir desde los .xlsx, este script
#   sobrescribe data/tarjetas.csv y data/revision/pendientes.csv y SE PIERDEN ESAS CORRECCIONES.
#   Para cambiar una tarjeta, edita data/tarjetas.csv y vuelve a importar con cargar-hechos.mjs.
#
# Uso (en la raíz del proyecto, solo con Python 3, sin librerías extra):
#   python scripts/convertir-revision.py
#   node --env-file=.env.local scripts/cargar-hechos.mjs --dry-run
#
# Lee:      data/revision/Tarjetas.xlsx y data/revision/Hechos.xlsx (primera hoja; no se suben al repo)
#           data/borradores/hechos-borrador.csv (para confirmar los decimales que Excel volvió fecha)
# Escribe:  data/tarjetas.csv, data/hechos.csv (UTF-8) y data/revision/pendientes.csv
#           (tarjetas con a_verificar, agrupadas por carrera). Sobrescribe los tres.
#
# Qué arregla de Excel: números 1.0 → 1, fechas guardadas como número → AAAA-MM-DD, celdas vacías,
# y un decimal leído como fecha día.mes (5.5 → 5 de mayo), que se reconstruye y se compara con el borrador.
# Además: carrera «General (…)» → vacía (tarjeta de familia), verificado_por vacío → «Equipo G03»,
# y las CORRECCIONES de abajo (cambios de texto acordados después de la revisión).

import csv, datetime, json, re, sys, zipfile
import xml.etree.ElementTree as ET

VERIFICADO_POR = "Equipo G03"
NOTA_CIFRAS = "se quitaron cifras sin hecho que las respalde"
# ref_externa → (texto a buscar, reemplazo, nota para a_verificar). Si el texto ya no aparece, avisa.
CORRECCIONES = {
    "TB-AGI-3": ("las 24 horas", "día y noche", NOTA_CIFRAS),
    "TB-MIN-1": ("14 días seguidos metido en el campamento minero y 7 de descanso en casa",
                 "varios días seguidos en la mina y luego unos días de descanso en casa", NOTA_CIFRAS),
    "TB-MIN-5": ("sobre los 3,500 o 4,000 metros de altura en los Andes, donde el frío y la falta de oxígeno exigen esfuerzo físico",
                 "en zonas muy altas de la sierra, donde hace frío y cuesta respirar", NOTA_CIFRAS),
    "TB-QUI-3": ("al 100% sin descuidos", "sin descuidos", NOTA_CIFRAS),
}

# ---------- Lector mínimo de .xlsx (es un zip con XML) ----------
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}

def col_a_indice(c):
    n = 0
    for ch in c: n = n * 26 + ord(ch) - 64
    return n - 1

def leer_xlsx(path):
    """Devuelve las filas de la primera hoja: [(n_fila, {columna: (tipo, valor)})].
    tipo: 's' texto, 'n' número, 'd' número con formato de fecha, 'b' booleano."""
    z = zipfile.ZipFile(path)
    textos = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
            textos.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
    estilos = ET.fromstring(z.read("xl/styles.xml"))
    formatos = {int(n.get("numFmtId")): n.get("formatCode") for n in estilos.findall("m:numFmts/m:numFmt", NS)}
    xfs = [int(x.get("numFmtId", 0)) for x in estilos.findall("m:cellXfs/m:xf", NS)]
    def es_fecha(fid):
        if fid in range(14, 23) or fid in (45, 46, 47): return True
        f = re.sub(r'"[^"]*"|\[[^\]]*\]', "", formatos.get(fid, ""))
        return bool(re.search(r"[dmy]", f, re.I)) and "0" not in f
    libro = ET.fromstring(z.read("xl/workbook.xml"))
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    hoja = libro.find("m:sheets/m:sheet", NS)
    destino = rels[hoja.get("{%s}id" % NS["r"])].lstrip("/")
    if not destino.startswith("xl/"): destino = "xl/" + destino
    filas = []
    for fila in ET.fromstring(z.read(destino)).findall("m:sheetData/m:row", NS):
        celdas = {}
        for c in fila.findall("m:c", NS):
            col = col_a_indice(re.match(r"([A-Z]+)", c.get("r")).group(1))
            t, v = c.get("t"), c.find("m:v", NS)
            s = int(c.get("s", 0)); fid = xfs[s] if s < len(xfs) else 0
            if t == "s": celdas[col] = ("s", textos[int(v.text)])
            elif t == "inlineStr": celdas[col] = ("s", "".join(x.text or "" for x in c.iter("{%s}t" % NS["m"])))
            elif t == "str": celdas[col] = ("s", v.text if v is not None else "")
            elif t == "b": celdas[col] = ("b", v.text == "1")
            elif v is not None: celdas[col] = ("d" if es_fecha(fid) else "n", v.text)
        filas.append((int(fila.get("r")), celdas))
    return filas

# ---------- Conversión ----------
def leer(path):
    filas = leer_xlsx(path)
    cab = [filas[0][1][i][1].strip() for i in sorted(filas[0][1])]
    datos = [(n, {h: c.get(i, ("e", "")) for i, h in enumerate(cab)})
             for n, c in filas[1:] if any(str(v[1]).strip() for v in c.values())]
    return cab, datos

def fecha(serial): return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(serial)))).isoformat()
def numero(txt):
    x = float(txt)
    return str(int(x)) if x.is_integer() else repr(x)
def plano(t, v):
    if t == "e": return ""
    if t == "n": return numero(v)
    if t == "d": return fecha(v)
    if t == "b": return "true" if v else "false"
    return v.strip()

def escribir(path, cab, filas):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(cab)
        w.writerows([[r[h] for h in cab] for r in filas])

def main():
    avisos = []

    # ---- Tarjetas ----
    cab, filas = leer("data/revision/Tarjetas.xlsx")
    tarjetas = []
    for n, c in filas:
        if c["orden"][0] == "n" and not float(c["orden"][1]).is_integer():
            avisos.append(f"Tarjetas fila {n}: orden {c['orden'][1]} no es entero")
        tarjetas.append({h: plano(*c[h]) for h in cab})
    for r in tarjetas:
        if r["ref_externa"] not in CORRECCIONES: continue
        buscar, poner, nota = CORRECCIONES[r["ref_externa"]]
        if buscar not in r["texto"]:
            avisos.append(f"{r['ref_externa']}: no se encontró «{buscar}» en el texto; corrección no aplicada")
            continue
        r["texto"] = r["texto"].replace(buscar, poner)
        r["a_verificar"] = f"{r['a_verificar']}; {nota}" if r["a_verificar"] else nota
    # pendientes.csv conserva la etiqueta «General (…)» del equipo para ubicar las tarjetas de familia.
    pendientes = [dict(r) for r in tarjetas if r["a_verificar"]]
    orden_carrera = list(dict.fromkeys(r["carrera"] for r in tarjetas))
    pendientes.sort(key=lambda r: orden_carrera.index(r["carrera"]))
    # Tarjetas de familia: el importador espera carrera vacía.
    for r in tarjetas:
        if re.fullmatch(r"General \(.*\)", r["carrera"]): r["carrera"] = ""
    escribir("data/tarjetas.csv", cab, tarjetas)
    escribir("data/revision/pendientes.csv", ["ref", "carrera", "a_verificar"],
             [{"ref": r["ref_externa"], "carrera": r["carrera"], "a_verificar": r["a_verificar"]} for r in pendientes])

    # ---- Hechos ----
    cab, filas = leer("data/revision/Hechos.xlsx")
    with open("data/borradores/hechos-borrador.csv", encoding="utf-8") as f:
        borrador = {x["ref_externa"]: x for x in csv.DictReader(f)}
    hechos = []
    for n, c in filas:
        r = {h: plano(*c[h]) for h in cab}
        t, v = c["valor"]
        if t == "d":
            # Excel leyó un decimal como fecha día.mes (5.5 → 5 de mayo): se reconstruye y se confirma con el borrador.
            d = datetime.date.fromisoformat(fecha(v))
            r["valor"] = f"{d.day}.{d.month}"
            b = borrador.get(r["ref_externa"], {}).get("valor")
            if b is None or float(b) != float(r["valor"]):
                sys.exit(f"✗ {r['ref_externa']}: valor es la fecha {fecha(v)} en Excel y no coincide con el borrador ({b}); corrígelo a mano.")
            avisos.append(f"{r['ref_externa']}: valor era la fecha {fecha(v)} en Excel; se restauró a {r['valor']}")
        elif t == "s":
            try: json.loads(r["valor"])
            except ValueError: avisos.append(f"{r['ref_externa']}: valor no es JSON válido")
        for col in ("fecha_fuente", "vence_el"):
            if r[col] and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", r[col]):
                avisos.append(f"{r['ref_externa']}: {col}={r[col]!r} no es AAAA-MM-DD")
        if not r["verificado_por"]: r["verificado_por"] = VERIFICADO_POR
        hechos.append(r)
    escribir("data/hechos.csv", cab, hechos)

    print(f"data/tarjetas.csv: {len(tarjetas)} filas · data/revision/pendientes.csv: {len(pendientes)} filas · data/hechos.csv: {len(hechos)} filas")
    for a in avisos: print("·", a)

if __name__ == "__main__":
    main()
