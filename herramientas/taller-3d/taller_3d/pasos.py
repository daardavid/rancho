"""Los cinco pasos del taller, de la foto al GLB final.

```
foto recortada → malla (TRELLIS.2) → esqueleto y piel (UniRig)
              → ajuste al esqueleto base de R-74 → texturas 1K y 2K → GLB final
```

Cada paso lee lo que dejó el anterior y escribe un archivo con nombre fijo
dentro de la carpeta de la raza. Así un corte de Colab no pierde lo que ya
salió: al volver, el paso que ya tiene su archivo se salta (`hecho`) y el que
estaba a medias se repite. Es la misma idea que los checkpoints de INC-017,
aplicada a archivos de un solo paso.

**Los comandos de instalación y de inferencia no se escriben como verdad.**
TRELLIS.2 y UniRig cambian seguido: sus repositorios mueven nombres de script,
de pesos y de opciones. Por eso aquí están los comandos tal como se conocían el
día en que se escribió esta tarea, marcados con su fecha, y el README dice que
se verifican contra el repositorio el día que se corra. Si un comando cambió, se
corrige ahí y no hay que tocar la lógica del taller.

Lo que sí es lógica del taller y no cambia con los modelos:

- el nombre y el orden de los archivos de cada paso;
- el ajuste al esqueleto base (renombrar huesos y dejar una sola raíz), que se
  hace en Python puro y se prueba sin GPU;
- la decisión de qué está hecho, qué falta y qué se puede publicar.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import time
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Final, Protocol

from .errores import PasoFallido
from .esqueleto import EsqueletoBase, mapear_huesos, renombrar_en_orden
from .glb import Documento, escribir_glb, leer_glb

#: Los archivos que deja cada paso, dentro de la carpeta de la raza.
ARCHIVO_MALLA: Final = "malla.glb"
ARCHIVO_ESQUELETO: Final = "esqueleto.glb"
ARCHIVO_AJUSTADO: Final = "ajustado.glb"
ARCHIVO_FINAL: Final = "vaca.glb"
ARCHIVO_REGISTRO: Final = "pasos.json"

#: Día en que se anotaron los comandos de abajo. Si se corren mucho después,
#: verifícalos contra el repositorio del modelo antes de confiar en ellos.
FECHA_DE_COMANDOS: Final = "2026-12-06"

#: Dónde se instalan los dos modelos dentro de la instalación cacheada.
CARPETA_TRELLIS: Final = "trellis"
CARPETA_UNIRIG: Final = "unirig"


@dataclass
class ResultadoDePaso:
    """Qué pasó en un paso: si dejó su archivo, cuánto tardó y qué dijo."""

    paso: str
    hecho: bool
    archivo: Path | None
    segundos: float = 0.0
    mensaje: str = ""
    #: `True` si se saltó porque ya estaba hecho de una sesión anterior.
    reutilizado: bool = False

    def como_json(self) -> dict[str, Any]:
        return {
            "paso": self.paso,
            "hecho": self.hecho,
            "archivo": None if self.archivo is None else self.archivo.name,
            "segundos": round(self.segundos, 3),
            "mensaje": self.mensaje,
            "reutilizado": self.reutilizado,
        }


class Motor(Protocol):
    """Lo que el taller le pide a los modelos. Se puede sustituir en las pruebas."""

    nombre: str

    def generar_malla(self, foto: Path, destino: Path, *, parametros: Any) -> None:
        """Foto recortada → GLB con materiales PBR (TRELLIS.2)."""

    def generar_esqueleto(self, malla: Path, destino: Path, *, parametros: Any) -> None:
        """Malla → GLB con esqueleto y pesos de piel (UniRig)."""

    def textura(self, glb: Path, destino: Path, *, resolucion: int) -> None:
        """Deja las texturas del GLB a la resolución pedida."""


@dataclass(frozen=True)
class ComandoExterno:
    """Un comando de shell que se corre tal cual, sin interpretarlo."""

    argumentos: tuple[str, ...]
    directorio: Path | None = None

    def correr(self, *, entorno: dict[str, str] | None = None) -> None:
        """Corre el comando y rompe con la salida si falla."""
        try:
            resultado = subprocess.run(  # noqa: S603 - argumentos fijos, sin shell
                list(self.argumentos),
                capture_output=True,
                cwd=str(self.directorio) if self.directorio is not None else None,
                env=entorno,
                text=True,
                timeout=None,
                check=False,
            )
        except FileNotFoundError as error:
            raise PasoFallido(
                f"No encontré «{self.argumentos[0]}». Instala el modelo con el cuaderno "
                "antes de correr el paso."
            ) from error
        if resultado.returncode != 0:
            cola = (resultado.stderr or resultado.stdout or "").strip().splitlines()[-12:]
            raise PasoFallido(
                f"«{self.argumentos[0]}» falló con código {resultado.returncode}. "
                "Últimas líneas:\n" + "\n".join(cola)
            )


@dataclass(frozen=True)
class MotorReal:
    """El motor de verdad: corre TRELLIS.2 y UniRig instalados en la caché.

    Los comandos son los que se conocían en `FECHA_DE_COMANDOS`. Verifícalos
    contra el repositorio de cada modelo el día que corras el taller: si cambió
    un nombre de script o de opción, se corrige aquí y queda anotado en la nota.
    """

    cache: Path
    python: str = sys.executable
    nombre: str = "TRELLIS.2 + UniRig"

    @property
    def trellis(self) -> Path:
        return self.cache / CARPETA_TRELLIS

    @property
    def unirig(self) -> Path:
        return self.cache / CARPETA_UNIRIG

    def _exigir_instalado(self, carpeta: Path, modelo: str) -> None:
        if not carpeta.is_dir():
            raise PasoFallido(
                f"No está {modelo} en «{carpeta}». Corre la celda de instalación del "
                "cuaderno (se guarda en Drive para no repetirla cada sesión)."
            )

    def generar_malla(self, foto: Path, destino: Path, *, parametros: Any) -> None:
        self._exigir_instalado(self.trellis, "TRELLIS.2")
        destino.parent.mkdir(parents=True, exist_ok=True)
        # Verificar contra el repo de TRELLIS.2 el día de la corrida.
        comando = ComandoExterno(
            (
                self.python,
                "example.py",
                "--image",
                str(foto),
                "--output",
                str(destino),
                "--seed",
                str(parametros.semilla),
                "--steps",
                str(parametros.pasos_de_malla),
                "--resolution",
                str(parametros.resolucion_de_malla),
            ),
            directorio=self.trellis,
        )
        comando.correr()
        if not destino.is_file():
            raise PasoFallido(
                f"TRELLIS.2 terminó sin dejar «{destino}». Revisa la salida del comando "
                "y confirma el nombre del archivo contra su repositorio."
            )

    def generar_esqueleto(self, malla: Path, destino: Path, *, parametros: Any) -> None:
        self._exigir_instalado(self.unirig, "UniRig")
        destino.parent.mkdir(parents=True, exist_ok=True)
        # Verificar contra el repo de UniRig el día de la corrida.
        comando = ComandoExterno(
            (
                self.python,
                "run.py",
                "--input",
                str(malla),
                "--output",
                str(destino),
                "--seed",
                str(parametros.semilla),
            ),
            directorio=self.unirig,
        )
        comando.correr()
        if not destino.is_file():
            raise PasoFallido(
                f"UniRig terminó sin dejar «{destino}». Confirma el nombre del archivo "
                "de salida contra su repositorio."
            )

    def textura(self, glb: Path, destino: Path, *, resolucion: int) -> None:
        reducir_imagenes(glb, destino, resolucion=resolucion)


def reducir_imagenes(glb: Path, destino: Path, *, resolucion: int) -> None:
    """Deja las imágenes dentro del GLB a la resolución pedida.

    Usa Pillow, que es la única dependencia extra del taller y se pide si no
    está. Las imágenes se vuelven a incrustar en el binario del GLB, así que el
    archivo final no depende de archivos sueltos.

    Lo importante: **se reconstruye el binario con todos sus `bufferView`**, no
    solo las imágenes. Las posiciones, los índices y los pesos de piel viven en
    los mismos `bufferView`; reescribir el bloque con solo las texturas dejaría
    una vaca sin malla.
    """
    try:
        from PIL import Image
    except ImportError as error:
        raise PasoFallido(
            "Para acomodar las texturas hace falta Pillow. Instálalo con "
            "`pip install pillow` (MIT-CMU, permite vender el producto) y vuelve a correr "
            "el paso. Si prefieres no instalarlo, copia el GLB tal cual y anótalo."
        ) from error

    documento = leer_glb(glb)
    imagenes = documento.json.get("images", [])
    vistas = documento.json.get("bufferViews", [])
    buffers = documento.json.get("buffers", [])
    if not imagenes or not vistas or not documento.binario:
        escribir_glb(documento, destino)
        return
    if len(buffers) > 1:
        # Un GLB con varios buffers puede traer sus datos fuera del bloque BIN.
        # Reescribirlo aquí sería adivinar; se deja tal cual.
        escribir_glb(documento, destino)
        return

    from io import BytesIO

    binario = documento.binario
    reemplazos: dict[int, bytes] = {}
    for indice, imagen in enumerate(imagenes):
        vista_indice = imagen.get("bufferView")
        if not isinstance(vista_indice, int) or not 0 <= vista_indice < len(vistas):
            continue
        vista = vistas[vista_indice]
        inicio = int(vista.get("byteOffset", 0))
        fin = inicio + int(vista.get("byteLength", 0))
        crudo = binario[inicio:fin]
        try:
            with Image.open(BytesIO(crudo)) as original:
                if max(original.size) <= resolucion:
                    continue
                copia = original.copy()
                copia.thumbnail((resolucion, resolucion), Image.LANCZOS)
                salida = BytesIO()
                copia.save(salida, format="PNG", optimize=True)
                reemplazos[vista_indice] = salida.getvalue()
        except Exception as error:
            raise PasoFallido(f"No pude leer la imagen {indice} del GLB: {error}") from error

    if not reemplazos:
        escribir_glb(documento, destino)
        return

    # Se reconstruye el bloque binario con **todos** los `bufferView`: los que
    # son imagen llevan su contenido nuevo y los demás (posiciones, índices,
    # pesos de piel) se copian como estaban. Reescribir solo las imágenes
    # dejaría una vaca sin malla.
    nuevo_binario = bytearray()
    for vista_indice, vista in enumerate(vistas):
        if vista_indice in reemplazos:
            contenido = reemplazos[vista_indice]
        else:
            inicio = int(vista.get("byteOffset", 0))
            fin = inicio + int(vista.get("byteLength", 0))
            contenido = binario[inicio:fin]
        nuevo_binario += b"\x00" * (-len(nuevo_binario) % 4)
        vista["byteOffset"] = len(nuevo_binario)
        vista["byteLength"] = len(contenido)
        nuevo_binario += contenido

    documento.json["bufferViews"] = vistas
    if len(buffers) == 1:
        buffers[0]["byteLength"] = len(nuevo_binario)
        documento.json["buffers"] = buffers
    escribir_glb(Documento(json=documento.json, binario=bytes(nuevo_binario)), destino)


def rig_simulado(esqueleto: EsqueletoBase) -> tuple[str, ...]:
    """Nombres con los que un rig de mentira imita a UniRig, uno por hueso base.

    Se toma el primer alias de cada hueso, así el rig simulado trae algo que el
    mapeo reconoce y una prueba puede recorrer la cadena completa sin GPU.
    """
    from .esqueleto import ALIAS_POR_DEFECTO  # import local: evita un ciclo

    return tuple(ALIAS_POR_DEFECTO[nombre][0] for nombre in esqueleto.nombres)


@dataclass(frozen=True)
class MotorSimulado:
    """Motor de mentira para probar el taller sin GPU, sin modelos y en segundos.

    Escribe un GLB mínimo y válido con los huesos que el taller espera encontrar,
    así el ajuste al esqueleto base y la publicación se prueban de verdad. Nunca
    se usa para una corrida real: el cuaderno pide el motor real.
    """

    nombre: str = "simulado"
    #: Nombres con los que imita a UniRig. Por omisión, los nombres crudos que
    #: un rig real podría traer; las pruebas pasan `rig_simulado(...)`.
    huesos: tuple[str, ...] = ()
    #: Cuántos segundos finge que tarda cada paso (0 para pruebas rapidísimas).
    segundos: float = 0.0

    def _esperar(self) -> None:
        if self.segundos > 0:
            time.sleep(self.segundos)

    def generar_malla(self, foto: Path, destino: Path, *, parametros: Any) -> None:
        if not foto.is_file():
            raise PasoFallido(f"No está la foto «{foto}».")
        self._esperar()
        escribir_glb(_glb_de_mentira(huesos=(), con_malla=True), destino)

    def generar_esqueleto(self, malla: Path, destino: Path, *, parametros: Any) -> None:
        leer_glb(malla)
        self._esperar()
        escribir_glb(_glb_de_mentira(huesos=self.huesos, con_malla=True), destino)

    def textura(self, glb: Path, destino: Path, *, resolucion: int) -> None:
        documento = leer_glb(glb)
        self._esperar()
        documento.json.setdefault("extras", {})["resolucionTextura"] = resolucion
        escribir_glb(documento, destino)


def _glb_de_mentira(*, huesos: Sequence[str], con_malla: bool) -> Documento:
    """Un GLB mínimo, válido, con la forma que deja UniRig.

    Los huesos se cuelgan en cadena: `raiz` es el nodo 0 y cada siguiente cuelga
    del anterior. Alcanza para probar el renombre, la raíz y el conteo de huesos.
    """
    nodos: list[dict[str, Any]] = []
    indices: list[int] = []
    for nombre in huesos:
        indices.append(len(nodos))
        nodo: dict[str, Any] = {"name": nombre}
        if len(indices) > 1:
            padre = indices[-2]
            nodos[padre].setdefault("children", []).append(len(nodos))
        nodos.append(nodo)
    documento: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "taller-3d simulado"},
        "scene": 0,
        "scenes": [{"nodes": [0] if nodos else []}],
        "nodes": nodos,
    }
    if con_malla:
        documento["meshes"] = [{"name": "cuerpo", "primitives": []}]
    if huesos:
        documento["skins"] = [{"joints": indices, "skeleton": indices[0]}]
    return Documento(json=documento, binario=b"")


@dataclass
class Pasos:
    """Corre los cinco pasos de una raza, saltando lo que ya está hecho."""

    motor: Motor
    esqueleto: EsqueletoBase
    alias: dict[str, tuple[str, ...]] = field(default_factory=dict)
    #: Si `True`, no se salta nada aunque el archivo exista.
    rehacer: bool = False

    def correr(
        self,
        *,
        raza: str,
        foto: Path,
        carpeta: Path,
        parametros: Any,
        resoluciones: Sequence[int],
    ) -> tuple[ResultadoDePaso, ...]:
        """Corre la cadena completa de una raza y devuelve lo que pasó en cada paso."""
        carpeta.mkdir(parents=True, exist_ok=True)
        resultados: list[ResultadoDePaso] = []

        malla = carpeta / ARCHIVO_MALLA
        resultados.append(
            self._paso(
                "malla",
                malla,
                lambda: self.motor.generar_malla(foto, malla, parametros=parametros),
            )
        )

        esqueleto = carpeta / ARCHIVO_ESQUELETO
        resultados.append(
            self._paso(
                "esqueleto",
                esqueleto,
                lambda: self.motor.generar_esqueleto(malla, esqueleto, parametros=parametros),
            )
        )

        ajustado = carpeta / ARCHIVO_AJUSTADO
        resultados.append(
            self._paso(
                "ajuste",
                ajustado,
                lambda: ajustar_al_esqueleto_base(
                    esqueleto, ajustado, esqueleto=self.esqueleto, alias=self.alias
                ),
            )
        )

        finales: list[Path] = []
        for resolucion in resoluciones:
            destino = carpeta / f"vaca-{resolucion // 1024}k.glb"
            resultados.append(
                self._paso(
                    "texturas",
                    destino,
                    lambda resolucion=resolucion, destino=destino: self.motor.textura(
                        ajustado, destino, resolucion=resolucion
                    ),
                    reutilizado_permitido=True,
                )
            )
            finales.append(destino)

        if finales:
            final = carpeta / ARCHIVO_FINAL
            resultados.append(self._paso("final", final, lambda: _elegir_final(finales, final)))

        return tuple(resultados)

    def _paso(
        self,
        nombre: str,
        archivo: Path,
        accion: Callable[[], None],
        *,
        reutilizado_permitido: bool = True,
    ) -> ResultadoDePaso:
        if not self.rehacer and reutilizado_permitido and archivo.is_file():
            return ResultadoDePaso(
                paso=nombre,
                hecho=True,
                archivo=archivo,
                mensaje=f"{archivo.name} ya estaba de una sesión anterior.",
                reutilizado=True,
            )
        inicio = time.monotonic()
        accion()
        segundos = time.monotonic() - inicio
        if not archivo.is_file():
            raise PasoFallido(f"El paso «{nombre}» terminó sin dejar «{archivo}».")
        return ResultadoDePaso(
            paso=nombre,
            hecho=True,
            archivo=archivo,
            segundos=segundos,
            mensaje=f"{archivo.name} listo.",
        )


def ajustar_al_esqueleto_base(
    origen: str | Path,
    destino: str | Path,
    *,
    esqueleto: EsqueletoBase,
    alias: dict[str, tuple[str, ...]] | None = None,
) -> Path:
    """Renombra los huesos del rig de UniRig a los del esqueleto base (R-74).

    Este es el paso que hace que todas las razas compartan esqueleto. Es Python
    puro sobre el JSON del GLB: no necesita GPU ni los modelos, y por eso se
    prueba en el CI.
    """
    documento = leer_glb(origen)
    if not documento.tiene_esqueleto():
        raise PasoFallido(
            f"«{origen}» no trae esqueleto. Corre el paso de esqueleto (UniRig) antes "
            "de ajustar, o revisa que UniRig haya horneado la piel."
        )
    mapeo = mapear_huesos(documento.nombres_de_huesos(), esqueleto=esqueleto, alias=alias)
    renombres = renombrar_en_orden(mapeo, esqueleto)
    ajustado = documento.renombrar(renombres).con_raiz(esqueleto.raiz.nombre)
    return escribir_glb(ajustado, destino)


def _resolucion_de(archivo: Path) -> int:
    """La resolución que anuncia un nombre como `vaca-2k.glb`."""
    import re

    hallado = re.search(r"-(\d+)k\.glb$", archivo.name)
    return int(hallado.group(1)) * 1024 if hallado is not None else 0


def _elegir_final(candidatos: Iterable[Path], destino: Path) -> None:
    """Copia como `vaca.glb` la textura más alta que salió bien.

    La vista pide un solo archivo; se queda con la de más resolución porque la
    de 1K se puede volver a bajar sin correr los modelos otra vez. La 1K también
    queda en la carpeta, por si la laptop de David no puede con 2K.
    """
    existentes = [candidato for candidato in candidatos if candidato.is_file()]
    if not existentes:
        raise PasoFallido("Ninguna resolución de textura salió bien: no hay GLB final.")
    elegido = max(existentes, key=_resolucion_de)
    shutil.copy2(elegido, destino)


def comandos_para_instalar() -> tuple[str, ...]:
    """Los comandos de instalación que el cuaderno muestra, con su fecha.

    No se corren solos: el cuaderno los imprime para que David los revise contra
    el repositorio del modelo antes de gastar unidades. Cambian seguido.
    """
    return (
        "# Anotados el "
        + FECHA_DE_COMANDOS
        + ". Verifícalos contra el repositorio el día que corras.",
        "git clone https://github.com/microsoft/TRELLIS.git " + CARPETA_TRELLIS,
        "git clone https://github.com/VAST-AI-Research/UniRig.git " + CARPETA_UNIRIG,
        "pip install -r " + CARPETA_TRELLIS + "/requirements.txt",
        "pip install -r " + CARPETA_UNIRIG + "/requirements.txt",
        "# Prohibido en este taller: SMAL, RMBG-2.0 y Hunyuan3D (ADR-023).",
    )
