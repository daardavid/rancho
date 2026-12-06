"""Genera `plantilla.ipynb`.

El cuaderno se arma desde aquí para que el JSON sea válido y las celdas se
puedan revisar en el diff. Se corre solo cuando cambia el cuaderno:

    python escribir_plantilla.py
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
# Plantilla de una tanda de entrenamiento (R-88)

Este cuaderno no entrena un modelo: es el esqueleto que los cuadernos de R-89
en adelante copian. Muestra, en orden, las cuatro cosas que la base de
`herramientas/entrenamiento/` resuelve:

1. montar Drive y revisar la GPU;
2. subir y verificar el conjunto exportado por R-87;
3. estimar unidades y entrenar con checkpoints que se reanudan;
4. reportar, publicar el modelo y desconectar.

Abre este cuaderno **desde el repo** en Colab, no desde una copia en Drive, para
que siempre corra el código de `main`.
"""
    ),
    texto(
        """
## 1. Instalar y traer la base

Colab no trae el repo. Se baja una vez por sesión, junto con las dependencias
del cuaderno. Si ya está, no se vuelve a bajar.
"""
    ),
    codigo(
        """
import os
import sys
from pathlib import Path

REPO = Path("/content/rancho")
if not (REPO / "herramientas" / "entrenamiento").is_dir():
    !git clone --depth 1 https://github.com/daardavid/rancho.git /content/rancho

sys.path.insert(0, str(REPO / "herramientas" / "entrenamiento"))
import rancho_entrenamiento as re  # noqa: E402

print("Base de entrenamiento lista.")
"""
    ),
    texto(
        """
## 2. Elegir GPU y abrir la sesión

El cuaderno pide **L4** por omisión. Solo se pide A100 cuando la tarea de
verdad la necesita; aquí no, así que una A100 se rechaza y te dice que cambies
la instancia.

Antes de correr esta celda, deja tus unidades restantes para que el cuaderno
avise si la tanda no cabe (míralas en *Entorno de ejecución → Ver recursos*):

```python
%env RANCHO_UNIDADES_RESTANTES=180
```
"""
    ),
    codigo(
        """
GPU_PEDIDA = "L4"   # "A100-40GB" solo si la tarea lo justifica.

re.abrir_sesion  # noqa: B018
sesion = re.abrir_sesion(gpu_pedida=GPU_PEDIDA)
print(sesion.describir())
"""
    ),
    texto(
        """
## 3. Revisar el conjunto en Drive

El export de R-87 se sube desde la laptop (ver el README). Esta celda comprueba
que llegó completo; si falta un archivo, dice cuál y no empieza a entrenar.
"""
    ),
    codigo(
        """
NOMBRE_DEL_CONJUNTO = "sintetico-1"

resumen = re.verificar_subida(sesion.disposicion, NOMBRE_DEL_CONJUNTO)
print(resumen.describir())
for aviso in resumen.avisos:
    print("Aviso:", aviso)

conjunto = re.inspeccionar_conjunto(sesion.disposicion.conjunto(NOMBRE_DEL_CONJUNTO))
print("Lados:", ", ".join(conjunto.lados_ordenados))
"""
    ),
    texto(
        """
## 4. Estimar lo que va a gastar

Se estima **antes** de entrenar. Si no cabe en lo que te queda, se ve aquí y no
a la mitad de la tanda.
"""
    ),
    codigo(
        """
HORAS_ESTIMADAS = 2.0
estimacion = re.estimar_unidades(sesion.gpu.modelo, HORAS_ESTIMADAS, margen=0.25)
print(estimacion.describir(restantes=sesion.unidades_restantes))
"""
    ),
    texto(
        """
## 5. Entrenar por épocas, guardando checkpoint

Aquí va el entrenamiento de verdad (R-89). En la plantilla es un bucle de
mentira: lo que importa es que cada época llama a `guardar`, y que al volver a
correr la celda después de un corte se reanuda sola.
"""
    ),
    codigo(
        """
EPOCAS = 3
TANDA = "plantilla-0.1.0"

manejador = re.ManejadorDeTanda(
    sesion.disposicion.tanda(TANDA),
    conjunto=conjunto.nombre,
    semilla=7,
)

estado = manejador.leer()
if estado.reanudando:
    print(f"Reanudando desde la época {estado.epoca}.")
elif estado.motivo:
    print(estado.motivo)

manejador.registrar("inicio", gpu=sesion.gpu.modelo, reanudando=estado.reanudando)

for epoca in range(estado.siguiente_epoca, EPOCAS + 1):
    perdida = 1.0 / epoca            # el entrenamiento de verdad va aquí
    manejador.registrar("epoca", numero=epoca, perdida=perdida)
    manejador.guardar(epoca, {"perdida": perdida})
    print(f"Época {epoca}: pérdida {perdida:.3f}")
"""
    ),
    texto(
        """
## 6. Reportar

El reporte mide contra el conjunto sintético apartado y, si existe, contra las
fotos reales en su propio bloque. Nunca se promedian. Si no hay fotos reales,
nada falla.
"""
    ),
    codigo(
        """
real = re.inspeccionar_conjunto_real(sesion.disposicion.conjunto_real("real"))
print(real.describir())

reporte = re.ReporteDeTanda(
    tanda=TANDA,
    modelo_id="plantilla",
    version="0.1.0",
    gpu=sesion.gpu.modelo,
    epocas=EPOCAS,
    horas=HORAS_ESTIMADAS,
    unidades_estimadas=estimacion.unidades,
    sintetico=re.BloqueDeMetricas(
        conjunto="validacion-sintetica",
        metricas=(
            re.Metricas(
                conjunto="validacion-sintetica",
                valores={"exactitud": 0.0},
                supuestos=("La plantilla no entrena: este número es un ejemplo.",),
            ),
        ),
    ),
)
ruta_json, ruta_md = reporte.escribir(sesion.disposicion.resultados(TANDA))
print(ruta_md.read_text(encoding="utf-8"))
"""
    ),
    texto(
        """
## 7. Publicar el modelo y desconectar

La publicación copia el modelo a `modelos/<id>-<versión>/` con su manifiesto
(modelo base, licencia, datos, semilla, métricas, huella) y después desconecta
la máquina. **No olvides la última línea**: la unidad de cómputo se sigue
cobrando mientras la sesión está viva.
"""
    ),
    codigo(
        """
# publicacion = re.publicar_modelo(
#     origen=...,                      # la carpeta que dejó el entrenamiento
#     destino=sesion.disposicion.modelo("plantilla", "0.1.0"),
#     modelo_id="plantilla",
#     version="0.1.0",
#     modelo_base=re.ModeloBase(nombre="RT-DETR", licencia="Apache-2.0"),
#     datos=re.DatosUsados(
#         conjunto=conjunto.nombre,
#         semilla=7,
#         lados={clave: lado.cuantas_imagenes for clave, lado in conjunto.lados.items()},
#         huella=conjunto.huella_de_datos(),
#     ),
#     metricas=reporte.sintetico.metricas,
#     gpu=sesion.gpu.modelo,
#     unidades_gastadas=estimacion.unidades,
# )
# print("Modelo en", publicacion.carpeta)

print("Listo. Copia modelos/ a RANCHO_RECURSOS desde tu Drive.")
re.desconectar()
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
    destino = AQUI / "plantilla.ipynb"
    destino.write_text(json.dumps(CUADERNO, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Escrito {destino}")  # noqa: T201 - es un script de un solo uso


if __name__ == "__main__":
    main()
