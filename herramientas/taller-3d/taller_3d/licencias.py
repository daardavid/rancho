"""Licencias y modelos que el taller sí puede usar.

Dos reglas, las de [ADR-020](../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)
y [ADR-023](../../../docs/architecture/adr/ADR-023-vacas-realistas.md):

1. Solo licencias que permiten vender el producto: MIT, Apache-2.0, BSD, ISC,
   CC0 y CC-BY. Nada AGPL, GPL, «no comercial» ni «solo investigación».
2. Hay modelos con nombre propio que están prohibidos aunque alguien los
   publique con una licencia de las permitidas, porque el problema es otro:

   - **SMAL**: sus pesos no son comerciales. Hay mallas de vaca en SMAL que
     serían el atajo obvio para el esqueleto; no se usan.
   - **RMBG-2.0**: licencia no comercial. Es el quitafondos que más aparece en
     los ejemplos de TRELLIS.2; si hace falta quitar el fondo, se usa otro con
     licencia permitida o se pide la foto ya recortada.
   - **Hunyuan3D**: su licencia restringe países; no se puede vender con ella.

La lista de licencias permitidas es la misma que valida
`apps/simulador/src/recursos/licencias.ts` y la que usa
`herramientas/entrenamiento/rancho_entrenamiento/licencias.py`, para que el
laboratorio, los cuadernos de entrenamiento y el taller digan lo mismo.
"""

from __future__ import annotations

import re
from typing import Final

from .errores import LicenciaNoPermitida, ModeloProhibido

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

#: Marcas de una licencia que no se puede usar, con el motivo para el mensaje.
_PROHIBIDAS: Final = (
    ("AGPL", "la AGPL obliga a abrir el producto (así queda fuera Ultralytics YOLO)"),
    ("GPL", "la GPL obliga a abrir el producto"),
    ("NONCOMMERCIAL", "no permite vender el producto"),
    ("NC", "no permite vender el producto"),
    ("RESEARCH", "solo permite investigación"),
)

#: Modelos prohibidos por nombre, con el motivo de ADR-023.
MODELOS_PROHIBIDOS: Final = {
    "smal": "sus pesos no son comerciales",
    "rmbg-2.0": "su licencia no es comercial; usa otro quitafondos o una foto ya recortada",
    "rmbg2": "su licencia no es comercial; usa otro quitafondos o una foto ya recortada",
    "hunyuan3d": "su licencia restringe países y no permite vender con ella",
    "hunyuan-3d": "su licencia restringe países y no permite vender con ella",
}

#: Los modelos que el taller sí usa: licencia y para qué. Las llaves son el
#: nombre con el que se muestran; para buscarlos se usa `licencia_de_modelo`,
#: que no distingue mayúsculas.
MODELOS_DEL_TALLER: Final = {
    "TRELLIS.2": ("MIT", "foto recortada → malla GLB con materiales PBR"),
    "UniRig": ("MIT", "malla → esqueleto y pesos de piel"),
}


def licencia_de_modelo(nombre: str, *, defecto: str = "MIT") -> str:
    """La licencia de un modelo del taller, sin distinguir mayúsculas.

    Si el nombre no está en la lista se devuelve `defecto`: quien llama ya validó
    que el modelo no sea uno de los prohibidos, y un modelo permitido pero nuevo
    no debería dejar el archivo sin licencia.
    """
    buscado = nombre.strip().lower()
    for conocido, (licencia, _) in MODELOS_DEL_TALLER.items():
        if conocido.lower() == buscado:
            return licencia
    return defecto


def papel_de_modelo(nombre: str) -> str:
    """Para qué sirve un modelo del taller, para el manifiesto y el README."""
    buscado = nombre.strip().lower()
    for conocido, (_, papel) in MODELOS_DEL_TALLER.items():
        if conocido.lower() == buscado:
            return papel
    return ""


def es_licencia_permitida(licencia: str) -> bool:
    """Dice si una licencia declarada sirve, aceptando variantes de escritura."""
    compacta = _normalizar(licencia)
    if any(marca in compacta for marca, _ in _PROHIBIDAS):
        return False
    return bool(_PATRON_PERMITIDA.match(compacta))


def exigir_licencia_permitida(licencia: str, *, de_que: str) -> str:
    """Devuelve la licencia si sirve; si no, rompe diciendo el motivo."""
    if es_licencia_permitida(licencia):
        return licencia
    compacta = _normalizar(licencia)
    motivo = next(
        (explicacion for marca, explicacion in _PROHIBIDAS if marca in compacta),
        None,
    )
    permitidas = ", ".join(LICENCIAS_PERMITIDAS)
    detalle = f" ({motivo})" if motivo is not None else ""
    raise LicenciaNoPermitida(
        f"La licencia «{licencia}» de {de_que} no se puede usar{detalle}. Permitidas: {permitidas}."
    )


def exigir_modelo_permitido(nombre: str, *, de_que: str = "el taller") -> str:
    """Rechaza un modelo que ADR-023 prohíbe, aunque su licencia declarada sirva.

    Se revisa por nombre porque se puede escribir «MIT» junto a SMAL sin saber
    que los pesos no son MIT; el nombre es lo único que no se disfraza por error.
    """
    compacta = nombre.strip().lower()
    permitidos = ", ".join(
        f"{modelo} ({licencia})" for modelo, (licencia, _) in MODELOS_DEL_TALLER.items()
    )
    for prohibido, motivo in MODELOS_PROHIBIDOS.items():
        if prohibido in compacta:
            raise ModeloProhibido(
                f"{de_que} no puede usar «{nombre}»: {motivo} (ADR-023). Permitidos: {permitidos}."
            )
    return nombre


def _normalizar(licencia: str) -> str:
    return re.sub(r"[\s_]+", "-", licencia.strip().upper())
