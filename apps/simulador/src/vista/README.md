# La vista del simulador (R-51, R-68, R-69, R-70, R-73)

Dos pantallas para ver el rancho simulado sin la app del rancho:
el [calendario de R-51](#el-calendario-r-51) y la
[jornada de pesaje](#la-jornada-r-68-y-r-73). Las dos leen lo que `npm run sim` dejó en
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
| `src/vista/escena-jornada.ts` | Escena de la manga (Three.js), con sus materiales. | Sí, sin WebGL |
| `src/vista/materiales.ts` | Qué textura, qué cielo y qué vaca usa cada parte, con y sin recursos; las calidades. | Sí |
| `src/vista/sol.ts` | La luz del sol y el color del cielo según la hora de la jornada. | Sí |
| `src/vista/pelaje.ts` | El pelaje de cada vaca, a partir de su id. | Sí |
| `src/vista/vacas-animadas.ts` | Las vacas con modelo y animación de caminar. | Sí, sin WebGL |
| `src/vista/texturas.ts` | Baja las texturas y el HDRI del servidor de la vista. | No (red) |
| `src/vista/panel-del-cable.ts` | Los bytes que manda el indicador del cable y lo que el intérprete de R-53 saca de ellos. | Sí |
| `src/vista/panel-del-cable-texto.ts` | Lo que el panel del cable dice en pantalla: consola, lecturas, descartes y la comparación con la cámara. | Sí |
| `vista/arranque.ts` | Elige la pantalla según la ruta. | No |
| `vista/main.ts` | Calendario: cámara, controles, toques. | No |
| `vista/jornada-mando.ts` | Jornada: cámara, controles, panel del animal y panel del cable. | No |

## El calendario (R-51)

Vista de pájaro del rancho. Cada vaca se dibuja en el potrero que dice la verdad
(`alta`, `movimiento`) y las que se pesaron ese día van a la manga. El metro
exacto dentro del potrero es presentación estable, no verdad del rancho. Se
puede reproducir día por día, saltar a una fecha y tocar una vaca para ver su
ficha.

## La jornada (R-68 y R-73)

Un día de pesaje a escala de segundos, como se ve en campo: las vacas esperan en
el corral, entran a la manga una por una, suben a la báscula, el indicador oscila
hasta quedar fijo y salen por la puerta. Ver
[INC-014](../../../../docs/product/increments/INC-014-modo-jornada.md) y
[ADR-022](../../../../docs/architecture/adr/ADR-022-modo-jornada.md).

Desde R-73 se ve como un rancho de verdad: cielo HDRI, sol por hora del día,
texturas de pasto, tierra, madera y metal, y vacas con el modelo de Quaternius y
su animación de caminar.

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

### Cómo se ve el rancho (R-73)

| Parte | De dónde sale |
| --- | --- |
| El pasto del terreno y la tierra con lodo del corral | Texturas de Poly Haven (CC0) en `RANCHO_RECURSOS`, con repetición según la calidad. |
| La madera de los corrales y el metal de la manga y la báscula | Texturas de Poly Haven (CC0) de `RANCHO_RECURSOS`. |
| El color del cielo y la luz del sol por hora | `src/vista/sol.ts`, a partir del avance de la jornada. |
| El HDRI del cielo | `cielo-venice-sunset` de Poly Haven (CC0), si está descargado. |
| Las vacas y su animación de caminar | El paquete «Farm Animals» de Quaternius (CC0). |
| El pelaje de cada vaca | `src/vista/pelaje.ts`: depende solo del id del animal. |
| Qué tan lejos va la repetición de cada textura, cuántas sombras y cuántas vacas animadas | La calidad elegida (abajo). |

**La hora del sol es presentación, como el metro del corral.** La verdad
sintética no registra a qué hora se pesó un animal: la jornada dura segundos y se
dibuja como un día de trabajo completo, así que el sol va de las 6:30 a las
17:30 en esa misma escala comprimida. No hay clima ni lluvia (fuera de alcance de
R-73): es el mismo cielo limpio a distintas horas.

**El pelaje es presentación, no verdad.** La verdad no dice de qué color es un
animal. El mismo id da siempre el mismo pelaje, así que el animal se ve igual al
recargar, en otra corrida del mismo escenario y en el calendario.

### La calidad del dibujo

El selector «Calidad» tiene tres posiciones, y la ruta la guarda
(`#/jornada?...&calidad=media`):

| Calidad | Sombras | Pixel ratio | Vacas animadas | Repetición de pasto |
| --- | --- | --- | --- | --- |
| Baja | No | 1 | Ninguna (figuras simples) | 8 |
| **Media** | Sí, 1024 px | 1.5 | 4 | 14 |
| Alta | Sí, 2048 px | 2 | 10 | 22 |

Media es la que tiene que ir a **30 cuadros por segundo o más en la laptop de
David**. Apagar las sombras y el suavizado de bordes es lo que más alivia a una
GPU integrada, y por eso «baja» los apaga; el suavizado no se puede cambiar en
caliente, así que pasar a o desde «baja» recarga la vista. Las vacas animadas
usan un esqueleto cada una, así que su número es lo segundo que más cuesta; las
que esperan en el corral van como figura fusionada.

### El indicador es una caja

El indicador de la manga es una carcasa oscura con su pantalla, como un indicador
comercial: no copia ninguna marca. La pantalla es la foto del emulador de R-57,
igual que antes de R-73; la caja se agregó para que se vea como el aparato que
está en la manga y no como un plano flotando en un poste.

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

### Qué pasa si falta un recurso

**La vista nunca falla por un recurso faltante**
([ADR-022](../../../../docs/architecture/adr/ADR-022-modo-jornada.md)). Lo que
falta cae en una figura de color plano y la vista avisa arriba, en lenguaje del
rancho y con la instrucción para arreglarlo:

- Sin ningún recurso: «el rancho se dibuja con figuras simples. Corre
  `npm run sim:recursos`».
- Sin una textura: «falta la textura de la madera de los corrales: esas partes
  van de color plano».
- Sin cielo HDRI: el cielo va de un color.
- Sin modelo de vaca: las vacas van como figuras simples.

Esa lógica vive en `src/vista/materiales.ts` y se prueba con recursos completos,
con algunos y con ninguno.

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

## El panel del cable (R-70)

El botón «Ver el cable de la báscula», abajo a la izquierda, abre un panel que se
cierra con la ×, con `Escape` o volviendo a tocar el botón. Ver
[INC-014](../../../../docs/product/increments/INC-014-modo-jornada.md).

El panel enseña tres cosas del **mismo día que corre**:

| Bloque | Qué muestra |
| --- | --- |
| Los bytes del cable | Las tramas que mandaría un indicador con RS-232, en texto (`Q,352.5,kg\r\n`) y en hexadecimal, desplazándose con el reloj. |
| Lo que el intérprete saca | Las lecturas de R-53 con su perfil: peso, arete, calidad (`medido`) y tipo de peso, más lo que no fue peso con su motivo en palabras. |
| Cable contra cámara | Para el animal que está en la báscula, el peso de la verdad, el que dio el cable (`measured`) y el que leyó la cámara (`observed`). |

### Los bytes son los mismos que los del aparato

El armado de las tramas vive en `src/basculas/tramas.ts`: la parte pura de R-54,
separada del aparato emulado para que corra igual en Node y en el navegador. Ni el
aparato de R-54 ni el panel escriben un formato por su cuenta —los dos llaman a
`cuerpoDeLaTrama`—, así que no pueden separarse. `test/panel-del-cable.test.ts`
compara los tres caminos byte por byte: la función pura, el aparato de R-54 y la
línea que guardó el panel.

### El selector de estilo

Los tres perfiles de R-54, con su conexión y su trama de ejemplo:

| Estilo | Trama |
| --- | --- |
| Flujo continuo | `Q,352.5,kg` quieto · `M,352.5,kg` moviéndose |
| Pregunta y respuesta | `=352.5kg` quieto · `~352.5kg` moviéndose; el panel pregunta cada 200 ms |
| Paquete con bandera | `#W;N;352.5;kg;Q` neto · `#W;B;361;kg;M` bruto |

El detector de perfiles no está en la vista: se elige el estilo a mano.

### Qué sale de la verdad y qué del laboratorio

| Dato | De dónde sale |
| --- | --- |
| Qué animales, con qué arete y con qué kilos | La verdad de la corrida. |
| Cuándo sube cada uno y cuándo se asienta | El emulador de sesión de R-59, el mismo reloj de la cámara. |
| Cómo habla el indicador | Los perfiles de R-54, con `src/basculas/tramas.ts`. |
| La graduación (1 g) | Supuesto del laboratorio, para que el cable y la pantalla digan el mismo número. |
| Los tipos de peso | `neto` en el panel: la plataforma no trae tara. |

El cable **no copia las fallas de la cámara**: el lodo tapa la pantalla que ve el
celular y eso no le pasa al cable. Los dos animales que suben juntos sí, porque
eso pesa en la plataforma. Un animal que se regresó de la manga no tiene bytes: no
hubo peso que mandar. Y uno que se va sin que el número se fije (la falla
`sin-asentar` de R-59) sube durante todo su paso por la plataforma: el cable nunca
lo da por estable, ni en el instante exacto en que termina su subida.

### Una lectura por peso

Un indicador de flujo repite el número congelado diez veces por segundo. El panel
enseña una lectura por peso y le cuenta las tramas (`27 tramas`), como hace el
lector de R-54, en vez de apilar la misma línea. Las tramas del cable sí se ven
todas en la consola, porque ahí lo que importa es lo que salió por el puerto.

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

`test/panel-del-cable.test.ts` y `test/panel-del-cable-texto.test.ts` cubren el
criterio de terminado de R-70:

1. Para una sesión emulada, las lecturas estables del panel coinciden con los
   pesos de la verdad **en los tres estilos**: una lectura por animal, en el
   orden de la báscula, con calidad `measured` y su instante de la jornada.
2. La parte pura que arma las tramas da **los mismos bytes en Node y en la
   vista**: la función pura, el aparato de R-54 y la línea que guardó el panel
   coinciden byte por byte, y el archivo de las tramas no importa `node:`,
   `serialport` ni `three`.

Además: un indicador inestable no entrega pesos, el cero no es un peso, un animal
que se regresó no tiene bytes, un animal que nunca se asentó no tiene ninguna
ventana estable (ni en el instante en que termina de subir), la ventana se
desplaza con el reloj y la comparación muestra el cable y la cámara con su
calidad, sin mezclarlos y sin adelantar una lectura que el reloj todavía no
alcanza.

`test/vista-realista.test.ts` cubre el criterio de terminado de R-73:
1. La lógica que elige materiales y modelos funciona **con y sin recursos**: con
   todos encuentra la difusa 1k, el HDRI y la vaca; con algunos avisa
   exactamente lo que falta; sin ninguno devuelve todo en `null` y avisa; nunca
   lanza.
2. El **color de cada vaca depende solo de su id**: el mismo id da el mismo
   pelaje, el resultado no cambia si se pide solo o en medio del hato, el hato no
   es de un solo color y no usa `Math.random`.
3. La escena se arma con y sin texturas, y el sol de la escena cambia de lado
   entre la mañana y la tarde.
4. Las tres calidades crecen en lo que cuestan y «baja» apaga las sombras y el
   suavizado.
