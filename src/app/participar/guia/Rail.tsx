"use client";

// Izquierda «Lo que sé de ti» (sección 5 de docs/guia-ia.md), en este orden: Tu ranking ·
// Tu test · Dónde vives y estudiarías · Lo que te importa · Lo que te presiona · Por qué
// estas carreras · Tus reacciones.
import Radar from "@/components/Radar";
import { Letra, listaNombres } from "@/components/Participante";
import { ETIQUETA_PRESION, NOMBRE_EJE } from "@/lib/guia-textos";
import { EJES, type Eje } from "@/lib/guia-tipos";
import { memo } from "react";
import { notasDe, useEstado, useNombreCarrera } from "./contexto";
import Nota from "./Nota";
import { Viaje } from "./Viaje";

const signo = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

function Rail({ onCerrar }: { onCerrar?: () => void }) {
  const nombreCarrera = useNombreCarrera();
  const ranking = useEstado((e) => e.ranking);
  const perfil = useEstado((e) => e.perfil);
  const residencia = useEstado((e) => e.residencia);
  const lugares = useEstado((e) => e.lugares);
  const lugaresNoSabe = useEstado((e) => e.lugares_no_sabe);
  const notas = useEstado((e) => e.notas);
  const tarjetasReaccionadas = useEstado((e) => e.tarjetas_reaccionadas);
  const notaOsm = useEstado((e) => e.nota_osm);
  const ejes = notasDe(notas, "eje");
  const presiones = notasDe(notas, "presion");
  const motivos = notasDe(notas, "motivo_carrera");
  const reacciones = notasDe(notas, "reaccion");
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
          {ranking.slice(0, 4).map((f, i) => (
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
            {perfil.codigo.map((d) => (
              <Letra key={d} d={d} />
            ))}
            <span className="sr">Código Holland {perfil.codigo.join("")}</span>
          </div>
        </div>
        <p className="small">
          <b>{perfil.nombre}</b>
        </p>
        <div className="gu-radar">
          <Radar valores={perfil.inicial} max={170} />
        </div>
        <p className="gu-nota-p">Destacas en {listaNombres(perfil.codigo)}. Esto no cambia.</p>
      </section>

      <section className="gu-rail-bloque" aria-labelledby="r-lugar">
        <h3 id="r-lugar">Dónde vives y estudiarías</h3>
        {residencia ? (
          <p className="small">
            Vives en <b>{residencia.provincia.nombre}</b>, {residencia.departamento.nombre}
          </p>
        ) : (
          <div className="gu-vacio">Aún no lo indicas.</div>
        )}
        {lugares.map((l) => {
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
        {lugaresNoSabe && <p className="gu-nota-p">Todavía no sabes dónde estudiarías.</p>}
        {lugares.some((l) => l.trayecto && !l.trayecto.misma_ciudad) && <p className="gu-nota-p">{notaOsm}.</p>}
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
              objeto={`${nombreCarrera(n.carrera_id)} · ${tarjetasReaccionadas[n.tarjeta_id ?? ""]?.titulo ?? "Tarjeta"}`}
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

export default memo(Rail);
