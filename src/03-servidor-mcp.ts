/**
 * 03 · Servidor MCP (Model Context Protocol) con herramientas, recursos y prompts.
 *
 * Se puede usar desde cualquier cliente MCP (Claude Code, Claude Desktop...) o
 * desde el cliente de `03-cliente-mcp.ts`. Transporte: stdio.
 *
 *   claude mcp add notas -- npx tsx src/03-servidor-mcp.ts
 */
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { AlmacenNotas, type Nota } from "./notas.js";

const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });

export function crearServidorNotas(almacen = new AlmacenNotas()): McpServer {
  const server = new McpServer({ name: "notas", version: "1.0.0" });

  server.registerTool(
    "crear_nota",
    {
      title: "Crear nota",
      description: "Guarda una nota nueva con título, contenido y etiquetas opcionales.",
      inputSchema: {
        titulo: z.string().min(1),
        contenido: z.string(),
        etiquetas: z.array(z.string()).optional(),
      },
    },
    async ({ titulo, contenido, etiquetas }) => json(almacen.crear(titulo, contenido, etiquetas)),
  );

  server.registerTool(
    "listar_notas",
    {
      title: "Listar notas",
      description: "Lista las notas (id, título, etiquetas). Filtra opcionalmente por etiqueta.",
      inputSchema: { etiqueta: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ etiqueta }) => json(almacen.listar(etiqueta).map(({ id, titulo, etiquetas }) => ({ id, titulo, etiquetas }))),
  );

  server.registerTool(
    "buscar_notas",
    {
      title: "Buscar notas",
      description: "Búsqueda de texto en título y contenido de las notas.",
      inputSchema: { texto: z.string().min(1) },
      annotations: { readOnlyHint: true },
    },
    async ({ texto }) => json(almacen.buscar(texto)),
  );

  server.registerTool(
    "borrar_nota",
    {
      title: "Borrar nota",
      description: "Borra una nota por id.",
      inputSchema: { id: z.number().int() },
      annotations: { destructiveHint: true },
    },
    async ({ id }) =>
      almacen.borrar(id)
        ? json({ borrada: id })
        : { content: [{ type: "text", text: `No existe la nota ${id}` }], isError: true },
  );

  server.registerResource(
    "nota",
    new ResourceTemplate("nota://{id}", {
      list: async () => ({
        resources: almacen.listar().map((n) => ({ uri: `nota://${n.id}`, name: n.titulo, mimeType: "text/markdown" })),
      }),
    }),
    { title: "Nota", description: "Contenido de una nota en Markdown", mimeType: "text/markdown" },
    async (uri, { id }) => {
      const nota = almacen.obtener(Number(id));
      if (!nota) throw new Error(`No existe la nota ${String(id)}`);
      return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: aMarkdown(nota) }] };
    },
  );

  server.registerPrompt(
    "resumen_semanal",
    {
      title: "Resumen semanal",
      description: "Genera un resumen de las notas con una etiqueta concreta.",
      argsSchema: { etiqueta: z.string() },
    },
    ({ etiqueta }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Resume en 5 viñetas las notas con la etiqueta "${etiqueta}" y propone los siguientes pasos.\n\n` +
              almacen.listar(etiqueta).map(aMarkdown).join("\n\n---\n\n"),
          },
        },
      ],
    }),
  );

  return server;
}

function aMarkdown(n: Nota): string {
  return `# ${n.titulo}\n\n${n.contenido}\n\n_Etiquetas: ${n.etiquetas.join(", ") || "ninguna"} · ${n.creada}_`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const almacen = new AlmacenNotas();
  almacen.crear("Bienvenida", "Servidor MCP de notas en marcha.", ["sistema"]);
  await crearServidorNotas(almacen).connect(new StdioServerTransport());
  console.error("Servidor MCP 'notas' escuchando por stdio");
}
