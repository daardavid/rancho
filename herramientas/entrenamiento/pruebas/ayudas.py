"""Utilidades para las pruebas sin GPU: conjuntos y modelos de mentira.

Todo lo que se escribe aquí es sintético. Ningún nombre, arete ni foto real del
rancho entra a estas pruebas (AGENTS.md, «Datos»).
"""

from __future__ import annotations

import json
import struct
import zlib
from pathlib import Path
from typing import Any


def escribir_json(ruta: Path, datos: Any) -> Path:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return ruta


def png_diminuto(ruta: Path) -> Path:
    """Un PNG de 1×1, para que un cuadro tenga un archivo real en disco."""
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


def coco(
    *,
    imagen_ids: tuple[int, ...] = (1, 2),
    prefijo: str = "cuadros",
    categorias: tuple[int, ...] = (1,),
    anotaciones_por_imagen: int = 1,
) -> dict[str, Any]:
    """Un COCO mínimo pero con la forma real que exporta R-87."""
    imagenes = [
        {
            "id": imagen_id,
            "file_name": f"{prefijo}/{imagen_id:06d}.png",
            "width": 640,
            "height": 480,
        }
        for imagen_id in imagen_ids
    ]
    anotaciones: list[dict[str, Any]] = []
    siguiente = 1
    for imagen_id in imagen_ids:
        for indice in range(anotaciones_por_imagen):
            anotaciones.append(
                {
                    "id": siguiente,
                    "image_id": imagen_id,
                    "category_id": categorias[indice % len(categorias)],
                    "bbox": [10.0, 20.0, 30.0, 40.0],
                    "area": 1200.0,
                    "iscrowd": 0,
                }
            )
            siguiente += 1
    return {
        "images": imagenes,
        "annotations": anotaciones,
        "categories": [
            {"id": categoria, "name": f"categoria-{categoria}"} for categoria in categorias
        ],
    }


def escribir_conjunto(
    ruta: Path,
    *,
    nombre: str = "sintetico-1",
    con_validacion: bool = True,
    con_prueba: bool = True,
    imagenes_por_lado: int = 2,
    escribir_pixeles: bool = True,
    manifiesto: bool = True,
) -> Path:
    """Arma un conjunto con la forma del export de R-87, con PNG de verdad."""
    ruta.mkdir(parents=True, exist_ok=True)
    lados = ["train"]
    if con_validacion:
        lados.append("val")
    if con_prueba:
        lados.append("test")

    for carpeta in lados:
        ids = tuple(range(1, imagenes_por_lado + 1))
        datos = coco(imagen_ids=ids, prefijo=f"{carpeta}/cuadros")
        escribir_json(ruta / carpeta / "instancias.json", datos)
        if escribir_pixeles:
            for imagen in datos["images"]:
                png_diminuto(ruta / imagen["file_name"])

    if manifiesto:
        escribir_json(
            ruta / "manifiesto.json",
            {
                "version": 1,
                "conjunto": nombre,
                "semilla": 7,
                "cuadros": imagenes_por_lado * len(lados),
                "formato": "coco",
            },
        )
    return ruta


def escribir_modelo_diminuto(origen: Path) -> Path:
    """Un «modelo» que no es ONNX: para probar la publicación sin GPU."""
    origen.mkdir(parents=True, exist_ok=True)
    (origen / "detector.onnx").write_bytes(b"\x00modelo de mentira\x00")
    (origen / "etiquetas.json").write_text('{"1": "arete"}\n', encoding="utf-8")
    (origen / "notas.md").write_text("esto no es parte del modelo\n", encoding="utf-8")
    return origen
