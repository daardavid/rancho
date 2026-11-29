import {
  limiteDeAlertaSchema,
  type LimiteDeAlerta,
  type PonerLimiteDeAlerta,
} from '@rancho/api-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { pedir } from './http'
import { LLAVE_DE_INICIO } from './inicio'

export const LLAVE_DEL_LIMITE = ['alerta'] as const

export function useLimiteDeAlerta() {
  return useQuery({
    queryKey: LLAVE_DEL_LIMITE,
    queryFn: (): Promise<LimiteDeAlerta> => pedir(limiteDeAlertaSchema, '/api/alert-limit'),
  })
}

export function usePonerLimiteDeAlerta() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (cuerpo: PonerLimiteDeAlerta) =>
      pedir(limiteDeAlertaSchema, '/api/alert-limit', { metodo: 'POST', cuerpo }),
    onSuccess: async (limite) => {
      cache.setQueryData(LLAVE_DEL_LIMITE, limite)
      await cache.invalidateQueries({ queryKey: LLAVE_DE_INICIO })
    },
  })
}
