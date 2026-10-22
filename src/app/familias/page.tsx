import type { Metadata } from 'next';
import { listarFamilias, fichaCompleta, enlaceValido, type Familia } from '@/lib/familias';
import styles from './familias.module.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Familias de carreras · Rumbo',
  description: 'Fichas de las 8 familias de carreras: qué se hace, cursos típicos y dónde se trabaja.',
};

export default async function FamiliasPage() {
  let familias: Familia[] = [];
  let error: string | null = null;
  try {
    familias = await listarFamilias();
  } catch (e) {
    error = e instanceof Error ? e.message : 'Error desconocido';
  }

  return (
    <main className={styles.main}>
      <h1>Familias de carreras</h1>
      <p className={styles.intro}>
        Ocho grandes grupos para entender qué estudiar y en qué se trabaja.
      </p>

      {error && <p className={styles.error}>No se pudieron cargar las fichas: {error}</p>}

      <div className={styles.grid}>
        {familias.map((f) => (
          <article key={f.id} className={styles.card}>
            <h2>{f.nombre}</h2>
            {fichaCompleta(f) ? (
              <>
                <h3>Qué se hace</h3>
                <p>{f.que_se_hace}</p>
                <h3>Cursos típicos</h3>
                <p>{f.cursos_tipicos}</p>
                <h3>Dónde se trabaja</h3>
                <p>{f.donde_se_trabaja}</p>
                {enlaceValido(f.enlace_ponte) && (
                  <a href={f.enlace_ponte} target="_blank" rel="noopener noreferrer">
                    Ver más en Ponte en Carrera
                  </a>
                )}
              </>
            ) : (
              <p className={styles.pendiente}>Ficha pendiente de completar.</p>
            )}
          </article>
        ))}
      </div>
    </main>
  );
}
