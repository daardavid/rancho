# La vista del simulador (R-51, R-68, R-69)

Dos pantallas para ver el rancho simulado sin la app del rancho:
el [calendario de R-51](#el-calendario-r-51) y la
[jornada de pesaje](#la-jornada-r-68). Las dos leen lo que `npm run sim` dejó en
`.datos/simulador/` y no hablan con Neon ni con la API.

`npm run dev:sim` abre las dos. La ruta decide cuál:

| Ruta | Pantalla |
| --- | --- |
| `#/` o cualquier otra | Calendario: el rancho visto desde arriba, día por día. |
| `#/jornada?corrida=<id>&dia=<n>` | Jornada: la manga y la báscula a ras de suelo. |

El calendario lleva a la jornada con el botón «Ver la manga del día», que abre el
día de pesaje más cercano al que se está viendo.

## Qué se prueba sin navegador

Todo lo que decide qué pasa vive en `src/` y se prueba con Vitest; lo que toca el
DOM o WebGL vive en `vista/` y solo dibuja.

| Archivo | Qué hace | Se prueba |
| --- | --- | --- |
| `src/vista/corrida.ts` | Lee `verdad.jsonl` y la convierte en días y animales. | Sí |
| `src/vista/mundo.ts` | Traza potreros, corral, manga y báscula del calendario. | Sí |
| `src/vista/escena-plan.ts` | Dónde se ve cada vaca en un día del calendario. | Sí |
| `src/vista/reproduccion.ts` | Reloj del calendario (días por segundo). | Sí |
| `src/vista/jornada.ts` | Dónde está cada vaca y qué marca el indicador en cada instante; su reloj. | Sí |
| `src/vista/camaras.ts` | Las tres cámaras de campo, RGBA a grises, calibración por proyección y estabilidad según R-59. | Sí |
| `src/vista/camaras-escena.ts` | Las cámaras de Three.js, sus render targets y la placa del arete. | Sí, sin WebGL |
| `src/vista/letras.ts` | La placa del arete, dibujada en un mapa de bits. | Sí |
| `src/vista/recuadros.ts` | Lo que dice cada recuadro de cámara, en lenguaje del rancho. | Sí |
| `src/vista/escena3d.ts` | Escena del calendario (Three.js). | Sí, sin WebGL |
| `src/vista/escena-jornada.ts` | Escena de la manga (Three.js). | Sí, sin WebGL |
| `vista/arranque.ts` | Elige la pantalla según la ruta. | No |
| `vista/main.ts` | Calendario: cámara, controles, toques. | No |
| `vista/jornada-mando.ts` | Jornada: cámara, controles, panel del animal. | No |

## El calendario (R-51)

Vista de pájaro del rancho. Cada vaca se dibuja en el potrero que dice la verdad
(`alta`, `movimiento`) y las que se pesaron ese día van a la manga. El metro
exacto dentro del potrero es presentación estable, no verdad del rancho. Se
puede reproducir día por día, saltar a una fecha y tocar una vaca para ver su
ficha.

## La jornada (R-68)

Un día de pesaje a escala de segundos, como se ve en campo: las vacas esperan en
el corral, entran a la manga una por una, suben a la báscula, el indicador oscila
hasta quedar fijo y salen por la puerta. Ver
[INC-014](../../../../docs/product/increments/INC-014-modo-jornada.md) y
[ADR-022](../../../../docs/architecture/adr/ADR-022-modo-jornada.md).

### Qué sale de la verdad y qué es presentación

| Dato | De dónde sale |
| --- | --- |
| Qué animales se pesan, en qué orden y con qué kilos | Los pesajes de ese día en `verdad.jsonl`. |
| Cuándo sube cada vaca, cuándo oscila, cuándo se asienta y cuándo baja | El emulador de sesión de R-59 (`src/sesion/`). |
| Qué número muestra el indicador en cada instante | El mismo emulador de sesión. |
| Qué cuadros tapa el lodo, cuántos animales suben juntos, qué residuo deja la báscula | Las fallas del emulador de sesión. |
| El metro del corral, de la manga y de la báscula | Presentación: el mismo equipo en todos los ranchos. |
| Cuántos segundos tarda una vaca en caminar del corral a la plataforma y en salir | Presentación: constante del dibujo. |
| La semilla del día | Se deriva del escenario y la fecha, para que el día se vea igual siempre. |

La vista **no inventa** un tiempo ni un peso. Si el día no tiene pesajes, la
manga está vacía y la vista lo dice en lugar de fabricar una jornada.

### El indicador

El panel del indicador en 3D y el recuadro del panel del animal son la foto del
emulador de pantalla de R-57 del instante que corre, con el texto que muestra la
sesión. Es lo mismo que leería la cámara del celular, no la verdad del peso: con
la falla «no regresa a cero» el número incluye el residuo del animal anterior, y
con «dos animales» incluye los dos pesos.

Las fotos de la sesión completa se generan solo cuando se necesita una: la
jornada de un día de 100 animales son 1,563 cuadros, y generar todas las fotos en
el navegador no es lo que esta pantalla necesita. Para eso el emulador de sesión
expone `emularLineaDeTiempo`, que recorre la misma línea de tiempo sin dibujar
ninguna imagen, y la vista genera la foto del instante que se ve con
`generarPantalla`.

### El reloj

- **Pausa** (botón o barra espaciadora) y velocidades de **x1 a x20**.
- **Siguiente animal** (botón o flecha derecha) salta al instante en que el
  próximo animal se sube a la plataforma.
- La barra de abajo recorre la jornada y deja el reloj pausado.
- Al llegar al final se detiene; el botón dice «Volver a empezar».

### La cámara

Libre y a ras de suelo: gira alrededor de la báscula y no sube a vista de pájaro
(`maxPolarAngle` en `vista/jornada-mando.ts`). Abre desde el callejón, a la altura
de los ojos, mirando la plataforma.

## Las cámaras de campo (R-69)

Tres recuadros sobre la jornada muestran lo que verían las cámaras en campo. Ver
[INC-014](../../../../docs/product/increments/INC-014-modo-jornada.md) y
[ADR-022](../../../../docs/architecture/adr/ADR-022-modo-jornada.md).

| Recuadro | Qué muestra | Qué hace |
| --- | --- | --- |
| Celular frente al indicador | La pantalla del indicador, como la vería el celular en su soporte. | Su cuadro va a grises y entra al lector de R-58; junto se ven el número, la confianza y si cuenta como peso estable según R-59. |
| Cámara de la manga | El animal y la placa con su arete. | El arete es el de la verdad; la lectura de aretes por cámara queda para otro incremento. |
| Cámara del corral | La espera. | Cuenta cuántas vacas esperan y cuántas hay en la báscula. |

### Una cámara no es la verdad

Lo que se lee en el recuadro del celular es lo que dijo el lector de R-58, no el
peso de `verdad.jsonl`. La foto del indicador sale del emulador de pantalla de
R-57 —la misma que dibuja la jornada—, así que la cámara lee lo mismo que
mostraría el aparato en campo: con la falla «no regresa a cero» el número incluye
el residuo, y con «dos animales» incluye los dos pesos.

Si el lector no está seguro, el recuadro lo dice y no hay peso: no se pone un
«peso probable». Si el lodo tapa la pantalla, el recuadro dice que está tapada.

### La calibración

En campo una persona marca las cuatro esquinas de la zona de los dígitos una sola
vez. Aquí no las marca nadie: se proyectan las esquinas del indicador con la
cámara del celular y de ahí sale la región de los dígitos. Por eso la calibración
sigue a la cámara: si el soporte se mueve, las esquinas se mueven con él. Si el
indicador no cabe entero en el cuadro, o si la cámara lo mira por detrás, no se
calibra y el recuadro lo avisa; no se recorta ni se espeja un número.

### La ventana de cuadros va en el reloj de la jornada

El recuadro del celular no decide nada por su cuenta sobre estabilidad: junta los
cuadros que leyó y se los pasa al detector de R-59, que mide la quietud sobre sus
instantes. Por eso el instante de cada cuadro es el **reloj de la jornada**, no
el de la pared:

- A x20 la jornada avanza veinte veces más rápido; con la hora real, la ventana de
  2 s del detector cubriría otra cosa que a x1.
- En pausa el reloj no avanza, así que la cámara no toma cuadros nuevos: un
  número oscilante no se vuelve «estable» por repetirse congelado.
- Al saltar en la línea de tiempo —principio, siguiente animal, barra y los
  atajos `Home` y `→`— la ventana se tira y se vuelve a llenar con el instante
  nuevo, para no mezclar cuadros de dos momentos.

Esa lógica es pura y se prueba sin navegador en `tocaCuadroDeCamara`,
`anotarCuadroEnLaVentana` y `ventanaDeCuadrosVacia` de `src/vista/camaras.ts`.

### Qué se puede tocar

| Dato | De dónde sale |
| --- | --- |
| Qué número se lee | La foto del emulador de pantalla (R-57) del instante que corre, pasada por el lector de R-58. |
| Si cuenta como peso estable | El detector de pesos estables de R-59 sobre la ventana de cuadros leídos. |
| El arete de la manga | La verdad sintética de la corrida. |
| La resolución, el ritmo y el puesto de cada cámara | Presentación del laboratorio, en `src/vista/camaras.ts` y `src/vista/camaras-escena.ts`. |

## Pruebas

`test/jornada.test.ts` cubre el criterio de terminado de R-68:

1. En cada instante, el número del indicador coincide con el de la sesión
   emulada, con y sin fallas.
2. Ninguna vaca ocupa la báscula al mismo tiempo que otra, salvo cuando la falla
   «dos animales» está activa; y en ese caso se ve que son dos.
3. Misma semilla, misma jornada.

Además prueba el reloj, el trazo, la ruta y que la escena se arme sin WebGL.

`test/camaras.test.ts` cubre el criterio de terminado de R-69:

1. La conversión de RGBA a grises y la calibración por proyección de esquinas dan
   lo esperado con datos armados a mano: pesos de luminancia con rojo, verde y
   azul puros, alfa ignorado, volteo de filas, error de tamaño; y con matrices
   4×4 escritas a mano, píxeles exactos, `null` detrás de la cámara y el punto de
   un cuadrilátero plano.
2. Una foto del emulador de R-57 pasada por la misma ruta que usa la vista —panel,
   cámara, RGBA, grises, lector— se lee bien, y una pantalla tapada no se
   entrega como peso.
3. La calibración rechaza un indicador fuera del cuadro o espejeado.
4. La ventana de cuadros respeta el reloj de la jornada: en pausa no crece, a
   cualquier velocidad cubre lo mismo, solo guarda la ventana reciente y no
   anota dos veces el mismo instante.

`test/recuadros.test.ts` cubre lo que dice cada recuadro, incluido el caso del
lector inseguro.
