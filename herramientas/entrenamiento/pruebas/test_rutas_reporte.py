"""Rutas en Drive, licencias y el reporte con lo sintético y lo real separados."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.conjunto import inspeccionar_conjunto_real
from rancho_entrenamiento.errores import LicenciaNoPermitida, NombreInvalido
from rancho_entrenamiento.licencias import (
    es_licencia_permitida,
    exigir_licencia_permitida,
)
from rancho_entrenamiento.publicacion import Metricas
from rancho_entrenamiento.reporte import BloqueDeMetricas, ReporteDeTanda, bloque_real
from rancho_entrenamiento.rutas import (
    CARPETA_ENTRENAMIENTO,
    CARPETA_RAIZ_EN_DRIVE,
    Disposicion,
    nombre_valido,
    raiz_de_drive,
)

from .ayudas import escribir_conjunto


class RutasTest(unittest.TestCase):
    def test_la_raiz_por_omision_es_la_de_colab(self) -> None:
        raiz = raiz_de_drive(None, entorno={})

        self.assertEqual(
            raiz.as_posix(),
            f"/content/drive/MyDrive/{CARPETA_RAIZ_EN_DRIVE}/{CARPETA_ENTRENAMIENTO}",
        )

    def test_rancho_drive_gana_para_probar_sin_drive(self) -> None:
        raiz = raiz_de_drive(None, entorno={"RANCHO_DRIVE": "C:/tmp/rancho"})
        self.assertEqual(raiz.as_posix(), "C:/tmp/rancho/RANCHO/entrenamiento")

    def test_un_rancho_drive_vacio_se_ignora(self) -> None:
        raiz = raiz_de_drive("C:/tmp/unidad", entorno={"RANCHO_DRIVE": "   "})
        self.assertEqual(raiz.as_posix(), "C:/tmp/unidad/RANCHO/entrenamiento")

    def test_la_disposicion_arma_las_carpetas_de_una_tanda(self) -> None:
        disposicion = Disposicion(Path("/raiz"))

        self.assertEqual(disposicion.conjunto("sintetico-1").as_posix(), "/raiz/datos/sintetico-1")
        self.assertEqual(
            disposicion.checkpoints("lector").as_posix(),
            "/raiz/tandas/lector/checkpoints",
        )
        self.assertEqual(
            disposicion.resultados("lector").as_posix(),
            "/raiz/tandas/lector/resultados",
        )
        self.assertEqual(
            disposicion.modelo("lector-aretes", "0.1.0").as_posix(),
            "/raiz/modelos/lector-aretes-0.1.0",
        )
        self.assertEqual(disposicion.conjunto_real("real").as_posix(), "/raiz/validacion-real/real")

    def test_un_nombre_con_rutas_se_rechaza(self) -> None:
        for malo in ("../fuera", "a/b", "..", "", "  "):
            with self.subTest(nombre=malo), self.assertRaises(NombreInvalido):
                nombre_valido(malo)

    def test_un_nombre_razonable_pasa(self) -> None:
        self.assertEqual(nombre_valido("lector-aretes"), "lector-aretes")
        self.assertEqual(nombre_valido("0.1.0"), "0.1.0")
        self.assertEqual(nombre_valido("v2_final"), "v2_final")


class LicenciasTest(unittest.TestCase):
    def test_las_permitidas_pasan_con_sus_variantes_de_escritura(self) -> None:
        permitidas = (
            "MIT",
            "Apache-2.0",
            "Apache 2.0",
            "BSD",
            "BSD-3-Clause",
            "ISC",
            "CC0-1.0",
            "CC-BY",
            "CC BY 4.0",
        )
        for licencia in permitidas:
            with self.subTest(licencia=licencia):
                self.assertTrue(es_licencia_permitida(licencia))

    def test_agpl_gpl_y_no_comercial_se_rechazan(self) -> None:
        prohibidas = (
            "AGPL-3.0",
            "GPL-3.0",
            "CC-BY-NC-4.0",
            "NonCommercial",
            "CC-BY-4.0-Research",
        )
        for licencia in prohibidas:
            with self.subTest(licencia=licencia):
                self.assertFalse(es_licencia_permitida(licencia))

    def test_el_error_dice_por_que_y_cuales_si(self) -> None:
        with self.assertRaises(LicenciaNoPermitida) as capturado:
            exigir_licencia_permitida("AGPL-3.0", de_que="el modelo «YOLOv8»")

        mensaje = str(capturado.exception)
        self.assertIn("YOLOv8", mensaje)
        self.assertIn("AGPL", mensaje)
        self.assertIn("MIT", mensaje)


class ReporteTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)

    def reporte(self) -> ReporteDeTanda:
        return ReporteDeTanda(
            tanda="lector-aretes-0.1.0",
            modelo_id="lector-aretes",
            version="0.1.0",
            gpu="L4",
            epocas=8,
            horas=2.5,
            unidades_estimadas=4.0,
            sintetico=BloqueDeMetricas(
                conjunto="validacion-sintetica",
                metricas=(
                    Metricas(
                        conjunto="validacion-sintetica",
                        valores={"exactitud_arete": 0.94, "no_encontrados": 12},
                        supuestos=("Sin lodo real en el conjunto.",),
                    ),
                ),
            ),
        )

    def test_sin_fotos_reales_el_reporte_dice_que_solo_mide_sintetico(self) -> None:
        markdown = self.reporte().como_markdown()

        self.assertIn("Contra el conjunto sintético apartado", markdown)
        self.assertIn("no dice cómo va a funcionar en un rancho", markdown)

    def test_los_supuestos_van_a_la_vista_junto_al_numero(self) -> None:
        markdown = self.reporte().como_markdown()
        self.assertIn("Supuesto: Sin lodo real en el conjunto.", markdown)

    def test_con_fotos_reales_se_reportan_en_su_propio_bloque(self) -> None:
        real = escribir_conjunto(
            self.raiz / "validacion-real" / "real", nombre="real", imagenes_por_lado=2
        )
        conjunto_real = inspeccionar_conjunto_real(real)
        reporte = ReporteDeTanda(
            tanda="lector-aretes-0.1.0",
            modelo_id="lector-aretes",
            version="0.1.0",
            gpu="L4",
            epocas=8,
            horas=2.5,
            unidades_estimadas=4.0,
            sintetico=self.reporte().sintetico,
            real=bloque_real(
                conjunto_real,
                [Metricas(conjunto="fotos-reales", valores={"exactitud_arete": 0.61})],
            ),
        )

        markdown = reporte.como_markdown()
        datos = reporte.como_json()

        self.assertIn("fotos-reales", markdown)
        self.assertIn("no se promedia con el sintético", markdown)
        self.assertEqual(datos["real"]["conjunto"], "real")
        self.assertEqual(datos["sintetico"]["conjunto"], "validacion-sintetica")
        self.assertNotEqual(datos["real"]["metricas"], datos["sintetico"]["metricas"])

    def test_sin_fotos_reales_no_hay_bloque_real(self) -> None:
        conjunto_real = inspeccionar_conjunto_real(self.raiz / "no-existe")

        self.assertIsNone(bloque_real(conjunto_real, [Metricas(conjunto="real", valores={"x": 1})]))

    def test_escribe_json_y_markdown_en_resultados(self) -> None:
        ruta_json, ruta_md = self.reporte().escribir(self.raiz / "tandas" / "t" / "resultados")

        self.assertTrue(ruta_json.is_file())
        self.assertTrue(ruta_md.is_file())
        datos = json.loads(ruta_json.read_text(encoding="utf-8"))
        self.assertEqual(datos["modelo"]["id"], "lector-aretes")
        self.assertAlmostEqual(datos["unidades_estimadas"], 4.0)
        self.assertEqual(datos["gpu"], "L4")


if __name__ == "__main__":
    unittest.main()
