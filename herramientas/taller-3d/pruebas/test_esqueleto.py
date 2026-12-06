"""El esqueleto base de R-74 y el mapeo de huesos que pide el taller.

Es el criterio de terminado más importante de R-75: el mapeo al esqueleto base
tiene que estar completo. Si el esqueleto de la vista cambia, estas pruebas lo
dicen antes de que se genere una vaca que la jornada no sabe mover.
"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from taller_3d.errores import MapeoIncompleto
from taller_3d.esqueleto import (
    ALIAS_POR_DEFECTO,
    _clave,
    leer_esqueleto_base,
    mapear_huesos,
    mapeo_completo,
    renombrar_en_orden,
)

from .ayudas import esqueleto_real


class EsqueletoBaseTest(unittest.TestCase):
    def test_lee_el_esqueleto_de_la_vista(self) -> None:
        esqueleto = esqueleto_real()

        self.assertGreaterEqual(len(esqueleto.huesos), 20)
        self.assertEqual(esqueleto.raiz.nombre, "raiz")
        self.assertAlmostEqual(esqueleto.alto_de_referencia_m, 1.45)
        self.assertEqual(esqueleto.problemas(), ())

    def test_todos_los_huesos_que_pide_inc_015_estan(self) -> None:
        """Columna, cuello, cabeza, mandíbula, cola y cuatro patas con sus articulaciones."""
        nombres = set(esqueleto_real().nombres)

        for obligatorio in (
            "raiz",
            "pelvis",
            "columna-lumbar",
            "columna-toracica",
            "cuello",
            "cabeza",
            "mandibula",
            "cola-1",
            "cola-2",
            "cola-3",
        ):
            with self.subTest(hueso=obligatorio):
                self.assertIn(obligatorio, nombres)
        for pata in ("delantera-izq", "delantera-der", "trasera-izq", "trasera-der"):
            for articulacion in ("pata", "cana", "pezuna"):
                with self.subTest(pata=pata, articulacion=articulacion):
                    self.assertIn(f"{articulacion}-{pata}", nombres)
        self.assertIn("codo-delantera-izq", nombres)
        self.assertIn("rodilla-trasera-der", nombres)

    def test_el_esqueleto_esta_ordenado_del_padre_al_hijo(self) -> None:
        """Así lo usan la vista y el taller: recorrer hacia adelante siempre alcanza."""
        vistos: set[str] = set()

        for hueso in esqueleto_real().huesos:
            if hueso.padre is not None:
                with self.subTest(hueso=hueso.nombre):
                    self.assertIn(hueso.padre, vistos)
            vistos.add(hueso.nombre)

    def test_las_cuatro_pezunas_pisan_el_piso(self) -> None:
        esqueleto = esqueleto_real()
        posiciones = esqueleto.posiciones_de_reposito()

        for nombre in (
            "pezuna-delantera-izq",
            "pezuna-delantera-der",
            "pezuna-trasera-izq",
            "pezuna-trasera-der",
        ):
            with self.subTest(pezuna=nombre):
                self.assertAlmostEqual(posiciones[nombre][1], 0.0, places=6)

    def test_un_esqueleto_sin_archivo_rompe_con_mensaje(self) -> None:
        with tempfile.TemporaryDirectory() as temporal:
            with self.assertRaises(MapeoIncompleto) as error:
                leer_esqueleto_base(Path(temporal) / "no-existe.ts")

        self.assertIn("R-74", str(error.exception))

    def test_un_esqueleto_cambiado_de_forma_rompe_con_mensaje(self) -> None:
        with tempfile.TemporaryDirectory() as temporal:
            archivo = Path(temporal) / "esqueleto.ts"
            archivo.write_text("export const OTRACOSA = [] as const\n", encoding="utf-8")
            with self.assertRaises(MapeoIncompleto) as error:
                leer_esqueleto_base(archivo)

        self.assertIn("ESQUELETO_BASE", str(error.exception))

    def test_detecta_un_esqueleto_con_dos_raices(self) -> None:
        esqueleto = esqueleto_real()
        huesos = tuple(
            hueso.__class__(nombre=hueso.nombre, padre=None, posicion=hueso.posicion)
            if hueso.nombre in {"pelvis", "columna-toracica"}
            else hueso
            for hueso in esqueleto.huesos
        )
        roto = esqueleto.__class__(huesos=huesos, alto_de_referencia_m=1.45)

        problemas = roto.problemas()
        self.assertTrue(problemas)
        self.assertTrue(any("sin padre" in problema for problema in problemas))


class MapeoTest(unittest.TestCase):
    def test_el_mapeo_cubre_todos_los_huesos_del_esqueleto(self) -> None:
        esqueleto = esqueleto_real()
        tabla = mapeo_completo(esqueleto)

        self.assertEqual(set(tabla), set(esqueleto.nombres))
        for nombre, alias in tabla.items():
            with self.subTest(hueso=nombre):
                self.assertTrue(alias, f"«{nombre}» se quedó sin alias")

    def test_el_mapeo_es_disjunto(self) -> None:
        """Un nombre del rig no puede ser dos huesos: adivinar cruzaría dos miembros."""
        dueno: dict[str, str] = {}

        for nombre, alias in mapeo_completo(esqueleto_real()).items():
            for candidato in alias:
                with self.subTest(alias=candidato):
                    self.assertNotIn(_clave(candidato), dueno)
                dueno[_clave(candidato)] = nombre

    def test_mapea_un_rig_de_estilo_blender(self) -> None:
        esqueleto = esqueleto_real()
        rig = [alias[0] for alias in (ALIAS_POR_DEFECTO[n] for n in esqueleto.nombres)]
        mapeo = mapear_huesos(rig, esqueleto=esqueleto)

        self.assertEqual(mapeo.huesos_sin_mapear, ())
        self.assertEqual(mapeo.por_hueso_base["pezuna-delantera-izq"], "hoof.l")
        self.assertEqual(mapeo.por_hueso_base["pezuna-trasera-izq"], "backhoof.l")
        self.assertEqual(
            mapeo.nombre_base("backhoof.r"),
            "pezuna-trasera-der",
        )

    def test_mapea_un_rig_de_estilo_mixamo(self) -> None:
        esqueleto = esqueleto_real()
        # Lo mínimo con nombres de Mixamo y los alias del taller para el resto.
        rig = ["Root", "Hips", "Spine", "Chest", "Neck", "Head", "Jaw", "Tail", "Tail02", "Tail03"]
        rig += [alias[0] for alias in (ALIAS_POR_DEFECTO[n] for n in esqueleto.nombres[10:])]

        mapeo = mapear_huesos(rig, esqueleto=esqueleto)

        self.assertEqual(mapeo.huesos_sin_mapear, ())
        self.assertEqual(mapeo.por_hueso_base["pelvis"], "Hips")
        self.assertEqual(mapeo.por_hueso_base["columna-toracica"], "Chest")

    def test_ignora_mayusculas_puntos_y_guiones_bajos(self) -> None:
        esqueleto = esqueleto_real()
        rig = [
            alias[0].upper().replace(".", "_")
            for alias in (ALIAS_POR_DEFECTO[n] for n in esqueleto.nombres)
        ]

        mapeo = mapear_huesos(rig, esqueleto=esqueleto)

        self.assertEqual(mapeo.huesos_sin_mapear, ())

    def test_falla_y_dice_que_hueso_falta(self) -> None:
        esqueleto = esqueleto_real()
        rig = [
            alias[0]
            for nombre, alias in ALIAS_POR_DEFECTO.items()
            if nombre != "pezuna-trasera-der"
        ]

        with self.assertRaises(MapeoIncompleto) as error:
            mapear_huesos(rig, esqueleto=esqueleto)

        self.assertIn("pezuna-trasera-der", str(error.exception))
        self.assertIn("mapeo_huesos", str(error.exception))

    def test_acepta_alias_extra_de_la_configuracion(self) -> None:
        esqueleto = esqueleto_real()
        rig = [alias[0] for alias in (ALIAS_POR_DEFECTO[n] for n in esqueleto.nombres)]
        rig[13] = "pezuña_delantera_izq"

        with self.assertRaises(MapeoIncompleto):
            mapear_huesos(rig, esqueleto=esqueleto)

        mapeo = mapear_huesos(
            rig,
            esqueleto=esqueleto,
            alias={"pezuna-delantera-izq": ("pezuña_delantera_izq",)},
        )
        self.assertEqual(mapeo.por_hueso_base["pezuna-delantera-izq"], "pezuña_delantera_izq")

    def test_rechaza_un_alias_que_apunta_a_un_hueso_inexistente(self) -> None:
        with self.assertRaises(MapeoIncompleto) as error:
            mapeo_completo(esqueleto_real(), alias={"pata-voladora": ("wing.l",)})

        self.assertIn("pata-voladora", str(error.exception))

    def test_renombrar_en_orden_devuelve_rig_a_base(self) -> None:
        esqueleto = esqueleto_real()
        rig = [alias[0] for alias in (ALIAS_POR_DEFECTO[n] for n in esqueleto.nombres)]
        mapeo = mapear_huesos(rig, esqueleto=esqueleto)

        renombres = renombrar_en_orden(mapeo, esqueleto)

        self.assertEqual(set(renombres), set(rig))
        self.assertEqual(
            set(renombres.values()),
            set(esqueleto.nombres),
        )


if __name__ == "__main__":
    unittest.main()
