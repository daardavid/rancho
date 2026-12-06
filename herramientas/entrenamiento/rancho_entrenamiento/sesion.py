"""Abrir la sesión de Colab: montar Drive, ver la GPU y saber cuánto queda.

Todo lo que un cuaderno necesita antes de entrenar, en un solo lugar:

- monta Google Drive (o, fuera de Colab, usa una carpeta local);
- comprueba que la carpeta de RANCHO esté ahí;
- detecta la GPU y se niega a entrenar en una que no sirve;
- dice cuántas unidades de cómputo quedan, si se puede saber;
- al final, desconecta con `runtime.unassign()`.

Colab no da una cifra exacta de unidades restantes por código. Lo que sí se
puede hacer es leer lo que la sesión reporte y, si no reporta nada, decir que no
se sabe en lugar de inventar un número. Un número inventado aquí haría que una
tanda se corte a medias, que es justo lo que esta base evita.
"""

from __future__ import annotations

import importlib
import os
import shutil
import subprocess
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .errores import DriveNoMontado
from .rutas import Disposicion, raiz_de_drive
from .unidades import (
    A100_40,
    A100_80,
    GPU_POR_OMISION,
    Gpu,
    gpu_actual,
    tarifa_de,
    verificar_gpu,
)

#: Variables donde se puede dejar el saldo de unidades para que lo lea el cuaderno.
_VARIABLES_UNIDADES = ("RANCHO_UNIDADES_RESTANTES", "COLAB_CPU_QUOTA_REMAINING")


def en_colab() -> bool:
    """Dice si se está corriendo dentro de Colab."""
    try:
        importlib.import_module("google.colab")
    except ImportError:
        return False
    return True


@dataclass(frozen=True)
class Sesion:
    """Una sesión lista para entrenar: Drive, GPU y unidades."""

    disposicion: Disposicion
    gpu: Gpu
    montado_en_colab: bool
    unidades_restantes: float | None = None
    avisos: tuple[str, ...] = field(default_factory=tuple)

    @property
    def raiz(self) -> Path:
        return self.disposicion.raiz

    def describir(self) -> str:
        memoria = f" ({self.gpu.memoria_gb:.0f} GB)" if self.gpu.memoria_gb else ""
        lineas = [
            (f"Drive: {self.raiz}" if self.montado_en_colab else f"Carpeta local: {self.raiz}"),
            f"GPU: {self.gpu.nombre}{memoria}",
        ]
        if self.unidades_restantes is None:
            lineas.append(
                "Unidades restantes: no se pueden leer por código. Míralas en "
                "«Entorno de ejecución → Ver recursos» de Colab antes de una tanda larga."
            )
        else:
            lineas.append(f"Unidades restantes: {self.unidades_restantes:.1f}.")
        lineas.extend(self.avisos)
        return "\n".join(lineas)


def montar_drive(
    *,
    raiz_drive: str | Path | None = None,
    entorno: dict[str, str] | None = None,
    montar: Callable[[str], Any] | None = None,
    crear: bool = True,
) -> Path:
    """Monta Drive y devuelve la carpeta de entrenamiento de RANCHO.

    Fuera de Colab no intenta montar nada: usa `RANCHO_DRIVE`, la ruta que se
    pase o la carpeta de Colab. Así las pruebas y una laptop con Drive de
    escritorio corren el mismo cuaderno sin tocar nada.
    """
    raiz = raiz_de_drive(raiz_drive, entorno)
    if not raiz.exists():
        if montar is not None:
            montar("/content/drive")
        elif en_colab():
            _montar_con_colab()
    if crear:
        raiz.mkdir(parents=True, exist_ok=True)
    elif not raiz.is_dir():
        raise DriveNoMontado(f"No existe «{raiz}». Monta Google Drive y vuelve a correr la celda.")
    return raiz


def _montar_con_colab() -> None:
    try:
        drive = importlib.import_module("google.colab.drive")
        drive.mount("/content/drive")
    except Exception as error:
        raise DriveNoMontado(
            "No se pudo montar Google Drive. Vuelve a correr la celda y autoriza tu "
            f"cuenta. Detalle: {error}"
        ) from error


def abrir_sesion(
    *,
    gpu_pedida: str = GPU_POR_OMISION,
    raiz_drive: str | Path | None = None,
    entorno: dict[str, str] | None = None,
    detectar_gpu: Callable[[], Gpu] = gpu_actual,
    montar: Callable[[str], Any] | None = None,
    crear: bool = True,
) -> Sesion:
    """Monta Drive, revisa la GPU y lee las unidades restantes si se puede.

    `gpu_pedida` es una de `L4`, `A100-40GB` o `A100-80GB`. El cuaderno pasa
    `A100-40GB` a propósito cuando la tarea de verdad la necesita; nunca se sube
    a A100 por omisión, porque gasta unidades de más.
    """
    if gpu_pedida not in {GPU_POR_OMISION, A100_40, A100_80}:
        raise ValueError(
            f"«{gpu_pedida}» no es una GPU de este plan. "
            f"Elige entre {GPU_POR_OMISION}, {A100_40} o {A100_80}."
        )

    raiz = montar_drive(raiz_drive=raiz_drive, entorno=entorno, montar=montar, crear=crear)
    detectada = detectar_gpu()
    verificar_gpu(detectada, gpu_pedida)

    avisos: list[str] = []
    tarifa_pedida = tarifa_de(gpu_pedida)[0]
    tarifa_real = detectada.tarifa()[0]
    if detectada.modelo != gpu_pedida and tarifa_real > tarifa_pedida:
        avisos.append(
            f"Te tocó {detectada.modelo} en lugar de {gpu_pedida}: sirve para la tanda, "
            f"pero cuesta {tarifa_real:.1f} unidades por hora contra {tarifa_pedida:.1f}. "
            "Vigila el saldo de unidades."
        )
    return Sesion(
        disposicion=Disposicion(raiz),
        gpu=detectada,
        montado_en_colab=en_colab(),
        unidades_restantes=unidades_restantes(entorno),
        avisos=tuple(avisos),
    )


def unidades_restantes(entorno: dict[str, str] | None = None) -> float | None:
    """Cuántas unidades de cómputo quedan, si la sesión lo reporta.

    Colab no expone el saldo por API. Se lee de una variable de entorno, que
    David puede llenar a mano, y si no está se devuelve `None` (desconocido) en
    lugar de un número inventado.
    """
    variables = dict(os.environ)
    if entorno is not None:
        variables.update(entorno)
    for nombre in _VARIABLES_UNIDADES:
        crudo = (variables.get(nombre) or "").strip()
        if crudo == "":
            continue
        try:
            return float(crudo)
        except ValueError:
            continue
    return None


def desconectar(desasignar: Callable[[], Any] | None = None) -> bool:
    """Desconecta la máquina al terminar la tanda (`runtime.unassign()`).

    La unidad de cómputo se sigue gastando mientras la sesión está viva. Fuera
    de Colab no hay nada que desconectar y se devuelve `False`.
    """
    if desasignar is not None:
        desasignar()
        return True
    try:
        runtime = importlib.import_module("google.colab.runtime")
        runtime.unassign()
    except Exception:
        return False
    return True


def espacio_libre_gb(ruta: str | Path) -> float:
    """Espacio libre en disco, para avisar antes de escribir un modelo grande."""
    return shutil.disk_usage(str(ruta)).free / (1024**3)


def nvidia_smi() -> str:
    """La salida cruda de `nvidia-smi`, para el reporte. Vacío sin GPU."""
    try:
        resultado = subprocess.run(
            ["nvidia-smi"],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
    except (FileNotFoundError, subprocess.SubprocessError):
        return ""
    return resultado.stdout
