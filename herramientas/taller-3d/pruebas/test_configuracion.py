"""La configuración del taller y las licencias que rechaza.

Criterio de terminado de R-75: la configuración se valida y una licencia no
permitida se rechaza. Todo con JSON de mentira: no se sube ni una foto real.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from taller_3d.configuracion import (
    RESOLUCIONES_TEXTURA,
    Configuracion,
    ParametrosDelTaller,
    RazaDelTaller,
    cargar_configuracion,
    leer_configuracion,
    razas_del_motor,
)
from taller_3d.errores import ConfiguracionInvalida, FotoFaltante, LicenciaNoPermitida
from taller_3d.licencias import (
    es_licencia_permitida,
    exigir_licencia_permitida,
    exigir_modelo_permitido,
)

RAZAS = ("brahman", "suizo", "holstein", "cruzas")


def foto_json(**cambios: str) -> dict[str, str]:
    datos = {
        "ruta": "brahman.png",
        "licencia": "CC0-1.0",
        "autor": "Banco sintético",
        "pagina": "https://example.org/fotos/brahman",
    }
    datos.update(cambios)
    return datos


def configuracion_json(**cambios: object) -> dict[str, object]:
    datos: dict[str, object] = {
        "version": 1,
        "version_vacas": "0.1.0",
        "parametros": {"semilla": 7, "pasos_de_malla": 30},
        "razas": [{"raza": "brahman", "foto": foto_json()}],
    }
    datos.update(cambios)
    return datos


class LicenciasTest(unittest.TestCase):
    def test_acepta_las_de_adr_020(self) -> None:
        for licencia in (
            "MIT",
            "Apache-2.0",
            "BSD",
            "BSD-3-Clause",
            "ISC",
            "CC0-1.0",
            "CC-BY",
            "CC-BY-4.0",
        ):
            with self.subTest(licencia=licencia):
                self.assertTrue(es_licencia_permitida(licencia))

    def test_rechaza_las_no_comerciales_y_las_copyleft(self) -> None:
        for licencia in (
            "CC-BY-NC-4.0",
            "CC-BY-NC",
            "non-commercial",
            "AGPL-3.0",
            "GPL-3.0",
            "GPL-2.0",
            "Research only",
            "CC-BY-ND-4.0",
            "desconocida",
        ):
            with self.subTest(licencia=licencia):
                self.assertFalse(es_licencia_permitida(licencia))

    def test_el_mensaje_de_rechazo_dice_el_motivo_y_las_permitidas(self) -> None:
        with self.assertRaises(LicenciaNoPermitida) as error:
            exigir_licencia_permitida("CC-BY-NC-4.0", de_que="la foto «brahman.png»")

        mensaje = str(error.exception)
        self.assertIn("brahman.png", mensaje)
        self.assertIn("no permite vender", mensaje)
        self.assertIn("CC0-1.0", mensaje)

    def test_rechaza_los_modelos_que_adr_023_prohibe(self) -> None:
        for modelo in ("SMAL", "smal", "RMBG-2.0", "Hunyuan3D", "hunyuan-3d"):
            with self.subTest(modelo=modelo):
                with self.assertRaises(Exception) as error:
                    exigir_modelo_permitido(modelo)
                self.assertIn("ADR-023", str(error.exception))

    def test_acepta_los_modelos_del_taller(self) -> None:
        self.assertEqual(exigir_modelo_permitido("TRELLIS.2"), "TRELLIS.2")
        self.assertEqual(exigir_modelo_permitido("UniRig"), "UniRig")


class FotoTest(unittest.TestCase):
    def test_acepta_una_foto_completa(self) -> None:
        raza = leer_configuracion(configuracion_json(), razas_conocidas=RAZAS).razas[0]

        self.assertIsNotNone(raza.foto)
        self.assertEqual(raza.foto.licencia, "CC0-1.0")
        self.assertFalse(raza.pendiente)

    def test_una_foto_sin_autor_es_un_error(self) -> None:
        with self.assertRaises(FotoFaltante) as error:
            leer_configuracion(
                configuracion_json(razas=[{"raza": "brahman", "foto": foto_json(autor="")}]),
                razas_conocidas=RAZAS,
            )

        self.assertIn("autor", str(error.exception))

    def test_una_foto_sin_licencia_permitida_es_un_error(self) -> None:
        with self.assertRaises(LicenciaNoPermitida):
            leer_configuracion(
                configuracion_json(
                    razas=[{"raza": "brahman", "foto": foto_json(licencia="CC-BY-NC-4.0")}]
                ),
                razas_conocidas=RAZAS,
            )

    def test_una_ruta_absoluta_o_con_puntos_es_un_error(self) -> None:
        for ruta in ("C:/fotos/brahman.png", "../fotos/brahman.png", "/home/brahman.png"):
            with self.subTest(ruta=ruta):
                with self.assertRaises(FotoFaltante):
                    leer_configuracion(
                        configuracion_json(
                            razas=[{"raza": "brahman", "foto": foto_json(ruta=ruta)}]
                        ),
                        razas_conocidas=RAZAS,
                    )

    def test_la_pagina_tiene_que_ser_una_url(self) -> None:
        with self.assertRaises(FotoFaltante):
            leer_configuracion(
                configuracion_json(
                    razas=[{"raza": "brahman", "foto": foto_json(pagina="no es una url")}]
                ),
                razas_conocidas=RAZAS,
            )

    def test_una_raza_sin_foto_queda_pendiente_y_no_es_error(self) -> None:
        configuracion = leer_configuracion(
            configuracion_json(
                razas=[
                    {"raza": "brahman", "foto": foto_json()},
                    {"raza": "holstein", "foto": None, "pista_de_foto": "de lado, fondo limpio"},
                ]
            ),
            razas_conocidas=RAZAS,
        )

        self.assertEqual([raza.raza for raza in configuracion.pendientes], ["holstein"])
        self.assertEqual([raza.raza for raza in configuracion.listas], ["brahman"])


class ConfiguracionTest(unittest.TestCase):
    def test_lee_una_configuracion_valida(self) -> None:
        configuracion = leer_configuracion(configuracion_json(), razas_conocidas=RAZAS)

        self.assertEqual(configuracion.version, "0.1.0")
        self.assertEqual(configuracion.parametros.semilla, 7)
        self.assertEqual(configuracion.parametros.pasos_de_malla, 30)
        self.assertEqual(len(configuracion.razas), 1)
        self.assertEqual(configuracion.razas[0].texturas, RESOLUCIONES_TEXTURA)

    def test_rechaza_una_raza_que_el_motor_no_dibuja(self) -> None:
        with self.assertRaises(ConfiguracionInvalida) as error:
            leer_configuracion(
                configuracion_json(razas=[{"raza": "unicornio", "foto": foto_json()}]),
                razas_conocidas=RAZAS,
            )

        self.assertIn("unicornio", str(error.exception))
        self.assertIn("brahman", str(error.exception))

    def test_rechaza_una_version_de_formato_desconocida(self) -> None:
        with self.assertRaises(ConfiguracionInvalida) as error:
            leer_configuracion(configuracion_json(version=99), razas_conocidas=RAZAS)

        self.assertIn("versión", str(error.exception))

    def test_rechaza_razas_repetidas(self) -> None:
        with self.assertRaises(ConfiguracionInvalida) as error:
            leer_configuracion(
                configuracion_json(
                    razas=[
                        {"raza": "brahman", "foto": foto_json()},
                        {"raza": "brahman", "foto": foto_json()},
                    ]
                ),
                razas_conocidas=RAZAS,
            )

        self.assertIn("repetidas", str(error.exception))

    def test_una_configuracion_sin_razas_es_un_error(self) -> None:
        with self.assertRaises(ConfiguracionInvalida):
            leer_configuracion(configuracion_json(razas=[]), razas_conocidas=RAZAS)

    def test_rechaza_una_textura_que_inc_015_no_pide(self) -> None:
        with self.assertRaises(ConfiguracionInvalida) as error:
            leer_configuracion(
                configuracion_json(
                    razas=[{"raza": "brahman", "foto": foto_json(), "texturas": [4096]}]
                ),
                razas_conocidas=RAZAS,
            )

        self.assertIn("1024", str(error.exception))

    def test_rechaza_un_modelo_prohibido_en_los_parametros(self) -> None:
        with self.assertRaises(Exception) as error:
            leer_configuracion(
                configuracion_json(parametros={"modelo_malla": "Hunyuan3D"}),
                razas_conocidas=RAZAS,
            )

        self.assertIn("ADR-023", str(error.exception))

    def test_la_condicion_corporal_va_de_cero_a_uno(self) -> None:
        with self.assertRaises(ConfiguracionInvalida):
            ParametrosDelTaller(condicion_corporal=1.5)

    def test_una_version_vacia_no_sirve_como_carpeta(self) -> None:
        with self.assertRaises(ConfiguracionInvalida):
            Configuracion(
                razas=(RazaDelTaller(raza="brahman"),),
                version="../otra",
            )

    def test_lee_un_archivo_de_verdad(self) -> None:
        with tempfile.TemporaryDirectory() as temporal:
            archivo = Path(temporal) / "configuracion.json"
            archivo.write_text(json.dumps(configuracion_json()), encoding="utf-8")

            configuracion = cargar_configuracion(archivo, razas_conocidas=RAZAS)

        self.assertEqual(configuracion.razas[0].raza, "brahman")

    def test_un_json_roto_dice_que_esta_roto(self) -> None:
        with tempfile.TemporaryDirectory() as temporal:
            archivo = Path(temporal) / "configuracion.json"
            archivo.write_text("{ esto no es json", encoding="utf-8")

            with self.assertRaises(ConfiguracionInvalida) as error:
                cargar_configuracion(archivo, razas_conocidas=RAZAS)

        self.assertIn("no es JSON válido", str(error.exception))

    def test_las_razas_salen_del_motor(self) -> None:
        """La lista no se inventa aquí: es la de R-83, y `brahman` está en ella."""
        razas = razas_del_motor()

        self.assertIn("brahman", razas)
        self.assertIn("holstein", razas)
        self.assertIn("cruzas", razas)
        self.assertGreaterEqual(len(razas), 10)

    def test_la_configuracion_que_viaja_en_el_repo_se_valida(self) -> None:
        """La que se entrega trae razas sin foto: son pendientes, no un error."""
        archivo = Path(__file__).resolve().parent.parent / "configuracion.json"

        configuracion = cargar_configuracion(archivo)

        self.assertGreaterEqual(len(configuracion.razas), 4)
        for raza in configuracion.razas:
            with self.subTest(raza=raza.raza):
                self.assertTrue(raza.pista_de_foto, "cada raza dice qué foto hace falta")
        self.assertEqual(configuracion.parametros.modelo_malla, "TRELLIS.2")
        self.assertEqual(configuracion.parametros.modelo_esqueleto, "UniRig")


if __name__ == "__main__":
    unittest.main()
