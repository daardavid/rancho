"""Errores del taller de vacas.

Todos heredan de `ErrorDelTaller` para que el cuaderno atrape uno solo y muestre
el mensaje tal cual. Un mensaje dice qué pasó y qué hacer; las pruebas sin GPU
dependen de eso: el taller nunca falla en silencio ni gasta unidades de cómputo
para después no decir por qué.
"""

from __future__ import annotations


class ErrorDelTaller(Exception):
    """Falla esperada del taller."""


class ConfiguracionInvalida(ErrorDelTaller):
    """`configuracion.json` no tiene la forma esperada o trae un dato que no sirve."""


class LicenciaNoPermitida(ErrorDelTaller):
    """Una licencia que no permite vender el producto (ADR-020, ADR-023)."""


class ModeloProhibido(ErrorDelTaller):
    """Un modelo que ADR-023 prohíbe usar en el taller."""


class FotoFaltante(ErrorDelTaller):
    """La foto de una raza no está declarada o no está en la carpeta de fotos."""


class MapeoIncompleto(ErrorDelTaller):
    """El esqueleto que devolvió UniRig no alcanza para el esqueleto base."""


class GlbIlegible(ErrorDelTaller):
    """El archivo no es un GLB válido o no tiene lo que el taller necesita."""


class GpuNoApta(ErrorDelTaller):
    """La GPU que tocó no alcanza para el taller (una T4 de 16 GB, por ejemplo)."""


class PasoFallido(ErrorDelTaller):
    """Un paso del taller no produjo lo que tenía que producir."""


class PublicacionIncompleta(ErrorDelTaller):
    """No se pudo dejar el lote listo en `RANCHO_RECURSOS`."""
