"""Reanudar una tanda donde se quedó.

Colab no corre en segundo plano en el plan Pro: la sesión se corta y lo que no
está en Drive se pierde. `ManejadorDeTanda` guarda un checkpoint después de
cada época, escribe una línea de registro por evento y, al volver a arrancar,
encuentra el último checkpoint bueno y sigue desde ahí.

Un checkpoint guarda:
- la época que terminó,
- con qué conjunto y semilla se entrenó,
- lo que el modelo que se está entrenando necesite (`estado`).

Se escribe en un archivo temporal y se renombra al final. Si la sesión se corta
a media escritura, el checkpoint anterior sigue entero y el temporal se ignora.
Un checkpoint de otro conjunto o de otra semilla no se reanuda en silencio:
se dice y se empieza de cero, porque mezclar dos entrenamientos corrompe el
modelo y la conclusión del árbitro.

Nada de esto entrena nada. Es la plomería que todos los cuadernos comparten, y
se prueba sin GPU con un modelo de mentira.
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final

from .errores import CheckpointInvalido, RegistroIlegible

#: Nombre del archivo donde se guarda el último estado bueno.
NOMBRE_CHECKPOINT: Final = "ultimo.json"

#: Nombre del registro de la tanda (una línea JSON por evento).
NOMBRE_REGISTRO: Final = "registro.jsonl"

#: Versión del formato. Si cambia, un checkpoint viejo no se reanuda.
VERSION_CHECKPOINT: Final = 1


def _ahora() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat()


@dataclass(frozen=True)
class EstadoDeReanudacion:
    """Lo que un cuaderno necesita para seguir donde se quedó."""

    #: `True` si se encontró un checkpoint bueno y compatible.
    reanudando: bool
    #: Época que terminó; se arranca en `epoca + 1`.
    epoca: int = 0
    #: Lo que el cuaderno guardó (`{"optimizador": ..., "mejor": ...}`).
    estado: Mapping[str, Any] = field(default_factory=dict)
    #: Por qué se empezó de cero, cuando había algo que no sirvió.
    motivo: str | None = None

    @property
    def siguiente_epoca(self) -> int:
        return self.epoca + 1


class ManejadorDeTanda:
    """Los checkpoints, el registro y los resultados de una tanda.

    Se construye con la carpeta de la tanda (la de `Disposicion.tanda`), el
    conjunto y la semilla. `guardar` y `leer` son las dos únicas operaciones
    que tocan disco.
    """

    def __init__(
        self,
        carpeta: str | Path,
        *,
        conjunto: str,
        semilla: int,
        ahora: Any = _ahora,
    ) -> None:
        self.carpeta = Path(carpeta)
        self.checkpoints = self.carpeta / "checkpoints"
        self.registros = self.carpeta / "registros"
        self.resultados = self.carpeta / "resultados"
        self.conjunto = conjunto
        self.semilla = semilla
        self._ahora = ahora
        self._archivo_checkpoint = self.checkpoints / NOMBRE_CHECKPOINT
        self._archivo_registro = self.registros / NOMBRE_REGISTRO

    # -- preparación ---------------------------------------------------

    def preparar(self) -> None:
        """Crea las carpetas de la tanda. Es seguro llamarlo varias veces."""
        for carpeta in (self.checkpoints, self.registros, self.resultados):
            carpeta.mkdir(parents=True, exist_ok=True)

    # -- reanudar ------------------------------------------------------

    def leer(self) -> EstadoDeReanudacion:
        """Busca el último checkpoint bueno y dice si se puede reanudar.

        No falla cuando no hay checkpoint: es el caso normal de la primera
        tanda. Falla solo si hay un checkpoint ilegible y no se puede decidir,
        porque entonces seguir adelante sería adivinar.
        """
        if not self._archivo_checkpoint.is_file():
            return self._descartar_temporal(EstadoDeReanudacion(reanudando=False))

        try:
            datos = json.loads(self._archivo_checkpoint.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise CheckpointInvalido(
                f"El checkpoint «{self._archivo_checkpoint}» no se puede leer: {error}. "
                "Bórralo si sabes que la tanda quedó a medias y vuelve a empezar."
            ) from error

        if not isinstance(datos, dict) or datos.get("version") != VERSION_CHECKPOINT:
            raise CheckpointInvalido(
                f"El checkpoint «{self._archivo_checkpoint}» es de otra versión de "
                "esta base. Bórralo para empezar una tanda nueva."
            )

        problemas = self._incompatibilidades(datos)
        if problemas:
            return self._descartar_temporal(
                EstadoDeReanudacion(
                    reanudando=False,
                    motivo=(
                        "Había un checkpoint pero no se reanuda: "
                        + "; ".join(problemas)
                        + ". Se empieza de cero sin tocar el archivo viejo."
                    ),
                )
            )

        epoca = datos.get("epoca")
        if not isinstance(epoca, int) or epoca < 0:
            raise CheckpointInvalido(
                f"El checkpoint «{self._archivo_checkpoint}» no dice en qué época quedó."
            )
        estado = datos.get("estado")
        return self._descartar_temporal(
            EstadoDeReanudacion(
                reanudando=True,
                epoca=epoca,
                estado=estado if isinstance(estado, dict) else {},
            )
        )

    def _incompatibilidades(self, datos: Mapping[str, Any]) -> list[str]:
        problemas: list[str] = []
        if datos.get("conjunto") != self.conjunto:
            problemas.append(
                f"era de «{datos.get('conjunto')}» y esta tanda es de «{self.conjunto}»"
            )
        if datos.get("semilla") != self.semilla:
            problemas.append(
                f"tenía semilla {datos.get('semilla')} y esta tanda usa {self.semilla}"
            )
        return problemas

    def _descartar_temporal(self, estado: EstadoDeReanudacion) -> EstadoDeReanudacion:
        """Un `.parte` que quedó de un corte no es un checkpoint; se ignora."""
        temporal = _temporal_de(self._archivo_checkpoint)
        if temporal.exists():
            try:
                temporal.unlink()
            except OSError:
                pass
        return estado

    # -- guardar -------------------------------------------------------

    def guardar(self, epoca: int, estado: Mapping[str, Any] | None = None) -> Path:
        """Escribe el checkpoint de la época que acaba de terminar.

        Se escribe aparte y se renombra: si el corte llega a media escritura,
        el checkpoint anterior queda entero.
        """
        if epoca < 1:
            raise ValueError("La época que se guarda empieza en 1.")
        self.preparar()
        contenido = {
            "version": VERSION_CHECKPOINT,
            "conjunto": self.conjunto,
            "semilla": self.semilla,
            "epoca": epoca,
            "guardadoEn": self._ahora(),
            "estado": dict(estado or {}),
        }
        temporal = _temporal_de(self._archivo_checkpoint)
        temporal.write_text(
            json.dumps(contenido, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        os.replace(temporal, self._archivo_checkpoint)
        return self._archivo_checkpoint

    # -- registro ------------------------------------------------------

    def registrar(self, evento: str, **datos: Any) -> None:
        """Agrega una línea al registro de la tanda.

        Se abre y se cierra en cada línea para que un corte no deje el archivo
        trabado y lo escrito siga en Drive.
        """
        self.preparar()
        linea = {"instante": self._ahora(), "evento": evento, **datos}
        with self._archivo_registro.open("a", encoding="utf-8") as archivo:
            archivo.write(json.dumps(linea, ensure_ascii=False) + "\n")
            archivo.flush()
            os.fsync(archivo.fileno())

    def leer_registro(self) -> list[dict[str, Any]]:
        """Lee el registro para resumir la tanda. Una línea rota es un error."""
        if not self._archivo_registro.is_file():
            return []
        eventos: list[dict[str, Any]] = []
        for numero, linea in enumerate(
            self._archivo_registro.read_text(encoding="utf-8").splitlines(), start=1
        ):
            if linea.strip() == "":
                continue
            try:
                datos = json.loads(linea)
            except json.JSONDecodeError as error:
                raise RegistroIlegible(
                    f"La línea {numero} del registro «{self._archivo_registro}» "
                    f"no es JSON válido: {error}"
                ) from error
            if not isinstance(datos, dict):
                raise RegistroIlegible(
                    f"La línea {numero} del registro «{self._archivo_registro}» no es un objeto."
                )
            eventos.append(datos)
        return eventos

    # -- resultados ----------------------------------------------------

    def guardar_resultado(self, nombre: str, datos: Mapping[str, Any]) -> Path:
        """Escribe un resultado de la tanda (métricas, resumen) en JSON."""
        self.preparar()
        destino = self.resultados / f"{nombre}.json"
        temporal = _temporal_de(destino)
        temporal.write_text(
            json.dumps(dict(datos), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        os.replace(temporal, destino)
        return destino


def _temporal_de(archivo: Path) -> Path:
    return archivo.with_suffix(archivo.suffix + ".parte")
