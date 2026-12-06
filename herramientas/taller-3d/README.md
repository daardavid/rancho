# Taller de vacas con IA

Genera vacas realistas por raza a partir de una foto recortada, para la vista del
laboratorio. Corre en **Google Colab** con la suscripción de David, por tandas, y
de respaldo en una GPU rentada.

Esto **no es del producto**. Es del laboratorio: lo que produce va a
`RANCHO_RECURSOS` y nunca a git.

- [INC-015](../../docs/product/increments/INC-015-vacas-realistas-y-temperamento.md)
- [ADR-023](../../docs/architecture/adr/ADR-023-vacas-realistas.md)
- [ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)

## Qué hace

De una foto recortada de una vaca, por raza:

```
foto recortada  →  malla con TRELLIS.2 (GLB con PBR)  →  esqueleto y piel con UniRig
                →  ajuste al esqueleto base de R-74   →  texturas 1K y 2K
                →  GLB final en RANCHO_RECURSOS
```

Todas las razas comparten el **esqueleto base** de la vista
([`apps/simulador/src/vista/vaca/esqueleto.ts`](../../apps/simulador/src/vista/vaca/esqueleto.ts)):
26 huesos, de la raíz a las cuatro pezuñas. El taller no copia ese esqueleto: lo
**lee** del código de la vista, así que si un hueso cambia allá, el taller se
entera solo y una prueba lo dice.

| Modelo | Licencia | Para qué |
| --- | --- | --- |
| TRELLIS.2 | MIT | Foto recortada → malla GLB con materiales PBR |
| UniRig | MIT | Malla → esqueleto y pesos de piel |

**Prohibidos** (ADR-023): SMAL y RMBG-2.0 (licencias no comerciales), Hunyuan3D
(restricción por país). El taller rechaza esos nombres aunque alguien les ponga
«MIT» al lado, y una prueba lo comprueba.

## Lo que necesitas

- Tu cuenta de Google con el plan AI Pro (200 unidades de cómputo al mes).
- Una foto **recortada** por raza, con licencia permitida (CC0, CC-BY o
  equivalente) y su atribución: autor y página de origen.
- Si quieres probar sin gastar nada: nada más. El cuaderno arranca en modo
  simulado.

## Las fotos

Las fotos no entran a git. La configuración dice qué foto hace falta para cada
raza en `pista_de_foto`; aquí están las cinco primeras:

| Raza | Qué foto |
| --- | --- |
| `brahman` | De cuerpo entero, de lado, fondo liso claro; que se vean la giba, las orejas y la papada. |
| `gyr` | De cuerpo entero, de lado; orejas caídas y giba moderada. |
| `suizo` | De cuerpo entero, de lado; berrendo en rojo con la cara blanca. |
| `holstein` | De cuerpo entero, de lado; blanco con manchas negras. |
| `cruzas` | De cuerpo entero, de lado; sin raza definida, con algo de cebú. |

Reglas de la foto:

1. **Ya recortada**: la vaca sola, sin otras vacas, personas ni rejas encima.
   El taller **no** quita el fondo. Si hace falta quitarlo, se usa un modelo con
   licencia permitida y se anota, o se pide la foto ya recortada.
2. **Fondo liso y claro**. Un cielo o un paredón blanco funciona; un potrero con
   pasto alto confunde a TRELLIS.
3. **De cuerpo entero y de lado**. Que se vean las cuatro patas y la cabeza.
4. **Fondo de la foto**, no la foto del toro de un catálogo con marca de agua.

Después se anota en `configuracion.json`, en la raza que le toca:

```json
{
  "raza": "brahman",
  "foto": {
    "ruta": "brahman.png",
    "licencia": "CC0-1.0",
    "autor": "Quien la tomó o de dónde salió",
    "pagina": "https://donde-se-consiguio"
  }
}
```

Una raza con `"foto": null` es una raza **pendiente**: se reporta y no se
inventa. El taller sigue con las demás.

## Paso a paso en Colab

### 1. Abrir el cuaderno desde el repo

Abre `github.com/daardavid/rancho`, entra a `herramientas/taller-3d/` y abre
`taller.ipynb` con **Open in Colab**. Así el cuaderno siempre es el del repo y no
una copia vieja en Drive.

### 2. Elegir la GPU

**Entorno de ejecución → Cambiar tipo de entorno de ejecución → L4 GPU.**

| GPU | Unidades por hora | ¿Sirve? |
| --- | --- | --- |
| L4 (24 GB) | ~1.6 | Sí. Es la recomendada. |
| A100 40 GB | ~5.4 | Sí, si quieres más resolución. |
| A100 80 GB | ~7 a 9 | Sí, lo más alto. |
| T4 (16 GB) | — | **No.** El cuaderno se detiene y te lo dice. |

La **G4 de 96 GB no se usa**: puede no estar en tu plan (ADR-023). Si te tocó
una, el cuaderno te pide cambiarla.

### 3. Ver cuántas unidades te quedan

Colab no da el saldo por código. Míralo en **Entorno de ejecución → Ver
recursos** y déjalo en la celda del paso 3:

```python
os.environ["RANCHO_UNIDADES_RESTANTES"] = "180"
```

Sin número, el cuaderno dice que no sabe cuántas quedan, en vez de inventarlo.

### 4. Subir las fotos a Drive

La celda del paso 4 crea `Drive/RANCHO/taller-3d/fotos/`. Sube ahí el PNG recortado de
cada raza con el nombre que dice `configuracion.json` (`brahman.png`,
`holstein.png`, …).

### 5. Correr el lote de prueba primero

Deja `MODO = "simulado"` y corre las celdas de arriba abajo. **No gasta
unidades**: recorre el taller completo en menos de un minuto y te dice si el
mapeo de huesos está completo y si las fotos y licencias están bien. Es lo que
te evita rentar una hora para descubrir que faltaba un archivo.

Cuando el simulado salga limpio, cambia `MODO = "real"` y corre otra vez.

### 6. Correr el lote completo

Con `MODO = "real"`, la celda del paso 6 corre todas las razas que tengan foto. Lo que ya
salió **no se repite**: si Colab se corta, vuelve a abrir el cuaderno, corre las
celdas de arriba y la 6; el taller salta lo que ya está en Drive.

Para rehacer una sola raza después de ajustar su foto:

```python
SOLO = ["brahman"]
```

Para repetir todo desde cero:

```python
REHACER = True
```

### 7. Copiar las salidas de Drive a tu laptop

En Colab no se toca `RANCHO_RECURSOS`. Las vacas quedan en
`Drive/RANCHO/taller-3d/salidas/<versión>/`.

**Opción A — desde la laptop, con el repo** (recomendada: escribe el manifiesto
con licencias y huellas):

```powershell
cd C:\Code\rancho\herramientas\taller-3d
python -m taller_3d.cli publicar --recursos D:\Downloads\rancho
```

**Opción B — a mano**, si prefieres copiar la carpeta del Drive de escritorio:

```powershell
Copy-Item -Recurse "$env:USERPROFILE\Mi unidad\RANCHO\taller-3d\salidas\0.1.0" `
  D:\Downloads\rancho\3d\vacas-0.1.0
```

Con la opción B hay que escribir el `manifiesto.json` a mano: la opción A lo
hace sola. El manifiesto es lo que dice, dentro de seis meses, con qué modelo y
con qué licencia y con qué foto se hizo cada vaca.

Al terminar, **corre la última celda**: desconecta la máquina. La unidad de
cómputo se sigue cobrando mientras la sesión está viva.

## Lo que gasta

El costo por hora **lo confirmas tú el día que rentes**: las tarifas de Colab
cambian y una GPU rentada se cobra en dólares por hora, no en unidades. El
taller no inventa esa cifra; el cuaderno te dice qué GPU te tocó y cuántas
unidades de Colab gasta por hora (1.6 para una L4), y de ahí sale la cuenta.

Lo que sí es un dato del taller: cada raza corre cinco pasos sobre una sola
foto. La primera tanda de una sesión es la más lenta porque carga los modelos;
las siguientes razas de la misma sesión son más rápidas. Por eso el taller corre
**por tandas**: rentas una hora, generas las razas que alcancen, revisas, y la
siguiente sesión no repite lo que ya salió.

## Respaldo: una GPU rentada (RunPod o Vast.ai)

Si Colab no te da la GPU que necesitas, el mismo taller corre en una **RTX 4090**
rentada con un volumen persistente. Sirve la misma caja, sin cuaderno:

```bash
# 1. En la máquina rentada: el repo y el paquete.
git clone https://github.com/daardavid/rancho.git
cd rancho/herramientas/taller-3d

# 2. El volumen persistente hace de Drive. Es la carpeta que sobrevive.
export RANCHO_DRIVE=/workspace

# 3. Revisa sin gastar GPU: configuración, licencias y esqueleto.
python -m taller_3d.cli revisar

# 4. Instala los modelos (una vez; queda en el volumen).
python -m taller_3d.cli instalar

# 5. Corre el lote completo, o una raza.
python -m taller_3d.cli correr
python -m taller_3d.cli correr --solo brahman

# 6. Publica: copia a la carpeta de recursos del volumen con su manifiesto.
python -m taller_3d.cli publicar --recursos /workspace/recursos
```

En RunPod o Vast.ai, `RANCHO_DRIVE` apunta a la carpeta que monta el volumen
persistente (`/workspace` es lo habitual). Las fotos van en
`/workspace/RANCHO/taller-3d/fotos/`, igual que en Drive.

El costo de una RTX 4090 se cobra por hora y lo confirmas tú el día que rentes.
El taller no lo estima.

## Correr las pruebas sin GPU

```powershell
cd C:\Code\rancho\herramientas\taller-3d
python -m unittest discover -s pruebas -t . -v
```

Corren en menos de un segundo y no necesitan GPU, Drive, ni los modelos.
Cubren lo que pide R-75: la configuración se valida, una licencia no permitida se
rechaza, el mapeo de huesos al esqueleto base está completo y el manifiesto se
escribe bien con datos falsos. También prueban el GLB (abrir, renombrar huesos y
volver a escribir) y la cadena completa con el motor simulado.

El CI las corre en el job `taller-3d`. No entran a los workspaces de npm.

## Si algo falla

| Lo que ves | Qué hacer |
| --- | --- |
| «Te tocó una T4» | Cambia la instancia a L4 y vuelve a correr el cuaderno. |
| «Falta la foto de …» | Súbela a `fotos/` con el nombre de la configuración. |
| «La licencia … no se puede usar» | Cambia la foto o el modelo. Solo MIT, Apache-2.0, BSD, ISC, CC0 y CC-BY. |
| «El rig no trae hueso para …» | UniRig cambió los nombres. Agrega el nombre nuevo en `mapeo_huesos` de `configuracion.json`. |
| «No está TRELLIS.2 en …» | Corre la celda de instalación; la caché de Drive se perdió. |
| «Ya hay vacas en …» | Publica con otra versión, o pide `--sobrescribir` a propósito. |

## Sobre los comandos de los modelos

Los comandos de instalación e inferencia de TRELLIS.2 y UniRig **se verifican
contra sus repositorios el día que corras el taller**. Cambian seguido: nombres
de script, de opciones y de pesos. Si un comando cambió, corrígelo y anótalo; la
lógica del taller (los pasos, el ajuste al esqueleto base y el manifiesto) no
depende de esos nombres.

## Licencias

Solo lo que permite vender el producto (ADR-020): MIT, Apache-2.0, BSD, ISC,
CC0 y CC-BY. Nada AGPL, GPL ni «no comercial».

Cada lote deja dos archivos con el mismo dato:

- `manifiesto.json`, con la licencia, el tamaño y la huella SHA-256 de cada
  archivo, y la licencia y el autor de cada foto;
- `LICENCIAS.txt`, lo mismo en texto, para leerlo sin abrir el JSON.

Nunca subas fotos, mallas ni pesos a git.
