"""El taller completo: de la configuración al manifiesto.

Junta las piezas del paquete en dos operaciones que el cuaderno usa:

- `correr_lote`: para cada raza con foto, corre los cinco pasos en su carpeta de
  salida y dice qué salió, qué se saltó y qué tardó.
- `publicar`: arma el lote con lo que salió y lo deja en `RANCHO_RECURSOS` con
  su manifiesto.

La regla de los huecos, que es la de RANCHO: una raza sin foto **no se inventa**.
Se reporta como pendiente y el taller sigue con las demás. Nada de esto toca un
dato del rancho: todo es del laboratorio (INC-015, ADR-023).
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .configuracion import Configuracion, RazaDelTaller
from .errores import ErrorDelTaller, FotoFaltante
from .esqueleto import EsqueletoBase, leer_esqueleto_base
from .glb import leer_glb
from .licencias import licencia_de_modelo
from .manifiesto import (
    ArchivoDelLote,
    FotoUsada,
    Lote,
    Publicacion,
    RazaPublicada,
    huella_sha256,
    publicar_lote,
)
from .pasos import ARCHIVO_FINAL, Pasos, ResultadoDePaso
from .rutas import Disposicion


@dataclass(frozen=True)
class RazaCorrida:
    """Lo que pasó con una raza en esta corrida."""

    raza: str
    hecho: bool
    segundos: float
    pasos: tuple[ResultadoDePaso, ...] = ()
    motivo: str = ""

    def como_json(self) -> dict[str, Any]:
        return {
            "raza": self.raza,
            "hecho": self.hecho,
            "segundos": round(self.segundos, 3),
            "motivo": self.motivo,
            "pasos": [paso.como_json() for paso in self.pasos],
        }


@dataclass(frozen=True)
class ResultadoDeLote:
    """El resumen de una corrida del taller."""

    corridas: tuple[RazaCorrida, ...]
    pendientes: tuple[str, ...]
    version: str

    @property
    def hechas(self) -> tuple[RazaCorrida, ...]:
        return tuple(corrida for corrida in self.corridas if corrida.hecho)

    @property
    def fallidas(self) -> tuple[RazaCorrida, ...]:
        return tuple(corrida for corrida in self.corridas if not corrida.hecho)

    @property
    def segundos(self) -> float:
        return sum(corrida.segundos for corrida in self.corridas)

    def describir(self) -> str:
        """Un resumen en español para imprimir al terminar una tanda."""
        lineas = [
            f"Vacas {self.version}: {len(self.hechas)} de {len(self.corridas)} razas listas"
            f" en {self.segundos / 60:.1f} min.",
        ]
        for corrida in self.corridas:
            estado = "lista" if corrida.hecho else "falló"
            detalle = f" — {corrida.motivo}" if corrida.motivo else ""
            lineas.append(f"  {corrida.raza}: {estado} ({corrida.segundos / 60:.1f} min){detalle}")
        if self.pendientes:
            lineas.append("  Sin foto, no se generaron: " + ", ".join(self.pendientes) + ".")
        return "\n".join(lineas)


def _foto_de(disposicion: Disposicion, raza: RazaDelTaller) -> Path:
    """La ruta de la foto de una raza, o un error que dice qué falta."""
    if raza.foto is None:
        raise FotoFaltante(
            f"La raza «{raza.raza}» no tiene foto. Agrega su foto en "
            f"«{disposicion.fotos}» y su entrada en configuracion.json."
        )
    encontrada = raza.foto.existe_en(disposicion.fotos)
    if encontrada is None:
        raise FotoFaltante(
            f"No está la foto de «{raza.raza}» en «{disposicion.fotos / raza.foto.ruta}». "
            "Súbela a Drive (carpeta fotos/) y vuelve a correr."
        )
    return encontrada


def correr_lote(
    configuracion: Configuracion,
    disposicion: Disposicion,
    pasos: Pasos,
    *,
    solo: Sequence[str] | None = None,
    registrar: Callable[[str, Mapping[str, Any]], None] | None = None,
) -> ResultadoDeLote:
    """Corre el taller sobre las razas con foto y devuelve el resumen.

    `solo` limita la corrida a esas razas (útil para rehacer una tras ajustarla).
    Una raza que falla no tumba las demás: se anota el motivo y se sigue, porque
    en una tanda de una hora perder las otras razas por una foto mala sería
    tirar unidades de cómputo. El manifiesto solo lleva las que salieron.
    """
    disposicion.crear()
    carpeta_base = disposicion.salida(configuracion.version)
    seleccion = (
        tuple(raza for raza in configuracion.razas if raza.raza in set(solo))
        if solo is not None
        else configuracion.razas
    )

    corridas: list[RazaCorrida] = []
    pendientes: list[str] = []
    for raza in seleccion:
        if raza.pendiente:
            pendientes.append(raza.raza)
            continue
        if registrar is not None:
            registrar("raza-inicio", {"raza": raza.raza})
        inicio = time.monotonic()
        try:
            foto = _foto_de(disposicion, raza)
            resultados = pasos.correr(
                raza=raza.raza,
                foto=foto,
                carpeta=carpeta_base / raza.raza,
                parametros=configuracion.parametros,
                resoluciones=raza.texturas,
            )
        except ErrorDelTaller as error:
            segundos = time.monotonic() - inicio
            corridas.append(
                RazaCorrida(raza=raza.raza, hecho=False, segundos=segundos, motivo=str(error))
            )
            if registrar is not None:
                registrar("raza-fallo", {"raza": raza.raza, "motivo": str(error)})
            continue
        segundos = time.monotonic() - inicio
        corridas.append(
            RazaCorrida(raza=raza.raza, hecho=True, segundos=segundos, pasos=resultados)
        )
        if registrar is not None:
            registrar("raza-lista", {"raza": raza.raza, "segundos": round(segundos, 3)})

    if solo is not None:
        ya_pendientes = {raza.raza for raza in configuracion.pendientes}
        excluidas = [
            raza.raza
            for raza in configuracion.razas
            if raza.raza not in set(solo) and raza.raza in ya_pendientes
        ]
        pendientes.extend(excluidas)

    return ResultadoDeLote(
        corridas=tuple(corridas),
        pendientes=tuple(dict.fromkeys(pendientes)),
        version=configuracion.version,
    )


def _archivos_de_raza(carpeta: Path, licencia: str) -> tuple[ArchivoDelLote, ...]:
    """Los GLB finales de una raza, con tamaño y huella, para el manifiesto.

    Solo entran los que carga la vista (`vaca.glb` y sus resoluciones). Los
    intermedios (`malla.glb`, `esqueleto.glb`, `ajustado.glb`) se quedan en
    Drive: sirven para reanudar el taller, no para la jornada, y meterlos al
    inventario solo engordaría el manifiesto con archivos que nadie abre.
    """
    archivos: list[ArchivoDelLote] = []
    if not carpeta.is_dir():
        return ()
    for archivo in sorted(carpeta.glob("vaca*.glb")):
        archivos.append(
            ArchivoDelLote(
                nombre=archivo.name,
                bytes=archivo.stat().st_size,
                huella=huella_sha256(archivo),
                licencia=licencia,
            )
        )
    return tuple(archivos)


def armar_lote(
    configuracion: Configuracion,
    disposicion: Disposicion,
    resultado: ResultadoDeLote,
    *,
    gpu: str | None = None,
    notas: Iterable[str] = (),
) -> Lote:
    """Arma el lote publicable con las razas que sí salieron.

    Rompe si ninguna salió: publicar una carpeta vacía dejaría a la vista
    buscando un recurso que no existe.
    """
    carpeta_base = disposicion.salida(configuracion.version)
    licencia_malla = licencia_de_modelo(configuracion.parametros.modelo_malla)
    razas: list[RazaPublicada] = []
    for corrida in resultado.hechas:
        raza = configuracion.raza(corrida.raza)
        carpeta = carpeta_base / raza.raza
        if not (carpeta / ARCHIVO_FINAL).is_file():
            raise FotoFaltante(
                f"La raza «{raza.raza}» dice estar lista pero no tiene «{ARCHIVO_FINAL}» en "
                f"«{carpeta}». Revisa el paso final antes de publicar."
            )
        archivos = _archivos_de_raza(carpeta, licencia_malla)
        if not archivos:
            continue
        if raza.foto is None:
            raise FotoFaltante(
                f"La raza «{raza.raza}» dice estar lista pero no tiene foto declarada. "
                "Una vaca sin foto no se puede atribuir: revisa configuracion.json."
            )
        foto = raza.foto.existe_en(disposicion.fotos)
        razas.append(
            RazaPublicada(
                raza=raza.raza,
                archivos=archivos,
                foto=FotoUsada(
                    ruta=raza.foto.ruta,
                    licencia=raza.foto.licencia,
                    autor=raza.foto.autor,
                    pagina=raza.foto.pagina,
                    huella=huella_sha256(foto) if foto is not None else "",
                ),
                segundos=corrida.segundos,
            )
        )

    modelos = {
        configuracion.parametros.modelo_malla: licencia_de_modelo(
            configuracion.parametros.modelo_malla
        ),
        configuracion.parametros.modelo_esqueleto: licencia_de_modelo(
            configuracion.parametros.modelo_esqueleto
        ),
    }
    return Lote(
        identificador="vacas",
        version=configuracion.version,
        razas=tuple(razas),
        modelos=modelos,
        parametros={
            **configuracion.parametros.como_json(),
            "texturas": sorted(
                {resolucion for raza in configuracion.razas for resolucion in raza.texturas}
            ),
        },
        gpu=gpu,
        notas=tuple(notas),
    )


def publicar(
    configuracion: Configuracion,
    disposicion: Disposicion,
    resultado: ResultadoDeLote,
    *,
    raiz_recursos: str | Path,
    gpu: str | None = None,
    notas: Iterable[str] = (),
    sobrescribir: bool = False,
) -> Publicacion:
    """Copia el lote de Drive a `RANCHO_RECURSOS` y escribe su manifiesto."""
    lote = armar_lote(configuracion, disposicion, resultado, gpu=gpu, notas=notas)
    return publicar_lote(
        raiz_recursos=raiz_recursos,
        lote=lote,
        origen=disposicion.salida(configuracion.version),
        sobrescribir=sobrescribir,
    )


def resultado_de_salidas(
    configuracion: Configuracion,
    disposicion: Disposicion,
) -> ResultadoDeLote:
    """Arma el resumen de una corrida anterior leyendo lo que hay en disco.

    Sirve para publicar en otra sesión sin volver a correr los modelos: Colab se
    corta y lo que está en Drive sigue ahí. Una raza cuenta como lista solo si
    tiene su `vaca.glb`; si no, se queda como fallida con el motivo a la vista.
    """
    carpeta_base = disposicion.salida(configuracion.version)
    corridas: list[RazaCorrida] = []
    pendientes: list[str] = []
    for raza in configuracion.razas:
        if raza.pendiente:
            pendientes.append(raza.raza)
            continue
        final = carpeta_base / raza.raza / ARCHIVO_FINAL
        if final.is_file():
            corridas.append(
                RazaCorrida(
                    raza=raza.raza, hecho=True, segundos=0.0, motivo="De una sesión anterior."
                )
            )
        else:
            corridas.append(
                RazaCorrida(
                    raza=raza.raza,
                    hecho=False,
                    segundos=0.0,
                    motivo=f"No hay «{ARCHIVO_FINAL}» en la carpeta de salidas.",
                )
            )
    return ResultadoDeLote(
        corridas=tuple(corridas),
        pendientes=tuple(pendientes),
        version=configuracion.version,
    )


def revisar_salidas(
    configuracion: Configuracion,
    disposicion: Disposicion,
    esqueleto: EsqueletoBase | None = None,
) -> dict[str, dict[str, Any]]:
    """Revisa a ojo, sin GPU, qué trae cada GLB final de una corrida anterior.

    Sirve para la lista de verificación entre tandas: dice si el GLB abre, si
    trae esqueleto y cuántos huesos tiene. No dice si se ve bonito: eso lo mira
    David.
    """
    base = (esqueleto or leer_esqueleto_base()).validar()
    carpeta_base = disposicion.salida(configuracion.version)
    resumen: dict[str, dict[str, Any]] = {}
    for raza in configuracion.razas:
        final = carpeta_base / raza.raza / ARCHIVO_FINAL
        if not final.is_file():
            resumen[raza.raza] = {"archivo": False}
            continue
        try:
            documento = leer_glb(final)
        except ErrorDelTaller as error:
            resumen[raza.raza] = {"archivo": True, "error": str(error)}
            continue
        resumen[raza.raza] = {
            "archivo": True,
            "bytes": final.stat().st_size,
            "esqueleto": documento.tiene_esqueleto(),
            "huesos": list(documento.nombres_de_huesos()),
            "faltan": [
                nombre for nombre in base.nombres if nombre not in documento.nombres_de_huesos()
            ],
            "resumen": documento.resumen(),
        }
    return resumen


def escribir_revision(resumen: Mapping[str, Mapping[str, Any]], destino: str | Path) -> Path:
    """Deja el resumen de `revisar_salidas` en un JSON legible."""
    archivo = Path(destino)
    archivo.parent.mkdir(parents=True, exist_ok=True)
    archivo.write_text(
        json.dumps(dict(resumen), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return archivo


def campos_de_verificacion_de_lote(
    lote: Lote,
    esqueleto: EsqueletoBase,
) -> list[str]:
    """Qué está mal en un lote antes de publicarlo. Lista vacía = se puede publicar.

    Se corre sin GPU y sin abrir los GLB: es la revisión de la forma del lote.
    """
    problemas: list[str] = []
    if not lote.razas:
        problemas.append("El lote no trae razas.")
    for raza in lote.razas:
        nombres = [archivo.nombre for archivo in raza.archivos]
        if ARCHIVO_FINAL not in nombres:
            problemas.append(f"«{raza.raza}» no trae «{ARCHIVO_FINAL}».")
        if not raza.foto.huella:
            problemas.append(f"«{raza.raza}» no trae la huella de su foto.")
    if not lote.modelos:
        problemas.append("El lote no declara sus modelos.")
    return problemas
