"""Subir un export a Drive y verificar que llegó completo."""

from __future__ import annotations

import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from rancho_entrenamiento.errores import CarpetaNoEsUnConjunto, ConjuntoIncompleto, NombreInvalido
from rancho_entrenamiento.rutas import Disposicion
from rancho_entrenamiento.subida import (
    NOMBRE_VERIFICACION,
    huella_de_archivo,
    preparar_zip,
    subir_conjunto,
    verificar_subida,
)

from .ayudas import escribir_conjunto


class SubidaTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.disposicion = Disposicion(self.raiz / "RANCHO" / "entrenamiento")
        self.export = escribir_conjunto(self.raiz / "rancho" / "datos" / "sintetico-1")

    def test_sube_el_export_y_deja_anotado_que_esta_completo(self) -> None:
        resumen = subir_conjunto(self.export, self.disposicion, nombre="sintetico-1")

        self.assertTrue(resumen.completa)
        self.assertEqual(resumen.conjunto, "sintetico-1")
        self.assertEqual(resumen.imagenes, 6)
        destino = self.disposicion.conjunto("sintetico-1")
        self.assertTrue((destino / "train" / "instancias.json").is_file())
        anotado = json.loads((destino / NOMBRE_VERIFICACION).read_text(encoding="utf-8"))
        self.assertTrue(anotado["completa"])
        self.assertEqual(anotado["imagenes"], 6)
        self.assertEqual(anotado["huella"]["conjunto"], "sintetico-1")

    def test_usa_el_nombre_de_la_carpeta_si_no_se_dice_otro(self) -> None:
        resumen = subir_conjunto(self.export, self.disposicion)
        self.assertEqual(resumen.conjunto, "sintetico-1")

    def test_no_deja_nada_a_medias_si_la_copia_falla(self) -> None:
        # Un COCO que promete cuadros que no existen: la copia quedaría incompleta.
        incompleto = escribir_conjunto(
            self.raiz / "rancho" / "datos" / "a-medias", escribir_pixeles=False
        )

        with self.assertRaises(ConjuntoIncompleto) as capturado:
            subir_conjunto(incompleto, self.disposicion, nombre="a-medias")

        self.assertIn("incompleto", str(capturado.exception))
        self.assertFalse(self.disposicion.conjunto("a-medias").exists())

    def test_una_carpeta_que_no_es_un_export_no_llena_drive(self) -> None:
        otra = self.raiz / "recursos"
        otra.mkdir()

        with self.assertRaises(ConjuntoIncompleto):
            subir_conjunto(otra, self.disposicion)

        self.assertFalse(self.disposicion.datos.exists())

    def test_no_pisa_un_conjunto_que_ya_esta_sin_pedirlo(self) -> None:
        subir_conjunto(self.export, self.disposicion, nombre="sintetico-1")

        with self.assertRaises(ConjuntoIncompleto) as capturado:
            subir_conjunto(self.export, self.disposicion, nombre="sintetico-1")

        self.assertIn("sobrescribir", str(capturado.exception))

    def test_sobrescribir_a_proposito_reemplaza(self) -> None:
        subir_conjunto(self.export, self.disposicion, nombre="sintetico-1")
        sobrante = self.disposicion.conjunto("sintetico-1") / "viejo.txt"
        sobrante.write_text("viejo", encoding="utf-8")

        subir_conjunto(self.export, self.disposicion, nombre="sintetico-1", sobrescribir=True)

        self.assertFalse(sobrante.exists())

    def test_un_nombre_que_no_sirve_como_carpeta_se_rechaza(self) -> None:
        with self.assertRaises(NombreInvalido):
            subir_conjunto(self.export, self.disposicion, nombre="../fuera")

    def test_verificar_subida_pasa_cuando_esta_completo(self) -> None:
        subir_conjunto(self.export, self.disposicion, nombre="sintetico-1")

        resumen = verificar_subida(self.disposicion, "sintetico-1")

        self.assertTrue(resumen.completa)
        self.assertEqual(resumen.imagenes, 6)

    def test_verificar_subida_dice_exactamente_que_falta(self) -> None:
        subir_conjunto(self.export, self.disposicion, nombre="sintetico-1")
        (self.disposicion.conjunto("sintetico-1") / "train" / "cuadros" / "000001.png").unlink()

        with self.assertRaises(ConjuntoIncompleto) as capturado:
            verificar_subida(self.disposicion, "sintetico-1")

        self.assertIn("000001.png", str(capturado.exception))

    def test_verificar_subida_sin_conjunto_dice_que_falta_subirlo(self) -> None:
        with self.assertRaises(ConjuntoIncompleto):
            verificar_subida(self.disposicion, "no-existe")

    def test_avisa_de_lo_que_el_export_trae_mal(self) -> None:
        solo_entrenamiento = escribir_conjunto(
            self.raiz / "rancho" / "datos" / "sin-apartado",
            con_prueba=False,
            con_validacion=False,
        )

        resumen = subir_conjunto(solo_entrenamiento, self.disposicion, nombre="sin-apartado")

        self.assertIn("conjunto apartado", " ".join(resumen.avisos))

    def test_anuncia_mientras_copia(self) -> None:
        mensajes: list[str] = []

        subir_conjunto(
            self.export,
            self.disposicion,
            nombre="sintetico-1",
            al_avanzar=mensajes.append,
        )

        self.assertTrue(any("Copiando" in mensaje for mensaje in mensajes))
        self.assertTrue(any("cuadros" in mensaje for mensaje in mensajes))


class ZipTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.export = escribir_conjunto(self.raiz / "datos" / "sintetico-1")

    def test_arma_un_zip_con_todo_el_export_bajo_su_nombre(self) -> None:
        archivo = preparar_zip(self.export, self.raiz / "salida")

        self.assertTrue(archivo.is_file())
        with zipfile.ZipFile(archivo) as zip_abierto:
            nombres = zip_abierto.namelist()
        self.assertIn("sintetico-1/train/instancias.json", nombres)
        self.assertTrue(any(nombre.endswith(".png") for nombre in nombres))

    def test_el_zip_trae_huella_para_comprobar_la_subida(self) -> None:
        archivo = preparar_zip(self.export, self.raiz / "salida")

        huella = huella_de_archivo(archivo)

        self.assertEqual(len(huella), 64)
        self.assertEqual(huella, huella_de_archivo(archivo))

    def test_no_arma_zip_de_algo_que_no_es_un_export(self) -> None:
        otra = self.raiz / "nada"
        otra.mkdir()

        with self.assertRaises(CarpetaNoEsUnConjunto):
            preparar_zip(otra, self.raiz / "salida")


if __name__ == "__main__":
    unittest.main()
