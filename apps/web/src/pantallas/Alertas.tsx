import { useRef, useState } from 'react'
import type { LimiteDeAlerta } from '@rancho/api-contracts'

import { useLimiteDeAlerta, usePonerLimiteDeAlerta } from '../api/alertas'
import { instanteLegible } from '../dominio/fechas'
import { QUE_CUENTA_COMO_REGISTRO } from '../dominio/registro'
import { irA } from '../ruta'
import { AvisoDeError, Cargando } from '../ui/Avisos'
import { BotonPrincipal } from '../ui/Botones'
import { CampoDeTexto } from '../ui/Campos'
import { Encabezado } from '../ui/Encabezado'

/**
 * El número que pone el dueño. Vacío es sin alerta: la app no elige uno.
 *
 * Se abre desde el menú ☰ y desde «Poner un límite» en Inicio. Guardar deja
 * quién y cuándo; aquí se dice cuándo, en la hora del rancho.
 */
export function Alertas() {
  const limite = useLimiteDeAlerta()

  if (limite.isPending) {
    return (
      <main className="pantalla pantalla--pestana">
        <Cargando que="Trayendo el límite…" />
      </main>
    )
  }

  if (limite.isError) {
    return (
      <main className="pantalla pantalla--pestana">
        <AvisoDeError error={limite.error} />
        <BotonPrincipal alTocar={() => void limite.refetch()}>Volver a intentar</BotonPrincipal>
      </main>
    )
  }

  return <Formulario limite={limite.data} />
}

function Formulario({ limite }: { readonly limite: LimiteDeAlerta }) {
  const poner = usePonerLimiteDeAlerta()
  const [texto, setTexto] = useState(limite.dias === null ? '' : String(limite.dias))
  const [error, setError] = useState<string | undefined>(undefined)
  const envio = useRef<{ contenido: string; commandId: string } | null>(null)

  function guardar() {
    const leido = leerDias(texto)
    if ('error' in leido) {
      setError(leido.error)
      return
    }
    setError(undefined)
    const clave = `${leido.dias === null ? '' : String(leido.dias)}|${String(limite.version)}`
    if (envio.current === null || envio.current.contenido !== clave) {
      envio.current = { contenido: clave, commandId: crypto.randomUUID() }
    }
    poner.mutate(
      {
        commandId: envio.current.commandId,
        dias: leido.dias,
        version: limite.version,
      },
      {
        onSuccess: () => {
          irA({ nombre: 'inicio' })
        },
      },
    )
  }

  return (
    <main className="pantalla pantalla--pestana">
      <Encabezado
        etiqueta="MI RANCHO"
        titulo="Alertas"
        subtitulo="Tú pones el número. Vacío es sin alerta."
        alRegresar={() => {
          irA({ nombre: 'inicio' })
        }}
        etiquetaRegresar="Regresar al inicio"
      />

      <p className="campo__ayuda">{QUE_CUENTA_COMO_REGISTRO}</p>

      <CampoDeTexto
        etiqueta="Avísame cuando un animal lleve más de"
        valor={texto}
        alCambiar={setTexto}
        inputMode="numeric"
        ayuda="días sin ningún registro. Si lo dejas vacío, no hay alerta."
        {...(error === undefined ? {} : { error })}
      />

      {limite.changedAt === null ? null : (
        <p className="inicio__vacio">Cambiado el {instanteLegible(limite.changedAt)}.</p>
      )}

      {poner.isError ? <AvisoDeError error={poner.error} /> : null}

      <BotonPrincipal alTocar={guardar} deshabilitado={poner.isPending}>
        {poner.isPending ? 'Guardando…' : 'Guardar'}
      </BotonPrincipal>
    </main>
  )
}

function leerDias(texto: string): { dias: number | null } | { error: string } {
  const limpio = texto.trim()
  if (limpio === '') {
    return { dias: null }
  }
  if (!/^(0|[1-9]\d*)$/.test(limpio)) {
    return { error: 'Escribe un número entero, o déjalo vacío para quitar el aviso.' }
  }
  const dias = Number(limpio)
  if (!Number.isSafeInteger(dias) || dias > 2_147_483_647) {
    return { error: 'Ese número es demasiado grande.' }
  }
  return { dias }
}
