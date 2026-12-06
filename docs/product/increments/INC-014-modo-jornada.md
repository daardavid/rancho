# INC-014 — Modo jornada: ver la captura como si fuera física

Status:
DRAFT. Becomes READY when David merges it.

Sigue a INC-013 y usa sus piezas: el emulador de pantalla (R-57), el lector de 7 segmentos (R-58), la sesión de pesaje (R-59), el arete dicho en voz (R-60) y el emparejador (R-61). No toca la base ni la API. Toca la app web solo para un arreglo del alta de animales.

## Problem

La vista 3D de R-51 enseña un calendario visto desde arriba: cajas que cambian de potrero por día. David la revisó el 5 de diciembre y no sirve como simulador: en 48 días ninguna vaca fue a la manga, `tradicional-100` no tiene pesajes, al tocar una vaca la cámara gira y no abre la ficha, y no se ve ni la báscula emulada, ni la pantalla, ni los datos entrando a RANCHO. Lo que hay que probar en físico tiene que poder verse en el simulador.

## User outcome

1. David elige un día de pesaje y lo ve a ras de suelo: las vacas en fila en el corral de espera, entrando a la manga una por una, el indicador moviéndose hasta quedar fijo.
2. Ve lo que verían las cámaras: el celular frente al indicador, una cámara arriba de la manga y otra del corral. Lo que ve el celular entra al lector real de R-58 y en pantalla se ve el número leído y su confianza.
3. Ve los bytes que manda una báscula con cable y cómo el intérprete de `packages/captura` los vuelve pesos.
4. Ve a RANCHO, corriendo en local, recibir los pesos con su animal, y al árbitro contar en vivo pesos buenos, perdidos, duplicados y con el animal equivocado.
5. Con botones mete fallas (reflejo de sol, arete sucio, vaca que se regresa, dos vacas a la vez, sin internet, báscula desconectada) y ve qué pasa con los datos.
6. Se ve realista: cielo, pasto, lodo, madera y metal con texturas reales gratis, sol por hora del día, sombras y vacas que caminan.

## Domain rules involved

- La vista no inventa: lo que pasa en la manga sale de la verdad del motor y de los emuladores, con semilla.
- Un peso leído por cámara es `observed` ([ADR-021](../../architecture/adr/ADR-021-lectura-de-pantalla.md)). En la vista se muestra así.
- Lo que llega a RANCHO entra por HTTP y `@rancho/api-contracts`, como la captura de R-49, nunca a la base directa. Un reenvío tras volver la señal no duplica (id de comando).
- Todo dato es sintético.

## Explicitly out of scope

Bandeja de capturas en la API y la web (siguiente incremento), video y audio reales, hardware real, despliegue de la vista.

## Reglas para todas las tareas de INC-014

- Solo R-67 agrega dependencias de npm. Ninguna otra.
- No edites `apps/simulador/README.md`: cada tarea documenta en `apps/simulador/src/vista/README.md` o en el README de su carpeta. Así no choca con la otra fila.
- Si una tarea agrega un script a un `package.json`, lo pone en orden alfabético.
- La vista calendario de R-51 sigue existiendo; el modo jornada es otra pantalla con su propia ruta.
- Lo que no puede probarse en Vitest sin navegador se separa en lógica pura (que sí se prueba) y en la capa que toca el DOM o WebGL, como ya hace `src/vista/`.

## Acceptance criteria

- `npm run dev:sim` abre el modo jornada de `balancan-hoy` y se ven las vacas pasar por la báscula con el indicador oscilando hasta quedar fijo.
- El número que lee la cámara del celular sale del lector de R-58, no de la verdad.
- Con RANCHO en local, los pesos de la jornada quedan guardados y el árbitro en vivo coincide con el reporte de R-64.
- Cada botón de falla cambia lo que llega a RANCHO y el árbitro lo cuenta.
- `npm run lint`, `npm run typecheck` y `npm test` pasan.

## Tasks

R-65 a R-73 en `fabrica/tareas/`.

- Pueden correr ya, en la fila que esté libre: R-65, R-66 y R-67.
- Necesitan INC-013 en `integracion`: R-68 (después de R-59), R-69 (después de R-58 y R-68), R-70, R-71 (después de R-61), R-72 y R-73, en ese orden.
