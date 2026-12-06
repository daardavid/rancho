"""GPUs de Colab y cuántas unidades de cómputo cuesta cada hora.

Las tarifas vienen de ADR-025, que las tomó del plan de David (Google AI Pro,
200 unidades al mes): L4 alrededor de 1.6 por hora y A100 de 40 GB alrededor de
5.4. La A100 de 80 GB se mueve entre 7 y 9 según el momento, así que se guarda
como rango y la estimación se reporta también como rango. H100 y G4 no están
en su plan y no se ofrecen.

Una tarifa no es verdad del rancho: es un supuesto del laboratorio. Si Colab
cambia el precio, se cambia aquí y la estimación cambia con él. La estimación
sirve para decidir si una tanda cabe en el mes, no para facturar.
"""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from typing import Final

from .errores import GpuNoApta, TarifaDesconocida

#: Nombre interno de cada GPU aceptada.
L4: Final = "L4"
A100_40: Final = "A100-40GB"
A100_80: Final = "A100-80GB"

#: GPUs que el plan de David sí ofrece, en el orden en que se prefieren.
GPUS_DISPONIBLES: Final = (L4, A100_40, A100_80)

#: GPU por omisión: la L4 es la más barata y alcanza para los modelos de INC-017.
GPU_POR_OMISION: Final = L4

#: GPU que no alcanza (ADR-025, R-75): se detecta para detenerse con un mensaje claro.
GPUS_INSUFICIENTES: Final = ("T4", "P100", "K80")

#: Unidades de cómputo por hora. Un rango cuando Colab no publica un precio fijo.
TARIFAS_UNIDADES_POR_HORA: Final[dict[str, tuple[float, float]]] = {
    L4: (1.6, 1.6),
    A100_40: (5.4, 5.4),
    A100_80: (7.0, 9.0),
}

#: Cómo se reconoce cada GPU en el nombre que reporta `nvidia-smi`.
_FRAGMENTOS_GPU: Final[tuple[tuple[str, str], ...]] = (
    ("A100", "A100"),
    ("L4", "L4"),
    ("T4", "T4"),
    ("P100", "P100"),
    ("K80", "K80"),
)


@dataclass(frozen=True)
class Gpu:
    """La GPU que tocó en esta sesión de Colab."""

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
        for fragmento, modelo in _FRAGMENTOS_GPU:
            if fragmento in crudo:
                return modelo
        return self.nombre

    @property
    def aprovechable(self) -> bool:
        """Dice si el modelo cabe en el plan de David y sirve para entrenar."""
        return self.modelo in GPUS_DISPONIBLES

    def tarifa(self) -> tuple[float, float]:
        """Unidades por hora, como (mínimo, máximo)."""
        return tarifa_de(self.modelo)


def tarifa_de(modelo: str) -> tuple[float, float]:
    """Tarifa por hora de una GPU; falla con un mensaje que dice qué GPUs sí hay."""
    try:
        return TARIFAS_UNIDADES_POR_HORA[modelo]
    except KeyError:
        disponibles = ", ".join(GPUS_DISPONIBLES)
        raise TarifaDesconocida(
            f"No conozco la tarifa de «{modelo}». Las GPUs de este plan son: {disponibles}."
        ) from None


@dataclass(frozen=True)
class EstimacionUnidades:
    """Cuántas unidades cuesta una tanda, con el supuesto a la vista."""

    gpu: str
    horas: float
    unidades_min: float
    unidades_max: float

    @property
    def unidades(self) -> float:
        """El punto medio, para comparar tandas entre sí."""
        return (self.unidades_min + self.unidades_max) / 2

    def describir(self, restantes: float | None = None) -> str:
        """Una línea en español del rancho, sin notación rara."""
        rango = (
            f"{self.unidades_min:.1f}"
            if self.unidades_min == self.unidades_max
            else f"{self.unidades_min:.1f} a {self.unidades_max:.1f}"
        )
        linea = (
            f"Con {self.gpu} a {self.horas:.1f} h se gastan unas {rango} unidades "
            f"(tarifa de {_tarifa_texto(self.gpu)} por hora, ADR-025)."
        )
        if restantes is not None:
            if self.unidades_max > restantes:
                linea += (
                    f" Ojo: te quedan {restantes:.1f} unidades y esta tanda no cabe"
                    " completa. Guarda un checkpoint antes de que se acabe."
                )
            else:
                linea += f" Te quedan {restantes:.1f} unidades; la tanda sí cabe."
        return linea


def _tarifa_texto(gpu: str) -> str:
    minimo, maximo = tarifa_de(gpu)
    if minimo == maximo:
        return f"{minimo:.1f} unidades"
    return f"{minimo:.1f} a {maximo:.1f} unidades"


def estimar_unidades(
    gpu: str,
    horas: float,
    *,
    margen: float = 0.0,
) -> EstimacionUnidades:
    """Estima las unidades de una tanda de `horas` en `gpu`.

    `margen` es una fracción que se suma para cubrir lo que siempre se va de
    más (arrancar, cargar datos, un corte). Por omisión no se suma nada: la
    estimación se reporta tal cual para que el número se pueda comparar.
    """
    if horas < 0:
        raise ValueError("Las horas de una tanda no pueden ser negativas.")
    if margen < 0:
        raise ValueError("El margen no puede ser negativo.")
    minimo, maximo = tarifa_de(gpu)
    factor = 1.0 + margen
    return EstimacionUnidades(
        gpu=gpu,
        horas=horas,
        unidades_min=round(minimo * horas * factor, 3),
        unidades_max=round(maximo * horas * factor, 3),
    )


def gpu_actual() -> Gpu:
    """Pregunta a `nvidia-smi` qué GPU tocó.

    Sin `nvidia-smi` o sin GPU devuelve `Gpu("CPU")`; el cuaderno lo detecta y
    se detiene diciendo que cambie el tipo de instancia. No lanza error para
    que las pruebas sin GPU puedan usar el resto de la base.
    """
    try:
        resultado = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            check=True,
            text=True,
            timeout=30,
        )
    except (FileNotFoundError, subprocess.SubprocessError):
        return Gpu("CPU")

    primera = resultado.stdout.strip().splitlines()
    if not primera:
        return Gpu("CPU")
    nombre, _, memoria = primera[0].partition(",")
    memoria_texto = memoria.strip()
    try:
        memoria_gb = float(memoria_texto) / 1024 if memoria_texto != "" else None
    except ValueError:
        memoria_gb = None
    return Gpu(nombre.strip(), memoria_gb)


def verificar_gpu(actual: Gpu, pedida: str = GPU_POR_OMISION) -> Gpu:
    """Comprueba que la GPU tocada sirva para lo que el cuaderno pidió.

    La L4 es la de por omisión. Una A100 solo se usa si el cuaderno la pide con
    `permitir_a100=True`; el cuaderno nunca se queda callado si le tocó otra.
    """
    if pedida not in GPUS_DISPONIBLES:
        disponibles = ", ".join(GPUS_DISPONIBLES)
        raise GpuNoApta(f"«{pedida}» no es una GPU de este plan. Elige entre: {disponibles}.")
    if not actual.aprovechable:
        modelo = actual.modelo
        if modelo in GPUS_INSUFICIENTES:
            raise GpuNoApta(
                f"Te tocó una {modelo}. No alcanza para este entrenamiento y gasta "
                "unidades sin servir. Cambia la instancia a L4 (o A100 si de verdad "
                "hace falta) y vuelve a correr el cuaderno."
            )
        raise GpuNoApta(
            f"Te tocó «{actual.nombre}», que no está en el plan de David. Cambia la "
            f"instancia a {GPU_POR_OMISION} y vuelve a correr el cuaderno."
        )
    if pedida == GPU_POR_OMISION and actual.modelo != GPU_POR_OMISION:
        raise GpuNoApta(
            f"Este cuaderno va en {GPU_POR_OMISION} y te tocó {actual.modelo}. "
            f"Cambia la instancia a {GPU_POR_OMISION}, o pide la A100 a propósito "
            "si de verdad la necesitas."
        )
    if pedida == A100_40 and actual.modelo not in {A100_40, A100_80}:
        raise GpuNoApta(f"Este cuaderno pide A100 y te tocó {actual.modelo}. Cambia la instancia.")
    if pedida == A100_80 and actual.modelo != A100_80:
        raise GpuNoApta(
            f"Este cuaderno pide A100 de 80 GB y te tocó {actual.modelo}. Cambia la instancia."
        )
    return actual
