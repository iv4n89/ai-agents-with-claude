/**
 * 02 · Las mismas herramientas con el Tool Runner del SDK.
 *
 * `client.beta.messages.toolRunner()` implementa el bucle del ejemplo 01:
 * valida los inputs con Zod, ejecuta `run`, devuelve los `tool_result` y
 * repite hasta que el modelo termina. Aquí además se usa streaming para
 * mostrar el texto según se genera.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { pathToFileURL } from "node:url";
import { crearCliente, FALLBACK, MODELO, RechazoError } from "./config.js";
import { HERRAMIENTAS, type Herramienta } from "./herramientas.js";

export function aRunnable(h: Herramienta) {
  return betaZodTool({
    name: h.nombre,
    description: h.descripcion,
    inputSchema: h.esquema,
    // Con streaming, el input llega mientras se genera; el runner lo valida con Zod antes de `run`.
    eager_input_streaming: true,
    // Si run lanza una excepción, el runner devuelve un tool_result con is_error: true.
    run: (input) => h.ejecutar(input),
  });
}

export async function preguntar(cliente: Anthropic, pregunta: string, escribir = (t: string) => process.stdout.write(t)) {
  const runner = cliente.beta.messages.toolRunner({
    model: MODELO,
    max_tokens: 64000,
    output_config: { effort: "medium" },
    system: "Eres un asistente de una tienda de informática. Responde en español. Usa herramientas para datos y cálculos.",
    tools: HERRAMIENTAS.map(aRunnable),
    messages: [{ role: "user", content: pregunta }],
    max_iterations: 10,
    stream: true,
    ...FALLBACK,
  });

  // Cada iteración del runner es un stream de una llamada a la API.
  for await (const stream of runner) {
    for await (const evento of stream) {
      if (evento.type === "content_block_delta" && evento.delta.type === "text_delta") escribir(evento.delta.text);
      if (evento.type === "content_block_start" && evento.content_block.type === "tool_use") {
        escribir(`\n  → ${evento.content_block.name}\n`);
      }
    }
  }

  const final = await runner.done();
  if (final.stop_reason === "refusal") throw new RechazoError(final.stop_details?.category);
  return final;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const pregunta =
    process.argv.slice(2).join(" ") || "¿Cuánto me costarían 2 monitores y un ratón en libras? ¿Hay stock de todo?";
  const final = await preguntar(crearCliente(), pregunta);
  console.log(`\n\n(stop_reason: ${final.stop_reason})`);
}
