# ADR-020: Laboratorio de captura (`apps/simulador`)

## Status

Proposed

Proposed with INC-011 and [PD-001](../../product/decisions/PD-001-laboratorio-de-captura.md). Accepted when David merges it into `main`.

## Context

PD-001 pide probar la captura automática en un simulador antes de comprar equipo. [integrations.md](../integrations.md) ya nombra los puertos (`WeightMeasurement`, `PerimeterObservation`, mensajería) y dice que un aparato nunca escribe directo en un módulo. [technology-stack.md](../technology-stack.md) no acepta un broker. Hasta hoy nada en el repo autorizaba código para emular básculas, lectores, cámaras, sensores o mensajes.

## Decision

### Dónde vive

- `apps/simulador` es un workspace nuevo del monorepo (`@rancho/simulador`), en TypeScript estricto. Nunca se despliega con la app y nunca toca la base de Neon.
- Tiene dos modos con el mismo motor: rápido (Node, sin pantalla, para pruebas y CI) y visual (Vite + Three.js en el navegador).
- Habla con RANCHO solo por HTTP y con los contratos de `@rancho/api-contracts`. No importa nada de `apps/api/src`. Para correr, levanta RANCHO con una base desechable como lo hacen las pruebas e2e (ADR-014).

### Piezas

1. **Escenario**: tipo de rancho (paquete), número de cabezas (parámetro libre), hectáreas y potreros, perfil de conectividad, equipos y semilla. Validado con Zod.
2. **Motor**: eventos día a día con un generador aleatorio con semilla. Escribe la verdad en `verdad.jsonl`. Mismo escenario y semilla, misma verdad.
3. **Paquetes de tipo de rancho**: cada tipo agrega categorías, eventos, puntos de captura y métricas sobre el mismo motor.
4. **Emuladores**: convierten la verdad en lo que vería cada fuente (captura manual, báscula, RFID, cámara, sensores, mensajes), con fallas configurables.
5. **Red**: una cola en proceso con latencia, pérdida y cortes. No es un broker; MQTT u otro broker necesitan su propio ADR cuando haya equipo real.
6. **Árbitro**: compara la verdad con lo que quedó en RANCHO y emite un reporte en Markdown y JSON: cobertura, exactitud, calidad honesta, duplicados, toques humanos, latencia, eventos sin destino y costo estimado.

### Lo que pasa a producción después

La capa universal de básculas (perfiles de conexión y formato) y los adaptadores se escriben en un paquete compartido (`packages/captura`) que usarán el simulador, un puente de campo (`apps/puente`) y la API. La bandeja de capturas será un módulo nuevo del monolito. Ambos llegan con su propio incremento; este ADR solo fija la dirección.

Un peso leído de la pantalla de una báscula por cámara se guarda como `observed` hasta que un ADR posterior decida otra cosa.

### Arquitectura para escalar

Se sigue con el monolito modular. Una pieza se separa en otro proceso solo si corre en otro lugar físico, necesita escalar distinto o usa otro lenguaje, y solo después de que el simulador muestre el cuello de botella. Los procesos separados hablan por contratos y comandos idempotentes, nunca leyendo la base de otro.

### Dependencias y recursos

- Se aceptan para `apps/simulador`: Three.js, Vite, Zod y `serialport` con `@serialport/binding-mock`. Otras dependencias se proponen en la nota del ejecutor.
- Solo licencias que permitan vender el producto: MIT, Apache 2.0, BSD, ISC, CC0, CC-BY. Nada AGPL, GPL ni «no comercial» en lo que se distribuye (por ejemplo, Ultralytics YOLO queda fuera).
- Los recursos pesados (modelos 3D, fotos, modelos de visión) no entran a git. Un script los baja a la carpeta de la variable `RANCHO_RECURSOS`, ordenada por tipo (`3d/`, `fotos/`, `modelos/`, `basculas/`, `herramientas/`), y escribe `manifiesto.json` con URL, licencia, tamaño, huella SHA-256 y fecha. En la laptop de David esa carpeta es `D:\Downloads\rancho`. Sin la variable, el script usa `.datos/recursos/`, que git ya ignora.
- En git solo entra la lista de recursos requeridos (URL, licencia, huella esperada), con un tope de 20 MB para recursos pequeños que sí se versionan.
- Todo dato es sintético. Ningún nombre, arete ni foto real del rancho.

## Consequences

- El revisor de la fábrica acepta tareas de `apps/simulador` y de emuladores; la exclusión de báscula conectada, cámaras y mensajería en [integrations.md](../integrations.md) sigue valiendo para la app, no para el laboratorio.
- El CI corre las pruebas del simulador con `npm test`, con escenarios chicos para no alargarlo.
