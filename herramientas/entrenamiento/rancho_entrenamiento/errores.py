"""Errores de la base de entrenamiento.

Todos heredan de `ErrorDeEntrenamiento` para que un cuaderno pueda atrapar uno
solo y mostrar el mensaje tal cual, sin adivinar qué falló. Un mensaje debe
decir qué pasó y qué hacer; las pruebas sin GPU dependen de eso.
"""

from __future__ import annotations


class ErrorDeEntrenamiento(Exception):
    """Falla esperada de la base de entrenamiento."""


class NombreInvalido(ErrorDeEntrenamiento):
    """Un nombre de tanda, conjunto o modelo que no sirve como carpeta."""


class DriveNoMontado(ErrorDeEntrenamiento):
    """No se pudo montar Google Drive, o no está la carpeta de RANCHO."""


class GpuNoApta(ErrorDeEntrenamiento):
    """La GPU que tocó no es la que el cuaderno pidió (L4 por omisión)."""


class TarifaDesconocida(ErrorDeEntrenamiento):
    """No se conoce la tarifa de unidades de esa GPU; no se puede estimar."""


class CheckpointInvalido(ErrorDeEntrenamiento):
    """El checkpoint no existe, no se puede leer o está a medias."""


class CheckpointIncompatible(ErrorDeEntrenamiento):
    """El checkpoint es de otro conjunto o de otra semilla."""


class RegistroIlegible(ErrorDeEntrenamiento):
    """Una línea del registro de la tanda no es JSON válido."""


class ConjuntoIncompleto(ErrorDeEntrenamiento):
    """El conjunto exportado por R-87 no tiene lo mínimo para entrenar."""


class ConjuntoRealIncompleto(ErrorDeEntrenamiento):
    """La carpeta de validación con fotos reales existe pero está mal armada."""


class CarpetaNoEsUnConjunto(ErrorDeEntrenamiento):
    """Se pidió subir una carpeta que no parece un conjunto exportado."""


class LicenciaNoPermitida(ErrorDeEntrenamiento):
    """Una licencia que no permite vender el producto (ADR-020, ADR-025)."""


class ModeloYaExiste(ErrorDeEntrenamiento):
    """Ya hay un modelo publicado con esa versión y distinto contenido."""


class PublicacionIncompleta(ErrorDeEntrenamiento):
    """No se pudo dejar el modelo listo para `RANCHO_RECURSOS`."""
