"""El cuaderno de Colab está bien armado y usa el taller de verdad.

No se puede correr Colab desde el CI, pero sí se puede comprobar que el cuaderno
sea un notebook válido, que pida L4 y no A100 por omisión, que se detenga en una
T4, que desconecte al final y que **las piezas que usa existan en el paquete**.
Eso último es lo que evita el cuaderno que se ve bien y se rompe en la primera
celda de verdad.
"""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

import taller_3d

AQUI = Path(__file__).resolve().parent.parent
CUADERNO = AQUI / "taller.ipynb"


class CuadernoTest(unittest.TestCase):
    def setUp(self) -> None:
        self.datos = json.loads(CUADERNO.read_text(encoding="utf-8"))
        self.celdas = self.datos["cells"]

    def _codigo(self) -> str:
        return "\n".join(
            "".join(celda["source"]) for celda in self.celdas if celda["cell_type"] == "code"
        )

    def _todo(self) -> str:
        return "\n".join("".join(celda["source"]) for celda in self.celdas)

    def test_es_un_notebook_de_colab_valido(self) -> None:
        self.assertEqual(self.datos["nbformat"], 4)
        self.assertEqual(self.datos["metadata"]["accelerator"], "GPU")
        self.assertEqual(self.datos["metadata"]["colab"]["gpuType"], "L4")
        self.assertGreaterEqual(len(self.celdas), 15)

    def test_cada_celda_de_codigo_trae_su_fuente(self) -> None:
        codigo = [celda for celda in self.celdas if celda["cell_type"] == "code"]

        self.assertGreaterEqual(len(codigo), 10)
        for celda in codigo:
            with self.subTest(fuente=celda["source"][:1]):
                self.assertTrue(celda["source"])
                self.assertIsInstance("".join(celda["source"]), str)

    def test_monta_drive_al_principio(self) -> None:
        primera = "".join(self.celdas[1]["source"]) + "".join(self.celdas[2]["source"])

        self.assertIn("drive.mount", primera)

    def test_trae_el_repo_desde_github(self) -> None:
        codigo = self._codigo()

        self.assertIn("github.com/daardavid/rancho", codigo)
        self.assertIn("taller-3d", codigo)

    def test_no_pide_a100_por_omision(self) -> None:
        codigo = self._codigo()

        self.assertNotIn('GPU_PEDIDA = "A100', codigo)
        self.assertIn("verificar_gpu", codigo)
        self.assertIn("t.gpu_actual()", codigo)

    def test_dice_que_una_t4_no_alcanza(self) -> None:
        texto = self._todo()

        self.assertIn("T4", texto)
        self.assertIn("no alcanza", texto.lower())

    def test_no_depende_de_la_g4(self) -> None:
        self.assertNotIn("G4", self._codigo())

    def test_arranca_en_modo_simulado(self) -> None:
        """Así David prueba el cuaderno entero en un minuto antes de rentar GPU."""
        codigo = self._codigo()

        self.assertIn('MODO = "simulado"', codigo)
        self.assertIn("MotorSimulado", codigo)

    def test_pide_las_unidades_restantes_sin_inventarlas(self) -> None:
        codigo = self._codigo()

        self.assertIn("RANCHO_UNIDADES_RESTANTES", codigo)
        self.assertIn("No sé cuántas unidades te quedan", codigo)

    def test_avisa_que_los_comandos_se_verifican_el_dia_de_la_corrida(self) -> None:
        texto = self._todo()

        self.assertIn("se verifican contra el repositorio", texto)
        self.assertIn("TRELLIS", texto)
        self.assertIn("UniRig", texto)

    def test_desconecta_al_final(self) -> None:
        ultima = "".join(self.celdas[-1]["source"])

        self.assertIn("t.desconectar()", ultima)

    def test_las_piezas_que_usa_existen_en_el_paquete(self) -> None:
        """Cada `t.algo` del cuaderno tiene que ser un nombre real de `taller_3d`."""
        usados = set(re.findall(r"\bt\.([a-zA-Z_][a-zA-Z0-9_]*)", self._codigo()))
        disponibles = set(dir(taller_3d))

        self.assertTrue(usados, "el cuaderno no usa el paquete")
        faltantes = sorted(usados - disponibles)
        self.assertEqual(faltantes, [], f"el cuaderno usa piezas que no existen: {faltantes}")

    def test_no_usa_modelos_prohibidos(self) -> None:
        texto = self._todo()

        for prohibido in ("SMAL", "RMBG", "Hunyuan"):
            with self.subTest(prohibido=prohibido):
                # Solo se puede nombrar para decir que está prohibido.
                for linea in texto.splitlines():
                    if prohibido in linea:
                        self.assertTrue(
                            any(
                                palabra in linea.lower()
                                for palabra in ("prohib", "no se usa", "nada de")
                            ),
                            f"«{prohibido}» aparece sin decir que está prohibido: {linea}",
                        )

    def test_no_escribe_datos_del_rancho(self) -> None:
        """El cuaderno usa razas, no animales ni aretes reales."""
        texto = self._todo()

        self.assertNotIn("arete", texto.lower())


if __name__ == "__main__":
    unittest.main()
