"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  DEPARTAMENTO_POR_DEFECTO,
  PONTE_EN_CARRERA_TEXTO,
  PONTE_EN_CARRERA_URL,
  nombrePropio,
} from "@/lib/catalogo";
import {
  CAMPOS_FICHA,
  DIMENSIONES,
  DURACION_MAX,
  DURACION_MIN,
  ETIQUETA_FICHA,
  FICHA_MAX,
  TODOS_LOS_DEPARTAMENTOS,
  validarCambioFamilia,
  type CambioCarrera,
  type CarreraPanel,
  type FamiliaPanel,
  type RespuestaCarreras,
} from "@/lib/panel-catalogo";
import CerrarSesion from "../CerrarSesion";

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  // Sesión vencida: al recargar, el servidor lleva al acceso con clave.
  if (res.status === 401) window.location.reload();
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Ocurrió un problema. Intenta de nuevo.");
  return json as T;
}

const enviar = (cuerpo: unknown): RequestInit => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(cuerpo),
});

const mensaje = (e: unknown) => (e instanceof Error ? e.message : "Ocurrió un problema. Intenta de nuevo.");

export default function CatalogoPanel() {
  const [departamento, setDepartamento] = useState(DEPARTAMENTO_POR_DEFECTO);
  const [busqueda, setBusqueda] = useState("");
  const [datos, setDatos] = useState<RespuestaCarreras | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const [familias, setFamilias] = useState<FamiliaPanel[] | null>(null);
  const [errorFamilias, setErrorFamilias] = useState<string | null>(null);

  const [aviso, setAviso] = useState<string | null>(null); // toast de éxito
  const [errorFila, setErrorFila] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null); // id de la carrera en curso
  const [confirmar, setConfirmar] = useState<string | null>(null); // id con confirmación abierta

  const consulta = useRef(0);

  // Carreras: se recargan al cambiar el departamento o la búsqueda (con una pausa al escribir).
  useEffect(() => {
    const n = ++consulta.current;
    const t = setTimeout(async () => {
      setCargando(true);
      setErrorCarga(null);
      try {
        const qs = new URLSearchParams({ departamento, q: busqueda.trim() });
        const r = await pedir<RespuestaCarreras>(`/api/panel/carreras?${qs}`);
        if (n === consulta.current) setDatos(r);
      } catch (e) {
        if (n === consulta.current) setErrorCarga(mensaje(e));
      } finally {
        if (n === consulta.current) setCargando(false);
      }
    }, busqueda ? 300 : 0);
    return () => clearTimeout(t);
  }, [departamento, busqueda]);

  async function cargarFamilias() {
    try {
      setErrorFamilias(null);
      setFamilias(await pedir<FamiliaPanel[]>("/api/panel/familias"));
    } catch (e) {
      setErrorFamilias(mensaje(e));
    }
  }

  useEffect(() => {
    pedir<FamiliaPanel[]>("/api/panel/familias").then(setFamilias, (e) => setErrorFamilias(mensaje(e)));
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 2200);
    return () => clearTimeout(t);
  }, [aviso]);

  async function cambiarCarrera(c: CarreraPanel, cambio: CambioCarrera, texto: string) {
    setGuardando(c.id);
    setErrorFila(null);
    try {
      const nueva = await pedir<Omit<CarreraPanel, "ofertas">>(`/api/panel/carreras/${c.id}`, enviar(cambio));
      setDatos((d) => d && { ...d, carreras: d.carreras.map((x) => (x.id === c.id ? { ...x, ...nueva } : x)) });
      setAviso(texto);
      setConfirmar(null);
      // Cambian los conteos de carreras activas por familia.
      if ("familia_id" in cambio || "activo" in cambio) void cargarFamilias();
    } catch (e) {
      setErrorFila(`${c.nombre}: ${mensaje(e)}`);
    } finally {
      setGuardando(null);
    }
  }

  const carreras = datos?.carreras ?? [];
  const activas = carreras.filter((c) => c.activo).length;
  const ofertas = carreras.reduce((s, c) => s + c.ofertas, 0);
  const pendientes = carreras.filter((c) => c.familia_fuente === "pendiente").length;
  const lugar = departamento === TODOS_LOS_DEPARTAMENTOS ? "todo el país" : nombrePropio(departamento);

  return (
    <div className="wrap wide">
      <div className="admin-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 style={{ fontSize: 28 }}>Catálogo de carreras</h1>
          <p className="muted">
            Las carreras vienen de SUNEDU y se corrigen aquí: familia, duración y estado. No se borran, se desactivan.
          </p>
        </div>
        <div className="actions">
          <Link href="/panel" className="btn btn-ghost btn-sm">
            Volver al panel
          </Link>
          <CerrarSesion />
        </div>
      </div>

      <section className="panel" aria-labelledby="t-carreras">
        <div>
          <h2 id="t-carreras">Carreras ofrecidas en {lugar}</h2>
          <div className="sub">
            {datos
              ? `${carreras.length} registradas · ${activas} activas · ${ofertas} ofertas${
                  pendientes ? ` · ${pendientes} sin familia` : ""
                } · SUNEDU, corte 28/08/2024`
              : "Cargando…"}
          </div>
        </div>

        <div className="row" style={{ gap: 14 }}>
          <div className="field">
            <label htmlFor="c-buscar">Buscar carrera</label>
            <input
              id="c-buscar"
              className="input"
              type="search"
              placeholder="Ej. Ingeniería de Sistemas"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          <div className="field" style={{ flex: "0 1 280px" }}>
            <label htmlFor="c-dep">Departamento</label>
            <select id="c-dep" className="input" value={departamento} onChange={(e) => setDepartamento(e.target.value)}>
              {(datos?.departamentos ?? [DEPARTAMENTO_POR_DEFECTO]).map((d) => (
                <option key={d} value={d}>
                  {nombrePropio(d)}
                </option>
              ))}
              <option value={TODOS_LOS_DEPARTAMENTOS}>Todos (incluye carreras sin oferta)</option>
            </select>
          </div>
        </div>

        <div aria-live="polite">
          {errorCarga && <p className="chip chip-bad">{errorCarga}</p>}
          {errorFila && <p className="chip chip-bad" style={{ whiteSpace: "normal" }}>{errorFila}</p>}
        </div>

        <div className="tbl-wrap" aria-busy={cargando}>
          <table>
            <thead>
              <tr>
                <th>Carrera</th>
                <th>Familia</th>
                <th className="r">Años</th>
                <th className="r">Ofertas</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {carreras.map((c) => (
                <FilaCarrera
                  key={c.id}
                  c={c}
                  familias={familias ?? []}
                  ocupada={guardando === c.id}
                  confirmando={confirmar === c.id}
                  onConfirmar={() => setConfirmar(c.id)}
                  onCancelar={() => setConfirmar(null)}
                  onCambio={cambiarCarrera}
                  onError={setErrorFila}
                />
              ))}
              {!cargando && datos && !carreras.length && (
                <tr>
                  <td colSpan={6} className="muted">
                    Ninguna carrera coincide con la búsqueda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {cargando && <p className="muted small">Cargando carreras…</p>}
        <p className="small">
          <a href={PONTE_EN_CARRERA_URL} target="_blank" rel="noopener noreferrer">
            {PONTE_EN_CARRERA_TEXTO}
          </a>
        </p>
      </section>

      <section className="panel" aria-labelledby="t-familias">
        <div>
          <h2 id="t-familias">Familias de carreras</h2>
          <div className="sub">
            Ficha que ve el participante. Los pesos RIASEC con los que se calcula la afinidad se muestran, pero no se editan aquí.
          </div>
        </div>
        {errorFamilias && <p className="chip chip-bad">{errorFamilias}</p>}
        {!familias && !errorFamilias && <p className="muted small">Cargando familias…</p>}
        <div className="cols" style={{ alignItems: "start" }}>
          {familias?.map((f) => (
            <FichaFamilia
              key={f.id}
              f={f}
              onGuardada={(nueva) => {
                setFamilias((fs) => fs && fs.map((x) => (x.id === nueva.id ? nueva : x)));
                setAviso(`Ficha de ${nueva.nombre} guardada`);
              }}
            />
          ))}
        </div>
      </section>

      {aviso && (
        <div className="toast" role="status">
          {aviso}
        </div>
      )}
    </div>
  );
}

function FilaCarrera({
  c,
  familias,
  ocupada,
  confirmando,
  onConfirmar,
  onCancelar,
  onCambio,
  onError,
}: {
  c: CarreraPanel;
  familias: FamiliaPanel[];
  ocupada: boolean;
  confirmando: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
  onCambio: (c: CarreraPanel, cambio: CambioCarrera, aviso: string) => void;
  onError: (mensaje: string) => void;
}) {
  const [duracion, setDuracion] = useState(String(c.duracion_anios));
  const [antes, setAntes] = useState(c.duracion_anios);
  // Si el servidor devuelve otra duración, se refleja en el campo.
  if (antes !== c.duracion_anios) {
    setAntes(c.duracion_anios);
    setDuracion(String(c.duracion_anios));
  }

  function guardarDuracion() {
    const n = Number(duracion);
    if (n === c.duracion_anios) return;
    if (!Number.isInteger(n) || n < DURACION_MIN || n > DURACION_MAX) {
      setDuracion(String(c.duracion_anios));
      onError(`${c.nombre}: la duración debe ser un número entero de años entre ${DURACION_MIN} y ${DURACION_MAX}.`);
      return;
    }
    onCambio(c, { duracion_anios: n }, `Duración de ${c.nombre}: ${n} años`);
  }

  return (
    <tr>
      <td style={{ whiteSpace: "normal", minWidth: 220 }}>{c.nombre}</td>
      <td>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label htmlFor={`fam-${c.id}`} className="sr">
            Familia de {c.nombre}
          </label>
          <select
            id={`fam-${c.id}`}
            className="input"
            style={{ minHeight: 38, minWidth: 210 }}
            value={c.familia_id ?? ""}
            disabled={ocupada || !familias.length}
            onChange={(e) => {
              const f = familias.find((x) => x.id === e.target.value);
              if (f) onCambio(c, { familia_id: f.id }, `${c.nombre} ahora está en ${f.nombre}`);
            }}
          >
            {!c.familia_id && (
              <option value="" disabled>
                Sin familia
              </option>
            )}
            {familias.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
              </option>
            ))}
          </select>
          {c.familia_fuente === "pendiente" && <span className="chip chip-warn">Pendiente</span>}
          {c.familia_fuente === "manual" && <span className="chip chip-mute">Manual</span>}
        </div>
      </td>
      <td className="r">
        <label htmlFor={`dur-${c.id}`} className="sr">
          Duración en años de {c.nombre}
        </label>
        <input
          id={`dur-${c.id}`}
          className="input num"
          style={{ minHeight: 38, width: 76, textAlign: "right" }}
          type="number"
          min={DURACION_MIN}
          max={DURACION_MAX}
          step={1}
          value={duracion}
          disabled={ocupada}
          onChange={(e) => setDuracion(e.target.value)}
          onBlur={guardarDuracion}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setDuracion(String(c.duracion_anios));
          }}
        />
      </td>
      <td className={`r num ${c.ofertas ? "" : "muted"}`}>{c.ofertas || "Sin oferta"}</td>
      <td>
        {c.activo ? <span className="chip chip-good">Activa</span> : <span className="chip chip-mute">Inactiva</span>}
      </td>
      <td>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {confirmando ? (
            <>
              <span className="small">{c.activo ? "¿Desactivar? No se mostrará a los participantes." : "¿Activar?"}</span>
              <button
                type="button"
                className="btn btn-sm"
                style={c.activo ? { background: "var(--bad)", color: "var(--surface)" } : undefined}
                disabled={ocupada}
                onClick={() =>
                  onCambio(c, { activo: !c.activo }, c.activo ? `${c.nombre} desactivada` : `${c.nombre} activada`)
                }
              >
                {ocupada ? "Guardando…" : "Confirmar"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCancelar} disabled={ocupada}>
                No
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onConfirmar} disabled={ocupada}>
              {c.activo ? "Desactivar" : "Activar"}
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

type Ficha = Record<(typeof CAMPOS_FICHA)[number], string>;

const fichaDe = (f: FamiliaPanel): Ficha => ({
  que_se_hace: f.que_se_hace ?? "",
  cursos_tipicos: f.cursos_tipicos ?? "",
  donde_se_trabaja: f.donde_se_trabaja ?? "",
});

function FichaFamilia({ f, onGuardada }: { f: FamiliaPanel; onGuardada: (f: FamiliaPanel) => void }) {
  const [ficha, setFicha] = useState<Ficha>(() => fichaDe(f));
  const [base, setBase] = useState(f);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  if (base !== f) {
    setBase(f);
    setFicha(fichaDe(f));
  }

  const original = fichaDe(f);
  const cambios = Object.fromEntries(
    (Object.keys(ficha) as (keyof Ficha)[]).filter((k) => ficha[k] !== original[k]).map((k) => [k, ficha[k]]),
  );
  const sucia = Object.keys(cambios).length > 0;

  async function guardar() {
    const v = validarCambioFamilia(cambios);
    if ("error" in v) return setError(v.error);
    setGuardando(true);
    setError(null);
    try {
      onGuardada(await pedir<FamiliaPanel>(`/api/panel/familias/${f.id}`, enviar(v.datos)));
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <article className="card" style={{ padding: 20, gap: 14 }} aria-labelledby={`f-${f.id}`}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div className="sec-head">
          <h3 id={`f-${f.id}`}>{f.nombre}</h3>
          <span className="muted small num">{f.carreras_activas} carreras activas</span>
        </div>
        <p className="muted small">{f.descripcion}</p>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} aria-label="Pesos RIASEC (solo lectura)">
        {DIMENSIONES.map((d) => (
          <span key={d} style={{ display: "inline-flex", alignItems: "center", gap: 6 }} className="small num">
            <span className={`dl dl-${d.toUpperCase()}`} style={{ width: 26, height: 26, fontSize: 13 }}>
              {d.toUpperCase()}
            </span>
            {f[`peso_${d}`].toFixed(2)}
          </span>
        ))}
      </div>
      {CAMPOS_FICHA.map((campo) => (
        <div className="field" key={campo}>
          <label htmlFor={`${f.id}-${campo}`}>{ETIQUETA_FICHA[campo]}</label>
          <textarea
            id={`${f.id}-${campo}`}
            className="input area"
            maxLength={FICHA_MAX}
            value={ficha[campo]}
            onChange={(e) => setFicha({ ...ficha, [campo]: e.target.value })}
          />
        </div>
      ))}
      {error && (
        <p className="chip chip-bad" role="alert" style={{ whiteSpace: "normal" }}>
          {error}
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!sucia || guardando} onClick={guardar}>
          {guardando ? "Guardando…" : "Guardar ficha"}
        </button>
        {sucia && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={guardando}
            onClick={() => {
              setFicha(original);
              setError(null);
            }}
          >
            Descartar cambios
          </button>
        )}
      </div>
    </article>
  );
}
