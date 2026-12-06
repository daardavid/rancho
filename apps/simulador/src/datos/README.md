# Datos del laboratorio: regiones y razas (R-83)

Datos que el simulador usa para que un rancho del norte árido no se vea ni se
comporte como el trópico de Tabasco. Ver
[INC-016](../../../../../docs/product/increments/INC-016-taller-ampliado-y-regiones.md)
y [ADR-024](../../../../../docs/architecture/adr/ADR-024-taller-y-regiones.md).

**Todo lo de esta carpeta es supuesto del laboratorio.** No es verdad de ningún
rancho, no está medido en campo y no viene de una fuente citada y verificable
en el repositorio. Por eso cada entrada lo dice en `supuesto` y lleva
`fuente: null`: cuando haya una fuente que se pueda citar, se pone ahí y se
quita de los supuestos. No se inventó ningún dato del rancho de David ni de
ningún rancho real.

## `regiones.ts`

Las cuatro regiones de `REGIONES` en el esquema del escenario, con sus doce
meses de temporada (`lluvias`, `secas`, `transicion`) y calidad de pasto de 0 a
1. La calidad es relativa **dentro de la misma región**, no comparable entre
regiones.

Hoy el motor **no** usa los meses de la región para el crecimiento: el
crecimiento lo mandan el paquete del tipo de rancho y la raza. La región queda
como dato listo para cuando una tarea la use (sequía, ajuste de carga animal),
y el ambiente visual por región es R-84. Se guarda como dato, no como columna
inventada de la verdad.

## `razas.ts`

Las doce razas de `RAZAS` con peso al nacer, peso adulto por sexo y ganancia
diaria esperada por categoría. `cruzas` es la **raza de referencia**: tiene los
valores que ya usaban los paquetes antes de R-83 y su factor es exactamente 1 en
todo, así que un escenario que no declara mezcla se comporta igual que antes.

Cómo lo aplica el motor (`src/motor/razas.ts` y `src/motor/motor.ts`):

- **Reparto.** El escenario declara proporciones y el motor le toca una raza a
  cada animal con un azar propio, derivado de la semilla. Misma semilla, mismas
  razas. Repartir razas no consume el azar del manejo, así que dos escenarios
  con distinta mezcla siguen pesando y vendiendo en los mismos días y difieren
  solo en los kilos.
- **Herencia.** Una cría hereda la raza de su madre. El laboratorio no modela al
  padre; una cría de madre Brahman es, como mínimo, media Brahman.
- **Crecimiento.** Ganancia diaria = la del paquete × (ganancia de la raza ÷
  ganancia de `cruzas`). Aplica a la media y al ruido.
- **Peso.** Al nacer y en el hato adulto inicial, el rango del paquete se escala
  por la media de la raza contra la de `cruzas`. El peso de una compra es el que
  dijo la báscula: no se escala.

La raza queda en la verdad de cada animal (`alta`, `compra`, `parto`), así que
la vista y el árbitro la pueden leer sin recalcular nada.

## Lo que no se modela

- **Leche.** `altiplano-lechero-200` mezcla razas lecheras para que el hato se
  vea como un establo del altiplano, pero ni el motor ni RANCHO modelan leche.
  Solo se simula peso y ganancia de carne.
- **Clima que cambia el crecimiento.** Las temporadas están como dato; el motor
  no las aplica todavía.
- **Razas cruzadas con nombre propio** (por ejemplo «F1 Brahman × Angus»). La
  mezcla declara razas puras o `cruzas`, que es la bolsa honesta de lo que el
  laboratorio no sabe distinguir.
