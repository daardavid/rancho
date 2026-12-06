"""Las razas del taller y la foto de cada una.

La lista de razas **sale del motor**, no se inventa aquí: se lee de
`apps/simulador/src/escenario/esquema.ts` (`RAZAS`), que es la lista que la
jornada sabe dibujar y que R-83 ya usa. Si alguien agrega una raza allá, el
taller la acepta sin tocar código; si alguien escribe una raza que el motor no
conoce, la configuración se rechaza.

Cada raza del taller lleva:

- la **foto recortada** de la que sale la malla: ruta local, licencia, autor y
  página de origen. Las fotos no entran a git (ADR-020); en Drive viven en
  `fotos/` y en la laptop en `RANCHO_RECURSOS/fotos/`.
- los **parámetros** de generación propios de la raza, si hacen falta: la pista
  de la foto, la condición corporal de la malla de referencia y los tamaños de
  textura.

Una raza **sin foto declarada** no es un error: es una raza pendiente. Se
reporta como pendiente y el taller no la inventa. Lo que sí es un error es una
foto a medias (licencia no permitida, falta el autor, archivo que no existe).

Todo lo que se valida aquí se prueba sin GPU, con datos falsos.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Final

from .errores import ConfiguracionInvalida, FotoFaltante
from .licencias import exigir_licencia_permitida, exigir_modelo_permitido

#: El esquema del motor: la lista de razas que la jornada sabe dibujar (R-83).
RUTA_RAZAS_DEL_MOTOR: Final = (
    Path(__file__).resolve().parents[3] / "apps" / "simulador" / "src" / "escenario" / "esquema.ts"
)

#: Nombre del archivo de configuración del taller.
NOMBRE_CONFIGURACION: Final = "configuracion.json"

#: Versión del formato de la configuración.
VERSION_CONFIGURACION: Final = 1

#: Resoluciones de textura que pide INC-015 (para la laptop de David, sin NVIDIA).
RESOLUCIONES_TEXTURA: Final = (1024, 2048)

#: Pasos del taller, en orden. Cada uno escribe un archivo y el siguiente lo lee.
PASOS: Final = (
    "malla",
    "esqueleto",
    "ajuste",
    "texturas",
    "final",
)

_PATRON_RAZA = re.compile(r"^[a-z][a-z0-9-]*$")
_BLOQUE_RAZAS = re.compile(r"export const RAZAS\s*=\s*\[(.*?)\]\s*as const", re.DOTALL)


def razas_del_motor(ruta: str | Path | None = None) -> tuple[str, ...]:
    """Las razas que el motor conoce, leídas de su esquema.

    Rompe si el archivo no está o cambió de forma: una lista de razas inventada
    produciría vacas que la jornada no sabe dibujar.
    """
    archivo = Path(ruta) if ruta is not None else RUTA_RAZAS_DEL_MOTOR
    try:
        texto = archivo.read_text(encoding="utf-8")
    except OSError as error:
        raise ConfiguracionInvalida(
            f"No pude leer las razas del motor en «{archivo}»: {error}. "
            "El taller necesita el repo de RANCHO a la mano."
        ) from error
    bloque = _BLOQUE_RAZAS.search(texto)
    if bloque is None:
        raise ConfiguracionInvalida(
            f"«{archivo}» no tiene un bloque `RAZAS = [...] as const`. "
            "Alguien cambió el esquema del escenario: revisa R-83."
        )
    razas = tuple(re.findall(r"'([^']+)'", bloque.group(1)))
    if not razas:
        raise ConfiguracionInvalida(f"En «{archivo}» no encontré ni una raza.")
    return razas


@dataclass(frozen=True)
class Foto:
    """La foto recortada de la que sale una raza.

    `ruta` es relativa a la carpeta de fotos del taller (Drive o
    `RANCHO_RECURSOS`), nunca absoluta y nunca dentro de git. `pagina` es de
    dónde salió, para poder volver a verificarla y para la atribución.
    """

    ruta: str
    licencia: str
    autor: str
    pagina: str

    def __post_init__(self) -> None:
        for campo, valor in (
            ("ruta", self.ruta),
            ("autor", self.autor),
            ("pagina", self.pagina),
        ):
            if not isinstance(valor, str) or valor.strip() == "":
                raise FotoFaltante(f"La foto «{self.ruta or '(sin ruta)'}» no declara {campo}.")
        exigir_licencia_permitida(self.licencia, de_que=f"la foto «{self.ruta}»")
        ruta = Path(self.ruta)
        # En Windows `/home/x.png` no cuenta como absoluta, y la foto tiene que
        # funcionar igual en Colab y en la laptop. Se rechaza a mano.
        if (
            ruta.is_absolute()
            or self.ruta.startswith(("/", "\\"))
            or re.match(r"^[A-Za-z]:", self.ruta)
            or ".." in ruta.parts
        ):
            raise FotoFaltante(
                f"La ruta «{self.ruta}» no puede ser absoluta ni llevar «..»: va dentro "
                "de la carpeta de fotos del taller."
            )
        if not re.match(r"^https?://", self.pagina.strip(), re.IGNORECASE):
            raise FotoFaltante(
                f"La página de origen de «{self.ruta}» tiene que ser una URL http(s), "
                f"no «{self.pagina}»."
            )

    def como_json(self) -> dict[str, str]:
        return {
            "ruta": self.ruta,
            "licencia": self.licencia,
            "autor": self.autor,
            "pagina": self.pagina,
        }

    def existe_en(self, carpeta_fotos: str | Path) -> Path | None:
        """La ruta completa de la foto si está en la carpeta de fotos."""
        candidata = Path(carpeta_fotos) / self.ruta
        return candidata if candidata.is_file() else None


@dataclass(frozen=True)
class RazaDelTaller:
    """Una raza que el taller puede generar, con su foto y sus parámetros."""

    raza: str
    foto: Foto | None = None
    #: Qué se le pide a la foto, para cuando David todavía no la tiene.
    pista_de_foto: str = ""
    #: Días de generación de esta raza: entra al resumen de la tanda (R-80).
    intentos: int = 1
    #: Resoluciones de textura que se generan para esta raza.
    texturas: tuple[int, ...] = RESOLUCIONES_TEXTURA

    def __post_init__(self) -> None:
        if not _PATRON_RAZA.match(self.raza):
            raise ConfiguracionInvalida(
                f"«{self.raza}» no sirve como nombre de raza: minúsculas, números y guiones."
            )
        if self.intentos < 1:
            raise ConfiguracionInvalida(f"La raza «{self.raza}» pide {self.intentos} intentos.")
        if not self.texturas:
            raise ConfiguracionInvalida(f"La raza «{self.raza}» no pide ninguna textura.")
        for resolucion in self.texturas:
            if resolucion not in RESOLUCIONES_TEXTURA:
                permitidas = ", ".join(str(valor) for valor in RESOLUCIONES_TEXTURA)
                raise ConfiguracionInvalida(
                    f"La raza «{self.raza}» pide textura de {resolucion}; "
                    f"INC-015 solo pide {permitidas}."
                )

    @property
    def pendiente(self) -> bool:
        """`True` si todavía no tiene foto: se reporta y no se inventa."""
        return self.foto is None

    def como_json(self) -> dict[str, object]:
        return {
            "raza": self.raza,
            "foto": None if self.foto is None else self.foto.como_json(),
            "pista_de_foto": self.pista_de_foto,
            "intentos": self.intentos,
            "texturas": list(self.texturas),
        }


@dataclass(frozen=True)
class ParametrosDelTaller:
    """Los parámetros que no son de una raza sino de la corrida."""

    #: Modelo de malla: solo TRELLIS.2 (MIT). Se valida el nombre (ADR-023).
    modelo_malla: str = "TRELLIS.2"
    #: Modelo de esqueleto: solo UniRig (MIT).
    modelo_esqueleto: str = "UniRig"
    #: Pasos de difusión de TRELLIS.2. Más pasos, mejor malla y más tiempo.
    pasos_de_malla: int = 30
    #: Resolución de la malla que se le pide a TRELLIS.2.
    resolucion_de_malla: int = 512
    #: Semilla: misma foto y misma semilla dan la misma malla.
    semilla: int = 7
    #: Fuerza de la condición corporal que se aplica como morph target.
    condicion_corporal: float = 0.5
    #: Qué tanto se ajusta la malla al esqueleto base, de 0 a 1.
    ajuste_al_esqueleto: float = 1.0

    def __post_init__(self) -> None:
        exigir_modelo_permitido(self.modelo_malla, de_que="El modelo de malla")
        exigir_modelo_permitido(self.modelo_esqueleto, de_que="El modelo de esqueleto")
        if self.pasos_de_malla < 1:
            raise ConfiguracionInvalida("Los pasos de malla tienen que ser al menos 1.")
        if self.resolucion_de_malla < 128:
            raise ConfiguracionInvalida("La resolución de malla por debajo de 128 no sirve.")
        if not 0.0 <= self.condicion_corporal <= 1.0:
            raise ConfiguracionInvalida("La condición corporal va de 0 (flaca) a 1 (gorda).")
        if not 0.0 <= self.ajuste_al_esqueleto <= 1.0:
            raise ConfiguracionInvalida("El ajuste al esqueleto va de 0 a 1.")

    def como_json(self) -> dict[str, object]:
        return {
            "modelo_malla": self.modelo_malla,
            "modelo_esqueleto": self.modelo_esqueleto,
            "pasos_de_malla": self.pasos_de_malla,
            "resolucion_de_malla": self.resolucion_de_malla,
            "semilla": self.semilla,
            "condicion_corporal": self.condicion_corporal,
            "ajuste_al_esqueleto": self.ajuste_al_esqueleto,
        }


@dataclass(frozen=True)
class Configuracion:
    """La configuración completa del taller: razas, parámetros y alias de huesos."""

    razas: tuple[RazaDelTaller, ...]
    parametros: ParametrosDelTaller = field(default_factory=ParametrosDelTaller)
    #: Alias extra de huesos de UniRig → esqueleto base (R-74).
    mapeo_huesos: Mapping[str, Sequence[str]] = field(default_factory=dict)
    #: Versión de las vacas que salen de esta configuración (`vacas-<versión>`).
    version: str = "0.1.0"

    def __post_init__(self) -> None:
        if not self.razas:
            raise ConfiguracionInvalida("La configuración no trae ni una raza.")
        nombres = [raza.raza for raza in self.razas]
        repetidas = sorted({nombre for nombre in nombres if nombres.count(nombre) > 1})
        if repetidas:
            raise ConfiguracionInvalida("Razas repetidas: " + ", ".join(repetidas) + ".")
        if not re.match(r"^[A-Za-z0-9][A-Za-z0-9._-]*$", self.version):
            raise ConfiguracionInvalida(
                f"La versión «{self.version}» no sirve como carpeta: letras, números, "
                "punto, guion o guion bajo."
            )

    @property
    def pendientes(self) -> tuple[RazaDelTaller, ...]:
        """Las razas que todavía no tienen foto."""
        return tuple(raza for raza in self.razas if raza.pendiente)

    @property
    def listas(self) -> tuple[RazaDelTaller, ...]:
        """Las razas que sí se pueden generar en esta corrida."""
        return tuple(raza for raza in self.razas if not raza.pendiente)

    def raza(self, nombre: str) -> RazaDelTaller:
        for raza in self.razas:
            if raza.raza == nombre:
                return raza
        raise ConfiguracionInvalida(f"La configuración no tiene la raza «{nombre}».")

    def como_json(self) -> dict[str, object]:
        return {
            "version": VERSION_CONFIGURACION,
            "version_vacas": self.version,
            "parametros": self.parametros.como_json(),
            "mapeo_huesos": {nombre: list(valores) for nombre, valores in self.mapeo_huesos.items()},
            "razas": [raza.como_json() for raza in self.razas],
        }


def _texto(datos: Mapping[str, object], campo: str, *, defecto: str = "") -> str:
    valor = datos.get(campo, defecto)
    if valor is None:
        return defecto
    if not isinstance(valor, str):
        raise ConfiguracionInvalida(f"«{campo}» tiene que ser texto, no {type(valor).__name__}.")
    return valor


def _entero(datos: Mapping[str, object], campo: str, *, defecto: int) -> int:
    valor = datos.get(campo, defecto)
    if isinstance(valor, bool) or not isinstance(valor, int):
        raise ConfiguracionInvalida(f"«{campo}» tiene que ser un entero.")
    return valor


def _numero(datos: Mapping[str, object], campo: str, *, defecto: float) -> float:
    valor = datos.get(campo, defecto)
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        raise ConfiguracionInvalida(f"«{campo}» tiene que ser un número.")
    return float(valor)


def leer_foto(datos: object, *, raza: str) -> Foto | None:
    """Lee la foto de una raza. `null` es una raza pendiente, no un error."""
    if datos is None:
        return None
    if not isinstance(datos, Mapping):
        raise ConfiguracionInvalida(f"La foto de «{raza}» tiene que ser un objeto o null.")
    return Foto(
        ruta=_texto(datos, "ruta"),
        licencia=_texto(datos, "licencia"),
        autor=_texto(datos, "autor"),
        pagina=_texto(datos, "pagina"),
    )


def leer_raza(
    datos: object,
    *,
    razas_del_motor: Sequence[str] | None = None,
) -> RazaDelTaller:
    """Lee una raza de la configuración y la valida contra el motor."""
    if not isinstance(datos, Mapping):
        raise ConfiguracionInvalida("Cada raza de la configuración tiene que ser un objeto.")
    nombre = _texto(datos, "raza")
    conocidas = tuple(razas_del_motor) if razas_del_motor is not None else razas_del_motor_cache()
    if nombre not in conocidas:
        raise ConfiguracionInvalida(
            f"La raza «{nombre}» no está en el motor. Razas que la jornada dibuja: "
            + ", ".join(conocidas)
            + "."
        )
    texturas_crudas = datos.get("texturas", list(RESOLUCIONES_TEXTURA))
    if not isinstance(texturas_crudas, Sequence) or isinstance(texturas_crudas, (str, bytes)):
        raise ConfiguracionInvalida(f"Las texturas de «{nombre}» tienen que ser una lista.")
    texturas = tuple(
        valor if isinstance(valor, int) and not isinstance(valor, bool) else -1
        for valor in texturas_crudas
    )
    return RazaDelTaller(
        raza=nombre,
        foto=leer_foto(datos.get("foto"), raza=nombre),
        pista_de_foto=_texto(datos, "pista_de_foto"),
        intentos=_entero(datos, "intentos", defecto=1),
        texturas=texturas,
    )


_CACHE_RAZAS: tuple[str, ...] | None = None


def razas_del_motor_cache() -> tuple[str, ...]:
    """Las razas del motor, leídas una sola vez por proceso."""
    global _CACHE_RAZAS  # noqa: PLW0603 - una caché chiquita y explícita
    if _CACHE_RAZAS is None:
        _CACHE_RAZAS = razas_del_motor()
    return _CACHE_RAZAS


def leer_configuracion(
    datos: object,
    *,
    razas_conocidas: Sequence[str] | None = None,
) -> Configuracion:
    """Valida un objeto de configuración ya leído de JSON."""
    if not isinstance(datos, Mapping):
        raise ConfiguracionInvalida("La configuración tiene que ser un objeto JSON.")
    version = datos.get("version", VERSION_CONFIGURACION)
    if version != VERSION_CONFIGURACION:
        raise ConfiguracionInvalida(
            f"La configuración es de la versión {version!r}; este taller lee la "
            f"{VERSION_CONFIGURACION}. Si viene de otro lado, migra el archivo."
        )

    razas_crudas = datos.get("razas")
    if not isinstance(razas_crudas, Sequence) or isinstance(razas_crudas, (str, bytes)):
        raise ConfiguracionInvalida("La configuración tiene que traer una lista `razas`.")
    razas = tuple(
        leer_raza(raza, razas_del_motor=razas_conocidas) for raza in razas_crudas
    )

    parametros_crudos = datos.get("parametros", {})
    if not isinstance(parametros_crudos, Mapping):
        raise ConfiguracionInvalida("«parametros» tiene que ser un objeto.")
    parametros = ParametrosDelTaller(
        modelo_malla=_texto(parametros_crudos, "modelo_malla", defecto="TRELLIS.2"),
        modelo_esqueleto=_texto(parametros_crudos, "modelo_esqueleto", defecto="UniRig"),
        pasos_de_malla=_entero(parametros_crudos, "pasos_de_malla", defecto=30),
        resolucion_de_malla=_entero(parametros_crudos, "resolucion_de_malla", defecto=512),
        semilla=_entero(parametros_crudos, "semilla", defecto=7),
        condicion_corporal=_numero(parametros_crudos, "condicion_corporal", defecto=0.5),
        ajuste_al_esqueleto=_numero(parametros_crudos, "ajuste_al_esqueleto", defecto=1.0),
    )

    mapeo_crudo = datos.get("mapeo_huesos", {})
    if not isinstance(mapeo_crudo, Mapping):
        raise ConfiguracionInvalida("«mapeo_huesos» tiene que ser un objeto.")
    mapeo: dict[str, tuple[str, ...]] = {}
    for hueso, alias in mapeo_crudo.items():
        if not isinstance(hueso, str):
            raise ConfiguracionInvalida("Los nombres de hueso de «mapeo_huesos» tienen que ser texto.")
        if isinstance(alias, str):
            mapeo[hueso] = (alias,)
        elif isinstance(alias, Sequence):
            mapeo[hueso] = tuple(str(valor) for valor in alias)
        else:
            raise ConfiguracionInvalida(
                f"Los alias de «{hueso}» tienen que ser una lista de nombres."
            )

    return Configuracion(
        razas=razas,
        parametros=parametros,
        mapeo_huesos=mapeo,
        version=_texto(datos, "version_vacas", defecto="0.1.0"),
    )


def cargar_configuracion(
    ruta: str | Path,
    *,
    razas_conocidas: Sequence[str] | None = None,
) -> Configuracion:
    """Lee y valida `configuracion.json` del taller."""
    archivo = Path(ruta)
    try:
        texto = archivo.read_text(encoding="utf-8")
    except OSError as error:
        raise ConfiguracionInvalida(f"No pude leer «{archivo}»: {error}") from error
    try:
        datos = json.loads(texto)
    except json.JSONDecodeError as error:
        raise ConfiguracionInvalida(f"«{archivo}» no es JSON válido: {error}") from error
    return leer_configuracion(datos, razas_conocidas=razas_conocidas)
