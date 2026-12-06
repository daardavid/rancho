import { Box3, BufferGeometry, Mesh as Malla, type Object3D } from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { RecursoVista } from './carga.ts'

/**
 * Modelos 3D de los recursos descargados (R-51).
 *
 * Si el paquete «Farm Animals» de Quaternius (R-52) está en `RANCHO_RECURSOS`,
 * la vista usa su malla de vaca; si no está, se queda con la figura simple de
 * `escena3d.ts`. **La vista nunca falla por un recurso faltante**: todo aquí
 * devuelve `null` cuando algo no está, y la escena sigue igual.
 *
 * La malla del recurso se fusiona en una sola geometría para poder dibujar el
 * hato entero con un `InstancedMesh`: mil vacas modelo cuestan lo mismo que mil
 * vacas de caja.
 */

/** Nombres con los que el paquete de Quaternius llama a la vaca. */
const NOMBRES_VACA = ['cow', 'vaca', 'cattle', 'cow_'] as const

/**
 * Pide a un `Object3D` que suelta sus mallas en una sola geometría fusionada,
 * normalizada para que quede de 1 unidad de alto y con las patas en y = 0.
 *
 * Devuelve `null` si no hay ninguna malla con posición.
 */
export function fusionarModelo(objeto: Object3D): BufferGeometry | null {
  objeto.updateMatrixWorld(true)
  const piezas: BufferGeometry[] = []
  objeto.traverse((hijo) => {
    if (!(hijo instanceof Malla)) {
      return
    }
    const geometria = hijo.geometry.clone()
    geometria.applyMatrix4(hijo.matrixWorld)
    // Se descartan los atributos que no todas las mallas comparten: fusionar
    // exige la misma firma de atributos en todas.
    for (const nombre of Object.keys(geometria.attributes)) {
      if (nombre !== 'position' && nombre !== 'normal') {
        geometria.deleteAttribute(nombre)
      }
    }
    if (!geometria.hasAttribute('normal')) {
      geometria.computeVertexNormals()
    }
    piezas.push(geometria)
  })

  if (piezas.length === 0) {
    return null
  }
  const fusionada = mergeGeometries(piezas, false)
  for (const pieza of piezas) {
    pieza.dispose()
  }
  if (fusionada === null) {
    return null
  }

  fusionada.computeBoundingBox()
  const caja = fusionada.boundingBox ?? new Box3()
  const alto = caja.max.y - caja.min.y
  if (!Number.isFinite(alto) || alto <= 0) {
    fusionada.dispose()
    return null
  }
  const escala = 1 / alto
  fusionada.scale(escala, escala, escala)
  fusionada.computeBoundingBox()
  const cajita = fusionada.boundingBox ?? new Box3()
  // Patas en el piso y centro en el origen.
  fusionada.translate(
    -(cajita.min.x + cajita.max.x) / 2,
    -cajita.min.y,
    -(cajita.min.z + cajita.max.z) / 2,
  )
  fusionada.computeBoundingSphere()
  return fusionada
}

function pareceVaca(nombre: string): boolean {
  const limpio = nombre.toLowerCase()
  return NOMBRES_VACA.some((clave) => limpio.includes(clave))
}

/**
 * Busca la malla de vaca dentro de un glTF ya cargado.
 *
 * Prefiere un nodo que se llame como la vaca; si no hay, usa el primer nodo con
 * malla. El paquete trae varios animales y no se quiere dibujar una gallina
 * como vaca.
 */
export function extraerVaca(escena: Object3D): BufferGeometry | null {
  let candidato: Object3D | null = null
  escena.traverse((hijo) => {
    if (candidato === null && pareceVaca(hijo.name)) {
      candidato = hijo
    }
  })
  const geometria = fusionarModelo(candidato ?? escena)
  return geometria
}

/** Extensiones que la vista sabe cargar, en orden de preferencia. */
export const EXTENSIONES_MODELO = ['.glb', '.gltf', '.fbx', '.obj'] as const

/**
 * Archivo del recurso que se intenta cargar: el primero en el orden de
 * preferencia `.glb`, `.gltf`, `.fbx`, `.obj`. Dentro de una extensión
 * prefiere un archivo con nombre de vaca, porque el paquete de Quaternius trae
 * varios animales y no se quiere dibujar una gallina como vaca.
 */
export function archivoDeModelo(recurso: RecursoVista): string | null {
  for (const extension of EXTENSIONES_MODELO) {
    const candidatos = recurso.archivos.filter((archivo) =>
      archivo.toLowerCase().endsWith(extension),
    )
    if (candidatos.length === 0) {
      continue
    }
    const vaca = candidatos.find((archivo) => pareceVaca(archivo))
    return vaca ?? candidatos[0] ?? null
  }
  return null
}

export interface ModeloCargado {
  readonly geometria: BufferGeometry
  readonly recursoId: string
}

/**
 * Carga la geometría de vaca del primer recurso 3D que tenga un modelo.
 *
 * Acepta `.glb`, `.gltf`, `.fbx` y `.obj` con los cargadores de Three.js, sin
 * convertir archivos. Devuelve `null` sin lanzar si no hay recursos, si la
 * descarga falla o si el archivo no es un modelo válido: el que llama se queda
 * con la figura simple.
 */
export async function cargarModeloDeVaca(
  recursos: readonly RecursoVista[],
): Promise<ModeloCargado | null> {
  for (const recurso of recursos) {
    if (recurso.tipo !== '3d') {
      continue
    }
    const archivo = archivoDeModelo(recurso)
    if (archivo === null) {
      continue
    }
    const url = `/recursos/${encodeURIComponent(recurso.tipo)}/${encodeURIComponent(
      `${recurso.id}-${recurso.version}`,
    )}/${archivo.split('/').map(encodeURIComponent).join('/')}`
    try {
      const objeto = await cargarObjeto(url, archivo)
      const geometria = extraerVaca(objeto)
      if (geometria !== null) {
        return { geometria, recursoId: recurso.id }
      }
    } catch {
      // Se intenta el siguiente recurso; sin modelo la vista sigue con figuras.
    }
  }
  return null
}

/** Elige el cargador de Three.js por extensión, sin convertir el archivo. */
async function cargarObjeto(url: string, archivo: string): Promise<Object3D> {
  const extension = archivo.toLowerCase().slice(archivo.lastIndexOf('.'))
  if (extension === '.fbx') {
    return await new FBXLoader().loadAsync(url)
  }
  if (extension === '.obj') {
    return await new OBJLoader().loadAsync(url)
  }
  const gltf = await new GLTFLoader().loadAsync(url)
  return gltf.scene
}
