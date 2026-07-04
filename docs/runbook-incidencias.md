# Runbook de incidencias

## Severidades
- **SEV1**: caída total o pérdida de datos. Respuesta en 15 minutos, 24/7.
- **SEV2**: degradación grave de una funcionalidad crítica (pagos, checkout). Respuesta en 1 hora.
- **SEV3**: problema menor con alternativa disponible. Se atiende en horario laboral.

## Pagos fallando
1. Comprobar en el dashboard si el circuit breaker de pagos está abierto.
2. Si lo está, revisar la página de estado del proveedor de pagos.
3. Si el proveedor está caído, activar el flag `payments.queue_mode` para encolar cobros y
   reintentarlos cuando se recupere.

## Postmortem
Toda incidencia SEV1 o SEV2 requiere un postmortem sin culpables en un máximo de 5 días laborables.
