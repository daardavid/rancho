# PD-001 — Laboratorio de captura y captura con cualquier báscula

## Status

PROPOSED. Becomes ACCEPTED when David merges it into `main`.

## Decision

1. RANCHO se construye hacia la captura automática de datos del rancho. La estrategia se prueba primero en un simulador de ranchos (el laboratorio de captura), no con equipo comprado.
2. El simulador cubre varios tipos de rancho (cría extensiva, engorda en pastoreo, engorda en corral, lechero, doble propósito, reproducción y genética, y los que se agreguen), cualquier número de cabezas y cualquier perfil de conectividad. Un motor común; cada tipo es un paquete.
3. El producto trabaja con la báscula que el rancho ya tenga. Cada indicador se describe con un perfil de cómo se conecta y cómo manda los datos. Si no manda datos, se lee su pantalla con la cámara del celular. Un kit con báscula propia es una opción comercial que se evalúa después, no un requisito.
4. Toda captura automática entra como candidata, con su fuente y su calidad, y se vuelve hecho con una confirmación del dueño o con una regla que el dueño aceptó. Un dato declarado nunca se vuelve medido por sí solo.
5. No se compra equipo hasta que el simulador muestre que esa fuente mejora la captura en el tipo de rancho objetivo.

## Why

La meta es evitar la captura manual a gran escala. El rancho real es chico y sin internet; el producto se quiere vender a ranchos de muchos tipos y tamaños. Muchos ranchos ya tienen báscula, y exigir una propia los dejaría fuera.

## What this does not change

- La verdad del rancho y las reglas de `AGENTS.md` siguen igual.
- El paquete mínimo de la app no se amplía por esta decisión: el laboratorio vive en `apps/simulador` y lo que pase a la app entra por incrementos propios.

## Revisit when

El primer piloto en campo (fase 5 del plan) compare el reporte real con el simulado.

## Related

[INC-011](../increments/INC-011-laboratorio-de-captura.md), [ADR-020](../../architecture/adr/ADR-020-laboratorio-de-captura.md), OPP-001, OPP-003, OPP-006.
