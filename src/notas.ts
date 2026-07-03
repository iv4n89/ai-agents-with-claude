/** Almacén de notas en memoria que expone el servidor MCP. */
export interface Nota {
  id: number;
  titulo: string;
  contenido: string;
  etiquetas: string[];
  creada: string;
}

export class AlmacenNotas {
  private notas = new Map<number, Nota>();
  private siguienteId = 1;

  constructor(private readonly ahora: () => Date = () => new Date()) {}

  crear(titulo: string, contenido: string, etiquetas: string[] = []): Nota {
    const nota: Nota = {
      id: this.siguienteId++,
      titulo,
      contenido,
      etiquetas: etiquetas.map((e) => e.toLowerCase()),
      creada: this.ahora().toISOString(),
    };
    this.notas.set(nota.id, nota);
    return nota;
  }

  obtener(id: number): Nota | undefined {
    return this.notas.get(id);
  }

  listar(etiqueta?: string): Nota[] {
    const todas = [...this.notas.values()];
    return etiqueta ? todas.filter((n) => n.etiquetas.includes(etiqueta.toLowerCase())) : todas;
  }

  buscar(texto: string): Nota[] {
    const q = texto.toLowerCase();
    return this.listar().filter((n) => `${n.titulo} ${n.contenido}`.toLowerCase().includes(q));
  }

  borrar(id: number): boolean {
    return this.notas.delete(id);
  }
}
