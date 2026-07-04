/**
 * Índice BM25 en memoria. Sustituye a una base de datos vectorial para que el
 * ejemplo de RAG funcione sin servicios externos; la interfaz `buscar` es la misma
 * que tendría un retriever con embeddings.
 */
export interface Fragmento {
  id: string;
  documento: string;
  seccion: string;
  texto: string;
}

export interface Resultado extends Fragmento {
  puntuacion: number;
}

const STOPWORDS = new Set(
  "a al con de del el en es la las lo los o para por que se si su un una y e u le les ha hay como mas pero sin sobre tras".split(" "),
);

export function tokenizar(texto: string): string[] {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .split(/[^\p{L}\p{N}_]+/u)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map((t) => (t.length > 4 ? t.replace(/(es|s)$/, "") : t)); // stemming mínimo de plurales
}

/** Divide un Markdown en fragmentos por encabezados de nivel 2. */
export function fragmentarMarkdown(documento: string, markdown: string): Fragmento[] {
  const titulo = /^# (.+)$/m.exec(markdown)?.[1] ?? documento;
  return markdown
    .split(/^## /m)
    .slice(1)
    .map((bloque, i) => {
      const [seccion = "", ...resto] = bloque.split("\n");
      return {
        id: `${documento}#${i + 1}`,
        documento: titulo,
        seccion: seccion.trim(),
        texto: resto.join("\n").trim(),
      };
    });
}

export class IndiceBM25 {
  private readonly docs: { frag: Fragmento; tf: Map<string, number>; largo: number }[] = [];
  private readonly df = new Map<string, number>();
  private largoMedio = 0;

  constructor(private readonly k1 = 1.2, private readonly b = 0.75) {}

  agregar(fragmentos: Fragmento[]): this {
    for (const frag of fragmentos) {
      const tokens = tokenizar(`${frag.seccion} ${frag.texto}`);
      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      this.docs.push({ frag, tf, largo: tokens.length });
    }
    this.largoMedio = this.docs.reduce((s, d) => s + d.largo, 0) / Math.max(this.docs.length, 1);
    return this;
  }

  get tamano(): number {
    return this.docs.length;
  }

  buscar(consulta: string, k = 3): Resultado[] {
    const terminos = [...new Set(tokenizar(consulta))];
    const N = this.docs.length;
    return this.docs
      .map(({ frag, tf, largo }) => {
        let puntuacion = 0;
        for (const t of terminos) {
          const f = tf.get(t);
          if (!f) continue;
          const n = this.df.get(t) ?? 0;
          const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
          puntuacion += (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * largo) / this.largoMedio));
        }
        return { ...frag, puntuacion };
      })
      .filter((r) => r.puntuacion > 0)
      .sort((a, b) => b.puntuacion - a.puntuacion)
      .slice(0, k);
  }
}
