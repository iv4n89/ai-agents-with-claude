/**
 * 05 · Orquestación multi-agente (patrón orquestador → workers → sintetizador).
 *
 *   1. Planificador (modelo principal): descompone la tarea en sub-tareas
 *      independientes, con salida estructurada validada por Zod.
 *   2. Workers (modelo barato): resuelven cada sub-tarea en paralelo, con
 *      concurrencia limitada y sin ver el trabajo de los demás.
 *   3. Sintetizador (modelo principal): integra los resultados en una respuesta.
 *
 * Cada worker empieza con un contexto limpio: solo recibe sus instrucciones, lo
 * que mantiene los prompts pequeños y permite usar un modelo más barato.
 */
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import type { CrearMensaje } from "./01-bucle-manual.js";
import { crearCliente, FALLBACK, MODELO, MODELO_WORKER, RechazoError, textoDe } from "./config.js";

export const Plan = z.object({
  objetivo: z.string().describe("Reformulación breve del objetivo"),
  subtareas: z
    .array(
      z.object({
        id: z.string().describe("Identificador corto, p. ej. 'st1'"),
        titulo: z.string(),
        instrucciones: z.string().describe("Instrucciones autocontenidas para un agente que no ve el resto"),
      }),
    )
    .describe("Entre 2 y 5 sub-tareas independientes entre sí"),
});
export type Plan = z.infer<typeof Plan>;

export interface ResultadoSubtarea {
  id: string;
  titulo: string;
  salida: string;
  ok: boolean;
}

export interface Traza {
  plan: Plan;
  resultados: ResultadoSubtarea[];
  respuesta: string;
}

/** Ejecuta funciones async con un máximo de `n` en vuelo, conservando el orden. */
export async function conLimite<T, R>(items: readonly T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const resultados = new Array<R>(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      resultados[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, trabajador));
  return resultados;
}

async function planificar(crear: CrearMensaje, tarea: string): Promise<Plan> {
  const r = await crear({
    model: MODELO,
    max_tokens: 16000,
    output_config: { effort: "high", format: betaZodOutputFormat(Plan) },
    system:
      "Eres un planificador. Descompón la tarea en sub-tareas que se puedan resolver en paralelo, " +
      "sin dependencias entre ellas. No resuelvas la tarea tú.",
    messages: [{ role: "user", content: tarea }],
    ...FALLBACK,
  });
  if (r.stop_reason === "refusal") throw new RechazoError(r.stop_details?.category);
  const plan = Plan.parse(JSON.parse(textoDe(r)));
  if (plan.subtareas.length === 0) throw new Error("El plan no tiene sub-tareas");
  return { ...plan, subtareas: plan.subtareas.slice(0, 5) };
}

async function ejecutarWorker(crear: CrearMensaje, st: Plan["subtareas"][number]): Promise<ResultadoSubtarea> {
  try {
    const r = await crear({
      model: MODELO_WORKER,
      max_tokens: 8000,
      output_config: { effort: "low" },
      system: "Resuelves una sub-tarea concreta de un trabajo mayor. Sé preciso y conciso (máx. 200 palabras). Responde en español.",
      messages: [{ role: "user", content: `# ${st.titulo}\n\n${st.instrucciones}` }],
    });
    if (r.stop_reason === "refusal") return { id: st.id, titulo: st.titulo, salida: "(rechazada por el modelo)", ok: false };
    return { id: st.id, titulo: st.titulo, salida: textoDe(r), ok: true };
  } catch (e) {
    return { id: st.id, titulo: st.titulo, salida: `(error: ${e instanceof Error ? e.message : String(e)})`, ok: false };
  }
}

async function sintetizar(crear: CrearMensaje, tarea: string, resultados: ResultadoSubtarea[]): Promise<string> {
  const informes = resultados
    .map((r) => `<informe id="${r.id}" titulo="${r.titulo}" estado="${r.ok ? "ok" : "fallido"}">\n${r.salida}\n</informe>`)
    .join("\n\n");
  const r = await crear({
    model: MODELO,
    max_tokens: 16000,
    output_config: { effort: "medium" },
    system:
      "Integras los informes de varios agentes en una respuesta final coherente en español. " +
      "Elimina redundancias, resuelve contradicciones y señala qué partes fallaron, si alguna.",
    messages: [{ role: "user", content: `Tarea original:\n${tarea}\n\nInformes:\n${informes}` }],
    ...FALLBACK,
  });
  if (r.stop_reason === "refusal") throw new RechazoError(r.stop_details?.category);
  return textoDe(r);
}

export async function orquestar(
  crear: CrearMensaje,
  tarea: string,
  { concurrencia = 3, onEvento }: { concurrencia?: number; onEvento?: (e: string) => void } = {},
): Promise<Traza> {
  const plan = await planificar(crear, tarea);
  onEvento?.(`Plan: ${plan.subtareas.map((s) => s.titulo).join(" | ")}`);

  const resultados = await conLimite(plan.subtareas, concurrencia, async (st) => {
    const r = await ejecutarWorker(crear, st);
    onEvento?.(`${r.ok ? "✓" : "✗"} ${st.titulo}`);
    return r;
  });

  return { plan, resultados, respuesta: await sintetizar(crear, tarea, resultados) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const cliente = crearCliente();
  const tarea =
    process.argv.slice(2).join(" ") ||
    "Prepara una comparativa para elegir backend de un nuevo microservicio: Java 21 con Spring Boot, Node.js con Nest.js y Go. " +
      "Cubre rendimiento y concurrencia, ecosistema, curva de aprendizaje para un equipo fullstack TypeScript y coste de operación.";
  const traza = await orquestar((p) => cliente.beta.messages.create(p), tarea, { onEvento: (e) => console.log(e) });
  console.log(`\n${traza.respuesta}`);
}
