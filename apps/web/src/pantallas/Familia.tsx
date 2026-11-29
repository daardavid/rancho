import { useRef, useState } from 'react'

import type { Familia as FamiliaLeida } from '@rancho/api-contracts'

import { useHato } from '../api/hato'
import { useCorregirFiliacion, useFamilia } from '../api/nacimientos'
import { nombreVisible, puedeRegistrarNacimiento, puedeSerMadre, puedeSerPadre } from '../dominio/animal'
import { esConflictoDeVersion, mensajeDeError } from '../dominio/mensajes'
import { diaLegible, instanteLegible } from '../dominio/fechas'
import {
  MOTIVOS_DE_LA_MADRE,
  PRECISIONES_DE_FECHA,
  certezaDeFiliacion,
  motivoDeInferencia,
  opcionesElegibles,
} from '../dominio/etiquetas'
import type { Animal, FichaCompleta } from '../dominio/tipos'
import { irA } from '../ruta'
import { AvisoDeError, Cargando } from '../ui/Avisos'
import { BotonPrincipal, BotonSecundario } from '../ui/Botones'
import { CampoDeArea, CampoDeFecha, CampoDeTexto } from '../ui/Campos'
import { Desplegable } from '../ui/Desplegable'
import { Pildoras } from '../ui/Pildoras'
import { Segmentado } from '../ui/Segmentado'
import { ElegirPadre } from './ElegirPadre'
import { ladoDePadreElegido, padreSinElegir, type EstadoDePadre } from './padre'

/**
 * Madre, padre y crías de la ficha, con la historia de correcciones debajo.
 *
 * La filiación no es un dato de la ficha: corregirla no cambia el nombre, el
 * sexo ni la tenencia. Lo que estaba queda en la historia.
 */

const OPCIONES_DE_FECHA = opcionesElegibles(PRECISIONES_DE_FECHA)
const OPCIONES_DE_MOTIVO = opcionesElegibles(MOTIVOS_DE_LA_MADRE)

type Lado = {
  readonly certeza: 'observed' | 'inferred' | 'unknown'
  readonly animalId: string | null
  readonly motivo: 'parto_visto' | 'dicho_de_trabajador' | 'unico_toro' | 'otro' | null
  readonly externo?: { readonly nombre: string; readonly nota: string | null } | null
}
type MotivoMadre = 'parto_visto' | 'dicho_de_trabajador' | 'otro'
type Opcion = { readonly id: string; readonly nombre: string | null }

export function Familia({ animal }: { readonly animal: FichaCompleta }) {
  const familia = useFamilia(animal.id)
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [guardado, setGuardado] = useState(false)

  return (
    <section className="ficha__seccion">
      <h2 className="ficha__titulo">Familia</h2>
      {puedeRegistrarNacimiento(animal) ? (
        <BotonSecundario
          tono="tinta"
          alTocar={() => {
            irA({ nombre: 'nacimiento', madreId: animal.id })
          }}
        >
          Registrar nacimiento
        </BotonSecundario>
      ) : null}

      {familia.isPending ? <Cargando que="Trayendo la familia…" /> : null}
      {familia.isError ? <AvisoDeError error={familia.error} /> : null}

      {familia.data === undefined ? null : (
        <Contenido
          animalId={animal.id}
          familia={familia.data}
          corrigiendo={corrigiendo}
          guardado={guardado}
          alCorregir={() => {
            setGuardado(false)
            setCorrigiendo(true)
          }}
          alCancelar={() => {
            setCorrigiendo(false)
          }}
          alGuardar={() => {
            setCorrigiendo(false)
            setGuardado(true)
          }}
          recargarFamilia={async () => {
            const resultado = await familia.refetch()
            return resultado.data
          }}
        />
      )}
    </section>
  )
}

function Contenido({
  animalId,
  familia,
  corrigiendo,
  guardado,
  alCorregir,
  alCancelar,
  alGuardar,
  recargarFamilia,
}: {
  readonly animalId: string
  readonly familia: FamiliaLeida
  readonly corrigiendo: boolean
  readonly guardado: boolean
  readonly alCorregir: () => void
  readonly alCancelar: () => void
  readonly alGuardar: () => void
  readonly recargarFamilia: () => Promise<FamiliaLeida | undefined>
}) {
  const hato = useHato()
  const animales = hato.data?.animales ?? []
  const filiacion = familia.filiacion
  const vacia = filiacion === null && familia.crias.length === 0

  if (corrigiendo && filiacion !== null) {
    return (
      <Correccion
        animalId={animalId}
        familia={familia}
        animales={animales}
        alCancelar={alCancelar}
        alGuardar={alGuardar}
        recargarFamilia={recargarFamilia}
      />
    )
  }

  return (
    <>
      {guardado ? (
        <p className="aviso aviso--bien" role="status">
          Corrección guardada. La certeza anterior quedó en la historia.
        </p>
      ) : null}
      {vacia ? <p className="campo__ayuda">Todavía no hay madre, padre ni crías anotadas.</p> : null}
      {filiacion === null ? null : (
        <dl className="datos">
          <Dato etiqueta="Nació" valor={textoDeFecha(filiacion.fechaNacimiento, filiacion.precisionFecha)} />
          <Dato
            etiqueta="Madre"
            valor={textoDeLado(
              filiacion.madre,
              familia.madre === null ? null : nombreVisible(familia.madre),
              'la',
            )}
          />
          <Dato
            etiqueta="Padre"
            valor={textoDePadre(
              filiacion.padre,
              familia.padre === null ? null : nombreVisible(familia.padre),
            )}
          />
          {filiacion.nota === null ? null : <Dato etiqueta="Nota" valor={filiacion.nota} />}
        </dl>
      )}
      {familia.crias.length === 0 ? null : (
        <ul className="lista lista--planas">
          {familia.crias.map((cria) => (
            <li key={`${cria.animal.id}-${cria.como}`} className="arete">
              <button
                type="button"
                className="enlace"
                onClick={() => {
                  irA({ nombre: 'ficha', animalId: cria.animal.id })
                }}
              >
                {nombreVisible(cria.animal)}
              </button>
              <span className="arete__estado">
                {cria.como === 'madre' ? 'Como madre' : 'Como padre'} · {certezaDeFiliacion(cria.certeza)}
                {cria.motivo === null ? '' : ` (${motivoDeInferencia(cria.motivo)})`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {filiacion === null ? null : (
        <>
          <BotonSecundario tono="tinta" alTocar={alCorregir}>
            Corregir filiación
          </BotonSecundario>
          <Desplegable
            titulo="Historia de la filiación"
            resumen={
              filiacion.correcciones.length === 0
                ? 'sin correcciones'
                : `${String(filiacion.correcciones.length)} ${filiacion.correcciones.length === 1 ? 'corrección' : 'correcciones'}`
            }
          >
            {filiacion.correcciones.length === 0 ? (
              <p className="campo__ayuda">Nadie ha corregido la filiación.</p>
            ) : (
              <ul className="lista lista--planas">
                {filiacion.correcciones.map((correccion, indice) => (
                  <li key={`${correccion.correctedAt}-${indice}`} className="correccion">
                    <p className="correccion__campo">
                      Madre: antes{' '}
                      {textoDeLado(
                        correccion.madre,
                        nombreDe(correccion.madre.animalId, animales, familia.referidos),
                        'la',
                      )}
                    </p>
                    <p className="correccion__campo">
                      Padre: antes{' '}
                      {textoDePadre(
                        correccion.padre,
                        nombreDe(correccion.padre.animalId, animales, familia.referidos),
                      )}
                    </p>
                    {correccion.fechaNacimiento === null || correccion.precisionFecha === null ? null : (
                      <p className="correccion__campo">
                        Nació: antes{' '}
                        {textoDeFecha(correccion.fechaNacimiento, correccion.precisionFecha)}
                      </p>
                    )}
                    {correccion.nota === null ? null : (
                      <p className="correccion__campo">Nota: antes {correccion.nota}</p>
                    )}
                    <p className="correccion__motivo">Por qué: {correccion.motivo}</p>
                    <p className="correccion__cuando">{instanteLegible(correccion.correctedAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Desplegable>
        </>
      )}
    </>
  )
}

function Correccion({
  animalId,
  familia,
  animales,
  alCancelar,
  alGuardar,
  recargarFamilia,
}: {
  readonly animalId: string
  readonly familia: FamiliaLeida
  readonly animales: readonly Animal[]
  readonly alCancelar: () => void
  readonly alGuardar: () => void
  readonly recargarFamilia: () => Promise<FamiliaLeida | undefined>
}) {
  const filiacion = familia.filiacion
  const corregir = useCorregirFiliacion(animalId)
  const envio = useRef<{ contenido: string; commandId: string } | null>(null)

  // La versión y el nombre con los que se abrió. Si la consulta cambia mientras
  // se escribe, el envío sigue con esta versión: una versión vieja choca y no
  // pisa el padre que ya quedó. Solo cerrar o recargar vuelve a leer.
  const [version, setVersion] = useState(filiacion?.version ?? 1)
  const [nombreDelPadre, setNombreDelPadre] = useState(
    familia.padre === null ? null : nombreVisible(familia.padre),
  )
  const [motivo, setMotivo] = useState('')
  const [nota, setNota] = useState(filiacion?.nota ?? '')
  const [precision, setPrecision] = useState<'exact' | 'approximate' | 'unknown'>(
    filiacion?.precisionFecha ?? 'unknown',
  )
  const [fecha, setFecha] = useState(filiacion?.fechaNacimiento ?? '')
  const [madreId, setMadreId] = useState(filiacion?.madre.animalId ?? '')
  const [certezaMadre, setCertezaMadre] = useState<'observed' | 'inferred' | 'unknown' | ''>(
    filiacion?.madre.certeza ?? 'unknown',
  )
  const [motivoMadre, setMotivoMadre] = useState<MotivoMadre | ''>(motivoMadreDe(filiacion?.madre.motivo))
  const [padre, setPadre] = useState<EstadoDePadre>(estadoDesdePadre(filiacion?.padre))
  const [aviso, setAviso] = useState<string | null>(null)

  if (filiacion === null) {
    return null
  }

  const aplicarLectura = (leida: FamiliaLeida): void => {
    const actual = leida.filiacion
    setVersion(actual?.version ?? 1)
    setNota(actual?.nota ?? '')
    setPrecision(actual?.precisionFecha ?? 'unknown')
    setFecha(actual?.fechaNacimiento ?? '')
    setMadreId(actual?.madre.animalId ?? '')
    setCertezaMadre(actual?.madre.certeza ?? 'unknown')
    setMotivoMadre(motivoMadreDe(actual?.madre.motivo))
    setPadre(estadoDesdePadre(actual?.padre))
    setNombreDelPadre(leida.padre === null ? null : nombreVisible(leida.padre))
    setMotivo('')
    setAviso(null)
    envio.current = null
    corregir.reset()
  }

  const recargar = (): void => {
    void recargarFamilia().then((leida) => {
      if (leida !== undefined) {
        aplicarLectura(leida)
      }
    })
  }

  if (esConflictoDeVersion(corregir.error)) {
    const mensaje = mensajeDeError(corregir.error)
    // La consulta puede seguir en la versión que se envió. Ese padre es el de
    // antes, no el que quedó. Solo se nombra si una lectura posterior trajo
    // otra versión. El borrador conserva la suya hasta que se recarga.
    const nombreLeido = familia.padre === null ? null : nombreVisible(familia.padre)
    const padreVigente =
      filiacion.version === version ? null : textoDePadre(filiacion.padre, nombreLeido)
    return (
      <div className="aviso aviso--ojo" role="alert">
        <p className="aviso__titulo">{mensaje.quePaso}</p>
        <p className="aviso__quehacer">
          {padreVigente === null
            ? 'Tu corrección no se guardó.'
            : `Tu corrección no se guardó. El padre que quedó: ${padreVigente}.`}
        </p>
        <p className="aviso__quehacer">{mensaje.queHacer}</p>
        <BotonPrincipal alTocar={recargar}>Recargar la corrección</BotonPrincipal>
        <BotonSecundario tono="tinta" alTocar={alCancelar}>
          Cerrar
        </BotonSecundario>
      </div>
    )
  }

  const madres = opcionesDeMadre(animales, familia.madre)
  // El buscador no ofrece a la propia cría. El atajo, en cambio, cuenta los
  // toros activos del hato completo: si la cría hoy es toro, también cuenta.
  const candidatos = animales.filter((animal) => animal.id !== animalId && puedeSerPadre(animal))
  const toroUnico = unicoToroElegible(animales, animalId)

  const guardar = (): void => {
    if (corregir.isPending) {
      return
    }
    const limpio = motivo.trim()
    if (limpio === '') {
      setAviso('Escribe por qué se corrige.')
      return
    }
    if (precision !== 'unknown' && fecha === '') {
      setAviso('Elige el día o marca la fecha en «No sé».')
      return
    }
    if (madreId !== '' && certezaMadre === '') {
      setAviso('Di si viste a la madre, si la inferiste o si no sabes.')
      return
    }
    const madre = ladoMadre(madreId, certezaMadre, motivoMadre)
    if (typeof madre === 'string') {
      setAviso(madre)
      return
    }
    const ladoPadre = ladoDePadreElegido(padre)
    if (typeof ladoPadre === 'string') {
      setAviso(ladoPadre)
      return
    }

    const cuerpo = {
      version,
      motivo: limpio,
      fechaNacimiento: precision === 'unknown' ? null : fecha,
      precisionFecha: precision === 'unknown' ? null : precision,
      madre,
      padre: ladoPadre,
      nota: nota.trim() === '' ? null : nota.trim(),
    }
    const clave = JSON.stringify(cuerpo)
    if (envio.current === null || envio.current.contenido !== clave) {
      envio.current = { contenido: clave, commandId: crypto.randomUUID() }
    }
    corregir.mutate({ commandId: envio.current.commandId, ...cuerpo }, { onSuccess: alGuardar })
  }

  return (
    <form
      className="formulario"
      onSubmit={(evento) => {
        evento.preventDefault()
        guardar()
      }}
    >
      <p className="campo__ayuda">
        Se corrige quién es la madre o el padre. El nombre, el sexo y la tenencia de la cría no se
        tocan.
      </p>
      <CampoDeTexto etiqueta="Por qué se corrige" valor={motivo} alCambiar={setMotivo} maxLength={2000} />
      <Segmentado
        etiqueta="Fecha de nacimiento"
        opciones={OPCIONES_DE_FECHA}
        valor={precision}
        alElegir={(valor) => {
          setPrecision(valor as 'exact' | 'approximate' | 'unknown')
        }}
      />
      {precision === 'unknown' ? null : <CampoDeFecha etiqueta="Día" valor={fecha} alCambiar={setFecha} />}
      <label className="campo">
        <span className="campo__etiqueta">Madre</span>
        <select
          className="campo__entrada"
          value={madreId}
          onChange={(evento) => {
            const id = evento.target.value
            setMadreId(id)
            // Elegir madre no es decir que se la vio. La certeza queda en blanco
            // hasta que alguien la marque; «No sé» en el desplegable es no saber quién es.
            setCertezaMadre(id === '' ? 'unknown' : certezaMadre === 'unknown' ? '' : certezaMadre)
          }}
        >
          <option value="">No sé</option>
          {madres.map((opcion) => (
            <option key={opcion.id} value={opcion.id}>
              {opcion.nombre ?? 'Sin nombre o seña'}
            </option>
          ))}
        </select>
      </label>
      {madreId === '' ? null : (
        <Segmentado
          etiqueta="Certeza de la madre"
          opciones={[
            { valor: 'observed', texto: 'La vi' },
            { valor: 'inferred', texto: 'Inferida' },
            { valor: 'unknown', texto: 'No sé' },
          ]}
          valor={certezaMadre}
          alElegir={(valor) => {
            const certeza = valor as 'observed' | 'inferred' | 'unknown'
            setCertezaMadre(certeza)
            if (certeza === 'unknown') {
              setMadreId('')
            }
          }}
        />
      )}
      {certezaMadre === 'inferred' ? (
        <Pildoras
          etiqueta="Por qué queda inferida"
          opciones={OPCIONES_DE_MOTIVO}
          valor={motivoMadre}
          alElegir={(valor) => {
            setMotivoMadre(valor as MotivoMadre)
          }}
        />
      ) : null}
      <ElegirPadre
        candidatos={candidatos}
        toroUnico={toroUnico}
        estado={padre}
        nombreRespaldo={nombreDelPadre}
        alCambiar={setPadre}
      />
      <CampoDeArea etiqueta="Nota" valor={nota} alCambiar={setNota} maxLength={2000} />
      {aviso === null ? null : (
        <p className="aviso aviso--ojo" role="alert">
          {aviso}
        </p>
      )}
      {corregir.isError ? <AvisoDeError error={corregir.error} /> : null}
      <BotonSecundario tono="verde" alTocar={guardar}>
        {corregir.isPending ? 'Guardando…' : 'Guardar corrección'}
      </BotonSecundario>
      <BotonSecundario tono="tinta" alTocar={alCancelar}>
        Cancelar
      </BotonSecundario>
    </form>
  )
}

/**
 * «Inferido: único toro» solo si hay un toro activo en el hato y ese toro
 * puede ser padre de esta cría. Cero, varios, o la propia cría: no hay atajo.
 */
function unicoToroElegible(animales: readonly Animal[], criaId: string): Animal | undefined {
  const torosActivos = animales.filter(
    (animal) => animal.categoria === 'bull' && animal.activo !== false,
  )
  if (torosActivos.length !== 1) {
    return undefined
  }
  const unico = torosActivos[0]
  if (unico === undefined || unico.id === criaId || !puedeSerPadre(unico)) {
    return undefined
  }
  return unico
}

function opcionesDeMadre(
  animales: readonly Animal[],
  actual: FamiliaLeida['madre'],
): Opcion[] {
  const lista: Opcion[] = animales
    .filter((animal) => puedeSerMadre(animal))
    .map((animal) => ({ id: animal.id, nombre: animal.nombre }))
  if (actual !== null && !lista.some((opcion) => opcion.id === actual.id)) {
    lista.unshift({ id: actual.id, nombre: actual.nombre })
  }
  return lista
}

function estadoDesdePadre(padre: Lado | undefined): EstadoDePadre {
  if (padre === undefined || padre.certeza === 'unknown' || (padre.animalId === null && (padre.externo ?? null) === null)) {
    return { ...padreSinElegir, certeza: 'unknown' }
  }
  if (padre.externo != null) {
    return {
      animalId: null,
      modoExterno: true,
      nombreExterno: padre.externo.nombre,
      notaExterna: padre.externo.nota ?? '',
      certeza: padre.certeza === 'inferred' ? 'inferred' : 'observed',
      motivo: motivoMadreDe(padre.motivo),
    }
  }
  if (padre.motivo === 'unico_toro') {
    return {
      animalId: padre.animalId,
      modoExterno: false,
      nombreExterno: '',
      notaExterna: '',
      certeza: 'unico_toro',
      motivo: '',
    }
  }
  return {
    animalId: padre.animalId,
    modoExterno: false,
    nombreExterno: '',
    notaExterna: '',
    certeza: padre.certeza,
    motivo: motivoMadreDe(padre.motivo),
  }
}

function motivoMadreDe(motivo: string | null | undefined): MotivoMadre | '' {
  if (motivo === 'parto_visto' || motivo === 'dicho_de_trabajador' || motivo === 'otro') {
    return motivo
  }
  return ''
}

function ladoVacio(): Lado {
  return { certeza: 'unknown', animalId: null, motivo: null }
}

function ladoMadre(madreId: string, certeza: string, motivo: MotivoMadre | ''): Lado | string {
  if (madreId === '' || certeza === 'unknown') {
    return ladoVacio()
  }
  if (certeza === 'observed') {
    return { certeza: 'observed', animalId: madreId, motivo: null }
  }
  if (motivo === '') {
    return 'Di por qué la madre queda inferida.'
  }
  return { certeza: 'inferred', animalId: madreId, motivo }
}

function textoDeFecha(fecha: string | null, precision: string | null): string {
  if (fecha === null || precision === null) {
    return 'No sé'
  }
  const dia = diaLegible(fecha)
  return precision === 'approximate' ? `${dia}, aproximada` : dia
}

function textoDePadre(lado: Lado, nombre: string | null): string {
  const externo = lado.externo ?? null
  if (externo !== null && lado.certeza !== 'unknown') {
    const nota = externo.nota === null || externo.nota === '' ? '' : ` · ${externo.nota}`
    if (lado.certeza === 'observed') {
      return `${externo.nombre} (de fuera) · Lo vi${nota}`
    }
    const motivo = lado.motivo === null ? '' : ` (${motivoDeInferencia(lado.motivo)})`
    return `${externo.nombre} (de fuera) · Inferido${motivo}${nota}`
  }
  return textoDeLado(lado, nombre, 'lo')
}

function textoDeLado(lado: Lado, nombre: string | null, visto: 'la' | 'lo'): string {
  if (lado.certeza === 'unknown') {
    return 'No sé'
  }
  const quien = nombre ?? 'un animal'
  if (lado.certeza === 'observed') {
    return `${visto === 'la' ? 'La vi' : 'Lo vi'} · ${quien}`
  }
  const motivo = lado.motivo === null ? 'sin motivo' : motivoDeInferencia(lado.motivo)
  return `${visto === 'la' ? 'Inferida' : 'Inferido'} (${motivo}) · ${quien}`
}

function nombreDe(
  animalId: string | null,
  animales: readonly Animal[],
  referidos: readonly { readonly id: string; readonly nombre: string | null }[],
): string | null {
  if (animalId === null) {
    return null
  }
  // La familia ya resolvió a quien la historia cita, aunque ya no esté activo.
  // El hato solo entra si ese id no vino en la lectura.
  const referido = referidos.find((animal) => animal.id === animalId)
  if (referido !== undefined) {
    return nombreVisible(referido)
  }
  const animal = animales.find((candidato) => candidato.id === animalId)
  return animal === undefined ? null : nombreVisible(animal)
}

function Dato({ etiqueta, valor }: { readonly etiqueta: string; readonly valor: string }) {
  return (
    <div className="dato">
      <dt className="dato__etiqueta">{etiqueta}</dt>
      <dd className="dato__valor">{valor}</dd>
    </div>
  )
}
