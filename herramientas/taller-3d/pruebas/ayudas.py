"""Datos de mentira para las pruebas sin GPU.

Ninguna foto, raza ni nombre real del rancho entra aquí: todo es sintético
(AGENTS.md, «Datos»). El PNG es de un pixel y el GLB es mínimo pero válido, así
las pruebas corren en segundos y sin modelos.
"""

from __future__ import annotations

import json
import struct
import zlib
from pathlib import Path
from typing import Any

from taller_3d.configuracion import Configuracion, Foto, ParametrosDelTaller, RazaDelTaller
from taller_3d.esqueleto import EsqueletoBase, leer_esqueleto_base


def escribir_json(ruta: Path, datos: Any) -> Path:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return ruta


def png_diminuto(ruta: Path) -> Path:
    """Un PNG de 1×1, para que una foto exista de verdad en disco."""
    ruta.parent.mkdir(parents=True, exist_ok=True)

    def bloque(tipo: bytes, datos: bytes) -> bytes:
        contenido = tipo + datos
        return (
            struct.pack(">I", len(datos))
            + contenido
            + struct.pack(">I", zlib.crc32(contenido) & 0xFFFFFFFF)
        )

    cabecera = b"\x89PNG\r\n\x1a\n"
    ihdr = bloque(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    idat = bloque(b"IDAT", zlib.compress(b"\x00\x00\x00\x00"))
    fin = bloque(b"IEND", b"")
    ruta.write_bytes(cabecera + ihdr + idat + fin)
    return ruta


def foto_de_mentira(
    *,
    ruta: str = "brahman.png",
    licencia: str = "CC0-1.0",
    autor: str = "Banco sintético",
    pagina: str = "https://example.org/fotos/brahman",
) -> Foto:
    return Foto(ruta=ruta, licencia=licencia, autor=autor, pagina=pagina)


def configuracion_de_mentira(
    *,
    razas: tuple[RazaDelTaller, ...] | None = None,
    version: str = "0.1.0",
) -> Configuracion:
    return Configuracion(
        razas=razas or (RazaDelTaller(raza="brahman", foto=foto_de_mentira()),),
        parametros=ParametrosDelTaller(),
        mapeo_huesos={},
        version=version,
    )


def esqueleto_real() -> EsqueletoBase:
    """El esqueleto base de verdad, leído de R-74 desde el repo."""
    return leer_esqueleto_base()


def escribir_fotos(raiz: Path, nombres: tuple[str, ...] = ("brahman.png",)) -> Path:
    carpeta = raiz / "fotos"
    for nombre in nombres:
        png_diminuto(carpeta / nombre)
    return carpeta
