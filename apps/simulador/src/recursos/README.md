# Recursos descargables (`sim:recursos`)

`npm run sim:recursos` baja los recursos pesados del laboratorio (modelos 3D,
texturas y cielos) a `RANCHO_RECURSOS` y nunca los mete a git. Sin la variable
usa `.datos/recursos/`. En la laptop de David, `RANCHO_RECURSOS` es
`D:\Downloads\rancho`. Ver
[ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)
y [ADR-022](../../../../../docs/architecture/adr/ADR-022-modo-jornada.md).

La lista versionada es [`recursos.json`](../../recursos.json). Cada entrada trae
`id`, `tipo`, `version`, `url`, `licencia`, `huella`, `pagina` y una `nota`.
`url` y `huella` en `null` significan «todavía no se conoce»; el recurso queda
pendiente y se omite con un aviso.

## Fijar la huella de un recurso nuevo

1. Abre la página del recurso (`pagina` en `recursos.json`) y copia la **URL
   directa del archivo**, no la de la página.
2. Pégala en el campo `url` de ese recurso y deja `huella` en `null`.
3. Corre:

   ```bash
   npm run sim:recursos -- --fijar <id>
   ```

El script baja el archivo, calcula su SHA-256, lo deja instalado en
`$RANCHO_RECURSOS/<tipo>/<id>-<versión>/` y escribe la huella en
`recursos.json`. La siguiente corrida de `npm run sim:recursos` ya no lo baja:
lo encuentra con la huella correcta y solo lo reutiliza.

Sin `--fijar`, una huella que no coincide sigue siendo un error y no deja el
archivo a medias. Un recurso con `url` pero sin `huella` se reporta como
pendiente hasta que corras `--fijar`.

## Zips

Muchos paquetes gratis vienen en `.zip`. El script detecta el zip por su
contenido (cabecera `PK`, no por la extensión de la URL) y lo extrae dentro de
la carpeta del recurso, junto al zip. Así la vista encuentra los `.glb`,
`.gltf`, `.fbx` u `.obj` de adentro sin convertirlos.

- Todas las rutas del zip se revisan **antes** de escribir la primera. Una
  entrada con `../`, una ruta absoluta o una letra de unidad se rechaza y no se
  extrae nada.
- La extracción se marca en `.zip-extraido` con la huella del zip; si no
  cambió, no se vuelve a extraer en la siguiente corrida.

La extracción usa [`fflate`](https://github.com/101arrowz/fflate) (licencia
MIT). Es la única dependencia que agregó esta tarea.

## Sacar la URL directa de Poly Haven

Poly Haven publica sus texturas y cielos con licencia CC0. La página del
recurso es `https://polyhaven.com/a/<slug>` (por ejemplo
`https://polyhaven.com/a/venice_sunset`). Para obtener el archivo directo, la
forma más segura es su API pública:

```bash
# Los archivos disponibles del recurso, con su URL directa:
curl https://api.polyhaven.com/files/venice_sunset
```

Del JSON copia el `url` del archivo que quieras, por ejemplo:

- Cielo HDRI de 1k: `hdri.1k.hdr.url`, que apunta a
  `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/<slug>_1k.hdr`.
- Textura en jpg: `Diffuse.1k.jpg.url`, dentro de
  `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<slug>/...`.
- Paquete de textura en zip: el `url` de `zip.1k` (o la resolución que quieras).

También puedes abrir la página, pulsar **Download**, elegir la resolución y
copiar la dirección del navegador: empieza con `https://dl.polyhaven.org/`.
No uses la URL de `polyhaven.com/a/...`: esa es la página, no el archivo.

## Sacar la URL directa de OpenGameArt

En la página del recurso, baja hasta la sección de archivos (**File** o
**Files**) y usa el enlace que empieza con
`https://opengameart.org/sites/default/files/...` (por ejemplo un `.zip`). Ese
es el archivo directo. Si el botón **Download** lleva a una página intermedia o
a un espejo, abre el enlace del archivo con clic derecho → «Copiar dirección
del enlace».

## Qué formatos lee la vista

La vista carga, en este orden de preferencia: `.glb`, `.gltf`, `.fbx` y
`.obj`, con los cargadores que ya trae Three.js (`three/examples/jsm`). No
convierte archivos. Dentro de una misma extensión prefiere el archivo cuyo
nombre diga «cow» o «vaca», porque el paquete «Farm Animals» de Quaternius trae
varios animales.

## Carpetas y licencias

Las texturas y los cielos viven bajo `3d/` para no inventar carpetas nuevas
fuera de las que enumera ADR-020. Solo se aceptan licencias que permiten vender
el producto: MIT, Apache-2.0, BSD, ISC, CC0 y CC-BY. Junto a cada recurso
descargado se escribe `LICENCIA.txt` con su origen y su licencia, y
`manifiesto.json` en la raíz guarda URL, licencia, tamaño, huella y fecha.
