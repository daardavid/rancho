# @rancho/captura — capa universal de básculas

El lugar común entre una báscula y RANCHO: el peso normalizado y la forma de
describir un aparato sin escribir código nuevo para cada marca. Ver
[INC-012](../../docs/product/increments/INC-012-capa-universal-de-basculas.md),
[ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md) y el
puerto `WeightMeasurement` de
[integrations.md](../../docs/architecture/integrations.md).

Este paquete **no abre puertos ni habla con aparatos**. Describe, interpreta
bytes y entrega un hecho. Quien abre el cable es la tarea que lo use (R-54 en
adelante).

## Tres piezas

| Pieza | Qué hace |
| --- | --- |
| `PerfilDeBascula` | Describe una báscula: cómo se conecta y cómo manda el peso. Es un dato, no código. |
| `LecturaDePeso` | El hecho normalizado: kilos como texto con tres decimales, unidad original, instante, estable, neto o bruto, referencia opaca y calidad. |
| `crearInterprete` | Perfil + bytes adentro, lecturas y descartes afuera. |
| `detectarPerfil` | Bytes de una báscula desconocida adentro, perfiles ordenados por qué tan bien los explican afuera. |

## Reglas que el paquete no deja romper

- **Solo una lectura estable por conexión de datos es `measured`.** Una lectura
  inestable **no se entrega como peso**: sale en `descartes` con
  `motivo: 'inestable'` y su texto en `lecturaInestable`, para mostrar el peso
  que se mueve sin que se confunda con uno anotable.
- **La calidad no la elige el adaptador.** `crearLecturaDePeso` la deriva del
  origen y de la estabilidad, y `lecturaDePesoSchema` rechaza un `measured` que
  no venga de un cable estable. Una lectura por cámara (`origen: 'pantalla'`)
  es `observed` aunque el indicador marque estable
  ([ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
- **Los kilos nunca pasan por `number`.** Se convierten con aritmética entera
  (`BigInt`) y viajan como texto con tres decimales, igual que `numeric(12,3)`.
  Libras usan el factor exacto 1 lb = 0.45359237 kg.
- **Un peso negativo no es un peso.** Una báscula sin tarar no produce un
  becerro flaco: se descarta con su motivo.
- **Neto o bruto se guarda cuando el indicador lo dice.** `tipoDePeso: null` es
  «el aparato no lo dice», y eso es distinto de decir que es neto.
- **El dominio no conoce marcas.** La lectura trae una referencia opaca del
  instrumento (`referenciaInstrumento`), no un modelo.

## Cómo se describe una báscula

Un perfil es un objeto con `id`, `nombre`, `descripcion`, `conexion` y
`formato`. `validarPerfil` lo revisa y, cuando algo falla, devuelve la lista de
campos con un mensaje en español:

```ts
import { validarPerfil } from '@rancho/captura'

const resultado = validarPerfil(perfil)
if (!resultado.ok) {
  // resultado.problemas = [
  //   { campo: 'conexion.baudRate', mensaje: 'baudRate debe ser 300 o más' },
  //   { campo: 'formato.estable.grupo', mensaje: 'el grupo «congelado» no existe en formato.peso.patron' },
  // ]
}
```

El perfil se rechaza también cuando:

- la expresión regular del peso no compila;
- no trae un grupo con nombre `peso`;
- `unidad.grupo`, `estable.grupo` o `netoBruto.grupo` nombran un grupo que el
  patrón no tiene (si no, el intérprete leería basura en silencio);
- el separador es de fin de línea y la conexión dice `finDeLinea: 'ninguno'`;
- `estable: 'siempre'` aparece en un perfil que no se pregunta, porque en un
  flujo continuo sin bandera nadie sabe si el animal todavía se mueve;
- un comando o separador usa un escape que no existe (`\q`) o letras que no
  caben en un byte;
- una unidad o un valor de neto está repetido.

### Conexión

```ts
type Conexion =
  | { tipo: 'serial'; baudRate: number; dataBits: 7 | 8; stopBits: 1 | 2; paridad: 'none' | 'even' | 'odd'; finDeLinea: FinDeLinea }
  | { tipo: 'bluetooth' | 'usb-teclado' | 'red'; finDeLinea: FinDeLinea }

type FinDeLinea = 'lf' | 'cr' | 'crlf' | 'ninguno'
```

Bluetooth, USB como teclado y red describen solo el final de línea: abrir el
puerto, emparejar o hablar un protocolo de red es de la tarea que conecta
(R-54 y después). Este paquete no elige puerto ni protocolo.

### Formato

| Campo | Qué dice |
| --- | --- |
| `separadorDeMensajes` | `fin-de-linea` (el de la conexión), `caracter` (un byte con escapes) o `ninguno` (el mensaje se reconoce por el patrón). |
| `peso.patron` | Expresión regular con un grupo con nombre `peso`. Los demás grupos nombran campo: `unidad`, `estable`, `neto`. |
| `unidad` | `fija` (una sola unidad) o `grupo` (el mensaje dice `kg` o `lb` a través del grupo). |
| `estable` | `grupo` (una bandera: solo los valores de `valoresEstables` cuentan) o `siempre` (el aparato solo manda el peso cuando ya se congeló). `siempre` exige `peticion` de tipo `comando`: un flujo continuo sin bandera no puede declararse estable. |
| `netoBruto` | `grupo` (con `valoresNeto` y `valoresBruto`) o `no-lo-dice`. |
| `peticion` | `ninguna` o `comando` (bytes a mandar, cuánto esperar y cada cuánto repetir). |

`textoAConBytes` traduce `\r`, `\n`, `\t`, `\\` y `\xHH`; cualquier otro
escape es un error, porque un byte que nadie quiso es peor que uno que no se
manda.

## Cómo se interpreta

```ts
import { crearInterprete, parsearPerfil } from '@rancho/captura'

const perfil = parsearPerfil(perfilJson) // lanza con el primer problema
const interprete = crearInterprete(perfil, {
  referenciaInstrumento: 'puerto-1', // opaca, del adaptador
  reloj: () => new Date(), // se inyecta para que la misma trama sea reproducible
})

const { lecturas, descartes } = interprete.empujar(bytes)
// al cerrar la conexión
const resto = interprete.terminar() // lo cortado a la mitad sale como 'incompleto'
```

`empujar` recibe bytes en el pedazo que lleguen: junta lo que falta y no
adivina mensajes a medias. `terminar` cierra: lo que quedó pendiente es un
`incompleto`, no un peso.

Motivos de descarte: `mensaje-vacio`, `no-coincide`, `sin-peso`,
`unidad-desconocida`, `peso-invalido`, `inestable`, `incompleto`,
`demasiado-largo`.

## Identidad por voz (R-60)

La identidad del animal en una sesión de pesaje llega por voz —el arete dicho en
voz alta y ya transcrito— o por un bastón RFID. Ver INC-013 y
[ADR-021](../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).

```ts
import { leerAreteDicho, leerIdentidadDeVoz } from '@rancho/captura'

leerAreteDicho('cuatro dos')                  // { ok: true, arete: '42', … }
leerAreteDicho('cuarenta y dos')              // { ok: true, arete: '42', … }
leerAreteDicho('el cero cuarenta y dos')      // { ok: true, arete: '042', … }
leerAreteDicho('la pinta del ochenta y siete') // { ok: true, arete: '87', … }
leerAreteDicho('arete 1 2 3 4')               // { ok: true, arete: '1234', … }
leerAreteDicho('ya subió')                    // { ok: false, motivo: 'sin-numero' }

const lectura = leerIdentidadDeVoz('arete cuarenta y dos', '2026-05-01T16:00:12.000Z')
// lectura.lectura = { arete: '42', fuente: 'voz', ocurridoEn, confianza, textoOriginal }
```

Reglas que el lector no rompe:

- **El arete se guarda tal como se dijo**, como texto. No completa dígitos que no
  se dijeron (`cuarenta y dos` es `42`, no `042`), no recorta los ceros que sí se
  dijeron (`el cero cuarenta y dos` es `042`) y no decide cuántos dígitos tiene
  un arete oficial. `OQ-ID-001` sigue abierta.
- **Si no hay un número claro, no hay arete.** Devuelve `ok: false` con su motivo
  (`texto-vacio`, `sin-numero`, `ambiguo`, `correccion`, `demasiado-largo`), no un
  arete a medias.
- **Dígito por dígito o en número.** «cuatro dos» y «cuarenta y dos» llegan a 42
  por caminos distintos; la gramática española decide cuál es, no una lista de
  aretes conocidos. Un número junto a una cantidad («subieron cuarenta y dos
  animales») sale como `ambiguo` si nada anuncia el arete.
- **Una palabra guía manda.** «arete», «pinta», «número» y «marca» filtran el
  número que vale cuando la frase trae más de uno. «perdón» o «digo» reinician:
  solo cuenta lo que se dijo después.
- **La confianza es la menor** entre la del lector y la del transcriptor.

`LecturaDeIdentidad` (`lecturaDeIdentidadSchema`) es el hecho que R-61 y R-62
consumen: `arete`, `fuente` (`'voz'` o `'rfid'`), `ocurridoEn`, `confianza` y
`textoOriginal`. La identidad **nunca se inventa**: un peso sin lectura queda sin
animal y lo marca el emparejador, no este paquete.

## Identidad por bastón RFID (R-62)

Un bastón de aretes electrónicos de manga no manda un protocolo propio: escribe
como un teclado el número del arete ISO 11784 —tres dígitos de país y doce del
número nacional, país `484` para México— y su final de línea. El número puede
venir con o sin un espacio entre el país y el nacional según el aparato.

```ts
import { crearLectorDeBaston, leerIdentidadDeRfid } from '@rancho/captura'

leerIdentidadDeRfid('484000123456789', '2026-05-01T15:59:59.200Z')
// { ok: true, lectura: { arete: '484000123456789', fuente: 'rfid', … } }
leerIdentidadDeRfid('484 000123456789\r\n', '2026-05-01T15:59:59.200Z')
// el mismo arete; el texto original conserva la línea como llegó

leerIdentidadDeRfid('hola', instante)     // { ok: false, motivo: 'caracteres-invalidos' }
leerIdentidadDeRfid('48400012345678', …)  // { ok: false, motivo: 'digitos-de-menos' }
leerIdentidadDeRfid('48400012345', …)     // { ok: false, motivo: 'digitos-de-menos' }
```

Reglas que el lector no rompe:

- **La basura no da arete.** Una línea vacía, con letras, con un símbolo en
  medio o con dos espacios no es un número y sale con su motivo
  (`linea-vacia`, `caracteres-invalidos`, `digitos-de-menos`, `digitos-de-mas`,
  `demasiado-larga`, `linea-incompleta`).
- **No se completa ni se recorta ningún dígito.** Un número cortado no se
  rellena con ceros y uno largo no se trunca: los dos son una lectura que no se
  puede dar por buena.
- **El espacio es del aparato, no del número.** `484 000123456789` y
  `484000123456789` dan el mismo `arete` de quince dígitos; `textoOriginal`
  guarda la línea tal como llegó, sin su final de línea.
- **La relación con el arete SINIIGA no se decide aquí.** `OQ-ID-001` sigue
  abierta. El lector entiende el número del chip; qué animal del hato lo lleva y
  cómo se relaciona con el arete oficial es del dueño y del emparejador.

### Un puerto que entrega líneas en pedazos

Un puerto serial entrega los bytes como llegan: media línea, dos líneas juntas
o un `\r` y su `\n` en pedazos distintos. `crearLectorDeBaston` junta lo que
falta y solo entrega cuando ve el final de línea:

```ts
const lector = crearLectorDeBaston()
lector.empujar('48400012', instante)   // [] — todavía no hay línea completa
lector.empujar('3456789\r', instante)  // [] — el \r puede ser la mitad de un \r\n
lector.empujar('\n', instante)         // [una lectura de fuente rfid]
lector.terminar()                      // [] — no quedó nada a medias
```

Al cerrar la conexión, lo que quedó sin final de línea sale de `terminar` como
`linea-incompleta`, nunca como arete: no se sabe si el número estaba completo.
El lector no usa reloj; el instante lo pone el pedazo en que llegó la línea.

## Emparejador de la sesión (R-61)

`emparejarSesion` junta los pesos estables de R-59 con las lecturas de R-60 y
arma las filas candidatas de la jornada. No guarda nada: devuelve filas con sus
dudas y los aretes esperados que no se pesaron. Ver INC-013 y
[ADR-021](../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).

```ts
import { emparejarSesion } from '@rancho/captura'

const { filas, esperadosSinPeso } = emparejarSesion({
  pesos,        // los PesoEstable de detectarPesosEstables
  identidades,  // las LecturaDeIdentidad de voz o RFID
  historia: [
    // opcional: de dónde venía cada arete, para revisar la curva
    { arete: '042', ultimoPesoKilos: '180', ultimoPesoEn: '2026-04-20', gananciaDiariaKilos: '0.800' },
  ],
  esperados: ['042', '077'], // opcional: los que el dueño esperaba pesar hoy
})

filas[0].arete   // el arete propuesto, o null
filas[0].dudas   // [] es una fila limpia; si no, cada duda trae su frase
esperadosSinPeso // los huecos de pesaje, con su motivo
```

Cómo empareja:

| Fuente | Regla |
| --- | --- |
| Voz | El arete dicho va al peso cuya **subida** está más cerca, entre `adelantoDeVozMs` antes (`1500`) y `ventanaDeVozMs` después (`5000`). Si llega más tarde que `retrasoEsperadoMs` (`2000`) pero dentro de la ventana, se pega y se marca `baja-confianza`: también pudo ser el arete del animal anterior dicho tarde. |
| RFID | El arete del bastón va al **siguiente** peso estable, hasta `ventanaRfidMs` (`15000`) después. |

Cada fila lleva sus dudas, sin adivinar:

| Duda | Cuándo |
| --- | --- |
| `sin-identidad` | El peso no tiene arete. El peso se conserva; el animal lo pone el dueño. |
| `identidad-sin-peso` | Se dijo o se leyó un arete al que no le tocó ningún peso. Es su propia fila, sin kilos. |
| `arete-repetido` | El mismo arete se dijo (o se leyó en el bastón) dos veces para un peso, o aparece en dos filas. |
| `fuera-de-curva` | El peso se sale de lo que la historia del arete hacía esperar (su último peso, su día y la ganancia diaria). |
| `baja-confianza` | El peso, la identidad o el emparejamiento no son claros: poca confianza de la lectura, arete dicho tarde, dos aretes compitiendo por un peso o el bastón con dos aretes distintos. |

Lo que el emparejador **no** hace: inventar un arete, cambiar los kilos, dar de
baja a un animal o guardar la sesión. Un arete esperado sin peso es un hueco de
pesaje, se lista y ahí se queda.

### El límite honesto de la hora

La hora sola no distingue «el arete del animal anterior se oyó tarde» de «el
anterior no dijo nada»: en la manga los dos animales están a un paso y un arete
corrido cae pegadito a la subida del siguiente. El emparejador marca donde
**empieza** un corrimiento —el peso que hereda un arete que pudo ser del
anterior— y no puede marcar todo el resto sin marcar también las sesiones donde
a alguien se le olvidó un arete. La lista de `esperados` del dueño es la que
delata el corrimiento entero: sobra un arete sin peso y falta el del último
animal. R-64 mide este caso contra la verdad.

## Lo que este paquete no decide

- Los perfiles de una báscula real. `OQ-SCALE-001` sigue abierta: no se
  inventa el formato de la IBN ARGON. Un perfil de marca entra solo con su
  manual o con tramas reales capturadas.
- Qué animal se pesó. El peso no trae arete; la identificación sigue siendo
  del dueño en la sesión (`BR-WEIGH-003`).
- Qué animal corresponde a un arete dicho. El lector entiende el arete, no busca
  en el hato: eso es del emparejador (R-61), que sí empareja, pero nunca decide
  qué animal del hato es ni qué hacer con una duda: eso es del dueño.
- El perfil de estilo de cada indicador emulado: es R-54.
- La velocidad del puerto de una báscula desconocida. La captura no conserva
  los tiempos, así que el detector **no** la deduce: propone un orden y la
  prueba el aparato (R-55).

## Detector de perfil (R-55)

`detectarPerfil` recibe los bytes que una báscula desconocida mandó y los
perfiles conocidos, y los ordena por qué tan bien explican esos bytes. No
inventa un perfil que no está en la lista.

```ts
import { detectarPerfil, leerCapturaDeArchivo } from '@rancho/captura'

const captura = leerCapturaDeArchivo(textoDelArchivo)
const resultado = detectarPerfil(captura.bytes, perfilesConocidos, {
  pesoConocidoKilos: captura.pesoConocidoKilos ?? undefined,
  velocidadDeLaCaptura: captura.velocidad,
})

resultado.propuesta // el perfil que mejor explica, o null
resultado.candidatos // todos, de mejor a peor, con puntaje y motivos
```

Qué mira y cómo pondera:

| Señal | Peso sin peso conocido | Peso con peso conocido |
| --- | --- | --- |
| Mensajes con un peso que el patrón reconoce | 0.62 | 0.50 |
| Fracción que llegó estable | 0.23 | 0.15 |
| El peso se repite | 0.15 | 0.10 |
| Se acerca al peso conocido | — | 0.25 |

Un perfil se propone solo si reconoce al menos `MINIMO_DE_MENSAJES_CON_PESO`
mensajes con peso (2) y llega a `PUNTAJE_MINIMO` (50 de 100). Si ninguno lo
logra, `propuesta` es `null`, `sugerirCamara` es `true` y
`motivoSinPropuesta` dice por qué: no se rellena con el menos malo.

**Finales de línea.** Cuando el perfil separa por un carácter o ya fija un
final real, se prueba tal cual y además con los otros comunes. Cuando el
perfil no fija ninguno (separa por patrón), se prueban `\n`, `\r` y `\r\n`.
El candidato reporta `ajusteDeFinDeLinea` cuando el final que explica la
captura no es el del perfil: eso es un cambio de conexión, no de estilo.

**Velocidad.** No se deduce de los bytes. `planDeConexion` propone un orden
para probar el puerto (primero la velocidad anotada en la captura, luego la
del perfil y después las comunes) y siempre dice `velocidadConfirmada: false`.

La tolerancia contra el peso conocido es el mayor de 0.5 kg y 0.2 % del
conocido. Es un **supuesto del laboratorio**, no una regla del rancho.

### Formato del archivo de captura

Para que David grabe lo que manda su báscula real, el archivo es texto plano:

```text
# Captura de la báscula de la manga
peso_conocido: 352.4
velocidad: 9600
nota: animal de prueba, plataforma quieta
---
Q,352.500,kg\r\n
Q,352.500,kg\r\n
M,349.100,kg\r\n
```

| Clave del encabezado | Qué es |
| --- | --- |
| `peso_conocido` | Peso que se puso en la plataforma, en kilos. Opcional. |
| `velocidad` | Baudios con los que se grabó. Opcional y **no deducible** de los bytes. |
| `nota` | Texto libre. No se usa para detectar. |

Antes de la línea `---` va el encabezado; las líneas que empiezan con `#` y
las vacías se ignoran. Después de `---` van los bytes **con escapes**:
`\r`, `\n`, `\t`, `\\` y `\xHH`. Los saltos de línea del archivo son de
acomodo y no son bytes del aparato: para un retorno de carro hay que escribir
`\r`, no apretar Enter. `escribirCapturaDeArchivo` escribe el mismo formato y
lo que se escribe se vuelve a leer con los mismos bytes.

El comando `npm run captura:detectar -- --archivo <captura>` vive en
`apps/simulador` porque ahí están los perfiles de estilo; imprime la propuesta
en español y, cuando ningún perfil explica los datos, lo dice y apunta a la
lectura por cámara.

## Correr

```bash
npm run lint -w @rancho/captura
npm run typecheck -w @rancho/captura
npm test -w @rancho/captura
```
