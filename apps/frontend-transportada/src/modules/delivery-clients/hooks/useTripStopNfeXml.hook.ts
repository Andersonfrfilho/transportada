/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getTripStopNfeXmlClient } from '../shared/tripStopNfeXmlClient.service'
import type { TripStopNfeXmlWrite } from '../shared/tripStopNfeXml.types'

export const TRIP_STOP_NFE_XML_QUERY_KEY = 'trip-stop-nfe-xml'

/**
 * Spec 349 T4: o "precisa do XML" de todas as paradas da viagem numa leitura só (a chave é da viagem, então cada
 * parada que chama o hook divide a mesma resposta) e a gravação de uma parada. Gravar com "guardar no cadastro" muda o
 * cliente e os e-mails dele, então relê também essas listas.
 */
export function useTripStopNfeXml(input: Readonly<{ enabled: boolean; tripId: string }>) {
  const queryClient = useQueryClient()
  const client = getTripStopNfeXmlClient()

  const listQuery = useQuery({
    enabled: input.enabled,
    queryFn: () => client.list(input.tripId),
    queryKey: [TRIP_STOP_NFE_XML_QUERY_KEY, input.tripId],
  })
  const saveMutation = useMutation({
    mutationFn: (variables: Readonly<{ stopId: string; values: TripStopNfeXmlWrite }>) =>
      client.save({ ...variables, tripId: input.tripId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [TRIP_STOP_NFE_XML_QUERY_KEY, input.tripId] })
      void queryClient.invalidateQueries({ queryKey: ['delivery-client-emails'] })
      void queryClient.invalidateQueries({ queryKey: ['delivery-clients'] })
    },
  })
  return { listQuery, saveMutation }
}
