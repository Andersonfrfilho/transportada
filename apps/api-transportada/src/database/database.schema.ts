/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import {
  companies,
  externalIdentities,
  identityUsers,
  membershipRoles,
  userCompanyMemberships,
} from './identity.schema.js'
import {
  auditLogs,
  companyFiscalProfiles,
  digitalCertificates,
  fiscalSequenceReservations,
  fiscalSequences,
  idempotencyRecords,
} from './fiscal.schema.js'
import {
  fleetDriverRegions,
  freightRegionCities,
  freightRegionDriverRates,
  freightRegions,
} from './freight-region.schema.js'
import { freightCalculations, freightRules, freightRuleVersions } from './freight.schema.js'
import {
  nfeAddresses,
  nfeDistributionCursors,
  nfeDocuments,
  nfeDocumentStatusChanges,
  nfeEvents,
  nfeImportItems,
  nfeImports,
  nfeParticipants,
  nfeProducts,
  nfeVolumes,
} from './nfe.schema.js'
import { passwordResetDeliveryOutbox, passwordResetRequests } from './password-reset.schema.js'
import { jobExecutions, jobSchedules } from './job-schedule.schema.js'
import { processedMessages, processingJobs, processingOutbox } from './processing.schema.js'
import {
  contractors,
  deliveryClientExceptions,
  deliveryClientWindows,
  deliveryClients,
  municipalHolidays,
} from './delivery-client.schema.js'
import { deliveryClientContacts } from './delivery-client-contact.schema.js'
import { nfeXmlDeliveries, tripStopNfeXmlRecipients } from './nfe-xml-delivery.schema.js'
import { storedObjects } from './storage.schema.js'
import {
  cteBatches,
  cteBatchEvents,
  cteBatchItemCharges,
  cteBatchItemDocuments,
  cteBatchItems,
  cteSubmissionRecords,
} from './cte-batch.schema.js'
import {
  cteFiscalDocuments,
  cteIssuanceAttempts,
  cteIssuanceEvents,
  cteIssuanceOutbox,
  cteRetrySchedules,
} from './cte-issuance.schema.js'
import {
  billingInvoiceDocuments,
  billingInvoiceEvents,
  billingInvoiceItems,
  billingInvoices,
} from './billing.schema.js'
import { billingDescriptionTemplates } from './billing-description-template.schema.js'
import {
  aggregateAccounts,
  aggregateDocuments,
  fleetDriverVehicleAssignments,
  fleetDriverWhatsappGroups,
  fleetDrivers,
  fleetVehicles,
} from './fleet.schema.js'
import { fuelPriceReferences } from './fuel-reference.schema.js'
import { tollBoothExtracts } from './toll-booth-extract.schema.js'
import { tollBooths } from './toll-booth.schema.js'
import { vehicleVolumeReferences } from './vehicle-volume-reference.schema.js'
import { companyFuelPrices } from './company-fuel-prices.schema.js'
import { energyTariffReferences } from './energy-tariff.schema.js'
import { companyDriverAllowanceSettings } from './company-driver-allowance-settings.schema.js'
import { companyFreightQuoteSettings } from './company-freight-quote-settings.schema.js'
import { integrationApiKeys } from './integration-api-key.schema.js'
import { pickupRequestNotifications, pickupRequests } from './pickup-request.schema.js'
import { companyDriverReminderSettings } from './company-driver-reminder-settings.schema.js'
import { driverStopReminders } from './driver-stop-reminder.schema.js'
import { companyLocationRetentionSettings } from './company-location-retention-settings.schema.js'
import { companyFieldReportHoldSettings, tripFieldReportHolds } from './field-report-hold.schema.js'
import { companyBusinessCalendarSettings } from './company-business-calendar-settings.schema.js'
import { municipalHolidayRules } from './municipal-holiday-rule.schema.js'
import { stateHolidays } from './state-holiday.schema.js'
import {
  holidayProviderEntries,
  holidayProviderFetches,
  holidayProviderMonthlyUsage,
} from './holiday-provider.schema.js'
import {
  companyHolidayImportSettings,
  holidayImportCities,
  holidayImportSuppressions,
} from './holiday-import.schema.js'
import { holidayProviderSettings } from './holiday-provider-settings.schema.js'
import { companyEnergySettings } from './company-energy-settings.schema.js'
import {
  mdfeFiscalDocuments,
  mdfeIssuanceAttempts,
  mdfeIssuanceEvents,
  mdfeIssuanceOutbox,
  mdfeIssuancePayloads,
  mdfeManifestDrivers,
  mdfeManifestItems,
  mdfeManifestLoadingCities,
  mdfeManifests,
  mdfeProcessedMessages,
} from './mdfe.schema.js'
import {
  nfseEmissionProfiles,
  nfseFiscalDocuments,
  nfseIssuanceAttempts,
  nfseIssuanceEvents,
  nfseIssuanceOutbox,
  nfseIssuancePayloads,
  nfseProcessedMessages,
  nfseProviderCredentials,
  nfseServiceInvoiceCharges,
  nfseServiceInvoiceDocuments,
  nfseServiceInvoices,
} from './nfse.schema.js'
import { viewPreferences } from './view-preferences.schema.js'
import { companyCargoSettings } from './company-cargo-settings.schema.js'
import { companyCargoVolumeFactors } from './company-cargo-volume-factor.schema.js'
import { companyContacts, companySocialLinks } from './company-contact.schema.js'
import { companyDistributionSettings } from './company-distribution-settings.schema.js'
import { companyCrewSettings } from './company-crew-settings.schema.js'
import {
  companyDeliveryProofSettings,
  deliveryProofSettingContractorOverrides,
  deliveryProofSettingOverrides,
} from './company-delivery-proof-settings.schema.js'
import { companyLogos } from './company-logo.schema.js'
import { identityUserPictures } from './identity-user-picture.schema.js'
import {
  cteEmissionProfileComponents,
  cteEmissionProfileMatchers,
  cteEmissionProfiles,
} from './cte-emission-profile.schema.js'
import { userInvitationRoles, userInvitations } from './user-invitation.schema.js'
import { identityUserProfiles } from './identity-user-profile.schema.js'
import { landingSettings } from './landing.schema.js'
import {
  aggregateApplicationAttachments,
  aggregateAttachmentOutbox,
  aggregateApplications,
} from './aggregate-application.schema.js'
import {
  fleetDriverAttachmentOutbox,
  fleetDriverAttachments,
} from './fleet-driver-attachment.schema.js'
import { geocodedAddresses } from './geocoding.schema.js'
import { municipalityCentroids } from './municipality-centroid.schema.js'
import { geocodingRefinementRequests } from './geocoding-refinement.schema.js'
import { geocodedAddressCorrections } from './geocoded-address-correction.schema.js'
import { clientDeliveryAddresses } from './client-delivery-address.schema.js'
import { addressComparisons } from './address-comparison.schema.js'
import { addressCorrectionRequests } from './address-correction.schema.js'
import { addressCorrectionSuggestions } from './address-correction-suggestion.schema.js'
import {
  companyRouteOptimizationSettings,
  driverAssignmentFeedback,
  routeSuggestionDocuments,
  routeSuggestionStopDocuments,
  routeSuggestionStops,
  routeSuggestionVehicleHelpers,
  routeSuggestionVehicles,
  routeSuggestions,
} from './route-suggestion.schema.js'
import { contractorPortalBindings, tripLocationPings } from './client-portal.schema.js'
import { contractorAddressChangeRequests } from './contractor-address-change.schema.js'
import {
  contractorProofExportOutbox,
  contractorProofExports,
} from './contractor-proof-export.schema.js'
import {
  contractorContacts,
  contractorInboundEmailOutbox,
  contractorMailMessages,
  contractorMailOutbox,
  contractorMailSettings,
  contractorMailTemplates,
  contractorMailThreads,
} from './contractor-mail.schema.js'
import { contractorOccurrenceChannels } from './contractor-occurrence-channel.schema.js'
import { officeWhatsappGroups } from './office-whatsapp-group.schema.js'
import { whatsappChannels } from './whatsapp-channel.schema.js'
import { whatsappEvolutionSettings } from './whatsapp-evolution.schema.js'
import { whatsappChatMessages, whatsappChats } from './whatsapp-chat.schema.js'
import {
  whatsappGroupRequestMessages,
  whatsappGroupRequests,
} from './whatsapp-group-request.schema.js'
import { tripDispatchRequests } from './trip-dispatch-request.schema.js'
import { whatsappCanhotoQuestions } from './whatsapp-canhoto-question.schema.js'
import { whatsappDeliveryPreparations } from './whatsapp-delivery-preparation.schema.js'
import { whatsappOccurrenceDrafts } from './whatsapp-occurrence-draft.schema.js'
import {
  userWhatsAppPhones,
  whatsAppPhoneVerificationRequests,
} from './user-whatsapp-phone.schema.js'
import { whatsappFlowGraphVersions } from './whatsapp-flow-graph-version.schema.js'
import { whatsAppCommandDocuments, whatsAppCommandRequests } from './whatsapp-command.schema.js'
import {
  companyTaxSettings,
  tripCostEntries,
  tripFinancialParcels,
  tripFinancialResults,
} from './trip-financial.schema.js'
import {
  tripDispatchSnapshots,
  tripDocumentEvents,
  companyOccurrenceTypes,
  tripDocumentOccurrenceAttachments,
  tripDocumentOccurrences,
  tripDocuments,
  tripDrivers,
  tripOccurrenceCaseEvents,
  tripOccurrenceCases,
  tripOccurrenceUploads,
  tripOccurrenceItemSettlements,
  tripCrewEvents,
  tripStatusEvents,
  tripStops,
  trips,
} from './trip.schema.js'

export * from './company-driver-allowance-settings.schema.js'
export * from './company-freight-quote-settings.schema.js'
export * from './integration-api-key.schema.js'
export * from './pickup-request.schema.js'
export * from './company-driver-reminder-settings.schema.js'
export * from './driver-stop-reminder.schema.js'
export * from './company-location-retention-settings.schema.js'
export * from './field-report-hold.schema.js'
export * from './company-business-calendar-settings.schema.js'
export * from './municipal-holiday-rule.schema.js'
export * from './state-holiday.schema.js'
export * from './holiday-provider.schema.js'
export * from './holiday-import.schema.js'
export * from './holiday-provider-settings.schema.js'
export * from './company-energy-settings.schema.js'
export * from './company-fuel-prices.schema.js'
export * from './company-toll-booth-charge.schema.js'
export * from './energy-tariff.schema.js'
export * from './fiscal.schema.js'
export * from './fleet.schema.js'
export * from './fleet-vehicle-axle.schema.js'
export * from './fuel-reference.schema.js'
export * from './toll-booth-extract.schema.js'
export * from './toll-booth.schema.js'
export * from './vehicle-volume-reference.schema.js'
export * from './freight-region.schema.js'
export * from './freight.schema.js'
export * from './mdfe.schema.js'
export * from './nfse.schema.js'
export * from './identity.schema.js'
export * from './nfe.schema.js'
export * from './job-schedule.schema.js'
export * from './processing.schema.js'
export * from './storage.schema.js'
export * from './cte-batch.schema.js'
export * from './cte-issuance.schema.js'
export * from './billing.schema.js'
export * from './billing-description-template.schema.js'
export * from './view-preferences.schema.js'
export * from './company-cargo-settings.schema.js'
export * from './company-cargo-volume-factor.schema.js'
export * from './company-contact.schema.js'
export * from './company-distribution-settings.schema.js'
export * from './company-crew-settings.schema.js'
export * from './company-delivery-proof-settings.schema.js'
export * from './company-logo.schema.js'
export * from './cte-emission-profile.schema.js'
export * from './password-reset.schema.js'
export * from './user-invitation.schema.js'
export * from './identity-user-profile.schema.js'
export * from './event-location.schema.js'
export * from './trip.schema.js'
export * from './occurrence-type-moment.schema.js'
export * from './occurrence-type-contractor.schema.js'
export * from './occurrence-type-client-channel.schema.js'
export * from './occurrence-type-mail.schema.js'
export * from './geocoding.schema.js'
export * from './municipality-centroid.schema.js'
export * from './geocoding-refinement.schema.js'
export * from './geocoded-address-correction.schema.js'
export * from './client-delivery-address.schema.js'
export * from './address-comparison.schema.js'
export * from './address-correction.schema.js'
export * from './address-correction-suggestion.schema.js'
export * from './delivery-client.schema.js'
export * from './delivery-client-contact.schema.js'
export * from './nfe-xml-delivery.schema.js'
export * from './contractor-receiving-profile.schema.js'
export * from './cargo-arrival.schema.js'
export * from './cargo-arrival-document.schema.js'
export * from './cargo-arrival-event.schema.js'
export * from './cargo-preview.schema.js'
export * from './cargo-preview-link.schema.js'
export * from './cargo-preview-item.schema.js'
export * from './cargo-preview-event.schema.js'
export * from './cargo-preview-outbox.schema.js'
export * from './cargo-preview-email-intake.schema.js'
export * from './contractor-recipient-alias.schema.js'
export * from './trip-financial.schema.js'
export * from './client-portal.schema.js'
export * from './contractor-address-change.schema.js'
export * from './contractor-proof-export.schema.js'
export * from './contractor-mail.schema.js'
export * from './contractor-occurrence-channel.schema.js'
export * from './office-whatsapp-group.schema.js'
export * from './whatsapp-channel.schema.js'
export * from './whatsapp-evolution.schema.js'
export * from './whatsapp-chat.schema.js'
export * from './trip-dispatch-request.schema.js'
export * from './whatsapp-group-request.schema.js'
export * from './whatsapp-canhoto-question.schema.js'
export * from './whatsapp-delivery-preparation.schema.js'
export * from './whatsapp-occurrence-draft.schema.js'
export * from './user-whatsapp-phone.schema.js'
export * from './whatsapp-flow-graph-version.schema.js'
export * from './whatsapp-command.schema.js'
export * from './route-suggestion.schema.js'
export * from './landing.schema.js'
export * from './aggregate-application.schema.js'
export * from './fleet-driver-attachment.schema.js'
export * from './identity-user-picture.schema.js'

export const databaseSchema = {
  aggregateAccounts,
  aggregateApplicationAttachments,
  aggregateAttachmentOutbox,
  aggregateApplications,
  aggregateDocuments,
  auditLogs,
  companies,
  companyCargoSettings,
  companyCargoVolumeFactors,
  companyContacts,
  companyDeliveryProofSettings,
  companyDistributionSettings,
  companyDriverAllowanceSettings,
  companyFreightQuoteSettings,
  integrationApiKeys,
  pickupRequestNotifications,
  pickupRequests,
  companyDriverReminderSettings,
  driverStopReminders,
  companyLocationRetentionSettings,
  companyFieldReportHoldSettings,
  tripFieldReportHolds,
  companyBusinessCalendarSettings,
  municipalHolidayRules,
  stateHolidays,
  holidayProviderFetches,
  holidayProviderEntries,
  holidayProviderMonthlyUsage,
  holidayImportCities,
  companyHolidayImportSettings,
  holidayImportSuppressions,
  holidayProviderSettings,
  companyCrewSettings,
  deliveryProofSettingContractorOverrides,
  deliveryProofSettingOverrides,
  companyEnergySettings,
  companyFiscalProfiles,
  companyFuelPrices,
  companyLogos,
  companySocialLinks,
  identityUserPictures,
  digitalCertificates,
  energyTariffReferences,
  externalIdentities,
  fiscalSequenceReservations,
  fiscalSequences,
  fleetDriverRegions,
  fleetDriverVehicleAssignments,
  fleetDriverWhatsappGroups,
  fleetDriverAttachmentOutbox,
  fleetDriverAttachments,
  fleetDrivers,
  fleetVehicles,
  freightCalculations,
  freightRegionCities,
  freightRegionDriverRates,
  freightRegions,
  freightRules,
  freightRuleVersions,
  fuelPriceReferences,
  tollBoothExtracts,
  tollBooths,
  vehicleVolumeReferences,
  identityUserProfiles,
  identityUsers,
  idempotencyRecords,
  mdfeFiscalDocuments,
  mdfeIssuanceAttempts,
  mdfeIssuanceEvents,
  mdfeIssuanceOutbox,
  mdfeIssuancePayloads,
  mdfeManifestDrivers,
  mdfeManifestItems,
  mdfeManifestLoadingCities,
  mdfeManifests,
  mdfeProcessedMessages,
  membershipRoles,
  municipalHolidays,
  nfeAddresses,
  nfeDistributionCursors,
  nfeDocuments,
  nfeDocumentStatusChanges,
  nfeEvents,
  nfeImportItems,
  nfeImports,
  nfeParticipants,
  nfeProducts,
  nfeVolumes,
  nfeXmlDeliveries,
  nfseEmissionProfiles,
  nfseFiscalDocuments,
  nfseIssuanceAttempts,
  nfseIssuanceEvents,
  nfseIssuanceOutbox,
  nfseIssuancePayloads,
  nfseProcessedMessages,
  nfseProviderCredentials,
  nfseServiceInvoiceCharges,
  nfseServiceInvoiceDocuments,
  nfseServiceInvoices,
  passwordResetDeliveryOutbox,
  passwordResetRequests,
  jobExecutions,
  jobSchedules,
  processedMessages,
  processingJobs,
  processingOutbox,
  cteBatches,
  cteBatchEvents,
  cteBatchItemCharges,
  cteBatchItemDocuments,
  cteBatchItems,
  cteEmissionProfileComponents,
  cteEmissionProfileMatchers,
  cteEmissionProfiles,
  cteFiscalDocuments,
  cteIssuanceAttempts,
  cteIssuanceEvents,
  cteIssuanceOutbox,
  cteRetrySchedules,
  cteSubmissionRecords,
  billingDescriptionTemplates,
  billingInvoiceDocuments,
  billingInvoiceEvents,
  billingInvoiceItems,
  billingInvoices,
  companyRouteOptimizationSettings,
  contractors,
  deliveryClientContacts,
  deliveryClientExceptions,
  deliveryClientWindows,
  deliveryClients,
  geocodedAddresses,
  municipalityCentroids,
  geocodingRefinementRequests,
  geocodedAddressCorrections,
  clientDeliveryAddresses,
  addressComparisons,
  addressCorrectionRequests,
  addressCorrectionSuggestions,
  landingSettings,
  routeSuggestionDocuments,
  routeSuggestionStopDocuments,
  routeSuggestionStops,
  routeSuggestionVehicleHelpers,
  routeSuggestionVehicles,
  routeSuggestions,
  driverAssignmentFeedback,
  storedObjects,
  companyTaxSettings,
  contractorContacts,
  contractorOccurrenceChannels,
  officeWhatsappGroups,
  contractorInboundEmailOutbox,
  contractorMailMessages,
  contractorMailOutbox,
  contractorMailSettings,
  contractorMailTemplates,
  contractorMailThreads,
  contractorPortalBindings,
  contractorAddressChangeRequests,
  contractorProofExportOutbox,
  contractorProofExports,
  tripCostEntries,
  tripDispatchSnapshots,
  tripLocationPings,
  whatsappChannels,
  whatsappEvolutionSettings,
  whatsappChats,
  whatsappChatMessages,
  whatsappGroupRequestMessages,
  whatsappGroupRequests,
  tripDispatchRequests,
  whatsappCanhotoQuestions,
  whatsappDeliveryPreparations,
  whatsappOccurrenceDrafts,
  userWhatsAppPhones,
  whatsAppPhoneVerificationRequests,
  whatsappFlowGraphVersions,
  whatsAppCommandRequests,
  whatsAppCommandDocuments,
  tripFinancialParcels,
  tripFinancialResults,
  tripDocumentEvents,
  companyOccurrenceTypes,
  tripDocumentOccurrenceAttachments,
  tripDocumentOccurrences,
  tripDocuments,
  tripDrivers,
  tripOccurrenceCaseEvents,
  tripOccurrenceCases,
  tripOccurrenceUploads,
  tripOccurrenceItemSettlements,
  tripCrewEvents,
  tripStatusEvents,
  tripStopNfeXmlRecipients,
  tripStops,
  trips,
  userCompanyMemberships,
  userInvitationRoles,
  userInvitations,
  viewPreferences,
}

export {
  companyGroupPermissions,
  companyGroupRoles,
  companyGroups,
  membershipGroups,
  membershipPermissions,
} from './company-group.schema.js'

export { loginIdentifiers, LOGIN_IDENTIFIER_KINDS } from './login-identifier.schema.js'
export type { LoginIdentifierKind } from './login-identifier.schema.js'
export * from './trip-cargo-layout.schema.js'
export * from './trip-cargo-layout-outbox.schema.js'
export * from './delivery-proof-outbox.schema.js'
export * from './trip-document-review.schema.js'
export * from './rate-limit-window.schema.js'
export * from './company-expense.schema.js'
export * from './occurrence-conversation.schema.js'
export * from './occurrence-contractor-reply.schema.js'
export * from './occurrence-conversation-audio-transcription.schema.js'
export * from './company-audio-transcription-settings.schema.js'
export * from './company-contractor-portal-settings.schema.js'
export * from './contractor-assistant-question.schema.js'
export * from './company-driver-occurrence-email-settings.schema.js'
export * from './contractor-automation.schema.js'
export * from './salesperson.schema.js'
export * from './whatsapp-outage-state.schema.js'
