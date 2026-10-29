"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import StepsBar from "@/components/StepsBar";
import { DEPARTAMENTO_POR_DEFECTO, nombrePropio, type Catalogo } from "@/lib/catalogo";
import {
  CLAVE_EVALUACION,
  EDAD_MAX,
  EDAD_MIN,
  GRADOS,
  TIPOS_INSTITUCION,
  edadValida,
  tipoSegunGestion,
  type Grupo,
  type RespuestaRegistro,
  type SolicitudRegistro,
} from "@/lib/registro";

type Vista = "consentimiento" | "datos" | "registrado" | "test";

const Flecha = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

const PUNTOS_CONSENTIMIENTO = [
  ["Es voluntario.", "Puedes retirarte en cualquier momento sin dar explicaciones."],
  ["Es anónimo.", "Recibirás un código; no pedimos nombre ni DNI (Ley N.° 29733)."],
  ["Dura unos 15 minutos.", "Usarás el sistema y al final responderás una encuesta corta."],
  ["Es una orientación, no un diagnóstico.", "El resultado te da ideas para explorar; la decisión siempre es tuya."],
] as const;

/** Botón de opción con aria-pressed, como .opt del prototipo. */
function Opcion({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="opt" aria-pressed={activa} onClick={onClick}>
      {children}
    </button>
  );
}

export default function FlujoParticipante() {
  const [vista, setVista] = useState<Vista>("consentimiento");
  const [acepta, setAcepta] = useState(false);
  const [registro, setRegistro] = useState<RespuestaRegistro | null>(null);

  if (vista === "consentimiento") {
    return (
      <div className="wrap narrow">
        <StepsBar actual={2} />
        <section className="card">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h1>Antes de empezar</h1>
            <p className="sub2">
              Somos estudiantes de Ingeniería de Sistemas e Inteligencia Artificial de la UPAO y estamos evaluando
              qué tan fácil de usar es este sistema.
            </p>
          </div>
          <ul className="list-check">
            {PUNTOS_CONSENTIMIENTO.map(([titulo, texto]) => (
              <li key={titulo}>
                <Check />
                <span>
                  <strong>{titulo}</strong> {texto}
                </span>
              </li>
            ))}
          </ul>
          <label className="check" style={{ paddingTop: 16, borderTop: "1px solid var(--line)" }}>
            <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
            <span>
              Leí la información y <strong>acepto participar</strong> en este estudio.
            </span>
          </label>
          <div className="actions">
            <button type="button" className="btn btn-primary" disabled={!acepta} onClick={() => setVista("datos")}>
              Continuar <Flecha />
            </button>
            <Link href="/" className="btn btn-link">
              No deseo participar
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (vista === "datos") {
    return (
      <FormularioDatos
        onVolver={() => setVista("consentimiento")}
        onRegistrado={(r) => {
          try {
            sessionStorage.setItem(CLAVE_EVALUACION, r.evaluacionId);
          } catch {
            // Sin sessionStorage (modo privado estricto): el flujo sigue con el estado en memoria.
          }
          setRegistro(r);
          setVista("registrado");
        }}
      />
    );
  }

  if (vista === "registrado" && registro) {
    return (
      <div className="wrap narrow">
        <StepsBar actual={3} />
        <section className="card" aria-live="polite">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h1>¡Listo, ya estás registrado!</h1>
            <p className="muted">Este código identifica tus respuestas sin usar tu nombre.</p>
          </div>
          <div className="codebox">
            <span className="small sub2">Tu código anónimo</span>
            <b className="num">{registro.codigo}</b>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={() => setVista("test")}>
              Ir al mini test <Flecha />
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="wrap narrow">
      <StepsBar actual={4} />
      <section className="card">
        <h1>Mini test</h1>
        <p className="muted">Se implementa en HU07.</p>
      </section>
    </div>
  );
}

function FormularioDatos({
  onVolver,
  onRegistrado,
}: {
  onVolver: () => void;
  onRegistrado: (r: RespuestaRegistro) => void;
}) {
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [edad, setEdad] = useState("");
  const [grado, setGrado] = useState<string | null>(null);
  const [tipo, setTipo] = useState<string | null>(null);
  const [orientacion, setOrientacion] = useState<boolean | null>(null);

  // Universitarios: departamento → universidad → carrera → sede
  const [departamento, setDepartamento] = useState(DEPARTAMENTO_POR_DEFECTO);
  const [catalogos, setCatalogos] = useState<Record<string, Catalogo>>({});
  const [departamentos, setDepartamentos] = useState<string[]>([DEPARTAMENTO_POR_DEFECTO]);
  const [cargando, setCargando] = useState(false);
  const [errorCatalogo, setErrorCatalogo] = useState<string | null>(null);
  const [uniCodigo, setUniCodigo] = useState("");
  const [carreraId, setCarreraId] = useState("");
  const [sedeId, setSedeId] = useState("");

  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cargarCatalogo(dep: string) {
    if (catalogos[dep]) return;
    setCargando(true);
    setErrorCatalogo(null);
    try {
      const res = await fetch(`/api/catalogo?departamento=${encodeURIComponent(dep)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "No se pudo cargar el catálogo.");
      const cat = json as Catalogo;
      setCatalogos((c) => ({ ...c, [dep]: cat }));
      setDepartamentos(cat.departamentos);
    } catch (e) {
      setErrorCatalogo(e instanceof Error ? e.message : "No se pudo cargar el catálogo.");
    } finally {
      setCargando(false);
    }
  }

  function elegirGrupo(g: Grupo) {
    if (g === grupo) return;
    setGrupo(g);
    setGrado(null); // los grados de cada etapa son distintos
    setError(null);
    if (g === "uni") void cargarCatalogo(departamento);
  }

  function elegirDepartamento(dep: string) {
    setDepartamento(dep);
    setUniCodigo("");
    setCarreraId("");
    setSedeId("");
    void cargarCatalogo(dep);
  }

  const catalogo = catalogos[departamento];
  const universidad = catalogo?.universidades.find((u) => u.codigo === uniCodigo);
  const carrera = universidad?.carreras.find((c) => c.id === carreraId);
  const sedes = carrera?.sedes ?? [];
  const ofertaId = sedes.length === 1 ? sedes[0].ofertaId : sedes.find((s) => s.ofertaId === sedeId)?.ofertaId;

  const edadNum = edad.trim() === "" ? NaN : Number(edad);
  const edadOk = edadValida(edadNum);
  const completo =
    grupo !== null &&
    edadOk &&
    grado !== null &&
    orientacion !== null &&
    (grupo === "pre" ? tipo !== null : !!ofertaId);

  async function registrar(e: FormEvent) {
    e.preventDefault();
    if (!completo || enviando) return;
    setEnviando(true);
    setError(null);
    const solicitud: SolicitudRegistro = {
      consentimiento: true,
      grupo,
      edad: edadNum,
      grado_ciclo: grado,
      orientacion_previa: orientacion,
      // Universitarios: el servidor toma el tipo de institución de la universidad elegida.
      ...(grupo === "uni" ? { departamento, oferta_id: ofertaId } : { tipo_institucion: tipo ?? undefined }),
    };
    try {
      const res = await fetch("/api/participantes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(solicitud),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "No pudimos registrarte. Intenta de nuevo.");
        setEnviando(false);
        return;
      }
      onRegistrado(json as RespuestaRegistro);
    } catch {
      setError("No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.");
      setEnviando(false);
    }
  }

  const esPre = grupo === "pre";

  return (
    <div className="wrap narrow">
      <StepsBar actual={3} />
      <form className="card" onSubmit={registrar} noValidate>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1>Cuéntanos un poco de ti</h1>
          <p className="muted">Solo datos generales. Nada que te identifique.</p>
        </div>

        <fieldset>
          <legend className="legend">¿En qué etapa estás?</legend>
          <div className="opts">
            <Opcion activa={grupo === "pre"} onClick={() => elegirGrupo("pre")}>
              Preuniversitario (4.º, 5.º o egresado)
            </Opcion>
            <Opcion activa={grupo === "uni"} onClick={() => elegirGrupo("uni")}>
              Universitario (1.º a 3.º ciclo)
            </Opcion>
          </div>
        </fieldset>

        <div className="row">
          <div className="field" style={{ flex: "0 1 140px" }}>
            <label htmlFor="f-edad">Edad</label>
            <input
              id="f-edad"
              className="input num"
              type="number"
              inputMode="numeric"
              min={EDAD_MIN}
              max={EDAD_MAX}
              value={edad}
              onChange={(e) => setEdad(e.target.value)}
              aria-invalid={edad !== "" && !edadOk}
              aria-describedby={edad !== "" && !edadOk ? "f-edad-hint" : undefined}
            />
            {edad !== "" && !edadOk && (
              <span id="f-edad-hint" className="hint" style={{ color: "var(--bad)" }}>
                Entre {EDAD_MIN} y {EDAD_MAX} años.
              </span>
            )}
          </div>
          {grupo && (
            <fieldset style={{ flex: "1 1 320px" }}>
              <legend className="legend">{esPre ? "Grado" : "Ciclo"}</legend>
              <div className="opts">
                {GRADOS[grupo].map((g) => (
                  <Opcion key={g} activa={grado === g} onClick={() => setGrado(g)}>
                    {g}
                  </Opcion>
                ))}
              </div>
            </fieldset>
          )}
        </div>

        {grupo === "uni" && (
          <fieldset style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <legend className="legend">¿Dónde estudias?</legend>
            <p className="hint" style={{ marginTop: -6 }}>
              Universidades licenciadas por SUNEDU con sede en {nombrePropio(departamento)}.
            </p>
            <div className="field">
              <label htmlFor="f-dep">Departamento</label>
              <select
                id="f-dep"
                className="input"
                value={departamento}
                onChange={(e) => elegirDepartamento(e.target.value)}
              >
                {departamentos.map((d) => (
                  <option key={d} value={d}>
                    {nombrePropio(d)}
                  </option>
                ))}
              </select>
            </div>
            {errorCatalogo && (
              <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
                <div>{errorCatalogo}</div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void cargarCatalogo(departamento)}>
                  Reintentar
                </button>
              </div>
            )}
            <div className="field">
              <label htmlFor="f-uni">Universidad</label>
              <select
                id="f-uni"
                className="input"
                value={uniCodigo}
                disabled={!catalogo}
                onChange={(e) => {
                  setUniCodigo(e.target.value);
                  setCarreraId("");
                  setSedeId("");
                }}
              >
                <option value="">{cargando && !catalogo ? "Cargando universidades…" : "Elige tu universidad"}</option>
                {catalogo?.universidades.map((u) => (
                  <option key={u.codigo} value={u.codigo}>
                    {u.nombre}
                    {u.siglas ? ` (${u.siglas})` : ""}
                  </option>
                ))}
              </select>
              {universidad && (
                <span className="hint">
                  Universidad {tipoSegunGestion(universidad.gestion).toLowerCase()}, según SUNEDU.
                </span>
              )}
            </div>
            <div className="field">
              <label htmlFor="f-car">Carrera</label>
              <select
                id="f-car"
                className="input"
                value={carreraId}
                disabled={!universidad}
                onChange={(e) => {
                  setCarreraId(e.target.value);
                  setSedeId("");
                }}
              >
                <option value="">{universidad ? "Elige tu carrera" : "Primero elige tu universidad"}</option>
                {universidad?.carreras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            {sedes.length > 1 && (
              <div className="field">
                <label htmlFor="f-sede">Sede</label>
                <select id="f-sede" className="input" value={sedeId} onChange={(e) => setSedeId(e.target.value)}>
                  <option value="">Elige tu sede</option>
                  {sedes.map((s) => (
                    <option key={s.ofertaId} value={s.ofertaId}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </fieldset>
        )}

        <div className="row">
          {grupo !== "uni" && (
            <fieldset>
              <legend className="legend">Tu {esPre ? "colegio o academia" : "institución"} es</legend>
              <div className="opts">
                {TIPOS_INSTITUCION.map((t) => (
                  <Opcion key={t} activa={tipo === t} onClick={() => setTipo(t)}>
                    {t}
                  </Opcion>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="legend">¿Recibiste orientación vocacional antes?</legend>
            <div className="opts">
              <Opcion activa={orientacion === true} onClick={() => setOrientacion(true)}>
                Sí
              </Opcion>
              <Opcion activa={orientacion === false} onClick={() => setOrientacion(false)}>
                No
              </Opcion>
            </div>
          </fieldset>
        </div>

        {error && (
          <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
            <div>{error}</div>
          </div>
        )}

        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={!completo || enviando}>
            {enviando ? "Registrando…" : "Registrarme"} {!enviando && <Flecha />}
          </button>
          <button type="button" className="btn btn-link" onClick={onVolver}>
            Volver
          </button>
        </div>
      </form>
    </div>
  );
}
