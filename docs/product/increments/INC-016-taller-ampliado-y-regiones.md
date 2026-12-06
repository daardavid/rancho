# INC-016 — Taller ampliado y ranchos de todo México

Status:
DRAFT. Becomes READY when David merges it.

Sigue a INC-015. Cambio de enfoque que decidió David el 5 de diciembre: RANCHO es un negocio para ranchos de todo México, no solo para el de su familia en Balancán. El simulador tiene que verse y comportarse como ranchos de distintas regiones, con sus razas, su equipo y su gente.

## Problem

El simulador solo conoce el trópico de Tabasco y unas pocas razas. Un ganadero de Sonora, de Jalisco o del altiplano no se reconoce en él. Además, la GPU rentada para las vacas (R-75) puede producir en la misma renta el resto de lo que hace falta: equipo de manejo, otros animales, vaqueros y hardware. David va a rentar por tandas de una hora, revisar y ajustar, así que el taller tiene que poder pararse y seguir.

## User outcome

1. El escenario elige región (trópico húmedo del Golfo y Sureste, norte árido, altiplano y centro, occidente) y razas (cebú como Brahman y Gyr, Suizo, Holstein, Jersey, Charolais, Angus, Brangus, Beefmaster, Simmental y criollo), y el rancho se ve y se comporta como esa región.
2. En la jornada se ven la prensa, las puertas de guillotina, la rampa, el soporte del celular, la cámara en su poste, la caja del puente con panel solar, la antena, el bastón RFID y la camioneta con remolque, más becerros, toros, caballos, perros y vaqueros que se mueven.
3. El vaquero dice el arete en voz alta con una voz sintética en español de México, y esa voz se oye en la jornada.
4. David renta la GPU una hora, corre un lote de prueba, revisa con una lista, ajusta y en la siguiente hora corre el resto sin repetir lo que ya salió bien.

## Domain rules involved

- Región, razas y sus parámetros (peso adulto, ganancia diaria) son supuestos del laboratorio con fuente o marcados como supuesto. No son verdad de ningún rancho.
- Todo dato es sintético. La voz es sintética, nunca grabaciones de personas reales.
- Lo que sale de la GPU va a `RANCHO_RECURSOS`, nunca a git.

## Explicitly out of scope

Cambios a RANCHO por región (por ejemplo, módulos de lechería), traducción a otros idiomas, transcripción de voz real.

## Reglas para todas las tareas de INC-016

- Con IA solo se modelan objetos complejos (animales, personas, equipo con forma propia). La pantalla del indicador, aretes, pasto, tierra y cielo (Poly Haven, CC0) y cercas o tubos simples (procedurales) no se hacen con IA.
- Modelos permitidos y prohibidos, como en [ADR-023](../../architecture/adr/ADR-023-vacas-realistas.md). Cada modelo, foto, voz y captura de movimiento queda en el manifiesto con su licencia.
- Ninguna tarea agrega dependencias de npm. No editen `apps/simulador/README.md`.

## Acceptance criteria

- El taller corre un lote de prueba, se puede detener a media tanda y la siguiente tanda sigue donde quedó sin repetir lo terminado.
- Un escenario de cada región se ve distinto (vegetación, suelo, cielo y luz) y usa sus razas.
- La jornada muestra el equipo, los animales y los vaqueros, con figuras simples cuando falte un recurso.
- La voz del arete se oye en la jornada y su texto coincide con el emulador de R-60.
- `npm run lint`, `npm run typecheck` y `npm test` pasan; las pruebas sin GPU del taller pasan.

## Tasks

R-80 a R-86 en `fabrica/tareas/`. R-83 (regiones y razas en el motor) no depende de nada nuevo y puede correr en cuanto haya una fila libre. Las demás van después de R-75 o de la parte de la vista que nombran.
