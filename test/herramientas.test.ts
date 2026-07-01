import { describe, expect, test } from "vitest";
import { aTool, calculadora, consultarInventario, conversorDivisas, evaluarExpresion } from "../src/herramientas.js";

describe("calculadora", () => {
  test.each([
    ["1 + 2 * 3", 7],
    ["(1 + 2) * 3", 9],
    ["2 ^ 3 ^ 2", 512],
    ["-4 + 10 / 4", -1.5],
    ["3 * 79.9 + 2 * 289", 817.7],
  ])("%s = %d", (expr, esperado) => {
    expect(evaluarExpresion(expr)).toBeCloseTo(esperado);
  });

  test("rechaza código y errores", () => {
    expect(() => evaluarExpresion("process.exit()")).toThrow();
    expect(() => evaluarExpresion("1 / 0")).toThrow("División por cero");
    expect(() => evaluarExpresion("(1 + 2")).toThrow();
  });
});

describe("herramientas", () => {
  test("JSON Schema para la API", () => {
    const tool = aTool(conversorDivisas);
    expect(tool.name).toBe("convertir_divisa");
    expect(tool.strict).toBe(true);
    expect(tool.input_schema).toMatchObject({
      type: "object",
      required: ["importe", "desde", "hacia"],
      additionalProperties: false,
    });
    expect(tool.input_schema).not.toHaveProperty("$schema");
  });

  test("ejecución", async () => {
    expect(await calculadora.ejecutar({ expresion: "2+2" })).toBe("4");
    expect(await conversorDivisas.ejecutar({ importe: 100, desde: "EUR", hacia: "USD" })).toBe("100 EUR = 108.00 USD");
    expect(() => consultarInventario.ejecutar({ producto: "tablet" })).toThrow("no encontrado");
  });
});
