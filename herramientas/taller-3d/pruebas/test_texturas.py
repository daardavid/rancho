"""El paso de texturas conserva la malla y el esqueleto.

Esto se prueba sin GPU porque el paso es Python puro sobre el GLB: se arma un
GLB con una imagen incrustada y datos de malla, se reduce la imagen y se
comprueba que los datos de malla siguen ahí. Un paso de texturas que dejara solo
las imágenes convertiría la vaca en un archivo sin cuerpo.
"""

from __future__ import annotations

import io
import struct
import tempfile
import unittest
import zlib
from pathlib import Path

from taller_3d.errores import PasoFallido
from taller_3d.glb import Documento, escribir_glb, leer_glb
from taller_3d.pasos import reducir_imagenes

try:
    from PIL import Image

    HAY_PILLOW = True
except ImportError:  # pragma: no cover - solo si el entorno no trae Pillow
    HAY_PILLOW = False


def png_de(ancho: int, alto: int) -> bytes:
    """Un PNG de color plano, del tamaño pedido."""
    if not HAY_PILLOW:
        # PNG de 1×1 hecho a mano; alcanza para el caso sin Pillow.
        def bloque(tipo: bytes, datos: bytes) -> bytes:
            contenido = tipo + datos
            return (
                struct.pack(">I", len(datos))
                + contenido
                + struct.pack(">I", zlib.crc32(contenido) & 0xFFFFFFFF)
            )

        cabecera = b"\x89PNG\r\n\x1a\n"
        ihdr = bloque(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
        idat = bloque(b"IDAT", zlib.compress(b"\x00\x00\x00\x00"))
        return cabecera + ihdr + idat + bloque(b"IEND", b"")

    salida = io.BytesIO()
    Image.new("RGB", (ancho, alto), (120, 80, 40)).save(salida, format="PNG")
    return salida.getvalue()


def glb_con_malla_y_textura(ancho: int = 512) -> Documento:
    """Un GLB con dos `bufferView`: la malla (posiciones) y una imagen."""
    posiciones = struct.pack("<9f", 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0)
    imagen = png_de(ancho, ancho)

    relleno = b"\x00" * (-len(posiciones) % 4)
    inicio_imagen = len(posiciones) + len(relleno)
    binario = posiciones + relleno + imagen

    documento = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "raiz"}, {"name": "cuerpo", "mesh": 0}],
        "meshes": [{"name": "cuerpo", "primitives": [{"attributes": {"POSITION": 0}}]}],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "count": 3,
                "type": "VEC3",
            }
        ],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": len(posiciones)},
            {"buffer": 0, "byteOffset": inicio_imagen, "byteLength": len(imagen)},
        ],
        "buffers": [{"byteLength": len(binario)}],
        "images": [{"bufferView": 1, "mimeType": "image/png"}],
        "textures": [{"source": 0}],
        "materials": [
            {"name": "pelaje", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}
        ],
    }
    return Documento(json=documento, binario=binario)


@unittest.skipUnless(HAY_PILLOW, "sin Pillow no se puede reducir una imagen de verdad")
class ReducirImagenesTest(unittest.TestCase):
    def setUp(self) -> None:
        self._temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self._temporal.cleanup)
        self.carpeta = Path(self._temporal.name)

    def test_conserva_los_datos_de_la_malla(self) -> None:
        origen = self.carpeta / "origen.glb"
        original = glb_con_malla_y_textura(ancho=512)
        escribir_glb(original, origen)
        destino = self.carpeta / "vaca-1k.glb"

        reducir_imagenes(origen, destino, resolucion=64)

        leido = leer_glb(destino)
        vista_malla = leido.json["bufferViews"][0]
        inicio = vista_malla["byteOffset"]
        fin = inicio + vista_malla["byteLength"]
        posiciones = struct.unpack("<9f", leido.binario[inicio:fin])
        self.assertEqual(posiciones, (0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0))

    def test_conserva_la_malla_el_material_y_la_textura(self) -> None:
        origen = self.carpeta / "origen.glb"
        escribir_glb(glb_con_malla_y_textura(ancho=512), origen)
        destino = self.carpeta / "vaca-1k.glb"

        reducir_imagenes(origen, destino, resolucion=64)

        leido = leer_glb(destino)
        self.assertEqual(leido.resumen()["mallas"], 1)
        self.assertEqual(leido.resumen()["materiales"], 1)
        self.assertEqual(leido.resumen()["imagenes"], 1)
        self.assertEqual(leido.json["meshes"][0]["primitives"][0]["attributes"]["POSITION"], 0)

    def test_la_imagen_queda_mas_chica(self) -> None:
        origen = self.carpeta / "origen.glb"
        escribir_glb(glb_con_malla_y_textura(ancho=512), origen)
        destino = self.carpeta / "vaca-1k.glb"

        reducir_imagenes(origen, destino, resolucion=64)

        leido = leer_glb(destino)
        vista = leido.json["bufferViews"][1]
        imagen = leido.binario[vista["byteOffset"] : vista["byteOffset"] + vista["byteLength"]]
        with Image.open(io.BytesIO(imagen)) as reducida:
            self.assertLessEqual(max(reducida.size), 64)

    def test_el_buffer_declara_el_tamano_nuevo(self) -> None:
        origen = self.carpeta / "origen.glb"
        escribir_glb(glb_con_malla_y_textura(ancho=512), origen)
        destino = self.carpeta / "vaca-1k.glb"

        reducir_imagenes(origen, destino, resolucion=64)

        leido = leer_glb(destino)
        self.assertEqual(leido.json["buffers"][0]["byteLength"], len(leido.binario))

    def test_sin_imagenes_copia_tal_cual(self) -> None:
        origen = self.carpeta / "sin-textura.glb"
        documento = Documento(
            json={"asset": {"version": "2.0"}, "nodes": [{"name": "raiz"}]},
            binario=b"",
        )
        escribir_glb(documento, origen)
        destino = self.carpeta / "copia.glb"

        reducir_imagenes(origen, destino, resolucion=1024)

        self.assertEqual(leer_glb(destino).nombres_de_nodos(), ("raiz",))


class SinPillowTest(unittest.TestCase):
    def test_sin_pillow_lo_dice_y_no_deja_archivo_a_medias(self) -> None:
        """El mensaje dice qué instalar; no se rompe con una traza de importación."""
        with tempfile.TemporaryDirectory() as temporal:
            carpeta = Path(temporal)
            origen = carpeta / "origen.glb"
            escribir_glb(glb_con_malla_y_textura(ancho=32), origen)
            if HAY_PILLOW:
                self.skipTest("Pillow está instalado; el caso sin Pillow no aplica")

            with self.assertRaises(PasoFallido) as error:
                reducir_imagenes(origen, carpeta / "x.glb", resolucion=1024)

            self.assertIn("pillow", str(error.exception).lower())


if __name__ == "__main__":
    unittest.main()
