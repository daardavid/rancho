"""Genera `taller.ipynb`.

El cuaderno se arma desde aquí para que el JSON sea válido y las celdas se
puedan revisar en el diff. Se corre solo cuando cambia el cuaderno:

    python escribir_cuaderno.py
"""

from __future__ import annotations

import json
from pathlib import Path

AQUI = Path(__file__).resolve().parent


def codigo(fuente: str) -> dict[str, object]:
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "outputs": [],
        "source": fuente.strip("\n").splitlines(keepends=True),
    }


def texto(fuente: str) -> dict[str, object]:
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": fuente.strip("\n").splitlines(keepends=True),
    }


CELDAS: list[dict[str, object]] = [
    texto(
        """
# Taller de vacas con IA (R-75)

Este cuaderno genera vacas realistas por raza a partir de una foto recortada:
malla con **TRELLIS.2**, esqueleto y piel con **UniRig**, ajuste al **esqueleto
base común** de la vista (R-74) y texturas a 1K y 2K.

Lo que produce no es del producto: es del laboratorio. Va a `RANCHO_RECURSOS` y
nunca a git ([ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md),
[ADR-023](../../docs/architecture/adr/ADR-023-vacas-realistas.md)).

Ábrelo **desde el repo** en Colab, no desde una copia en Drive, para que siempre
corra el código de la rama que estás usando.

**Prueba primero con `MODO = "simulado"`**: recorre todo el cuaderno sin GPU y
sin modelos, en menos de un minuto. Cuando ese paso salga bien, cambia a
`MODO = "real"` y elige una L4.
"""
    ),
    texto(
        """
## 1. Montar Drive y traer el repo

Drive es lo único que sobrevive a un corte de Colab: las fotos, la instalación
de los modelos y las salidas viven ahí. `/content` se borra.
"""
    ),
    codigo(
        """
from google.colab import drive
drive.mount("/content/drive")

REPO = "/content/rancho"
# Cambia la rama si vas a correr el taller desde otra.
RAMA = "integracion"
"""
    ),
    codigo(
        """
import subprocess

if not __import__("os").path.isdir(REPO + "/herramientas/taller-3d"):
    subprocess.run(
        ["git", "clone", "--depth", "1", "--branch", RAMA,
         "https://github.com/daardavid/rancho.git", REPO],
        check=True,
    )

import sys
sys.path.insert(0, REPO + "/herramientas/taller-3d")

import taller_3d as t

print("Taller listo.")
print("Razas que la jornada sabe dibujar:", ", ".join(t.razas_del_motor()))
"""
    ),
    texto(
        """
## 2. Elegir el modo y revisar la GPU

- `MODO = "simulado"`: no usa GPU ni modelos. Sirve para probar el cuaderno.
- `MODO = "real"`: usa TRELLIS.2 y UniRig de verdad.

Con `MODO = "real"`, el cuaderno **se detiene** si te tocó una T4: no alcanza y
gastaría unidades sin servir. Sirven una **L4** (recomendada, ~1.6 unidades por
hora) o una **A100**. La G4 de 96 GB no se usa: puede no estar en el plan.
"""
    ),
    codigo(
        """
MODO = "simulado"   # "real" cuando ya probaste el cuaderno completo.

if MODO == "real":
    gpu = t.verificar_gpu(t.gpu_actual())
    print(t.describir_gpu(gpu))
else:
    print("MODO simulado: no usa GPU y no gasta unidades de cómputo.")
"""
    ),
    texto(
        """
## 3. Unidades de cómputo que te quedan

Colab no da el saldo por código. Míralo en **Entorno de ejecución → Ver
recursos** y déjalo aquí antes de una tanda larga. Sin número, el cuaderno dice
que no lo sabe en vez de inventarlo.
"""
    ),
    codigo(
        """
import os

os.environ.setdefault("RANCHO_UNIDADES_RESTANTES", "")   # o pon tu número: "180"
restantes = os.environ["RANCHO_UNIDADES_RESTANTES"].strip()

if restantes:
    print(f"Te quedan {restantes} unidades.")
else:
    print("No sé cuántas unidades te quedan: míralo en Entorno de ejecución → Ver recursos.")
"""
    ),
    texto(
        """
## 4. La configuración y las fotos

La configuración del repo trae las razas, los parámetros y **qué foto hace falta
para cada una**. Las fotos no entran a git: van a `Drive/RANCHO/taller-3d/fotos/`.

El taller empieza creando esa carpeta. Sube ahí el PNG recortado de cada raza con
el nombre que dice la configuración (`brahman.png`, `holstein.png`, …).

Una raza **sin foto** queda pendiente: no se inventa una foto ni se genera una
vaca de mentira. Se ve en el resumen y sigue con las demás.
"""
    ),
    codigo(
        """
from pathlib import Path
from taller_3d.rutas import Disposicion, raiz_de_drive

disposicion = Disposicion(raiz_de_drive()).crear()
print(disposicion.describir())

configuracion = t.cargar_configuracion(REPO + "/herramientas/taller-3d/configuracion.json")
print()
for raza in configuracion.razas:
    estado = "lista" if not raza.pendiente else "falta la foto"
    print(f"  {raza.raza}: {estado}")
    if raza.pendiente:
        print(f"     → {raza.pista_de_foto}")
"""
    ),
    texto(
        """
### Revisar antes de gastar un minuto de GPU

Dice si el mapeo de huesos al esqueleto base está completo y si las licencias de
las fotos sirven. No usa GPU.
"""
    ),
    codigo(
        """
esqueleto = t.leer_esqueleto_base()
tabla = t.mapeo_completo(esqueleto)
print(f"Esqueleto base de la vista: {len(tabla)} huesos, mapeo completo.")

for raza in configuracion.listas:
    print(f"  {raza.raza}: {raza.foto.ruta} — {raza.foto.licencia} ({raza.foto.autor})")
"""
    ),
    texto(
        """
## 5. Instalar TRELLIS.2 y UniRig (solo `MODO = "real"`)

**Los comandos de abajo se verifican contra el repositorio de cada modelo el día
que corras el taller.** Cambian seguido: nombres de script, de opciones y de
pesos. Si un comando cambió, corrígelo en la celda y anótalo en tu nota.

La instalación se guarda en `Drive/RANCHO/taller-3d/cache/`, así que **la haces
una vez** y no en cada sesión. Si ya está, la celda no la repite.
"""
    ),
    codigo(
        """
print("\\n".join(t.comandos_para_instalar()))
"""
    ),
    codigo(
        """
CACHE = str(disposicion.cache)

if MODO == "real" and not (disposicion.cache / "unirig").is_dir():
    # Verifica estos comandos contra https://github.com/VAST-AI-Research/UniRig
    # y https://github.com/microsoft/TRELLIS el día que corras.
    %cd $CACHE
    !git clone https://github.com/microsoft/TRELLIS.git trellis
    !git clone https://github.com/VAST-AI-Research/UniRig.git unirig
    !pip install -q pillow
elif MODO == "real":
    print("Los modelos ya están en la caché de Drive: no se reinstalan.")
else:
    print("MODO simulado: no hay nada que instalar.")
"""
    ),
    texto(
        """
## 6. Correr el lote

`--lote-prueba` y `--solo` llegan con R-80. Aquí se corre completo, o una raza a
la vez con `SOLO`.

Lo que ya salió no se repite: si Colab se corta, vuelve a abrir el cuaderno,
corre las celdas de arriba y esta; el taller salta lo que ya está en Drive y
sigue con lo pendiente.
"""
    ),
    codigo(
        """
SOLO = []          # por ejemplo ["brahman"] para rehacer una sola
REHACER = False    # True si ajustaste algo y quieres repetir todo

if MODO == "real":
    motor = t.MotorReal(cache=disposicion.cache)
else:
    motor = t.MotorSimulado(huesos=t.rig_simulado(esqueleto))

pasos = t.Pasos(
    motor=motor,
    esqueleto=esqueleto,
    alias=dict(configuracion.mapeo_huesos),
    rehacer=REHACER,
)

resultado = t.correr_lote(
    configuracion,
    disposicion,
    pasos,
    solo=SOLO or None,
)
print(resultado.describir())
"""
    ),
    texto(
        """
## 7. Revisar las salidas

Dice, para cada raza, si el GLB abre, si trae esqueleto y si le falta algún hueso
del esqueleto base. **No dice si se ve bonito**: eso se mira en la vista o en un
visor de GLB ([REVISION.md](REVISION.md) tiene la lista).
"""
    ),
    codigo(
        """
import json

revision = t.revisar_salidas(configuracion, disposicion, esqueleto)
print(json.dumps(revision, ensure_ascii=False, indent=2))
"""
    ),
    texto(
        """
## 8. Publicar en `RANCHO_RECURSOS`

En Colab no se toca `RANCHO_RECURSOS`: el lote se queda en Drive, en
`salidas/<versión>/`. **Esas son las salidas que copias a tu laptop** a
`D:\\Downloads\\rancho\\3d\\vacas-<versión>\\`.

Desde la laptop, con el repo a la mano:

```powershell
cd C:\\Code\\rancho\\herramientas\\taller-3d
python -m taller_3d.cli publicar --recursos D:\\Downloads\\rancho
```

Eso copia los GLB y escribe su entrada en `manifiesto.json` con la licencia de
los modelos y de cada foto, el tamaño y la huella SHA-256.
"""
    ),
    codigo(
        """
print("Salidas en Drive:", disposicion.salida(configuracion.version))
print()
print("Cópialas a tu laptop a:")
print(f"  D:\\\\Downloads\\\\rancho\\\\3d\\\\vacas-{configuracion.version}\\\\")
print()
print("O desde la laptop, con el repo:")
print("  python -m taller_3d.cli publicar --recursos D:\\\\Downloads\\\\rancho")
"""
    ),
    texto(
        """
## 9. Desconectar

La unidad de cómputo se sigue cobrando mientras la sesión está viva, aunque no
estés mirando. **Corre esta celda siempre** al terminar.
"""
    ),
    codigo(
        """
if MODO == "real":
    t.desconectar()
else:
    print("MODO simulado: no había nada que desconectar.")
"""
    ),
]


CUADERNO = {
    "cells": CELDAS,
    "metadata": {
        "accelerator": "GPU",
        "colab": {
            "gpuType": "L4",
            "provenance": [],
            "toc_visible": True,
        },
        "kernelspec": {"display_name": "Python 3", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 0,
}


def main() -> None:
    destino = AQUI / "taller.ipynb"
    destino.write_text(json.dumps(CUADERNO, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Escrito {destino}")  # noqa: T201 - es un script de un solo uso


if __name__ == "__main__":
    main()
