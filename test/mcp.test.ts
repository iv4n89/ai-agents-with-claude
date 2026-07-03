import { mcpTools } from "@anthropic-ai/sdk/helpers/beta/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { adaptarCliente } from "../src/03-cliente-mcp.js";
import { crearServidorNotas } from "../src/03-servidor-mcp.js";
import { AlmacenNotas } from "../src/notas.js";

describe("servidor MCP de notas", () => {
  let cliente: Client;
  let almacen: AlmacenNotas;

  beforeEach(async () => {
    almacen = new AlmacenNotas(() => new Date("2026-06-15T10:00:00Z"));
    const [transporteCliente, transporteServidor] = InMemoryTransport.createLinkedPair();
    await crearServidorNotas(almacen).connect(transporteServidor);
    cliente = new Client({ name: "test", version: "1.0.0" });
    await cliente.connect(transporteCliente);
  });

  afterEach(() => cliente.close());

  const texto = (r: Awaited<ReturnType<Client["callTool"]>>) => (r.content as Array<{ text: string }>)[0]!.text;

  test("expone herramientas, recursos y prompts", async () => {
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["borrar_nota", "buscar_notas", "crear_nota", "listar_notas"]);
    expect(tools.find((t) => t.name === "listar_notas")?.annotations?.readOnlyHint).toBe(true);
    const { prompts } = await cliente.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(["resumen_semanal"]);
  });

  test("crear, buscar y leer como recurso", async () => {
    await cliente.callTool({ name: "crear_nota", arguments: { titulo: "Virtual threads", contenido: "Evitar pinning", etiquetas: ["Java"] } });
    const busqueda = JSON.parse(texto(await cliente.callTool({ name: "buscar_notas", arguments: { texto: "pinning" } })));
    expect(busqueda).toHaveLength(1);
    expect(busqueda[0]).toMatchObject({ id: 1, etiquetas: ["java"] });

    const recurso = await cliente.readResource({ uri: "nota://1" });
    expect(recurso.contents[0]).toMatchObject({ mimeType: "text/markdown" });
    expect((recurso.contents[0] as { text: string }).text).toContain("# Virtual threads");
  });

  test("errores de herramienta y validación", async () => {
    const r = await cliente.callTool({ name: "borrar_nota", arguments: { id: 99 } });
    expect(r.isError).toBe(true);
    const invalido = await cliente.callTool({ name: "crear_nota", arguments: { titulo: "" } });
    expect(invalido.isError).toBe(true);
  });

  test("mcpTools adapta las herramientas MCP al Tool Runner", async () => {
    const { tools } = await cliente.listTools();
    const runnables = mcpTools(tools, adaptarCliente(cliente));
    const crear = runnables.find((t) => t.name === "crear_nota")!;
    expect("input_schema" in crear && crear.input_schema).toMatchObject({ type: "object", required: ["titulo", "contenido"] });
    await crear.run({ titulo: "Desde runner", contenido: "ok" });
    expect(almacen.listar().map((n) => n.titulo)).toEqual(["Desde runner"]);
  });
});
