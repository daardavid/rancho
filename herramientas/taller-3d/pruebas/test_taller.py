"""Los cinco pasos y el lote completo, con el motor simulado.

No hay GPU: `MotorSimulado` escribe GLB mínimos pero válidos, así que la cadena
foto → malla → esqueleto → ajuste → texturas → final se recorre de verdad. Lo
que se prueba aquí es lo que R-75 pide: que el ajuste al esqueleto base esté
completo, que una raza sin foto quede pendiente sin inventarse, y que un corte a
media tanda no repita lo que ya salió.
"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from taller_3d.configuracion import RazaDelTaller
from taller_3d.esqueleto import ALIAS_POR_DEFECTO
from taller_3d.glb import leer_glb
from taller_3d.pasos import (
    ARCHIVO_AJUSTADO,
    ARCHIVO_ESQUELETO,
    ARCHIVO_FINAL,
    ARCHIVO_MALLA,
    MotorSimulado,
    Pasos,
    rig_simulado,
)
from taller_3d.rutas import Disposicion
from taller_3d.taller import armar_lote, correr_lote, publicar, revisar_salidas

from .ayudas import (
    configuracion_de_mentira,
    escribir_fotos,
    esqueleto_real,
    foto_de_mentira,
)


def configuracion_con_fotos(
    *,
    razas: tuple[str, ...] = ("brahman",),
    version: str = "0.1.0",
) -> object:
    return configuracion_de_mentira(
        razas=tuple(
            RazaDelTaller(raza=nombre, foto=foto_de_mentira(ruta=f"{nombre}.png"))
            for nombre in razas
        ),
        version=version,
    )


class PasosTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.disposicion = Disposicion(self.raiz / "taller").crear()
        escribir_fotos(self.disposicion.raiz, ("brahman.png",))
        self.esqueleto = esqueleto_real()
        self.configuracion = configuracion_con_fotos()
        self.pasos = Pasos(
            motor=MotorSimulado(huesos=rig_simulado(self.esqueleto)),
            esqueleto=self.esqueleto,
        )

    def test_una_raza_recorre_los_cinco_pasos(self) -> None:
        resultado = correr_lote(self.configuracion, self.disposicion, self.pasos)

        self.assertEqual(len(resultado.corridas), 1)
        corrida = resultado.corridas[0]
        self.assertTrue(corrida.hecho, corrida.motivo)
        self.assertEqual(
            [paso.paso for paso in corrida.pasos],
            ["malla", "esqueleto", "ajuste", "texturas", "texturas", "final"],
        )
        carpeta = self.disposicion.salida("0.1.0") / "brahman"
        for archivo in (ARCHIVO_MALLA, ARCHIVO_ESQUELETO, ARCHIVO_AJUSTADO, ARCHIVO_FINAL):
            with self.subTest(archivo=archivo):
                self.assertTrue((carpeta / archivo).is_file())

    def test_el_glb_final_trae_todos_los_huesos_del_esqueleto_base(self) -> None:
        correr_lote(self.configuracion, self.disposicion, self.pasos)

        final = leer_glb(self.disposicion.salida("0.1.0") / "brahman" / ARCHIVO_FINAL)

        self.assertEqual(set(final.nombres_de_huesos()), set(self.esqueleto.nombres))
        self.assertEqual(final.nombres_de_huesos()[0], "raiz")

    def test_el_glb_final_trae_las_dos_texturas(self) -> None:
        correr_lote(self.configuracion, self.disposicion, self.pasos)

        carpeta = self.disposicion.salida("0.1.0") / "brahman"

        self.assertTrue((carpeta / "vaca-1k.glb").is_file())
        self.assertTrue((carpeta / "vaca-2k.glb").is_file())

    def test_un_segundo_lote_reutiliza_lo_que_ya_salio(self) -> None:
        correr_lote(self.configuracion, self.disposicion, self.pasos)

        segunda = correr_lote(self.configuracion, self.disposicion, self.pasos)

        corrida = segunda.corridas[0]
        self.assertTrue(corrida.hecho)
        self.assertTrue(all(paso.reutilizado for paso in corrida.pasos))

    def test_rehacer_repite_todos_los_pasos(self) -> None:
        correr_lote(self.configuracion, self.disposicion, self.pasos)
        pasos = Pasos(
            motor=MotorSimulado(huesos=rig_simulado(self.esqueleto)),
            esqueleto=self.esqueleto,
            rehacer=True,
        )

        segunda = correr_lote(self.configuracion, self.disposicion, pasos)

        self.assertTrue(all(not paso.reutilizado for paso in segunda.corridas[0].pasos))

    def test_un_corte_a_la_mitad_no_pierde_lo_que_salio(self) -> None:
        """Si se pierde el ajuste, la malla y el esqueleto no se rehacen."""
        correr_lote(self.configuracion, self.disposicion, self.pasos)
        carpeta = self.disposicion.salida("0.1.0") / "brahman"
        (carpeta / ARCHIVO_AJUSTADO).unlink()

        segunda = correr_lote(self.configuracion, self.disposicion, self.pasos)

        reutilizados = [paso.paso for paso in segunda.corridas[0].pasos if paso.reutilizado]
        self.assertIn("malla", reutilizados)
        self.assertIn("esqueleto", reutilizados)
        self.assertTrue((carpeta / ARCHIVO_AJUSTADO).is_file())

    def test_una_raza_sin_foto_queda_pendiente_y_no_se_inventa(self) -> None:
        configuracion = configuracion_de_mentira(
            razas=(
                RazaDelTaller(raza="brahman", foto=foto_de_mentira(ruta="brahman.png")),
                RazaDelTaller(raza="holstein"),
            )
        )

        resultado = correr_lote(configuracion, self.disposicion, self.pasos)

        self.assertEqual(resultado.pendientes, ("holstein",))
        self.assertFalse((self.disposicion.salida("0.1.0") / "holstein").exists())
        self.assertIn("Sin foto", resultado.describir())

    def test_solo_rehace_la_raza_pedida(self) -> None:
        escribir_fotos(self.disposicion.raiz, ("brahman.png", "holstein.png"))
        configuracion = configuracion_con_fotos(razas=("brahman", "holstein"))

        resultado = correr_lote(configuracion, self.disposicion, self.pasos, solo=["holstein"])

        self.assertEqual([corrida.raza for corrida in resultado.corridas], ["holstein"])

    def test_una_raza_que_falla_no_tumba_las_demas(self) -> None:
        escribir_fotos(self.disposicion.raiz, ("brahman.png",))
        configuracion = configuracion_de_mentira(
            razas=(
                RazaDelTaller(raza="brahman", foto=foto_de_mentira(ruta="brahman.png")),
                # La foto está declarada pero no existe en Drive.
                RazaDelTaller(raza="suizo", foto=foto_de_mentira(ruta="suizo.png")),
            )
        )

        resultado = correr_lote(configuracion, self.disposicion, self.pasos)

        self.assertEqual([corrida.raza for corrida in resultado.hechas], ["brahman"])
        self.assertEqual([corrida.raza for corrida in resultado.fallidas], ["suizo"])
        self.assertIn("suizo.png", resultado.fallidas[0].motivo)

    def test_un_rig_incompleto_falla_y_dice_que_falta(self) -> None:
        pasos = Pasos(
            motor=MotorSimulado(
                huesos=tuple(
                    ALIAS_POR_DEFECTO[nombre][0]
                    for nombre in self.esqueleto.nombres
                    if nombre != "cola-3"
                )
            ),
            esqueleto=self.esqueleto,
        )

        resultado = correr_lote(self.configuracion, self.disposicion, pasos)

        self.assertTrue(resultado.fallidas)
        self.assertIn("cola-3", resultado.fallidas[0].motivo)


class LoteYPublicacionTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.raiz = Path(self._temporal.name)
        self.recursos = self.raiz / "recursos"
        self.disposicion = Disposicion(self.raiz / "taller").crear()
        self.esqueleto = esqueleto_real()
        escribir_fotos(self.disposicion.raiz, ("brahman.png", "holstein.png"))
        self.configuracion = configuracion_con_fotos(razas=("brahman", "holstein"))
        self.pasos = Pasos(
            motor=MotorSimulado(huesos=rig_simulado(self.esqueleto)),
            esqueleto=self.esqueleto,
        )

    def test_arma_un_lote_con_las_razas_que_salieron(self) -> None:
        resultado = correr_lote(self.configuracion, self.disposicion, self.pasos)

        lote = armar_lote(self.configuracion, self.disposicion, resultado, gpu="L4")

        self.assertEqual([raza.raza for raza in lote.razas], ["brahman", "holstein"])
        self.assertEqual(lote.carpeta, "vacas-0.1.0")
        self.assertEqual(lote.modelos["TRELLIS.2"], "MIT")
        self.assertEqual(lote.modelos["UniRig"], "MIT")

    def test_cada_raza_del_lote_trae_su_vaca_y_su_foto_atribuida(self) -> None:
        resultado = correr_lote(self.configuracion, self.disposicion, self.pasos)
        lote = armar_lote(self.configuracion, self.disposicion, resultado)

        for raza in lote.razas:
            with self.subTest(raza=raza.raza):
                self.assertIn(ARCHIVO_FINAL, [archivo.nombre for archivo in raza.archivos])
                self.assertEqual(raza.foto.autor, "Banco sintético")
                self.assertEqual(len(raza.foto.huella), 64)

    def test_publica_en_rancho_recursos(self) -> None:
        resultado = correr_lote(self.configuracion, self.disposicion, self.pasos)

        publicacion = publicar(
            self.configuracion,
            self.disposicion,
            resultado,
            raiz_recursos=self.recursos,
            gpu="L4",
        )

        self.assertTrue(
            (self.recursos / "3d" / "vacas-0.1.0" / "brahman" / ARCHIVO_FINAL).is_file()
        )
        self.assertTrue(publicacion.manifiesto.is_file())

    def test_revisar_salidas_dice_que_falta(self) -> None:
        correr_lote(self.configuracion, self.disposicion, self.pasos)
        (self.disposicion.salida("0.1.0") / "holstein" / ARCHIVO_FINAL).unlink()

        revision = revisar_salidas(self.configuracion, self.disposicion, self.esqueleto)

        self.assertTrue(revision["brahman"]["archivo"])
        self.assertEqual(revision["brahman"]["faltan"], [])
        self.assertFalse(revision["holstein"]["archivo"])


if __name__ == "__main__":
    unittest.main()
