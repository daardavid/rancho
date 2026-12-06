"""La base común de los cuadernos de entrenamiento de RANCHO (INC-017).

Un cuaderno de Colab se corta sin avisar y la unidad de cómputo se cobra
mientras la sesión vive. Esta base junta lo que todos los cuadernos de R-89 en
adelante necesitan para no perder trabajo y no gastar de más:

- `rutas`: dónde vive cada cosa en Drive.
- `checkpoint`: guardar y reanudar la tanda donde se quedó.
- `unidades`: la GPU que tocó y lo que cuesta la hora.
- `conjunto`: leer el export de R-87 sin inventar su forma.
- `subida`: llevar ese export a Drive.
- `publicacion`: dejar el modelo final listo para `RANCHO_RECURSOS`.
- `reporte`: sintético y real separados, con los supuestos a la vista.
- `licencias`: lo que sí se puede usar (ADR-020, ADR-025).

Nada de esto importa `apps/api/src` ni `apps/simulador/src`. Es Python puro, se
prueba sin GPU con `python -m unittest` y no es parte de los workspaces de npm.
"""

from __future__ import annotations

from .checkpoint import EstadoDeReanudacion, ManejadorDeTanda
from .conjunto import Conjunto, Lado, inspeccionar_conjunto, inspeccionar_conjunto_real
from .errores import ErrorDeEntrenamiento
from .licencias import es_licencia_permitida, exigir_licencia_permitida
from .publicacion import DatosUsados, Metricas, ModeloBase, publicar_modelo
from .reporte import BloqueDeMetricas, ReporteDeTanda
from .rutas import Disposicion, raiz_de_drive
from .sesion import Sesion, abrir_sesion, desconectar
from .subida import ResumenSubida, preparar_zip, subir_conjunto, verificar_subida
from .unidades import (
    GPU_POR_OMISION,
    EstimacionUnidades,
    Gpu,
    estimar_unidades,
    gpu_actual,
    verificar_gpu,
)

__all__ = [
    "GPU_POR_OMISION",
    "BloqueDeMetricas",
    "Conjunto",
    "DatosUsados",
    "Disposicion",
    "ErrorDeEntrenamiento",
    "EstadoDeReanudacion",
    "EstimacionUnidades",
    "Gpu",
    "Lado",
    "ManejadorDeTanda",
    "Metricas",
    "ModeloBase",
    "ReporteDeTanda",
    "ResumenSubida",
    "Sesion",
    "abrir_sesion",
    "desconectar",
    "es_licencia_permitida",
    "estimar_unidades",
    "exigir_licencia_permitida",
    "gpu_actual",
    "inspeccionar_conjunto",
    "inspeccionar_conjunto_real",
    "preparar_zip",
    "publicar_modelo",
    "raiz_de_drive",
    "subir_conjunto",
    "verificar_gpu",
    "verificar_subida",
]
