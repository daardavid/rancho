# Conjunto opcional de validación con fotos reales

Un conjunto pequeño de fotos de un rancho de verdad, para medir qué tan lejos
está el modelo entrenado con datos sintéticos de lo real. Ver
[INC-017](../../../docs/product/increments/INC-017-modelos-entrenados.md) y
[ADR-025](../../../docs/architecture/adr/ADR-025-modelos-entrenados.md).

Tres reglas que no se negocian:

1. **Estas fotos nunca entrenan.** Solo miden. Por eso viven en
   `validacion-real/` y no en `datos/`, y el reporte las muestra en su propio
   bloque, nunca promediadas con el sintético.
2. **No entran a git.** Pueden traer aretes y animales de verdad. Se quedan en
   la unidad de Drive de David.
3. **Si no existe, nada falla.** El cuaderno entrena y reporta solo contra el
   conjunto sintético, y lo dice en el reporte.

## Dónde va

```
Mi unidad/RANCHO/entrenamiento/validacion-real/<nombre>/
```

El nombre por omisión es `real`. Se puede tener más de uno (`corral-1`,
`manga-diciembre`) y elegir cuál usar.

## Formato

El mismo que el export de R-87: COCO, con un archivo por lado. El lado que se
usa para medir es `validacion`, pero se acepta cualquier nombre reconocible
(`val`, `test`, `validación`).

```
validacion-real/real/
  manifiesto.json        opcional, pero conviene
  val/
    instancias.json      COCO: images, annotations, categories
    cuadros/
      000001.jpg
      000002.jpg
```

`instancias.json`:

```json
{
  "images": [
    { "id": 1, "file_name": "cuadros/000001.jpg", "width": 1920, "height": 1080 }
  ],
  "annotations": [
    {
      "id": 1,
      "image_id": 1,
      "category_id": 1,
      "bbox": [812.0, 431.0, 96.0, 41.0],
      "area": 3936.0,
      "iscrowd": 0,
      "attributes": { "texto_arete": "AR-0042", "confianza_de_la_marca": "alta" }
    }
  ],
  "categories": [{ "id": 1, "name": "arete" }]
}
```

`bbox` va en píxeles, `[x, y, ancho, alto]`, con el origen arriba a la
izquierda, como en COCO. `texto_arete` es lo que está impreso, no lo que
debería decir: si el arete está borroso, se anota como está y la confianza de
la marca lo dice. No se completan dígitos.

## Qué se anota

Lo mínimo para que la métrica signifique algo:

- la caja de cada arete y el texto tal como está impreso;
- cuántos animales hay en el cuadro;
- de qué condiciones viene la foto, si se sabe: día o noche, lluvia, lodo en el
  arete. Un dato que no se sabe se deja como desconocido; no se adivina.

## Cómo subirlo

```powershell
cd C:\Code\rancho\herramientas\entrenamiento
$env:RANCHO_DRIVE = "$env:USERPROFILE\Mi unidad"

python -m rancho_entrenamiento.cli subir --origen C:\fotos\manga-diciembre --real --nombre manga-diciembre
python -m rancho_entrenamiento.cli real --nombre manga-diciembre
```

`--real` lo pone en `validacion-real/` y no en `datos/`, para que no se pueda
mezclar con el entrenamiento por descuido. El cuaderno lo encuentra solo.

## Cómo aparece en el reporte

`reporte.md` trae dos secciones separadas:

```
## Contra el conjunto sintético apartado
...

## Contra fotos reales
Este bloque no se promedia con el sintético: son datos distintos.
...
```

Si no hay fotos reales, la segunda sección dice que todavía no hay y que el
número de arriba no dice cómo va a funcionar en un rancho. Eso es honesto y es
lo que ADR-025 pide.

## Si el conjunto está mal armado

El cuaderno no se detiene: reporta el problema y sigue sin él. Se ve así:

```
El conjunto real no se puede usar: En «…» no hay ningún archivo con forma de
COCO (images, annotations, categories). Revisa que sea el export de R-87 y no
otra carpeta.
```

Córrelo en la laptop para ver el detalle antes de abrir Colab:

```powershell
python -m rancho_entrenamiento.cli real
```
