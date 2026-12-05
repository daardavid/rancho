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
- El perfil de estilo de cada indicador emulado y el detector de perfil: son
  R-54 y R-55.

## Correr

```bash
npm run lint -w @rancho/captura
npm run typecheck -w @rancho/captura
npm test -w @rancho/captura
```
