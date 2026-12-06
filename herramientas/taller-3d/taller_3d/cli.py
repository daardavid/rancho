"""La línea de comandos del taller, para la laptop y para el respaldo rentado.

El cuaderno de Colab no usa esto: importa el paquete. Esto existe para dos cosas:

- revisar la configuración y las licencias sin GPU, antes de rentar nada;
- correr el mismo taller en una RTX 4090 rentada (RunPod, Vast.ai) sin Colab.

Un comando que revisa no escribe: `revisar` solo dice qué está bien y qué falta.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from .configuracion import NOMBRE_CONFIGURACION, cargar_configuracion
from .errores import ErrorDelTaller
from .esqueleto import leer_esqueleto_base, mapeo_completo
from .gpu import gpu_actual, verificar_gpu
from .licencias import MODELOS_DEL_TALLER
from .pasos import MotorReal, MotorSimulado, Pasos, comandos_para_instalar, rig_simulado
from .rutas import Disposicion, raiz_de_drive, raiz_de_recursos
from .taller import correr_lote, publicar, resultado_de_salidas, revisar_salidas


def construir_analizador() -> argparse.ArgumentParser:
    analizador = argparse.ArgumentParser(
        prog="taller",
        description="Taller de vacas de RANCHO (R-75): foto recortada → GLB con esqueleto base.",
    )
    analizador.add_argument(
        "--configuracion",
        type=Path,
        default=Path(__file__).resolve().parents[1] / NOMBRE_CONFIGURACION,
        help="Ruta de configuracion.json (por omisión, la de esta carpeta).",
    )
    analizador.add_argument(
        "--drive",
        type=Path,
        default=None,
        help="Raíz del taller en Drive. Sin esto usa RANCHO_DRIVE o la carpeta de Colab.",
    )
    sub = analizador.add_subparsers(dest="comando", required=True)

    revisar = sub.add_parser(
        "revisar",
        help="Revisa configuración, licencias, esqueleto y fotos. No gasta GPU.",
    )
    revisar.add_argument("--solo-licencias", action="store_true", help="Nada más mira licencias.")

    correr = sub.add_parser("correr", help="Corre el lote con el motor de verdad.")
    correr.add_argument("--solo", nargs="+", default=None, help="Rehace solo estas razas.")
    correr.add_argument("--rehacer", action="store_true", help="No reutiliza lo que ya salió.")
    correr.add_argument(
        "--simulado",
        action="store_true",
        help="Corre con el motor de mentira, sin modelos ni GPU (para probar el cuaderno).",
    )

    lote = sub.add_parser("publicar", help="Copia el lote a RANCHO_RECURSOS con su manifiesto.")
    lote.add_argument(
        "--recursos",
        type=Path,
        default=None,
        help="Carpeta de RANCHO_RECURSOS. Sin esto usa la variable de entorno.",
    )
    lote.add_argument(
        "--sobrescribir", action="store_true", help="Reemplaza la versión si ya existe."
    )

    sub.add_parser("instalar", help="Muestra los comandos de instalación de los modelos.")
    sub.add_parser("gpu", help="Dice qué GPU tocó y si alcanza.")
    sub.add_parser("revision", help="Revisa a ojo los GLB de la última corrida.")
    return analizador


def _disposicion(argumentos: argparse.Namespace) -> Disposicion:
    return Disposicion(raiz_de_drive(argumentos.drive)).crear()


def _imprimir(texto: str) -> None:
    sys.stdout.write(texto + "\n")


def _revisar(configuracion: object, esqueleto: object) -> int:
    problemas: list[str] = []
    for raza in configuracion.razas:  # type: ignore[attr-defined]
        if raza.pendiente:
            _imprimir(f"Pendiente (sin foto): {raza.raza}")
    try:
        tabla = mapeo_completo(esqueleto)  # type: ignore[arg-type]
        _imprimir(f"Esqueleto base: {len(tabla)} huesos, mapeo completo.")
    except ErrorDelTaller as error:
        problemas.append(str(error))

    for raza in configuracion.listas:  # type: ignore[attr-defined]
        _imprimir(
            f"Lista: {raza.raza} → {raza.foto.ruta} ({raza.foto.licencia}, {raza.foto.autor})"
        )
    _imprimir(
        "Modelos: "
        + ", ".join(
            f"{nombre} ({licencia})" for nombre, (licencia, _) in MODELOS_DEL_TALLER.items()
        )
    )
    for problema in problemas:
        _imprimir(f"Problema: {problema}")
    return 1 if problemas else 0


def main(argumentos: Sequence[str] | None = None) -> int:
    analizador = construir_analizador()
    opciones = analizador.parse_args(argumentos)

    try:
        if opciones.comando == "instalar":
            _imprimir("\n".join(comandos_para_instalar()))
            return 0
        if opciones.comando == "gpu":
            gpu = gpu_actual()
            verificar_gpu(gpu)
            _imprimir(f"{gpu.nombre} ({gpu.modelo}) sirve para el taller.")
            return 0

        configuracion = cargar_configuracion(opciones.configuracion)
        esqueleto = leer_esqueleto_base()
        disposicion = _disposicion(opciones)

        if opciones.comando == "revisar":
            return _revisar(configuracion, esqueleto)
        if opciones.comando == "revision":
            resumen = revisar_salidas(configuracion, disposicion, esqueleto)
            _imprimir(json.dumps(resumen, ensure_ascii=False, indent=2))
            return 0
        if opciones.comando == "correr":
            motor = (
                MotorSimulado(huesos=rig_simulado(esqueleto))
                if opciones.simulado
                else MotorReal(cache=disposicion.cache)
            )
            pasos = Pasos(
                motor=motor,
                esqueleto=esqueleto,
                alias=dict(configuracion.mapeo_huesos),
                rehacer=opciones.rehacer,
            )
            resultado = correr_lote(configuracion, disposicion, pasos, solo=opciones.solo)
            _imprimir(resultado.describir())
            return 0 if not resultado.fallidas else 1
        if opciones.comando == "publicar":
            resultado = resultado_de_salidas(configuracion, disposicion)
            if not resultado.hechas:
                _imprimir(
                    "No hay nada que publicar: ninguna raza tiene su GLB final. "
                    "Corre primero el comando `correr`."
                )
                return 1
            publicacion = publicar(
                configuracion,
                disposicion,
                resultado,
                raiz_recursos=raiz_de_recursos(opciones.recursos),
                sobrescribir=opciones.sobrescribir,
            )
            _imprimir(f"Vacas en {publicacion.carpeta}")
            _imprimir(f"Manifiesto en {publicacion.manifiesto}")
            return 0
    except ErrorDelTaller as error:
        _imprimir(f"No se pudo: {error}")
        return 1
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
