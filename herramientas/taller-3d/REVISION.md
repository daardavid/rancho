# Revisión a ojo entre tandas

El taller dice si un GLB abre, si trae esqueleto y si le falta algún hueso. **No
dice si se ve bonito.** Eso lo miras tú, entre una tanda y otra, antes de rentar
la siguiente hora.

Antes de revisar, corre la celda del paso 7 del cuaderno o:

```powershell
python -m taller_3d.cli revision
```

Ese comando te dice, por raza, si el archivo está, cuánto pesa, cuántos huesos
trae y cuáles faltan del esqueleto base. Con eso descartas lo que está roto de
forma y te quedas con lo que hay que mirar.

## Cómo abrir un GLB

- **En la vista del simulador**: si ya publicaste en `RANCHO_RECURSOS`, la
  jornada lo levanta sola.
- **En línea**: arrastra el `.glb` a `gltf-viewer.donmccurdy.com` (no sube nada
  a tu cuenta).
- **En Blender**, si lo tienes: importa el GLB y mira el esqueleto en modo
  Pose.

## La lista

Marca cada raza. Si algo sale mal, anótalo para la siguiente tanda o cambia la
foto.

### Proporciones

- ( ) Se ve como vaca, no como un bulto: cuerpo largo, patas largas, cabeza
      proporcionada.
- ( ) La cabeza no es enorme ni diminuta contra el cuerpo.
- ( ) Las cuatro patas están completas y del mismo largo.
- ( ) La raza se reconoce: la giba del cebú, el berrendo del suizo, el blanco y
      negro del Holstein.
- ( ) No tiene partes de otro animal ni formas que no existen en una vaca.

### Esqueleto

- ( ) El esqueleto trae los 26 huesos (el resumen no dice «faltan»).
- ( ) En modo Pose, doblar el codo delantero mueve la pata, no el cuerpo.
- ( ) Doblar la rodilla trasera mueve la pata de atrás, no la de adelante.
- ( ) Mover la cabeza no estira el cuello como chicle.
- ( ) La cola cuelga de la grupa y se puede mover.

### Texturas

- ( ) No hay manchas negras, cuadros ni zonas borrosas que no sean del pelaje.
- ( ) El pelaje se ve como pelo y no como plástico.
- ( ) Los ojos, el hocico y las pezuñas están donde deben.
- ( ) Las dos versiones (1K y 2K) se ven igual; la 2K con más detalle.

### Archivo

- ( ) El GLB pesa menos de ~30 MB. Si pesa más, baja la textura a 1K.
- ( ) Abre sin errores en el visor.
- ( ) Abre en la jornada del simulador (si ya lo publicaste).

### Vista

- ( ) En la jornada, la vaca camina con las patas en el suelo.
- ( ) No se hunde ni flota.
- ( ) El tamaño es el de una vaca de verdad al lado de la manga.
- ( ) Con veinte vacas en el corral, la laptop sigue fluida.

## Qué hacer con lo que salió mal

| Lo que ves | Qué cambiar |
| --- | --- |
| Se ve como bulto o le falta una pata | La foto: que sea de cuerpo entero y de lado. |
| No se reconoce la raza | La foto: que se vean la giba, los cuernos o el pelaje que la distinguen. |
| Texturas con manchas | Subir los pasos de malla, o cambiar a una foto con mejor luz. |
| Doblar un hueso mueve otra parte | El mapeo de huesos: agrega el nombre nuevo en `mapeo_huesos`. |
| Pesa demasiado | Texturas a 1K, o menos pasos de malla. |
| No abre | Vuelve a correr esa raza con `--solo` y mira el error del paso. |

Todo esto es del laboratorio. Nada de lo que anotes aquí es verdad de un rancho.
