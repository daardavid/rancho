"""Qué GPU tocó en Colab y si alcanza para el taller.

El taller no corre en la laptop de David (no tiene GPU NVIDIA) ni en una T4 de
16 GB: TRELLIS.2 y UniRig juntos no caben. Lo que sirve es una **L4** o una
**A100**; ADR-023 dice que no se debe depender de la G4 de 96 GB, porque puede
no estar en el plan.

Este módulo es el que se niega a correr en la GPU equivocada **antes** de gastar
unidades de cómputo. La regla es la misma que en la base de entrenamiento
(`herramientas/entrenamiento/rancho_entrenamiento/unidades.py`), con una
diferencia: aquí la A100 no es un lujo opcional, es una de las dos GPUs que
sirven, y la L4 es la recomendada.

La tarifa por hora **no la inventa el taller**: la deja David el día que rente.
`TARIFAS_CONOCIDAS` solo tiene lo que ya está escrito en ADR-025 (unidades de
Colab) y lo que sirve para comparar con una GPU rentada; el costo en pesos o
dólares se pide en el reporte como dato que David confirma.
"""

from __future__ import annotations

import importlib
import subprocess
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Final

from .errores import GpuNoApta

#: Nombre interno de cada GPU que el taller acepta.
L4: Final = "L4"
A100_40: Final = "A100-40GB"
A100_80: Final = "A100-80GB"

#: GPUs que sirven para el taller, en el orden en que se prefieren.
GPUS_QUE_SIRVEN: Final = (L4, A100_40, A100_80)

#: GPU recomendada: la más barata que alcanza, y la que el cuaderno pide.
GPU_POR_OMISION: Final = L4

#: GPUs que no alcanzan. Se detectan para detenerse con un mensaje claro.
GPUS_QUE_NO_ALCANZAN: Final = ("T4", "P100", "K80", "V100")

#: Unidades de cómputo de Colab por hora (ADR-025). Un rango si no es fijo.
UNIDADES_POR_HORA: Final[dict[str, tuple[float, float]]] = {
    L4: (1.6, 1.6),
    A100_40: (5.4, 5.4),
    A100_80: (7.0, 9.0),
}

#: Cómo se reconoce cada GPU en el nombre que reporta `nvidia-smi`.
_FRAGMENTOS: Final[tuple[tuple[str, str], ...]] = (
    ("A100", "A100"),
    ("L4", "L4"),
    ("T4", "T4"),
    ("P100", "P100"),
    ("K80", "K80"),
    ("V100", "V100"),
)


@dataclass(frozen=True)
class Gpu:
    """La GPU que tocó en esta sesión."""

    nombre: str
    memoria_gb: float | None = None

    @property
    def modelo(self) -> str:
        """Nombre normalizado (`L4`, `A100-40GB`, …) o el crudo si no se reconoce."""
        crudo = self.nombre.upper()
        if "A100" in crudo:
            if self.memoria_gb is not None and self.memoria_gb >= 70:
                return A100_80
            if self.memoria_gb is not None and self.memoria_gb >= 35:
                return A100_40
            return "A100"
        for fragmento, modelo in _FRAGMENTOS:
            if fragmento in crudo:
                return modelo
        return self.nombre

    @property
    def sirve(self) -> bool:
        """Dice si esta GPU alcanza para el taller."""
        return self.modelo in GPUS_QUE_SIRVEN

    def unidades_por_hora(self) -> tuple[float, float] | None:
        """Unidades de Colab por hora, o `None` si esta GPU no es de Colab."""
        return UNIDADES_POR_HORA.get(self.modelo)


def gpu_actual() -> Gpu:
    """Pregunta a `nvidia-smi` qué GPU tocó.

    Sin `nvidia-smi` o sin GPU devuelve `Gpu("CPU")`; el cuaderno lo detecta y
    se detiene. No lanza error para que las pruebas sin GPU puedan usar el resto
    del taller.
    """
    try:
        resultado = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True,
            check=True,
            text=True,
            timeout=30,
        )
    except (FileNotFoundError, subprocess.SubprocessError):
        return Gpu("CPU")

    lineas = resultado.stdout.strip().splitlines()
    if not lineas:
        return Gpu("CPU")
    nombre, _, memoria = lineas[0].partition(",")
    memoria_texto = memoria.strip()
    try:
        memoria_gb = float(memoria_texto) / 1024 if memoria_texto != "" else None
    except ValueError:
        memoria_gb = None
    return Gpu(nombre.strip(), memoria_gb)


def verificar_gpu(actual: Gpu) -> Gpu:
    """Devuelve la GPU si alcanza; si no, rompe con un mensaje que dice qué hacer."""
    if actual.sirve:
        return actual
    modelo = actual.modelo
    if modelo in GPUS_QUE_NO_ALCANZAN:
        raise GpuNoApta(
            f"Te tocó una {modelo}. El taller no corre ahí: TRELLIS.2 y UniRig no caben "
            "y se gastarían unidades sin servir. Cambia la instancia a L4 (o A100) y "
            "vuelve a correr el cuaderno."
        )
    raise GpuNoApta(
        f"Te tocó «{actual.nombre}», que no sirve para el taller. Elige L4 o A100 en "
        "«Entorno de ejecución → Cambiar tipo de entorno de ejecución» y vuelve a "
        "correr el cuaderno."
    )


def describir_gpu(gpu: Gpu) -> str:
    """Una línea en español, con el costo de Colab si se conoce."""
    memoria = f" ({gpu.memoria_gb:.0f} GB)" if gpu.memoria_gb else ""
    linea = f"GPU: {gpu.nombre}{memoria}"
    unidades = gpu.unidades_por_hora()
    if unidades is None:
        return linea + ". No es una GPU de Colab; el costo por hora lo confirma David."
    minimo, maximo = unidades
    if minimo == maximo:
        return linea + f". Gasta unas {minimo:.1f} unidades de Colab por hora."
    return linea + f". Gasta entre {minimo:.1f} y {maximo:.1f} unidades de Colab por hora."


def desconectar(desasignar: Callable[[], Any] | None = None) -> bool:
    """Desconecta la máquina al terminar la tanda (`runtime.unassign()`).

    La unidad de cómputo se sigue gastando mientras la sesión está viva, así que
    el cuaderno llama a esto en su última celda. Fuera de Colab no hay nada que
    desconectar y se devuelve `False`.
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
