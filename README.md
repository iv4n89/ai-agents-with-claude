# AI Agents with Claude

Building agentic applications on the Claude API with the official TypeScript SDK (`@anthropic-ai/sdk`): a hand-written agent loop, the SDK tool runner, a Model Context Protocol (MCP) server and client, agentic RAG, and multi-agent orchestration.

```bash
npm ci
npm test                    # offline: the API is replaced by a scripted fake client
export ANTHROPIC_API_KEY=…  # or `ant auth login`
npm run bucle               # every example accepts a prompt as CLI arguments
```

## Examples

| Script | File | What it shows |
|---|---|---|
| `npm run bucle` | `src/01-bucle-manual.ts` | The agent loop written by hand: handling `stop_reason` (`tool_use`, `pause_turn`, `max_tokens`, `refusal`), running tool calls in parallel and returning every `tool_result` in a single user message, reporting tool failures back to the model with `is_error`, validating tool input with Zod |
| `npm run runner` | `src/02-tool-runner.ts` | The same tools with `client.beta.messages.toolRunner()` and `betaZodTool`, streaming, `eager_input_streaming` |
| `npm run mcp` | `src/03-servidor-mcp.ts`, `src/03-cliente-mcp.ts` | An MCP server exposing tools (with read-only/destructive annotations), a templated resource (`nota://{id}`) and a prompt, plus a client that hands those tools to Claude via `mcpTools` |
| `npm run rag` | `src/04-rag.ts`, `src/bm25.ts` | Agentic RAG: the model decides when and what to search, can rephrase queries, and must cite chunks as `[doc#n]`. Uses a small in-memory BM25 retriever, so no external services are needed |
| `npm run multi` | `src/05-multi-agente.ts` | Orchestrator → workers → synthesizer: a plan with structured output (Zod), parallel workers on a cheaper model with bounded concurrency, tolerance to partial failures |

The MCP server also works with any MCP client, for example:

```bash
claude mcp add notas -- npx tsx src/03-servidor-mcp.ts
```

## Design notes

- **Models.** `claude-opus-5-5` handles reasoning and orchestration. `claude-haiku-5-5` runs the multi-agent workers.
- **Thinking and effort.** Adaptive thinking is always on for Opus 5.5. Depth is controlled with `output_config.effort`, which defaults to `medium` and is set explicitly on every call.
- **Refusal fallback.** Requests to the main model send `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`). If the model declines on policy grounds, the API retries on a fallback model within the same call. If the whole chain still ends in `refusal`, the code throws `RechazoError`.
- **Strict tools.** Tool definitions use `strict: true`, so model-generated input always matches the JSON Schema. It is validated again with Zod before execution.
- **Injected client.** The agent loop takes a `crear(params)` function instead of the whole SDK client. Tests can then script responses and assert exactly what is sent to the API.
- **Self-hosted loop.** These examples run the loop themselves, because the goal is to understand how agents work. For production agents, *Claude Managed Agents* (beta) can run the loop and the tool sandbox for you.

## Requirements

- Node.js 22+
- An Anthropic API key to run the examples against the real API (the tests don't need one). Running the examples uses API credits.

## About this repository

This is a **reconstruction** of coursework I did in June–July 2026. The original code only lived on my machine and was lost when I reinstalled the operating system. Commit dates reflect when it was rebuilt, not when the courses were taken.

Source comments and identifiers are in Spanish.
