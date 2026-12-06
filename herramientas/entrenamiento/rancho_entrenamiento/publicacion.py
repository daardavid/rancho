"""Dejar el modelo final listo para `RANCHO_RECURSOS`.

Al terminar una tanda, el cuaderno copia el modelo a
`<raíz>/modelos/<id>-<versión>/` con un `manifiesto.json` que dice todo lo que
hace falta para que ese archivo signifique algo dentro de seis meses: qué
modelo base y con qué licencia, qué datos y de qué semilla, cómo le fue, y la
huella SHA-256 de cada archivo.

El manifiesto tiene la misma forma que el de `RANCHO_RECURSOS`
(`apps/simulador/src/recursos/manifiesto.ts`): `{"version": 1, "recursos": [...]}`.
Así David copia la carpeta a `D:\\Downloads\\rancho\\modelos\\` y el modelo entra
en el mismo inventario que los demás recursos, sin inventar un formato nuevo.

Nada de pesos ni de datos entra a git (INC-017, ADR-025).
"""

from __future__ import annotations

import hashlib
import json
import shutil
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final

from .errores import ModeloYaExiste, PublicacionIncompleta
from .licencias import exigir_licencia_permitida

#: Nombre del manifiesto dentro de la carpeta del modelo.
NOMBRE_MANIFIESTO: Final = "manifiesto.json"

#: Nombre del texto de licencias que se deja junto al modelo.
NOMBRE_LICENCIAS: Final = "LICENCIAS.txt"

#: Versión del formato del manifiesto, igual que el de `RANCHO_RECURSOS`.
VERSION_MANIFIESTO: Final = 1

#: Extensiones que se copian como parte del modelo.
_EXTENSIONES_MODELO: Final = (
    ".onnx",
    ".json",
    ".txt",
    ".yaml",
    ".yml",
    ".tok",
    ".model",
    ".vocab",
    ".bin",
    ".safetensors",
)


def huella_sha256(archivo: str | Path) -> str:
    """SHA-256 del archivo, en hexadecimal y en minúsculas."""
    digest = hashlib.sha256()
    with Path(archivo).open("rb") as abierto:
        for trozo in iter(lambda: abierto.read(1024 * 1024), b""):
            digest.update(trozo)
    return digest.hexdigest()


@dataclass(frozen=True)
class ModeloBase:
    """De dónde sale el modelo que se entrenó.

    La licencia es obligatoria y se valida: es el único lugar donde se puede
    colar un peso AGPL o «no comercial» sin que nadie lo note.
    """

    nombre: str
    licencia: str
    pagina: str | None = None

    def __post_init__(self) -> None:
        exigir_licencia_permitida(self.licencia, de_que=f"el modelo base «{self.nombre}»")

    def como_json(self) -> dict[str, Any]:
        datos: dict[str, Any] = {"nombre": self.nombre, "licencia": self.licencia}
        if self.pagina is not None:
            datos["pagina"] = self.pagina
        return datos


@dataclass(frozen=True)
class DatosUsados:
    """Qué datos entrenaron el modelo.

    `semilla` y `conjunto` van juntos a propósito: sin semilla el conjunto no
    se reproduce y el resultado no se puede volver a mirar.
    """

    conjunto: str
    semilla: int
    lados: Mapping[str, int] = field(default_factory=dict)
    huella: Mapping[str, Any] | None = None

    def como_json(self) -> dict[str, Any]:
        datos: dict[str, Any] = {
            "conjunto": self.conjunto,
            "semilla": self.semilla,
            "lados": dict(self.lados),
        }
        if self.huella is not None:
            datos["huella"] = dict(self.huella)
        return datos


@dataclass(frozen=True)
class Metricas:
    """Cómo le fue al modelo, contra qué conjunto y con qué supuestos.

    `conjunto` dice si se midió contra el sintético apartado o contra fotos
    reales. ADR-025 pide que los dos se reporten por separado y que una métrica
    sin fuente se marque como supuesto; por eso `supuestos` es una lista y no
    un campo opcional que se pueda perder.
    """

    conjunto: str
    valores: Mapping[str, Any]
    supuestos: tuple[str, ...] = ()

    def como_json(self) -> dict[str, Any]:
        return {
            "conjunto": self.conjunto,
            "valores": dict(self.valores),
            "supuestos": list(self.supuestos),
        }


@dataclass(frozen=True)
class Publicacion:
    """Lo que quedó escrito en Drive al publicar el modelo."""

    carpeta: Path
    manifiesto: Path
    archivos: tuple[str, ...]
    huellas: Mapping[str, str]


def _archivos_de_modelo(origen: Path) -> list[Path]:
    if origen.is_file():
        return [origen]
    if not origen.is_dir():
        raise PublicacionIncompleta(
            f"No existe «{origen}». El modelo no se guardó donde el cuaderno lo esperaba."
        )
    encontrados = [
        archivo
        for archivo in sorted(origen.rglob("*"))
        if archivo.is_file() and archivo.suffix.lower() in _EXTENSIONES_MODELO
    ]
    if not encontrados:
        extensiones = ", ".join(_EXTENSIONES_MODELO)
        raise PublicacionIncompleta(
            f"En «{origen}» no hay archivos de modelo ({extensiones}). "
            "Revisa que el cuaderno haya exportado a ONNX antes de publicar."
        )
    return encontrados


def publicar_modelo(
    *,
    origen: str | Path,
    destino: str | Path,
    modelo_id: str,
    version: str,
    modelo_base: ModeloBase,
    datos: DatosUsados,
    metricas: Iterable[Metricas] = (),
    gpu: str | None = None,
    unidades_gastadas: float | None = None,
    notas: Iterable[str] = (),
    sobrescribir: bool = False,
    ahora: Any = None,
) -> Publicacion:
    """Copia el modelo a su carpeta final y escribe el manifiesto.

    Si la carpeta ya existe con otro contenido, se niega salvo que se pida
    sobrescribir: dos modelos distintos con la misma versión no se pueden
    distinguir después, y el reporte del árbitro ya no diría a qué pesos se
    refiere.
    """
    fuente = Path(origen)
    caja = Path(destino)
    archivos = _archivos_de_modelo(fuente)
    instante = (ahora or _ahora_utc)()
    metricas_lista = list(metricas)
    for metrica in metricas_lista:
        if metrica.conjunto.strip() == "":
            raise PublicacionIncompleta(
                "Cada bloque de métricas tiene que decir contra qué conjunto se midió."
            )

    if caja.exists() and any(caja.iterdir()):
        if not sobrescribir:
            raise ModeloYaExiste(
                f"Ya hay un modelo en «{caja}». Si de verdad quieres reemplazarlo, "
                "publica con otra versión o pide sobrescribir a propósito."
            )
        shutil.rmtree(caja)
    caja.mkdir(parents=True, exist_ok=True)

    huellas: dict[str, str] = {}
    recursos: list[dict[str, Any]] = []
    for archivo in archivos:
        relativo = archivo.name if fuente.is_file() else archivo.relative_to(fuente).as_posix()
        destino_archivo = caja / relativo
        destino_archivo.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(archivo, destino_archivo)
        huella = huella_sha256(destino_archivo)
        huellas[relativo] = huella
        recursos.append(
            {
                "id": f"{modelo_id}-{version}/{relativo}",
                "tipo": "modelos",
                "version": version,
                "url": None,
                "licencia": _licencia_del_archivo(archivo, modelo_base),
                "archivo": relativo,
                "bytes": destino_archivo.stat().st_size,
                "huella": huella,
                "descargadoEn": instante,
            }
        )

    manifiesto = {
        "version": VERSION_MANIFIESTO,
        "recursos": recursos,
        "modelo": {
            "id": modelo_id,
            "version": version,
            "base": modelo_base.como_json(),
            "datos": datos.como_json(),
            "metricas": [metrica.como_json() for metrica in metricas_lista],
            **({"gpu": gpu} if gpu is not None else {}),
            **(
                {"unidades_gastadas": round(unidades_gastadas, 3)}
                if unidades_gastadas is not None
                else {}
            ),
            "notas": list(notas),
            "publicadoEn": instante,
        },
    }

    ruta_manifiesto = caja / NOMBRE_MANIFIESTO
    _escribir_json(ruta_manifiesto, manifiesto)
    _escribir_licencias(caja / NOMBRE_LICENCIAS, modelo_base, datos, metricas_lista)

    return Publicacion(
        carpeta=caja,
        manifiesto=ruta_manifiesto,
        archivos=tuple(huellas),
        huellas=huellas,
    )


def _licencia_del_archivo(archivo: Path, modelo_base: ModeloBase) -> str:
    """La licencia se toma del modelo base: los pesos heredan su licencia."""
    return modelo_base.licencia


def _escribir_json(destino: Path, datos: Mapping[str, Any]) -> None:
    temporal = destino.with_suffix(destino.suffix + ".parte")
    temporal.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporal.replace(destino)


def _escribir_licencias(
    destino: Path,
    modelo_base: ModeloBase,
    datos: DatosUsados,
    metricas: list[Metricas],
) -> None:
    lineas = [
        f"Modelo base: {modelo_base.nombre}",
        f"Licencia: {modelo_base.licencia}",
        *([f"Página: {modelo_base.pagina}"] if modelo_base.pagina else []),
        "",
        f"Datos: {datos.conjunto} (semilla {datos.semilla})",
        "Los datos son sintéticos y salen del simulador de RANCHO.",
    ]
    for metrica in metricas:
        lineas.append(f"Métricas contra «{metrica.conjunto}»: {dict(metrica.valores)}")
    lineas.append("")
    destino.write_text("\n".join(lineas), encoding="utf-8")


def _ahora_utc() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat()


def leer_manifiesto(carpeta: str | Path) -> dict[str, Any]:
    """Lee el manifiesto de un modelo publicado. Lo usan las pruebas y los reportes."""
    archivo = Path(carpeta) / NOMBRE_MANIFIESTO
    if not archivo.is_file():
        raise PublicacionIncompleta(f"No hay manifiesto en «{carpeta}».")
    return json.loads(archivo.read_text(encoding="utf-8"))
