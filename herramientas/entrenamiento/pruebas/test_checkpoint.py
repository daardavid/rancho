"""Reanudar desde un checkpoint falso: el criterio de terminado de R-88."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from rancho_entrenamiento.checkpoint import (
    NOMBRE_CHECKPOINT,
    NOMBRE_REGISTRO,
    ManejadorDeTanda,
)
from rancho_entrenamiento.errores import CheckpointInvalido, RegistroIlegible


class ReanudacionTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.carpeta = Path(self._temporal.name) / "tandas" / "lector-aretes"

    def manejador(self, **cambios: object) -> ManejadorDeTanda:
        opciones: dict[str, object] = {"conjunto": "sintetico-1", "semilla": 11}
        opciones.update(cambios)
        return ManejadorDeTanda(self.carpeta, **opciones)  # type: ignore[arg-type]

    # -- primera tanda ------------------------------------------------

    def test_sin_checkpoint_empieza_de_cero_sin_error(self) -> None:
        estado = self.manejador().leer()
        self.assertFalse(estado.reanudando)
        self.assertEqual(estado.epoca, 0)
        self.assertEqual(estado.siguiente_epoca, 1)
        self.assertIsNone(estado.motivo)

    # -- reanudar -----------------------------------------------------

    def test_reanuda_en_la_epoca_siguiente_a_la_guardada(self) -> None:
        manejador = self.manejador()
        manejador.guardar(3, {"mejor": 0.812, "optimizador": "adamw"})

        estado = self.manejador().leer()

        self.assertTrue(estado.reanudando)
        self.assertEqual(estado.epoca, 3)
        self.assertEqual(estado.siguiente_epoca, 4)
        self.assertEqual(estado.estado["mejor"], 0.812)
        self.assertEqual(estado.estado["optimizador"], "adamw")
        self.assertIsNone(estado.motivo)

    def test_el_ultimo_checkpoint_gana(self) -> None:
        manejador = self.manejador()
        manejador.guardar(1)
        manejador.guardar(2)
        manejador.guardar(7)

        self.assertEqual(self.manejador().leer().epoca, 7)

    def test_el_checkpoint_trae_conjunto_semilla_y_hora(self) -> None:
        manejador = self.manejador(ahora=lambda: "2026-12-06T10:00:00+00:00")
        archivo = manejador.guardar(2, {"epoca": 2})
        datos = json.loads(Path(archivo).read_text(encoding="utf-8"))

        self.assertEqual(datos["conjunto"], "sintetico-1")
        self.assertEqual(datos["semilla"], 11)
        self.assertEqual(datos["epoca"], 2)
        self.assertEqual(datos["guardadoEn"], "2026-12-06T10:00:00+00:00")
        self.assertEqual(datos["version"], 1)

    def test_un_parte_a_medias_se_ignora_y_no_reanuda(self) -> None:
        manejador = self.manejador()
        manejador.guardar(4)
        temporal = manejador.checkpoints / (NOMBRE_CHECKPOINT + ".parte")
        temporal.write_text('{"version": 1, "epoca": 9', encoding="utf-8")

        estado = self.manejador().leer()

        self.assertTrue(estado.reanudando)
        self.assertEqual(estado.epoca, 4, "el temporal roto no puede pisar el bueno")
        self.assertFalse(temporal.exists(), "el temporal se limpia al reanudar")

    def test_otro_conjunto_no_se_reanuda_en_silencio(self) -> None:
        self.manejador().guardar(5)

        estado = self.manejador(conjunto="sintetico-2").leer()

        self.assertFalse(estado.reanudando)
        self.assertEqual(estado.epoca, 0)
        assert estado.motivo is not None
        self.assertIn("sintetico-1", estado.motivo)
        self.assertIn("sintetico-2", estado.motivo)
        self.assertIn("de cero", estado.motivo)

    def test_otra_semilla_no_se_reanuda_en_silencio(self) -> None:
        self.manejador().guardar(5)

        estado = self.manejador(semilla=99).leer()

        self.assertFalse(estado.reanudando)
        assert estado.motivo is not None
        self.assertIn("semilla 11", estado.motivo)
        self.assertIn("99", estado.motivo)

    def test_un_checkpoint_de_otra_version_es_un_error_que_se_explica(self) -> None:
        manejador = self.manejador()
        manejador.preparar()
        (manejador.checkpoints / NOMBRE_CHECKPOINT).write_text(
            json.dumps({"version": 99, "epoca": 2, "conjunto": "sintetico-1", "semilla": 11}),
            encoding="utf-8",
        )

        with self.assertRaises(CheckpointInvalido) as capturado:
            manejador.leer()

        self.assertIn("otra versión", str(capturado.exception))

    def test_un_checkpoint_ilegible_es_un_error_que_se_explica(self) -> None:
        manejador = self.manejador()
        manejador.preparar()
        (manejador.checkpoints / NOMBRE_CHECKPOINT).write_text("{roto", encoding="utf-8")

        with self.assertRaises(CheckpointInvalido) as capturado:
            manejador.leer()

        self.assertIn("no se puede leer", str(capturado.exception))

    # -- registro ------------------------------------------------------

    def test_el_registro_sobrevive_a_varias_sesiones(self) -> None:
        self.manejador().registrar("inicio", gpu="L4")
        self.manejador().registrar("epoca", numero=1, perdida=0.5)

        eventos = self.manejador().leer_registro()

        self.assertEqual([evento["evento"] for evento in eventos], ["inicio", "epoca"])
        self.assertEqual(eventos[1]["numero"], 1)
        self.assertIn("instante", eventos[0])

    def test_una_linea_rota_del_registro_se_reporta(self) -> None:
        manejador = self.manejador()
        manejador.registrar("inicio")
        archivo = manejador.registros / NOMBRE_REGISTRO
        with archivo.open("a", encoding="utf-8") as abierto:
            abierto.write("{a medias\n")

        with self.assertRaises(RegistroIlegible) as capturado:
            manejador.leer_registro()

        self.assertIn("línea 2", str(capturado.exception))

    def test_guardar_una_epoca_cero_es_un_error_de_uso(self) -> None:
        with self.assertRaises(ValueError):
            self.manejador().guardar(0)

    def test_los_resultados_se_escriben_y_se_leen(self) -> None:
        manejador = self.manejador()
        ruta = manejador.guardar_resultado("metricas", {"exactitud": 0.93})
        self.assertEqual(ruta.parent, self.carpeta / "resultados")
        datos = json.loads(ruta.read_text(encoding="utf-8"))
        self.assertAlmostEqual(datos["exactitud"], 0.93)


if __name__ == "__main__":
    unittest.main()
