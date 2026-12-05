# INC-013 — Lectura de pantalla y sesión de pesaje

Status:
DRAFT. Becomes READY when David merges it.

Sigue a INC-011 e INC-012. Es la ruta principal para ranchos chicos y medianos cuya báscula no manda datos, como el indicador IBN ARGON-600 que probablemente tiene Balancán (OQ-SCALE-001 sigue abierta). No toca la base, la API ni la app publicada.

## Problem

Muchos indicadores comerciales (el ARGON-600 entre ellos) solo muestran el peso en una pantalla de 7 segmentos y no tienen salida de datos. Con 100 animales nadie toma 100 fotos ni escribe 100 aretes. Hoy RANCHO no puede leer esa pantalla ni saber qué animal estaba en la báscula.

## User outcome

1. El celular, fijo frente al indicador, graba la sesión. Cada vez que el número se queda fijo cuenta como un peso, sin tocar nada.
2. El vaquero dice el arete en voz alta cuando sube el animal. La voz y la pantalla comparten la hora, así que cada peso queda con su animal.
3. Lo dudoso se marca para que el dueño lo revise: peso sin animal, arete repetido, peso fuera de la curva del animal, animal esperado que no pasó.
4. El simulador mide todo esto contra la verdad: pesos perdidos, duplicados, error en kilos y pesos con el animal equivocado.

## Domain rules involved

- Un peso leído de la pantalla es `observed`, aunque el número esté fijo ([ADR-020](../../architecture/adr/ADR-020-laboratorio-de-captura.md), [ADR-021](../../architecture/adr/ADR-021-lectura-de-pantalla.md)). `crearLecturaDePeso` con `origen: 'pantalla'` ya lo hace.
- El lector nunca adivina: un dígito que no reconoce queda desconocido y la lectura no se entrega como peso.
- La identidad nunca se inventa: un peso sin arete claro queda sin animal y marcado.
- Un animal que no pasó por la báscula es un hueco de pesaje; no se da de baja ni se toma como verificación del hato.
- Kilos como texto, nunca un `number` como valor autoritativo.
- Todo dato es sintético: ni aretes, ni fotos, ni audio reales del rancho.

## Explicitly out of scope

Decodificar video real (mp4) o audio real, transcripción de voz real (Vosk o whisper.cpp llegan en la fase 3 con WhatsApp), la bandeja de capturas en la API y la web, el puente de campo, Bluetooth real.

## Reglas para todas las tareas de INC-013

- Sin dependencias nuevas de npm. Las imágenes se manejan como arreglos de grises (`Uint8Array`) y, si hace falta guardarlas, como PGM o PNG con `node:zlib`.
- El código que irá a producción (lector, detector de estables, lector de aretes dichos, emparejador) vive en `packages/captura`. Los emuladores y las corridas viven en `apps/simulador`. `packages/captura` no importa nada de `apps/simulador`.
- Si una tarea agrega un script a un `package.json`, lo pone en orden alfabético, para no chocar con la otra fila.
- Mismo escenario y misma semilla, mismo resultado.

## Acceptance criteria

- El lector de 7 segmentos lee sin error las pantallas limpias del emulador y, con fallas, nunca entrega con confianza alta un número equivocado.
- El detector de la sesión encuentra cada peso estable una sola vez.
- El emparejador asigna cada peso a su arete o lo marca; nunca inventa un arete.
- Una corrida de `balancan-hoy` con sesión por video y voz da un reporte con pesos perdidos, duplicados, error en kilos y pesos con el animal equivocado.
- `npm run lint`, `npm run typecheck` y `npm test` pasan.

## Tasks

R-57 a R-64 en `fabrica/tareas/`.

- Fila 1 (en orden): R-57, R-58, R-59, R-60, R-61, R-64.
- Fila 2 (en orden, cuando termine R-55): R-63, y R-62 solo después de que R-60 esté en `integracion`.
