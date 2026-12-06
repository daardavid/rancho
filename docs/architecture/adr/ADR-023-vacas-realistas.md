# ADR-023: Vacas realistas hechas con IA y movimiento procedural

## Status

Proposed

Proposed with INC-015. Accepted when David merges it into `main`. Extiende [ADR-022](ADR-022-modo-jornada.md).

## Context

David quiere que las vacas se vean reales y que se muevan como en campo, incluido el comportamiento bravo en la manga. Modelar y animar a mano cada raza no es viable. Hay modelos abiertos que generan una malla 3D con texturas desde una foto y otros que le ponen esqueleto, pero la laptop de David no tiene GPU NVIDIA.

## Decision

### Taller de vacas, fuera del producto

- Un script en Python en `herramientas/taller-3d/` corre por tandas como notebook de Google Colab con la suscripción de David (GPU L4 o A100, con Drive como almacenamiento persistente); de respaldo, en una RTX 4090 rentada en RunPod o Vast.ai. De una foto recortada por raza genera la malla con TRELLIS.2 (MIT, GLB con materiales PBR), le pone esqueleto y piel con UniRig (MIT) y la ajusta a un esqueleto base común.
- No se usan SMAL ni RMBG-2.0 (no comerciales) ni Hunyuan3D (restricción por país). Otro modelo entra solo con una licencia de [ADR-020](ADR-020-laboratorio-de-captura.md) y anotado en el manifiesto.
- La salida va a `RANCHO_RECURSOS` con su manifiesto. Nunca a git.

### Un esqueleto, muchas vacas

- Todas las razas comparten un esqueleto base. Las diferencias son de malla, morph targets (condición corporal, giba, cuernos) y textura.
- La condición corporal sale del peso real del día de la verdad.

### Movimiento procedural

- No hay animaciones hechas a mano. La marcha se calcula con fase por pata y cinemática inversa para que las pezuñas pisen el suelo. Cabeza, cuello y cola tienen controladores propios, y las reacciones son impulsos sobre esos controladores.
- Una máquina de estados por animal decide qué hace (caminar, pastar, echarse, entrar a la manga, negarse, recular, reacciones nerviosas), con semilla.

### Temperamento

- Cada animal tiene un temperamento del 1 al 5, escala tipo «chute score», como supuesto del laboratorio. Afecta la sesión de pesaje, la cámara de la manga, la voz del vaquero y la probabilidad de que se regrese, y el árbitro lo reporta.

## Consequences

- El simulador mide la captura con animales difíciles, no solo con animales quietos.
- Rentar la GPU unas horas es un gasto único. Si cambian las razas, se vuelve a correr el taller.
- Si el resultado de la IA no es bueno para alguna raza, se evalúa comprar un modelo bajo la regla de recursos de pago de ADR-022.
