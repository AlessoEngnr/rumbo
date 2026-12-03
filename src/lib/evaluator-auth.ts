import { createHmac, timingSafeEqual } from "node:crypto";

export const EVALUATOR_COOKIE = "rumbo_evaluator_session";

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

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
  const issuedAt = Date.now().toString();

  const signature = createHmac("sha256", secret)
    .update(`rumbo-evaluator-session:${issuedAt}`)
    .digest("hex");

  return `${issuedAt}.${signature}`;
}

export function isEvaluatorSessionValid(token?: string): boolean {
  if (!token) {
    return false;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return false;
  }

  const [issuedAtString, signature] = parts;
  const issuedAt = Number(issuedAtString);

  if (
    !/^\d+$/.test(issuedAtString) ||
    !Number.isSafeInteger(issuedAt) ||
    signature.length !== 64
  ) {
    return false;
  }

  const age = Date.now() - issuedAt;

  if (age < 0 || age > SESSION_DURATION_MS) {
    return false;
  }

  const secret = getRequiredEnv("EVALUATOR_SESSION_SECRET");

  const expectedSignature = createHmac("sha256", secret)
    .update(`rumbo-evaluator-session:${issuedAtString}`)
    .digest("hex");

  return safeCompare(signature, expectedSignature);
}
