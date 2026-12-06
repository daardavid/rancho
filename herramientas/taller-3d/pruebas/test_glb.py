"""Abrir, renombrar y escribir GLB sin GPU.

El ajuste al esqueleto base se hace sobre el JSON del GLB, así que se prueba con
archivos de mentira: un corte al escribir, un glTF que no es GLB, un esqueleto
con dos raíces.
"""

from __future__ import annotations

import struct
import tempfile
import unittest
from pathlib import Path

from taller_3d.errores import GlbIlegible
from taller_3d.esqueleto import mapear_huesos, renombrar_en_orden
from taller_3d.glb import (
    Documento,
    escribir_glb,
    huesos_que_faltan,
    leer_glb,
)
from taller_3d.pasos import _glb_de_mentira, ajustar_al_esqueleto_base

from .ayudas import esqueleto_real


class GlbTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.carpeta = Path(self._temporal.name)

    def test_ida_y_vuelta_conserva_el_contenido(self) -> None:
        original = _glb_de_mentira(huesos=("Root", "Hips", "Spine"), con_malla=True)
        ruta = self.carpeta / "vaca.glb"

        escribir_glb(original, ruta)
        leido = leer_glb(ruta)

        self.assertEqual(leido.nombres_de_nodos(), ("Root", "Hips", "Spine"))
        self.assertEqual(leido.resumen()["mallas"], 1)
        self.assertEqual(leido.json["asset"]["version"], "2.0")

    def test_conserva_el_binario(self) -> None:
        documento = Documento(
            json={
                "asset": {"version": "2.0"},
                "nodes": [{"name": "Root"}],
                "buffers": [{"byteLength": 5}],
            },
            binario=b"\x01\x02\x03\x04\x05",
        )
        ruta = self.carpeta / "con-binario.glb"

        escribir_glb(documento, ruta)
        leido = leer_glb(ruta)

        self.assertEqual(leido.binario, b"\x01\x02\x03\x04\x05")

    def test_escribir_dos_veces_no_hace_crecer_el_archivo(self) -> None:
        documento = Documento(
            json={
                "asset": {"version": "2.0"},
                "nodes": [{"name": "Root"}],
                "buffers": [{"byteLength": 5}],
            },
            binario=b"\x01\x02\x03\x04\x05",
        )
        primera = self.carpeta / "uno.glb"
        segunda = self.carpeta / "dos.glb"

        escribir_glb(documento, primera)
        escribir_glb(leer_glb(primera), segunda)

        self.assertEqual(primera.read_bytes(), segunda.read_bytes())

    def test_un_archivo_que_no_es_glb_lo_dice(self) -> None:
        ruta = self.carpeta / "foto.png"
        # Suficientemente grande para pasar el largo del encabezado, con firma de PNG.
        ruta.write_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00" * 32)

        with self.assertRaises(GlbIlegible) as error:
            leer_glb(ruta)

        self.assertIn("no es un GLB", str(error.exception))

    def test_un_archivo_cortado_lo_dice(self) -> None:
        ruta = self.carpeta / "cortado.glb"
        escribir_glb(_glb_de_mentira(huesos=("Root",), con_malla=True), ruta)
        datos = ruta.read_bytes()
        ruta.write_bytes(datos[:-8])

        with self.assertRaises(GlbIlegible) as error:
            leer_glb(ruta)

        self.assertIn("se cortó", str(error.exception))

    def test_un_glb_vacio_lo_dice(self) -> None:
        ruta = self.carpeta / "vacio.glb"
        ruta.write_bytes(b"glTF")

        with self.assertRaises(GlbIlegible) as error:
            leer_glb(ruta)

        self.assertIn("encabezado", str(error.exception))

    def test_rechaza_otra_version_de_gltf(self) -> None:
        ruta = self.carpeta / "v3.glb"
        contenido = b"{" + b"}" * 3
        total = 12 + 8 + len(contenido)
        ruta.write_bytes(
            struct.pack("<4sII", b"glTF", 3, total)
            + struct.pack("<II", len(contenido), 0x4E4F534A)
            + contenido
        )

        with self.assertRaises(GlbIlegible) as error:
            leer_glb(ruta)

        self.assertIn("versión 3", str(error.exception))

    def test_renombrar_no_toca_los_nodos_que_no_son_huesos(self) -> None:
        original = _glb_de_mentira(huesos=("Root", "Hips"), con_malla=True)
        original.json["nodes"].append({"name": "Cuerpo", "mesh": 0})

        renombrado = original.renombrar({"Hips": "pelvis"})

        self.assertEqual(renombrado.nombres_de_nodos(), ("Root", "pelvis", "Cuerpo"))
        # El documento original no se modifica: se devuelve una copia.
        self.assertEqual(original.nombres_de_nodos(), ("Root", "Hips", "Cuerpo"))

    def test_con_raiz_rechaza_dos_raices(self) -> None:
        documento = Documento(
            json={
                "asset": {"version": "2.0"},
                "nodes": [{"name": "a"}, {"name": "b"}],
            },
            binario=b"",
        )

        with self.assertRaises(GlbIlegible) as error:
            documento.con_raiz("raiz")

        self.assertIn("sin padre", str(error.exception))

    def test_huesos_que_faltan_ignora_mayusculas_y_signos(self) -> None:
        faltan = huesos_que_faltan(
            ["Pezuna_Delantera_Izq", "HEAD"],
            ["pezuna-delantera-izq", "cabeza", "cola-1"],
        )

        self.assertEqual(faltan, ("cabeza", "cola-1"))


class AjusteAlEsqueletoTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.carpeta = Path(self._temporal.name)

    def _rig(self) -> list[str]:
        esqueleto = esqueleto_real()
        from taller_3d.esqueleto import ALIAS_POR_DEFECTO

        return [ALIAS_POR_DEFECTO[nombre][0] for nombre in esqueleto.nombres]

    def test_ajusta_un_rig_al_esqueleto_base(self) -> None:
        esqueleto = esqueleto_real()
        origen = self.carpeta / "esqueleto.glb"
        escribir_glb(_glb_de_mentira(huesos=self._rig(), con_malla=True), origen)
        destino = self.carpeta / "ajustado.glb"

        ajustar_al_esqueleto_base(origen, destino, esqueleto=esqueleto)

        huesos = leer_glb(destino).nombres_de_huesos()
        self.assertEqual(set(huesos), set(esqueleto.nombres))
        self.assertEqual(huesos[0], "raiz")

    def test_el_ajuste_conserva_la_malla(self) -> None:
        esqueleto = esqueleto_real()
        origen = self.carpeta / "esqueleto.glb"
        escribir_glb(_glb_de_mentira(huesos=self._rig(), con_malla=True), origen)
        destino = self.carpeta / "ajustado.glb"

        ajustar_al_esqueleto_base(origen, destino, esqueleto=esqueleto)

        self.assertEqual(leer_glb(destino).resumen()["mallas"], 1)

    def test_un_glb_sin_esqueleto_no_se_ajusta(self) -> None:
        origen = self.carpeta / "malla.glb"
        escribir_glb(_glb_de_mentira(huesos=(), con_malla=True), origen)

        with self.assertRaises(Exception) as error:
            ajustar_al_esqueleto_base(origen, self.carpeta / "x.glb", esqueleto=esqueleto_real())

        self.assertIn("esqueleto", str(error.exception).lower())

    def test_el_ajuste_dos_veces_da_lo_mismo(self) -> None:
        """El paso es determinista: la misma malla y el mismo mapeo, el mismo JSON."""
        esqueleto = esqueleto_real()
        origen = self.carpeta / "esqueleto.glb"
        escribir_glb(_glb_de_mentira(huesos=self._rig(), con_malla=True), origen)

        primero = self.carpeta / "uno.glb"
        segundo = self.carpeta / "dos.glb"
        ajustar_al_esqueleto_base(origen, primero, esqueleto=esqueleto)
        ajustar_al_esqueleto_base(origen, segundo, esqueleto=esqueleto)

        self.assertEqual(primero.read_bytes(), segundo.read_bytes())

    def test_el_renombre_cubre_todos_los_huesos_del_rig(self) -> None:
        esqueleto = esqueleto_real()
        rig = self._rig()
        mapeo = mapear_huesos(rig, esqueleto=esqueleto)

        renombres = renombrar_en_orden(mapeo, esqueleto)

        self.assertEqual(len(renombres), len(esqueleto.nombres))
        for base in esqueleto.nombres:
            with self.subTest(hueso=base):
                self.assertIn(mapeo.por_hueso_base[base], renombres)


if __name__ == "__main__":
    unittest.main()
