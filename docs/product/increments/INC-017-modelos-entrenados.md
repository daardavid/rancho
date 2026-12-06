# INC-017 — El simulador como fábrica de datos y modelos entrenados en Colab

Status:
DRAFT. Becomes READY when David merges it.

David lo aprobó el 5 de diciembre. Tiene Google AI Pro con 200 unidades de cómputo de Colab al mes, y el cómputo no es el problema. El simulador ya sabe la verdad de cada cuadro de cada cámara, así que puede producir los datos para entrenar los modelos que la captura necesita, sin etiquetar fotos a mano. La prioridad es el lector de aretes.

## Problem

La captura por cámara necesita leer aretes, contar animales y marcar pesos raros, y la voz necesita entender números dichos con ruido de corral. No hay fotos etiquetadas de ranchos mexicanos, y etiquetarlas a mano es lento y caro.

## User outcome

1. El simulador exporta miles de cuadros de sus cámaras con su verdad (arete, dónde está el arete, cuántos animales hay, peso, texto de la pantalla), con lluvia, sol, lodo, ángulos y temperamentos variados.
2. David entrena en Colab, por tandas, un lector de aretes, un contador de animales, un estimador de peso por cámara y un Whisper ajustado a aretes dichos en voz alta.
3. El árbitro dice qué tan bien funciona cada modelo contra la verdad, y cuando haya fotos reales, también contra ellas.
4. Las vacas del taller se ven mejor: más resolución, varios intentos por raza y fotos de referencia generadas.

## Domain rules involved

- Un peso estimado por cámara no es un peso: no es `measured`, ni `observed`, ni `declared`. Vive aparte como estimación, sirve para marcar pesos raros y nunca se guarda en RANCHO como pesaje. Llevarlo a RANCHO necesita un ADR propio.
- El lector de aretes no cierra la pregunta de SINIIGA: lee el texto tal como está impreso y no completa dígitos.
- Un arete leído por cámara es una identidad con su confianza; una lectura dudosa no se adivina.
- Todo el entrenamiento usa datos sintéticos, salvo un conjunto de validación con fotos reales que David puede sumar cuando las tenga, sin subirlas a git.

## Explicitly out of scope

Llevar estimaciones de peso a RANCHO, cámaras reales en campo, entrenamiento fuera de Colab salvo como respaldo.

## Reglas para todas las tareas de INC-017

- Licencias permitidas, como en [ADR-025](../../architecture/adr/ADR-025-modelos-entrenados.md). Prohibido Ultralytics (AGPL) y cualquier modelo o dato no comercial.
- Los notebooks de Colab guardan datos, checkpoints y resultados en Google Drive y se pueden reanudar, porque el plan Pro no corre en segundo plano. Usan L4 por omisión y terminan con `runtime.unassign()`.
- Los pesos de los modelos y los datos no entran a git: van a Drive y a `RANCHO_RECURSOS`.
- El código de inferencia que irá a producción vive en `packages/captura`.

## Acceptance criteria

- El exportador produce un conjunto en formato COCO reproducible por semilla.
- El lector de aretes, el contador y el Whisper ajustado tienen su reporte del árbitro contra un conjunto sintético apartado.
- El lector de aretes corre en `packages/captura` con su modelo bajado de `RANCHO_RECURSOS` y entrega identidades con confianza.
- `npm run lint`, `npm run typecheck` y `npm test` pasan; las pruebas sin GPU de los notebooks pasan con `python -m unittest`.

## Tasks

R-87 a R-93 en `fabrica/tareas/`, en ese orden y después de INC-016. El lector de aretes (R-89) va primero entre los modelos.
