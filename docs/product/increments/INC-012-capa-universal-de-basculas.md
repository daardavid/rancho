# INC-012 — Capa universal de básculas, parte 1

Status:
DRAFT. Becomes READY when David merges it.

Corre en paralelo con INC-011 en una segunda fila de la fábrica. No depende del simulador y no toca la base ni la app publicada, salvo un reacomodo de `Pesaje.tsx` sin cambio de comportamiento.

## Problem

[PD-001](../decisions/PD-001-laboratorio-de-captura.md) pide que RANCHO funcione con la báscula que el rancho ya tenga. Cada indicador manda el peso a su manera (flujo continuo, respuesta a una pregunta, paquetes con marca de estable) y por distintas conexiones. Hoy no hay código que lea ninguna.

## User outcome

1. Una báscula se describe con un perfil (cómo se conecta y cómo manda los datos), no con código nuevo.
2. Con un indicador emulado de cada estilo, el paquete entrega lecturas de peso normalizadas y dice cuándo están estables.
3. Ante una báscula desconocida, una herramienta escucha lo que manda y propone el perfil que mejor la explica.

## Domain rules involved

- El resultado es el hecho normalizado `WeightMeasurement` de [integrations.md](../../architecture/integrations.md): magnitud, unidad, instante, calidad y una referencia opaca del instrumento. El dominio no conoce marcas.
- Kilos como texto validado, nunca un `number` de JavaScript como valor autoritativo ([AGENTS.md](../../../AGENTS.md)).
- Solo una lectura estable que llegó por conexión de datos es `measured`. Una lectura inestable no se entrega como peso.
- No se inventan formatos de marcas reales. Los perfiles de ejemplo se nombran por estilo; un perfil de marca entra solo con su manual o con tramas reales capturadas.

## Explicitly out of scope

Bandeja de capturas, puente de campo, lectura de pantalla por cámara, Bluetooth real, conectar el emulador al simulador (llega cuando INC-011 termine).

## Acceptance criteria

- `packages/captura` existe y `npm run lint`, `npm run typecheck`, `npm test` lo cubren.
- Tres perfiles de estilo distinto leen sus emuladores con fallas (ruido, inestable, desconexión, basura) sin entregar pesos falsos.
- El detector elige el perfil correcto para cada emulador.
- `Pesaje.tsx` queda partido en piezas y las pruebas e2e de pesaje siguen en verde.

## Tasks

R-53 a R-56 en `fabrica/tareas/`. Se corren una por una en la segunda fila, no con `--hito`.
