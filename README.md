# Agentes de IA con la API de Claude

```bash
npm install
npm test                    # tests sin red: la API se simula con un cliente guionizado
export ANTHROPIC_API_KEY=…  # o `ant auth login`
npm run bucle               # cada ejemplo admite una pregunta como argumento
```

| Ejemplo | Qué enseña |
|---|---|
| `01-bucle-manual.ts` | El bucle agéntico escrito a mano: `stop_reason` (`tool_use`, `pause_turn`, `max_tokens`, `refusal`), herramientas en paralelo con todos los `tool_result` en un único mensaje, errores devueltos al modelo con `is_error`, validación del input con Zod |
| `02-tool-runner.ts` | Lo mismo con `client.beta.messages.toolRunner()` y `betaZodTool`, con streaming y `eager_input_streaming` |
| `03-servidor-mcp.ts` / `03-cliente-mcp.ts` | Servidor MCP con herramientas (con anotaciones read-only/destructive), recursos con plantilla (`nota://{id}`) y prompts; cliente que conecta sus herramientas a Claude con `mcpTools` |
| `04-rag.ts` | RAG agéntico: el modelo decide cuándo buscar, puede reformular y debe citar los fragmentos (`[doc#n]`). Retriever BM25 propio para no depender de servicios externos |
| `05-multi-agente.ts` | Orquestador → workers → sintetizador: plan con salida estructurada (Zod), workers en paralelo con un modelo más barato y concurrencia limitada, tolerancia a fallos parciales |

## Decisiones

- **Modelos**: `claude-opus-5-5` para razonar y orquestar, y `claude-haiku-5-5` para los workers.
- **Thinking y esfuerzo**: en Opus 5.5 el thinking adaptativo siempre está activo. La profundidad se controla con `output_config.effort`. Su valor por defecto es `medium` y aquí se fija explícitamente en cada llamada.
- **Fallback ante rechazos**: las llamadas al modelo principal incluyen `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`). Si el modelo rechaza la petición por política, la API la reintenta en otro modelo. Si aun así termina en `refusal`, se lanza `RechazoError`.
- **Herramientas `strict`**: el input que genera el modelo siempre valida contra el JSON Schema, y además se vuelve a validar con Zod antes de ejecutar.
- **Inyección del cliente**: el bucle recibe una función `crear(params)` en lugar del SDK entero. Así los tests pueden simular respuestas y comprobar exactamente qué se envía a la API.
- **Alojamiento del bucle**: en estos ejemplos lo aloja uno mismo, porque el objetivo es aprender cómo funciona por dentro. Para un agente en producción también existe *Claude Managed Agents* (beta). Ahí Anthropic ejecuta el bucle y el sandbox de herramientas.
