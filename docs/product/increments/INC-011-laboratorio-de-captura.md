# INC-011 — Laboratorio de captura

Status:
DRAFT. Becomes READY when David merges it.

INC-010 queda reservado para las fotos que persisten en la publicación gratuita (ver INC-009).

## Problem

La meta del producto es que la entrada de datos de un rancho sea automática: que lo que pasa en el rancho termine registrado sin que alguien lo teclee, y sin errores ni hechos omitidos. Hoy RANCHO captura a mano. Comprar básculas conectadas, lectores RFID, cámaras y sensores para descubrir qué funciona es caro, y el rancho de Balancán (unas 21 cabezas, sin Wi-Fi) no alcanza para probar ranchos de 1,000 o 5,000 cabezas.

## User / Actor

David, como dueño del producto, para decidir qué captura automática construir y qué equipo comprar. Después, cualquier rancho cliente: de cualquier tipo, tamaño y conectividad, con la báscula que ya tenga.

## Why this matters

- Reliable reusable data: cada fuente automática se mide contra una verdad conocida antes de tocar datos reales.
- Cost: no se compra equipo sin evidencia.
- Operational effort: la métrica central son los toques humanos por cada 100 eventos.

## Hypothesis

Un simulador que conoce la verdad de cada evento permite medir cobertura, exactitud, duplicados y toques humanos de cada forma de captura, en cualquier tipo y tamaño de rancho, y elegir la mejor antes de comprar hardware.

## What we want to learn

- Cuánto de lo que pasa en un rancho se pierde hoy con captura manual (línea base).
- Qué combinación de fuentes (báscula, RFID, cámara, voz, sensores) acerca cada tipo y tamaño de rancho a captura sin teclear.
- Qué eventos de cada tipo de rancho no tienen hoy dónde guardarse en RANCHO.

## User outcome

1. David corre un escenario (tipo de rancho, número de cabezas, conectividad, equipos) y recibe un reporte con cobertura, exactitud, duplicados, toques humanos, latencia y costo.
2. David abre la vista del simulador en el navegador y ve el rancho: potreros, vacas, manga, báscula, aparatos y la verdad de cada animal.
3. El mismo escenario con la misma semilla da siempre el mismo reporte.

## UX flow

`npm run sim -- --escenario balancan-hoy --dias 180 --semilla 7` produce el reporte. `npm run dev:sim` abre la vista. Detalle en [ADR-020](../../architecture/adr/ADR-020-laboratorio-de-captura.md).

## Domain facts involved

- Calidad de fuente: medido, observado, declarado ([cross-cutting-concerns.md](../../architecture/cross-cutting-concerns.md)). Un mensaje ingerido es declarado ([integrations.md](../../architecture/integrations.md)).
- Pesaje por sesión con huecos (`BR-WEIGH-003`).
- Ningún dato real del rancho entra al simulador: todo es sintético.

## Data produced / improved

Reportes del simulador (fuera de la base del rancho). La base de RANCHO solo recibe datos sintéticos, en una base desechable.

## Explicitly out of scope

- Conectar equipo real en el rancho (fase 5 del plan).
- La bandeja de capturas y la capa universal de básculas (siguiente incremento; ver ADR-020).
- Entrenar modelos de visión.

## Acceptance criteria

- `apps/simulador` existe como workspace y `npm run lint`, `npm run typecheck`, `npm test` cubren sus pruebas.
- Los escenarios `balancan-hoy` y `tradicional-100` corren y dan un reporte de línea base.
- Una prueba demuestra que el mismo escenario y la misma semilla dan el mismo reporte.
- La vista 3D muestra el rancho de un escenario y reproduce su verdad en el tiempo.
- Ningún recurso descargado vive en git; el manifiesto guarda URL, licencia y huella.

## Tasks

R-47 a R-52 en `fabrica/tareas/`.
