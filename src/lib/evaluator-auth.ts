import { createHmac, timingSafeEqual } from "node:crypto";

export const EVALUATOR_COOKIE = "rumbo_evaluator_session";

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Falta configurar la variable de entorno ${name}`);
  }

  return value;
}

function safeCompare(valueA: string, valueB: string): boolean {
  const bufferA = Buffer.from(valueA);
  const bufferB = Buffer.from(valueB);

  if (bufferA.length !== bufferB.length) {
    return false;
  }

  return timingSafeEqual(bufferA, bufferB);
}

export function isEvaluatorPasswordValid(password: string): boolean {
  const expectedPassword = getRequiredEnv("EVALUATOR_PASSWORD");

  return safeCompare(password, expectedPassword);
}

export function createEvaluatorSessionToken(): string {
  const secret = getRequiredEnv("EVALUATOR_SESSION_SECRET");

  return createHmac("sha256", secret)
    .update("rumbo-evaluator-session")
    .digest("hex");
}

export function isEvaluatorSessionValid(token?: string): boolean {
  if (!token) {
    return false;
  }

  const expectedToken = createEvaluatorSessionToken();

  return safeCompare(token, expectedToken);
}
