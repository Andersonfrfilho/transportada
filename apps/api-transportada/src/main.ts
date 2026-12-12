/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { createHash } from 'node:crypto'

import { createDatabaseProvider } from './database/database-client.service.js'
import { createLogger } from '@adatechnology/logger'
import { createRabbitMqProvider } from '@adatechnology/rabbitmq-provider'
import { createSecretEnvelopeProvider } from '@adatechnology/secret-envelope'
import type { UserModule } from '@adatechnology/user-module'

import { parseEnvironment } from './config/environment.schema'
import { shouldPrettyPrintLogs } from './logging/log-format.policy'
import { createGetCompanySettingsUseCase } from './companies/application/get-company-settings.use-case'
import { createIdempotencyFingerprintService } from './companies/application/idempotency-fingerprint.service'
import { createUpdateCompanySettingsUseCase } from './companies/application/update-company-settings.use-case'
import { createListDigitalCertificatesUseCase } from './companies/application/list-digital-certificates.use-case'
import { createReplaceDigitalCertificateUseCase } from './companies/application/replace-digital-certificate.use-case'
import { createDigitalCertificateSecretService } from './companies/application/digital-certificate-secret.service'
import { createCompanyLogoUseCase } from './companies/application/company-logo.use-case.js'
import { createLandingLogoUseCase } from './landing/application/landing-logo.use-case.js'
import { createLandingSettingsUseCase } from './landing/application/landing-settings.use-case.js'
import { resolveMobileAuthentication } from './landing/domain/mobile-authentication.policy.js'
import { createAggregateApplicationsUseCase } from './fleet/application/aggregate-applications.use-case.js'
import { createAggregateAccountUseCase } from './fleet/application/aggregate-account.use-case.js'
import { createDisableScheduledDistributionUseCase } from './companies/application/disable-scheduled-distribution.use-case.js'
import { createEnableScheduledDistributionUseCase } from './companies/application/enable-scheduled-distribution.use-case.js'
import { createGetScheduledDistributionStatusUseCase } from './companies/application/get-scheduled-distribution-status.use-case.js'
import {
  createClearDefaultVolumeWeightUseCase,
  createGetCargoSettingsUseCase,
  createSetCameraMeasurementEnabledUseCase,
  createSetDefaultVolumeWeightUseCase,
} from './companies/application/cargo-settings.use-case.js'
import { createCompanyContactsUseCase } from './companies/application/company-contacts.use-case.js'
import { DrizzleCompanyContactsRepository } from './companies/infrastructure/drizzle-company-contacts.repository.js'
import { createCompanyContactsRoutes } from './companies/presentation/company-contacts.routes.js'
import { DrizzleCargoSettingsRepository } from './companies/infrastructure/drizzle-cargo-settings.repository.js'
import { DrizzleCargoVolumeFactorRepository } from './companies/infrastructure/drizzle-cargo-volume-factor.repository.js'
import {
  createListCargoVolumeFactorsUseCase,
  createRemoveCargoVolumeFactorUseCase,
  createSaveCargoVolumeFactorUseCase,
} from './companies/application/cargo-volume-factor.use-case.js'
import { createCargoVolumeFactorRoutes } from './companies/presentation/cargo-volume-factor.routes.js'
import { createCargoSettingsRoutes } from './companies/presentation/cargo-settings.routes.js'
import { createAdjustFuelPriceUseCase } from './companies/application/adjust-fuel-price.use-case.js'
import { createClearFuelPriceUseCase } from './companies/application/clear-fuel-price.use-case.js'
import { createListFuelPricesUseCase } from './companies/application/list-fuel-prices.use-case.js'
import { createAdjustTollBoothChargeUseCase } from './companies/application/adjust-toll-booth-charge.use-case.js'
import { createClearTollBoothChargeUseCase } from './companies/application/clear-toll-booth-charge.use-case.js'
import { createListTollBoothChargesUseCase } from './companies/application/list-toll-booth-charges.use-case.js'
import { createListTollBoothCatalogUseCase } from './toll-booths/application/list-toll-booth-catalog.use-case.js'
import { createInMemoryTollBoothAxleChargeGapCache } from './toll-booths/infrastructure/in-memory-toll-booth-axle-charge-gap-cache.js'
import { createDrizzleTollBoothCatalogRepository } from './toll-booths/infrastructure/drizzle-toll-booth-catalog.repository.js'
import { createTollBoothRoutes } from './toll-booths/presentation/toll-booth.routes.js'
import { createCreateTollBoothExtractUseCase } from './toll-booths/application/create-toll-booth-extract.use-case.js'
import { createListTollBoothExtractsUseCase } from './toll-booths/application/list-toll-booth-extracts.use-case.js'
import { createDrizzleTollBoothExtractRepository } from './toll-booths/infrastructure/drizzle-toll-booth-extract.repository.js'
import { createTollBoothExtractStorageGateway } from './toll-booths/infrastructure/toll-booth-extract-storage.gateway.js'
import {
  createTollBoothCatalogReloadRoutes,
  createTollBoothExtractRoutes,
} from './toll-booths/presentation/toll-booth-extract.routes.js'
import { createReloadTollBoothCatalogUseCase } from './toll-booths/application/reload-toll-booth-catalog.use-case.js'
import { createDrizzleTollBoothCatalogReloadRepository } from './toll-booths/infrastructure/drizzle-toll-booth-catalog-reload.repository.js'
import { DrizzleFuelPriceRepository } from './companies/infrastructure/drizzle-fuel-price.repository.js'
import { DrizzleTollBoothChargeRepository } from './companies/infrastructure/drizzle-toll-booth-charge.repository.js'
import { DrizzleTollBoothSightingRepository } from './trips/infrastructure/drizzle-toll-booth-sighting.repository.js'
import { createFuelPriceRoutes } from './companies/presentation/fuel-price.routes.js'
import { createTollBoothChargeRoutes } from './companies/presentation/toll-booth-charge.routes.js'
import { createCompanyScopedTollBoothGateway } from './trips/infrastructure/company-scoped-toll-booth.gateway.js'
import { createChooseEnergyDistributorUseCase } from './companies/application/choose-energy-distributor.use-case.js'
import { createClearEnergyDistributorUseCase } from './companies/application/clear-energy-distributor.use-case.js'
import { createGetCompanyEnergyUseCase } from './companies/application/get-company-energy.use-case.js'
import { DrizzleCompanyEnergyRepository } from './companies/infrastructure/drizzle-company-energy.repository.js'
import { createCompanyEnergyRoutes } from './companies/presentation/company-energy.routes.js'
import { createAdjustDistributionCursorUseCase } from './companies/application/adjust-distribution-cursor.use-case.js'
import { createGetDistributionCursorUseCase } from './companies/application/get-distribution-cursor.use-case.js'
import { DrizzleDistributionCursorRepository } from './companies/infrastructure/drizzle-distribution-cursor.repository.js'
import { createDistributionCursorRoutes } from './companies/presentation/distribution-cursor.routes.js'
import {
  createClearFederalTaxSettingsUseCase,
  createGetFederalTaxSettingsUseCase,
  createSetFederalTaxSettingsUseCase,
} from './companies/application/federal-tax-settings.use-case.js'
import { DrizzleFederalTaxSettingsRepository } from './companies/infrastructure/drizzle-federal-tax-settings.repository.js'
import { createFederalTaxSettingsRoutes } from './companies/presentation/federal-tax-settings.routes.js'
import { DrizzleCompanyEntryKindRepository } from './companies/infrastructure/drizzle-company-entry-kind.repository.js'
import { createCompanyEntryKindRoutes } from './companies/presentation/company-entry-kind.routes.js'
import {
  createCancelExpenseOccurrenceUseCase,
  createListExpenseOccurrencesUseCase,
  createSettleExpenseOccurrenceUseCase,
} from './expenses/application/expense-occurrence.use-case.js'
import {
  createCreateExpenseCategoryUseCase,
  createCreateExpenseSubtypeUseCase,
  createListExpenseSubtypesUseCase,
  createCreateExpenseUseCase,
  createListExpenseCategoriesUseCase,
  createListExpenseAmountHistoryUseCase,
  createListExpensePeopleUseCase,
  createListExpensesUseCase,
  createSetExpenseCategoryActiveUseCase,
  createSetExpenseCategoryCostGroupUseCase,
  createUpdateExpenseUseCase,
} from './expenses/application/expense.use-case.js'
import { createDrizzleExpensesPorts } from './expenses/infrastructure/drizzle-expenses.repository.js'
import {
  createIncludeExpenseOccurrenceTripUseCase,
  createListAvailableExpenseTripsUseCase,
  createListExpenseOccurrenceTripsUseCase,
  createRemoveExpenseOccurrenceTripUseCase,
} from './expenses/application/expense-occurrence-trip.use-case.js'
import { createDrizzleExpenseOccurrenceTripPorts } from './expenses/infrastructure/drizzle-expense-occurrence-trips.repository.js'
import { createTripPersonParcelReader } from './expenses/infrastructure/trip-person-parcel.gateway.js'
import { createExpenseRoutes } from './expenses/presentation/expense.routes.js'
import { createExpenseResultRoutes } from './expenses/presentation/expense-result.routes.js'
import { createExpenseForecastRoutes } from './expenses/presentation/expense-forecast.routes.js'
import {
  createGetExpenseForecastUseCase,
  createGetOutOfPatternSettingsUseCase,
  createUpdateOutOfPatternSettingsUseCase,
} from './expenses/application/expense-forecast.use-case.js'
import { createDrizzleExpenseForecastPorts } from './expenses/infrastructure/drizzle-expense-forecast.repository.js'
import {
  createGetExpenseAllocationSettingsUseCase,
  createGetExpenseResultUseCase,
  createGetExpenseUnitCostsUseCase,
  createUpdateExpenseAllocationSettingsUseCase,
} from './expenses/application/expense-result.use-case.js'
import { createExportExpenseResultUseCase } from './expenses/application/expense-result-export.use-case.js'
import { renderExpenseResultPdf } from './expenses/infrastructure/expense-result-pdf.gateway.js'
import {
  createDrizzleExpenseExportPorts,
  createDrizzleExpenseResultPorts,
} from './expenses/infrastructure/drizzle-expense-result.repository.js'
import {
  createCreateCompanyEntryKindUseCase,
  createDeactivateCompanyEntryKindUseCase,
  createListActiveCompanyEntryKindsUseCase,
  createListCompanyEntryKindsUseCase,
} from './companies/application/company-entry-kind.use-case.js'
import {
  createClearDriverAllowanceSettingsUseCase,
  createGetDriverAllowanceSettingsUseCase,
  createSetDriverAllowanceSettingsUseCase,
} from './companies/application/driver-allowance-settings.use-case.js'
import {
  createClearLocationRetentionSettingsUseCase,
  createGetLocationRetentionSettingsUseCase,
  createReadLocationRetentionImpactUseCase,
  createSaveLocationRetentionSettingsUseCase,
} from './companies/application/location-retention-settings.use-case.js'
import { DrizzleDriverAllowanceSettingsRepository } from './companies/infrastructure/drizzle-driver-allowance-settings.repository.js'
import {
  createGetAudioTranscriptionSettingsUseCase,
  createSaveAudioTranscriptionSettingsUseCase,
} from './companies/application/audio-transcription-settings.use-case.js'
import {
  createGetDriverOccurrenceEmailSettingsUseCase,
  createSaveDriverOccurrenceEmailSettingsUseCase,
} from './companies/application/driver-occurrence-email-settings.use-case.js'
import { DrizzleDriverOccurrenceEmailSettingsRepository } from './companies/infrastructure/drizzle-driver-occurrence-email-settings.repository.js'
import { createDriverOccurrenceEmailSettingsRoutes } from './companies/presentation/driver-occurrence-email-settings.routes.js'
import { DrizzleAudioTranscriptionSettingsRepository } from './companies/infrastructure/drizzle-audio-transcription-settings.repository.js'
import { createAudioTranscriptionSettingsRoutes } from './companies/presentation/audio-transcription-settings.routes.js'
import {
  createGetNfseProviderSettingsUseCase,
  createSaveNfseProviderSettingsUseCase,
} from './companies/application/nfse-provider-settings.use-case.js'
import { DrizzleNfseProviderSettingsRepository } from './companies/infrastructure/drizzle-nfse-provider-settings.repository.js'
import { createNfseProviderSettingsRoutes } from './companies/presentation/nfse-provider-settings.routes.js'
import {
  createCreateContractorAutomationUseCase,
  createListContractorAutomationsUseCase,
  createUpdateContractorAutomationUseCase,
} from './contractor-automations/application/contractor-automation.use-case.js'
import { DrizzleContractorAutomationRepository } from './contractor-automations/infrastructure/drizzle-contractor-automation.repository.js'
import { createContractorAutomationRoutes } from './contractor-automations/presentation/contractor-automation.routes.js'
import {
  createCreateSalespersonUseCase,
  createLinkSalespersonContractorUseCase,
  createListSalespeopleUseCase,
  createReadSalespersonPortfolioUseCase,
  createReplaceSalespersonPortfolioUseCase,
  createUnlinkSalespersonContractorUseCase,
  createUpdateSalespersonUseCase,
} from './salespeople/application/salesperson.use-case.js'
import { DrizzleSalespersonRepository } from './salespeople/infrastructure/drizzle-salesperson.repository.js'
import { createSalespersonRoutes } from './salespeople/presentation/salesperson.routes.js'
import { DrizzleLocationRetentionSettingsRepository } from './companies/infrastructure/drizzle-location-retention-settings.repository.js'
import { createDriverAllowanceSettingsRoutes } from './companies/presentation/driver-allowance-settings.routes.js'
import { createFreightQuoteRoutes } from './freight-quote/presentation/freight-quote.routes.js'
import {
  createAcceptPickupRequestUseCase,
  createCancelPickupRequestUseCase,
  createCreatePickupRequestUseCase,
  createGetPickupRequestUseCase,
  createListContractorPickupRequestsUseCase,
  createListPickupRequestsUseCase,
  createRefusePickupRequestUseCase,
  createSchedulePickupRequestUseCase,
} from './pickup-requests/application/pickup-request.use-case.js'
import { DrizzlePickupRequestRepository } from './pickup-requests/infrastructure/drizzle-pickup-request.repository.js'
import {
  createCancelIntegrationPickupUseCase,
  createCreateIntegrationPickupUseCase,
  createGetIntegrationPickupUseCase,
} from './integration-api/application/integration-api.use-case.js'
import {
  createAuthenticateIntegrationKeyUseCase,
  createCreateIntegrationKeyUseCase,
  createListIntegrationKeysUseCase,
  createRevokeIntegrationKeyUseCase,
} from './integration-api/application/integration-key.use-case.js'
import { DrizzleIntegrationKeyRepository } from './integration-api/infrastructure/drizzle-integration-key.repository.js'
import {
  createIntegrationKeyAdminRoutes,
  createIntegrationRoutes,
} from './integration-api/presentation/integration-api.routes.js'
import { createPickupRequestRoutes } from './pickup-requests/presentation/pickup-request.routes.js'
import {
  createCalculateFreightQuoteUseCase,
  createClearFreightQuoteSettingsUseCase,
  createGetFreightQuoteSettingsUseCase,
  createSetFreightQuoteSettingsUseCase,
} from './freight-quote/application/freight-quote.use-case.js'
import { DrizzleFreightQuoteSettingsRepository } from './freight-quote/infrastructure/drizzle-freight-quote-settings.repository.js'
import { createLocationRetentionSettingsRoutes } from './companies/presentation/location-retention-settings.routes.js'
import { DrizzleCompanyFiscalEnvironmentRepository } from './companies/infrastructure/drizzle-company-fiscal-environment.repository.js'
import { DrizzleScheduledDistributionRepository } from './companies/infrastructure/drizzle-scheduled-distribution.repository.js'
import { DrizzleScheduledDistributionStatusRepository } from './companies/infrastructure/drizzle-scheduled-distribution-status.repository.js'
import { createScheduledDistributionRoutes } from './companies/presentation/scheduled-distribution.routes.js'
import { DrizzleCompanyLogoRepository } from './companies/infrastructure/drizzle-company-logo.repository.js'
import { createDrizzleCompanyGroupRepository } from './landing/infrastructure/drizzle-company-group.repository.js'
import { createDrizzleLandingSettingsRepository } from './landing/infrastructure/drizzle-landing-settings.repository.js'
import { createDrizzleAggregateApplicationRepository } from './fleet/infrastructure/drizzle-aggregate-application.repository.js'
import { createDrizzleAggregateAccountRepository } from './fleet/infrastructure/drizzle-aggregate-account.repository.js'
import { DrizzleCompanySettingsRepository } from './companies/infrastructure/drizzle-company-settings.repository'
import { DrizzleDigitalCertificateRepository } from './companies/infrastructure/drizzle-digital-certificate.repository'
import { createFiscalCertificateValidationGateway } from './companies/infrastructure/fiscal-certificate-validation.gateway'
import { createFiscalCompanyProfileLookupGateway } from './companies/infrastructure/fiscal-company-profile-lookup.gateway'
import { createPublicCnpjInfoRoutes } from './companies/presentation/public-cnpj-info.routes'
import type { CompanySettingsDatabase } from './companies/infrastructure/drizzle-company-settings.types'
import { createCompanyLogoRoutes } from './companies/presentation/company-logo.routes.js'
import {
  createLandingPublicRoutes,
  createLandingSettingsRoutes,
} from './landing/presentation/landing.routes.js'
import {
  createAggregateApplicationPublicRoutes,
  createAggregateApplicationRoutes,
} from './fleet/presentation/aggregate-application.routes.js'
import { createAggregateAccountPublicRoutes } from './fleet/presentation/aggregate-account.routes.js'
import { createAggregateApplicationAttachmentPublicRoutes } from './fleet/presentation/aggregate-application-attachment.routes.js'
import { createAggregateApplicationAttachmentUseCase } from './fleet/application/aggregate-application-attachment.use-case.js'
import { createDrizzleAggregateApplicationAttachmentRepository } from './fleet/infrastructure/drizzle-aggregate-application-attachment.repository.js'
import { createCompanySettingsRoutes } from './companies/presentation/company-settings.routes'
import { createDigitalCertificateRoutes } from './companies/presentation/digital-certificates.routes'
import { createRetireDigitalCertificateUseCase } from './companies/application/retire-digital-certificate.use-case'
import { createCteBatchUseCase } from './cte-batches/application/cte-batch.use-case'
import { createListCompanyCteItemsUseCase } from './cte-batches/application/list-company-cte-items.use-case'
import { createListCteBatchItemsUseCase } from './cte-batches/application/list-cte-batch-items.use-case'
import { createPreviewCteBatchUseCase } from './cte-batches/application/preview-cte-batch.use-case'
import { createSummarizeCompanyCteItemsUseCase } from './cte-batches/application/summarize-company-cte-items.use-case'
import { DrizzleCteBatchItemRepository } from './cte-batches/infrastructure/drizzle-cte-batch-item.repository'
import { DrizzleCteBatchPreviewRepository } from './cte-batches/infrastructure/drizzle-cte-batch-preview.repository'
import { DrizzleCteBatchRepository } from './cte-batches/infrastructure/drizzle-cte-batch.repository'
import { DrizzleCteEmissionProfileCatalogRepository } from './cte-batches/infrastructure/drizzle-cte-emission-profile-catalog.repository'
import { createCteBatchRoutes } from './cte-batches/presentation/cte-batch.routes'
import { createCteEmissionProfilesUseCase } from './cte-profiles/application/cte-emission-profiles.use-case'
import { DrizzleCteEmissionProfileRepository } from './cte-profiles/infrastructure/drizzle-cte-emission-profile.repository'
import { createCteEmissionProfileRoutes } from './cte-profiles/presentation/cte-emission-profiles.routes'
import { createNfseCredentialSecretService } from './nfse-profiles/application/nfse-credential-secret.service.js'
import { createNfseEmissionProfilesUseCase } from './nfse-profiles/application/nfse-emission-profiles.use-case.js'
import { createNfseProviderCredentialsUseCase } from './nfse-profiles/application/nfse-provider-credentials.use-case.js'
import { DrizzleNfseProfileRepository } from './nfse-profiles/infrastructure/drizzle-nfse-profile.repository.js'
import { createNfseEmissionProfileRoutes } from './nfse-profiles/presentation/nfse-emission-profiles.routes.js'
import { createNfseProviderCredentialRoutes } from './nfse-profiles/presentation/nfse-provider-credentials.routes.js'
import { createWhatsAppChannelRoutes } from './whatsapp/presentation/whatsapp-channel.routes'
import { createMetaWhatsAppSendingChannel } from './whatsapp/infrastructure/meta-whatsapp-sending.gateway.js'
import { createWhatsAppNotificationDriver } from './whatsapp/application/whatsapp-notification-driver.service.js'
import { normalizeEvolutionBaseUrl } from './whatsapp/domain/evolution-base-url.policy'
import { createWhatsAppEvolutionRoutes } from './whatsapp/presentation/whatsapp-evolution.routes'
import { createWhatsAppChatTakeoverService } from './whatsapp-inbox/application/whatsapp-chat-takeover.service.js'
import { createWhatsAppInboxUseCase } from './whatsapp-inbox/application/whatsapp-inbox.use-case.js'
import { createDrizzleWhatsAppChatRepository } from './whatsapp-inbox/infrastructure/drizzle-whatsapp-chat.repository.js'
import { createWhatsAppInboxRoutes } from './whatsapp-inbox/presentation/whatsapp-inbox.routes.js'
import { createWhatsAppEvolutionUseCase } from './whatsapp/application/whatsapp-evolution.use-case'
import { createWhatsAppEvolutionSecretService } from './whatsapp/application/whatsapp-evolution-secret.service'
import { createWhatsAppEvolutionWebhookSecretService } from './whatsapp/application/whatsapp-evolution-webhook-secret.service.js'
import { createListNfeXmlReceiptsUseCase } from './nfe-xml-receipts/application/list-nfe-xml-receipts.use-case.js'
import { createDrizzleNfeXmlReceiptReadRepository } from './nfe-xml-receipts/infrastructure/drizzle-nfe-xml-receipt-read.repository.js'
import { createNfeXmlReceiptRoutes } from './nfe-xml-receipts/presentation/nfe-xml-receipts.routes.js'
import { createDrizzleNfeXmlAllowedDomainRepository } from './nfe-xml-receipts/infrastructure/drizzle-nfe-xml-allowed-domain.repository.js'
import {
  buildNfeXmlAllowedDomainDependencies,
  createNfeXmlAllowedDomainRoutes,
} from './nfe-xml-receipts/presentation/nfe-xml-allowed-domains.routes.js'
import { createWhatsAppXmlInbound } from './nfe-xml-receipts/application/receive-whatsapp-xml-document.service.js'
import { createDrizzleWhatsAppXmlReceiptRepository } from './nfe-xml-receipts/infrastructure/drizzle-whatsapp-xml-receipt.repository.js'
import {
  createWhatsAppEvolutionWebhookUseCase,
  type WhatsAppDirectAssistantPort,
} from './whatsapp/application/whatsapp-evolution-webhook.use-case.js'
import {
  createEvolutionAssistantGraphProvider,
  createDirectAssistantPort,
  createEvolutionAssistantRegistry,
  type EvolutionAssistantFactory,
} from './whatsapp-commands/infrastructure/evolution-assistant.factory.js'
import { createWhatsAppChatTakeoverGuard } from './whatsapp-inbox/application/whatsapp-chat-takeover-guard.service.js'
import { createEvolutionGroupIdentity } from './whatsapp/application/evolution-group-identity.service.js'
import {
  createEvolutionGroupInbound,
  createGroupQuestionAskedHandler,
  type GroupAudioContext,
} from './whatsapp/application/evolution-group-inbound.service.js'
import {
  type BotAudioTranscriberPort,
  createWhatsAppBotAudio,
  type WhatsAppBotAudio,
} from './whatsapp/application/whatsapp-bot-audio.service.js'
import {
  describeSpokenNotes,
  isSpokenNote,
  toSpokenNoteSummary,
} from './whatsapp/domain/bot-spoken-note.policy.js'
import { parseWakePhrase } from './whatsapp/domain/bot-wake-phrase.policy.js'
import { downloadEvolutionMedia } from './whatsapp/infrastructure/evolution-media-download.gateway.js'
import {
  createWorkerBotAudioTranscriber,
  readWorkerBotAudioTranscriberConfig,
} from './whatsapp/infrastructure/worker-bot-audio-transcriber.gateway.js'
import {
  createGroupOccurrenceFlow,
  type GroupOccurrenceFlowPorts,
} from './whatsapp/application/whatsapp-group-occurrence-flow.service.js'
import type { GroupQuestionAsked } from './whatsapp/application/whatsapp-group-request.port.js'
import { createWhatsAppGroupRequestSessions } from './whatsapp/application/whatsapp-group-request.service.js'
import {
  createWhatsAppTurnReplies,
  type WhatsAppTurnReplies,
} from './whatsapp-commands/application/whatsapp-turn-replies.service.js'
import { createDeliverDriverStopReminderUseCase } from './driver-stop-reminders/application/deliver-driver-stop-reminder.use-case.js'
import { createPostponeDriverStopReminderUseCase } from './driver-stop-reminders/application/postpone-driver-stop-reminder.use-case.js'
import {
  createCurrentDriverNumberReader,
  createDriverNumberReader,
} from './driver-stop-reminders/infrastructure/current-trip-driver.query.js'
import { DrizzleDriverStopReminderPostponementRepository } from './driver-stop-reminders/infrastructure/drizzle-driver-stop-reminder-postponement.repository.js'
import { createStopNoteNumberReader } from './driver-stop-reminders/infrastructure/stop-note-number.query.js'
import { DrizzleDriverStopReminderDeliveryRepository } from './driver-stop-reminders/infrastructure/drizzle-driver-stop-reminder-delivery.repository.js'
import { createDrizzleDriverReminderChannelResolver } from './driver-stop-reminders/infrastructure/drizzle-driver-reminder-channel.resolver.js'
import { createGroupReminderPromptOpener } from './driver-stop-reminders/infrastructure/group-reminder-prompt-opener.js'
import { createGroupStopReminderSender } from './driver-stop-reminders/infrastructure/group-stop-reminder-sender.gateway.js'
import { createReconcileDriverStopRemindersUseCase } from './driver-stop-reminders/application/reconcile-driver-stop-reminders.use-case.js'
import {
  combineStopReminderReconciliations,
  createReconcileIdleDriverStopRemindersUseCase,
} from './driver-stop-reminders/application/reconcile-idle-driver-stop-reminders.use-case.js'
import { DrizzleDriverStopReminderIdleReconciliationRepository } from './driver-stop-reminders/infrastructure/drizzle-driver-stop-reminder-idle-reconciliation.repository.js'
import { DrizzleDriverStopReminderReconciliationRepository } from './driver-stop-reminders/infrastructure/drizzle-driver-stop-reminder-reconciliation.repository.js'
import { DrizzleDriverStopReminderRepository } from './driver-stop-reminders/infrastructure/drizzle-driver-stop-reminder.repository.js'
import { DrizzleDriverStopReminderSettingsRepository } from './driver-stop-reminders/infrastructure/drizzle-driver-stop-reminder-settings.repository.js'
import { createDriverStopReminderSettingsRoutes } from './driver-stop-reminders/presentation/driver-stop-reminder-settings.routes.js'
import { createDriverStopReminderRoutes } from './driver-stop-reminders/presentation/driver-stop-reminders.routes.js'
import { createDriverOpenQuestionPort } from './whatsapp-commands/infrastructure/driver-open-question.adapter.js'
import { createEvolutionGroupReplySender } from './whatsapp/infrastructure/evolution-group-reply.gateway.js'
import { startGroupRequestExpiryWatcher } from './whatsapp/infrastructure/whatsapp-group-request-expiry.watcher.js'
import {
  createGroupDriverFlow,
  GROUP_DRIVER_STEP,
} from './whatsapp/application/whatsapp-group-driver-flow.service.js'
import {
  createGroupDeliveryFlow,
  GROUP_DELIVERY_STEP,
} from './whatsapp/application/whatsapp-group-delivery-flow.service.js'
import { createGroupProofIntake } from './whatsapp/application/whatsapp-group-proof-intake.service.js'
import {
  createGroupDeliveryWiring,
  type GroupDeliveryWiring,
} from './whatsapp/infrastructure/whatsapp-group-delivery.adapter.js'
import {
  createGroupTripCloseFlow,
  type GroupTripCloseFlowPorts,
} from './whatsapp/application/whatsapp-group-trip-close-flow.service.js'
import {
  createWhatsAppGroupTripClosePorts,
  type WhatsAppTripCloseBridge,
  WHATSAPP_TRIP_CLOSE_AUDIT_ORIGIN,
  WHATSAPP_TRIP_CLOSE_REASON,
} from './whatsapp/infrastructure/whatsapp-group-trip-close.adapter.js'
import { createAttendantFieldFlowActions } from './whatsapp-commands/application/register-attendant-field-flow-actions.js'
import {
  listAttendantRoadTrips,
  listTripCloseDocuments,
} from './whatsapp-commands/infrastructure/whatsapp-attendant-field.adapter.js'
import { createWhatsAppOfficeDelivery } from './whatsapp-commands/infrastructure/whatsapp-office-delivery.adapter.js'
import {
  createAttendantFinder,
  findActiveDriverByPhone,
  findRegisteredPerson,
  isCrewPhone,
} from './whatsapp/infrastructure/whatsapp-group-sender.adapter.js'
import { createWhatsAppSenderRoleResolver } from './whatsapp/application/whatsapp-sender-role.service.js'
import { createWhatsAppCanhotoRecognition } from './whatsapp-commands/application/whatsapp-canhoto-recognition.service.js'
import { isCanhotoOcrEnabled } from './whatsapp-commands/domain/whatsapp-canhoto-ocr-enabled.policy.js'
import { createDrizzleWhatsAppCanhotoQuestionRepository } from './whatsapp-commands/infrastructure/drizzle-whatsapp-canhoto-question.repository.js'
import { startCanhotoQuestionExpiryWatcher } from './whatsapp-commands/infrastructure/whatsapp-canhoto-question-expiry.watcher.js'
import { createWorkerCanhotoReader } from './whatsapp/infrastructure/worker-canhoto-reader.gateway.js'
import { createWhatsAppDeliveryPreparations } from './whatsapp-commands/application/whatsapp-delivery-preparation.service.js'
import { createWhatsAppPreparationProofAttacher } from './whatsapp-commands/infrastructure/whatsapp-delivery-preparation-proof.adapter.js'
import { createWhatsAppCanhotoPickupPort } from './whatsapp-commands/infrastructure/whatsapp-canhoto-pickup.adapter.js'
import { collectCanhotoPickupPhoto } from './trips/application/collect-canhoto-pickup-photo.use-case.js'
import { createDrizzleCanhotoPickupCollection } from './trips/infrastructure/canhoto-pickup-collection.persistence.js'
import { createDeliveryConfirmNoteReader } from './whatsapp-commands/infrastructure/whatsapp-delivery-confirm-note.adapter.js'
import {
  createDrizzleWhatsAppDeliveryPreparationRepository,
  createWhatsAppDeliveryPreparationMedia,
} from './whatsapp-commands/infrastructure/drizzle-whatsapp-delivery-preparation.repository.js'
import {
  createGroupStopFlow,
  type GroupStopFlowPorts,
} from './whatsapp/application/whatsapp-group-stop-flow.service.js'
import { createWhatsAppOfficeStopEvents } from './whatsapp-commands/infrastructure/whatsapp-office-stop-events.adapter.js'
import { createGroupStopPorts } from './whatsapp/infrastructure/whatsapp-group-stop.adapter.js'
import {
  createTripDispatchApproval,
  type TripDispatchBridge,
} from './whatsapp/application/whatsapp-trip-dispatch-approval.service.js'
import {
  DrizzleTripDispatchRequestRepository,
  findDriverFirstName,
  findTripPlannerWithPhone,
} from './whatsapp/infrastructure/drizzle-trip-dispatch-request.repository.js'
import { createWhatsAppRouteClosingReader } from './whatsapp-commands/infrastructure/whatsapp-route-closing.reader.js'
import { createGroupReturnPorts } from './whatsapp/infrastructure/whatsapp-group-return.adapter.js'
import {
  createGroupReminderFlow,
  type GroupReminderFlow,
} from './whatsapp/application/whatsapp-group-reminder-flow.service.js'
import {
  createGroupReturnFlow,
  type GroupReturnFlowPorts,
} from './whatsapp/application/whatsapp-group-return-flow.service.js'
import {
  createWhatsAppStopCardReader,
  readLastSharedPoint,
} from './whatsapp-commands/infrastructure/whatsapp-stop-card.reader.js'
import {
  createDriverStopListTravel,
  createWhatsAppStopListTravelReader,
} from './whatsapp-commands/infrastructure/whatsapp-stop-list-travel.reader.js'
import { createOsrmRouteDistanceTableGateway } from './trips/infrastructure/osrm-route-distance-table.gateway.js'
import { placeStops } from './whatsapp-commands/infrastructure/whatsapp-stop-place.reader.js'
import { createDrizzleWhatsAppGroupRequestRepository } from './whatsapp/infrastructure/drizzle-whatsapp-group-request.repository.js'
import { createGroupOccurrencePorts } from './whatsapp/infrastructure/whatsapp-group-occurrence.adapter.js'
import { createDrizzleWhatsAppEvolutionWebhookRepository } from './whatsapp/infrastructure/drizzle-whatsapp-evolution-webhook.repository.js'
import {
  createWhatsAppEvolutionPublicWebhookRoutes,
  createWhatsAppEvolutionWebhookRoutes,
} from './whatsapp/presentation/whatsapp-evolution-webhook.routes.js'
import { createEvolutionConversationInbound } from './occurrence-conversation/application/evolution-conversation-inbound.service.js'
import { createDrizzleEvolutionConversationInboundRepository } from './occurrence-conversation/infrastructure/drizzle-evolution-conversation-inbound.repository.js'
import { DrizzleWhatsAppEvolutionRepository } from './whatsapp/infrastructure/drizzle-whatsapp-evolution.repository'
import {
  createEvolutionConnectionGateway,
  createEvolutionProvisioner,
} from './whatsapp/infrastructure/evolution-connection.gateway'
import { createEvolutionSendPacer } from './whatsapp/application/evolution-send-pacer.service.js'
import { createDrizzleEvolutionSendSlotClaimer } from './whatsapp/infrastructure/drizzle-evolution-send-slot.js'
import { createEvolutionDocumentSender } from './whatsapp/infrastructure/evolution-document-sender.gateway.js'
import { createGroupCorrectionLetterPorts } from './whatsapp/infrastructure/whatsapp-group-correction-letter.adapter.js'
import {
  createGroupCorrectionLetterFlow,
  type GroupCorrectionLetterPorts,
} from './whatsapp/application/whatsapp-group-correction-letter.service.js'
import { createSendClientReplyUseCase } from './occurrence-conversation/application/send-client-reply.use-case.js'
import { createDrizzleClientReplyRepository } from './occurrence-conversation/infrastructure/drizzle-client-reply.repository.js'
import { readAllBytes } from './occurrence-conversation/application/conversation-attachment.service.js'
import { createForwardContractorReplyByWhatsAppUseCase } from './occurrence-conversation/application/forward-contractor-reply-by-whatsapp.use-case.js'
import { createContractorReplyClientWhatsAppDispatcher } from './occurrence-conversation/infrastructure/contractor-reply-client-whatsapp-dispatcher.adapter.js'
import { syncWhatsAppGroupRequestTranscripts } from './occurrence-conversation/infrastructure/whatsapp-group-boleto-return.support.js'
import {
  createWhatsAppGroupBoletoReturnDispatcher,
  withGroupBoletoReturn,
} from './occurrence-conversation/infrastructure/whatsapp-group-boleto-return-dispatcher.adapter.js'
import {
  createDrizzleContractorReplyWhatsAppCompletion,
  createDrizzleContractorReplyWhatsAppReader,
  createDrizzleContractorReplyWhatsAppUnitOfWork,
} from './occurrence-conversation/infrastructure/drizzle-contractor-reply-whatsapp.repository.js'
import { createOccurrenceContractorReplyWhatsAppRoutes } from './occurrence-conversation/presentation/occurrence-contractor-reply-whatsapp.routes.js'
import { createMeClientBoletoWhatsAppRoutes } from './occurrence-conversation/presentation/me-client-boleto-whatsapp.routes.js'
import { createWhatsAppChannelUseCase } from './whatsapp/application/whatsapp-channel.use-case'
import { createWhatsAppChannelSecretService } from './whatsapp/application/whatsapp-channel-secret.service'
import { DrizzleWhatsAppChannelRepository } from './whatsapp/infrastructure/drizzle-whatsapp-channel.repository'
import { createExportNfseDocumentsUseCase } from './nfse-invoices/application/export-nfse-documents.use-case.js'
import { createNfseInvoiceCancellationUseCase } from './nfse-invoices/application/nfse-invoice-cancellation.use-case.js'
import { createNfseInvoiceDiscardUseCase } from './nfse-invoices/application/nfse-invoice-discard.use-case.js'
import { createNfseInvoiceExternalLinkUseCase } from './nfse-invoices/application/nfse-invoice-external-link.use-case.js'
import { createNfseInvoiceReissueUseCase } from './nfse-invoices/application/nfse-invoice-reissue.use-case.js'
import { createNfseInvoiceQueryUseCase } from './nfse-invoices/application/nfse-invoice-query.use-case.js'
import { createNfseInvoiceUseCase } from './nfse-invoices/application/nfse-invoice.use-case.js'
import { DrizzleNfseInvoiceRepository } from './nfse-invoices/infrastructure/drizzle-nfse-invoice.repository.js'
import { createNfseArchiveGateway } from './nfse-invoices/infrastructure/nfse-archive.gateway.js'
import { createNfseExportSelection } from './nfse-invoices/infrastructure/nfse-export-selection.query.js'
import { createNfseFiscalDocumentArchiveGateway } from './nfse-invoices/infrastructure/nfse-fiscal-document-archive.gateway.js'
import { renderNfseNacionalDanfse } from '@adatechnology/fiscal-provider'
import { createNfseGeneratedPdfGateway } from './nfse-invoices/infrastructure/nfse-generated-pdf.gateway.js'
import { createNfseInvoiceRoutes } from './nfse-invoices/presentation/nfse-invoices.routes.js'
import { createNotifyNfseCallbackUseCase } from './nfse-callbacks/application/notify-nfse-callback.use-case.js'
import { DrizzleNfseCallbackRepository } from './nfse-callbacks/infrastructure/drizzle-nfse-callback.repository.js'
import { createWhatsAppWebhookRoutes } from './whatsapp/presentation/whatsapp-webhook.routes.js'
import { createMetaWhatsAppModuleResolver } from './whatsapp/application/meta-whatsapp-module.resolver.js'
import { createDrizzleWebhookNonceStore } from './whatsapp/infrastructure/drizzle-webhook-nonce.store.js'
import { type ClientIpResolver, createClientIpResolver } from './http/client-ip.service.js'
import { createRateLimiter } from './http/rate-limiter.service.js'
import { directWhatsAppChatJid } from './whatsapp-inbox/domain/whatsapp-chat-jid.policy.js'
import { createRateLimitSubjectService } from './http/rate-limit-subject.service.js'
import { DrizzleRateLimiterRepository } from './http/drizzle-rate-limiter.repository.js'
import { FlowGraphRepository, SessionRepository } from '@adatechnology/meta-whatsapp-module'
import {
  createDriverWhatsAppFlowActions,
  type DriverFlowActionDependencies,
} from './whatsapp-commands/application/register-driver-flow-actions.js'
import { createWhatsAppDriverPrompts } from './whatsapp-commands/application/whatsapp-driver-prompts.service.js'
import {
  deliverWhatsAppDriverDocument,
  registerWhatsAppDriverOccurrence as registerWhatsAppDriverOccurrenceEvent,
  type WhatsAppDriverEventPorts,
} from './whatsapp-commands/application/whatsapp-driver-events.service.js'
import {
  combineWhatsAppDriverCollections,
  createWhatsAppOccurrenceDrafts,
} from './whatsapp-commands/application/whatsapp-occurrence-draft.service.js'
import { createDrizzleWhatsAppOccurrenceDraftRepository } from './whatsapp-commands/infrastructure/drizzle-whatsapp-occurrence-draft.repository.js'
import { createWhatsAppOccurrencePhotoStore } from './whatsapp-commands/infrastructure/whatsapp-occurrence-photo.adapter.js'
import { createWhatsAppOccurrenceRequirementsReader } from './whatsapp-commands/infrastructure/whatsapp-occurrence-requirements.query.js'
import { describeWhatsAppDriverEventResult } from './whatsapp-commands/application/whatsapp-driver-event-speech.service.js'
import { createExpenseFlowActions } from './whatsapp-commands/application/register-expense-flow-actions.js'
import { formatFiscalDay } from './shared/fiscal-day.service.js'
import { createOperatorWhatsAppFlowActions } from './whatsapp-commands/application/register-operator-trip-flow-actions.js'
import { createIssuanceWhatsAppFlowActions } from './whatsapp-commands/application/register-issuance-flow-actions.js'
import { createPreviewDocumentSelectionUseCase } from './whatsapp-commands/application/preview-document-selection.use-case.js'
import { createConfirmDocumentSelectionUseCase } from './whatsapp-commands/application/confirm-document-selection.use-case.js'
import { createNfseCredentialGapFinder } from './whatsapp-commands/application/preview-nfse-blocks.service.js'
import { DrizzleDocumentSelectionRepository } from './whatsapp-commands/infrastructure/drizzle-document-selection.repository.js'
import { DrizzleWhatsAppCommandRepository } from './whatsapp-commands/infrastructure/drizzle-whatsapp-command.repository.js'
import { createResolveWhatsAppActorUseCase } from './whatsapp-commands/application/resolve-whatsapp-actor.use-case.js'
import { createInMemoryWhatsAppSharedLocationStore } from './whatsapp-commands/application/whatsapp-shared-location.service.js'
import {
  createGraphBotSpeech,
  renderBotSpeechLine,
} from './whatsapp-commands/application/whatsapp-bot-speech.service.js'
import { createModuleWhatsAppFlowGraphProvider } from './whatsapp-commands/application/whatsapp-flow-graph.service.js'
import {
  WHATSAPP_ROOT_FLOW_GRAPH,
  WHATSAPP_ROOT_FLOW_GRAPH_KEY,
} from './whatsapp-commands/infrastructure/whatsapp-flow-graph.constant.js'
import { DrizzleWhatsAppPhoneRepository } from './whatsapp-commands/infrastructure/drizzle-whatsapp-phone.repository.js'
import {
  createWhatsAppCommandHookFactory,
  type WhatsAppCommandHookFactory,
} from './whatsapp-commands/infrastructure/whatsapp-command-hook.factory.js'
import { createReadWhatsAppPhoneStateUseCase } from './whatsapp-commands/application/read-whatsapp-phone-state.use-case.js'
import { createRequestWhatsAppPhoneVerificationUseCase } from './whatsapp-commands/application/request-whatsapp-phone-verification.use-case.js'
import { createBindWhatsAppPhoneByAdministratorUseCase } from './whatsapp-commands/application/bind-whatsapp-phone-by-administrator.use-case.js'
import { createReadCompanyUserWhatsAppPhoneStateUseCase } from './whatsapp-commands/application/read-company-user-whatsapp-phone-state.use-case.js'
import { createUnbindWhatsAppPhoneUseCase } from './whatsapp-commands/application/unbind-whatsapp-phone.use-case.js'
import { createVerifyWhatsAppPhoneUseCase } from './whatsapp-commands/application/verify-whatsapp-phone.use-case.js'
import { createWhatsAppPhoneRoutes } from './whatsapp-commands/presentation/whatsapp-phone.routes.js'
import { createNfseCallbackRoutes } from './nfse-callbacks/presentation/nfse-callbacks.routes.js'
import {
  composeOfficeGroup,
  createOfficeGroupInboundPorts,
  type OfficeGroupComposition,
} from './whatsapp-commands/application/office-group-composition.js'
import { DrizzleOfficeNumberResolutionRepository } from './whatsapp-commands/infrastructure/drizzle-office-number-resolution.repository.js'
import { createSettleWhatsAppCommandUseCase } from './whatsapp-commands/application/settle-whatsapp-command.use-case.js'
import { DrizzleWhatsAppCommandSettlementRepository } from './whatsapp-commands/infrastructure/drizzle-whatsapp-command-settlement.repository.js'
import { createWhatsAppCommandSettlementRoutes } from './whatsapp-commands/presentation/whatsapp-command-settlement.routes.js'
import { createBillingUseCase } from './billing/application/billing.use-case'
import { createInvoiceDocumentUseCase } from './billing/application/invoice-document.use-case'
import { DrizzleBillingRepository } from './billing/infrastructure/drizzle-billing.repository'
import { DrizzleInvoiceDocumentRepository } from './billing/infrastructure/drizzle-invoice-document.repository'
import { createInvoiceDocumentArchiveGateway } from './billing/infrastructure/invoice-document-archive.gateway'
import { createInvoicePdfGateway } from './billing/infrastructure/invoice-pdf.gateway'
import { createBillingRoutes } from './billing/presentation/billing.routes'
import { toBillingInvoiceListFilters } from './billing/presentation/billing.schema.js'
import { createCteIssuanceUseCase } from './cte-issuance/application/cte-issuance.use-case'
import { createExportCteDocumentsUseCase } from './cte-issuance/application/export-cte-documents.use-case.js'
import { createRenderDacteUseCase } from './cte-issuance/application/render-dacte.use-case.js'
import { createReadMdfeDocumentUseCase } from './mdfe-manifests/application/read-mdfe-document.use-case.js'
import { createDamdfePdfGateway } from './mdfe-manifests/infrastructure/damdfe-pdf.gateway.js'
import { createMdfeDocumentDownloadGateway } from './mdfe-manifests/infrastructure/mdfe-document-download.gateway.js'
import {
  readDeliveryProofs,
  readDeliveryProofsByTrip,
} from './trips/application/read-delivery-proof.use-case.js'
import { readDriverDeliveryProofs } from './trips/application/read-driver-delivery-proof.use-case.js'
import { readRouteGeometry } from './trips/application/read-route-geometry.use-case.js'
import { readTripRouteGeometry as readTripRouteGeometryUseCase } from './trips/application/read-trip-route-geometry.use-case.js'
import { freezeTripPlannedRoute } from './trips/application/freeze-trip-planned-route.use-case.js'
import {
  createDriverStopReminderRuntime,
  type DriverStopReminderRuntime,
} from './driver-stop-reminders/infrastructure/driver-stop-reminder.runtime.js'
import { createCalculateFreightQuoteByAddressUseCase } from './freight-quote/application/freight-quote-by-address.use-case.js'
import { createQuoteAddressLocator } from './freight-quote/infrastructure/quote-address-locator.gateway.js'
import { createQuoteRoadGateway } from './freight-quote/infrastructure/quote-road.gateway.js'
import { createOsrmRouteGeometryGateway } from './trips/infrastructure/osrm-route-geometry.gateway.js'
import { createRouteDepotQuery } from './trips/infrastructure/route-depot.query.js'
import { createRouteGeometryVehicleAxlesQuery } from './trips/infrastructure/route-geometry-vehicle-axles.query.js'
import { DrizzleTripPlannedRouteRepository } from './trips/infrastructure/drizzle-trip-planned-route.repository.js'
import { createDrizzleTollBoothRepository } from './toll-booths/infrastructure/drizzle-toll-booth.repository.js'
import { listTripStopCoordinates } from './trips/infrastructure/trip-stop-coordinates.support.js'
import type { RouteGeometryPoint } from './trips/domain/route-geometry.policy.js'
import { createDeliveryProofDownloadGateway } from './trips/infrastructure/delivery-proof-download.gateway.js'
import { readTripDocumentProducts } from './trips/application/read-trip-document-products.use-case.js'
import { createRequestCargoLayoutUseCase } from './trips/application/request-cargo-layout.use-case.js'
import { DrizzleCargoLayoutRequestRepository } from './trips/infrastructure/drizzle-cargo-layout-request.repository.js'
import { createReadCargoLayoutUseCase } from './trips/application/read-cargo-layout.use-case.js'
import { createReopenCargoLayoutUseCase } from './trips/application/reopen-cargo-layout.use-case.js'
import { DrizzleCargoLayoutLookupRepository } from './trips/infrastructure/drizzle-cargo-layout-lookup.repository.js'
import { registerDriverOccurrence } from './trips/application/register-driver-occurrence.use-case.js'
import { holdOrRegisterDriverOccurrence } from './trips/application/field-report-hold.port.js'
import { DrizzleFieldReportHoldRepository } from './trips/infrastructure/drizzle-field-report-hold.repository.js'
import { createFieldReportHoldRoutes } from './trips/presentation/field-report-hold.routes.js'
import {
  confirmReachableOccurrenceUpload,
  requestOccurrenceUpload,
} from './trips/application/request-occurrence-upload.use-case.js'
import {
  confirmReachableStopOccurrenceUpload,
  requestStopOccurrenceUpload,
} from './trips/application/request-stop-occurrence-upload.use-case.js'
import { DrizzleOccurrenceUploadRepository } from './trips/infrastructure/drizzle-occurrence-upload.repository.js'
import {
  attachUploadToStopOccurrence,
  findDriverReachableStop,
} from './trips/infrastructure/stop-occurrence-attachment.query.js'
import { readTripActionSnapshot } from './trips/application/read-trip-action-snapshot.use-case.js'
import { readTripActionSnapshot as readTripActionSnapshotQuery } from './trips/infrastructure/trip-action-snapshot.query.js'
import { readTripFieldDeliveryDocuments as readTripFieldDeliveryDocumentsQuery } from './trips/infrastructure/trip-field-delivery-documents.query.js'
import { readFieldDeliveryDocuments } from './trips/application/read-field-delivery-documents.use-case.js'
import { createTripFieldDeliveryDocumentsRoutes } from './trips/presentation/trip-field-delivery-documents.routes.js'
import { registerTripOccurrence } from './trips/application/register-trip-occurrence.use-case.js'
import { persistSeparationOccurrenceWithAttachment } from './trips/application/persist-separation-occurrence-attachment.service.js'
import { DrizzleSeparationOccurrenceUnitOfWork } from './trips/infrastructure/drizzle-separation-occurrence.repository.js'
import { attachOccurrencePhoto } from './trips/application/attach-occurrence-photo.use-case.js'
import { DrizzleAttachOccurrencePhotoUnitOfWork } from './trips/infrastructure/drizzle-attach-occurrence-photo.repository.js'
import { DrizzleOccurrenceAttachmentRepository } from './trips/infrastructure/drizzle-occurrence-attachment.repository.js'
import { readOccurrenceAttachments } from './trips/application/occurrence-attachment.service.js'
import { OFFICE_PROOF_MAX_BYTES } from './trips/domain/delivery-proof.policy.js'
import { withFieldReport } from './trips/application/trip-field-report.port.js'
import {
  buildOccurrenceAttachmentAppendFingerprint,
  buildOccurrenceAttachmentCreateFingerprint,
  OCCURRENCE_ATTACHMENT_APPEND_OPERATION,
  OCCURRENCE_ATTACHMENT_CREATE_OPERATION,
  sha256Hex,
} from './trips/domain/occurrence-attachment.policy.js'
import { TRIP_FIELD_CHANNELS } from './trips/domain/trip-field-channel.constant.js'
import { formatOccurrenceMoment } from './trips/domain/occurrence-mail-values.policy.js'
import { correctOccurrenceItems } from './trips/application/correct-occurrence-items.use-case.js'
import { dismissCanhotoMismatch } from './trips/application/dismiss-canhoto-mismatch.use-case.js'
import { moveCanhotoProof } from './trips/application/move-canhoto-proof.use-case.js'
import { reviewCanhotoProof } from './trips/application/review-canhoto-proof.use-case.js'
import { cancelOccurrence } from './trips/application/cancel-occurrence.use-case.js'
import {
  DrizzleOccurrenceCorrectionUnitOfWork,
  readOccurrenceView as readCorrectedOccurrenceView,
} from './trips/infrastructure/drizzle-occurrence-correction.repository.js'
import {
  buildOccurrenceCancellationFingerprint,
  buildOccurrenceCorrectionFingerprint,
  OCCURRENCE_CANCELLATION_OPERATION,
  OCCURRENCE_CORRECTION_OPERATION,
} from './trips/domain/occurrence-correction.policy.js'
import { toContractorTemplateView } from './occurrence-conversation/domain/occurrence-contractor-template.policy.js'
import { listOccurrenceTypeRecipientCandidates } from './trips/infrastructure/occurrence-type-mail-view.query.js'
import { createOccurrenceTypeMailRoutes } from './trips/presentation/occurrence-type-mail.routes.js'
import {
  findActiveContractorTemplate,
  listActiveContractorTemplates,
} from './occurrence-conversation/infrastructure/notification-template.query.js'
import { toOccurrenceTypeSettingsViews } from './trips/infrastructure/occurrence-type-contractors.query.js'
import {
  findActiveClientChannelTemplate,
  listActiveClientChannelTemplates,
} from './trips/infrastructure/occurrence-type-client-channels.query.js'
import { saveOccurrenceTypeWithTemplate } from './trips/application/save-occurrence-type.use-case.js'
import { toSaveOccurrenceTypeValues } from './trips/application/save-occurrence-type-values.mapper.js'
import {
  readOccurrenceAttachmentOverrides,
  replaceOccurrenceAttachmentOverrides,
} from './trips/application/occurrence-attachment-overrides.use-case.js'
import { DrizzleOccurrenceAttachmentOverridesRepository } from './trips/infrastructure/drizzle-occurrence-attachment-overrides.repository.js'
import { listOccurrenceTypeIds } from './trips/infrastructure/occurrence-type-ids-read.query.js'
import { listOccurrenceAttachmentOverridesByType } from './trips/application/list-occurrence-attachment-overrides.use-case.js'
import {
  createListTripOccurrenceFeedUseCase,
  createReadTripOccurrenceAttachmentsUseCase,
} from './trips/application/trip-occurrence-feed.use-case.js'
import {
  listTripOccurrenceAttachmentLocations,
  listTripOccurrenceFeed,
} from './trips/infrastructure/trip-occurrence-feed.query.js'
import { summarizeTripOccurrenceResolution } from './trips/infrastructure/trip-occurrence-resolution-summary.query.js'
import { createDriverOccurrenceNotifier } from './trips/application/driver-occurrence-notifier.service.js'
import type { DriverOccurrenceNotifierPort } from './trips/application/driver-occurrence-notifier.service.js'
import { createOccurrenceNotifier } from './trips/infrastructure/occurrence-notifier.gateway.js'
import { createDriverOccurrenceNotificationReader } from './trips/infrastructure/driver-occurrence-notification.query.js'
import { createStopOccurrenceNotifier } from './trips/infrastructure/stop-occurrence-notifier.gateway.js'
import {
  findDeliveryProofsByTrip,
  findDriverReachableDocument,
  findOccurrenceForAttachment,
  findTripOccurrenceById,
  listDeliveryProofs,
  listDocumentProducts,
  findOccurrenceType,
  listOccurrenceTypes,
  listTripOccurrences,
  readOccurrenceLabels,
  readOccurrenceLabelsForDocuments,
  saveOccurrenceType,
} from './trips/infrastructure/delivery-proof-read.support.js'
import { createMdfeDocumentSource } from './mdfe-manifests/infrastructure/mdfe-document.query.js'
import { createMdfeXmlReaderGateway } from './mdfe-manifests/infrastructure/mdfe-xml-reader.gateway.js'
import { createCteArchiveGateway } from './cte-issuance/infrastructure/cte-archive.gateway.js'
import { createDactePdfGateway } from './cte-issuance/infrastructure/dacte-pdf.gateway.js'
import { createDacteLogoGateway } from './cte-issuance/infrastructure/dacte-logo.gateway.js'
import { createDacteRendererGateway } from './cte-issuance/infrastructure/dacte-renderer.gateway.js'
import { createDacteSource } from './cte-issuance/infrastructure/dacte-source.query.js'
import { createDacteXmlReaderGateway } from './cte-issuance/infrastructure/dacte-xml-reader.gateway.js'
import { createCteDocumentDownloadGateway } from './cte-issuance/infrastructure/cte-document-download.gateway.js'
import { createCteExportSelection } from './cte-issuance/infrastructure/cte-export-selection.query.js'
import { DrizzleCteIssuanceRepository } from './cte-issuance/infrastructure/drizzle-cte-issuance.repository'
import { createCteIssuanceRoutes } from './cte-issuance/presentation/cte-issuance.routes'
import { createFleetDriverVehiclesUseCase } from './fleet/application/fleet-driver-vehicles.use-case'
import { createDriverHomeGeocoder } from './fleet/application/driver-home-geocoder.port.js'
import { createPhotonDriverHomeGateway } from './fleet/infrastructure/photon-driver-home.gateway.js'
import { createFleetDriverAccessReportUseCase } from './fleet/application/fleet-driver-access-report.use-case.js'
import { createDrizzleFleetDriverAccessReportRepository } from './fleet/infrastructure/drizzle-fleet-driver-access-report.repository.js'
import { createFleetDriversUseCase } from './fleet/application/fleet-drivers.use-case'
import { createFleetDriverScoresUseCase } from './fleet/application/fleet-driver-scores.use-case'
import type { FleetVehicleCatalogPort } from './fleet/application/fleet-vehicle-catalog.port'
import { createFleetVehiclesUseCase } from './fleet/application/fleet-vehicles.use-case'
import { createCachedVehicleCatalogGateway } from './fleet/infrastructure/cached-vehicle-catalog.gateway'
import { CompanyFuelPriceGateway } from './fleet/infrastructure/company-fuel-price.gateway'
import { createFipeVehicleCatalogGateway } from './fleet/infrastructure/fipe-vehicle-catalog.gateway'
import { DrizzleFleetDriverVehicleRepository } from './fleet/infrastructure/drizzle-fleet-driver-vehicle.repository'
import { DrizzleFleetDriverRepository } from './fleet/infrastructure/drizzle-fleet-driver.repository'
import { DrizzleFleetVehicleRepository } from './fleet/infrastructure/drizzle-fleet-vehicle.repository'
import { createFleetCatalogRoutes } from './fleet/presentation/fleet-catalog.routes'
import { createVehicleReferenceRoutes } from './fleet/presentation/vehicle-reference.routes'
import { DrizzleVehicleReferenceRepository } from './fleet/infrastructure/drizzle-vehicle-reference.repository'
import { createIdentityContactDirectoryGateway } from './fleet/infrastructure/identity-contact-directory.gateway'
import { createFleetRoutes } from './fleet/presentation/fleet.routes'
import {
  createGetCrewSettingsUseCase,
  createSetCrewSettingsUseCase,
} from './fleet/application/crew-settings.use-case'
import { DrizzleCrewSettingsRepository } from './fleet/infrastructure/drizzle-crew-settings.repository'
import { createDriverWhatsappGroupUseCase } from './fleet/application/driver-whatsapp-group.use-case'
import { createFleetDriverAttachmentUseCase } from './fleet/application/fleet-driver-attachment.use-case.js'
import { createDrizzleFleetDriverAttachmentAudit } from './fleet/infrastructure/drizzle-fleet-driver-attachment-audit.gateway.js'
import { createDrizzleFleetDriverAttachmentRepository } from './fleet/infrastructure/drizzle-fleet-driver-attachment.repository.js'
import { createFleetDriverAttachmentRoutes } from './fleet/presentation/fleet-driver-attachment.routes.js'
import { createApplyDriverCnhPictureUseCase } from './fleet/application/apply-driver-cnh-picture.use-case.js'
import { createDrizzleDriverCnhPictureLookupRepository } from './fleet/infrastructure/drizzle-driver-cnh-picture-lookup.repository.js'
import { createFleetDriverCnhPictureRoutes } from './fleet/presentation/fleet-driver-cnh-picture.routes.js'
import { DrizzleDriverWhatsappGroupRepository } from './fleet/infrastructure/drizzle-driver-whatsapp-group.repository'
import { createDriverWhatsappGroupRoutes } from './fleet/presentation/driver-whatsapp-group.routes'
import { createCompanyCrewSettingsRoutes } from './fleet/presentation/crew-settings.routes'
import { createListPendingItemsUseCase } from './pending-items/application/list-pending-items.use-case.js'
import { createAddressSuggestionPendingItemSource } from './pending-items/infrastructure/drizzle-address-correction-suggestion-pending-item.source.js'
import { createAddressCorrectionSuggestionRoutes } from './address-correction-suggestions/presentation/address-correction-suggestion.routes.js'
import { createDrizzleAddressCorrectionSuggestionDecisions } from './address-correction-suggestions/infrastructure/drizzle-address-correction-suggestion.repository.js'
import { createCanhotoOtherDocumentPendingItemSource } from './pending-items/infrastructure/drizzle-canhoto-other-document-pending-item.source.js'
import { createFleetBodyTypePendingItemSource } from './pending-items/infrastructure/drizzle-fleet-body-type-pending-item.source.js'
import { createPendingItemsRoutes } from './pending-items/presentation/pending-items.routes.js'
import { createLookupPostalCodeUseCase } from './addresses/application/lookup-postal-code.use-case.js'
import { createReadAddressReportUseCase } from './addresses/application/read-address-report.use-case.js'
import { createDrizzleAddressReportRepository } from './addresses/infrastructure/drizzle-address-report.repository.js'
import { DrizzlePostalCodeRepository } from './addresses/infrastructure/drizzle-postal-code.repository.js'
import { createPostalCodeGateway } from './addresses/infrastructure/postal-code.gateway.js'
import { createAddressReportRoutes } from './addresses/presentation/address-report.routes.js'
import { createSaveAddressCorrectionDraftUseCase } from './address-correction/application/save-address-correction-draft.use-case.js'
import { createListAddressCorrectionRequestsUseCase } from './address-correction/application/list-address-correction-requests.use-case.js'
import { createFindAddressCorrectionRecipientsUseCase } from './address-correction/application/find-address-correction-recipients.use-case.js'
import { createSendAddressCorrectionMailUseCase } from './address-correction/application/send-address-correction-mail.use-case.js'
import { DrizzleAddressCorrectionRepository } from './address-correction/infrastructure/drizzle-address-correction.repository.js'
import { DrizzleAddressCorrectionMailRepository } from './address-correction/infrastructure/drizzle-address-correction-mail.repository.js'
import { createAddressCorrectionRoutes } from './address-correction/presentation/address-correction.routes.js'
import { createPostalCodeRoutes } from './addresses/presentation/postal-code.routes.js'
import { createTripMdfeManifestUseCase } from './mdfe-manifests/application/create-trip-mdfe-manifest.use-case'
import { createMdfeIssuanceUseCase } from './mdfe-manifests/application/mdfe-issuance.use-case'
import { createMdfeManifestsUseCase } from './mdfe-manifests/application/mdfe-manifests.use-case'
import { createPreviewMdfeManifestUseCase } from './mdfe-manifests/application/preview-mdfe-manifest.use-case'
import { DrizzleMdfeIssuanceRepository } from './mdfe-manifests/infrastructure/drizzle-mdfe-issuance.repository'
import { DrizzleMdfeManifestRepository } from './mdfe-manifests/infrastructure/drizzle-mdfe-manifest.repository'
import { createMdfeIssuanceRoutes } from './mdfe-manifests/presentation/mdfe-issuance.routes'
import { createMdfeManifestRoutes } from './mdfe-manifests/presentation/mdfe-manifests.routes'
import { readTripListFinancials } from './trips/application/read-trip-list-financials.use-case.js'
import { readTripRevenueTotals } from './trips/application/read-trip-revenue-totals.use-case.js'
import { readTripListOccupancies } from './trips/infrastructure/trip-list-occupancy.query.js'
import { createTripUseCase } from './trips/application/trip.use-case'
import { createTripLifecycleUseCase } from './trips/application/trip-lifecycle.use-case'
import { listReturnedWithActiveCte } from './trips/application/list-returned-with-active-cte.use-case'
import { createLinkTripDocumentsBatchUseCase } from './trips/application/link-trip-documents-batch.use-case.js'
import { createOrderDraftTripStops } from './trips/application/order-draft-trip-stops.use-case.js'
import { createDrizzleDraftStopOrderRepository } from './trips/infrastructure/drizzle-draft-stop-order.repository.js'
import { createOsrmRoadMatrixGateway } from './trips/infrastructure/osrm-road-matrix.gateway.js'
import { previewTripCargo } from './trips/application/preview-trip-cargo.use-case.js'
import { readCargoPreviewContext } from './trips/infrastructure/trip-cargo-preview.query.js'
import { previewTripValuation } from './trips/application/read-trip-valuation.use-case.js'
import { DrizzleTripRepository } from './trips/infrastructure/drizzle-trip.repository'
import { DrizzleTripDocumentRepository } from './trips/infrastructure/drizzle-trip-document.repository'
import { DrizzleTripDocumentBatchRepository } from './trips/infrastructure/drizzle-trip-document-batch.repository'
import { DrizzleTripRouteRepository } from './trips/infrastructure/drizzle-trip-route.repository'
import { DrizzleTripStopLookupRepository } from './trips/infrastructure/drizzle-trip-stop-lookup.repository'
import { readTripFiscalReadiness } from './trips/application/read-trip-fiscal-readiness.use-case'
import { listTripCosts } from './trips/application/list-trip-costs.use-case'
import { createReadTripTimelineUseCase } from './trips/application/read-trip-timeline.use-case'
import {
  findTripCompanyScope,
  findTripDocumentScope,
  listTripTimeline,
} from './trips/infrastructure/trip-timeline.query'
import { readTripValuation } from './trips/application/read-trip-valuation.use-case'
import { setTripMdfeRequirement } from './trips/application/set-trip-mdfe-requirement.use-case'
import { DrizzleTripValuationQuery } from './trips/infrastructure/trip-valuation.query'
import { DrizzleTripFinancialResultRepository } from './trips/infrastructure/drizzle-trip-financial-result.repository.js'
import { DrizzleFinancialSummaryQuery } from './trips/infrastructure/financial-summary.query.js'
import { DrizzleCrewCostComparisonQuery } from './trips/infrastructure/crew-cost-comparison.query.js'
import { createReadCrewCostComparison } from './trips/application/read-crew-cost-comparison.use-case.js'
import { createCrewCostComparisonRoutes } from './trips/presentation/crew-cost-comparison.routes.js'
import { buildFinancialSummary } from './trips/domain/financial-summary.policy.js'
import type { RouteChoice } from './trips/domain/route-choice.policy.js'
import {
  CARGO_LAYOUT_MAX_ATTEMPTS,
  resolveCargoLayoutLeaseMs,
} from './trips/domain/cargo-layout-lease.policy.js'
import { createFinancialSummaryRoutes } from './trips/presentation/financial-summary.routes.js'
import { createExportTripProofPdfUseCase } from './trips/application/export-trip-proof-pdf.use-case.js'
import { createListTripReportFacetsUseCase } from './trips/application/list-trip-report-facets.use-case.js'
import { createListTripReportUseCase } from './trips/application/list-trip-report.use-case.js'
import { DrizzleTripProofReportRepository } from './trips/infrastructure/drizzle-trip-proof-report.repository.js'
import { DrizzleTripReportRepository } from './trips/infrastructure/drizzle-trip-report.repository.js'
import { createTripProofPdfGateway } from './trips/infrastructure/trip-proof-pdf.gateway.js'
import { createTripDocumentReportRoutes } from './trips/presentation/trip-document-report.routes.js'
import { createOccurrenceAutomaticMailRoutes } from './occurrence-conversation/presentation/occurrence-automatic-mail.routes.js'
import { createOccurrenceContractorNoticeRoutes } from './occurrence-conversation/presentation/occurrence-contractor-notice.routes.js'
import { createDeliverContractorReplyToDriverUseCase } from './occurrence-conversation/application/deliver-contractor-reply-to-driver.use-case.js'
import { createConversationTranscriptionReadPort } from './occurrence-conversation/infrastructure/conversation-transcription.query.js'
import { createDrizzleContractorReplyDeliveryUnitOfWork } from './occurrence-conversation/infrastructure/drizzle-contractor-reply-delivery.repository.js'
import { createForwardContractorReplyByEmailUseCase } from './occurrence-conversation/application/forward-contractor-reply-by-email.use-case.js'
import {
  createDrizzleContractorReplyEmailReader,
  createDrizzleContractorReplyEmailUnitOfWork,
} from './occurrence-conversation/infrastructure/drizzle-contractor-reply-email.repository.js'
import {
  createMarkContractorReplyHandledUseCase,
  createReadContractorReplyUseCase,
} from './occurrence-conversation/application/contractor-reply-read.use-case.js'
import {
  createDrizzleContractorReplyHandledWriter,
  createDrizzleContractorReplyReader,
} from './occurrence-conversation/infrastructure/drizzle-contractor-reply-read.repository.js'
import { createResendContractorReplyRequestUseCase } from './occurrence-conversation/application/resend-contractor-reply-request.use-case.js'
import { createDrizzleContractorReplyResendReader } from './occurrence-conversation/infrastructure/drizzle-contractor-reply-resend.repository.js'
import {
  createGroupBoletoResend,
  type GroupBoletoResendPorts,
} from './whatsapp/application/whatsapp-group-boleto-resend.service.js'
import { createGroupBoletoResendPorts } from './whatsapp/infrastructure/whatsapp-group-boleto-resend.adapter.js'
import { createGroupNfeXmlPorts } from './whatsapp/infrastructure/whatsapp-group-nfe-xml.adapter.js'
import {
  createGroupNfeXmlFlow,
  type GroupNfeXmlPorts,
} from './whatsapp/application/whatsapp-group-nfe-xml.service.js'
import { createOccurrenceContractorReplyRoutes } from './occurrence-conversation/presentation/occurrence-contractor-reply.routes.js'
import { createReadNfeXmlDeliveryStateUseCase } from './nfe-xml-delivery/application/read-nfe-xml-delivery-state.use-case.js'
import { createSendNfeXmlToClientUseCase } from './nfe-xml-delivery/application/send-nfe-xml-to-client.use-case.js'
import {
  createDrizzleNfeXmlAutomaticDocuments,
  createDrizzleNfeXmlDeliveryUnitOfWork,
} from './nfe-xml-delivery/infrastructure/drizzle-nfe-xml-delivery.repository.js'
import {
  createNfeXmlAutomaticDelivery,
  type NfeXmlAutomaticDelivery,
} from './nfe-xml-delivery/application/send-automatic-nfe-xml.service.js'
import type { TripRouteRepositoryHooks } from './trips/infrastructure/drizzle-trip-route.repository.js'
import { createNfeXmlDeliveryRoutes } from './nfe-xml-delivery/presentation/nfe-xml-delivery.routes.js'
import { createCanhotoDismissRoutes } from './trips/presentation/canhoto-dismiss.routes.js'
import { createCanhotoMoveRoutes } from './trips/presentation/canhoto-move.routes.js'
import { createCanhotoReviewRoutes } from './trips/presentation/canhoto-review.routes.js'
import { createTripDocumentReviewRoutes } from './trips/presentation/trip-document-review.routes.js'
import { createOccurrenceCaseRoutes } from './trips/presentation/occurrence-case.routes.js'
import { createTripOccurrenceDetailRoutes } from './trips/presentation/trip-occurrence-detail.routes.js'
import { createOccurrenceResolutionRoutes } from './trips/presentation/occurrence-resolution.routes.js'
import { createCanhotoPickupRoutes } from './trips/presentation/canhoto-pickup.routes.js'
import { createCanhotoPickupScheduleUseCase } from './trips/application/canhoto-pickup-schedule.use-case.js'
import { createDrizzleCanhotoPickupSchedule } from './trips/infrastructure/canhoto-pickup-schedule.persistence.js'
import { createMeRouteOccurrenceRoutes } from './trips/presentation/me-route-occurrence.routes.js'
import { createFindDriverRouteOccurrenceUseCase } from './trips/application/find-driver-route-occurrence.use-case.js'
import { createSignDriverRouteOccurrenceFileUseCase } from './trips/application/sign-driver-route-occurrence-file.use-case.js'
import { createListDriverRouteOccurrencesUseCase } from './trips/application/list-driver-route-occurrences.use-case.js'
import { createDrizzleDriverRouteOccurrenceReader } from './trips/infrastructure/drizzle-driver-route-occurrence.repository.js'
import { createDrizzleDriverPayoutReceiptWhatsAppReader } from './trips/infrastructure/drizzle-driver-payout-receipt-whatsapp.reader.js'
import { createFindDriverAddressPointUseCase } from './trips/application/find-driver-address-point.use-case.js'
import {
  createSendDriverAddressToWhatsAppGroupUseCase,
  createSendDriverResultToWhatsAppGroupUseCase,
} from './trips/application/send-driver-address-to-whatsapp-group.use-case.js'
import { createDrizzleDriverAddressGroupReader } from './trips/infrastructure/drizzle-driver-address-group.reader.js'
import { createSendDriverPayoutReceiptByWhatsAppUseCase } from './trips/application/send-driver-payout-receipt-by-whatsapp.use-case.js'
import { createRecordDriverPayoutReceiptUseCase } from './trips/application/record-driver-payout-receipt.use-case.js'
import { createResolveOccurrenceUseCase } from './trips/application/resolve-occurrence.use-case.js'
import { DrizzleOccurrenceResolutionUnitOfWork } from './trips/infrastructure/drizzle-occurrence-resolution.repository.js'
import { createReadTripOccurrenceDetailUseCase } from './trips/application/read-trip-occurrence-detail.use-case.js'
import { findTripOccurrenceDetail } from './trips/infrastructure/trip-occurrence-detail.query.js'
import { createMeClientBoletoEmailsRoutes } from './occurrence-conversation/presentation/me-client-boleto-emails.routes.js'
import { createMeOccurrenceConversationRoutes } from './occurrence-conversation/presentation/me-occurrence-conversation.routes.js'
import { createDriverClientBoletoEmailsUseCase } from './occurrence-conversation/application/driver-client-boleto-emails.use-case.js'
import { createDetectedClientEmail } from './occurrence-conversation/infrastructure/detected-client-email.factory.js'
import { createMeQuickReplyRoutes } from './occurrence-conversation/presentation/me-quick-replies.routes.js'
import { createMeSubjectConversationRoutes } from './occurrence-conversation/presentation/me-subject-conversation.routes.js'
import { createMeSubjectConversationWriteRoutes } from './occurrence-conversation/presentation/me-subject-conversation-write.routes.js'
import { createOfficeSubjectConversationRoutes } from './occurrence-conversation/presentation/office-subject-conversation.routes.js'
import { createOfficeSubjectConversationWriteRoutes } from './occurrence-conversation/presentation/office-subject-conversation-write.routes.js'
import { createListTripSubjectConversationsUseCase } from './occurrence-conversation/application/list-trip-subject-conversations.use-case.js'
import { createListOfficeSubjectMessagesUseCase } from './occurrence-conversation/application/list-office-subject-messages.use-case.js'
import { createMarkOfficeSubjectReadUseCase } from './occurrence-conversation/application/mark-office-subject-read.use-case.js'
import { createOpenTripSubjectConversationUseCase } from './occurrence-conversation/application/open-trip-subject-conversation.use-case.js'
import { createCloseTripSubjectConversationUseCase } from './occurrence-conversation/application/close-trip-subject-conversation.use-case.js'
import { createRequestOfficeSubjectUploadUseCase } from './occurrence-conversation/application/request-office-subject-upload.use-case.js'
import { createSendOfficeSubjectMessageUseCase } from './occurrence-conversation/application/send-office-subject-message.use-case.js'
import { createDrizzleOfficeSubjectUnitOfWork } from './occurrence-conversation/infrastructure/drizzle-office-subject-conversation.repository.js'
import { createOfficeSubjectNotifier } from './occurrence-conversation/infrastructure/office-subject-notifier.adapter.js'
import { createReplyMySubjectConversationUseCase } from './occurrence-conversation/application/reply-my-subject-conversation.use-case.js'
import { createRequestMySubjectUploadUseCase } from './occurrence-conversation/application/request-my-subject-upload.use-case.js'
import { createDrizzleDriverSubjectWriteUnitOfWork } from './occurrence-conversation/infrastructure/drizzle-driver-subject-write.repository.js'
import { createListMySubjectConversationsUseCase } from './occurrence-conversation/application/list-my-subject-conversations.use-case.js'
import { createListMySubjectMessagesUseCase } from './occurrence-conversation/application/list-my-subject-messages.use-case.js'
import { createMarkMySubjectReadUseCase } from './occurrence-conversation/application/mark-my-subject-read.use-case.js'
import { createOpenMySubjectConversationUseCase } from './occurrence-conversation/application/open-my-subject-conversation.use-case.js'
import { createDrizzleDriverSubjectUnitOfWork } from './occurrence-conversation/infrastructure/drizzle-driver-conversation-subject.repository.js'
import { createSendContractorPortalMessageUseCase } from './occurrence-conversation/application/contractor-portal-message.use-case.js'
import { createContractorAssistantAnsweredNotifier } from './contractor-portal/infrastructure/contractor-assistant-answered-notifier.gateway.js'
import { createContractorPortalNotifier } from './occurrence-conversation/infrastructure/contractor-portal-notifier.gateway.js'
import {
  createDrizzleContractorPortalChatAudienceReader,
  createDrizzleContractorPortalMessageUnitOfWork,
} from './occurrence-conversation/infrastructure/drizzle-contractor-portal-message.repository.js'
import { createQuickRepliesUseCase } from './occurrence-conversation/application/quick-replies.use-case.js'
import { createDrizzleQuickRepliesUnitOfWork } from './occurrence-conversation/infrastructure/drizzle-quick-replies.repository.js'
import { createQuickReplyRoutes } from './occurrence-conversation/presentation/quick-replies.routes.js'
import {
  createContractorPortalConversationUseCase,
  createRequestPortalConversationUploadUseCase,
} from './occurrence-conversation/application/contractor-portal-conversation.use-case.js'
import { createRequestOccurrenceConversationUploadUseCase } from './occurrence-conversation/application/occurrence-conversation-upload.use-case.js'
import {
  createDrizzleConversationUploadRepository,
  findOccurrenceConversationKind,
  readConversationAttachments,
} from './occurrence-conversation/infrastructure/drizzle-conversation-attachment.repository.js'
import { createDrizzleContractorPortalConversationUnitOfWork } from './occurrence-conversation/infrastructure/drizzle-contractor-portal-conversation.repository.js'
import { createClientOccurrenceConversationRoutes } from './occurrence-conversation/presentation/client-occurrence-conversation.routes.js'
import { createOccurrenceConversationUnassignedRoutes } from './occurrence-conversation/presentation/occurrence-conversation-unassigned.routes.js'
import { createOccurrenceConversationRoutes } from './occurrence-conversation/presentation/occurrence-conversation.routes.js'
import {
  createListOccurrenceConversationsUseCase,
  createMarkOccurrenceConversationReadUseCase,
} from './occurrence-conversation/application/read-occurrence-conversations.use-case.js'
import { createOccurrenceConversationWhatsAppHook } from './occurrence-conversation/application/whatsapp-conversation-inbound.service.js'
import { createOccurrenceConversationWhatsAppStatusHook } from './occurrence-conversation/application/whatsapp-conversation-status.service.js'
import {
  createAssignUnassignedMessageUseCase,
  createDismissUnassignedMessagesUseCase,
  createListUnassignedMessagesUseCase,
} from './occurrence-conversation/application/occurrence-conversation-unassigned.use-case.js'
import {
  createListMyConversationsUseCase,
  createListMyOccurrenceConversationUseCase,
  createMarkMyConversationReadUseCase,
  createReplyMyOccurrenceConversationUseCase,
  createRequestMyConversationUploadUseCase,
  createSendDriverAppMessageUseCase,
} from './occurrence-conversation/application/driver-conversation.use-case.js'
import { createPreviewOccurrenceMailUseCase } from './occurrence-conversation/application/preview-occurrence-mail.use-case.js'
import { createContractorPortalChatNotice } from './occurrence-conversation/application/contractor-portal-chat-notice.service.js'
import {
  createSendClientChatMailUseCase,
  createSendOccurrenceChatMailUseCase,
} from './occurrence-conversation/application/send-occurrence-chat-mail.use-case.js'
import type { ResolvedStandardEmailTemplate } from './occurrence-conversation/application/standard-email-renderer.port.js'
import {
  createPublicRef,
  createSendOccurrenceMailUseCase,
} from './occurrence-conversation/application/send-occurrence-mail.use-case.js'
import {
  createOccurrenceMailReader,
  createOccurrenceSuggestedMailReader,
  createAutomaticOccurrenceMailReader,
  DrizzleOccurrenceMailRepository,
} from './occurrence-conversation/infrastructure/drizzle-occurrence-mail.repository.js'
import {
  createAutomaticOccurrenceMailHook,
  type AutomaticOccurrenceMailHook,
} from './occurrence-conversation/application/automatic-occurrence-mail.hook.js'
import { createSendAutomaticOccurrenceMailUseCase } from './occurrence-conversation/application/send-automatic-occurrence-mail.use-case.js'
import { createContractorOccurrenceGroupRepository } from './occurrence-conversation/infrastructure/contractor-occurrence-group.repository.js'
import { createContractorManualNoticeRepository } from './occurrence-conversation/infrastructure/contractor-manual-notice.repository.js'
import { createContractorOccurrenceChannelUseCase } from './occurrence-conversation/application/contractor-occurrence-channel.use-case.js'
import { DrizzleContractorOccurrenceChannelRepository } from './occurrence-conversation/infrastructure/drizzle-contractor-occurrence-channel.repository.js'
import { createContractorOccurrenceChannelRoutes } from './occurrence-conversation/presentation/contractor-occurrence-channel.routes.js'
import { createOfficeWhatsappGroupUseCase } from './office-whatsapp-groups/application/office-whatsapp-group.use-case.js'
import { createDrizzleOfficeWhatsappGroupAudit } from './office-whatsapp-groups/infrastructure/drizzle-office-whatsapp-group-audit.gateway.js'
import { DrizzleOfficeWhatsappGroupRepository } from './office-whatsapp-groups/infrastructure/drizzle-office-whatsapp-group.repository.js'
import { createOfficeWhatsappGroupRoutes } from './office-whatsapp-groups/presentation/office-whatsapp-group.routes.js'
import { createReadWhatsAppCommandOriginUseCase } from './whatsapp-commands/application/whatsapp-command-origin.use-case.js'
import { createDrizzleWhatsAppCommandOriginRepository } from './whatsapp-commands/infrastructure/drizzle-whatsapp-command-origin.repository.js'
import { createWhatsAppCommandOriginRoutes } from './whatsapp-commands/presentation/whatsapp-command-origin.routes.js'
import {
  createDrizzleOccurrenceConversationUnassignedDismisser,
  createDrizzleOccurrenceConversationUnassignedReader,
  createDrizzleOccurrenceConversationUnassignedUnitOfWork,
} from './occurrence-conversation/infrastructure/drizzle-occurrence-conversation-unassigned.repository.js'
import { createContractorReplyDeliveryNotifier } from './occurrence-conversation/infrastructure/contractor-reply-delivery-notifier.adapter.js'
import { resolveCompanyPermissions } from './identity/domain/authorization.policy.js'
import { createOccurrenceResolutionNotifier } from './trips/infrastructure/occurrence-resolution-notifier.gateway.js'
import { createDriverConversationNotifier } from './occurrence-conversation/infrastructure/driver-conversation-notifier.gateway.js'
import { createDrizzleDriverConversationUnitOfWork } from './occurrence-conversation/infrastructure/drizzle-driver-conversation.repository.js'
import { createDrizzleOccurrenceMailStatusRepository } from './occurrence-conversation/infrastructure/drizzle-occurrence-mail-status.repository.js'
import { applyProviderMessageStatus } from './occurrence-conversation/infrastructure/drizzle-occurrence-message-status.repository.js'
import { createDrizzleWhatsAppConversationInboundRepository } from './occurrence-conversation/infrastructure/drizzle-whatsapp-conversation-inbound.repository.js'
import {
  findOccurrenceConversations,
  markOccurrenceConversationRead,
} from './occurrence-conversation/infrastructure/occurrence-conversation.query.js'
import { createReadTripOccurrenceTimelineUseCase } from './trips/application/read-trip-occurrence-timeline.use-case.js'
import { findTripOccurrenceTimelineSources } from './trips/infrastructure/trip-occurrence-timeline.query.js'
import { createOccurrenceCaseUseCase } from './trips/application/occurrence-case.use-case.js'
import { DrizzleOccurrenceCaseRepository } from './trips/infrastructure/drizzle-occurrence-case.repository.js'
import { createRedeliveryProposalRoutes } from './trips/presentation/redelivery-proposal.routes.js'
import { getRedeliveryProposal } from './trips/application/redelivery-proposal.use-case.js'
import { DrizzleRedeliveryProposalRepository } from './trips/infrastructure/drizzle-redelivery-proposal.repository.js'
import { createRedeliveryApplicationRoutes } from './trips/presentation/redelivery-application.routes.js'
import { applyRedeliveryApplication } from './trips/application/redelivery-application.use-case.js'
import { DrizzleRedeliveryApplicationRepository } from './trips/infrastructure/drizzle-redelivery-application.repository.js'
import { createOccurrenceSettlementRoutes } from './trips/presentation/occurrence-settlement.routes.js'
import { createRecordOccurrenceSettlementUseCase } from './trips/application/record-occurrence-settlement.use-case.js'
import { createReimburseOccurrenceSettlementUseCase } from './trips/application/reimburse-occurrence-settlement.use-case.js'
import { createFindOccurrenceSettlementUseCase } from './trips/application/find-occurrence-settlement.use-case.js'
import { DrizzleOccurrenceSettlementRepository } from './trips/infrastructure/drizzle-occurrence-settlement.repository.js'
import { DrizzleOccurrenceSettlementChargeRepository } from './trips/infrastructure/drizzle-occurrence-settlement-charge.repository.js'
import { DrizzleCanhotoDismissUnitOfWork } from './trips/infrastructure/drizzle-canhoto-dismiss.repository.js'
import { DrizzleCanhotoMoveUnitOfWork } from './trips/infrastructure/drizzle-canhoto-move.repository.js'
import { DrizzleCanhotoReviewUnitOfWork } from './trips/infrastructure/drizzle-canhoto-review.repository.js'
import { DrizzleTripDocumentReviewRepository } from './trips/infrastructure/drizzle-trip-document-review.repository.js'
import { DrizzleTripCostRepository } from './trips/infrastructure/drizzle-trip-cost.repository.js'
import { DrizzleTripRevenueRepository } from './trips/infrastructure/drizzle-trip-revenue.repository.js'
import { listTripRevenues } from './trips/application/list-trip-revenues.use-case.js'
import { freezeTripFinancialResult } from './trips/application/freeze-trip-financial-result.use-case.js'
import { DrizzleApplicableFreightRuleQuery } from './freight/infrastructure/drizzle-freight.repository'
import { createTripCteBatch } from './trips/application/create-trip-cte-batch.use-case'
import { issueTripManifestAutomatically } from './mdfe-manifests/application/issue-trip-manifest-automatically.use-case'
import { DrizzleAutomaticManifestRepository } from './mdfe-manifests/infrastructure/drizzle-automatic-manifest.repository'
import { DrizzleTripFiscalReadinessQuery } from './trips/infrastructure/trip-fiscal-readiness.query'
import { DrizzleDeliveryAddressOverrideRepository } from './trips/infrastructure/drizzle-delivery-address-override.repository'
import { createTripRoutes } from './trips/presentation/trip.routes'
import { createMeTripRoutes, type MeTripDependencies } from './trips/presentation/me-trip.routes'
import { createTripFieldOfficeRoutes } from './trips/presentation/trip-field-office.routes'
import { createTripFieldOfficeOccurrenceRoutes } from './trips/presentation/trip-field-office-occurrence.routes.js'
import { createTripFieldDeliverySettingsRoutes } from './trips/presentation/trip-field-delivery-settings.routes.js'
import { listFieldOccurrenceTypes } from './trips/application/list-field-occurrence-types.use-case.js'
import { listOccurrenceTypesForNote } from './trips/infrastructure/occurrence-types-for-note.query.js'
import { listSeparationOccurrenceTypes } from './trips/application/list-separation-occurrence-types.use-case.js'
import {
  findDocumentOccurrenceSubject,
  readNoteContractorIds,
} from './trips/infrastructure/document-occurrence-subject.query.js'
import { registerOfficeDocumentOccurrences } from './trips/application/register-office-document-occurrences.use-case.js'
import { DrizzleOfficeOccurrenceBatchUnitOfWork } from './trips/infrastructure/drizzle-office-occurrence-batch.repository.js'
import { DrizzleFieldTripTargetRepository } from './trips/infrastructure/drizzle-field-trip-target.repository'
import { findCurrentDriverTrip } from './trips/application/find-current-driver-trip.use-case'
import { flattenTripStopsWithUniqueSequence } from './trips/domain/driver-stops-numbering.policy'
import { reportStopArrival } from './trips/application/report-stop-arrival.use-case'
import { reportStopDeparture } from './trips/application/report-stop-departure.use-case'
import { cancelStopDeparture } from './trips/application/cancel-stop-departure.use-case'
import {
  reportDocumentDelivery,
  reportDocumentReturn,
} from './trips/application/report-document-delivery.use-case'
import { reportStopOccurrence } from './trips/application/report-stop-occurrence.use-case'
import { attachDeliveryProof } from './trips/application/attach-delivery-proof.use-case'
import { reportFieldProof } from './trips/application/report-field-proof.use-case'
import { createDeliveryProofDocumentSecretService } from './trips/application/delivery-proof-document-secret.service'
import { dispatchDriverTrip } from './trips/application/dispatch-driver-trip.use-case'
import { dispatchTrip } from './trips/application/dispatch-trip.use-case'
import { transitionTripDocument } from './trips/application/transition-trip-document.use-case.js'
import { transitionTripDocumentsBatch } from './trips/application/transition-trip-documents-batch.use-case.js'
import { listWarehouseTrips } from './trips/application/list-warehouse-trips.use-case.js'
import { DrizzleWarehouseTripRepository } from './trips/infrastructure/drizzle-warehouse-trip.repository.js'
import { createDeliveryProofStorage } from './trips/infrastructure/delivery-proof-storage.gateway'
import { DrizzleDeliveryProofRepository } from './trips/infrastructure/drizzle-delivery-proof.repository'
import { DrizzleDeliveryProofSettingsRepository } from './trips/infrastructure/drizzle-delivery-proof-settings.repository'
import { createDeliveryProofSettingsRoutes } from './trips/presentation/delivery-proof-settings.routes'
import { readSettingsResolution } from './trips/application/read-settings-resolution.use-case.js'
import { createSettingsResolutionRoutes } from './trips/presentation/settings-resolution.routes.js'
import { DrizzleCurrentDriverTripRepository } from './trips/infrastructure/drizzle-current-driver-trip.repository'
import { DrizzleDriverStopChargeSealRepository } from './trips/infrastructure/drizzle-driver-stop-charge-seal.repository.js'
import { DrizzleDriverDocumentContractorReplyRepository } from './trips/infrastructure/drizzle-driver-document-contractor-reply.repository.js'
import { DrizzleDriverStopHolidayContextRepository } from './trips/infrastructure/drizzle-driver-stop-holiday-context.repository.js'
import { DrizzleDriverScoreRepository } from './fleet/infrastructure/drizzle-driver-score.repository'
import type { DriverFieldReportTransactionPort } from './trips/application/driver-field-report.port.js'
import { DrizzleDriverFieldReportUnitOfWork } from './trips/infrastructure/drizzle-driver-field-report.repository'
import { createRouteSuggestionRoutes } from './routing/presentation/route-suggestion.routes'
import { createMultiVehicleSuggestionRoutes } from './routing/presentation/multi-vehicle-suggestion.routes'
import { createMultiVehicleSuggestionUseCase } from './routing/application/multi-vehicle-suggestion.use-case'
import { createDrizzleMultiVehicleSuggestionRepository } from './routing/infrastructure/drizzle-multi-vehicle-suggestion.repository'
import { readSuggestionValuation } from './routing/application/read-suggestion-valuation.use-case'
import { createSuggestionValuationAdapter } from './routing/infrastructure/suggestion-valuation.adapter'
import { createTripComposer } from './routing/infrastructure/trip-composer.adapter'
import { listTripStops } from './trips/application/list-trip-stops.use-case'
import { createRouteSuggestionUseCase } from './routing/application/route-suggestion.use-case'
import { createTripStopPointResolver } from './trips/application/resolve-trip-stop-points.use-case.js'
import { createRefineAddressUseCase } from './routing/application/refine-address.use-case.js'
import { createDrizzleAddressComponentsSource } from './routing/infrastructure/drizzle-address-components.repository.js'
import {
  GEOCODING_REFINEMENT_WINDOW_LIMIT,
  createDrizzleGeocodingRefinementRepository,
} from './routing/infrastructure/drizzle-geocoding-refinement.repository.js'
import { createGoogleGeocodingGateway } from './routing/infrastructure/google-geocoding.gateway.js'
import { createRunJobUseCase } from './operations/application/run-job.use-case.js'
import type { JobRunPublisher } from './operations/application/run-job.port.js'
import { createDrizzleManualExecutionRepository } from './operations/infrastructure/drizzle-manual-execution.repository.js'
import { createJobScheduleControlUseCase } from './operations/application/job-schedule-control.use-case.js'
import { createDrizzleJobScheduleControlRepository } from './operations/infrastructure/drizzle-job-schedule-control.repository.js'
import { buildJobRunRabbitMqTopology } from './operations/infrastructure/job-run-rabbitmq-topology.js'
import { createLazyRabbitMqJobRunPublisher } from './operations/infrastructure/rabbitmq-job-run.publisher.js'
import { createGeocodedAddressCorrectionUseCase } from './routing/application/geocoded-address-correction.use-case'
import { createDrizzleRouteSuggestionRepository } from './routing/infrastructure/drizzle-route-suggestion.repository'
import { createDrizzleGeocodedAddressRepository } from './routing/infrastructure/drizzle-geocoded-address.repository'
import { createDrizzleGeocodedAddressCorrectionRepository } from './routing/infrastructure/drizzle-geocoded-address-correction.repository'
import { createDrizzleTripRouteGate } from './routing/infrastructure/drizzle-trip-route-gate.adapter'
import { createTripStopOrderWriter } from './routing/infrastructure/trip-stop-order.adapter'
import { createLazyRabbitMqRouteOptimizationQueue } from './routing/infrastructure/rabbitmq-route-optimization.queue'
import type { RouteOptimizationQueue } from './routing/application/route-suggestion.use-case'
import { buildRouteOptimizationTopology } from './routing/infrastructure/route-optimization-topology'
import { createFreightSimulationUseCase } from './freight-calculations/application/freight-simulation.use-case'
import {
  DrizzleFreightCalculationListRepository,
  DrizzleFreightRepository,
  DrizzleFreightRuleListRepository,
  DrizzleFreightSimulationRepository,
} from './freight/infrastructure/drizzle-freight.repository'
import { createFreightRoutes } from './freight/presentation/freight.routes'
import { createFreightRulesUseCase } from './freight-rules/application/freight-rules.use-case'
import { createFreightRegionsUseCase } from './freight-regions/application/freight-regions.use-case'
import { createImportFreightRegionsUseCase } from './freight-regions/application/import-freight-regions.use-case'
import { createFleetDriverRegionsUseCase } from './freight-regions/application/fleet-driver-regions.use-case'
import { DrizzleFleetDriverRegionRepository } from './freight-regions/infrastructure/drizzle-fleet-driver-region.repository'
import { DrizzleFreightRegionRepository } from './freight-regions/infrastructure/drizzle-freight-region.repository'
import { createFleetDriverRegionRoutes } from './freight-regions/presentation/fleet-driver-region.routes'
import { createBusinessCalendarSettingsUseCases } from './business-calendar/application/business-calendar-settings.use-case.js'
import { createDayChecksUseCase } from './business-calendar/application/day-checks.use-case.js'
import { createHolidayImportEnablementUseCases } from './business-calendar/application/holiday-import-enablement.use-case.js'
import { createHolidayImportUseCases } from './business-calendar/application/holiday-import.use-case.js'
import { createHolidayProviderSettingsUseCases } from './business-calendar/application/holiday-provider-settings.use-case.js'
import { createHolidayProviderTokenSecretService } from './business-calendar/application/holiday-provider-token-secret.service.js'
import { createMunicipalHolidayRulesUseCases } from './business-calendar/application/municipal-holiday-rules.use-case.js'
import { createMunicipalHolidaysUseCases } from './business-calendar/application/municipal-holidays.use-case.js'
import { createStateHolidaysUseCases } from './business-calendar/application/state-holidays.use-case.js'
import { DrizzleBusinessCalendarSettingsRepository } from './business-calendar/infrastructure/drizzle-business-calendar-settings.repository.js'
import { DrizzleHolidayWarningRepository } from './business-calendar/infrastructure/drizzle-holiday-warning.repository.js'
import { DrizzleHolidayImportEnablementRepository } from './business-calendar/infrastructure/drizzle-holiday-import-enablement.repository.js'
import { DrizzleHolidayImportStatusRepository } from './business-calendar/infrastructure/drizzle-holiday-import-status.repository.js'
import { DrizzleHolidayImportSuppressionRepository } from './business-calendar/infrastructure/drizzle-holiday-import-suppression.repository.js'
import { DrizzleHolidayProviderSettingsRepository } from './business-calendar/infrastructure/drizzle-holiday-provider-settings.repository.js'
import { DrizzleMunicipalHolidayRepository } from './business-calendar/infrastructure/drizzle-municipal-holiday.repository.js'
import { DrizzleMunicipalHolidayRuleRepository } from './business-calendar/infrastructure/drizzle-municipal-holiday-rule.repository.js'
import { DrizzleStateHolidayRepository } from './business-calendar/infrastructure/drizzle-state-holiday.repository.js'
import { createBusinessCalendarSettingsRoutes } from './business-calendar/presentation/business-calendar-settings.routes.js'
import { createDayChecksRoutes } from './business-calendar/presentation/day-checks.routes.js'
import { createHolidayImportEnablementRoutes } from './business-calendar/presentation/holiday-import-enablement.routes.js'
import { createHolidayImportRoutes } from './business-calendar/presentation/holiday-import.routes.js'
import { createHolidayProviderSettingsRoutes } from './business-calendar/presentation/holiday-provider-settings.routes.js'
import { createMunicipalHolidayRoutes } from './business-calendar/presentation/municipal-holiday.routes.js'
import { createMunicipalHolidayRuleRoutes } from './business-calendar/presentation/municipal-holiday-rule.routes.js'
import { createStateHolidayRoutes } from './business-calendar/presentation/state-holiday.routes.js'
import { createContractorsUseCase } from './delivery-clients/application/contractors.use-case.js'
import { DrizzleContractorRepository } from './delivery-clients/infrastructure/drizzle-contractor.repository.js'
import { createContractorRoutes } from './delivery-clients/presentation/contractor.routes.js'
import {
  createGetContractorReceivingProfileUseCase,
  createListContractorReceivingProfilesUseCase,
  createSaveContractorReceivingProfileUseCase,
} from './cargo-receiving/application/contractor-receiving-profile.use-case.js'
import { DrizzleContractorReceivingProfileRepository } from './cargo-receiving/infrastructure/drizzle-contractor-receiving-profile.repository.js'
import { createContractorReceivingProfileRoutes } from './cargo-receiving/presentation/contractor-receiving-profile.routes.js'
import { createContractorReceivingProfileListRoutes } from './cargo-receiving/presentation/contractor-receiving-profile-list.routes.js'
import {
  createGetCargoArrivalUseCase,
  createListAvailableArrivalDocumentsUseCase,
  createListCargoArrivalsUseCase,
} from './cargo-receiving/application/read-cargo-arrival.use-case.js'
import { createRegisterCargoArrivalUseCase } from './cargo-receiving/application/register-cargo-arrival.use-case.js'
import {
  createAssignCargoArrivalRouteUseCase,
  createBatchCargoArrivalStatusUseCase,
  createChangeCargoArrivalDocumentStateUseCase,
  createCloseCargoArrivalUseCase,
} from './cargo-receiving/application/separate-cargo-arrival.use-case.js'
import { DrizzleCargoArrivalReadRepository } from './cargo-receiving/infrastructure/drizzle-cargo-arrival-read.repository.js'
import { DrizzleCargoArrivalRegistrationRepository } from './cargo-receiving/infrastructure/drizzle-cargo-arrival-registration.repository.js'
import { DrizzleCargoArrivalSeparationRepository } from './cargo-receiving/infrastructure/drizzle-cargo-arrival-separation.repository.js'
import { createCargoArrivalSeparationRoutes } from './cargo-receiving/presentation/cargo-arrival-separation.routes.js'
import { createCargoArrivalRoutes } from './cargo-receiving/presentation/cargo-arrival.routes.js'
import { createCargoArrivalOccurrenceHttpRoutes } from './cargo-receiving/cargo-arrival-occurrence.composition.js'
import { createCargoPreviewHttpRoutes } from './cargo-receiving/cargo-preview.composition.js'
import { createContractorPreviewEmailHttpRoutes } from './cargo-receiving/contractor-preview-email.composition.js'
import { CARGO_ARRIVAL_CHANNEL } from './shared/cargo-arrival.constant.js'
import { extractPdfTextLayer } from './shared/pdf-text-layer.service.js'
import { createContractorContactsUseCase } from './contractor-mail/application/contractor-contacts.use-case.js'
import { createOccurrenceWatchersUseCase } from './contractor-mail/application/occurrence-watchers.use-case.js'
import { DrizzleOccurrenceWatcherRepository } from './contractor-mail/infrastructure/drizzle-occurrence-watcher.repository.js'
import { createContractorMailCredentialSecretService } from './contractor-mail/application/contractor-mail-credential-secret.service.js'
import { createContractorMailSettingsUseCase } from './contractor-mail/application/contractor-mail-settings.use-case.js'
import { createProcessInboundEmailWebhookUseCase } from './contractor-mail/application/process-inbound-email-webhook.use-case.js'
import { createSendContractorMailTestEmailUseCase } from './contractor-mail/application/send-contractor-mail-test-email.use-case.js'
import { createActorEmailRepository } from './contractor-mail/infrastructure/actor-email.repository.js'
import { DrizzleContractorMailRepository } from './contractor-mail/infrastructure/drizzle-contractor-mail.repository.js'
import { createMxLookupGateway } from './contractor-mail/infrastructure/mx-lookup.gateway.js'
import { createResendAccountGateway } from './contractor-mail/infrastructure/resend-account.gateway.js'
import { createContractorContactRoutes } from './contractor-mail/presentation/contractor-contacts.routes.js'
import { createOccurrenceWatchersRoutes } from './contractor-mail/presentation/occurrence-watchers.routes.js'
import { createContractorMailSettingsRoutes } from './contractor-mail/presentation/contractor-mail-settings.routes.js'
import { createReadAddressCorrectionMailTemplateUseCase } from './address-correction/application/read-address-correction-mail-template.use-case.js'
import { findActiveAddressCorrectionMailTemplate } from './address-correction/infrastructure/address-correction-mail-template.query.js'
import { createPublicInboundEmailRoutes } from './contractor-mail/presentation/public-inbound-email.routes.js'
import { createInviteContractorPortalUserUseCase } from './contractor-portal/application/invite-contractor-portal-user.use-case.js'
import { createContractorPortalBindingRoutes } from './contractor-portal/presentation/contractor-portal-binding.routes.js'
import { createContractorProfileRoutes } from './contractor-portal/presentation/contractor-profile.routes.js'
import { createReadContractorProfileUseCase } from './contractor-portal/application/read-contractor-profile.use-case.js'
import { createReadContractorSupportUseCase } from './contractor-portal/application/read-contractor-support.use-case.js'
import { createContractorSupportRoutes } from './contractor-portal/presentation/contractor-support.routes.js'
import { createContractorRecommendationRoutes } from './contractor-portal/presentation/contractor-recommendation.routes.js'
import {
  createReadContractorCoverageCitiesUseCase,
  createReadContractorServedRecipientsUseCase,
} from './contractor-portal/application/read-contractor-recommendations.use-case.js'
import { createContractorPortalFeaturesRoutes } from './contractor-portal/presentation/contractor-portal-features.routes.js'
import { createReadContractorPortalFeaturesUseCase } from './contractor-portal/application/read-contractor-portal-features.use-case.js'
import {
  createAskContractorAssistantUseCase,
  createListMyContractorAssistantQuestionsUseCase,
  createMarkContractorAssistantAnswerReadUseCase,
} from './contractor-portal/application/ask-contractor-assistant.use-case.js'
import { createAskContractorAssistant } from './contractor-portal/application/assistant/contractor-assistant.service.js'
import { createContractorAssistantCityCache } from './contractor-portal/application/assistant/contractor-assistant-city-cache.service.js'
import { createContractorAssistantResponder } from './contractor-portal/application/assistant/contractor-assistant-responder.service.js'
import { DrizzleContractorAssistantQuestionRepository } from './contractor-portal/infrastructure/drizzle-contractor-assistant-question.repository.js'
import { DrizzleContractorAssistantRepository } from './contractor-portal/infrastructure/drizzle-contractor-assistant.repository.js'
import { createContractorAssistantRoutes } from './contractor-portal/presentation/contractor-assistant.routes.js'
import {
  createAnswerContractorAssistantQuestionUseCase,
  createCloseContractorAssistantQuestionsUseCase,
  createListContractorAssistantQuestionsForCompanyUseCase,
} from './contractor-portal/application/assistant/contractor-assistant-question-admin.use-case.js'
import { DrizzleContractorAssistantQuestionAdminRepository } from './contractor-portal/infrastructure/drizzle-contractor-assistant-question-admin.repository.js'
import { createContractorAssistantQuestionAdminRoutes } from './contractor-portal/presentation/contractor-assistant-question-admin.routes.js'
import {
  createGetContractorPortalSettingsUseCase,
  createSaveContractorPortalSettingsUseCase,
} from './companies/application/contractor-portal-settings.use-case.js'
import { DrizzleContractorPortalSettingsRepository } from './companies/infrastructure/drizzle-contractor-portal-settings.repository.js'
import { createContractorPortalSettingsRoutes } from './companies/presentation/contractor-portal-settings.routes.js'
import { createContractorDeliveryBreakdownRoutes } from './contractor-portal/presentation/contractor-delivery-breakdown.routes.js'
import { createContractorDeliveryTimingRoutes } from './contractor-portal/presentation/contractor-delivery-timing.routes.js'
import { createContractorDeliveryRouteRoutes } from './contractor-portal/presentation/contractor-delivery-route.routes.js'
import { createReadContractorDeliveryRoutesUseCase } from './contractor-portal/application/read-contractor-delivery-routes.use-case.js'
import { createContractorDeliveryRoutes } from './contractor-portal/presentation/contractor-delivery.routes.js'
import {
  createContractorAddressChangeOfficeRoutes,
  createContractorAddressChangeRoutes,
} from './contractor-portal/presentation/contractor-address-change.routes.js'
import { createContractorAddressChangeUseCase } from './contractor-portal/application/contractor-address-change.use-case.js'
import { DrizzleContractorAddressChangeRepository } from './contractor-portal/infrastructure/drizzle-contractor-address-change.repository.js'
import { createContractorAddressChangePendingItemSource } from './pending-items/infrastructure/drizzle-contractor-address-change-pending-item.source.js'
import { createReadContractorDeliveryEventsUseCase } from './contractor-portal/application/read-contractor-delivery-events.use-case.js'
import {
  createReadContractorDeliveryProofImageUseCase,
  createReadContractorDeliveryProofsUseCase,
} from './contractor-portal/application/read-contractor-delivery-proofs.use-case.js'
import { createExportContractorProofPdfUseCase } from './contractor-portal/application/export-contractor-proof-pdf.use-case.js'
import { DrizzleContractorDeliveryProofRepository } from './contractor-portal/infrastructure/drizzle-contractor-delivery-proof.repository.js'
import { createContractorDeliveryProofRoutes } from './contractor-portal/presentation/contractor-delivery-proof.routes.js'
import {
  createListContractorProofExportsForCompanyUseCase,
  createRetryContractorProofExportsUseCase,
} from './contractor-portal/application/contractor-proof-export-admin.use-case.js'
import { createListContractorProofExportsUseCase } from './contractor-portal/application/list-contractor-proof-exports.use-case.js'
import { createReadContractorProofExportArchiveUseCase } from './contractor-portal/application/read-contractor-proof-export-archive.use-case.js'
import { createReadContractorProofExportLinkUseCase } from './contractor-portal/application/read-contractor-proof-export-link.use-case.js'
import { createPreviewContractorProofExportUseCase } from './contractor-portal/application/preview-contractor-proof-export.use-case.js'
import { createRequestContractorProofExportUseCase } from './contractor-portal/application/request-contractor-proof-export.use-case.js'
import { createRetryContractorProofExportUseCase } from './contractor-portal/application/retry-contractor-proof-export.use-case.js'
import { DrizzleContractorProofExportRepository } from './contractor-portal/infrastructure/drizzle-contractor-proof-export.repository.js'
import {
  createContractorProofExportAdminRoutes,
  createContractorProofExportRoutes,
} from './contractor-portal/presentation/contractor-proof-export.routes.js'
import { createContractorSavedProofFilters } from './contractor-portal/application/contractor-saved-proof-filters.use-case.js'
import { createContractorSavedProofFilterRoutes } from './contractor-portal/presentation/contractor-saved-proof-filters.routes.js'
import { createReadContractorDeliveryLocationUseCase } from './contractor-portal/application/read-contractor-delivery-location.use-case.js'
import { createMeClientDiagnosticsRoutes } from './trips/presentation/me-client-diagnostics.routes.js'
import { createMeLocationRoutes } from './trips/presentation/me-location.routes.js'
import { createMeProofReceiverRoutes } from './trips/presentation/me-proof-receiver.routes.js'
import { updateDriverProofReceiver } from './trips/application/update-driver-proof-receiver.use-case.js'
import { createReadLocationConsentUseCase } from './trips/application/read-location-consent.use-case.js'
import { createRecordTripLocationUseCase } from './trips/application/record-trip-location.use-case.js'
import { DrizzleTripLocationRepository } from './trips/infrastructure/drizzle-trip-location.repository.js'
import { createScheduleContractorDeliveryUseCase } from './contractor-portal/application/schedule-contractor-delivery.use-case.js'
import { createContractorExtraChargesUseCase } from './contractor-portal/application/contractor-extra-charges.use-case.js'
import { createContractorExtraChargeRoutes } from './contractor-portal/presentation/contractor-extra-charge.routes.js'
import { createReadContractorDeliveryPageUseCase } from './contractor-portal/application/read-contractor-delivery-page.use-case.js'
import { createReadContractorDeliveryBreakdownsUseCase } from './contractor-portal/application/read-contractor-delivery-breakdowns.use-case.js'
import {
  createReadContractorOccurrenceStagesUseCase,
  createReadContractorRecipientDwellUseCase,
} from './contractor-portal/application/read-contractor-delivery-timing.use-case.js'
import { createReadContractorDeliverySummaryUseCase } from './contractor-portal/application/read-contractor-delivery-summary.use-case.js'
import { createReadContractorDeliveriesUseCase } from './contractor-portal/application/read-contractor-deliveries.use-case.js'
import { DrizzleContractorPortalRepository } from './contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import { createContractorWhatsAppQueries } from './contractor-portal/application/contractor-whatsapp-query.service.js'
import { createContractorWhatsAppQueryRepository } from './contractor-portal/infrastructure/contractor-whatsapp-query.repository.js'
import { DrizzleContractorPortalBindingRepository } from './contractor-portal/infrastructure/drizzle-contractor-portal-binding.repository.js'
import { createDecideOccurrenceCaseUseCase } from './contractor-portal/application/decide-occurrence-case.use-case.js'
import { createContractorOccurrenceRoutes } from './contractor-portal/presentation/contractor-occurrence.routes.js'
import { createContractorPermissionsRoutes } from './contractor-portal/presentation/contractor-permissions.routes.js'
import {
  findContractorOccurrenceDetail,
  listContractorOccurrences,
} from './contractor-portal/infrastructure/contractor-occurrence.query.js'
import { createDeliveryClientsUseCase } from './delivery-clients/application/delivery-clients.use-case.js'
import { createDeliveryClientEmailsUseCase } from './delivery-clients/application/delivery-client-emails.use-case.js'
import { DrizzleDeliveryClientEmailRepository } from './delivery-clients/infrastructure/drizzle-delivery-client-email.repository.js'
import { createDeliveryClientEmailRoutes } from './delivery-clients/presentation/delivery-client-email.routes.js'
import { createTripStopNfeXmlUseCase } from './nfe-xml-delivery/application/trip-stop-nfe-xml.port.js'
import { DrizzleTripStopNfeXmlRepository } from './nfe-xml-delivery/infrastructure/drizzle-trip-stop-nfe-xml.repository.js'
import { createTripStopNfeXmlRoutes } from './nfe-xml-delivery/presentation/trip-stop-nfe-xml.routes.js'
import { createDeliveryClientWhatsAppUseCase } from './delivery-clients/application/delivery-client-whatsapp.use-case.js'
import { DrizzleDeliveryClientWhatsAppRepository } from './delivery-clients/infrastructure/drizzle-delivery-client-whatsapp.repository.js'
import { createDeliveryClientWhatsAppRoutes } from './delivery-clients/presentation/delivery-client-whatsapp.routes.js'
import { createDriverClientContactsUseCase } from './delivery-clients/application/driver-client-contacts.use-case.js'
import { DrizzleDriverClientContactRepository } from './delivery-clients/infrastructure/drizzle-driver-client-contacts.repository.js'
import { createMeClientContactsRoutes } from './delivery-clients/presentation/me-client-contacts.routes.js'
import { createDeliveryChargesUseCase } from './delivery-clients/application/delivery-charges.use-case.js'
import { createExtraChargeBatchesUseCase } from './delivery-clients/application/extra-charge-batches.use-case.js'
import { createOccurrenceStatementUseCase } from './delivery-clients/application/occurrence-statement.use-case.js'
import { DrizzleOccurrenceStatementRepository } from './delivery-clients/infrastructure/drizzle-occurrence-statement.repository.js'
import { createOccurrenceStatementArchiveGateway } from './delivery-clients/infrastructure/occurrence-statement-archive.gateway.js'
import { createOccurrenceStatementPdfGateway } from './delivery-clients/infrastructure/occurrence-statement-pdf.gateway.js'
import { createOccurrenceStatementRoutes } from './delivery-clients/presentation/occurrence-statement.routes.js'
import { DrizzleExtraChargeBatchRepository } from './delivery-clients/infrastructure/drizzle-extra-charge-batch.repository.js'
import { createExtraChargeBatchRoutes } from './delivery-clients/presentation/extra-charge-batch.routes.js'
import { createPublicExtraChargeBatchRoutes } from './delivery-clients/presentation/public-extra-charge-batch.routes.js'
import { createOccurrenceChargeReportUseCase } from './delivery-clients/application/occurrence-charge-report.use-case.js'
import { createSuggestDeliveryCharges } from './delivery-clients/application/suggest-delivery-charges.use-case.js'
import {
  DrizzleDeliveryChargeRepository,
  DrizzleDeliveryChargeRuleRepository,
} from './delivery-clients/infrastructure/drizzle-delivery-charge.repository.js'
import { DrizzleOccurrenceChargeReportRepository } from './delivery-clients/infrastructure/drizzle-occurrence-charge-report.repository.js'
import { createDeliveryChargeRoutes } from './delivery-clients/presentation/delivery-charge.routes.js'
import { createOccurrenceChargeReportRoutes } from './delivery-clients/presentation/occurrence-charge-report.routes.js'
import { createTripStopSchedulesUseCase } from './delivery-clients/application/trip-stop-schedule.use-case.js'
import { DrizzleTripStopScheduleRepository } from './delivery-clients/infrastructure/drizzle-trip-stop-schedule.repository.js'
import { DrizzleDeliveryClientRepository } from './delivery-clients/infrastructure/drizzle-delivery-client.repository.js'
import { createDeliveryClientRoutes } from './delivery-clients/presentation/delivery-client.routes.js'
import { createDeliveryClientReceivingChargeFlagRoutes } from './delivery-clients/presentation/delivery-client-receiving-charge-flag.routes.js'
import { DrizzleDeliveryClientReceivingChargeFlagRepository } from './delivery-clients/infrastructure/drizzle-delivery-client-receiving-charge-flag.repository.js'
import { createFreightRegionRoutes } from './freight-regions/presentation/freight-region.routes'
import { DrizzleMigrationStatusRepository } from './database/drizzle-migration-status.repository'
import { HealthService } from './health/health.service'
import { AuthenticationService } from './identity/application/authentication.service'
import { TenantContextService } from './identity/application/tenant-context.service'
import { AuthorizationService } from './identity/application/authorization.service'
import { createBootstrapFirstAdminUseCase } from './identity/application/bootstrap-first-admin.use-case'
import { createActivateInvitationUseCase } from './identity/application/activate-invitation.use-case'
import { createInviteCompanyUserUseCase } from './identity/application/invite-company-user.use-case'
import { createListCompanyUsersUseCase } from './identity/application/list-company-users.use-case'
import { createResendCompanyUserCodeUseCase } from './identity/application/resend-company-user-code.use-case'
import { createChangeCompanyUserStatusUseCase } from './identity/application/change-company-user-status.use-case'
import { createReplaceCompanyUserRolesUseCase } from './identity/application/replace-company-user-roles.use-case'
import { createRemoveCompanyUserMembershipUseCase } from './identity/application/remove-company-user-membership.use-case'
import { createUpdateCompanyUserProfileUseCase } from './identity/application/update-company-user-profile.use-case'
import { DrizzleExternalIdentityRepository } from './identity/infrastructure/drizzle-external-identity.repository'
import { DrizzleBootstrapRepository } from './identity/infrastructure/drizzle-bootstrap.repository'
import { DrizzleMembershipRepository } from './identity/infrastructure/drizzle-membership.repository'
import { DrizzleCompanyUserRepository } from './identity/infrastructure/drizzle-company-user.repository'
import { createInvitationCodeSecretService } from './identity/application/invitation-code-secret.service.js'
import { createConfirmPasswordResetUseCase } from './identity/application/confirm-password-reset.use-case'
import { createPasswordResetCodeSecretService } from './identity/application/password-reset-code.service.js'
import { createRequestPasswordResetUseCase } from './identity/application/request-password-reset.use-case'
import { DrizzlePasswordResetDeliveryOutboxRepository } from './identity/infrastructure/drizzle-password-reset-delivery-outbox.repository'
import { DrizzlePasswordResetRepository } from './identity/infrastructure/drizzle-password-reset.repository'
import { createLoginHintRoutes } from './identity/presentation/login-hint.routes'
import { createResolveLoginHintUseCase } from './identity/application/resolve-login-hint.use-case'
import {
  createLoginChallengeService,
  LOGIN_CHALLENGE_SPENT_SCOPE,
} from './identity/application/login-challenge.service'
import { deriveLoginChallengeKey } from './identity/domain/login-challenge.policy'
import { createDrizzleLoginIdentifierRepository } from './identity/infrastructure/drizzle-login-identifier.repository'
import { createPasswordResetRoutes } from './identity/presentation/password-reset.routes'
import { DrizzleInvitationDeliveryOutboxRepository } from './identity/infrastructure/drizzle-invitation-delivery-outbox.repository'
import { DrizzleInvitationRepository } from './identity/infrastructure/drizzle-invitation.repository'
import { createKeycloakAccessTokenVerifier } from './identity/infrastructure/keycloak-jwt.gateway'
import {
  createIdentityAccessGateway,
  createIdentityGroupGateway,
  createKeycloakAdminGateway,
} from './identity/infrastructure/keycloak-admin.gateway'
import { createBootstrapRoutes } from './identity/presentation/bootstrap.routes'
import { createUserActivationRoutes } from './identity/presentation/user-activation.routes'
import { createBackfillIdentityDocumentsUseCase } from './identity/application/backfill-identity-documents.use-case'
import { createReconcileCompanyUsersUseCase } from './identity/application/reconcile-company-users.use-case'
import { createListRolePermissionsUseCase } from './identity/application/list-role-permissions.use-case'
import { createAssignCompanyUserRolesUseCase } from './identity/application/assign-company-user-roles.use-case'
import { createManageCompanyGroupsUseCase } from './identity/application/manage-company-groups.use-case'
import { createManageDirectPermissionsUseCase } from './identity/application/manage-direct-permissions.use-case'
import { DrizzleCompanyGroupRepository } from './identity/infrastructure/drizzle-company-group.repository'
import { createDrizzleGroupAudit } from './identity/infrastructure/drizzle-group-audit.gateway'
import { createCompanyGroupRoutes } from './identity/presentation/company-group.routes'
import { createUserPictureUseCase } from './identity/application/user-picture.use-case.js'
import { createUserPictureRoutes } from './identity/presentation/user-picture.routes.js'
import { createMePictureRoutes } from './identity/presentation/me-picture.routes.js'
import { DrizzleUserPictureRepository } from './identity/infrastructure/drizzle-user-picture.repository.js'
import { createWhiteLogoCache } from './occurrence-conversation/infrastructure/white-logo.gateway.js'
import { createPublicMailAssetRoutes } from './occurrence-conversation/presentation/public-mail-assets.routes.js'
import { createPublicUserPictureRoutes } from './identity/presentation/public-user-picture.routes.js'
import { createPublicUserPictureUseCase } from './identity/application/user-picture.use-case.js'
import { createFillProfilesFromRealmUseCase } from './identity/application/fill-profiles-from-realm.use-case.js'
import { createSynchronizeIdentitiesUseCase } from './identity/application/synchronize-identities.use-case'
import { createRevealCompanyUsersUseCase } from './identity/application/reveal-company-users.use-case'
import { createAdoptRealmFieldsUseCase } from './identity/application/adopt-realm-fields.use-case'
import { createManageCompanyUserIdentifiersUseCase } from './identity/application/manage-company-user-identifiers.use-case'
import { createSendTemplateTestUseCase } from './notification/application/send-template-test.use-case'
import { createNotificationTemplateTestRoutes } from './notification/presentation/notification-template-test.routes'
import { createSetCompanyUserPasswordUseCase } from './identity/application/set-company-user-password.use-case'
import { createActivateCompanyUserUseCase } from './identity/application/activate-company-user.use-case'
import { createUserAdministrationRoutes } from './identity/presentation/user-administration.routes'
import { createRouter, type RegisteredAnonymousRoute } from './http/router.service'
import { createGetNfeDistributionStatusUseCase } from './nfe-imports/application/get-nfe-distribution-status.use-case'
import { createGetNfeImportUseCase } from './nfe-imports/application/get-nfe-import.use-case'
import { createListNfeImportsUseCase } from './nfe-imports/application/list-nfe-imports.use-case'
import { createPreviewNfeImportReprocessUseCase } from './nfe-imports/application/preview-nfe-import-reprocess.use-case'
import { createReprocessNfeImportUseCase } from './nfe-imports/application/reprocess-nfe-import.use-case'
import { createRequestNfeImportUseCase } from './nfe-imports/application/request-nfe-import.use-case'
import { createGetLastJobRunUseCase } from './nfe-imports/application/get-last-job-run.use-case.js'
import { DrizzleNfeDistributionStatusRepository } from './nfe-imports/infrastructure/drizzle-nfe-distribution-status.repository'
import { DrizzleNfeImportRepository } from './nfe-imports/infrastructure/drizzle-nfe-import.repository'
import { createGetAccessKeyLookupUseCase } from './nfe-access-key-lookups/application/get-access-key-lookup.use-case.js'
import { createRequestAccessKeyLookupUseCase } from './nfe-access-key-lookups/application/request-access-key-lookup.use-case.js'
import { DrizzleNfeAccessKeyLookupRepository } from './nfe-access-key-lookups/infrastructure/drizzle-nfe-access-key-lookup.repository.js'
import { createNfeAccessKeyLookupRoutes } from './nfe-access-key-lookups/presentation/nfe-access-key-lookups.routes.js'
import { createNfeImportRoutes } from './nfe-imports/presentation/nfe-imports.routes'
import { DrizzleNfeDocumentRepository } from './nfe-documents/infrastructure/drizzle-nfe-document.repository'
import { DrizzleNfeDocumentEventRepository } from './nfe-documents/infrastructure/drizzle-nfe-document-event.repository'
import { createListNfeDocumentEvents } from './nfe-documents/application/list-nfe-document-events.use-case'
import { createNfeDocumentRoutes } from './nfe-documents/presentation/nfe-documents.routes'
import { createReadCorrectionLetterUseCase } from './nfe-correction-letters/application/read-correction-letter.use-case.js'
import { createCorrectionLetterXmlReaderGateway } from './nfe-correction-letters/infrastructure/correction-letter-xml-reader.gateway.js'
import {
  createDrizzleCorrectionLetterSource,
  loadCorrectionLetterBadgesByAccessKey,
} from './nfe-correction-letters/infrastructure/drizzle-nfe-correction-letter.query.js'
import { createDaccePdfGateway } from './nfe-correction-letters/infrastructure/dacce-pdf.gateway.js'
import { createNfeCorrectionLetterRoutes } from './nfe-correction-letters/presentation/nfe-correction-letter.routes.js'
import { createCheckAccessKeysUseCase } from './nfe-documents/application/check-access-keys.use-case.js'
import { DrizzleNfeDocumentAccessKeyCheckRepository } from './nfe-documents/infrastructure/drizzle-nfe-document-access-key-check.repository.js'
import { createNfeDocumentAccessKeyCheckRoutes } from './nfe-documents/presentation/nfe-document-access-key-checks.routes.js'
import { createListPackageBoxes } from './nfe-documents/application/list-package-boxes.use-case'
import { createExportPendingPackageBoxes } from './nfe-documents/application/export-pending-package-boxes.use-case'
import { createListPackageBoxSiblings } from './nfe-documents/application/list-package-box-siblings.use-case'
import { createMeasurePackageBox } from './nfe-documents/application/measure-package-box.use-case'
import { createRecordPackageBoxUnit } from './nfe-documents/application/record-package-box-unit.use-case'
import { DrizzlePackageBoxUnitRepository } from './nfe-documents/infrastructure/drizzle-package-box-unit.repository'
import { createReplicatePackageBoxMeasurement } from './nfe-documents/application/replicate-package-box-measurement.use-case'
import { createListPackageBoxMeasurements } from './nfe-documents/application/list-package-box-measurements.use-case'
import { DrizzlePackageBoxRepository } from './nfe-documents/infrastructure/drizzle-package-box.repository'
import { DrizzleCameraMeasurementSettingsRepository } from './nfe-documents/infrastructure/drizzle-camera-measurement-settings.repository'
import { DrizzlePackageBoxMeasurementExportRepository } from './nfe-documents/infrastructure/drizzle-package-box-measurement-export.repository'
import { createPackageBoxRoutes } from './nfe-documents/presentation/package-box.routes'
import { createPackageBoxMeasurementExportRoutes } from './nfe-documents/presentation/package-box-measurement-export.routes'
import { createOperationsUseCase } from './operations/application/operations.use-case'
import { createSentMessagesUseCase } from './operations/application/sent-messages.use-case.js'
import { createDrizzleSentMessagesSources } from './operations/infrastructure/drizzle-sent-messages.sources.js'
import { DrizzleOperationsRepository } from './operations/infrastructure/drizzle-operations.repository'
import { createOperationsRoutes } from './operations/presentation/operations.routes'
import { createGetViewPreferencesUseCase } from './view-preferences/application/get-view-preferences.use-case'
import { createSaveViewPreferencesUseCase } from './view-preferences/application/save-view-preferences.use-case'
import { DrizzleViewPreferencesRepository } from './view-preferences/infrastructure/drizzle-view-preferences.repository'
import { createViewPreferencesRoutes } from './view-preferences/presentation/view-preferences.routes'
import type { ApiEnvironment, ApiLogger } from './shared/api.types'
import {
  createShutdownHandler,
  registerShutdownSignals,
  startApiServer,
} from './server/server.service'
import {
  buildNfeImportSourceObjectKey,
  createNfeStorageGatewayFromEnvironment,
  type NfeStorageGateway,
} from './storage/infrastructure/nfe-storage-gateway'
import { DrizzleStoredObjectRepository } from './storage/infrastructure/drizzle-stored-object.repository'
import { createErrorTracker } from './observability/sentry.service'
import { NOTIFICATION_DEFAULT_LOCALE } from './notification/notification.constant.js'
import { createAutomaticManifestNotifier } from './mdfe-manifests/infrastructure/automatic-manifest-notifier.gateway.js'
import type { AutomaticManifestNotifierPort } from './mdfe-manifests/application/issue-trip-manifest-automatically.use-case.js'
import {
  renderStandardEmail,
  type StandardEmailTemplate,
} from '@adatechnology/notification-contracts'
import type { NotificationModule } from '@adatechnology/notification-module'
import { createApiNotificationModule } from './notification/infrastructure/notification-module.factory.js'
import { NOTIFICATION_ROUTES_BASE_PATH } from './notification/notification.constant.js'
import { buildNotificationRabbitMqTopology } from './notification/infrastructure/notification-rabbitmq-topology.js'
import { createLazyRabbitMqNotificationQueue } from './notification/infrastructure/rabbitmq-notification-queue.adapter.js'
import { createNotificationAuthResolver } from './notification/presentation/notification-auth.resolver.js'
import { createNotificationHttpRouter } from './notification/presentation/notification-http.router.js'
import { createApiUserModule } from './user/infrastructure/user-module.factory.js'
import {
  createUserHttpRouter,
  USER_ROUTES_BASE_PATH,
} from './user/presentation/user-http.router.js'
import {
  AGGREGATE_PORTAL_ROUTES_BASE_PATH,
  createAggregatePortalHttpRouter,
} from './user/presentation/aggregate-portal.router.js'
import { createAggregatePortalUseCase } from './fleet/application/aggregate-portal.use-case.js'
import { createDrizzleAggregatePortalRepository } from './fleet/infrastructure/drizzle-aggregate-portal.repository.js'
import { createAggregateDocumentUseCase } from './fleet/application/aggregate-document.use-case.js'
import { createAggregateDocumentReviewUseCase } from './fleet/application/aggregate-document-review.use-case.js'
import { createDrizzleAggregateDocumentRepository } from './fleet/infrastructure/drizzle-aggregate-document.repository.js'
import { createAggregateDocumentTextGateway } from './fleet/infrastructure/aggregate-document-text.gateway.js'
import { createHttpAggregateDocumentOcrGateway } from './fleet/infrastructure/http-aggregate-document-ocr.gateway.js'
import { createAggregateDocumentReviewRoutes } from './fleet/presentation/aggregate-document-review.routes.js'
import { createAggregateApplicationAttachmentReviewRoutes } from './fleet/presentation/aggregate-application-attachment-review.routes.js'
import { createAggregateApplicationAttachmentReviewUseCase } from './fleet/application/aggregate-application-attachment-review.use-case.js'
import { createDrizzleAggregateApplicationAttachmentReviewRepository } from './fleet/infrastructure/drizzle-aggregate-application-attachment-review.repository.js'
import { startFieldTrip } from './trips/application/start-field-trip.use-case.js'
import { listDriverOnRoadTripIds } from './trips/infrastructure/driver-on-road-trips.query.js'

const API_PROJECT_NAME = 'transportada-api'
const API_VERSION = '0.1.0'

type NoAttachmentOccurrenceMailInput = {
  readonly appBaseUrl: ApiEnvironment['appBaseUrl']
  readonly contractorMailSandbox: ApiEnvironment['contractorMailSandbox']
  readonly database: ReturnType<typeof createDatabaseProvider>['db']
  readonly envelopeKeyRing: Parameters<typeof createSecretEnvelopeProvider>[0]
  readonly idempotencyHmacKey: Uint8Array
  readonly logger: ReturnType<typeof createApiLogger>
}

/**
 * Spec 183 T802: o caso de uso do aviso automático à contratante, montado uma vez e compartilhado
 * pelo gancho dos registros de ocorrência e pela rota do robô da varredura (spec 248 T4.4b).
 * O aviso não leva anexo, então a storage dele recusa qualquer uso.
 */
function buildSendAutomaticOccurrenceMailUseCase(
  input: NoAttachmentOccurrenceMailInput,
): ReturnType<typeof createSendAutomaticOccurrenceMailUseCase> {
  /**
   * Spec 318: a contratante com canal de grupo recebe o aviso no grupo do WhatsApp, pelo Evolution da empresa, no
   * ritmo do número (spec 289) e marcando o número configurado.
   */
  const groupSender = createEvolutionDocumentSender({
    pacer: createEvolutionSendPacer({
      claimSlot: createDrizzleEvolutionSendSlotClaimer(input.database),
      maxWaitMs: 60_000,
    }),
    repository: new DrizzleWhatsAppEvolutionRepository(input.database),
    secrets: createWhatsAppEvolutionSecretService({
      envelopeProvider: createSecretEnvelopeProvider(input.envelopeKeyRing),
    }),
  })
  return createSendAutomaticOccurrenceMailUseCase({
    group: createContractorOccurrenceGroupRepository({
      database: input.database,
      send: ({ body, companyId, groupJid, mentionNumber }) =>
        groupSender.sendText({ body, companyId, mentionNumber, number: groupJid }),
    }),
    /** Spec 324: o botão "Avisar a contratante" reserva aqui, e o automático pergunta se o botão já avisou. */
    manualNotice: createContractorManualNoticeRepository({ database: input.database }),
    reader: createAutomaticOccurrenceMailReader(input.database),
    sendMail: buildNoAttachmentOccurrenceMail(input),
  })
}

/**
 * Spec 292 T7: o "Reenviar o pedido à contratante" (spec 248 RF6) que o "pedir boleto de novo" do grupo usa. Também
 * não leva anexo: o pedido volta com o texto fixo e o pedido original embaixo.
 */
function buildGroupBoletoResendUseCase(input: NoAttachmentOccurrenceMailInput) {
  return createResendContractorReplyRequestUseCase({
    reader: createDrizzleContractorReplyResendReader(input.database),
    sendMail: buildNoAttachmentOccurrenceMail(input),
  })
}

function buildNoAttachmentOccurrenceMail(input: NoAttachmentOccurrenceMailInput) {
  const noAttachmentStorage = () => Promise.reject(new Error('AUTOMATIC_MAIL_HAS_NO_ATTACHMENT'))
  return createSendOccurrenceMailUseCase({
    ...(input.appBaseUrl === undefined ? {} : { appBaseUrl: input.appBaseUrl }),
    ...(input.contractorMailSandbox === undefined
      ? {}
      : { contractorMailSandbox: input.contractorMailSandbox }),
    fingerprintService: createIdempotencyFingerprintService({ key: input.idempotencyHmacKey }),
    logger: input.logger,
    secretService: createContractorMailCredentialSecretService({
      envelopeProvider: createSecretEnvelopeProvider(input.envelopeKeyRing),
    }),
    storage: {
      createSignedDownload: noAttachmentStorage,
      createSignedUpload: noAttachmentStorage,
      getObjectStream: noAttachmentStorage,
      deleteObject: noAttachmentStorage,
      headObject: noAttachmentStorage,
      storeObject: noAttachmentStorage,
    },
    unitOfWork: new DrizzleOccurrenceMailRepository(input.database),
  })
}

/** Anuncia a ocorrência que acabou de ser gravada e devolve o registro intacto (T802). */
async function announcingOccurrence<TOccurrence extends { readonly id: string }>(
  hook: AutomaticOccurrenceMailHook,
  companyId: string,
  registration: Promise<TOccurrence>,
): Promise<TOccurrence> {
  const occurrence = await registration
  hook.announce({ companyId, occurrenceIds: [occurrence.id] })
  return occurrence
}

export function bootstrap(): Bun.Server<undefined> {
  const config = parseEnvironment(process.env)
  const logger = createApiLogger(config)
  const errorTracker = createErrorTracker({
    configuration: {
      dsn: config.sentryDsn,
      environment: config.sentryEnvironment,
      release: `${API_PROJECT_NAME}@${API_VERSION}`,
    },
  })
  const identityGateway = createKeycloakAccessTokenVerifier(config.keycloak)
  const database = createDatabaseProvider({ pool: config.databasePool, url: config.databaseUrl })
  const sendAutomaticOccurrenceMail = buildSendAutomaticOccurrenceMailUseCase({
    appBaseUrl: config.appBaseUrl,
    contractorMailSandbox: config.contractorMailSandbox,
    database: database.db,
    envelopeKeyRing: config.cryptography.envelopeKeyRing,
    idempotencyHmacKey: config.cryptography.idempotencyHmacKey,
    logger,
  })
  /** Spec 292 T7: "pedir boleto de novo" no grupo, pelo mesmo reenvio do painel. */
  const groupBoletoResendUseCase = buildGroupBoletoResendUseCase({
    appBaseUrl: config.appBaseUrl,
    contractorMailSandbox: config.contractorMailSandbox,
    database: database.db,
    envelopeKeyRing: config.cryptography.envelopeKeyRing,
    idempotencyHmacKey: config.cryptography.idempotencyHmacKey,
    logger,
  })
  const whatsappGroupBoletoResend = createGroupBoletoResendPorts({
    database: database.db,
    logger,
    resend: (input) => groupBoletoResendUseCase.resend(input),
  })
  /** Spec 349 T6: "enviar xml" ao cliente pelo bot, pelos mesmos casos de uso do app (viagem atual, canal whatsapp). */
  const nfeXmlCurrentTrips = new DrizzleCurrentDriverTripRepository(database.db, logger)
  const nfeXmlFindCurrentTripId = async (input: {
    readonly companyId: string
    readonly driverId: string
  }) => (await nfeXmlCurrentTrips.readCurrent(input))?.tripId ?? null
  const whatsappGroupNfeXml = createGroupNfeXmlPorts({
    database: database.db,
    findCurrentTripId: nfeXmlFindCurrentTripId,
    logger,
    readState: createReadNfeXmlDeliveryStateUseCase({
      clock: () => new Date(),
      findCurrentTripId: nfeXmlFindCurrentTripId,
      unitOfWork: createDrizzleNfeXmlDeliveryUnitOfWork(database.db),
    }),
    send: createSendNfeXmlToClientUseCase({
      clock: () => new Date(),
      findCurrentTripId: nfeXmlFindCurrentTripId,
      newId: () => crypto.randomUUID(),
      unitOfWork: createDrizzleNfeXmlDeliveryUnitOfWork(database.db),
    }),
  })
  const automaticOccurrenceMail = createAutomaticOccurrenceMailHook({
    logger,
    useCase: sendAutomaticOccurrenceMail,
  })
  const authentication = new AuthenticationService({
    repository: new DrizzleExternalIdentityRepository(database.db),
    serviceClientIds: config.serviceClientIds,
    verifier: identityGateway,
  })
  const healthService = new HealthService({
    database,
    identityReadiness: identityGateway,
    migrationStatus: new DrizzleMigrationStatusRepository({ database: database.db }),
    /** Instância própria, como as demais do `bootstrap`: só o `health()` dela é usado. */
    storage: createNfeStorageGatewayFromEnvironment({
      environment: process.env,
      finalBucket: resolveStorageBucket(process.env),
      stagingBucket: resolveStorageBucket(process.env),
    }),
    /**
     * Spec 078: a revisão publicada, para o descompasso entre API e bundle deixar de ser mudo.
     * Ausente vira `unknown` no próprio serviço — nunca campo que some do corpo.
     */
    ...(process.env.DEPLOYED_REVISION === undefined
      ? {}
      : { revision: process.env.DEPLOYED_REVISION }),
  })
  const messaging = config.messaging
  const notificationQueue =
    messaging === undefined
      ? undefined
      : createLazyRabbitMqNotificationQueue({
          connect: () =>
            createRabbitMqProvider({
              connection: messaging.url,
              topology: buildNotificationRabbitMqTopology({ queuePrefix: messaging.queuePrefix }),
            }),
          logger,
        })
  /**
   * Sem broker não há quem resolva: pedir sugestão responderia `202` para uma fila que ninguém
   * consome, e a proposta ficaria `queued` para sempre. A rota não sobe, e é honesto — melhor
   * `404` no caminho que não existe do que uma promessa que nunca se cumpre (ADR-0044 §7).
   */
  const routeOptimizationQueue =
    messaging === undefined
      ? undefined
      : createLazyRabbitMqRouteOptimizationQueue({
          connect: () =>
            createRabbitMqProvider({
              connection: messaging.url,
              topology: buildRouteOptimizationTopology({ queuePrefix: messaging.queuePrefix }),
            }),
        })
  if (routeOptimizationQueue === undefined) {
    logger.warn('routing.queue.not_configured')
  }

  if (notificationQueue === undefined) {
    // Sem broker o módulo usa a fila em memória dele: nada consome, e a entrega some no restart.
    logger.warn('notification.queue.not_configured')
  }
  /**
   * Spec 062 T004 — **um caminho de envio, não dois**: quem manda WhatsApp é o módulo de notificação,
   * como já é com e-mail. O driver é registrado sempre, e é ele que descobre a cada envio se a
   * instalação tem canal — a credencial mora no banco, por empresa, e ler isso no boot deixaria
   * token rotacionado e canal desligado esperando um restart.
   *
   * Registrar sempre não força ninguém a receber por WhatsApp: o fan-out cruza os canais disponíveis
   * com a **preferência** do destinatário, e quem não pediu WhatsApp continua recebendo por e-mail.
   */
  const whatsappChannelRepository = new DrizzleWhatsAppChannelRepository(database.db)
  const whatsappDriver = createWhatsAppNotificationDriver({
    buildChannel: (channel) =>
      createMetaWhatsAppSendingChannel({
        accessToken: channel.accessToken,
        apiVersion: config.whatsapp.apiVersion,
        baseUrl: config.whatsapp.baseUrl,
        phoneNumberId: channel.phoneNumberId,
      }),
    logger,
    repository: whatsappChannelRepository,
    secretService: createWhatsAppChannelSecretService({
      envelopeProvider: createSecretEnvelopeProvider(config.cryptography.envelopeKeyRing),
    }),
  })
  const notifications = createApiNotificationModule({
    config,
    db: database.db,
    ...(notificationQueue === undefined ? {} : { queue: notificationQueue }),
    whatsappDriver,
  })
  /**
   * Spec 275: o aviso interno da ocorrência que o motorista registra numa nota — app e WhatsApp, sempre, para os
   * responsáveis (267/271) e quem despachou. Reverte o "sem notificador" da 079.
   */
  const driverOccurrenceEmailSettings = new DrizzleDriverOccurrenceEmailSettingsRepository(
    database.db,
  )
  const driverOccurrenceNotifier = createDriverOccurrenceNotifier({
    emailSettings: driverOccurrenceEmailSettings,
    logger,
    reader: createDriverOccurrenceNotificationReader(database.db),
    send: (params) =>
      notifications.useCases.sendNotification.execute({
        ...params,
        locale: NOTIFICATION_DEFAULT_LOCALE,
      } as never),
  })
  const automaticManifestNotifier = createAutomaticManifestNotifier({
    database: database.db,
    logger,
    send: (params) =>
      notifications.useCases.sendNotification.execute({
        ...params,
        locale: NOTIFICATION_DEFAULT_LOCALE,
      }),
  })
  const tenantContext = new TenantContextService({
    repository: new DrizzleMembershipRepository(database.db),
  })
  /**
   * Spec 144 T015 — as mesmas dependências compostas de `createMeTripRoutes` (`resolveDriverId`,
   * `reportDocumentDelivery`/`reportDocumentReturn`, `registerDriverOccurrence`), montadas aqui
   * também porque o hook do WhatsApp (abaixo) nasce antes das instâncias de `me-trip` mais adiante
   * neste arquivo. Nenhum caminho paralelo: o motorista pelo WhatsApp grava pelo mesmo repositório.
   */
  const whatsappDriverTripRepository = new DrizzleCurrentDriverTripRepository(database.db, logger)
  const whatsappDriverScoreRepository = new DrizzleDriverScoreRepository(database.db)
  /** Spec 299: o lembrete ao motorista só existe com a chave global; desligada, nenhuma unidade de trabalho recebe o runtime. */
  const driverStopReminders = config.driverRemindersEnabled
    ? createDriverStopReminderRuntime({
        database: database.db,
        logger,
        readDepot: (input) => createRouteDepotQuery(database.db).readDepot(input),
        routing:
          config.routingMatrixUrl === undefined
            ? undefined
            : createOsrmRouteGeometryGateway({ baseUrl: config.routingMatrixUrl }),
      })
    : undefined
  const whatsappDriverFieldReports = new DrizzleDriverFieldReportUnitOfWork(
    database.db,
    resolveStorageBucket(process.env),
    logger,
    driverStopReminders,
  )
  const whatsappDeliveryProofRepository = new DrizzleDeliveryProofRepository(
    database.db,
    resolveStorageBucket(process.env),
  )
  /**
   * Spec 179 T203 (RF2b): o WhatsApp não sobe anexo (texto puro), mas `registerDriverOccurrence` é a
   * MESMA função de `me-trip` — o port exige `findConfirmedUpload` de qualquer chamador. Instância
   * própria pelo mesmo motivo de `whatsappFieldReportGuardTransaction` logo abaixo: este bloco vive
   * em `bootstrap()`, antes de `occurrenceUploadRepository` nascer em `createApplicationRoutes`.
   */
  const whatsappOccurrenceUploadRepository = new DrizzleOccurrenceUploadRepository(database.db)
  /**
   * Spec 161 T16: a mesma reserva/liquidação de chave que `fieldReportGuardTransaction`
   * (`createApplicationRoutes`) monta para a rota HTTP — instância própria porque este bloco vive
   * em `bootstrap()`, escopo diferente. A idempotência do WhatsApp (sha256 do arquivo) usa a mesma
   * tabela `trip_field_reports`, só a chave muda.
   */
  const whatsappFieldReportGuardTransaction = {
    claim: (input: Parameters<DriverFieldReportTransactionPort['claim']>[0]) =>
      whatsappDriverFieldReports.execute((transaction) => transaction.claim(input)),
    settle: (input: Parameters<DriverFieldReportTransactionPort['settle']>[0]) =>
      whatsappDriverFieldReports.execute((transaction) => transaction.settle(input)),
  }
  /** Spec 196 T3.6: o ponto que o motorista manda no WhatsApp espera o toque seguinte, só em memória. */
  const whatsappSharedLocations = createInMemoryWhatsAppSharedLocationStore({
    clock: () => new Date(),
  })
  /** Spec 286 T8: as falas do bot saem do grafo raiz publicado (editor de fluxos), a cada mensagem. */
  const whatsappBotSpeech = createGraphBotSpeech({
    onReadError: (error) => logger.warn('whatsapp.bot_speech.read_failed', { error }),
    repository: new FlowGraphRepository(database.db as never),
    rootFlowKey: WHATSAPP_ROOT_FLOW_GRAPH_KEY,
  })
  /**
   * O registro de ocorrência dos dois WhatsApp do motorista (o chat da Meta e o grupo no Evolution,
   * spec 292): a mesma `registerDriverOccurrence` do app, e depois do commit o aviso automático do tipo.
   */
  const registerWhatsAppDriverOccurrence = async (
    input: Parameters<DriverFlowActionDependencies['registerOccurrence']>[0],
  ) => {
    const occurrence = await registerDriverOccurrence({
      ...input,
      channel: TRIP_FIELD_CHANNELS.whatsapp,
      repository: {
        findConfirmedUpload: (query) =>
          whatsappOccurrenceUploadRepository.findConfirmedUpload(query),
        findOccurrenceType: (query) => findOccurrenceType(database.db, query),
        /** Spec 246 (RF6): a exceção do tipo vale no WhatsApp como em qualquer canal. */
        findOccurrenceTypeOverrides: (query) =>
          new DrizzleOccurrenceAttachmentOverridesRepository(database.db).listOverridesForTypes({
            companyId: query.companyId,
            occurrenceTypeIds: [query.occurrenceTypeId],
          }),
        findReachableDocument: (query) => findDriverReachableDocument(database.db, query),
        listDocumentProducts: (query) => listDocumentProducts(database.db, query),
      },
      notifier: driverOccurrenceNotifier,
      unitOfWork: whatsappDriverFieldReports,
    })
    /** Spec 183 T802: depois do commit, o aviso automático do tipo (se ligado). */
    automaticOccurrenceMail.announce({
      companyId: input.companyId,
      occurrenceIds: [occurrence.id],
    })
    return occurrence
  }
  /** O bucket privado do WhatsApp: fotos da entrega em preparo (spec 293 T15), notas e NFS-e (spec 144). */
  const whatsappStorageBucket = resolveStorageBucket(process.env)
  const whatsappStorageGateway = createNfeStorageGatewayFromEnvironment({
    environment: process.env,
    finalBucket: whatsappStorageBucket,
    stagingBucket: whatsappStorageBucket,
  })
  /**
   * Spec 293 T11: as funções do app que os eventos do motorista pelo WhatsApp chamam — as mesmas das
   * rotas `/me`, com `channel: 'whatsapp'`. O grupo (Evolution) e a conversa individual (Meta) passam
   * pela camada `whatsapp-driver-events.service.ts` sobre estas portas; nenhum caminho paralelo.
   */
  const whatsappDriverEventPorts = {
    registerOccurrence: registerWhatsAppDriverOccurrence,
    reportArrival: (input) =>
      reportStopArrival({
        ...input,
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        now: new Date(),
        unitOfWork: whatsappDriverFieldReports,
      }),
    reportDelivery: (input) =>
      reportDocumentDelivery({
        ...input,
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        now: new Date(),
        resolveProofSettings: (settings) =>
          whatsappDeliveryProofRepository.resolveProofFieldSettings(settings),
        unitOfWork: whatsappDriverFieldReports,
      }),
    reportDeparture: (input) =>
      reportStopDeparture({
        ...input,
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        now: new Date(),
        unitOfWork: whatsappDriverFieldReports,
      }),
    reportReturn: (input) =>
      reportDocumentReturn({
        ...input,
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        now: new Date(),
        unitOfWork: whatsappDriverFieldReports,
      }),
  } satisfies WhatsAppDriverEventPorts
  /**
   * Spec 293 T15: a entrega em preparo pelo WhatsApp (grupo e individual): as provas que a configuração
   * do comprovante exige chegam antes da baixa; depois dela viram comprovante pelo mesmo
   * `attachDeliveryProof` do app, no canal `whatsapp`.
   */
  /**
   * Spec 294 RF19: a baixa do atendente pelo WhatsApp usa as MESMAS funções das rotas `field-delivery` e
   * `field-proof` do escritório (autoria `office`, em nome do motorista da viagem).
   */
  const whatsappOfficeProofAttachment = {
    newObjectId: () => crypto.randomUUID(),
    newProofId: () => crypto.randomUUID(),
    resolveSettings: (settings: { readonly companyId: string; readonly documentId: string }) =>
      whatsappDeliveryProofRepository.resolveProofFieldSettings(settings),
    // O WhatsApp não colhe o documento de quem recebeu: nada a selar.
    sealDocument: () => Promise.reject(new Error('whatsapp proofs carry no receiver document')),
    storage: createDeliveryProofStorage({
      bucket: whatsappStorageBucket,
      storage: whatsappStorageGateway,
    }),
  }
  const whatsappOfficeDelivery = createWhatsAppOfficeDelivery({
    attachProof: (input) =>
      reportFieldProof({
        actorUserId: input.actorUserId,
        attachment: whatsappOfficeProofAttachment,
        companyId: input.companyId,
        documentId: input.documentId,
        idempotencyKey: input.idempotencyKey,
        kind: input.kind,
        officeAudit: input.officeAudit,
        target: input.target,
        unitOfWork: whatsappDriverFieldReports,
        upload: input.proof,
      }),
    database: database.db,
    reportDelivery: (input) =>
      reportDocumentDelivery({
        ...input,
        location: null,
        now: input.deliveredAt,
        proof: { ...whatsappOfficeProofAttachment, upload: input.proof },
        recordedAt: new Date(),
        resolveProofSettings: (settings) =>
          whatsappDeliveryProofRepository.resolveProofFieldSettings(settings),
        unitOfWork: whatsappDriverFieldReports,
      }),
    targets: new DrizzleFieldTripTargetRepository(database.db),
  })
  const whatsappDriverProofAttacher = createWhatsAppPreparationProofAttacher({
    bucket: whatsappStorageBucket,
    logger,
    repository: whatsappDeliveryProofRepository,
    storage: whatsappStorageGateway,
  })
  /** Spec 294 RF25: as paradas da viagem do motorista, para a pergunta de fora de ordem citar nota e cliente. */
  const listWhatsAppDriverStops = async (input: {
    readonly companyId: string
    readonly driverId: string
  }) =>
    placeStops(database.db, {
      companyId: input.companyId,
      logger,
      stops: flattenTripStopsWithUniqueSequence(
        await whatsappDriverTripRepository.listActiveTrips(input),
      ),
    })
  const whatsappPreparationMedia = createWhatsAppDeliveryPreparationMedia({
    bucket: whatsappStorageBucket,
    storage: whatsappStorageGateway,
  })
  const whatsappDeliveryPreparations = createWhatsAppDeliveryPreparations({
    describeDocument: createDeliveryConfirmNoteReader({
      database: database.db,
      listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    }),
    findCanhotoByHash: (input) => whatsappDeliveryProofRepository.findCanhotoByHash(input),
    listStops: listWhatsAppDriverStops,
    attachProof: (input) =>
      input.attendant === true
        ? whatsappOfficeDelivery.attachProof(input)
        : whatsappDriverProofAttacher(input),
    deliver: (input) =>
      input.attendant === true
        ? whatsappOfficeDelivery.deliver(input)
        : deliverWhatsAppDriverDocument(whatsappDriverEventPorts, input),
    describeResult: ({ channel, companyId, documentNumber, result, stopSequence }) =>
      renderBotSpeechLine({
        companyId,
        line: describeWhatsAppDriverEventResult(result, {
          documentNumber,
          kind: channel === 'group' ? 'group' : 'driver',
          ...(stopSequence === undefined ? {} : { stopSequence }),
        }),
        speech: whatsappBotSpeech,
      }),
    logger,
    media: whatsappPreparationMedia,
    repository: createDrizzleWhatsAppDeliveryPreparationRepository(database.db),
    resolveSettings: (query) => whatsappDeliveryProofRepository.resolveProofFieldSettings(query),
  })
  /**
   * Spec 293 T15: a ocorrência em coleta (grupo e individual): o tipo que pede foto, número do documento
   * do cliente ou valor pago colhe o que falta antes do registro, em vez de recusar.
   */
  const whatsappOccurrenceDrafts = createWhatsAppOccurrenceDrafts({
    describeResult: ({ channel, companyId, documentNumber, result }) =>
      renderBotSpeechLine({
        companyId,
        line: describeWhatsAppDriverEventResult(result, {
          documentNumber,
          kind: channel === 'group' ? 'group' : 'driver',
        }),
        speech: whatsappBotSpeech,
      }),
    logger,
    register: (input) => registerWhatsAppDriverOccurrenceEvent(whatsappDriverEventPorts, input),
    repository: createDrizzleWhatsAppOccurrenceDraftRepository(database.db),
    resolveRequirements: createWhatsAppOccurrenceRequirementsReader(database.db),
    storePhoto: createWhatsAppOccurrencePhotoStore({
      bucket: whatsappStorageBucket,
      database: database.db,
      storage: whatsappStorageGateway,
      uploads: whatsappOccurrenceUploadRepository,
    }),
  })
  /** O que o motorista manda sem dizer para quê vai para a coleta certa (ocorrência ou entrega). */
  /**
   * Spec 294 T4.8 (RF23): a foto sem entrega em preparo é lida pelo OCR local do worker (a mesma rota interna e o mesmo token
   * do áudio do bot). Sem `WORKER_INTERNAL_URL`/token, ou com `CANHOTO_OCR_ENABLED=false` (padrão em produção), não existe.
   */
  const whatsappCanhotoQuestions = createDrizzleWhatsAppCanhotoQuestionRepository(database.db)
  /** Spec 294 S5: a pergunta do canhoto vence em 30 min e a foto sai do bucket — também com o OCR desligado depois. */
  startCanhotoQuestionExpiryWatcher({
    logger,
    media: whatsappPreparationMedia,
    questions: whatsappCanhotoQuestions,
  })
  const canhotoReaderConfig = isCanhotoOcrEnabled(process.env)
    ? readWorkerBotAudioTranscriberConfig(process.env)
    : undefined
  /**
   * Sem o OCR (produção) o reconhecimento existe sem leitor: a foto da parada em que o motorista chegou baixa a nota dela
   * sem pedir o @ do bot nem perguntar nada; qualquer outra foto segue calada.
   */
  const whatsappCanhotoRecognition = createWhatsAppCanhotoRecognition({
    findCanhotoByHash: (input) => whatsappDeliveryProofRepository.findCanhotoByHash(input),
    listStops: listWhatsAppDriverStops,
    logger,
    media: whatsappPreparationMedia,
    preparations: whatsappDeliveryPreparations,
    questions: whatsappCanhotoQuestions,
    ...(canhotoReaderConfig === undefined
      ? {}
      : { reader: createWorkerCanhotoReader(canhotoReaderConfig) }),
    /** Spec 321 T4 (D4b): a coleta de canhoto encaixada na viagem do motorista também recebe a foto. */
    canhotoPickups: createWhatsAppCanhotoPickupPort({
      bucket: whatsappStorageBucket,
      collection: createDrizzleCanhotoPickupCollection(database.db),
      logger,
      repository: whatsappDeliveryProofRepository,
      storage: whatsappStorageGateway,
    }),
  })
  const whatsappDriverCollections = combineWhatsAppDriverCollections({
    canhoto: whatsappCanhotoRecognition,
    deliveries: whatsappDeliveryPreparations,
    occurrences: whatsappOccurrenceDrafts,
  })
  /** Spec 293 T15: o ponto compartilhado no grupo espera o próximo evento do motorista, só em memória. */
  const whatsappGroupLocations = createInMemoryWhatsAppSharedLocationStore({
    clock: () => new Date(),
  })
  const groupLocationKey = (input: { readonly companyId: string; readonly driverId: string }) => ({
    companyId: input.companyId,
    whatsappNumber: `group-driver:${input.driverId}`,
  })
  const whatsappResolveActor = createResolveWhatsAppActorUseCase({
    memberships: new DrizzleMembershipRepository(database.db),
    phones: new DrizzleWhatsAppPhoneRepository(database.db),
    tenantContext,
  })
  /** Spec 294 RF18: quem mandou no grupo — tripulação, atendente (usuário com a baixa do escritório) ou ninguém. */
  const whatsappSenderRole = createWhatsAppSenderRoleResolver({
    findAttendant: createAttendantFinder({
      resolveActor: whatsappResolveActor,
    }),
    isCrewMember: (input) => isCrewPhone(database.db, input),
  })
  /**
   * Spec 294 RF21: "encerrar a rota" do atendente chama a MESMA função de `POST /trips/:id/close`. Ela nasce
   * em `createApplicationRoutes`, depois deste bloco: a ponte é preenchida lá, antes de qualquer mensagem.
   */
  const whatsappTripCloseBridge: WhatsAppTripCloseBridge = {}
  const whatsappGroupTripClose = createWhatsAppGroupTripClosePorts({
    bridge: whatsappTripCloseBridge,
    listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    logger,
    readCloseDocuments: (input) => listTripCloseDocuments(database.db, input),
    resolveActor: whatsappResolveActor,
    resolveSenderRole: whatsappSenderRole,
  })
  /** O bloco da parada nas respostas do bot (grupo e individual); a estrada só com `ROUTING_MATRIX_URL`. */
  const whatsappStopCards = createWhatsAppStopCardReader({
    database: database.db,
    listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    logger,
    ...(config.routingMatrixUrl === undefined
      ? {}
      : { routing: createOsrmRouteGeometryGateway({ baseUrl: config.routingMatrixUrl }) }),
  })
  /** Spec 300 RF12: número de paradas e nome do motorista da despedida de "rota concluída" (uma consulta). */
  const whatsappRouteClosing = createWhatsAppRouteClosingReader({ database: database.db, logger })
  /** Spec 300 RF4: distância e tempo da lista de paradas, pela estrada (OSRM `table`, uma consulta); só com `ROUTING_MATRIX_URL`. */
  const whatsappStopListTravel = createDriverStopListTravel({
    listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    logger,
    reader: createWhatsAppStopListTravelReader({
      logger,
      readOriginPoint: ({ companyId, origin }) =>
        readLastSharedPoint(database.db, companyId, origin),
      ...(config.routingMatrixUrl === undefined
        ? {}
        : { table: createOsrmRouteDistanceTableGateway({ baseUrl: config.routingMatrixUrl }) }),
    }),
  })
  const whatsappGroupDelivery = createGroupDeliveryWiring({
    consumeLocation: (input) => whatsappGroupLocations.consume(groupLocationKey(input)),
    database: database.db,
    listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    logger,
    preparations: whatsappDriverCollections,
    forgetLocation: (key) => void whatsappGroupLocations.consume(groupLocationKey(key)),
    rememberLocation: ({ location, ...key }) =>
      whatsappGroupLocations.remember({ ...groupLocationKey(key), location }),
    deliverAsAttendant: whatsappOfficeDelivery.deliver,
    resolveSenderRole: whatsappSenderRole,
    speech: whatsappBotSpeech,
    stopCards: whatsappStopCards,
  })
  /** Spec 292 T5: o pedido no grupo do motorista registra pelo mesmo caminho do WhatsApp do motorista. */
  const whatsappGroupOccurrence = createGroupOccurrencePorts({
    consumeLocation: (input) => whatsappGroupLocations.consume(groupLocationKey(input)),
    contacts: createDriverClientContactsUseCase({
      repository: new DrizzleDriverClientContactRepository(database.db),
    }),
    collections: { answers: whatsappDriverCollections, occurrences: whatsappOccurrenceDrafts },
    database: database.db,
    listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    logger,
    registerOccurrence: whatsappDriverEventPorts.registerOccurrence,
    speech: whatsappBotSpeech,
  })
  /** "Não entreguei" no grupo, pela mesma baixa do app (`reportDocumentReturn`). */
  const whatsappGroupReturn = createGroupReturnPorts({
    consumeLocation: (input) => whatsappGroupLocations.consume(groupLocationKey(input)),
    database: database.db,
    listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    logger,
    ports: whatsappDriverEventPorts,
    resolveSenderRole: whatsappSenderRole,
    speech: whatsappBotSpeech,
  })
  /** "Saí"/"cheguei" em viagem não despachada pede o despacho ao escritório; o serviço nasce com o envio do webhook. */
  const whatsappTripDispatchBridge: TripDispatchBridge = {}
  /** Spec 293 T12: "saí" e "cheguei" no grupo, pelas mesmas portas do app. */
  const whatsappGroupStop = createGroupStopPorts({
    tripDispatchBridge: whatsappTripDispatchBridge,
    cancelDeparture: (input) =>
      cancelStopDeparture({
        ...input,
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        now: new Date(),
        unitOfWork: whatsappDriverFieldReports,
      }),
    consumeLocation: (input) => whatsappGroupLocations.consume(groupLocationKey(input)),
    database: database.db,
    hasLocation: (input) => whatsappGroupLocations.has(groupLocationKey(input)),
    listActiveTrips: (input) => whatsappDriverTripRepository.listActiveTrips(input),
    logger,
    officeStopEvents: createWhatsAppOfficeStopEvents({
      reportArrival: (input) =>
        reportStopArrival({
          ...input,
          location: null,
          now: input.tappedAt,
          recordedAt: new Date(),
          unitOfWork: whatsappDriverFieldReports,
        }),
      reportDeparture: (input) =>
        reportStopDeparture({ ...input, now: new Date(), unitOfWork: whatsappDriverFieldReports }),
      targets: new DrizzleFieldTripTargetRepository(database.db),
    }),
    ports: whatsappDriverEventPorts,
    resolveSenderRole: whatsappSenderRole,
    routeClosing: whatsappRouteClosing,
    speech: whatsappBotSpeech,
    stopCards: whatsappStopCards,
    stopListTravel: whatsappStopListTravel,
  })
  /** Spec 294: a oferta da próxima rota, o pedido de localização e as conferências da conversa individual. */
  const whatsappDriverPrompts = createWhatsAppDriverPrompts({
    clock: () => new Date(),
    listStops: listWhatsAppDriverStops,
    logger,
    ports: whatsappDriverEventPorts,
    routeClosing: whatsappRouteClosing,
    sharedLocations: whatsappSharedLocations,
    speech: whatsappBotSpeech,
    stopCards: whatsappStopCards,
    stopListTravel: whatsappStopListTravel,
  })
  const driverWhatsAppFlowActions = createDriverWhatsAppFlowActions({
    deliveryPreparations: whatsappDeliveryPreparations,
    driverPrompts: whatsappDriverPrompts,
    occurrenceDrafts: whatsappOccurrenceDrafts,
    speech: whatsappBotSpeech,
    consumeSharedLocation: (key) => whatsappSharedLocations.consume(key),
    findCurrentTrip: (input) =>
      findCurrentDriverTrip({
        ...input,
        now: new Date(),
        repository: whatsappDriverTripRepository,
        scores: whatsappDriverScoreRepository,
      }),
    listOccurrenceTypes: (input) => listOccurrenceTypesForNote(database.db, input),
    registerOccurrence: whatsappDriverEventPorts.registerOccurrence,
    reportArrival: whatsappDriverEventPorts.reportArrival,
    reportDelivery: whatsappDriverEventPorts.reportDelivery,
    reportDeparture: whatsappDriverEventPorts.reportDeparture,
    reportReturn: whatsappDriverEventPorts.reportReturn,
    resolveDriverId: (input) => whatsappDriverTripRepository.findDriverIdByMembership(input),
  })
  /**
   * Spec 144 T016 — as mesmas repositórios que `createTripLifecycleUseCase` (T009/T010) injeta nas
   * rotas `/trips/:id/documents/:documentId/{separate,load}`, `.../batch-status` e `/dispatch`,
   * numa segunda instância montada aqui por causa da mesma ordem de construção do T015 acima (o
   * hook nasce antes de `tripLifecycle`, mais adiante neste arquivo). Nenhum caminho paralelo: as
   * funções puras (`transitionTripDocument`, `transitionTripDocumentsBatch`, `dispatchTrip`) e as
   * tabelas são as mesmas do painel.
   */
  const whatsappTripDocumentRepository = new DrizzleTripDocumentRepository(database.db)
  const whatsappTripDocumentBatchRepository = new DrizzleTripDocumentBatchRepository(database.db)
  const whatsappTripRouteRepository = new DrizzleTripRouteRepository(
    database.db,
    undefined,
    nfeXmlAutomaticDispatchHooks(createNfeXmlAutomaticDeliveryFor(database.db, logger)),
  )
  const whatsappWarehouseTripRepository = new DrizzleWarehouseTripRepository(database.db)
  /** Spec 294 RF21: o atendente direto com o bot — mesmas funções do escritório (baixa e encerrar viagem). */
  const attendantWhatsAppFlowActions = createAttendantFieldFlowActions({
    closeTrip: async ({ context, tripId }) => {
      const close = whatsappTripCloseBridge.close
      if (close === undefined) throw new Error('trip close is not available')
      return close({
        context,
        correlationId: crypto.randomUUID(),
        ipAddress: WHATSAPP_TRIP_CLOSE_AUDIT_ORIGIN,
        reason: WHATSAPP_TRIP_CLOSE_REASON,
        tripId,
      })
    },
    deliverDocument: (input) => whatsappOfficeDelivery.deliverByDocument(input),
    listRoadTrips: (input) => listAttendantRoadTrips(database.db, input),
  })
  /**
   * Spec 326: o financeiro lança conta pela conversa direta — o mesmo caso de uso do painel (spec 325).
   * Instância própria das portas (sem estado), porque as rotas montam as delas em outra função.
   */
  const whatsappExpensesPorts = createDrizzleExpensesPorts(database.db)
  const expenseWhatsAppFlowActions = createExpenseFlowActions({
    createExpense: (input) => createCreateExpenseUseCase(whatsappExpensesPorts).execute(input),
    listCategories: (input) =>
      createListExpenseCategoriesUseCase(whatsappExpensesPorts).execute(input),
    /** Quem causou a conta (spec 328): fichas ativas da frota, só o rótulo — nada de aviso. */
    listPeople: (input) => createListExpensePeopleUseCase(whatsappExpensesPorts).execute(input),
    today: () => formatFiscalDay(new Date()),
  })
  const operatorWhatsAppFlowActions = createOperatorWhatsAppFlowActions({
    speech: whatsappBotSpeech,
    /**
     * Spec 161 T16 (RF20b): a chave de idempotência do WhatsApp é o **sha256 do arquivo
     * baixado** — nunca o `media-id` (muda a cada reenvio da mesma foto pelo operador) nem o
     * `occurrenceId` (circular: ele só existe depois que a primeira foto já foi gravada). Mesmo
     * molde de `withFieldReport` que T8 já usa na rota HTTP, com a mesma operação
     * (`OCCURRENCE_ATTACHMENT_APPEND_OPERATION`) — reenviar a mesma foto (mesmo sha256) converge
     * na mesma linha em vez de abrir uma sexta posição; o `media-id` nunca entra na chave nem no
     * log.
     */
    attachOccurrencePhoto: (input) =>
      withFieldReport({
        guard: {
          actorUserId: input.actorUserId,
          authorship: { channel: TRIP_FIELD_CHANNELS.whatsapp, onBehalfOfDriverId: null },
          companyId: input.companyId,
          idempotencyKey: sha256Hex(input.attachment.bytes),
          operation: `${OCCURRENCE_ATTACHMENT_APPEND_OPERATION}:${buildOccurrenceAttachmentAppendFingerprint(
            {
              attachmentSha256: sha256Hex(input.attachment.bytes),
              occurrenceId: input.occurrenceId,
            },
          )}`,
          transaction: whatsappFieldReportGuardTransaction,
        },
        perform: () =>
          attachOccurrencePhoto({
            attachment: input.attachment,
            companyId: input.companyId,
            occurrenceId: input.occurrenceId,
            repository: {
              countOccurrenceAttachments: (query) =>
                new DrizzleOccurrenceAttachmentRepository(database.db).countOccurrenceAttachments(
                  query,
                ),
              findOccurrence: (query) => findOccurrenceForAttachment(database.db, query),
              newObjectId: () => crypto.randomUUID(),
              now: () => new Date(),
              storage: createDeliveryProofStorage({
                bucket: whatsappStorageBucket,
                storage: whatsappStorageGateway,
              }),
              unitOfWork: new DrizzleAttachOccurrencePhotoUnitOfWork(
                database.db,
                whatsappStorageBucket,
              ),
            },
          }),
        recall: async (resultId) =>
          new DrizzleOccurrenceAttachmentRepository(database.db).findAttachmentPosition({
            companyId: input.companyId,
            id: resultId,
          }),
      }),
    batchTransition: (input) =>
      transitionTripDocumentsBatch({
        action: input.action,
        actorUserId: input.context.userId,
        autoDispatch: { logger, repository: whatsappTripRouteRepository },
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        companyId: input.context.companyId,
        documentIds: input.documentIds,
        repository: whatsappTripDocumentBatchRepository,
        tripId: input.tripId,
      }),
    dispatchTrip: (input) =>
      dispatchTrip({
        actorUserId: input.context.userId,
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        companyId: input.context.companyId,
        repository: whatsappTripRouteRepository,
        tripId: input.tripId,
      }),
    listOccurrenceTypes: (input) => listOccurrenceTypesForNote(database.db, input),
    listWarehouseTrips: (input) =>
      listWarehouseTrips({
        companyId: input.companyId,
        repository: whatsappWarehouseTripRepository,
      }),
    loadDocument: (input) =>
      transitionTripDocument({
        action: 'load',
        actorUserId: input.context.userId,
        autoDispatch: { logger, repository: whatsappTripRouteRepository },
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        companyId: input.context.companyId,
        documentId: input.documentId,
        repository: whatsappTripDocumentRepository,
        tripId: input.tripId,
      }),
    /**
     * Spec 161 T13 (CA9b/CA9c/RF16): a mesma persistência da rota HTTP
     * (`persistSeparationOccurrenceWithAttachment`, `src/main.ts:2861` na rota
     * `POST .../occurrences`) — nunca `saveTripOccurrence` cru, que não sobe `stored_objects` nem
     * grava purpose/retenção. `attachment` ainda é opcional no tipo: sem ele,
     * `registerTripOccurrence` recusa com `OccurrencePhotoRequiredError` (D1/RF4), como já
     * acontecia antes de T15 ligar o passo de foto.
     *
     * Spec 161 T16 (RF20b): com `attachment`, a chamada inteira entra em `withFieldReport` com a
     * chave de idempotência sendo o **sha256 do arquivo baixado** — mesmo raciocínio de
     * `attachOccurrencePhoto` acima. `occurrenceId` seria circular aqui (é exatamente o que esta
     * chamada cria) e `media-id` muda a cada reenvio; sha256 é o único identificador estável.
     */
    registerOccurrence: (input) => {
      const register = () =>
        registerTripOccurrence({
          actorUserId: input.actorUserId,
          ...(input.attachment === undefined ? {} : { attachment: input.attachment }),
          autoDispatch: {
            channel: TRIP_FIELD_CHANNELS.whatsapp,
            logger,
            repository: whatsappTripRouteRepository,
          },
          companyId: input.companyId,
          documentId: input.documentId,
          note: input.note,
          occurredOn: formatOccurrenceMoment(new Date()),
          occurrenceTypeId: input.occurrenceTypeId,
          productCode: '',
          /** O fluxo do WhatsApp não escolhe item: a ocorrência é sempre da nota inteira. */
          productCodes: [],
          repository: {
            findDocumentContractor: (query) => findDocumentOccurrenceSubject(database.db, query),
            findOccurrenceType: (query) => findOccurrenceType(database.db, query),
            listDocumentProducts: (query) => listDocumentProducts(database.db, query),
            listOccurrences: (query) => listTripOccurrences(database.db, { ...query, logger }),
            saveOccurrence: (query) =>
              persistSeparationOccurrenceWithAttachment({
                attachment: query.attachment,
                input: {
                  actorUserId: query.actorUserId,
                  companyId: query.companyId,
                  documentId: query.documentId,
                  note: query.note,
                  items: query.items,
                  occurrenceTypeId: query.occurrenceTypeId,
                  productCode: query.productCode,
                  productCodes: query.productCodes,
                  ...(query.redeliveryPolicy === undefined
                    ? {}
                    : { redeliveryPolicy: query.redeliveryPolicy }),
                  stage: query.stage,
                  tripId: query.tripId,
                  typeName: query.typeName,
                },
                /**
                 * Spec 161 T15 (D13): a foto sai do aparelho do operador, sem o reencode do
                 * navegador (que já limita a web a `OCCURRENCE_PHOTO_MAX_BYTES`, 512 KiB) — o
                 * teto do WhatsApp é `OFFICE_PROOF_MAX_BYTES` (960 KiB, importado de
                 * `delivery-proof.policy.ts`, §16 do code-standart: nenhuma constante nova).
                 */
                maxOriginalBytes: OFFICE_PROOF_MAX_BYTES,
                newObjectId: () => crypto.randomUUID(),
                now: () => new Date(),
                storage: createDeliveryProofStorage({
                  bucket: whatsappStorageBucket,
                  storage: whatsappStorageGateway,
                }),
                unitOfWork: new DrizzleSeparationOccurrenceUnitOfWork(
                  database.db,
                  whatsappStorageBucket,
                ),
              }),
          },
          tripId: input.tripId,
        })

      /** Spec 183 T802: depois do commit, o aviso automático do tipo (se ligado). */
      const perform = () =>
        announcingOccurrence(automaticOccurrenceMail, input.companyId, register())
      if (input.attachment === undefined) return perform()

      const attachmentSha256 = sha256Hex(input.attachment.bytes)
      return withFieldReport({
        guard: {
          actorUserId: input.actorUserId,
          authorship: { channel: TRIP_FIELD_CHANNELS.whatsapp, onBehalfOfDriverId: null },
          companyId: input.companyId,
          idempotencyKey: attachmentSha256,
          operation: `${OCCURRENCE_ATTACHMENT_CREATE_OPERATION}:${buildOccurrenceAttachmentCreateFingerprint(
            {
              attachmentSha256,
              documentId: input.documentId,
              note: input.note,
              occurrenceTypeId: input.occurrenceTypeId,
              productCode: null,
            },
          )}`,
          transaction: whatsappFieldReportGuardTransaction,
        },
        perform,
        recall: async (resultId) => {
          const occurrence = await findTripOccurrenceById(database.db, {
            companyId: input.companyId,
            occurrenceId: resultId,
          })
          if (occurrence === null) return null
          const attachments = await new DrizzleOccurrenceAttachmentRepository(
            database.db,
          ).listOccurrenceAttachments({ companyId: input.companyId, occurrenceId: resultId })
          return {
            ...occurrence,
            attachments: attachments.map((attachment) => ({
              id: attachment.id,
              position: attachment.position,
            })),
          }
        },
      })
    },
    separateDocument: (input) =>
      transitionTripDocument({
        action: 'separate',
        actorUserId: input.context.userId,
        channel: TRIP_FIELD_CHANNELS.whatsapp,
        companyId: input.context.companyId,
        documentId: input.documentId,
        repository: whatsappTripDocumentRepository,
        tripId: input.tripId,
      }),
  })
  /**
   * Spec 144 T012 — a prévia da emissão por seleção. Segunda instância das mesmas classes que as
   * rotas de notas e de NFS-e montam em `createApplicationRoutes` (a mesma ordem de construção da
   * T016): a classificação passa pelo `mapSummary` da listagem, e a prévia de NFS-e é a do painel.
   */
  const whatsappNfeDocuments = new DrizzleNfeDocumentRepository(
    database.db,
    whatsappStorageGateway,
    logger,
  )
  const whatsappNfseInvoiceRepository = new DrizzleNfseInvoiceRepository(database.db)
  const whatsappNfseInvoices = createNfseInvoiceUseCase({
    now: () => new Date(),
    providerApiVersion: config.nfseProviderApiVersion,
    repository: whatsappNfseInvoiceRepository,
  })
  /**
   * Spec 144 T013 — a confirmação emite pelos **mesmos** casos de uso das rotas `POST /cte-batches`,
   * `POST /cte-batches/:id/issue` e `POST /nfse-service-invoices`, cada um com a sua transação; as
   * instâncias de rota nascem em `createApplicationRoutes`, depois do hook.
   */
  const whatsappFingerprints = createIdempotencyFingerprintService({
    key: config.cryptography.idempotencyHmacKey,
  })
  const whatsappCteBatches = createCteBatchUseCase({
    fingerprintService: whatsappFingerprints,
    profiles: new DrizzleCteEmissionProfileCatalogRepository(
      new DrizzleCteEmissionProfileRepository(database.db),
    ),
    unitOfWork: new DrizzleCteBatchRepository(database.db),
  })
  const whatsappCteIssuance = createCteIssuanceUseCase({
    documentDownload: createCteDocumentDownloadGateway({ storage: whatsappStorageGateway }),
    fingerprintService: whatsappFingerprints,
    unitOfWork: new DrizzleCteIssuanceRepository(database.db),
  })
  const whatsappDocumentSelection = new DrizzleDocumentSelectionRepository(database.db)
  const whatsappPreviewDependencies = {
    classifier: whatsappNfeDocuments,
    clock: () => new Date(),
    commands: new DrizzleWhatsAppCommandRepository(database.db),
    findNfseCredentialGap: createNfseCredentialGapFinder(whatsappNfseInvoiceRepository),
    generateId: () => crypto.randomUUID(),
    previewNfseInvoices: (input: Parameters<typeof whatsappNfseInvoices.preview>[0]) =>
      whatsappNfseInvoices.preview(input),
    selection: whatsappDocumentSelection,
  }
  const whatsappSelectionConfirmation = createConfirmDocumentSelectionUseCase({
    ...whatsappPreviewDependencies,
    authorization: new AuthorizationService(),
    createCteBatch: (input) => whatsappCteBatches.create(input),
    createNfseInvoice: (input) => whatsappNfseInvoices.create(input),
    issueCteBatch: (input) => whatsappCteIssuance.issue(input),
  })
  /**
   * Spec 144 T014 — a liquidação, chamada pelo worker. Fatura pelo **mesmo** caso de uso da rota
   * `POST /billing-invoices`, em nome de quem confirmou, revalidado pelo mesmo caminho do canal.
   */
  const whatsappBilling = createBillingUseCase({
    clock: { now: () => new Date().toISOString() },
    fingerprintService: whatsappFingerprints,
    unitOfWork: new DrizzleBillingRepository(database.db),
  })
  const whatsappCommandSettlementDocuments = new DrizzleWhatsAppCommandSettlementRepository(
    database.db,
  )
  const whatsappTenantContext = (input: { readonly companyId: string; readonly userId: string }) =>
    tenantContext.resolveCompanyForUser({ ...input, channel: 'whatsapp' })
  /**
   * Spec 355 T4.5 — o grupo do escritório: os MESMOS casos de uso da 144 (a confirmação, o faturamento e as dependências de
   * prévia do canal Meta; nenhum segundo caminho de emissão). Sem grupo cadastrado e ligado no painel, nada muda.
   */
  const whatsappOfficeGroup = composeOfficeGroup({
    authorization: new AuthorizationService(),
    billing: whatsappBilling,
    commands: new DrizzleWhatsAppCommandRepository(database.db),
    confirmation: whatsappSelectionConfirmation,
    documents: whatsappCommandSettlementDocuments,
    groups: new DrizzleOfficeWhatsappGroupRepository(database.db),
    logger,
    numbers: new DrizzleOfficeNumberResolutionRepository(database.db),
    preview: whatsappPreviewDependencies,
    resolveActor: whatsappTenantContext,
  })
  const whatsappSettlement = createSettleWhatsAppCommandUseCase({
    authorization: new AuthorizationService(),
    billing: whatsappBilling,
    clock: () => new Date(),
    commands: new DrizzleWhatsAppCommandRepository(database.db),
    documents: whatsappCommandSettlementDocuments,
    logger,
    officeGroups: whatsappOfficeGroup,
    resolveActor: whatsappTenantContext,
    resume: (input) => whatsappSelectionConfirmation.resume(input),
  })
  const issuanceWhatsAppFlowActions = createIssuanceWhatsAppFlowActions({
    speech: whatsappBotSpeech,
    clock: () => new Date(),
    confirmSelection: (input) => whatsappSelectionConfirmation.confirm(input),
    listIssueDateEmitters: (input) => whatsappDocumentSelection.listIssueDateEmitters(input),
    listPendingEmitters: (input) => whatsappDocumentSelection.listPendingEmitters(input),
    listPendingSeries: (input) => whatsappDocumentSelection.listPendingSeries(input),
    listRecentTrips: (input) => whatsappDocumentSelection.listRecentTrips(input),
    previewSelection: createPreviewDocumentSelectionUseCase(whatsappPreviewDependencies),
  })
  /**
   * Spec 144 T006 — o despachante das mensagens recebidas. O teto por número é um só para a
   * instalação: a instância do módulo é refeita quando o token muda, e o teto não pode zerar junto.
   */
  /** Spec 299: o áudio nasce na composição para o lembrete da parada também enxergar a confirmação pendente. */
  const whatsappBotAudio = createWhatsAppBotAudio<null>({
    logger,
    transcriber: whatsappBotAudioTranscriber(),
  })
  /** Spec 299: o turno e o áudio do grupo nascem aqui (e não dentro do webhook) para o lembrete os alcançar. */
  const whatsappGroupTurns = createWhatsAppTurnReplies({ logger })
  const whatsappGroupAudio = createWhatsAppBotAudio<GroupAudioContext>({
    logger,
    transcriber: whatsappBotAudioTranscriber(),
  })
  const whatsappCommandHook = createWhatsAppCommandHookFactory({
    authorization: new AuthorizationService(),
    clock: () => new Date(),
    flowActions: [
      ...driverWhatsAppFlowActions,
      ...operatorWhatsAppFlowActions,
      ...attendantWhatsAppFlowActions,
      ...issuanceWhatsAppFlowActions,
      ...expenseWhatsAppFlowActions,
    ],
    /**
     * Spec 144 T008 — lê a versão publicada (a linha viva do módulo, a que `create`/`save`
     * escrevem), nunca o grafo em código direto: o comando de republicação é o único que decide
     * quando o código passa a valer para o número real.
     */
    graphs: createModuleWhatsAppFlowGraphProvider({
      repository: new FlowGraphRepository(database.db as never),
      rootFlowKey: WHATSAPP_ROOT_FLOW_GRAPH_KEY,
    }),
    logger,
    rateLimiter: createRateLimiter(),
    sharedLocations: whatsappSharedLocations,
    /** Spec 292 T9: o áudio da conversa individual é transcrito pelo worker e confirmado. */
    botAudio: whatsappBotAudio,
    /** Spec 293 T15: foto, localização e respostas da entrega em preparo na conversa individual. */
    deliveryProofs: {
      preparations: whatsappDriverCollections,
      resolveDriver: (input) => whatsappDriverTripRepository.findDriverIdByMembership(input),
    },
    /** Spec 294 RF8: a oferta da próxima rota (e as conferências do bot) na conversa individual. */
    driverPrompts: whatsappDriverPrompts,
    resolveActor: createResolveWhatsAppActorUseCase({
      memberships: new DrizzleMembershipRepository(database.db),
      phones: new DrizzleWhatsAppPhoneRepository(database.db),
      tenantContext,
    }),
    verifyPhone: createVerifyWhatsAppPhoneUseCase({
      repository: new DrizzleWhatsAppPhoneRepository(database.db),
    }),
  })
  // Spec 308 + contas: o mesmo despachante da Meta, falando pelo número Evolution (sem módulo Meta por empresa).
  // O envio é do webhook (`groupReplies`), por isso a fábrica recebe `send`.
  const evolutionAssistantFactory: EvolutionAssistantFactory = (send) =>
    createEvolutionAssistantRegistry({
      authorization: new AuthorizationService(),
      clock: () => new Date(),
      flowActions: [...expenseWhatsAppFlowActions],
      graphs: createEvolutionAssistantGraphProvider({
        published: createModuleWhatsAppFlowGraphProvider({
          repository: new FlowGraphRepository(database.db as never),
          rootFlowKey: WHATSAPP_ROOT_FLOW_GRAPH_KEY,
        }),
        rootGraph: WHATSAPP_ROOT_FLOW_GRAPH,
      }),
      logger,
      rateLimiter: createRateLimiter(),
      resolveActor: createResolveWhatsAppActorUseCase({
        memberships: new DrizzleMembershipRepository(database.db),
        phones: new DrizzleWhatsAppPhoneRepository(database.db),
        tenantContext,
      }),
      send,
      sessions: new SessionRepository(database.db as never),
    })
  // Ausente qualquer um dos dois, a conta do agregado não é montada: `tenancy.mode: 'single'` exige
  // a empresa raiz, e sem segredo não há com o que assinar o access token do módulo (064/T1).
  const userModule =
    config.userAccessTokenSecret === undefined || config.companyId === undefined
      ? undefined
      : createApiUserModule({
          accessTokenSecret: config.userAccessTokenSecret,
          companyId: config.companyId,
          db: database.db,
        })
  /**
   * Spec 299 T2.2: a entrega do lembrete vencido. O envio no grupo sai pelo Evolution da empresa, no mesmo ritmo do
   * número (289), e passa pelo turno do grupo para nunca ultrapassar o que um turno aberto já guardou.
   */
  const reminderEvolutionSecrets = createWhatsAppEvolutionSecretService({
    envelopeProvider: createSecretEnvelopeProvider(config.cryptography.envelopeKeyRing),
  })
  const reminderDocumentSender = createEvolutionDocumentSender({
    pacer: createEvolutionSendPacer({
      claimSlot: createDrizzleEvolutionSendSlotClaimer(database.db),
      maxWaitMs: 20_000,
    }),
    repository: new DrizzleWhatsAppEvolutionRepository(database.db),
    secrets: reminderEvolutionSecrets,
  })
  /** Spec 350 D5: a carta de correção da nota pelo bot, no mesmo Evolution e ritmo do número. */
  const whatsappGroupCorrectionLetter = createGroupCorrectionLetterPorts({
    database: database.db,
    findCurrentTripId: nfeXmlFindCurrentTripId,
    loadBadges: (input) => loadCorrectionLetterBadgesByAccessKey(database.db, input),
    logger,
    readLetter: createReadCorrectionLetterUseCase({
      logger,
      reachable: {
        findReachableDocument: (query) => findDriverReachableDocument(database.db, query),
      },
      renderer: createDaccePdfGateway(),
      source: createDrizzleCorrectionLetterSource(database.db),
      xmlReader: createCorrectionLetterXmlReaderGateway({ storage: whatsappStorageGateway }),
    }),
    sendDocument: (input) => reminderDocumentSender.sendDocument(input),
  })
  const reminderSessions = new SessionRepository(database.db)
  const deliverDriverStopReminder = createDeliverDriverStopReminderUseCase({
    channelResolver: createDrizzleDriverReminderChannelResolver({
      database: database.db,
      sessions: reminderSessions,
    }),
    driverOpenQuestions: createDriverOpenQuestionPort({
      collections: whatsappDriverCollections,
      database: database.db,
      groupAudio: whatsappGroupAudio,
      groupRequests: createDrizzleWhatsAppGroupRequestRepository(database.db),
      individualAudio: whatsappBotAudio,
      sessions: reminderSessions,
    }),
    isEnabled: config.driverRemindersEnabled,
    logger,
    promptOpener: createGroupReminderPromptOpener({
      clock: () => new Date(),
      readDriverNumber: createDriverNumberReader(database.db),
      repository: createDrizzleWhatsAppGroupRequestRepository(database.db),
    }),
    repository: new DrizzleDriverStopReminderDeliveryRepository(database.db),
    sender: createGroupStopReminderSender({
      readCurrentDriverNumber: createCurrentDriverNumberReader(database.db),
      sendText: async (input) => {
        let providerMessageId: null | string = null
        await whatsappGroupTurns.send({
          body: input.body,
          deliver: async (body) => {
            ;({ providerMessageId } = await reminderDocumentSender.sendText({ ...input, body }))
          },
          key: `${input.companyId}|${input.number}`,
        })
        return { providerMessageId }
      },
    }),
    speech: whatsappBotSpeech,
    stopCards: whatsappStopCards,
  })
  /** Spec 299 T2.3: o passo `reminder.stage` do grupo (a opção 4 adia pelo mesmo cadastro de lembretes). */
  const whatsappGroupReminder = createGroupReminderFlow({
    postpone: (input) =>
      createPostponeDriverStopReminderUseCase({
        repository: new DrizzleDriverStopReminderPostponementRepository(database.db),
      }).execute(input),
    readNoteNumber: createStopNoteNumberReader(database.db),
    speech: whatsappBotSpeech,
  })
  // ADR-0076 §6: um resolvedor só, do ambiente, para o limitador anônimo e para toda trilha com IP.
  const resolveClientIp = createClientIpResolver(config.clientIpPolicy)
  const router = createRouter({
    anonymousRoutes: createAnonymousRoutes({
      config,
      database: database.db,
      logger,
      resolveClientIp,
      userModule,
      evolutionAssistantFactory,
      whatsappCommandHook,
      whatsappGroupAudio,
      whatsappGroupBoletoResend,
      whatsappGroupNfeXml,
      whatsappGroupCorrectionLetter,
      whatsappGroupDelivery,
      whatsappGroupOccurrence,
      whatsappGroupReminder,
      whatsappGroupReturn,
      whatsappGroupStop,
      whatsappGroupTripClose,
      whatsappGroupTurns,
      whatsappOfficeGroup,
    }),
    authentication,
    authorization: new AuthorizationService(),
    companyFiscalEnvironment: new DrizzleCompanyFiscalEnvironmentRepository(database.db),
    healthService,
    rateLimitSubjects: createRateLimitSubjectService({
      key: config.cryptography.rateLimitSubjectHmacKey,
    }),
    rateLimitWindows: new DrizzleRateLimiterRepository(database.db),
    resolveClientIp,
    moduleRouters: [
      // Sem segredo configurado a rota de recibo não é publicada: sem com o que verificar
      // assinatura, aceitar o corpo seria aceitar qualquer um dizendo que a mensagem chegou.
      {
        basePath: NOTIFICATION_ROUTES_BASE_PATH,
        router: createNotificationHttpRouter({
          authResolver: createNotificationAuthResolver({ authentication, tenantContext }),
          module: notifications,
          ...(config.notificationWebhookSecret === undefined
            ? {}
            : { webhookSecret: config.notificationWebhookSecret }),
          ...(config.vapid?.publicKey === undefined
            ? {}
            : { vapidPublicKey: config.vapid.publicKey }),
        }),
      },
      ...(userModule === undefined || config.companyId === undefined
        ? []
        : [
            {
              basePath: USER_ROUTES_BASE_PATH,
              router: createUserHttpRouter({ companyId: config.companyId, module: userModule }),
            },
            {
              basePath: AGGREGATE_PORTAL_ROUTES_BASE_PATH,
              router: createAggregatePortalHttpRouter({
                accountRepository: createDrizzleAggregatePortalRepository(database.db),
                aggregateDocuments: createAggregateDocumentUseCase({
                  bucket: resolveStorageBucket(process.env),
                  // O leitor existe sempre: PDF é lido pela camada de texto, sem serviço nenhum.
                  // Só a leitura de imagem depende do OCR estar configurado.
                  ocr: createAggregateDocumentTextGateway(
                    config.aggregateDocumentOcrUrl === undefined
                      ? {}
                      : {
                          ocr: createHttpAggregateDocumentOcrGateway({
                            baseUrl: config.aggregateDocumentOcrUrl,
                          }),
                        },
                  ),
                  repository: createDrizzleAggregateDocumentRepository(database.db),
                  storage: createNfeStorageGatewayFromEnvironment({
                    environment: process.env,
                    finalBucket: resolveStorageBucket(process.env),
                    stagingBucket: resolveStorageBucket(process.env),
                  }),
                }),
                aggregatePortal: createAggregatePortalUseCase({
                  repository: createDrizzleAggregatePortalRepository(database.db),
                }),
                companyId: config.companyId,
                module: userModule,
              }),
            },
          ]),
    ],
    routes: [
      ...createApplicationRoutes({
        apiPublicUrl: config.apiPublicUrl,
        appBaseUrl: config.appBaseUrl,
        contractorPortalUrl: config.contractorPortalUrl,
        automaticOccurrenceMail,
        driverOccurrenceNotifier,
        sendAutomaticOccurrenceMail,
        automaticManifestNotifier,
        whatsappTripCloseBridge,
        cargoLayoutTimeBudgetMs: config.cargoLayoutTimeBudgetMs,
        contractorMailRateLimit: config.contractorMailRateLimit,
        contractorMailSandbox: config.contractorMailSandbox,
        database: database.db,
        notifications,
        envelopeKeyRing: config.cryptography.envelopeKeyRing,
        environment: process.env,
        googleMapsApiKey: config.googleMapsApiKey,
        messaging: config.messaging,
        idempotencyHmacKey: config.cryptography.idempotencyHmacKey,
        keycloak: config.keycloak,
        logger,
        audioTranscriptionMaxDurationMs: config.audioTranscriptionMaxDurationMs,
        nfseProviderApiVersion: config.nfseProviderApiVersion,
        driverTripLockEnabled: config.driverTripLockEnabled,
        driverTripLockMinScore: config.driverTripLockMinScore,
        mdfeAutoIssueEnabled: config.mdfeAutoIssueEnabled,
        postalCodeProviders: config.postalCodeProviders,
        resolveClientIp,
        routingMatrixUrl: config.routingMatrixUrl,
        driverStopReminders,
        routeOptimizationQueue,
        vehicleCatalog: config.vehicleCatalog,
      }),
      ...createWhatsAppCommandSettlementRoutes({
        expireBillingOffers: async ({ companyId }) => ({
          expired: await new DrizzleWhatsAppCommandRepository(database.db).expireBillingOffers({
            companyId,
            now: new Date(),
          }),
        }),
        settle: whatsappSettlement,
      }),
      ...createDriverStopReminderRoutes({
        deliverDriverStopReminder,
        reconcileDriverStopReminders: combineStopReminderReconciliations([
          createReconcileDriverStopRemindersUseCase({
            ...(driverStopReminders === undefined
              ? {}
              : { afterOpen: (reminders) => driverStopReminders.refineAfterCommit(reminders) }),
            isEnabled: config.driverRemindersEnabled,
            reconciliation: new DrizzleDriverStopReminderReconciliationRepository(
              database.db,
              logger,
            ),
            reminders: new DrizzleDriverStopReminderRepository(database.db, logger),
          }),
          createReconcileIdleDriverStopRemindersUseCase({
            isEnabled: config.driverRemindersEnabled,
            reconciliation: new DrizzleDriverStopReminderIdleReconciliationRepository(database.db),
            reminders: new DrizzleDriverStopReminderRepository(database.db, logger),
          }),
        ]),
      }),
      ...createDriverStopReminderSettingsRoutes({
        resolveClientIp,
        settings: new DrizzleDriverStopReminderSettingsRepository(database.db),
      }),
    ],
    tenantContext,
    userPictureExistence: new DrizzleUserPictureRepository(database.db),
  })
  const server = startApiServer({
    captureError: (error: unknown) => errorTracker.captureException(error),
    config,
    logger,
    router,
  })
  const shutdown = createShutdownHandler({
    database,
    drainObservability: async (): Promise<void> => {
      await notificationQueue?.close()
      await errorTracker.flush()
      await logger.flush()
      logger.stop()
    },
    logger,
    server,
  })

  registerShutdownSignals({ logger, shutdown })
  logger.info('api_started', {
    emailNotificationsEnabled: config.emailChannelEnabled,
    environment: config.appEnv,
    notificationUseCases: Object.keys(notifications.useCases).length,
    hostname: server.hostname,
    port: server.port,
  })

  return server
}

/**
 * Spec 349 T2b (D12): o envio automático do XML ao cliente, no despacho e no vínculo tardio. Um por composição; a
 * idempotência é do banco (`nfe-xml-auto:<vínculo>`), então duas instâncias no mesmo processo não mandam duas vezes.
 * Sem `findCurrentTripId`: a automação nunca alcança a nota pela viagem atual do motorista.
 */
function createNfeXmlAutomaticDeliveryFor(
  database: Parameters<typeof createDrizzleNfeXmlDeliveryUnitOfWork>[0],
  logger: { error(message: string, metadata?: Record<string, unknown>): void },
): NfeXmlAutomaticDelivery {
  return createNfeXmlAutomaticDelivery({
    documents: createDrizzleNfeXmlAutomaticDocuments(database),
    logger,
    send: createSendNfeXmlToClientUseCase({
      clock: () => new Date(),
      findCurrentTripId: async () => null,
      newId: () => crypto.randomUUID(),
      unitOfWork: createDrizzleNfeXmlDeliveryUnitOfWork(database),
    }),
  })
}

/** Spec 349 T2b: o gancho do despacho comitado. Dispara e esquece; `onTripDispatched` nunca lança. */
function nfeXmlAutomaticDispatchHooks(
  automatic: NfeXmlAutomaticDelivery,
): TripRouteRepositoryHooks {
  return {
    afterDispatch: (input) => {
      void automatic.onTripDispatched(input)
    },
  }
}

function createApiLogger(
  config: Pick<ApiEnvironment, 'appEnv' | 'logLevel' | 'logSinkUrl'>,
): ReturnType<typeof createLogger> {
  return createLogger({
    logLevel: config.logLevel,
    pretty: shouldPrettyPrintLogs(config.appEnv),
    projectName: API_PROJECT_NAME,
    ...(config.logSinkUrl === undefined ? {} : { sinkUrl: config.logSinkUrl }),
    version: API_VERSION,
  })
}

type CreateAnonymousRoutesParams = {
  readonly config: ApiEnvironment
  readonly database: CompanySettingsDatabase
  readonly logger: ApiLogger
  readonly resolveClientIp: ClientIpResolver
  /** Ausente, a rota de cadastro de conta de agregado não é publicada — mesma regra do módulo. */
  readonly userModule: UserModule | undefined
  readonly evolutionAssistantFactory: EvolutionAssistantFactory
  readonly whatsappCommandHook: WhatsAppCommandHookFactory
  /** Spec 292 T5: o fluxo do pedido no grupo do motorista (só a entrega anônima do Evolution o usa). */
  readonly whatsappGroupOccurrence: GroupOccurrenceFlowPorts
  readonly whatsappGroupStop: GroupStopFlowPorts
  /** Spec 299 T2.3: o passo do lembrete da parada no grupo. */
  readonly whatsappGroupReminder: GroupReminderFlow
  /** "Não entreguei" no grupo do motorista. */
  readonly whatsappGroupReturn: GroupReturnFlowPorts
  /** Spec 294 RF21: "encerrar a rota" do atendente no grupo. */
  readonly whatsappGroupTripClose: GroupTripCloseFlowPorts
  readonly whatsappGroupAudio: WhatsAppBotAudio<GroupAudioContext>
  readonly whatsappGroupTurns: WhatsAppTurnReplies
  /** Spec 355 T4.5: o grupo do escritório (comando de emitir e faturar pelo grupo do Evolution). */
  readonly whatsappOfficeGroup: OfficeGroupComposition
  /** Spec 293 T15: a entrega em preparo no grupo; ausente, "entreguei" e as fotos não são atendidos. */
  readonly whatsappGroupDelivery: GroupDeliveryWiring
  /** Spec 292 T7: "pedir boleto de novo" no grupo. */
  readonly whatsappGroupBoletoResend: GroupBoletoResendPorts
  /** Spec 349 T6: "enviar xml" ao cliente no grupo e no 1:1. */
  readonly whatsappGroupNfeXml: GroupNfeXmlPorts
  /** Spec 350 D5: "Carta de correção" no grupo e no 1:1. */
  readonly whatsappGroupCorrectionLetter: GroupCorrectionLetterPorts
}

/** Sem `companyId` de ambiente a rota de arranque fica morta (ADR-0022) — nenhuma rota anônima existe. */
/**
 * ADR-0048 §7: o token é a credencial da página pública. 32 bytes de aleatoriedade criptográfica em
 * base64url — enumerar isso não é um caminho de ataque.
 */
function createExtraChargeBatchToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
}

/**
 * Spec 281 T6: o webhook do Evolution. A rota anônima (receber) e a do dono (apontar) montam o mesmo
 * caso de uso; o limitador por número é de cada processo, como o da conversa na Meta.
 */
function createEvolutionWebhook(input: {
  readonly apiPublicUrl: string | undefined
  readonly database: Parameters<typeof applyProviderMessageStatus>[0]
  readonly envelopeProvider: ReturnType<typeof createSecretEnvelopeProvider>
  /** O assistente de contas no 1:1; ausente (a rota do dono), o desvio e a opção "Lançar conta" não existem. */
  readonly directAssistant?: EvolutionAssistantFactory
  /** Spec 292 T5: ausente (a instância da rota do dono, que só aponta o webhook), o grupo não abre pedido. */
  readonly groupOccurrence?: GroupOccurrenceFlowPorts
  /** Spec 293 T12: o "saí"/"cheguei" do grupo; ausente, só a ocorrência atende. */
  readonly groupStop?: GroupStopFlowPorts
  /** Spec 299 T2.3: o passo do lembrete da parada; ausente, a resposta a ele não é atendida. */
  readonly groupReminder?: GroupReminderFlow
  /** "Não entreguei" no grupo; ausente, o texto segue para a ocorrência. */
  readonly groupReturn?: GroupReturnFlowPorts
  /** Spec 294 RF21: "encerrar a rota" do atendente; ausente, o texto segue como antes. */
  readonly groupTripClose?: GroupTripCloseFlowPorts
  /** Spec 293 T15: "entreguei" e as provas (foto/localização) do grupo; ausente, não atendidos. */
  readonly groupDelivery?: GroupDeliveryWiring
  /** Spec 292 T7: "pedir boleto de novo" no grupo; ausente, o texto segue para a ocorrência. */
  readonly groupBoletoResend?: GroupBoletoResendPorts
  /** Spec 349 T6: "enviar xml" ao cliente; ausente, a frase segue como antes. */
  readonly groupNfeXml?: GroupNfeXmlPorts
  readonly groupCorrectionLetter?: GroupCorrectionLetterPorts
  /** Spec 299: o áudio do grupo, criado na composição; usado só pela instância que atende o grupo. */
  readonly groupAudio?: WhatsAppBotAudio<GroupAudioContext>
  /** Spec 355 T4.5: o grupo do escritório; ausente (a rota do dono), o grupo cadastrado segue como desconhecido. */
  readonly officeGroup?: OfficeGroupComposition
  /** Spec 299: o turno do grupo, criado na composição; ausente, a instância cria o próprio. */
  readonly groupTurns?: WhatsAppTurnReplies
  readonly logger: ApiLogger
  readonly resolveActor?: ReturnType<typeof createResolveWhatsAppActorUseCase>
  /**
   * Spec 348 T6: o bot responde à contratante verificada no 1:1 (só leitura). Ausente (a rota do dono), o desvio não
   * existe; `portalUrl` ausente, a resposta sai sem o link.
   */
  readonly contractorQueries?: { readonly portalUrl: string | undefined }
}) {
  const { database, envelopeProvider, logger } = input
  const gateway = createEvolutionConnectionGateway()
  const driverGroups = new DrizzleDriverWhatsappGroupRepository(database)
  const apiKeySecrets = createWhatsAppEvolutionSecretService({ envelopeProvider })
  /**
   * Spec 292 T4: a sessão do pedido no grupo. A resposta sai pelo mesmo Evolution e no mesmo ritmo do
   * número (spec 289), fora do webhook.
   */
  /** Uma resposta por turno é uma mensagem: o remetente e a entrada do grupo dividem o mesmo turno. */
  const groupTurns = input.groupTurns ?? createWhatsAppTurnReplies({ logger })
  // Spec 319 T3: chat assumido por um atendente não chega ao bot (privado e grupo); a mensagem só é gravada.
  const whatsappChats = createDrizzleWhatsAppChatRepository(database)
  const chatTakeover = createWhatsAppChatTakeoverGuard({
    logger,
    repository: whatsappChats,
    service: createWhatsAppChatTakeoverService({
      clock: () => new Date(),
      repository: whatsappChats,
    }),
  })
  const groupSendText = createEvolutionDocumentSender({
    pacer: createEvolutionSendPacer({
      claimSlot: createDrizzleEvolutionSendSlotClaimer(database),
      maxWaitMs: 120_000,
    }),
    repository: new DrizzleWhatsAppEvolutionRepository(database),
    secrets: apiKeySecrets,
  }).sendText
  const groupReplies = createEvolutionGroupReplySender({
    logger,
    turnReplies: groupTurns,
    sendText: async (call) => {
      const sent = await groupSendText(call)
      // Spec 319 T4: o que o bot disse fica no histórico do chat (grupo cadastrado ou motorista). Sem esperar.
      void chatTakeover.recordBotMessage({
        bodyText: call.body,
        chatJid: call.number,
        companyId: call.companyId,
        providerMessageId: sent.providerMessageId,
      })
      return sent
    },
  })
  const groupRequests = createDrizzleWhatsAppGroupRequestRepository(database)
  /**
   * "Saí"/"cheguei" em viagem planejada: o bot pergunta ao responsável do escritório (quem planejou) se pode despachar,
   * despacha pelo caso de uso do painel e lança o que o motorista mandou. A resposta chega pelo 1:1 do responsável.
   */
  const tripDispatchRouteRepository = new DrizzleTripRouteRepository(
    database,
    undefined,
    nfeXmlAutomaticDispatchHooks(createNfeXmlAutomaticDeliveryFor(database, logger)),
  )
  const tripDispatchApproval =
    input.groupStop?.tripDispatchBridge === undefined || input.resolveActor === undefined
      ? undefined
      : createTripDispatchApproval({
          dispatch: async ({ actorUserId, companyId, tripId }) => {
            await dispatchTrip({
              actorUserId,
              channel: TRIP_FIELD_CHANNELS.whatsapp,
              companyId,
              repository: tripDispatchRouteRepository,
              tripId,
            })
          },
          findDispatcher: async ({ companyId, phone }) => {
            const resolved = await input.resolveActor?.({
              companyId,
              fromPhone: phone,
              now: new Date(),
            })
            if (resolved?.status !== 'authorized') return null
            const { scope } = resolved.context
            return scope.kind === 'company' && scope.permissions.has('trip.manage')
              ? { userId: scope.userId }
              : null
          },
          findResponder: (lookup) => findTripPlannerWithPhone(database, lookup),
          isCargoClosed: async (lookup) => {
            const state = await tripDispatchRouteRepository.readPreconditions(lookup)
            return (
              state !== null &&
              state.isCargoClosed === true &&
              state.unloadedDocumentIds.length === 0 &&
              state.unscheduledStopIds.length === 0
            )
          },
          readDriverName: (lookup) => findDriverFirstName(database, lookup),
          replay: async ({ companyId, driverId, event, requestId }) => {
            const registration = await input.groupStop?.record({
              companyId,
              ...(event.documentNumber === undefined
                ? {}
                : { documentNumber: event.documentNumber }),
              driverId,
              event: event.event,
              idempotencyKey: `dispatch-approval:${requestId}:${event.event}:${event.stopId}`,
              sentAt: new Date(event.sentAt),
              stopId: event.stopId,
            })
            return registration?.message ?? ''
          },
          repository: new DrizzleTripDispatchRequestRepository(database),
          send: (reply) => groupReplies.send(reply),
        })
  if (tripDispatchApproval !== undefined && input.groupStop?.tripDispatchBridge !== undefined) {
    input.groupStop.tripDispatchBridge.current = tripDispatchApproval
    if (input.groupOccurrence !== undefined) {
      const timer = setInterval(() => {
        tripDispatchApproval.tick().catch((error: unknown) =>
          logger.warn('whatsapp_trip_dispatch_approval.tick_failed', {
            errorName: error instanceof Error ? error.name : typeof error,
          }),
        )
      }, 30_000)
      timer.unref()
    }
  }
  /** Spec 292 regra 5: o pedido que vence sem resposta é avisado (antes) e encerrado com aviso no grupo. */
  if (input.groupOccurrence !== undefined) {
    startGroupRequestExpiryWatcher({
      database: database as unknown as Parameters<
        typeof startGroupRequestExpiryWatcher
      >[0]['database'],
      logger,
      replies: groupReplies,
    })
  }
  const directAssistant: WhatsAppDirectAssistantPort | undefined =
    input.directAssistant === undefined
      ? undefined
      : createDirectAssistantPort({
          registry: input.directAssistant(({ companyId, phone, text }) => {
            const groupJid = directWhatsAppChatJid(phone)
            if (groupJid !== null) groupReplies.send({ companyId, groupJid, texts: [text] })
          }),
          turns: groupTurns,
        })
  // O áudio do grupo nasce depois da sessão; a pergunta nova do pedido só o consulta quando já existe.
  let groupQuestionAsked: GroupQuestionAsked | undefined
  const groupSessions =
    input.groupOccurrence === undefined
      ? undefined
      : createWhatsAppGroupRequestSessions({
          clock: () => new Date(),
          resolvePerson: (lookup) => findRegisteredPerson(database, lookup),
          flow:
            input.groupStop === undefined
              ? createGroupOccurrenceFlow(input.groupOccurrence)
              : createGroupDriverFlow({
                  ...(input.groupBoletoResend === undefined
                    ? {}
                    : { boletoResend: createGroupBoletoResend(input.groupBoletoResend) }),
                  ...(input.groupCorrectionLetter === undefined
                    ? {}
                    : {
                        correctionLetter: createGroupCorrectionLetterFlow(
                          input.groupCorrectionLetter,
                        ),
                      }),
                  ...(input.groupNfeXml === undefined
                    ? {}
                    : { nfeXml: createGroupNfeXmlFlow(input.groupNfeXml) }),
                  ...(input.groupDelivery === undefined
                    ? {}
                    : { delivery: createGroupDeliveryFlow(input.groupDelivery.flow) }),
                  ...(directAssistant === undefined
                    ? {}
                    : {
                        expenses: {
                          start: ({ companyId, phone }) =>
                            directAssistant
                              .forCompany(companyId)
                              .start({ phone, providerMessageId: crypto.randomUUID() }),
                        },
                      }),
                  occurrence: createGroupOccurrenceFlow(input.groupOccurrence),
                  ...(input.groupReminder === undefined ? {} : { reminder: input.groupReminder }),
                  ...(input.groupReturn === undefined
                    ? {}
                    : { return: createGroupReturnFlow(input.groupReturn) }),
                  stop: createGroupStopFlow(input.groupStop),
                  ...(input.groupTripClose === undefined
                    ? {}
                    : { tripClose: createGroupTripCloseFlow(input.groupTripClose) }),
                }),
          logger,
          onQuestionAsked: (asked) => groupQuestionAsked?.(asked),
          onRequestClosed: ({ companyId, driverId }) =>
            input.groupDelivery?.intake.forgetLocation({ companyId, driverId }),
          replies: groupReplies,
          repository: groupRequests,
        })
  /**
   * Spec 293 T15: a foto e a localização do motorista no grupo. Quando a entrega em preparo passa a
   * esperar texto, abre o pedido no passo da resposta, para ele responder sem marcar o bot.
   */
  const groupProofIntake =
    input.groupDelivery === undefined || groupSessions === undefined
      ? undefined
      : createGroupProofIntake({
          ...input.groupDelivery.intake,
          advanceRequest: (request) => groupSessions.handleLocation(request),
          openAnswerRequest: async (request) => {
            await groupRequests.open({
              ...request,
              now: new Date(),
              step: `${GROUP_DRIVER_STEP.deliveryPrefix}${GROUP_DELIVERY_STEP.answer}`,
            })
          },
          replies: groupReplies,
        })
  /** Spec 292 T9: o áudio no grupo é transcrito pelo worker e confirmado antes de seguir o fluxo. */
  const groupAudio = groupSessions === undefined ? undefined : input.groupAudio
  if (groupAudio !== undefined) groupQuestionAsked = createGroupQuestionAskedHandler(groupAudio)
  const xmlReceiptRepository = createDrizzleWhatsAppXmlReceiptRepository(database)
  /** Um só: o cache do número do bot e dos `@lid` do grupo serve ao fluxo do motorista e ao recebimento de XML. */
  const groupIdentity = createEvolutionGroupIdentity({ gateway })
  /** Spec 348 T6: a mesma consulta do portal, pelos vínculos da conta; resposta pelo mesmo remetente do 1:1. */
  const contractorQueryRepository = createContractorWhatsAppQueryRepository(database)
  const readContractorDeliveriesForBot = createReadContractorDeliveriesUseCase({
    repository: new DrizzleContractorPortalRepository(database),
  })
  const contractorQueries =
    input.contractorQueries === undefined || input.resolveActor === undefined
      ? undefined
      : createContractorWhatsAppQueries({
          audit: { record: (entry) => contractorQueryRepository.record(entry) },
          clock: () => new Date(),
          findTemplate: (lookup) => contractorQueryRepository.findTemplate(lookup),
          logger,
          portalUrl: input.contractorQueries.portalUrl,
          rateLimiter: createRateLimiter(),
          readDeliveries: (lookup) => readContractorDeliveriesForBot(lookup),
          resolveActor: input.resolveActor,
          send: async ({ companyId, phone, text }) => {
            await groupReplies.send({
              companyId,
              groupJid: `${phone}@s.whatsapp.net`,
              texts: [text],
            })
          },
        })
  return createWhatsAppEvolutionWebhookUseCase({
    apiKeySecrets,
    apiPublicUrl: input.apiPublicUrl,
    chatTakeover,
    ...(contractorQueries === undefined ? {} : { contractorQueries }),
    ...(directAssistant === undefined ? {} : { directAssistant }),
    ...(tripDispatchApproval === undefined ? {} : { dispatchApproval: tripDispatchApproval }),
    gateway,
    // Spec 292 T3: o grupo do motorista chega ao bot; T4/T5: a sessão do pedido e o fluxo.
    groupInbound: createEvolutionGroupInbound({
      chatTakeover,
      turnReplies: groupTurns,
      ...(groupAudio === undefined
        ? {}
        : {
            audio: {
              bot: groupAudio,
              // Spec 292 T9: o "Entendi assim" mostra a nota falada (cliente, valor, endereço).
              ...spokenNotesPort(input.groupOccurrence),
              download: downloadEvolutionMedia,
              reply: (reply) => groupReplies.send(reply),
              // Spec 292 T9: a frase de chamada por voz da instalação ("atendimento Fernandes").
              wakePhrase: parseWakePhrase(process.env.WHATSAPP_BOT_WAKE_PHRASE),
              // Diagnóstico de staging: o começo do que o whisper ouviu quando a frase não casou.
              ...(process.env.WHATSAPP_BOT_WAKE_DEBUG === 'true' &&
              process.env.APP_ENV !== 'production'
                ? {
                    onWakeMissed: (heard: string) => {
                      logger.info('whatsapp_bot_audio.wake_missed', { heard })
                    },
                  }
                : {}),
            },
          }),
      findGroupDriver: (lookup) => driverGroups.findDriverByGroup(lookup),
      // Spec 355 T4.5: antes do motorista; a resposta sai pelo MESMO sender de grupo do pacer da 289.
      ...(input.officeGroup === undefined
        ? {}
        : {
            officeGroups: createOfficeGroupInboundPorts(input.officeGroup, {
              claimMessage: (claim) => groupRequests.claimMessage(claim),
              reply: (reply) => groupReplies.send(reply),
            }),
          }),
      ...(input.resolveActor === undefined
        ? {}
        : {
            findDirectExpenseLauncher: async ({
              companyId,
              phone,
            }: {
              readonly companyId: string
              readonly phone: string
            }) => {
              const resolved = await input.resolveActor?.({
                companyId,
                fromPhone: phone,
                now: new Date(),
              })
              const allowed =
                resolved?.status === 'authorized' &&
                resolved.context.scope.permissions.has('expenses.manage')
              // Só o motivo, nunca o número: sem isso "por que ela não vê Lançar conta" não deixa rastro.
              logger.info('whatsapp_evolution.direct_expense_launcher', {
                allowed,
                companyId,
                reason:
                  resolved === undefined
                    ? 'no_resolver'
                    : resolved.status === 'denied'
                      ? resolved.reason
                      : allowed
                        ? 'ok'
                        : 'missing_expenses_manage',
              })
              return allowed
            },
          }),
      // Spec 308 D2.4: quem tem envio de XML liberado (a mesma regra do recebimento) vê a opção no 1:1.
      findDirectImporter: async ({ companyId, phone }) =>
        (await xmlReceiptRepository.findImportSender({ companyId, now: new Date(), phone })) !==
        undefined,
      replyDirect: (reply) => groupReplies.send(reply),
      // Spec 308: o motorista ativo pelo telefone; sem o fluxo do grupo (rota do dono), o 1:1 fica no painel.
      ...(groupSessions === undefined
        ? {}
        : { findDirectDriver: (lookup) => findActiveDriverByPhone(database, lookup) }),
      findOpenRequestOwner: (lookup) =>
        groupSessions?.findOpenOwner(lookup) ?? Promise.resolve(null),
      handle: async (message) => {
        if (groupSessions === undefined) return
        await groupSessions.handle(message)
        // Spec 292 T7: o pedido que abriu ocorrência leva o diálogo à conversa dela, fora do ritmo do webhook.
        void syncWhatsAppGroupRequestTranscripts(database, {
          companyId: message.companyId,
          now: new Date(),
        }).catch((error: unknown) =>
          logger.warn('whatsapp_group_request.transcript_sync_failed', {
            companyId: message.companyId,
            errorName: error instanceof Error ? error.name : typeof error,
          }),
        )
      },
      ...(groupProofIntake === undefined || input.groupDelivery === undefined
        ? {}
        : {
            handleMedia: (media) => groupProofIntake.handle(media),
            isGroupDriver: input.groupDelivery.isGroupDriver,
            isGroupOwnDriver: input.groupDelivery.isGroupOwnDriver,
          }),
      ...(groupSessions === undefined
        ? {}
        : { advanceRequestLocation: (request) => groupSessions.handleLocation(request) }),
      identity: groupIdentity,
    }),
    inbound: createEvolutionConversationInbound({
      applyStatus: (status) =>
        applyProviderMessageStatus(database, { ...status, channel: 'whatsapp' }),
      clock: () => new Date(),
      inbound: createDrizzleEvolutionConversationInboundRepository(database),
      logger,
      rateLimiter: createRateLimiter(),
    }),
    logger,
    repository: createDrizzleWhatsAppEvolutionWebhookRepository(database),
    /** Spec 301: XML de NF-e mandado ao bot, no privado ou em qualquer grupo em que ele seja marcado. */
    xmlInbound: createWhatsAppXmlInbound({
      identity: groupIdentity,
      logger,
      repository: xmlReceiptRepository,
    }),
    webhookSecrets: createWhatsAppEvolutionWebhookSecretService({ envelopeProvider }),
  })
}

/**
 * Spec 292 T9: o transcritor do áudio do bot (a rota interna do worker), um por processo. Sem
 * `WORKER_INTERNAL_URL` e `BOT_AUDIO_TRANSCRIPTION_TOKEN`, `undefined`: o bot responde que ainda não
 * ouve áudio.
 */
let botAudioTranscriber: { readonly value: BotAudioTranscriberPort | undefined } | undefined
function whatsappBotAudioTranscriber(): BotAudioTranscriberPort | undefined {
  if (botAudioTranscriber === undefined) {
    const config = readWorkerBotAudioTranscriberConfig(process.env)
    botAudioTranscriber = {
      value: config === undefined ? undefined : createWorkerBotAudioTranscriber(config),
    }
  }
  return botAudioTranscriber.value
}

/**
 * Spec 342: a cotação por endereço. A estrada é a da viagem (OSRM + praças por nó + tarifa por eixo, com o ajuste da
 * empresa). Sem `ROUTING_MATRIX_URL` a leitura devolve `null` e a cotação recusa com 503 — nunca uma reta.
 */
function buildFreightQuoteByAddress(input: {
  readonly database: CompanySettingsDatabase
  readonly googleMapsApiKey: string | undefined
  readonly routingMatrixUrl: ApiEnvironment['routingMatrixUrl']
}) {
  const tollBoothRepository = createDrizzleTollBoothRepository(input.database)
  const tollBoothChargeRepository = new DrizzleTollBoothChargeRepository(input.database)
  return createCalculateFreightQuoteByAddressUseCase({
    calculate: createCalculateFreightQuoteUseCase({
      fuelPrices: new DrizzleFuelPriceRepository(input.database),
      settings: new DrizzleFreightQuoteSettingsRepository(input.database),
    }),
    locator: createQuoteAddressLocator({
      geocoded: createDrizzleGeocodedAddressRepository(input.database),
      geocoding:
        input.googleMapsApiKey === undefined
          ? undefined
          : createGoogleGeocodingGateway({ apiKey: input.googleMapsApiKey }),
    }),
    road: createQuoteRoadGateway({
      geometry:
        input.routingMatrixUrl === undefined
          ? { readRouteGeometry: async () => null }
          : createOsrmRouteGeometryGateway({ baseUrl: input.routingMatrixUrl }),
      tollBoothsFor: (companyId) =>
        createCompanyScopedTollBoothGateway({
          catalog: tollBoothRepository,
          charges: tollBoothChargeRepository,
          companyId,
        }),
    }),
  })
}

function createAnonymousRoutes({
  config,
  database,
  logger,
  resolveClientIp,
  userModule,
  evolutionAssistantFactory,
  whatsappCommandHook,
  whatsappGroupBoletoResend,
  whatsappGroupNfeXml,
  whatsappGroupCorrectionLetter,
  whatsappGroupDelivery,
  whatsappGroupOccurrence,
  whatsappGroupReminder,
  whatsappGroupReturn,
  whatsappGroupAudio,
  whatsappGroupStop,
  whatsappGroupTripClose,
  whatsappGroupTurns,
  whatsappOfficeGroup,
}: CreateAnonymousRoutesParams): readonly RegisteredAnonymousRoute[] {
  // O callback de NFS-e não depende da empresa de ambiente: quem diz a empresa é o token opaco.
  /**
   * Primeira etapa do login. Ela existe sempre: sem ela a pessoa só entra pelo login canônico, e o
   * documento e o telefone — que o provedor não sabe procurar — deixariam de ser caminho.
   */
  /**
   * Spec 348 D27: o captcha do login é prova de trabalho nossa. A chave deriva da chave do
   * limitador, e o "já usado" e o teto por identificador moram em `rate_limit_windows`, em HMAC.
   */
  const loginRateLimitSubjects = createRateLimitSubjectService({
    key: config.cryptography.rateLimitSubjectHmacKey,
  })
  const loginRateLimitWindows = new DrizzleRateLimiterRepository(database)
  const loginHintRoutes = createLoginHintRoutes({
    challengeRateLimit: config.identityRateLimits.loginChallengesIp,
    consumeIdentifierLimit: (target) =>
      loginRateLimitWindows.consume({
        ...config.identityRateLimits.loginHintsTarget,
        scope: 'login-hints-target',
        subjectKey: loginRateLimitSubjects.forTarget({ scope: 'login-hints-target', target }),
      }),
    loginChallenge: createLoginChallengeService({
      key: deriveLoginChallengeKey(config.cryptography.rateLimitSubjectHmacKey),
      spentSubjectKey: (salt) =>
        loginRateLimitSubjects.forTarget({ scope: LOGIN_CHALLENGE_SPENT_SCOPE, target: salt }),
      spentWindows: loginRateLimitWindows,
    }),
    rateLimit: config.identityRateLimits.loginHintsIp,
    resolveLoginHint: createResolveLoginHintUseCase({
      repository: createDrizzleLoginIdentifierRepository(database),
    }),
  })
  const nfseCallbackRoutes = createNfseCallbackRoutes({
    callbackBaseUrl: config.nfseCallbackBaseUrl,
    logger,
    notifyNfseCallback: createNotifyNfseCallbackUseCase({
      repository: new DrizzleNfseCallbackRepository(database),
    }),
  })
  /**
   * Spec 143 T010 (ADR-0063 §7): a terceira superfície anônima, e a primeira assinada. Ela não
   * depende de `config.companyId` — quem diz a empresa é o `webhookId` opaco da URL, achado por
   * `findSettingsByWebhookId` — e por isso existe sempre, como o postback de NFS-e ao lado.
   */
  const contractorMailInboundWebhookRoutes = createPublicInboundEmailRoutes({
    processInboundEmailWebhook: createProcessInboundEmailWebhookUseCase({
      occurrenceMailStatus: createDrizzleOccurrenceMailStatusRepository(database),
      repository: new DrizzleContractorMailRepository(database),
      secretService: createContractorMailCredentialSecretService({
        envelopeProvider: createSecretEnvelopeProvider(config.cryptography.envelopeKeyRing),
      }),
    }),
  })
  /**
   * Spec 062 T006 — o webhook da Meta. Um endereço só para a instalação: a empresa é descoberta pelo
   * `phone_number_id` do corpo **já assinado**, e sem os dois segredos do app a rota não é
   * registrada.
   */
  /** Um teto para a instalação, como o do despachante: refazer a instância não zera o balde. */
  const occurrenceConversationWhatsAppRateLimiter = createRateLimiter()
  const whatsappWebhookRoutes = createWhatsAppWebhookRoutes({
    appSecret: config.whatsapp.webhook?.appSecret,
    logger,
    resolver: createMetaWhatsAppModuleResolver({
      apiVersion: config.whatsapp.apiVersion,
      appSecret: config.whatsapp.webhook?.appSecret ?? '',
      baseUrl: config.whatsapp.baseUrl,
      /**
       * Spec 183 T502 — a conversa da ocorrência fica na frente do despachante: contato com aceite
       * vai para a conversa (ou para "não atribuída"); o resto segue para o comando, como antes.
       */
      buildMessageHook: (instance) =>
        createOccurrenceConversationWhatsAppHook({
          clock: () => new Date(),
          /** Spec 279 T4b (RF8): o e-mail do motorista na conversa e o "1" que confirma, pelo mesmo número. */
          detectedClientEmail: createDetectedClientEmail(database, logger),
          inbound: createDrizzleWhatsAppConversationInboundRepository(database),
          logger,
          sendText: (to, body) => instance.module.channel.sendText(to, body),
          next: whatsappCommandHook(instance),
          rateLimiter: occurrenceConversationWhatsAppRateLimiter,
        }),
      buildStatusHook: ({ companyId }) =>
        createOccurrenceConversationWhatsAppStatusHook({
          apply: (input) => applyProviderMessageStatus(database, { ...input, channel: 'whatsapp' }),
          clock: () => new Date(),
          companyId,
          logger,
        }),
      database,
      nonceStore: createDrizzleWebhookNonceStore(database),
      repository: new DrizzleWhatsAppChannelRepository(database),
      secretService: createWhatsAppChannelSecretService({
        envelopeProvider: createSecretEnvelopeProvider(config.cryptography.envelopeKeyRing),
      }),
      verifyToken: config.whatsapp.webhook?.verifyToken ?? '',
    }),
    verifyToken: config.whatsapp.webhook?.verifyToken,
  })
  /**
   * Spec 281 T6 (RF4): a entrega do Evolution, uma URL por empresa (`webhookId` opaco) e o segredo no
   * cabeçalho. Existe sempre, como a do e-mail de entrada: sem configuração ativa, ninguém a acha.
   */
  const whatsappEvolutionWebhookRoutes = createWhatsAppEvolutionPublicWebhookRoutes({
    webhook: createEvolutionWebhook({
      apiPublicUrl: config.apiPublicUrl,
      database,
      envelopeProvider: createSecretEnvelopeProvider(config.cryptography.envelopeKeyRing),
      groupDelivery: whatsappGroupDelivery,
      groupBoletoResend: whatsappGroupBoletoResend,
      groupNfeXml: whatsappGroupNfeXml,
      groupCorrectionLetter: whatsappGroupCorrectionLetter,
      groupOccurrence: whatsappGroupOccurrence,
      groupReminder: whatsappGroupReminder,
      groupReturn: whatsappGroupReturn,
      groupStop: whatsappGroupStop,
      groupTripClose: whatsappGroupTripClose,
      directAssistant: evolutionAssistantFactory,
      groupAudio: whatsappGroupAudio,
      groupTurns: whatsappGroupTurns,
      officeGroup: whatsappOfficeGroup,
      contractorQueries: { portalUrl: config.contractorPortalUrl },
      logger,
      // Sem o ator o desvio do 1:1 (`findDirectExpenseLauncher`) nunca existia: o financeiro que também é motorista
      // caía sempre no fluxo do motorista.
      resolveActor: createResolveWhatsAppActorUseCase({
        memberships: new DrizzleMembershipRepository(database),
        phones: new DrizzleWhatsAppPhoneRepository(database),
        tenantContext: new TenantContextService({
          repository: new DrizzleMembershipRepository(database),
        }),
      }),
    }),
  })
  /**
   * ADR-0048 §7: a página de repasse do contratante. Ela existe sempre — o token é a credencial, e
   * um lote só nasce quando alguém fecha um período, então não há superfície ociosa a esconder.
   */
  const publicExtraChargeBatches = createExtraChargeBatchesUseCase({
    batches: new DrizzleExtraChargeBatchRepository(database),
    charges: new DrizzleDeliveryChargeRepository(database),
    createToken: createExtraChargeBatchToken,
  })
  const publicExtraChargeBatchRoutes = createPublicExtraChargeBatchRoutes({
    decideByToken: { execute: (input) => publicExtraChargeBatches.decideByToken(input) },
    readReportByToken: { execute: (input) => publicExtraChargeBatches.readReportByToken(input) },
  })
  // Sem raiz para servir, o produto entrega o padrão do app — não é caso de erro.
  const whiteLogo = createWhiteLogoCache()
  const landingPublicRoutes = createLandingPublicRoutes({
    whiteLogo,
    landingLogo: createLandingLogoUseCase({
      companyLogoRepository: new DrizzleCompanyLogoRepository(database),
      landingCompanyId: config.companyId,
    }),
    landingSettings: createLandingSettingsUseCase({
      companyContactsRepository: new DrizzleCompanyContactsRepository(database),
      companyGroupRepository: createDrizzleCompanyGroupRepository(database),
      landingCompanyId: config.companyId,
      landingSettingsRepository: createDrizzleLandingSettingsRepository(database),
      /* Ambiente, resolvido uma vez: o endereço do realm não muda entre requisições. */
      mobileAuthentication: resolveMobileAuthentication({
        clientId: config.keycloak.mobileClientId,
        issuer: config.keycloak.issuer,
      }),
    }),
  })
  // A consulta de CNPJ já existia atrás de `settings.manage`, para o painel. A landing precisa dela
  // anônima: é o CNPJ que o próprio interessado digita, e o que volta é o que está no cartão CNPJ.
  const publicCnpjInfoGateway = createFiscalCompanyProfileLookupGateway()
  const publicCnpjInfoRoutes = createPublicCnpjInfoRoutes({
    lookupProfileByCnpj: { execute: ({ cnpj }) => publicCnpjInfoGateway.lookupByCnpj({ cnpj }) },
  })
  const aggregateApplicationPublicRoutes = createAggregateApplicationPublicRoutes({
    aggregateApplications: createAggregateApplicationsUseCase({
      companyGroupRepository: createDrizzleCompanyGroupRepository(database),
      landingCompanyId: config.companyId,
      repository: createDrizzleAggregateApplicationRepository(database),
    }),
    ...(config.turnstileSecretKey === undefined
      ? {}
      : { turnstileSecretKey: config.turnstileSecretKey }),
  })
  const aggregateApplicationAttachmentPublicRoutes =
    createAggregateApplicationAttachmentPublicRoutes({
      attachments: createAggregateApplicationAttachmentUseCase({
        bucket: resolveStorageBucket(process.env),
        repository: createDrizzleAggregateApplicationAttachmentRepository(database),
        storage: createNfeStorageGatewayFromEnvironment({
          environment: process.env,
          finalBucket: resolveStorageBucket(process.env),
          stagingBucket: resolveStorageBucket(process.env),
        }),
      }),
      ...(config.turnstileSecretKey === undefined
        ? {}
        : { turnstileSecretKey: config.turnstileSecretKey }),
    })
  // Sem módulo de conta montado (064/T1), o cadastro do agregado não é publicado — mesma regra
  // de capacidade por ausência que o próprio `userModule` já segue.
  const aggregateAccountPublicRoutes =
    userModule === undefined || config.companyId === undefined
      ? []
      : createAggregateAccountPublicRoutes({
          aggregateAccounts: createAggregateAccountUseCase({
            companyGroupRepository: createDrizzleCompanyGroupRepository(database),
            landingCompanyId: config.companyId,
            repository: createDrizzleAggregateAccountRepository(database),
            userModule,
          }),
          resolveClientIp,
        })
  /**
   * Spec 340: a porta do parceiro. Anônima para o roteador (a credencial é a chave de API, resolvida na rota) e por isso
   * existe sempre, como os webhooks: a empresa vem da chave, não de `config.companyId`.
   */
  const integrationKeyRepository = new DrizzleIntegrationKeyRepository(database)
  const integrationPickupRepository = new DrizzlePickupRequestRepository(database)
  const integrationRoutes = createIntegrationRoutes({
    authenticate: createAuthenticateIntegrationKeyUseCase({ repository: integrationKeyRepository }),
    calculate: buildFreightQuoteByAddress({
      database,
      googleMapsApiKey: config.googleMapsApiKey,
      routingMatrixUrl: config.routingMatrixUrl,
    }),
    cancelPickup: createCancelIntegrationPickupUseCase({ repository: integrationPickupRepository }),
    createPickup: createCreateIntegrationPickupUseCase({ repository: integrationPickupRepository }),
    getPickup: createGetIntegrationPickupUseCase({ repository: integrationPickupRepository }),
  })
  /**
   * Valem nos dois modos de instalação: a foto de perfil e as imagens do e-mail são abertas por `<img src>`, sem login.
   * Ficar só no modo sem `companyId` deixou a instalação dedicada respondendo 401 à foto do motorista.
   */
  const publicIdentityAssetRoutes = [
    /**
     * O endereço público da foto de perfil. Ele existe sempre: o token é a credencial, e uma foto
     * só ganha endereço quando alguém a envia — não há superfície ociosa a esconder.
     */
    ...createPublicUserPictureRoutes({
      userPicture: createPublicUserPictureUseCase({
        repository: new DrizzleUserPictureRepository(database),
      }),
    }),
    /**
     * As imagens do e-mail da ocorrência (logo e foto de quem assina) por endereço estável, sem token: o cliente de
     * e-mail da contratante abre `<img src>` sem login. Só leitura, e a foto exige vínculo ativo com a empresa.
     */
    ...createPublicMailAssetRoutes({
      companyLogo: new DrizzleCompanyLogoRepository(database),
      userPicture: new DrizzleUserPictureRepository(database),
      whiteLogo,
    }),
  ]
  if (config.companyId === undefined) {
    return [
      ...nfseCallbackRoutes,
      ...integrationRoutes,
      ...contractorMailInboundWebhookRoutes,
      ...whatsappWebhookRoutes,
      ...whatsappEvolutionWebhookRoutes,
      ...publicExtraChargeBatchRoutes,
      ...publicIdentityAssetRoutes,
      ...landingPublicRoutes,
      ...publicCnpjInfoRoutes,
      ...aggregateApplicationPublicRoutes,
      ...aggregateApplicationAttachmentPublicRoutes,
    ]
  }

  return [
    ...loginHintRoutes,
    ...nfseCallbackRoutes,
    ...integrationRoutes,
    ...contractorMailInboundWebhookRoutes,
    ...whatsappWebhookRoutes,
    ...whatsappEvolutionWebhookRoutes,
    ...publicExtraChargeBatchRoutes,
    ...publicIdentityAssetRoutes,
    ...landingPublicRoutes,
    ...publicCnpjInfoRoutes,
    ...aggregateApplicationPublicRoutes,
    ...aggregateApplicationAttachmentPublicRoutes,
    ...aggregateAccountPublicRoutes,
    ...createBootstrapRoutes({
      bootstrapFirstAdmin: createBootstrapFirstAdminUseCase({
        companyId: config.companyId,
        identityGateway: createKeycloakAdminGateway({
          clientId: config.keycloak.admin.clientId,
          clientSecret: config.keycloak.admin.clientSecret,
          issuer: config.keycloak.issuer,
        }),
        issuer: config.keycloak.issuer,
        repository: new DrizzleBootstrapRepository(database),
        token: config.bootstrapToken,
      }),
    }),
    ...createUserActivationRoutes({
      activateInvitation: createActivateInvitationUseCase({
        identities: new DrizzleCompanyUserRepository(database),
        identityProvider: createIdentityAccessGateway({
          clientId: config.keycloak.admin.clientId,
          clientSecret: config.keycloak.admin.clientSecret,
          issuer: config.keycloak.issuer,
        }),
        invitations: new DrizzleInvitationRepository(database),
        now: () => new Date(),
      }),
      rateLimit: config.identityRateLimits.userActivationIp,
    }),
    ...createPasswordResetRoutes({
      confirmPasswordReset: createConfirmPasswordResetUseCase({
        identities: new DrizzleCompanyUserRepository(database),
        identityProvider: createIdentityAccessGateway({
          clientId: config.keycloak.admin.clientId,
          clientSecret: config.keycloak.admin.clientSecret,
          issuer: config.keycloak.issuer,
        }),
        now: () => new Date(),
        requests: new DrizzlePasswordResetRepository(database),
      }),
      rateLimits: {
        confirmIp: config.identityRateLimits.passwordResetConfirmIp,
        requestIp: config.identityRateLimits.passwordResetsIp,
        requestTarget: config.identityRateLimits.passwordResetsTarget,
      },
      requestPasswordReset: createRequestPasswordResetUseCase({
        envelopeProvider: createPasswordResetCodeSecretService({
          envelopeProvider: createSecretEnvelopeProvider(config.cryptography.envelopeKeyRing),
        }),
        now: () => new Date(),
        outbox: new DrizzlePasswordResetDeliveryOutboxRepository(database),
        requests: new DrizzlePasswordResetRepository(database),
      }),
    }),
  ]
}

type CreateApplicationRoutesParams = {
  /** Spec 294 RF21: a ponte por onde o WhatsApp chega à função de encerrar viagem do painel. */
  readonly whatsappTripCloseBridge: WhatsAppTripCloseBridge
  /** Spec 183 T802: o aviso automático à contratante, chamado depois de cada registro. */
  readonly automaticOccurrenceMail: AutomaticOccurrenceMailHook
  /** Spec 275: o aviso interno da ocorrência do motorista, o mesmo do WhatsApp. */
  readonly driverOccurrenceNotifier: DriverOccurrenceNotifierPort
  /** Spec 248 T4.4b: o mesmo caso de uso, pela porta do robô da varredura. */
  readonly sendAutomaticOccurrenceMail: ReturnType<typeof createSendAutomaticOccurrenceMailUseCase>
  /** Endereço público desta instalação. Ausente, a foto é gravada e o atributo do realm não. */
  readonly apiPublicUrl: string | undefined
  /** Spec 272 (D5): a origem do painel, para as marcas do rodapé do e-mail da ocorrência; ausente, só o texto. */
  readonly appBaseUrl: ApiEnvironment['appBaseUrl']
  /** Spec 354: o endereço do portal, no e-mail "pergunta respondida". */
  readonly contractorPortalUrl: ApiEnvironment['contractorPortalUrl']
  /** Ausente é instalação sem notificação: a emissão automática recusa igual, e só não avisa. */
  readonly automaticManifestNotifier: AutomaticManifestNotifierPort | undefined
  /** Spec 145 D14: a API reabre planta parada pelo mesmo lease que o worker deriva deste número. */
  readonly cargoLayoutTimeBudgetMs: number
  /** Spec 150 RF18: o teto do envio de correção e do e-mail de teste, do ambiente. */
  readonly contractorMailRateLimit: ApiEnvironment['contractorMailRateLimit']
  /** Spec 268: o modo sandbox do e-mail da contratante; ausente em produção. */
  readonly contractorMailSandbox: ApiEnvironment['contractorMailSandbox']
  readonly database: CompanySettingsDatabase
  /** O módulo de notificação, para o envio de teste do editor de template sair pelo caminho real. */
  readonly notifications: NotificationModule
  readonly envelopeKeyRing: import('@adatechnology/secret-envelope').SecretKeyRing
  readonly environment: Record<string, string | undefined>
  /**
   * ⚠️ Vêm **tipadas**, e não pelo `environment` acima: ele é o registro **cru** do processo, com as
   * chaves em CAIXA ALTA. Ler `environment.googleMapsApiKey` dali compila — o tipo é
   * `Record<string, string | undefined>` e aceita qualquer nome — e devolve `undefined` para sempre.
   * Foi exatamente isso que aconteceu na spec 069: o gateway pago nunca era construído, e a marca
   * responderia "precisão fina não disponível" mesmo com a chave configurada.
   */
  readonly googleMapsApiKey: string | undefined
  readonly messaging: ApiEnvironment['messaging']
  readonly idempotencyHmacKey: Uint8Array
  readonly keycloak: ApiEnvironment['keycloak']
  readonly logger: ApiLogger
  /** Spec 264: teto de duração do áudio transcrito, informado em `GET /company-settings/audio-transcription`. */
  readonly audioTranscriptionMaxDurationMs: ApiEnvironment['audioTranscriptionMaxDurationMs']
  /** ADR 0098: a versão da API da Nota RP que as emissões novas gravam na tentativa. */
  readonly nfseProviderApiVersion: ApiEnvironment['nfseProviderApiVersion']
  /** Trava de uma viagem por vez no pedido de prorrogação do motorista (flag e corte de nota). */
  readonly driverTripLockEnabled: ApiEnvironment['driverTripLockEnabled']
  readonly driverTripLockMinScore: ApiEnvironment['driverTripLockMinScore']
  readonly mdfeAutoIssueEnabled: ApiEnvironment['mdfeAutoIssueEnabled']
  readonly postalCodeProviders: ApiEnvironment['postalCodeProviders']
  readonly resolveClientIp: ClientIpResolver
  readonly routingMatrixUrl: ApiEnvironment['routingMatrixUrl']
  readonly driverStopReminders: DriverStopReminderRuntime | undefined
  /** Ausente sem broker: sem quem resolva, a rota de sugestão não sobe (ADR-0044 §7). */
  readonly routeOptimizationQueue: RouteOptimizationQueue | undefined
  readonly vehicleCatalog: ApiEnvironment['vehicleCatalog']
}

/** Endereços sem ponto que um planejamento resolve no provedor pago, no máximo. */
const TRIP_STOP_POINTS_PER_PLAN = 10

const TRIP_ROUTE_GEOMETRY_STOPS_GAP_MESSAGE = 'trip_route_geometry_stops_gap'

/**
 * N7 (segunda revisão da 153): `listTripStopCoordinates` devolve `null` para "tem parada sem
 * coordenada" e `[]` para "não tem parada nenhuma" — o `?? []` na prévia da geometria colapsava os
 * dois no mesmo `unavailable`, sem deixar rastro de qual dos dois aconteceu. Sem mudar a resposta
 * (RouteGeometryView continua `unavailable` para as duas), o aviso preserva a distinção para quem
 * investiga depois.
 */
async function readTripRouteGeometryStopsOrWarn(input: {
  readonly companyId: string
  readonly database: CompanySettingsDatabase
  readonly logger: ApiLogger
  readonly tripId: string
}): Promise<readonly RouteGeometryPoint[]> {
  const coordinates = await listTripStopCoordinates(input.database, {
    companyId: input.companyId,
    tripId: input.tripId,
  })
  if (coordinates === null) {
    input.logger.warn(TRIP_ROUTE_GEOMETRY_STOPS_GAP_MESSAGE, {
      companyId: input.companyId,
      reason: 'missing_coordinate',
      tripId: input.tripId,
    })
    return []
  }
  if (coordinates.length === 0) {
    input.logger.warn(TRIP_ROUTE_GEOMETRY_STOPS_GAP_MESSAGE, {
      companyId: input.companyId,
      reason: 'no_stops',
      tripId: input.tripId,
    })
  }
  return coordinates
}

function createApplicationRoutes({
  whatsappTripCloseBridge,
  apiPublicUrl,
  appBaseUrl,
  contractorPortalUrl,
  automaticOccurrenceMail,
  driverOccurrenceNotifier,
  sendAutomaticOccurrenceMail,
  automaticManifestNotifier,
  cargoLayoutTimeBudgetMs,
  contractorMailRateLimit,
  contractorMailSandbox,
  database,
  googleMapsApiKey,
  messaging,
  notifications,
  envelopeKeyRing,
  environment,
  idempotencyHmacKey,
  keycloak,
  logger,
  audioTranscriptionMaxDurationMs,
  nfseProviderApiVersion,
  driverTripLockEnabled,
  driverTripLockMinScore,
  mdfeAutoIssueEnabled,
  postalCodeProviders,
  resolveClientIp,
  routingMatrixUrl,
  driverStopReminders,
  routeOptimizationQueue,
  vehicleCatalog,
}: CreateApplicationRoutesParams): readonly ReturnType<
  typeof createCompanySettingsRoutes
>[number][] {
  const contractorRegistry = createContractorsUseCase({
    repository: new DrizzleContractorRepository(database),
  })
  const receivingProfileRepository = new DrizzleContractorReceivingProfileRepository(database)
  const cargoArrivalReads = new DrizzleCargoArrivalReadRepository(database)
  // Spec 237 Fase 2: a chegada só é registrada pela tela (painel e PWA do separador), ADR-0068 §3.
  const cargoArrivalWriting = {
    channel: CARGO_ARRIVAL_CHANNEL.backoffice,
    now: () => new Date(),
    repository: new DrizzleCargoArrivalSeparationRepository(database),
  }
  const contractorPortalBindings = new DrizzleContractorPortalBindingRepository(database)
  const tripLocationRepository = new DrizzleTripLocationRepository(database)
  const recordTripLocation = createRecordTripLocationUseCase({ repository: tripLocationRepository })
  const contractorPortalRepository = new DrizzleContractorPortalRepository(database)
  /**
   * Spec 348 D21: a conversa do portal (ler, escrever, anexar, marcar lida) só no recorte dos clientes
   * autorizados a conversar — o mesmo porto, com o recorte de conversa no lugar do de consulta.
   */
  const contractorPortalConversationScopes = {
    resolveScope: (
      input: Parameters<typeof contractorPortalRepository.resolveConversationScope>[0],
    ) => contractorPortalRepository.resolveConversationScope(input),
  }
  const pickupRequestRepository = new DrizzlePickupRequestRepository(database)
  const integrationKeyAdminRepository = new DrizzleIntegrationKeyRepository(database)
  const pickupRequestDependencies = {
    repository: pickupRequestRepository,
    // Spec 354 RF-B6: coletas só no recorte dos clientes com "Mostrar Coletas no portal" ligado.
    resolveScope: (input: Parameters<typeof contractorPortalRepository.resolvePickupScope>[0]) =>
      contractorPortalRepository.resolvePickupScope(input),
  }
  const readContractorProfile = createReadContractorProfileUseCase({
    repository: contractorPortalRepository,
  })
  const businessCalendarClock = { now: () => new Date() }
  const deliveryChargeRepository = new DrizzleDeliveryChargeRepository(database)
  const deliveryClientReceivingChargeFlags = new DrizzleDeliveryClientReceivingChargeFlagRepository(
    database,
  )
  const occurrenceChargeReport = createOccurrenceChargeReportUseCase({
    /** Lido na chamada: o `storageGateway` é montado mais abaixo nesta composição. */
    downloads: {
      createDownloadUrl: (location) =>
        createDeliveryProofDownloadGateway({ storage: storageGateway }).createDownloadUrl(location),
    },
    report: new DrizzleOccurrenceChargeReportRepository(database),
  })
  const deliveryChargeRuleRepository = new DrizzleDeliveryChargeRuleRepository(database)
  const deliveryCharges = createDeliveryChargesUseCase({ repository: deliveryChargeRepository })
  const suggestDeliveryCharges = createSuggestDeliveryCharges({
    charges: deliveryChargeRepository,
    logger,
    rules: deliveryChargeRuleRepository,
  })
  /**
   * Spec 164 T20: o demonstrativo de ressarcimento. Bucket e gateway próprios porque a composição do
   * storage principal só acontece adiante neste arquivo — mesmo recurso, mesma configuração de
   * ambiente (molde do `whatsappStorageGateway`).
   */
  const occurrenceStatementBucket = resolveStorageBucket(process.env)
  const occurrenceStatements = createOccurrenceStatementUseCase({
    archive: createOccurrenceStatementArchiveGateway({
      bucket: occurrenceStatementBucket,
      storage: createNfeStorageGatewayFromEnvironment({
        environment: process.env,
        finalBucket: occurrenceStatementBucket,
        stagingBucket: occurrenceStatementBucket,
      }),
    }),
    clock: () => new Date(),
    createObjectId: () => crypto.randomUUID(),
    renderer: createOccurrenceStatementPdfGateway(),
    repository: new DrizzleOccurrenceStatementRepository(database),
    sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
  })
  const extraChargeBatches = createExtraChargeBatchesUseCase({
    batches: new DrizzleExtraChargeBatchRepository(database),
    charges: deliveryChargeRepository,
    createToken: createExtraChargeBatchToken,
    statement: {
      /**
       * ⚠️ O lote já foi fechado quando isto roda: a falha vira log, nunca uma resposta de erro que
       * faria o operador fechar de novo e girar o token do link já enviado à contratante.
       */
      generate: async (input) => {
        try {
          await occurrenceStatements.generate(input)
        } catch (error) {
          logger.error('extra_charge_batch.statement.generation_failed', {
            batchId: input.batchId,
            reason: error instanceof Error ? error.message : 'unknown',
          })
        }
      },
    },
  })
  const tripStopSchedules = createTripStopSchedulesUseCase({
    repository: new DrizzleTripStopScheduleRepository(database),
  })
  /**
   * O agendamento do portal escreve pela mesma máquina da 060 — a `tripStopSchedules` acima, não uma
   * cópia. É a ADR-0050 §6: nenhuma regra de agendamento mora no portal.
   */
  const readContractorDeliveryPage = createReadContractorDeliveryPageUseCase({
    repository: contractorPortalRepository,
  })
  const readContractorDeliverySummary = createReadContractorDeliverySummaryUseCase({
    clock: () => new Date(),
    repository: contractorPortalRepository,
  })
  const contractorPortalSettings = new DrizzleContractorPortalSettingsRepository(database)
  const readContractorDeliveryBreakdowns = createReadContractorDeliveryBreakdownsUseCase({
    clock: () => new Date(),
    repository: contractorPortalRepository,
    settings: contractorPortalSettings,
  })
  const readContractorOccurrenceStages = createReadContractorOccurrenceStagesUseCase({
    repository: contractorPortalRepository,
  })
  const readContractorRecipientDwell = createReadContractorRecipientDwellUseCase({
    repository: contractorPortalRepository,
  })
  const readContractorDeliveryRoutes = createReadContractorDeliveryRoutesUseCase({
    repository: contractorPortalRepository,
  })
  const readContractorServedRecipients = createReadContractorServedRecipientsUseCase({
    clock: () => new Date(),
    repository: contractorPortalRepository,
    settings: contractorPortalSettings,
  })
  const readContractorCoverageCities = createReadContractorCoverageCitiesUseCase({
    clock: () => new Date(),
    repository: contractorPortalRepository,
    settings: contractorPortalSettings,
  })
  const readContractorPortalFeatures = createReadContractorPortalFeaturesUseCase({
    readPickupsEnabled: (input) => contractorPortalRepository.readPickupsEnabled(input),
    settings: contractorPortalSettings,
  })
  // Spec 354 T4.3: o assistente do portal — motor por regras, respondedores sobre o recorte e a fila sem resposta.
  const contractorAssistantData = new DrizzleContractorAssistantRepository(database)
  const contractorAssistantQuestions = new DrizzleContractorAssistantQuestionRepository(database)
  const contractorAssistantQuestionAdmin = new DrizzleContractorAssistantQuestionAdminRepository(
    database,
  )
  const contractorAssistantResponder = createContractorAssistantResponder({
    data: contractorAssistantData,
  })
  const askContractorAssistant = createAskContractorAssistantUseCase({
    ask: createAskContractorAssistant({
      cities: createContractorAssistantCityCache({
        source: contractorAssistantData.listScopeCities,
      }),
      responder: contractorAssistantResponder,
    }),
    clock: () => new Date(),
    logger,
    newId: () => Bun.randomUUIDv7(),
    portal: contractorPortalRepository,
    questions: contractorAssistantQuestions,
    responder: contractorAssistantResponder,
    settings: contractorPortalSettings,
  })
  const readContractorDeliveryEvents = createReadContractorDeliveryEventsUseCase({
    repository: contractorPortalRepository,
  })
  const readContractorDeliveryLocation = createReadContractorDeliveryLocationUseCase({
    locations: tripLocationRepository,
    repository: contractorPortalRepository,
  })
  const scheduleContractorDelivery = createScheduleContractorDeliveryUseCase({
    repository: contractorPortalRepository,
    schedules: { save: (input) => tripStopSchedules.save(input) },
  })
  /** Comprovantes no portal: os bytes passam pela API, no bucket que o próprio objeto guarda. */
  const contractorProofs = new DrizzleContractorDeliveryProofRepository(database)
  const contractorProofStorage = createNfeStorageGatewayFromEnvironment({
    environment: process.env,
    finalBucket: occurrenceStatementBucket,
    stagingBucket: occurrenceStatementBucket,
  })
  const listContractorDeliveryProofs = createReadContractorDeliveryProofsUseCase({
    proofs: contractorProofs,
    repository: contractorPortalRepository,
  })
  const readContractorDeliveryProofImage = createReadContractorDeliveryProofImageUseCase({
    proofs: contractorProofs,
    repository: contractorPortalRepository,
    storage: contractorProofStorage,
  })
  const exportContractorProofPdf = createExportContractorProofPdfUseCase({
    clock: () => new Date(),
    proofs: contractorProofs,
    renderer: createTripProofPdfGateway({ logger }),
    report: new DrizzleTripProofReportRepository(database),
    repository: contractorPortalRepository,
    storage: contractorProofStorage,
  })
  const contractorProofExportRepository = new DrizzleContractorProofExportRepository(database)
  const requestContractorProofExport = createRequestContractorProofExportUseCase({
    clock: () => new Date(),
    portal: contractorPortalRepository,
    proofs: contractorProofs,
    repository: contractorProofExportRepository,
  })
  /** O ciclo do lançamento é o da 060 — o portal acrescenta o recorte, não uma segunda máquina. */
  const contractorExtraCharges = createContractorExtraChargesUseCase({
    batches: {
      decide: (input) => extraChargeBatches.decide(input),
      readReport: (input) => extraChargeBatches.readReport(input),
    },
    repository: contractorPortalRepository,
  })
  const deliveryClients = createDeliveryClientsUseCase({
    repository: new DrizzleDeliveryClientRepository(database),
  })
  const deliveryClientEmails = createDeliveryClientEmailsUseCase({
    repository: new DrizzleDeliveryClientEmailRepository(database),
  })
  const tripStopNfeXml = createTripStopNfeXmlUseCase({
    repository: new DrizzleTripStopNfeXmlRepository(database),
  })
  const deliveryClientWhatsApp = createDeliveryClientWhatsAppUseCase({
    repository: new DrizzleDeliveryClientWhatsAppRepository(database),
  })
  const settingsRepository = new DrizzleCompanySettingsRepository(database)
  const scheduledDistributionRepository = new DrizzleScheduledDistributionRepository(database)
  const distributionCursorRepository = new DrizzleDistributionCursorRepository(database)
  const federalTaxSettingsRepository = new DrizzleFederalTaxSettingsRepository(database)
  const driverAllowanceSettingsRepository = new DrizzleDriverAllowanceSettingsRepository(database)
  const freightQuoteSettingsRepository = new DrizzleFreightQuoteSettingsRepository(database)
  const locationRetentionDependencies = {
    now: () => new Date(),
    settings: new DrizzleLocationRetentionSettingsRepository(database),
  }
  const audioTranscriptionDependencies = {
    maxDurationMs: audioTranscriptionMaxDurationMs,
    settings: new DrizzleAudioTranscriptionSettingsRepository(database),
  }
  const nfseProviderDependencies = {
    settings: new DrizzleNfseProviderSettingsRepository(database),
  }
  const driverOccurrenceEmailDependencies = {
    settings: new DrizzleDriverOccurrenceEmailSettingsRepository(database),
  }
  const salespersonDependencies = { salespeople: new DrizzleSalespersonRepository(database) }
  const contractorAutomationDependencies = {
    automations: new DrizzleContractorAutomationRepository(database),
  }
  const cargoSettingsRepository = new DrizzleCargoSettingsRepository(database)
  const cargoVolumeFactorRepository = new DrizzleCargoVolumeFactorRepository(database)
  const fuelPriceRepository = new DrizzleFuelPriceRepository(database)
  const tollBoothChargeRepository = new DrizzleTollBoothChargeRepository(database)
  const tollBoothSightingRepository = new DrizzleTollBoothSightingRepository(database)
  const companyEnergyRepository = new DrizzleCompanyEnergyRepository(database)
  const companyLogoRepository = new DrizzleCompanyLogoRepository(database)
  const companyContactsRepository = new DrizzleCompanyContactsRepository(database)
  const companyContacts = createCompanyContactsUseCase({ contacts: companyContactsRepository })
  const landingSettings = createLandingSettingsUseCase({
    companyContactsRepository,
    companyGroupRepository: createDrizzleCompanyGroupRepository(database),
    landingCompanyId: undefined,
    landingSettingsRepository: createDrizzleLandingSettingsRepository(database),
    mobileAuthentication: resolveMobileAuthentication({
      clientId: keycloak.mobileClientId,
      issuer: keycloak.issuer,
    }),
  })
  const aggregateApplications = createAggregateApplicationsUseCase({
    // `inviteCompanyUser` nasce adiante no mesmo escopo; só é chamado depois de tudo montado
    account: { execute: (input) => inviteCompanyUser.execute(input) },
    logger,
    companyGroupRepository: createDrizzleCompanyGroupRepository(database),
    landingCompanyId: undefined,
    repository: createDrizzleAggregateApplicationRepository(database),
  })
  const certificateRepository = new DrizzleDigitalCertificateRepository(database)
  const companyProfileLookupGateway = createFiscalCompanyProfileLookupGateway()
  const freightRepository = new DrizzleFreightRepository(database)
  const freightSimulationRepository = new DrizzleFreightSimulationRepository(database)
  const freightRuleListRepository = new DrizzleFreightRuleListRepository(database)
  const freightCalculationListRepository = new DrizzleFreightCalculationListRepository(database)
  const fleetFuelPriceGateway = new CompanyFuelPriceGateway(fuelPriceRepository)
  const fleetVehicleRepository = new DrizzleFleetVehicleRepository({
    database,
    fuelPrices: fleetFuelPriceGateway,
  })
  const fleetDriverRepository = new DrizzleFleetDriverRepository(database)
  const driverScoreRepository = new DrizzleDriverScoreRepository(database)
  const crewSettingsRepository = new DrizzleCrewSettingsRepository(database)
  const pendingItems = createListPendingItemsUseCase({
    sources: [
      createFleetBodyTypePendingItemSource({ database }),
      createAddressSuggestionPendingItemSource({ database }),
      createCanhotoOtherDocumentPendingItemSource({ database }),
      createContractorAddressChangePendingItemSource({ database }),
    ],
  })
  const freightRegionRepository = new DrizzleFreightRegionRepository(database)
  const fleetDriverRegionRepository = new DrizzleFleetDriverRegionRepository(database)
  const fleetDriverVehicleRepository = new DrizzleFleetDriverVehicleRepository({
    database,
    fuelPrices: fleetFuelPriceGateway,
  })
  const mdfeManifestRepository = new DrizzleMdfeManifestRepository(database)
  const mdfeIssuanceRepository = new DrizzleMdfeIssuanceRepository(database)
  const cargoLayoutLeaseOptions = {
    cargoLayoutLeaseMs: resolveCargoLayoutLeaseMs({
      baseBudgetMs: cargoLayoutTimeBudgetMs,
      maxAttempts: CARGO_LAYOUT_MAX_ATTEMPTS,
    }),
  }
  /**
   * Spec 168: construído aqui, cedo, para servir `tripRepository` — `GET /trips/:id` enriquece as
   * pendências de medição do baú com o mesmo lookup que `GET /trips/:id/cargo-layouts/:layoutId` já
   * usa. A instância é reaproveitada mais abaixo, onde os demais casos de uso de caixa a exigem.
   */
  const packageBoxRepository = new DrizzlePackageBoxRepository(database)
  const tripRepository = new DrizzleTripRepository(database, cargoLayoutLeaseOptions, {
    clock: businessCalendarClock,
    logger,
    packageBoxLookup: packageBoxRepository,
  })
  /** Spec 145 D7 (lazy): transação própria, fora da leitura do detalhe, com o mesmo lease do worker. */
  const cargoLayoutRequestRepository = new DrizzleCargoLayoutRequestRepository(
    database,
    cargoLayoutLeaseOptions,
  )
  const requestCargoLayout = createRequestCargoLayoutUseCase({
    repository: cargoLayoutRequestRepository,
  })
  /** Spec 145 T11: a prévia lê a planta pelo hash, e a tela pergunta de novo pelo id. */
  const cargoLayoutLookup = new DrizzleCargoLayoutLookupRepository(
    database,
    cargoLayoutLeaseOptions,
  )
  const tripDocumentRepository = new DrizzleTripDocumentRepository(database)
  const tripDocumentBatchRepository = new DrizzleTripDocumentBatchRepository(database)
  const nfeXmlAutomaticDelivery = createNfeXmlAutomaticDeliveryFor(database, logger)
  const tripRouteRepository = new DrizzleTripRouteRepository(
    database,
    cargoLayoutLeaseOptions,
    nfeXmlAutomaticDispatchHooks(nfeXmlAutomaticDelivery),
  )
  const tripStopLookupRepository = new DrizzleTripStopLookupRepository(database)
  const deliveryAddressOverrideRepository = new DrizzleDeliveryAddressOverrideRepository(
    database,
    cargoLayoutLeaseOptions,
  )
  const currentDriverTripRepository = new DrizzleCurrentDriverTripRepository(database, logger)
  const driverRouteOccurrenceReader = createDrizzleDriverRouteOccurrenceReader({
    currentTrips: currentDriverTripRepository,
    database,
    logger,
  })
  /** Spec 252 T4.3 (D12): o aviso de feriado nas paradas de `GET /me/trips/current` — só a rota do app o recebe. */
  const driverHolidayWarnings = {
    calendar: new DrizzleHolidayWarningRepository(database, businessCalendarClock.now),
    contexts: new DrizzleDriverStopHolidayContextRepository(database),
    logger,
  }
  /** Spec 248 T5.4: o estado do retorno da contratante nas notas de `GET /me/trips/current` — só a rota do app o recebe. */
  const driverContractorReplies = {
    logger,
    reader: new DrizzleDriverDocumentContractorReplyRepository(database),
  }
  /** Spec 350 D4: o ícone da carta de correção nas notas de `GET /me/trips/current` — só a rota do app o recebe. */
  const driverCorrectionLetters = {
    logger,
    reader: {
      listByAccessKey: (input: {
        readonly accessKeys: readonly string[]
        readonly companyId: string
      }) => loadCorrectionLetterBadgesByAccessKey(database, input),
    },
  }
  /** Spec 317 (E7, RF13): o selo "possível cobrança" nas paradas de `GET /me/trips/current` — só a rota do app o recebe. */
  const driverChargeSeal = {
    logger,
    reader: new DrizzleDriverStopChargeSealRepository(database),
  }
  const fieldTripTargetRepository = new DrizzleFieldTripTargetRepository(database)
  /**
   * Spec 079: o aviso configurável da ocorrência de nota, para quem despachou a viagem. Um só para
   * a rota do galpão e para o lote do escritório (spec 156 T7.3).
   */
  const occurrenceNotifier = createOccurrenceNotifier({
    logger,
    queryable: database,
    send: (params) =>
      notifications.useCases.sendNotification.execute({
        ...params,
        locale: NOTIFICATION_DEFAULT_LOCALE,
      } as never),
  })
  const officeOccurrenceBatches = new DrizzleOfficeOccurrenceBatchUnitOfWork(
    database,
    resolveStorageBucket(environment),
    driverStopReminders,
  )
  const tripValuationQuery = new DrizzleTripValuationQuery(database, logger)
  const routeGeometryVehicleAxlesQuery = createRouteGeometryVehicleAxlesQuery(database)
  /**
   * Spec 097: de onde a viagem parte. A porta é montada por empresa nos três chamadores abaixo,
   * porque `readRouteGeometry` conhece pontos, nunca tenant.
   */
  const routeDepotQuery = createRouteDepotQuery(database)
  const tollBoothRepository = createDrizzleTollBoothRepository(database)
  const tollBoothCatalogRepository = createDrizzleTollBoothCatalogRepository(database)
  const tollBoothExtractRepository = createDrizzleTollBoothExtractRepository(database)
  // Spec 154 T503, defeito 2: uma cópia por processo, compartilhada pelas rotas que leem e pelas
  // que invalidam (ajuste, remoção de ajuste, recarga do catálogo).
  const tollBoothAxleChargeGapCache = createInMemoryTollBoothAxleChargeGapCache({
    clock: { now: () => new Date() },
  })
  const tripFinancialResultRepository = new DrizzleTripFinancialResultRepository(database)
  const financialSummaryQuery = new DrizzleFinancialSummaryQuery(database)
  const crewCostComparisonQuery = new DrizzleCrewCostComparisonQuery(database)
  const tripCostRepository = new DrizzleTripCostRepository(database)
  const tripRevenueRepository = new DrizzleTripRevenueRepository(database)
  const companyEntryKindRepository = new DrizzleCompanyEntryKindRepository(database)
  const expensesPorts = createDrizzleExpensesPorts(database)
  const applicableFreightRuleQuery = new DrizzleApplicableFreightRuleQuery(database)
  /** Spec 325 T1.4b: a linha da pessoa na parcela vem da mesma valoração em lote da lista de viagens (259). */
  const expenseOccurrenceTripPorts = createDrizzleExpenseOccurrenceTripPorts(database, {
    readPersonParcels: createTripPersonParcelReader({
      findApplicableRule: (query) => applicableFreightRuleQuery.findApplicableRule(query),
      readValuationContexts: (query) => tripValuationQuery.readValuationContexts(query),
    }),
  })
  /** Spec 325 T4.5: o resultado e o rateio leem a mesma valoração em lote da lista de viagens (259). */
  const expenseResultPorts = createDrizzleExpenseResultPorts(database, {
    findApplicableRule: (query) => applicableFreightRuleQuery.findApplicableRule(query),
    readValuationContexts: (query) => tripValuationQuery.readValuationContexts(query),
  })
  const expenseForecastPorts = createDrizzleExpenseForecastPorts(database, expenseResultPorts)
  const driverFieldReports = new DrizzleDriverFieldReportUnitOfWork(
    database,
    resolveStorageBucket(environment),
    logger,
    driverStopReminders,
  )
  /**
   * Spec 161 T8: a reserva e a liquidação da chave para o galpão — cada chamada abre sua própria
   * transação curta (não a mesma da escrita). É o que `FieldReportGuardInput.transaction` exige
   * (`Pick<DriverFieldReportTransactionPort, 'claim' | 'settle'>`); a resiliência do reenvio não
   * depende de as duas estarem na mesma transação — `withFieldReport` já trata `resultId: null`
   * como "roda de novo" (`trip-field-report.port.ts`), então uma falha entre o `claim` e o efeito
   * converge no próximo reenvio, em vez de travar a chave para sempre.
   */
  const fieldReportGuardTransaction = {
    claim: (input: Parameters<DriverFieldReportTransactionPort['claim']>[0]) =>
      driverFieldReports.execute((transaction) => transaction.claim(input)),
    settle: (input: Parameters<DriverFieldReportTransactionPort['settle']>[0]) =>
      driverFieldReports.execute((transaction) => transaction.settle(input)),
  }
  const deliveryProofRepository = new DrizzleDeliveryProofRepository(
    database,
    resolveStorageBucket(environment),
  )
  const deliveryProofSettingsRepository = new DrizzleDeliveryProofSettingsRepository(database)
  const occurrenceAttachmentOverridesRepository =
    new DrizzleOccurrenceAttachmentOverridesRepository(database)
  const tripPlannedRouteRepository = new DrizzleTripPlannedRouteRepository(database)
  /**
   * Spec 153 T201 (substitui a spec 090 T11): congela a rota inteira — traçado, métricas e
   * pedágio — na mesma chamada que planeja o roteiro, com o mesmo roteirizador, catálogo de
   * praças e barracão que `readTripRouteGeometry` já usa para o mapa — nunca uma segunda rota,
   * que poderia discordar (D4).
   */
  const tripRouteTollFreezer = {
    freeze: (input: {
      readonly companyId: string
      readonly routeChoice?: RouteChoice
      readonly tripId: string
    }) =>
      freezeTripPlannedRoute({
        ...(input.routeChoice === undefined ? {} : { choice: input.routeChoice }),
        companyId: input.companyId,
        depot: {
          readDepot: () => routeDepotQuery.readDepot({ companyId: input.companyId }),
          readDescription: () => routeDepotQuery.readDescription({ companyId: input.companyId }),
        },
        geometry:
          routingMatrixUrl === undefined
            ? { readRouteGeometry: async () => null }
            : createOsrmRouteGeometryGateway({ baseUrl: routingMatrixUrl }),
        repository: tripPlannedRouteRepository,
        tollBooths: createCompanyScopedTollBoothGateway({
          catalog: tollBoothRepository,
          charges: tollBoothChargeRepository,
          companyId: input.companyId,
        }),
        tripId: input.tripId,
      }),
  }
  /** Spec 220 T6.8: a conferência do canhoto escreve veredito e trilha na mesma transação. */
  const canhotoReviewUnitOfWork = new DrizzleCanhotoReviewUnitOfWork(database)
  const canhotoMoveUnitOfWork = new DrizzleCanhotoMoveUnitOfWork(database)
  const canhotoDismissUnitOfWork = new DrizzleCanhotoDismissUnitOfWork(database)
  /** RF12/D6: a fila de revisão (`move`/`swap`, spec 148) recalcula com o mesmo congelador (T206). */
  const tripDocumentReviewRepository = new DrizzleTripDocumentReviewRepository(
    database,
    cargoLayoutLeaseOptions,
    tripRouteTollFreezer,
    logger,
  )
  /** Spec 164 T5/T7: as ações internas da tratativa da ocorrência. */
  /** Spec 266 RF9 / ADR-0105: os avisos "resolvida" (tripulação) e "reaberta" (quem resolveu), depois do commit. */
  const occurrenceResolutionMemberships = new DrizzleMembershipRepository(database)
  const occurrenceResolutionNotifier = createOccurrenceResolutionNotifier({
    canUserResolveOccurrences: async ({ companyId, userId }) => {
      const membership = await occurrenceResolutionMemberships.findActiveByUserAndCompany({
        companyId,
        userId,
      })
      if (membership === null) return false
      return resolveCompanyPermissions({
        granted: membership.grantedPermissions,
        roles: membership.roles,
      }).has('occurrences.resolve')
    },
    logger,
    queryable: database,
    send: (params) =>
      notifications.useCases.sendNotification.execute({
        ...params,
        locale: NOTIFICATION_DEFAULT_LOCALE,
      }),
  })
  const occurrenceCaseRepository = new DrizzleOccurrenceCaseRepository(
    database,
    occurrenceResolutionNotifier,
  )
  const occurrenceCaseUseCase = createOccurrenceCaseUseCase({
    repository: occurrenceCaseRepository,
  })
  /** Spec 164 T14a: só leitura — a proposta de reentrega. */
  const redeliveryProposalRepository = new DrizzleRedeliveryProposalRepository(database)
  /** Spec 164 T14b: executa e registra a proposta de reentrega na mesma transação. */
  const redeliveryApplicationRepository = new DrizzleRedeliveryApplicationRepository(
    database,
    cargoLayoutLeaseOptions,
  )
  /** Spec 164 T17: a ponte acerto → cobrança — `findChargeParties` é a mesma consulta da sugestão recorrente. */
  const occurrenceSettlementChargeRepository = new DrizzleOccurrenceSettlementChargeRepository(
    (input) => deliveryChargeRepository.findChargeParties(input),
  )
  /** Spec 164 T13/T18: o acerto por item, com o pagador, e o ressarcimento de quem pagou. */
  const occurrenceSettlementRepository = new DrizzleOccurrenceSettlementRepository(
    database,
    occurrenceSettlementChargeRepository,
  )
  const recordOccurrenceSettlement = createRecordOccurrenceSettlementUseCase({
    repository: occurrenceSettlementRepository,
  })
  const reimburseOccurrenceSettlement = createReimburseOccurrenceSettlementUseCase({
    repository: occurrenceSettlementRepository,
  })
  const findOccurrenceSettlement = createFindOccurrenceSettlementUseCase({
    repository: occurrenceSettlementRepository,
  })
  /** Spec 164 T10: mesmo escritor único de transição do escritório (T4/T5) — só muda o ator. */
  const decideOccurrenceCase = createDecideOccurrenceCaseUseCase({
    cases: {
      transition: (input) => occurrenceCaseRepository.transition(input),
    },
    occurrences: {
      findDetail: (input) => findContractorOccurrenceDetail(database, input),
      list: (input) => listContractorOccurrences(database, input),
    },
    repository: contractorPortalRepository,
  })
  /**
   * Spec 323: a ordem das paradas do rascunho pela estrada. Sem `ROUTING_MATRIX_URL` o ordenador não existe e as
   * paradas ficam na ordem de chegada, como antes. O vínculo recongela a rota depois (sem congelador aqui); o botão
   * "Ordenar paradas" passa o congelador.
   */
  const draftStopOrderRepository = createDrizzleDraftStopOrderRepository(database)
  const roadMatrix =
    routingMatrixUrl === undefined
      ? undefined
      : createOsrmRoadMatrixGateway({ baseUrl: routingMatrixUrl })
  const draftStopOrderBase = {
    depot: {
      readDepot: (input: { readonly companyId: string }) => routeDepotQuery.readDepot(input),
    },
    logger,
    matrix: roadMatrix,
    reorder: tripRouteRepository,
    repository: draftStopOrderRepository,
  }
  const draftStopOrderer = createOrderDraftTripStops(draftStopOrderBase)
  const draftStopOrdererWithFreeze = createOrderDraftTripStops({
    ...draftStopOrderBase,
    routeFreezer: tripRouteTollFreezer,
  })
  const tripLifecycle = createTripLifecycleUseCase({
    batchRepository: tripDocumentBatchRepository,
    deliveryAddressOverrideRepository,
    documentRepository: tripDocumentRepository,
    locationRepository: tripStopLookupRepository,
    logger,
    routeFreezeLogger: logger,
    routeRepository: tripRouteRepository,
    /**
     * ADR-0104: parada sem ponto é resolvida no provedor (Google) ao planejar a rota, sob o teto da
     * ADR-0062. Sem `GOOGLE_MAPS_API_KEY` não há resolvedor e o planejamento segue como antes.
     */
    ...(googleMapsApiKey === undefined
      ? {}
      : {
          stopPointResolver: createTripStopPointResolver({
            listAddressKeysWithoutLocation: (resolverInput) =>
              tripRouteRepository.listAddressKeysWithoutLocation(resolverInput),
            logger,
            maxPerPlan: TRIP_STOP_POINTS_PER_PLAN,
            quota: {
              countInWindow: (quotaInput) =>
                createDrizzleGeocodingRefinementRepository(database).countInWindow(quotaInput),
              limit: GEOCODING_REFINEMENT_WINDOW_LIMIT,
            },
            refine: (refineInput) =>
              createRefineAddressUseCase({
                components: createDrizzleAddressComponentsSource(database),
                geocoding: createGoogleGeocodingGateway({ apiKey: googleMapsApiKey }),
                repository: createDrizzleGeocodedAddressRepository(database),
                trail: createDrizzleGeocodingRefinementRepository(database),
              }).refine(refineInput),
          }),
        }),
    stopRepository: tripStopLookupRepository,
    suggestCharges: suggestDeliveryCharges,
    tollFreezer: tripRouteTollFreezer,
    trackingRepository: tripLocationRepository,
  })
  /**
   * Spec 348 T4c (D23): o pedido de alteração de endereço da contratante. Confirmar aplica o mesmo
   * desvio de endereço do painel (`tripLifecycle.overrideDeliveryAddress`), com o operador como ator.
   */
  const contractorAddressChange = createContractorAddressChangeUseCase({
    applyOverride: (input) => tripLifecycle.overrideDeliveryAddress.execute(input),
    repository: new DrizzleContractorAddressChangeRepository(database),
    resolveScope: (input) => contractorPortalRepository.resolveScope(input),
  })
  const cteBatchRepository = new DrizzleCteBatchRepository(database)
  const cteEmissionProfileRepository = new DrizzleCteEmissionProfileRepository(database)
  const nfseProfileRepository = new DrizzleNfseProfileRepository(database)
  const nfseInvoiceRepository = new DrizzleNfseInvoiceRepository(database)
  const billingRepository = new DrizzleBillingRepository(database)
  const cteIssuanceRepository = new DrizzleCteIssuanceRepository(database)
  const operationsRepository = new DrizzleOperationsRepository(database)
  const nfeImportRepository = new DrizzleNfeImportRepository(database)
  const storageBucket = resolveStorageBucket(environment)
  const storageGateway = createNfeStorageGatewayFromEnvironment({
    environment,
    finalBucket: storageBucket,
    stagingBucket: storageBucket,
  })
  const tollBoothExtractStorage = createTollBoothExtractStorageGateway({
    bucket: storageBucket,
    storage: storageGateway,
  })
  const storedObjectRepository = new DrizzleStoredObjectRepository(database)
  /** Spec 179 T202: o link entre a URL assinada e a viagem, e a confirmação do objeto de verdade. */
  const occurrenceUploadRepository = new DrizzleOccurrenceUploadRepository(database)
  const nfeDocumentRepository = new DrizzleNfeDocumentRepository(database, storageGateway, logger)
  /**
   * A prontidão da viagem classifica pela mesma porta da listagem de notas, e por isso nasce depois
   * dela: duas contas para o documento de saída fariam a viagem e a tela de notas discordarem.
   */
  const tripFiscalReadinessQuery = new DrizzleTripFiscalReadinessQuery(
    database,
    nfeDocumentRepository,
  )
  const automaticManifestRepository = new DrizzleAutomaticManifestRepository({
    database,
    readiness: tripFiscalReadinessQuery,
  })
  const listNfeDocumentEvents = createListNfeDocumentEvents({
    repository: new DrizzleNfeDocumentEventRepository(database),
  })
  const cameraMeasurementSettingsRepository = new DrizzleCameraMeasurementSettingsRepository(
    database,
  )
  const packageBoxMeasurementExportRepository = new DrizzlePackageBoxMeasurementExportRepository(
    database,
  )
  const viewPreferencesRepository = new DrizzleViewPreferencesRepository(database)
  const fingerprintService = createIdempotencyFingerprintService({ key: idempotencyHmacKey })
  /** Spec 183 T651 (RF21): a conversa da contratante pelo portal, com o recorte da 164. */
  const contractorPortalConversation = createContractorPortalConversationUseCase({
    /** Spec 286 T3: declarado mais abaixo, junto do Evolution; só é chamado depois da subida. */
    clientWhatsApp: {
      /** Spec 292 T7: e, logo depois, o retorno do boleto ao grupo do pedido. */
      dispatch: async (params) => {
        await contractorReplyClientWhatsApp.dispatch(params)
        void whatsappGroupBoletoReturns.dispatch(params)
      },
    },
    clock: () => new Date(),
    /** Spec 248 T4.6b: the driver bell notice of the automatic delivery, after the commit. */
    deliveryNotifier: createContractorReplyDeliveryNotifier({
      driverNotifier: createDriverConversationNotifier({
        logger,
        send: (params) =>
          notifications.useCases.sendNotification.execute({
            ...params,
            locale: NOTIFICATION_DEFAULT_LOCALE,
          } as never),
      }),
    }),
    fingerprintService,
    newRef: createPublicRef,
    /** Spec 276 T2: the boleto check reads the text layer the generator wrote, never OCR. */
    readPdfText: extractPdfTextLayer,
    scopes: contractorPortalConversationScopes,
    storage: storageGateway,
    unitOfWork: createDrizzleContractorPortalConversationUnitOfWork(database),
  })
  const requestImport = createRequestNfeImportUseCase({
    fingerprintService,
    unitOfWork: nfeImportRepository,
  })
  const distributionStatusRepository = new DrizzleNfeDistributionStatusRepository(database)
  const getDistributionStatus = createGetNfeDistributionStatusUseCase({
    clock: { now: () => new Date() },
    reader: distributionStatusRepository,
  })
  const getLastJobRun = createGetLastJobRunUseCase({ reader: distributionStatusRepository })
  const getScheduledDistribution = createGetScheduledDistributionStatusUseCase({
    clock: { now: () => new Date() },
    port: new DrizzleScheduledDistributionStatusRepository(database),
  })
  const accessKeyLookupRepository = new DrizzleNfeAccessKeyLookupRepository(database)
  const requestAccessKeyLookup = createRequestAccessKeyLookupUseCase({
    clock: { now: () => new Date() },
    fingerprintService,
    unitOfWork: accessKeyLookupRepository,
  })
  const getAccessKeyLookup = createGetAccessKeyLookupUseCase({ reader: accessKeyLookupRepository })
  const getImport = createGetNfeImportUseCase({ repository: nfeImportRepository })
  const listImports = createListNfeImportsUseCase({ repository: nfeImportRepository })
  const reprocessImport = createReprocessNfeImportUseCase({ unitOfWork: nfeImportRepository })
  const previewReprocess = createPreviewNfeImportReprocessUseCase({
    repository: nfeImportRepository,
  })
  const freightRules = createFreightRulesUseCase({
    fingerprintService,
    unitOfWork: freightRepository,
  })
  const freightSimulation = createFreightSimulationUseCase({
    fingerprintService,
    unitOfWork: freightSimulationRepository,
  })
  const fleetVehicles = createFleetVehiclesUseCase({ repository: fleetVehicleRepository })
  const freightRegions = createFreightRegionsUseCase({ repository: freightRegionRepository })
  const freightRegionImport = createImportFreightRegionsUseCase({
    repository: freightRegionRepository,
  })
  const fleetDriverRegions = createFleetDriverRegionsUseCase({
    drivers: {
      exists: async (input) => (await fleetDriverRepository.findById(input)) !== null,
    },
    repository: fleetDriverRegionRepository,
  })
  const fleetDriverVehicles = createFleetDriverVehiclesUseCase({
    driverRepository: fleetDriverRepository,
    repository: fleetDriverVehicleRepository,
  })
  const fleetVehicleCatalog: FleetVehicleCatalogPort =
    vehicleCatalog === null
      ? {
          listBrands: async () => ({ items: [], source: 'unavailable' }),
          listModels: async () => ({ items: [], source: 'unavailable' }),
        }
      : createCachedVehicleCatalogGateway({
          gateway: createFipeVehicleCatalogGateway({
            configuration: vehicleCatalog,
            fetch: (target, init) => fetch(target, init),
          }),
          logger,
          successTtlMilliseconds: vehicleCatalog.cacheHours * 60 * 60 * 1000,
        })
  // A escada da busca de CEP: as tabelas da instalação correm em paralelo, e os dois provedores
  // públicos só são chamados quando a casa não soube o endereço inteiro (ADR pendente da spec 050)
  const lookupPostalCode = createLookupPostalCodeUseCase({
    directory: new DrizzlePostalCodeRepository(database),
    provider: createPostalCodeGateway({
      configuration: postalCodeProviders,
      fetch: (target, init) => fetch(target, init),
    }),
  })
  /** O relatório de endereços a corrigir, alimentado pelo lote de medição (spec 084, ADR-0061). */
  const addressReportRepository = createDrizzleAddressReportRepository(database)
  const readAddressReport = createReadAddressReportUseCase({ repository: addressReportRepository })
  /** O pedido de correção de endereço à contratante (spec 150). */
  const addressCorrectionRepository = new DrizzleAddressCorrectionRepository(database)
  const saveAddressCorrectionDraft = createSaveAddressCorrectionDraftUseCase({
    addressCorrectionRepository,
    addressReportRepository,
  })
  const listAddressCorrectionRequests = createListAddressCorrectionRequestsUseCase({
    repository: addressCorrectionRepository,
  })
  const mdfeManifests = createMdfeManifestsUseCase({ repository: mdfeManifestRepository })
  const previewMdfeManifest = createPreviewMdfeManifestUseCase({
    repository: mdfeManifestRepository,
  })
  const mdfeIssuance = createMdfeIssuanceUseCase({
    now: () => new Date(),
    repository: mdfeIssuanceRepository,
  })
  const trips = createTripUseCase({
    stopOrderer: draftStopOrderer,
    onDocumentsLinkedAfterDispatch: (input) => {
      void nfeXmlAutomaticDelivery.onDocumentsLinked(input)
    },
    /**
     * A coluna de valores de `/trips`: uma consulta para as notas da página inteira, e a busca de
     * regra de frete memoizada por chave. Ver `readTripRevenueTotals` — chamar `readTripValuation`
     * por linha seria N+1.
     */
    amounts: {
      read: (input) =>
        readTripRevenueTotals({
          ...input,
          repository: {
            findApplicableRule: (query) => applicableFreightRuleQuery.findApplicableRule(query),
            readDocumentsByTrip: (query) => tripValuationQuery.readDocumentsByTrip(query),
          },
        }),
    },
    /**
     * Spec 259: custo e margem da página, da mesma conta do painel de valoração, em lote. Só roda para
     * quem tem `trip.financials` (`includeFinancials`, decidido na rota).
     */
    financials: {
      read: (input) =>
        readTripListFinancials({
          ...input,
          logger,
          repository: {
            findApplicableRule: (query) => applicableFreightRuleQuery.findApplicableRule(query),
            readValuationContexts: (query) => tripValuationQuery.readValuationContexts(query),
          },
        }),
    },
    locations: tripLocationRepository,
    logger,
    /** Spec 259: peso e volume da linha de `/trips`, em lote, pelas mesmas políticas do detalhe. */
    occupancies: { read: (input) => readTripListOccupancies(database, { ...input, logger }) },
    repository: tripRepository,
    routeFreezer: tripRouteTollFreezer,
  })
  /** Spec 294 RF21: o "encerrar a rota" do atendente pelo WhatsApp chama esta mesma função. */
  whatsappTripCloseBridge.close = (input) => trips.close(input)
  const createTripMdfeManifest = createTripMdfeManifestUseCase({
    manifests: mdfeManifests,
    readiness: {
      countDischargeCities: (input) => tripFiscalReadinessQuery.countDischargeCities(input),
      read: (input) => readTripFiscalReadiness({ ...input, repository: tripFiscalReadinessQuery }),
    },
    trips,
  })
  const cteEmissionProfileCatalog = new DrizzleCteEmissionProfileCatalogRepository(
    cteEmissionProfileRepository,
  )
  const cteBatches = createCteBatchUseCase({
    fingerprintService,
    profiles: cteEmissionProfileCatalog,
    unitOfWork: cteBatchRepository,
  })
  const cteEmissionProfiles = createCteEmissionProfilesUseCase({
    fingerprintService,
    unitOfWork: cteEmissionProfileRepository,
  })
  const envelopeProvider = createSecretEnvelopeProvider(envelopeKeyRing)
  const deliveryProofDocumentSecrets = createDeliveryProofDocumentSecretService({
    envelopeProvider,
  })
  /**
   * Spec 082 D8, spec 060 D4c: o que vem depois da ocorrência de parada — o aviso do motivo tipado
   * pelo trilho `notification.v1` que já existe (o `sendNotification` enfileira no RabbitMQ e o
   * worker renderiza; motivo sem template grava e segue) e a sugestão de cobrança. O motorista e o
   * escritório em nome dele usam os mesmos dois (spec 156 T15 M5).
   */
  const stopOccurrenceFollowUp = {
    notifier: createStopOccurrenceNotifier({
      logger,
      queryable: database,
      send: (params) =>
        notifications.useCases.sendNotification.execute({
          ...params,
          locale: NOTIFICATION_DEFAULT_LOCALE,
        } as never),
    }),
  }
  /** Spec 156 T6/T15: o canhoto do escritório, igual em `field-delivery` e `field-proof`. */
  const officeDeliveryProofAttachment = {
    newObjectId: () => crypto.randomUUID(),
    newProofId: () => crypto.randomUUID(),
    resolveSettings: (settings: { readonly companyId: string; readonly documentId: string }) =>
      deliveryProofRepository.resolveProofFieldSettings(settings),
    sealDocument: (seal: {
      readonly companyId: string
      readonly proofId: string
      readonly receiverDocument: string
    }) => deliveryProofDocumentSecrets.encrypt(seal),
    storage: createDeliveryProofStorage({ bucket: storageBucket, storage: storageGateway }),
  }
  const contractorMailRepository = new DrizzleContractorMailRepository(database)
  const contractorMailCredentialSecretService = createContractorMailCredentialSecretService({
    envelopeProvider,
  })
  const contractorMailSettings = createContractorMailSettingsUseCase({
    mxLookupGateway: createMxLookupGateway(),
    repository: contractorMailRepository,
    resendAccountGateway: createResendAccountGateway({
      fetch: (target, init) => fetch(target, init),
    }),
    secretService: contractorMailCredentialSecretService,
  })
  const sendContractorMailTestEmail = createSendContractorMailTestEmailUseCase({
    actorEmailResolver: createActorEmailRepository({ database }),
    repository: contractorMailRepository,
    secretService: contractorMailCredentialSecretService,
  })
  /** Spec 150 T301 (spec 143 T013): BOLA por `getContractor.execute`, antes de tocar em contatos. */
  const contractorContacts = createContractorContactsUseCase({
    getContractor: { execute: (input) => contractorRegistry.get(input) },
    repository: contractorMailRepository,
  })
  /** Spec 267: os responsáveis por ocorrências (cópia no e-mail); a contratante é conferida antes de tudo. */
  const occurrenceWatchers = createOccurrenceWatchersUseCase({
    getContractor: { execute: (input) => contractorRegistry.get(input) },
    repository: new DrizzleOccurrenceWatcherRepository(database),
  })
  /** Spec 150 T304: a conversa, a mensagem e o outbox do pedido de correção, numa transação só. */
  const sendAddressCorrectionMail = createSendAddressCorrectionMailUseCase({
    fingerprintService,
    secretService: contractorMailCredentialSecretService,
    unitOfWork: new DrizzleAddressCorrectionMailRepository(database),
  })
  /** Spec 286 (RF6): o estado e a prévia do modelo `correcao-endereco.padrao` do módulo de notificação. */
  const readAddressCorrectionMailTemplate = createReadAddressCorrectionMailTemplateUseCase({
    findTemplate: (params) => findActiveAddressCorrectionMailTemplate(database, params),
  })
  /**
   * Revisão final (item de segurança B3): resolve contratante + contatos ativos a partir do CNPJ
   * do corpo, sem passar pelo CNPJ na URL nem pedir `fleet.read` de `GET /contractors/by-tax-id`.
   */
  const findAddressCorrectionRecipients = createFindAddressCorrectionRecipientsUseCase({
    contractorLookup: addressCorrectionRepository,
    listContacts: { execute: (input) => contractorContacts.list(input) },
    logger,
    watchers: new DrizzleOccurrenceWatcherRepository(database),
  })
  const nfseEmissionProfiles = createNfseEmissionProfilesUseCase({
    fingerprintService,
    unitOfWork: nfseProfileRepository,
  })
  const whatsappChannel = createWhatsAppChannelUseCase({
    newChannelId: () => crypto.randomUUID(),
    repository: new DrizzleWhatsAppChannelRepository(database),
    secrets: createWhatsAppChannelSecretService({ envelopeProvider }),
  })
  const whatsappEvolutionRepository = new DrizzleWhatsAppEvolutionRepository(database)
  /** Spec 319 T5: a caixa de conversas do WhatsApp (assumir/devolver o chat). */
  const whatsappChatRepository = createDrizzleWhatsAppChatRepository(database)
  const whatsappInbox = createWhatsAppInboxUseCase({
    clock: () => new Date(),
    repository: whatsappChatRepository,
    /** Spec 319 T6: o atendente fala pelo Evolution da empresa, no ritmo do número (spec 289). */
    sender: createEvolutionDocumentSender({
      pacer: createEvolutionSendPacer({
        claimSlot: createDrizzleEvolutionSendSlotClaimer(database),
        maxWaitMs: 20_000,
      }),
      repository: new DrizzleWhatsAppEvolutionRepository(database),
      secrets: createWhatsAppEvolutionSecretService({ envelopeProvider }),
    }),
    takeover: createWhatsAppChatTakeoverService({
      clock: () => new Date(),
      repository: whatsappChatRepository,
    }),
  })
  /** Spec 289: o intervalo entre envios do número. Na API o envio é uma requisição: espera até 20 s, além disso recusa. */
  const evolutionSendPacer = createEvolutionSendPacer({
    claimSlot: createDrizzleEvolutionSendSlotClaimer(database),
    maxWaitMs: 20_000,
  })
  const whatsappEvolutionSecrets = createWhatsAppEvolutionSecretService({ envelopeProvider })
  const whatsappEvolutionWebhook = createEvolutionWebhook({
    apiPublicUrl,
    database,
    envelopeProvider,
    logger,
    resolveActor: createResolveWhatsAppActorUseCase({
      memberships: new DrizzleMembershipRepository(database),
      phones: new DrizzleWhatsAppPhoneRepository(database),
      tenantContext: new TenantContextService({
        repository: new DrizzleMembershipRepository(database),
      }),
    }),
  })
  /** Variável vazia (`.env.example`) ou endereço recusado desliga o "Criar e conectar"; nunca derruba a subida. */
  const evolutionProvisioner = buildEvolutionProvisioner({
    baseUrl: environment.EVOLUTION_BASE_URL,
    globalApiKey: environment.EVOLUTION_GLOBAL_API_KEY,
    logger,
  })
  const whatsappEvolution = createWhatsAppEvolutionUseCase({
    gateway: createEvolutionConnectionGateway(),
    logger,
    newSettingsId: () => crypto.randomUUID(),
    now: () => new Date(),
    ...(evolutionProvisioner === undefined ? {} : { provisioner: evolutionProvisioner }),
    repository: whatsappEvolutionRepository,
    secrets: whatsappEvolutionSecrets,
    webhook: whatsappEvolutionWebhook,
  })
  /** Spec 281 T5: o boleto por WhatsApp (Evolution) ao cliente, no trilho da 248/279; painel e app usam o mesmo. */
  const forwardContractorReplyByWhatsApp = createForwardContractorReplyByWhatsAppUseCase({
    attachments: {
      read: async (location) => readAllBytes(await storageGateway.getObjectStream(location)),
    },
    completion: createDrizzleContractorReplyWhatsAppCompletion(database),
    logger,
    now: () => new Date(),
    sender: createEvolutionDocumentSender({
      pacer: evolutionSendPacer,
      repository: whatsappEvolutionRepository,
      secrets: whatsappEvolutionSecrets,
    }),
    unitOfWork: createDrizzleContractorReplyWhatsAppUnitOfWork(database),
  })
  const contractorReplyWhatsAppOptions = createDrizzleContractorReplyWhatsAppReader(database)
  /** Spec 286 T3 (RF3/RF4): o boleto por WhatsApp que a entrega automática reservou, pelo mesmo Evolution. */
  const contractorReplyClientWhatsApp = createContractorReplyClientWhatsAppDispatcher({
    database,
    logger,
    readAttachment: async (location) =>
      readAllBytes(await storageGateway.getObjectStream(location)),
    sender: createEvolutionDocumentSender({
      pacer: evolutionSendPacer,
      repository: whatsappEvolutionRepository,
      secrets: whatsappEvolutionSecrets,
    }),
  })
  /**
   * Spec 292 T7: o boleto da contratante volta ao grupo de onde o pedido saiu (PDF, ou o aviso de que o cliente
   * recebeu). Roda depois do despacho do WhatsApp do cliente e depois da entrega do operador ao motorista.
   */
  const whatsappGroupBoletoReturns = createWhatsAppGroupBoletoReturnDispatcher({
    database,
    logger,
    readAttachment: async (location) =>
      readAllBytes(await storageGateway.getObjectStream(location)),
    sender: createEvolutionDocumentSender({
      pacer: evolutionSendPacer,
      repository: whatsappEvolutionRepository,
      secrets: whatsappEvolutionSecrets,
    }),
  })
  const nfseProviderCredentials = createNfseProviderCredentialsUseCase({
    secretService: createNfseCredentialSecretService({ envelopeProvider }),
    unitOfWork: nfseProfileRepository,
  })
  const nfseInvoices = createNfseInvoiceUseCase({
    now: () => new Date(),
    providerApiVersion: nfseProviderApiVersion,
    repository: nfseInvoiceRepository,
  })
  const nfseInvoiceQuery = createNfseInvoiceQueryUseCase({
    archive: createNfseFiscalDocumentArchiveGateway({ storage: storageGateway }),
    generatedPdf: createNfseGeneratedPdfGateway({
      logos: companyLogoRepository,
      renderer: renderNfseNacionalDanfse,
      storage: storageGateway,
    }),
    repository: nfseInvoiceRepository,
  })
  const cancelNfseInvoice = createNfseInvoiceCancellationUseCase({
    now: () => new Date(),
    repository: nfseInvoiceRepository,
  })
  const discardNfseInvoice = createNfseInvoiceDiscardUseCase({
    now: () => new Date(),
    repository: nfseInvoiceRepository,
  })
  const linkNfseInvoiceExternally = createNfseInvoiceExternalLinkUseCase({
    now: () => new Date(),
    repository: nfseInvoiceRepository,
  })
  const reissueNfseInvoice = createNfseInvoiceReissueUseCase({
    now: () => new Date(),
    providerApiVersion: nfseProviderApiVersion,
    repository: nfseInvoiceRepository,
  })
  const exportNfseDocuments = createExportNfseDocumentsUseCase({
    archive: createNfseArchiveGateway({ storage: storageGateway }),
    clock: () => new Date(),
    selection: createNfseExportSelection(database),
  })
  const previewCteBatches = createPreviewCteBatchUseCase({
    clock: { now: () => new Date() },
    profiles: cteEmissionProfileCatalog,
    reader: new DrizzleCteBatchPreviewRepository(database),
  })
  const cteBatchItemReader = new DrizzleCteBatchItemRepository(database)
  const listCteBatchItems = createListCteBatchItemsUseCase({ reader: cteBatchItemReader })
  const listCompanyCteItems = createListCompanyCteItemsUseCase({ reader: cteBatchItemReader })
  const summarizeCompanyCteItems = createSummarizeCompanyCteItemsUseCase({
    reader: cteBatchItemReader,
  })
  const billing = createBillingUseCase({
    clock: { now: () => new Date().toISOString() },
    fingerprintService,
    unitOfWork: billingRepository,
  })
  const invoiceDocuments = createInvoiceDocumentUseCase({
    archive: createInvoiceDocumentArchiveGateway({
      bucket: storageBucket,
      storage: storageGateway,
    }),
    clock: () => new Date(),
    createObjectId: () => crypto.randomUUID(),
    renderer: createInvoicePdfGateway(),
    repository: new DrizzleInvoiceDocumentRepository(database),
  })
  const cteIssuance = createCteIssuanceUseCase({
    documentDownload: createCteDocumentDownloadGateway({ storage: storageGateway }),
    fingerprintService,
    unitOfWork: cteIssuanceRepository,
  })
  const dactePdfGateway = createDactePdfGateway()
  const dacteXmlReader = createDacteXmlReaderGateway({ storage: storageGateway })
  const dacteLogoGateway = createDacteLogoGateway({ logos: companyLogoRepository })
  const exportCteDocuments = createExportCteDocumentsUseCase({
    archive: createCteArchiveGateway({ storage: storageGateway }),
    clock: () => new Date(),
    dacte: createDacteRendererGateway({ pdf: dactePdfGateway, xmlReader: dacteXmlReader }),
    logos: dacteLogoGateway,
    selection: createCteExportSelection(database),
  })
  const readMdfeDocument = createReadMdfeDocumentUseCase({
    downloads: createMdfeDocumentDownloadGateway({ storage: storageGateway }),
    renderer: createDamdfePdfGateway(),
    source: createMdfeDocumentSource(database),
    xmlReader: createMdfeXmlReaderGateway({ storage: storageGateway }),
  })
  const readCorrectionLetter = createReadCorrectionLetterUseCase({
    logger,
    reachable: { findReachableDocument: (query) => findDriverReachableDocument(database, query) },
    renderer: createDaccePdfGateway(),
    source: createDrizzleCorrectionLetterSource(database),
    xmlReader: createCorrectionLetterXmlReaderGateway({ storage: storageGateway }),
  })
  const renderDacte = createRenderDacteUseCase({
    logos: dacteLogoGateway,
    renderer: dactePdfGateway,
    source: createDacteSource(database),
    xmlReader: dacteXmlReader,
  })
  const operations = createOperationsUseCase({
    clock: { now: () => new Date().toISOString() },
    repository: operationsRepository,
  })
  const replace = createReplaceDigitalCertificateUseCase({
    certificateValidationGateway: createFiscalCertificateValidationGateway(),
    createCertificateId: () => crypto.randomUUID(),
    fingerprintService,
    repository: certificateRepository,
    secretService: createDigitalCertificateSecretService({ envelopeProvider }),
  })
  const geocodingRefinementRepository = createDrizzleGeocodingRefinementRepository(database)
  const companyUserRepository = new DrizzleCompanyUserRepository(database)
  const invitationRepository = new DrizzleInvitationRepository(database)
  const invitationDeliveryOutbox = new DrizzleInvitationDeliveryOutboxRepository(database)
  const invitationCodeSecret = createInvitationCodeSecretService({ envelopeProvider })
  const identityAccessGateway = createIdentityAccessGateway({
    clientId: keycloak.admin.clientId,
    clientSecret: keycloak.admin.clientSecret,
    issuer: keycloak.issuer,
  })
  const inviteCompanyUser = createInviteCompanyUserUseCase({
    envelopeProvider: invitationCodeSecret,
    identityGateway: identityAccessGateway,
    invitations: invitationRepository,
    issuer: keycloak.issuer,
    now: () => new Date(),
    outbox: invitationDeliveryOutbox,
    repository: companyUserRepository,
  })
  // Depois do convite: cadastrar motorista abre o usuário dele, então a frota depende da identidade
  /**
   * A coordenada da casa do motorista, uma vez por ficha (spec 097 D6). Sem `driverAddressLookupUrl`
   * a dependência nem existe — e o cadastro segue igual, porque o `homeGeocoder` é opcional.
   */
  const driverHomeGeocoder =
    environment.driverAddressLookupUrl === undefined
      ? undefined
      : createDriverHomeGeocoder({
          provider: createPhotonDriverHomeGateway({ baseUrl: environment.driverAddressLookupUrl }),
          repository: fleetDriverRepository,
        })
  const fleetDrivers = createFleetDriversUseCase({
    account: inviteCompanyUser,
    contacts: createIdentityContactDirectoryGateway({ identity: identityAccessGateway }),
    ...(driverHomeGeocoder === undefined ? {} : { homeGeocoder: driverHomeGeocoder }),
    logger,
    repository: fleetDriverRepository,
  })
  const fleetDriverScores = createFleetDriverScoresUseCase({
    clock: () => new Date(),
    drivers: fleetDriverRepository,
    listDrivers: (input) => fleetDrivers.list(input),
    scores: driverScoreRepository,
  })
  const listCompanyUsers = createListCompanyUsersUseCase({ repository: companyUserRepository })
  const backfillIdentityDocuments = createBackfillIdentityDocumentsUseCase({
    gateway: identityAccessGateway,
    repository: companyUserRepository,
  })
  const companyGroupRepository = new DrizzleCompanyGroupRepository(database)
  const groupAudit = createDrizzleGroupAudit(database)
  const identityGroupGateway = createIdentityGroupGateway({
    clientId: keycloak.admin.clientId,
    clientSecret: keycloak.admin.clientSecret,
    issuer: keycloak.issuer,
  })
  const assignCompanyUserRoles = createAssignCompanyUserRolesUseCase({
    repository: companyUserRepository,
  })
  const revealCompanyUsers = createRevealCompanyUsersUseCase({
    gateway: identityAccessGateway,
    repository: companyUserRepository,
  })
  const reconcileCompanyUsers = createReconcileCompanyUsersUseCase({
    gateway: identityAccessGateway,
    repository: companyUserRepository,
  })
  const resendCompanyUserCode = createResendCompanyUserCodeUseCase({
    envelopeProvider: invitationCodeSecret,
    invitations: invitationRepository,
    now: () => new Date(),
    outbox: invitationDeliveryOutbox,
    repository: companyUserRepository,
  })
  const changeCompanyUserStatus = createChangeCompanyUserStatusUseCase({
    identityGateway: identityAccessGateway,
    repository: companyUserRepository,
    whatsappPhones: new DrizzleWhatsAppPhoneRepository(database),
  })
  const replaceCompanyUserRoles = createReplaceCompanyUserRolesUseCase({
    repository: companyUserRepository,
  })
  const removeCompanyUserMembership = createRemoveCompanyUserMembershipUseCase({
    identityGateway: identityAccessGateway,
    repository: companyUserRepository,
    whatsappPhones: new DrizzleWhatsAppPhoneRepository(database),
  })
  const updateCompanyUserProfile = createUpdateCompanyUserProfileUseCase({
    identityGateway: identityAccessGateway,
    pictures: new DrizzleUserPictureRepository(database),
    repository: companyUserRepository,
    ...(apiPublicUrl === undefined ? {} : { publicBaseUrl: apiPublicUrl }),
  })
  const attachmentReviewRepository =
    createDrizzleAggregateApplicationAttachmentReviewRepository(database)
  /**
   * Code B6 (spec 189 T9.2): a mesma resolução para as três rotas de `me-location.routes.ts` — o
   * `GET` e o `PUT`/`POST` chamavam `findDriverIdByMembership` por dois caminhos separados, e uma
   * mudança na resolução (ex.: cache, outro repositório) só pegaria um dos dois por engano.
   */
  const resolveMeLocationDriverId = (input: {
    readonly companyId: string
    readonly membershipId: string
  }) => currentDriverTripRepository.findDriverIdByMembership(input)

  const userPictureUseCase = createUserPictureUseCase({
    identityGateway: identityAccessGateway,
    logger,
    ...(apiPublicUrl === undefined ? {} : { publicBaseUrl: apiPublicUrl }),
    repository: new DrizzleUserPictureRepository(database),
  })

  type RegisterDriverOccurrenceFromApp = MeTripDependencies['registerDriverOccurrence']
  const registerDriverOccurrenceFromApp: RegisterDriverOccurrenceFromApp = async (input) => {
    const occurrence = await registerDriverOccurrence({
      ...input,
      repository: {
        findConfirmedUpload: (query) => occurrenceUploadRepository.findConfirmedUpload(query),
        findOccurrenceType: (query) => findOccurrenceType(database, query),
        /** Spec 246 (RF6): a exceção do contratante/destinatário da nota vale no registro. */
        findOccurrenceTypeOverrides: (query) =>
          occurrenceAttachmentOverridesRepository.listOverridesForTypes({
            companyId: query.companyId,
            occurrenceTypeIds: [query.occurrenceTypeId],
          }),
        findReachableDocument: (query) => findDriverReachableDocument(database, query),
        listDocumentProducts: (query) => listDocumentProducts(database, query),
      },
      notifier: driverOccurrenceNotifier,
      /** Trava de uma viagem por vez: só o pedido do motorista no app; o escritório não passa por aqui. */
      tripLock: {
        enabled: driverTripLockEnabled,
        listOnRoadTripIds: (query) => listDriverOnRoadTripIds(database, query),
        minimumScore: driverTripLockMinScore,
        readScore: async (query) =>
          (
            await driverScoreRepository.readScores({
              companyId: query.companyId,
              driverIds: [query.driverId],
              now: new Date(),
            })
          ).get(query.driverId) ?? null,
      },
      unitOfWork: driverFieldReports,
    })
    /** Spec 183 T802: o aviso automático à contratante é do tipo, não do canal de registro. */
    automaticOccurrenceMail.announce({
      companyId: input.companyId,
      occurrenceIds: [occurrence.id],
    })
    return occurrence
  }
  const fieldReportHoldRepository = new DrizzleFieldReportHoldRepository(database)

  return [
    ...createCompanySettingsRoutes({
      getSettings: createGetCompanySettingsUseCase({ repository: settingsRepository }),
      lookupProfileByCnpj: {
        execute: ({ cnpj }) => companyProfileLookupGateway.lookupByCnpj({ cnpj }),
      },
      updateSettings: createUpdateCompanySettingsUseCase({
        fingerprintService,
        unitOfWork: settingsRepository,
      }),
    }),
    ...createScheduledDistributionRoutes({
      disable: createDisableScheduledDistributionUseCase({
        unitOfWork: scheduledDistributionRepository,
      }),
      enable: createEnableScheduledDistributionUseCase({
        unitOfWork: scheduledDistributionRepository,
      }),
      getStatus: getScheduledDistribution,
    }),
    ...createCargoSettingsRoutes({
      clear: createClearDefaultVolumeWeightUseCase({ cargoSettings: cargoSettingsRepository }),
      get: createGetCargoSettingsUseCase({ cargoSettings: cargoSettingsRepository }),
      set: createSetDefaultVolumeWeightUseCase({ cargoSettings: cargoSettingsRepository }),
      setCameraMeasurementEnabled: createSetCameraMeasurementEnabledUseCase({
        cargoSettings: cargoSettingsRepository,
      }),
    }),
    ...createCargoVolumeFactorRoutes({
      list: createListCargoVolumeFactorsUseCase({ factors: cargoVolumeFactorRepository }),
      remove: createRemoveCargoVolumeFactorUseCase({ factors: cargoVolumeFactorRepository }),
      save: createSaveCargoVolumeFactorUseCase({ factors: cargoVolumeFactorRepository }),
    }),
    ...createCompanyContactsRoutes({ companyContacts }),
    ...createFuelPriceRoutes({
      adjust: createAdjustFuelPriceUseCase({ fuelPrices: fuelPriceRepository }),
      clear: createClearFuelPriceUseCase({ fuelPrices: fuelPriceRepository }),
      list: createListFuelPricesUseCase({ fuelPrices: fuelPriceRepository }),
    }),
    ...createContractorMailSettingsRoutes({
      mailRateLimit: contractorMailRateLimit,
      read: { execute: (input) => contractorMailSettings.read(input) },
      runChecks: { execute: (input) => contractorMailSettings.runChecks(input) },
      sandboxEnabled: contractorMailSandbox !== undefined,
      save: { execute: (input) => contractorMailSettings.save(input) },
      sendTestEmail: { execute: (input) => sendContractorMailTestEmail.execute(input) },
    }),
    ...createTollBoothChargeRoutes({
      adjust: createAdjustTollBoothChargeUseCase({
        axleChargeGapCache: tollBoothAxleChargeGapCache,
        catalog: tollBoothRepository,
        charges: tollBoothChargeRepository,
      }),
      clear: createClearTollBoothChargeUseCase({
        axleChargeGapCache: tollBoothAxleChargeGapCache,
        charges: tollBoothChargeRepository,
      }),
      list: createListTollBoothChargesUseCase({
        catalog: tollBoothCatalogRepository,
        charges: tollBoothChargeRepository,
        sightings: tollBoothSightingRepository,
      }),
    }),
    ...createTollBoothRoutes({
      listCatalog: createListTollBoothCatalogUseCase({
        axleChargeGapCache: tollBoothAxleChargeGapCache,
        catalog: tollBoothCatalogRepository,
        catalogSummary: tollBoothRepository,
        charges: tollBoothChargeRepository,
        clock: { now: () => new Date() },
        sightings: tollBoothSightingRepository,
      }),
    }),
    ...createTollBoothExtractRoutes({
      createExtract: createCreateTollBoothExtractUseCase({
        extracts: tollBoothExtractRepository,
        storage: tollBoothExtractStorage,
      }),
      listExtracts: createListTollBoothExtractsUseCase({ extracts: tollBoothExtractRepository }),
    }),
    ...createTollBoothCatalogReloadRoutes({
      reloadCatalog: createReloadTollBoothCatalogUseCase({
        axleChargeGapCache: tollBoothAxleChargeGapCache,
        catalogReload: createDrizzleTollBoothCatalogReloadRepository(database),
        extracts: tollBoothExtractRepository,
        logger,
        storage: tollBoothExtractStorage,
      }),
    }),
    ...createCompanyEnergyRoutes({
      choose: createChooseEnergyDistributorUseCase({ energy: companyEnergyRepository }),
      clear: createClearEnergyDistributorUseCase({ energy: companyEnergyRepository }),
      getSettings: createGetCompanyEnergyUseCase({ energy: companyEnergyRepository }),
    }),
    ...createDistributionCursorRoutes({
      adjust: createAdjustDistributionCursorUseCase({
        audit: distributionCursorRepository,
        clock: { now: () => new Date() },
        repository: distributionCursorRepository,
      }),
      getStatus: createGetDistributionCursorUseCase({ repository: distributionCursorRepository }),
    }),
    ...createFederalTaxSettingsRoutes({
      clear: createClearFederalTaxSettingsUseCase({ settings: federalTaxSettingsRepository }),
      get: createGetFederalTaxSettingsUseCase({ settings: federalTaxSettingsRepository }),
      set: createSetFederalTaxSettingsUseCase({ settings: federalTaxSettingsRepository }),
    }),
    ...createExpenseRoutes({
      cancelOccurrence: createCancelExpenseOccurrenceUseCase(expensesPorts),
      createCategory: createCreateExpenseCategoryUseCase(expensesPorts),
      createSubtype: createCreateExpenseSubtypeUseCase(expensesPorts),
      listSubtypes: createListExpenseSubtypesUseCase(expensesPorts),
      createExpense: createCreateExpenseUseCase(expensesPorts),
      includeOccurrenceTrip: createIncludeExpenseOccurrenceTripUseCase(expenseOccurrenceTripPorts),
      listAvailableTrips: createListAvailableExpenseTripsUseCase(expenseOccurrenceTripPorts),
      listOccurrenceTrips: createListExpenseOccurrenceTripsUseCase(expenseOccurrenceTripPorts),
      removeOccurrenceTrip: createRemoveExpenseOccurrenceTripUseCase(expenseOccurrenceTripPorts),
      listCategories: createListExpenseCategoriesUseCase(expensesPorts),
      listAmountHistory: createListExpenseAmountHistoryUseCase(expensesPorts),
      listPeople: createListExpensePeopleUseCase(expensesPorts),
      listExpenses: createListExpensesUseCase(expensesPorts),
      listOccurrences: createListExpenseOccurrencesUseCase(expensesPorts),
      now: () => new Date(),
      setCategoryActive: createSetExpenseCategoryActiveUseCase(expensesPorts),
      setCategoryCostGroup: createSetExpenseCategoryCostGroupUseCase(expensesPorts),
      settleOccurrence: createSettleExpenseOccurrenceUseCase(expensesPorts),
      updateExpense: createUpdateExpenseUseCase(expensesPorts),
    }),
    ...createExpenseResultRoutes({
      exportResult: createExportExpenseResultUseCase({
        ports: { ...expenseResultPorts, ...createDrizzleExpenseExportPorts(database) },
        renderPdf: renderExpenseResultPdf,
      }),
      getResult: createGetExpenseResultUseCase(expenseResultPorts),
      getSettings: createGetExpenseAllocationSettingsUseCase(expenseResultPorts),
      getUnitCosts: createGetExpenseUnitCostsUseCase(expenseResultPorts),
      updateSettings: createUpdateExpenseAllocationSettingsUseCase(expenseResultPorts),
    }),
    ...createExpenseForecastRoutes({
      getForecast: createGetExpenseForecastUseCase(expenseForecastPorts),
      getSettings: createGetOutOfPatternSettingsUseCase(expenseForecastPorts),
      updateSettings: createUpdateOutOfPatternSettingsUseCase(expenseForecastPorts),
    }),
    ...createCompanyEntryKindRoutes({
      create: createCreateCompanyEntryKindUseCase({ entryKinds: companyEntryKindRepository }),
      deactivate: createDeactivateCompanyEntryKindUseCase({
        entryKinds: companyEntryKindRepository,
      }),
      list: createListCompanyEntryKindsUseCase({ entryKinds: companyEntryKindRepository }),
      listActive: createListActiveCompanyEntryKindsUseCase({
        entryKinds: companyEntryKindRepository,
      }),
    }),
    ...createPickupRequestRoutes({
      accept: createAcceptPickupRequestUseCase(pickupRequestDependencies),
      cancel: createCancelPickupRequestUseCase(pickupRequestDependencies),
      create: createCreatePickupRequestUseCase(pickupRequestDependencies),
      get: createGetPickupRequestUseCase(pickupRequestDependencies),
      listForContractor: createListContractorPickupRequestsUseCase(pickupRequestDependencies),
      listForOffice: createListPickupRequestsUseCase(pickupRequestDependencies),
      refuse: createRefusePickupRequestUseCase(pickupRequestDependencies),
      schedule: createSchedulePickupRequestUseCase(pickupRequestDependencies),
    }),
    ...createIntegrationKeyAdminRoutes({
      createKey: createCreateIntegrationKeyUseCase({ repository: integrationKeyAdminRepository }),
      listKeys: createListIntegrationKeysUseCase({ repository: integrationKeyAdminRepository }),
      revokeKey: createRevokeIntegrationKeyUseCase({ repository: integrationKeyAdminRepository }),
    }),
    ...createFreightQuoteRoutes({
      calculateByAddress: buildFreightQuoteByAddress({
        database,
        googleMapsApiKey,
        routingMatrixUrl,
      }),
      calculate: createCalculateFreightQuoteUseCase({
        fuelPrices: fuelPriceRepository,
        settings: freightQuoteSettingsRepository,
      }),
      clear: createClearFreightQuoteSettingsUseCase({ settings: freightQuoteSettingsRepository }),
      get: createGetFreightQuoteSettingsUseCase({ settings: freightQuoteSettingsRepository }),
      set: createSetFreightQuoteSettingsUseCase({ settings: freightQuoteSettingsRepository }),
    }),
    ...createDriverAllowanceSettingsRoutes({
      clear: createClearDriverAllowanceSettingsUseCase({
        settings: driverAllowanceSettingsRepository,
      }),
      get: createGetDriverAllowanceSettingsUseCase({ settings: driverAllowanceSettingsRepository }),
      set: createSetDriverAllowanceSettingsUseCase({ settings: driverAllowanceSettingsRepository }),
    }),
    ...createAudioTranscriptionSettingsRoutes({
      get: createGetAudioTranscriptionSettingsUseCase(audioTranscriptionDependencies),
      resolveClientIp,
      save: createSaveAudioTranscriptionSettingsUseCase(audioTranscriptionDependencies),
    }),
    ...createNfseProviderSettingsRoutes({
      get: createGetNfseProviderSettingsUseCase(nfseProviderDependencies),
      resolveClientIp,
      save: createSaveNfseProviderSettingsUseCase(nfseProviderDependencies),
    }),
    ...createDriverOccurrenceEmailSettingsRoutes({
      get: createGetDriverOccurrenceEmailSettingsUseCase(driverOccurrenceEmailDependencies),
      resolveClientIp,
      save: createSaveDriverOccurrenceEmailSettingsUseCase(driverOccurrenceEmailDependencies),
    }),
    ...createSalespersonRoutes({
      create: createCreateSalespersonUseCase(salespersonDependencies),
      link: createLinkSalespersonContractorUseCase(salespersonDependencies),
      list: createListSalespeopleUseCase(salespersonDependencies),
      readPortfolio: createReadSalespersonPortfolioUseCase(salespersonDependencies),
      replacePortfolio: createReplaceSalespersonPortfolioUseCase(salespersonDependencies),
      resolveClientIp,
      unlink: createUnlinkSalespersonContractorUseCase(salespersonDependencies),
      update: createUpdateSalespersonUseCase(salespersonDependencies),
    }),
    ...createContractorAutomationRoutes({
      create: createCreateContractorAutomationUseCase(contractorAutomationDependencies),
      list: createListContractorAutomationsUseCase(contractorAutomationDependencies),
      resolveClientIp,
      update: createUpdateContractorAutomationUseCase(contractorAutomationDependencies),
    }),
    ...createLocationRetentionSettingsRoutes({
      clear: createClearLocationRetentionSettingsUseCase(locationRetentionDependencies),
      get: createGetLocationRetentionSettingsUseCase(locationRetentionDependencies),
      impact: createReadLocationRetentionImpactUseCase(locationRetentionDependencies),
      resolveClientIp,
      save: createSaveLocationRetentionSettingsUseCase(locationRetentionDependencies),
    }),
    ...createMunicipalHolidayRoutes({
      ...createMunicipalHolidaysUseCases({
        ...businessCalendarClock,
        repository: new DrizzleMunicipalHolidayRepository(database),
      }),
      resolveClientIp,
    }),
    ...createMunicipalHolidayRuleRoutes({
      ...createMunicipalHolidayRulesUseCases({
        ...businessCalendarClock,
        repository: new DrizzleMunicipalHolidayRuleRepository(database),
      }),
      resolveClientIp,
    }),
    ...createStateHolidayRoutes({
      ...createStateHolidaysUseCases({
        ...businessCalendarClock,
        repository: new DrizzleStateHolidayRepository(database),
      }),
      resolveClientIp,
    }),
    ...createBusinessCalendarSettingsRoutes({
      ...createBusinessCalendarSettingsUseCases({
        repository: new DrizzleBusinessCalendarSettingsRepository(database),
      }),
      resolveClientIp,
    }),
    ...createDayChecksRoutes({
      dayChecks: createDayChecksUseCase({
        repository: new DrizzleHolidayWarningRepository(database, businessCalendarClock.now),
      }),
    }),
    ...createHolidayImportRoutes({
      ...createHolidayImportUseCases({
        ...businessCalendarClock,
        statusRepository: new DrizzleHolidayImportStatusRepository(database),
        suppressionRepository: new DrizzleHolidayImportSuppressionRepository(database),
      }),
      resolveClientIp,
    }),
    ...createHolidayImportEnablementRoutes({
      ...createHolidayImportEnablementUseCases({
        repository: new DrizzleHolidayImportEnablementRepository(database),
      }),
      resolveClientIp,
    }),
    ...createHolidayProviderSettingsRoutes({
      ...createHolidayProviderSettingsUseCases({
        port: new DrizzleHolidayProviderSettingsRepository(database),
        secrets: createHolidayProviderTokenSecretService({ envelopeProvider, logger }),
      }),
      resolveClientIp,
    }),
    ...createCompanyLogoRoutes({
      companyLogo: createCompanyLogoUseCase({ repository: companyLogoRepository }),
    }),
    ...(routeOptimizationQueue === undefined
      ? []
      : createRouteSuggestionRoutes({
          geocodedAddressCorrection: createGeocodedAddressCorrectionUseCase({
            repository: createDrizzleGeocodedAddressCorrectionRepository(database),
          }),
          refineAddress: createRefineAddressUseCase({
            components: createDrizzleAddressComponentsSource(database),
            /**
             * Spec 069 RF7: sem `GOOGLE_MAPS_API_KEY` o gateway **não é construído**, e a marca
             * responde `provider_not_configured` oferecendo o pino manual. A app sobe igual.
             */
            geocoding:
              googleMapsApiKey === undefined
                ? undefined
                : createGoogleGeocodingGateway({ apiKey: googleMapsApiKey }),
            repository: createDrizzleGeocodedAddressRepository(database),
            trail: geocodingRefinementRepository,
          }),
          refinementQuota: {
            countInWindow: (quotaInput) => geocodingRefinementRepository.countInWindow(quotaInput),
            limit: GEOCODING_REFINEMENT_WINDOW_LIMIT,
          },
          routeSuggestions: createRouteSuggestionUseCase({
            queue: routeOptimizationQueue,
            repository: createDrizzleRouteSuggestionRepository(database),
            /**
             * Spec 153 D7/T703: o aceite por viagem congela a rota pelo mesmo congelador tolerante
             * da T201 (`tripRouteTollFreezer`, ver `freezeRouteGracefully` acima) — nunca
             * `planTripRoute`, que lança para viagem sem rota possível e promove o status como
             * efeito colateral que a D7 não pediu.
             */
            routeFreezer: tripRouteTollFreezer,
            stopOrder: createTripStopOrderWriter(tripRouteRepository),
            trips: createDrizzleTripRouteGate(database),
            /** N10 (segunda revisão da 153): o aceite silenciava a falha do congelamento. */
            logger,
          }),
        })),
    /**
     * Spec 058 P2: a multi-veículo mora fora da árvore `/trips/:id` — ela existe **antes** de as
     * viagens existirem. Ela só é registrada com a fila de pé, pela mesma razão da sugestão de
     * viagem: sem broker, pedir sugestão é pedir algo que ninguém vai processar.
     */
    ...(routeOptimizationQueue === undefined
      ? []
      : createMultiVehicleSuggestionRoutes({
          multiVehicleSuggestions: createMultiVehicleSuggestionUseCase({
            multiVehicle: createDrizzleMultiVehicleSuggestionRepository(database),
            queue: routeOptimizationQueue,
            suggestions: createDrizzleRouteSuggestionRepository(database),
            trips: createTripComposer({
              create: (input) => trips.create(input),
              /**
               * Spec 153 T708 (H4): reaproveita a viagem já composta em vez de criar outra vazia a
               * cada reaceite — direto no repositório, como a leitura de parada logo abaixo.
               */
              findLiveTripIdForDocuments: (input) =>
                tripRepository.findLiveTripIdForDocuments(input),
              link: (input) => trips.linkDocument({ ...input, orderStops: false }),
              /**
               * A leitura vai direto ao caso de uso de listar parada, e não ao ciclo de vida com um
               * contexto meia-boca: aqui só o `companyId` importa, e é o que `listTripStops` recebe.
               */
              listStops: async (input) =>
                (await listTripStops({ ...input, repository: tripStopLookupRepository })).stops,
              planRoute: (input) => tripLifecycle.planRoute.execute(input),
              reorder: (input) =>
                tripLifecycle.reorderStops.execute({ ...input, source: 'suggested' }),
              /** Spec 148 T7: o aceite que vincula e solta as notas que não couberam na prévia. */
              readReleasePlan: (input) =>
                tripDocumentReviewRepository.readReleasePlan({
                  companyId: input.context.companyId,
                  layoutId: input.layoutId,
                }),
              linkAndRelease: (input) =>
                tripDocumentReviewRepository.linkAndReleaseForReview({
                  companyId: input.context.companyId,
                  correlationId: input.correlationId,
                  layoutId: input.layoutId,
                  nfeDocumentId: input.nfeDocumentId,
                  reason: input.reason,
                  tripId: input.tripId,
                  userId: input.context.userId,
                }),
              /** Spec 107 D3: o ETA da sugestão vira o ETA da viagem, com o carimbo do momento. */
              writeEstimatedArrivals: (input) =>
                tripRouteRepository.writeEstimatedArrivals({
                  arrivals: input.arrivals,
                  companyId: input.context.companyId,
                  plannedDepartureAt: input.plannedDepartureAt,
                  returnLegSeconds: input.returnLegSeconds ?? null,
                  tripId: input.tripId,
                }),
            }),
          }),
          /**
           * Spec 101: a conta da sugestão. ⚠️ **Nenhuma porta de geometria entra aqui** — a
           * distância sai das paradas que o solver já escolheu (D1), e passar o roteirizador para
           * este caminho é justamente o que a spec proíbe.
           */
          readSuggestionValuation: (query) =>
            readSuggestionValuation({
              ...query,
              repository: createSuggestionValuationAdapter({
                multiVehicle: createDrizzleMultiVehicleSuggestionRepository(database),
                valuation: {
                  findApplicableRule: (rule) => applicableFreightRuleQuery.findApplicableRule(rule),
                  readContext: (trip) => tripValuationQuery.readContext(trip),
                  readHelperCompanyDailyRate: (input) =>
                    tripValuationQuery.readHelperCompanyDailyRate(input),
                  readHelperOwnDailyRates: (input) =>
                    tripValuationQuery.readHelperOwnDailyRates(input),
                  readPreviewContext: (preview) => tripValuationQuery.readPreviewContext(preview),
                },
              }),
            }),
        })),
    ...createLandingSettingsRoutes({ landingSettings }),
    ...createAggregateApplicationRoutes({ aggregateApplications }),
    ...createAggregateApplicationAttachmentReviewRoutes({
      attachmentReview: createAggregateApplicationAttachmentReviewUseCase({
        repository: attachmentReviewRepository,
      }),
      createSignedDownload: (input) => storageGateway.createSignedDownload(input),
      findDownloadLocation: (input) => attachmentReviewRepository.findDownloadLocation(input),
    }),
    ...createAggregateDocumentReviewRoutes({
      aggregateDocumentReview: createAggregateDocumentReviewUseCase({
        bucket: storageBucket,
        repository: createDrizzleAggregateDocumentRepository(database),
        storage: storageGateway,
      }),
    }),
    ...createDigitalCertificateRoutes({
      listCertificates: createListDigitalCertificatesUseCase({ repository: certificateRepository }),
      replaceCertificate: { execute: (input) => replace.executeWithOutcome(input) },
      retireCertificate: createRetireDigitalCertificateUseCase({
        repository: certificateRepository,
      }),
    }),
    ...createFreightRoutes({
      activateRule: { execute: (input) => freightRules.activate(input) },
      createRule: { execute: (input) => freightRules.create(input) },
      deactivateRule: { execute: (input) => freightRules.deactivate(input) },
      listCalculations: { execute: (input) => freightCalculationListRepository.list(input) },
      listRules: { execute: (input) => freightRuleListRepository.list(input) },
      simulate: { execute: (input) => freightSimulation.execute(input) },
      updateRule: { execute: (input) => freightRules.update(input) },
    }),
    ...createFleetRoutes({
      createDriver: { execute: (input) => fleetDrivers.create(input) },
      driverAccessReport: createFleetDriverAccessReportUseCase({
        port: createDrizzleFleetDriverAccessReportRepository(database),
      }),
      grantDriverAccess: { execute: (input) => fleetDrivers.grantAccess(input) },
      createVehicle: { execute: (input) => fleetVehicles.create(input) },
      driverAvailability: { execute: (input) => fleetDrivers.checkAvailability(input) },
      driverVehicles: {
        list: (input) => fleetDriverVehicles.list(input),
        listPairs: (input) => fleetDriverVehicles.listPairs(input),
        replace: (input) => fleetDriverVehicles.replace(input),
      },
      driverScore: { execute: (input) => fleetDriverScores.read(input) },
      listDrivers: { execute: (input) => fleetDriverScores.list(input) },
      listVehicles: { execute: (input) => fleetVehicles.list(input) },
      updateDriver: { execute: (input) => fleetDrivers.update(input) },
      updateVehicle: { execute: (input) => fleetVehicles.update(input) },
      vehicleCatalog: { isAvailable: () => vehicleCatalog !== null },
    }),
    ...createCompanyCrewSettingsRoutes({
      get: createGetCrewSettingsUseCase({ crewSettings: crewSettingsRepository }),
      set: createSetCrewSettingsUseCase({ crewSettings: crewSettingsRepository }),
    }),
    ...createDriverWhatsappGroupRoutes({
      useCase: createDriverWhatsappGroupUseCase({
        listEvolutionGroups: (input) => whatsappEvolution.listGroups(input),
        repository: new DrizzleDriverWhatsappGroupRepository(database),
      }),
    }),
    /** Spec 318 (T6): o canal do aviso de ocorrência da contratante (e-mail ou grupo de WhatsApp). */
    ...createContractorOccurrenceChannelRoutes({
      useCase: createContractorOccurrenceChannelUseCase({
        listEvolutionGroups: (input) => whatsappEvolution.listGroups(input),
        repository: new DrizzleContractorOccurrenceChannelRepository(database),
        sendGroupText: ({ body, companyId, groupJid, mentionNumber }) =>
          createEvolutionDocumentSender({
            pacer: evolutionSendPacer,
            repository: whatsappEvolutionRepository,
            secrets: whatsappEvolutionSecrets,
          }).sendText({ body, companyId, mentionNumber, number: groupJid }),
      }),
    }),
    /** Spec 355 T2: o grupo de WhatsApp do escritório (cadastro em Configurações; o grupo age por procuração do responsável). */
    ...createOfficeWhatsappGroupRoutes({
      useCase: createOfficeWhatsappGroupUseCase({
        audit: createDrizzleOfficeWhatsappGroupAudit(database),
        listEvolutionGroups: (input) => whatsappEvolution.listGroups(input),
        repository: new DrizzleOfficeWhatsappGroupRepository(database),
      }),
    }),
    /** Spec 355 T5.2: a linha "Pedido pelo WhatsApp…" no detalhe do lote de CT-e e da fatura. */
    ...createWhatsAppCommandOriginRoutes({
      readOrigin: createReadWhatsAppCommandOriginUseCase({
        repository: createDrizzleWhatsAppCommandOriginRepository(database),
      }),
    }),
    ...createFleetDriverAttachmentRoutes({
      resolveClientIp,
      attachments: createFleetDriverAttachmentUseCase({
        audit: createDrizzleFleetDriverAttachmentAudit(database),
        bucket: storageBucket,
        logger,
        repository: createDrizzleFleetDriverAttachmentRepository(database),
        storage: storageGateway,
      }),
    }),
    ...createFleetDriverCnhPictureRoutes({
      applyDriverCnhPicture: createApplyDriverCnhPictureUseCase({
        lookup: createDrizzleDriverCnhPictureLookupRepository(database),
        userPicture: userPictureUseCase,
      }),
    }),
    ...createFleetCatalogRoutes({ vehicleCatalog: fleetVehicleCatalog }),
    ...createPendingItemsRoutes({
      listPendingItems: { execute: (input) => pendingItems.execute(input) },
    }),
    ...createAddressCorrectionSuggestionRoutes({
      decisions: createDrizzleAddressCorrectionSuggestionDecisions(database),
    }),
    ...createContractorAddressChangeOfficeRoutes({ useCase: contractorAddressChange }),
    ...createVehicleReferenceRoutes({
      vehicleReferences: new DrizzleVehicleReferenceRepository({ database }),
    }),
    ...createPostalCodeRoutes({ lookup: lookupPostalCode }),
    ...createAddressReportRoutes({ readReport: readAddressReport }),
    ...createAddressCorrectionRoutes({
      findRecipients: findAddressCorrectionRecipients,
      listRequests: listAddressCorrectionRequests,
      mailRateLimit: contractorMailRateLimit,
      readMailTemplate: readAddressCorrectionMailTemplate,
      saveDraft: saveAddressCorrectionDraft,
      sendMail: sendAddressCorrectionMail,
    }),
    ...createFleetDriverRegionRoutes({
      listCoverage: { execute: (input) => fleetDriverRegions.list(input) },
      replaceCoverage: { execute: (input) => fleetDriverRegions.replace(input) },
    }),
    /** Spec 327: gasto × custo da viagem — antes das rotas `/trips/:id`, que de outro modo a engoliriam. */
    ...createCrewCostComparisonRoutes({
      readComparison: createReadCrewCostComparison({
        listTripsWithPaidAmount: (query) => crewCostComparisonQuery.listTripsWithPaidAmount(query),
        readValuationContexts: (query) => tripValuationQuery.readValuationContexts(query),
      }),
    }),
    ...createFinancialSummaryRoutes({
      readSummary: {
        execute: async (input) => {
          const filters = {
            companyId: input.context.companyId,
            from: input.from,
            groupBy: input.groupBy,
            to: input.to,
          }

          return buildFinancialSummary({
            payrollAmount: await financialSummaryQuery.readPayroll(filters),
            rows: await financialSummaryQuery.listGroups(filters),
          })
        },
      },
    }),
    /** Spec 148 T7: a fila de revisão das notas que não couberam. */
    ...createTripDocumentReviewRoutes({ reviews: tripDocumentReviewRepository }),
    /** Spec 220 RF27: conferir o canhoto — aprovar ou recusar com motivo, sob `trip.manage`. */
    ...createCanhotoReviewRoutes({
      canhotoReview: {
        review: (input) => reviewCanhotoProof({ ...input, unitOfWork: canhotoReviewUnitOfWork }),
      },
      resolveClientIp,
    }),
    /** Spec 344 D9/RF10: mover o canhoto para a NF certa, sob `trip.manage`. */
    ...createCanhotoMoveRoutes({
      canhotoMove: {
        move: (input) => moveCanhotoProof({ ...input, unitOfWork: canhotoMoveUnitOfWork }),
      },
      resolveClientIp,
    }),
    /** Spec 344 T5d: "Descartar" o alerta de canhoto de outra nota, sob `trip.manage`. */
    ...createCanhotoDismissRoutes({
      canhotoDismiss: {
        dismiss: (input) =>
          dismissCanhotoMismatch({ ...input, unitOfWork: canhotoDismissUnitOfWork }),
      },
      resolveClientIp,
    }),
    /** Spec 248 T4.4b: a porta do robô da varredura do aviso automático, só da permissão de serviço. */
    ...createOccurrenceAutomaticMailRoutes({ sendAutomaticMail: sendAutomaticOccurrenceMail }),
    ...createOccurrenceContractorNoticeRoutes({ sendManualNotice: sendAutomaticOccurrenceMail }),
    /** Spec 281 T5 (RF3/RF5): o mesmo boleto por WhatsApp (Evolution) ao cliente da nota, pelo painel. */
    ...createOccurrenceContractorReplyWhatsAppRoutes({
      forwardByWhatsApp: forwardContractorReplyByWhatsApp,
      whatsappOptions: contractorReplyWhatsAppOptions,
    }),
    /** Spec 248 T4.6 (RF7/RF9): o operador leva o boleto da contratante ao motorista, pelo chat do app. */
    ...createOccurrenceContractorReplyRoutes({
      markHandled: createMarkContractorReplyHandledUseCase({
        clock: () => new Date(),
        writer: createDrizzleContractorReplyHandledWriter(database),
      }),
      readReply: createReadContractorReplyUseCase({
        reader: createDrizzleContractorReplyReader(database),
      }),
      /** Spec 248 RF6: o pedido volta à contratante na mesma conversa de e-mail, pelo caso de uso do envio. */
      resendRequest: createResendContractorReplyRequestUseCase({
        reader: createDrizzleContractorReplyResendReader(database),
        sendMail: createSendOccurrenceMailUseCase({
          ...(contractorMailSandbox === undefined ? {} : { contractorMailSandbox }),
          fingerprintService,
          secretService: contractorMailCredentialSecretService,
          storage: storageGateway,
          unitOfWork: new DrizzleOccurrenceMailRepository(database),
        }),
      }),
      /** Spec 292 T7: a entrega do operador ao motorista também devolve o boleto ao grupo do pedido. */
      deliverToDriver: withGroupBoletoReturn(
        createDeliverContractorReplyToDriverUseCase({
          clock: () => new Date(),
          notifier: createDriverConversationNotifier({
            logger,
            send: (params) =>
              notifications.useCases.sendNotification.execute({
                ...params,
                locale: NOTIFICATION_DEFAULT_LOCALE,
              } as never),
          }),
          unitOfWork: createDrizzleContractorReplyDeliveryUnitOfWork(database),
        }),
        whatsappGroupBoletoReturns,
      ),
      /** Spec 279 T4b (RF8): o cartão do e-mail que o motorista escreveu na conversa. */
      detectedClientEmail: createDetectedClientEmail(database, logger),
      /** Spec 248 T4.7 (RF10–RF12): o mesmo boleto por e-mail ao cliente da nota ou a um endereço informado. */
      emailOptions: createDrizzleContractorReplyEmailReader(database),
      forwardByEmail: createForwardContractorReplyByEmailUseCase({
        logger,
        unitOfWork: createDrizzleContractorReplyEmailUnitOfWork(database),
      }),
    }),
    /** Spec 253 RF1/RF10: o relatório de viagens e o PDF de canhotos, mesma política de leitura. */
    ...createTripDocumentReportRoutes({
      exportTripProofPdf: createExportTripProofPdfUseCase({
        clock: () => new Date(),
        proofRepository: new DrizzleTripProofReportRepository(database),
        renderer: createTripProofPdfGateway({ logger }),
        reportRepository: new DrizzleTripReportRepository(database),
        storage: createNfeStorageGatewayFromEnvironment({
          environment: process.env,
          finalBucket: occurrenceStatementBucket,
          stagingBucket: occurrenceStatementBucket,
        }),
      }),
      listTripReport: createListTripReportUseCase({
        repository: new DrizzleTripReportRepository(database),
      }),
      listTripReportFacets: createListTripReportFacetsUseCase({
        repository: new DrizzleTripReportRepository(database),
      }),
    }),
    /** Spec 183 RF1: o detalhe que a linha de `/ocorrencias` abre (`fleet.read`, como a listagem). */
    ...createTripOccurrenceDetailRoutes({
      readTripOccurrenceDetail: createReadTripOccurrenceDetailUseCase({
        /** Lido na chamada: o `storageGateway` é montado mais abaixo nesta composição (spec 317). */
        downloads: {
          createDownloadUrl: (location) =>
            createDeliveryProofDownloadGateway({ storage: storageGateway }).createDownloadUrl(
              location,
            ),
        },
        reader: { findDetail: (input) => findTripOccurrenceDetail(database, input) },
      }),
      readTripOccurrenceTimeline: createReadTripOccurrenceTimelineUseCase({
        reader: { findSources: (input) => findTripOccurrenceTimelineSources(database, input) },
      }),
    }),
    /** Spec 320: o escritório lista, libera e descarta os relatos do app retidos por serem de outro dia. */
    ...createFieldReportHoldRoutes({
      describeHolds: (input) => fieldReportHoldRepository.describe(input),
      settings: fieldReportHoldRepository,
      register: async (payload) => {
        const occurrence = await registerDriverOccurrenceFromApp(
          payload as unknown as Parameters<RegisterDriverOccurrenceFromApp>[0],
        )
        return { id: occurrence.id }
      },
      repository: fieldReportHoldRepository,
    }),
    /** Spec 266 / ADR-0105: o escritório resolve a ocorrência (nota ou parada) com observação. */
    ...createOccurrenceResolutionRoutes({
      /** Spec 317 (E13): o comprovante da transferência ao motorista, sem concluir a ocorrência. */
      recordDriverPayoutReceipt: createRecordDriverPayoutReceiptUseCase({
        logger,
        unitOfWork: new DrizzleOccurrenceResolutionUnitOfWork(database),
      }),
      /** Spec 343 (T6a): o ponto no mapa do endereço correto; sem `GOOGLE_MAPS_API_KEY` a rota não existe. */
      ...(googleMapsApiKey === undefined
        ? {}
        : {
            findDriverAddressPoint: createFindDriverAddressPointUseCase({
              geocoding: createGoogleGeocodingGateway({ apiKey: googleMapsApiKey }),
            }),
          }),
      /** Spec 343 (T6a): o endereço correto da entrega ao grupo de WhatsApp do motorista. */
      sendDriverAddressToWhatsAppGroup: createSendDriverAddressToWhatsAppGroupUseCase({
        logger,
        reader: createDrizzleDriverAddressGroupReader(database),
        sender: createEvolutionDocumentSender({
          pacer: evolutionSendPacer,
          repository: whatsappEvolutionRepository,
          secrets: whatsappEvolutionSecrets,
        }),
      }),
      /** Spec 343: o resultado da ocorrência ao grupo de WhatsApp do motorista (mesmo alvo e remetente do endereço). */
      sendDriverResultToWhatsAppGroup: createSendDriverResultToWhatsAppGroupUseCase({
        logger,
        reader: createDrizzleDriverAddressGroupReader(database),
        sender: createEvolutionDocumentSender({
          pacer: evolutionSendPacer,
          repository: whatsappEvolutionRepository,
          secrets: whatsappEvolutionSecrets,
        }),
      }),
      /** Spec 317 (E13): o mesmo comprovante ao WhatsApp do motorista, pelo Evolution da empresa. */
      sendDriverPayoutReceiptByWhatsApp: createSendDriverPayoutReceiptByWhatsAppUseCase({
        logger,
        readBytes: async (location) => readAllBytes(await storageGateway.getObjectStream(location)),
        reader: createDrizzleDriverPayoutReceiptWhatsAppReader(database),
        sender: createEvolutionDocumentSender({
          pacer: evolutionSendPacer,
          repository: whatsappEvolutionRepository,
          secrets: whatsappEvolutionSecrets,
        }),
      }),
      resolveOccurrence: createResolveOccurrenceUseCase({
        logger,
        notifier: occurrenceResolutionNotifier,
        unitOfWork: new DrizzleOccurrenceResolutionUnitOfWork(database),
      }),
    }),
    /** Spec 321 T3: o escritório encaixa a coleta de canhoto na viagem de outro motorista. */
    ...createCanhotoPickupRoutes({
      canhotoPickups: createCanhotoPickupScheduleUseCase({
        logger,
        repository: createDrizzleCanhotoPickupSchedule(database),
        routeFreezer: tripRouteTollFreezer,
      }),
    }),
    /** Spec 266 / ADR-0105: o motorista lê as ocorrências da viagem atual dele. */
    ...createMeRouteOccurrenceRoutes({
      findOccurrence: createFindDriverRouteOccurrenceUseCase({
        reader: driverRouteOccurrenceReader,
      }),
      listOccurrences: createListDriverRouteOccurrencesUseCase({
        reader: driverRouteOccurrenceReader,
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
      signFile: createSignDriverRouteOccurrenceFileUseCase({
        clock: () => new Date(),
        reader: driverRouteOccurrenceReader,
        storage: storageGateway,
      }),
    }),
    /**
     * Spec 183 T404: a conversa da ocorrência. Ler é `fleet.read`; escrever à contratante é
     * `occurrences.resolve` (o separador não alcança), com teto próprio no Postgres.
     */
    ...createOccurrenceConversationRoutes({
      chatRateLimiter: new DrizzleRateLimiterRepository(database),
      listConversations: createListOccurrenceConversationsUseCase({
        reader: {
          findAttachments: (input) => readConversationAttachments(database, input),
          findConversations: (input) => findOccurrenceConversations(database, input),
        },
        storage: storageGateway,
        transcriptions: createConversationTranscriptionReadPort(database),
      }),
      markRead: createMarkOccurrenceConversationReadUseCase({
        writer: { markRead: (input) => markOccurrenceConversationRead(database, input) },
      }),
      /** Spec 183 T702a (RF10): a URL de subida do anexo, para o app ou para o portal. */
      requestUpload: createRequestOccurrenceConversationUploadUseCase({
        bucket: storageBucket,
        clock: () => new Date(),
        newId: () => crypto.randomUUID(),
        occurrences: {
          findKind: (input) => findOccurrenceConversationKind(database, input),
        },
        repository: createDrizzleConversationUploadRepository(database),
        storage: storageGateway,
      }),
      previewMail: createPreviewOccurrenceMailUseCase({
        ...(apiPublicUrl === undefined ? {} : { apiPublicUrl }),
        ...(appBaseUrl === undefined ? {} : { appBaseUrl }),
        logger,
        reader: createOccurrenceMailReader(database),
        suggestedMail: createOccurrenceSuggestedMailReader(database),
      }),
      /**
       * Spec 274 (ADR-0111): o chat por e-mail. O `renderer` é o `standardEmail.render` do `notification-module`
       * (modelo da empresa ou o embutido, versão 0); o app só entrega texto, nunca HTML.
       */
      /** Spec 283 T5 (D6): a resposta do painel ao cliente pelo Evolution da empresa. */
      sendClientReply: createSendClientReplyUseCase({
        logger,
        repository: createDrizzleClientReplyRepository(database),
        sender: createEvolutionDocumentSender({
          pacer: evolutionSendPacer,
          repository: whatsappEvolutionRepository,
          secrets: whatsappEvolutionSecrets,
        }),
      }),
      /** Spec 287: o chat do cliente por e-mail: o mesmo envio e modelo padrão, para os e-mails do cliente. */
      sendClientChatMail: createSendClientChatMailUseCase({
        ...(apiPublicUrl === undefined ? {} : { apiPublicUrl }),
        ...(appBaseUrl === undefined ? {} : { appBaseUrl }),
        ...(contractorMailSandbox === undefined ? {} : { contractorMailSandbox }),
        fingerprintService,
        logger,
        renderer: {
          render: ({ input, template }) =>
            renderStandardEmail({ input, template: template as unknown as StandardEmailTemplate }),
          resolve: async ({ companyId }) =>
            (await notifications.standardEmail.resolveTemplate({
              companyId,
              locale: NOTIFICATION_DEFAULT_LOCALE,
            })) as unknown as ResolvedStandardEmailTemplate,
        },
        secretService: contractorMailCredentialSecretService,
        storage: storageGateway,
        unitOfWork: new DrizzleOccurrenceMailRepository(database),
      }),
      sendChatMail: createSendOccurrenceChatMailUseCase({
        ...(apiPublicUrl === undefined ? {} : { apiPublicUrl }),
        ...(appBaseUrl === undefined ? {} : { appBaseUrl }),
        ...(contractorMailSandbox === undefined ? {} : { contractorMailSandbox }),
        fingerprintService,
        logger,
        portalNotice: createContractorPortalChatNotice({
          audienceReader: createDrizzleContractorPortalChatAudienceReader(database),
          notifier: createContractorPortalNotifier({
            logger,
            send: (params) =>
              notifications.useCases.sendNotification.execute({
                ...params,
                locale: NOTIFICATION_DEFAULT_LOCALE,
              } as never),
          }),
        }),
        renderer: {
          render: ({ input, template }) =>
            renderStandardEmail({ input, template: template as unknown as StandardEmailTemplate }),
          resolve: async ({ companyId }) =>
            (await notifications.standardEmail.resolveTemplate({
              companyId,
              locale: NOTIFICATION_DEFAULT_LOCALE,
            })) as unknown as ResolvedStandardEmailTemplate,
        },
        secretService: contractorMailCredentialSecretService,
        storage: storageGateway,
        unitOfWork: new DrizzleOccurrenceMailRepository(database),
      }),
      sendMail: createSendOccurrenceMailUseCase({
        ...(apiPublicUrl === undefined ? {} : { apiPublicUrl }),
        ...(appBaseUrl === undefined ? {} : { appBaseUrl }),
        ...(contractorMailSandbox === undefined ? {} : { contractorMailSandbox }),
        fingerprintService,
        secretService: contractorMailCredentialSecretService,
        storage: storageGateway,
        unitOfWork: new DrizzleOccurrenceMailRepository(database),
      }),
      sendDriverApp: createSendDriverAppMessageUseCase({
        clock: () => new Date(),
        fingerprintService,
        notifier: createDriverConversationNotifier({
          logger,
          send: (params) =>
            notifications.useCases.sendNotification.execute({
              ...params,
              locale: NOTIFICATION_DEFAULT_LOCALE,
            } as never),
        }),
        storage: storageGateway,
        unitOfWork: createDrizzleDriverConversationUnitOfWork(database),
      }),
      /** Spec 183 T654 (RF21): à contratante pelo portal, com o aviso por e-mail sem o corpo. */
      sendPortal: createSendContractorPortalMessageUseCase({
        clock: () => new Date(),
        fingerprintService,
        newRef: createPublicRef,
        notifier: createContractorPortalNotifier({
          logger,
          send: (params) =>
            notifications.useCases.sendNotification.execute({
              ...params,
              locale: NOTIFICATION_DEFAULT_LOCALE,
            } as never),
        }),
        storage: storageGateway,
        unitOfWork: createDrizzleContractorPortalMessageUnitOfWork(database),
      }),
    }),
    /** Spec 183 T601 (RF11): a conversa da ocorrência no `/me` do motorista. */
    ...createMeOccurrenceConversationRoutes({
      inbox: createListMyConversationsUseCase({
        clock: () => new Date(),
        unitOfWork: createDrizzleDriverConversationUnitOfWork(database),
      }),
      list: createListMyOccurrenceConversationUseCase({
        clock: () => new Date(),
        storage: storageGateway,
        unitOfWork: createDrizzleDriverConversationUnitOfWork(database),
      }),
      markRead: createMarkMyConversationReadUseCase({
        clock: () => new Date(),
        unitOfWork: createDrizzleDriverConversationUnitOfWork(database),
      }),
      reply: createReplyMyOccurrenceConversationUseCase({
        clock: () => new Date(),
        detectedClientEmail: createDetectedClientEmail(database, logger),
        fingerprintService,
        logger,
        reopenNotifier: occurrenceResolutionNotifier,
        storage: storageGateway,
        unitOfWork: createDrizzleDriverConversationUnitOfWork(database),
      }),
      requestUpload: createRequestMyConversationUploadUseCase({
        bucket: storageBucket,
        clock: () => new Date(),
        newId: () => crypto.randomUUID(),
        repository: createDrizzleConversationUploadRepository(database),
        storage: storageGateway,
        unitOfWork: createDrizzleDriverConversationUnitOfWork(database),
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
    }),
    /** Spec 281 T5 (RF3): o boleto por WhatsApp ao cliente no `/me` do motorista, no mesmo trilho do painel. */
    ...createMeClientBoletoWhatsAppRoutes({
      findMyOccurrence: (input) =>
        createDrizzleDriverConversationUnitOfWork(database).execute((transaction) =>
          transaction.findMyOccurrence(input),
        ),
      forwardByWhatsApp: forwardContractorReplyByWhatsApp,
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
      whatsappOptions: contractorReplyWhatsAppOptions,
    }),
    /** Spec 281 T8b (D13): contatos do cliente da nota na abertura da ocorrência. */
    ...createMeClientContactsRoutes({
      contacts: createDriverClientContactsUseCase({
        repository: new DrizzleDriverClientContactRepository(database),
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
    }),
    /** Spec 279 T4 (RF2/RF3): os e-mails do cliente para o boleto no `/me` do motorista, pelo trilho da 248. */
    ...createMeClientBoletoEmailsRoutes({
      clientBoletoEmails: createDriverClientBoletoEmailsUseCase({
        detectedClientEmail: createDetectedClientEmail(database, logger),
        emailOptions: createDrizzleContractorReplyEmailReader(database),
        forwardByEmail: createForwardContractorReplyByEmailUseCase({
          logger,
          unitOfWork: createDrizzleContractorReplyEmailUnitOfWork(database),
        }),
        unitOfWork: createDrizzleDriverConversationUnitOfWork(database),
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
    }),
    /** Spec 349 T2: o XML da NF-e ao cliente, pelo app (viagem atual) e pelo painel (viagem do caminho). */
    ...createNfeXmlDeliveryRoutes({
      readNfeXmlDeliveryState: createReadNfeXmlDeliveryStateUseCase({
        clock: () => new Date(),
        findCurrentTripId: async (input) =>
          (await currentDriverTripRepository.readCurrent(input))?.tripId ?? null,
        unitOfWork: createDrizzleNfeXmlDeliveryUnitOfWork(database),
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
      sendNfeXmlToClient: createSendNfeXmlToClientUseCase({
        clock: () => new Date(),
        findCurrentTripId: async (input) =>
          (await currentDriverTripRepository.readCurrent(input))?.tripId ?? null,
        newId: () => crypto.randomUUID(),
        unitOfWork: createDrizzleNfeXmlDeliveryUnitOfWork(database),
      }),
    }),
    /** Spec 263 T2.4 (ADR-0101): a conversa por assunto (nota, viagem, ocorrência) no `/me`, lado de leitura. */
    ...createMeSubjectConversationRoutes({
      list: createListMySubjectConversationsUseCase({
        clock: () => new Date(),
        unitOfWork: createDrizzleDriverSubjectUnitOfWork(database),
      }),
      markRead: createMarkMySubjectReadUseCase({
        clock: () => new Date(),
        unitOfWork: createDrizzleDriverSubjectUnitOfWork(database),
      }),
      messages: createListMySubjectMessagesUseCase({
        clock: () => new Date(),
        storage: storageGateway,
        unitOfWork: createDrizzleDriverSubjectUnitOfWork(database),
      }),
      open: createOpenMySubjectConversationUseCase({
        unitOfWork: createDrizzleDriverSubjectUnitOfWork(database),
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
    }),
    /** Spec 263 T2.4: o lado de escrita — resposta com eco do `clientMessageId` e envio de arquivo. */
    ...createMeSubjectConversationWriteRoutes({
      reply: createReplyMySubjectConversationUseCase({
        clock: () => new Date(),
        detectedClientEmail: createDetectedClientEmail(database, logger),
        fingerprintService,
        logger,
        reopenNotifier: occurrenceResolutionNotifier,
        storage: storageGateway,
        unitOfWork: createDrizzleDriverSubjectWriteUnitOfWork(database),
      }),
      requestUpload: createRequestMySubjectUploadUseCase({
        bucket: storageBucket,
        clock: () => new Date(),
        newId: () => crypto.randomUUID(),
        repository: createDrizzleConversationUploadRepository(database),
        storage: storageGateway,
        unitOfWork: createDrizzleDriverSubjectUnitOfWork(database),
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
    }),
    /**
     * Spec 263 T2.4b (ADR-0101): a conversa de nota e de viagem vista pelo escritório, por viagem. Ler é
     * `fleet.read`; abrir, enviar, anexar e encerrar são `trip.manage`.
     */
    ...createOfficeSubjectConversationRoutes({
      list: createListTripSubjectConversationsUseCase({
        unitOfWork: createDrizzleOfficeSubjectUnitOfWork(database),
      }),
      markRead: createMarkOfficeSubjectReadUseCase({
        unitOfWork: createDrizzleOfficeSubjectUnitOfWork(database),
      }),
      messages: createListOfficeSubjectMessagesUseCase({
        storage: storageGateway,
        unitOfWork: createDrizzleOfficeSubjectUnitOfWork(database),
      }),
    }),
    ...createOfficeSubjectConversationWriteRoutes({
      close: createCloseTripSubjectConversationUseCase({
        unitOfWork: createDrizzleOfficeSubjectUnitOfWork(database),
      }),
      open: createOpenTripSubjectConversationUseCase({
        unitOfWork: createDrizzleOfficeSubjectUnitOfWork(database),
      }),
      requestUpload: createRequestOfficeSubjectUploadUseCase({
        bucket: storageBucket,
        clock: () => new Date(),
        newId: () => crypto.randomUUID(),
        repository: createDrizzleConversationUploadRepository(database),
        storage: storageGateway,
        unitOfWork: createDrizzleOfficeSubjectUnitOfWork(database),
      }),
      send: createSendOfficeSubjectMessageUseCase({
        clock: () => new Date(),
        fingerprintService,
        notifier: createOfficeSubjectNotifier(
          createDriverConversationNotifier({
            logger,
            send: (params) =>
              notifications.useCases.sendNotification.execute({
                ...params,
                locale: NOTIFICATION_DEFAULT_LOCALE,
              } as never),
          }),
        ),
        storage: storageGateway,
        unitOfWork: createDrizzleOfficeSubjectUnitOfWork(database),
      }),
    }),
    ...createOccurrenceConversationUnassignedRoutes({
      assign: createAssignUnassignedMessageUseCase({
        clock: () => new Date(),
        unitOfWork: createDrizzleOccurrenceConversationUnassignedUnitOfWork(database),
      }),
      dismiss: createDismissUnassignedMessagesUseCase({
        clock: () => new Date(),
        dismisser: createDrizzleOccurrenceConversationUnassignedDismisser(database),
      }),
      list: createListUnassignedMessagesUseCase({
        reader: createDrizzleOccurrenceConversationUnassignedReader(database),
      }),
    }),
    ...createOccurrenceCaseRoutes({
      findCaseIdByOccurrenceId: (input) => occurrenceCaseRepository.findIdByOccurrenceId(input),
      occurrenceCase: occurrenceCaseUseCase,
    }),
    ...createOccurrenceSettlementRoutes({
      findCaseIdByOccurrenceId: (input) => occurrenceCaseRepository.findIdByOccurrenceId(input),
      settlement: recordOccurrenceSettlement,
      settlementFind: findOccurrenceSettlement,
      settlementReimbursement: reimburseOccurrenceSettlement,
    }),
    ...createRedeliveryProposalRoutes({
      redeliveryProposal: {
        getProposal: (input) =>
          getRedeliveryProposal({ ...input, repository: redeliveryProposalRepository }),
      },
    }),
    ...createRedeliveryApplicationRoutes({
      redeliveryApplication: {
        apply: (input) =>
          applyRedeliveryApplication({
            actorUserId: input.actorUserId,
            companyId: input.companyId,
            findCaseIdByOccurrenceId: (findInput) =>
              occurrenceCaseRepository.findIdByOccurrenceId(findInput),
            occurrenceId: input.occurrenceId,
            repository: redeliveryApplicationRepository,
          }),
      },
    }),
    ...createExtraChargeBatchRoutes({
      closeBatch: { execute: (input) => extraChargeBatches.close(input) },
      decideBatch: { execute: (input) => extraChargeBatches.decide(input) },
      readReport: { execute: (input) => extraChargeBatches.readReport(input) },
    }),
    ...createOccurrenceChargeReportRoutes({
      readReport: { execute: (input) => occurrenceChargeReport.read.execute(input) },
    }),
    ...createOccurrenceStatementRoutes({
      readStatement: { execute: (input) => occurrenceStatements.read(input) },
    }),
    ...createDeliveryChargeRoutes({
      confirmCharges: { execute: (input) => deliveryCharges.confirm(input) },
      deactivateRule: {
        execute: async (input) => {
          await deliveryChargeRuleRepository.deactivate({
            actorUserId: input.context.userId,
            companyId: input.context.companyId,
            ruleId: input.ruleId,
          })
        },
      },
      dismissCharge: { execute: (input) => deliveryCharges.dismiss(input) },
      listCharges: { execute: (input) => deliveryCharges.list(input) },
      listRules: {
        execute: (input) =>
          deliveryChargeRuleRepository.listByClient({
            companyId: input.context.companyId,
            deliveryClientId: input.deliveryClientId,
          }),
      },
      recordCharge: { execute: (input) => deliveryCharges.record(input) },
      upsertRule: {
        execute: (input) =>
          deliveryChargeRuleRepository.upsert({
            actorUserId: input.context.userId,
            chargeType: input.chargeType,
            companyId: input.context.companyId,
            deliveryClientId: input.deliveryClientId,
            expectedAmount: input.expectedAmount,
          }),
      },
    }),
    ...createContractorRoutes({
      createContractor: { execute: (input) => contractorRegistry.create(input) },
      getByTaxId: { execute: (input) => contractorRegistry.getByTaxId(input) },
      getContractor: { execute: (input) => contractorRegistry.get(input) },
      listContractors: { execute: (input) => contractorRegistry.list(input) },
      setPortalConversation: {
        execute: (input) => contractorRegistry.setPortalConversation(input),
      },
      setShowPickupsInPortal: {
        execute: (input) => contractorRegistry.setShowPickupsInPortal(input),
      },
      updateContractor: { execute: (input) => contractorRegistry.update(input) },
    }),
    ...createContractorReceivingProfileRoutes({
      getProfile: createGetContractorReceivingProfileUseCase({
        repository: receivingProfileRepository,
      }),
      saveProfile: createSaveContractorReceivingProfileUseCase({
        repository: receivingProfileRepository,
      }),
    }),
    ...createContractorPreviewEmailHttpRoutes({ database, resolveClientIp }),
    ...createContractorReceivingProfileListRoutes({
      listProfiles: createListContractorReceivingProfilesUseCase({
        repository: receivingProfileRepository,
      }),
    }),
    ...createCargoArrivalRoutes({
      getArrival: createGetCargoArrivalUseCase({
        now: cargoArrivalWriting.now,
        readRepository: cargoArrivalReads,
      }),
      listArrivals: createListCargoArrivalsUseCase({
        now: cargoArrivalWriting.now,
        readRepository: cargoArrivalReads,
      }),
      listAvailableDocuments: createListAvailableArrivalDocumentsUseCase({
        readRepository: cargoArrivalReads,
      }),
      registerArrival: createRegisterCargoArrivalUseCase({
        channel: cargoArrivalWriting.channel,
        now: cargoArrivalWriting.now,
        readRepository: cargoArrivalReads,
        registrationRepository: new DrizzleCargoArrivalRegistrationRepository(database),
      }),
    }),
    ...createCargoArrivalSeparationRoutes({
      assignRoute: createAssignCargoArrivalRouteUseCase(cargoArrivalWriting),
      batchStatus: createBatchCargoArrivalStatusUseCase(cargoArrivalWriting),
      changeDocumentState: createChangeCargoArrivalDocumentStateUseCase(cargoArrivalWriting),
      closeArrival: createCloseCargoArrivalUseCase(cargoArrivalWriting),
    }),
    // Spec 237 Fase 3: a avaria sem viagem e a marcação "devolver ao contratante" (ADR-0094 §9).
    ...createCargoArrivalOccurrenceHttpRoutes({
      bucket: resolveStorageBucket(environment),
      database,
      logger,
      storage: createNfeStorageGatewayFromEnvironment({
        environment,
        finalBucket: resolveStorageBucket(environment),
        stagingBucket: resolveStorageBucket(environment),
      }),
    }),
    // Spec 237 Fase 4a: a prévia por upload — a API guarda e enfileira, quem lê é o worker.
    ...createCargoPreviewHttpRoutes({
      bucket: resolveStorageBucket(environment),
      database,
      storage: createNfeStorageGatewayFromEnvironment({
        environment,
        finalBucket: resolveStorageBucket(environment),
        stagingBucket: resolveStorageBucket(environment),
      }),
    }),
    ...createContractorContactRoutes({
      createContact: { execute: (input) => contractorContacts.create(input) },
      listContacts: { execute: (input) => contractorContacts.list(input) },
      updateContact: { execute: (input) => contractorContacts.update(input) },
    }),
    ...createOccurrenceWatchersRoutes({ useCase: occurrenceWatchers }),
    ...createContractorDeliveryRoutes({
      readDepotPoint: {
        execute: async ({ context }) => {
          const depot = await createRouteDepotQuery(database).readDepot({
            companyId: context.companyId,
          })
          return depot.status === 'resolved' ? depot.origin : null
        },
      },
      listDeliveries: { execute: (input) => readContractorDeliveryPage(input) },
      readDeliverySummary: { execute: (input) => readContractorDeliverySummary(input) },
      readDeliveryEvents: { execute: (input) => readContractorDeliveryEvents(input) },
      readDeliveryLocation: { execute: (input) => readContractorDeliveryLocation(input) },
      scheduleDelivery: { execute: (input) => scheduleContractorDelivery(input) },
    }),
    ...createContractorRecommendationRoutes({
      readCoverageCities: { execute: (input) => readContractorCoverageCities(input) },
      readServedRecipients: { execute: (input) => readContractorServedRecipients(input) },
    }),
    ...createContractorPortalFeaturesRoutes({ readPortalFeatures: readContractorPortalFeatures }),
    ...createContractorAssistantRoutes({
      ask: askContractorAssistant,
      listMine: createListMyContractorAssistantQuestionsUseCase({
        portal: contractorPortalRepository,
        questions: contractorAssistantQuestions,
        settings: contractorPortalSettings,
      }),
      markRead: createMarkContractorAssistantAnswerReadUseCase({
        clock: () => new Date(),
        portal: contractorPortalRepository,
        questions: contractorAssistantQuestions,
        settings: contractorPortalSettings,
      }),
    }),
    ...createContractorAssistantQuestionAdminRoutes({
      answer: createAnswerContractorAssistantQuestionUseCase({
        clock: () => new Date(),
        notifyAnswered: createContractorAssistantAnsweredNotifier({
          logger,
          portalUrl: contractorPortalUrl,
          send: (params) =>
            notifications.useCases.sendNotification.execute({
              ...params,
              locale: NOTIFICATION_DEFAULT_LOCALE,
            } as never),
        }),
        questions: contractorAssistantQuestionAdmin,
      }),
      close: createCloseContractorAssistantQuestionsUseCase({
        clock: () => new Date(),
        questions: contractorAssistantQuestionAdmin,
      }),
      list: createListContractorAssistantQuestionsForCompanyUseCase({
        questions: contractorAssistantQuestionAdmin,
      }),
    }),
    ...createContractorPortalSettingsRoutes({
      get: createGetContractorPortalSettingsUseCase({ settings: contractorPortalSettings }),
      resolveClientIp,
      save: createSaveContractorPortalSettingsUseCase({ settings: contractorPortalSettings }),
    }),
    ...createContractorDeliveryRouteRoutes({
      readDeliveryRoutes: { execute: (input) => readContractorDeliveryRoutes(input) },
    }),
    ...createContractorDeliveryBreakdownRoutes({
      readDeliveryBreakdowns: { execute: (input) => readContractorDeliveryBreakdowns(input) },
    }),
    ...createContractorDeliveryTimingRoutes({
      readOccurrenceStages: { execute: (input) => readContractorOccurrenceStages(input) },
      readRecipientDwell: { execute: (input) => readContractorRecipientDwell(input) },
    }),
    ...createContractorDeliveryProofRoutes({
      exportProofPdf: exportContractorProofPdf,
      listProofs: listContractorDeliveryProofs,
      readProofImage: readContractorDeliveryProofImage,
    }),
    ...createContractorSavedProofFilterRoutes({
      filters: createContractorSavedProofFilters({
        reader: viewPreferencesRepository,
        writer: viewPreferencesRepository,
      }),
    }),
    ...createContractorProofExportRoutes({
      archive: createReadContractorProofExportArchiveUseCase({
        bucket: storageBucket,
        clock: () => new Date(),
        portal: contractorPortalRepository,
        repository: contractorProofExportRepository,
        storage: storageGateway,
      }),
      link: createReadContractorProofExportLinkUseCase({
        bucket: storageBucket,
        clock: () => new Date(),
        portal: contractorPortalRepository,
        repository: contractorProofExportRepository,
        storage: storageGateway,
      }),
      list: createListContractorProofExportsUseCase({
        repository: contractorProofExportRepository,
      }),
      preview: createPreviewContractorProofExportUseCase({
        clock: () => new Date(),
        portal: contractorPortalRepository,
        proofs: contractorProofs,
      }),
      request: requestContractorProofExport,
      retry: createRetryContractorProofExportUseCase({
        repository: contractorProofExportRepository,
        requestExport: requestContractorProofExport,
      }),
    }),
    ...createContractorProofExportAdminRoutes({
      list: createListContractorProofExportsForCompanyUseCase({
        repository: contractorProofExportRepository,
      }),
      retryMany: createRetryContractorProofExportsUseCase({
        clock: () => new Date(),
        repository: contractorProofExportRepository,
      }),
    }),
    ...createContractorProfileRoutes({
      readProfile: { execute: (input) => readContractorProfile(input) },
    }),
    ...createContractorAddressChangeRoutes({ useCase: contractorAddressChange }),
    ...createContractorSupportRoutes({
      readSupport: createReadContractorSupportUseCase({ contacts: companyContactsRepository }),
    }),
    ...createContractorExtraChargeRoutes({
      decideBatch: { execute: (input) => contractorExtraCharges.decide(input) },
      listBatches: { execute: (input) => contractorExtraCharges.list(input) },
    }),
    /** Spec 348 D21: o que a conta do portal pode fazer além de consultar, para a tela. */
    ...createContractorPermissionsRoutes({
      readPermissions: (input) => contractorPortalRepository.readPermissions(input),
    }),
    ...createContractorOccurrenceRoutes({
      conversationRefs: (input) => contractorPortalConversation.conversationRefs(input),
      decideOccurrenceCase,
      /**
       * Spec 164 T11: o mesmo ponto único de leitura do anexo (`readOccurrenceAttachments`) — o
       * `occurrenceId` já chegou aqui filtrado pelo escopo do contratante (T9/T10), nunca cru do
       * caminho.
       */
      readAttachments: (input) =>
        readOccurrenceAttachments({
          companyId: input.context.companyId,
          downloads: createDeliveryProofDownloadGateway({ storage: storageGateway }),
          occurrenceId: input.occurrenceId,
          repository: new DrizzleOccurrenceAttachmentRepository(database),
        }),
    }),
    ...createClientOccurrenceConversationRoutes({
      conversation: contractorPortalConversation,
      /** Spec 183 T702a (RF10): a contratante sobe o anexo pela referência da conversa. */
      requestUpload: createRequestPortalConversationUploadUseCase({
        bucket: storageBucket,
        clock: () => new Date(),
        newId: () => crypto.randomUUID(),
        repository: createDrizzleConversationUploadRepository(database),
        scopes: contractorPortalConversationScopes,
        storage: storageGateway,
        unitOfWork: createDrizzleContractorPortalConversationUnitOfWork(database),
      }),
    }),
    /** Spec 183 T701 (RF12): as respostas rápidas — cadastro e leitura do compositor. */
    ...createQuickReplyRoutes({
      quickReplies: createQuickRepliesUseCase({
        unitOfWork: createDrizzleQuickRepliesUnitOfWork(database),
      }),
    }),
    /** Spec 263 T5.1 (D11): as respostas prontas do motorista (público `driver_reply`), lidas pelo app. */
    ...createMeQuickReplyRoutes({
      quickReplies: createQuickRepliesUseCase({
        unitOfWork: createDrizzleQuickRepliesUnitOfWork(database),
      }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
    }),
    ...createContractorPortalBindingRoutes({
      bindPortalUser: { execute: (input) => contractorPortalBindings.bind(input) },
      invitePortalUser: createInviteContractorPortalUserUseCase({
        bindPortalUser: { execute: (input) => contractorPortalBindings.bind(input) },
        inviteUser: inviteCompanyUser,
        requireContractor: { execute: (input) => contractorPortalBindings.list(input) },
      }),
      listPortalUsers: { execute: (input) => contractorPortalBindings.list(input) },
      setPortalUserConversation: {
        execute: (input) => contractorPortalBindings.setConversation(input),
      },
      unbindPortalUser: { execute: (input) => contractorPortalBindings.unbind(input) },
    }),
    ...createDeliveryClientReceivingChargeFlagRoutes({
      clearFlag: {
        execute: (input) =>
          deliveryClientReceivingChargeFlags.clear({
            actorUserId: input.context.userId,
            companyId: input.context.companyId,
            correlationId: input.correlationId,
            deliveryClientId: input.deliveryClientId,
          }),
      },
      readFlag: {
        execute: (input) =>
          deliveryClientReceivingChargeFlags.read({
            companyId: input.context.companyId,
            deliveryClientId: input.deliveryClientId,
          }),
      },
    }),
    ...createDeliveryClientRoutes({
      createClient: { execute: (input) => deliveryClients.create(input) },
      getByTaxId: { execute: (input) => deliveryClients.getByTaxId(input) },
      getClient: { execute: (input) => deliveryClients.get(input) },
      listClients: { execute: (input) => deliveryClients.list(input) },
      replaceExceptions: { execute: (input) => deliveryClients.replaceExceptions(input) },
      replaceWindows: { execute: (input) => deliveryClients.replaceWindows(input) },
      updateClient: { execute: (input) => deliveryClients.update(input) },
    }),
    ...createDeliveryClientEmailRoutes({
      addEmail: { execute: (input) => deliveryClientEmails.add(input) },
      listEmails: { execute: (input) => deliveryClientEmails.list(input) },
      removeEmail: { execute: (input) => deliveryClientEmails.remove(input) },
      resolveClientIp,
      updateEmailLabel: { execute: (input) => deliveryClientEmails.updateLabel(input) },
    }),
    ...createTripStopNfeXmlRoutes({ stops: tripStopNfeXml }),
    ...createDeliveryClientWhatsAppRoutes({ numbers: deliveryClientWhatsApp, resolveClientIp }),
    ...createFreightRegionRoutes({
      createRegion: { execute: (input) => freightRegions.create(input) },
      deleteRegion: { execute: (input) => freightRegions.delete(input) },
      importRegions: { execute: (input) => freightRegionImport.import(input) },
      listRegions: { execute: (input) => freightRegions.list(input) },
      updateRegion: { execute: (input) => freightRegions.update(input) },
    }),
    ...createMdfeManifestRoutes({
      createManifest: { execute: (input) => mdfeManifests.create(input) },
      discardManifest: { execute: (input) => mdfeManifests.discard(input) },
      getManifest: { execute: (input) => mdfeManifests.get(input) },
      listManifests: { execute: (input) => mdfeManifests.list(input) },
      previewManifest: { execute: (input) => previewMdfeManifest.execute(input) },
    }),
    ...createMdfeIssuanceRoutes({
      mdfeIssuance: {
        cancel: (input) => mdfeIssuance.cancel(input),
        close: (input) => mdfeIssuance.close(input),
        issue: (input) => mdfeIssuance.issue(input),
      },
    }),
    ...createMeClientDiagnosticsRoutes({ logger }),
    ...createMeLocationRoutes({
      readConsent: createReadLocationConsentUseCase({
        repository: tripLocationRepository,
        resolveDriverId: resolveMeLocationDriverId,
      }),
      recordLocation: (input) => recordTripLocation(input),
      resolveDriverId: resolveMeLocationDriverId,
      setConsent: (input) => tripLocationRepository.setConsent(input),
    }),
    ...createWhatsAppPhoneRoutes({
      bindByAdministrator: createBindWhatsAppPhoneByAdministratorUseCase({
        clock: () => new Date(),
        memberships: new DrizzleMembershipRepository(database),
        repository: new DrizzleWhatsAppPhoneRepository(database),
      }),
      readCompanyUserState: createReadCompanyUserWhatsAppPhoneStateUseCase({
        memberships: new DrizzleMembershipRepository(database),
        readState: createReadWhatsAppPhoneStateUseCase({
          clock: () => new Date(),
          repository: new DrizzleWhatsAppPhoneRepository(database),
        }),
      }),
      readState: createReadWhatsAppPhoneStateUseCase({
        clock: () => new Date(),
        repository: new DrizzleWhatsAppPhoneRepository(database),
      }),
      requestVerification: createRequestWhatsAppPhoneVerificationUseCase({
        clock: () => new Date(),
        repository: new DrizzleWhatsAppPhoneRepository(database),
      }),
      unbind: createUnbindWhatsAppPhoneUseCase({
        memberships: new DrizzleMembershipRepository(database),
        repository: new DrizzleWhatsAppPhoneRepository(database),
      }),
    }),
    ...createDeliveryProofSettingsRoutes({
      listContractorOverrides: (input) =>
        deliveryProofSettingsRepository.listContractorOverrides(input),
      listOverrides: (input) => deliveryProofSettingsRepository.listOverrides(input),
      readSettings: (input) => deliveryProofSettingsRepository.readSettings(input),
      replaceContractorOverrides: (input) =>
        deliveryProofSettingsRepository.replaceContractorOverrides(input),
      replaceOverrides: (input) => deliveryProofSettingsRepository.replaceOverrides(input),
      saveSettings: (input) => deliveryProofSettingsRepository.saveSettings(input),
    }),
    /** Spec 218 RF-E1: composição pura — os mesmos repositórios das rotas acima, sem escrita. */
    ...createOccurrenceTypeMailRoutes({
      listClientChannelTemplates: {
        execute: (input) =>
          listActiveClientChannelTemplates(database, { companyId: input.context.companyId }),
      },
      listContractorMailRecipientCandidates: {
        execute: (input) =>
          listOccurrenceTypeRecipientCandidates(database, {
            companyId: input.context.companyId,
            contractorIds: input.contractorIds,
          }),
      },
      listContractorMailTemplates: {
        execute: async (input) =>
          (
            await listActiveContractorTemplates(database, { companyId: input.context.companyId })
          ).map(toContractorTemplateView),
      },
    }),
    ...createSettingsResolutionRoutes({
      readSettingsResolution: (input) =>
        readSettingsResolution({
          ...input,
          port: {
            deliveryProof: {
              listContractorOverrides: (query) =>
                deliveryProofSettingsRepository.listContractorOverrides(query),
              listOverrides: (query) => deliveryProofSettingsRepository.listOverrides(query),
              readSettings: (query) => deliveryProofSettingsRepository.readSettings(query),
            },
            occurrenceTypeOverrides: {
              listOverridesForTypes: (query) =>
                occurrenceAttachmentOverridesRepository.listOverridesForTypes(query),
            },
            occurrenceTypes: {
              listOccurrenceTypes: (query) => listOccurrenceTypes(database, query),
            },
          },
        }),
    }),
    ...createTripFieldDeliverySettingsRoutes({
      readCanhotoOcrEnabled: (input) =>
        deliveryProofSettingsRepository.readCanhotoOcrEnabled(input),
    }),
    ...createTripFieldDeliveryDocumentsRoutes({
      readFieldDeliveryDocuments: (input) =>
        readFieldDeliveryDocuments({
          ...input,
          repository: {
            readTripFieldDeliveryDocuments: (query) =>
              readTripFieldDeliveryDocumentsQuery(database, query),
          },
        }),
    }),
    ...createMeTripRoutes({
      startFieldTrip: (input) =>
        startFieldTrip({ ...input, repository: currentDriverTripRepository }),
      /**
       * Spec 079: o motorista registra a ocorrência do celular. A spec 275 reverteu o "sem notificador" da 079: o
       * registro do app **é** o relato (ninguém conta por rádio), e quem trata a ocorrência nem sempre é quem
       * despachou. O aviso interno sai sempre, para os responsáveis (267/271) e quem despachou — sem olhar
       * `notifies`, que segue sendo a escolha do registro do escritório.
       */
      registerDriverOccurrence: registerDriverOccurrenceFromApp,
      /** Spec 320: a ocorrência do app cujo toque não é do dia em que chegou fica retida para o escritório. */
      holdDriverOccurrence: ({ clockOffsetMs, input, tappedAt }) =>
        holdOrRegisterDriverOccurrence({
          clockOffsetMs,
          hold: fieldReportHoldRepository,
          input,
          now: new Date(),
          register: registerDriverOccurrenceFromApp,
          tappedAt,
        }),
      /**
       * Spec 179 T202 (RF2): o arquivo nunca chega até aqui — só o pedido da URL e, depois, a
       * confirmação. As duas passam pela mesma consulta de alcance de `registerDriverOccurrence`
       * (RF2b): a nota fora da viagem dele nunca vira objeto de ninguém.
       */
      /** Spec 209 RF1: a parada do "Deu problema" resolve a viagem como a nota resolve na 179. */
      createOccurrenceUpload: ({ target, ...input }) => {
        const upload = {
          ...input,
          bucket: storageBucket,
          newObjectId: () => crypto.randomUUID(),
          now: new Date(),
          storage: storageGateway,
        }
        const insertPendingUpload = occurrenceUploadRepository.insertPendingUpload.bind(
          occurrenceUploadRepository,
        )
        return 'stopId' in target
          ? requestStopOccurrenceUpload({
              ...upload,
              repository: {
                findReachableStop: (query) => findDriverReachableStop(database, query),
                insertPendingUpload,
              },
              stopId: target.stopId,
            })
          : requestOccurrenceUpload({
              ...upload,
              documentId: target.documentId,
              repository: {
                findReachableDocument: (query) => findDriverReachableDocument(database, query),
                insertPendingUpload,
              },
            })
      },
      confirmOccurrenceUpload: ({ target, ...input }) => {
        const confirmation = {
          ...input,
          now: new Date(),
          storage: storageGateway,
        }
        const uploads = {
          confirmUpload: (query: Parameters<typeof occurrenceUploadRepository.confirmUpload>[0]) =>
            occurrenceUploadRepository.confirmUpload(query),
          findConfirmedUpload: (
            query: Parameters<typeof occurrenceUploadRepository.findConfirmedUpload>[0],
          ) => occurrenceUploadRepository.findConfirmedUpload(query),
          findPendingUpload: (
            query: Parameters<typeof occurrenceUploadRepository.findPendingUpload>[0],
          ) => occurrenceUploadRepository.findPendingUpload(query),
        }
        return 'stopId' in target
          ? confirmReachableStopOccurrenceUpload({
              ...confirmation,
              repository: {
                ...uploads,
                findReachableStop: (query) => findDriverReachableStop(database, query),
              },
              stopId: target.stopId,
            })
          : confirmReachableOccurrenceUpload({
              ...confirmation,
              documentId: target.documentId,
              repository: {
                ...uploads,
                findReachableDocument: (query) => findDriverReachableDocument(database, query),
              },
            })
      },
      attachProof: (input) =>
        attachDeliveryProof({
          ...input,
          /** Spec 265 RF13: o `delivery_proof_processing` sai do caso de uso, por `proofId`. */
          logger,
          newObjectId: () => crypto.randomUUID(),
          newProofId: () => crypto.randomUUID(),
          now: new Date(),
          repository: deliveryProofRepository,
          sealDocument: (seal) => deliveryProofDocumentSecrets.encrypt(seal),
          storage: createDeliveryProofStorage({
            bucket: storageBucket,
            storage: storageGateway,
          }),
        }),
      /** Spec 321 T4 (D4b, CA04): a foto do canhoto retido vira o canhoto da entrega de origem. */
      collectCanhotoPickupPhoto: ({ correlationId, ...input }) =>
        collectCanhotoPickupPhoto({
          ...input,
          attach: (attach) =>
            attachDeliveryProof({
              actorUserId: input.actorUserId,
              canhotoPickup: { originTripId: attach.originTripId },
              channel: attach.channel,
              companyId: input.companyId,
              ...(correlationId === undefined ? {} : { correlationId }),
              documentId: attach.documentId,
              driverId: attach.driverId,
              logger,
              newObjectId: () => crypto.randomUUID(),
              newProofId: () => crypto.randomUUID(),
              now: new Date(),
              repository: deliveryProofRepository,
              sealDocument: (seal) => deliveryProofDocumentSecrets.encrypt(seal),
              storage: createDeliveryProofStorage({
                bucket: storageBucket,
                storage: storageGateway,
              }),
              upload: attach.upload,
            }),
          channel: TRIP_FIELD_CHANNELS.driverApp,
          collection: createDrizzleCanhotoPickupCollection(database),
          now: new Date(),
        }),
      /** ADR-0058: o mesmo `dispatchTrip` do escritório, recortado pelo vínculo — sem `force`. */
      dispatchCurrentTrip: (input) =>
        dispatchDriverTrip({
          ...input,
          dispatch: (request) =>
            dispatchTrip({
              actorUserId: request.actorUserId,
              channel: TRIP_FIELD_CHANNELS.driverApp,
              companyId: input.companyId,
              locationStamp: request.locationStamp,
              repository: tripRouteRepository,
              tripId: request.tripId,
            }),
          linkage: currentDriverTripRepository,
        }),
      /** Spec 157: a mesma projeção da lista do escritório (L2 da spec 156) — só rua, só id e nome. */
      listFieldOccurrenceTypes: (input) =>
        listFieldOccurrenceTypes({
          companyId: input.companyId,
          contractorId: input.contractorId ?? null,
          moment: input.moment,
          overrides: {
            listOverridesForTypes: (query) =>
              occurrenceAttachmentOverridesRepository.listOverridesForTypes(query),
          },
          recipientTaxId: input.recipientTaxId ?? null,
          repository: { listOccurrenceTypes: (query) => listOccurrenceTypes(database, query) },
        }),
      findCurrentTrip: (input) =>
        findCurrentDriverTrip({
          ...input,
          chargeSeal: driverChargeSeal,
          contractorReplies: driverContractorReplies,
          correctionLetters: driverCorrectionLetters,
          holidayWarnings: driverHolidayWarnings,
          now: new Date(),
          repository: currentDriverTripRepository,
          scores: driverScoreRepository,
        }),
      /** A nota alcançável é resolvida dentro do caso de uso — nenhum id de viagem vem do cliente. */
      readDeliveryProofs: (input) =>
        readDriverDeliveryProofs({
          ...input,
          downloads: createDeliveryProofDownloadGateway({ storage: storageGateway }),
          repository: {
            findReachableDocument: (query) => findDriverReachableDocument(database, query),
            listDeliveryProofs: (query) => listDeliveryProofs(database, query),
          },
        }),
      readManifestXml: (input) => readMdfeDocument.readXmlDownload(input),
      renderManifestDamdfe: (input) => readMdfeDocument.renderDamdfe(input),
      reportArrival: (input) =>
        reportStopArrival({ ...input, now: new Date(), unitOfWork: driverFieldReports }),
      cancelStopDeparture: (input) =>
        cancelStopDeparture({ ...input, now: new Date(), unitOfWork: driverFieldReports }),
      reportDeparture: (input) =>
        reportStopDeparture({ ...input, now: new Date(), unitOfWork: driverFieldReports }),
      reportDelivery: (input) =>
        reportDocumentDelivery({
          ...input,
          now: new Date(),
          resolveProofSettings: (settings) =>
            deliveryProofRepository.resolveProofFieldSettings(settings),
          unitOfWork: driverFieldReports,
        }),
      /** Spec 209 RF2/RF3: a foto do "Deu problema" é anexo da ocorrência, nunca canhoto. */
      reportOccurrence: (input) =>
        reportStopOccurrence({
          ...input,
          ...stopOccurrenceFollowUp,
          attachmentUploads: {
            attachUploadToStopOccurrence: (query) => attachUploadToStopOccurrence(database, query),
            findConfirmedUpload: (query) => occurrenceUploadRepository.findConfirmedUpload(query),
          },
          unitOfWork: driverFieldReports,
        }),
      reportReturn: (input) =>
        reportDocumentReturn({ ...input, now: new Date(), unitOfWork: driverFieldReports }),
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
    }),
    /** Spec 193 D7: quem recebeu escolhido depois do envio da foto, pela fila do aparelho. */
    ...createMeProofReceiverRoutes({
      resolveDriverId: (input) => currentDriverTripRepository.findDriverIdByMembership(input),
      updateProofReceiver: (input) =>
        updateDriverProofReceiver({
          ...input,
          proofs: deliveryProofRepository,
          unitOfWork: driverFieldReports,
        }),
    }),
    ...createTripFieldOfficeRoutes({
      resolveClientIp,
      /**
       * Spec 156 T6/T15 M2: reserva da chave (`office.document.proof`), evento, upload e comprovante
       * numa transação só. O canhoto do escritório não classifica pontualidade (spec 159 T11).
       */
      attachProof: (input) =>
        reportFieldProof({
          actorUserId: input.actorUserId,
          attachment: officeDeliveryProofAttachment,
          companyId: input.companyId,
          documentId: input.documentId,
          idempotencyKey: input.idempotencyKey,
          kind: input.kind,
          officeAudit: input.officeAudit,
          target: input.target,
          unitOfWork: driverFieldReports,
          upload: input.proof,
        }),
      /** Spec 156 T15 A1: a hora informada é a da chegada; a da gravação vai em `recordedAt`. */
      reportArrival: (input) =>
        reportStopArrival({
          ...input,
          location: null,
          now: input.arrivedAt,
          recordedAt: new Date(),
          unitOfWork: driverFieldReports,
        }),
      /**
       * Spec 156 T6, D9: entrega + comprovante na mesma transação — o alvo já resolveu o motorista
       * em nome de quem se registra, e `proof.upload` pode ser `null` (a foto é opcional conforme a
       * configuração da empresa; quem barra é o caso de uso, aceite 9).
       */
      reportDelivery: (input) =>
        reportDocumentDelivery({
          ...input,
          location: null,
          now: input.deliveredAt,
          proof: { ...officeDeliveryProofAttachment, upload: input.proof },
          recordedAt: new Date(),
          resolveProofSettings: (settings) =>
            deliveryProofRepository.resolveProofFieldSettings(settings),
          unitOfWork: driverFieldReports,
        }),
      /** Spec 156 T15 M5: o mesmo aviso da ocorrência do motorista (spec 317 E10: sem a sugestão de cobrança). */
      reportOccurrence: (input) =>
        reportStopOccurrence({
          ...input,
          ...stopOccurrenceFollowUp,
          attachmentObjectId: null,
          unitOfWork: driverFieldReports,
        }),
      reportReturn: (input) =>
        reportDocumentReturn({
          ...input,
          location: null,
          now: input.returnedAt,
          recordedAt: new Date(),
          unitOfWork: driverFieldReports,
        }),
      startFieldTrip: (input) =>
        startFieldTrip({ ...input, repository: currentDriverTripRepository }),
      targets: fieldTripTargetRepository,
    }),
    ...createTripFieldOfficeOccurrenceRoutes({
      resolveClientIp,
      listFieldOccurrenceTypes: async (input) =>
        listFieldOccurrenceTypes({
          companyId: input.companyId,
          contractorId: input.contractorId ?? null,
          moment: input.moment,
          /** Spec 270 (D5): a contratante de cada nota, lida aqui — nota de outra empresa é 404. */
          noteContractorIds: await readNoteContractorIds(database, {
            companyId: input.companyId,
            documentIds: input.documentIds ?? [],
          }),
          overrides: {
            listOverridesForTypes: (query) =>
              occurrenceAttachmentOverridesRepository.listOverridesForTypes(query),
          },
          recipientTaxId: input.recipientTaxId ?? null,
          repository: { listOccurrenceTypes: (query) => listOccurrenceTypes(database, query) },
        }),
      /** Spec 156 T7b, D9: a mesma foto para as N notas — um `stored_objects` só, no molde do canhoto. */
      registerOccurrences: async (input) => {
        const registered = await registerOfficeDocumentOccurrences({
          ...input,
          attachment: {
            newObjectId: () => crypto.randomUUID(),
            storage: createDeliveryProofStorage({ bucket: storageBucket, storage: storageGateway }),
            upload: input.attachment,
          },
          notifications: {
            logger,
            notifier: occurrenceNotifier,
            readLabels: (query) => readOccurrenceLabelsForDocuments(database, query),
          },
          unitOfWork: officeOccurrenceBatches,
        })
        /** Spec 183 T802: um aviso por nota; a repetição do lote é idempotente pela ocorrência. */
        automaticOccurrenceMail.announce({
          companyId: input.companyId,
          occurrenceIds: registered.items.map((item) => item.id),
        })
        return registered
      },
      targets: fieldTripTargetRepository,
    }),
    ...createTripRoutes({
      resolveClientIp,
      batchStatus: { execute: (input) => tripLifecycle.batchStatus.execute(input) },
      cancelTrip: { execute: (input) => tripLifecycle.cancel.execute(input) },
      closeTrip: { execute: (input) => trips.close(input) },
      createTrip: { execute: (input) => trips.create(input) },
      updateTripCrew: { execute: (input) => trips.updateCrew(input) },
      transferTripCrew: { execute: (input) => trips.transferCrew(input) },
      linkTripDocumentsAfterDispatch: {
        execute: (input) => trips.linkDocumentsAfterDispatch(input),
      },
      setTripTrailer: { execute: (input) => trips.setTrailer(input) },
      createTripMdfeManifest: { execute: (input) => createTripMdfeManifest.execute(input) },
      listOccurrenceTypes: {
        execute: async (input) =>
          toOccurrenceTypeSettingsViews(database, {
            companyId: input.context.companyId,
            logger,
            records: await listOccurrenceTypes(database, { companyId: input.context.companyId }),
          }),
      },
      listSeparationOccurrenceTypes: {
        execute: (input) =>
          listSeparationOccurrenceTypes({
            companyId: input.context.companyId,
            documentId: input.documentId,
            repository: {
              findDocumentContractor: (query) => findDocumentOccurrenceSubject(database, query),
              listOccurrenceTypes: (query) => listOccurrenceTypes(database, query),
            },
            tripId: input.tripId,
          }),
      },
      listOccurrenceAttachmentOverrides: {
        execute: (input) =>
          listOccurrenceAttachmentOverridesByType({
            companyId: input.context.companyId,
            port: {
              listOccurrenceTypeIds: (query) => listOccurrenceTypeIds(database, query),
              listOverridesForTypes: (query) =>
                occurrenceAttachmentOverridesRepository.listOverridesForTypes(query),
            },
          }),
      },
      readOccurrenceAttachmentOverrides: {
        execute: (input) =>
          readOccurrenceAttachmentOverrides({
            companyId: input.context.companyId,
            occurrenceTypeId: input.occurrenceTypeId,
            port: {
              findOccurrenceType: (query) => findOccurrenceType(database, query),
              listContractorOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.listContractorOverrides(query),
              listRecipientOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.listRecipientOverrides(query),
              replaceContractorOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.replaceContractorOverrides(query),
              replaceRecipientOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.replaceRecipientOverrides(query),
            },
          }),
      },
      replaceOccurrenceAttachmentOverrides: {
        execute: (input) =>
          replaceOccurrenceAttachmentOverrides({
            companyId: input.context.companyId,
            contractorOverrides: input.contractorOverrides,
            occurrenceTypeId: input.occurrenceTypeId,
            port: {
              findOccurrenceType: (query) => findOccurrenceType(database, query),
              listContractorOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.listContractorOverrides(query),
              listRecipientOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.listRecipientOverrides(query),
              replaceContractorOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.replaceContractorOverrides(query),
              replaceRecipientOverrides: (query) =>
                occurrenceAttachmentOverridesRepository.replaceRecipientOverrides(query),
            },
            recipientOverrides: input.recipientOverrides,
          }),
      },
      saveOccurrenceType: {
        execute: async (input) => {
          const saved = await saveOccurrenceTypeWithTemplate({
            companyId: input.context.companyId,
            findCurrentType: ({ companyId, occurrenceTypeId }) =>
              findOccurrenceType(database, { companyId, occurrenceTypeId }),
            save: (values) =>
              saveOccurrenceType(database, {
                ...values,
                actorUserId: input.context.userId,
                companyId: input.context.companyId,
                correlationId: input.correlationId,
              }),
            templates: {
              findContractorTemplate: async ({ companyId, key }) =>
                findActiveContractorTemplate(database, { companyId, key }),
              findClientChannelTemplate: async ({ channel, companyId, key }) =>
                findActiveClientChannelTemplate(database, { channel, companyId, key }),
              /**
               * O predicado consulta o catálogo do módulo — a mesma fonte que a tela de templates
               * edita. Chave sem template ativo de e-mail é recusada na gravação, não no envio.
               */
              hasActiveEmailTemplate: async ({ companyId, templateKey }) => {
                const templates = await notifications.useCases.listTemplates.execute({ companyId })
                return templates.some(
                  (template) =>
                    template.key === templateKey && template.channel === 'email' && template.active,
                )
              },
            },
            values: toSaveOccurrenceTypeValues(input),
          })
          const [view] = await toOccurrenceTypeSettingsViews(database, {
            companyId: input.context.companyId,
            logger,
            records: [saved],
          })
          return view ?? saved
        },
      },
      /**
       * Spec 156 T7b: mesma `anyPermission` da leitura de ocorrências (D11) — o anexo do lote sai
       * por URL assinada nesta resposta, sem uma segunda rota com política diferente.
       */
      /**
       * Spec 161 T9 (RF8/RF9/CA5): `attachments[]` no lugar do `attachment` singular, pelo ponto
       * único de leitura (`readOccurrenceAttachments`, T3) — tabela nova quando existem linhas,
       * senão a coluna antiga (D6). Ordenado por `position`, com `thumbnailUrl` ausente quando não
       * há miniatura e sem URL nenhuma para anexo com retenção vencida.
       */
      listTripOccurrences: {
        execute: async (input) => {
          const occurrences = await listTripOccurrences(database, {
            companyId: input.context.companyId,
            documentId: input.documentId,
            logger,
            tripId: input.tripId,
          })
          const downloads = createDeliveryProofDownloadGateway({ storage: storageGateway })
          const attachmentRepository = new DrizzleOccurrenceAttachmentRepository(database)

          return Promise.all(
            occurrences.map(async (occurrence) => ({
              ...occurrence,
              attachments: await readOccurrenceAttachments({
                companyId: input.context.companyId,
                downloads,
                occurrenceId: occurrence.id,
                repository: attachmentRepository,
              }),
            })),
          )
        },
      },
      listTripOccurrenceFeed: createListTripOccurrenceFeedUseCase({
        reader: {
          listAttachmentLocations: (query) =>
            listTripOccurrenceAttachmentLocations(database, query),
          listFeed: (query) => listTripOccurrenceFeed(database, query, { logger }),
        },
      }),
      summarizeTripOccurrenceResolution: {
        execute: (input) =>
          summarizeTripOccurrenceResolution(database, { companyId: input.context.companyId }),
      },
      readTripOccurrenceAttachments: createReadTripOccurrenceAttachmentsUseCase({
        downloads: createDeliveryProofDownloadGateway({ storage: storageGateway }),
        reader: {
          listAttachmentLocations: (query) =>
            listTripOccurrenceAttachmentLocations(database, query),
          listFeed: (query) => listTripOccurrenceFeed(database, query, { logger }),
        },
      }),
      /**
       * Spec 161 T8 (CA18): `Idempotency-Key` + impressão do conteúdo (sha256 do **original**,
       * nunca da miniatura — RF3) na operação, no mesmo molde do lote do escritório
       * (`buildOccurrenceBatchOperation`). Reenviar a mesma chave com a mesma foto devolve a
       * ocorrência já gravada (`recall`); com outra foto (ou outro texto/tipo/produto) é 409
       * `TRIP_FIELD_REPORT_KEY_REUSED` — chave reaproveitada é erro do cliente, não repetição.
       * ⚠️ Autoria `driver_app`/`onBehalfOfDriverId: null`: o galpão não tem `FieldTripTarget`
       * (D6, `saveTripOccurrence`) — é o mesmo padrão da coluna que este fluxo já grava.
       */
      registerTripOccurrence: {
        execute: async (input) =>
          withFieldReport({
            guard: {
              actorUserId: input.context.userId,
              authorship: { channel: TRIP_FIELD_CHANNELS.driverApp, onBehalfOfDriverId: null },
              companyId: input.context.companyId,
              idempotencyKey: input.idempotencyKey,
              operation: `${OCCURRENCE_ATTACHMENT_CREATE_OPERATION}:${buildOccurrenceAttachmentCreateFingerprint(
                {
                  attachmentSha256: sha256Hex(input.attachment.bytes),
                  documentId: input.documentId,
                  note: input.note,
                  occurrenceTypeId: input.occurrenceTypeId,
                  productCode: input.productCode,
                  productCodes: input.productCodes,
                },
              )}`,
              transaction: fieldReportGuardTransaction,
            },
            perform: async () =>
              announcingOccurrence(
                automaticOccurrenceMail,
                input.context.companyId,
                registerTripOccurrence({
                  actorUserId: input.context.userId,
                  attachment: input.attachment,
                  autoDispatch: {
                    channel: TRIP_FIELD_CHANNELS.backoffice,
                    logger,
                    repository: tripRouteRepository,
                  },
                  companyId: input.context.companyId,
                  documentId: input.documentId,
                  note: input.note,
                  /**
                   * Spec 079: o aviso sai **se** a empresa ligou aquele tipo. A leitura da
                   * configuração acontece por registro — é uma consulta pequena, por empresa, e
                   * cacheá-la faria a escolha recém-salva demorar a valer sem ninguém entender por
                   * quê.
                   */
                  notificationParameters: {
                    ...(await readOccurrenceLabels(database, {
                      companyId: input.context.companyId,
                      documentId: input.documentId,
                      tripId: input.tripId,
                    })),
                    documentId: input.documentId,
                    /** O nome do tipo é preenchido pelo caso de uso, que é quem lê o cadastro. */
                    occurrenceType: '',
                    tripId: input.tripId,
                  },
                  notifier: occurrenceNotifier,
                  occurrenceTypeId: input.occurrenceTypeId,
                  /** A data que o modelo imprime é a de agora — a ocorrência é registrada quando
                   * acontece. */
                  occurredOn: formatOccurrenceMoment(new Date()),
                  productCode: input.productCode,
                  productCodes: input.productCodes,
                  productQuantities: input.productQuantities,
                  productQuantityUnits: input.productQuantityUnits,
                  repository: {
                    findDocumentContractor: (query) =>
                      findDocumentOccurrenceSubject(database, query),
                    findOccurrenceType: (query) => findOccurrenceType(database, query),
                    listDocumentProducts: (query) => listDocumentProducts(database, query),
                    listOccurrences: (query) => listTripOccurrences(database, { ...query, logger }),
                    /**
                     * Spec 161 T6: já validado (teto/tipo/assinatura) pelo caso de uso — aqui sobem
                     * o original e a miniatura opcional e grava a linha de anexo, tudo na transação
                     * de `DrizzleSeparationOccurrenceUnitOfWork`. Se algo falhar depois do upload,
                     * `runWithStoredObjectCleanup` desfaz o que subiu.
                     */
                    saveOccurrence: (query) =>
                      persistSeparationOccurrenceWithAttachment({
                        attachment: query.attachment,
                        input: {
                          actorUserId: query.actorUserId,
                          companyId: query.companyId,
                          documentId: query.documentId,
                          items: query.items,
                          note: query.note,
                          occurrenceTypeId: query.occurrenceTypeId,
                          productCode: query.productCode,
                          productCodes: query.productCodes,
                          ...(query.redeliveryPolicy === undefined
                            ? {}
                            : { redeliveryPolicy: query.redeliveryPolicy }),
                          stage: query.stage,
                          tripId: query.tripId,
                          typeName: query.typeName,
                        },
                        newObjectId: () => crypto.randomUUID(),
                        now: () => new Date(),
                        storage: createDeliveryProofStorage({
                          bucket: storageBucket,
                          storage: storageGateway,
                        }),
                        unitOfWork: new DrizzleSeparationOccurrenceUnitOfWork(
                          database,
                          storageBucket,
                        ),
                      }),
                  },
                  tripId: input.tripId,
                }),
              ),
            recall: async (resultId) => {
              const occurrence = await findTripOccurrenceById(database, {
                companyId: input.context.companyId,
                occurrenceId: resultId,
              })
              if (occurrence === null) return null
              const attachments = await new DrizzleOccurrenceAttachmentRepository(
                database,
              ).listOccurrenceAttachments({
                companyId: input.context.companyId,
                occurrenceId: resultId,
              })
              return {
                ...occurrence,
                attachments: attachments.map((attachment) => ({
                  id: attachment.id,
                  position: attachment.position,
                })),
              }
            },
          }),
      },
      /**
       * Spec 161 T7/T8 (RF6, CA18): a segunda foto em diante. Mesmo molde de idempotência do
       * registro, com a operação de anexo (`buildOccurrenceAttachmentAppendFingerprint`) — a
       * mesma chave com a mesma foto converge; com outra foto, a mesma chave já usada é 409
       * `TRIP_FIELD_REPORT_KEY_REUSED`, não um sexto anexo.
       */
      attachOccurrencePhoto: {
        execute: (input) =>
          withFieldReport({
            guard: {
              actorUserId: input.context.userId,
              authorship: { channel: TRIP_FIELD_CHANNELS.driverApp, onBehalfOfDriverId: null },
              companyId: input.context.companyId,
              idempotencyKey: input.idempotencyKey,
              operation: `${OCCURRENCE_ATTACHMENT_APPEND_OPERATION}:${buildOccurrenceAttachmentAppendFingerprint(
                {
                  attachmentSha256: sha256Hex(input.attachment.bytes),
                  occurrenceId: input.occurrenceId,
                },
              )}`,
              transaction: fieldReportGuardTransaction,
            },
            perform: () =>
              attachOccurrencePhoto({
                attachment: input.attachment,
                companyId: input.context.companyId,
                occurrenceId: input.occurrenceId,
                repository: {
                  countOccurrenceAttachments: (query) =>
                    new DrizzleOccurrenceAttachmentRepository(database).countOccurrenceAttachments(
                      query,
                    ),
                  findOccurrence: (query) => findOccurrenceForAttachment(database, query),
                  newObjectId: () => crypto.randomUUID(),
                  now: () => new Date(),
                  storage: createDeliveryProofStorage({
                    bucket: storageBucket,
                    storage: storageGateway,
                  }),
                  unitOfWork: new DrizzleAttachOccurrencePhotoUnitOfWork(database, storageBucket),
                },
              }),
            recall: async (resultId) =>
              new DrizzleOccurrenceAttachmentRepository(database).findAttachmentPosition({
                companyId: input.context.companyId,
                id: resultId,
              }),
          }),
      },
      /**
       * Spec 167 T301/T302/T305 (RF2/RF4): idempotência pelo canal `backoffice`
       * (ADR-0068 §3, "ação do escritório que não é em nome do motorista") — a mesma chave com o
       * mesmo conjunto de itens converge; com outro conjunto, a chave reaproveitada é 409.
       */
      correctOccurrenceItems: {
        execute: (input) =>
          withFieldReport({
            guard: {
              actorUserId: input.context.userId,
              authorship: { channel: TRIP_FIELD_CHANNELS.backoffice, onBehalfOfDriverId: null },
              companyId: input.context.companyId,
              idempotencyKey: input.idempotencyKey,
              operation: `${OCCURRENCE_CORRECTION_OPERATION}:${buildOccurrenceCorrectionFingerprint(
                {
                  declaredAmount: input.declaredAmount,
                  occurrenceId: input.occurrenceId,
                  productCodes: input.productCodes,
                  productDeclaredAmounts: input.productDeclaredAmounts,
                  productQuantities: input.productQuantities,
                  productQuantityUnits: input.productQuantityUnits,
                  referenceNumber: input.referenceNumber,
                },
              )}`,
              transaction: fieldReportGuardTransaction,
            },
            perform: () =>
              correctOccurrenceItems({
                actorUserId: input.context.userId,
                companyId: input.context.companyId,
                occurrenceId: input.occurrenceId,
                declaredAmount: input.declaredAmount,
                productCode: '',
                productCodes: input.productCodes,
                productDeclaredAmounts: input.productDeclaredAmounts,
                productQuantities: input.productQuantities,
                productQuantityUnits: input.productQuantityUnits,
                referenceNumber: input.referenceNumber,
                unitOfWork: new DrizzleOccurrenceCorrectionUnitOfWork(database),
              }),
            recall: (resultId) =>
              readCorrectedOccurrenceView(database, {
                companyId: input.context.companyId,
                occurrenceId: resultId,
              }),
          }),
      },
      /** Spec 167 T303/T304/T305 (RF6/RF8): mesmo canal e mesmo desenho de idempotência acima. */
      cancelOccurrence: {
        execute: (input) =>
          withFieldReport({
            guard: {
              actorUserId: input.context.userId,
              authorship: { channel: TRIP_FIELD_CHANNELS.backoffice, onBehalfOfDriverId: null },
              companyId: input.context.companyId,
              idempotencyKey: input.idempotencyKey,
              operation: `${OCCURRENCE_CANCELLATION_OPERATION}:${buildOccurrenceCancellationFingerprint(
                { occurrenceId: input.occurrenceId, reason: input.reason },
              )}`,
              transaction: fieldReportGuardTransaction,
            },
            perform: () =>
              cancelOccurrence({
                actorUserId: input.context.userId,
                companyId: input.context.companyId,
                occurrenceId: input.occurrenceId,
                reason: input.reason,
                unitOfWork: new DrizzleOccurrenceCorrectionUnitOfWork(database),
              }),
            recall: (resultId) =>
              readCorrectedOccurrenceView(database, {
                companyId: input.context.companyId,
                occurrenceId: resultId,
              }),
          }),
      },
      readTripDocumentProducts: {
        execute: (input) =>
          readTripDocumentProducts({
            companyId: input.context.companyId,
            documentId: input.documentId,
            repository: {
              listDocumentProducts: (query) => listDocumentProducts(database, query),
            },
            tripId: input.tripId,
          }),
      },
      /**
       * Spec 079: a linha da estrada para o mapa. Sem `ROUTING_MATRIX_URL` a porta devolve `null` e
       * a tela volta a ligar as paradas em reta — **dizendo que são retas**, nunca fingindo estrada.
       */
      /**
       * A mesma porta e o mesmo caso de uso da geometria da viagem — muda só a origem dos pontos.
       * Sem `ROUTING_MATRIX_URL` ela devolve `unavailable`, e a tela volta a ligar em reta **dizendo
       * que são retas**.
       */
      readRouteGeometry: {
        execute: async (input) => {
          const vehicleContext =
            input.vehicleId === null
              ? null
              : await routeGeometryVehicleAxlesQuery.readVehicleContext({
                  companyId: input.context.companyId,
                  vehicleId: input.vehicleId,
                })

          return readRouteGeometry({
            axles: vehicleContext?.axles ?? null,
            multiplier: vehicleContext?.multiplier ?? null,
            depot: {
              readDepot: () => routeDepotQuery.readDepot({ companyId: input.context.companyId }),
              readDescription: () =>
                routeDepotQuery.readDescription({ companyId: input.context.companyId }),
            },
            fuelBaseline: vehicleContext?.fuelBaseline ?? null,
            hasAutomaticTollPayment: vehicleContext?.hasAutomaticTollPayment ?? false,
            geometry:
              routingMatrixUrl === undefined
                ? { readRouteGeometry: async () => null }
                : createOsrmRouteGeometryGateway({ baseUrl: routingMatrixUrl }),
            now: () => new Date(),
            stops: input.points,
            tollBooths: createCompanyScopedTollBoothGateway({
              catalog: tollBoothRepository,
              charges: tollBoothChargeRepository,
              companyId: input.context.companyId,
            }),
          })
        },
      },
      readTripRouteGeometry: {
        execute: (input) =>
          readTripRouteGeometryUseCase({
            companyId: input.context.companyId,
            readLiveRoute: async () => {
              const trip = await trips.get(input)
              const vehicleContext = await routeGeometryVehicleAxlesQuery.readVehicleContext({
                companyId: input.context.companyId,
                vehicleId: trip.vehicleId,
              })

              return readRouteGeometry({
                axles: vehicleContext.axles,
                multiplier: vehicleContext.multiplier,
                /** A viagem já criada parte do mesmo barracão: duas telas, uma conta (spec 097). */
                depot: {
                  readDepot: () =>
                    routeDepotQuery.readDepot({ companyId: input.context.companyId }),
                  readDescription: () =>
                    routeDepotQuery.readDescription({ companyId: input.context.companyId }),
                },
                fuelBaseline: vehicleContext.fuelBaseline,
                hasAutomaticTollPayment: vehicleContext.hasAutomaticTollPayment,
                geometry:
                  routingMatrixUrl === undefined
                    ? { readRouteGeometry: async () => null }
                    : createOsrmRouteGeometryGateway({ baseUrl: routingMatrixUrl }),
                now: () => new Date(),
                /**
                 * T704 M4: parada sem coordenada devolve `null`, e a prévia do mapa segue a mesma
                 * regra do congelamento — sem rota, nunca a rota das paradas que sobraram. Lista
                 * vazia é o que `readRouteGeometry` já trata como estrada indisponível (D5).
                 *
                 * N7 (segunda revisão da 153): o `?? []` apagava a diferença entre "esta viagem tem
                 * paradas, mas uma sem coordenada" e "esta viagem não tem parada nenhuma" —
                 * `readRouteGeometry` recebe as duas como `unavailable` hoje, e distingui-las na
                 * resposta é mudança de contrato (fora do escopo aqui: reportado, não feito). O que
                 * dá para preservar sem tocar a resposta é o aviso, para quem investiga uma viagem
                 * presa em `unavailable` sem abrir o banco.
                 */
                stops: await readTripRouteGeometryStopsOrWarn({
                  companyId: input.context.companyId,
                  database,
                  logger,
                  tripId: input.tripId,
                }),
                tollBooths: createCompanyScopedTollBoothGateway({
                  catalog: tollBoothRepository,
                  charges: tollBoothChargeRepository,
                  companyId: input.context.companyId,
                }),
              })
            },
            route: tripPlannedRouteRepository,
            tollBooths: createCompanyScopedTollBoothGateway({
              catalog: tollBoothRepository,
              charges: tollBoothChargeRepository,
              companyId: input.context.companyId,
            }),
            tripId: input.tripId,
          }),
      },
      readDeliveryProofs: {
        execute: (input) =>
          readDeliveryProofs({
            companyId: input.context.companyId,
            documentId: input.documentId,
            downloads: createDeliveryProofDownloadGateway({ storage: storageGateway }),
            repository: {
              listDeliveryProofs: (query) => listDeliveryProofs(database, query),
            },
            tripId: input.tripId,
          }),
      },
      readTripDeliveryProofs: {
        execute: (input) =>
          readDeliveryProofsByTrip({
            companyId: input.context.companyId,
            ...(input.documentIds === undefined ? {} : { documentIds: input.documentIds }),
            downloads: createDeliveryProofDownloadGateway({ storage: storageGateway }),
            logger,
            repository: {
              findByTrip: (query) => findDeliveryProofsByTrip(database, query),
            },
            settings: deliveryProofRepository,
            tripId: input.tripId,
          }),
      },
      dispatchTrip: { execute: (input) => tripLifecycle.dispatch.execute(input) },
      createTripCteBatch: {
        execute: async (input) => {
          const batch = await createTripCteBatch({
            companyId: input.companyId,
            correlationId: input.correlationId,
            createBatch: async (batchInput) => {
              const created = await cteBatches.create({
                context: { companyId: batchInput.companyId, userId: batchInput.userId },
                correlationId: batchInput.correlationId,
                documentIds: batchInput.documentIds,
                idempotencyKey: batchInput.idempotencyKey,
                name: batchInput.name,
              })
              return { id: String(created.id) }
            },
            idempotencyKey: input.idempotencyKey,
            readReadiness: (readinessInput) =>
              readTripFiscalReadiness({
                ...readinessInput,
                repository: tripFiscalReadinessQuery,
              }),
            tripId: input.tripId,
            userId: input.userId,
          })
          return batch
        },
      },
      getTrip: { execute: (input) => trips.get(input) },
      logger,
      requestCargoLayout,
      readCargoLayout: createReadCargoLayoutUseCase({
        packageBoxLookup: packageBoxRepository,
        repository: cargoLayoutLookup,
      }),
      reopenCargoLayout: createReopenCargoLayoutUseCase({
        repository: cargoLayoutRequestRepository,
      }),
      listSchedules: { execute: (input) => tripStopSchedules.list(input) },
      readFinancialResult: {
        execute: (input) =>
          tripFinancialResultRepository.findCurrent({
            companyId: input.context.companyId,
            tripId: input.tripId,
          }),
      },
      recalculateFinancialResult: {
        execute: async (input) =>
          freezeTripFinancialResult({
            actorUserId: input.context.userId,
            assumptions: {},
            companyId: input.context.companyId,
            reason: input.reason,
            repository: tripFinancialResultRepository,
            tripId: input.tripId,
            valuation: await readTripValuation({
              companyId: input.context.companyId,
              repository: {
                findApplicableRule: (query) => applicableFreightRuleQuery.findApplicableRule(query),
                readContext: (query) => tripValuationQuery.readContext(query),
              },
              tripId: input.tripId,
            }),
          }),
      },
      recordTripCost: {
        execute: (input) =>
          tripCostRepository.record({
            actorUserId: input.context.userId,
            amount: input.amount,
            companyId: input.context.companyId,
            description: input.description,
            entryKindId: input.entryKindId,
            kind: input.kind,
            tripId: input.tripId,
          }),
      },
      listTripCosts: {
        execute: (input) => listTripCosts({ ...input, repository: tripCostRepository }),
      },
      removeTripCost: {
        execute: async (input) => ({
          removed: await tripCostRepository.remove({
            actorUserId: input.context.userId,
            companyId: input.context.companyId,
            entryId: input.entryId,
            tripId: input.tripId,
          }),
        }),
      },
      recordTripRevenue: {
        execute: (input) =>
          tripRevenueRepository.record({
            actorUserId: input.context.userId,
            amount: input.amount,
            companyId: input.context.companyId,
            description: input.description,
            entryKindId: input.entryKindId,
            tripId: input.tripId,
          }),
      },
      listTripRevenues: {
        execute: (input) => listTripRevenues({ ...input, repository: tripRevenueRepository }),
      },
      removeTripRevenue: {
        execute: async (input) => ({
          removed: await tripRevenueRepository.remove({
            actorUserId: input.context.userId,
            companyId: input.context.companyId,
            entryId: input.entryId,
            tripId: input.tripId,
          }),
        }),
      },
      readTripTimeline: createReadTripTimelineUseCase({
        existence: {
          findTripCompanyScope: (input) => findTripCompanyScope(database, input),
          findTripDocumentScope: (input) => findTripDocumentScope(database, input),
        },
        reader: { listTripTimeline: (input) => listTripTimeline(database, input) },
      }),
      saveSchedule: { execute: (input) => tripStopSchedules.save(input) },
      mdfeAutoIssueEnabled,
      issueManifestAutomatically: {
        execute: (input) =>
          issueTripManifestAutomatically({
            context: { companyId: input.companyId, userId: input.userId },
            correlationId: input.correlationId,
            createManifest: createTripMdfeManifest,
            ...(automaticManifestNotifier === undefined
              ? {}
              : { notifier: automaticManifestNotifier }),
            repository: automaticManifestRepository,
            tripId: input.tripId,
          }),
      },
      readFiscalReadiness: {
        execute: (input) =>
          readTripFiscalReadiness({ ...input, repository: tripFiscalReadinessQuery }),
      },
      readValuation: {
        execute: (input) =>
          readTripValuation({
            ...input,
            liveRoute: {
              depot: {
                readDepot: () => routeDepotQuery.readDepot({ companyId: input.companyId }),
                readDescription: () =>
                  routeDepotQuery.readDescription({ companyId: input.companyId }),
              },
              geometry:
                routingMatrixUrl === undefined
                  ? { readRouteGeometry: async () => null }
                  : createOsrmRouteGeometryGateway({ baseUrl: routingMatrixUrl }),
              repository: tripPlannedRouteRepository,
              tollBooths: createCompanyScopedTollBoothGateway({
                catalog: tollBoothRepository,
                charges: tollBoothChargeRepository,
                companyId: input.companyId,
              }),
            },
            repository: {
              findApplicableRule: (query) => applicableFreightRuleQuery.findApplicableRule(query),
              readContext: (query) => tripValuationQuery.readContext(query),
            },
          }),
      },
      setMdfeRequirement: {
        execute: (input) =>
          setTripMdfeRequirement({
            ...input,
            readinessRepository: tripFiscalReadinessQuery,
            repository: tripFiscalReadinessQuery,
          }),
      },
      linkTripDocument: { execute: (input) => trips.linkDocument(input) },
      linkTripDocumentsBatch: createLinkTripDocumentsBatchUseCase({
        logger,
        repository: tripRepository,
        routeFreezer: tripRouteTollFreezer,
        stopOrderer: draftStopOrderer,
      }),
      previewCargo: {
        execute: (input) =>
          previewTripCargo({
            ...input,
            layouts: cargoLayoutLookup,
            requestCargoLayout,
            repository: {
              readCargoPreviewContext: (query) => readCargoPreviewContext(database, query),
            },
          }),
      },
      previewValuation: {
        execute: (input) =>
          previewTripValuation({
            ...input,
            /** Spec 097: a prévia parte do mesmo barracão que o mapa da montagem desenha. */
            depot: {
              readDepot: () => routeDepotQuery.readDepot({ companyId: input.companyId }),
              readDescription: () =>
                routeDepotQuery.readDescription({ companyId: input.companyId }),
            },
            /**
             * A mesma porta e o mesmo caso de uso da geometria da viagem — spec 090 D3. Sem
             * `ROUTING_MATRIX_URL` ela devolve `unavailable`, e a distância continua `null`.
             */
            geometry:
              routingMatrixUrl === undefined
                ? { readRouteGeometry: async () => null }
                : createOsrmRouteGeometryGateway({ baseUrl: routingMatrixUrl }),
            repository: {
              findApplicableRule: (query) => applicableFreightRuleQuery.findApplicableRule(query),
              readContext: (query) => tripValuationQuery.readContext(query),
              readPreviewContext: (query) => tripValuationQuery.readPreviewContext(query),
              readPreviewStopCoordinates: (query) =>
                tripValuationQuery.readPreviewStopCoordinates(query),
            },
            /** Spec 090 T9: o mesmo catálogo de praças que o `/route-geometry` da montagem usa. */
            tollBooths: createCompanyScopedTollBoothGateway({
              catalog: tollBoothRepository,
              charges: tollBoothChargeRepository,
              companyId: input.companyId,
            }),
          }),
      },
      listStops: { execute: (input) => tripLifecycle.listStops.execute(input) },
      readTripActionSnapshot: {
        execute: (input) =>
          readTripActionSnapshot({
            companyId: input.context.companyId,
            repository: {
              readTripActionSnapshot: (query) => readTripActionSnapshotQuery(database, query),
            },
            tripId: input.tripId,
          }),
      },
      listTrips: { execute: (input) => trips.list(input) },
      loadTripDocument: { execute: (input) => tripLifecycle.load.execute(input) },
      planTripRoute: { execute: (input) => tripLifecycle.planRoute.execute(input) },
      listDeliveryAddressHistory: {
        execute: (input) => tripLifecycle.listDeliveryAddressHistory.execute(input),
      },
      overrideDeliveryAddress: {
        execute: (input) => tripLifecycle.overrideDeliveryAddress.execute(input),
      },
      listReturnedWithActiveCte: {
        execute: (input) =>
          listReturnedWithActiveCte({
            companyId: input.context.companyId,
            repository: tripDocumentRepository,
          }),
      },
      releaseTripDocument: { execute: (input) => trips.releaseDocument(input) },
      retireTripStop: { execute: (input) => trips.retireStop(input) },
      reorderStops: { execute: (input) => tripLifecycle.reorderStops.execute(input) },
      autoOrderStops: {
        execute: (input) =>
          draftStopOrdererWithFreeze.execute({
            companyId: input.context.companyId,
            intent: 'reorder_all',
            strict: true,
            tripId: input.tripId,
          }),
      },
      separateTripDocument: { execute: (input) => tripLifecycle.separate.execute(input) },
    }),
    ...createCteEmissionProfileRoutes({
      activateProfile: { execute: (input) => cteEmissionProfiles.activate(input) },
      createProfile: { execute: (input) => cteEmissionProfiles.create(input) },
      deactivateProfile: { execute: (input) => cteEmissionProfiles.deactivate(input) },
      listProfiles: { execute: (input) => cteEmissionProfiles.list(input) },
      updateProfile: { execute: (input) => cteEmissionProfiles.update(input) },
    }),
    ...createCteBatchRoutes({
      cteBatches,
      listBatches: { execute: (input) => cteBatchRepository.list(input) },
      listCompanyItems: { execute: (input) => listCompanyCteItems.execute(input) },
      listEvents: { execute: (input) => cteBatchRepository.listEvents(input) },
      listItems: { execute: (input) => listCteBatchItems.execute(input) },
      previewBatches: { execute: (input) => previewCteBatches.execute(input) },
      summarizeCompanyItems: { execute: (input) => summarizeCompanyCteItems.execute(input) },
    }),
    ...createBillingRoutes({
      billingInvoices: {
        cancel: (input) => billing.cancel(input),
        create: (input) =>
          billing.create({
            context: input.context,
            correlationId: input.correlationId,
            cteDocumentIds: input.cteIds,
            dueDate: input.dueDate,
            idempotencyKey: input.idempotencyKey,
          }),
        generateDocument: (input) =>
          invoiceDocuments.generate({ context: input.context, invoiceId: input.invoiceId }),
        get: (input) => billing.get(input),
        list: ({ context, ...input }) =>
          billing.list({
            context,
            cursor: input.cursor,
            filters: toBillingInvoiceListFilters(input),
            limit: input.limit,
          }),
        listDocuments: (input) =>
          invoiceDocuments.list({ context: input.context, invoiceId: input.invoiceId }),
        preview: (input) =>
          billing.preview({ context: input.context, cteDocumentIds: input.cteIds }),
        update: (input) =>
          billing.update({
            context: input.context,
            correlationId: input.correlationId,
            discountAmount: input.discountAmount,
            invoiceId: input.invoiceId,
            observations: input.observations,
            surchargeAmount: input.surchargeAmount,
          }),
      },
      listEligibleBillingCtes: {
        async execute(input) {
          const page = await billing.listEligible({
            context: input.context,
            cursor: input.cursor,
            filters: {
              batchId: input.batchId,
              batchIdIn: input.batchIdIn,
              cteNumber: input.cteNumber,
              cteNumberFrom: input.cteNumberFrom,
              cteNumberIn: input.cteNumberIn,
              cteNumberTo: input.cteNumberTo,
              customerDocument: input.customerDocument,
              customerName: input.customerName,
              from: input.issuedFrom,
              maxAmount: input.maxAmount,
              minAmount: input.minAmount,
              nfeNumberFrom: input.nfeNumberFrom,
              nfeNumberIn: input.nfeNumberIn,
              nfeNumberTo: input.nfeNumberTo,
              to: input.issuedTo,
            },
            limit: input.limit,
          })
          return page
        },
      },
    }),
    ...createCteIssuanceRoutes({
      cteDacte: {
        renderDacte: (input) => renderDacte.renderDacte(input),
      },
      cteExport: {
        exportDocuments: (input) => exportCteDocuments.exportDocuments(input),
      },
      cteIssuance: {
        cancel: (input) => cteIssuance.cancel(input),
        get: (input) => cteIssuance.getIssuance(input),
        issue: (input) => cteIssuance.issue(input),
        reprocess: (input) => cteIssuance.reprocess(input),
        listDocuments: (input) => cteIssuance.listDocuments(input),
      },
    }),
    ...createNfseEmissionProfileRoutes({
      activateProfile: { execute: (input) => nfseEmissionProfiles.activate(input) },
      createProfile: { execute: (input) => nfseEmissionProfiles.create(input) },
      deactivateProfile: { execute: (input) => nfseEmissionProfiles.deactivate(input) },
      listProfileOptions: { execute: (input) => nfseEmissionProfiles.listOptions(input) },
      listProfiles: { execute: (input) => nfseEmissionProfiles.list(input) },
      updateProfile: { execute: (input) => nfseEmissionProfiles.update(input) },
    }),
    ...createWhatsAppChannelRoutes({
      readChannel: { execute: (input) => whatsappChannel.read(input) },
      removeChannel: { execute: (input) => whatsappChannel.remove(input) },
      saveChannel: { execute: (input) => whatsappChannel.save(input) },
    }),
    ...createWhatsAppEvolutionRoutes({
      connection: { execute: (input) => whatsappEvolution.connection(input) },
      disconnect: { execute: (input) => whatsappEvolution.disconnect(input) },
      reveal: { execute: (input) => whatsappEvolution.revealOwner(input) },
      provision: { execute: (input) => whatsappEvolution.provision(input) },
      provisioningAvailable: whatsappEvolution.provisioningAvailable,
      qr: { execute: (input) => whatsappEvolution.qr(input) },
      read: { execute: (input) => whatsappEvolution.read(input) },
      save: { execute: (input) => whatsappEvolution.save(input) },
    }),
    ...createWhatsAppEvolutionWebhookRoutes({ webhook: whatsappEvolutionWebhook }),
    ...createWhatsAppInboxRoutes({ inbox: whatsappInbox }),
    ...createNfseProviderCredentialRoutes({
      readCredential: { execute: (input) => nfseProviderCredentials.read(input) },
      saveCredential: { execute: (input) => nfseProviderCredentials.save(input) },
    }),
    ...createNfseInvoiceRoutes({
      cancelNfseInvoice: { execute: (input) => cancelNfseInvoice.execute(input) },
      discardNfseInvoice: { execute: (input) => discardNfseInvoice.execute(input) },
      exportNfseDocuments: {
        exportDocuments: (input) => exportNfseDocuments.exportDocuments(input),
      },
      linkNfseInvoiceExternally: { execute: (input) => linkNfseInvoiceExternally.execute(input) },
      nfseInvoice: {
        create: (input) => nfseInvoices.create(input),
        preview: (input) => nfseInvoices.preview(input),
      },
      nfseInvoiceQuery: {
        detail: (input) => nfseInvoiceQuery.detail(input),
        documents: (input) => nfseInvoiceQuery.documents(input),
        download: (input) => nfseInvoiceQuery.download(input),
        list: (input) => nfseInvoiceQuery.list(input),
      },
      reissueNfseInvoice: { execute: (input) => reissueNfseInvoice.execute(input) },
    }),
    ...createOperationsRoutes({
      audit: { listEvents: (input) => operations.listAuditEvents(input) },
      /**
       * Spec 072: sem `messaging` a API não publica, e o botão precisa recusar em vez de fingir —
       * então ele responde `409` como se houvesse execução aberta seria mentira. Aqui a ausência
       * vira erro explícito no disparo, que é o único momento em que ela importa.
       */
      runJob: createRunJobUseCase({
        executions: createDrizzleManualExecutionRepository(database),
        publisher: buildJobRunPublisher(messaging),
      }),
      jobSchedules: createJobScheduleControlUseCase({
        repository: createDrizzleJobScheduleControlRepository(database),
      }),
      /** Spec 290: o quadro de mensagens enviadas do painel de Operações. */
      sentMessages: createSentMessagesUseCase({
        now: () => new Date(),
        sources: createDrizzleSentMessagesSources(database),
      }),
      operations: {
        getSummary: (input) => operations.getSummary(input),
        listJobs: (input) => operations.listJobs(input),
        listTimeline: (input) => operations.listTimeline(input),
      },
    }),
    ...createNfeAccessKeyLookupRoutes({
      getLookup: getAccessKeyLookup,
      requestLookup: requestAccessKeyLookup,
    }),
    ...createNfeImportRoutes({
      getDistributionStatus,
      getImport,
      getLastJobRun,
      getScheduledDistribution,
      listImports,
      previewReprocess: { execute: (input) => previewReprocess.execute(input) },
      reprocessImport: { execute: (input) => reprocessImport.execute(input) },
      requestDistribution: {
        execute: (input) =>
          requestImport.execute({
            context: input.context,
            correlationId: input.correlationId,
            idempotencyKey: input.idempotencyKey,
            source: 'distribution',
            stagedSources: [],
          }),
      },
      requestUpload: {
        execute: (input) =>
          requestUploadImport({
            input,
            requestImport,
            storageBucket,
            storageGateway,
            storedObjectRepository,
          }),
      },
    }),
    ...createNfeXmlAllowedDomainRoutes(
      buildNfeXmlAllowedDomainDependencies(createDrizzleNfeXmlAllowedDomainRepository(database)),
    ),
    ...createNfeXmlReceiptRoutes({
      listReceipts: createListNfeXmlReceiptsUseCase({
        reader: createDrizzleNfeXmlReceiptReadRepository(database),
      }),
    }),
    ...createNfeDocumentAccessKeyCheckRoutes({
      checkAccessKeys: createCheckAccessKeysUseCase({
        reader: new DrizzleNfeDocumentAccessKeyCheckRepository(database),
      }),
    }),
    ...createNfeCorrectionLetterRoutes({
      readCorrectionLetter,
      resolveDriverId: (context) => currentDriverTripRepository.findDriverIdByMembership(context),
    }),
    ...createNfeDocumentRoutes({
      downloadDocumentXml: { execute: (input) => nfeDocumentRepository.downloadXml(input) },
      getDocument: { execute: (input) => nfeDocumentRepository.get(input) },
      getEligibility: { execute: (input) => nfeDocumentRepository.getEligibility(input) },
      listDocumentEvents: { execute: (input) => listNfeDocumentEvents.execute(input) },
      listDocuments: { execute: (input) => nfeDocumentRepository.list(input) },
      locateTripByAccessKey: { execute: (input) => tripLifecycle.locateByAccessKey.execute(input) },
    }),
    ...createPackageBoxRoutes({
      cameraMeasurementSettings: cameraMeasurementSettingsRepository,
      exportPendingPackageBoxes: createExportPendingPackageBoxes({
        listPackageBoxes: createListPackageBoxes({ repository: packageBoxRepository }),
      }),
      listPackageBoxes: createListPackageBoxes({ repository: packageBoxRepository }),
      listPackageBoxSiblings: createListPackageBoxSiblings({ repository: packageBoxRepository }),
      measurePackageBox: createMeasurePackageBox({
        cameraMeasurementSettings: cameraMeasurementSettingsRepository,
        repository: packageBoxRepository,
      }),
      recordPackageBoxUnit: createRecordPackageBoxUnit({
        repository: new DrizzlePackageBoxUnitRepository(database),
      }),
      replicatePackageBoxMeasurement: createReplicatePackageBoxMeasurement({
        repository: packageBoxRepository,
      }),
    }),
    ...createPackageBoxMeasurementExportRoutes({
      listPackageBoxMeasurements: createListPackageBoxMeasurements({
        repository: packageBoxMeasurementExportRepository,
      }),
    }),
    ...createViewPreferencesRoutes({
      getPreferences: createGetViewPreferencesUseCase({ repository: viewPreferencesRepository }),
      savePreferences: createSaveViewPreferencesUseCase({ repository: viewPreferencesRepository }),
    }),
    ...createCompanyGroupRoutes({
      groups: createManageCompanyGroupsUseCase({
        audit: groupAudit,
        realm: identityGroupGateway,
        repository: companyGroupRepository,
      }),
      permissions: createManageDirectPermissionsUseCase({
        audit: groupAudit,
        repository: companyGroupRepository,
      }),
    }),
    ...createNotificationTemplateTestRoutes({
      sendTemplateTest: createSendTemplateTestUseCase({
        module: notifications,
        newDedupeKey: () => `template-test-${crypto.randomUUID()}`,
      }),
    }),
    ...createUserPictureRoutes({ userPicture: userPictureUseCase }),
    ...createMePictureRoutes({ userPicture: userPictureUseCase }),
    ...createUserAdministrationRoutes({
      activate: createActivateCompanyUserUseCase({
        audit: groupAudit,
        identityGateway: identityAccessGateway,
        invitations: invitationRepository,
        now: () => new Date(),
        repository: companyUserRepository,
      }),
      changeStatus: changeCompanyUserStatus,
      invite: inviteCompanyUser,
      list: listCompanyUsers,
      backfillDocuments: backfillIdentityDocuments,
      reconcile: reconcileCompanyUsers,
      assignRoles: assignCompanyUserRoles,
      rolePermissions: createListRolePermissionsUseCase(),
      reveal: revealCompanyUsers,
      adoptRealmFields: createAdoptRealmFieldsUseCase({
        audit: groupAudit,
        gateway: identityAccessGateway,
        repository: companyUserRepository,
      }),
      identifiers: createManageCompanyUserIdentifiersUseCase({
        repository: companyUserRepository,
      }),
      fillProfiles: createFillProfilesFromRealmUseCase({
        audit: groupAudit,
        gateway: identityAccessGateway,
        issuer: keycloak.issuer,
        repository: companyUserRepository,
      }),
      synchronize: createSynchronizeIdentitiesUseCase({
        audit: groupAudit,
        gateway: identityAccessGateway,
        issuer: keycloak.issuer,
        repository: companyUserRepository,
      }),
      removeMembership: removeCompanyUserMembership,
      replaceRoles: replaceCompanyUserRoles,
      resendCode: resendCompanyUserCode,
      setPassword: createSetCompanyUserPasswordUseCase({
        audit: groupAudit,
        gateway: identityAccessGateway,
        repository: companyUserRepository,
      }),
      updateProfile: updateCompanyUserProfile,
    }),
  ]
}

type RequestUploadInput = Parameters<
  Parameters<typeof createNfeImportRoutes>[0]['requestUpload']['execute']
>[0]

type RequestUploadImportParams = {
  readonly input: RequestUploadInput
  readonly requestImport: ReturnType<typeof createRequestNfeImportUseCase>
  readonly storageBucket: string
  readonly storageGateway: NfeStorageGateway
  readonly storedObjectRepository: DrizzleStoredObjectRepository
}

async function requestUploadImport({
  input,
  requestImport,
  storageBucket,
  storageGateway,
  storedObjectRepository,
}: RequestUploadImportParams) {
  const importId = crypto.randomUUID()
  const stagedSources = await Promise.all(
    input.files.map(async (file, index) => {
      const objectId = crypto.randomUUID()
      const objectKey = buildNfeImportSourceObjectKey({
        companyId: input.context.companyId,
        importId,
        objectId,
      })
      const stored = await storageGateway.storeObject({
        body: file.bytes,
        bucket: storageBucket,
        contentLength: file.bytes.byteLength,
        contentType: file.contentType,
        key: objectKey,
        sha256: file.sha256,
      })
      await storedObjectRepository.saveImportSource({
        bucket: stored.bucket,
        companyId: input.context.companyId,
        id: objectId,
        mimeType: stored.contentType,
        objectKey: stored.key,
        provider: stored.provider,
        sha256: stored.sha256,
        sizeBytes: BigInt(stored.contentLength),
      })
      return {
        contentLength: stored.contentLength,
        contentType: stored.contentType,
        objectId,
        sha256: stored.sha256,
        sourceEntry: index === 0 ? '/' : file.name,
        sourceName: file.name,
      }
    }),
  )
  return requestImport.execute({
    context: input.context,
    correlationId: input.correlationId,
    idempotencyKey: input.idempotencyKey,
    importId,
    source: 'upload',
    stagedSources,
  })
}

function resolveStorageBucket(environment: Record<string, string | undefined>): string {
  const bucket = environment.OBJECT_STORAGE_BUCKET ?? environment.STORAGE_BUCKET
  if (bucket === undefined || bucket.trim() === '')
    throw new Error('Object storage bucket is required')
  return bucket
}

if (import.meta.main) {
  bootstrap()
}

/**
 * Spec 072: sem `messaging` a API não publica, e o botão precisa **recusar em vez de fingir** —
 * responder como se tivesse enfileirado deixaria o operador esperando um ciclo que ninguém pediu.
 * A ausência vira erro no disparo, que é o único momento em que ela importa.
 */
function buildJobRunPublisher(
  messaging: { readonly queuePrefix: string; readonly url: string } | undefined,
): JobRunPublisher {
  if (messaging === undefined) {
    return {
      publish: () => Promise.reject(new Error('job run publisher is not configured')),
    }
  }

  return createLazyRabbitMqJobRunPublisher({
    connect: () =>
      createRabbitMqProvider({
        connection: messaging.url,
        topology: buildJobRunRabbitMqTopology({ queuePrefix: messaging.queuePrefix }),
      }),
  })
}

function buildEvolutionProvisioner(input: {
  readonly baseUrl: string | undefined
  readonly globalApiKey: string | undefined
  readonly logger: { warn(message: string): void }
}) {
  const baseUrl = input.baseUrl?.trim()
  const globalApiKey = input.globalApiKey?.trim()
  if (!baseUrl || !globalApiKey) return undefined
  try {
    return createEvolutionProvisioner({ baseUrl: normalizeEvolutionBaseUrl(baseUrl), globalApiKey })
  } catch {
    input.logger.warn('evolution_provisioning_disabled_invalid_base_url')
    return undefined
  }
}

/** Spec 292 T9: o "Entendi assim" do áudio mostra a nota falada, lida das viagens do motorista. */
function spokenNotesPort(groupOccurrence: GroupOccurrenceFlowPorts | undefined) {
  if (groupOccurrence === undefined) return {}
  return {
    describeNotes: async (lookup: {
      readonly companyId: string
      readonly driverId: string
      readonly text: string
    }) =>
      describeSpokenNotes(
        await Promise.all(
          (await groupOccurrence.listDriverDocuments(lookup)).map(async (document) => {
            const summary = toSpokenNoteSummary(document)
            // A contratante só da nota citada: é uma consulta por nota.
            if (
              groupOccurrence.noteContractor === undefined ||
              !isSpokenNote(document, lookup.text)
            )
              return summary
            const contractor = await groupOccurrence
              .noteContractor({ companyId: lookup.companyId, documentId: document.id })
              .catch(() => '')
            return { ...summary, contractor }
          }),
        ),
        lookup.text,
      ),
  }
}
