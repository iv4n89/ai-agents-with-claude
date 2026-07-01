import { describe, expect, test } from "vitest";
import { ejecutarAgente } from "../src/01-bucle-manual.js";
import { RechazoError } from "../src/config.js";
import { clienteFalso, respuesta } from "./fake.js";

describe("bucle agéntico manual", () => {
  test("ejecuta herramientas en paralelo y devuelve todos los resultados en un mensaje", async () => {
    const { crear, peticiones } = clienteFalso([
      respuesta("tool_use", [
        { type: "text", text: "Consulto el stock." },
        { type: "tool_use", id: "t1", name: "consultar_inventario", input: { producto: "teclado" } },
        { type: "tool_use", id: "t2", name: "consultar_inventario", input: { producto: "tablet" } },
      ]),
      respuesta("tool_use", [{ type: "tool_use", id: "t3", name: "calculadora", input: { expresion: "3 * 79.9" } }]),
      respuesta("end_turn", [{ type: "text", text: "Total: 239,70 €" }]),
    ]);

    const pasos: string[] = [];
    const r = await ejecutarAgente(crear, "¿Cuánto cuestan 3 teclados?", {
      onPaso: (p) => pasos.push(`${p.herramienta}:${p.error ? "error" : "ok"}`),
    });

    expect(r.respuesta).toBe("Total: 239,70 €");
    expect(r.iteraciones).toBe(3);
    // Las llamadas de una misma iteración corren en paralelo: el orden de finalización no está garantizado
    expect(pasos.slice(0, 2).sort()).toEqual(["consultar_inventario:error", "consultar_inventario:ok"]);
    expect(pasos[2]).toBe("calculadora:ok");

    // Segunda petición: assistant con tool_use + un único user con los dos tool_result
    const segunda = peticiones[1]!;
    const ultimo = segunda.messages.at(-1)!;
    expect(ultimo.role).toBe("user");
    expect(ultimo.content).toHaveLength(2);
    expect(ultimo.content).toMatchObject([
      { type: "tool_result", tool_use_id: "t1", is_error: false },
      { type: "tool_result", tool_use_id: "t2", is_error: true },
    ]);

    // Configuración de cada petición
    expect(segunda).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default" });
    expect(segunda.tools?.map((t) => ("name" in t ? t.name : ""))).toContain("calculadora");
  });

  test("input inválido se devuelve como error al modelo, no rompe el bucle", async () => {
    const { crear, peticiones } = clienteFalso([
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "calculadora", input: { expr: 1 } }]),
      respuesta("end_turn", [{ type: "text", text: "ok" }]),
    ]);
    await ejecutarAgente(crear, "x");
    expect(peticiones[1]!.messages.at(-1)!.content).toMatchObject([{ type: "tool_result", is_error: true }]);
  });

  test("rechazo y límite de iteraciones", async () => {
    const rechazo = respuesta("refusal", []);
    (rechazo as { stop_details?: unknown }).stop_details = { type: "refusal", category: "cyber" };
    await expect(ejecutarAgente(clienteFalso([rechazo]).crear, "x")).rejects.toBeInstanceOf(RechazoError);

    const infinito = Array.from({ length: 3 }, (_, i) =>
      respuesta("tool_use", [{ type: "tool_use", id: `t${i}`, name: "calculadora", input: { expresion: "1+1" } }]),
    );
    await expect(ejecutarAgente(clienteFalso(infinito).crear, "x", { maxIteraciones: 3 })).rejects.toThrow(
      "no terminó en 3",
    );
  });
});
