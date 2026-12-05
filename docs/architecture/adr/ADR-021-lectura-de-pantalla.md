# ADR-021: Lectura de la pantalla del indicador

## Status

Proposed

Proposed with INC-013. Accepted when David merges it into `main`. Completa la línea de [ADR-020](ADR-020-laboratorio-de-captura.md) que dejaba la lectura por cámara para un ADR posterior.

## Context

Muchos indicadores de báscula en México no tienen salida de datos y solo muestran el peso en 6 dígitos de 7 segmentos (LED o LCD). Tesseract lee mal esos dígitos, y ssocr, que está hecho para eso, es GPL-3.0, así que no puede ir en el producto. Un modelo de visión entrenado pesa y necesita datos que no tenemos.

## Decision

- Se escribe un lector propio y sencillo en `packages/captura`: con la región de la pantalla ya ubicada (el celular va fijo en un soporte y se calibra una vez), mide cuáles de los 7 segmentos de cada dígito están encendidos y los traduce. Sin dependencias.
- La entrada es una imagen en grises (`ancho`, `alto`, `Uint8Array`). Convertir cuadros de video o fotos a grises es trabajo del puente o de la app, no del lector.
- Cada dígito lleva su confianza. Un dígito que no corresponde a ningún patrón queda desconocido y la lectura completa no se entrega como peso.
- Un peso estable se reconoce por la secuencia: el mismo número durante un tiempo mínimo después de subir desde cerca de cero. Se usa también la marca de «fijar peso» si el indicador la muestra.
- La calidad de un peso leído de la pantalla es `observed`, siempre. La confianza va aparte y la bandeja la usa para pedir revisión.
- La identidad del animal en la sesión llega por voz (el arete dicho en voz alta, transcrito) o por un bastón RFID, y se empareja con el peso por la hora. Nunca se inventa un arete.

## Consequences

- Una báscula sin salida de datos entra a RANCHO sin hardware nuevo, solo con el celular y un soporte.
- El simulador emula la pantalla y la sesión, así que la exactitud se mide antes de ir a campo.
- La transcripción de voz real, el video real y WhatsApp llegan en la fase 3 con su propio incremento.
- Si el lector propio no alcanza en campo, se evalúa un modelo pequeño con licencia permitida en un ADR nuevo.
