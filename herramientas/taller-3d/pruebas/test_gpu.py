"""La GPU que tocó: L4 o A100 sirven, una T4 no.

El taller se niega a correr en una GPU que no alcanza **antes** de gastar
unidades de cómputo, y no depende de la G4 de 96 GB (ADR-023).
"""

from __future__ import annotations

import unittest

from taller_3d.errores import GpuNoApta
from taller_3d.gpu import (
    A100_40,
    A100_80,
    GPU_POR_OMISION,
    GPUS_QUE_SIRVEN,
    Gpu,
    describir_gpu,
    verificar_gpu,
)


class GpuTest(unittest.TestCase):
    def test_reconoce_las_gpus_del_plan(self) -> None:
        casos = {
            "NVIDIA L4": "L4",
            "NVIDIA A100-SXM4-40GB": "A100-40GB",
            "NVIDIA A100-SXM4-80GB": "A100-80GB",
            "Tesla T4": "T4",
            "Tesla P100-PCIE-16GB": "P100",
            "Tesla V100-SXM2-16GB": "V100",
        }
        for crudo, esperado in casos.items():
            with self.subTest(gpu=crudo):
                memoria = 80.0 if "80GB" in crudo else 40.0
                self.assertEqual(Gpu(crudo, memoria).modelo, esperado)

    def test_la_a100_se_distingue_por_memoria(self) -> None:
        self.assertEqual(Gpu("NVIDIA A100", 80.0).modelo, A100_80)
        self.assertEqual(Gpu("NVIDIA A100", 40.0).modelo, A100_40)

    def test_sirve_l4_y_a100(self) -> None:
        for nombre in ("NVIDIA L4", "NVIDIA A100-SXM4-40GB", "NVIDIA A100-SXM4-80GB"):
            with self.subTest(gpu=nombre):
                self.assertTrue(Gpu(nombre, 40.0).sirve)
        self.assertEqual(GPU_POR_OMISION, "L4")
        self.assertIn("L4", GPUS_QUE_SIRVEN)

    def test_una_t4_no_alcanza_y_el_mensaje_lo_dice(self) -> None:
        with self.assertRaises(GpuNoApta) as error:
            verificar_gpu(Gpu("Tesla T4", 16.0))

        mensaje = str(error.exception)
        self.assertIn("T4", mensaje)
        self.assertIn("L4", mensaje)
        self.assertIn("unidades sin servir", mensaje)

    def test_sin_gpu_se_detiene(self) -> None:
        with self.assertRaises(GpuNoApta) as error:
            verificar_gpu(Gpu("CPU"))

        self.assertIn("L4", str(error.exception))

    def test_no_depende_de_la_g4(self) -> None:
        """ADR-023: la G4 de 96 GB puede no estar en el plan; no se ofrece."""
        with self.assertRaises(GpuNoApta) as error:
            verificar_gpu(Gpu("NVIDIA G4", 96.0))

        self.assertNotIn("G4", GPUS_QUE_SIRVEN)
        self.assertIn("no sirve para el taller", str(error.exception))

    def test_describe_el_costo_de_colab(self) -> None:
        texto = describir_gpu(Gpu("NVIDIA L4", 24.0))

        self.assertIn("L4", texto)
        self.assertIn("1.6 unidades", texto)

    def test_una_gpu_rentada_no_inventa_el_costo(self) -> None:
        """El costo por hora de una RTX 4090 lo confirma David, no el taller."""
        texto = describir_gpu(Gpu("NVIDIA GeForce RTX 4090", 24.0))

        self.assertIn("lo confirma David", texto)


if __name__ == "__main__":
    unittest.main()
