"""Dónde vive cada cosa, en Colab y en la laptop.

Lo que importa aquí: nada que valga la pena conservar vive en `/content`, y
`RANCHO_RECURSOS` no se usa del lado de Colab. Un `RANCHO_DRIVE` vacío se ignora
igual que en el simulador.
"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from taller_3d.errores import ConfiguracionInvalida
from taller_3d.rutas import (
    Disposicion,
    nombre_valido,
    raiz_de_drive,
    raiz_de_recursos,
)


class RaizDeDriveTest(unittest.TestCase):
    def test_usa_la_carpeta_de_colab_por_omision(self) -> None:
        raiz = raiz_de_drive(entorno={})

        self.assertEqual(
            raiz.as_posix(),
            "/content/drive/MyDrive/RANCHO/taller-3d",
        )

    def test_la_variable_manda_si_no_hay_ruta(self) -> None:
        raiz = raiz_de_drive(entorno={"RANCHO_DRIVE": "/mnt/drive"})

        self.assertEqual(raiz.as_posix(), "/mnt/drive/RANCHO/taller-3d")

    def test_una_ruta_explicita_gana_sobre_la_variable(self) -> None:
        """`--drive` es lo que pidió la persona; una variable vieja no lo pisa."""
        raiz = raiz_de_drive("/otra", entorno={"RANCHO_DRIVE": "/mnt/drive"})

        self.assertEqual(raiz.as_posix(), "/otra/RANCHO/taller-3d")

    def test_una_variable_vacia_se_ignora(self) -> None:
        raiz = raiz_de_drive("/otra", entorno={"RANCHO_DRIVE": "   "})

        self.assertEqual(raiz, Path("/otra/RANCHO/taller-3d"))


class RaizDeRecursosTest(unittest.TestCase):
    def test_usa_la_variable_de_adr_020(self) -> None:
        raiz = raiz_de_recursos(entorno={"RANCHO_RECURSOS": r"D:\Downloads\rancho"})

        self.assertEqual(raiz, Path(r"D:\Downloads\rancho"))

    def test_cae_en_datos_recursos_sin_variable(self) -> None:
        raiz = raiz_de_recursos(entorno={})

        self.assertEqual(raiz.as_posix(), ".datos/recursos")


class DisposicionTest(unittest.TestCase):
    def test_arma_las_carpetas_del_taller(self) -> None:
        with tempfile.TemporaryDirectory() as temporal:
            disposicion = Disposicion(Path(temporal) / "taller").crear()

            for carpeta in (
                disposicion.fotos,
                disposicion.cache,
                disposicion.salidas,
                disposicion.registros,
            ):
                with self.subTest(carpeta=carpeta.name):
                    self.assertTrue(carpeta.is_dir())

    def test_la_salida_lleva_la_version(self) -> None:
        disposicion = Disposicion(Path("/drive/taller"))

        self.assertEqual(disposicion.salida("0.1.0"), Path("/drive/taller/salidas/0.1.0"))

    def test_una_version_con_puntos_suspensivos_no_sirve(self) -> None:
        with self.assertRaises(ConfiguracionInvalida):
            Disposicion(Path("/drive/taller")).salida("../otra")

    def test_describe_donde_guarda_las_cosas(self) -> None:
        texto = Disposicion(Path("/drive/taller")).describir()

        self.assertIn("Fotos:", texto)
        self.assertIn("Instalación cacheada:", texto)


class NombreTest(unittest.TestCase):
    def test_acepta_un_nombre_de_raza(self) -> None:
        self.assertEqual(nombre_valido("brahman"), "brahman")
        self.assertEqual(nombre_valido("0.1.0"), "0.1.0")

    def test_rechaza_un_nombre_que_no_sirve_como_carpeta(self) -> None:
        for nombre in ("", " brahman", "brahman ", "..", "a/b", "brahman manchado"):
            with self.subTest(nombre=nombre):
                with self.assertRaises(ConfiguracionInvalida):
                    nombre_valido(nombre)


if __name__ == "__main__":
    unittest.main()
