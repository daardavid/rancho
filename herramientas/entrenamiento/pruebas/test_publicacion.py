"""Escribir el manifiesto del modelo: el tercer criterio de R-88."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.errores import (
    LicenciaNoPermitida,
    ModeloYaExiste,
    PublicacionIncompleta,
)
from rancho_entrenamiento.publicacion import (
    NOMBRE_LICENCIAS,
    NOMBRE_MANIFIESTO,
    DatosUsados,
    Metricas,
    ModeloBase,
    huella_sha256,
    publicar_modelo,
)

from .ayudas import escribir_modelo_diminuto


class PublicacionTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.origen = escribir_modelo_diminuto(self.raiz / "salida")
        self.destino = self.raiz / "modelos" / "lector-aretes-0.1.0"

    def publicar(self, **cambios: object) -> object:
        opciones: dict[str, object] = {
            "origen": self.origen,
            "destino": self.destino,
            "modelo_id": "lector-aretes",
            "version": "0.1.0",
            "modelo_base": ModeloBase(
                nombre="RT-DETR",
                licencia="Apache-2.0",
                pagina="https://example.test/rtdetr",
            ),
            "datos": DatosUsados(
                conjunto="sintetico-1",
                semilla=7,
                lados={"entrenamiento": 3, "validacion": 1},
            ),
            "metricas": [
                Metricas(
                    conjunto="validacion-sintetica",
                    valores={"exactitud_arete": 0.94, "no_encontrados": 12},
                    supuestos=("El conjunto sintético no tiene lodo real.",),
                )
            ],
            "gpu": "L4",
            "unidades_gastadas": 6.4,
        }
        opciones.update(cambios)
        return publicar_modelo(**opciones)  # type: ignore[arg-type]

    def test_deja_el_manifiesto_con_la_misma_forma_que_rancho_recursos(self) -> None:
        publicacion = self.publicar()  # type: ignore[assignment]
        manifiesto = json.loads(
            (publicacion.manifiesto).read_text(encoding="utf-8")  # type: ignore[attr-defined]
        )

        self.assertEqual(manifiesto["version"], 1)
        self.assertIsInstance(manifiesto["recursos"], list)
        self.assertGreaterEqual(len(manifiesto["recursos"]), 1)
        entrada = manifiesto["recursos"][0]
        for campo in (
            "id",
            "tipo",
            "version",
            "url",
            "licencia",
            "archivo",
            "bytes",
            "huella",
            "descargadoEn",
        ):
            self.assertIn(campo, entrada)
        self.assertEqual(entrada["tipo"], "modelos")

    def test_el_manifiesto_dice_modelo_base_licencia_datos_y_metricas(self) -> None:
        publicacion = self.publicar()  # type: ignore[assignment]
        manifiesto = json.loads(
            (publicacion.manifiesto).read_text(encoding="utf-8")  # type: ignore[attr-defined]
        )
        modelo = manifiesto["modelo"]

        self.assertEqual(modelo["id"], "lector-aretes")
        self.assertEqual(modelo["version"], "0.1.0")
        self.assertEqual(modelo["base"]["licencia"], "Apache-2.0")
        self.assertEqual(modelo["datos"]["conjunto"], "sintetico-1")
        self.assertEqual(modelo["datos"]["semilla"], 7)
        self.assertEqual(modelo["datos"]["lados"]["entrenamiento"], 3)
        self.assertAlmostEqual(modelo["metricas"][0]["valores"]["exactitud_arete"], 0.94)
        self.assertIn("lodo", modelo["metricas"][0]["supuestos"][0])
        self.assertEqual(modelo["gpu"], "L4")
        self.assertAlmostEqual(modelo["unidades_gastadas"], 6.4)

    def test_cada_archivo_trae_su_huella_sha256_correcta(self) -> None:
        publicacion = self.publicar()  # type: ignore[assignment]
        manifiesto = json.loads(
            (publicacion.manifiesto).read_text(encoding="utf-8")  # type: ignore[attr-defined]
        )
        for entrada in manifiesto["recursos"]:
            copiado = self.destino / entrada["archivo"]
            self.assertTrue(copiado.is_file(), f"falta {entrada['archivo']}")
            self.assertEqual(entrada["huella"], huella_sha256(copiado))
            self.assertEqual(entrada["bytes"], copiado.stat().st_size)

    def test_copia_el_modelo_y_no_lo_que_no_es_modelo(self) -> None:
        self.publicar()

        self.assertTrue((self.destino / "detector.onnx").is_file())
        self.assertTrue((self.destino / "etiquetas.json").is_file())
        self.assertFalse((self.destino / "notas.md").exists())

    def test_deja_las_licencias_a_la_vista(self) -> None:
        self.publicar()
        texto = (self.destino / NOMBRE_LICENCIAS).read_text(encoding="utf-8")

        self.assertIn("RT-DETR", texto)
        self.assertIn("Apache-2.0", texto)
        self.assertIn("sintetico-1", texto)

    def test_no_pisa_un_modelo_publicado_sin_pedirlo(self) -> None:
        self.publicar()

        with self.assertRaises(ModeloYaExiste) as capturado:
            self.publicar()

        self.assertIn("otra versión", str(capturado.exception))

    def test_sobrescribir_a_proposito_reemplaza(self) -> None:
        self.publicar()
        (self.destino / "viejo.onnx").write_bytes(b"viejo")

        self.publicar(sobrescribir=True)

        self.assertFalse((self.destino / "viejo.onnx").exists())

    def test_una_licencia_prohibida_no_llega_a_publicarse(self) -> None:
        with self.assertRaises(LicenciaNoPermitida) as capturado:
            self.publicar(modelo_base=ModeloBase(nombre="YOLOv8", licencia="AGPL-3.0"))

        self.assertIn("AGPL", str(capturado.exception))
        self.assertIn("Ultralytics", str(capturado.exception))
        self.assertFalse(self.destino.exists())

    def test_una_licencia_no_comercial_tampoco(self) -> None:
        with self.assertRaises(LicenciaNoPermitida):
            self.publicar(modelo_base=ModeloBase(nombre="Pesos", licencia="CC-BY-NC-4.0"))

    def test_una_carpeta_sin_modelo_no_se_publica(self) -> None:
        vacia = self.raiz / "vacia"
        vacia.mkdir()

        with self.assertRaises(PublicacionIncompleta) as capturado:
            self.publicar(origen=vacia)

        self.assertIn("ONNX", str(capturado.exception))

    def test_cada_bloque_de_metricas_dice_contra_que_conjunto_midio(self) -> None:
        with self.assertRaises(PublicacionIncompleta):
            self.publicar(metricas=[Metricas(conjunto="  ", valores={"x": 1})])

    def test_el_manifiesto_se_escribe_atomico(self) -> None:
        self.publicar()
        self.assertFalse(list(self.destino.glob("*.parte")))

    def test_publicar_un_archivo_suelto_tambien_sirve(self) -> None:
        suelto = self.raiz / "modelo.onnx"
        suelto.write_bytes(b"\x00suelto\x00")

        publicacion = self.publicar(origen=suelto)  # type: ignore[assignment]

        self.assertEqual(publicacion.archivos, ("modelo.onnx",))  # type: ignore[attr-defined]
        self.assertTrue((self.destino / "modelo.onnx").is_file())
        self.assertTrue((self.destino / NOMBRE_MANIFIESTO).is_file())


if __name__ == "__main__":
    unittest.main()
