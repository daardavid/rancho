"""CLI de la base de entrenamiento para correr desde la laptop de David.

Los cuadernos usan el mismo código, pero subir un export y revisarlo no
necesita una GPU ni una sesión de Colab:

```
python -m rancho_entrenamiento.cli subir  --origen D:\\Downloads\\rancho\\datos\\sintetico-1
python -m rancho_entrenamiento.cli ver    --conjunto sintetico-1
python -m rancho_entrenamiento.cli zip    --origen D:\\Downloads\\rancho\\datos\\sintetico-1
python -m rancho_entrenamiento.cli gpu
python -m rancho_entrenamiento.cli unidades --gpu L4 --horas 4
```

Sin `RANCHO_DRIVE` escribe en la carpeta de Colab, que en la laptop no existe:
la CLI pide la variable en lugar de inventar una ruta.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

from .conjunto import inspeccionar_conjunto, inspeccionar_conjunto_real
from .errores import ErrorDeEntrenamiento
from .rutas import Disposicion, raiz_de_drive
from .subida import preparar_zip, subir_conjunto, verificar_subida
from .unidades import GPU_POR_OMISION, GPUS_DISPONIBLES, estimar_unidades, gpu_actual


def _disposicion(argumentos: argparse.Namespace) -> Disposicion:
    raiz = raiz_de_drive(getattr(argumentos, "raiz", None))
    return Disposicion(raiz)


def _imprimir(linea: str) -> None:
    print(linea)  # noqa: T201 - es una CLI


def _cmd_subir(argumentos: argparse.Namespace) -> int:
    disposicion = _disposicion(argumentos)
    _imprimir(f"Destino: {disposicion.raiz}")
    resumen = subir_conjunto(
        argumentos.origen,
        disposicion,
        nombre=argumentos.nombre,
        real=argumentos.real,
        al_avanzar=_imprimir,
        sobrescribir=argumentos.sobrescribir,
    )
    for aviso in resumen.avisos:
        _imprimir(f"Aviso: {aviso}")
    _imprimir(resumen.describir())
    return 0


def _cmd_ver(argumentos: argparse.Namespace) -> int:
    disposicion = _disposicion(argumentos)
    resumen = verificar_subida(disposicion, argumentos.conjunto)
    _imprimir(resumen.describir())
    for aviso in resumen.avisos:
        _imprimir(f"Aviso: {aviso}")
    return 0


def _cmd_inspeccionar(argumentos: argparse.Namespace) -> int:
    conjunto = inspeccionar_conjunto(argumentos.ruta)
    _imprimir(f"Conjunto «{conjunto.nombre}» en {conjunto.ruta}")
    for clave in conjunto.lados_ordenados:
        lado = conjunto.lados[clave]
        _imprimir(
            f"  {clave}: {lado.cuantas_imagenes} cuadros, {lado.cuantas_anotaciones} anotaciones"
        )
    for aviso in conjunto.avisos:
        _imprimir(f"Aviso: {aviso}")
    return 0


def _cmd_zip(argumentos: argparse.Namespace) -> int:
    destino = argumentos.destino or Path.cwd()
    archivo = preparar_zip(argumentos.origen, destino, nombre=argumentos.nombre)
    _imprimir(f"Zip listo en {archivo}.")
    _imprimir(
        "Súbelo a Mi unidad/RANCHO/entrenamiento/datos/ desde la web de Drive y "
        "descomprímelo ahí, o pide a la CLI que lo suba con «subir»."
    )
    return 0


def _cmd_real(argumentos: argparse.Namespace) -> int:
    disposicion = _disposicion(argumentos)
    real = inspeccionar_conjunto_real(disposicion.conjunto_real(argumentos.nombre))
    _imprimir(real.describir())
    return 0


def _cmd_gpu(_argumentos: argparse.Namespace) -> int:
    gpu = gpu_actual()
    _imprimir(f"GPU: {gpu.nombre} ({gpu.modelo})")
    if not gpu.aprovechable:
        _imprimir(
            f"Esta GPU no sirve para entrenar aquí. Usa {GPU_POR_OMISION}, o una A100 "
            "cuando la tarea de verdad la pida."
        )
        return 1
    minimo, maximo = gpu.tarifa()
    _imprimir(f"Tarifa: {minimo:.1f} a {maximo:.1f} unidades por hora (ADR-025).")
    return 0


def _cmd_unidades(argumentos: argparse.Namespace) -> int:
    estimacion = estimar_unidades(argumentos.gpu, argumentos.horas, margen=argumentos.margen)
    _imprimir(estimacion.describir())
    return 0


def construir_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="rancho_entrenamiento",
        description="Subir conjuntos a Drive, verificar tandas y estimar unidades de Colab.",
    )
    parser.add_argument(
        "--raiz",
        help="Carpeta de entrenamiento. Sin esto se usa RANCHO_DRIVE o la de Colab.",
    )
    sub = parser.add_subparsers(dest="comando", required=True)

    subir = sub.add_parser("subir", help="Copia un export de R-87 a Drive.")
    subir.add_argument("--origen", required=True, help="Carpeta del export en la laptop.")
    subir.add_argument("--nombre", help="Nombre en Drive. Por omisión, el de la carpeta.")
    subir.add_argument(
        "--real",
        action="store_true",
        help="Es el conjunto de fotos reales (validación aparte).",
    )
    subir.add_argument("--sobrescribir", action="store_true", help="Reemplaza uno que ya existe.")
    subir.set_defaults(func=_cmd_subir)

    ver = sub.add_parser("ver", help="Revisa que un conjunto ya esté completo en Drive.")
    ver.add_argument("--conjunto", required=True)
    ver.set_defaults(func=_cmd_ver)

    revisar = sub.add_parser("inspeccionar", help="Revisa una carpeta sin copiarla a ningún lado.")
    revisar.add_argument("--ruta", required=True)
    revisar.set_defaults(func=_cmd_inspeccionar)

    zip_ = sub.add_parser("zip", help="Arma un .zip del export para subirlo por el navegador.")
    zip_.add_argument("--origen", required=True)
    zip_.add_argument("--destino", help="Carpeta o archivo del zip. Por omisión, aquí.")
    zip_.add_argument("--nombre", help="Nombre de la carpeta dentro del zip.")
    zip_.set_defaults(func=_cmd_zip)

    real = sub.add_parser("real", help="Mira si hay fotos reales para validar.")
    real.add_argument("--nombre", default="real")
    real.set_defaults(func=_cmd_real)

    gpu = sub.add_parser("gpu", help="Dice qué GPU hay y cuánto cuesta la hora.")
    gpu.set_defaults(func=_cmd_gpu)

    unidades = sub.add_parser("unidades", help="Estima las unidades de una tanda.")
    unidades.add_argument("--gpu", default=GPU_POR_OMISION, choices=list(GPUS_DISPONIBLES))
    unidades.add_argument("--horas", type=float, required=True)
    unidades.add_argument(
        "--margen",
        type=float,
        default=0.0,
        help="Fracción extra para lo que siempre se va de más (0.25 = 25 %%).",
    )
    unidades.set_defaults(func=_cmd_unidades)

    return parser


def main(argumentos: Sequence[str] | None = None) -> int:
    parser = construir_parser()
    opciones = parser.parse_args(argumentos)
    try:
        return int(opciones.func(opciones))
    except ErrorDeEntrenamiento as error:
        print(f"Error: {error}", file=sys.stderr)  # noqa: T201 - es una CLI
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
