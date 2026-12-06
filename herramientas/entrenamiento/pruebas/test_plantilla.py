"""El cuaderno de plantilla está bien armado y usa la base de verdad."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.checkpoint import ManejadorDeTanda
from rancho_entrenamiento.conjunto import inspeccionar_conjunto, inspeccionar_conjunto_real
from rancho_entrenamiento.reporte import BloqueDeMetricas, ReporteDeTanda
from rancho_entrenamiento.rutas import Disposicion
from rancho_entrenamiento.unidades import L4, estimar_unidades

AQUI = Path(__file__).resolve().parent.parent
CUADERNO = AQUI / "plantilla.ipynb"


class PlantillaTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)

    def test_el_cuaderno_es_json_de_colab_valido(self) -> None:
        cuaderno = json.loads(CUADERNO.read_text(encoding="utf-8"))

        self.assertEqual(cuaderno["nbformat"], 4)
        self.assertGreaterEqual(len(cuaderno["cells"]), 7)
        self.assertEqual(cuaderno["metadata"]["accelerator"], "GPU")
        self.assertEqual(cuaderno["metadata"]["colab"]["gpuType"], L4)

    def test_cada_celda_de_codigo_trae_su_fuente(self) -> None:
        cuaderno = json.loads(CUADERNO.read_text(encoding="utf-8"))
        codigo = [celda for celda in cuaderno["cells"] if celda["cell_type"] == "code"]

        self.assertGreaterEqual(len(codigo), 5)
        for celda in codigo:
            with self.subTest(fuente=celda["source"][:1]):
                self.assertTrue(celda["source"])
                self.assertIsInstance("".join(celda["source"]), str)

    def _texto_completo(self) -> str:
        """El fuente de todas las celdas junto, sin el escapado del JSON."""
        cuaderno = json.loads(CUADERNO.read_text(encoding="utf-8"))
        return "\n".join("".join(celda["source"]) for celda in cuaderno["cells"])

    def test_el_cuaderno_usa_las_piezas_de_la_base(self) -> None:
        texto = self._texto_completo()

        for pieza in (
            "abrir_sesion",
            "verificar_subida",
            "inspeccionar_conjunto",
            "estimar_unidades",
            "ManejadorDeTanda",
            "ReporteDeTanda",
            "publicar_modelo",
            "desconectar",
        ):
            with self.subTest(pieza=pieza):
                self.assertIn(pieza, texto)

    def test_el_cuaderno_no_usa_a100_por_omision(self) -> None:
        texto = self._texto_completo()

        self.assertIn('GPU_PEDIDA = "L4"', texto)
        self.assertIn("A100-40GB", texto, "el cuaderno debe explicar cuándo sí se pide")

    def test_el_cuaderno_desconecta_al_final(self) -> None:
        cuaderno = json.loads(CUADERNO.read_text(encoding="utf-8"))
        ultima = "".join(cuaderno["cells"][-1]["source"])

        self.assertIn("desconectar()", ultima)

    def test_la_secuencia_del_cuaderno_corre_con_la_base(self) -> None:
        """Lo que el cuaderno pide, la base lo puede hacer, sin GPU."""
        from .ayudas import escribir_conjunto

        raiz = Path(self._temporal.name)
        disposicion = Disposicion(raiz / "drive" / "RANCHO" / "entrenamiento")
        escribir_conjunto(disposicion.conjunto("sintetico-1"))

        conjunto = inspeccionar_conjunto(disposicion.conjunto("sintetico-1"))
        estimacion = estimar_unidades(L4, 2.0, margen=0.25)
        manejador = ManejadorDeTanda(
            disposicion.tanda("plantilla-0.1.0"), conjunto=conjunto.nombre, semilla=7
        )
        for epoca in range(1, 4):
            manejador.guardar(epoca, {"perdida": 1.0 / epoca})

        real = inspeccionar_conjunto_real(disposicion.conjunto_real("real"))
        self.assertFalse(real.disponible)

        reporte = ReporteDeTanda(
            tanda="plantilla-0.1.0",
            modelo_id="plantilla",
            version="0.1.0",
            gpu=L4,
            epocas=3,
            horas=2.0,
            unidades_estimadas=estimacion.unidades,
            sintetico=BloqueDeMetricas(conjunto="validacion-sintetica"),
        )
        ruta_json, _ = reporte.escribir(disposicion.resultados("plantilla-0.1.0"))

        self.assertTrue(ruta_json.is_file())
        self.assertTrue(
            ManejadorDeTanda(
                disposicion.tanda("plantilla-0.1.0"), conjunto=conjunto.nombre, semilla=7
            )
            .leer()
            .reanudando
        )


if __name__ == "__main__":
    unittest.main()
