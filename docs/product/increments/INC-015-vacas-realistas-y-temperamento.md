# INC-015 — Vacas realistas y temperamento

Status:
DRAFT. Becomes READY when David merges it.

Sigue a INC-014 (modo jornada). David lo pidió el 5 de diciembre: vacas que se vean reales, hechas con IA en una GPU rentada unas horas, y con más movimiento, incluida la agresividad y los nervios en la manga, porque en campo muchas vacas se ponen bravas y eso afecta la captura.

## Problem

Las vacas de la vista son figuras o un modelo de baja calidad que solo se desliza. En campo, una vaca nerviosa no deja que el indicador se asiente, tapa la cámara del arete, no da tiempo de decir el arete o se regresa sin pesarse. Si el simulador no lo modela, mide una captura más fácil que la real.

## User outcome

1. Vacas por raza (cebú o Brahman, suizo, Holstein y cruzas) que se ven reales, con su giba, cuernos y pelaje, y cuya condición corporal cambia con su peso real del día.
2. Se mueven solas, sin animación a mano: caminan, pastan, se echan, entran a la manga, se frenan, reculan, sacuden la cabeza, patean, empujan la puerta, se paran de manos, mugen y dan vueltas cuando están nerviosas.
3. Cada animal tiene un temperamento del 1 al 5, y en la jornada se ve cómo una vaca brava cambia lo que llega a RANCHO.
4. El reporte del árbitro dice cuántos pesos e identidades se perdieron por temperamento.

## Domain rules involved

- El temperamento es un supuesto del laboratorio, con una escala tipo «chute score» del 1 (tranquila) al 5 (muy brava). No es un dato del rancho ni entra a RANCHO.
- Todo es determinista por semilla, también el temperamento y las reacciones.
- Un animal que se regresa sin pesarse es un hueco de pesaje: no se da de baja.
- Todo dato es sintético. Las fotos que entran al taller de vacas tienen licencia permitida y quedan en el manifiesto con su atribución.

## Explicitly out of scope

Llevar el temperamento a RANCHO, sonidos reales grabados, animales que no sean bovinos, rentar la GPU (lo hace David).

## Reglas para todas las tareas de INC-015

- El taller de vacas (R-75) es una herramienta fuera del producto, en Python, en `herramientas/taller-vacas/`. No entra a los workspaces de npm ni al CI, salvo sus pruebas sin GPU.
- Modelos permitidos para el taller: TRELLIS.2 y UniRig (MIT). Prohibidos: SMAL y RMBG-2.0 (licencias no comerciales) y Hunyuan3D (restricción por país). La licencia de cada modelo y de cada foto se anota en el manifiesto.
- Lo que produce el taller va a `RANCHO_RECURSOS`, nunca a git. La vista funciona sin esos recursos.
- Texturas a 1K y 2K, para que la vista corra en la laptop de David (Intel Iris Xe, sin NVIDIA).
- Ninguna tarea agrega dependencias de npm. No editen `apps/simulador/README.md`.

## Acceptance criteria

- Con los modelos del taller en `RANCHO_RECURSOS`, la jornada muestra vacas por raza que caminan con sus patas sobre el suelo; sin ellos, se ve igual que en INC-014.
- Una jornada con temperamento alto da más pesos perdidos, más tiempo hasta estable y más identidades faltantes que con temperamento bajo, y el árbitro lo reporta.
- El botón «vaca brava» cambia el temperamento del animal en la manga y se ve en la escena y en el árbitro.
- `npm run lint`, `npm run typecheck` y `npm test` pasan; las pruebas sin GPU del taller pasan con `python -m unittest`.

## Tasks

R-74 a R-79 en `fabrica/tareas/`, después de R-65 a R-73. R-78 puede correr antes, en cuanto R-64 esté en `integracion`.
