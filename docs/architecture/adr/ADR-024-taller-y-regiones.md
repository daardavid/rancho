# ADR-024: Taller por tandas, regiones de México, voz sintética y captura de movimiento

## Status

Proposed

Proposed with INC-016. Accepted when David merges it into `main`. Extiende [ADR-022](ADR-022-modo-jornada.md) y [ADR-023](ADR-023-vacas-realistas.md).

## Context

RANCHO pasa a venderse en todo México. El simulador necesita regiones, razas, equipo, gente y voz. La GPU se renta por horas y David quiere revisar entre tandas.

## Decision

### Taller por tandas

- El taller de `herramientas/taller-3d/` trabaja con un catálogo de objetos y una cola en un volumen persistente: cada objeto queda pendiente, en curso, listo o rechazado, con su tiempo y su costo estimado.
- En Colab, la cola y la instalación viven en Google Drive; en RunPod o Vast, en un volumen persistente.
- Se puede detener en cualquier momento. La siguiente tanda sigue con lo pendiente y no rehace lo listo.
- Un modo «lote de prueba» corre unos 5 objetos para revisar calidad antes del lote completo, y una lista de verificación guía la revisión a ojo entre tandas.

### Qué se hace con IA y qué no

- Con IA (TRELLIS.2 y, si es articulado, UniRig): animales, personas y equipo con forma propia.
- Sin IA: pantalla del indicador (R-57), aretes, terreno, pasto y cielo (Poly Haven, CC0), cercas y tubos simples (procedurales).

### Regiones y razas

- El escenario elige una región y una mezcla de razas. Cada región define vegetación, suelo, cielo, luz y razas típicas. Los parámetros por raza son supuestos con fuente o marcados como supuesto.

### Voz y movimiento de personas

- La voz del vaquero se genera con Piper en CPU. Se usa la versión con licencia MIT (`rhasspy/piper`); la línea nueva `piper1-gpl` es GPL y solo puede usarse como programa aparte en el laboratorio, nunca en el producto. Cada voz se usa solo si su ficha permite uso comercial, y queda en el manifiesto.
- Los vaqueros se animan con la base de captura de movimiento de CMU (de uso libre, con su atribución), ajustada a su esqueleto con los cargadores de Three.js.

## Consequences

- El simulador sirve para enseñar RANCHO a ganaderos de cualquier región.
- La renta de GPU se controla por tandas cortas y se ve qué falta.
- Más recursos en el disco D. El repo sigue sin crecer.
