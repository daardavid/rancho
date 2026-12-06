"""La CLI de la base: subir, verificar, inspeccionar y estimar sin GPU."""

from __future__ import annotations

import contextlib
import io
import os
import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.cli import main

from .ayudas import escribir_conjunto


class CliTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.unidad = self.raiz / "unidad"
        self.export = escribir_conjunto(self.raiz / "rancho" / "datos" / "sintetico-1")
        self._entorno_previo = os.environ.get("RANCHO_DRIVE")
        self.addCleanup(self._restaurar)

    def _restaurar(self) -> None:
        if self._entorno_previo is None:
            os.environ.pop("RANCHO_DRIVE", None)
        else:
            os.environ["RANCHO_DRIVE"] = self._entorno_previo

    def correr(self, *argumentos: str) -> tuple[int, str]:
        os.environ["RANCHO_DRIVE"] = str(self.unidad)
        salida = io.StringIO()
        errores = io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(errores):
            codigo = main(list(argumentos))
        return codigo, salida.getvalue() + errores.getvalue()

    def test_subir_y_verificar_el_mismo_conjunto(self) -> None:
        codigo, salida = self.correr(
            "subir", "--origen", str(self.export), "--nombre", "sintetico-1"
        )
        self.assertEqual(codigo, 0)
        self.assertIn("sintetico-1", salida)
        self.assertIn("cuadros", salida)

        codigo, salida = self.correr("ver", "--conjunto", "sintetico-1")
        self.assertEqual(codigo, 0)
        self.assertIn("cuadros", salida)

    def test_inspeccionar_no_copia_nada(self) -> None:
        codigo, salida = self.correr("inspeccionar", "--ruta", str(self.export))
        self.assertEqual(codigo, 0)
        self.assertIn("entrenamiento", salida)
        self.assertFalse(self.unidad.exists())

    def test_ver_avisa_si_falta_el_conjunto(self) -> None:
        codigo, salida = self.correr("ver", "--conjunto", "no-existe")
        self.assertEqual(codigo, 1)
        self.assertIn("Error", salida)

    def test_sin_fotos_reales_la_cli_no_falla(self) -> None:
        codigo, salida = self.correr("real")
        self.assertEqual(codigo, 0)
        self.assertIn("validacion-real", salida)

    def test_estima_unidades_de_una_tanda(self) -> None:
        codigo, salida = self.correr("unidades", "--horas", "4")
        self.assertEqual(codigo, 0)
        self.assertIn("6.4", salida)
        self.assertIn("L4", salida)

    def test_estimar_unidades_de_la_a100_de_80_da_rango(self) -> None:
        codigo, salida = self.correr("unidades", "--gpu", "A100-80GB", "--horas", "10")
        self.assertEqual(codigo, 0)
        self.assertIn("70.0 a 90.0", salida)

    def test_la_cli_arma_un_zip(self) -> None:
        codigo, salida = self.correr(
            "zip", "--origen", str(self.export), "--destino", str(self.raiz)
        )
        self.assertEqual(codigo, 0)
        self.assertIn("Zip listo", salida)
        self.assertTrue((self.raiz / "sintetico-1.zip").is_file())

    def test_gpu_sin_gpu_sale_con_error_uno_y_dice_que_usar(self) -> None:
        codigo, salida = self.correr("gpu")
        self.assertEqual(codigo, 1)
        self.assertIn("L4", salida)


if __name__ == "__main__":
    unittest.main()
