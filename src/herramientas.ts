import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

/**
 * Herramientas de ejemplo, definidas una sola vez: esquema Zod (validación),
 * JSON Schema (para la API) e implementación. Son deterministas para poder testearlas.
 */
export interface Herramienta<S extends z.ZodType = z.ZodType> {
  nombre: string;
  descripcion: string;
  esquema: S;
  ejecutar: (input: z.infer<S>) => Promise<string> | string;
}

export const definir = <S extends z.ZodType>(h: Herramienta<S>): Herramienta<S> => h;

/** Convierte una herramienta al formato `tools` de la API (strict: el input siempre valida). */
export function aTool(h: Herramienta): Anthropic.Beta.BetaTool {
  const { $schema: _ignorado, ...schema } = z.toJSONSchema(h.esquema) as Record<string, unknown>;
  return {
    name: h.nombre,
    description: h.descripcion,
    input_schema: schema as Anthropic.Beta.BetaTool.InputSchema,
    strict: true,
  };
}

// --- Calculadora: parser descendente recursivo, sin eval ---------------------

export function evaluarExpresion(expr: string): number {
  const tokens = expr.match(/\d+(?:\.\d+)?|[-+*/^()]/g) ?? [];
  if (tokens.join("") !== expr.replace(/\s+/g, "")) throw new Error(`Caracteres no válidos en: ${expr}`);
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];

  const primario = (): number => {
    const t = next();
    if (t === "(") {
      const v = suma();
      if (next() !== ")") throw new Error("Falta ')'");
      return v;
    }
    if (t === "-") return -primario();
    if (t === undefined || Number.isNaN(Number(t))) throw new Error(`Token inesperado: ${t ?? "fin"}`);
    return Number(t);
  };
  const potencia = (): number => {
    const base = primario();
    if (peek() === "^") {
      next();
      return base ** potencia();
    }
    return base;
  };
  const producto = (): number => {
    let v = potencia();
    while (peek() === "*" || peek() === "/") {
      const op = next();
      const d = potencia();
      if (op === "/" && d === 0) throw new Error("División por cero");
      v = op === "*" ? v * d : v / d;
    }
    return v;
  };
  const suma = (): number => {
    let v = producto();
    while (peek() === "+" || peek() === "-") v = next() === "+" ? v + producto() : v - producto();
    return v;
  };

  const resultado = suma();
  if (i !== tokens.length) throw new Error(`Sobra entrada a partir de: ${tokens.slice(i).join("")}`);
  return resultado;
}

export const calculadora = definir({
  nombre: "calculadora",
  descripcion:
    "Evalúa una expresión aritmética con + - * / ^ y paréntesis. Úsala para cualquier cálculo en lugar de calcular de cabeza.",
  esquema: z.object({ expresion: z.string().describe("Por ejemplo: (3 + 4) * 2 ^ 3") }),
  ejecutar: ({ expresion }) => String(evaluarExpresion(expresion)),
});

// --- Conversor de divisas con tipos fijos (simulado) -------------------------

const TIPOS_EUR = { EUR: 1, USD: 1.08, GBP: 0.85, JPY: 162.4, MXN: 19.7 } as const;
const Divisa = z.enum(Object.keys(TIPOS_EUR) as [keyof typeof TIPOS_EUR, ...(keyof typeof TIPOS_EUR)[]]);

export const conversorDivisas = definir({
  nombre: "convertir_divisa",
  descripcion: `Convierte un importe entre divisas con tipos de cambio fijos de ejemplo. Divisas: ${Object.keys(TIPOS_EUR).join(", ")}.`,
  esquema: z.object({ importe: z.number(), desde: Divisa, hacia: Divisa }),
  ejecutar: ({ importe, desde, hacia }) => {
    const res = (importe / TIPOS_EUR[desde]) * TIPOS_EUR[hacia];
    return `${importe} ${desde} = ${res.toFixed(2)} ${hacia}`;
  },
});

// --- Inventario en memoria -----------------------------------------------------

export const INVENTARIO = new Map<string, { stock: number; precio: number }>([
  ["teclado", { stock: 12, precio: 79.9 }],
  ["raton", { stock: 0, precio: 24.5 }],
  ["monitor", { stock: 4, precio: 289 }],
]);

export const consultarInventario = definir({
  nombre: "consultar_inventario",
  descripcion: "Devuelve stock y precio (EUR) de un producto del inventario. Productos en minúsculas y sin tildes.",
  esquema: z.object({ producto: z.string() }),
  ejecutar: ({ producto }) => {
    const item = INVENTARIO.get(producto.toLowerCase());
    if (!item) throw new Error(`Producto no encontrado: ${producto}. Disponibles: ${[...INVENTARIO.keys()].join(", ")}`);
    return JSON.stringify({ producto, ...item });
  },
});

export const HERRAMIENTAS: Herramienta[] = [calculadora, conversorDivisas, consultarInventario];
