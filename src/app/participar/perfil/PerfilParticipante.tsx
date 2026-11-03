"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Radar from "@/components/Radar";
import StepsBar from "@/components/StepsBar";
import { PONTE_EN_CARRERA_TEXTO, PONTE_EN_CARRERA_URL, nombrePropio } from "@/lib/catalogo";
import { DIMENSION_INFO, type FamiliaSugerida, type RespuestaPerfil } from "@/lib/perfil";
import { CLAVE_EVALUACION } from "@/lib/registro";
import { DIMENSIONES, type Dimension } from "@/lib/test";

const MAX_CARRERAS = 5;

const Flecha = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
const Externo = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
    <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
  </svg>
);
const Chispa = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z" />
    <path d="M18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
  </svg>
);
const Letra = ({ d }: { d: Dimension }) => (
  <span className={`dl dl-${d}`} aria-hidden="true">
    {d}
  </span>
);

type Estado =
  | { fase: "cargando" }
  | { fase: "aviso"; mensaje: string; paso: "registro" | "test" }
  | { fase: "error"; mensaje: string }
  | { fase: "listo"; datos: RespuestaPerfil };

const SIN_CONEXION = "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.";

async function pedirPerfil(id: string): Promise<Estado> {
  let res: Response;
  try {
    res = await fetch(`/api/perfil?evaluacion=${encodeURIComponent(id)}`);
  } catch {
    return { fase: "error", mensaje: SIN_CONEXION };
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 409) return { fase: "aviso", mensaje: json.error, paso: json.paso === "test" ? "test" : "registro" };
  if (!res.ok) return { fase: "error", mensaje: json.error ?? "Ocurrió un problema. Intenta de nuevo." };
  return { fase: "listo", datos: json as RespuestaPerfil };
}

// El id de la evaluación lo deja HU04 en sessionStorage. En el servidor no existe (undefined).
const sinSuscripcion = () => () => {};
function leerEvaluacionId() {
  try {
    return sessionStorage.getItem(CLAVE_EVALUACION);
  } catch {
    return null;
  }
}

/** "Investigador, Social y Artístico". */
const listaNombres = (ds: readonly Dimension[]) =>
  ds.map((d) => DIMENSION_INFO[d].nombre).reduce((t, n, i, a) => (i === 0 ? n : `${t}${i === a.length - 1 ? " y " : ", "}${n}`), "");

function Aviso({ titulo, texto, href, accion }: { titulo: string; texto: string; href: string; accion: string }) {
  return (
    <div className="wrap narrow">
      <StepsBar actual={5} />
      <section className="card">
        <h1>{titulo}</h1>
        <p className="sub2">{texto}</p>
        <div className="actions">
          <Link href={href} className="btn btn-primary">
            {accion} <Flecha />
          </Link>
        </div>
      </section>
    </div>
  );
}

export default function PerfilParticipante() {
  const evaluacionId = useSyncExternalStore(sinSuscripcion, leerEvaluacionId, () => undefined);
  const [estado, setEstado] = useState<Estado>({ fase: "cargando" });
  const [verTodas, setVerTodas] = useState(false);

  const cargar = useCallback((id: string) => pedirPerfil(id).then(setEstado), []);

  useEffect(() => {
    if (evaluacionId) void cargar(evaluacionId);
  }, [evaluacionId, cargar]);

  if (evaluacionId === null) {
    return (
      <Aviso
        titulo="Primero regístrate"
        texto="No encontramos tu registro en este navegador. Empieza desde el consentimiento para obtener tu código."
        href="/participar"
        accion="Ir al registro"
      />
    );
  }
  if (estado.fase === "aviso") {
    return estado.paso === "test" ? (
      <Aviso titulo="Primero completa el mini test" texto={estado.mensaje} href="/participar/test" accion="Ir al mini test" />
    ) : (
      <Aviso titulo="Primero regístrate" texto={estado.mensaje} href="/participar" accion="Ir al registro" />
    );
  }
  if (estado.fase !== "listo") {
    return (
      <div className="wrap narrow">
        <StepsBar actual={5} />
        <section className="card" aria-live="polite">
          {estado.fase === "cargando" ? (
            <p className="muted">Cargando tu perfil…</p>
          ) : (
            <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
              <div>{estado.mensaje}</div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (!evaluacionId) return;
                  setEstado({ fase: "cargando" });
                  void cargar(evaluacionId);
                }}
              >
                Reintentar
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  const p = estado.datos;
  const top3 = p.familias.slice(0, 3);
  const primera = top3[0];
  const carreras = p.carreras[primera.id] ?? [];
  const visibles = verTodas ? carreras : carreras.slice(0, MAX_CARRERAS);
  const lugar = nombrePropio(p.departamento);
  // Sesión cerrada con la encuesta (HU12): resultado final, solo lectura.
  const terminada = p.estado === "completa";

  return (
    <div className="char">
      <main className="main">
        <StepsBar actual={5} />

        {/* Resumen */}
        <section className="card summary" aria-label="Resumen de tu perfil">
          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <span className="eyebrow">{terminada ? "Tu resultado final" : "Tu perfil"}</span>
              {p.codigo.map((d) => (
                <Letra key={d} d={d} />
              ))}
              <span className="sr">Código Holland {p.codigo.join("")}</span>
            </div>
            <h1 style={{ overflowWrap: "anywhere" }}>{p.nombre}</h1>
            <p className="sub2">
              Destacas en {listaNombres(p.codigo)}.{" "}
              {terminada
                ? "Recuerda: tu resultado es una orientación para explorar, no una decisión."
                : "Tu guía podrá proponerte ajustes según lo que le cuentes; tú decides si los aplicas."}
            </p>
          </div>
          <figure style={{ margin: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <Radar valores={p.actual} base={p.inicial} max={240} />
            <figcaption className="muted xs">Punteado: tu test · Relleno: tu perfil {terminada ? "final" : "actual"}</figcaption>
          </figure>
        </section>

        {/* Dimensiones (solo lectura) */}
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="h-dims">
          <div className="sec-head">
            <h2 id="h-dims">Tus dimensiones</h2>
            <span className="muted small">
              De 0 a 100 · {terminada ? "resultado guardado al terminar" : "solo cambian con las propuestas de tu guía"}
            </span>
          </div>
          <ul className="dims" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {DIMENSIONES.map((d) => {
              const valor = p.actual[d];
              const dif = valor - p.inicial[d];
              return (
                <li key={d} className="dim">
                  <div className="dim-top">
                    <Letra d={d} />
                    <span className="dim-name">{DIMENSION_INFO[d].nombre}</span>
                    <strong className="num">{valor}</strong>
                  </div>
                  <div className="meter" aria-hidden="true">
                    <i style={{ width: `${valor}%` }} />
                  </div>
                  <div className="muted xs" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span>Test: {p.inicial[d]}</span>
                    {dif !== 0 && (
                      <span className={`chip ${dif > 0 ? "chip-good" : "chip-warn"}`}>
                        {dif > 0 ? "+" : "−"}
                        {Math.abs(dif)}
                        <span className="sr"> frente al test</span>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Familias sugeridas */}
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="h-fams">
          <div className="sec-head">
            <h2 id="h-fams">Familias sugeridas</h2>
            <span className="muted small">Afinidad según tu perfil {terminada ? "final" : "actual"}</span>
          </div>
          <div className="fams">
            {top3.map((f, i) => (
              <TarjetaFamilia key={f.id} familia={f} puesto={i + 1} />
            ))}
          </div>
        </section>

        {/* Contraste con la carrera actual (solo universitarios) */}
        {p.contraste && (
          <section className="card" aria-labelledby="h-contraste" style={{ gap: 12 }}>
            <h2 id="h-contraste">Tu carrera actual</h2>
            {p.contraste.familia ? (
              <>
                <p style={{ fontSize: 18 }}>
                  Estudias <strong>{p.contraste.carrera}</strong> ({p.contraste.familia.nombre}): es tu familia n.º{" "}
                  {p.contraste.familia.puesto} de {p.familias.length}.
                </p>
                <span
                  className={`chip ${
                    p.contraste.familia.coincidencia === "top1"
                      ? "chip-good"
                      : p.contraste.familia.coincidencia === "top3"
                        ? "chip-brand"
                        : "chip-mute"
                  }`}
                  style={{ alignSelf: "flex-start", whiteSpace: "normal" }}
                >
                  {p.contraste.familia.coincidencia === "top1"
                    ? "Coincide con tu familia de mejor afinidad"
                    : p.contraste.familia.coincidencia === "top3"
                      ? "Está entre tus 3 familias sugeridas"
                      : "Está fuera de tus 3 familias sugeridas"}
                </span>
              </>
            ) : (
              <p>
                Estudias <strong>{p.contraste.carrera}</strong>. Esta carrera aún no tiene una familia asignada en el catálogo,
                así que no podemos compararla.
              </p>
            )}
            {p.contraste.universidad && <p className="muted small">{p.contraste.universidad}</p>}
          </section>
        )}

        {/* Dónde estudiar la familia 1 */}
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="h-car">
          <div className="sec-head">
            <h2 id="h-car">Dónde estudiarlo en {lugar}</h2>
            <span className="muted small">
              {primera.nombre} · {carreras.length} {carreras.length === 1 ? "carrera" : "carreras"} · datos de SUNEDU
            </span>
          </div>
          {carreras.length === 0 ? (
            <p className="muted">No encontramos carreras de esta familia con oferta en {lugar}.</p>
          ) : (
            <ul className="careers" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {visibles.map((c) => (
                <li key={c.id} className="career">
                  <div className="cinfo">
                    <strong>{c.nombre}</strong>
                    <span className="muted small">
                      {c.duracion_anios} años · {c.universidades.length}{" "}
                      {c.universidades.length === 1 ? "universidad" : "universidades"}
                    </span>
                    <div className="unis">
                      {c.universidades.map((u) =>
                        u.enlace ? (
                          <a
                            key={u.codigo}
                            href={u.enlace}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={u.nombre}
                            aria-label={`${u.nombre} (abre en otra pestaña)`}
                          >
                            {u.siglas || u.nombre} <Externo />
                          </a>
                        ) : (
                          <span key={u.codigo} title={u.nombre}>
                            {u.siglas || u.nombre}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {carreras.length > MAX_CARRERAS && (
            <div>
              <button type="button" className="btn btn-link" aria-expanded={verTodas} onClick={() => setVerTodas(!verTodas)}>
                {verTodas ? "Ver menos" : `Ver todas (${carreras.length} carreras)`}
              </button>
            </div>
          )}
          <p className="small">
            <a href={PONTE_EN_CARRERA_URL} target="_blank" rel="noopener noreferrer">
              {PONTE_EN_CARRERA_TEXTO} <Externo />
            </a>
          </p>
        </section>

        {/* Historial */}
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="h-hist">
          <div className="sec-head">
            <h2 id="h-hist">Cómo se construyó tu perfil</h2>
            <span className="muted small">Punto de partida: tu mini test</span>
          </div>
          {p.historial.length === 0 ? (
            <p className="muted">
              {terminada
                ? "No aplicaste ajustes de la guía: tu resultado es el de tu mini test."
                : "Tu guía te propondrá ajustes según lo que le cuentes."}
            </p>
          ) : (
            <ol className="careers" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {p.historial.map((h) => (
                <li key={h.orden} className="career">
                  <div className="cinfo">
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                      <Letra d={h.dimension} />
                      <strong className="num">
                        {DIMENSION_INFO[h.dimension].nombre}: {h.valor_antes} → {h.valor_despues}
                      </strong>
                      <span
                        className={`chip ${h.aceptada === true ? "chip-good" : "chip-mute"}`}
                        style={{ marginLeft: "auto" }}
                      >
                        {h.aceptada === true ? "Aplicado" : h.aceptada === false ? "No aplicado" : "Sin responder"}
                      </span>
                    </div>
                    {h.cita && <span className="small sub2">Porque dijiste: «{h.cita}»</span>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        {terminada ? (
          <p className="chip chip-good">Ya terminaste tu sesión: este resultado quedó guardado y no se puede cambiar.</p>
        ) : (
          <div className="actions end">
            <Link href="/participar/encuesta" className="btn btn-primary">
              Terminar y responder la encuesta <Flecha />
            </Link>
          </div>
        )}
      </main>

      {/* Columna reservada para la guía con IA (HU10) */}
      <aside className="guide" aria-label="Guía Rumbo con IA">
        <div className="g-head">
          <span className="g-mark">
            <Chispa />
          </span>
          <div>
            <strong style={{ fontFamily: "var(--display)" }}>Guía Rumbo — HU10</strong>
            <div className="muted xs">Propone cambios; tú decides si los aplicas</div>
          </div>
        </div>
        <p className="muted small">
          {terminada
            ? "Tu sesión terminó: la guía ya no propone cambios."
            : "Aquí conversarás con tu guía. Se implementa en HU10."}
        </p>
      </aside>
    </div>
  );
}

function TarjetaFamilia({ familia: f, puesto }: { familia: FamiliaSugerida; puesto: number }) {
  const ficha = [
    ["Qué se hace", f.ficha.que_se_hace],
    ["Cursos típicos", f.ficha.cursos_tipicos],
    ["Dónde se trabaja", f.ficha.donde_se_trabaja],
  ].filter((x): x is [string, string] => !!x[1]?.trim());
  return (
    <article className={`fam${puesto === 1 ? " top" : ""}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span className={`chip ${puesto === 1 ? "chip-brand" : "chip-mute"}`}>{puesto === 1 ? "Mejor afinidad" : `#${puesto}`}</span>
        <span className="fam-pct num">
          {f.afinidad}%<span className="sr"> de afinidad</span>
        </span>
      </div>
      <div className="meter" aria-hidden="true">
        <i style={{ width: `${f.afinidad}%` }} />
      </div>
      <h3>{f.nombre}</h3>
      <p className="small sub2">{f.descripcion}</p>
      <details className="ficha">
        <summary>Ver ficha</summary>
        {ficha.length ? (
          <dl>
            {ficha.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="small muted" style={{ marginTop: 6 }}>
            La ficha de esta familia aún no está disponible.
          </p>
        )}
      </details>
    </article>
  );
}
