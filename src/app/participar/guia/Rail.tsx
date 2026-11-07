"use client";

// Izquierda «Lo que sé de ti» (sección 5 de docs/guia-ia.md), en este orden: Tu ranking ·
// Tu test · Dónde vives y estudiarías · Lo que te importa · Lo que te presiona · Por qué
// estas carreras · Tus reacciones.
import Radar from "@/components/Radar";
import { Letra, listaNombres } from "@/components/Participante";
import { ETIQUETA_PRESION, NOMBRE_EJE } from "@/lib/guia-textos";
import { EJES, type Eje } from "@/lib/guia-tipos";
import { notasDe, useGuia } from "./contexto";
import Nota from "./Nota";
import { Viaje } from "./Viaje";

const signo = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

export default function Rail({ onCerrar }: { onCerrar?: () => void }) {
  const { estado: e, nombreCarrera } = useGuia();
  const ejes = notasDe(e, "eje");
  const presiones = notasDe(e, "presion");
  const motivos = notasDe(e, "motivo_carrera");
  const reacciones = notasDe(e, "reaccion");
  const ordenEje = (x: { eje: string | null }) => EJES.indexOf(x.eje as Eje);

  return (
    <>
      {onCerrar && (
        <div className="gu-rail-cerrar">
          <button type="button" className="gu-btn mini" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
      )}
      <section className="gu-rail-bloque" aria-labelledby="r-rank">
        <h3 id="r-rank">Tu ranking</h3>
        <ol className="gu-rank">
          {e.ranking.slice(0, 4).map((f, i) => (
            <li key={f.id} className={i === 0 ? "top" : undefined}>
              <span className="gu-rank-pos">{i + 1}</span>
              <span>{f.nombre}</span>
              <span className={`gu-delta ${f.ajuste > 0 ? "sube" : f.ajuste < 0 ? "baja" : "cero"}`}>
                {signo(f.ajuste)}
                <span className="sr"> frente a tu test</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="gu-nota-p">Cambio respecto a tu test por tus reacciones y lo que te importa.</p>
      </section>

      <section className="gu-rail-bloque" aria-labelledby="r-test">
        <div className="gu-rail-cab">
          <h3 id="r-test">Tu test</h3>
          <div className="gu-holland">
            {e.perfil.codigo.map((d) => (
              <Letra key={d} d={d} />
            ))}
            <span className="sr">Código Holland {e.perfil.codigo.join("")}</span>
          </div>
        </div>
        <p className="small">
          <b>{e.perfil.nombre}</b>
        </p>
        <div className="gu-radar">
          <Radar valores={e.perfil.inicial} max={170} />
        </div>
        <p className="gu-nota-p">Destacas en {listaNombres(e.perfil.codigo)}. Esto no cambia.</p>
      </section>

      <section className="gu-rail-bloque" aria-labelledby="r-lugar">
        <h3 id="r-lugar">Dónde vives y estudiarías</h3>
        {e.residencia ? (
          <p className="small">
            Vives en <b>{e.residencia.provincia.nombre}</b>, {e.residencia.departamento.nombre}
          </p>
        ) : (
          <div className="gu-vacio">Aún no lo indicas.</div>
        )}
        {e.lugares.map((l) => {
          const objeto = l.nombre;
          return (
            <div key={l.codigo} className="gu-rail-lugar">
              {l.trayecto && <Viaje t={l.trayecto} compacto />}
              {l.nota ? (
                <Nota nota={l.nota} ctx="rail" objeto={objeto} />
              ) : (
                <div className="gu-nota">
                  <span className="gu-nota-obj">{objeto}</span>
                  {l.pide_lejania && <span className="gu-vacio-txt">Rumbo te preguntará cómo te sentirías</span>}
                </div>
              )}
            </div>
          );
        })}
        {e.lugares_no_sabe && <p className="gu-nota-p">Todavía no sabes dónde estudiarías.</p>}
        {e.lugares.some((l) => l.trayecto && !l.trayecto.misma_ciudad) && <p className="gu-nota-p">{e.nota_osm}.</p>}
      </section>

      <section className="gu-rail-bloque" aria-labelledby="r-importa">
        <div className="gu-rail-cab">
          <h3 id="r-importa">Lo que te importa</h3>
          <span className="gu-cuenta">{ejes.length}/6</span>
        </div>
        {ejes.length ? (
          [...ejes].sort((a, b) => ordenEje(a) - ordenEje(b)).map((n) => <Nota key={n.id} nota={n} ctx="rail" objeto={NOMBRE_EJE[n.eje as Eje]} />)
        ) : (
          <div className="gu-vacio">Aparecerá mientras conversas sobre cada carrera.</div>
        )}
      </section>

      <section className="gu-rail-bloque" aria-labelledby="r-presiona">
        <h3 id="r-presiona">Lo que te presiona</h3>
        {presiones.length ? (
          presiones.map((n) => <Nota key={n.id} nota={n} ctx="rail" objeto={ETIQUETA_PRESION[n.presion ?? ""] ?? n.presion ?? ""} />)
        ) : (
          <div className="gu-vacio">Nada anotado todavía.</div>
        )}
      </section>

      <section className="gu-rail-bloque" aria-labelledby="r-porque">
        <h3 id="r-porque">Por qué estas carreras</h3>
        {motivos.length ? (
          motivos.map((n) => <Nota key={n.id} nota={n} ctx="rail" objeto={nombreCarrera(n.carrera_id)} />)
        ) : (
          <div className="gu-vacio">Nada anotado todavía.</div>
        )}
      </section>

      <section className="gu-rail-bloque" aria-labelledby="r-reac">
        <div className="gu-rail-cab">
          <h3 id="r-reac">Tus reacciones</h3>
          <span className="gu-cuenta">{reacciones.length}</span>
        </div>
        {reacciones.length ? (
          reacciones.map((n) => (
            <Nota
              key={n.id}
              nota={n}
              ctx="rail"
              objeto={`${nombreCarrera(n.carrera_id)} · ${e.tarjetas_reaccionadas[n.tarjeta_id ?? ""]?.titulo ?? "Tarjeta"}`}
              vacio="Sin porqué todavía"
            />
          ))
        ) : (
          <div className="gu-vacio">Las verás en la fase 2.</div>
        )}
      </section>
    </>
  );
}
