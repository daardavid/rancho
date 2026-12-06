"""Leer el export de R-87 sin inventar su forma ni romperse con uno a medias."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.conjunto import (
    clasificar_lado,
    inspeccionar_conjunto,
    inspeccionar_conjunto_real,
)
from rancho_entrenamiento.errores import ConjuntoIncompleto

from .ayudas import coco, escribir_conjunto, escribir_json


class ClasificarLadoTest(unittest.TestCase):
    def test_reconoce_los_nombres_en_espanol_y_en_ingles(self) -> None:
        self.assertEqual(clasificar_lado("train"), "entrenamiento")
        self.assertEqual(clasificar_lado("entrenamiento"), "entrenamiento")
        self.assertEqual(clasificar_lado("val"), "validacion")
        self.assertEqual(clasificar_lado("validation"), "validacion")
        self.assertEqual(clasificar_lado("validación"), "validacion")
        self.assertEqual(clasificar_lado("test"), "prueba")
        self.assertEqual(clasificar_lado("prueba"), "prueba")

    def test_lo_que_no_reconoce_lo_devuelve_tal_cual(self) -> None:
        self.assertEqual(clasificar_lado("otra-cosa"), "otra-cosa")


class InspeccionarConjuntoTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)

    def test_encuentra_los_tres_lados_con_sus_conteos(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1", imagenes_por_lado=3)

        conjunto = inspeccionar_conjunto(ruta)

        self.assertEqual(conjunto.lados_ordenados, ("entrenamiento", "validacion", "prueba"))
        self.assertEqual(conjunto.lado("entrenamiento").cuantas_imagenes, 3)
        self.assertEqual(conjunto.lado("validacion").cuantas_anotaciones, 3)
        self.assertEqual(conjunto.imagenes_totales(), 9)

    def test_tambien_acepta_train_y_val_al_pedirlos(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1")
        conjunto = inspeccionar_conjunto(ruta)

        self.assertEqual(conjunto.lado("train").nombre, "entrenamiento")
        self.assertEqual(conjunto.lado("val").nombre, "validacion")

    def test_lee_el_manifiesto_del_exportador(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1")
        conjunto = inspeccionar_conjunto(ruta)

        assert conjunto.manifiesto is not None
        self.assertEqual(conjunto.manifiesto["semilla"], 7)

    def test_sin_manifiesto_no_falla(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1", manifiesto=False)
        conjunto = inspeccionar_conjunto(ruta)

        self.assertIsNone(conjunto.manifiesto)
        self.assertEqual(conjunto.imagenes_totales(), 6)

    def test_una_carpeta_sin_coco_dice_que_no_es_un_export(self) -> None:
        vacia = self.raiz / "vacia"
        vacia.mkdir()

        with self.assertRaises(ConjuntoIncompleto) as capturado:
            inspeccionar_conjunto(vacia)

        self.assertIn("COCO", str(capturado.exception))

    def test_una_carpeta_que_no_existe_dice_que_subir(self) -> None:
        with self.assertRaises(ConjuntoIncompleto) as capturado:
            inspeccionar_conjunto(self.raiz / "nada")

        self.assertIn("Drive", str(capturado.exception))

    def test_un_coco_sin_imagenes_no_sirve(self) -> None:
        ruta = self.raiz / "roto"
        escribir_json(ruta / "train.json", {"images": [], "annotations": [], "categories": []})

        with self.assertRaises(ConjuntoIncompleto):
            inspeccionar_conjunto(ruta)

    def test_avisa_si_faltan_archivos_de_imagen_en_disco(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1", escribir_pixeles=False)

        conjunto = inspeccionar_conjunto(ruta)

        avisos = " ".join(conjunto.avisos)
        self.assertIn("faltan", avisos)
        self.assertIn("subida", avisos)

    def test_avisa_si_ningun_cuadro_tiene_anotaciones(self) -> None:
        ruta = self.raiz / "solo-fondos"
        datos = coco(imagen_ids=(1, 2))
        datos["annotations"] = []
        escribir_json(ruta / "train" / "instancias.json", datos)

        conjunto = inspeccionar_conjunto(ruta)

        self.assertIn("ningún cuadro tiene anotaciones", " ".join(conjunto.avisos))

    def test_avisa_si_no_hay_conjunto_apartado(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1", con_validacion=False, con_prueba=False)

        conjunto = inspeccionar_conjunto(ruta)

        self.assertIn("conjunto apartado", " ".join(conjunto.avisos))

    def test_avisa_de_anotaciones_huerfanas(self) -> None:
        ruta = self.raiz / "huerfanas"
        datos = coco(imagen_ids=(1,))
        datos["annotations"][0]["image_id"] = 99
        escribir_json(ruta / "train.json", datos)

        conjunto = inspeccionar_conjunto(ruta)

        self.assertIn("anotaciones apuntan a cuadros que no están", " ".join(conjunto.avisos))

    def test_pedir_un_lado_que_no_esta_dice_cuales_hay(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1", con_prueba=False)
        conjunto = inspeccionar_conjunto(ruta)

        with self.assertRaises(ConjuntoIncompleto) as capturado:
            conjunto.lado("prueba")

        mensaje = str(capturado.exception)
        self.assertIn("prueba", mensaje)
        self.assertIn("entrenamiento", mensaje)

    def test_la_huella_de_datos_identifica_el_conjunto_y_sus_lados(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1")
        conjunto = inspeccionar_conjunto(ruta)

        huella = conjunto.huella_de_datos()

        self.assertEqual(huella["conjunto"], "sintetico-1")
        self.assertEqual([lado["lado"] for lado in huella["lados"]], list(conjunto.lados_ordenados))
        self.assertTrue(all(lado["imagenes"] == 2 for lado in huella["lados"]))

    def test_lee_la_forma_carpeta_instancias(self) -> None:
        ruta = self.raiz / "export-real"
        escribir_json(ruta / "train" / "instancias.json", coco())
        escribir_json(ruta / "val" / "instancias.json", coco(prefijo="val/cuadros"))

        conjunto = inspeccionar_conjunto(ruta)

        self.assertIn("entrenamiento", conjunto.lados)
        self.assertIn("validacion", conjunto.lados)

    def test_ignora_json_que_no_son_coco(self) -> None:
        ruta = escribir_conjunto(self.raiz / "sintetico-1")
        escribir_json(ruta / "ajustes.json", {"lr": 0.001})
        (ruta / "notas.json").write_text("{roto", encoding="utf-8")

        conjunto = inspeccionar_conjunto(ruta)

        self.assertEqual(conjunto.imagenes_totales(), 6)


class ConjuntoRealTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)

    def test_sin_la_carpeta_no_falla_y_dice_donde_ponerlas(self) -> None:
        real = inspeccionar_conjunto_real(self.raiz / "validacion-real" / "real")

        self.assertFalse(real.disponible)
        self.assertEqual(real.estado, "ausente")
        self.assertIn("validacion-real/", real.describir())

    def test_una_carpeta_vacia_cuenta_como_ausente(self) -> None:
        carpeta = self.raiz / "validacion-real" / "real"
        carpeta.mkdir(parents=True)

        real = inspeccionar_conjunto_real(carpeta)

        self.assertEqual(real.estado, "ausente")
        self.assertFalse(real.disponible)

    def test_una_carpeta_mal_armada_se_reporta_sin_tumbar_nada(self) -> None:
        carpeta = self.raiz / "validacion-real" / "real"
        carpeta.mkdir(parents=True)
        (carpeta / "foto.jpg").write_bytes(b"no es coco")

        real = inspeccionar_conjunto_real(carpeta)

        self.assertEqual(real.estado, "incompleto")
        self.assertFalse(real.disponible)
        self.assertIn("no se puede usar", real.describir())

    def test_con_fotos_reales_anotadas_queda_listo_y_se_reporta_aparte(self) -> None:
        carpeta = escribir_conjunto(
            self.raiz / "validacion-real" / "real", nombre="real", imagenes_por_lado=2
        )

        real = inspeccionar_conjunto_real(carpeta)

        self.assertTrue(real.disponible)
        self.assertEqual(real.estado, "listo")
        self.assertIn("Se reporta aparte", real.describir())


if __name__ == "__main__":
    unittest.main()
