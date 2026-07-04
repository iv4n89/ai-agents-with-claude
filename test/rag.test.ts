import { describe, expect, test } from "vitest";
import { cargarIndice, citas, herramientaBusqueda, preguntarDocs } from "../src/04-rag.js";
import { fragmentarMarkdown, IndiceBM25, tokenizar } from "../src/bm25.js";
import { clienteFalso, respuesta } from "./fake.js";

describe("BM25", () => {
  test("tokeniza sin tildes, stopwords ni plurales", () => {
    expect(tokenizar("Los pagos están fallando")).toEqual(["pago", "estan", "fallando"]);
  });

  test("fragmenta por secciones", () => {
    const f = fragmentarMarkdown("doc", "# Título\n\n## Uno\ntexto 1\n\n## Dos\ntexto 2");
    expect(f).toEqual([
      { id: "doc#1", documento: "Título", seccion: "Uno", texto: "texto 1" },
      { id: "doc#2", documento: "Título", seccion: "Dos", texto: "texto 2" },
    ]);
  });

  test("recupera la sección relevante de los docs", async () => {
    const indice = await cargarIndice();
    expect(indice.tamano).toBe(11);
    expect(indice.buscar("pagos fallando circuit breaker", 1)[0]?.id).toBe("runbook-incidencias#2");
    expect(indice.buscar("paginación cursor tamaño máximo", 1)[0]?.id).toBe("guia-api#2");
    expect(indice.buscar("cabecera idempotency-key", 1)[0]?.id).toBe("arquitectura-pedidos#3");
    expect(indice.buscar("kubernetes helm")).toEqual([]);
  });

  test("términos raros pesan más que los comunes", () => {
    const i = new IndiceBM25().agregar([
      { id: "a", documento: "d", seccion: "", texto: "pedido pedido pedido" },
      { id: "b", documento: "d", seccion: "", texto: "pedido reembolso" },
      { id: "c", documento: "d", seccion: "", texto: "pedido envío" },
    ]);
    expect(i.buscar("pedido reembolso")[0]?.id).toBe("b");
  });
});

describe("RAG agéntico", () => {
  test("la herramienta devuelve fragmentos citables", async () => {
    const h = herramientaBusqueda(await cargarIndice());
    const salida = await h.ejecutar({ consulta: "severidad SEV1", k: 1 });
    expect(salida).toContain('id="runbook-incidencias#1"');
    expect(await h.ejecutar({ consulta: "xyzzy", k: 3 })).toBe("Sin resultados para esa consulta.");
  });

  test("el agente busca y cita", async () => {
    const { crear, peticiones } = clienteFalso([
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "buscar_documentacion", input: { consulta: "pagos fallando", k: 3 } }]),
      respuesta("end_turn", [{ type: "text", text: "Es SEV2 [runbook-incidencias#1]. Revisa el circuit breaker [runbook-incidencias#2]." }]),
    ]);
    const r = await preguntarDocs(crear, "Fallan los pagos");
    expect(citas(r.respuesta)).toEqual(["runbook-incidencias#1", "runbook-incidencias#2"]);
    const resultado = peticiones[1]!.messages.at(-1)!.content as Array<{ content: string }>;
    expect(resultado[0]!.content).toContain("payments.queue_mode");
  });
});
