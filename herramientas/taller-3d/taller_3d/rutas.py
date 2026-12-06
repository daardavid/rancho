"""Dónde vive cada cosa, en Colab y en la laptop.

Un cuaderno de Colab se corta sin avisar. Nada de lo que vale la pena conservar
puede vivir solo en `/content`: las fotos, las salidas y la instalación
cacheada van a Drive, para no volver a subir 8 GB de modelos en cada sesión.

La disposición, colgada de la raíz de Drive:

```
<raíz de Drive>/RANCHO/taller-3d/
  fotos/                  las fotos recortadas, una por raza; nunca en git
  cache/                  la instalación de TRELLIS.2 y UniRig, para no repetirla
  salidas/<versión>/      lo que produce el taller, raza por raza
  registros/              una línea JSON por evento, para saber qué pasó
```

Y en la laptop, `RANCHO_RECURSOS` (ADR-020). En la de David,
`D:\\Downloads\\rancho`:

```
<raíz de recursos>/
  3d/vacas-<versión>/<raza>/   los GLB finales
  fotos/                       de donde salieron
  manifiesto.json              lo que hay, con licencia y huella
```

`RANCHO_RECURSOS` no se usa del lado de Colab: el taller publica en Drive y
David copia la carpeta a su laptop. Es el mismo camino que ya usan los cuadernos
de entrenamiento de INC-017.
"""

from __future__ import annotations

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from .errores import ConfiguracionInvalida

#: Dónde monta Colab la unidad de Google del usuario.
DIRECTORIO_DRIVE_POR_OMISION: Final = "/content/drive/MyDrive"

#: Carpeta de RANCHO dentro de la unidad de Drive.
CARPETA_RAIZ_EN_DRIVE: Final = "RANCHO"

#: Subcarpeta del taller dentro de RANCHO.
CARPETA_DEL_TALLER: Final = "taller-3d"

#: Variable de entorno para probar sin Drive (las pruebas y el modo local).
VARIABLE_RAIZ_DRIVE: Final = "RANCHO_DRIVE"

#: Variable de ADR-020 con la carpeta de recursos de la laptop.
VARIABLE_RECURSOS: Final = "RANCHO_RECURSOS"

#: Sin la variable de recursos, aquí. git ya ignora `.datos/`.
CARPETA_RECURSOS_POR_OMISION: Final = ".datos/recursos"

_PATRON_NOMBRE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


def nombre_valido(nombre: str, *, campo: str = "nombre") -> str:
    """Devuelve el nombre si sirve como carpeta; si no, dice por qué no."""
    if not isinstance(nombre, str) or nombre.strip() == "":
        raise ConfiguracionInvalida(f"El {campo} no puede estar vacío.")
    if nombre != nombre.strip():
        raise ConfiguracionInvalida(
            f"El {campo} «{nombre}» empieza o termina con espacios; quítalos."
        )
    if nombre in {".", ".."} or ".." in nombre:
        raise ConfiguracionInvalida(
            f"El {campo} «{nombre}» no puede llevar «..»: se usa como carpeta."
        )
    if not _PATRON_NOMBRE.match(nombre):
        raise ConfiguracionInvalida(
            f"El {campo} «{nombre}» no sirve como carpeta. Usa letras, números, "
            "punto, guion o guion bajo; por ejemplo «brahman» o «0.1.0»."
        )
    return nombre


def raiz_de_drive(
    raiz_drive: str | Path | None = None,
    entorno: Mapping[str, str] | None = None,
) -> Path:
    """Carpeta del taller dentro de Drive, sin crearla todavía.

    El orden es: la ruta que se pase (el `--drive` de la línea de comandos),
    `RANCHO_DRIVE` (modo local y pruebas) y, si no, la de Colab. La ruta
    explícita gana: si alguien escribe `--drive /mnt/x`, un `RANCHO_DRIVE` que
    quedó de otra sesión no debe mandar sobre lo que pidió. Un `RANCHO_DRIVE`
    vacío se ignora.
    """
    variables = os.environ if entorno is None else entorno
    declarada = (variables.get(VARIABLE_RAIZ_DRIVE) or "").strip()
    base = str(raiz_drive) if raiz_drive is not None else declarada
    unidad = Path(base) if base != "" else Path(DIRECTORIO_DRIVE_POR_OMISION)
    return unidad / CARPETA_RAIZ_EN_DRIVE / CARPETA_DEL_TALLER


def raiz_de_recursos(
    raiz: str | Path | None = None,
    entorno: Mapping[str, str] | None = None,
) -> Path:
    """Carpeta de recursos de la laptop, sin crearla.

    Usa `RANCHO_RECURSOS` si está, luego la ruta que se pase y, si no,
    `.datos/recursos/` (ADR-020).
    """
    variables = os.environ if entorno is None else entorno
    declarada = (variables.get(VARIABLE_RECURSOS) or "").strip()
    if declarada != "":
        return Path(declarada)
    if raiz is not None:
        return Path(raiz)
    return Path(CARPETA_RECURSOS_POR_OMISION)


@dataclass(frozen=True)
class Disposicion:
    """Las carpetas de una sesión del taller, colgadas de una raíz de Drive."""

    raiz: Path

    def __post_init__(self) -> None:
        object.__setattr__(self, "raiz", Path(self.raiz))

    @property
    def fotos(self) -> Path:
        """Las fotos recortadas, una por raza."""
        return self.raiz / "fotos"

    @property
    def cache(self) -> Path:
        """La instalación cacheada de TRELLIS.2 y UniRig."""
        return self.raiz / "cache"

    @property
    def salidas(self) -> Path:
        return self.raiz / "salidas"

    def salida(self, version: str) -> Path:
        return self.salidas / nombre_valido(version, campo="versión de las vacas")

    @property
    def registros(self) -> Path:
        return self.raiz / "registros"

    def crear(self) -> Disposicion:
        """Crea las carpetas que el taller necesita antes de trabajar."""
        for carpeta in (self.fotos, self.cache, self.salidas, self.registros):
            carpeta.mkdir(parents=True, exist_ok=True)
        return self

    def describir(self) -> str:
        return "\n".join(
            [
                f"Fotos: {self.fotos}",
                f"Instalación cacheada: {self.cache}",
                f"Salidas: {self.salidas}",
                f"Registros: {self.registros}",
            ]
        )
