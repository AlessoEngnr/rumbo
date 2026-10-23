"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  createEvaluatorSessionToken,
  EVALUATOR_COOKIE,
  isEvaluatorPasswordValid,
} from "@/lib/evaluator-auth";

export async function loginEvaluator(formData: FormData) {
  const value = formData.get("clave");
  const clave = typeof value === "string" ? value : "";

  if (!clave || !isEvaluatorPasswordValid(clave)) {
    redirect("/evaluador?error=1");
  }

  const cookieStore = await cookies();

  cookieStore.set(
    EVALUATOR_COOKIE,
    createEvaluatorSessionToken(),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 8,
    },
  );

  redirect("/evaluador");
}

export async function logoutEvaluator() {
  const cookieStore = await cookies();

  cookieStore.delete(EVALUATOR_COOKIE);

  redirect("/evaluador");
}
