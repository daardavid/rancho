# Entrenamiento en Colab

La base común de los cuadernos de INC-017. Aquí están las piezas que todos los
cuadernos de entrenamiento (R-89 en adelante) usan para entrenar por tandas sin
perder trabajo y sin gastar unidades de cómputo de más.

Esto no entrena nada por sí solo: el lector de aretes es R-89, el contador
R-91, el peso estimado R-92 y el Whisper ajustado R-90. Cada uno trae su
cuaderno y su modelo, y los cuatro se apoyan en este módulo.

- [INC-017](../../docs/product/increments/INC-017-modelos-entrenados.md)
- [ADR-025](../../docs/architecture/adr/ADR-025-modelos-entrenados.md)
- [ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)

## Lo que necesitas

- Tu cuenta de Google con el plan AI Pro (200 unidades de cómputo al mes).
- El export de R-87 en la laptop, en `D:\Downloads\rancho\datos\<nombre>\`.
- Un cuaderno de los de R-89 en adelante, abierto **desde el repo** en Colab:
  abre `github.com/daardavid/rancho`, entra a `herramientas/entrenamiento/` y
  abre el `.ipynb` que corresponda. Así el cuaderno siempre es el del repo y no
  una copia vieja en Drive.
- Opcional: fotos reales para validar. Ver
  [validacion-real.md](validacion-real.md).

## La primera vez: preparar Drive

Todo se guarda en `Mi unidad/RANCHO/entrenamiento/`:

```
Mi unidad/
  RANCHO/
    entrenamiento/
      datos/<conjunto>/          lo que exportó R-87
      validacion-real/<nombre>/  fotos reales, opcional
      tandas/<tanda>/            checkpoints, registros y resultados
      modelos/<id>-<versión>/    el modelo final, listo para copiar a RANCHO_RECURSOS
```

El cuaderno crea `entrenamiento/` y `datos/` la primera vez que monta Drive.
Nada de esto entra a git.

### Subir un conjunto exportado por R-87

En la laptop, con el repo a la mano:

```powershell
cd C:\Code\rancho\herramientas\entrenamiento
$env:RANCHO_DRIVE = "$env:USERPROFILE\Mi unidad"   # o la ruta de tu Drive de escritorio

# 1. Revisa el export antes de moverlo.
python -m rancho_entrenamiento.cli inspeccionar --ruta D:\Downloads\rancho\datos\sintetico-1

# 2. O cópialo a tu Drive de escritorio (se sincroniza solo):
python -m rancho_entrenamiento.cli subir --origen D:\Downloads\rancho\datos\sintetico-1

# 3. Comprueba que llegó completo:
python -m rancho_entrenamiento.cli ver --conjunto sintetico-1
```

Si prefieres subirlo por el navegador de Drive, arma un solo archivo:

```powershell
python -m rancho_entrenamiento.cli zip --origen D:\Downloads\rancho\datos\sintetico-1
```

Ese comando deja `sintetico-1.zip`. Súbelo a `Mi unidad/RANCHO/entrenamiento/datos/`
y descomprímelo **ahí mismo**: adentro ya viene la carpeta `sintetico-1/`.

Un `.zip` de 10 000 archivos sueltos se sube mejor que 10 000 archivos y no
pierde la mitad si se corta la conexión. En los dos casos el cuaderno
comprueba que el conjunto esté completo antes de entrenar; si falta algo,
dice cuáles archivos faltan y no empieza.

## Elegir GPU

En Colab: **Entorno de ejecución → Cambiar tipo de entorno de ejecución** y
elige **L4 GPU**. Es la de por omisión y cuesta alrededor de 1.6 unidades por
hora.

| GPU | Unidades por hora | Cuándo usarla |
| --- | --- | --- |
| L4 | ~1.6 | Siempre que puedas. Alcanza para el lector de aretes, el contador y el Whisper. |
| A100 40 GB | ~5.4 | Solo si el cuaderno la pide a propósito (el taller 3D de R-93). |
| A100 80 GB | ~7 a 9 | Solo el taller 3D a máxima resolución. |
| T4 | — | No alcanza. El cuaderno se detiene y te lo dice. |
| H100, G4 | — | No están en el plan. |

El cuaderno revisa qué GPU le tocó en la primera celda. Si le tocó otra, se
detiene con un mensaje: no entrena en silencio en una máquina que gasta de
más. La A100 nunca se usa por omisión.

## Ver cuántas unidades te quedan

Colab no da el saldo por código. Míralo en **Entorno de ejecución → Ver
recursos**. Si quieres que el cuaderno lo estime, deja el número en una
variable antes de correr la celda de la tanda:

```python
%env RANCHO_UNIDADES_RESTANTES=180
```

Con eso el cuaderno te avisa si la tanda no cabe. Sin número, el cuaderno
estima igual y dice que no sabe cuántas quedan.

Para estimar sin abrir siquiera el cuaderno:

```powershell
python -m rancho_entrenamiento.cli unidades --gpu L4 --horas 4
python -m rancho_entrenamiento.cli unidades --gpu A100-80GB --horas 10
```

## Correr una tanda

Un cuaderno de INC-017 se ve así, en celdas:

1. **Preparar**: monta Drive, revisa la GPU y verifica que el conjunto esté
   completo.
2. **Estimar**: dice cuántas unidades va a gastar la tanda.
3. **Entrenar**: guarda un checkpoint después de cada época.
4. **Reportar**: mide contra el conjunto sintético apartado y, si hay, contra
   las fotos reales; escribe `reporte.json` y `reporte.md`.
5. **Publicar y desconectar**: copia el modelo a `modelos/<id>-<versión>/` con
   su manifiesto y llama a `runtime.unassign()`.

### Reanudar después de un corte

El plan Pro de Colab no corre en segundo plano: si cierras la pestaña o pasa
el tiempo máximo, la sesión se muere. No se pierde nada de lo que está en
Drive.

Vuelve a abrir el cuaderno desde el repo, elige otra vez L4 y corre las celdas
de arriba hacia abajo. La celda de entrenar encuentra el último checkpoint
bueno y sigue en la época siguiente. Lo dice en voz alta:

```
Reanudando desde la época 4 (checkpoint del 2026-12-06T10:14:03+00:00).
```

Si el checkpoint es de otro conjunto o de otra semilla, **no** reanuda: te
dice por qué y empieza de cero. Mezclar dos entrenamientos daría un modelo
que no se puede comparar con nada.

Si se cortó justo cuando guardaba, el checkpoint anterior sigue entero: se
escribe aparte y se renombra al final.

### Al terminar

La última celda desconecta la máquina. La unidad de cómputo se sigue cobrando
mientras la sesión está viva, aunque no estés mirando.

## Llevar el modelo a RANCHO_RECURSOS

El cuaderno deja el modelo en `Mi unidad/RANCHO/entrenamiento/modelos/<id>-<versión>/`
con:

- los archivos del modelo (por ejemplo `.onnx` y su `etiquetas.json`);
- `manifiesto.json` con modelo base, licencia, datos usados, semilla, métricas,
  GPU, unidades gastadas y la huella SHA-256 de cada archivo;
- `LICENCIAS.txt` con lo mismo en texto, para leerlo sin abrir el JSON.

Cópialo a la carpeta de recursos de tu laptop:

```powershell
# Si tu RANCHO_RECURSOS es D:\Downloads\rancho
Copy-Item -Recurse "$env:USERPROFILE\Mi unidad\RANCHO\entrenamiento\modelos\lector-aretes-0.1.0" `
  D:\Downloads\rancho\modelos\
```

El manifiesto tiene la misma forma que el de `RANCHO_RECURSOS`, así que el
modelo entra en el mismo inventario que los demás recursos.

Nunca subas pesos ni datos a git.

## Si algo falla

| Lo que ves | Qué hacer |
| --- | --- |
| «No existe la carpeta … datos/<nombre>» | Sube el export con `subir` o `zip`, y vuelve a correr la celda. |
| «Te tocó una T4» | Cambia el tipo de instancia a L4 y vuelve a correr. |
| «El conjunto … está incompleto» | Vuelve a subirlo; dice qué archivo falta. |
| «Había un checkpoint pero no se reanuda» | Es de otro conjunto o de otra semilla. Si quieres empezar de cero, borra `tandas/<tanda>/checkpoints/`. |
| «La licencia … no se puede usar» | Cambia el modelo base. Solo MIT, Apache-2.0, BSD, ISC, CC0 y CC-BY. |

## Pruebas sin GPU

```powershell
cd C:\Code\rancho\herramientas\entrenamiento
python -m unittest discover -s pruebas -t . -v
```

Corren en segundos y no necesitan GPU, Drive ni datos. Cubren reanudar desde un
checkpoint falso, estimar unidades, escribir el manifiesto y no fallar cuando
no hay fotos reales.

## Licencias

Solo lo que permite vender el producto (ADR-020, ADR-025): MIT, Apache-2.0,
BSD, ISC, CC0 y CC-BY. Prohibido Ultralytics YOLO (AGPL) y cualquier peso «no
comercial». El manifiesto de cada modelo lo deja escrito.
