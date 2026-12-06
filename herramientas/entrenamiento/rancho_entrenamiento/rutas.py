"""Dónde vive cada cosa en Google Drive.

Un cuaderno de Colab se corta sin avisar, así que nada de lo que vale la pena
conservar puede vivir en `/content`: datos, checkpoints, registros, resultados
y el modelo final van a Drive (INC-017, ADR-025).

La disposición es una sola para todas las tandas:

```
<raíz de Drive>/RANCHO/entrenamiento/
  datos/<conjunto>/              lo que R-87 exportó, subido desde la laptop
  validacion-real/<nombre>/      fotos reales de David, opcional, nunca en git
  tandas/<tanda>/checkpoints/    el último estado bueno de cada época
  tandas/<tanda>/registros/      una línea JSON por evento, para saber qué pasó
  tandas/<tanda>/resultados/     métricas y resumen de la tanda
  modelos/<id>-<versión>/        el modelo final, listo para RANCHO_RECURSOS
```

`RANCHO_RECURSOS` no se usa del lado de Colab: el modelo se publica en Drive y
David lo copia a `D:\\Downloads\\rancho\\modelos\\`. Ver el README.
"""

from __future__ import annotations

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from .errores import NombreInvalido

#: Dónde monta Colab la unidad de Google del usuario.
DIRECTORIO_DRIVE_POR_OMISION = "/content/drive/MyDrive"

#: Carpeta de RANCHO dentro de la unidad de Drive.
CARPETA_RAIZ_EN_DRIVE = "RANCHO"

#: Subcarpeta de todo lo de entrenamiento.
CARPETA_ENTRENAMIENTO = "entrenamiento"

#: Variable de entorno para probar sin Drive (las pruebas y el modo local).
VARIABLE_RAIZ = "RANCHO_DRIVE"

_PATRON_NOMBRE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


def nombre_valido(nombre: str, *, campo: str = "nombre") -> str:
    """Devuelve el nombre si sirve como carpeta; si no, dice por qué no."""
    if not isinstance(nombre, str) or nombre.strip() == "":
        raise NombreInvalido(f"El {campo} no puede estar vacío.")
    if nombre != nombre.strip():
        raise NombreInvalido(f"El {campo} «{nombre}» empieza o termina con espacios; quítalos.")
    if nombre in {".", ".."} or ".." in nombre:
        raise NombreInvalido(f"El {campo} «{nombre}» no puede llevar «..»: se usa como carpeta.")
    if not _PATRON_NOMBRE.match(nombre):
        raise NombreInvalido(
            f"El {campo} «{nombre}» no sirve como carpeta. Usa letras, números, "
            "punto, guion o guion bajo; por ejemplo «lector-aretes» o «0.1.0»."
        )
    return nombre


def raiz_de_drive(
    raiz_drive: str | Path | None = None,
    entorno: Mapping[str, str] | None = None,
) -> Path:
    """Carpeta de entrenamiento dentro de Drive, sin crearla todavía.

    El orden es: `RANCHO_DRIVE` (pruebas y modo local), la ruta que se pase y,
    si no, la de Colab. Un `RANCHO_DRIVE` vacío se ignora, igual que en
    `apps/simulador/src/recursos/rutas.ts`.
    """
    variables = os.environ if entorno is None else entorno
    declarada = (variables.get(VARIABLE_RAIZ) or "").strip()
    base = declarada or (str(raiz_drive) if raiz_drive is not None else "")
    unidad = Path(base) if base != "" else Path(DIRECTORIO_DRIVE_POR_OMISION)
    return unidad / CARPETA_RAIZ_EN_DRIVE / CARPETA_ENTRENAMIENTO


@dataclass(frozen=True)
class Disposicion:
    """Las carpetas de una sesión de entrenamiento, colgadas de una raíz."""

    raiz: Path

    def __post_init__(self) -> None:
        object.__setattr__(self, "raiz", Path(self.raiz))

    # -- datos ---------------------------------------------------------

    @property
    def datos(self) -> Path:
        return self.raiz / "datos"

    def conjunto(self, nombre: str) -> Path:
        return self.datos / nombre_valido(nombre, campo="nombre del conjunto")

    @property
    def validacion_real(self) -> Path:
        return self.raiz / "validacion-real"

    def conjunto_real(self, nombre: str = "real") -> Path:
        return self.validacion_real / nombre_valido(nombre, campo="nombre del conjunto real")

    # -- tandas --------------------------------------------------------

    def tanda(self, nombre: str) -> Path:
        return self.raiz / "tandas" / nombre_valido(nombre, campo="nombre de la tanda")

    def checkpoints(self, nombre: str) -> Path:
        return self.tanda(nombre) / "checkpoints"

    def registros(self, nombre: str) -> Path:
        return self.tanda(nombre) / "registros"

    def resultados(self, nombre: str) -> Path:
        return self.tanda(nombre) / "resultados"

    # -- modelos -------------------------------------------------------

    @property
    def modelos(self) -> Path:
        return self.raiz / "modelos"

    def modelo(self, modelo_id: str, version: str) -> Path:
        identificador = nombre_valido(modelo_id, campo="id del modelo")
        etiqueta = nombre_valido(version, campo="versión del modelo")
        return self.modelos / f"{identificador}-{etiqueta}"
