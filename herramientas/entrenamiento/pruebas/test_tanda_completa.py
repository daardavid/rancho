"""Una tanda completa de mentira: sin GPU y sin conjunto real, nada falla.

Es el criterio de terminado de R-88 junto, en un solo recorrido: reanudar
desde un checkpoint, estimar unidades, escribir el manifiesto y no fallar por
no tener fotos reales.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.checkpoint import ManejadorDeTanda
from rancho_entrenamiento.conjunto import (
    inspeccionar_conjunto,
    inspeccionar_conjunto_real,
)
from rancho_entrenamiento.publicacion import (
    DatosUsados,
    Metricas,
    ModeloBase,
    publicar_modelo,
)
from rancho_entrenamiento.reporte import BloqueDeMetricas, ReporteDeTanda, bloque_real
from rancho_entrenamiento.rutas import Disposicion
from rancho_entrenamiento.subida import subir_conjunto, verificar_subida
from rancho_entrenamiento.unidades import L4, estimar_unidades

from .ayudas import escribir_conjunto, escribir_modelo_diminuto


class TandaCompletaTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.disposicion = Disposicion(self.raiz / "drive" / "RANCHO" / "entrenamiento")

    def test_una_tanda_sin_gpu_y_sin_fotos_reales_llega_al_manifiesto(self) -> None:
        # 1. El export de R-87 existe en la laptop y se sube a Drive.
        export = escribir_conjunto(self.raiz / "rancho" / "datos" / "sintetico-1")
        resumen = subir_conjunto(export, self.disposicion, nombre="sintetico-1")
        self.assertTrue(resumen.completa)

        # 2. El cuaderno arranca: revisa la subida y lee el conjunto.
        verificar_subida(self.disposicion, "sintetico-1")
        conjunto = inspeccionar_conjunto(self.disposicion.conjunto("sintetico-1"))
        self.assertEqual(conjunto.imagenes_totales(), 6)

        # 3. Estima lo que va a gastar antes de entrenar.
        estimacion = estimar_unidades(L4, 2.0)
        self.assertAlmostEqual(estimacion.unidades, 3.2)

        # 4. «Entrena» dos épocas y se corta la sesión.
        manejador = ManejadorDeTanda(
            self.disposicion.tanda("lector-aretes"), conjunto=conjunto.nombre, semilla=7
        )
        manejador.registrar("inicio", gpu="L4")
        manejador.guardar(1, {"perdida": 0.9})
        manejador.guardar(2, {"perdida": 0.7})

        # 5. La siguiente sesión reanuda desde donde quedó.
        estado = ManejadorDeTanda(
            self.disposicion.tanda("lector-aretes"), conjunto=conjunto.nombre, semilla=7
        ).leer()
        self.assertTrue(estado.reanudando)
        self.assertEqual(estado.siguiente_epoca, 3)

        # 6. Termina y publica el modelo con su manifiesto.
        modelo = escribir_modelo_diminuto(self.raiz / "salida")
        publicacion = publicar_modelo(
            origen=modelo,
            destino=self.disposicion.modelo("lector-aretes", "0.1.0"),
            modelo_id="lector-aretes",
            version="0.1.0",
            modelo_base=ModeloBase(nombre="RT-DETR", licencia="Apache-2.0"),
            datos=DatosUsados(
                conjunto=conjunto.nombre,
                semilla=7,
                lados={clave: lado.cuantas_imagenes for clave, lado in conjunto.lados.items()},
                huella=conjunto.huella_de_datos(),
            ),
            metricas=[
                Metricas(
                    conjunto="validacion-sintetica",
                    valores={"exactitud_arete": 0.91},
                    supuestos=("El conjunto sintético no trae lodo real.",),
                )
            ],
            gpu="L4",
            unidades_gastadas=estimacion.unidades,
        )
        manifiesto = json.loads(publicacion.manifiesto.read_text(encoding="utf-8"))
        self.assertEqual(manifiesto["modelo"]["datos"]["semilla"], 7)
        self.assertIn("huella", manifiesto["modelo"]["datos"])

        # 7. El reporte se escribe sin fotos reales y no falla por eso.
        real = inspeccionar_conjunto_real(self.disposicion.conjunto_real("real"))
        self.assertFalse(real.disponible)
        reporte = ReporteDeTanda(
            tanda="lector-aretes-0.1.0",
            modelo_id="lector-aretes",
            version="0.1.0",
            gpu="L4",
            epocas=4,
            horas=2.0,
            unidades_estimadas=estimacion.unidades,
            sintetico=BloqueDeMetricas(
                conjunto="validacion-sintetica",
                metricas=(
                    Metricas(
                        conjunto="validacion-sintetica",
                        valores={"exactitud_arete": 0.91},
                    ),
                ),
            ),
            real=bloque_real(real, [Metricas(conjunto="real", valores={"x": 1})]),
        )
        ruta_json, ruta_md = reporte.escribir(self.disposicion.resultados("lector-aretes"))
        self.assertTrue(ruta_json.is_file())
        self.assertTrue(ruta_md.is_file())
        self.assertNotIn("real", reporte.como_json())
        self.assertIn("sintéticos", ruta_md.read_text(encoding="utf-8"))

        # 8. La tanda quedó registrada en Drive para poder contarla después.
        eventos = manejador.leer_registro()
        self.assertEqual(eventos[0]["evento"], "inicio")

    def test_el_mismo_recorrido_con_fotos_reales_las_reporta_aparte(self) -> None:
        export = escribir_conjunto(self.raiz / "rancho" / "datos" / "sintetico-1")
        subir_conjunto(export, self.disposicion, nombre="sintetico-1")
        real_export = escribir_conjunto(
            self.raiz / "rancho" / "reales" / "real", nombre="real", imagenes_por_lado=1
        )
        subir_conjunto(real_export, self.disposicion, nombre="real", real=True)

        real = inspeccionar_conjunto_real(self.disposicion.conjunto_real("real"))

        self.assertTrue(real.disponible)
        bloque = bloque_real(real, [Metricas(conjunto="fotos", valores={"x": 0.5})])
        self.assertIsNotNone(bloque)
        assert bloque is not None
        self.assertEqual(bloque.conjunto, "real")


if __name__ == "__main__":
    unittest.main()
