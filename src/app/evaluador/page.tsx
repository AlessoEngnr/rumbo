import { cookies } from "next/headers";

import {
  EVALUATOR_COOKIE,
  isEvaluatorSessionValid,
} from "@/lib/evaluator-auth";

import { loginEvaluator, logoutEvaluator } from "./actions";
import styles from "./evaluador.module.css";

type EvaluadorPageProps = {
  searchParams: Promise<{
    error?: string | string[];
  }>;
};

export default async function EvaluadorPage({
  searchParams,
}: EvaluadorPageProps) {
  const cookieStore = await cookies();

  const sessionCookie = cookieStore.get(EVALUATOR_COOKIE);

  const authenticated = isEvaluatorSessionValid(
    sessionCookie?.value,
  );

  if (authenticated) {
    return (
      <main className={styles.container}>
        <section className={styles.card}>
          <span className={styles.badge}>Rumbo</span>

          <h1>Panel del evaluador</h1>

          <p>
            Acceso autorizado. Desde este espacio el evaluador podrá
            consultar la información correspondiente al estudio.
          </p>

          <div className={styles.success}>
            Sesión del evaluador activa
          </div>

          <form action={logoutEvaluator}>
            <button className={styles.secondaryButton} type="submit">
              Cerrar sesión
            </button>
          </form>
        </section>
      </main>
    );
  }

  const params = await searchParams;
  const hasError = params.error === "1";

  return (
    <main className={styles.container}>
      <section className={styles.card}>
        <span className={styles.badge}>Rumbo</span>

        <h1>Acceso del evaluador</h1>

        <p>
          Ingresa la clave del estudio para acceder al panel del
          evaluador.
        </p>

        <form action={loginEvaluator} className={styles.form}>
          <label htmlFor="clave">
            Clave de acceso
          </label>

          <input
            id="clave"
            name="clave"
            type="password"
            autoComplete="current-password"
            required
            placeholder="Ingresa la clave"
          />

          {hasError && (
            <p className={styles.error}>
              La clave ingresada no es correcta.
            </p>
          )}

          <button type="submit">
            Ingresar
          </button>
        </form>
      </section>
    </main>
  );
}
