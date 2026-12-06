"""Leer y escribir GLB sin GPU.

Un GLB es un contenedor binario con un encabezado de 12 bytes y dos bloques: el
JSON de glTF y el binario. Aquí no se genera geometría: se **abre** el GLB que
devolvió TRELLIS.2, se le **cambia el nombre a los huesos** para que coincidan
con el esqueleto base de R-74 y se vuelve a **cerrar**. Nada de esto necesita
GPU, así que se prueba con un GLB de mentira.

Por qué se hace a mano y no con una librería: el taller ya arrastra dos modelos
pesados (TRELLIS.2 y UniRig) y su cadena de dependencias; meter otra para
renombrar nodos sería una dependencia más que puede romperse. El formato que se
toca aquí es estable y chico: cabecera, `nodes`, `meshes` y `skins`. Lo que no
se toca se copia tal cual, byte por byte.

Qué se conserva: cada nodo, malla, material, textura, `accessor` y `bufferView`
queda como estaba; solo cambian los campos `name` que se piden y, si hace falta,
la jerarquía de un esqueleto. Si el GLB trae algo que este módulo no entiende
(una versión distinta de 2, un bloque raro), rompe y dice qué encontró en vez de
escribir un archivo a medias.
"""

from __future__ import annotations

import json
import struct
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from .errores import GlbIlegible

#: Firma de un GLB: «glTF» en ASCII.
FIRMA: Final = b"glTF"
#: La única versión de glTF que este módulo entiende.
VERSION_GLTF: Final = 2
#: Tipo de bloque JSON, en ASCII («JSON»).
_BLOQUE_JSON: Final = 0x4E4F534A
#: Tipo de bloque binario, en ASCII («BIN\\0»).
_BLOQUE_BIN: Final = 0x004E4942


@dataclass(frozen=True)
class Documento:
    """El glTF de un GLB, con su binario aparte."""

    json: dict[str, Any]
    binario: bytes

    # -- lectura -------------------------------------------------------

    @property
    def nodos(self) -> list[dict[str, Any]]:
        return list(self.json.get("nodes", []))

    @property
    def mallas(self) -> list[dict[str, Any]]:
        return list(self.json.get("meshes", []))

    @property
    def pieles(self) -> list[dict[str, Any]]:
        return list(self.json.get("skins", []))

    def nombres_de_nodos(self) -> tuple[str, ...]:
        return tuple(str(nodo.get("name", "")) for nodo in self.nodos)

    def indices_de_huesos(self) -> tuple[int, ...]:
        """Los índices de nodo que son huesos de alguna piel.

        Si el GLB no trae `skins`, se devuelven los nodos que tienen hijos y no
        tienen malla: es la forma en que TRELLIS.2 y UniRig dejan el esqueleto
        cuando el rig todavía no se horneó.
        """
        huesos: list[int] = []
        for piel in self.pieles:
            for indice in piel.get("joints", []):
                if isinstance(indice, int) and indice not in huesos:
                    huesos.append(indice)
        if huesos:
            return tuple(huesos)
        return tuple(
            indice
            for indice, nodo in enumerate(self.nodos)
            if nodo.get("children") and "mesh" not in nodo
        )

    def nombres_de_huesos(self) -> tuple[str, ...]:
        """Los nombres de los huesos, en el orden del documento."""
        return tuple(
            str(self.nodos[indice].get("name", "")) for indice in self.indices_de_huesos()
        )

    def tiene_esqueleto(self) -> bool:
        """Dice si el GLB trae piel con pesos o, al menos, nodos de esqueleto."""
        if any(piel.get("joints") for piel in self.pieles):
            return True
        return bool(self.indices_de_huesos())

    # -- escritura -----------------------------------------------------

    def renombrar(self, mapa: Mapping[str, str]) -> Documento:
        """Devuelve una copia con los nodos renombrados según `mapa`.

        `mapa` va de nombre actual a nombre nuevo. Un nombre que no está en el
        mapa se queda igual: el GLB trae nodos que no son huesos (la malla, la
        raíz de la escena) y esos no se tocan.
        """
        nodos = [dict(nodo) for nodo in self.nodos]
        for nodo in nodos:
            actual = nodo.get("name")
            if isinstance(actual, str) and actual in mapa:
                nodo["name"] = mapa[actual]
        documento = dict(self.json)
        documento["nodes"] = nodos
        return Documento(json=documento, binario=self.binario)

    def con_raiz(self, nombre_raiz: str) -> Documento:
        """Deja el esqueleto colgando de un solo nodo con el nombre pedido.

        La vista espera una sola raíz (el hueso `raiz` del esqueleto base). Si el
        GLB ya tiene una, se renombra; si tiene varias, se rechaza, porque unir
        dos esqueletos en uno inventaría una jerarquía que no existe.
        """
        documento = dict(self.json)
        nodos = [dict(nodo) for nodo in self.nodos]
        raices = [
            indice
            for indice, nodo in enumerate(nodos)
            if not any(
                indice in (otro.get("children") or [])
                for otro in nodos
                if otro is not nodo
            )
        ]
        if len(raices) != 1:
            raise GlbIlegible(
                f"El GLB tiene {len(raices)} nodos sin padre; el esqueleto base necesita uno solo. "
                "Revisa lo que generó el paso de esqueleto."
            )
        nodos[raices[0]]["name"] = nombre_raiz
        documento["nodes"] = nodos
        return Documento(json=documento, binario=self.binario)

    def resumen(self) -> dict[str, Any]:
        """Lo que un reporte necesita saber del archivo, sin abrir sus binarios."""
        return {
            "nodos": len(self.nodos),
            "mallas": len(self.mallas),
            "pieles": len(self.pieles),
            "materiales": len(self.json.get("materials", [])),
            "imagenes": len(self.json.get("images", [])),
            "accessors": len(self.json.get("accessors", [])),
            "huesos": list(self.nombres_de_huesos()),
            "bytes_binario": len(self.binario),
        }


def leer_glb(ruta: str | Path) -> Documento:
    """Abre un GLB y devuelve su JSON y su binario.

    Rompe con un mensaje claro si el archivo no es un GLB, si la versión no es 2
    o si los bloques no cuadran con lo que dice la cabecera. Un GLB a medias es
    un archivo que se cortó al escribirse: no se intenta adivinar el resto.
    """
    archivo = Path(ruta)
    try:
        datos = archivo.read_bytes()
    except OSError as error:
        raise GlbIlegible(f"No pude leer «{archivo}»: {error}") from error

    if len(datos) < 12:
        raise GlbIlegible(f"«{archivo}» mide {len(datos)} bytes: no alcanza para un encabezado GLB.")
    firma, version, longitud = struct.unpack_from("<4sII", datos, 0)
    if firma != FIRMA:
        raise GlbIlegible(
            f"«{archivo}» no es un GLB: empieza con {firma!r} y no con «glTF». "
            "Si es un .gltf, conviértelo a .glb antes de pasarlo al taller."
        )
    if version != VERSION_GLTF:
        raise GlbIlegible(
            f"«{archivo}» es glTF versión {version}; este taller entiende solo la 2."
        )
    if longitud != len(datos):
        raise GlbIlegible(
            f"«{archivo}» dice medir {longitud} bytes y mide {len(datos)}: "
            "el archivo se cortó o se pegó a otro."
        )

    posicion = 12
    json_crudo: bytes | None = None
    binario = b""
    while posicion + 8 <= len(datos):
        longitud_bloque, tipo = struct.unpack_from("<II", datos, posicion)
        posicion += 8
        fin = posicion + longitud_bloque
        if fin > len(datos):
            raise GlbIlegible(
                f"«{archivo}» tiene un bloque de {longitud_bloque} bytes que se sale del archivo."
            )
        contenido = datos[posicion:fin]
        posicion = fin
        if tipo == _BLOQUE_JSON and json_crudo is None:
            json_crudo = contenido
        elif tipo == _BLOQUE_BIN and binario == b"":
            binario = contenido

    if json_crudo is None:
        raise GlbIlegible(f"«{archivo}» no trae bloque JSON: no es un glTF válido.")
    try:
        documento = json.loads(json_crudo.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise GlbIlegible(f"El JSON de «{archivo}» no se puede leer: {error}") from error
    if not isinstance(documento, dict):
        raise GlbIlegible(f"El JSON de «{archivo}» no es un objeto de glTF.")
    if documento.get("asset", {}).get("version") not in (None, "2.0"):
        raise GlbIlegible(
            f"«{archivo}» declara glTF {documento.get('asset', {}).get('version')}; "
            "este taller entiende solo la 2.0."
        )
    return Documento(json=documento, binario=_sin_relleno(documento, binario))


def _sin_relleno(documento: Mapping[str, Any], binario: bytes) -> bytes:
    """Quita el relleno del bloque binario para que la ida y vuelta sea exacta.

    El GLB rellena el bloque `BIN` a múltiplos de 4 bytes y ese relleno entra en
    la longitud del bloque, pero **no** en `buffers[0].byteLength`. Si no se
    recorta, escribir y volver a leer el mismo GLB lo haría crecer en cada
    vuelta. Cuando no hay `buffers` declarados nadie referencia el binario y se
    descarta; si lo hay, manda lo que diga `byteLength`.
    """
    if binario == b"":
        return b""
    buffers = documento.get("buffers", [])
    if isinstance(buffers, list) and buffers and isinstance(buffers[0], dict):
        declarado = buffers[0].get("byteLength")
        if isinstance(declarado, int) and 0 <= declarado <= len(binario):
            return binario[:declarado]
    return binario


def escribir_glb(documento: Documento, ruta: str | Path) -> Path:
    """Escribe el documento como GLB, con reemplazo atómico.

    Se escribe a un archivo `.parte` y se renombra al final: si Colab se corta a
    la mitad, en la carpeta de salidas no queda un GLB roto con el nombre bueno.
    """
    destino = Path(ruta)
    destino.parent.mkdir(parents=True, exist_ok=True)

    texto = json.dumps(documento.json, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    texto += b" " * (-len(texto) % 4)
    bloques = struct.pack("<II", len(texto), _BLOQUE_JSON) + texto
    if documento.binario:
        binario = documento.binario + b"\x00" * (-len(documento.binario) % 4)
        bloques += struct.pack("<II", len(binario), _BLOQUE_BIN) + binario

    longitud_total = 12 + len(bloques)
    contenido = struct.pack("<4sII", FIRMA, VERSION_GLTF, longitud_total) + bloques

    temporal = destino.with_suffix(destino.suffix + ".parte")
    temporal.write_bytes(contenido)
    temporal.replace(destino)
    return destino


def huesos_que_faltan(
    nombres_del_glb: Iterable[str],
    requeridos: Sequence[str],
) -> tuple[str, ...]:
    """Los huesos requeridos que no aparecen en el GLB. Vacío = está completo.

    La comparación ignora mayúsculas y signos: un rig puede escribir `Hips` o
    `hips` y es el mismo hueso.
    """
    from .esqueleto import _clave  # import local: evita un ciclo de importación

    presentes = {_clave(nombre) for nombre in nombres_del_glb}
    return tuple(nombre for nombre in requeridos if _clave(nombre) not in presentes)
