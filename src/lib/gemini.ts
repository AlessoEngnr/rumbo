// Llamada a Gemini (sección 9 de docs/guia-ia.md). Solo en el servidor: usa GEMINI_API_KEY.
// Salida JSON con esquema (responseJsonSchema), temperature 0.3 y un timeout. No reintenta:
// el reintento con la lista de fallos lo decide quien llama (guia-servidor.ts).
//
// Variables de entorno:
//   GEMINI_API_KEY      clave de Google AI Studio (sin ella, la IA queda apagada)
//   GEMINI_MODEL        modelo (p. ej. gemini-3.5-flash)
//   GEMINI_THINKING     nivel de razonamiento: minimal (por defecto), low, medium o high
//   GEMINI_TIMEOUT_MS   timeout de cada llamada (por defecto 15000)

export type Turno = { rol: 'user' | 'model'; texto: string };

export type RespuestaGemini =
  | { ok: true; json: unknown; texto: string; ms: number; tokens: number | null }
  | { ok: false; error: string; ms: number };

export const iaConfigurada = () => !!process.env.GEMINI_API_KEY && !!process.env.GEMINI_MODEL;

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export async function llamarGemini(a: {
  sistema: string;
  turnos: Turno[];
  esquema: object;
  maxTokens?: number;
  /** Timeout de esta llamada; por defecto GEMINI_TIMEOUT_MS o 15 s. */
  timeoutMs?: number;
}): Promise<RespuestaGemini> {
  const inicio = Date.now();
  const ms = () => Date.now() - inicio;
  if (!iaConfigurada()) return { ok: false, error: 'IA no configurada', ms: 0 };
  const timeout = a.timeoutMs ?? (Number(process.env.GEMINI_TIMEOUT_MS) || 15000);
  try {
    const res = await fetch(`${URL_BASE}/${encodeURIComponent(process.env.GEMINI_MODEL!)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(timeout),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: a.sistema }] },
        contents: a.turnos.map((t) => ({ role: t.rol, parts: [{ text: t.texto }] })),
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: a.maxTokens ?? 1500,
          responseMimeType: 'application/json',
          responseJsonSchema: a.esquema,
          thinkingConfig: { thinkingLevel: process.env.GEMINI_THINKING || 'minimal' },
        },
      }),
    });
    const j = (await res.json().catch(() => null)) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      usageMetadata?: { totalTokenCount?: number };
      error?: { message?: string };
    } | null;
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${j?.error?.message ?? 'sin detalle'}`.slice(0, 300), ms: ms() };
    const cand = j?.candidates?.[0];
    const texto = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!texto) return { ok: false, error: `respuesta vacía (${cand?.finishReason ?? 'sin candidato'})`, ms: ms() };
    try {
      return { ok: true, json: JSON.parse(texto), texto, ms: ms(), tokens: j?.usageMetadata?.totalTokenCount ?? null };
    } catch {
      return { ok: false, error: `JSON inválido (${cand?.finishReason ?? ''})`, ms: ms() };
    }
  } catch (e) {
    const nombre = e instanceof Error ? e.name : '';
    return { ok: false, error: nombre === 'TimeoutError' ? `timeout de ${timeout} ms` : `sin conexión: ${String(e).slice(0, 200)}`, ms: ms() };
  }
}
