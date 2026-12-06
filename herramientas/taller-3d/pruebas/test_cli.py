"""La línea de comandos, para la laptop y para el respaldo rentado.

Lo que importa: `revisar` no gasta GPU, `correr --simulado` recorre el taller
completo sin modelos, y un error se explica en español en vez de tirar una traza.
"""

from __future__ import annotations

import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

from taller_3d.cli import main

from .ayudas import escribir_json


def configuracion_con_dos_razas(*, con_foto: bool = True) -> dict[str, object]:
    foto = (
        {
            "ruta": "brahman.png",
            "licencia": "CC0-1.0",
            "autor": "Banco sintético",
            "pagina": "https://example.org/fotos/brahman",
        }
        if con_foto
        else None
    )
    return {
        "version": 1,
        "version_vacas": "0.1.0",
        "razas": [
            {"raza": "brahman", "foto": foto},
            {"raza": "holstein", "foto": None, "pista_de_foto": "de lado"},
        ],
    }


def correr(argumentos: list[str]) -> tuple[int, str]:
    salida = StringIO()
    with redirect_stdout(salida):
        codigo = main(argumentos)
    return codigo, salida.getvalue()


class CliTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.configuracion = escribir_json(
            self.raiz / "configuracion.json", configuracion_con_dos_razas()
        )
        self.drive = self.raiz / "drive"

    def test_revisar_no_gasta_gpu_y_lo_dice_todo(self) -> None:
        codigo, salida = correr(
            ["--configuracion", str(self.configuracion), "--drive", str(self.drive), "revisar"]
        )

        self.assertEqual(codigo, 0)
        self.assertIn("mapeo completo", salida)
        self.assertIn("Pendiente (sin foto): holstein", salida)
        self.assertIn("TRELLIS.2 (MIT)", salida)
        self.assertIn("UniRig (MIT)", salida)

    def test_instalar_muestra_los_comandos_y_la_fecha(self) -> None:
        codigo, salida = correr(["--configuracion", str(self.configuracion), "instalar"])

        self.assertEqual(codigo, 0)
        self.assertIn("TRELLIS", salida)
        self.assertIn("UniRig", salida)
        self.assertIn("Verifícalos contra el repositorio", salida)

    def test_correr_simulado_recorre_el_taller(self) -> None:
        from .ayudas import png_diminuto

        png_diminuto(self.drive / "RANCHO" / "taller-3d" / "fotos" / "brahman.png")

        codigo, salida = correr(
            [
                "--configuracion",
                str(self.configuracion),
                "--drive",
                str(self.drive),
                "correr",
                "--simulado",
            ]
        )

        self.assertEqual(codigo, 0, salida)
        self.assertIn("brahman: lista", salida)
        self.assertIn("holstein", salida)

    def test_un_error_se_explica_en_espanol(self) -> None:
        roto = escribir_json(self.raiz / "roto.json", {"version": 1, "razas": []})

        codigo, salida = correr(
            ["--configuracion", str(roto), "--drive", str(self.drive), "revisar"]
        )

        self.assertEqual(codigo, 1)
        self.assertIn("No se pudo", salida)
        self.assertIn("ni una raza", salida)

    def test_publicar_sin_correr_nada_lo_dice(self) -> None:
        codigo, salida = correr(
            [
                "--configuracion",
                str(self.configuracion),
                "--drive",
                str(self.drive),
                "publicar",
                "--recursos",
                str(self.raiz / "recursos"),
            ]
        )

        self.assertEqual(codigo, 1)
        self.assertIn("Corre primero", salida)


if __name__ == "__main__":
    unittest.main()
