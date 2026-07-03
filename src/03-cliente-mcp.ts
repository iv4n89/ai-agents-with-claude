/**
 * 03 · Cliente MCP + Claude: arranca el servidor de notas como subproceso,
 * descubre sus herramientas y se las pasa al Tool Runner con `mcpTools`.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { mcpTools, type MCPCallToolResultLike, type MCPClientLike } from "@anthropic-ai/sdk/helpers/beta/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { pathToFileURL } from "node:url";
import { crearCliente, FALLBACK, MODELO, textoDe } from "./config.js";

/**
 * `Client.callTool` también tipa el formato antiguo `{ toolResult }` (protocolo 2024-10-07).
 * Este adaptador lo descarta para que encaje con lo que espera `mcpTools`.
 */
export function adaptarCliente(mcp: Client): MCPClientLike {
  return {
    async callTool(params) {
      const r = await mcp.callTool(params);
      if (!("content" in r)) throw new Error("El servidor MCP devolvió un resultado en formato antiguo");
      return r as MCPCallToolResultLike;
    },
  };
}

export async function agenteConMcp(cliente: Anthropic, mcp: Client, pregunta: string) {
  const { tools } = await mcp.listTools();
  return cliente.beta.messages.toolRunner({
    model: MODELO,
    max_tokens: 16000,
    output_config: { effort: "medium" },
    system: "Gestionas las notas del usuario con las herramientas disponibles. Responde en español.",
    tools: mcpTools(tools, adaptarCliente(mcp)),
    messages: [{ role: "user", content: pregunta }],
    max_iterations: 10,
    ...FALLBACK,
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const mcp = new Client({ name: "cliente-formacion", version: "1.0.0" });
  await mcp.connect(new StdioClientTransport({ command: "npx", args: ["tsx", "src/03-servidor-mcp.ts"] }));
  try {
    const pregunta =
      process.argv.slice(2).join(" ") ||
      "Crea dos notas con la etiqueta 'curso': una sobre virtual threads en Java y otra sobre branded types en TypeScript. Después lístalas.";
    const final = await agenteConMcp(crearCliente(), mcp, pregunta);
    console.log(textoDe(final));
  } finally {
    await mcp.close();
  }
}
