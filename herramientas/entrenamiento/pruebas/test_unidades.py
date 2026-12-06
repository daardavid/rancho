"""Estimar unidades de Colab y reconocer la GPU: el segundo criterio de R-88."""

from __future__ import annotations

import unittest

from rancho_entrenamiento.errores import GpuNoApta, TarifaDesconocida
from rancho_entrenamiento.unidades import (
    A100_40,
    A100_80,
    GPU_POR_OMISION,
    GPUS_DISPONIBLES,
    L4,
    Gpu,
    estimar_unidades,
    tarifa_de,
    verificar_gpu,
)


class TarifaTest(unittest.TestCase):
    def test_la_l4_es_la_de_por_omision_y_cuesta_1_6(self) -> None:
        self.assertEqual(GPU_POR_OMISION, "L4")
        self.assertEqual(tarifa_de(L4), (1.6, 1.6))

    def test_la_a100_de_40_cuesta_5_4(self) -> None:
        self.assertEqual(tarifa_de(A100_40), (5.4, 5.4))

    def test_la_a100_de_80_es_un_rango_porque_colab_la_mueve(self) -> None:
        minimo, maximo = tarifa_de(A100_80)
        self.assertLess(minimo, maximo)
        self.assertEqual((minimo, maximo), (7.0, 9.0))

    def test_una_gpu_que_no_esta_en_el_plan_dice_cuales_si_estan(self) -> None:
        with self.assertRaises(TarifaDesconocida) as capturado:
            tarifa_de("H100")

        mensaje = str(capturado.exception)
        self.assertIn("H100", mensaje)
        for disponible in GPUS_DISPONIBLES:
            self.assertIn(disponible, mensaje)


class EstimacionTest(unittest.TestCase):
    def test_una_tanda_de_4_horas_en_l4_gasta_6_4_unidades(self) -> None:
        estimacion = estimar_unidades(L4, 4.0)

        self.assertAlmostEqual(estimacion.unidades_min, 6.4)
        self.assertAlmostEqual(estimacion.unidades_max, 6.4)
        self.assertAlmostEqual(estimacion.unidades, 6.4)

    def test_la_misma_tanda_en_a100_de_40_cuesta_lo_de_una_a100(self) -> None:
        estimacion = estimar_unidades(A100_40, 4.0)
        self.assertAlmostEqual(estimacion.unidades, 21.6)

    def test_la_a100_de_80_reporta_rango_no_un_numero_falso(self) -> None:
        estimacion = estimar_unidades(A100_80, 10.0)

        self.assertAlmostEqual(estimacion.unidades_min, 70.0)
        self.assertAlmostEqual(estimacion.unidades_max, 90.0)
        texto = estimacion.describir()
        self.assertIn("70.0 a 90.0", texto)

    def test_el_margen_sube_la_estimacion(self) -> None:
        sin_margen = estimar_unidades(L4, 2.0)
        con_margen = estimar_unidades(L4, 2.0, margen=0.5)

        self.assertAlmostEqual(sin_margen.unidades, 3.2)
        self.assertAlmostEqual(con_margen.unidades, 4.8)

    def test_avisa_cuando_la_tanda_no_cabe_en_lo_que_queda(self) -> None:
        estimacion = estimar_unidades(A100_40, 10.0)
        texto = estimacion.describir(restantes=20.0)

        self.assertIn("no cabe", texto)
        self.assertIn("checkpoint", texto)

    def test_dice_cuando_si_cabe(self) -> None:
        texto = estimar_unidades(L4, 2.0).describir(restantes=200.0)
        self.assertIn("sí cabe", texto)

    def test_un_numero_negativo_de_horas_es_un_error_de_uso(self) -> None:
        with self.assertRaises(ValueError):
            estimar_unidades(L4, -1.0)

    def test_un_margen_negativo_es_un_error_de_uso(self) -> None:
        with self.assertRaises(ValueError):
            estimar_unidades(L4, 1.0, margen=-0.1)


class ReconocerGpuTest(unittest.TestCase):
    def test_reconoce_l4_y_a100_por_su_memoria(self) -> None:
        self.assertEqual(Gpu("NVIDIA L4", 24.0).modelo, L4)
        self.assertEqual(Gpu("NVIDIA A100-SXM4-40GB", 40.0).modelo, A100_40)
        self.assertEqual(Gpu("NVIDIA A100-SXM4-80GB", 80.0).modelo, A100_80)

    def test_una_a100_sin_memoria_reportada_no_se_adivina_el_tamano(self) -> None:
        self.assertEqual(Gpu("NVIDIA A100", None).modelo, "A100")

    def test_sin_gpu_es_cpu_y_no_es_aprovechable(self) -> None:
        self.assertEqual(Gpu("CPU").modelo, "CPU")
        self.assertFalse(Gpu("CPU").aprovechable)

    def test_la_t4_no_alcanza_y_se_dice_por_que(self) -> None:
        with self.assertRaises(GpuNoApta) as capturado:
            verificar_gpu(Gpu("Tesla T4", 16.0), L4)

        mensaje = str(capturado.exception)
        self.assertIn("T4", mensaje)
        self.assertIn("L4", mensaje)

    def test_una_a100_cuando_el_cuaderno_pide_l4_se_rechaza(self) -> None:
        with self.assertRaises(GpuNoApta):
            verificar_gpu(Gpu("NVIDIA A100-SXM4-40GB", 40.0), L4)

    def test_la_a100_se_acepta_cuando_el_cuaderno_la_pide(self) -> None:
        gpu = verificar_gpu(Gpu("NVIDIA A100-SXM4-40GB", 40.0), A100_40)
        self.assertEqual(gpu.modelo, A100_40)

    def test_la_a100_de_80_tambien_sirve_para_un_cuaderno_que_pide_la_de_40(
        self,
    ) -> None:
        gpu = verificar_gpu(Gpu("NVIDIA A100-SXM4-80GB", 80.0), A100_40)
        self.assertEqual(gpu.modelo, A100_80)

    def test_una_l4_no_pasa_por_una_a100_de_80(self) -> None:
        with self.assertRaises(GpuNoApta):
            verificar_gpu(Gpu("NVIDIA L4", 24.0), A100_80)

    def test_una_gpu_fuera_del_plan_se_explica(self) -> None:
        with self.assertRaises(GpuNoApta) as capturado:
            verificar_gpu(Gpu("NVIDIA H100", 80.0), L4)

        self.assertIn("H100", str(capturado.exception))

    def test_pedir_una_gpu_que_no_existe_es_un_error_claro(self) -> None:
        with self.assertRaises(GpuNoApta) as capturado:
            verificar_gpu(Gpu("NVIDIA L4", 24.0), "G4")

        self.assertIn("G4", str(capturado.exception))


if __name__ == "__main__":
    unittest.main()
