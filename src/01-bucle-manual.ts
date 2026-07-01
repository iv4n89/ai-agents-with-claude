/**
 * 01 · Bucle agéntico escrito a mano sobre la Messages API.
 *
 * El objetivo es entender qué hace por debajo un framework de agentes:
 *   1. Enviar la conversación + definiciones de herramientas.
 *   2. Si el modelo pide herramientas (`stop_reason: "tool_use"`), ejecutarlas
 *      (en paralelo) y devolver TODOS los resultados en un único mensaje `user`.
 *   3. Repetir hasta `end_turn`, controlando `pause_turn`, `max_tokens` y `refusal`.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { pathToFileURL } from "node:url";
import { crearCliente, FALLBACK, MODELO, RechazoError, textoDe } from "./config.js";
import { aTool, HERRAMIENTAS, type Herramienta } from "./herramientas.js";

type Params = Anthropic.Beta.MessageCreateParamsNonStreaming;
export type CrearMensaje = (params: Params) => Promise<Anthropic.Beta.BetaMessage>;

export interface OpcionesAgente {
  herramientas?: Herramienta[];
  system?: string;
  maxIteraciones?: number;
  onPaso?: (paso: { iteracion: number; herramienta: string; input: unknown; resultado: string; error: boolean }) => void;
}

export interface ResultadoAgente {
  respuesta: string;
  iteraciones: number;
  mensajes: Anthropic.Beta.BetaMessageParam[];
  uso: { input: number; output: number };
}

const SYSTEM_POR_DEFECTO =
  "Eres un asistente de una tienda de informática. Responde en español, de forma breve. " +
  "Usa las herramientas para cualquier dato o cálculo; no inventes cifras.";

export async function ejecutarAgente(
  crear: CrearMensaje,
  pregunta: string,
  { herramientas = HERRAMIENTAS, system = SYSTEM_POR_DEFECTO, maxIteraciones = 10, onPaso }: OpcionesAgente = {},
): Promise<ResultadoAgente> {
  const porNombre = new Map(herramientas.map((h) => [h.nombre, h]));
  const tools = herramientas.map(aTool);
  const mensajes: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: pregunta }];
  const uso = { input: 0, output: 0 };

  for (let iteracion = 1; iteracion <= maxIteraciones; iteracion++) {
    const respuesta = await crear({
      model: MODELO,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      system,
      tools,
      messages: mensajes,
      ...FALLBACK,
    });
    uso.input += respuesta.usage.input_tokens;
    uso.output += respuesta.usage.output_tokens;

    // Se guarda el contenido completo (incluidos bloques thinking), no solo el texto.
    mensajes.push({ role: "assistant", content: respuesta.content });

    switch (respuesta.stop_reason) {
      case "end_turn":
      case "stop_sequence":
        return { respuesta: textoDe(respuesta), iteraciones: iteracion, mensajes, uso };
      case "refusal":
        throw new RechazoError(respuesta.stop_details?.category);
      case "max_tokens":
        throw new Error("Respuesta truncada por max_tokens");
      case "pause_turn":
        continue; // una herramienta de servidor necesita otra vuelta: se reenvía tal cual
      case "tool_use":
        break;
      default:
        throw new Error(`stop_reason no contemplado: ${String(respuesta.stop_reason)}`);
    }

    const llamadas = respuesta.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const resultados = await Promise.all(
      llamadas.map(async (llamada): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
        const h = porNombre.get(llamada.name);
        let contenido: string;
        let esError = false;
        try {
          if (!h) throw new Error(`Herramienta desconocida: ${llamada.name}`);
          contenido = await h.ejecutar(h.esquema.parse(llamada.input));
        } catch (e) {
          contenido = e instanceof Error ? e.message : String(e);
          esError = true;
        }
        onPaso?.({ iteracion, herramienta: llamada.name, input: llamada.input, resultado: contenido, error: esError });
        return { type: "tool_result", tool_use_id: llamada.id, content: contenido, is_error: esError };
      }),
    );
    mensajes.push({ role: "user", content: resultados });
  }

  throw new Error(`El agente no terminó en ${maxIteraciones} iteraciones`);
}

// --- Ejecución desde la línea de comandos ------------------------------------

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const cliente = crearCliente();
  const pregunta =
    process.argv.slice(2).join(" ") ||
    "Quiero 3 teclados y 2 monitores. ¿Hay stock? ¿Cuánto cuesta en total en EUR y en USD?";

  const r = await ejecutarAgente((p) => cliente.beta.messages.create(p), pregunta, {
    onPaso: (p) => console.log(`  [${p.iteracion}] ${p.herramienta}(${JSON.stringify(p.input)}) → ${p.resultado}`),
  });
  console.log(`\n${r.respuesta}\n\n(${r.iteraciones} iteraciones, ${r.uso.input} tokens entrada / ${r.uso.output} salida)`);
}
