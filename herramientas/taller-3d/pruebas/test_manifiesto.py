"""El manifiesto se escribe bien con datos falsos.

Criterio de terminado de R-75: al terminar, el taller copia los GLB a
`RANCHO_RECURSOS/3d/vacas-<versión>/` y escribe su entrada en `manifiesto.json`
con licencias de modelos y fotos, tamaño y huella.

Aquí se prueba con un lote de mentira: se comprueba que el manifiesto tenga la
forma que ya lee la vista (`{"version": 1, "recursos": [...]}`), que cada archivo
lleve su licencia, que la foto quede atribuida y que no se pise lo que otros
recursos escribieron.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from taller_3d.errores import PublicacionIncompleta
from taller_3d.licencias import LicenciaNoPermitida
from taller_3d.manifiesto import (
    NOMBRE_MANIFIESTO,
    ArchivoDelLote,
    FotoUsada,
    Lote,
    RazaPublicada,
    huella_sha256,
    leer_manifiesto,
    publicar_lote,
)


def foto_usada(**cambios: str) -> FotoUsada:
    datos = {
        "ruta": "brahman.png",
        "licencia": "CC0-1.0",
        "autor": "Banco sintético",
        "pagina": "https://example.org/fotos/brahman",
        "huella": "a" * 64,
    }
    datos.update(cambios)
    return FotoUsada(**datos)  # type: ignore[arg-type]


def raza_publicada(nombre: str = "brahman", licencia: str = "MIT") -> RazaPublicada:
    return RazaPublicada(
        raza=nombre,
        archivos=(
            ArchivoDelLote(nombre="vaca.glb", bytes=4096, huella="b" * 64, licencia=licencia),
            ArchivoDelLote(nombre="vaca-1k.glb", bytes=2048, huella="c" * 64, licencia=licencia),
        ),
        foto=foto_usada(ruta=f"{nombre}.png"),
        segundos=123.5,
    )


def lote_de_mentira(**cambios: object) -> Lote:
    datos: dict[str, object] = {
        "identificador": "vacas",
        "version": "0.1.0",
        "razas": (raza_publicada(),),
        "modelos": {"TRELLIS.2": "MIT", "UniRig": "MIT"},
        "parametros": {"semilla": 7, "pasos_de_malla": 30, "resolucion_de_malla": 512},
        "gpu": "L4",
    }
    datos.update(cambios)
    return Lote(**datos)  # type: ignore[arg-type]


def escribir_glb_falso(carpeta: Path, nombre: str, contenido: bytes = b"\x00vaca falsa") -> Path:
    """Un archivo `.glb` de mentira: la publicación no mira lo que trae adentro."""
    carpeta.mkdir(parents=True, exist_ok=True)
    ruta = carpeta / nombre
    ruta.write_bytes(contenido)
    return ruta


class LoteTest(unittest.TestCase):
    def test_la_carpeta_es_id_mas_version(self) -> None:
        lote = lote_de_mentira()

        self.assertEqual(lote.carpeta, "vacas-0.1.0")

    def test_suma_los_bytes_de_todas_las_razas(self) -> None:
        lote = lote_de_mentira(razas=(raza_publicada("brahman"), raza_publicada("holstein")))

        self.assertEqual(lote.bytes_totales, 2 * (4096 + 2048))

    def test_un_lote_sin_razas_no_se_publica(self) -> None:
        with self.assertRaises(PublicacionIncompleta):
            lote_de_mentira(razas=())

    def test_una_raza_sin_archivos_no_se_publica(self) -> None:
        with self.assertRaises(PublicacionIncompleta):
            RazaPublicada(
                raza="brahman",
                archivos=(),
                foto=foto_usada(),
            )

    def test_rechaza_una_licencia_de_archivo_no_permitida(self) -> None:
        with self.assertRaises(LicenciaNoPermitida):
            ArchivoDelLote(nombre="vaca.glb", bytes=10, huella="d" * 64, licencia="CC-BY-NC-4.0")

    def test_rechaza_una_licencia_de_modelo_no_permitida(self) -> None:
        with self.assertRaises(LicenciaNoPermitida):
            lote_de_mentira(modelos={"Hunyuan3D": "GPL-3.0"})

    def test_rechaza_una_licencia_de_foto_no_permitida(self) -> None:
        with self.assertRaises(LicenciaNoPermitida):
            FotoUsada(
                ruta="brahman.png",
                licencia="non-commercial",
                autor="alguien",
                pagina="https://example.org",
                huella="e" * 64,
            )


class PublicacionTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name) / "recursos"

    def test_copia_a_3d_vacas_version_y_escribe_entradas(self) -> None:
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")
        escribir_glb_falso(origen / "brahman", "vaca-1k.glb")
        escribir_glb_falso(origen / "holstein", "vaca.glb")
        lote = lote_de_mentira(razas=(raza_publicada("brahman"), raza_publicada("holstein")))

        publicacion = publicar_lote(raiz_recursos=self.raiz, lote=lote, origen=origen)

        self.assertTrue((self.raiz / "3d" / "vacas-0.1.0" / "brahman" / "vaca.glb").is_file())
        self.assertTrue((self.raiz / "3d" / "vacas-0.1.0" / "holstein" / "vaca.glb").is_file())
        self.assertEqual(publicacion.manifiesto, self.raiz / NOMBRE_MANIFIESTO)

        manifiesto = leer_manifiesto(self.raiz)
        self.assertEqual(manifiesto["version"], 1)
        archivos = {entrada["archivo"] for entrada in manifiesto["recursos"]}
        self.assertEqual(
            archivos,
            {
                "vacas-0.1.0/brahman/vaca.glb",
                "vacas-0.1.0/brahman/vaca-1k.glb",
                "vacas-0.1.0/holstein/vaca.glb",
            },
        )

    def test_cada_entrada_trae_licencia_tamano_y_huella(self) -> None:
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb", b"x" * 33)

        publicacion = publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        entrada = next(
            entrada
            for entrada in leer_manifiesto(self.raiz)["recursos"]
            if entrada["archivo"].endswith("brahman/vaca.glb")
        )
        self.assertEqual(entrada["tipo"], "3d")
        self.assertEqual(entrada["version"], "0.1.0")
        self.assertEqual(entrada["licencia"], "MIT")
        self.assertEqual(entrada["bytes"], 33)
        self.assertEqual(len(entrada["huella"]), 64)
        self.assertEqual(entrada["huella"], huella_sha256(origen / "brahman" / "vaca.glb"))
        self.assertIsNone(entrada["url"])
        self.assertEqual(publicacion.huellas["vacas-0.1.0/brahman/vaca.glb"], entrada["huella"])

    def test_el_bloque_del_lote_guarda_modelos_fotos_y_parametros(self) -> None:
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")

        publicar_lote(
            raiz_recursos=self.raiz,
            lote=lote_de_mentira(
                notas=("El lote de prueba usa una sola raza.",),
                parametros={"semilla": 7, "pasos_de_malla": 30},
            ),
            origen=origen,
            ahora=lambda: "2026-12-06T10:00:00+00:00",
        )

        bloque = leer_manifiesto(self.raiz)["lote"]
        self.assertEqual(bloque["id"], "vacas")
        self.assertEqual(bloque["version"], "0.1.0")
        self.assertEqual(bloque["gpu"], "L4")
        self.assertEqual(bloque["generadoEn"], "2026-12-06T10:00:00+00:00")
        self.assertEqual(bloque["modelos"]["TRELLIS.2"]["licencia"], "MIT")
        self.assertIn("PBR", bloque["modelos"]["TRELLIS.2"]["papel"])
        self.assertEqual(bloque["modelos"]["UniRig"]["licencia"], "MIT")
        self.assertEqual(bloque["parametros"]["semilla"], 7)
        self.assertEqual(bloque["notas"], ["El lote de prueba usa una sola raza."])

        raza = bloque["razas"][0]
        self.assertEqual(raza["raza"], "brahman")
        self.assertEqual(raza["foto"]["autor"], "Banco sintético")
        self.assertEqual(raza["foto"]["licencia"], "CC0-1.0")
        self.assertEqual(raza["foto"]["pagina"], "https://example.org/fotos/brahman")
        self.assertEqual(raza["segundos"], 123.5)

    def test_escribe_un_LICENCIAS_txt_legible(self) -> None:
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")

        publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        texto = (self.raiz / "3d" / "vacas-0.1.0" / "LICENCIAS.txt").read_text(encoding="utf-8")
        self.assertIn("TRELLIS.2: MIT", texto)
        self.assertIn("UniRig: MIT", texto)
        self.assertIn("Banco sintético", texto)
        self.assertIn("no es verdad de ningún rancho", texto)

    def test_no_pisa_los_recursos_de_otros(self) -> None:
        """`manifiesto.json` es uno solo: las vacas no pueden borrar lo demás."""
        previo = {
            "version": 1,
            "recursos": [
                {
                    "id": "farm-animals",
                    "tipo": "3d",
                    "version": "1.0.0",
                    "url": "https://example.org/farm.zip",
                    "licencia": "CC0-1.0",
                    "archivo": "farm-animals-1.0.0/farm.zip",
                    "bytes": 100,
                    "huella": "f" * 64,
                    "descargadoEn": "2026-11-01T00:00:00+00:00",
                }
            ],
        }
        self.raiz.mkdir(parents=True, exist_ok=True)
        (self.raiz / NOMBRE_MANIFIESTO).write_text(json.dumps(previo), encoding="utf-8")
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")

        publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        manifiesto = leer_manifiesto(self.raiz)
        ids = [entrada["id"] for entrada in manifiesto["recursos"]]
        self.assertIn("farm-animals", ids)
        self.assertIn("vacas-0.1.0/brahman/vaca.glb", ids)

    def test_republicar_la_misma_version_reemplaza_sus_entradas(self) -> None:
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")
        publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        publicar_lote(
            raiz_recursos=self.raiz,
            lote=lote_de_mentira(),
            origen=origen,
            sobrescribir=True,
        )

        entradas = [
            entrada
            for entrada in leer_manifiesto(self.raiz)["recursos"]
            if entrada["archivo"].startswith("vacas-0.1.0/")
        ]
        self.assertEqual(len(entradas), 1)

    def test_se_niega_a_pisar_una_version_que_ya_existe(self) -> None:
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")
        publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        with self.assertRaises(PublicacionIncompleta) as error:
            publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        self.assertIn("otra versión", str(error.exception))

    def test_un_origen_sin_glb_lo_dice(self) -> None:
        origen = Path(self._temporal.name) / "vacia"
        origen.mkdir()

        with self.assertRaises(PublicacionIncompleta) as error:
            publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        self.assertIn("ninguno de los archivos del lote", str(error.exception))
        self.assertIn("brahman/vaca.glb", str(error.exception))

    def test_solo_copia_los_glb_finales(self) -> None:
        """Los pasos intermedios se quedan en Drive: la jornada no los abre."""
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")
        escribir_glb_falso(origen / "brahman", "malla.glb")
        escribir_glb_falso(origen / "brahman", "esqueleto.glb")

        publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        carpeta = self.raiz / "3d" / "vacas-0.1.0" / "brahman"
        self.assertTrue((carpeta / "vaca.glb").is_file())
        self.assertFalse((carpeta / "malla.glb").exists())
        self.assertFalse((carpeta / "esqueleto.glb").exists())
        archivos = [entrada["archivo"] for entrada in leer_manifiesto(self.raiz)["recursos"]]
        self.assertNotIn("vacas-0.1.0/brahman/malla.glb", archivos)

    def test_un_manifiesto_roto_lo_dice_y_no_lo_pisa(self) -> None:
        self.raiz.mkdir(parents=True, exist_ok=True)
        (self.raiz / NOMBRE_MANIFIESTO).write_text("{ roto", encoding="utf-8")
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")

        with self.assertRaises(PublicacionIncompleta) as error:
            publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        self.assertIn("no es JSON válido", str(error.exception))

    def test_el_manifiesto_se_escribe_completo_o_no_se_escribe(self) -> None:
        """Se escribe aparte y se renombra: un corte no deja el JSON a medias."""
        origen = Path(self._temporal.name) / "salidas"
        escribir_glb_falso(origen / "brahman", "vaca.glb")

        publicar_lote(raiz_recursos=self.raiz, lote=lote_de_mentira(), origen=origen)

        self.assertFalse((self.raiz / f"{NOMBRE_MANIFIESTO}.parte").exists())
        json.loads((self.raiz / NOMBRE_MANIFIESTO).read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
