/**
 * Guardar una imagen en grises como PGM o PNG sin dependencias (R-57).
 *
 * El emulador trabaja en `Uint8Array` porque es lo que el lector de producción
 * recibe. Para verlo a ojo hace falta un archivo, y `node:zlib` basta: el PNG
 * sin filtro es una cabecera, los renglones con un byte de filtro y un `deflate`.
 * Nada de esto entra a producción ni se importa desde `packages/captura`.
 */

import { deflateSync } from 'node:zlib'

import type { ImagenEnGris } from './tipos.ts'

/** El PGM binario (`P5`): cabecera en texto y los pixeles tal cual. */
export function codificarPgm(imagen: ImagenEnGris): Uint8Array {
  const cabecera = new TextEncoder().encode(`P5\n${imagen.ancho} ${imagen.alto}\n255\n`)
  const salida = new Uint8Array(cabecera.length + imagen.pixeles.length)
  salida.set(cabecera, 0)
  salida.set(imagen.pixeles, cabecera.length)
  return salida
}

const FIRMA_PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const TABLA_CRC = ((): Uint32Array => {
  const tabla = new Uint32Array(256)
  for (let indice = 0; indice < 256; indice += 1) {
    let valor = indice
    for (let bit = 0; bit < 8; bit += 1) {
      valor = valor & 1 ? 0xedb8_8320 ^ (valor >>> 1) : valor >>> 1
    }
    tabla[indice] = valor >>> 0
  }
  return tabla
})()

function crc32(datos: Uint8Array): number {
  let crc = 0xffff_ffff
  for (const byte of datos) {
    crc = (TABLA_CRC[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)
  }
  return (crc ^ 0xffff_ffff) >>> 0
}

function enteroGrande(valor: number): Uint8Array {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, valor >>> 0, false)
  return bytes
}

function concatenar(partes: readonly Uint8Array[]): Uint8Array {
  const total = partes.reduce((suma, parte) => suma + parte.length, 0)
  const salida = new Uint8Array(total)
  let posicion = 0
  for (const parte of partes) {
    salida.set(parte, posicion)
    posicion += parte.length
  }
  return salida
}

/** Un bloque PNG: longitud, tipo, datos y su CRC. */
function bloque(tipo: string, datos: Uint8Array): Uint8Array {
  const tipoBytes = new TextEncoder().encode(tipo)
  const cuerpo = concatenar([tipoBytes, datos])
  return concatenar([enteroGrande(datos.length), cuerpo, enteroGrande(crc32(cuerpo))])
}

/**
 * PNG en escala de grises de 8 bits. Cada renglón lleva el byte de filtro `0`
 * (sin filtro) adelante, como pide el formato; el resto es el `deflate` de esos
 * renglones.
 */
export function codificarPng(imagen: ImagenEnGris): Uint8Array {
  const { ancho, alto, pixeles } = imagen

  const crudo = new Uint8Array((ancho + 1) * alto)
  for (let y = 0; y < alto; y += 1) {
    const destino = y * (ancho + 1)
    crudo[destino] = 0
    crudo.set(pixeles.subarray(y * ancho, y * ancho + ancho), destino + 1)
  }

  const cabecera = new Uint8Array(13)
  const vista = new DataView(cabecera.buffer)
  vista.setUint32(0, ancho, false)
  vista.setUint32(4, alto, false)
  cabecera[8] = 8
  /** Tipo de color 0: escala de grises. */
  cabecera[9] = 0
  cabecera[10] = 0
  cabecera[11] = 0
  cabecera[12] = 0

  return concatenar([
    FIRMA_PNG,
    bloque('IHDR', cabecera),
    bloque('IDAT', new Uint8Array(deflateSync(crudo))),
    bloque('IEND', new Uint8Array(0)),
  ])
}
