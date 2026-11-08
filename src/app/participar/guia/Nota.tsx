"use client";

// Una nota de «Lo que sé de ti». La misma nota se ve en la izquierda y en el lienzo, y se
// edita en cualquiera de los dos: el texto y, si tiene valor, el valor (editar_nota).
import { memo, useEffect, useRef, useState } from "react";
import type { NotaVista } from "@/lib/guia-estado";
import { ETIQUETA_LUGAR, ETIQUETA_REACCION, OPCIONES_EJE } from "@/lib/guia-textos";
import { MAX_RESUMEN_NOTA, type Eje } from "@/lib/guia-tipos";
import { useEditandoEsta, useGuia, useNueva, useOcupado } from "./contexto";

type Opcion = { valor: string; texto: string; tono: "sube" | "baja" | "cero" };

const TONO_LUGAR: Record<string, Opcion["tono"]> = { me_animo: "sube", lo_pensaria: "cero", no_me_iria: "baja" };
const TONO_REACCION: Record<string, Opcion["tono"]> = { entusiasma: "sube", aceptaria: "cero", desanimaria: "baja" };

/** Valores posibles de la nota (null si solo tiene texto). */
export function opcionesDe(n: Pick<NotaVista, "tipo" | "eje">): Opcion[] | null {
  if (n.tipo === "lugar") return Object.entries(ETIQUETA_LUGAR).map(([valor, texto]) => ({ valor, texto, tono: TONO_LUGAR[valor] }));
  if (n.tipo === "reaccion") {
    return Object.entries(ETIQUETA_REACCION).map(([valor, texto]) => ({ valor, texto, tono: TONO_REACCION[valor] }));
  }
  if (n.tipo === "eje" && n.eje && n.eje in OPCIONES_EJE) {
    return Object.entries(OPCIONES_EJE[n.eje as Eje]).map(([valor, op]) => ({ valor, texto: op.texto, tono: "cero" }));
  }
  return null;
}

export function ValorPill({ nota }: { nota: NotaVista }) {
  const op = opcionesDe(nota)?.find((o) => o.valor === nota.valor);
  if (!op) return null;
  return <span className={`gu-pill ${op.tono}`}>{op.texto}</span>;
}

function Nota({
  nota,
  ctx,
  objeto,
  vacio,
}: {
  nota: NotaVista;
  ctx: "rail" | "lienzo";
  /** Sobre qué es la nota («Lima · ≈ 11 h por carretera»); se omite si el lienzo ya lo dice. */
  objeto?: string;
  /** Texto cuando la nota aún no tiene resumen (una reacción sin porqué). */
  vacio?: string;
}) {
  const { setEditando, ejecutar } = useGuia();
  const abierto = useEditandoEsta(nota.id, ctx);
  const nueva = useNueva(nota.id);
  const clave = `nota:${nota.id}`;
  const ocupado = useOcupado(clave);
  const corregida = nota.origen === "participante";

  return (
    <div className={`gu-nota${nueva ? " nueva" : ""}`}>
      <div className="gu-nota-cab">
        <span className="gu-nota-obj">{objeto}</span>
        <span className={`gu-origen${corregida ? " tu" : ""}`}>{corregida ? "Lo corregiste" : "Lo entendió Rumbo"}</span>
      </div>
      <ValorPill nota={nota} />
      {abierto ? (
        <Editor
          nota={nota}
          ctx={ctx}
          ocupado={ocupado}
          onCancelar={() => setEditando(null)}
          onGuardar={async (cambios) => {
            if (!Object.keys(cambios).length) {
              setEditando(null);
              return;
            }
            const ok = await ejecutar({ tipo: "editar_nota", nota_id: nota.id, ...cambios }, clave);
            if (ok) setEditando(null);
          }}
        />
      ) : (
        <>
          <div className="gu-nota-res">{nota.resumen?.trim() ? nota.resumen : <span className="gu-vacio-txt">{vacio ?? "Sin texto todavía"}</span>}</div>
          {nota.cita && !corregida && <div className="gu-nota-cita">«{nota.cita}»</div>}
          <div>
            <button
              type="button"
              className="gu-lapiz"
              onClick={() => setEditando({ id: nota.id, ctx })}
              aria-label={`Editar${objeto ? `: ${objeto}` : " esta nota"}`}
            >
              Editar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Cada nota se redibuja solo si cambia ella, se abre su editor o se resalta. */
export default memo(Nota);

function Editor({
  nota,
  ctx,
  ocupado,
  onCancelar,
  onGuardar,
}: {
  nota: NotaVista;
  ctx: string;
  ocupado: boolean;
  onCancelar: () => void;
  onGuardar: (cambios: { resumen?: string; valor?: string }) => void;
}) {
  const opciones = opcionesDe(nota);
  const [texto, setTexto] = useState(nota.resumen ?? "");
  const [valor, setValor] = useState(nota.valor ?? opciones?.[0]?.valor ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = `ed-${ctx}-${nota.id}`;

  // Al abrir el editor, el foco va al campo de texto.
  useEffect(() => {
    ref.current?.focus();
  }, []);

  const guardar = () => {
    const limpio = texto.trim().replace(/\s+/g, " ");
    const cambios: { resumen?: string; valor?: string } = {};
    if (limpio && limpio !== (nota.resumen ?? "")) cambios.resumen = limpio;
    if (opciones && valor && valor !== nota.valor) cambios.valor = valor;
    onGuardar(cambios);
  };

  return (
    <form
      className="gu-editor"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancelar();
      }}
    >
      {opciones && (
        <>
          <label className="sr" htmlFor={`${id}-v`}>
            Valor de la nota
          </label>
          <select id={`${id}-v`} value={valor} onChange={(e) => setValor(e.target.value)}>
            {opciones.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.texto}
              </option>
            ))}
          </select>
        </>
      )}
      <label className="sr" htmlFor={`${id}-t`}>
        Texto de la nota
      </label>
      <textarea ref={ref} id={`${id}-t`} value={texto} maxLength={MAX_RESUMEN_NOTA} onChange={(e) => setTexto(e.target.value)} />
      <div className="gu-editor-pie">
        <span className="gu-cuenta" aria-hidden="true">
          {texto.length}/{MAX_RESUMEN_NOTA}
        </span>
        <button type="button" className="gu-btn mini" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className="gu-btn mini prim" aria-busy={ocupado || undefined} aria-disabled={ocupado || undefined}>
          {ocupado ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}
