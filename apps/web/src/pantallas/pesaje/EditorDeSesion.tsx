import { useState, type Dispatch, type SetStateAction } from 'react'

import { ErrorDeApi } from '../../api/http'
import { useRegistrarPesaje } from '../../api/pesajes'
import { borrarBorrador, type BorradorDePesaje } from '../../dominio/borrador'
import type { PesoFechado } from '../../dominio/referenciaDePeso'
import type { Animal } from '../../dominio/tipos'
import { irA } from '../../ruta'
import { AvisoDeError, BotonGrande } from '../../ui/Avisos'
import { BarraDeAccion } from '../../ui/BarraDeAccion'
import { BotonPrincipal } from '../../ui/Botones'
import { CampoDeArea, CampoDeTexto, Seccion } from '../../ui/Campos'
import { Tarjeta } from '../../ui/Tarjeta'
import { AgregarAnimales } from './AgregarAnimales'
import { EncabezadoDelRancho } from '../EncabezadoDelRancho'
import { FechaDelPesaje } from './FechaDelPesaje'
import { abrirFoto, FotosDeLaSesion } from './FotosDeLaSesion'
import { ListaDeLaSesion } from './ListaDeLaSesion'
import { cuerpoDeLaSesion, contarFilas, esPendiente, faltaFecha, nuevoBorrador } from './modelo'
import { ResumenDeLaSesion } from './ResumenDeLaSesion'
import { TarjetaDePeso } from './TarjetaDePeso'
import { useCapturaDeLaSesion } from './useCapturaDeLaSesion'

/**
 * El formulario de la vuelta: arma la sesión con el borrador y la manda en un
 * solo comando. Las piezas de abajo —la fila, la lista, el resumen, las fotos—
 * reciben datos y avisan cambios; aquí vive el envío.
 */
export function EditorDeSesion({
  borrador,
  cuentaId,
  animales,
  porAnimal,
  pesosPorAnimal,
  sinHistoria,
  huboVueltaAnterior,
  alCambiar,
}: {
  readonly borrador: BorradorDePesaje
  readonly cuentaId: string
  readonly animales: readonly Animal[]
  readonly porAnimal: ReadonlyMap<string, Animal>
  readonly pesosPorAnimal: ReadonlyMap<string, readonly PesoFechado[]>
  readonly sinHistoria: boolean
  readonly huboVueltaAnterior: boolean
  readonly alCambiar: Dispatch<SetStateAction<BorradorDePesaje | null>>
}) {
  const registrar = useRegistrarPesaje()
  const [masDatos, setMasDatos] = useState(borrador.nota !== '' || borrador.reportedBy !== '')
  const [intentado, setIntentado] = useState(false)
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false)
  const [subiendoFoto, setSubiendoFoto] = useState(0)
  const [ancla, setAncla] = useState<HTMLDivElement | null>(null)

  const {
    activaId,
    activa,
    resto,
    cambiarFila,
    quitarFila,
    marcarHueco,
    alSiguiente,
    abrir,
    agregarAnimales,
    reiniciarTurno,
  } = useCapturaDeLaSesion({ borrador, alCambiar })

  const filas = borrador.filas
  const conteo = contarFilas(filas)
  const sinFilas = filas.length === 0

  const enviar = (evento: React.FormEvent<HTMLFormElement>): void => {
    evento.preventDefault()
    setIntentado(true)
    if (registrar.isPending || subiendoFoto > 0) {
      return
    }
    const primeraInvalida = filas.find(esPendiente)
    if (primeraInvalida !== undefined) {
      abrir(primeraInvalida.id)
      return
    }
    if (sinFilas || faltaFecha(borrador.fecha)) {
      return
    }

    // Siempre el mismo `commandId` y el mismo `id` del borrador. Un reintento
    // —con o sin recarga en medio— es el mismo comando, así que la API devuelve
    // la sesión guardada en vez de crear otra.
    registrar.mutate(cuerpoDeLaSesion(borrador), {
      onSuccess: (sesion) => {
        borrarBorrador()
        irA({ nombre: 'sesion', sesionId: sesion.id })
      },
    })
  }

  const choqueDeIdempotencia =
    registrar.error instanceof ErrorDeApi && registrar.error.codigo === 'idempotency_mismatch'

  const alTecla = (evento: React.KeyboardEvent<HTMLFormElement>): void => {
    if (
      evento.key !== 'Enter' ||
      evento.target instanceof HTMLButtonElement ||
      evento.target instanceof HTMLTextAreaElement
    ) {
      return
    }
    evento.preventDefault()
    if (evento.target instanceof HTMLInputElement && evento.target.inputMode === 'decimal') {
      alSiguiente()
    }
  }

  return (
    <main className="pantalla pantalla--pesaje">
      <form className="pesaje__cuerpo" onSubmit={enviar} onKeyDown={alTecla}>
        <EncabezadoDelRancho
          titulo="Pesaje"
          subtitulo={
            <FechaDelPesaje
              valor={borrador.fecha}
              alCambiar={(fecha) => {
                alCambiar({ ...borrador, fecha })
              }}
            />
          }
        />
        {sinHistoria ? (
          <p className="campo__ayuda">
            No se pudieron traer los pesos de antes, así que no se muestra la diferencia.
          </p>
        ) : null}

        {intentado && faltaFecha(borrador.fecha) ? (
          <p className="campo__error" role="alert">
            Escoge el día en que se pesó.
          </p>
        ) : null}

        {sinFilas ? null : <ResumenDeLaSesion filas={filas} />}

        {sinFilas ? (
          <div className="vacio">
            <p className="vacio__titulo">Todavía no hay animales en la sesión.</p>
            <p>
              {huboVueltaAnterior
                ? 'Quitaste todos los de la vuelta anterior. Busca abajo los que sí pasaron.'
                : 'Todavía no hay una vuelta anterior que proponer. Busca abajo los animales que pasaron.'}
            </p>
          </div>
        ) : null}

        {activa === undefined ? null : (
          <div className="pesaje__tarjeta pesaje__renglon">
            <Tarjeta activa>
              <TarjetaDePeso
                fila={activa}
                animal={porAnimal.get(activa.animalId)}
                pesos={pesosPorAnimal.get(activa.animalId) ?? []}
                fecha={borrador.fecha}
                intentado={intentado}
                ancla={setAncla}
                alCambiar={(cambios) => {
                  cambiarFila(activa.id, cambios)
                }}
                alQuitar={() => {
                  quitarFila(activa.id)
                }}
                alHueco={() => {
                  marcarHueco(activa.id)
                }}
                alSiguiente={alSiguiente}
                alAbrirFoto={() => {
                  abrirFoto(activa.id)
                }}
              />
            </Tarjeta>
          </div>
        )}

        <ListaDeLaSesion
          filas={resto}
          porAnimal={porAnimal}
          pesosPorAnimal={pesosPorAnimal}
          fecha={borrador.fecha}
          alAbrir={abrir}
        />

        <AgregarAnimales animales={animales} filas={filas} alAgregar={agregarAnimales} />

        {masDatos ? (
          <Seccion titulo="Si hace falta">
            <CampoDeTexto
              etiqueta="¿Quién te pasó los números?"
              valor={borrador.reportedBy}
              alCambiar={(reportedBy) => {
                alCambiar({ ...borrador, reportedBy })
              }}
              ayuda="El nombre de quien estaba en la báscula. Si no sabes, déjalo vacío."
              maxLength={200}
            />
            <CampoDeArea
              etiqueta="Nota de la sesión"
              valor={borrador.nota}
              alCambiar={(nota) => {
                alCambiar({ ...borrador, nota })
              }}
              ayuda="Por ejemplo, si hubo que sacar a un animal de la manga."
            />
          </Seccion>
        ) : (
          <BotonGrande
            secundario
            alTocar={() => {
              setMasDatos(true)
            }}
          >
            Agregar quién reportó o una nota
          </BotonGrande>
        )}

        {choqueDeIdempotencia ? (
          <div className="aviso aviso--ojo" role="alert">
            <p className="aviso__titulo">Esta vuelta ya se había guardado con otros datos.</p>
            <p className="aviso__quehacer">
              El primer intento sí llegó al rancho. Lo que está en pantalla ahora no se guardó otra
              vez, para no asentar dos veces los mismos pesos. Abre la sesión guardada para
              revisarla y corregir ahí lo que haga falta, con su motivo.
            </p>
            <BotonGrande
              alTocar={() => {
                // La vuelta ya está en el rancho: el borrador ya no sirve y no
                // debe reaparecer la próxima vez que se abra el pesaje.
                borrarBorrador()
                irA({ nombre: 'sesion', sesionId: borrador.sesionId })
              }}
            >
              Abrir la sesión guardada
            </BotonGrande>
          </div>
        ) : registrar.isError ? (
          <AvisoDeError error={registrar.error} />
        ) : null}

        {registrar.isError && !choqueDeIdempotencia ? (
          <p className="campo__ayuda">
            Lo que escribiste sigue aquí, aunque recargues la pantalla. Vuelve a tocar «Guardar
            pesaje» cuando haya señal: es el mismo envío, no se duplica.
          </p>
        ) : null}

        {/*
          Descartar la vuelta a medias. Va al final y pide un segundo toque: es
          lo único de esta pantalla que tira trabajo, y el dueño tiene que
          querer hacerlo.
        */}
        {confirmandoDescarte ? (
          <div className="aviso aviso--ojo" role="alert">
            <p className="aviso__titulo">¿Tirar esta vuelta a medias?</p>
            <p className="aviso__quehacer">
              Se borra lo que llevas capturado en este celular. Lo que ya se guardó en el rancho no
              se toca.
            </p>
            <BotonGrande
              alTocar={() => {
                borrarBorrador()
                alCambiar(nuevoBorrador(cuentaId, []))
                reiniciarTurno()
                setIntentado(false)
                setConfirmandoDescarte(false)
                registrar.reset()
              }}
            >
              Sí, empezar de cero
            </BotonGrande>
            <BotonGrande
              secundario
              alTocar={() => {
                setConfirmandoDescarte(false)
              }}
            >
              Seguir capturando
            </BotonGrande>
          </div>
        ) : (
          <button
            type="button"
            className="enlace"
            onClick={() => {
              setConfirmandoDescarte(true)
            }}
          >
            Empezar una vuelta nueva
          </button>
        )}

        <FotosDeLaSesion
          filas={filas}
          activaId={activaId}
          ancla={ancla}
          alCambiar={(filaId, evidenciaId) => {
            cambiarFila(filaId, { evidenciaId })
          }}
          alOcuparse={(ocupada) => {
            setSubiendoFoto((cantidad) => cantidad + (ocupada ? 1 : -1))
          }}
        />

        <BarraDeAccion
          anclaje="ventana"
          sobreLaNavegacion
          nota="Se guarda en el celular mientras capturas"
        >
          <BotonPrincipal
            tipo="submit"
            deshabilitado={registrar.isPending || subiendoFoto > 0}
          >
            {registrar.isPending
              ? 'Guardando…'
              : subiendoFoto > 0
                ? 'Subiendo la foto…'
                : `Guardar pesaje (${String(conteo.pesados)})`}
          </BotonPrincipal>
        </BarraDeAccion>
      </form>
    </main>
  )
}
