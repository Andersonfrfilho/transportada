/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Tabs, type TabsItem } from '@/components/ui/tabs'
import { useAuthMeQuery } from '@/modules/identity/queries/useAuthMe.query'
import { isWorkspaceForbidden } from '@/modules/shared/workspaceWall.service'

import { BusinessCalendarPanel } from '../components/BusinessCalendarPanel.component'
import { CertificateUploadForm } from '../components/CertificateUploadForm.component'
import { CompanyLogoUpload } from '../components/CompanyLogoUpload.component'
import { CompanySettingsHeader } from '../components/CompanySettingsHeader.component'
import { CompanySettingsForm } from '../components/CompanySettingsForm.component'
import { CompanySettingsSkeleton } from '../components/CompanySettingsSkeleton.component'
import type { CompanyContactSettings } from '../shared/companyContactsClient.service'
import { CompanyContactsPanel } from '../components/CompanyContactsPanel.component'
import { FederalTaxPanel, type FederalTaxPanelProps } from '../components/FederalTaxPanel.component'
import { useFederalTaxPanel } from '../hooks/useFederalTaxPanel.hook'
import {
  DriverAllowancePanel,
  type DriverAllowancePanelProps,
} from '../components/DriverAllowancePanel.component'
import { useDriverAllowancePanel } from '../hooks/useDriverAllowancePanel.hook'
import {
  DriverStopReminderPanel,
  type DriverStopReminderPanelProps,
} from '../components/DriverStopReminderPanel.component'
import { useDriverStopReminderPanel } from '../hooks/useDriverStopReminderPanel.hook'
import {
  WhatsAppEvolutionPanel,
  type WhatsAppEvolutionPanelProps,
} from '../components/WhatsAppEvolutionPanel.component'
import { ContractorAutomationsPanel } from '../components/ContractorAutomationsPanel.component'
import {
  EXPENSES_MANAGE_PERMISSION,
  EXPENSES_READ_PERMISSION,
} from '@/modules/expenses/shared/expenses.types'
import { ContractorPortalSettingsPanel } from '../components/ContractorPortalSettingsPanel.component'
import { ProofExportsPanel } from '../components/ProofExportsPanel.component'
import { OfficeWhatsappGroupPanel } from '../components/OfficeWhatsappGroupPanel.component'
import { SalespeoplePanel } from '../components/SalespeoplePanel.component'
import { ExpenseAllocationPanel } from '../components/ExpenseAllocationPanel.component'
import { ExpenseCategoriesPanel } from '../components/ExpenseCategoriesPanel.component'
import { useWhatsAppEvolutionPanel } from '../hooks/useWhatsAppEvolutionPanel.hook'
import {
  CompanyEntryKindCatalogPanel,
  type CompanyEntryKindCatalogPanelProps,
} from '../components/CompanyEntryKindCatalogPanel.component'
import { useCompanyEntryKindCatalogPanel } from '../hooks/useCompanyEntryKindCatalogPanel.hook'
import { SettingsResolutionPanel } from '../components/SettingsResolutionPanel.component'
import { LandingSettingsPanel } from '../components/LandingSettingsPanel.component'
import { useCompanyContactsPanel } from '../hooks/useCompanyContactsPanel.hook'
import { useLandingSettingsPanel } from '../hooks/useLandingSettingsPanel.hook'
import type {
  LandingSettingsResponse,
  LandingSettingsUpdate,
} from '../shared/landingPanelClient.service'
import {
  CERTIFICATE_PURPOSE_LABEL_KEYS,
  EMPTY_BILLING_DEFAULTS,
  EMPTY_MDFE_DEFAULTS,
} from '../shared/companySettings.constant'
import { useCompanySettings } from '../hooks/useCompanySettings.hook'
import { HOLIDAY_IMPORT_CONFIGURE_PERMISSION } from '../shared/holidayProviderSettings.constant'
import {
  CERTIFICATE_PURPOSES,
  type CertificatePurpose,
  type CompanyLogoImage,
  type CompanyLogoMetadata,
  type CompanyProfileLookup,
  type CompanySettingsUpdate,
  type SafeCertificate,
} from '../shared/companySettingsClient.service'
import {
  parseCompanySettingsTabParameter,
  resolveVisibleCompanySettingsTabs,
  resolveCompanySettingsTab,
  type CompanySettingsTabId,
} from '../shared/companySettingsTabs.service'
import {
  createCompanySettingsViewModel,
  type ActiveCertificatesByPurpose,
  type CompanySettingsViewModel,
} from '../shared/companySettingsViewModel.service'
import { AudioTranscriptionSettingsPanel } from '@/modules/occurrence-conversation/components/AudioTranscriptionSettingsPanel.component'
import { DriverOccurrenceEmailSettings } from '@/modules/occurrence-conversation/components/DriverOccurrenceEmailSettings.component'
import { OccurrenceWatchersPanel } from '@/modules/occurrence-conversation/components/OccurrenceWatchersPanel.component'
import { QuickRepliesSettingsPanel } from '@/modules/occurrence-conversation/components/QuickRepliesSettingsPanel.component'

import styles from '../styles/companySettings.module.css'

function toUpdate(
  data: ReturnType<typeof useCompanySettings>['query']['data'],
): CompanySettingsUpdate | undefined {
  const settings = data?.data
  if (
    settings === undefined ||
    settings.profile === null ||
    settings.cte === null ||
    settings.cteRetry === null
  )
    return undefined
  const { version: profileVersion, ...profile } = settings.profile
  const cte = {
    environment: settings.cte.environment,
    nextNumber: settings.cte.nextNumber,
    series: settings.cte.series,
  }
  return {
    billing: settings.billing ?? EMPTY_BILLING_DEFAULTS,
    cte,
    cteRetry: settings.cteRetry,
    expectedVersion: profileVersion,
    mdfe: settings.mdfe ?? EMPTY_MDFE_DEFAULTS,
    profile,
  }
}

type LogoSection = Readonly<{
  image: CompanyLogoImage | null
  onRemove: () => Promise<void>
  onSubmit: (file: File) => Promise<CompanyLogoMetadata>
  pending: boolean
}>

type LandingSection = Readonly<{
  data: LandingSettingsResponse | undefined
  disabled: boolean
  onSave: (input: LandingSettingsUpdate) => void
  saveState: 'error' | 'idle' | 'success'
}>

type ContactsSection = Readonly<{
  data: CompanyContactSettings | undefined
  disabled: boolean
  onSave: (settings: CompanyContactSettings) => void
  saveState: 'error' | 'idle' | 'saved' | 'saving'
}>

type SettingsBodyProps = Readonly<{
  activeTab: CompanySettingsTabId
  onTabChange: (tab: CompanySettingsTabId) => void
  canConfigureHolidayImport: boolean
  canManageExpenses: boolean
  canManageSettings: boolean
  canReadExpenses: boolean
  companyId: string | undefined
  /** Spec 221 RF-D2: a permissão vem do mapa de `workspaceAccess`, nunca de uma cópia local. */
  isForbidden: boolean
  certificates: ActiveCertificatesByPurpose
  certificatePending: boolean
  contacts: ContactsSection
  driverAllowance: DriverAllowancePanelProps
  driverStopReminders: DriverStopReminderPanelProps
  whatsappEvolution: WhatsAppEvolutionPanelProps
  entryKindCatalog: CompanyEntryKindCatalogPanelProps
  federalTaxes: FederalTaxPanelProps
  initialValue: CompanySettingsUpdate | undefined
  landing: LandingSection
  logo: LogoSection
  onCertificateSubmit: (body: FormData) => Promise<SafeCertificate>
  onCertificateDelete: (purpose: CertificatePurpose) => Promise<void>
  onLookupProfile: (cnpj: string) => Promise<CompanyProfileLookup | null>
  onSave: (input: CompanySettingsUpdate) => void
  settingsErrorCode: string | undefined
  settingsPending: boolean
  settingsState: 'error' | 'idle' | 'success'
  viewModel: CompanySettingsViewModel
}>

function SettingsStatus({ status }: Pick<CompanySettingsViewModel, 'status'>) {
  const { t } = useTranslation('companySettings')
  return (
    <>
      {status === 'error' && <p role="alert">{t('error')}</p>}
      {status === 'empty' && <p role="status">{t('empty')}</p>}
    </>
  )
}

function CertificateMetadata({ certificate }: Readonly<{ certificate: SafeCertificate }>) {
  const { i18n, t } = useTranslation('companySettings')
  const formatter = new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'pt-BR', {
    dateStyle: 'short',
    timeZone: 'UTC',
  })
  return (
    <p className={styles.certificateMetadata}>
      {t('certificateStatus', {
        expiresAt: formatter.format(new Date(certificate.expiresAt)),
        status: t(certificate.status),
        validFrom: formatter.format(new Date(certificate.validFrom)),
        version: certificate.version,
      })}
    </p>
  )
}

function CertificateSignals({
  certificates,
}: Readonly<{ certificates: ActiveCertificatesByPurpose }>) {
  const { t } = useTranslation('companySettings')
  return (
    <>
      {CERTIFICATE_PURPOSES.map((purpose) => {
        const certificate = certificates[purpose]
        return (
          <div key={`certificate-signal-${purpose}`}>
            <p className={styles.sectionKicker}>{t(CERTIFICATE_PURPOSE_LABEL_KEYS[purpose])}</p>
            {certificate === undefined ? (
              <p className={styles.certificateMetadata}>{t('certificateMissingForPurpose')}</p>
            ) : (
              <CertificateMetadata certificate={certificate} />
            )}
          </div>
        )
      })}
    </>
  )
}

const PROFILE_CERTIFICATE_CNPJ_MISMATCH = 'FISCAL_PROFILE_CERTIFICATE_CNPJ_MISMATCH'

function resolveSaveErrorKey(code: string | undefined): 'saveError' | 'saveErrorCnpjMismatch' {
  return code === PROFILE_CERTIFICATE_CNPJ_MISMATCH ? 'saveErrorCnpjMismatch' : 'saveError'
}

function SaveStatus({
  code,
  state,
}: Readonly<{ code: string | undefined; state: SettingsBodyProps['settingsState'] }>) {
  const { t } = useTranslation('companySettings')
  if (state === 'idle') return null
  return (
    <p role={state === 'error' ? 'alert' : 'status'}>
      {t(state === 'error' ? resolveSaveErrorKey(code) : 'saved')}
    </p>
  )
}

function CompanyTabPanel(props: SettingsBodyProps) {
  const { t } = useTranslation('companySettings')
  return (
    <>
      <section className={styles.settingsPanel} aria-labelledby="settings-title">
        <div className={styles.sectionHeading}>
          <p className={styles.sectionKicker}>{t('profileStep')}</p>
          <h2 id="settings-title">{t('settingsTitle')}</h2>
        </div>
        <CompanySettingsForm
          key={props.initialValue?.expectedVersion ?? 'new'}
          disabled={props.settingsPending}
          initialValue={props.initialValue}
          onLookupProfile={props.onLookupProfile}
          onSave={props.onSave}
        />
      </section>
      <CompanyLogoUpload
        disabled={props.logo.pending}
        logo={props.logo.image}
        onRemove={props.logo.onRemove}
        onSubmit={props.logo.onSubmit}
      />
    </>
  )
}

/**
 * Cada aba monta só os painéis dela: quem entra para trocar a série do CT-e não paga pelas consultas
 * de combustível e de NFS-e, que moram em outras telas. A consulta da aba aberta é ligada em `CompanySettingsPage`, e os
 * painéis que copiam o que está gravado para um rascunho remontam por `key` quando o dado chega —
 * é isso que faz o campo abrir preenchido em vez de vazio sobre um cadastro existente.
 */
function renderTabPanel(tab: CompanySettingsTabId, props: SettingsBodyProps) {
  if (tab === 'company') return <CompanyTabPanel {...props} />
  if (tab === 'taxes') return <FederalTaxPanel {...props.federalTaxes} />
  if (tab === 'driverAllowance') return <DriverAllowancePanel {...props.driverAllowance} />
  if (tab === 'driverReminders') return <DriverStopReminderPanel {...props.driverStopReminders} />
  if (tab === 'whatsapp') return <WhatsAppEvolutionPanel {...props.whatsappEvolution} />
  /** Spec 285: painel autocontido — busca a própria configuração, só com `settings.manage`. */
  if (tab === 'automations')
    return <ContractorAutomationsPanel canManage={props.canManageSettings} />
  /** Spec 316 T1.4: painel autocontido — busca os próprios dados, só com `settings.manage`. */
  if (tab === 'salespeople') return <SalespeoplePanel canManage={props.canManageSettings} />
  /** Spec 354 T1.7: painel autocontido — busca os próprios dados, só com `settings.manage`. */
  if (tab === 'proofExports') return <ProofExportsPanel canManage={props.canManageSettings} />
  /** Spec 355 T5.1: painel autocontido — busca os próprios dados, só com `settings.manage`. */
  if (tab === 'officeWhatsappGroup')
    return <OfficeWhatsappGroupPanel canManage={props.canManageSettings} />
  /** Spec 354 T3.1: painel autocontido — busca os próprios dados, só com `settings.manage`. */
  if (tab === 'contractorPortal')
    return <ContractorPortalSettingsPanel canManage={props.canManageSettings} />
  /** Spec 325 T2.3: painel autocontido — as permissões próprias são `expenses.read` e `expenses.manage`. */
  if (tab === 'expenseCategories')
    return (
      <ExpenseCategoriesPanel canManage={props.canManageExpenses} canRead={props.canReadExpenses} />
    )
  /** Spec 325 T5.3: painel autocontido — mesmas permissões das categorias. */
  if (tab === 'expenseAllocation')
    return (
      <ExpenseAllocationPanel canManage={props.canManageExpenses} canRead={props.canReadExpenses} />
    )
  if (tab === 'entryKinds') return <CompanyEntryKindCatalogPanel {...props.entryKindCatalog} />
  /** Spec 218 RF-E1/RF-E2: painel autocontido — busca os próprios dados, como o de ocorrência acima. */
  if (tab === 'settingsResolution')
    return <SettingsResolutionPanel canManage={props.canManageSettings} />
  /** Spec 183 T701 (RF12): o painel é do módulo da conversa, autocontido — aqui só se decide onde. */
  if (tab === 'quickReplies') return <QuickRepliesSettingsPanel enabled={props.canManageSettings} />
  /** Spec 267 RF1: os responsáveis que vão em cópia — painel autocontido do módulo da conversa, só com `settings.manage`. */
  if (tab === 'occurrenceWatchers') {
    return (
      <>
        <OccurrenceWatchersPanel canManage={props.canManageSettings} scope={{ kind: 'company' }} />
        {/* Spec 322: o e-mail do aviso da ocorrência do motorista vai a esses mesmos responsáveis — vive ao lado. */}
        <DriverOccurrenceEmailSettings canManage={props.canManageSettings} />
      </>
    )
  }
  /** Spec 264 RF17: painel autocontido — busca a própria configuração, só com `settings.manage`. */
  if (tab === 'audioTranscription') {
    return <AudioTranscriptionSettingsPanel canManage={props.canManageSettings} />
  }
  /** Spec 238 Fase 2: o calendário de dias úteis é autocontido — busca os próprios dados, só com `settings.manage`. */
  if (tab === 'businessCalendar') {
    return (
      <BusinessCalendarPanel
        canConfigureHolidayImport={props.canConfigureHolidayImport}
        canManage={props.canManageSettings}
        companyId={props.companyId}
      />
    )
  }
  if (tab === 'site') {
    return (
      <>
        <LandingSettingsPanel
          data={props.landing.data}
          disabled={props.landing.disabled}
          onSave={props.landing.onSave}
          saveState={props.landing.saveState}
        />
        {/*
         * `key` no dado carregado: o painel copia a lista para um rascunho local, e sem a remontagem
         * ele abriria vazio sobre um cadastro existente — a mesma razão dos outros painéis desta aba.
         */}
        <CompanyContactsPanel
          key={props.contacts.data === undefined ? 'contacts-loading' : 'contacts-loaded'}
          data={props.contacts.data ?? { contacts: [], socialLinks: [] }}
          disabled={props.contacts.disabled}
          onSave={props.contacts.onSave}
          saveState={props.contacts.saveState}
        />
      </>
    )
  }
  return (
    <CertificateUploadForm
      certificates={props.certificates}
      disabled={props.certificatePending}
      hasFiscalProfileSaved={props.viewModel.hasFiscalProfileSaved}
      onDelete={props.onCertificateDelete}
      onSubmit={props.onCertificateSubmit}
    />
  )
}

function SettingsBody(props: SettingsBodyProps) {
  const { t } = useTranslation('companySettings')
  const isForbidden = props.isForbidden
  if (props.viewModel.status === 'loading') return <CompanySettingsSkeleton />
  const editable = ['empty', 'success'].includes(props.viewModel.status)
  const visibleTabIds = resolveVisibleCompanySettingsTabs({ canManage: props.canManageSettings })
  const tabs: readonly TabsItem[] = visibleTabIds.map((id) => ({
    id,
    label: t(`tabs.${id}`),
    panel: <div className={styles.primaryColumn}>{renderTabPanel(id, props)}</div>,
  }))
  return (
    <section className={styles.workspaceDeck}>
      <div className={styles.primaryColumn}>
        <SettingsStatus status={props.viewModel.status} />
        {isForbidden && (
          <p className={styles.permissionBoundary} role="alert">
            {t('forbidden')}
          </p>
        )}
        {editable && tabs.length > 0 && (
          <Tabs
            ariaLabel={t('title')}
            items={tabs}
            onChange={(id) => props.onTabChange(resolveCompanySettingsTab(id))}
            value={props.activeTab}
          />
        )}
      </div>
      {!isForbidden && (
        <aside className={styles.secondaryColumn}>
          <section className={styles.signalPanel}>
            <p className={styles.sectionKicker}>{t('environmentStep')}</p>
            <h2>{t('title')}</h2>
            <p className={styles.productionBoundary}>{t('productionBoundary')}</p>
            <CertificateSignals certificates={props.viewModel.activeCertificates} />
            <SaveStatus code={props.settingsErrorCode} state={props.settingsState} />
          </section>
        </aside>
      )}
    </section>
  )
}

export function CompanySettingsPage() {
  useTranslation('companySettings')
  const authQuery = useAuthMeQuery()
  const [activeTab, setActiveTab] = useState<CompanySettingsTabId>(() =>
    parseCompanySettingsTabParameter(window.location.search),
  )
  const permissions = authQuery.data?.data.permissions ?? []
  const companyId = authQuery.data?.data.company.id
  const {
    canManageSettings,
    certificateRetireMutation,
    certificateMutation,
    certificatesQuery,
    logoMutation,
    logoQuery,
    logoRemoveMutation,
    lookupMutation,
    query,
    settingsMutation,
  } = useCompanySettings({ ...(companyId === undefined ? {} : { companyId }), permissions })
  const landingPanel = useLandingSettingsPanel({
    ...(companyId === undefined ? {} : { companyId }),
    enabled: canManageSettings && activeTab === 'site',
  })
  const contactsPanel = useCompanyContactsPanel({
    ...(companyId === undefined ? {} : { companyId }),
    /* Mesma porta do painel vizinho: a aba Site é o endereço declarado dos dois no registro. */
    enabled: canManageSettings && activeTab === 'site',
  })
  const federalTaxPanel = useFederalTaxPanel({
    ...(companyId === undefined ? {} : { companyId }),
    /* Spec 126: o endereço declarado do painel é a aba Tributos. */
    enabled: canManageSettings && activeTab === 'taxes',
  })
  const federalTaxError = federalTaxPanel.saveMutation.error ?? federalTaxPanel.clearMutation.error
  const driverAllowancePanel = useDriverAllowancePanel({
    ...(companyId === undefined ? {} : { companyId }),
    /* Spec 143 D7: mesmo endereço do painel de tributos, aba própria. */
    enabled: canManageSettings && activeTab === 'driverAllowance',
  })
  const driverAllowanceError =
    driverAllowancePanel.saveMutation.error ?? driverAllowancePanel.clearMutation.error
  const driverStopReminderPanel = useDriverStopReminderPanel({
    ...(companyId === undefined ? {} : { companyId }),
    /* Spec 299 RF19: o endereço declarado do painel é a aba Cobrança do motorista. */
    enabled: canManageSettings && activeTab === 'driverReminders',
  })
  const driverStopReminderError =
    driverStopReminderPanel.query.error ?? driverStopReminderPanel.saveMutation.error
  const [whatsappQrOpen, setWhatsappQrOpen] = useState(false)
  const whatsappActive = canManageSettings && activeTab === 'whatsapp'
  const whatsappPanel = useWhatsAppEvolutionPanel({
    ...(companyId === undefined ? {} : { companyId }),
    /* Spec 281 T4: o endereço declarado do painel é a aba WhatsApp; o QR só é pedido com ela aberta e o botão apertado. */
    enabled: whatsappActive,
    qrEnabled: whatsappQrOpen,
  })
  const whatsappError =
    whatsappPanel.query.error ??
    whatsappPanel.saveMutation.error ??
    whatsappPanel.disconnectMutation.error ??
    whatsappPanel.provisionMutation.error
  const entryKindCatalogPanel = useCompanyEntryKindCatalogPanel({
    enabled: canManageSettings && activeTab === 'entryKinds',
  })
  const status =
    authQuery.isError || query.isError || certificatesQuery.isError
      ? 'error'
      : authQuery.isLoading ||
          (canManageSettings && (query.isLoading || certificatesQuery.isLoading))
        ? 'loading'
        : 'success'
  const viewModel = createCompanySettingsViewModel({
    ...(canManageSettings && certificatesQuery.data !== undefined
      ? { certificates: certificatesQuery.data }
      : {}),
    ...(canManageSettings && query.data !== undefined ? { data: query.data } : {}),
    status,
  })
  return (
    <main className={styles.companySettingsShell}>
      <CompanySettingsHeader environment={viewModel.environment ?? 'homologation'} />
      <SettingsBody
        activeTab={activeTab}
        onTabChange={setActiveTab}
        canConfigureHolidayImport={permissions.includes(HOLIDAY_IMPORT_CONFIGURE_PERMISSION)}
        canManageExpenses={permissions.includes(EXPENSES_MANAGE_PERMISSION)}
        canReadExpenses={permissions.includes(EXPENSES_READ_PERMISSION)}
        canManageSettings={canManageSettings}
        companyId={companyId}
        isForbidden={isWorkspaceForbidden({
          companyId,
          permissions,
          workspace: 'company-settings',
        })}
        certificates={viewModel.activeCertificates}
        certificatePending={certificateMutation.isPending}
        initialValue={toUpdate(canManageSettings ? query.data : undefined)}
        contacts={{
          data: contactsPanel.query.data,
          disabled: !canManageSettings || contactsPanel.mutation.isPending,
          onSave: (settings) => contactsPanel.mutation.mutate(settings),
          saveState: contactsPanel.mutation.isError
            ? 'error'
            : contactsPanel.mutation.isPending
              ? 'saving'
              : contactsPanel.mutation.isSuccess
                ? 'saved'
                : 'idle',
        }}
        federalTaxes={{
          disabled:
            !canManageSettings ||
            federalTaxPanel.saveMutation.isPending ||
            federalTaxPanel.clearMutation.isPending,
          errorCode:
            federalTaxPanel.query.isError && federalTaxPanel.query.error instanceof Error
              ? federalTaxPanel.query.error.message
              : federalTaxError instanceof Error
                ? federalTaxError.message
                : undefined,
          loading: federalTaxPanel.query.isLoading,
          onClear: () => federalTaxPanel.clearMutation.mutate(),
          onSave: (submission) => federalTaxPanel.saveMutation.mutate(submission),
          saved: federalTaxPanel.saveMutation.isSuccess,
          stored: federalTaxPanel.query.data ?? null,
          taxRegime: query.data?.data.profile?.taxRegime ?? null,
        }}
        driverAllowance={{
          disabled:
            !canManageSettings ||
            driverAllowancePanel.saveMutation.isPending ||
            driverAllowancePanel.clearMutation.isPending,
          errorCode:
            driverAllowancePanel.query.isError && driverAllowancePanel.query.error instanceof Error
              ? driverAllowancePanel.query.error.message
              : driverAllowanceError instanceof Error
                ? driverAllowanceError.message
                : undefined,
          loading: driverAllowancePanel.query.isLoading,
          onClear: () => driverAllowancePanel.clearMutation.mutate(),
          onEdit: () => {
            if (driverAllowancePanel.saveMutation.isIdle) return
            driverAllowancePanel.saveMutation.reset()
          },
          onSave: (amount) => driverAllowancePanel.saveMutation.mutate(amount),
          saved: driverAllowancePanel.saveMutation.isSuccess,
          stored: driverAllowancePanel.query.data,
        }}
        driverStopReminders={{
          disabled: !canManageSettings || driverStopReminderPanel.saveMutation.isPending,
          errorCode:
            driverStopReminderError instanceof Error ? driverStopReminderError.message : undefined,
          loading: driverStopReminderPanel.query.isLoading,
          onEdit: () => {
            if (!driverStopReminderPanel.saveMutation.isIdle) {
              driverStopReminderPanel.saveMutation.reset()
            }
          },
          onSave: (body) => driverStopReminderPanel.saveMutation.mutate(body),
          saved: driverStopReminderPanel.saveMutation.isSuccess,
          stored: driverStopReminderPanel.query.data,
        }}
        whatsappEvolution={{
          disabled:
            !canManageSettings ||
            whatsappPanel.saveMutation.isPending ||
            whatsappPanel.provisionMutation.isPending ||
            whatsappPanel.disconnectMutation.isPending,
          errorCode: whatsappError instanceof Error ? whatsappError.message : undefined,
          loading: whatsappPanel.query.isLoading,
          onEdit: () => {
            if (!whatsappPanel.saveMutation.isIdle) whatsappPanel.saveMutation.reset()
            if (!whatsappPanel.provisionMutation.isIdle) whatsappPanel.provisionMutation.reset()
          },
          onProvision: (acknowledgeRisk) => {
            /* O QR só é pedido depois que a instância existe: pedir junto dava 404 (não configurado) no primeiro toque. */
            whatsappPanel.provisionMutation.mutate(acknowledgeRisk, {
              onSuccess: () => setWhatsappQrOpen(true),
            })
          },
          provisioningAvailable: whatsappPanel.provisioningAvailable,
          connection: whatsappPanel.connectionQuery.data,
          connectionErrorCode:
            whatsappPanel.connectionQuery.error instanceof Error
              ? whatsappPanel.connectionQuery.error.message
              : undefined,
          disconnecting: whatsappPanel.disconnectMutation.isPending,
          onDisconnect: () => {
            setWhatsappQrOpen(false)
            whatsappPanel.revealMutation.reset()
            whatsappPanel.disconnectMutation.mutate()
          },
          onReveal: () => whatsappPanel.revealMutation.mutate(),
          revealedNumber: whatsappPanel.revealMutation.data?.ownerNumber ?? undefined,
          revealing: whatsappPanel.revealMutation.isPending,
          onQrOpenChange: setWhatsappQrOpen,
          onSave: (input) => whatsappPanel.saveMutation.mutate(input),
          qr: whatsappPanel.qrQuery.data,
          qrErrorCode:
            whatsappPanel.qrQuery.error instanceof Error
              ? whatsappPanel.qrQuery.error.message
              : undefined,
          onQrRefresh: () => void whatsappPanel.qrQuery.refetch(),
          qrLoading: whatsappPanel.qrQuery.isLoading,
          qrReceivedAt: whatsappPanel.qrQuery.dataUpdatedAt,
          qrOpen: whatsappQrOpen,
          saved: whatsappPanel.saveMutation.isSuccess,
          stored: whatsappPanel.stored,
        }}
        entryKindCatalog={{
          canManage: canManageSettings,
          isDeactivating: entryKindCatalogPanel.deactivateMutation.isPending,
          isSaving: entryKindCatalogPanel.createMutation.isPending,
          kinds: entryKindCatalogPanel.query.data ?? [],
          onCreate: (input) => entryKindCatalogPanel.createMutation.mutate(input),
          onDeactivate: (entryKindId) =>
            entryKindCatalogPanel.deactivateMutation.mutate(entryKindId),
        }}
        landing={{
          data: landingPanel.query.data,
          disabled: landingPanel.mutation.isPending,
          onSave: (input) => landingPanel.mutation.mutate(input),
          saveState: landingPanel.mutation.isError
            ? 'error'
            : landingPanel.mutation.isSuccess
              ? 'success'
              : 'idle',
        }}
        logo={{
          image: logoQuery.data ?? null,
          onRemove: () => logoRemoveMutation.mutateAsync(),
          onSubmit: (file) => logoMutation.mutateAsync(file),
          pending: logoMutation.isPending || logoRemoveMutation.isPending,
        }}
        onCertificateSubmit={(body) => certificateMutation.mutateAsync(body)}
        onCertificateDelete={(purpose) => certificateRetireMutation.mutateAsync(purpose)}
        onLookupProfile={(cnpj) => lookupMutation.mutateAsync(cnpj)}
        onSave={(input) => settingsMutation.mutate(input)}
        settingsErrorCode={
          settingsMutation.error instanceof Error ? settingsMutation.error.message : undefined
        }
        settingsPending={settingsMutation.isPending}
        settingsState={
          settingsMutation.isError ? 'error' : settingsMutation.isSuccess ? 'success' : 'idle'
        }
        viewModel={viewModel}
      />
    </main>
  )
}
