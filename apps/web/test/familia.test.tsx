import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../src/App'

import {
  ANIMAL,
  CUANDO,
  CUENTA,
  animalDeLista,
  fichaDeAnimal,
  montarApi,
  pintarApp,
  sesionAbierta,
  type Peticion,
} from './ayudas'

afterEach(() => {
  vi.unstubAllGlobals()
  window.location.hash = ''
})

const MADRE_VIEJA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MADRE_ACTUAL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const FILIACION = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

const VISTA_VACIA = {
  animalId: ANIMAL,
  nombre: 'Cría',
  categoria: 'calf',
  activo: true,
  pesos: [],
  ultimoPesaje: null,
  huecos: [],
}

describe('Familia: historia de la filiación', () => {
  it('al abrirla muestra la fecha, la nota y el nombre anteriores', async () => {
    const usuario = userEvent.setup()
    montarApi({
      'GET /api/session': sesionAbierta(),
      'GET /api/animals': () => ({ estado: 200, cuerpo: { animales: [] } }),
      [`GET /api/animals/${ANIMAL}`]: () => ({
        estado: 200,
        cuerpo: fichaDeAnimal({ nombre: 'Cría', sexo: 'male', categoria: 'calf' }),
      }),
      [`GET /api/read-models/animal-growth/${ANIMAL}`]: () => ({ estado: 200, cuerpo: VISTA_VACIA }),
      [`GET /api/animals/${ANIMAL}/weights`]: () => ({
        estado: 200,
        cuerpo: { animalId: ANIMAL, pesos: [] },
      }),
      [`GET /api/animals/${ANIMAL}/family`]: () => ({
        estado: 200,
        cuerpo: {
          filiacion: {
            id: FILIACION,
            criaId: ANIMAL,
            madre: { certeza: 'observed', animalId: MADRE_ACTUAL, motivo: null },
            padre: { certeza: 'unknown', animalId: null, motivo: null, externo: null },
            nota: null,
            fechaNacimiento: '2026-04-02',
            precisionFecha: 'exact',
            version: 2,
            recordedBy: CUENTA,
            recordedAt: CUANDO,
            correcciones: [
              {
                madre: { certeza: 'observed', animalId: MADRE_VIEJA, motivo: null },
                padre: { certeza: 'unknown', animalId: null, motivo: null, externo: null },
                nota: 'parto en el corral norte',
                fechaNacimiento: '2026-03-15',
                precisionFecha: 'approximate',
                motivo: 'la fecha del parto estaba mal',
                correctedBy: CUENTA,
                correctedAt: CUANDO,
              },
            ],
          },
          madre: {
            id: MADRE_ACTUAL,
            nombre: 'La Nueva',
            sexo: 'female',
            categoria: 'cow',
          },
          padre: null,
          crias: [],
          // La Vieja ya no está en el hato: el nombre sale de esta lectura.
          referidos: [
            {
              id: MADRE_VIEJA,
              nombre: 'La Vieja',
              sexo: 'female',
              categoria: 'cow',
            },
            {
              id: MADRE_ACTUAL,
              nombre: 'La Nueva',
              sexo: 'female',
              categoria: 'cow',
            },
          ],
        },
      }),
    })

    pintarApp(`#/animal/${ANIMAL}`)

    const historia = await screen.findByRole('button', { name: /Historia de la filiación/ })
    const nota = screen.getByText(/parto en el corral norte/)
    const fecha = screen.getByText(/15 mar 2026, aproximada/)
    // El desplegable deja el texto montado y oculto hasta que se abre.
    expect(nota.closest('[hidden]')).not.toBeNull()
    expect(fecha.closest('[hidden]')).not.toBeNull()

    await usuario.click(historia)

    expect(nota.closest('[hidden]')).toBeNull()
    expect(fecha.closest('[hidden]')).toBeNull()
    expect(screen.getByText(/Nota: antes parto en el corral norte/)).toBeDefined()
    expect(screen.getByText(/Nació: antes 15 mar 2026, aproximada/)).toBeDefined()
    expect(screen.getByText(/La vi · La Vieja/)).toBeDefined()
  })
})

const VACA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

function correcciones(peticiones: readonly Peticion[]): Peticion[] {
  return peticiones.filter(
    (peticion) =>
      peticion.metodo === 'POST' && peticion.ruta === `/api/animals/${ANIMAL}/parentage/corrections`,
  )
}

describe('Familia: corregir filiación', () => {
  it('elegir madre desde «No sé» no marca «La vi» y no guarda sin certeza', async () => {
    const usuario = userEvent.setup()
    const api = montarApi({
      'GET /api/session': sesionAbierta(),
      'GET /api/animals': () => ({
        estado: 200,
        cuerpo: {
          animales: [
            animalDeLista({
              id: VACA,
              nombre: 'La Pinta',
              categoria: 'cow',
              sexo: 'female',
              tenencia: 'ranch',
            }),
          ],
        },
      }),
      'GET /api/paddocks': () => ({
        estado: 200,
        cuerpo: { potreros: [], sinAsignacion: 0, desconocidos: 0 },
      }),
      [`GET /api/animals/${ANIMAL}`]: () => ({
        estado: 200,
        cuerpo: fichaDeAnimal({ nombre: 'Cría', sexo: 'female', categoria: 'calf' }),
      }),
      [`GET /api/animals/${ANIMAL}/location`]: () => ({
        estado: 200,
        cuerpo: { vigente: null, historia: [] },
      }),
      [`GET /api/read-models/animal-growth/${ANIMAL}`]: () => ({ estado: 200, cuerpo: VISTA_VACIA }),
      [`GET /api/animals/${ANIMAL}/weights`]: () => ({
        estado: 200,
        cuerpo: { animalId: ANIMAL, pesos: [] },
      }),
      [`GET /api/animals/${ANIMAL}/family`]: () => ({
        estado: 200,
        cuerpo: {
          filiacion: {
            id: FILIACION,
            criaId: ANIMAL,
            madre: { certeza: 'unknown', animalId: null, motivo: null },
            padre: { certeza: 'unknown', animalId: null, motivo: null, externo: null },
            nota: null,
            fechaNacimiento: null,
            precisionFecha: null,
            version: 1,
            recordedBy: CUENTA,
            recordedAt: CUANDO,
            correcciones: [],
          },
          madre: null,
          padre: null,
          crias: [],
          referidos: [],
        },
      }),
      [`POST /api/animals/${ANIMAL}/parentage/corrections`]: (peticion) => {
        const cuerpo = peticion.cuerpo as {
          madre: { certeza: string; animalId: string | null; motivo: null }
        }
        return {
          estado: 200,
          cuerpo: {
            id: FILIACION,
            criaId: ANIMAL,
            madre: cuerpo.madre,
            padre: { certeza: 'unknown', animalId: null, motivo: null, externo: null },
            nota: null,
            fechaNacimiento: null,
            precisionFecha: null,
            version: 2,
            recordedBy: CUENTA,
            recordedAt: CUANDO,
            correcciones: [],
          },
        }
      },
    })

    pintarApp(`#/animal/${ANIMAL}`)
    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    await usuario.selectOptions(await screen.findByLabelText('Madre'), VACA)

    const certeza = screen.getByRole('radiogroup', { name: 'Certeza de la madre' })
    expect(within(certeza).getByRole('radio', { name: 'La vi' })).toHaveProperty('checked', false)
    expect(within(certeza).getByRole('radio', { name: 'Inferida' })).toHaveProperty('checked', false)
    expect(within(certeza).getByRole('radio', { name: 'No sé' })).toHaveProperty('checked', false)

    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'sí era La Pinta')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    expect(
      await screen.findByText('Di si viste a la madre, si la inferiste o si no sabes.'),
    ).toBeDefined()
    expect(correcciones(api.peticiones)).toEqual([])

    await usuario.click(within(certeza).getByRole('radio', { name: 'La vi' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(1)
    })
    expect(correcciones(api.peticiones)[0]?.cuerpo).toMatchObject({
      madre: { certeza: 'observed', animalId: VACA, motivo: null },
    })
  })

  it('muestra al toro de fuera como texto', async () => {
    montarApi({
      'GET /api/session': sesionAbierta(),
      'GET /api/animals': () => ({ estado: 200, cuerpo: { animales: [] } }),
      [`GET /api/animals/${ANIMAL}`]: () => ({
        estado: 200,
        cuerpo: fichaDeAnimal({ nombre: 'Cría', sexo: 'male', categoria: 'calf' }),
      }),
      [`GET /api/read-models/animal-growth/${ANIMAL}`]: () => ({ estado: 200, cuerpo: VISTA_VACIA }),
      [`GET /api/animals/${ANIMAL}/weights`]: () => ({
        estado: 200,
        cuerpo: { animalId: ANIMAL, pesos: [] },
      }),
      [`GET /api/animals/${ANIMAL}/family`]: () => ({
        estado: 200,
        cuerpo: {
          filiacion: {
            id: FILIACION,
            criaId: ANIMAL,
            madre: { certeza: 'unknown', animalId: null, motivo: null },
            padre: {
              certeza: 'inferred',
              animalId: null,
              motivo: 'dicho_de_trabajador',
              externo: { nombre: 'Moro', nota: 'prestado de don X' },
            },
            nota: null,
            fechaNacimiento: null,
            precisionFecha: null,
            version: 1,
            recordedBy: CUENTA,
            recordedAt: CUANDO,
            correcciones: [],
          },
          madre: null,
          padre: null,
          crias: [],
          referidos: [],
        },
      }),
    })

    pintarApp(`#/animal/${ANIMAL}`)
    expect(
      await screen.findByText('Moro (de fuera) · Inferido (Dicho de un trabajador) · prestado de don X'),
    ).toBeDefined()
  })
})

const MORO = 'abababab-abab-4aba-8aba-abababababab'
const PINTO = 'cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd'
const OTRO_TORO = 'efefefef-efef-4efe-8efe-efefefefefef'
const MACHO = '12121212-1212-4121-8121-121212121212'

function marca(valor: string) {
  return {
    id: crypto.randomUUID(),
    tipo: 'siniiga' as const,
    valor,
    desde: '2025-03-01',
    estado: 'active' as const,
    cambiadaEl: null,
    recordedBy: CUENTA,
    recordedAt: CUANDO,
  }
}

function filiacionDeMoro() {
  return {
    id: FILIACION,
    criaId: ANIMAL,
    madre: { certeza: 'unknown' as const, animalId: null, motivo: null },
    padre: {
      certeza: 'inferred' as const,
      animalId: MORO,
      motivo: 'unico_toro' as const,
      externo: null,
    },
    nota: null,
    fechaNacimiento: null,
    precisionFecha: null,
    version: 1,
    recordedBy: CUENTA,
    recordedAt: CUANDO,
    correcciones: [],
  }
}

const SARDO = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'

function padreSardo() {
  return { certeza: 'observed' as const, animalId: SARDO, motivo: null, externo: null }
}

function familiaDeMoro() {
  return {
    filiacion: filiacionDeMoro(),
    madre: null,
    padre: { id: MORO, nombre: 'Moro', sexo: 'male', categoria: 'bull' },
    crias: [],
    referidos: [{ id: MORO, nombre: 'Moro', sexo: 'male', categoria: 'bull' }],
  }
}

function familiaDeSardo() {
  return {
    filiacion: { ...filiacionDeMoro(), version: 2, padre: padreSardo() },
    madre: null,
    padre: { id: SARDO, nombre: 'Sardo', sexo: 'male', categoria: 'bull' },
    crias: [],
    referidos: [{ id: SARDO, nombre: 'Sardo', sexo: 'male', categoria: 'bull' }],
  }
}

describe('Corregir filiación: el padre guardado', () => {
  it('con Pinto como único toro muestra la inferencia de Moro y el atajo sin marcar', async () => {
    const usuario = userEvent.setup()
    const api = montarApi(rutasDeCorreccion([pinto()]))
    pintarApp(`#/animal/${ANIMAL}`)

    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    expect(await screen.findByText('Moro')).toBeDefined()
    expect(screen.getByText('Quedó inferido: único toro.')).toBeDefined()
    const atajo = screen.getByRole('button', { name: 'Inferido: único toro (Pinto)' })
    expect(atajo).toHaveProperty('ariaPressed', 'false')
    const certeza = screen.getByRole('radiogroup', { name: 'Certeza del padre' })
    expect(within(certeza).getByRole('radio', { name: 'Inferido' })).toHaveProperty('checked', true)
    expect(within(certeza).getByRole('radio', { name: 'Lo vi' })).toHaveProperty('checked', false)

    await usuario.type(screen.getByLabelText('Nota'), 'solo la nota')
    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'faltaba la nota')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(1)
    })
    expect(correcciones(api.peticiones)[0]?.cuerpo).toMatchObject({
      nota: 'solo la nota',
      padre: { certeza: 'inferred', animalId: MORO, motivo: 'unico_toro', externo: null },
    })
  })

  it('con varios toros activos sigue mostrando la inferencia de Moro', async () => {
    const usuario = userEvent.setup()
    const api = montarApi(
      rutasDeCorreccion([
        pinto(),
        animalDeLista({ id: OTRO_TORO, nombre: 'Canelo', categoria: 'bull', sexo: 'male' }),
        animalDeLista({ id: MORO, nombre: 'Moro', categoria: 'bull', sexo: 'male' }),
      ]),
    )
    pintarApp(`#/animal/${ANIMAL}`)

    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    expect(await screen.findByText('Moro')).toBeDefined()
    expect(screen.getByText('Quedó inferido: único toro.')).toBeDefined()
    expect(screen.queryByRole('button', { name: /Inferido: único toro/ })).toBeNull()
    const certeza = screen.getByRole('radiogroup', { name: 'Certeza del padre' })
    expect(within(certeza).getByRole('radio', { name: 'Inferido' })).toHaveProperty('checked', true)

    await usuario.type(screen.getByLabelText('Nota'), 'solo la nota')
    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'faltaba la nota')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(1)
    })
    expect(correcciones(api.peticiones)[0]?.cuerpo).toMatchObject({
      padre: { certeza: 'inferred', animalId: MORO, motivo: 'unico_toro', externo: null },
    })
  })

  it('no ofrece a la cría como padre y sí a otro macho activo', async () => {
    const usuario = userEvent.setup()
    montarApi(
      rutasDeCorreccion(
        [
          animalDeLista({
            id: ANIMAL,
            nombre: 'La cría',
            categoria: 'bull',
            sexo: 'male',
            marcas: [marca('MX-CRIA')],
          }),
          animalDeLista({
            id: MACHO,
            nombre: 'Lucero',
            categoria: 'calf',
            sexo: 'male',
            marcas: [marca('MX-OTRO')],
          }),
        ],
        { sexo: 'male', categoria: 'bull', nombre: 'La cría' },
        true,
      ),
    )
    pintarApp(`#/animal/${ANIMAL}`)

    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    expect(screen.queryByRole('button', { name: /Inferido: único toro/ })).toBeNull()

    await usuario.type(screen.getByLabelText('Buscar el padre'), 'MX-CRIA')
    expect(await screen.findByText(/Ningún macho activo coincide/)).toBeDefined()
    await usuario.clear(screen.getByLabelText('Buscar el padre'))
    await usuario.type(screen.getByLabelText('Buscar el padre'), 'MX-OTRO')
    await usuario.click(await screen.findByRole('button', { name: /Lucero/ }))
    expect(screen.getByText('Lucero')).toBeDefined()
  })

  it('con la cría y otro toro activos no ofrece el atajo y guarda al otro con Lo vi', async () => {
    const usuario = userEvent.setup()
    const api = montarApi(
      rutasDeCorreccion(
        [
          animalDeLista({
            id: ANIMAL,
            nombre: 'La cría',
            categoria: 'bull',
            sexo: 'male',
            marcas: [marca('MX-CRIA')],
          }),
          animalDeLista({
            id: OTRO_TORO,
            nombre: 'Canelo',
            categoria: 'bull',
            sexo: 'male',
            marcas: [marca('MX-CANELO')],
          }),
        ],
        { sexo: 'male', categoria: 'bull', nombre: 'La cría' },
        true,
      ),
    )
    pintarApp(`#/animal/${ANIMAL}`)

    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    expect(screen.queryByRole('button', { name: /Inferido: único toro/ })).toBeNull()

    await usuario.type(screen.getByLabelText('Buscar el padre'), 'MX-CRIA')
    expect(await screen.findByText(/Ningún macho activo coincide/)).toBeDefined()
    await usuario.clear(screen.getByLabelText('Buscar el padre'))
    await usuario.type(screen.getByLabelText('Buscar el padre'), 'MX-CANELO')
    await usuario.click(await screen.findByRole('button', { name: /Canelo/ }))

    const certeza = screen.getByRole('radiogroup', { name: 'Certeza del padre' })
    await usuario.click(within(certeza).getByRole('radio', { name: 'Lo vi' }))
    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'es Canelo, lo vi')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(1)
    })
    expect(correcciones(api.peticiones)[0]?.cuerpo).toMatchObject({
      padre: { certeza: 'observed', animalId: OTRO_TORO, motivo: null, externo: null },
    })
  })

  it('si el único toro activo es la propia cría, no ofrece el atajo', async () => {
    const usuario = userEvent.setup()
    montarApi(
      rutasDeCorreccion(
        [
          animalDeLista({
            id: ANIMAL,
            nombre: 'La cría',
            categoria: 'bull',
            sexo: 'male',
          }),
        ],
        { sexo: 'male', categoria: 'bull', nombre: 'La cría' },
        true,
      ),
    )
    pintarApp(`#/animal/${ANIMAL}`)

    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    expect(screen.queryByRole('button', { name: /Inferido: único toro/ })).toBeNull()
    expect(screen.getByLabelText('Buscar el padre')).toBeDefined()
  })

  it('si la consulta cambia mientras se anota, guarda con la versión abierta y conserva el padre nuevo', async () => {
    const usuario = userEvent.setup()
    let generacion = 1
    let envios = 0
    const lectura = () => (generacion === 1 ? familiaDeMoro() : familiaDeSardo())
    const base = rutasDeCorreccion([pinto()])
    const api = montarApi({
      ...base,
      [`GET /api/animals/${ANIMAL}/family`]: () => ({ estado: 200, cuerpo: lectura() }),
      [`POST /api/animals/${ANIMAL}/parentage/corrections`]: () => {
        envios += 1
        if (envios === 1) {
          return { estado: 409, cuerpo: { codigo: 'version_conflict' } }
        }
        return {
          estado: 200,
          cuerpo: {
            ...filiacionDeMoro(),
            version: 3,
            nota: 'nota después',
            padre: padreSardo(),
          },
        }
      },
    })

    const cliente = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false },
        mutations: { retry: false },
      },
    })
    window.location.hash = `#/animal/${ANIMAL}`
    render(
      <QueryClientProvider client={cliente}>
        <App />
      </QueryClientProvider>,
    )

    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    expect(screen.getByText('Moro')).toBeDefined()
    await usuario.type(screen.getByLabelText('Nota'), 'solo la nota')

    generacion = 2
    act(() => {
      cliente.setQueryData(['familia', ANIMAL], lectura())
    })
    // El borrador sigue con el padre con el que se abrió.
    expect(screen.getByText('Moro')).toBeDefined()
    expect(screen.queryByText('Sardo')).toBeNull()

    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'faltaba la nota')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(1)
    })
    expect(correcciones(api.peticiones)[0]?.cuerpo).toMatchObject({
      version: 1,
      nota: 'solo la nota',
      padre: { certeza: 'inferred', animalId: MORO, motivo: 'unico_toro', externo: null },
    })
    expect(
      await screen.findByText('Alguien más cambió esta ficha mientras la tenías abierta.'),
    ).toBeDefined()
    expect(screen.getByText(/El padre que quedó: Lo vi · Sardo/)).toBeDefined()
    expect(screen.queryByText('Corrección guardada. La certeza anterior quedó en la historia.')).toBeNull()

    await usuario.click(screen.getByRole('button', { name: 'Recargar la corrección' }))
    expect(await screen.findByText('Sardo')).toBeDefined()
    expect(screen.queryByText(/El padre que quedó/)).toBeNull()

    await usuario.type(screen.getByLabelText('Nota'), 'nota después')
    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'ya vi a Sardo')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(2)
    })
    expect(correcciones(api.peticiones)[1]?.cuerpo).toMatchObject({
      version: 2,
      nota: 'nota después',
      padre: { certeza: 'observed', animalId: SARDO, motivo: null, externo: null },
    })
  })

  it('tras el conflicto no presenta el padre de la versión enviada si la caché no se releyó', async () => {
    const usuario = userEvent.setup()
    let generacion = 1
    let envios = 0
    const lectura = () => (generacion === 1 ? familiaDeMoro() : familiaDeSardo())
    const base = rutasDeCorreccion([pinto()])
    const api = montarApi({
      ...base,
      [`GET /api/animals/${ANIMAL}/family`]: () => ({ estado: 200, cuerpo: lectura() }),
      [`POST /api/animals/${ANIMAL}/parentage/corrections`]: () => {
        envios += 1
        if (envios === 1) {
          return { estado: 409, cuerpo: { codigo: 'version_conflict' } }
        }
        return {
          estado: 200,
          cuerpo: {
            ...filiacionDeMoro(),
            version: 3,
            nota: 'nota después',
            padre: padreSardo(),
          },
        }
      },
    })

    const cliente = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false },
        mutations: { retry: false },
      },
    })
    window.location.hash = `#/animal/${ANIMAL}`
    render(
      <QueryClientProvider client={cliente}>
        <App />
      </QueryClientProvider>,
    )

    await usuario.click(await screen.findByRole('button', { name: 'Corregir filiación' }))
    expect(screen.getByText('Moro')).toBeDefined()

    // El servidor ya tiene al padre nuevo. La caché del cliente sigue en la versión 1.
    generacion = 2

    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'faltaba la nota')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(1)
    })
    expect(correcciones(api.peticiones)[0]?.cuerpo).toMatchObject({
      version: 1,
      padre: { certeza: 'inferred', animalId: MORO, motivo: 'unico_toro', externo: null },
    })

    const aviso = await screen.findByRole('alert')
    expect(aviso.textContent).toMatch(/Tu corrección no se guardó/)
    expect(aviso.textContent).not.toMatch(/El padre que quedó/)
    expect(aviso.textContent).not.toMatch(/Moro/)

    await act(async () => {
      await cliente.refetchQueries({ queryKey: ['familia', ANIMAL] })
    })
    expect(await screen.findByText(/El padre que quedó: Lo vi · Sardo/)).toBeDefined()
    expect(screen.getByRole('alert').textContent).not.toMatch(/Moro/)
    expect(correcciones(api.peticiones)).toHaveLength(1)

    await usuario.click(screen.getByRole('button', { name: 'Recargar la corrección' }))
    expect(await screen.findByText('Sardo')).toBeDefined()
    expect(screen.queryByText(/El padre que quedó/)).toBeNull()

    await usuario.type(screen.getByLabelText('Nota'), 'nota después')
    await usuario.type(screen.getByLabelText('Por qué se corrige'), 'ya vi a Sardo')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    await waitFor(() => {
      expect(correcciones(api.peticiones)).toHaveLength(2)
    })
    expect(correcciones(api.peticiones)[1]?.cuerpo).toMatchObject({
      version: 2,
      nota: 'nota después',
      padre: { certeza: 'observed', animalId: SARDO, motivo: null, externo: null },
    })
  })
})

function pinto() {
  return animalDeLista({ id: PINTO, nombre: 'Pinto', categoria: 'bull', sexo: 'male' })
}

function rutasDeCorreccion(
  animales: readonly Record<string, unknown>[],
  ficha: Record<string, unknown> = { nombre: 'Cría', sexo: 'male', categoria: 'calf' },
  sinPadre = false,
) {
  const filiacion = sinPadre
    ? {
        ...filiacionDeMoro(),
        padre: { certeza: 'unknown' as const, animalId: null, motivo: null, externo: null },
      }
    : filiacionDeMoro()
  return {
    'GET /api/session': sesionAbierta(),
    'GET /api/animals': () => ({ estado: 200, cuerpo: { animales } }),
    [`GET /api/animals/${ANIMAL}`]: () => ({
      estado: 200,
      cuerpo: fichaDeAnimal(ficha),
    }),
    [`GET /api/read-models/animal-growth/${ANIMAL}`]: () => ({ estado: 200, cuerpo: VISTA_VACIA }),
    [`GET /api/animals/${ANIMAL}/weights`]: () => ({
      estado: 200,
      cuerpo: { animalId: ANIMAL, pesos: [] },
    }),
    [`GET /api/animals/${ANIMAL}/family`]: () => ({
      estado: 200,
      cuerpo: {
        filiacion,
        madre: null,
        padre: sinPadre ? null : { id: MORO, nombre: 'Moro', sexo: 'male', categoria: 'bull' },
        crias: [],
        referidos: sinPadre ? [] : [{ id: MORO, nombre: 'Moro', sexo: 'male', categoria: 'bull' }],
      },
    }),
    [`POST /api/animals/${ANIMAL}/parentage/corrections`]: () => ({
      estado: 200,
      cuerpo: { ...filiacionDeMoro(), version: 2, nota: 'solo la nota' },
    }),
  }
}
