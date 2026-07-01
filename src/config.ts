import Anthropic from "@anthropic-ai/sdk";

/** Modelo principal (razonamiento y orquestación). */
export const MODELO = "claude-opus-5-5";

/** Modelo barato y rápido para sub-tareas de los workers en el ejemplo multi-agente. */
export const MODELO_WORKER = "claude-haiku-5-5";

/**
 * Fallback del lado del servidor: si el modelo principal rechaza una petición por
 * política (`stop_reason: "refusal"`), la API la reintenta en otro modelo dentro de
 * la misma llamada. Haiku 5.5 no tiene fallback de servidor, así que solo se aplica
 * a las peticiones con MODELO.
 */
export const FALLBACK = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
} as const satisfies Pick<Anthropic.Beta.MessageCreateParams, "betas" | "fallbacks">;

/** Usa ANTHROPIC_API_KEY o el perfil de `ant auth login`. */
export const crearCliente = (): Anthropic => new Anthropic();

export function textoDe(msg: Anthropic.Beta.BetaMessage): string {
  return msg.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n");
}

export class RechazoError extends Error {
  constructor(readonly categoria: string | null | undefined) {
    super(`El modelo ha rechazado la petición (categoría: ${categoria ?? "desconocida"})`);
  }
}
