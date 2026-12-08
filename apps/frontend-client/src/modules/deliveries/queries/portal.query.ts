/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { InfiniteData } from '@tanstack/react-query'
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { hasProofExportInProgress, PROOF_EXPORT_POLL_MS } from '../shared/proofExport.service'
import type { SavedProofFilter } from '../shared/proofExportAdvancedFilter.service'
import type {
  DeliveryPage,
  DeliveryPeriodQuery,
  DeliveryProofImageSize,
} from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type {
  AddressChangeInput,
  ChargeDecision,
  OccurrenceDecisionInput,
  OccurrenceListFilter,
  ProofExportFilter,
  ScheduleInput,
} from '@/modules/shared/portal.types'

export const DELIVERIES_KEY = ['client', 'deliveries'] as const
export const BATCHES_KEY = ['client', 'extra-charge-batches'] as const
export const OCCURRENCES_KEY = ['client', 'occurrences'] as const
export const PROOF_EXPORTS_KEY = ['client', 'proof-exports'] as const
const LOCATION_REFRESH_MS = 60_000

export function useDeliveries(client: PortalClient) {
  return useQuery({ queryFn: () => client.listDeliveries(), queryKey: DELIVERIES_KEY })
}

/** Spec 353: a lista vem por páginas, no período do servidor; "Carregar mais" pede a próxima. */
export type DeliveryPageFilter = Readonly<{ search?: string; status?: string }>

export function useDeliveryPages(
  client: PortalClient,
  period: DeliveryPeriodQuery | null,
  filter: DeliveryPageFilter = {},
) {
  return useInfiniteQuery<
    DeliveryPage,
    Error,
    InfiniteData<DeliveryPage, string | null>,
    readonly unknown[],
    string | null
  >({
    enabled: period !== null,
    getNextPageParam: (page) => page.nextCursor,
    initialPageParam: null as string | null,
    // Trocar o filtro mantém a tabela anterior na tela até a nova página chegar (sem piscar o esqueleto).
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      client.listDeliveryPage({
        cursor: pageParam,
        period: period ?? {},
        ...(filter.search === undefined ? {} : { search: filter.search }),
        ...(filter.status === undefined ? {} : { status: filter.status }),
      }),
    queryKey: [
      ...DELIVERIES_KEY,
      'pages',
      period?.from ?? '',
      period?.to ?? '',
      filter.status ?? 'all',
      filter.search ?? '',
    ],
  })
}

/** Spec 353: contagens do servidor, no mesmo período da lista. */
export function useDeliverySummary(client: PortalClient, period: DeliveryPeriodQuery | null) {
  return useQuery({
    enabled: period !== null,
    queryFn: () => client.readDeliverySummary(period ?? {}),
    queryKey: [...DELIVERIES_KEY, 'summary', period?.from ?? '', period?.to ?? ''],
  })
}

/** Spec 354 RF-B4: sob `DELIVERIES_KEY`, a atualização automática refaz a rota junto com a lista. */
export function useDeliveryRoutes(client: PortalClient) {
  return useQuery({
    queryFn: () => client.readDeliveryRoutes(),
    queryKey: [...DELIVERIES_KEY, 'routes'],
    retry: false,
  })
}

/** Spec 354 T6.11: o barracão muda quase nunca; a atualização automática não precisa refazê-lo. */
export function useDepotPoint(client: PortalClient) {
  return useQuery({
    queryFn: () => client.readDepotPoint(),
    queryKey: ['depot-point'],
    retry: false,
    staleTime: 10 * 60 * 1000,
  })
}

export function useDeliveryBreakdowns(client: PortalClient, period: DeliveryPeriodQuery | null) {
  return useQuery({
    enabled: period !== null,
    queryFn: () => client.readDeliveryBreakdowns(period ?? {}),
    queryKey: [...DELIVERIES_KEY, 'breakdowns', period?.from ?? '', period?.to ?? ''],
  })
}

/** Spec 354 T6.7: sob `DELIVERIES_KEY`, a atualização automática refaz o relatório junto com a lista. */
export function useOccurrenceStages(client: PortalClient, period: DeliveryPeriodQuery | null) {
  return useQuery({
    enabled: period !== null,
    queryFn: () => client.readOccurrenceStages(period ?? {}),
    queryKey: [...DELIVERIES_KEY, 'occurrence-stages', period?.from ?? '', period?.to ?? ''],
  })
}

/** Spec 354 T6.8: o tempo no cliente, no mesmo período do relatório. */
export function useRecipientDwell(client: PortalClient, period: DeliveryPeriodQuery | null) {
  return useQuery({
    enabled: period !== null,
    queryFn: () => client.readRecipientDwell(period ?? {}),
    queryKey: [...DELIVERIES_KEY, 'recipient-dwell', period?.from ?? '', period?.to ?? ''],
  })
}

/** O número muda raramente: uma leitura por sessão basta, e a falha só esconde o botão. */
export function useSupport(client: PortalClient) {
  return useQuery({
    queryFn: () => client.readSupport(),
    queryKey: ['client', 'support'],
    retry: false,
    staleTime: 5 * 60_000,
  })
}

/**
 * A posição se atualiza sozinha de minuto em minuto **enquanto a tela está aberta**, e só quando há
 * uma carga em trânsito para observar (o chamador passa `enabled`). Intervalo mais curto multiplicaria
 * requisição por nada: o celular do motorista não manda posição a cada segundo.
 */
export function useDeliveryLocation(
  client: PortalClient,
  input: { readonly accessKey: string; readonly enabled: boolean },
) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => client.readLocation(input.accessKey),
    queryKey: ['client', 'delivery-location', input.accessKey],
    refetchInterval: LOCATION_REFRESH_MS,
  })
}

export function useDeliveryEvents(
  client: PortalClient,
  input: { readonly accessKey: string; readonly enabled: boolean },
) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => client.readEvents(input.accessKey),
    queryKey: ['client', 'delivery-events', input.accessKey],
  })
}

export function useDeliveryProofs(client: PortalClient, accessKey: string) {
  return useQuery({
    queryFn: () => client.listDeliveryProofs(accessKey),
    queryKey: ['client', 'delivery-proofs', accessKey],
  })
}

/** O comprovante não muda depois de gravado: a imagem lida fica até a tela sair. */
export function useDeliveryProofImage(
  client: PortalClient,
  input: {
    readonly accessKey: string
    readonly position: number
    readonly size: DeliveryProofImageSize
  },
) {
  return useQuery({
    queryFn: () => client.readDeliveryProofImage(input),
    queryKey: ['client', 'delivery-proof-image', input.accessKey, input.position, input.size],
    staleTime: Number.POSITIVE_INFINITY,
  })
}

export function useScheduleDelivery(client: PortalClient) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: ScheduleInput) => client.schedule(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: DELIVERIES_KEY })
    },
  })
}

const addressChangeKey = (accessKey: string) => ['client', 'address-change', accessKey] as const

/** Spec 348 T4c: a janela vem do servidor a cada abertura, nunca do status que a lista mostra. */
export function useAddressChange(
  client: PortalClient,
  input: { readonly accessKey: string; readonly enabled: boolean },
) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => client.readAddressChange(input.accessKey),
    queryKey: addressChangeKey(input.accessKey),
  })
}

export function useRequestAddressChange(client: PortalClient) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: AddressChangeInput) => client.requestAddressChange(input),
    onSettled: (_data, _error, input) => {
      void queryClient.invalidateQueries({ queryKey: addressChangeKey(input.accessKey) })
    },
  })
}

export function useChargeBatches(client: PortalClient) {
  return useQuery({ queryFn: () => client.listBatches(), queryKey: BATCHES_KEY })
}

export function useDecideBatch(client: PortalClient) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      readonly batchId: string
      readonly decisions: readonly ChargeDecision[]
    }) => client.decideBatch(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: BATCHES_KEY })
    },
  })
}

export function useOccurrences(client: PortalClient, filter?: OccurrenceListFilter) {
  return useQuery({
    queryFn: () => client.listOccurrences(filter),
    queryKey: filter === undefined ? OCCURRENCES_KEY : [...OCCURRENCES_KEY, filter],
  })
}

export function useDecideOccurrence(client: PortalClient) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: OccurrenceDecisionInput) => client.decideOccurrence(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: OCCURRENCES_KEY })
    },
  })
}

/** Spec 354: "Meus PDFs"; atualiza a cada poucos segundos enquanto algum pedido não terminou. */
export function useProofExports(client: PortalClient) {
  return useQuery({
    queryFn: () => client.listProofExports(),
    queryKey: PROOF_EXPORTS_KEY,
    refetchInterval: (query) =>
      hasProofExportInProgress(query.state.data ?? []) ? PROOF_EXPORT_POLL_MS : false,
  })
}

/** A conta do filtro (total de comprovantes e lotes) antes de pedir qualquer PDF; só roda com a janela aberta. */
export function useProofExportPreview(
  client: PortalClient,
  input: Readonly<{
    batchSize: number
    enabled: boolean
    filter?: ProofExportFilter | undefined
    period: DeliveryPeriodQuery | null
  }>,
) {
  return useQuery({
    enabled: input.enabled && input.period !== null,
    gcTime: 0,
    // Trocar o tamanho do lote refaz a conta sem apagar a tela e o foco dos seletores.
    placeholderData: keepPreviousData,
    queryFn: () => {
      if (input.period === null) throw new Error('period')
      return client.previewProofExport(input.period, input.filter, input.batchSize)
    },
    queryKey: [
      'client',
      'proof-export-preview',
      input.period?.from ?? '',
      input.period?.to ?? '',
      input.filter?.status ?? '',
      input.filter?.search ?? '',
      input.filter?.advanced === undefined ? '' : JSON.stringify(input.filter.advanced),
      input.filter?.numberFrom ?? '',
      input.filter?.numberTo ?? '',
      input.batchSize,
    ],
  })
}

export function useRequestProofExport(client: PortalClient) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      readonly filter?: ProofExportFilter | undefined
      readonly period: DeliveryPeriodQuery
    }) => client.requestProofExport(input.period, input.filter),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PROOF_EXPORTS_KEY })
    },
  })
}

export function useRetryProofExport(client: PortalClient) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => client.retryProofExport(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PROOF_EXPORTS_KEY })
    },
  })
}

export const SAVED_PROOF_FILTERS_KEY = ['client', 'saved-proof-filters'] as const

export function useSavedProofFilters(client: PortalClient) {
  return useQuery({
    queryFn: () => client.readSavedProofFilters(),
    queryKey: SAVED_PROOF_FILTERS_KEY,
    staleTime: 60_000,
  })
}

export function useReplaceSavedProofFilters(client: PortalClient) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (filters: readonly SavedProofFilter[]) => client.replaceSavedProofFilters(filters),
    onSuccess: (filters) => {
      queryClient.setQueryData(SAVED_PROOF_FILTERS_KEY, filters)
    },
  })
}
