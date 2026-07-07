import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test } from "vitest";
import type { CrearMensaje } from "../src/01-bucle-manual.js";
import { conLimite, orquestar } from "../src/05-multi-agente.js";
import { respuesta } from "./fake.js";

const plan = {
  objetivo: "Comparar runtimes",
  subtareas: [
    { id: "st1", titulo: "Rendimiento", instrucciones: "Compara rendimiento" },
    { id: "st2", titulo: "Ecosistema", instrucciones: "Compara ecosistema" },
    { id: "st3", titulo: "Coste", instrucciones: "Compara coste" },
  ],
};

/** Responde según el rol de la petición (planificador, worker o sintetizador). */
function clientePorRol(fallarWorker?: string) {
  const peticiones: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const crear: CrearMensaje = async (p) => {
    peticiones.push(p);
    const sistema = String(p.system);
    if (sistema.startsWith("Eres un planificador")) return respuesta("end_turn", [{ type: "text", text: JSON.stringify(plan) }]);
    if (sistema.startsWith("Integras")) return respuesta("end_turn", [{ type: "text", text: "Informe final" }]);
    const contenido = String(p.messages[0]!.content);
    if (fallarWorker && contenido.includes(fallarWorker)) throw new Error("timeout");
    return respuesta("end_turn", [{ type: "text", text: `Resultado de ${contenido.split("\n")[0]}` }]);
  };
  return { crear, peticiones };
}

describe("orquestador multi-agente", () => {
  test("planifica, reparte en workers baratos y sintetiza", async () => {
    const { crear, peticiones } = clientePorRol();
    const traza = await orquestar(crear, "Compara Java, Nest.js y Go");

    expect(traza.plan.subtareas).toHaveLength(3);
    expect(traza.resultados.map((r) => r.salida)).toEqual([
      "Resultado de # Rendimiento",
      "Resultado de # Ecosistema",
      "Resultado de # Coste",
    ]);
    expect(traza.respuesta).toBe("Informe final");

    const modelos = peticiones.map((p) => p.model);
    expect(modelos[0]).toBe("claude-opus-5-5");
    expect(modelos.slice(1, 4)).toEqual(["claude-haiku-5-5", "claude-haiku-5-5", "claude-haiku-5-5"]);
    expect(modelos[4]).toBe("claude-opus-5-5");

    // El planificador pide salida estructurada; los workers no llevan fallbacks (no aplican a Haiku)
    expect(peticiones[0]!.output_config?.format).toMatchObject({ type: "json_schema" });
    expect(peticiones[1]).not.toHaveProperty("fallbacks");

    // El sintetizador recibe todos los informes
    expect(String(peticiones[4]!.messages[0]!.content)).toContain('<informe id="st3"');
  });

  test("un worker que falla no tumba la orquestación", async () => {
    const { crear, peticiones } = clientePorRol("Ecosistema");
    const traza = await orquestar(crear, "x");
    expect(traza.resultados.map((r) => r.ok)).toEqual([true, false, true]);
    expect(String(peticiones.at(-1)!.messages[0]!.content)).toContain('estado="fallido"');
  });

  test("conLimite respeta la concurrencia y el orden", async () => {
    let activas = 0;
    let max = 0;
    const r = await conLimite([30, 10, 20, 5, 15], 2, async (ms) => {
      max = Math.max(max, ++activas);
      await new Promise((res) => setTimeout(res, ms));
      activas--;
      return ms * 2;
    });
    expect(r).toEqual([60, 20, 40, 10, 30]);
    expect(max).toBe(2);
  });
});
