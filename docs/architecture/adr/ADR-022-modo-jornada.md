# ADR-022: Modo jornada de la vista del simulador

## Status

Proposed

Proposed with INC-014. Accepted when David merges it into `main`. Extiende [ADR-020](ADR-020-laboratorio-de-captura.md) y usa [ADR-021](ADR-021-lectura-de-pantalla.md).

## Context

La vista de R-51 reproduce la verdad por días desde arriba. Para decidir qué equipo comprar hay que ver un día de trabajo como en campo: la manga, la báscula, lo que verían las cámaras y cómo llegan los datos a RANCHO.

## Decision

### Qué se ve

- La vista tiene dos modos: calendario (R-51) y jornada. La jornada es un día de pesaje a escala de segundos, con reloj propio, pausa y velocidad.
- La línea de tiempo de la jornada sale del emulador de sesión de R-59 y de la verdad, con semilla. La vista solo la dibuja.

### Cámaras virtuales

- Cada cámara es una cámara de Three.js que dibuja a una textura (render target). Se ven en recuadros.
- Los cuadros de la cámara del celular se leen del render target, se pasan a grises y entran al lector de `packages/captura` (R-58) en el navegador. La vista muestra lo que leyó el lector, no la verdad.
- La calibración de la pantalla sale de proyectar las esquinas del indicador con la cámara, igual que la haría la persona una vez en campo.

### Datos hacia RANCHO

- La vista habla con un RANCHO local por HTTP (por omisión `http://127.0.0.1:3000`, configurable), con el cliente de captura de R-49 y los contratos de `@rancho/api-contracts`. Nunca con Neon.
- La pérdida de señal se emula con una cola en el cliente que reenvía al volver; el id de comando evita duplicados.

### Recursos realistas

- Texturas y cielos de Poly Haven (CC0), modelos de Quaternius (CC0) y cualquier otro recurso con licencia de ADR-020 se bajan con `sim:recursos` a `RANCHO_RECURSOS`. Nunca entran a git.
- Three.js ya trae cargadores de glTF, FBX y OBJ, así que no hace falta convertir modelos.
- Un recurso de pago con licencia comercial se permite solo en `RANCHO_RECURSOS`, para el simulador, con su licencia anotada en el manifiesto y con el visto bueno de David por recurso. Nunca entra a git ni al producto que se vende.
- La vista nunca falla por un recurso faltante: usa figuras simples y avisa.

## Consequences

- El simulador sirve para enseñar el producto y para decidir compras, no solo para medir.
- La vista pesa más (100 a 300 MB de recursos en el disco D), pero el repo no crece.
- El árbitro en vivo y el reporte de R-64 tienen que coincidir; si no, es un error.
