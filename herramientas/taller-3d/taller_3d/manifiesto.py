"""Dejar las vacas listas en `RANCHO_RECURSOS` con su manifiesto.

Lo que sale del taller va a `<RANCHO_RECURSOS>/3d/vacas-<versión>/` y se anota
en el `manifiesto.json` de la raíz de recursos, con la misma forma que escriben
`apps/simulador/src/recursos/manifiesto.ts` y
`herramientas/entrenamiento/rancho_entrenamiento/publicacion.py`:
`{"version": 1, "recursos": [...]}`. Así las vacas entran al mismo inventario
que los demás recursos y la vista las encuentra sin inventar un formato nuevo
(ver `describirRecursos` en `apps/simulador/src/vista/servidor.ts`, que arma la
carpeta como `<tipo>/<id>-<versión>/`).

Qué queda anotado y por qué:

- **La licencia de cada archivo.** La malla hereda la licencia de TRELLIS.2 y el
  esqueleto de UniRig; las dos son MIT. Sin esto, dentro de seis meses nadie
  sabría qué se puede hacer con el GLB.
- **La licencia y el autor de cada foto.** INC-015 lo pide; una foto CC-BY sin
  su autor es una foto que no se puede usar.
- **Tamaño y huella SHA-256.** Para saber si el archivo es el mismo que se
  generó y para que el inventario lo verifique como cualquier otro recurso.
- **Con qué se generó.** Modelo, pasos, resolución, semilla y GPU: sin eso la
  corrida no se puede repetir ni comparar con la siguiente.

Nada de esto entra a git (ADR-020, ADR-023).
"""

from __future__ import annotations

import hashlib
import json
import shutil
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final

from .errores import PublicacionIncompleta
from .licencias import exigir_licencia_permitida, papel_de_modelo

#: Nombre del manifiesto en la raíz de `RANCHO_RECURSOS`.
NOMBRE_MANIFIESTO: Final = "manifiesto.json"

#: Los archivos del lote que sí se copian.
_EXTENSIONES_DEL_LOTE: Final = (".glb", ".gltf", ".bin", ".png", ".jpg", ".jpeg", ".json", ".txt")

#: Versión del formato del manifiesto, igual que el de `RANCHO_RECURSOS`.
VERSION_MANIFIESTO: Final = 1


def huella_sha256(archivo: str | Path) -> str:
    """SHA-256 del archivo, en hexadecimal y en minúsculas."""
    digest = hashlib.sha256()
    with Path(archivo).open("rb") as abierto:
        for trozo in iter(lambda: abierto.read(1024 * 1024), b""):
            digest.update(trozo)
    return digest.hexdigest()


def ahora_utc() -> str:
    """Instante ISO-8601 sin microsegundos, como los demás manifiestos."""
    return datetime.now(UTC).replace(microsecond=0).isoformat()


@dataclass(frozen=True)
class ArchivoDelLote:
    """Un GLB (o su textura) que entra a `RANCHO_RECURSOS`."""

    #: Ruta relativa dentro de la carpeta de la raza, con `/`.
    nombre: str
    bytes: int
    huella: str
    #: `MIT`, `CC0-1.0`… La licencia de los pesos que lo produjeron.
    licencia: str

    def __post_init__(self) -> None:
        if self.bytes < 0:
            raise PublicacionIncompleta(f"«{self.nombre}» tiene tamaño negativo.")
        exigir_licencia_permitida(self.licencia, de_que=f"el archivo «{self.nombre}»")


@dataclass(frozen=True)
class FotoUsada:
    """La foto de la que salió la malla, con lo que hace falta para atribuirla."""

    ruta: str
    licencia: str
    autor: str
    pagina: str
    huella: str

    def __post_init__(self) -> None:
        exigir_licencia_permitida(self.licencia, de_que=f"la foto «{self.ruta}»")


@dataclass(frozen=True)
class RazaPublicada:
    """Una raza que sí salió del taller en esta corrida."""

    raza: str
    archivos: tuple[ArchivoDelLote, ...]
    foto: FotoUsada
    #: Segundos que tardó la raza, si se midió.
    segundos: float | None = None

    def __post_init__(self) -> None:
        if not self.archivos:
            raise PublicacionIncompleta(f"La raza «{self.raza}» no trae ni un archivo.")
        if self.segundos is not None and self.segundos < 0:
            raise PublicacionIncompleta(f"La raza «{self.raza}» trae un tiempo negativo.")


@dataclass(frozen=True)
class Lote:
    """Todo lo que produce una corrida del taller."""

    #: Id del recurso; la carpeta queda `3d/<id>-<versión>/`.
    identificador: str
    version: str
    razas: tuple[RazaPublicada, ...]
    #: De qué modelo salió cada parte, con su licencia.
    modelos: Mapping[str, str] = field(default_factory=dict)
    #: Parámetros con los que se generó (pasos, resolución, semilla…).
    parametros: Mapping[str, Any] = field(default_factory=dict)
    gpu: str | None = None
    notas: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if not self.razas:
            raise PublicacionIncompleta("El lote no trae ni una raza: no hay nada que publicar.")
        for nombre, licencia in self.modelos.items():
            exigir_licencia_permitida(licencia, de_que=f"el modelo «{nombre}»")

    @property
    def carpeta(self) -> str:
        """Nombre de la carpeta del lote: `<id>-<versión>`."""
        return f"{self.identificador}-{self.version}"

    @property
    def bytes_totales(self) -> int:
        return sum(archivo.bytes for raza in self.razas for archivo in raza.archivos)


@dataclass(frozen=True)
class Publicacion:
    """Lo que quedó escrito en `RANCHO_RECURSOS`."""

    carpeta: Path
    manifiesto: Path
    archivos: tuple[str, ...]
    huellas: Mapping[str, str]
    entradas: tuple[Mapping[str, Any], ...]


def _archivos_de(origen: Path) -> list[Path]:
    """Los archivos del lote que están en una carpeta, sin validar que haya."""
    if origen.is_file():
        return [origen]
    if not origen.is_dir():
        return []
    return [
        archivo
        for archivo in sorted(origen.rglob("*"))
        if archivo.is_file() and archivo.suffix.lower() in _EXTENSIONES_DEL_LOTE
    ]


def escribir_entradas(
    lote: Lote,
    archivos: Iterable[tuple[str, Path]],
    *,
    instante: str,
) -> list[dict[str, Any]]:
    """Arma las entradas de `recursos` para cada archivo del lote.

    `id` lleva `carpeta/archivo` para que dos vacas distintas nunca choquen, igual
    que hace el manifiesto de entrenamiento.
    """
    entradas: list[dict[str, Any]] = []
    for nombre, archivo in archivos:
        huella = huella_sha256(archivo)
        entradas.append(
            {
                "id": f"{lote.carpeta}/{nombre}",
                "tipo": "3d",
                "version": lote.version,
                "url": None,
                "licencia": _licencia_de(nombre, lote),
                "archivo": f"{lote.carpeta}/{nombre}",
                "bytes": archivo.stat().st_size,
                "huella": huella,
                "descargadoEn": instante,
            }
        )
    return entradas


def _licencia_de(nombre: str, lote: Lote) -> str:
    """La licencia del archivo según de qué paso salió.

    El GLB final lleva la del modelo de malla, que es el que produjo la
    geometría; las texturas también. Es la misma que declara `modelos`, pero se
    busca por nombre para que un archivo nuevo no quede sin licencia.
    """
    for raza in lote.razas:
        for archivo in raza.archivos:
            if archivo.nombre == nombre or nombre.endswith(archivo.nombre):
                return archivo.licencia
    for licencia in lote.modelos.values():
        return licencia
    raise PublicacionIncompleta(
        f"No sé con qué licencia va «{nombre}»: el lote no declara modelos ni archivos."
    )


def _leer_manifiesto(ruta: Path) -> dict[str, Any]:
    if not ruta.is_file():
        return {"version": VERSION_MANIFIESTO, "recursos": []}
    try:
        datos = json.loads(ruta.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise PublicacionIncompleta(
            f"El manifiesto «{ruta}» no es JSON válido ({error}). Corrígelo o bórralo "
            "para que el taller lo reconstruya."
        ) from error
    if not isinstance(datos, dict) or not isinstance(datos.get("recursos"), list):
        raise PublicacionIncompleta(
            f"El manifiesto «{ruta}» no tiene la forma {{'version': 1, 'recursos': [...]}}."
        )
    return datos


def _escribir_json(destino: Path, datos: Mapping[str, Any]) -> None:
    """Escribe con reemplazo atómico: un corte no deja el manifiesto a medias."""
    temporal = destino.with_suffix(destino.suffix + ".parte")
    temporal.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporal.replace(destino)


def _nombres_declarados(lote: Lote) -> set[str]:
    """Las rutas relativas (`raza/archivo.glb`) que el lote declara publicar."""
    return {f"{raza.raza}/{archivo.nombre}" for raza in lote.razas for archivo in raza.archivos}


def _archivos_a_copiar(fuente: Path, lote: Lote) -> list[Path]:
    """Los archivos del origen que el lote declara, con su ruta relativa.

    Solo lo declarado: los pasos intermedios se quedan en Drive y el inventario
    de `RANCHO_RECURSOS` no se llena de archivos que nadie abre.
    """
    declarados = _nombres_declarados(lote)
    if not fuente.is_dir():
        raise PublicacionIncompleta(
            f"No existe «{fuente}». El taller no dejó las vacas donde el cuaderno las espera."
        )
    encontrados = [
        archivo
        for archivo in sorted(fuente.rglob("*"))
        if archivo.is_file() and archivo.relative_to(fuente).as_posix() in declarados
    ]
    if not encontrados:
        faltan = ", ".join(sorted(declarados)) or "(el lote no declara archivos)"
        raise PublicacionIncompleta(
            f"En «{fuente}» no hay ninguno de los archivos del lote. Esperaba: {faltan}. "
            "Revisa que el taller haya terminado el paso final antes de publicar."
        )
    return encontrados


def publicar_lote(
    *,
    raiz_recursos: str | Path,
    lote: Lote,
    origen: str | Path | None = None,
    sobrescribir: bool = False,
    ahora: Any = None,
) -> Publicacion:
    """Copia el lote a `<raíz>/3d/<id>-<versión>/` y anota todo en el manifiesto.

    `origen` es la carpeta de salida del taller (en Colab, dentro de Drive). Si
    se omite, se asume que los archivos ya están en la carpeta final y solo se
    escribe el manifiesto.

    Se copian **solo los archivos que el lote declara**: los GLB finales de cada
    raza. Los pasos intermedios se quedan en Drive.

    Si ya hay una carpeta con contenido y no se pide sobrescribir, se niega: dos
    lotes distintos con la misma versión no se pueden distinguir después, y la
    vista cargaría uno u otro sin saber cuál.
    """
    raiz = Path(raiz_recursos)
    destino = raiz / "3d" / lote.carpeta
    instante = (ahora or ahora_utc)()

    if origen is not None:
        fuente = Path(origen)
        copiados = _archivos_a_copiar(fuente, lote)
        if destino.exists() and any(destino.iterdir()):
            if not sobrescribir:
                raise PublicacionIncompleta(
                    f"Ya hay vacas en «{destino}». Si de verdad quieres reemplazarlas, "
                    "publica con otra versión o pide sobrescribir a propósito."
                )
            shutil.rmtree(destino)
        destino.mkdir(parents=True, exist_ok=True)
        for archivo in copiados:
            copia = destino / archivo.relative_to(fuente)
            copia.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(archivo, copia)

    declarados = _nombres_declarados(lote)
    archivos = [
        archivo
        for archivo in _archivos_de(destino)
        if archivo.relative_to(destino).as_posix() in declarados
    ]
    if not archivos:
        raise PublicacionIncompleta(
            f"En «{destino}» no quedó ninguno de los archivos que declara el lote."
        )
    pares = [(archivo.relative_to(destino).as_posix(), archivo) for archivo in archivos]
    entradas = escribir_entradas(lote, pares, instante=instante)

    ruta_manifiesto = raiz / NOMBRE_MANIFIESTO
    manifiesto = _leer_manifiesto(ruta_manifiesto)
    previas = [
        entrada
        for entrada in manifiesto["recursos"]
        if not (
            isinstance(entrada, dict)
            and isinstance(entrada.get("archivo"), str)
            and str(entrada["archivo"]).startswith(f"{lote.carpeta}/")
        )
    ]
    manifiesto["recursos"] = [*previas, *entradas]
    manifiesto["lote"] = _bloque_del_lote(lote, instante)
    _escribir_json(ruta_manifiesto, manifiesto)

    _escribir_licencias(destino / "LICENCIAS.txt", lote, instante)

    return Publicacion(
        carpeta=destino,
        manifiesto=ruta_manifiesto,
        archivos=tuple(nombre for nombre, _ in pares),
        huellas={entrada["archivo"]: str(entrada["huella"]) for entrada in entradas},
        entradas=tuple(entradas),
    )


def _bloque_del_lote(lote: Lote, instante: str) -> dict[str, Any]:
    """El resumen del lote, para no tener que abrir cada archivo para entenderlo."""
    return {
        "id": lote.identificador,
        "version": lote.version,
        "generadoEn": instante,
        **({"gpu": lote.gpu} if lote.gpu is not None else {}),
        "modelos": {
            nombre: {"licencia": licencia, "papel": papel_de_modelo(nombre)}
            for nombre, licencia in lote.modelos.items()
        },
        "parametros": dict(lote.parametros),
        "razas": [
            {
                "raza": raza.raza,
                "archivos": [
                    {"nombre": archivo.nombre, "bytes": archivo.bytes, "huella": archivo.huella}
                    for archivo in raza.archivos
                ],
                **({"segundos": round(raza.segundos, 3)} if raza.segundos is not None else {}),
                "foto": {
                    "ruta": raza.foto.ruta,
                    "licencia": raza.foto.licencia,
                    "autor": raza.foto.autor,
                    "pagina": raza.foto.pagina,
                    "huella": raza.foto.huella,
                },
            }
            for raza in lote.razas
        ],
        "bytes": lote.bytes_totales,
        "notas": list(lote.notas),
    }


def _escribir_licencias(destino: Path, lote: Lote, instante: str) -> None:
    """El mismo dato que el manifiesto, en texto, para leerlo sin abrir el JSON."""
    lineas = [
        f"Vacas {lote.carpeta} — RANCHO, taller de vacas (R-75)",
        f"Generado: {instante}",
        "",
        "Modelos",
        "=======",
    ]
    for nombre, licencia in lote.modelos.items():
        linea = f"- {nombre}: {licencia}"
        papel = papel_de_modelo(nombre)
        if papel:
            linea += f" ({papel})"
        lineas.append(linea)
    lineas += ["", "Fotos", "====="]
    for raza in lote.razas:
        foto = raza.foto
        lineas.append(
            f"- {raza.raza}: «{foto.ruta}» de {foto.autor}, {foto.licencia} — {foto.pagina}"
        )
    lineas += [
        "",
        "Ninguna foto ni malla entra a git: este lote vive en RANCHO_RECURSOS (ADR-020).",
        "Todo lo de este lote es del laboratorio: no es verdad de ningún rancho.",
    ]
    (destino).write_text("\n".join(lineas) + "\n", encoding="utf-8")


def leer_manifiesto(raiz_recursos: str | Path) -> dict[str, Any]:
    """Lee el manifiesto de la raíz de recursos. Lo usan las pruebas y los reportes."""
    archivo = Path(raiz_recursos) / NOMBRE_MANIFIESTO
    if not archivo.is_file():
        raise PublicacionIncompleta(f"No hay manifiesto en «{archivo}».")
    return json.loads(archivo.read_text(encoding="utf-8"))


def carpetas_del_lote(lote: Lote, raiz_recursos: str | Path) -> Sequence[Path]:
    """Dónde queda cada raza dentro de `RANCHO_RECURSOS`."""
    base = Path(raiz_recursos) / "3d" / lote.carpeta
    return tuple(base / raza.raza for raza in lote.razas)
