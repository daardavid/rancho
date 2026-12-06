# Básculas emuladas (R-54)

Tres indicadores que hablan distinto, por un puerto serial falso, y el lector
que los entiende. Ver [INC-012](../../../docs/product/increments/INC-012-capa-universal-de-basculas.md)
y [ADR-020](../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md).

Nada de aquí es una marca. Los formatos son inventados para el laboratorio;
`OQ-SCALE-001` sigue abierta y un perfil de báscula real entra solo con su
manual o con tramas capturadas.

## Los tres estilos (`src/basculas/perfiles.ts`)

Los tres son seriales, ASCII, con retorno de carro y salto de línea (CR LF) al
final de cada mensaje, y mandan el peso en kilos o libras con signo opcional.
`Q` es «quieto» y `M` es «moviéndose».

| Estilo | Cuándo manda | Trama | Neto o bruto |
| --- | --- | --- | --- |
| `flujo-continuo` | Todo el tiempo, sin que nadie pregunte. | `Q,352.500,kg` / `M,352.500,kg` | No lo dice |
| `pregunta-respuesta` | Solo contesta a la pregunta `P` y un fin de línea. | `=352.500kg` / `~352.500kg` | No lo dice |
| `paquete-con-estable` | Todo el tiempo, en paquetes con banderas. | `#W;N;352.500;kg;Q` / `#W;B;361.000;kg;M` | Sí (`N` neto, `B` bruto) |

Los perfiles son datos: se validan con `parsearPerfil` de `@rancho/captura` y el
intérprete de ese paquete los lee. El lector no tiene ni un patrón escrito a
mano.

## Las tramas (`src/basculas/tramas.ts`)

`cuerpoDeLaTrama`, `tramaDePeso` y `tramaDeBasura` arman los bytes de un estilo a
partir de un peso ya redondeado. Es la parte **pura** de R-54, sin Node, sin
`serialport` y sin `three`, y por eso la comparten el aparato de esta carpeta y el
panel del cable de la vista ([R-70](../../../src/vista/README.md#el-panel-del-cable-r-70)):
los bytes del aparato y los del panel salen de la misma función y no pueden
separarse. El ruido del laboratorio (`ruido`) vive aquí por la misma razón.

| Función | Qué hace |
| --- | --- |
| `cuerpoDeLaTrama(estilo, peso)` | El mensaje sin fin de línea: `Q,352.5,kg`, `=352.5kg`, `#W;N;352.5;kg;Q`. |
| `tramaDePeso(estilo, peso)` | El mismo mensaje con el fin de línea del perfil, en bytes. |
| `tramaDeBasura(estilo, semilla, ms, canal)` | Una línea de basura con fin de línea, para el cable con ruido. |

## El aparato (`src/basculas/aparato.ts`)

`crearAparatoEmulado` simula lo que el indicador muestra. Es una **función del
tiempo**: pedir dos veces el mismo instante da los mismos bytes. No usa
`Math.random()` ni el reloj; el ruido sale de mezclar la semilla con el
instante.

Simula:

- un animal que sube: el peso oscila y el indicador todavía no marca estable;
- la plataforma que se asienta y el indicador que marca estable en el peso
  redondeado a su graduación;
- ruido de lectura, siempre dentro de la graduación cuando ya está estable;
- una tara configurada en la plataforma (solo con `tipoDePeso: 'bruto'`);
- un segundo animal que se sube encima del primero (`segundoAnimal`);
- el animal que se baja (`bajadaEnMs`);
- el cable que se cae y vuelve (`desconexion`);
- bytes basura (`probabilidadDeBasura`).

El peso que manda es el de la plataforma: si hay dos animales, manda la suma.
No decide de quién es; eso lo dice quien capture.

## El lector (`src/basculas/lector.ts`)

`crearLectorDeBascula` abre el puerto con `serialport`, le entrega los bytes al
intérprete de `@rancho/captura` y produce eventos:

| Evento | Qué dice |
| --- | --- |
| `conexion` | `abierta`, `desconectada`, `reintentando`, `reconectada` o `cerrada`, con el motivo en español. |
| `lectura` | Una `LecturaDePeso` `measured`, con sus avisos si los hay. |
| `descarte` | Un motivo del intérprete (`inestable`, `no-coincide`, `peso-invalido`, `incompleto`…) y el texto que se descartó. |

En `pregunta-respuesta` manda la pregunta del perfil al abrir y cada `cadaMs`.

### Reglas

- **Un peso, una lectura.** El mismo número repetido no se entrega dos veces;
  un número que cambia más que `resolucionGramos` es un pesaje nuevo.
- **Un salto grande se marca.** Un peso que salta más que `saltoMaximoGramos`
  desde la última lectura se entrega con el aviso `salto-de-peso`: puede haber
  un segundo animal encima. Nunca se calla.
- **Desconexión no inventa peso.** Lo que quedó a media trama sale como
  `incompleto`. Al volver el cable se reabre el puerto y el mismo número es un
  pesaje nuevo.
- **Solo estable es `measured`.** Lo inestable se queda en `descartes`.

`saltoMaximoGramos` (30 kg por omisión) y `resolucionGramos` (1 kg por omisión)
son **supuestos del laboratorio**, no verdad del rancho.

## El puerto falso (`src/basculas/puerto-falso.ts`)

`crearPuertoFalso` crea un puerto de `@serialport/binding-mock` con un aparato
del otro lado y un reloj propio: la corrida lo avanza con `avanzarHasta(ms)` o
`correr()`, sin `setTimeout`. Lo que el cable no llevó en su momento no se
entrega después.

## Correr

```bash
npm run sim:bascula -- --estilo paquete-con-estable --peso 352.4 --semilla 7
```

Imprime, evento por evento, lo que el lector entendió, con una desconexión a la
mitad. `--estilo` acepta los tres ids; `--graduacion` acepta una de
`GRADUACIONES_VALIDAS` (1000, 500, 200, 100, 50, 20, 10, 5, 2 o 1 g).

## Detector de perfil (R-55)

`npm run captura:detectar` lee una captura de bytes de una báscula desconocida
y propone, de entre los tres perfiles de estilo, el que mejor la explica. Si
ninguno lo logra, lo dice y apunta a la lectura por cámara en vez de inventar
un formato.

```bash
npm run captura:detectar -- --archivo captura.txt
npm run captura:detectar -- --archivo captura.txt --peso 352.4
```

La captura es texto plano; el formato está documentado en el README de
[`packages/captura`](../../../packages/captura/README.md#formato-del-archivo-de-captura):

```text
# Captura de la báscula de la manga
peso_conocido: 352.4
velocidad: 9600
---
Q,352.500,kg\r\n
Q,352.500,kg\r\n
```

`src/basculas/deteccion.ts` tiene el formateo en español y
`src/basculas/detectar-cli.ts` el comando.

| Pieza | Qué hace |
| --- | --- |
| `detectarPerfil` (`@rancho/captura`) | Ordena los perfiles por qué tan bien explican los bytes, con puntaje y motivos. |
| `leerCapturaDeArchivo` | Lee el archivo de captura con escapes y encabezado, y dice la línea cuando algo está mal. |
| `planDeConexion` | Qué final de línea y qué velocidades probar, en orden. La velocidad **no** se confirma desde los bytes. |

Las pruebas de `test/deteccion.test.ts` arman la captura con el aparato de
R-54 (ruido, basura y un corte de cable) y confirman que, para cada estilo, el
detector pone su perfil primero.
