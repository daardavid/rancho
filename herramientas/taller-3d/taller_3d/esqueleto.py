"""El esqueleto base de R-74 y cómo se mapea a él lo que devuelve UniRig.

El esqueleto base **no se copia aquí**: se lee de
`apps/simulador/src/vista/vaca/esqueleto.ts`, que es el archivo que manda
(R-74). Si alguien agrega o renombra un hueso allá, el taller se entera solo y
una prueba lo dice, en vez de generar vacas con un esqueleto que la vista no
sabe mover.

Qué hace este módulo:

1. Lee el esqueleto base del TypeScript (nombres, jerarquía y posiciones de
   reposo, en metros).
2. Revisa que sea un esqueleto válido: una sola raíz, padres que existen y
   ninguna cadena que se persiga a sí misma.
3. Mapea los nombres que trae UniRig a los nombres del esqueleto base.

Sobre el mapeo: UniRig no publica un juego de nombres fijo para cuadrúpedos y
los rigs que salen cambian de nombre entre versiones del modelo. Por eso el
mapeo es una **tabla de alias** declarada aquí y ampliable desde
`configuracion.json`, y no una suposición escondida en el código. La regla es
estricta: si un hueso del esqueleto base se queda sin hueso de origen, el paso
falla y dice cuál falta. Una vaca a la que le falta una pata en el esqueleto no
se publica a medias.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from .errores import MapeoIncompleto

#: El archivo que manda: el esqueleto base de la vista (R-74).
RUTA_ESQUELETO_DE_LA_VISTA: Final = (
    Path(__file__).resolve().parents[3]
    / "apps"
    / "simulador"
    / "src"
    / "vista"
    / "vaca"
    / "esqueleto.ts"
)


@dataclass(frozen=True)
class Hueso:
    """Un hueso del esqueleto base, como lo declara la vista."""

    nombre: str
    padre: str | None
    #: Posición respecto al padre, en metros, con la vaca mirando hacia +X.
    posicion: tuple[float, float, float]


@dataclass(frozen=True)
class EsqueletoBase:
    """El esqueleto completo de la vaca de la vista."""

    huesos: tuple[Hueso, ...]
    #: Alto de la cruz de la vaca de referencia, en metros.
    alto_de_referencia_m: float

    @property
    def nombres(self) -> tuple[str, ...]:
        return tuple(hueso.nombre for hueso in self.huesos)

    def hueso(self, nombre: str) -> Hueso:
        for hueso in self.huesos:
            if hueso.nombre == nombre:
                return hueso
        raise KeyError(nombre)

    @property
    def raiz(self) -> Hueso:
        raices = [hueso for hueso in self.huesos if hueso.padre is None]
        if len(raices) != 1:
            raise MapeoIncompleto(
                f"El esqueleto base tiene {len(raices)} huesos sin padre; tiene que tener uno."
            )
        return raices[0]

    def posiciones_de_reposito(self) -> dict[str, tuple[float, float, float]]:
        """Posición de cada hueso en el espacio de la vaca, sumando a sus padres."""
        posiciones: dict[str, tuple[float, float, float]] = {}
        for hueso in self.huesos:
            base = (0.0, 0.0, 0.0) if hueso.padre is None else posiciones[hueso.padre]
            posiciones[hueso.nombre] = (
                base[0] + hueso.posicion[0],
                base[1] + hueso.posicion[1],
                base[2] + hueso.posicion[2],
            )
        return posiciones

    def problemas(self) -> tuple[str, ...]:
        """Qué está mal en el esqueleto. Lista vacía = se puede usar."""
        problemas: list[str] = []
        vistos: set[str] = set()
        por_nombre = {hueso.nombre: hueso for hueso in self.huesos}
        for hueso in self.huesos:
            if hueso.nombre in vistos:
                problemas.append(f"El hueso «{hueso.nombre}» aparece dos veces.")
            vistos.add(hueso.nombre)

        raices = [hueso for hueso in self.huesos if hueso.padre is None]
        if len(raices) != 1:
            problemas.append(
                f"Tiene {len(raices)} huesos sin padre; tiene que tener exactamente uno."
            )

        for hueso in self.huesos:
            if hueso.padre is None:
                continue
            if hueso.padre not in vistos:
                problemas.append(f"«{hueso.nombre}» cuelga de «{hueso.padre}», que no existe.")
                continue
            actual: str | None = hueso.padre
            pasos = 0
            while actual is not None and pasos <= len(self.huesos):
                if actual == hueso.nombre:
                    problemas.append(f"«{hueso.nombre}» cuelga de sí mismo.")
                    break
                actual = por_nombre[actual].padre if actual in por_nombre else None
                pasos += 1
        return tuple(problemas)

    def validar(self) -> EsqueletoBase:
        problemas = self.problemas()
        if problemas:
            raise MapeoIncompleto(
                "El esqueleto base de la vista no se puede usar: " + "; ".join(problemas)
            )
        return self


_BLOQUE_ESQUELETO = re.compile(
    r"export const ESQUELETO_BASE[^=]*=\s*\[(.*?)\]\s*as const", re.DOTALL
)
_HUESO = re.compile(
    r"nombre:\s*'([^']+)',\s*"
    r"padre:\s*(null|'([^']+)'),\s*"
    r"posicion:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]"
)
_ALTO = re.compile(r"export const ALTO_DE_REFERENCIA_M\s*=\s*([\d.]+)")


def leer_esqueleto_base(ruta: str | Path | None = None) -> EsqueletoBase:
    """Lee el esqueleto base del archivo de la vista.

    Rompe con un mensaje claro si el archivo no está o si cambió de forma: es
    preferible a generar vacas con un esqueleto inventado.
    """
    archivo = Path(ruta) if ruta is not None else RUTA_ESQUELETO_DE_LA_VISTA
    try:
        texto = archivo.read_text(encoding="utf-8")
    except OSError as error:
        raise MapeoIncompleto(
            f"No pude leer el esqueleto base en «{archivo}»: {error}. "
            "El taller necesita el repo de RANCHO a la mano (R-74)."
        ) from error

    bloque = _BLOQUE_ESQUELETO.search(texto)
    if bloque is None:
        raise MapeoIncompleto(
            f"«{archivo}» no tiene un bloque `ESQUELETO_BASE = [...] as const`. "
            "Alguien cambió el esqueleto de la vista: revisa R-74 antes de correr el taller."
        )

    huesos = tuple(
        Hueso(
            nombre=hallado.group(1),
            padre=hallado.group(3),
            posicion=(
                float(hallado.group(4)),
                float(hallado.group(5)),
                float(hallado.group(6)),
            ),
        )
        for hallado in _HUESO.finditer(bloque.group(1))
    )
    if not huesos:
        raise MapeoIncompleto(
            f"En «{archivo}» no encontré ni un hueso con nombre, padre y posición."
        )

    alto = _ALTO.search(texto)
    if alto is None:
        raise MapeoIncompleto(
            f"«{archivo}» no declara `ALTO_DE_REFERENCIA_M`. El taller no sabría a qué "
            "tamaño llevar la malla que genera la IA."
        )

    return EsqueletoBase(huesos=huesos, alto_de_referencia_m=float(alto.group(1))).validar()


def _clave(nombre: str) -> str:
    """Forma en la que se comparan los nombres: sin mayúsculas, espacios ni signos."""
    return re.sub(r"[\s._-]+", "", nombre.strip().lower())


def _sin_repetir(alias: Iterable[str]) -> tuple[str, ...]:
    """Quita los alias que se repiten al normalizarlos, conservando el orden.

    `.L`, `_l` y `-l` son el mismo nombre al comparar; dejar los tres haría la
    tabla ilegible y una prueba creería que hay un choque donde no lo hay.
    """
    vistos: set[str] = set()
    limpios: list[str] = []
    for candidato in alias:
        clave = _clave(candidato)
        if clave in vistos:
            continue
        vistos.add(clave)
        limpios.append(candidato)
    return tuple(limpios)


#: Los huesos de las cuatro patas, con sus dos ejes: delantera/trasera y lado.
PATAS: Final = (
    ("delantera-izq", "delantera", "izq"),
    ("delantera-der", "delantera", "der"),
    ("trasera-izq", "trasera", "izq"),
    ("trasera-der", "trasera", "der"),
)


def _alias_de_pata() -> dict[str, tuple[str, ...]]:
    """Los alias de cada articulación, para las cuatro patas.

    UniRig nombra los rigs con el estilo de Blender (`.L` / `.R`), con el de
    Mixamo (`Left` / `Right`) o con guiones bajos, y las versiones del modelo han
    usado nombres distintos. Se aceptan las tres formas.

    Dos detalles que importan:

    - **Las cuatro pezuñas son distintas.** Muchos rigs humanos reutilizan
      `foot.L` y `hoof.L` para la pata que sea, pero aquí las cuatro pezuñas
      tienen que ser cuatro huesos separados: una vaca a la que se le juntan dos
      pezuñas cojea al caminar. Por eso las traseras llevan marcador propio
      (`backhoof.L`, `hoof_back.L`) y las delanteras se quedan con el nombre
      corto.
    - **El orden es de preferencia.** Se toma el primer alias que exista en el
      rig, así que el más específico va primero.
    """
    alias: dict[str, tuple[str, ...]] = {}
    sufijos = {
        "izq": (".l", "_l", "-l", "left", ".izq"),
        "der": (".r", "_r", "-r", "right", ".der"),
    }
    for nombre, delantera_trasera, lado in PATAS:
        s = sufijos[lado]
        if delantera_trasera == "delantera":
            huesos = {
                "pata": ("upper_arm", "upperarm", "shoulder", "frontupperleg", "frontleg"),
                "media": ("forearm", "lowerarm", "foreleg", "frontlowerleg"),
                "cana": ("hand", "cannon", "metacarpus"),
                "pezuna": ("hoof", "toe", "fronttoe", "finger"),
            }
            media = f"codo-{nombre}"
        else:
            huesos = {
                "pata": ("thigh", "upleg", "upperleg", "rearupperleg", "rearleg"),
                "media": ("shin", "calf", "lowerleg", "gaskin", "rearlowerleg"),
                "cana": ("backcannon", "shank", "metatarsus", "backfoot"),
                "pezuna": ("backhoof", "hoofback", "backtoe", "toeback", "heel"),
            }
            media = f"rodilla-{nombre}"
        for clave, bases in huesos.items():
            if clave == "pata":
                destino = f"pata-{nombre}"
            elif clave == "media":
                destino = media
            else:
                destino = f"{clave}-{nombre}"
            alias[destino] = _sin_repetir(f"{base}{sufijo}" for base in bases for sufijo in s)
    return alias


#: Alias con los que se reconoce cada hueso del esqueleto base en un rig de UniRig.
#:
#: Es una tabla de partida, no una verdad: se amplía con `mapeo_huesos` en
#: `configuracion.json` cuando el modelo devuelva nombres que no están aquí. La
#: comparación ignora mayúsculas, espacios, guiones y puntos.
#:
#: La tabla es **disjunta**: ningún alias aparece en dos huesos. Si un nombre
#: cae en dos huesos, no hay forma de saber cuál es y el mapeo lo rechaza antes
#: de generar una vaca con dos miembros cruzados.
ALIAS_POR_DEFECTO: Final[dict[str, tuple[str, ...]]] = {
    "raiz": ("root", "armature", "master"),
    "pelvis": ("hips", "pelvis", "hip"),
    # El lomo y la cruz son dos tramos distintos: `spine` sin número es el
    # primero (lomo) y lo numerado es la cruz, que es como lo escriben Blender y
    # Mixamo.
    "columna-lumbar": ("spine", "spine01", "abdomen"),
    "columna-toracica": ("chest", "spine02", "spine001", "spine1", "thorax"),
    "cuello": ("neck", "neck01", "neck1"),
    "cabeza": ("head", "skull"),
    "mandibula": ("jaw", "chin", "mandible"),
    "cola-1": ("tail", "tail01", "tail1"),
    "cola-2": ("tail02", "tail2", "tailmid"),
    "cola-3": ("tail03", "tail3", "tailtip"),
    **_alias_de_pata(),
}


def mapeo_completo(
    esqueleto: EsqueletoBase | None = None,
    alias: Mapping[str, Sequence[str]] | None = None,
) -> dict[str, tuple[str, ...]]:
    """La tabla de alias, revisada contra el esqueleto base.

    Devuelve un diccionario de hueso base a alias. Rompe si falta un hueso del
    esqueleto o si un alias apunta a un hueso que no existe.
    """
    base = (esqueleto or leer_esqueleto_base()).validar()
    tabla = dict(ALIAS_POR_DEFECTO)
    if alias is not None:
        tabla.update({nombre: tuple(valores) for nombre, valores in alias.items()})

    desconocidos = sorted(set(tabla) - set(base.nombres))
    if desconocidos:
        raise MapeoIncompleto(
            "El mapeo nombra huesos que el esqueleto base no tiene: "
            + ", ".join(f"«{nombre}»" for nombre in desconocidos)
            + ". Revisa `mapeo_huesos` en configuracion.json contra R-74."
        )

    faltantes = [nombre for nombre in base.nombres if not tuple(tabla.get(nombre, ()))]
    if faltantes:
        raise MapeoIncompleto(
            "El mapeo no sabe de dónde sacar "
            + ", ".join(f"«{nombre}»" for nombre in faltantes)
            + ". Agrega sus nombres en `mapeo_huesos` de configuracion.json."
        )

    # La tabla tiene que ser disjunta: un nombre del rig que pueda ser dos huesos
    # del esqueleto base no dice cuál es, y adivinar cruzaría dos miembros.
    dueno: dict[str, str] = {}
    for nombre in base.nombres:
        for candidato in tabla[nombre]:
            clave = _clave(candidato)
            if clave in dueno and dueno[clave] != nombre:
                raise MapeoIncompleto(
                    f"«{candidato}» sirve para «{dueno[clave]}» y para «{nombre}»: el mapeo "
                    "tiene que ser disjunto. Ajusta `mapeo_huesos` en configuracion.json."
                )
            dueno[clave] = nombre

    return {nombre: tuple(tabla[nombre]) for nombre in base.nombres}


@dataclass(frozen=True)
class MapeoDeHuesos:
    """Qué hueso del rig de UniRig se convierte en qué hueso del esqueleto base."""

    #: Hueso base → nombre del hueso en el rig que trajo UniRig.
    por_hueso_base: Mapping[str, str]

    def nombre_base(self, nombre_del_rig: str) -> str | None:
        """El hueso base al que corresponde un nombre del rig, si corresponde a alguno."""
        for base, origen in self.por_hueso_base.items():
            if origen == nombre_del_rig:
                return base
        return None

    @property
    def huesos_sin_mapear(self) -> tuple[str, ...]:
        """Los huesos base que se quedaron sin origen. Vacío = mapeo completo."""
        return tuple(nombre for nombre, origen in self.por_hueso_base.items() if origen == "")


def mapear_huesos(
    nombres_del_rig: Iterable[str],
    *,
    esqueleto: EsqueletoBase | None = None,
    alias: Mapping[str, Sequence[str]] | None = None,
) -> MapeoDeHuesos:
    """Asigna a cada hueso base el hueso del rig de UniRig que le toca.

    Es estricto a propósito: si dos huesos base pelean por el mismo hueso del
    rig, o si un hueso base se queda sin origen, rompe y dice cuáles. Publicar
    una vaca a la que le falta una pezuña se vería como un error de la vista y
    no como un hueco del taller.
    """
    base = (esqueleto or leer_esqueleto_base()).validar()
    tabla = mapeo_completo(base, alias)

    disponibles: dict[str, str] = {}
    for nombre in nombres_del_rig:
        disponibles.setdefault(_clave(nombre), nombre)

    asignado: dict[str, str] = {}
    usados: dict[str, str] = {}
    faltantes: list[str] = []
    for hueso in base.huesos:
        encontrado = ""
        for candidato in tabla[hueso.nombre]:
            original = disponibles.get(_clave(candidato))
            if original is None:
                continue
            if original in usados and usados[original] != hueso.nombre:
                raise MapeoIncompleto(
                    f"«{original}» del rig tendría que ser «{hueso.nombre}» y también "
                    f"«{usados[original]}». Ajusta `mapeo_huesos` en configuracion.json."
                )
            encontrado = original
            usados[original] = hueso.nombre
            break
        if encontrado == "":
            faltantes.append(hueso.nombre)
        asignado[hueso.nombre] = encontrado

    if faltantes:
        raise MapeoIncompleto(
            "El rig que devolvió UniRig no trae hueso para "
            + ", ".join(f"«{nombre}»" for nombre in faltantes)
            + f". El rig trae: {', '.join(sorted(nombres_del_rig)) or '(nada)'}. "
            "Agrega sus nombres en `mapeo_huesos` de configuracion.json."
        )
    return MapeoDeHuesos(por_hueso_base=asignado)


def renombrar_en_orden(
    mapeo: MapeoDeHuesos,
    esqueleto: EsqueletoBase | None = None,
) -> dict[str, str]:
    """El mapeo al revés, listo para renombrar nodos de un GLB (rig → base)."""
    base = (esqueleto or leer_esqueleto_base()).validar()
    return {mapeo.por_hueso_base[nombre]: nombre for nombre in base.nombres}
