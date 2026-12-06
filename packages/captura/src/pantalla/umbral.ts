/**
 * El umbral de encendido que sale de la propia imagen (R-58).
 *
 * Un lector con un número fijo de gris («todo lo que pase de 128 está
 * encendido») falla en cuanto hay poca luz o un reflejo del sol: lo apagado se
 * ve tan claro como lo encendido de otra parte de la pantalla. Por eso el
 * umbral se calcula de los niveles que la foto trae. Ver
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * El método es el de Otsu: se buscan los dos grupos de niveles que dejan la
 * mayor diferencia entre sus promedios. Es un cálculo de laboratorio, sin
 * dependencias, y con el mismo resultado en cualquier equipo.
 */

/** Los dos grupos de una separación: el nivel que los divide y sus promedios. */
export type Separacion = {
  /** El nivel que separa apagado de encendido, a medio camino de los dos grupos. */
  readonly umbral: number
  /** El promedio del grupo oscuro. */
  readonly bajo: number
  /** El promedio del grupo claro. */
  readonly alto: number
  /** Qué tan lejos quedan los dos grupos, en niveles de gris. */
  readonly separacion: number
  /** Cuántas muestras cayeron en cada grupo. */
  readonly cuentaBaja: number
  readonly cuentaAlta: number
}

/** Cuántos niveles de gris tiene un píxel. */
const NIVELES = 256

/**
 * Separa una lista de niveles en dos grupos por el método de Otsu.
 *
 * Devuelve `null` cuando no se puede separar: con menos de dos muestras, cuando
 * todas valen lo mismo (la pantalla está toda encendida o toda apagada y no hay
 * de dónde sacar el umbral) o cuando un grupo queda vacío. Devolver `null` es
 * parte del contrato: quien llama no inventa un umbral que la imagen no tiene.
 */
export function separarEnDosClases(valores: readonly number[]): Separacion | null {
  if (valores.length < 2) {
    return null
  }

  let minimo = Number.POSITIVE_INFINITY
  let maximo = Number.NEGATIVE_INFINITY
  for (const valor of valores) {
    if (!Number.isFinite(valor)) {
      return null
    }
    minimo = Math.min(minimo, valor)
    maximo = Math.max(maximo, valor)
  }

  if (maximo - minimo < 1e-9) {
    return null
  }

  /** Se reparten los valores en 256 cajas entre el mínimo y el máximo observados. */
  const escala = (NIVELES - 1) / (maximo - minimo)
  const cuentas = new Float64Array(NIVELES)
  const sumas = new Float64Array(NIVELES)
  for (const valor of valores) {
    const caja = Math.min(NIVELES - 1, Math.max(0, Math.round((valor - minimo) * escala)))
    cuentas[caja] = (cuentas[caja] ?? 0) + 1
    sumas[caja] = (sumas[caja] ?? 0) + valor
  }

  const total = valores.length
  let sumaTotal = 0
  for (let caja = 0; caja < NIVELES; caja += 1) {
    sumaTotal += sumas[caja] ?? 0
  }

  let cuentaBaja = 0
  let sumaBaja = 0
  let mejorVarianza = -1
  let mejorCaja = -1

  for (let caja = 0; caja < NIVELES - 1; caja += 1) {
    cuentaBaja += cuentas[caja] ?? 0
    sumaBaja += sumas[caja] ?? 0
    const cuentaAlta = total - cuentaBaja
    if (cuentaBaja === 0 || cuentaAlta === 0) {
      continue
    }

    const mediaBaja = sumaBaja / cuentaBaja
    const mediaAlta = (sumaTotal - sumaBaja) / cuentaAlta
    const varianza = cuentaBaja * cuentaAlta * (mediaAlta - mediaBaja) ** 2
    if (varianza > mejorVarianza) {
      mejorVarianza = varianza
      mejorCaja = caja
    }
  }

  if (mejorCaja < 0) {
    return null
  }

  let cuentaAbajo = 0
  let sumaAbajo = 0
  for (let caja = 0; caja <= mejorCaja; caja += 1) {
    cuentaAbajo += cuentas[caja] ?? 0
    sumaAbajo += sumas[caja] ?? 0
  }
  const cuentaArriba = total - cuentaAbajo
  if (cuentaAbajo === 0 || cuentaArriba === 0) {
    return null
  }

  const bajo = sumaAbajo / cuentaAbajo
  const alto = (sumaTotal - sumaAbajo) / cuentaArriba

  return {
    umbral: (bajo + alto) / 2,
    bajo,
    alto,
    separacion: alto - bajo,
    cuentaBaja: cuentaAbajo,
    cuentaAlta: cuentaArriba,
  }
}

/** La mediana de una lista; `null` si está vacía. */
export function mediana(valores: readonly number[]): number | null {
  return percentil(valores, 0.5)
}

/**
 * El valor bajo el cual queda la fracción `fraccion` de las muestras, de 0 a 1.
 * La mediana es el percentil 0.5; un percentil bajo aguanta que una parte de la
 * imagen se haya ido a un extremo (un reflexión, una sombra).
 */
export function percentil(valores: readonly number[], fraccion: number): number | null {
  if (valores.length === 0) {
    return null
  }
  const ordenados = [...valores].sort((a, b) => a - b)
  const posicion = Math.min(ordenados.length - 1, Math.max(0, Math.round(fraccion * (ordenados.length - 1))))
  return ordenados[posicion] ?? null
}
