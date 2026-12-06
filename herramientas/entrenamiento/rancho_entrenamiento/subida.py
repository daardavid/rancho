"""Llevar a Drive un conjunto exportado por R-87.

R-87 deja el export en la laptop, dentro de `RANCHO_RECURSOS/datos/<nombre>/`
(en la laptop de David, `D:\\Downloads\\rancho\\datos\\<nombre>\\`). Colab no ve
esa carpeta: hay que subirla a Drive antes de entrenar.

Hay dos caminos y los dos usan el mismo código de aquí:

1. **Desde el navegador** (lo normal): David arrastra la carpeta a
   `Mi unidad/RANCHO/entrenamiento/datos/` en la web de Drive, o sube el `.zip`
   que arma `preparar_zip`. Después el cuaderno corre `verificar_subida`.
2. **Desde la laptop con Drive de escritorio** (o en modo local): se llama
   `subir_conjunto`, que revisa el export, lo copia y deja una huella de lo
   subido para poder saber si la copia quedó completa.

En los dos casos se revisa antes de dar la subida por buena: una copia a medias
se ve igual que un export pequeño, y entrenar con la mitad de los cuadros da un
modelo peor sin que nadie se entere.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from .conjunto import Conjunto, inspeccionar_conjunto
from .errores import CarpetaNoEsUnConjunto, ConjuntoIncompleto
from .rutas import Disposicion, nombre_valido

#: Nombre del archivo donde se anota lo que se subió de un conjunto.
NOMBRE_VERIFICACION: Final = "subida.json"

#: Extensiones de imagen que se cuentan al verificar la copia.
_EXTENSIONES_IMAGEN: Final = (".jpg", ".jpeg", ".png", ".webp", ".bmp")


@dataclass(frozen=True)
class ResumenSubida:
    """Qué quedó en Drive después de subir o verificar un conjunto."""

    conjunto: str
    destino: Path
    archivos: int
    imagenes: int
    bytes: int
    avisos: tuple[str, ...] = ()
    falta: tuple[str, ...] = ()

    @property
    def completa(self) -> bool:
        return not self.falta

    def describir(self) -> str:
        linea = (
            f"Conjunto «{self.conjunto}» en {self.destino}: "
            f"{self.imagenes} cuadros, {self.archivos} archivos, "
            f"{self.bytes / (1024 * 1024):.1f} MB."
        )
        if self.falta:
            linea += (
                f" Faltan {len(self.falta)} archivos de la lista de COCO: "
                "vuelve a subir la carpeta completa."
            )
        return linea


def _contar(ruta: Path) -> tuple[int, int, int]:
    archivos = 0
    imagenes = 0
    bytes_totales = 0
    for elemento in ruta.rglob("*"):
        if not elemento.is_file():
            continue
        archivos += 1
        bytes_totales += elemento.stat().st_size
        if elemento.suffix.lower() in _EXTENSIONES_IMAGEN:
            imagenes += 1
    return archivos, imagenes, bytes_totales


def _falta(nombre: str, conjunto: Conjunto) -> tuple[str, ...]:
    """Imágenes listadas en el COCO que no llegaron; solo el primer lado afectado."""
    faltantes: list[str] = []
    for lado in conjunto.lados.values():
        for imagen in lado.imagenes:
            nombre_archivo = imagen.get("file_name")
            if not isinstance(nombre_archivo, str) or nombre_archivo == "":
                continue
            candidatos = (
                conjunto.ruta / nombre_archivo,
                lado.archivo.parent / nombre_archivo,
            )
            if not any(candidato.is_file() for candidato in candidatos):
                faltantes.append(nombre_archivo)
                if len(faltantes) >= 25:
                    return tuple(faltantes)
        if faltantes:
            break
    return tuple(faltantes)


def verificar_subida(
    disposicion: Disposicion,
    nombre: str,
) -> ResumenSubida:
    """Revisa que el conjunto ya esté completo en Drive. No sube nada.

    Es lo que corre el cuaderno al arrancar. Si algo falta, lo dice con el
    nombre del archivo, para que la solución sea volver a subir y no adivinar.
    """
    destino = disposicion.conjunto(nombre)
    conjunto = inspeccionar_conjunto(destino, nombre=nombre)
    archivos, imagenes, bytes_totales = _contar(destino)
    falta = _falta(nombre, conjunto)
    resumen = ResumenSubida(
        conjunto=nombre,
        destino=destino,
        archivos=archivos,
        imagenes=imagenes,
        bytes=bytes_totales,
        avisos=conjunto.avisos,
        falta=falta,
    )
    _anotar(destino, resumen)
    if falta:
        raise ConjuntoIncompleto(
            f"{resumen.describir()} Los primeros que faltan: "
            + ", ".join(falta[:5])
            + ". Vuelve a subir la carpeta completa."
        )
    return resumen


def subir_conjunto(
    origen: str | Path,
    disposicion: Disposicion,
    nombre: str | None = None,
    *,
    real: bool = False,
    al_avanzar: Callable[[str], None] | None = None,
    sobrescribir: bool = False,
) -> ResumenSubida:
    """Copia un export de R-87 a la carpeta de datos de Drive.

    Revisa el export **antes** de copiar: si no es un conjunto, no se llena
    Drive de carpetas que después nadie entiende. Si la copia no cuadra, no se
    deja a medias: la carpeta temporal se borra.

    Con `real=True` va a `validacion-real/` en lugar de `datos/`. Son fotos de
    David, no un export del simulador: el cuaderno las usa solo para medir y
    nunca para entrenar, así que viven en otra carpeta para que no se puedan
    mezclar por descuido.
    """
    fuente = Path(origen)
    if not fuente.is_dir():
        raise ConjuntoIncompleto(f"No existe la carpeta «{fuente}»: revisa la ruta.")

    etiqueta = nombre_valido(nombre or fuente.name, campo="nombre del conjunto")
    conjunto = inspeccionar_conjunto(fuente, nombre=etiqueta)
    if not real and "entrenamiento" not in conjunto.lados:
        raise CarpetaNoEsUnConjunto(
            f"«{fuente}» no trae un lado de entrenamiento reconocible. "
            "Revisa que sea el export de R-87 y no la carpeta de recursos."
        )
    faltan_en_origen = _falta(etiqueta, conjunto)
    if faltan_en_origen:
        raise ConjuntoIncompleto(
            f"El export de «{fuente}» está incompleto: su COCO lista cuadros que no "
            f"están en disco (por ejemplo «{faltan_en_origen[0]}»). Vuelve a exportarlo "
            "con R-87 antes de subirlo."
        )

    destino = disposicion.conjunto_real(etiqueta) if real else disposicion.conjunto(etiqueta)
    if destino.exists() and any(destino.iterdir()):
        if not sobrescribir:
            raise ConjuntoIncompleto(
                f"Ya hay un conjunto «{etiqueta}» en {destino}. Si de verdad quieres "
                "reemplazarlo, pide sobrescribir a propósito; si no, usa otro nombre."
            )
        shutil.rmtree(destino)

    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_name(destino.name + ".subiendo")
    if temporal.exists():
        shutil.rmtree(temporal)

    anunciar = al_avanzar or (lambda _mensaje: None)
    anunciar(f"Copiando {fuente} a {temporal}…")
    shutil.copytree(fuente, temporal)

    # Se revisa lo copiado, no lo original: el error que importa es el de Drive.
    copiado = inspeccionar_conjunto(temporal, nombre=etiqueta)
    falta = _falta(etiqueta, copiado)
    if falta:
        shutil.rmtree(temporal, ignore_errors=True)
        raise ConjuntoIncompleto(
            f"La copia quedó incompleta (faltan {len(falta)} archivos, por ejemplo "
            f"«{falta[0]}»). No se dejó nada en Drive."
        )

    temporal.replace(destino)
    archivos, imagenes, bytes_totales = _contar(destino)
    resumen = ResumenSubida(
        conjunto=etiqueta,
        destino=destino,
        archivos=archivos,
        imagenes=imagenes,
        bytes=bytes_totales,
        avisos=conjunto.avisos,
    )
    _anotar(destino, resumen)
    anunciar(resumen.describir())
    return resumen


def preparar_zip(
    origen: str | Path,
    destino: str | Path,
    nombre: str | None = None,
) -> Path:
    """Arma un `.zip` del export para subirlo desde el navegador de Drive.

    Un solo archivo grande se sube mejor que diez mil sueltos, y Drive no pierde
    la mitad cuando se corta la conexión. El zip lleva todo el export con la
    misma estructura, así que al descomprimirlo en `datos/<nombre>/` queda igual
    que si se hubiera copiado con `subir_conjunto`.
    """
    fuente = Path(origen)
    if not fuente.is_dir():
        raise ConjuntoIncompleto(f"No existe la carpeta «{fuente}»: revisa la ruta.")
    etiqueta = nombre_valido(nombre or fuente.name, campo="nombre del conjunto")
    try:
        inspeccionar_conjunto(fuente, nombre=etiqueta)
    except ConjuntoIncompleto as error:
        raise CarpetaNoEsUnConjunto(f"«{fuente}» no sirve para armar un zip: {error}") from error

    archivo = Path(destino)
    if archivo.is_dir():
        archivo = archivo / f"{etiqueta}.zip"
    archivo.parent.mkdir(parents=True, exist_ok=True)
    temporal = archivo.with_suffix(archivo.suffix + ".parte")
    with zipfile.ZipFile(temporal, "w", compression=zipfile.ZIP_DEFLATED) as zip_abierto:
        for elemento in sorted(fuente.rglob("*")):
            if elemento.is_file():
                zip_abierto.write(
                    elemento,
                    arcname=f"{etiqueta}/{elemento.relative_to(fuente).as_posix()}",
                )
    if archivo.exists():
        archivo.unlink()
    temporal.replace(archivo)
    return archivo


def _anotar(destino: Path, resumen: ResumenSubida) -> None:
    """Deja constancia de lo verificado, con huella del COCO de cada lado."""
    if not destino.is_dir():
        return
    try:
        conjunto = inspeccionar_conjunto(destino, nombre=resumen.conjunto)
        huella = conjunto.huella_de_datos()
    except ConjuntoIncompleto:
        huella = None
    datos: dict[str, Any] = {
        "conjunto": resumen.conjunto,
        "archivos": resumen.archivos,
        "imagenes": resumen.imagenes,
        "bytes": resumen.bytes,
        "completa": resumen.completa,
        "falta": list(resumen.falta),
        "avisos": list(resumen.avisos),
        "huella": huella,
    }
    (destino / NOMBRE_VERIFICACION).write_text(
        json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def huella_de_archivo(archivo: str | Path) -> str:
    """SHA-256 de un archivo. Lo usan los cuadernos para revisar el `.zip`."""
    digest = hashlib.sha256()
    with Path(archivo).open("rb") as abierto:
        for trozo in iter(lambda: abierto.read(1024 * 1024), b""):
            digest.update(trozo)
    return digest.hexdigest()
