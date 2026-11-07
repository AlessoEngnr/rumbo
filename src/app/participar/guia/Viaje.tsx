// Tiempo de viaje estimado (sección 2.3): las horas siempre van con la palabra «estimado».
import type { TrayectoVista } from "@/lib/guia-estado";

export function Viaje({ t, desde, compacto }: { t: TrayectoVista; desde?: string; compacto?: boolean }) {
  if (t.misma_ciudad) return <span className={compacto ? "gu-viaje-c" : "gu-viaje"}>{t.horas_texto}</span>;
  if (compacto) {
    return (
      <span className="gu-viaje-c">
        {t.horas_texto} <span className="gu-estimado">· estimado</span>
      </span>
    );
  }
  return (
    <>
      <span className="gu-viaje">{t.horas_texto}</span>
      <span className="gu-estimado">
        {desde ? `desde ${desde} · ` : ""}estimado{t.km != null && !t.sin_ruta ? ` · ${Math.round(t.km)} km` : ""}
      </span>
    </>
  );
}
