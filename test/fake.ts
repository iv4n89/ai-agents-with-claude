import type Anthropic from "@anthropic-ai/sdk";
import type { CrearMensaje } from "../src/01-bucle-manual.js";

type Bloque = Anthropic.Beta.BetaContentBlock;

/** Construye una respuesta falsa de la API con lo mínimo que usa el código. */
export function respuesta(
  stop_reason: Anthropic.Beta.BetaStopReason,
  content: Array<{ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }>,
): Anthropic.Beta.BetaMessage {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: content as unknown as Bloque[],
    stop_reason,
    usage: { input_tokens: 10, output_tokens: 5 },
  } as unknown as Anthropic.Beta.BetaMessage;
}

/** Cliente guionizado: devuelve las respuestas en orden y guarda las peticiones. */
export function clienteFalso(guion: Anthropic.Beta.BetaMessage[]) {
  const peticiones: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const crear: CrearMensaje = async (p) => {
    peticiones.push(structuredClone(p));
    const r = guion.shift();
    if (!r) throw new Error("Guion agotado");
    return r;
  };
  return { crear, peticiones };
}
