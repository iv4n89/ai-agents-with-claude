/**
 * 04 · RAG agéntico: en lugar de meter siempre los documentos en el prompt, el
 * modelo decide cuándo y qué buscar con una herramienta, puede reformular la
 * consulta si no encuentra nada y debe citar los fragmentos que usa.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import { ejecutarAgente, type CrearMensaje } from "./01-bucle-manual.js";
import { fragmentarMarkdown, IndiceBM25 } from "./bm25.js";
import { crearCliente } from "./config.js";
import { definir } from "./herramientas.js";

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");

export async function cargarIndice(dir = DOCS): Promise<IndiceBM25> {
  const indice = new IndiceBM25();
  for (const fichero of (await readdir(dir)).filter((f) => f.endsWith(".md")).sort()) {
    indice.agregar(fragmentarMarkdown(path.basename(fichero, ".md"), await readFile(path.join(dir, fichero), "utf8")));
  }
  return indice;
}

export const herramientaBusqueda = (indice: IndiceBM25) =>
  definir({
    nombre: "buscar_documentacion",
    descripcion:
      "Busca en la documentación interna (arquitectura, guía de APIs, runbooks). Devuelve fragmentos con su id para citarlos. " +
      "Si no hay resultados, prueba con sinónimos o términos más concretos.",
    esquema: z.object({
      consulta: z.string().describe("Palabras clave de búsqueda"),
      k: z.number().int().min(1).max(8).describe("Número de fragmentos a devolver (3 suele bastar)"),
    }),
    ejecutar: ({ consulta, k }) => {
      const resultados = indice.buscar(consulta, k);
      if (resultados.length === 0) return "Sin resultados para esa consulta.";
      return resultados
        .map((r) => `<fragmento id="${r.id}" documento="${r.documento}" seccion="${r.seccion}">\n${r.texto}\n</fragmento>`)
        .join("\n");
    },
  });

export const SYSTEM_RAG = `Respondes preguntas sobre la documentación interna del equipo, en español.
- Busca siempre en la documentación antes de responder; puedes hacer varias búsquedas.
- Basa la respuesta solo en los fragmentos encontrados y cita cada afirmación con su id entre corchetes, por ejemplo [runbook-incidencias#2].
- Si la documentación no cubre la pregunta, dilo claramente en lugar de suponer.`;

export async function preguntarDocs(crear: CrearMensaje, pregunta: string, indice?: IndiceBM25) {
  const idx = indice ?? (await cargarIndice());
  return ejecutarAgente(crear, pregunta, { herramientas: [herramientaBusqueda(idx)], system: SYSTEM_RAG });
}

/** Extrae los ids citados en una respuesta, para comprobar que existen. */
export const citas = (texto: string): string[] => [...new Set([...texto.matchAll(/\[([\w-]+#\d+)\]/g)].map((m) => m[1]!))];

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const cliente = crearCliente();
  const pregunta =
    process.argv.slice(2).join(" ") || "Los pagos están fallando en producción. ¿Qué severidad es y qué hago?";
  const r = await preguntarDocs((p) => cliente.beta.messages.create(p), pregunta);
  console.log(r.respuesta);
  console.log("\nCitas:", citas(r.respuesta).join(", ") || "ninguna");
}
