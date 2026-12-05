# Simulador del laboratorio de captura

Genera la verdad sintética de un rancho día a día para medir después qué tanto
de esa verdad logra capturar RANCHO. Ver
[ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md) e
[INC-011](../../docs/product/increments/INC-011-laboratorio-de-captura.md).

No es la app del rancho, no se despliega y no toca Neon. Todos los datos son
sintéticos: ningún nombre, arete ni foto del rancho real.

## Correr

```bash
npm run sim -- --escenario balancan-hoy --dias 180 --semilla 7
```

Escribe en `.datos/simulador/<escenario>-<semilla>/`:

- `escenario.json`: el escenario ya resuelto con `--dias` y `--semilla`.
- `verdad.jsonl`: un evento JSON por línea, en el orden en que pasó.

El mismo escenario y la misma semilla producen el mismo `verdad.jsonl` byte por
byte. El motor no usa `Math.random()` ni la hora del reloj.

## Motor y paquetes

`src/motor/` es común a todos los tipos de rancho: avanza día a día, aplica el
crecimiento por categoría, mantiene a los animales y escribe los eventos.
`src/paquetes/` tiene un paquete por tipo de rancho:

| Paquete | Categorías | Qué genera |
| --- | --- | --- |
| `engorda-pastoreo` | `becerro` | Pesaje cada 15 días, compras y ventas por kilo, muertes raras. |
| `cria-extensiva` | `vaca`, `toro`, `becerro` | Partos, arete de la cría, destete, movimientos, muertes y faltantes. |

Un paquete declara sus categorías, sus valores por omisión, su regla de
crecimiento y qué hace cada día. El motor no sabe de engorda ni de cría.

Los valores por omisión de los paquetes son **supuestos del laboratorio**, no
datos del rancho ni recomendaciones. Se cambian desde el escenario:

```json
{
  "fechaInicio": "2026-03-01",
  "parametros": {
    "gananciaBecerroGramosPorDia": 800,
    "ruidoGananciaBecerroGramos": 100,
    "diasEntrePesajes": 15
  }
}
```

El motor rechaza un parámetro que el paquete no conozca. Sin `fechaInicio`, la
corrida empieza el `2026-01-01` (supuesto del laboratorio).

## Eventos de `verdad.jsonl`

Cada evento trae `tipo` y `dia` (`AAAA-MM-DD`). Los kilos y el dinero viajan
como texto decimal; adentro del motor el peso vive en gramos enteros y el
dinero en centavos enteros.

| `tipo` | Qué dice |
| --- | --- |
| `alta` | Animal del hato inicial, con sus datos y peso. |
| `compra` | Lote comprado por kilo. Cada animal trae sus datos; la fecha de nacimiento puede ser desconocida (`null`). |
| `parto` | Nació una cría; trae `madreId` y los datos de la cría. |
| `arete` | Se puso el arete SINIIGA sintético a un animal que nació sin él. |
| `destete` | Se destetó una cría. No la saca del hato. |
| `movimiento` | El animal cambió de potrero (`de` y `a`). |
| `pesaje` | Peso medido en báscula (`calidad: "measured"`). |
| `venta` | Salida por kilo, con kilos, precio por kilo e importe. |
| `muerte` | Muerte; la causa puede ser desconocida (`null`). |
| `faltante` | El animal no se encontró en el conteo. |

Los emuladores y el árbitro de las tareas siguientes leen este archivo; no
recalculan la verdad.

## Básculas emuladas (R-54)

`src/basculas/` tiene tres indicadores emulados que hablan distinto
(`flujo-continuo`, `pregunta-respuesta`, `paquete-con-estable`), un puerto
serial falso de `@serialport/binding-mock` y el lector que abre el puerto y
entrega las lecturas normalizadas de `@rancho/captura`.

```bash
npm run sim:bascula -- --estilo paquete-con-estable --peso 352.4 --semilla 7
```

Detalle en [`src/basculas/README.md`](src/basculas/README.md).

## Detector de perfil (R-55)

Ante una báscula que nadie configuró, el detector lee lo que manda y propone el
perfil de estilo que mejor lo explica:

```bash
npm run captura:detectar -- --archivo captura.txt
```

El archivo de captura es texto plano con encabezado y bytes en escapes. Si
ningún perfil conoce los bytes, el comando lo dice y apunta a la lectura por
cámara. Formato y detalle en
[`packages/captura`](packages/captura/README.md#formato-del-archivo-de-captura)
y [`src/basculas/README.md`](src/basculas/README.md#detector-de-perfil-r-55).

## Pantalla de un indicador de 7 segmentos (R-57)

`src/pantalla/` genera la foto que un celular le tomaría a la pantalla de un
indicador sin salida de datos —el caso del IBN ARGON-600 que probablemente tiene
Balancán— para probar el lector de R-58 sin báscula conectada. Ver INC-013 y
[ADR-021](../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).

```bash
npm run sim:pantalla -- --semilla 7 --estilo lcd --png
```

Deja las fotos y su `verdad.json` en `.datos/pantalla/`. Sin `--png` escribe
PGM. Sin `--semilla` cada foto usa la suya; `--estilo` y `--texto` cambian la
muestra.

La imagen es `ancho`, `alto` y un `Uint8Array` en grises: exactamente lo que el
lector de producción recibe. Junto a cada foto va la verdad: el texto que
mostraba la pantalla y la región de los dígitos como cuatro esquinas, ya
deformadas por la cámara. La región sale de la misma homografía que los pixeles.

| Estilo | Qué se ve |
| --- | --- |
| `led` | Carcasa oscura y segmentos rojos claros: en grises, claros sobre fondo casi negro. |
| `lcd` | Carcasa clara y fondo verdoso: en grises, segmentos oscuros sobre fondo claro. |

Fallas configurables, cada una con su intensidad de 0 a 1: `ruido`,
`desenfoque`, `reflejo` del sol, `pocaLuz`, `giro` y `perspectiva` del celular,
`segmentoFundido` y `parpadeo` entre dos números. Las intensidades son supuestos
del laboratorio: 1 es «casi no se lee», no un valor medido en campo. Aun con
todas en cero la misma semilla da la misma imagen byte por byte; el ruido sale
de una mezcla de la semilla con la posición del píxel, nunca de `Math.random()`.

## Captura manual emulada (R-49)
`src/captura/` toma la verdad y arma lo que una persona registraría en RANCHO:
alta de animal, marca, nacimiento, sesión de pesaje y salida. Por cada evento
decide si lo registra, con qué retraso y con qué error (arete equivocado, peso
con error de dedo o fecha corrida). Un renglón olvidado se manda como **hueco**,
no como baja; un peso de báscula es `measured` y uno tecleado de un mensaje es
`declared`.

Las tasas viven en `captura` del escenario. Lo que el escenario no configura se
usa con los supuestos del laboratorio y la corrida lo reporta como supuesto:

```json
{
  "captura": {
    "tasaOlvido": 0.1,
    "tasaOlvidoPesaje": 0.1,
    "tasaErrorArete": 0.02,
    "tasaErrorPeso": 0.02,
    "tasaErrorFecha": 0.03,
    "retrasoMaximoDias": 2,
    "pesoPorMensaje": 0.3
  }
}
```

Contra un RANCHO local:

```bash
RANCHO_URL=http://127.0.0.1:4310 \
RANCHO_USUARIO=propietario \
RANCHO_CONTRASENA=... \
npm run sim:captura -- --escenario balancan-hoy --dias 60
```

El cliente solo acepta `127.0.0.1` o `localhost`; rechaza cualquier otro host y
Neon antes de abrir conexión. Habla únicamente por HTTP y arma los cuerpos con
`@rancho/api-contracts`; no importa `apps/api/src`.

`npm run sim:e2e` construye la app y corre `balancan-hoy` por 60 días contra la
app real sobre la base desechable de las pruebas de punta a punta. Falla si un
solo comando es rechazado.

## Árbitro y reporte de línea base (R-50)

`src/arbitro/` compara la verdad con lo que quedó en RANCHO. Lee la ficha y la
lista de animales por las rutas de lectura, y los pesos y los eventos por las
exportaciones (`/api/exports/weights`, `/api/exports/events`). No importa
`apps/api/src` ni pide rutas nuevas.

Corre la captura manual (R-49) y el árbitro de una vez:

```bash
RANCHO_URL=http://127.0.0.1:4310 \
RANCHO_USUARIO=propietario \
RANCHO_CONTRASENA=... \
npm run sim:linea-base -- --escenario balancan-hoy --dias 60
```

Deja en `.datos/simulador/<escenario>-<semilla>/` el escenario, la verdad y los
dos reportes: `reporte.md` para leer y `reporte.json` para comparar. El JSON no
lleva la hora del reloj: el mismo escenario y la misma semilla escriben el mismo
archivo, byte por byte.

| Métrica | Qué mide |
| --- | --- |
| Cobertura | Eventos de la verdad que tienen un hecho en RANCHO. |
| Exactitud | De los cubiertos, los que tienen el animal, el día y el valor correctos. Un peso entra dentro de ±0.5 kg. |
| Calidad honesta | Pesos `measured` en RANCHO que la traza dice que salieron de la báscula. |
| Duplicados | Hechos en RANCHO que ninguna verdad explica (un arete equivocado deja uno). |
| Toques humanos por 100 eventos | Cuántas capturas hizo la persona por cada 100 eventos. |
| Latencia | Horas entre el día del hecho y el día en que se tecleó. |
| Sin destino | Eventos que RANCHO no tiene dónde guardar (hoy: faltante, destete y movimiento). |

Un hecho que el emulador no mandó se cuenta como **no enviado**, aparte de un
faltante (se mandó y no quedó). Un hueco de pesaje no cubre el pesaje ni suma a
los duplicados: no es un peso. `npm run sim:e2e` corre la línea base de los dos
escenarios contra la app construida.

## Recursos descargables

`npm run sim:recursos` baja lo que falte de
[`recursos.json`](recursos.json) a
`$RANCHO_RECURSOS/<tipo>/<id>-<versión>/`; sin la variable usa
`.datos/recursos/`. En la laptop de David, `RANCHO_RECURSOS` es
`D:\Downloads\rancho`.

El script verifica la huella SHA-256, guarda `LICENCIA.txt` junto al recurso y
actualiza `manifiesto.json` con URL, licencia, tamaño, huella y fecha. Lo que ya
está con la huella correcta no se vuelve a bajar. Un archivo con huella distinta
falla sin dejar el archivo a medias.

Solo se aceptan licencias que permiten vender el producto (ADR-020): MIT,
Apache-2.0, BSD, ISC, CC0 y CC-BY. Un recurso con `url` y `huella` en `null`
queda pendiente y se omite con un aviso: falta que David complete la URL directa
y su huella. Hoy el paquete «Farm Animals» de Quaternius está en ese estado.

## Vista 3D del rancho (R-51)

`npm run dev:sim` abre la vista en el navegador. Lee las corridas que
`npm run sim` ya dejó en `.datos/simulador/` y reproduce su `verdad.jsonl` día
por día sobre un rancho armado con el escenario:

```bash
npm run sim -- --escenario balancan-hoy     # 21 cabezas
npm run sim -- --escenario tradicional-100  # 100 vacas
npm run dev:sim                             # http://localhost:5199
```

**Qué se ve.** Terreno, potreros y cercas generados del escenario, casco,
corral, manga con su báscula y un bebedero por potrero. Las vacas se mueven de
potrero cuando la verdad lo dice (`movimiento`), van a la manga el día que
tienen `pesaje` y dejan de verse el día de su `venta`, `muerte` o `faltante`.

**Controles.** Reproducir/pausar (o la barra espaciadora), velocidad de ¼ a 30
días por segundo, barra de tiempo, salto a una fecha, ir al principio o al
final, y selector de corrida para pasar de un tipo de rancho a otro. Arrastrar
gira la cámara; la rueda acerca.

**Ficha del animal.** Al tocar una vaca se ve su arete (o «sin arete todavía»),
su categoría, su **peso real del día** —el del último `pesaje` de la verdad, sin
interpolar— y su potrero. El indicador de la báscula muestra el número del
último pesaje de la corrida hasta ese día.

**Qué sale de la verdad y qué no.** El potrero, el peso, la manga y la salida
salen de `verdad.jsonl`. El metro exacto dentro del potrero es presentación
estable —la verdad dice el potrero, no la coordenada— y se deriva de un hash del
animal, nunca de `Math.random()`. La misma corrida dibuja siempre el mismo
rancho.

**Modelos 3D.** Si el paquete «Farm Animals» de Quaternius está en
`RANCHO_RECURSOS`, se usa su malla de vaca; si no, figuras simples. La vista
nunca falla por un recurso faltante: avisa y sigue.

**Mil vacas.** Las vacas se dibujan con un solo `InstancedMesh` y el cuadro se
calcula una vez por día, no por cuadro. Hay una prueba que recorre 40 días de
1,000 animales con el presupuesto de 16 ms por cuadro.

**Pruebas sin navegador.** `src/vista/` separa la lógica pura —lectura de la
corrida, reloj de reproducción, reparto de las vacas, armado de la escena— de lo
que toca el DOM (`vista/main.ts`). Todo eso corre en Vitest con un escenario y
una verdad escritos a mano.


