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

## Lo que este paquete no decide

- Los perfiles de una báscula real. `OQ-SCALE-001` sigue abierta: no se
  inventa el formato de la IBN ARGON. Un perfil de marca entra solo con su
  manual o con tramas reales capturadas.
- Qué animal se pesó. El peso no trae arete; la identificación sigue siendo
  del dueño en la sesión (`BR-WEIGH-003`).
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
