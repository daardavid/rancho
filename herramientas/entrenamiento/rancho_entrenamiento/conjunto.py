"""El conjunto que exporta R-87, leído sin depender de sus archivos exactos.

R-87 exporta cuadros de las cámaras virtuales con su verdad en formato COCO y
un manifiesto de lo exportado (ver `fabrica/tareas/R-87.md`). Esta base no
importa el código del simulador: lee lo que quedó en una carpeta de Drive.

La regla es no inventar la forma del exportador. En vez de exigir nombres
fijos, se busca todo archivo JSON que tenga la forma de COCO (`images`,
`annotations`, `categories`), se reconoce el lado por su nombre y se avisa lo
que falte. Si R-87 cambia un nombre de archivo, esto sigue funcionando; si
cambia el formato, el mensaje dice qué encontró.

Un solo conjunto apartado se usa para validar. Otro conjunto de fotos reales
es opcional y vive aparte: el reporte lo muestra separado y, si no existe,
nada falla (INC-017, ADR-025).
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Final

from .errores import ConjuntoIncompleto

#: Palabras que marcan cada lado del conjunto, en español y en inglés.
_PALABRAS_ENTRENAMIENTO: Final = ("entrenamiento", "train", "training")
_PALABRAS_VALIDACION: Final = ("validacion", "validación", "val", "validation", "dev")
_PALABRAS_PRUEBA: Final = ("prueba", "test", "testing", "held-out", "heldout")

#: Cuántos archivos JSON se revisan como máximo buscando COCO. Un export con
#: miles de recortes sueltos no debe tumbar la búsqueda.
_MAXIMO_JSON = 500


@dataclass(frozen=True)
class Lado:
    """Un lado del conjunto (entrenamiento, validación o prueba) en COCO."""

    nombre: str
    archivo: Path
    imagenes: tuple[dict[str, Any], ...]
    anotaciones: tuple[dict[str, Any], ...]
    categorias: tuple[dict[str, Any], ...]

    @property
    def cuantas_imagenes(self) -> int:
        return len(self.imagenes)

    @property
    def cuantas_anotaciones(self) -> int:
        return len(self.anotaciones)

    def imagenes_sin_anotaciones(self) -> int:
        """Cuadros sin ninguna verdad: sirven de fondo, no de ejemplo etiquetado."""
        con_caja = {anotacion.get("image_id") for anotacion in self.anotaciones}
        return sum(1 for imagen in self.imagenes if imagen.get("id") not in con_caja)


@dataclass(frozen=True)
class Conjunto:
    """Una carpeta exportada por R-87, ya revisada."""

    nombre: str
    ruta: Path
    lados: dict[str, Lado]
    manifiesto: dict[str, Any] | None = None
    avisos: tuple[str, ...] = field(default_factory=tuple)

    def lado(self, nombre: str) -> Lado:
        """Un lado por nombre; acepta «entrenamiento» y «train» como lo mismo."""
        objetivo = clasificar_lado(nombre)
        for clave, valor in self.lados.items():
            if clave == objetivo:
                return valor
        disponibles = ", ".join(sorted(self.lados)) or "ninguno"
        raise ConjuntoIncompleto(
            f"El conjunto «{self.nombre}» no tiene lado «{nombre}». Tiene: {disponibles}."
        )

    @property
    def lados_ordenados(self) -> tuple[str, ...]:
        orden = {"entrenamiento": 0, "validacion": 1, "prueba": 2}
        return tuple(sorted(self.lados, key=lambda clave: (orden.get(clave, 9), clave)))

    def imagenes_totales(self) -> int:
        return sum(lado.cuantas_imagenes for lado in self.lados.values())

    def huella_de_datos(self) -> dict[str, Any]:
        """Lo que identifica a estos datos en un checkpoint y en un manifiesto.

        No se lee cada píxel: se guarda la ruta relativa del archivo de COCO, su
        tamaño y su fecha. Es suficiente para negarse a reanudar una tanda con
        otro conjunto, que es lo que importa.
        """
        partes: list[dict[str, Any]] = []
        for clave in self.lados_ordenados:
            lado = self.lados[clave]
            partes.append(
                {
                    "lado": clave,
                    "archivo": lado.archivo.name,
                    "bytes": lado.archivo.stat().st_size,
                    "imagenes": lado.cuantas_imagenes,
                    "anotaciones": lado.cuantas_anotaciones,
                }
            )
        return {"conjunto": self.nombre, "lados": partes}


#: Los tres lados que reconoce esta base.
_LADOS: Final = ("entrenamiento", "validacion", "prueba")


def clasificar_lado(nombre: str) -> str:
    """Traduce el nombre de un archivo o carpeta al lado que representa."""
    limpio = nombre.lower().replace("_", "-").replace(" ", "-")
    # «validation» contiene «val»; se prueba lo más específico primero.
    for palabra in _PALABRAS_VALIDACION:
        if palabra in limpio:
            return "validacion"
    for palabra in _PALABRAS_ENTRENAMIENTO:
        if palabra in limpio:
            return "entrenamiento"
    for palabra in _PALABRAS_PRUEBA:
        if palabra in limpio:
            return "prueba"
    return limpio


def _clave_de_archivo(archivo: Path, base: Path) -> str:
    """Cómo se llama el lado que representa `archivo`.

    Primero se mira el nombre del archivo sin extensión; si no dice nada, la
    ruta relativa (así una carpeta `train/` con `instancias.json` adentro
    también se reconoce). Un nombre que no se reconoce se conserva tal cual:
    se reporta, no se esconde.
    """
    por_nombre = clasificar_lado(archivo.stem)
    if por_nombre in _LADOS:
        return por_nombre
    relativa = archivo.relative_to(base).with_suffix("").as_posix()
    por_ruta = clasificar_lado(relativa)
    return por_ruta if por_ruta in _LADOS else archivo.stem


def _parece_coco(datos: Any) -> bool:
    return (
        isinstance(datos, dict)
        and isinstance(datos.get("images"), list)
        and isinstance(datos.get("annotations"), list)
    )


def _archivos_coco(ruta: Path) -> list[Path]:
    """Todos los JSON con forma de COCO bajo `ruta`, sin bajar de más."""
    encontrados: list[Path] = []
    revisados = 0
    for archivo in sorted(ruta.rglob("*.json")):
        if "checkpoints" in archivo.parts or "tandas" in archivo.parts:
            continue
        revisados += 1
        if revisados > _MAXIMO_JSON:
            break
        try:
            datos = json.loads(archivo.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if _parece_coco(datos):
            encontrados.append(archivo)
    return encontrados


def _leer_lado(archivo: Path, nombre: str) -> Lado:
    datos = json.loads(archivo.read_text(encoding="utf-8"))
    categorias = datos.get("categories")
    return Lado(
        nombre=nombre,
        archivo=archivo,
        imagenes=tuple(datos.get("images") or ()),
        anotaciones=tuple(datos.get("annotations") or ()),
        categorias=tuple(categorias) if isinstance(categorias, list) else (),
    )


def _leer_manifiesto(ruta: Path) -> dict[str, Any] | None:
    for candidato in ("manifiesto.json", "manifest.json", "exportacion.json"):
        archivo = ruta / candidato
        if archivo.is_file():
            try:
                datos = json.loads(archivo.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                return None
            return datos if isinstance(datos, dict) else None
    return None


def inspeccionar_conjunto(ruta: str | Path, *, nombre: str | None = None) -> Conjunto:
    """Revisa una carpeta exportada por R-87 y devuelve sus lados.

    Falla solo cuando no hay nada con qué entrenar. Todo lo demás se reporta en
    `avisos`, porque un export a medias se arregla volviendo a exportar, no
    adivinando aquí.
    """
    base = Path(ruta)
    if not base.is_dir():
        raise ConjuntoIncompleto(
            f"No existe la carpeta «{base}». Sube el export a Drive con la "
            "instrucción del README y vuelve a correr la celda."
        )

    archivos = _archivos_coco(base)
    if not archivos:
        raise ConjuntoIncompleto(
            f"En «{base}» no hay ningún archivo con forma de COCO (images, "
            "annotations, categories). Revisa que sea el export de R-87 y no otra carpeta."
        )

    lados: dict[str, Lado] = {}
    avisos: list[str] = []
    for archivo in archivos:
        clave = _clave_de_archivo(archivo, base)
        if clave in lados:
            avisos.append(
                f"Hay más de un archivo COCO para «{clave}»; se usa "
                f"«{lados[clave].archivo.name}» y se ignora «{archivo.name}»."
            )
            continue
        lado = _leer_lado(archivo, clave)
        if lado.cuantas_imagenes == 0:
            avisos.append(f"El lado «{clave}» no tiene imágenes; se ignora.")
            continue
        lados[clave] = lado

    if not lados:
        raise ConjuntoIncompleto(
            f"Los archivos COCO de «{base}» no traen imágenes. Vuelve a exportar."
        )

    # Validaciones que no bloquean pero que hay que decir en voz alta.
    for clave, lado in lados.items():
        ids = {imagen.get("id") for imagen in lado.imagenes}
        huerfanas = sum(1 for a in lado.anotaciones if a.get("image_id") not in ids)
        if huerfanas:
            avisos.append(
                f"«{clave}»: {huerfanas} anotaciones apuntan a cuadros que no están "
                "en la lista de imágenes."
            )
        sin_caja = lado.imagenes_sin_anotaciones()
        if lado.cuantas_imagenes > 0 and sin_caja == lado.cuantas_imagenes:
            avisos.append(f"«{clave}»: ningún cuadro tiene anotaciones. Así no se puede entrenar.")
        faltantes = _cuadros_faltantes(base, lado)
        if faltantes > 0:
            avisos.append(
                f"«{clave}»: faltan {faltantes} archivos de imagen en disco. "
                "La subida a Drive quedó incompleta."
            )

    if "entrenamiento" not in lados:
        avisos.append("No hay lado de entrenamiento reconocible; solo se podrá mirar el conjunto.")
    if "validacion" not in lados and "prueba" not in lados:
        avisos.append(
            "No hay conjunto apartado (validación o prueba). El reporte del árbitro "
            "no podría medir contra datos que el modelo no vio."
        )

    return Conjunto(
        nombre=nombre or base.name,
        ruta=base,
        lados=lados,
        manifiesto=_leer_manifiesto(base),
        avisos=tuple(avisos),
    )


def _cuadros_faltantes(base: Path, lado: Lado) -> int:
    """Cuenta imágenes del COCO que no están en disco, buscando en la carpeta.

    Se corta a las primeras veinte para no recorrer miles de archivos en cada
    arranque de Colab; el número reportado es «al menos» y el mensaje lo dice
    por sí solo con las que sí se revisaron.
    """
    revisadas = 0
    faltantes = 0
    for imagen in lado.imagenes[:20]:
        nombre = imagen.get("file_name")
        if not isinstance(nombre, str) or nombre == "":
            continue
        revisadas += 1
        relativa = Path(nombre)
        if (base / relativa).is_file() or (lado.archivo.parent / relativa).is_file():
            continue
        faltantes += 1
    return faltantes


@dataclass(frozen=True)
class ConjuntoReal:
    """El conjunto opcional de fotos reales de David.

    Se lee igual que uno sintético, pero nunca entra al entrenamiento y el
    reporte lo muestra aparte. `estado` dice qué pasó sin lanzar error:
    «ausente» si no está, «incompleto» si está a medias y «listo» si se puede usar.
    """

    estado: str
    ruta: Path
    conjunto: Conjunto | None = None
    motivo: str | None = None

    @property
    def disponible(self) -> bool:
        return self.estado == "listo" and self.conjunto is not None

    def describir(self) -> str:
        if self.estado == "ausente":
            return (
                "Sin fotos reales todavía: el reporte mide solo contra datos "
                "sintéticos. Cuando David las tenga, se ponen en validacion-real/ "
                "con el formato del README y aparecen aquí solas."
            )
        if self.estado == "incompleto":
            return f"El conjunto real no se puede usar: {self.motivo}"
        if self.conjunto is None:
            return "Sin fotos reales todavía."
        return (
            f"Conjunto real «{self.conjunto.nombre}» con "
            f"{self.conjunto.imagenes_totales()} cuadros. Se reporta aparte."
        )


def inspeccionar_conjunto_real(ruta: str | Path) -> ConjuntoReal:
    """Mira si hay fotos reales. Nunca falla: sin ellas se entrena igual."""
    base = Path(ruta)
    if not base.is_dir():
        return ConjuntoReal(estado="ausente", ruta=base)
    if not any(base.iterdir()):
        return ConjuntoReal(estado="ausente", ruta=base, motivo="la carpeta existe pero está vacía")
    try:
        conjunto = inspeccionar_conjunto(base)
    except ConjuntoIncompleto as error:
        return ConjuntoReal(estado="incompleto", ruta=base, motivo=str(error))
    if conjunto.imagenes_totales() == 0:
        return ConjuntoReal(
            estado="incompleto",
            ruta=base,
            motivo="no tiene cuadros anotados",
        )
    return ConjuntoReal(estado="listo", ruta=base, conjunto=conjunto)
