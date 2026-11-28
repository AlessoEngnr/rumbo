"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useIdioma } from "@/components/Idioma";
import StepsBar from "@/components/StepsBar";
import { DEPARTAMENTO_POR_DEFECTO, nombrePropio, type Catalogo } from "@/lib/catalogo";
import type { Textos } from "@/lib/idioma";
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

type Vista = "consentimiento" | "datos" | "registrado";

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

// Textos del registro en español e inglés (botón ES / EN). Los valores que se envían a la API
// (grado_ciclo, tipo_institucion) siguen en español: aquí solo cambia lo que se muestra.
const T = {
  es: {
    consTitulo: "Antes de empezar",
    consIntro:
      "Somos estudiantes de Ingeniería de Sistemas e Inteligencia Artificial de la UPAO y estamos evaluando qué tan fácil de usar es este sistema.",
    puntos: [
      ["Es voluntario.", "Puedes retirarte en cualquier momento sin dar explicaciones."],
      ["Es anónimo.", "Recibirás un código; no pedimos nombre ni DNI (Ley N.° 29733)."],
      ["Dura unos 15 minutos.", "Usarás el sistema y al final responderás una encuesta corta."],
      ["Es una orientación, no un diagnóstico.", "El resultado te da ideas para explorar; la decisión siempre es tuya."],
    ],
    aceptoAntes: "Leí la información y ",
    acepto: "acepto participar",
    aceptoDespues: " en este estudio.",
    continuar: "Continuar",
    noParticipar: "No deseo participar",
    listo: "¡Listo, ya estás registrado!",
    listoTexto: "Este código identifica tus respuestas sin usar tu nombre.",
    tuCodigo: "Tu código anónimo",
    irTest: "Ir al mini test",
    datosTitulo: "Cuéntanos un poco de ti",
    datosSub: "Solo datos generales. Nada que te identifique.",
    etapa: "¿En qué etapa estás?",
    pre: "Preuniversitario (4.º, 5.º o egresado)",
    uni: "Universitario (1.º a 3.º ciclo)",
    edad: "Edad",
    edadRango: (min: number, max: number) => `Entre ${min} y ${max} años.`,
    grado: "Grado",
    ciclo: "Ciclo",
    grados: {} as Record<string, string>,
    dondeEstudias: "¿Dónde estudias?",
    dondeAyuda: (dep: string) => `Universidades licenciadas por SUNEDU con sede en ${dep}.`,
    departamento: "Departamento",
    reintentar: "Reintentar",
    universidad: "Universidad",
    cargandoUnis: "Cargando universidades…",
    eligeUni: "Elige tu universidad",
    tipoUni: (tipo: "Pública" | "Privada") => `Universidad ${tipo.toLowerCase()}, según SUNEDU.`,
    carrera: "Carrera",
    eligeCarrera: "Elige tu carrera",
    primeroUni: "Primero elige tu universidad",
    sede: "Sede",
    eligeSede: "Elige tu sede",
    tuColegio: "Tu colegio o academia es",
    tuInstitucion: "Tu institución es",
    tipos: { Pública: "Pública", Privada: "Privada" } as Record<string, string>,
    orientacion: "¿Recibiste orientación vocacional antes?",
    si: "Sí",
    no: "No",
    errorCatalogo: "No se pudo cargar el catálogo.",
    errorRegistro: "No pudimos registrarte. Intenta de nuevo.",
    sinConexion: "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.",
    registrando: "Registrando…",
    registrarme: "Registrarme",
    volver: "Volver",
  },
  en: {
    consTitulo: "Before you start",
    consIntro:
      "We are Systems Engineering and Artificial Intelligence students at UPAO (Peru), and we are evaluating how easy this system is to use.",
    puntos: [
      ["It is voluntary.", "You can withdraw at any time without giving a reason."],
      ["It is anonymous.", "You will get a code; we never ask for your name or ID number (Peruvian Law No. 29733)."],
      ["It takes about 15 minutes.", "You will use the system and answer a short survey at the end."],
      ["It is guidance, not a diagnosis.", "The result gives you ideas to explore; the decision is always yours."],
    ],
    aceptoAntes: "I have read the information and ",
    acepto: "I agree to take part",
    aceptoDespues: " in this study.",
    continuar: "Continue",
    noParticipar: "I don't want to take part",
    listo: "All set, you're registered!",
    listoTexto: "This code identifies your answers without using your name.",
    tuCodigo: "Your anonymous code",
    irTest: "Go to the mini test",
    datosTitulo: "Tell us a bit about yourself",
    datosSub: "General details only. Nothing that identifies you.",
    etapa: "What stage are you at?",
    pre: "Pre-university (4th or 5th year of secondary school, or graduated)",
    uni: "University student (1st to 3rd semester)",
    edad: "Age",
    edadRango: (min: number, max: number) => `Between ${min} and ${max} years old.`,
    grado: "School year",
    ciclo: "Semester",
    grados: {
      "4.º de secundaria": "4th year of secondary school",
      "5.º de secundaria": "5th year of secondary school",
      Egresado: "Graduated",
      "1.º ciclo": "1st semester",
      "2.º ciclo": "2nd semester",
      "3.º ciclo": "3rd semester",
    } as Record<string, string>,
    dondeEstudias: "Where do you study?",
    dondeAyuda: (dep: string) => `SUNEDU-licensed universities with a campus in ${dep}.`,
    departamento: "Region (departamento)",
    reintentar: "Try again",
    universidad: "University",
    cargandoUnis: "Loading universities…",
    eligeUni: "Choose your university",
    tipoUni: (tipo: "Pública" | "Privada") => `${tipo === "Pública" ? "Public" : "Private"} university, according to SUNEDU.`,
    carrera: "Degree program",
    eligeCarrera: "Choose your program",
    primeroUni: "Choose your university first",
    sede: "Campus",
    eligeSede: "Choose your campus",
    tuColegio: "Your school or academy is",
    tuInstitucion: "Your institution is",
    tipos: { Pública: "Public", Privada: "Private" } as Record<string, string>,
    orientacion: "Have you received career guidance before?",
    si: "Yes",
    no: "No",
    errorCatalogo: "The catalog could not be loaded.",
    errorRegistro: "We couldn't register you. Please try again.",
    sinConexion: "Can't reach the server. Check your internet connection and try again.",
    registrando: "Registering…",
    registrarme: "Register",
    volver: "Back",
  },
} satisfies Textos<unknown>;

/** Botón de opción con aria-pressed, como .opt del prototipo. */
function Opcion({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="opt" aria-pressed={activa} onClick={onClick}>
      {children}
    </button>
  );
}

export default function FlujoParticipante() {
  const t = T[useIdioma()];
  const [vista, setVista] = useState<Vista>("consentimiento");
  const [acepta, setAcepta] = useState(false);
  const [registro, setRegistro] = useState<RespuestaRegistro | null>(null);

  if (vista === "consentimiento") {
    return (
      <div className="wrap narrow">
        <StepsBar actual={2} />
        <section className="card">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h1>{t.consTitulo}</h1>
            <p className="sub2">{t.consIntro}</p>
          </div>
          <ul className="list-check">
            {t.puntos.map(([titulo, texto]) => (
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
              {t.aceptoAntes}
              <strong>{t.acepto}</strong>
              {t.aceptoDespues}
            </span>
          </label>
          <div className="actions">
            <button type="button" className="btn btn-primary" disabled={!acepta} onClick={() => setVista("datos")}>
              {t.continuar} <Flecha />
            </button>
            <Link href="/" className="btn btn-link">
              {t.noParticipar}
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
            <h1>{t.listo}</h1>
            <p className="muted">{t.listoTexto}</p>
          </div>
          <div className="codebox">
            <span className="small sub2">{t.tuCodigo}</span>
            <b className="num">{registro.codigo}</b>
          </div>
          <div className="actions">
            <Link href="/participar/test" className="btn btn-primary">
              {t.irTest} <Flecha />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return null;
}

function FormularioDatos({
  onVolver,
  onRegistrado,
}: {
  onVolver: () => void;
  onRegistrado: (r: RespuestaRegistro) => void;
}) {
  const t = T[useIdioma()];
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
      if (!res.ok) throw new Error(json.error ?? t.errorCatalogo);
      const cat = json as Catalogo;
      setCatalogos((c) => ({ ...c, [dep]: cat }));
      setDepartamentos(cat.departamentos);
    } catch (e) {
      setErrorCatalogo(e instanceof Error ? e.message : t.errorCatalogo);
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
        setError(json.error ?? t.errorRegistro);
        setEnviando(false);
        return;
      }
      onRegistrado(json as RespuestaRegistro);
    } catch {
      setError(t.sinConexion);
      setEnviando(false);
    }
  }

  const esPre = grupo === "pre";

  return (
    <div className="wrap narrow">
      <StepsBar actual={3} />
      <form className="card" onSubmit={registrar} noValidate>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1>{t.datosTitulo}</h1>
          <p className="muted">{t.datosSub}</p>
        </div>

        <fieldset>
          <legend className="legend">{t.etapa}</legend>
          <div className="opts">
            <Opcion activa={grupo === "pre"} onClick={() => elegirGrupo("pre")}>
              {t.pre}
            </Opcion>
            <Opcion activa={grupo === "uni"} onClick={() => elegirGrupo("uni")}>
              {t.uni}
            </Opcion>
          </div>
        </fieldset>

        <div className="row">
          <div className="field w-sm">
            <label htmlFor="f-edad">{t.edad}</label>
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
                {t.edadRango(EDAD_MIN, EDAD_MAX)}
              </span>
            )}
          </div>
          {grupo && (
            <fieldset className="w-lg">
              <legend className="legend">{esPre ? t.grado : t.ciclo}</legend>
              <div className="opts">
                {GRADOS[grupo].map((g) => (
                  <Opcion key={g} activa={grado === g} onClick={() => setGrado(g)}>
                    {t.grados[g] ?? g}
                  </Opcion>
                ))}
              </div>
            </fieldset>
          )}
        </div>

        {grupo === "uni" && (
          <fieldset style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <legend className="legend">{t.dondeEstudias}</legend>
            <p className="hint" style={{ marginTop: -6 }}>
              {t.dondeAyuda(nombrePropio(departamento))}
            </p>
            <div className="field">
              <label htmlFor="f-dep">{t.departamento}</label>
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
                  {t.reintentar}
                </button>
              </div>
            )}
            <div className="field">
              <label htmlFor="f-uni">{t.universidad}</label>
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
                <option value="">{cargando && !catalogo ? t.cargandoUnis : t.eligeUni}</option>
                {catalogo?.universidades.map((u) => (
                  <option key={u.codigo} value={u.codigo}>
                    {u.nombre}
                    {u.siglas ? ` (${u.siglas})` : ""}
                  </option>
                ))}
              </select>
              {universidad && (
                <span className="hint">
                  {t.tipoUni(tipoSegunGestion(universidad.gestion))}
                </span>
              )}
            </div>
            <div className="field">
              <label htmlFor="f-car">{t.carrera}</label>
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
                <option value="">{universidad ? t.eligeCarrera : t.primeroUni}</option>
                {universidad?.carreras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            {sedes.length > 1 && (
              <div className="field">
                <label htmlFor="f-sede">{t.sede}</label>
                <select id="f-sede" className="input" value={sedeId} onChange={(e) => setSedeId(e.target.value)}>
                  <option value="">{t.eligeSede}</option>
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
              <legend className="legend">{esPre ? t.tuColegio : t.tuInstitucion}</legend>
              <div className="opts">
                {TIPOS_INSTITUCION.map((tipoOp) => (
                  <Opcion key={tipoOp} activa={tipo === tipoOp} onClick={() => setTipo(tipoOp)}>
                    {t.tipos[tipoOp] ?? tipoOp}
                  </Opcion>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="legend">{t.orientacion}</legend>
            <div className="opts">
              <Opcion activa={orientacion === true} onClick={() => setOrientacion(true)}>
                {t.si}
              </Opcion>
              <Opcion activa={orientacion === false} onClick={() => setOrientacion(false)}>
                {t.no}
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
            {enviando ? t.registrando : t.registrarme} {!enviando && <Flecha />}
          </button>
          <button type="button" className="btn btn-link" onClick={onVolver}>
            {t.volver}
          </button>
        </div>
      </form>
    </div>
  );
}
