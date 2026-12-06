"""El taller de vacas de RANCHO (R-75, INC-015, ADR-023).

Una herramienta que David corre en Google Colab, por tandas, para generar vacas
realistas por raza a partir de una foto recortada. Vive fuera de los workspaces
de npm y no entra al producto: lo que produce va a `RANCHO_RECURSOS`, nunca a
git.

Los pasos, todos sobre un GLB que se puede inspeccionar sin GPU:

1. **malla** — foto recortada → GLB con materiales PBR (TRELLIS.2, MIT).
2. **esqueleto** — malla → esqueleto y pesos de piel (UniRig, MIT).
3. **ajuste** — renombrar los huesos al esqueleto base común de R-74.
4. **texturas** — 1K y 2K, para que la vista corra en la laptop de David.
5. **final** — el GLB que carga la jornada.

Módulos:

- `rutas`: dónde vive cada cosa en Drive y en `RANCHO_RECURSOS`.
- `configuracion`: las razas, sus fotos y los parámetros, validados.
- `licencias`: qué licencias y qué modelos se pueden usar.
- `esqueleto`: el esqueleto base de R-74 y el mapeo de huesos de UniRig.
- `glb`: leer, renombrar y escribir GLB sin GPU.
- `gpu`: qué GPU tocó y si alcanza para el taller.
- `pasos`: los cinco pasos, con su archivo de salida.
- `manifiesto`: dejar el lote en `RANCHO_RECURSOS` con licencia y huella.
- `taller`: correr un lote y publicarlo.

Nada de esto importa `apps/api/src` ni `apps/simulador/src`: es Python puro, se
prueba sin GPU con `python -m unittest` y no es parte de los workspaces de npm.
"""

from __future__ import annotations

from .configuracion import (
    NOMBRE_CONFIGURACION,
    PASOS,
    RESOLUCIONES_TEXTURA,
    Configuracion,
    Foto,
    ParametrosDelTaller,
    RazaDelTaller,
    cargar_configuracion,
    leer_configuracion,
    razas_del_motor,
)
from .errores import ErrorDelTaller
from .esqueleto import (
    ALIAS_POR_DEFECTO,
    EsqueletoBase,
    Hueso,
    MapeoDeHuesos,
    leer_esqueleto_base,
    mapear_huesos,
    mapeo_completo,
    renombrar_en_orden,
)
from .glb import Documento, escribir_glb, leer_glb
from .gpu import (
    Gpu,
    desconectar,
    describir_gpu,
    gpu_actual,
    verificar_gpu,
)
from .licencias import (
    LICENCIAS_PERMITIDAS,
    MODELOS_DEL_TALLER,
    MODELOS_PROHIBIDOS,
    es_licencia_permitida,
    exigir_licencia_permitida,
    exigir_modelo_permitido,
    licencia_de_modelo,
    papel_de_modelo,
)
from .manifiesto import (
    ArchivoDelLote,
    FotoUsada,
    Lote,
    Publicacion,
    RazaPublicada,
    huella_sha256,
    publicar_lote,
)
from .pasos import (
    Motor,
    MotorReal,
    MotorSimulado,
    Pasos,
    ResultadoDePaso,
    ajustar_al_esqueleto_base,
    comandos_para_instalar,
    rig_simulado,
)
from .rutas import Disposicion, raiz_de_drive, raiz_de_recursos
from .taller import (
    RazaCorrida,
    ResultadoDeLote,
    armar_lote,
    correr_lote,
    publicar,
    resultado_de_salidas,
    revisar_salidas,
)

__all__ = [
    "ALIAS_POR_DEFECTO",
    "LICENCIAS_PERMITIDAS",
    "MODELOS_DEL_TALLER",
    "MODELOS_PROHIBIDOS",
    "NOMBRE_CONFIGURACION",
    "PASOS",
    "RESOLUCIONES_TEXTURA",
    "ArchivoDelLote",
    "Configuracion",
    "Disposicion",
    "Documento",
    "ErrorDelTaller",
    "EsqueletoBase",
    "Foto",
    "FotoUsada",
    "Gpu",
    "Hueso",
    "Lote",
    "MapeoDeHuesos",
    "Motor",
    "MotorReal",
    "MotorSimulado",
    "ParametrosDelTaller",
    "Pasos",
    "Publicacion",
    "RazaCorrida",
    "RazaDelTaller",
    "RazaPublicada",
    "ResultadoDeLote",
    "ResultadoDePaso",
    "ajustar_al_esqueleto_base",
    "armar_lote",
    "cargar_configuracion",
    "comandos_para_instalar",
    "correr_lote",
    "desconectar",
    "describir_gpu",
    "es_licencia_permitida",
    "escribir_glb",
    "exigir_licencia_permitida",
    "exigir_modelo_permitido",
    "gpu_actual",
    "huella_sha256",
    "leer_configuracion",
    "leer_esqueleto_base",
    "leer_glb",
    "licencia_de_modelo",
    "mapear_huesos",
    "mapeo_completo",
    "papel_de_modelo",
    "publicar",
    "publicar_lote",
    "raiz_de_drive",
    "raiz_de_recursos",
    "razas_del_motor",
    "renombrar_en_orden",
    "resultado_de_salidas",
    "revisar_salidas",
    "rig_simulado",
    "verificar_gpu",
]
