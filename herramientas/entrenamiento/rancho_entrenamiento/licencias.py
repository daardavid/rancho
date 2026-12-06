"""Licencias que sí se pueden usar y las que no.

Las de ADR-020 y ADR-025: solo lo que permite vender el producto. Nada AGPL,
GPL ni «no comercial». En INC-017 esto no es un gusto: Ultralytics YOLO (AGPL)
queda prohibido y también cualquier modelo de pesos «no comercial».

La lista es la misma que valida `apps/simulador/src/recursos/licencias.ts`, para
que el laboratorio en TypeScript y los cuadernos en Python digan lo mismo.
"""

from __future__ import annotations

import re
from typing import Final

from .errores import LicenciaNoPermitida

#: Lo que se muestra en los mensajes de error.
LICENCIAS_PERMITIDAS: Final = (
    "MIT",
    "Apache-2.0",
    "BSD",
    "ISC",
    "CC0-1.0",
    "CC-BY",
)

_PATRON_PERMITIDA = re.compile(
    r"^(?:MIT|ISC|BSD(?:-\d-CLAUSE)?|APACHE-2\.0|CC0(?:-1\.0)?|CC-BY(?:-\d\.\d)?)$"
)

#: Marcas de una licencia que no se puede usar, para explicar el rechazo.
_PROHIBIDAS: Final = (
    ("AGPL", "la AGPL obliga a abrir el producto (así queda fuera Ultralytics YOLO)"),
    ("GPL", "la GPL obliga a abrir el producto"),
    ("NONCOMMERCIAL", "no permite vender el producto"),
    ("NON-COMMERCIAL", "no permite vender el producto"),
    ("NC", "no permite vender el producto"),
    ("RESEARCH", "solo permite investigación"),
)


def es_licencia_permitida(licencia: str) -> bool:
    """Dice si una licencia declarada sirve, aceptando variantes de escritura."""
    compacta = re.sub(r"[\s_]+", "-", licencia.strip().upper())
    if any(marca in compacta for marca, _ in _PROHIBIDAS):
        return False
    return bool(_PATRON_PERMITIDA.match(compacta))


def exigir_licencia_permitida(licencia: str, *, de_que: str) -> str:
    """Lanza un error con el motivo cuando la licencia no sirve."""
    if es_licencia_permitida(licencia):
        return licencia
    motivo = next(
        (
            explicacion
            for marca, explicacion in _PROHIBIDAS
            if marca in re.sub(r"[\s_]+", "-", licencia.strip().upper())
        ),
        None,
    )
    permitidas = ", ".join(LICENCIAS_PERMITIDAS)
    detalle = f" ({motivo})" if motivo is not None else ""
    raise LicenciaNoPermitida(
        f"La licencia «{licencia}» de {de_que} no se puede usar{detalle}. Permitidas: {permitidas}."
    )
