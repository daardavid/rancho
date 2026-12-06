"""El reporte de una tanda, con lo sintético y lo real siempre separados.

ADR-025 pide que el reporte mida contra el conjunto sintético apartado y que,
si existen fotos reales, las muestre aparte. Nunca se mezclan en un solo
promedio: un número que junta cuadros de mentira con fotos de un rancho no
dice qué tan bien va a funcionar en el rancho.

Una métrica sin fuente para su tasa de falla se anota como supuesto, no como
hecho (AGENTS.md, «El árbitro mide; no maquilla»). Por eso toda métrica puede
llevar `supuestos` y el reporte los imprime con el número.
"""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Final

from .conjunto import ConjuntoReal
from .publicacion import Metricas

#: Nombres de los dos bloques del reporte. No se juntan nunca.
BLOQUE_SINTETICO: Final = "sintetico"
BLOQUE_REAL: Final = "real"


@dataclass(frozen=True)
class BloqueDeMetricas:
    """Lo medido contra un conjunto, con su nombre a la vista."""

    conjunto: str
    metricas: tuple[Metricas, ...] = ()
    supuestos: tuple[str, ...] = ()

    def como_json(self) -> dict[str, Any]:
        supuestos = list(self.supuestos)
        for metrica in self.metricas:
            supuestos.extend(metrica.supuestos)
        return {
            "conjunto": self.conjunto,
            "metricas": [metrica.como_json() for metrica in self.metricas],
            "supuestos": supuestos,
        }


@dataclass(frozen=True)
class ReporteDeTanda:
    """El resumen que un cuaderno deja en `resultados/reporte.json` y `.md`."""

    tanda: str
    modelo_id: str
    version: str
    gpu: str
    epocas: int
    horas: float
    unidades_estimadas: float | None
    sintetico: BloqueDeMetricas
    real: BloqueDeMetricas | None = None
    notas: tuple[str, ...] = field(default_factory=tuple)

    def como_json(self) -> dict[str, Any]:
        datos: dict[str, Any] = {
            "tanda": self.tanda,
            "modelo": {"id": self.modelo_id, "version": self.version},
            "gpu": self.gpu,
            "epocas": self.epocas,
            "horas": round(self.horas, 3),
            BLOQUE_SINTETICO: self.sintetico.como_json(),
        }
        if self.unidades_estimadas is not None:
            datos["unidades_estimadas"] = round(self.unidades_estimadas, 3)
        if self.real is not None:
            datos[BLOQUE_REAL] = self.real.como_json()
        datos["notas"] = list(self.notas)
        return datos

    def como_markdown(self) -> str:
        lineas = [
            f"# Tanda «{self.tanda}»",
            "",
            f"- Modelo: `{self.modelo_id}` versión `{self.version}`",
            f"- GPU: {self.gpu}",
            f"- Épocas: {self.epocas}",
            f"- Horas: {self.horas:.2f}",
        ]
        if self.unidades_estimadas is not None:
            lineas.append(f"- Unidades estimadas: {self.unidades_estimadas:.1f}")
        lineas.extend(["", "## Contra el conjunto sintético apartado", ""])
        lineas.extend(_tabla(self.sintetico))

        lineas.extend(["", "## Contra fotos reales", ""])
        if self.real is None:
            lineas.append(
                "_Sin fotos reales todavía. El número de arriba es contra datos "
                "sintéticos y no dice cómo va a funcionar en un rancho._"
            )
        else:
            lineas.append("Este bloque no se promedia con el sintético: son datos distintos.")
            lineas.append("")
            lineas.extend(_tabla(self.real))

        if self.notas:
            lineas.extend(["", "## Notas", ""])
            lineas.extend(f"- {nota}" for nota in self.notas)
        lineas.append("")
        return "\n".join(lineas)

    def escribir(self, carpeta: str | Path) -> tuple[Path, Path]:
        """Deja `reporte.json` y `reporte.md` en la carpeta de resultados."""
        destino = Path(carpeta)
        destino.mkdir(parents=True, exist_ok=True)
        ruta_json = destino / "reporte.json"
        ruta_md = destino / "reporte.md"
        ruta_json.write_text(
            json.dumps(self.como_json(), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        ruta_md.write_text(self.como_markdown(), encoding="utf-8")
        return ruta_json, ruta_md


def _tabla(bloque: BloqueDeMetricas) -> list[str]:
    if not bloque.metricas:
        return ["_Sin métricas._"]
    lineas = [f"Conjunto: `{bloque.conjunto}`", ""]
    for metrica in bloque.metricas:
        lineas.append(f"### {metrica.conjunto}")
        lineas.append("")
        for nombre, valor in metrica.valores.items():
            lineas.append(f"- {nombre}: {_formatear(valor)}")
        for supuesto in metrica.supuestos:
            lineas.append(f"- Supuesto: {supuesto}")
        lineas.append("")
    for supuesto in bloque.supuestos:
        lineas.append(f"- Supuesto del bloque: {supuesto}")
    return lineas


def _formatear(valor: Any) -> str:
    if isinstance(valor, float):
        return f"{valor:.4f}".rstrip("0").rstrip(".")
    if isinstance(valor, Mapping):
        return ", ".join(f"{clave}: {_formatear(dato)}" for clave, dato in valor.items())
    if isinstance(valor, Iterable) and not isinstance(valor, (str, bytes)):
        return ", ".join(_formatear(dato) for dato in valor)
    return str(valor)


def bloque_real(
    conjunto_real: ConjuntoReal, metricas: Iterable[Metricas]
) -> BloqueDeMetricas | None:
    """El bloque de fotos reales, si las hay. Si no, `None` y el reporte lo dice."""
    if not conjunto_real.disponible or conjunto_real.conjunto is None:
        return None
    lista = tuple(metricas)
    if not lista:
        return None
    return BloqueDeMetricas(
        conjunto=conjunto_real.conjunto.nombre,
        metricas=lista,
        supuestos=("Fotos reales de David, fuera de git; no salen del simulador.",),
    )
