# Guía de estilo de APIs

## Nombres
Recursos en inglés, plural y kebab-case: `/order-lines`. Campos JSON en camelCase.

## Paginación
Paginación por cursor: los listados devuelven `{ data, nextCursor }`. El tamaño de página por
defecto es 20 y el máximo 100.

## Errores
Los errores siguen RFC 9457 (Problem Details): `type`, `title`, `status`, `detail` e `instance`.
Los errores de validación añaden un array `errors` con `field` y `message`.

## Versionado
La versión va en la cabecera `Api-Version` con formato fecha (`2026-06-01`). Una versión se
mantiene al menos 12 meses después de publicar la siguiente.
