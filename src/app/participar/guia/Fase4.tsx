"use client";

// Fase 4 · Pon en la balanza (docs/guia-ia.md §4c): las finalistas lado a lado con sus datos
// verificados y lo que el alumno dijo de cada una, lo que más le importa (hasta 3 criterios),
// la primera opción, el plan B y por qué. Rumbo marca en qué destaca cada una según sus
// prioridades, pero no elige por él. Al final, el cierre provisional.
import { memo, useState, type ReactNode } from "react";
import type { DatoClave, FilaBalanzaVista, LienzoFase4 } from "@/lib/guia-estado";
import { MAX_PRIORIDADES, MAX_RESUMEN_NOTA, type Criterio } from "@/lib/guia-tipos";
import { useEstado, useGuia, useOcupado, useOptimista } from "./contexto";
import Nota from "./Nota";
import Pendientes from "./Pendientes";
import { Viaje } from "./Viaje";

const ORIGEN: Record<FilaBalanzaVista["origen"], string> = { mente: "Tu carrera", test: "De tu test", sugerida: "Sugerida por Rumbo" };

function Fase4() {
  const { ejecutar, terminar } = useGuia();
  const l = useEstado((e) => e.lienzo.fase4);
  const cierre = useEstado((e) => e.cierre);
  const ocupadoAtras = useOcupado("ir_fase:3");
  const ocupadoTerminar = useOcupado("terminar");
  if (!l) return null;

  return (
    <section className="gu-fase" aria-labelledby="h-fase4">
      <div className="gu-fase-cab">
        <h2 id="h-fase4">4 · Pon en la balanza</h2>
        <p>Tus carreras lado a lado. Marca lo que más te importa y elige tu primera opción y tu plan B: la decisión es tuya.</p>
      </div>

      <Pendientes lista={l.pendientes} etiqueta="Pendientes de la balanza" />
      <Prioridades l={l} />
      {l.filas.length ? <Tabla l={l} /> : <div className="gu-vacio">No tienes carreras en la balanza. Vuelve a la fase 3 y elige al menos una.</div>}
      {l.eleccion && <PorqueEleccion l={l} />}

      {cierre && (
        <div className="gu-cierre" aria-labelledby="h-cierre">
          <h3 id="h-cierre">Tu resumen</h3>
          <p>{cierre.texto}</p>
          <p className="gu-nota-p">Tu plan (universidades, admisión y financiamiento) llegará en la siguiente fase. Al terminar la guía pasas a la encuesta; tus respuestas quedan guardadas.</p>
        </div>
      )}

      <div className="gu-acciones-fase">
        <button type="button" className="gu-btn" aria-busy={ocupadoAtras || undefined} onClick={() => void ejecutar({ tipo: "ir_fase", fase: 3 }, "ir_fase:3")}>
          Atrás
        </button>
        <button type="button" className="gu-btn prim" aria-busy={ocupadoTerminar || undefined} onClick={terminar}>
          Terminar la guía
        </button>
      </div>
    </section>
  );
}

export default memo(Fase4);

// ---------------------------------------------------------------------
// Lo que más te importa: hasta 3 criterios, en el orden en que los marca
// ---------------------------------------------------------------------
const Prioridades = memo(function Prioridades({ l }: { l: LienzoFase4 }) {
  const { ejecutar, avisarEnChat } = useGuia();
  const clave = "prioridades";
  const ocupado = useOcupado(clave);
  const lista = useOptimista<Criterio[]>(clave) ?? l.prioridades;
  const tocar = (c: Criterio) => {
    const nueva = lista.includes(c) ? lista.filter((x) => x !== c) : [...lista, c];
    if (nueva.length > MAX_PRIORIDADES) {
      avisarEnChat(`Elige hasta ${MAX_PRIORIDADES} cosas. Quita una para marcar otra.`);
      return;
    }
    void ejecutar({ tipo: "prioridades", lista: nueva }, clave, nueva);
  };
  return (
    <div className="gu-card" aria-labelledby="h-prioridades">
      <h3 id="h-prioridades">Lo que más te importa</h3>
      <p className="gu-sub">Marca hasta {MAX_PRIORIDADES}, en orden: la primera es la que más pesa. En la tabla verás en cuál destaca cada carrera.</p>
      <div className="gu-criterios" role="group" aria-label="Lo que más te importa" aria-busy={ocupado || undefined}>
        {l.criterios.map((c) => {
          const i = lista.indexOf(c.id);
          return (
            <button key={c.id} type="button" className={`gu-criterio${i >= 0 ? " sel" : ""}`} aria-pressed={i >= 0} title={`Miro ${c.mide}`} onClick={() => tocar(c.id)}>
              {i >= 0 && <span className="gu-orden">{i + 1}</span>}
              {c.nombre}
            </button>
          );
        })}
      </div>
    </div>
  );
});

// ---------------------------------------------------------------------
// La comparativa: una columna por finalista
// ---------------------------------------------------------------------
type Fila = { k: string; criterio: Criterio | null; celda: (f: FilaBalanzaVista) => ReactNode };

function Dato({ d }: { d: DatoClave | null }) {
  if (!d) return <span className="gu-vacio-txt">Sin dato verificado</span>;
  return (
    <>
      <span>{d.texto}</span>
      {d.url ? (
        <a className="gu-fuente" href={d.url} target="_blank" rel="noopener noreferrer" aria-label={`Fuente: ${d.fuente} (abre en otra pestaña)`}>
          {d.fuente}
        </a>
      ) : (
        <span className="gu-fuente">
          <span className="sr">Fuente: </span>
          {d.fuente}
        </span>
      )}
    </>
  );
}

const FILAS: Fila[] = [
  { k: "Su familia en tu ranking", criterio: "afinidad", celda: (f) => (f.familia_puesto ? `${f.familia_puesto}.º · ${f.carrera.familia ?? ""}` : <span className="gu-vacio-txt">Sin familia</span>) },
  {
    k: "Tus reacciones",
    criterio: "gusto",
    celda: (f) =>
      f.reacciones.entusiasma + f.reacciones.aceptaria + f.reacciones.desanimaria ? (
        <span>
          {f.reacciones.entusiasma} te entusiasman · {f.reacciones.aceptaria} aceptarías · {f.reacciones.desanimaria} te desanimarían
        </span>
      ) : (
        <span className="gu-vacio-txt">No reaccionaste a sus tarjetas</span>
      ),
  },
  { k: "Duración", criterio: "duracion", celda: (f) => <Dato d={f.datos.duracion} /> },
  { k: "Ingreso de egresados", criterio: "ingresos", celda: (f) => <Dato d={f.datos.ingreso} /> },
  { k: "Pensión por ciclo", criterio: "costo", celda: (f) => <Dato d={f.datos.pension} /> },
  {
    k: "Lo más cerca",
    criterio: "cercania",
    celda: (f) =>
      f.cercania ? (
        <>
          <b>{f.cercania.nombre}</b>
          {f.cercania.trayecto ? (
            <>
              <Viaje t={f.cercania.trayecto} compacto />
              <span className="gu-frec">{f.cercania.trayecto.frecuencia}</span>
            </>
          ) : (
            <span className="gu-sub">Sin estimado de viaje</span>
          )}
        </>
      ) : (
        <span className="gu-vacio-txt">No se ofrece en tus lugares</span>
      ),
  },
  { k: "Admisión", criterio: null, celda: (f) => <Dato d={f.datos.admision} /> },
  { k: "Por qué la pensaste", criterio: null, celda: (f) => f.motivo ?? <span className="gu-vacio-txt">—</span> },
  {
    k: "Tus porqués",
    criterio: null,
    celda: (f) =>
      f.porques.length ? (
        <ul className="gu-porques">
          {f.porques.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      ) : (
        <span className="gu-vacio-txt">—</span>
      ),
  },
];

const Tabla = memo(function Tabla({ l }: { l: LienzoFase4 }) {
  const prioridades = useOptimista<Criterio[]>("prioridades") ?? l.prioridades;
  const notaOsm = useEstado((e) => e.nota_osm);
  const destaca = (f: FilaBalanzaVista, c: Criterio | null) => !!c && prioridades.includes(c) && l.mejores[c]?.includes(f.carrera.id);
  return (
    <div className="gu-card" aria-labelledby="h-tabla">
      <h3 id="h-tabla">Tus carreras lado a lado</h3>
      <p className="gu-sub">★ marca la que destaca en algo que te importa. Si no hay dato verificado, no se compara.</p>
      <div className="gu-tabla-caja">
        <table className="gu-tabla">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr">Qué se compara</span>
              </th>
              {l.filas.map((f) => (
                <th key={f.carrera.id} scope="col">
                  <Cabecera f={f} l={l} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FILAS.map((r) => (
              <tr key={r.k} className={r.criterio && prioridades.includes(r.criterio) ? "importa" : undefined}>
                <th scope="row">{r.k}</th>
                {l.filas.map((f) => (
                  <td key={f.carrera.id} className={destaca(f, r.criterio) ? "mejor" : undefined}>
                    {destaca(f, r.criterio) && (
                      <span className="gu-estrella" aria-label="Destaca en lo que te importa">
                        ★
                      </span>
                    )}
                    {r.celda(f)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <span className="gu-fuente">Datos verificados por el equipo · oferta: SUNEDU</span>
      {l.filas.some((f) => f.cercania?.trayecto && !f.cercania.trayecto.misma_ciudad) && <p className="gu-nota-p">{notaOsm}.</p>}
    </div>
  );
});

function Cabecera({ f, l }: { f: FilaBalanzaVista; l: LienzoFase4 }) {
  const { ejecutar } = useGuia();
  const claveP = `elegir:primera:${f.carrera.id}`;
  const claveB = `elegir:plan_b:${f.carrera.id}`;
  const ocupadoP = useOcupado(claveP);
  const ocupadoB = useOcupado(claveB);
  const esPrimera = (useOptimista<boolean>(claveP) ?? false) || l.eleccion === f.carrera.id;
  const esB = (useOptimista<boolean>(claveB) ?? false) || (l.plan_b === f.carrera.id && !esPrimera);
  const unaSola = l.filas.length < 2;
  return (
    <div className="gu-col-cab">
      <b>{f.carrera.nombre}</b>
      <span className="gu-sub">{ORIGEN[f.origen]}</span>
      {esPrimera && <span className="gu-pill sube">1.ª opción</span>}
      {esB && <span className="gu-pill cero">Plan B</span>}
      <div className="gu-col-botones">
        <button
          type="button"
          className={`gu-btn mini${esPrimera ? " sel" : ""}`}
          aria-pressed={esPrimera}
          aria-busy={ocupadoP || undefined}
          onClick={() => !esPrimera && void ejecutar({ tipo: "elegir", carrera_id: f.carrera.id, rol: "primera" }, claveP, true)}
        >
          Primera opción
        </button>
        {!unaSola && (
          <button
            type="button"
            className={`gu-btn mini${esB ? " sel" : ""}`}
            aria-pressed={esB}
            aria-busy={ocupadoB || undefined}
            disabled={esPrimera}
            onClick={() => !esB && void ejecutar({ tipo: "elegir", carrera_id: f.carrera.id, rol: "plan_b" }, claveB, true)}
          >
            Plan B
          </button>
        )}
      </div>
      {f.destaca.length > 0 && <span className="gu-destaca">Destaca en: {f.destaca.map((c) => l.criterios.find((x) => x.id === c)?.nombre.toLocaleLowerCase("es")).join(", ")}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------
// Por qué tu primera opción
// ---------------------------------------------------------------------
function PorqueEleccion({ l }: { l: LienzoFase4 }) {
  const { ejecutar } = useGuia();
  const [texto, setTexto] = useState("");
  const clave = "porque_eleccion";
  const ocupado = useOcupado(clave);
  const nombre = l.filas.find((f) => f.carrera.id === l.eleccion)?.carrera.nombre ?? "tu primera opción";
  const limpio = texto.trim().replace(/\s+/g, " ");
  return (
    <div className="gu-card" aria-labelledby="h-porque-eleccion">
      <h3 id="h-porque-eleccion">Por qué {nombre}</h3>
      {l.nota_eleccion ? (
        <Nota nota={l.nota_eleccion} ctx="lienzo" />
      ) : (
        <form
          className="gu-editor"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!limpio || ocupado) return;
            if (await ejecutar({ tipo: "porque_eleccion", resumen: limpio }, clave)) setTexto("");
          }}
        >
          <label className="gu-sub" htmlFor="porque-eleccion">
            Escríbelo aquí o cuéntaselo a Rumbo en el chat.
          </label>
          <textarea
            id="porque-eleccion"
            value={texto}
            maxLength={MAX_RESUMEN_NOTA}
            placeholder="Por ejemplo: es la que más me entusiasmó y puedo estudiarla cerca de casa"
            onChange={(ev) => setTexto(ev.target.value)}
          />
          <div className="gu-editor-pie">
            <span className="gu-cuenta" aria-hidden="true">
              {texto.length}/{MAX_RESUMEN_NOTA}
            </span>
            <button type="submit" className="gu-btn mini prim" disabled={!limpio} aria-busy={ocupado || undefined}>
              {ocupado ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
