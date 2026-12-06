# ADR-025: Modelos entrenados con datos del simulador

## Status

Proposed

Proposed with INC-017. Accepted when David merges it into `main`. Extiende [ADR-021](ADR-021-lectura-de-pantalla.md), [ADR-022](ADR-022-modo-jornada.md) y [ADR-024](ADR-024-taller-y-regiones.md).

## Context

La captura por cámara y por voz necesita modelos entrenados. El simulador conoce la verdad de cada cuadro, así que puede etiquetar solo. David tiene 200 unidades de Colab al mes (L4 a ~1.6 por hora, A100 de 40 GB a ~5.4 y A100 de 80 GB a ~7 a 9; H100 y G4 no están en su plan).

## Decision

### Datos

- El simulador exporta cuadros de sus cámaras virtuales con su verdad en formato COCO, con aleatoriedad de dominio (luz, clima, lodo, ángulos, temperamento) y semilla.
- Se aparta un conjunto de validación sintético que nunca se usa para entrenar. Un conjunto de fotos reales es opcional, vive fuera de git y no bloquea nada.

### Modelos y licencias

- Detección (aretes, animales): RT-DETR de `transformers` (Apache-2.0). Prohibido Ultralytics YOLO (AGPL).
- Lectura del texto del arete: un reconocedor con licencia permitida, por ejemplo PARSeq (Apache-2.0) o TrOCR (MIT).
- Voz: Whisper (MIT), ajustado a números de arete con ruido de corral.
- Estimación de peso: un modelo de regresión sobre la vista de lado, con un backbone de licencia permitida.
- Fotos de referencia para el taller 3D: FLUX.1 schnell (Apache-2.0). Un segundo generador 3D solo entra si su licencia y la de todas sus dependencias son permitidas, y nunca con RMBG-2.0.
- Inferencia en producción con ONNX Runtime (MIT), desde `packages/captura`.

### Entrenamiento

- En notebooks de Colab que guardan todo en Drive, se reanudan tras un corte y apagan la máquina al terminar. L4 por omisión; A100 solo cuando la tarea lo justifique.
- Los pesos resultantes van a `RANCHO_RECURSOS` con su manifiesto, nunca a git.

### Peso estimado

- Una estimación de peso por cámara es un tipo aparte (`EstimacionDePeso`), no una `LecturaDePeso`. No tiene calidad de pesaje y no se guarda en RANCHO. Sirve para marcar pesos fuera de lo esperado en la bandeja y, en el futuro, para ranchos sin báscula, con su propio ADR.

## Consequences

- La captura por cámara se puede medir antes de instalar una sola cámara.
- El riesgo es que lo sintético no se parezca a lo real; por eso el árbitro reporta aparte el conjunto real cuando exista.
