# Arquitectura del servicio de pedidos

## Visión general
El servicio de pedidos es una API REST en Nest.js que expone `/orders`. Persiste en PostgreSQL
y publica eventos de dominio (`OrderCreated`, `OrderPaid`, `OrderShipped`) en una cola de mensajes.

## Flujo de creación
1. El cliente envía `POST /orders` con las líneas del pedido.
2. Se valida el stock contra el servicio de inventario con un timeout de 800 ms.
3. Se reserva el stock durante 15 minutos mientras se completa el pago.
4. Si el pago no llega en ese tiempo, un job libera la reserva y marca el pedido como `EXPIRED`.

## Idempotencia
Todas las peticiones de escritura aceptan la cabecera `Idempotency-Key`. Las claves se guardan
24 horas; repetir una petición con la misma clave devuelve la respuesta original.

## Resiliencia
Las llamadas al servicio de pagos pasan por un circuit breaker que se abre tras 5 fallos
consecutivos y permanece abierto 30 segundos.
