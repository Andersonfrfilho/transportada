/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Tabs } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { AMOUNT_DISPLAY_SCALE } from '@/modules/shared/decimalAmount.service'
import { PHONE_MASK_LENGTH, formatPhone, stripPhone } from '@/modules/shared/phone.service'
import { toDisplayPersonName } from '@/modules/shared/personName.service'
import { formatPixKey, pixKeyMaskLength } from '@/modules/shared/pixKey.service'
import { formatCnpj, formatCpf, normalizeTaxId } from '@/modules/shared/taxId.service'
import { useRevealedPanel } from '@/modules/shared/useRevealedPanel.hook'

import { useCompanyLookup } from '../hooks/useCompanyLookup.hook'
import { useDriverAddressLookup } from '../hooks/useDriverAddressLookup.hook'
import { useDriverForm } from '../hooks/useDriverForm.hook'
import { useDriverLinkedAddress } from '../hooks/useDriverLinkedAddress.hook'
import { useDriverUniqueness } from '../hooks/useDriverUniqueness.hook'
import type { FleetDriverCoverage } from '../shared/driverCoverage.service'
import type {
  FleetDriverBody,
  FleetDriverCreateBody,
  FleetDriverDetail,
  FleetDriverVehicleLink,
  FleetDriverVersionInput,
  FleetReplaceDriverRegionsInput,
  FleetReplaceDriverVehiclesInput,
  FleetVehicleDetail,
} from '../shared/fleet.types'
import {
  FLEET_DRIVER_PROFILES,
  LICENSE_CATEGORIES,
  MDFE_OWNER_TAX_REGIME,
  PIX_KEY_TYPES,
} from '../shared/fleet.types'
import type { FreightRegion } from '../shared/freightRegion.types'
import { isFleetFeedbackError } from '../shared/fleetFeedback.service'
import { isHelperOnlyDriver } from '../shared/fleetForm.service'
import { toOwnedVehicleIds } from '../shared/driverVehicles.service'
import styles from '../styles/fleet.module.css'
import { DriverAddressFields } from './DriverAddressFields.component'
import { DriverCoverageFields } from './DriverCoverageFields.component'
import { DriverHelperFields } from './DriverHelperFields.component'
import { DriverLinkedAddressFields } from './DriverLinkedAddressFields.component'
import { DriverPersonalFields } from './DriverPersonalFields.component'
import { DriverScoreSection } from './DriverScoreSection.component'
import { DriverAttachmentsSection } from './DriverAttachmentsSection.component'
import { DriverWhatsappGroupSection } from './DriverWhatsappGroupSection.component'
import { DriverVehicleLinkField } from './DriverVehicleLinkField.component'
import { FleetFeedback } from './FleetFeedback.component'
import { InvalidFieldsHint } from './InvalidFieldsHint.component'
import {
  FleetDateField,
  FleetField,
  FleetMoneyField,
  FleetSelectField,
} from './FleetField.component'

type DriverVehiclesInput = Readonly<{
  isReady: boolean
  links: readonly FleetDriverVehicleLink[]
  options: readonly FleetVehicleDetail[]
  replace: (input: FleetReplaceDriverVehiclesInput) => Promise<unknown>
}>

type DriverRegionsInput = Readonly<{
  coverage: readonly FleetDriverCoverage[]
  regions: readonly FreightRegion[]
  replace: (input: FleetReplaceDriverRegionsInput) => Promise<unknown>
}>

type DriverFormProps = Readonly<{
  driver?: FleetDriverDetail
  onCancel: () => void
  onCreate: (body: FleetDriverCreateBody) => Promise<FleetDriverDetail>
  onUpdate: (input: FleetDriverBody & FleetDriverVersionInput) => Promise<FleetDriverDetail>
  regions: DriverRegionsInput
  vehicles: DriverVehiclesInput
}>

export function DriverForm({
  driver,
  onCancel,
  onCreate,
  onUpdate,
  regions,
  vehicles,
}: DriverFormProps) {
  const { t } = useTranslation('fleet')
  const { panelRef, reveal } = useRevealedPanel<HTMLFormElement>()
  const uniqueness = useDriverUniqueness(driver === undefined ? {} : { driverId: driver.id })
  const form = useDriverForm({
    onCreate,
    onSaveError: uniqueness.showSaveError,
    onReset: reveal,
    onUpdate,
    regions: { coverage: regions.coverage, replace: regions.replace },
    vehicles: { isReady: vehicles.isReady, links: vehicles.links, replace: vehicles.replace },
    ...(driver === undefined ? {} : { driver }),
  })
  const addressLookup = useDriverAddressLookup({ patch: form.patch, state: form.state })
  const companyLookup = useCompanyLookup({ patch: form.patch })
  const linkedAddress = useDriverLinkedAddress({ patch: form.patch, state: form.state })
  const ownedVehicleIds = toOwnedVehicleIds(vehicles.links)
  const hasLicense = !isHelperOnlyDriver(form.state)
  const [activeTab, setActiveTab] = useState<'data' | 'score'>('data')
  const showScoreTab = driver !== undefined && hasLicense
  const pixKeyMaxLength = pixKeyMaskLength(form.state.pixKeyType)

  /** O controlador guarda a chave; quem a traduz é a tela, que é onde o idioma está. */
  function fieldErrorText(feedback: string | undefined): string | undefined {
    return feedback === undefined ? undefined : t(feedback)
  }

  function handleClear(): void {
    uniqueness.reset()
    form.clear()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void form.submit()
  }

  return (
    <form className={styles.panel} onSubmit={handleSubmit} ref={panelRef}>
      <h2>{driver === undefined ? t('newDriver') : t('editDriver')}</h2>

      {showScoreTab ? (
        <Tabs
          ariaLabel={t('driverTabsLabel')}
          items={[
            { id: 'data', label: t('driverTabData'), panel: null },
            { id: 'score', label: t('driverTabScore'), panel: null },
          ]}
          onChange={(id) => setActiveTab(id === 'score' ? 'score' : 'data')}
          value={activeTab}
        />
      ) : null}
      {driver !== undefined && showScoreTab && activeTab === 'score' ? (
        <DriverScoreSection driverId={driver.id} />
      ) : (
        <>
          {driver === undefined ? null : <DriverWhatsappGroupSection driverId={driver.id} />}
          {driver === undefined ? null : (
            <DriverAttachmentsSection
              driverId={driver.id}
              licenseFields={{
                licenseCategory: form.state.licenseCategory,
                licenseNumber: form.state.licenseNumber,
              }}
              onFillLicenseField={(field, value) => form.patch({ [field]: value })}
            />
          )}

          <fieldset className={styles.fieldGroup}>
            <legend>{t(hasLicense ? 'driverIdentityLegend' : 'driverIdentityLegendHelper')}</legend>
            <div className={styles.fieldGrid}>
              <FleetField
                label={t('driverName')}
                value={form.state.name}
                onChange={(name) => form.patch({ name: toDisplayPersonName(name) })}
              />
              <FleetField
                label={t('driverSurname')}
                value={form.state.surname}
                onChange={(surname) => form.patch({ surname: toDisplayPersonName(surname) })}
              />
              <FleetField
                error={fieldErrorText(uniqueness.errorOf('taxId'))}
                inputMode="numeric"
                inputRef={uniqueness.bindField('taxId')}
                label={t('driverTaxId')}
                maxLength={14}
                value={formatCpf(form.state.taxId)}
                onBlur={() => uniqueness.confirm('taxId', form.state.taxId)}
                onChange={(taxId) => {
                  uniqueness.clear('taxId')
                  form.patch({ taxId: normalizeTaxId(taxId) })
                }}
              />
              <FleetField
                label={t('driverLinkedTaxId')}
                maxLength={18}
                value={formatCnpj(form.state.linkedTaxId)}
                onChange={companyLookup.changeTaxId}
              />
              <FleetField
                label={t('driverLinkedLegalName')}
                value={form.state.linkedLegalName}
                onChange={(linkedLegalName) => form.patch({ linkedLegalName })}
              />
              <FleetField
                error={fieldErrorText(uniqueness.errorOf('email'))}
                inputRef={uniqueness.bindField('email')}
                label={t('driverEmail')}
                optional
                value={form.state.email}
                onBlur={() => uniqueness.confirm('email', form.state.email)}
                onChange={(email) => {
                  uniqueness.clear('email')
                  form.patch({ email })
                }}
              />
              {hasLicense ? (
                <>
                  <FleetField
                    error={fieldErrorText(uniqueness.errorOf('licenseNumber'))}
                    inputMode="numeric"
                    inputRef={uniqueness.bindField('licenseNumber')}
                    label={t('driverLicense')}
                    maxLength={11}
                    value={form.state.licenseNumber}
                    onBlur={() => uniqueness.confirm('licenseNumber', form.state.licenseNumber)}
                    onChange={(licenseNumber) => {
                      uniqueness.clear('licenseNumber')
                      form.patch({ licenseNumber })
                    }}
                  />
                  <FleetSelectField<string>
                    clearable
                    label={t('driverLicenseCategory')}
                    optionLabelKey="licenseCategoryOption"
                    options={LICENSE_CATEGORIES}
                    placeholder={t('driverLicenseCategoryUnset')}
                    value={form.state.licenseCategory}
                    onChange={(licenseCategory) => form.patch({ licenseCategory })}
                  />
                </>
              ) : null}
              <FleetField
                inputMode="numeric"
                label={t('driverPhone')}
                maxLength={PHONE_MASK_LENGTH}
                value={formatPhone(form.state.phone)}
                onChange={(phone) => form.patch({ phone: stripPhone(phone) })}
              />
              <FleetField
                inputMode="numeric"
                label={t('driverRntrc')}
                maxLength={9}
                value={form.state.rntrc}
                onChange={(rntrc) => form.patch({ rntrc })}
              />
              <FleetSelectField<string>
                clearable
                label={t('driverAnttCategory')}
                optionLabelKey="ownerTaxRegimeOption"
                options={MDFE_OWNER_TAX_REGIME}
                placeholder={t('driverAnttCategoryUnset')}
                value={form.state.anttCategory}
                onChange={(anttCategory) => form.patch({ anttCategory })}
              />
              {/**
               * ⚠️ **Ele muda o desenho da carga, não só a ficha.** Sem cinta a planta para a pilha na
               * altura em que ela tombaria numa curva; com cinta ela sobe até o teto do baú. Por isso o
               * texto de ajuda diz o efeito — um check sem consequência visível não é preenchido.
               */}
              <div className={styles.driverSecuresCargo}>
                <Checkbox
                  checked={form.state.securesCargo}
                  label={t('driverSecuresCargo')}
                  onChange={(securesCargo) => form.patch({ securesCargo })}
                />
                <p className={styles.hint}>{t('driverSecuresCargoHelp')}</p>
              </div>
              <FleetSelectField<string>
                clearable
                label={t('driverPixKeyType')}
                optionLabelKey="pixKeyTypeOption"
                options={PIX_KEY_TYPES}
                placeholder={t('driverPixKeyTypeUnset')}
                value={form.state.pixKeyType}
                onChange={(pixKeyType) =>
                  form.patch({ pixKeyType, pixKey: formatPixKey(pixKeyType, form.state.pixKey) })
                }
              />
              <FleetField
                label={t('driverPixKey')}
                {...(pixKeyMaxLength === undefined ? {} : { maxLength: pixKeyMaxLength })}
                value={form.state.pixKey}
                onChange={(pixKey) =>
                  form.patch({ pixKey: formatPixKey(form.state.pixKeyType, pixKey) })
                }
              />
              {driver === undefined ? (
                <FleetSelectField
                  label={t('driverProfile')}
                  optionLabelKey="driverProfileOption"
                  options={FLEET_DRIVER_PROFILES}
                  value={form.state.profile}
                  onChange={(profile) => {
                    form.patch({ profile })
                    if (profile === 'helper') uniqueness.clear('licenseNumber')
                  }}
                />
              ) : null}
              <FleetDateField
                label={t('driverBirthDate')}
                optional
                value={form.state.birthDate}
                onChange={(birthDate) => form.patch({ birthDate })}
              />
              {hasLicense ? (
                <>
                  <FleetDateField
                    hint={t('driverFirstLicenseAtHint')}
                    label={t('driverFirstLicenseAt')}
                    optional
                    value={form.state.firstLicenseAt}
                    onChange={(firstLicenseAt) => form.patch({ firstLicenseAt })}
                  />
                  <FleetDateField
                    hint={t('driverLicenseExpiresAtHint')}
                    label={t('driverLicenseExpiresAt')}
                    optional
                    value={form.state.licenseExpiresAt}
                    onChange={(licenseExpiresAt) => form.patch({ licenseExpiresAt })}
                  />
                </>
              ) : null}
              {hasLicense ? (
                <FleetMoneyField
                  optional
                  keepsZero
                  label={t('driverDailyAllowanceAmount')}
                  scale={AMOUNT_DISPLAY_SCALE}
                  value={form.state.dailyAllowanceAmount}
                  onChange={(dailyAllowanceAmount) => form.patch({ dailyAllowanceAmount })}
                />
              ) : null}
              <DriverHelperFields state={form.state} onChange={form.patch} />
            </div>
            <p className={styles.hint}>{t('driverLinkedTaxIdHint')}</p>
            {companyLookup.statusKey === null ? null : (
              <p className={styles.hint}>{t(companyLookup.statusKey)}</p>
            )}
            <p className={styles.hint}>{t('driverEmailHint')}</p>
            <p className={styles.hint}>{t('driverAnttHint')}</p>
            {hasLicense ? (
              <p className={styles.hint}>{t('driverDailyAllowanceAmountHint')}</p>
            ) : null}
            {driver === undefined ? <p className={styles.hint}>{t('driverProfileHint')}</p> : null}
          </fieldset>
          {hasLicense ? (
            <DriverLinkedAddressFields
              lookup={linkedAddress}
              state={form.state}
              onChange={form.patch}
            />
          ) : null}
          <DriverPersonalFields state={form.state} onChange={form.patch} />
          <DriverAddressFields
            {...(driver === undefined
              ? {}
              : {
                  home: {
                    latitude: driver.homeLatitude,
                    longitude: driver.homeLongitude,
                    report: driver.home,
                  },
                })}
            lookup={addressLookup}
            state={form.state}
            onChange={form.patch}
          />
          <DriverVehicleLinkField
            onChange={form.setVehicles}
            options={vehicles.options}
            ownedVehicleIds={ownedVehicleIds}
            selectedVehicleIds={form.selectedVehicleIds}
          />
          {hasLicense ? (
            <DriverCoverageFields coverage={form.coverage} regions={regions.regions} />
          ) : null}
          {form.feedbackKey === null ? null : (
            <FleetFeedback
              isError={isFleetFeedbackError(form.feedbackKey)}
              reveal={!uniqueness.hasFieldError}
            >
              {t(form.feedbackKey)}
              <InvalidFieldsHint labels={form.invalidFieldLabels} panelRef={panelRef} />
            </FleetFeedback>
          )}
          <div className={styles.formActions}>
            <Button type="button" variant="ghost" onClick={handleClear}>
              <Icon name="trash" />
              {t('clearForm')}
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              <Icon name="close" />
              {t('cancel')}
            </Button>
            <Button disabled={form.isSaving} type="submit">
              <Icon name="save" />
              {t('save')}
            </Button>
          </div>
        </>
      )}
    </form>
  )
}
