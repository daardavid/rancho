"""Abrir la sesión: Drive falso, GPU de mentira y desconexión al final."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.errores import DriveNoMontado, GpuNoApta
from rancho_entrenamiento.rutas import Disposicion
from rancho_entrenamiento.sesion import (
    Sesion,
    abrir_sesion,
    desconectar,
    espacio_libre_gb,
    montar_drive,
    unidades_restantes,
)
from rancho_entrenamiento.unidades import A100_40, GPU_POR_OMISION, Gpu


class MontarDriveTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)

    def test_usa_rancho_drive_y_crea_la_carpeta(self) -> None:
        destino = montar_drive(entorno={"RANCHO_DRIVE": str(self.raiz / "unidad")})

        self.assertTrue(destino.is_dir())
        self.assertEqual(destino.name, "entrenamiento")
        self.assertEqual(destino.parent.name, "RANCHO")

    def test_no_crea_nada_si_se_pide_solo_comprobar(self) -> None:
        with self.assertRaises(DriveNoMontado):
            montar_drive(entorno={"RANCHO_DRIVE": str(self.raiz / "no-existe")}, crear=False)

    def test_llama_a_montar_si_se_le_da_uno_falso(self) -> None:
        llamadas: list[str] = []

        montar_drive(
            raiz_drive=self.raiz / "unidad",
            entorno={},
            montar=llamadas.append,
        )

        self.assertEqual(llamadas, ["/content/drive"])

    def test_no_vuelve_a_montar_si_la_carpeta_ya_esta(self) -> None:
        unidad = self.raiz / "unidad"
        carpeta = unidad / "RANCHO" / "entrenamiento"
        carpeta.mkdir(parents=True)
        llamadas: list[str] = []

        montar_drive(raiz_drive=unidad, entorno={}, montar=llamadas.append)

        self.assertEqual(llamadas, [])


class UnidadesRestantesTest(unittest.TestCase):
    def test_sin_dato_devuelve_desconocido_no_un_numero_inventado(self) -> None:
        self.assertIsNone(unidades_restantes(entorno={}))

    def test_lee_lo_que_david_anote(self) -> None:
        self.assertAlmostEqual(
            unidades_restantes(entorno={"RANCHO_UNIDADES_RESTANTES": "152.5"}), 152.5
        )

    def test_un_valor_basura_se_ignora(self) -> None:
        self.assertIsNone(unidades_restantes(entorno={"RANCHO_UNIDADES_RESTANTES": "muchas"}))


class AbrirSesionTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)

    def abrir(self, gpu: Gpu, **cambios: object) -> Sesion:
        opciones: dict[str, object] = {
            "raiz_drive": self.raiz / "unidad",
            "entorno": {},
            "detectar_gpu": lambda: gpu,
        }
        opciones.update(cambios)
        return abrir_sesion(**opciones)  # type: ignore[arg-type]

    def test_abre_con_l4_por_omision(self) -> None:
        sesion = self.abrir(Gpu("NVIDIA L4", 24.0))

        self.assertEqual(sesion.gpu.modelo, GPU_POR_OMISION)
        self.assertTrue(sesion.raiz.is_dir())
        self.assertEqual(sesion.disposicion.raiz, sesion.raiz)
        self.assertFalse(sesion.montado_en_colab)

    def test_se_niega_sin_gpu(self) -> None:
        with self.assertRaises(GpuNoApta):
            self.abrir(Gpu("CPU"))

    def test_se_niega_con_t4(self) -> None:
        with self.assertRaises(GpuNoApta):
            self.abrir(Gpu("Tesla T4", 16.0))

    def test_acepta_a100_si_el_cuaderno_la_pide(self) -> None:
        sesion = self.abrir(Gpu("NVIDIA A100-SXM4-40GB", 40.0), gpu_pedida=A100_40)
        self.assertEqual(sesion.gpu.modelo, A100_40)

    def test_si_toca_la_a100_de_80_cuando_se_pidio_la_de_40_avisa_del_gasto(
        self,
    ) -> None:
        sesion = self.abrir(Gpu("NVIDIA A100-SXM4-80GB", 80.0), gpu_pedida=A100_40)

        self.assertTrue(any("A100-80GB" in aviso for aviso in sesion.avisos))
        self.assertTrue(any("unidades por hora" in aviso for aviso in sesion.avisos))

    def test_pedir_una_gpu_rara_es_un_error_de_uso(self) -> None:
        with self.assertRaises(ValueError):
            self.abrir(Gpu("NVIDIA L4", 24.0), gpu_pedida="G4")

    def test_la_sesion_describe_la_gpu_y_las_unidades(self) -> None:
        sesion = self.abrir(Gpu("NVIDIA L4", 24.0), entorno={"RANCHO_UNIDADES_RESTANTES": "180"})
        texto = sesion.describir()

        self.assertIn("L4", texto)
        self.assertIn("180.0", texto)

    def test_sin_saldo_conocido_la_sesion_lo_dice(self) -> None:
        texto = self.abrir(Gpu("NVIDIA L4", 24.0)).describir()
        self.assertIn("no se pueden leer por código", texto)


class DesconectarTest(unittest.TestCase):
    def test_llama_a_unassign_si_se_le_da_uno_falso(self) -> None:
        llamadas: list[bool] = []

        desconecto = desconectar(lambda: llamadas.append(True))

        self.assertTrue(desconecto)
        self.assertEqual(llamadas, [True])

    def test_fuera_de_colab_no_falla_y_lo_dice(self) -> None:
        self.assertFalse(desconectar())

    def test_sabe_cuanto_espacio_queda(self) -> None:
        self.assertGreater(espacio_libre_gb(Path.cwd()), 0.0)


class CerrarSesionTest(unittest.TestCase):
    def test_una_sesion_arma_su_disposicion(self) -> None:
        sesion = Sesion(
            disposicion=Disposicion(Path("/raiz")),
            gpu=Gpu("NVIDIA L4", 24.0),
            montado_en_colab=True,
        )

        self.assertEqual(sesion.disposicion.modelo("m", "1").as_posix(), "/raiz/modelos/m-1")

    def test_las_rutas_de_la_sesion_son_las_de_la_disposicion(self) -> None:
        sesion = Sesion(
            disposicion=Disposicion(Path("/raiz")),
            gpu=Gpu("NVIDIA L4", 24.0),
            montado_en_colab=False,
        )

        self.assertEqual(sesion.raiz, sesion.disposicion.raiz)


if __name__ == "__main__":
    unittest.main()
