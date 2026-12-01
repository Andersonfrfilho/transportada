/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatPhone } from '@/modules/shared/phone.service'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { Icon } from '@/components/ui/icon'
import { toDisplayPersonName } from '@/modules/shared/personName.service'
import { Select } from '@/components/ui/select'
import type { NfeDocumentListItem } from '@/modules/nfe-workspace/shared/nfeWorkspaceClient.service'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'

import { CanhotoAutomaticReview, type CanhotoReadContext } from './CanhotoAutomaticReview.component'
import type { CanhotoTripDocument } from '../shared/canhotoIdentification.service'
import { readRouteStopsWithoutLocation } from '../shared/stopPointCoordinates.service'
import { hasCanhotoReviewSettled } from '../shared/canhotoReviewSession.service'
import { createFieldDeliveryThumbnail } from '../shared/fieldDeliveryImage.service'
import { useFieldDelivery } from '../hooks/useFieldDelivery.hook'
import { useSlowLoadNotice } from '../hooks/useSlowLoadNotice.hook'
import { useFieldDeliveryDocumentsQuery } from '../queries/useFieldDeliveryDocuments.query'
import { useFieldDeliverySettingsQuery } from '../queries/useFieldDeliverySettings.query'
import { useVehicleSelectOptions } from '@/modules/fleet/hooks/useVehicleSelectOptions.hook'
import {
  useTripProofBadgesQuery,
  useTripProofRadiusQuery,
} from '../queries/useTripProofBadges.query'
import { resolveCanhotoMoveTarget, type CanhotoMoveReason } from '../shared/canhotoMove.service'
import { useCanhotoBatchReview } from '../hooks/useCanhotoBatchReview.hook'
import { useTripDocumentSelection } from '../hooks/useTripDocumentSelection.hook'
import type { TripDocumentLinkFormController } from '../hooks/useTripDocumentLinkForm.hook'
import type { TripWorkspaceController } from '../hooks/useTripWorkspace.hook'
import {
  selectBatchTransitionDocumentIds,
  type BatchTransitionAction,
} from '../shared/batchTransitionSelection.service'
import {
  selectPendingCteDocumentIds,
  selectPendingNfseDocumentIds,
} from '../shared/cteSelection.service'
import {
  CANHOTO_REVIEW_NOTICE,
  CANHOTO_REVIEW_OUTCOME,
  type CanhotoReviewNotice,
  type CanhotoReviewOutcome,
  DATABASE_UNAVAILABLE_ERROR_CODE,
  SLOW_LOAD_NOTICE_DELAY_MS,
} from '../shared/trip.constant'
import type { TripStatus } from '../shared/trip.types'
import { resolveFirstTripFeedbackKey, resolveTripFeedbackKey } from '../shared/tripFeedback.service'
import {
  resolveAutoDispatchFeedback,
  resolveDispatchErrorFeedback,
} from '../shared/tripDispatchFeedback.service'
import { countOpenTripDocumentsForClose } from '../shared/tripClose.service'
import { buildLinkTripDocumentBody } from '../shared/tripForm.service'
import {
  canIssueMdfe,
  resolveMdfeIssueButtonVisibility,
  selectPendingCteDocuments,
} from '../shared/tripMdfeGate.service'
import {
  createBrowserWorkspaceNavigator,
  navigateToMdfeManifests,
  navigateToNfeWorkspace,
} from '../shared/tripNavigation.service'
import { hasTripDocumentProof, tripDocumentLabel } from '../shared/tripDocument.service'
import { canSeparateOrLoadDocuments, isTripEditable } from '../shared/tripStatus.service'
import { useFieldOccurrenceTypesQuery } from '../queries/useFieldOccurrenceTypes.query'
import { useSeparationOccurrenceTypesQuery } from '../queries/useSeparationOccurrenceTypes.query'
import { readRefusedScopeDocuments } from '../shared/occurrenceScopeRefusal.service'
import { resolveSeparationOccurrenceButtonVisibility } from '../shared/separationOccurrenceButton.service'
import { shouldShowRouteInvalidatedNotice } from '../shared/routeInvalidatedNotice.service'
import {
  hasMultipleDrivers,
  resolveDefaultOnBehalfDriverId,
  selectFieldReturnableDocumentIds,
} from '../shared/tripFieldActions.service'
import { buildChangeTripCrewInput } from '../shared/tripCrewDialog.service'
import type { DriverReturnReason } from '../shared/tripReturnReason.types'
import { DeliveryAddressOverrideDialog } from './DeliveryAddressOverrideDialog.component'
import { TripCanhotoPickups } from './TripCanhotoPickups.component'
import { TripFiscalReadinessPanel } from './TripFiscalReadinessPanel.component'
import { TripMdfePendingDialog } from './TripMdfePendingDialog.component'
import { TripCargoPanel } from './TripCargoPanel.component'
import { TripReviewQueue } from './TripReviewQueue.component'
import { TripDeliveryProof } from './TripDeliveryProof.component'
import { TripDocumentEvents } from './TripDocumentEvents.component'
import { TripDocumentOccurrences } from './TripDocumentOccurrences.component'
import { SeparationOccurrenceDialog } from './SeparationOccurrenceDialog.component'
import { TripRouteMap } from './TripRouteMap.component'
import { resolveDeliveryProofView, type DeliveryProof } from '../shared/deliveryProof.service'
import { resolveTripProgress } from '../shared/tripProgress.service'
import type { TripDocumentDetail } from '../shared/trip.types'
import { TripProcessFlow } from './TripProcessFlow.component'
import { TripCloseDialog } from './TripCloseDialog.component'
import { CanhotoRejectDialog, type CanhotoRejectSubmission } from './CanhotoRejectDialog.component'
import { ProofReplaceDialog, type ProofReplaceSubmission } from './ProofReplaceDialog.component'
import { TripReasonDialog } from './TripReasonDialog.component'
import { CanhotoMoveDialog } from './CanhotoMoveDialog.component'
import { TripCanhotoBatchDialog } from './TripCanhotoBatchDialog.component'
import { TripReturnReasonDialog } from './TripReturnReasonDialog.component'
import { TripConferenceAction } from './TripConferenceAction.component'
import { TripLinkDocumentPanel } from './TripLinkDocumentPanel.component'
import { VehicleIdentityBand } from '@/modules/fleet/components/VehicleIdentityBand.component'
import type { FleetDriverListItem, FleetVehicleDetail } from '@/modules/fleet/shared/fleet.types'
import { resolveVehicleColorSwatch } from '@/modules/fleet/shared/vehicleOption.service'

import { describeTripVehicle } from '../shared/vehicleSummary.service'
import { buildFieldDeliveryWizardDocuments } from '../shared/fieldDeliveryDocument.service'
import { FieldDeliveryWizard } from './FieldDeliveryWizard.component'
import { FieldOccurrenceDialog } from './FieldOccurrenceDialog.component'
import { useTripDeliveryDeadlineScope } from '../hooks/useTripDeliveryDeadlineScope.hook'
import { TripDeliveryDeadlineFilter } from './TripDeliveryDeadlineFilter.component'
import { TripHeaderActions } from './TripHeaderActions.component'
import { TripSelectAllDocuments } from './TripSelectAllDocuments.component'
import { TripStateActions } from './TripStateActions.component'
import type { TripDocumentProofBadges } from '../shared/tripDocumentProofBadges.service'
import { TripStopDocumentGroup, TripStopList } from './TripStopList.component'
import { TripStopOrderNotice } from './TripStopOrderNotice.component'
import type { TripStopOccurrenceSubmission } from './TripStopOccurrenceDialog.component'
import { RouteSuggestionSection } from '@/modules/routing/components/RouteSuggestionSection.component'
import { useRouteSuggestion } from '@/modules/routing/hooks/useRouteSuggestion.hook'

import { SubjectConversationAction } from '@/modules/occurrence-conversation/components/SubjectConversationAction.component'
import { TripConversationsPanel } from '@/modules/occurrence-conversation/components/TripConversationsPanel.component'
import styles from '../styles/trip.module.css'

type TripDetailProps = Readonly<{
  /** As notas livres da empresa: alimentam a busca e a inserção rápida por número do "Vincular nota". */
  availableDocuments: readonly NfeDocumentListItem[]
  /** RF7 (spec 154): sem `settings.manage` o extrato de pedágio não oferece o ajuste da praça. */
  canAdjustTollBooth: boolean
  /** Sem `trip.financials` o pedágio da rota some da tela — nunca zero (spec 153 D10). */
  canReadFinancials: boolean
  /** Spec 217 T310: a frota da empresa, para o diálogo "Trocar motorista/veículo" escolher entre. */
  drivers: readonly FleetDriverListItem[]
  isLoadingAvailableDocuments: boolean
  linkForm: TripDocumentLinkFormController
  /** Liga a carga das notas livres, que o detalhe só faz quando a pessoa a pede. */
  onNeedAvailableDocuments: () => void
  /** A frota da empresa: é dela que sai a identificação do veículo, no lugar do UUID. */
  vehicles: readonly FleetVehicleDetail[]
  workspace: TripWorkspaceController
}>

/**
 * Veículo que saiu da frota (desativado, ou de outra empresa por defeito de escopo) ainda precisa
 * nomear alguma coisa: cair no identificador é pior que hoje só se ninguém disser que é isso. O
 * rótulo diz, e a viagem continua legível.
 */
function describeVehicle(
  vehicles: readonly FleetVehicleDetail[],
  vehicleId: null | string,
  translateFleet: (key: string) => string,
  /** Spec 217 (RF7): viagem `awaiting_crew` sem veículo — "a definir", nunca o vazio cru. */
  toDefineLabel: string,
): string {
  if (vehicleId === null) return toDefineLabel
  const vehicle = vehicles.find((entry) => entry.id === vehicleId)
  if (vehicle === undefined) return vehicleId

  return describeTripVehicle({
    brand: vehicle.brand,
    colorLabel:
      resolveVehicleColorSwatch(vehicle.color) === undefined
        ? ''
        : translateFleet(`colorOption.${vehicle.color}`),
    model: vehicle.model,
    // `modelYear` é número na ficha e texto na linha: zero é ausência de cadastro, não ano zero.
    modelYear: vehicle.modelYear > 0 ? String(vehicle.modelYear) : '',
    plate: vehicle.plate,
  })
}

/**
 * O quadro do veículo (pedido do usuário: "add isso tbm em um quadrado") reaproveita
 * `VehicleIdentityBand` — a mesma faixa que a proposta e a criação manual já usam (D8 do
 * componente): marca/modelo em destaque, placa ao lado, ano e cor como fichas. `null` quando o
 * veículo saiu da frota — a linha de texto com o identificador bruto continua sendo o fallback,
 * porque o quadro não tem o que desenhar sem marca, modelo ou tipo.
 */
function resolveVehicleIdentityBandProps(
  vehicles: readonly FleetVehicleDetail[],
  vehicleId: null | string,
  translateFleet: (key: string) => string,
): null | {
  facts: readonly { label: string; value: string }[]
  label: null | string
  plate: string
  vehicleType: FleetVehicleDetail['vehicleType']
} {
  if (vehicleId === null) return null
  const vehicle = vehicles.find((entry) => entry.id === vehicleId)
  if (vehicle === undefined) return null

  const name = [vehicle.brand, vehicle.model]
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(' ')
  const label = name === '' ? null : name
  const colorLabel =
    resolveVehicleColorSwatch(vehicle.color) === undefined
      ? ''
      : translateFleet(`colorOption.${vehicle.color}`)

  return {
    facts: [
      ...(vehicle.modelYear > 0
        ? [{ label: translateFleet('identityBand.year'), value: String(vehicle.modelYear) }]
        : []),
      ...(colorLabel === ''
        ? []
        : [{ label: translateFleet('identityBand.color'), value: colorLabel }]),
    ],
    label,
    plate: vehicle.plate,
    vehicleType: vehicle.vehicleType,
  }
}

const TRACTOR_UNIT_VEHICLE_TYPE = 'tractor_unit'
const TRAILER_ROLE = 'trailer'
const ACTIVE_STATUS = 'active'
const EMPTY_TRAILER_SELECTION = ''
const NO_PROOF_BADGES: ReadonlyMap<string, TripDocumentProofBadges> = new Map()
const NO_DOCUMENTS: readonly TripDocumentDetail[] = []

function statusClassName(status: TripStatus): string {
  if (status === 'completed') return `${styles.statusBadge} ${styles.statusReady}`
  if (status === 'cancelled') return `${styles.statusBadge} ${styles.statusCancelled}`

  return `${styles.statusBadge}`
}

const closedAtFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

function formatClosedAt(value: string): string {
  const moment = new Date(value)
  return Number.isNaN(moment.getTime()) ? value : closedAtFormatter.format(moment)
}

type TripDetailSkeletonProps = Readonly<{
  label?: string
}>

// Mesma forma do painel real (cabeçalho + situação, motoristas, tabela de notas) — reaproveitado
// pelo gate de página e pelo gate interno para não trocar de forma entre os dois esqueletos.
export function TripDetailSkeleton({ label }: TripDetailSkeletonProps = {}) {
  const { t } = useTranslation('trip')

  return (
    <SkeletonGroup className={styles.panel} label={label ?? t('loading')}>
      <div className={styles.panelHead}>
        <Skeleton variant="text" width="10rem" />
        <Skeleton height="1.4rem" width="5rem" />
      </div>
      <Skeleton variant="text" width="14rem" />
      <div className={styles.driverChecklist}>
        <Skeleton height="1.25rem" width="7rem" />
        <Skeleton height="1.25rem" width="6rem" />
      </div>
      <div className={styles.tableScroll}>
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th scope="col">{t('detail.documentColumn')}</th>
              <th scope="col">{t('detail.fiscalStatusColumn')}</th>
              <th scope="col">{t('detail.deliveredColumn')}</th>
              <th scope="col">{t('actions.title')}</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 3 }, (_, index) => (
              <tr key={index}>
                <td>
                  <Skeleton variant="text" width="70%" />
                </td>
                <td>
                  <Skeleton variant="text" width="55%" />
                </td>
                <td>
                  <Skeleton variant="text" width="40%" />
                </td>
                <td>
                  <Skeleton height="var(--field-height-compact)" width="5rem" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SkeletonGroup>
  )
}

export function TripDetail({
  availableDocuments,
  canAdjustTollBooth,
  canReadFinancials,
  drivers,
  isLoadingAvailableDocuments,
  linkForm,
  onNeedAvailableDocuments,
  vehicles,
  workspace,
}: TripDetailProps) {
  const { t } = useTranslation('trip')
  const { t: tFleet } = useTranslation('fleet')
  const trip = workspace.trip
  const [isMdfeGateOpen, setIsMdfeGateOpen] = useState(false)
  const [overrideDocumentId, setOverrideDocumentId] = useState<string | null>(null)
  const [returnDocumentId, setReturnDocumentId] = useState<string | null>(null)
  /**
   * Spec 156 T8b: mesmo seletor/decisão de `driverId` que `TripFieldActions` (T8) usa — só aparece
   * quando a viagem tem mais de um motorista (`hasMultipleDrivers`), e o padrão é o de `position = 1`
   * (`resolveDefaultOnBehalfDriverId`, ADR-0067 §2).
   */
  const [selectedOfficeDriverId, setSelectedOfficeDriverId] = useState('')
  /**
   * Spec 156 T8b (revisão): a falha parcial do "Devolver" em massa não é um erro de mutation só —
   * é um resumo por nota. `null` quando não há lote em aberto ou o último terminou sem falha.
   */
  /** Spec 223 RF7: o mesmo resumo serve à baixa em massa — `action` escolhe a frase. */
  const [batchReturnFailure, setBatchReturnFailure] = useState<{
    readonly action: 'deliver' | 'return'
    readonly failedCount: number
    readonly tripId: string
    readonly feedbackKey: string
    readonly totalCount: number
  } | null>(null)
  /**
   * Spec 065 D4c: dispensar viagem com nota de CT-e não é um toque — é uma decisão que fica na
   * trilha, e o diálogo é onde o motivo é digitado antes de o servidor recusá-la sem ele.
   */
  const [isDispenseDialogOpen, setIsDispenseDialogOpen] = useState(false)
  /**
   * Spec 156 T8c (ADR-0067): encerrar passou a confirmar antes — quantas notas ficam sem baixa e,
   * quando há alguma em aberto, o motivo. `false` fecha o diálogo sem chamar a mutation.
   */
  const [isCloseDialogOpen, setIsCloseDialogOpen] = useState(false)
  const selection = useTripDocumentSelection()
  /** Spec 236 P2: antes dos `return` condicionais, como os hooks vizinhos — a viagem pode não ter carregado. */
  const deadlineScope = useTripDeliveryDeadlineScope(workspace.trip?.documents ?? NO_DOCUMENTS)
  /** Spec 222 T2.8: antes dos `return` condicionais — a viagem pode não ter carregado, `''` não resolve. */
  const canhotoBatchReview = useCanhotoBatchReview({
    approveBatch: workspace.approveCanhotoBatchMutation.mutateAsync,
    canManage: workspace.controller.canManageTrips,
    companyId: workspace.companyId ?? '',
    documents: workspace.trip?.documents ?? [],
    selection,
    tripId: workspace.trip?.id ?? '',
    tripStatus: workspace.trip?.status ?? 'draft',
  })
  /** Spec 233 D4: os selos do comprovante no cabeçalho de cada nota; `fleet.read`, como a rota. */
  const proofQueryInput = {
    canRead: workspace.controller.canReadTripFleetDetails,
    companyId: workspace.companyId ?? '',
    hasAnyProof: (workspace.trip?.documents ?? []).some(hasTripDocumentProof),
    tripId: workspace.trip?.id ?? '',
  }
  const proofBadgesQuery = useTripProofBadgesQuery(proofQueryInput)
  /** Revisão da 233 (A2): o raio vem da mesma consulta por viagem dos selos, não da rota por nota. */
  const proofRadiusQuery = useTripProofRadiusQuery(proofQueryInput)
  /** Quantas notas do último registro do escritório já tinham uma ocorrência do tipo na janela de trava. */
  const [fieldOccurrenceExistingCount, setFieldOccurrenceExistingCount] = useState(0)
  /**
   * Spec 156 T9: uma nota (ação da linha) ou o maço da seleção (ação em massa) — `null` fecha o
   * diálogo. As duas entradas passam pelo mesmo estado porque é o mesmo formulário.
   */
  const [fieldOccurrenceDocumentIds, setFieldOccurrenceDocumentIds] = useState<
    readonly string[] | null
  >(null)
  /**
   * Spec 270 (D5): o catálogo do lote é pedido **para as notas do lote** — o servidor lê a contratante de cada
   * uma e oferece a interseção. Antes de qualquer `return`, como os outros hooks desta tela.
   */
  const fieldOccurrenceTypesQuery = useFieldOccurrenceTypesQuery({
    documentIds: fieldOccurrenceDocumentIds ?? [],
    isEnabled: fieldOccurrenceDocumentIds !== null && workspace.controller.canReportOnBehalf,
  })
  /** Spec 156 T11: mesma ideia — uma nota (linha) ou o maço da seleção (massa) no mesmo assistente. */
  const [fieldDeliveryDocumentIds, setFieldDeliveryDocumentIds] = useState<
    readonly string[] | null
  >(null)
  /**
   * Antes de qualquer `return`: hook depois de saída condicional muda a contagem de hooks entre
   * renders, e o React derruba o componente inteiro — foi o que o smoke pegou. A viagem ainda pode
   * não ter carregado, e `''` é um id que nunca resolve, o que é exatamente o que se quer aqui.
   */
  const routeSuggestion = useRouteSuggestion({
    onAccepted: () => void workspace.invalidateTrip(),
    tripId: workspace.trip?.id ?? '',
  })
  /** Spec 147 D3/T13: mesma razão do hook acima — chamado antes de qualquer `return` condicional. */
  const trailerOptions = useVehicleSelectOptions(
    vehicles.filter((entry) => entry.role === TRAILER_ROLE && entry.status === ACTIVE_STATUS),
  )
  /** Spec 156 T12: precisa vir antes dos `return` condicionais — hooks não podem ser condicionais. */
  const fieldDelivery = useFieldDelivery({
    attachFieldProof: workspace.controller.attachFieldProof,
    buildThumbnail: createFieldDeliveryThumbnail,
    invalidate: workspace.invalidateFieldDeliveryEffects,
    reportFieldDelivery: workspace.controller.reportFieldDelivery,
    tripId: workspace.trip?.id ?? '',
  })
  /**
   * Spec 156 T14, ADR-0069 §6/§3: o interruptor e a chave de acesso das notas só interessam a quem
   * abre o assistente do escritório — R8: erro nas duas (rota, permissão) vira `undefined`/lista
   * vazia no consumidor, nunca trava o passo.
   */
  const needsCanhotoReadData =
    fieldDeliveryDocumentIds !== null || workspace.openProofDocumentId !== null
  const canhotoOcrSettingsQuery = useFieldDeliverySettingsQuery({
    enabled: workspace.controller.canReportOnBehalf && needsCanhotoReadData,
  })
  const fieldDeliveryDocumentsQuery = useFieldDeliveryDocumentsQuery({
    enabled:
      workspace.controller.canReportOnBehalf &&
      needsCanhotoReadData &&
      workspace.trip !== undefined,
    tripId: workspace.trip?.id ?? '',
  })
  const isSlowLoad = useSlowLoadNotice({
    delayMs: SLOW_LOAD_NOTICE_DELAY_MS,
    isPending: workspace.status === 'loading',
  })

  if (workspace.status === 'forbidden') {
    return (
      <p className={styles.hint} role="alert">
        {t('forbidden')}
      </p>
    )
  }
  if (workspace.status === 'loading') {
    return (
      <div className={styles.deck}>
        <TripDetailSkeleton label={t('detail.loading')} />
        {isSlowLoad ? (
          <p aria-live="polite" className={styles.hint}>
            {t('detail.loadingSlow')}
          </p>
        ) : null}
      </div>
    )
  }
  if (workspace.status === 'error' || trip === undefined) {
    const isDatabaseUnavailable =
      workspace.tripQuery.error?.message === DATABASE_UNAVAILABLE_ERROR_CODE
    return (
      <div className={styles.deck}>
        <p className={styles.hint} role="alert">
          {t('detail.error')}
          {isDatabaseUnavailable ? ` ${t('detail.errorUnavailable')}` : null}
        </p>
        <Button onClick={() => workspace.refetchTrip()} size="sm" type="button" variant="ghost">
          <Icon name="refresh" />
          {t('detail.retry')}
        </Button>
      </div>
    )
  }

  const canManage = workspace.controller.canManageTrips
  /** Spec 156 T8c (ADR-0067): encerrar deixou de ser `trip.manage` — é o escritório que confirma. */
  const canCloseTrip = workspace.controller.canReportOnBehalf
  const openTripDocumentCount = countOpenTripDocumentsForClose(trip.documents)
  /**
   * Spec 156 D11/T8: geometria, agendamento, prontidão fiscal e produtos continuam só em
   * `fleet.read` — o `finance` (`trip.report-on-behalf`) recebe 403 nessas rotas. O painel fica
   * **oculto**, não quebrado: mostrar "sem acesso" a cada um seria ruído para quem nunca teve o
   * botão de configurar isso.
   */
  const canReadFleetDetails = workspace.controller.canReadTripFleetDetails
  const vehicleIdentity = resolveVehicleIdentityBandProps(vehicles, trip.vehicleId, tFleet)
  const isEditable = isTripEditable(trip.status)
  /**
   * Spec 147 D3/T13: só o cavalo tem carreta — o tipo vem da frota carregada, porque o corpo do
   * detalhe traz só `vehicleId`. A viagem editável (mesmo portão de vincular/desvincular nota)
   * decide se o select ainda aceita troca.
   */
  const isTractorUnit =
    vehicles.find((entry) => entry.id === trip.vehicleId)?.vehicleType === TRACTOR_UNIT_VEHICLE_TYPE
  const canSeparateOrLoad = canSeparateOrLoadDocuments(trip.status)
  const isCompleted = trip.status === 'completed'
  const pendingCteDocuments = selectPendingCteDocuments(trip.documents)
  const unassignedDocuments = trip.documents.filter((document) => document.stopId === null)
  const canFieldOccurrenceBatch =
    workspace.controller.canReportOnBehalf &&
    [...selection.selectedIds].some((documentId) =>
      workspace.fieldActionCapabilities.canDocument(documentId, 'fieldOccurrence'),
    )
  /**
   * Spec 156 T8b (revisão): o motorista escolhido só vale se estiver na tripulação da viagem
   * **atual** — a página não remonta ao trocar de viagem (`workspace.trip` muda sob o mesmo
   * componente), então um id escolhido na viagem anterior sobreviveria aqui sem essa checagem.
   */
  const isSelectedDriverOnTrip = trip.drivers.some(
    (driver) => driver.driverId === selectedOfficeDriverId,
  )
  const officeDriverId = isSelectedDriverOnTrip
    ? selectedOfficeDriverId
    : resolveDefaultOnBehalfDriverId(trip.drivers)
  /** `exactOptionalPropertyTypes` recusa `{ driverId: undefined }` — o espalhamento omite a chave. */
  const officeDriverIdInput = officeDriverId === undefined ? {} : { driverId: officeDriverId }
  const canFieldDeliveryBatch =
    workspace.controller.canReportOnBehalf &&
    [...selection.selectedIds].some((documentId) =>
      workspace.fieldActionCapabilities.canDocument(documentId, 'fieldDelivery'),
    )
  const canSeparationOccurrence = resolveSeparationOccurrenceButtonVisibility({
    canManage,
    isEditable,
    types: workspace.occurrenceTypesQuery.data ?? [],
  })
  /**
   * Spec 174 RF1: a prontidão por nota, indexada por `tripDocumentId` — é o que a linha da parada
   * lê para mostrar o próprio estado fiscal, sem repetir a lista que o painel de prontidão tinha.
   */
  const fiscalReadinessByDocumentId = new Map(
    (workspace.fiscalReadiness?.documents ?? []).map((entry) => [entry.tripDocumentId, entry]),
  )
  /** Spec 220 T7.14: a mesma lista serve ao assistente de baixa e à leitura automática do canhoto. */
  const canhotoTripDocuments: readonly CanhotoTripDocument[] = trip.documents.map((document) => {
    /**
     * Spec 156 T14, ADR-0069 §3: a chave inteira decide o casamento (fix `b1653f25`, T13) —
     * `GET /trips/:id` não a traz (M1), então ela vem da rota estreita da T14. Sem resposta
     * ainda (rota, permissão), a nota segue só por número/série, como sempre foi.
     */
    const ocrDocument = fieldDeliveryDocumentsQuery.data?.find(
      (candidate) => candidate.id === document.id,
    )
    return {
      id: document.id,
      ...(ocrDocument?.accessKey == null ? {} : { accessKey: ocrDocument.accessKey }),
      ...(document.nfeNumber === undefined ? {} : { nfeNumber: document.nfeNumber }),
      ...(document.nfeSeries === undefined ? {} : { nfeSeries: document.nfeSeries }),
      ...(ocrDocument?.releasedAt == null ? {} : { releasedAt: ocrDocument.releasedAt }),
    }
  })
  const documentActions = {
    canManage,
    canReportOnBehalf: workspace.controller.canReportOnBehalf,
    canSeparateOrLoad,
    canSeparationOccurrence,
    canIssueNfse: workspace.controller.canIssueNfse,
    canSubmitCte: workspace.controller.canSubmitCte,
    canFieldDelivery: (documentId: string) =>
      workspace.fieldActionCapabilities.canDocument(documentId, 'fieldDelivery'),
    canFieldOccurrence: (documentId: string) =>
      workspace.fieldActionCapabilities.canDocument(documentId, 'fieldOccurrence'),
    capabilities: workspace.fieldActionCapabilities,
    fiscalReadinessByDocumentId,
    isArrivePending: workspace.reportStopArrivalMutation.isPending,
    isGeneratingCte: workspace.createCteBatchMutation.isPending,
    isOccurrencePending: workspace.reportStopOccurrenceMutation.isPending,
    /**
     * O par que a ação de NFS-e do módulo dono exige. A emissão pede `profileId`, e quem o escolhe
     * é o operador dentro do diálogo — a linha só oferece a abertura.
     */
    companyId: workspace.companyId,
    permissions: workspace.permissions,
    onNfseEmitted: () => workspace.refetchFiscalReadiness(),
    onGenerateCte: (documentId: string) =>
      workspace.createCteBatchMutation.mutate({ tripDocumentIds: [documentId], tripId: trip.id }),
    onOpenFieldDelivery: (documentId: string) => setFieldDeliveryDocumentIds([documentId]),
    onOpenFieldOccurrence: (documentId: string) => setFieldOccurrenceDocumentIds([documentId]),
    onOpenSeparationOccurrence: (documentId: string) =>
      workspace.setOpenSeparationOccurrenceDocumentId(documentId),
    onToggleDocument: workspace.toggleDocument,
    openDocumentId: workspace.openDocumentId,
    proofBadgesByDocumentId: proofBadgesQuery.data ?? NO_PROOF_BADGES,
    renderProof: (documentId: string) => (
      <TripDeliveryProofLoader
        canhotoReadContext={{
          canhotoOcrEnabled: canhotoOcrSettingsQuery.data?.canhotoOcrEnabled ?? false,
          tripDocuments: canhotoTripDocuments,
        }}
        documentId={documentId}
        documents={trip.documents}
        workspace={workspace}
      />
    ),
    renderOccurrences: (documentId: string) => {
      const occurrencesDocument = trip.documents.find((candidate) => candidate.id === documentId)
      return occurrencesDocument === undefined ? null : (
        <TripDocumentOccurrences document={occurrencesDocument} workspace={workspace} />
      )
    },
    renderConversation: (documentId: string) => (
      <SubjectConversationAction
        canManage={canManage}
        canRead={canReadFleetDetails}
        {...(workspace.companyId === undefined ? {} : { companyId: workspace.companyId })}
        subjectId={documentId}
        subjectType="document"
        tripId={trip.id}
        tripStatus={trip.status}
      />
    ),
    renderEvents: (documentId: string) => (
      <TripDocumentEvents
        documentId={documentId}
        permissions={workspace.permissions}
        proofRadiusMeters={proofRadiusQuery.data}
        stops={trip.stops}
        tripId={trip.id}
      />
    ),
    isEditable,
    isReleasePending: workspace.releaseDocumentMutation.isPending,
    isReturnPending: workspace.fieldReturnDocumentMutation.isPending,
    isDeliverPending: workspace.fieldDeliverDocumentMutation.isPending,
    isTransitionPending: workspace.transitionDocumentMutation.isPending,
    onArrive: (input: { arrivedAt: string; stopId: string }) =>
      workspace.reportStopArrivalMutation.mutate({
        ...input,
        ...officeDriverIdInput,
        tripId: trip.id,
      }),
    onFieldDeliver: (documentId: string) =>
      workspace.fieldDeliverDocumentMutation.mutate({
        deliveredAt: new Date().toISOString(),
        documentId,
        ...officeDriverIdInput,
        tripId: trip.id,
      }),
    onFieldReturn: (documentId: string) => setReturnDocumentId(documentId),
    onLoad: (documentId: string) =>
      workspace.transitionDocumentMutation.mutate({ action: 'load', documentId, tripId: trip.id }),
    onOverrideAddress: (documentId: string) => setOverrideDocumentId(documentId),
    onRegisterStopOccurrence: (input: TripStopOccurrenceSubmission & { stopId: string }) =>
      workspace.reportStopOccurrenceMutation.mutate({
        ...input,
        ...officeDriverIdInput,
        tripId: trip.id,
      }),
    onRelease: (documentId: string) =>
      workspace.releaseDocumentMutation.mutate({ documentId, tripId: trip.id }),
    onSeparate: (documentId: string) =>
      workspace.transitionDocumentMutation.mutate({
        action: 'separate',
        documentId,
        tripId: trip.id,
      }),
  }
  const overrideDocument = trip.documents.find((document) => document.id === overrideDocumentId)
  const returnDocument = trip.documents.find((document) => document.id === returnDocumentId)
  const feedbackKey = resolveFirstTripFeedbackKey([
    workspace.linkDocumentMutation.error,
    workspace.fieldDeliverDocumentMutation.error,
    workspace.fieldReturnDocumentMutation.error,
    workspace.releaseDocumentMutation.error,
    workspace.closeMutation.error,
    workspace.reorderStopsMutation.error,
    workspace.autoOrderStopsMutation.error,
    workspace.transitionDocumentMutation.error,
    workspace.batchStatusMutation.error,
    workspace.batchFieldDeliverMutation.error,
    workspace.cancelMutation.error,
    workspace.planRouteMutation.error,
    workspace.startFieldTripMutation.error,
    workspace.reportStopArrivalMutation.error,
    workspace.reportStopOccurrenceMutation.error,
    workspace.registerFieldOccurrencesMutation.error,
    workspace.setTrailerMutation.error,
  ])
  /** Os endereços que o 422 de rota nomeia, para a pessoa saber qual ponto corrigir. */
  const routeStopsWithoutLocation = readRouteStopsWithoutLocation(workspace.planRouteMutation.error)
  /** Spec 270 (R9): o lote recusado pelo escopo nomeia as notas — o servidor manda ids, o número é lido aqui. */
  const refusedScopeDocuments = readRefusedScopeDocuments({
    documents: trip.documents,
    error: workspace.registerFieldOccurrencesMutation.error,
  })
  /**
   * Spec 185 RF8: a recusa do botão "Despachar" ganha frase própria (parada nomeada, ou "sem
   * rota") — nunca o genérico "serverRefused" que o `feedbackKey` de cima daria a ela. Sem motivo
   * específico (ex.: `TRIP_HAS_UNLOADED_DOCUMENTS`), cai na mesma tradução genérica de sempre.
   */
  const dispatchErrorFeedback = resolveDispatchErrorFeedback({
    error: workspace.dispatchMutation.error,
    stops: trip.stops,
  })
  const dispatchFeedbackKey =
    dispatchErrorFeedback ??
    (workspace.dispatchMutation.error === null
      ? null
      : { key: resolveTripFeedbackKey(workspace.dispatchMutation.error) ?? 'serverRefused' })
  /** Spec 185 RF2/RF3: carregar a nota (linha/lote) ou registrar a ocorrência de separação também
   * tenta fechar a viagem sozinha — `dispatched` é aviso de sucesso, `blocked` é a mesma frase acima. */
  const autoDispatchFeedback = resolveAutoDispatchFeedback({
    autoDispatch: workspace.autoDispatchOutcome,
    stops: trip.stops,
  })

  /**
   * A dispensa de viagem com nota de CT-e passa pelo diálogo do motivo; os outros dois estados vão
   * direto, porque não há o que justificar em exigir manifesto nem em voltar ao automático.
   */
  function handleSetMdfeRequirement(requiresMdfe: boolean | null): void {
    if (trip === undefined) return
    if (requiresMdfe === false && (workspace.fiscalReadiness?.manifestableCount ?? 0) > 0) {
      setIsDispenseDialogOpen(true)
      return
    }
    workspace.setMdfeRequirementMutation.mutate({ reason: null, requiresMdfe, tripId: trip.id })
  }

  function handleReturnSubmit(reason: DriverReturnReason): void {
    if (trip === undefined || returnDocumentId === null) return
    workspace.fieldReturnDocumentMutation.mutate({
      documentId: returnDocumentId,
      ...officeDriverIdInput,
      reason,
      tripId: trip.id,
    })
    setReturnDocumentId(null)
  }

  function handleBatch(input: { readonly action: BatchTransitionAction }): void {
    if (trip === undefined) return
    const documentIds = selectBatchTransitionDocumentIds({
      action: input.action,
      documents: trip.documents,
      selectedIds: selection.selectedIds,
    })
    if (documentIds.length === 0) return
    workspace.batchStatusMutation.mutate(
      { action: input.action, documentIds, tripId: trip.id },
      { onSuccess: selection.clear },
    )
  }

  /**
   * Spec 156 T8b: uma `field-return` por nota selecionada que aceite `fieldReturn` — o lote do
   * escritório com autoria é individual, não existe rota de lote para ele.
   */
  /**
   * Spec 156 T8b (revisão do code-reviewer): falha parcial não pode passar em silêncio atrás de
   * `selection.clear()` — a nota que falhou continua selecionada (para tentar de novo sem procurar
   * a linha na lista) e o aviso conta quantas ficaram de fora, com o motivo da primeira falha.
   */
  function handleBatchReturn(reason: DriverReturnReason): void {
    if (trip === undefined) return
    const documentIds = selectFieldReturnableDocumentIds({
      capabilities: workspace.fieldActionCapabilities,
      documentIds: [...selection.selectedIds],
    })
    if (documentIds.length === 0) return
    setBatchReturnFailure(null)
    workspace.batchFieldReturnMutation.mutate(
      { documentIds, ...officeDriverIdInput, reason, tripId: trip.id },
      {
        onSuccess: (results) => {
          const failed = results.filter((result) => result.errorCode !== null)
          if (failed.length === 0) {
            setBatchReturnFailure(null)
            selection.clear()
            return
          }
          const firstErrorCode = failed[0]?.errorCode ?? null
          setBatchReturnFailure({
            action: 'return',
            failedCount: failed.length,
            tripId: trip.id,
            feedbackKey:
              resolveTripFeedbackKey(firstErrorCode === null ? null : new Error(firstErrorCode)) ??
              'requestFailed',
            totalCount: results.length,
          })
          selection.replace(failed.map((result) => result.item))
        },
      },
    )
  }

  /**
   * Spec 223 RF7 (ADR-0091): a baixa em massa sem canhoto. Mesmo tratamento de falha parcial da
   * devolução em lote: a nota que falhou continua marcada, e o aviso diz quantas ficaram de fora.
   */
  function handleBatchDeliver(documentIds: readonly string[]): void {
    if (trip === undefined || documentIds.length === 0) return
    setBatchReturnFailure(null)
    workspace.batchFieldDeliverMutation.mutate(
      {
        deliveredAt: new Date().toISOString(),
        documentIds,
        ...officeDriverIdInput,
        tripId: trip.id,
      },
      {
        onSuccess: (results) => {
          const failed = results.filter((result) => result.errorCode !== null)
          if (failed.length === 0) {
            setBatchReturnFailure(null)
            selection.clear()
            return
          }
          const firstErrorCode = failed[0]?.errorCode ?? null
          setBatchReturnFailure({
            action: 'deliver',
            failedCount: failed.length,
            tripId: trip.id,
            feedbackKey:
              resolveTripFeedbackKey(firstErrorCode === null ? null : new Error(firstErrorCode)) ??
              'requestFailed',
            totalCount: results.length,
          })
          selection.replace(failed.map((result) => result.item))
        },
      },
    )
  }

  /** A chave lida vira identificador antes do vínculo: a rota não conhece chave de acesso. */
  async function handleLinkDocument(): Promise<void> {
    const documentId = await linkForm.resolveDocumentId()
    if (documentId === undefined) return
    handleLinkDocumentId(documentId)
  }

  function handleLinkDocumentId(documentId: string): void {
    if (trip === undefined) return
    const body = buildLinkTripDocumentBody({ mode: linkForm.draft.mode, value: documentId })
    workspace.linkDocumentMutation.mutate(
      { ...body, tripId: trip.id },
      { onSuccess: linkForm.reset },
    )
  }

  function handleSetTrailer(trailerVehicleId: string): void {
    if (trip === undefined) return
    workspace.setTrailerMutation.mutate({
      trailerVehicleId: trailerVehicleId === EMPTY_TRAILER_SELECTION ? null : trailerVehicleId,
      tripId: trip.id,
    })
  }

  function handleCloseTrip(): void {
    setIsCloseDialogOpen(true)
  }

  /**
   * Fecha o diálogo só **depois** do sucesso (achado do code-reviewer): fechar antes do `mutate`
   * responder perdia o motivo digitado assim que o 422 chegava — o diálogo reabria vazio.
   */
  function handleCloseTripSubmit(reason: null | string): void {
    if (trip === undefined) return
    workspace.closeMutation.mutate(
      { reason, tripId: trip.id },
      { onSuccess: () => setIsCloseDialogOpen(false) },
    )
  }

  function handleReorderStops(stopIds: readonly string[]): void {
    if (trip === undefined) return
    workspace.reorderStopsMutation.mutate({ stopIds, tripId: trip.id })
  }

  /** Spec 323 RF4: refaz a ordem pela estrada, inclusive a que o despachante tinha arrastado. */
  function handleAutoOrderStops(): void {
    if (trip === undefined) return
    workspace.autoOrderStopsMutation.mutate({ tripId: trip.id })
  }

  function handleIssueMdfe(): void {
    if (trip === undefined) return
    if (!canIssueMdfe(trip.documents)) {
      setIsMdfeGateOpen(true)
      return
    }
    navigateToMdfeManifests({ navigator: createBrowserWorkspaceNavigator(), tripId: trip.id })
  }

  function handleGoToCteEmission(): void {
    setIsMdfeGateOpen(false)
    navigateToNfeWorkspace(createBrowserWorkspaceNavigator())
  }

  return (
    <section className={styles.panel} aria-labelledby="trip-detail-title">
      <div className={`${styles.panelHead} ${styles.tripDetailHead}`}>
        <div className={styles.tripTitleGroup}>
          <h2 id="trip-detail-title">{t('detail.title')}</h2>
          {/* O UUID inteiro não cabe numa anotação a mão — os 8 primeiros caracteres bastam para
              achar a viagem de novo, e o botão copia o valor completo para quem precisa dele. */}
          <span className={styles.tripIdInline}>
            <code>{trip.id.slice(0, 8)}</code>
            <CopyButton
              copiedLabel={t('detail.idCopied')}
              label={t('detail.copyId')}
              value={trip.id}
            />
          </span>
        </div>
        <span className={statusClassName(trip.status)}>{t(`status.${trip.status}`)}</span>
        <TripConferenceAction
          canReadCreator={workspace.controller.canReadTrips}
          cargoWeight={trip.cargoWeight ?? null}
          documents={trip.documents}
          drivers={trip.drivers}
          stops={trip.stops}
          tripCode={trip.id.slice(0, 8)}
          tripId={trip.id}
          vehiclePlate={vehicles.find((vehicle) => vehicle.id === trip.vehicleId)?.plate ?? null}
        />
        {/*
         * Spec 170: as ações de estado ficam **aqui**, junto do status, com o resumo do que barra o
         * próximo passo. Elas viviam numa seção no meio da página, e a decisão exigia rolar.
         */}
        <TripHeaderActions
          canManage={canManage}
          canReportOnBehalf={workspace.controller.canReportOnBehalf}
          capabilities={workspace.fieldActionCapabilities}
          crewDrivers={drivers}
          crewVehicles={vehicles}
          fiscalReadiness={workspace.fiscalReadiness}
          isCancelPending={workspace.cancelMutation.isPending}
          isChangingCrew={workspace.changeCrewMutation.isPending}
          isDispatchPending={workspace.dispatchMutation.isPending}
          isFiscalReadinessPanelVisible={canReadFleetDetails}
          isPlanRoutePending={workspace.planRouteMutation.isPending}
          isStartRoutePending={workspace.startFieldTripMutation.isPending}
          isLinkingDocuments={workspace.linkDocumentsAfterDispatchMutation.isPending}
          isTransferringCrew={workspace.transferCrewMutation.isPending}
          onCancel={() => workspace.cancelMutation.mutate({ tripId: trip.id })}
          onChangeCrew={(input) =>
            workspace.changeCrewMutation.mutateAsync(
              buildChangeTripCrewInput({ ...input, tripId: trip.id }),
            )
          }
          onDispatch={(input) => workspace.dispatchMutation.mutate({ ...input, tripId: trip.id })}
          onOpenOccurrenceDocument={(documentId) =>
            workspace.setOpenSeparationOccurrenceDocumentId(documentId)
          }
          onPlanRoute={() => workspace.planRouteMutation.mutate({ tripId: trip.id })}
          onSelectDriverId={setSelectedOfficeDriverId}
          onStartRoute={() =>
            workspace.startFieldTripMutation.mutate({ ...officeDriverIdInput, tripId: trip.id })
          }
          onLinkDocumentsAfterDispatch={(input) =>
            workspace.linkDocumentsAfterDispatchMutation.mutateAsync({ ...input, tripId: trip.id })
          }
          onTransferCrew={(input) =>
            workspace.transferCrewMutation.mutateAsync({ ...input, tripId: trip.id })
          }
          requiresTrailer={isTractorUnit && (trip.trailer ?? null) === null}
          selectedDriverId={officeDriverId ?? ''}
          trip={trip}
        />
      </div>

      {/*
       * Spec 156 T8d: só aparece no encerramento manual (`closedAt` preenchido) — a derivação
       * automática que também leva a viagem a `completed` nunca grava as três colunas.
       */}
      {trip.closedAt === null || trip.closedAt === undefined ? null : (
        <p className={styles.hint}>
          {trip.closedByName === null || trip.closedByName === undefined
            ? t('detail.closedManually', { moment: formatClosedAt(trip.closedAt) })
            : t('detail.closedManuallyBy', {
                moment: formatClosedAt(trip.closedAt),
                name: trip.closedByName,
              })}
          {trip.closeReason === null ||
          trip.closeReason === undefined ||
          trip.closeReason === '' ? null : (
            <> — {t('eventTimeline.closeReason', { reason: trip.closeReason })}</>
          )}
        </p>
      )}

      {feedbackKey === null ? null : (
        <p className={styles.alert} role="alert">
          {t(`feedback.${feedbackKey}`)}
          {routeStopsWithoutLocation.length === 0 ? null : (
            <ul>
              {routeStopsWithoutLocation.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          )}
          {refusedScopeDocuments.length === 0 ? null : (
            <ul>
              {refusedScopeDocuments.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          )}
        </p>
      )}

      {/* Spec 185 RF8: a recusa do botão "Despachar" — parada nomeada, ou "sem rota". */}
      {dispatchFeedbackKey === null ? null : (
        <p className={styles.alert} role="alert">
          {t(`feedback.${dispatchFeedbackKey.key}`, dispatchFeedbackKey.params ?? {})}
        </p>
      )}

      {fieldOccurrenceExistingCount === 0 ? null : (
        <p className={styles.alert} role="status">
          {t('fieldOccurrence.alreadyExisted', { count: fieldOccurrenceExistingCount })}
        </p>
      )}

      {/* Spec 185 RF2/RF3: o desfecho do gatilho automático — sucesso muda de cor, bloqueio não. */}
      {autoDispatchFeedback === null ? null : (
        <p
          className={
            autoDispatchFeedback.key === 'autoDispatched' ? styles.successNotice : styles.alert
          }
          role={autoDispatchFeedback.key === 'autoDispatched' ? 'status' : 'alert'}
        >
          {t(`feedback.${autoDispatchFeedback.key}`, autoDispatchFeedback.params ?? {})}
        </p>
      )}

      {/* O aviso fala das notas que continuam marcadas: sem elas, ou em outra viagem, ele já não vale */}
      {batchReturnFailure === null ||
      batchReturnFailure.tripId !== trip.id ||
      selection.selectedIds.size === 0 ? null : (
        <p className={styles.alert} role="alert">
          {t(
            batchReturnFailure.action === 'deliver'
              ? 'stateActions.batchDeliverPartialFailure'
              : 'stateActions.batchReturnPartialFailure',
            {
              failed: batchReturnFailure.failedCount,
              reason: t(`feedback.${batchReturnFailure.feedbackKey}`),
              total: batchReturnFailure.totalCount,
            },
          )}
        </p>
      )}

      {canhotoBatchReview.failure === null || selection.selectedIds.size === 0 ? null : (
        <p className={styles.alert} role="alert">
          {t('stateActions.batchCanhotoPartialFailure', {
            failed: canhotoBatchReview.failure.failedCount,
            total: canhotoBatchReview.failure.totalCount,
          })}
        </p>
      )}

      {/*
       * Spec 156 D11: sem `fleet.read` a viagem não traz placa nenhuma — só o `vehicleId` bruto — e
       * mostrá-lo vazaria o identificador interno em vez de omitir a linha (t7-design §2.6).
       */}
      {canReadFleetDetails ? (
        vehicleIdentity === null ? (
          <p className={styles.summaryLine}>
            {t('detail.vehicle', {
              vehicle: describeVehicle(vehicles, trip.vehicleId, tFleet, t('toDefine')),
            })}
          </p>
        ) : (
          <VehicleIdentityBand
            facts={vehicleIdentity.facts}
            label={vehicleIdentity.label}
            plate={vehicleIdentity.plate}
            specification={null}
            vehicleType={vehicleIdentity.vehicleType}
          />
        )
      ) : null}

      {/* Spec 147 D3/T13: só o cavalo tem carreta, e ela pode ser trocada até o despacho. */}
      {isTractorUnit ? (
        <label>
          <span>{t('detail.trailer')}</span>
          <Select
            ariaLabel={t('detail.trailer')}
            clearable
            disabled={!canManage || !isEditable}
            options={trailerOptions}
            placeholder={t('detail.trailerPlaceholder')}
            value={trip.trailer?.id ?? EMPTY_TRAILER_SELECTION}
            onChange={handleSetTrailer}
          />
          <small className={styles.hint}>
            {isEditable ? t('detail.trailerHint') : t('detail.trailerLockedHint')}
          </small>
        </label>
      ) : null}

      <fieldset className={styles.driverChecklist}>
        <legend className={styles.hint}>{t('detail.drivers')}</legend>
        {/* Spec 217 (RF7): viagem `awaiting_crew` ainda sem motorista — "a definir", nunca a lista muda. */}
        {trip.drivers.length === 0 ? <p className={styles.hint}>{t('toDefine')}</p> : null}
        {/*
         * Nome sozinho obrigava a abrir a frota noutra aba para achar o telefone. O contato é
         * **link**, não texto: quem está no galpão toca e liga, sem copiar número à mão.
         */}
        {trip.drivers.map((driver) => {
          /**
           * `??` e não `=== ''`: o contato nasceu opcional (spec 078 D2), e uma API anterior o
           * serve **ausente**. Tratá-lo como sempre presente derrubava a tela inteira em
           * `formatPhone(undefined)` — a mesma armadilha do rótulo que imprimia `undefined/`.
           */
          const phone = driver.driverPhone ?? ''
          const email = driver.driverEmail ?? ''

          return (
            <span className={styles.driverLine} key={driver.driverId}>
              <strong>{toDisplayPersonName(driver.driverName)}</strong>
              {phone === '' ? null : (
                <a href={`tel:${phone}`}>
                  <Icon name="send" />
                  {formatPhone(phone)}
                </a>
              )}
              {email === '' ? null : (
                <a href={`mailto:${email}`}>
                  <Icon name="copy" />
                  {email}
                </a>
              )}
            </span>
          )
        })}
      </fieldset>

      {/*
       * O botão fica **ao lado** do automático, não no lugar dele: quem está no galpão esperando a
       * baixa não espera meio minuto, e quem só acompanha não deve apertar nada.
       */}
      <Button onClick={() => workspace.refetchTrip()} size="sm" type="button" variant="ghost">
        <Icon name="refresh" />
        {t('detail.refreshNow')}
      </Button>

      <TripProcessFlow
        documents={trip.documents}
        progress={resolveTripProgress({
          now: new Date().toISOString(),
          status: trip.status,
          stops: trip.stops,
        })}
        tripStatus={trip.status}
      />

      {canManage && isEditable ? (
        <TripLinkDocumentPanel
          availableDocuments={availableDocuments}
          isLinking={workspace.linkDocumentMutation.isPending}
          isLoadingDocuments={isLoadingAvailableDocuments}
          linkForm={linkForm}
          onLinkCandidate={handleLinkDocumentId}
          onNeedDocuments={onNeedAvailableDocuments}
          onLinkTyped={() => void handleLinkDocument()}
        />
      ) : null}

      {/*
        ⚠️ O tipo do veículo vem da frota carregada, não da viagem: o corpo do detalhe traz o
        `vehicleId` e nada mais. Sem ele a silhueta cai no contorno genérico — e quem abre o detalhe
        de um truck via um desenho de VUC, com a escala errada entre os tipos.
      */}
      <TripCargoPanel
        cargoWeight={trip.cargoWeight ?? null}
        capacityUnknownReason={trip.capacityUnknownReason ?? null}
        capacityUnknownVehicleId={trip.capacityUnknownVehicleId ?? null}
        layout={trip.cargoLayout}
        layoutView={workspace.cargoLayoutView}
        occupancy={trip.occupancy}
        vehicleId={trip.vehicleId ?? ''}
        reviewQueue={
          <TripReviewQueue
            canManage={canManage}
            isEditable={isEditable}
            layoutId={trip.cargoLayoutId ?? null}
            target={{ kind: 'trip', tripId: trip.id, vehicles }}
            unplaced={
              (workspace.cargoLayoutView?.layout ?? trip.cargoLayout)?.placement?.unplaced ?? []
            }
          />
        }
        vehicleType={vehicles.find((entry) => entry.id === trip.vehicleId)?.vehicleType ?? ''}
      />

      {/* Spec 156 D11: geometria é `fleet.read` — sem ela, oculta em vez de bater 403 sozinha. */}
      {canReadFleetDetails ? (
        <>
          {shouldShowRouteInvalidatedNotice({
            isRouteFrozen: workspace.routeGeometryQuery.data?.frozen === true,
            status: trip.status,
            stopsCount: trip.stops.length,
          }) ? (
            <p className={styles.hint} role="status">
              {t('routeMap.invalidatedNotice')}
            </p>
          ) : null}
          <TripRouteMap
            canAdjustTollBooth={canAdjustTollBooth}
            canCorrect={canManage}
            canReadFinancials={canReadFinancials}
            canSwitchRoute={canManage && isEditable}
            geometry={workspace.routeGeometryQuery.data ?? null}
            stops={trip.stops}
            isCorrecting={workspace.correctAddressMutation.isPending}
            isGeometryError={workspace.routeGeometryQuery.isError}
            isGeometryPending={workspace.routeGeometryQuery.isPending}
            isRouteChoicePending={workspace.planRouteMutation.isPending}
            onCorrect={(correction) => workspace.correctAddressMutation.mutateAsync(correction)}
            onRetryGeometry={() => void workspace.routeGeometryQuery.refetch()}
            onRouteChoiceSelect={(routeChoice) =>
              workspace.planRouteMutation.mutate({ routeChoice, tripId: trip.id })
            }
            /** Spec 217 (RF1/D1): `trip.vehicleId` é `null` sem veículo — o sentinela `''` que a
             * cadeia de props do switch usa (T405/T402) é convertido só nesta borda. */
            vehicleId={trip.vehicleId ?? ''}
          />
        </>
      ) : null}

      {selection.selectedIds.size > 0 ? (
        <div className={styles.selectionBar} role="status">
          <span>{t('stops.selectionCount', { count: selection.selectedIds.size })}</span>
          <Button onClick={selection.clear} size="sm" type="button" variant="ghost">
            <Icon name="close" />
            {t('stops.selectionClear')}
          </Button>
        </div>
      ) : null}

      {/*
       * Spec 079 T021: **vincular e agir vêm antes da lista.** Numa viagem com doze paradas os dois
       * ficavam abaixo de tudo, e quem abria a tela para despachar rolava a viagem inteira para
       * achar o botão. O que se **lê** — progresso, ocupação, mapa de carga — continua acima: mover
       * os botões para o topo de tudo trocaria um problema de ordem por outro.
       */}
      <TripStateActions
        canManage={canManage}
        canFieldDeliveryBatch={canFieldDeliveryBatch}
        canFieldOccurrenceBatch={canFieldOccurrenceBatch}
        canSeparateOrLoad={canSeparateOrLoad}
        canhotoBatch={canhotoBatchReview.batch}
        capabilities={workspace.fieldActionCapabilities}
        isBatchPending={workspace.batchStatusMutation.isPending}
        isBatchReturnPending={workspace.batchFieldReturnMutation.isPending}
        isBatchDeliverPending={workspace.batchFieldDeliverMutation.isPending}
        onBatch={handleBatch}
        onBatchDeliver={handleBatchDeliver}
        onBatchReturn={handleBatchReturn}
        onOpenCanhotoBatch={() => void canhotoBatchReview.open()}
        onOpenFieldDeliveryBatch={(documentIds) => setFieldDeliveryDocumentIds([...documentIds])}
        onOpenFieldOccurrenceBatch={(documentIds) =>
          setFieldOccurrenceDocumentIds([...documentIds])
        }
        isGeneratingCteBatch={workspace.createCteBatchMutation.isPending}
        pendingCteSelection={
          workspace.controller.canSubmitCte
            ? selectPendingCteDocumentIds({
                documents: workspace.fiscalReadiness?.documents,
                selectedIds: selection.selectedIds,
              })
            : []
        }
        onGenerateCteSelection={(tripDocumentIds) =>
          workspace.createCteBatchMutation.mutate({ tripDocumentIds, tripId: trip.id })
        }
        pendingNfseSelection={
          workspace.controller.canIssueNfse
            ? selectPendingNfseDocumentIds({
                documents: workspace.fiscalReadiness?.documents,
                selectedIds: selection.selectedIds,
              })
            : []
        }
        companyId={workspace.companyId}
        permissions={workspace.permissions}
        onNfseEmitted={() => workspace.refetchFiscalReadiness()}
        selection={selection}
        separableSelection={selectBatchTransitionDocumentIds({
          action: 'separate',
          documents: trip.documents,
          selectedIds: selection.selectedIds,
        })}
        loadableSelection={selectBatchTransitionDocumentIds({
          action: 'load',
          documents: trip.documents,
          selectedIds: selection.selectedIds,
        })}
      />

      <FieldOccurrenceDialog
        defaultDriverId={officeDriverId ?? ''}
        documentIds={fieldOccurrenceDocumentIds ?? []}
        drivers={trip.drivers}
        hasMultipleDrivers={hasMultipleDrivers(trip.drivers)}
        isOpen={fieldOccurrenceDocumentIds !== null}
        isSubmitting={workspace.registerFieldOccurrencesMutation.isPending}
        onClose={() => {
          /** M13h: fechar encerra o lote — a próxima abertura para as mesmas notas não reusa a
           * `Idempotency-Key` de um envio que não terminou em sucesso. */
          workspace.resetFieldOccurrenceIdempotency(fieldOccurrenceDocumentIds ?? [])
          setFieldOccurrenceDocumentIds(null)
        }}
        onSubmit={(input) => {
          if (fieldOccurrenceDocumentIds === null) return
          setFieldOccurrenceExistingCount(0)
          workspace.registerFieldOccurrencesMutation.mutate(
            { ...input, documentIds: fieldOccurrenceDocumentIds, tripId: trip.id },
            {
              onSuccess: (items) => {
                setFieldOccurrenceDocumentIds(null)
                setFieldOccurrenceExistingCount(
                  items.filter((item) => item.existingOccurrenceId !== undefined).length,
                )
              },
            },
          )
        }}
        types={fieldOccurrenceTypesQuery.data ?? []}
      />

      <SeparationOccurrenceDialogLoader
        documentId={workspace.openSeparationOccurrenceDocumentId}
        documents={trip.documents}
        onClose={() => workspace.setOpenSeparationOccurrenceDocumentId(null)}
        workspace={workspace}
      />

      {/*
       * Spec 156 T12: o envio de verdade (`useFieldDelivery`, instanciado acima — concorrência
       * limitada, retentativa só das falhas). `dispatchedAt` é `null` porque `GET /trips/:id`
       * ainda não expõe `trip_dispatch_snapshots.dispatched_at` (pendência registrada no
       * `evidence.md` da T11); a régua do futuro continua valendo, e a API segue sendo quem
       * decide de fato.
       */}
      <FieldDeliveryWizard
        /** M13c: só considera a chave "disponível" com a consulta resolvida com sucesso — pendente
         * ou com erro não pode se passar por "nenhuma nota tem chave". */
        accessKeyDataAvailable={fieldDeliveryDocumentsQuery.isSuccess}
        canhotoOcrEnabled={canhotoOcrSettingsQuery.data?.canhotoOcrEnabled ?? false}
        defaultDriverId={officeDriverId ?? ''}
        dispatchedAt={null}
        documents={buildFieldDeliveryWizardDocuments({
          documentIds: fieldDeliveryDocumentIds ?? [],
          documents: trip.documents,
          stops: trip.stops,
        })}
        drivers={trip.drivers}
        fieldDelivery={fieldDelivery}
        hasMultipleDrivers={hasMultipleDrivers(trip.drivers)}
        isOpen={fieldDeliveryDocumentIds !== null}
        /**
         * Spec 156 T12, achado ao ligar o envio de verdade: `useReducer` só roda o inicializador
         * (`createInitialFieldDeliveryWizardState`) uma vez, na primeira montagem — e o assistente
         * fica sempre montado (só `isOpen` esconde). Sem a `key`, a primeira nota marcada nesta
         * sessão via a lista vazia com que o componente nasceu (a viagem ainda nem tinha
         * carregado), e todo "Dar baixa" seguinte reabria o **mesmo** estado congelado: "Enviar 0
         * nota" mesmo com 5 notas marcadas. Trocar a `key` a cada lote força o React a desmontar e
         * remontar — o único jeito de o inicializador rodar de novo com a lista certa.
         */
        key={
          fieldDeliveryDocumentIds === null
            ? 'field-delivery-closed'
            : fieldDeliveryDocumentIds.join(',')
        }
        onClose={() => setFieldDeliveryDocumentIds(null)}
        tripDocuments={canhotoTripDocuments}
      />

      {/*
       * A lista de cargas é leitura antes de ser ação: ela fica fora do formulário de vínculo. Dentro
       * dele caía na fileira flexível dos botões, embaralhada com eles, e sumia de vez quando a
       * viagem saía do barracão — justamente quando o escritório acompanha as entregas.
       */}
      <section className={styles.stopSection}>
        {/*
         * `tabIndex={-1}` deixa o título focável só por script: o link do cabeçalho (spec 173, mais
         * de uma nota com ocorrência) rola até aqui e move o foco para o leitor de tela anunciar
         * onde a rolagem parou, sem entrar na ordem normal do Tab.
         */}
        <div className={styles.stopSectionHead}>
          <h3 id="trip-stops-title" tabIndex={-1}>
            {t('stops.title')}
          </h3>
          <TripSelectAllDocuments
            documentIds={deadlineScope.visibleDocuments.map((document) => document.id)}
            selection={selection}
          />
        </div>
        <TripStopOrderNotice
          canOrder={canManage && isEditable}
          errorCode={trip.stopOrderErrorCode}
          isOrdering={workspace.autoOrderStopsMutation.isPending}
          onOrder={handleAutoOrderStops}
          source={trip.stopOrderSource}
          stopCount={trip.stops.length}
        />
        <TripDeliveryDeadlineFilter scope={deadlineScope} />
        <TripStopList
          actions={documentActions}
          canReorder={canManage && isEditable}
          nfeXml={{ canEdit: canManage && isEditable, tripId: trip.id }}
          onReorder={handleReorderStops}
          selection={selection}
          stops={trip.stops}
          visibleDocumentIds={deadlineScope.visibleDocumentIds}
        />

        {unassignedDocuments.length === 0 ? null : (
          <div className={styles.stopCard}>
            {/*
              `stopCardIdentity` dentro do `stopCardHead`: o cabeçalho virou uma pilha de fileiras
              (spec 181 T502), e rótulo e contador são a fileira de identidade — soltos aqui eles viravam
              duas linhas empilhadas em vez da linha única que sempre foram.
            */}
            <div className={styles.stopCardHead}>
              <div className={styles.stopCardIdentity}>
                <span className={styles.stopLabel}>{t('stops.unassigned')}</span>
                <span className={styles.stopCounter}>
                  {t('stops.documentCount', { count: unassignedDocuments.length })}
                </span>
              </div>
            </div>
            {deadlineScope.hasFilter &&
            deadlineScope.keepVisible(unassignedDocuments).length === 0 ? (
              <p className={styles.hint}>{t('deadlineFilter.stopEmpty')}</p>
            ) : (
              <TripStopDocumentGroup
                actions={documentActions}
                documents={deadlineScope.keepVisible(unassignedDocuments)}
                selection={selection}
              />
            )}
          </div>
        )}

        {trip.documents.length === 0 ? (
          <p className={styles.hint}>{t('detail.documentsEmpty')}</p>
        ) : null}
      </section>

      {/* Spec 321 T5 (RF4): o escritório encaixa a coleta do canhoto retido nesta viagem. */}
      <TripCanhotoPickups
        canSchedule={workspace.controller.canReportOnBehalf}
        isTripOpen={!isCompleted && trip.status !== 'cancelled'}
        tripId={trip.id}
      />

      {/* Spec 263 T3.1/T3.2: a conversa com o motorista — a da viagem e a de cada nota. */}
      <TripConversationsPanel
        canManage={canManage}
        canRead={canReadFleetDetails}
        {...(workspace.companyId === undefined ? {} : { companyId: workspace.companyId })}
        tripId={trip.id}
        tripStatus={trip.status}
      />

      {/**
       * O roteiro se confere antes de a viagem sair. Ele fica acima das ações de propósito: quem
       * rola até "despachar" já passou pela proposta e pelos avisos dela.
       */}
      {canManage && isEditable ? <RouteSuggestionSection controller={routeSuggestion} /> : null}

      {/* A prontidão fica **acima** das ações: quem rola até "emitir" já sabe se dá para emitir */}
      {/* Spec 156 D11: prontidão fiscal é `fleet.read` — sem ela, oculta em vez de bater 403. */}
      {canReadFleetDetails ? (
        <TripFiscalReadinessPanel
          canManageMdfe={workspace.controller.canManageMdfe}
          canSubmitCte={workspace.controller.canSubmitCte}
          isGeneratingCteBatch={workspace.createCteBatchMutation.isPending}
          isSavingRequirement={workspace.setMdfeRequirementMutation.isPending}
          readiness={workspace.fiscalReadiness}
          requiresMdfe={trip.requiresMdfe}
          requiresMdfeReason={trip.requiresMdfeReason}
          onGenerateCteBatch={() => workspace.createCteBatchMutation.mutate({ tripId: trip.id })}
          onSetRequirement={handleSetMdfeRequirement}
        />
      ) : null}

      <div className={styles.actionActions}>
        {resolveMdfeIssueButtonVisibility({
          canManageMdfe: workspace.controller.canManageMdfe,
          documentCount: trip.documents.length,
          isCompleted,
        }) ? (
          <Button onClick={handleIssueMdfe} size="sm" type="button">
            <Icon name="link" />
            {t('actions.issueMdfe')}
          </Button>
        ) : null}
        {/* Viagem cancelada não encerra (spec 158 T12): oferecer o botão daria um 409 sem saída */}
        {canCloseTrip && !isCompleted && trip.status !== 'cancelled' ? (
          <Button
            disabled={workspace.closeMutation.isPending}
            onClick={handleCloseTrip}
            size="sm"
            type="button"
            variant="secondary"
          >
            <Icon name="power" />
            {t('actions.close')}
          </Button>
        ) : null}
      </div>

      <TripMdfePendingDialog
        isOpen={isMdfeGateOpen}
        onClose={() => setIsMdfeGateOpen(false)}
        onGoToCteEmission={handleGoToCteEmission}
        pendingDocuments={pendingCteDocuments}
      />

      <DeliveryAddressOverrideDialog
        documentId={overrideDocumentId ?? ''}
        documentLabel={overrideDocument === undefined ? '' : tripDocumentLabel(overrideDocument)}
        isOpen={overrideDocumentId !== null}
        loadHistory={() =>
          workspace.controller.listDeliveryAddressHistory({
            documentId: overrideDocumentId ?? '',
            tripId: trip.id,
          })
        }
        onClose={() => setOverrideDocumentId(null)}
        onOverride={(body) => workspace.overrideDeliveryAddressMutation.mutateAsync(body)}
        tripId={trip.id}
      />

      <TripCloseDialog
        feedbackKey={resolveTripFeedbackKey(workspace.closeMutation.error) ?? null}
        isOpen={isCloseDialogOpen}
        isSubmitting={workspace.closeMutation.isPending}
        onClose={() => setIsCloseDialogOpen(false)}
        onSubmit={handleCloseTripSubmit}
        openDocumentCount={openTripDocumentCount}
      />

      <TripReasonDialog
        isOpen={isDispenseDialogOpen}
        isSubmitting={workspace.setMdfeRequirementMutation.isPending}
        onClose={() => setIsDispenseDialogOpen(false)}
        onSubmit={(reason) => {
          setIsDispenseDialogOpen(false)
          workspace.setMdfeRequirementMutation.mutate({
            reason,
            requiresMdfe: false,
            tripId: trip.id,
          })
        }}
        reasonLabel={t('requirement.dispenseReasonLabel')}
        subtitle={t('requirement.dispenseSubtitle')}
        submitLabel={t('requirement.dispense')}
        title={t('requirement.dispenseTitle')}
      />

      {canhotoBatchReview.dialog.isOpen ? (
        <TripCanhotoBatchDialog
          items={canhotoBatchReview.dialog.items}
          onClose={canhotoBatchReview.close}
          onConfirm={(documentIds, options) =>
            void canhotoBatchReview.confirm(documentIds, options)
          }
          onMoveProof={(move) =>
            workspace.moveCanhotoMutation
              .mutateAsync({ ...move, tripId: workspace.trip?.id ?? '' })
              .then(() => undefined)
          }
          overflowCount={canhotoBatchReview.dialog.overflowCount}
          status={canhotoBatchReview.dialog.status}
        />
      ) : null}

      <TripReturnReasonDialog
        isOpen={returnDocumentId !== null}
        isSubmitting={workspace.fieldReturnDocumentMutation.isPending}
        onClose={() => setReturnDocumentId(null)}
        onSubmit={handleReturnSubmit}
        {...(returnDocument === undefined
          ? {}
          : {
              subtitle: t('stateActions.returnSubtitle', {
                document: tripDocumentLabel(returnDocument),
              }),
            })}
        title={t('stateActions.returnTitle')}
      />
    </section>
  )
}

/**
 * O carregador do diálogo de ocorrência de separação (botão da linha da nota, spec do galpão sem
 * comprovante). `documentId` nulo fecha — mesmo padrão de `TripDeliveryProofLoader` abaixo, sem
 * consulta nenhuma disparada até o operador clicar.
 */
function SeparationOccurrenceDialogLoader({
  documentId,
  documents,
  onClose,
  workspace,
}: Readonly<{
  documentId: null | string
  documents: readonly TripDocumentDetail[]
  onClose: () => void
  workspace: TripWorkspaceController
}>) {
  if (documentId === null) return null
  const document = documents.find((candidate) => candidate.id === documentId)
  if (document === undefined) return null

  return (
    <SeparationOccurrenceDialogWithTypes
      document={document}
      documentId={documentId}
      onClose={onClose}
      workspace={workspace}
    />
  )
}

/** Spec 270 (R6): os tipos do galpão são por nota e vêm do servidor — a consulta nasce com o diálogo aberto. */
function SeparationOccurrenceDialogWithTypes({
  document,
  documentId,
  onClose,
  workspace,
}: Readonly<{
  document: TripDocumentDetail
  documentId: string
  onClose: () => void
  workspace: TripWorkspaceController
}>) {
  const typesQuery = useSeparationOccurrenceTypesQuery({
    documentId,
    isEnabled: workspace.controller.canReadTrips,
    tripId: document.tripId,
  })

  return (
    <SeparationOccurrenceDialog
      areTypesLoading={typesQuery.isPending}
      canRegister={workspace.controller.canManageTrips}
      document={document}
      isOpen
      isRegistering={workspace.isSendingOccurrencePhotos}
      occurrences={workspace.occurrencesQuery.data ?? []}
      onClose={onClose}
      onRegister={(occurrence) =>
        workspace.sendSeparationOccurrencePhotos({
          documentId,
          note: occurrence.note,
          occurrenceTypeId: occurrence.occurrenceTypeId,
          photos: occurrence.photos,
          productCodes: occurrence.productCodes,
          productQuantities: occurrence.productQuantities,
          productQuantityUnits: occurrence.productQuantityUnits,
          tripId: document.tripId,
        })
      }
      onReset={workspace.resetSeparationOccurrencePhotoSend}
      photoSendState={workspace.occurrencePhotoSendState}
      products={workspace.documentProductsQuery.data ?? []}
      types={typesQuery.data ?? []}
    />
  )
}

/**
 * O carregador do comprovante. Ele existe para o painel **não** guardar a URL assinada em estado
 * próprio: o que a consulta trouxe é o que a tela mostra, e reabrir o painel busca de novo — a URL
 * expira em cinco minutos, e uma cópia guardada viraria imagem quebrada sem explicação.
 */
function noticeForOutcome(outcome: CanhotoReviewOutcome): CanhotoReviewNotice | undefined {
  return outcome === CANHOTO_REVIEW_OUTCOME.ALREADY_RESOLVED
    ? CANHOTO_REVIEW_NOTICE.ALREADY_RESOLVED
    : undefined
}

/** O canhoto que a troca vai substituir é a foto (`photo`) — nunca o nome de uma assinatura da mesma nota. */
function resolveReplaceDialogCurrent(
  proofs: readonly DeliveryProof[],
): Readonly<{ receivedBy?: string; receivedByDetail?: string; receiverName: string }> {
  const photo = proofs.find((proof) => proof.kind === 'photo')
  return {
    ...(photo?.receivedBy == null ? {} : { receivedBy: photo.receivedBy }),
    ...(photo?.receivedByDetail == null ? {} : { receivedByDetail: photo.receivedByDetail }),
    receiverName: photo?.receiverName ?? '',
  }
}

export function TripDeliveryProofLoader({
  canhotoReadContext,
  documents,
  documentId,
  workspace,
}: Readonly<{
  canhotoReadContext?: CanhotoReadContext
  documentId: string
  documents: readonly TripDocumentDetail[]
  workspace: TripWorkspaceController
}>) {
  const [isRejectOpen, setIsRejectOpen] = useState(false)
  const [isRejecting, setIsRejecting] = useState(false)
  const [rejectErrorCode, setRejectErrorCode] = useState<string | undefined>()
  const [isMoveOpen, setIsMoveOpen] = useState(false)
  const [isMoving, setIsMoving] = useState(false)
  const [moveErrorCode, setMoveErrorCode] = useState<string | undefined>()
  const [isReplaceOpen, setIsReplaceOpen] = useState(false)
  const [isReplacing, setIsReplacing] = useState(false)
  const [replaceErrorCode, setReplaceErrorCode] = useState<string | undefined>()
  const [reviewNotice, setReviewNotice] = useState<CanhotoReviewNotice | undefined>()
  const { t } = useTranslation('trip')
  const document = documents.find((candidate) => candidate.id === documentId)
  if (document === undefined) return null

  async function handleRejectSubmit(submission: CanhotoRejectSubmission) {
    if (document === undefined) return
    setIsRejecting(true)
    setRejectErrorCode(undefined)
    setReviewNotice(undefined)
    try {
      const outcome = await workspace.reviewCanhoto({
        documentId,
        review: { action: 'reject', ...submission },
        tripId: document.tripId,
      })
      setReviewNotice(noticeForOutcome(outcome))
      setIsRejectOpen(false)
    } catch (error) {
      setRejectErrorCode(error instanceof Error ? error.message : undefined)
    } finally {
      setIsRejecting(false)
    }
  }

  async function handleReplaceSubmit(submission: ProofReplaceSubmission) {
    if (document === undefined) return
    setIsReplacing(true)
    setReplaceErrorCode(undefined)
    try {
      await workspace.replaceDeliveryProof({
        documentId,
        imageBlob: submission.file,
        reason: submission.reason,
        ...(submission.receivedBy === undefined ? {} : { receivedBy: submission.receivedBy }),
        ...(submission.receivedByDetail === undefined
          ? {}
          : { receivedByDetail: submission.receivedByDetail }),
        receiverName: submission.receiverName,
        tripId: document.tripId,
      })
      setIsReplaceOpen(false)
    } catch (error) {
      setReplaceErrorCode(error instanceof Error ? error.message : 'REQUEST_FAILED')
    } finally {
      setIsReplacing(false)
    }
  }

  async function handleMoveSubmit(reason: CanhotoMoveReason) {
    if (document === undefined || moveTarget === undefined) return
    setIsMoving(true)
    setMoveErrorCode(undefined)
    try {
      await workspace.moveCanhotoMutation.mutateAsync({
        documentId,
        reason,
        targetDocumentId: moveTarget.targetDocumentId,
        tripId: document.tripId,
      })
      setIsMoveOpen(false)
    } catch (error) {
      setMoveErrorCode(error instanceof Error ? error.message : 'REQUEST_FAILED')
    } finally {
      setIsMoving(false)
    }
  }

  async function handleApprove() {
    if (document === undefined) return
    setReviewNotice(undefined)
    try {
      setReviewNotice(
        noticeForOutcome(
          await workspace.reviewCanhoto({
            documentId,
            review: { action: 'approve' },
            tripId: document.tripId,
          }),
        ),
      )
    } catch {
      setReviewNotice(CANHOTO_REVIEW_NOTICE.FAILED)
    }
  }

  function handleAutomaticUnavailable() {
    setReviewNotice(CANHOTO_REVIEW_NOTICE.AUTOMATIC_UNAVAILABLE)
  }

  if (workspace.deliveryProofsQuery.isLoading) return <Skeleton variant="text" width="60%" />

  /** Spec 344 T5c: o canhoto pendente que o alerta aponta para uma nota desta mesma viagem. */
  const moveTarget = workspace.deliveryProofsQuery.data
    ?.map(resolveCanhotoMoveTarget)
    .find((target) => target !== undefined)

  const canhotoAwaitingReview = workspace.deliveryProofsQuery.data?.find(
    (proof) =>
      proof.kind === 'photo' &&
      proof.canhotoReview === 'pending' &&
      proof.canhotoReadSource === undefined &&
      !hasCanhotoReviewSettled(proof.id),
  )

  return (
    <>
      {canhotoReadContext === undefined || canhotoAwaitingReview === undefined ? null : (
        <CanhotoAutomaticReview
          context={canhotoReadContext}
          documentId={documentId}
          onUnavailable={handleAutomaticUnavailable}
          proof={canhotoAwaitingReview}
          reviewCanhoto={workspace.reviewCanhoto}
          tripId={document.tripId}
        />
      )}
      <CanhotoRejectDialog
        isOpen={isRejectOpen}
        isSubmitting={isRejecting}
        onClose={() => setIsRejectOpen(false)}
        onSubmit={(submission) => {
          void handleRejectSubmit(submission)
        }}
        {...(rejectErrorCode === undefined ? {} : { serverErrorCode: rejectErrorCode })}
      />
      {isMoveOpen && moveTarget !== undefined ? (
        <CanhotoMoveDialog
          isSubmitting={isMoving}
          onClose={() => setIsMoveOpen(false)}
          onSubmit={(reason) => {
            void handleMoveSubmit(reason)
          }}
          target={moveTarget}
          {...(moveErrorCode === undefined ? {} : { serverErrorCode: moveErrorCode })}
        />
      ) : null}
      <ProofReplaceDialog
        current={resolveReplaceDialogCurrent(workspace.deliveryProofsQuery.data ?? [])}
        isOpen={isReplaceOpen}
        isSubmitting={isReplacing}
        onClose={() => setIsReplaceOpen(false)}
        onSubmit={(submission) => {
          void handleReplaceSubmit(submission)
        }}
        {...(replaceErrorCode === undefined ? {} : { serverErrorCode: replaceErrorCode })}
      />
      {reviewNotice === undefined ? null : (
        <p
          className={reviewNotice === CANHOTO_REVIEW_NOTICE.FAILED ? styles.alert : styles.hint}
          role="alert"
        >
          {t(`deliveryProof.canhotoReview.${reviewNotice}`)}
        </p>
      )}
      <TripDeliveryProof
        documentId={documentId}
        products={workspace.documentProductsQuery.data ?? []}
        replaceAction={{
          canReplace: workspace.controller.canReportOnBehalf,
          onReplace: () => {
            setReplaceErrorCode(undefined)
            setIsReplaceOpen(true)
          },
        }}
        reviewActions={{
          canReview: workspace.controller.canManageTrips,
          onApprove: () => {
            void handleApprove()
          },
          onMove: () => {
            setMoveErrorCode(undefined)
            setIsMoveOpen(true)
          },
          onReject: () => {
            setRejectErrorCode(undefined)
            setIsRejectOpen(true)
          },
        }}
        view={resolveDeliveryProofView({
          document,
          proofs: workspace.deliveryProofsQuery.data ?? [],
        })}
      />
    </>
  )
}
