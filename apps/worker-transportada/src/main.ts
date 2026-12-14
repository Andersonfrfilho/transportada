/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describeStartupFailure } from './startup-failure.service.js'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { createLogger } from '@adatechnology/logger'
import { createRabbitMqProvider, type RabbitMqProvider } from '@adatechnology/rabbitmq-provider'
import { createSecretEnvelopeProvider } from '@adatechnology/secret-envelope'

import { parseWorkerCryptographicConfiguration } from './config/cryptographic-configuration.schema.js'
import { parseWorkerEnvironment } from './config/environment.schema.js'
import { WorkerHealthService } from './health/health.service.js'
import { shouldPrettyPrintLogs } from './logging/log-format.policy.js'
import { safeLogInfo } from './logging/safe-logger.service.js'
import {
  buildNfeDistributionRabbitMqTopology,
  buildNfeImportRabbitMqTopology,
} from './messaging/nfe-rabbitmq-topology.js'
import { buildNfeAccessKeyRabbitMqTopology } from './messaging/nfe-access-key-rabbitmq-topology.js'
import { buildCteIssuanceRabbitMqTopology } from './messaging/cte-rabbitmq-topology.js'
import type { CteProcessingEnvelopeV1 } from './messaging/cte-processing-envelope.schema.js'
import type { MdfeProcessingEnvelopeV1 } from './messaging/mdfe-processing-envelope.schema.js'
import { buildRabbitMqTopology } from './messaging/rabbitmq-topology.js'
import { OutboxRelayLoop } from './outbox/application/outbox-relay-loop.service.js'
import { NfeOutboxPublisherService } from './outbox/application/nfe-outbox-publisher.service.js'
import { DrizzleCteOutboxRepository } from './cte-issuance/infrastructure/drizzle-cte-outbox.repository.js'
import { createDigitalCertificateSecretService } from './cte-issuance/application/digital-certificate-secret.service.js'
import { createCteCancellationInputResolver } from './cte-issuance/application/cte-cancellation-input-resolver.service.js'
import { createCteIssuanceExecutionInputResolver } from './cte-issuance/application/cte-issuance-execution-input-resolver.service.js'
import { DrizzleCteIssuanceWorkerRepository } from './cte-issuance/infrastructure/drizzle-cte-issuance-worker.repository.js'
import { DrizzleCteSettledAttemptRepository } from './cte-issuance/infrastructure/drizzle-cte-settled-attempt.repository.js'
import { DrizzleCteCancellationTargetRepository } from './cte-issuance/infrastructure/drizzle-cte-cancellation-target.repository.js'
import { DrizzleCteCertificateRepository } from './cte-issuance/infrastructure/drizzle-cte-certificate.repository.js'
import { DrizzleCteIssuancePayloadRepository } from './cte-issuance/infrastructure/drizzle-cte-issuance-payload.repository.js'
import { DrizzleCteRetryPolicyRepository } from './cte-issuance/infrastructure/drizzle-cte-retry-policy.repository.js'
import { createCteFiscalDocumentStorage } from './cte-issuance/infrastructure/cte-fiscal-document-storage.gateway.js'
import { DrizzleCteIssuanceWriteBackRepository } from './cte-issuance/infrastructure/drizzle-cte-issuance-write-back.repository.js'
import { createAdatechnologyCteFiscalProvider } from './cte-issuance/infrastructure/adatechnology-cte-fiscal-provider.factory.js'
import { CteOutboxPublisherService } from './cte-issuance/application/cte-outbox-publisher.service.js'
import { CteOutboxRelayService } from './cte-issuance/application/cte-outbox-relay.service.js'
import { createCteIssuanceWorkerEffect } from './cte-issuance/application/cte-issuance-consumer.effect.js'
import {
  createMdfeAutoIssueTrigger,
  selectMdfeAutoIssueTrigger,
} from './mdfe-auto-issue/application/mdfe-auto-issue.service.js'
import { createAutomaticManifestApiGateway } from './mdfe-auto-issue/infrastructure/automatic-manifest-api.gateway.js'
import { createDrizzleTripByBatchItemRepository } from './mdfe-auto-issue/infrastructure/drizzle-trip-by-batch-item.repository.js'
import { DrizzleCteBatchDocumentAuthorizationRepository } from './cte-issuance/infrastructure/drizzle-cte-batch-document-authorization.repository.js'
import { DrizzleCteFiscalNumberProbeRepository } from './cte-issuance/infrastructure/drizzle-cte-fiscal-number-probe.repository.js'
import { DrizzleCteIssuanceDiagnosticsRepository } from './cte-issuance/infrastructure/drizzle-cte-issuance-diagnostics.repository.js'
import { startCteIssuanceConsumer } from './runtime/cte-issuance-consumer.service.js'
import { buildMdfeIssuanceRabbitMqTopology } from './messaging/mdfe-rabbitmq-topology.js'
import { createAdatechnologyMdfeFiscalProvider } from './mdfe-issuance/infrastructure/adatechnology-mdfe-fiscal-provider.factory.js'
import { DrizzleMdfeOutboxRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-outbox.repository.js'
import { DrizzleMdfeCertificateRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-certificate.repository.js'
import { DrizzleMdfeEventTargetRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-event-target.repository.js'
import { DrizzleMdfeIssuancePayloadRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-issuance-payload.repository.js'
import { DrizzleMdfeIssuanceWorkerRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-issuance-worker.repository.js'
import { DrizzleMdfeIssuanceWriteBackRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-issuance-write-back.repository.js'
import { DrizzleMdfeRetryPolicyRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-retry-policy.repository.js'
import { DrizzleMdfeSettledAttemptRepository } from './mdfe-issuance/infrastructure/drizzle-mdfe-settled-attempt.repository.js'
import { createMdfeFiscalDocumentStorage } from './mdfe-issuance/infrastructure/mdfe-fiscal-document-storage.gateway.js'
import { createMdfeCancellationInputResolver } from './mdfe-issuance/application/mdfe-cancellation-input-resolver.service.js'
import { createMdfeClosureInputResolver } from './mdfe-issuance/application/mdfe-closure-input-resolver.service.js'
import { createMdfeIssuanceExecutionInputResolver } from './mdfe-issuance/application/mdfe-issuance-execution-input-resolver.service.js'
import { createMdfeIssuanceWorkerEffect } from './mdfe-issuance/application/mdfe-issuance-consumer.effect.js'
import { MdfeOutboxPublisherService } from './mdfe-issuance/application/mdfe-outbox-publisher.service.js'
import { MdfeOutboxRelayService } from './mdfe-issuance/application/mdfe-outbox-relay.service.js'
import { startMdfeIssuanceConsumer } from './runtime/mdfe-issuance-consumer.service.js'
import { buildInvitationDeliveryRabbitMqTopology } from './messaging/invitation-delivery-rabbitmq-topology.js'
import { buildNotificationRabbitMqTopology } from './messaging/notification-rabbitmq-topology.js'
import { buildRouteOptimizationTopology } from './messaging/route-optimization-topology.js'
import { startRouteOptimizationConsumer } from './runtime/route-optimization-consumer.service.js'
import { createDrizzleRouteOptimizationRepository } from './routing/infrastructure/drizzle-route-optimization.repository.js'
import { createGeocodingBackfillRoutine } from './geocoding-backfill/application/geocoding-backfill.routine.js'
import { createDrizzlePendingAddressSource } from './geocoding-backfill/infrastructure/drizzle-pending-address.repository.js'
import { createGeocodingRefineRoutine } from './geocoding-refine/application/geocoding-refine.routine.js'
import { createGoogleGeocodingGateway } from './geocoding-refine/infrastructure/google-geocoding.gateway.js'
import { createGooglePlacesGateway } from './geocoding-refine/infrastructure/google-places.gateway.js'
import {
  createDrizzlePendingRefinementSource,
  createDrizzleRefinedAddressRepository,
} from './geocoding-refine/infrastructure/drizzle-pending-refinement.repository.js'
import { createBrasilApiPostalCodeGateway } from './routing/infrastructure/brasil-api-postal-code.gateway.js'
import { createDrizzleGeocodedAddressRepository } from './routing/infrastructure/drizzle-geocoded-address.repository.js'
import { createMunicipalityCentroidGateway } from './routing/infrastructure/municipality-centroid.gateway.js'
import { createOsrmRoutingMatrixGateway } from './routing/infrastructure/osrm-routing-matrix.gateway.js'
import { createRouteOptimizationPorts } from './routing/infrastructure/route-optimization-ports.factory.js'
import { createRabbitMqNotificationQueue } from './messaging/rabbitmq-notification-queue.adapter.js'
import { createGuardedNotificationQueue } from './notification/infrastructure/guarded-notification-queue.adapter.js'
import { createWorkerNotificationModule } from './notification/infrastructure/notification-module.factory.js'
import { createWorkerEmailDriver } from './notification/infrastructure/email-driver.factory.js'
import { createCteBatchFailureQuery } from './notification/infrastructure/drizzle-cte-batch-failure.query.js'
import { createNotificationTrigger } from './notification/application/notification-trigger.service.js'
import { buildCteBatchFailureNotification } from './notification/domain/notification-trigger.policy.js'
import { startNotificationConsumer } from './runtime/notification-consumer.service.js'
import { InvitationDeliveryOutboxPublisherService } from './identity/application/invitation-delivery-outbox-publisher.service.js'
import { InvitationDeliveryOutboxRelayService } from './identity/application/invitation-delivery-outbox-relay.service.js'
import { DrizzleInvitationDeliveryOutboxRepository } from './identity/infrastructure/drizzle-invitation-delivery-outbox.repository.js'
import { DrizzleInvitationDeliveryRepository } from './identity/infrastructure/drizzle-invitation.repository.js'
import { createWhatsAppCodeSender } from './whatsapp/infrastructure/whatsapp-code-sender.gateway.js'
import { createWhatsAppChannelSecretGateway } from './whatsapp/infrastructure/whatsapp-channel-secret.gateway.js'
import { DrizzleWhatsAppChannelRepository } from './whatsapp/infrastructure/drizzle-whatsapp-channel.repository.js'
import { createInvitationChannelGateway } from './identity/infrastructure/invitation-channel.gateway.js'
import { DrizzleCompanyLegalIdentificationRepository } from './identity/infrastructure/drizzle-company-legal-identification.repository.js'
import { createLandingEmailBrandGateway } from './identity/infrastructure/landing-email-brand.gateway.js'
import { createInvitationCodeSecretGateway } from './identity/infrastructure/invitation-code-secret.gateway.js'
import type { InvitationDeliveryDependencies } from './identity/application/deliver-invitation-code.service.js'
import { startInvitationDeliveryConsumer } from './runtime/invitation-delivery-consumer.service.js'
import { buildPasswordResetDeliveryRabbitMqTopology } from './messaging/password-reset-delivery-rabbitmq-topology.js'
import { PasswordResetDeliveryOutboxPublisherService } from './identity/application/password-reset-delivery-outbox-publisher.service.js'
import { PasswordResetDeliveryOutboxRelayService } from './identity/application/password-reset-delivery-outbox-relay.service.js'
import { DrizzlePasswordResetDeliveryOutboxRepository } from './identity/infrastructure/drizzle-password-reset-delivery-outbox.repository.js'
import { DrizzlePasswordResetDeliveryRepository } from './identity/infrastructure/drizzle-password-reset-delivery.repository.js'
import { createPasswordResetCodeSecretGateway } from './identity/infrastructure/password-reset-code-secret.gateway.js'
import type { PasswordResetDeliveryDependencies } from './identity/application/deliver-password-reset-code.service.js'
import { startPasswordResetDeliveryConsumer } from './runtime/password-reset-delivery-consumer.service.js'
import { fleetDriverAttachmentOutbox } from './database/aggregate-attachment.schema.js'
import { buildAggregateAttachmentRabbitMqTopology } from './messaging/aggregate-attachment-rabbitmq-topology.js'
import { AggregateAttachmentOutboxPublisherService } from './aggregate-attachment/application/aggregate-attachment-outbox-publisher.service.js'
import { AggregateAttachmentOutboxRelayService } from './aggregate-attachment/application/aggregate-attachment-outbox-relay.service.js'
import { DrizzleAggregateAttachmentOutboxRepository } from './aggregate-attachment/infrastructure/drizzle-aggregate-attachment-outbox.repository.js'
import { buildCargoLayoutTopology } from './messaging/cargo-layout-topology.js'
import { resolveCargoLayoutLeaseMs } from './cargo-layout/application/cargo-layout-budget.policy.js'
import { createDrizzleCargoLayoutRepository } from './cargo-layout/infrastructure/drizzle-cargo-layout.repository.js'
import { createThreadedCargoLayoutGateway } from './cargo-layout/infrastructure/threaded-cargo-layout.gateway.js'
import { startCargoLayoutConsumer } from './runtime/cargo-layout-consumer.service.js'
import { CargoLayoutOutboxPublisherService } from './cargo-layout/application/cargo-layout-outbox-publisher.service.js'
import { CargoLayoutOutboxRelayService } from './cargo-layout/application/cargo-layout-outbox-relay.service.js'
import { DrizzleCargoLayoutOutboxRepository } from './cargo-layout/infrastructure/drizzle-cargo-layout-outbox.repository.js'
import { createDrizzleFleetDriverAttachmentWriteBackRepository } from './aggregate-attachment/infrastructure/drizzle-fleet-driver-attachment-write-back.repository.js'
import { createDrizzleAggregateAttachmentWriteBackRepository } from './aggregate-attachment/infrastructure/drizzle-aggregate-attachment-write-back.repository.js'
import { createThreadedCnhFaceGateway } from './cnh-face/infrastructure/threaded-cnh-face.gateway.js'
import { createCnhPictureApiGateway } from './cnh-face/infrastructure/cnh-picture-api.gateway.js'
import { createStorageAttachmentReaderGateway } from './aggregate-attachment/infrastructure/storage-attachment-reader.gateway.js'
import { createDriverStopReminderRoutine } from './driver-stop-reminders/application/driver-stop-reminder.routine.js'
import { createDriverStopReminderApiGateway } from './driver-stop-reminders/infrastructure/driver-stop-reminder-api.gateway.js'
import { createDrizzleDriverStopReminderQueue } from './driver-stop-reminders/infrastructure/drizzle-driver-stop-reminder-queue.repository.js'
import { createCanhotoImageReader } from './canhoto-read/application/canhoto-image-reader.service.js'
import { createCanhotoReadRoutine } from './canhoto-read/application/canhoto-read.routine.js'
import { createCanhotoReviewApiGateway } from './canhoto-read/infrastructure/canhoto-review-api.gateway.js'
import { createOccurrenceContractorReplyAlertRoutine } from './occurrence-contractor-reply-alert/application/occurrence-contractor-reply-alert.routine.js'
import { createContractorReplyAlertNotifier } from './occurrence-contractor-reply-alert/infrastructure/contractor-reply-alert-notifier.gateway.js'
import { createDrizzleOccurrenceContractorReplyAlertQueue } from './occurrence-contractor-reply-alert/infrastructure/drizzle-occurrence-contractor-reply-alert-queue.repository.js'
import { createDrizzleOccurrenceContractorReplyAlertStore } from './occurrence-contractor-reply-alert/infrastructure/drizzle-occurrence-contractor-reply-alert-store.repository.js'
import { createOccurrenceAutomaticMailSweepRoutine } from './occurrence-automatic-mail-sweep/application/occurrence-automatic-mail-sweep.routine.js'
import { createDrizzleOccurrenceAutomaticMailQueue } from './occurrence-automatic-mail-sweep/infrastructure/drizzle-occurrence-automatic-mail-queue.repository.js'
import { createOccurrenceAutomaticMailApiGateway } from './occurrence-automatic-mail-sweep/infrastructure/occurrence-automatic-mail-api.gateway.js'
import {
  createDrizzleCanhotoNumberOcrQueue,
  createDrizzleCanhotoReadQueue,
} from './canhoto-read/infrastructure/drizzle-canhoto-read-queue.repository.js'
import {
  createThreadedCanhotoOcrReader,
  type ThreadedCanhotoOcrReader,
} from './canhoto-ocr/infrastructure/threaded-canhoto-ocr.reader.js'
import { createThreadedCanhotoBarcodeDecoder } from './canhoto-read/infrastructure/threaded-canhoto-barcode.decoder.js'
import { createTesseractOcrClient } from '@adatechnology/document-intake'

import { createDocumentExtractionGateway } from './aggregate-attachment/infrastructure/document-extraction.gateway.js'
import {
  createThreadedAttachmentExtractionGateway,
  readPdfTextInThread,
} from './aggregate-attachment/infrastructure/threaded-extraction.gateway.js'
import { startAggregateAttachmentConsumer } from './runtime/aggregate-attachment-consumer.service.js'
import { startCargoPreviewConsumer } from './runtime/cargo-preview-consumer.service.js'
import { startContractorProofExportConsumer } from './runtime/contractor-proof-export-consumer.service.js'
import { startDeliveryProofProcessingConsumer } from './runtime/delivery-proof-processing-consumer.service.js'
import { buildDeliveryProofProcessingRabbitMqTopology } from './messaging/delivery-proof-processing-rabbitmq-topology.js'
import {
  DeliveryProofOutboxPublisherService,
  DeliveryProofOutboxRelayService,
} from './delivery-proof-processing/application/delivery-proof-outbox-relay.service.js'
import { DrizzleDeliveryProofOutboxRepository } from './delivery-proof-processing/infrastructure/drizzle-delivery-proof-outbox.repository.js'
import { createDrizzleDeliveryProofProcessingRepository } from './delivery-proof-processing/infrastructure/drizzle-delivery-proof-processing.repository.js'
import { createStorageDeliveryProofObjectGateway } from './delivery-proof-processing/infrastructure/storage-delivery-proof-object.gateway.js'
import { createThreadedDeliveryProofImageProcessor } from './delivery-proof-processing/infrastructure/threaded-delivery-proof-image.processor.js'
import { buildCargoPreviewRabbitMqTopology } from './messaging/cargo-preview-rabbitmq-topology.js'
import { buildContractorProofExportRabbitMqTopology } from './messaging/contractor-proof-export-rabbitmq-topology.js'
import {
  ContractorProofExportOutboxRelayService,
  createContractorProofExportOutboxPublisher,
} from './contractor-proof-export/application/contractor-proof-export-outbox-relay.service.js'
import { createContractorProofExportSweepRelay } from './contractor-proof-export/application/contractor-proof-export-sweep.service.js'
import { createGenerateContractorProofExportUseCase } from './contractor-proof-export/application/generate-contractor-proof-export.use-case.js'
import { createContractorProofPdfRenderer } from './contractor-proof-export/infrastructure/contractor-proof-pdf.renderer.js'
import { createDrizzleContractorProofExportRepository } from './contractor-proof-export/infrastructure/drizzle-contractor-proof-export.repository.js'
import { DrizzleContractorProofExportOutboxRepository } from './contractor-proof-export/infrastructure/drizzle-contractor-proof-export-outbox.repository.js'
import { createDrizzleContractorProofExportSweepRepository } from './contractor-proof-export/infrastructure/drizzle-contractor-proof-export-sweep.repository.js'
import { CONTRACTOR_PROOF_EXPORT_SWEEP_INTERVAL_MS } from './shared/contractor-proof-export.constant.js'
import {
  CargoPreviewOutboxRelayService,
  createCargoPreviewOutboxPublisher,
} from './cargo-preview/application/cargo-preview-outbox-relay.service.js'
import { DrizzleCargoPreviewOutboxRepository } from './cargo-preview/infrastructure/drizzle-cargo-preview-outbox.repository.js'
import { DrizzleCargoPreviewWorkerRepository } from './cargo-preview/infrastructure/drizzle-cargo-preview-worker.repository.js'
import { createStorageCargoPreviewReader } from './cargo-preview/infrastructure/storage-cargo-preview-reader.gateway.js'
import { createThreadedCargoPreviewWorkbookReader } from './cargo-preview/infrastructure/threaded-cargo-preview-workbook.gateway.js'
import type { ExtractAttachmentFieldsDependencies } from './aggregate-attachment/application/extract-attachment-fields.use-case.js'
import { buildContractorMailOutboundRabbitMqTopology } from './messaging/contractor-mail-outbound-rabbitmq-topology.js'
import { buildContractorMailInboundRabbitMqTopology } from './messaging/contractor-mail-inbound-rabbitmq-topology.js'
import { ContractorMailOutboundOutboxPublisherService } from './contractor-mail/application/contractor-mail-outbound-outbox-publisher.service.js'
import { ContractorMailOutboundOutboxRelayService } from './contractor-mail/application/contractor-mail-outbound-outbox-relay.service.js'
import { ContractorMailInboundOutboxPublisherService } from './contractor-mail/application/contractor-mail-inbound-outbox-publisher.service.js'
import { ContractorMailInboundOutboxRelayService } from './contractor-mail/application/contractor-mail-inbound-outbox-relay.service.js'
import { DrizzleContractorMailOutboundOutboxRepository } from './contractor-mail/infrastructure/drizzle-contractor-mail-outbound-outbox.repository.js'
import { DrizzleContractorMailInboundOutboxRepository } from './contractor-mail/infrastructure/drizzle-contractor-mail-inbound-outbox.repository.js'
import { createDrizzleCompanyLogoReader } from './contractor-mail/infrastructure/drizzle-company-logo.reader.js'
import { toWhiteLogoPng } from './contractor-mail/infrastructure/white-logo.gateway.js'
import { createDrizzleContractorMailOutboundWorkerRepository } from './contractor-mail/infrastructure/drizzle-contractor-mail-outbound-worker.repository.js'
import { createContractorMailOutboundAttachments } from './occurrence-conversation/infrastructure/drizzle-conversation-mail-attachments.repository.js'
import { createCargoPreviewEmailIntake } from './cargo-preview-email/application/intake-cargo-preview-email.use-case.js'
import { createDrizzleCargoPreviewEmailRepository } from './cargo-preview-email/infrastructure/drizzle-cargo-preview-email.repository.js'
import { createDriverReplyNotifier } from './occurrence-conversation/infrastructure/driver-reply-notifier.gateway.js'
import { createDrizzleContractorMailInboundWorkerRepository } from './contractor-mail/infrastructure/drizzle-contractor-mail-inbound-worker.repository.js'
import { createContractorMailCredentialSecretService } from './contractor-mail/application/contractor-mail-credential-secret.service.js'
import { createNfeXmlEmailIntake } from './nfe-xml-receipts/infrastructure/nfe-xml-email-intake.factory.js'
import {
  createNfeXmlReceiptRuntime,
  createReceiptLogger,
} from './nfe-xml-receipts/infrastructure/nfe-xml-receipt-runtime.js'
import { createResendMailGateway } from './contractor-mail/infrastructure/resend-mail.gateway.js'
import { createSandboxSmtpMailGateway } from './contractor-mail/infrastructure/sandbox-smtp-mail.gateway.js'
import {
  createDkimVerifierGateway,
  resolveDkimDnsRecord,
} from './contractor-mail/infrastructure/dkim-verifier.gateway.js'
import { startContractorMailOutboundConsumer } from './runtime/contractor-mail-outbound-consumer.service.js'
import { startContractorMailInboundConsumer } from './runtime/contractor-mail-inbound-consumer.service.js'
import type { SendContractorMailOutboundMessageDependencies } from './contractor-mail/application/send-contractor-mail-outbound-message.use-case.js'
import type { RecordContractorMailInboundMessageDependencies } from './contractor-mail/application/record-contractor-mail-inbound-message.use-case.js'
import { createContractorReplyClientWhatsAppDispatcher } from './occurrence-conversation/infrastructure/contractor-reply-client-whatsapp-dispatcher.adapter.js'
import {
  chainContractorReplyDispatchers,
  createWhatsAppGroupBoletoReturnDispatcher,
} from './occurrence-conversation/infrastructure/whatsapp-group-boleto-return-dispatcher.adapter.js'
import {
  createDrizzleEvolutionSendSlotClaimer,
  createEvolutionSendPacer,
} from './whatsapp/infrastructure/evolution-send-pacer.js'
import { createEvolutionClientDocumentSender } from './whatsapp/infrastructure/evolution-client-document-sender.gateway.js'
import { createInboundConversationAttachmentStore } from './occurrence-conversation/application/inbound-mail-attachments.service.js'
import { createOccurrenceConversationUploadExpireRoutine } from './occurrence-conversation-upload-expire/application/occurrence-conversation-upload-expire.routine.js'
import { OCCURRENCE_CONVERSATION_UPLOAD_EXPIRE_JOB } from './occurrence-conversation-upload-expire/domain/occurrence-conversation-upload-expire.constant.js'
import { createDrizzleExpireConversationUploadBatch } from './occurrence-conversation-upload-expire/infrastructure/drizzle-occurrence-conversation-upload-expire.repository.js'
import { buildNfseIssuanceRabbitMqTopology } from './messaging/nfse-rabbitmq-topology.js'
import type { NfseProcessingEnvelopeV1 } from './messaging/nfse-processing-envelope.schema.js'
import { createNfseCredentialSecretService } from './nfse-issuance/application/nfse-credential-secret.service.js'
import { createNfseIssuanceWorkerEffect } from './nfse-issuance/application/nfse-issuance-consumer.effect.js'
import { NfseOutboxPublisherService } from './nfse-issuance/application/nfse-outbox-publisher.service.js'
import { NfseOutboxRelayService } from './nfse-issuance/application/nfse-outbox-relay.service.js'
import { DrizzleNfseIssuanceExecutionRepository } from './nfse-issuance/infrastructure/drizzle-nfse-issuance-execution.repository.js'
import { DrizzleNfseIssuanceWorkerRepository } from './nfse-issuance/infrastructure/drizzle-nfse-issuance-worker.repository.js'
import { DrizzleNfseIssuanceWriteBackRepository } from './nfse-issuance/infrastructure/drizzle-nfse-issuance-write-back.repository.js'
import { DrizzleNfseOutboxRepository } from './nfse-issuance/infrastructure/drizzle-nfse-outbox.repository.js'
import { DrizzleNfseRetryPolicyRepository } from './nfse-issuance/infrastructure/drizzle-nfse-retry-policy.repository.js'
import { createNfseFiscalGateway } from './nfse-issuance/infrastructure/nfse-fiscal-gateway.js'
import { createRateLimitedFetch } from './nfse-issuance/infrastructure/nota-rp-rate-limit.js'
import { startNfseIssuanceConsumer } from './runtime/nfse-issuance-consumer.service.js'
import { startJobRunConsumer } from './runtime/job-run-consumer.service.js'
import { createJobCycle, type JobCyclePort } from './job-run/application/run-job-cycle.js'
import { DrizzleJobExecutionRepository } from './job-run/infrastructure/drizzle-job-execution.repository.js'
import { buildJobRunRabbitMqTopology } from './messaging/job-run-rabbitmq-topology.js'
import { startFoundationSyntheticConsumer } from './runtime/foundation-synthetic-consumer.service.js'
import { startNfeDistributionConsumer } from './runtime/nfe-distribution-consumer.service.js'
import { startNfeAccessKeyConsumer } from './runtime/nfe-access-key-consumer.service.js'
import { createProcessAccessKeyLookupUseCase } from './nfe-access-key-lookup/application/process-access-key-lookup.use-case.js'
import { createAccessKeyLookupDocumentStorage } from './nfe-access-key-lookup/infrastructure/access-key-lookup-document-storage.js'
import { DrizzleAccessKeyLookupBudgetRepository } from './nfe-access-key-lookup/infrastructure/drizzle-access-key-lookup-budget.repository.js'
import { createDrizzleAccessKeyLookupRequeue } from './nfe-access-key-lookup/infrastructure/drizzle-access-key-lookup-requeue.repository.js'
import { DrizzleAccessKeyLookupRepository } from './nfe-access-key-lookup/infrastructure/drizzle-access-key-lookup.repository.js'
import { PersistentProcessedMessageService } from './outbox/application/persistent-processed-message.service.js'
import { createNfeDistributionConsumer } from './nfe-distribution/application/nfe-distribution-consumer.service.js'
import { createAdatechnologyNfeDistributionProvider } from './nfe-distribution/infrastructure/adatechnology-nfe-distribution-provider.factory.js'
import { createNfeDistributionGatewayFactory } from './nfe-distribution/infrastructure/nfe-distribution-gateway.js'
import { createNfeDistributionPersistenceAdapter } from './nfe-distribution/infrastructure/nfe-distribution-persistence.adapter.js'
import { DrizzleNfeDistributionCursorRepository } from './nfe-distribution/infrastructure/drizzle-nfe-distribution-cursor.repository.js'
import { DrizzleNfeDistributionProfileRepository } from './nfe-distribution/infrastructure/drizzle-nfe-distribution-profile.repository.js'
import { DrizzleNfeDistributionRepository } from './nfe-distribution/infrastructure/drizzle-nfe-distribution.repository.js'
import { createNfeDistributionPullRoutine } from './nfe-distribution-pull/application/nfe-distribution-pull.routine.js'
import { createNfseCredentialSecretService as createNfseStatusCredentialSecretService } from './nfse-issuance/application/nfse-credential-secret.service.js'
import { createReconcileInvoiceUseCase } from './nfse-status-pull/application/reconcile-invoice.use-case.js'
import { createSelectDueInvoicesUseCase } from './nfse-status-pull/application/select-due-invoices.use-case.js'
import { createNfseStatusPullRoutine } from './nfse-status-pull/application/nfse-status-pull.routine.js'
import {
  NFSE_STATUS_PULL_JOB,
  NFSE_STATUS_PULL_PAGE_SIZE,
} from './nfse-status-pull/domain/nfse-status-pull.constant.js'
import { createFuelPricePullRoutine } from './fuel-price-pull/application/fuel-price-pull.routine.js'
import { createPullEnergyTariffUseCase } from './fuel-price-pull/application/pull-energy-tariff.use-case.js'
import { createPullFuelReferenceUseCase } from './fuel-price-pull/application/pull-fuel-reference.use-case.js'
import { FUEL_PRICE_PULL_JOB } from './fuel-price-pull/domain/fuel-price-pull.constant.js'
import { createAneelDatastoreClient } from './fuel-price-pull/infrastructure/aneel-datastore.client.js'
import { createAnpSeriesClient } from './fuel-price-pull/infrastructure/anp-series.client.js'
import { createDrizzleEnergyTariffGateway } from './fuel-price-pull/infrastructure/drizzle-energy-tariff.gateway.js'
import { createDrizzleFuelReferenceGateway } from './fuel-price-pull/infrastructure/drizzle-fuel-reference.gateway.js'
import { createNotificationSchedulesRoutine } from './notification-schedules/application/notification-schedules.routine.js'
import { createSweepDueInvoices } from './notification-schedules/application/sweep-due-invoices.use-case.js'
import { createSweepExpiringCertificates } from './notification-schedules/application/sweep-expiring-certificates.use-case.js'
import { NOTIFICATION_SCHEDULES_JOB } from './notification-schedules/domain/notification-schedules.constant.js'
import { createDueInvoicesQuery } from './notification-schedules/infrastructure/drizzle-due-invoices.query.js'
import { createExpiringCertificatesQuery } from './notification-schedules/infrastructure/drizzle-expiring-certificates.query.js'
import {
  createDrizzleNfseReconciliationSource,
  createDrizzleNfseReconciliationWriteBack,
} from './nfse-status-pull/infrastructure/drizzle-nfse-reconciliation.repository.js'
import { createNfseFiscalDocumentStorage } from './nfse-status-pull/infrastructure/nfse-fiscal-document-storage.gateway.js'
import { createNfseFiscalStatusGateway } from './nfse-status-pull/infrastructure/nfse-fiscal-status.gateway.js'
import { DISTRIBUTION_PULL_JOB } from './nfe-distribution-pull/domain/distribution-pull.constant.js'
import { createCryptoDistributionIdentifiers } from './nfe-distribution-pull/infrastructure/crypto-identifiers.js'
import { createDrizzleDistributionCandidateSource } from './nfe-distribution-pull/infrastructure/drizzle-distribution-candidate.source.js'
import { createDrizzleDistributionEnqueueGateway } from './nfe-distribution-pull/infrastructure/drizzle-distribution-enqueue.gateway.js'
import { createIdentityDocumentBackfillRoutine } from './identity-document-backfill/application/identity-document-backfill.routine.js'
import { IDENTITY_DOCUMENT_BACKFILL_JOB } from './identity-document-backfill/domain/identity-document-backfill.constant.js'
import { createDrizzleLocalDocumentSource } from './identity-document-backfill/infrastructure/drizzle-local-document.repository.js'
import { createKeycloakRealmGateway } from './identity-document-backfill/infrastructure/keycloak-realm.gateway.js'
import { createTripLocationPurgeRoutine } from './trip-location-purge/application/trip-location-purge.routine.js'
import { createWhatsAppCommandSettlementRoutine } from './whatsapp-command-settlement/application/whatsapp-command-settlement.routine.js'
import { DrizzleSettlementCandidateRepository } from './whatsapp-command-settlement/infrastructure/drizzle-settlement-candidate.repository.js'
import { createWhatsAppCommandSettlementApiGateway } from './whatsapp-command-settlement/infrastructure/whatsapp-command-settlement-api.gateway.js'
import { TRIP_LOCATION_PURGE_JOB } from './trip-location-purge/domain/trip-location-purge.constant.js'
import {
  createDrizzleCountEligibleCompanies,
  createDrizzlePurgeAddressSuggestions,
  createDrizzlePurgeStalePings,
  createDrizzleRedactDeliveryProofLocations,
  createDrizzleRedactDocumentOccurrenceLocations,
  createDrizzleRedactStatusEventLocations,
  createDrizzleRedactStopOccurrenceLocations,
  createDrizzleRedactTripLocations,
} from './trip-location-purge/infrastructure/drizzle-trip-location.repository.js'
import { createTripCargoLayoutPurgeRoutine } from './trip-cargo-layout-purge/application/trip-cargo-layout-purge.routine.js'
import { TRIP_CARGO_LAYOUT_PURGE_JOB } from './trip-cargo-layout-purge/domain/trip-cargo-layout-purge.constant.js'
import { createDrizzlePurgeStaleCargoLayoutPreviews } from './trip-cargo-layout-purge/infrastructure/drizzle-trip-cargo-layout-purge.repository.js'
import { createContractorAssistantQuestionPurgeRoutine } from './contractor-assistant-question-purge/application/contractor-assistant-question-purge.routine.js'
import { CONTRACTOR_ASSISTANT_QUESTION_PURGE_JOB } from './contractor-assistant-question-purge/domain/contractor-assistant-question-purge.constant.js'
import { createDrizzlePurgeHandledContractorAssistantQuestions } from './contractor-assistant-question-purge/infrastructure/drizzle-contractor-assistant-question-purge.repository.js'
import { createRateLimitWindowPurgeRoutine } from './rate-limit-window-purge/application/rate-limit-window-purge.routine.js'
import { RATE_LIMIT_WINDOW_PURGE_JOB } from './rate-limit-window-purge/domain/rate-limit-window-purge.constant.js'
import { createDrizzlePurgeExpiredRateLimitWindows } from './rate-limit-window-purge/infrastructure/drizzle-rate-limit-window-purge.repository.js'
import { createWhatsAppInboxExpireRoutine } from './whatsapp-inbox-expire/application/whatsapp-inbox-expire.routine.js'
import { WHATSAPP_INBOX_CHAT_EXPIRE_JOB } from './whatsapp-inbox-expire/domain/whatsapp-inbox-expire.constant.js'
import { createDrizzleExpireDueWhatsAppChats } from './whatsapp-inbox-expire/infrastructure/drizzle-whatsapp-inbox-expire.repository.js'
import { createPickupRequestNotifyRoutine } from './pickup-request-notify/application/pickup-request-notify.routine.js'
import { PICKUP_REQUEST_NOTIFY_JOB } from './pickup-request-notify/domain/pickup-request-notify.constant.js'
import { createDrizzlePickupRequestNotifyPorts } from './pickup-request-notify/infrastructure/drizzle-pickup-request-notify.repository.js'
import { createPickupRequestNotifyDelivery } from './pickup-request-notify/infrastructure/pickup-request-notify-delivery.factory.js'
import { createCompanyExpenseReminderRoutine } from './company-expense-reminder/application/company-expense-reminder.routine.js'
import { COMPANY_EXPENSE_REMINDER_SEND_JOB } from './company-expense-reminder/domain/company-expense-reminder.constant.js'
import { createDrizzleCompanyExpenseReminderPorts } from './company-expense-reminder/infrastructure/drizzle-company-expense-reminder.repository.js'
import { createCompanyExpenseOccurrenceRoutine } from './company-expense-occurrence/application/company-expense-occurrence.routine.js'
import { COMPANY_EXPENSE_OCCURRENCE_GENERATE_JOB } from './company-expense-occurrence/domain/company-expense-occurrence.constant.js'
import { createDrizzleCompanyExpenseOccurrencePorts } from './company-expense-occurrence/infrastructure/drizzle-company-expense-occurrence.repository.js'
import { buildHolidayProviderPullRegistry } from './holiday-provider-pull/infrastructure/holiday-provider-pull.registry.js'
import { createStorageAudioObjectReader } from './conversation-audio-transcription/storage-audio-object-reader.gateway.js'
import { isAudioTranscriptionConfigured } from './conversation-audio-transcription/audio-transcription-configured.policy.js'
import { CONVERSATION_AUDIO_TRANSCRIBE_JOB } from './conversation-audio-transcription/audio-transcription-runtime.constant.js'
import {
  registerAudioTranscriptionRuntime,
  type AudioTranscriptionRuntime,
} from './conversation-audio-transcription/build-audio-transcription-runtime.js'
import { createCargoPreviewRetentionRoutine } from './cargo-preview-retention/application/cargo-preview-retention.routine.js'
import { CARGO_PREVIEW_RETENTION_JOB } from './cargo-preview-retention/domain/cargo-preview-retention.constant.js'
import { createDrizzleApplyCargoPreviewRetentionBatch } from './cargo-preview-retention/infrastructure/drizzle-cargo-preview-retention.repository.js'
import { createTripOccurrenceAttachmentPurgeRoutine } from './trip-occurrence-attachment-purge/application/trip-occurrence-attachment-purge.routine.js'
import { TRIP_OCCURRENCE_ATTACHMENT_PURGE_JOB } from './trip-occurrence-attachment-purge/domain/trip-occurrence-attachment-purge.constant.js'
import { createDrizzlePurgeOccurrenceAttachmentBatch } from './trip-occurrence-attachment-purge/infrastructure/drizzle-trip-occurrence-attachment-purge.repository.js'
import { createTripOccurrenceUploadExpireRoutine } from './trip-occurrence-upload-expire/application/trip-occurrence-upload-expire.routine.js'
import { TRIP_OCCURRENCE_UPLOAD_EXPIRE_JOB } from './trip-occurrence-upload-expire/domain/trip-occurrence-upload-expire.constant.js'
import { createDrizzleExpireOccurrenceUploadBatch } from './trip-occurrence-upload-expire/infrastructure/drizzle-trip-occurrence-upload-expire.repository.js'
import { startNfeImportConsumer } from './runtime/nfe-import-consumer.service.js'
import { createNfeImportConsumer } from './nfe-imports/application/nfe-import-consumer.service.js'
import type {
  NfeImportWorkerEffect,
  NfeImportWorkerRepository,
} from './nfe-imports/application/nfe-import-worker-message-handler.service.js'
import { createNfeImportArchiveExpander } from './nfe-imports/infrastructure/nfe-import-archive-expander.gateway.js'
import {
  createNfeImportFinalStorage,
  createNfeImportSourceStorage,
  createNfeXmlObjectReader,
} from './nfe-imports/infrastructure/nfe-import-storage.gateway.js'
import { createNfeXmlImporter } from './nfe-imports/infrastructure/nfe-xml-importer.gateway.js'
import { createNfeRecipientEmailBackfillRoutine } from './nfe-recipient-email-backfill/application/nfe-recipient-email-backfill.routine.js'
import { NFE_RECIPIENT_EMAIL_BACKFILL_JOB } from './nfe-recipient-email-backfill/domain/nfe-recipient-email-backfill.constant.js'
import { DrizzleNfeRecipientEmailBackfillRepository } from './nfe-recipient-email-backfill/infrastructure/drizzle-nfe-recipient-email-backfill.repository.js'
import { DrizzleNfeImportConsumerRepository } from './nfe-imports/infrastructure/drizzle-nfe-import-consumer.repository.js'
import { DrizzleNfeImportWorkerRepository } from './nfe-imports/infrastructure/drizzle-nfe-import-worker.repository.js'
import { createErrorTracker } from './observability/sentry.service.js'
import { createDeferredShutdown } from './runtime/deferred-shutdown.service.js'
import { registerWorkerShutdownSignals } from './runtime/shutdown-signals.service.js'
import { WorkerShutdown } from './runtime/worker-shutdown.service.js'
import { startHealthServer } from './server/health-server.service.js'
import { DrizzleOutboxRepository } from './outbox/infrastructure/drizzle-outbox.repository.js'
import { OutboxRelayService } from './outbox/application/outbox-relay.service.js'
import {
  createNfeStorageGatewayFromEnvironment,
  type NfeStorageGateway,
} from './storage/infrastructure/nfe-storage-gateway.js'
import type { QueuePort } from '@adatechnology/notification-contracts'
import { createNotificationSchedules } from '@adatechnology/notification-module'
import type { NotificationModule } from '@adatechnology/notification-module'

import type { WorkerLogger } from './shared/worker.types.js'

const NFE_DISTRIBUTION_LEASE_MS = 30_000
/** O provedor de objetos que o trilho de e-mail de entrada grava nas linhas de `stored_objects`. */
const INBOUND_MAIL_STORAGE_PROVIDER = 'minio'
const WORKER_PROJECT_NAME = 'transportada-worker'
const WORKER_VERSION = '0.1.0'

type RuntimeDatabasePort = {
  readonly close: () => Promise<void>
  readonly db: unknown
  readonly healthCheck: () => Promise<{ readonly healthy: true }>
}

type RuntimeHealthServer =
  | Bun.Server<undefined>
  | {
      readonly port?: number
      stop(): Promise<void>
    }

type RuntimeConsumer = {
  cancel(): Promise<void>
}

/** Quem loga enxerga o `WorkerLogger` estreito; só o runtime precisa drenar o transporte HTTP. */
type RuntimeLogger = WorkerLogger & {
  flush(): Promise<void>
  stop(): void
}

type RuntimeLoggerFactory = (input: {
  readonly logLevel: ReturnType<typeof parseWorkerEnvironment>['logLevel']
  readonly pretty: boolean
  readonly projectName: string
  readonly sinkUrl?: string
  readonly version: string
}) => RuntimeLogger

type RuntimeDatabaseFactory = (input: {
  readonly connection: Parameters<typeof createDrizzleProvider>[0]['connection']
}) => RuntimeDatabasePort

type RuntimeRabbitMqProviderFactory = (input: {
  readonly connection: string
  readonly topology: Parameters<typeof createRabbitMqProvider>[0]['topology']
}) => Promise<RabbitMqProvider>

type RuntimeHealthServerFactory = (input: {
  /** Spec 344: a thread do OCR do canhoto, a mesma da passada da rotina (um motor só na memória). */
  readonly canhotoOcrReader?: ThreadedCanhotoOcrReader
  readonly config: ReturnType<typeof parseWorkerEnvironment>
  readonly healthService: WorkerHealthService
  readonly logger: WorkerLogger
}) => RuntimeHealthServer

type MdfeIssuanceMessageKey = {
  readonly attemptId: string
  readonly companyId: string
  readonly eventId: string
  readonly manifestId: string
}

type NfseIssuanceMessageKey = {
  readonly attemptId: string
  readonly companyId: string
  readonly eventId: string
  readonly invoiceId: string
}

type WorkerRuntimeDependencies = {
  readonly createDatabase?: RuntimeDatabaseFactory
  readonly createLogger?: RuntimeLoggerFactory
  readonly createRabbitMqProvider?: RuntimeRabbitMqProviderFactory
  readonly createStorageGateway?: (input: {
    readonly environment: Record<string, string | undefined>
  }) => NfeStorageGateway
  readonly startDistributionConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly consumer?: NfeImportWorkerEffect
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
    readonly repository?: NfeImportWorkerRepository
  }) => Promise<RuntimeConsumer | undefined>
  readonly startCteIssuanceConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly effect: {
      execute(params: { readonly envelope: CteProcessingEnvelopeV1 }): Promise<void>
    }
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
    readonly repository: {
      hasProcessed(input: {
        readonly attemptId: string
        readonly batchItemId: string
        readonly companyId: string
        readonly eventId: string
      }): Promise<boolean>
      markDeadLettered(input: {
        readonly attemptId: string
        readonly batchItemId: string
        readonly companyId: string
        readonly eventId: string
        readonly reason: string
      }): Promise<void>
      markProcessed(input: {
        readonly attemptId: string
        readonly batchItemId: string
        readonly companyId: string
        readonly eventId: string
      }): Promise<void>
      scheduleRetry(input: {
        readonly attempt: number
        readonly attemptId: string
        readonly batchItemId: string
        readonly companyId: string
        readonly eventId: string
        readonly nextAttemptAt: Date
      }): Promise<void>
    }
  }) => Promise<RuntimeConsumer | undefined>
  readonly startMdfeIssuanceConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly effect: {
      execute(params: { readonly envelope: MdfeProcessingEnvelopeV1 }): Promise<void>
    }
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
    readonly repository: {
      hasProcessed(input: MdfeIssuanceMessageKey): Promise<boolean>
      markDeadLettered(input: MdfeIssuanceMessageKey & { readonly reason: string }): Promise<void>
      markProcessed(input: MdfeIssuanceMessageKey): Promise<void>
      scheduleRetry(
        input: MdfeIssuanceMessageKey & { readonly attempt: number; readonly nextAttemptAt: Date },
      ): Promise<void>
    }
  }) => Promise<RuntimeConsumer | undefined>
  readonly startNfseIssuanceConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly effect: {
      execute(params: { readonly envelope: NfseProcessingEnvelopeV1 }): Promise<void>
    }
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
    readonly repository: {
      hasProcessed(input: NfseIssuanceMessageKey): Promise<boolean>
      markDeadLettered(input: NfseIssuanceMessageKey & { readonly reason: string }): Promise<void>
      markProcessed(input: NfseIssuanceMessageKey): Promise<void>
      scheduleRetry(input: NfseIssuanceMessageKey & { readonly nextAttemptAt: Date }): Promise<void>
    }
  }) => Promise<RuntimeConsumer | undefined>
  readonly startAggregateAttachmentConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly dependencies: ExtractAttachmentFieldsDependencies
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
  }) => Promise<RuntimeConsumer | undefined>
  readonly startAccessKeyLookupConsumer?: (
    input: Parameters<typeof startNfeAccessKeyConsumer>[0],
  ) => Promise<RuntimeConsumer | undefined>
  readonly startCargoPreviewConsumer?: (
    input: Parameters<typeof startCargoPreviewConsumer>[0],
  ) => Promise<RuntimeConsumer | undefined>
  readonly startContractorProofExportConsumer?: (
    input: Parameters<typeof startContractorProofExportConsumer>[0],
  ) => Promise<RuntimeConsumer | undefined>
  readonly startDeliveryProofProcessingConsumer?: (
    input: Parameters<typeof startDeliveryProofProcessingConsumer>[0],
  ) => Promise<RuntimeConsumer | undefined>
  readonly startContractorMailOutboundConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly dependencies: SendContractorMailOutboundMessageDependencies
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
  }) => Promise<RuntimeConsumer | undefined>
  readonly startContractorMailInboundConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly dependencies: RecordContractorMailInboundMessageDependencies
    readonly logger: WorkerLogger
    readonly maxRetries: number
    readonly provider: RabbitMqProvider
  }) => Promise<RuntimeConsumer | undefined>
  readonly startCargoLayoutConsumer?: (
    input: Parameters<typeof startCargoLayoutConsumer>[0],
  ) => Promise<RuntimeConsumer | undefined>
  readonly startInvitationDeliveryConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly dependencies: InvitationDeliveryDependencies
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
  }) => Promise<RuntimeConsumer | undefined>
  readonly startPasswordResetDeliveryConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly dependencies: PasswordResetDeliveryDependencies
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
  }) => Promise<RuntimeConsumer | undefined>
  readonly startJobRunConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly cycle: JobCyclePort
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
  }) => Promise<RuntimeConsumer | undefined>
  readonly startNotificationConsumer?: (input: {
    readonly logger: WorkerLogger
    readonly module: NotificationModule
    readonly queue: QueuePort
  }) => Promise<RuntimeConsumer | undefined>
  readonly startFoundationSyntheticConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
  }) => Promise<RuntimeConsumer | undefined>
  readonly startHealthServer?: RuntimeHealthServerFactory
  readonly startImportConsumer?: (input: {
    readonly config: ReturnType<typeof parseWorkerEnvironment>
    readonly effect: NfeImportWorkerEffect
    readonly logger: WorkerLogger
    readonly provider: RabbitMqProvider
    readonly repository: NfeImportWorkerRepository
  }) => Promise<RuntimeConsumer | undefined>
}

/** A Nota RP v3 limita a taxa por CNPJ; uma réplica do worker, então o intervalo vale por processo. */
const NFSE_PROVIDER_V3_MIN_INTERVAL_MILLISECONDS = 1000

export async function startWorkerRuntime(
  params: {
    readonly dependencies?: WorkerRuntimeDependencies
    readonly environment?: Record<string, string | undefined>
  } = {},
): Promise<{
  readonly healthServer: RuntimeHealthServer
  readonly shutdown: WorkerShutdown
}> {
  const environment = params.environment ?? process.env
  const dependencies = params.dependencies ?? {}
  const config = parseWorkerEnvironment(environment)
  /**
   * Spec 344: uma thread do OCR do canhoto para o bot (spec 294) **e** a passada da rotina `trip.canhoto.read` — dois
   * motores dobrariam o pico de memória (~577–740 MB cada). Só nasce se um dos dois vai usá-la; a passada exige o
   * crachá do worker, como a rotina.
   */
  const isBotCanhotoOn =
    config.botAudioTranscriptionToken !== undefined && config.canhotoOcr !== undefined
  const isNumberOcrOn = config.canhotoNumberOcr !== undefined && config.mdfeAutoIssue !== undefined
  const canhotoOcrSettings = config.canhotoOcr ?? config.canhotoNumberOcr
  const canhotoOcrReader: ThreadedCanhotoOcrReader | undefined =
    (isBotCanhotoOn || isNumberOcrOn) && canhotoOcrSettings !== undefined
      ? createThreadedCanhotoOcrReader({
          modelDirectory: canhotoOcrSettings.modelDirectory,
          timeoutMilliseconds: canhotoOcrSettings.timeoutMilliseconds,
        })
      : undefined
  const cryptography = parseWorkerCryptographicConfiguration(environment)
  const loggerFactory = dependencies.createLogger ?? createLogger
  const databaseFactory = dependencies.createDatabase ?? createDrizzleProvider
  const rabbitProviderFactory = dependencies.createRabbitMqProvider ?? createRabbitMqProvider
  const syntheticStarter =
    dependencies.startFoundationSyntheticConsumer ?? startFoundationSyntheticConsumer
  const importStarter = dependencies.startImportConsumer ?? startNfeImportConsumer
  const distributionStarter = dependencies.startDistributionConsumer ?? startNfeDistributionConsumer
  const accessKeyLookupStarter =
    dependencies.startAccessKeyLookupConsumer ?? startNfeAccessKeyConsumer
  const cteIssuanceStarter = dependencies.startCteIssuanceConsumer ?? startCteIssuanceConsumer
  const mdfeIssuanceStarter = dependencies.startMdfeIssuanceConsumer ?? startMdfeIssuanceConsumer
  const nfseIssuanceStarter = dependencies.startNfseIssuanceConsumer ?? startNfseIssuanceConsumer
  const aggregateAttachmentStarter =
    dependencies.startAggregateAttachmentConsumer ?? startAggregateAttachmentConsumer
  const contractorMailOutboundStarter =
    dependencies.startContractorMailOutboundConsumer ?? startContractorMailOutboundConsumer
  const cargoPreviewStarter = dependencies.startCargoPreviewConsumer ?? startCargoPreviewConsumer
  const contractorProofExportStarter =
    dependencies.startContractorProofExportConsumer ?? startContractorProofExportConsumer
  const deliveryProofProcessingStarter =
    dependencies.startDeliveryProofProcessingConsumer ?? startDeliveryProofProcessingConsumer
  const contractorMailInboundStarter =
    dependencies.startContractorMailInboundConsumer ?? startContractorMailInboundConsumer
  const cargoLayoutStarter = dependencies.startCargoLayoutConsumer ?? startCargoLayoutConsumer
  const invitationDeliveryStarter =
    dependencies.startInvitationDeliveryConsumer ?? startInvitationDeliveryConsumer
  const passwordResetDeliveryStarter =
    dependencies.startPasswordResetDeliveryConsumer ?? startPasswordResetDeliveryConsumer
  const jobRunStarter = dependencies.startJobRunConsumer ?? startJobRunConsumer
  const notificationStarter = dependencies.startNotificationConsumer ?? startNotificationConsumer
  const healthServerStarter = dependencies.startHealthServer ?? startHealthServer
  const storageGatewayFactory =
    dependencies.createStorageGateway ??
    ((input: { readonly environment: Record<string, string | undefined> }) =>
      createNfeStorageGatewayFromEnvironment({
        environment: input.environment,
        finalBucket:
          input.environment.OBJECT_STORAGE_BUCKET ??
          input.environment.STORAGE_BUCKET ??
          'transportada-private',
        stagingBucket:
          input.environment.OBJECT_STORAGE_BUCKET ??
          input.environment.STORAGE_BUCKET ??
          'transportada-private',
      }))

  const logger = loggerFactory({
    logLevel: config.logLevel,
    pretty: shouldPrettyPrintLogs(config.appEnv),
    projectName: WORKER_PROJECT_NAME,
    ...(config.logSinkUrl === undefined ? {} : { sinkUrl: config.logSinkUrl }),
    version: WORKER_VERSION,
  })
  // Antes de qualquer consumidor: entre o primeiro `consume` e o fim do boot há `await` de sobra
  // para o event loop entregar mensagem, e sinal que chegue nessa janela sem handler mata o
  // processo sem drenar o que está em voo.
  const runtimeShutdown = createDeferredShutdown()
  registerWorkerShutdownSignals({ logger, resolveShutdown: () => runtimeShutdown.promise })
  // Spec 344: com o bot ligado, quem carrega os modelos no boot é a rota dele; só a passada, carrega aqui. Até ficar
  // pronta, a passada conta `ocrBusy` e não carimba nada.
  if (canhotoOcrReader !== undefined && isNumberOcrOn && !isBotCanhotoOn) {
    void canhotoOcrReader.start?.().then((ready) => {
      safeLogInfo({ logger, message: 'canhoto_number_ocr.engine', metadata: { ready } })
    })
  }
  const errorTracker = createErrorTracker({
    configuration: {
      dsn: config.sentryDsn,
      environment: config.sentryEnvironment,
      release: `${WORKER_PROJECT_NAME}@${WORKER_VERSION}`,
    },
  })
  const digitalCertificateSecretService = createDigitalCertificateSecretService({
    envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
  })
  // O corte do expurgo faz `timestamptz - make_interval(days => N)`, que depende do fuso da sessão.
  const database = databaseFactory({
    connection: { connection: { TimeZone: 'UTC' }, url: config.databaseUrl },
  })
  const storageGateway = storageGatewayFactory({ environment })
  /**
   * Spec 292 T7: o boleto da contratante volta ao grupo de onde o pedido saiu. Depois do despacho do WhatsApp do
   * cliente (resposta por e-mail) e na batida do alarme do retorno vencido.
   */
  const whatsappGroupBoletoReturns = createWhatsAppGroupBoletoReturnDispatcher({
    database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
    logger,
    readAttachment: async (location) =>
      new Uint8Array(
        await new Response(await storageGateway.getObjectStream(location)).arrayBuffer(),
      ),
    sender: createEvolutionClientDocumentSender({
      envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
      pacer: createEvolutionSendPacer({
        claimSlot: createDrizzleEvolutionSendSlotClaimer(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        maxWaitMs: 120_000,
      }),
      runner: database.db as ReturnType<typeof createDrizzleProvider>['db'],
    }),
  })
  /** Um só para os dois gateways: limitadores separados somariam as chamadas ao mesmo CNPJ. */
  const nfseProviderV3Fetch = createRateLimitedFetch({
    clock: () => Date.now(),
    fetch: (input, init) => fetch(input, init),
    minIntervalMilliseconds: NFSE_PROVIDER_V3_MIN_INTERVAL_MILLISECONDS,
    sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  })
  const storageBucket =
    environment.OBJECT_STORAGE_BUCKET ?? environment.STORAGE_BUCKET ?? 'transportada-private'
  const syntheticTopology = buildRabbitMqTopology(`${config.queuePrefix}.synthetic.v1`)
  const nfeImportTopology = buildNfeImportRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const nfeDistributionTopology = buildNfeDistributionRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const nfeAccessKeyTopology = buildNfeAccessKeyRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const cteIssuanceTopology = buildCteIssuanceRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const mdfeIssuanceTopology = buildMdfeIssuanceRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const nfseIssuanceTopology = buildNfseIssuanceRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const aggregateAttachmentTopology = buildAggregateAttachmentRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const cargoPreviewTopology = buildCargoPreviewRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const contractorProofExportTopology = buildContractorProofExportRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const deliveryProofProcessingTopology = buildDeliveryProofProcessingRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const contractorMailOutboundTopology = buildContractorMailOutboundRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const contractorMailInboundTopology = buildContractorMailInboundRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const cargoLayoutTopology = buildCargoLayoutTopology({ queuePrefix: config.queuePrefix })
  const invitationDeliveryTopology = buildInvitationDeliveryRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const passwordResetDeliveryTopology = buildPasswordResetDeliveryRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const jobRunTopology = buildJobRunRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const notificationTopology = buildNotificationRabbitMqTopology({
    queuePrefix: config.queuePrefix,
  })
  const routeOptimizationTopology = buildRouteOptimizationTopology({
    queuePrefix: config.queuePrefix,
  })
  let provider: RabbitMqProvider | undefined
  let distributionPublisher: RabbitMqProvider | undefined
  let healthServer: RuntimeHealthServer | undefined
  let importConsumer: RuntimeConsumer | undefined
  let importPublisher: RabbitMqProvider | undefined
  let distributionConsumer: RuntimeConsumer | undefined
  let accessKeyPublisher: RabbitMqProvider | undefined
  let accessKeyConsumer: RuntimeConsumer | undefined
  let cteIssuanceConsumer: RuntimeConsumer | undefined
  let relayLoop: OutboxRelayLoop | undefined
  let cteRelayLoop: OutboxRelayLoop | undefined
  let cteIssuancePublisher: RabbitMqProvider | undefined
  let mdfeIssuanceConsumer: RuntimeConsumer | undefined
  let mdfeIssuancePublisher: RabbitMqProvider | undefined
  let mdfeRelayLoop: OutboxRelayLoop | undefined
  let nfseIssuanceConsumer: RuntimeConsumer | undefined
  let nfseIssuancePublisher: RabbitMqProvider | undefined
  let nfseRelayLoop: OutboxRelayLoop | undefined
  let aggregateAttachmentConsumer: RuntimeConsumer | undefined
  let aggregateAttachmentPublisher: RabbitMqProvider | undefined
  let aggregateAttachmentRelayLoop: OutboxRelayLoop | undefined
  let fleetDriverAttachmentRelayLoop: OutboxRelayLoop | undefined
  let cargoPreviewConsumer: RuntimeConsumer | undefined
  let cargoPreviewPublisher: RabbitMqProvider | undefined
  let cargoPreviewRelayLoop: OutboxRelayLoop | undefined
  let contractorProofExportConsumer: RuntimeConsumer | undefined
  let contractorProofExportPublisher: RabbitMqProvider | undefined
  let contractorProofExportRelayLoop: OutboxRelayLoop | undefined
  let contractorProofExportSweepLoop: OutboxRelayLoop | undefined
  let deliveryProofProcessingConsumer: RuntimeConsumer | undefined
  let deliveryProofProcessingPublisher: RabbitMqProvider | undefined
  let deliveryProofProcessingRelayLoop: OutboxRelayLoop | undefined
  let contractorMailOutboundConsumer: RuntimeConsumer | undefined
  let contractorMailOutboundPublisher: RabbitMqProvider | undefined
  let contractorMailOutboundRelayLoop: OutboxRelayLoop | undefined
  let contractorMailInboundConsumer: RuntimeConsumer | undefined
  let contractorMailInboundPublisher: RabbitMqProvider | undefined
  let contractorMailInboundRelayLoop: OutboxRelayLoop | undefined
  let cargoLayoutPublisher: RabbitMqProvider | undefined
  let cargoLayoutRelayLoop: OutboxRelayLoop | undefined
  let cargoLayoutConsumer: RuntimeConsumer | undefined
  let invitationDeliveryConsumer: RuntimeConsumer | undefined
  let invitationDeliveryPublisher: RabbitMqProvider | undefined
  let invitationDeliveryRelayLoop: OutboxRelayLoop | undefined
  let passwordResetDeliveryConsumer: RuntimeConsumer | undefined
  let passwordResetDeliveryPublisher: RabbitMqProvider | undefined
  let passwordResetDeliveryRelayLoop: OutboxRelayLoop | undefined
  let nfeXmlReceiptLoop: OutboxRelayLoop | undefined
  let syntheticConsumer: RuntimeConsumer | undefined
  let jobRunConsumer: RuntimeConsumer | undefined
  let jobRunProvider: RabbitMqProvider | undefined
  let audioTranscriptionRuntime: AudioTranscriptionRuntime | undefined
  let notificationConsumer: RuntimeConsumer | undefined
  let routeOptimizationConsumer: RuntimeConsumer | undefined
  let routeOptimizationProvider: RabbitMqProvider | undefined
  let notificationProvider: RabbitMqProvider | undefined

  try {
    provider = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: syntheticTopology,
    })
    importPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: nfeImportTopology,
    })
    distributionPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: nfeDistributionTopology,
    })
    accessKeyPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: nfeAccessKeyTopology,
    })
    cteIssuancePublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: cteIssuanceTopology,
    })
    mdfeIssuancePublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: mdfeIssuanceTopology,
    })
    nfseIssuancePublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: nfseIssuanceTopology,
    })
    aggregateAttachmentPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: aggregateAttachmentTopology,
    })
    contractorMailOutboundPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: contractorMailOutboundTopology,
    })
    cargoPreviewPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: cargoPreviewTopology,
    })
    contractorProofExportPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: contractorProofExportTopology,
    })
    deliveryProofProcessingPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: deliveryProofProcessingTopology,
    })
    contractorMailInboundPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: contractorMailInboundTopology,
    })
    cargoLayoutPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: cargoLayoutTopology,
    })
    invitationDeliveryPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: invitationDeliveryTopology,
    })
    passwordResetDeliveryPublisher = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: passwordResetDeliveryTopology,
    })
    jobRunProvider = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: jobRunTopology,
    })
    notificationProvider = await rabbitProviderFactory({
      connection: config.rabbitMqUrl,
      topology: notificationTopology,
    })
    const healthService = new WorkerHealthService({
      database,
      rabbitMq: provider,
      storage: storageGateway,
    })
    healthServer = healthServerStarter({
      ...(canhotoOcrReader === undefined ? {} : { canhotoOcrReader }),
      config,
      healthService,
      logger,
    })
    syntheticConsumer = await syntheticStarter({
      config,
      logger,
      provider,
    })
    importConsumer = await importStarter({
      config,
      effect: createNfeImportConsumer({
        archiveExpander: createNfeImportArchiveExpander(),
        finalStorage: createNfeImportFinalStorage({
          bucket: storageBucket,
          gateway: storageGateway,
        }),
        repository: new DrizzleNfeImportConsumerRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
          { logger },
        ),
        sourceStorage: createNfeImportSourceStorage({
          bucket: storageBucket,
          gateway: storageGateway,
        }),
        xmlImporter: createNfeXmlImporter(),
      }),
      logger,
      provider: importPublisher,
      repository: new DrizzleNfeImportWorkerRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
    })
    const sefazBudget = new DrizzleAccessKeyLookupBudgetRepository(
      database.db as ReturnType<typeof createDrizzleProvider>['db'],
    )
    distributionConsumer = await distributionStarter({
      config,
      consumer: createNfeDistributionConsumer({
        clock: { now: () => new Date() },
        cursorRepository: new DrizzleNfeDistributionCursorRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        gatewayFactory: createNfeDistributionGatewayFactory({
          createProvider: createAdatechnologyNfeDistributionProvider(),
        }),
        leaseMs: NFE_DISTRIBUTION_LEASE_MS,
        logger,
        profile: new DrizzleNfeDistributionProfileRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
          { secretService: digitalCertificateSecretService },
        ),
        repository: createNfeDistributionPersistenceAdapter({
          finalStorage: createNfeImportFinalStorage({
            bucket: storageBucket,
            gateway: storageGateway,
          }),
          logger,
          repository: new DrizzleNfeDistributionRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
            { logger },
          ),
          xmlImporter: createNfeXmlImporter(),
        }),
        sefazBudget,
      }),
      logger,
      provider: distributionPublisher,
      repository: new DrizzleNfeImportWorkerRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
    })
    const lookupDatabase = database.db as ReturnType<typeof createDrizzleProvider>['db']
    accessKeyConsumer = await accessKeyLookupStarter({
      logger,
      maxRetries: nfeAccessKeyTopology.retry?.maxRetries ?? 0,
      provider: accessKeyPublisher,
      useCase: createProcessAccessKeyLookupUseCase({
        budget: sefazBudget,
        clock: { now: () => new Date() },
        gatewayFactory: createNfeDistributionGatewayFactory({
          createProvider: createAdatechnologyNfeDistributionProvider(),
        }),
        logger,
        processedMessages: new PersistentProcessedMessageService({
          repository: new DrizzleOutboxRepository(lookupDatabase),
        }),
        profile: new DrizzleNfeDistributionProfileRepository(lookupDatabase, {
          secretService: digitalCertificateSecretService,
        }),
        repository: new DrizzleAccessKeyLookupRepository(lookupDatabase, { logger }),
        storage: createAccessKeyLookupDocumentStorage({
          bucket: storageBucket,
          gateway: storageGateway,
          finalStorage: createNfeImportFinalStorage({
            bucket: storageBucket,
            gateway: storageGateway,
          }),
        }),
        xmlImporter: createNfeXmlImporter(),
      }),
    })
    // A mesma instância vai para o módulo (que reenfileira a próxima tentativa) e para o worker
    // dele (que consome): duas seriam dois canais e um `close` que fecha só metade.
    const notificationQueue = createRabbitMqNotificationQueue({
      logger,
      provider: notificationProvider,
    })
    const notificationModule = createWorkerNotificationModule({
      db: database.db as ReturnType<typeof createDrizzleProvider>['db'],
      emailDelivery: config.emailDelivery,
      // A fila do módulo é a mesma do consumidor, envolvida: publicação que cai chega nomeada à
      // rotina agendada, que fecha a linha por `queue_unreachable` em vez de `unexpected_error`.
      queue: createGuardedNotificationQueue(notificationQueue),
      suppressionHmacKey: cryptography.notificationSuppressionHmacKey,
      ...(config.vapid === undefined ? {} : { vapid: config.vapid }),
    })
    const loadCteBatchFailure = createCteBatchFailureQuery(
      database.db as ReturnType<typeof createDrizzleProvider>['db'],
    )
    const notificationTrigger = createNotificationTrigger({
      logger,
      send: (params) => notificationModule.useCases.sendNotification.execute(params),
    })
    const cteIssuanceWriteBack = new DrizzleCteIssuanceWriteBackRepository(
      database.db as ReturnType<typeof createDrizzleProvider>['db'],
      undefined,
      async ({ batchId, companyId, status }) => {
        if (status !== 'error') {
          return
        }

        const failure = await loadCteBatchFailure({ batchId, companyId })
        if (failure === undefined) {
          return
        }

        await notificationTrigger.notify(
          buildCteBatchFailureNotification({ batchId, companyId, ...failure }),
        )
      },
    )
    const cteFiscalDocumentStorage = createCteFiscalDocumentStorage({
      bucket: storageBucket,
      gateway: storageGateway,
    })
    const mdfeAutoIssueConfiguration = config.mdfeAutoIssue
    const mdfeAutoIssue = selectMdfeAutoIssueTrigger({
      create:
        mdfeAutoIssueConfiguration === undefined
          ? undefined
          : () =>
              createMdfeAutoIssueTrigger({
                api: createAutomaticManifestApiGateway({
                  configuration: mdfeAutoIssueConfiguration,
                }),
                logger,
                trips: createDrizzleTripByBatchItemRepository(
                  database.db as ReturnType<typeof createDrizzleProvider>['db'],
                ),
              }),
      enabled: config.mdfeAutoIssueEnabled,
      logger,
    })
    cteIssuanceConsumer = await cteIssuanceStarter({
      config,
      effect: createCteIssuanceWorkerEffect({
        authorizedDocumentStorage: cteFiscalDocumentStorage,
        cancellationDocumentStorage: cteFiscalDocumentStorage,
        createProvider: createAdatechnologyCteFiscalProvider,
        diagnostics: new DrizzleCteIssuanceDiagnosticsRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        documentAuthorizationCheck: new DrizzleCteBatchDocumentAuthorizationRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        fiscalNumberProbe: new DrizzleCteFiscalNumberProbeRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        logger,
        ...(mdfeAutoIssue === undefined ? {} : { mdfeAutoIssue }),
        settledAttemptGuard: new DrizzleCteSettledAttemptRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        resolveCancellationInput: createCteCancellationInputResolver({
          certificateRepository: new DrizzleCteCertificateRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
          ),
          payloadRepository: new DrizzleCteIssuancePayloadRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
          ),
          secretService: digitalCertificateSecretService,
          targetRepository: new DrizzleCteCancellationTargetRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
          ),
        }),
        resolveExecutionInput: createCteIssuanceExecutionInputResolver({
          certificateRepository: new DrizzleCteCertificateRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
          ),
          payloadRepository: new DrizzleCteIssuancePayloadRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
          ),
          secretService: digitalCertificateSecretService,
          ...(config.cteTechnicalResponsible === undefined
            ? {}
            : { technicalResponsible: config.cteTechnicalResponsible }),
          ...(config.cteSimplesTax === undefined ? {} : { simplesTax: config.cteSimplesTax }),
        }),
        writeBack: cteIssuanceWriteBack,
      }),
      logger,
      provider: cteIssuancePublisher,
      repository: new DrizzleCteIssuanceWorkerRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
        cteIssuanceWriteBack,
      ),
      retryPolicyResolver: new DrizzleCteRetryPolicyRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
    })
    const mdfeIssuanceWriteBack = new DrizzleMdfeIssuanceWriteBackRepository(
      database.db as ReturnType<typeof createDrizzleProvider>['db'],
    )
    const mdfeFiscalDocumentStorage = createMdfeFiscalDocumentStorage({
      bucket: storageBucket,
      gateway: storageGateway,
    })
    const mdfeEventResolverDependencies = {
      certificateRepository: new DrizzleMdfeCertificateRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
      eventTargetRepository: new DrizzleMdfeEventTargetRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
      payloadRepository: new DrizzleMdfeIssuancePayloadRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
      secretService: digitalCertificateSecretService,
    }
    mdfeIssuanceConsumer = await mdfeIssuanceStarter({
      config,
      effect: createMdfeIssuanceWorkerEffect({
        authorizedDocumentStorage: mdfeFiscalDocumentStorage,
        createProvider: createAdatechnologyMdfeFiscalProvider,
        eventDocumentStorage: mdfeFiscalDocumentStorage,
        logger,
        resolveCancellationInput: createMdfeCancellationInputResolver(
          mdfeEventResolverDependencies,
        ),
        resolveClosureInput: createMdfeClosureInputResolver(mdfeEventResolverDependencies),
        resolveExecutionInput: createMdfeIssuanceExecutionInputResolver(
          mdfeEventResolverDependencies,
        ),
        settledAttemptGuard: new DrizzleMdfeSettledAttemptRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        writeBack: mdfeIssuanceWriteBack,
      }),
      logger,
      provider: mdfeIssuancePublisher,
      repository: new DrizzleMdfeIssuanceWorkerRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
        mdfeIssuanceWriteBack,
      ),
      retryPolicyResolver: new DrizzleMdfeRetryPolicyRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
    })
    const nfseIssuanceWriteBack = new DrizzleNfseIssuanceWriteBackRepository(
      database.db as ReturnType<typeof createDrizzleProvider>['db'],
    )
    nfseIssuanceConsumer = await nfseIssuanceStarter({
      config,
      effect: createNfseIssuanceWorkerEffect({
        executionInput: new DrizzleNfseIssuanceExecutionRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        gateway: createNfseFiscalGateway({
          config: config.nfseProvider,
          fetch: (input, init) => fetch(input, init),
          secretService: createNfseCredentialSecretService({
            envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
          }),
          nacional: {
            certificateSecretService: digitalCertificateSecretService,
            environment: config.nfseProvider.nacionalEnvironment,
            timeoutMilliseconds: config.nfseProvider.timeoutMilliseconds,
          },
          v3Fetch: nfseProviderV3Fetch,
        }),
        logger,
        writeBack: nfseIssuanceWriteBack,
      }),
      logger,
      provider: nfseIssuancePublisher,
      repository: new DrizzleNfseIssuanceWorkerRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
        nfseIssuanceWriteBack,
      ),
      retryPolicyResolver: new DrizzleNfseRetryPolicyRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
    })
    /**
     * Spec 062 T005 — o mesmo canal para os dois trilhos de código, com o template de cada um. A
     * credencial é por empresa e vem do banco a cada envio; o que muda entre convite e recuperação
     * é só qual template aprovado a Meta espera.
     */
    /**
     * Uma leitura de marca para os dois trilhos: a instalação é de uma transportadora só
     * (ADR-0021), e o gateway guarda o resultado por cinco minutos.
     */
    const emailLegalIdentification = new DrizzleCompanyLegalIdentificationRepository(
      database.db as ReturnType<typeof createDrizzleProvider>['db'],
    )
    const emailBrand = createLandingEmailBrandGateway({
      apiBaseUrl: config.apiBaseUrl,
      appBaseUrl: config.appBaseUrl,
    })
    const buildWhatsAppCodeSender = (template: string | undefined) =>
      createWhatsAppCodeSender({
        apiVersion: config.whatsapp.apiVersion,
        baseUrl: config.whatsapp.baseUrl,
        channels: new DrizzleWhatsAppChannelRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        secrets: createWhatsAppChannelSecretGateway({
          envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
        }),
        template:
          template === undefined
            ? undefined
            : { languageCode: config.whatsapp.codeTemplateLanguage, name: template },
      })
    aggregateAttachmentConsumer = await aggregateAttachmentStarter({
      config,
      dependencies: {
        extraction: createDocumentExtractionGateway({
          ...(config.aggregateDocumentOcrUrl === undefined
            ? {}
            : { ocr: createTesseractOcrClient({ baseUrl: config.aggregateDocumentOcrUrl }) }),
          textLayer: createThreadedAttachmentExtractionGateway(),
        }),
        reader: createStorageAttachmentReaderGateway({ storage: storageGateway }),
        writeBack: createDrizzleAggregateAttachmentWriteBackRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        driverWriteBack: createDrizzleFleetDriverAttachmentWriteBackRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        ...(config.cnhPicture === undefined
          ? {}
          : {
              cnhPicture: {
                extractor: createThreadedCnhFaceGateway(),
                onOutcome: ({ outcome, reason }) => {
                  safeLogInfo({
                    logger,
                    message: `cnh_picture_${outcome}`,
                    metadata: { reason },
                  })
                },
                picture: createCnhPictureApiGateway({ configuration: config.cnhPicture }),
              },
            }),
      },
      logger,
      provider: aggregateAttachmentPublisher,
    })
    cargoPreviewConsumer = await cargoPreviewStarter({
      dependencies: {
        bucket: storageBucket,
        now: () => new Date(),
        reader: createStorageCargoPreviewReader({ storage: storageGateway }),
        repository: new DrizzleCargoPreviewWorkerRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        workbook: createThreadedCargoPreviewWorkbookReader(),
      },
      logger,
      maxRetries: cargoPreviewTopology.retry?.maxRetries ?? 0,
      provider: cargoPreviewPublisher,
    })
    contractorProofExportConsumer = await contractorProofExportStarter({
      generate: createGenerateContractorProofExportUseCase({
        bucket: storageBucket,
        claimOwner: `${config.queuePrefix}.contractor-proof-export.${crypto.randomUUID()}`,
        now: () => new Date(),
        renderer: createContractorProofPdfRenderer(),
        repository: createDrizzleContractorProofExportRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        storage: storageGateway,
      }),
      logger,
      maxRetries: contractorProofExportTopology.retry?.maxRetries ?? 0,
      provider: contractorProofExportPublisher,
    })
    deliveryProofProcessingConsumer = await deliveryProofProcessingStarter({
      dependencies: {
        /**
         * Spec 265 RF5: a leitura do código de barras sobre o original reporta pela rota do robô da 222 —
         * a mesma credencial da rotina `trip.canhoto.read`. Sem o crachá declarado, o trilho reduz e
         * fecha `ready` sem ler (a rotina também não está registrada nesse caso).
         */
        ...(config.mdfeAutoIssue === undefined
          ? {}
          : {
              barcode: {
                queue: createDrizzleCanhotoReadQueue(
                  database.db as ReturnType<typeof createDrizzleProvider>['db'],
                ),
                reviewApi: createCanhotoReviewApiGateway({ configuration: config.mdfeAutoIssue }),
              },
            }),
        image: createThreadedDeliveryProofImageProcessor(),
        logger,
        newObjectId: () => crypto.randomUUID(),
        now: () => new Date(),
        objects: createStorageDeliveryProofObjectGateway({ storage: storageGateway }),
        repository: createDrizzleDeliveryProofProcessingRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
      },
      logger,
      maxRetries: deliveryProofProcessingTopology.retry?.maxRetries ?? 0,
      provider: deliveryProofProcessingPublisher,
    })
    contractorMailOutboundConsumer = await contractorMailOutboundStarter({
      config,
      dependencies: {
        attachments: createContractorMailOutboundAttachments({
          database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
          storage: storageGateway,
        }),
        companyLogo: createDrizzleCompanyLogoReader(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        logger,
        mailGateway: createResendMailGateway({ fetch: (target, init) => fetch(target, init) }),
        repository: createDrizzleContractorMailOutboundWorkerRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        ...(config.emailAllowedRecipients === undefined
          ? {}
          : { allowedRecipients: config.emailAllowedRecipients }),
        ...(config.appEnv === 'production' ? {} : { homologationMarks: true }),
        ...(config.emailResendDisabled === true ? { resendDisabled: true } : {}),
        whiteLogo: toWhiteLogoPng,
        ...(config.contractorMailSandbox === undefined
          ? {}
          : {
              sandboxFromAddress: config.contractorMailSandbox.from,
              sandboxMailGateway: createSandboxSmtpMailGateway({
                smtpUrl: config.contractorMailSandbox.smtpUrl,
              }),
            }),
        secretService: createContractorMailCredentialSecretService({
          envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
        }),
      },
      logger,
      provider: contractorMailOutboundPublisher,
    })
    const inboundDkimVerifier = createDkimVerifierGateway({ resolveDns: resolveDkimDnsRecord })
    /**
     * Spec 301: XML de NF-e por e-mail (caixa `notas@`) e por WhatsApp (marcando o bot). O e-mail decide no consumidor
     * de entrada; o WhatsApp é gravado pelo webhook da API e drenado em lotes pelo laço abaixo, junto dos resumos.
     */
    const nfeXmlEvolutionSender = createEvolutionClientDocumentSender({
      envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
      pacer: createEvolutionSendPacer({
        claimSlot: createDrizzleEvolutionSendSlotClaimer(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        maxWaitMs: 120_000,
      }),
      runner: database.db as ReturnType<typeof createDrizzleProvider>['db'],
    })
    const nfeXmlMailGateway = createResendMailGateway({
      fetch: (target, init) => fetch(target, init),
    })
    const nfeXmlReceipts = createNfeXmlReceiptRuntime({
      database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
      evolution: nfeXmlEvolutionSender,
      findReplySettings: (input) =>
        createDrizzleContractorMailOutboundWorkerRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ).findSettingsByCompanyId(input),
      logger,
      mailGateway: nfeXmlMailGateway,
      ...(config.emailResendDisabled === true ? { resendDisabled: true } : {}),
      secretService: createContractorMailCredentialSecretService({
        envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
      }),
      sendNotification: (params) => notificationModule.useCases.sendNotification.execute(params),
      storage: {
        bucket: storageBucket,
        put: (input) => storageGateway.storeObject(input),
      },
      whiteLogo: toWhiteLogoPng,
    })
    const inboundMailGateway = createResendMailGateway({
      fetch: (target, init) => fetch(target, init),
    })
    contractorMailInboundConsumer = await contractorMailInboundStarter({
      config,
      dependencies: {
        /** Spec 286 T3 (RF3/RF4): o boleto por WhatsApp ao cliente, pelo Evolution da empresa, depois do commit. */
        /** Spec 292 T7: e, logo depois, o retorno do boleto ao grupo do pedido (ele precisa saber se o cliente recebeu). */
        clientWhatsApp: chainContractorReplyDispatchers(
          createContractorReplyClientWhatsAppDispatcher({
            database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
            logger,
            readAttachment: async (location) =>
              new Uint8Array(
                await new Response(await storageGateway.getObjectStream(location)).arrayBuffer(),
              ),
            sender: createEvolutionClientDocumentSender({
              envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
              /** Spec 289: o intervalo entre envios do número; no worker espera até 2 min, depois cai no e-mail. */
              pacer: createEvolutionSendPacer({
                claimSlot: createDrizzleEvolutionSendSlotClaimer(
                  database.db as ReturnType<typeof createDrizzleProvider>['db'],
                ),
                maxWaitMs: 120_000,
              }),
              runner: database.db as ReturnType<typeof createDrizzleProvider>['db'],
            }),
          }),
          whatsappGroupBoletoReturns,
        ),
        /** Spec 183 T702c1: o anexo do e-mail recebido vira anexo da mensagem da conversa. */
        conversationAttachments: createInboundConversationAttachmentStore({
          bucket: storageBucket,
          provider: INBOUND_MAIL_STORAGE_PROVIDER,
          /** Spec 276 T2: o texto do PDF, na thread do pdf.js, para a conferência do boleto. */
          readPdfText: readPdfTextInThread,
          storage: storageGateway,
        }),
        /** Spec 248 T4.6b: o boleto entregue sozinho avisa o sino do motorista, depois do commit. */
        driverNotifier: createDriverReplyNotifier({
          logger,
          send: (params) => notificationModule.useCases.sendNotification.execute(params),
        }),
        dkimVerifier: inboundDkimVerifier,
        mailGateway: inboundMailGateway,
        /** Spec 301: a caixa `notas@` decide antes da prévia. */
        nfeXmlIntake: createNfeXmlEmailIntake({
          extraDomains: config.nfeXmlMailboxDomains,
          dkimVerifier: inboundDkimVerifier,
          importGateway: nfeXmlReceipts.importGateway,
          logger: createReceiptLogger(logger),
          mailGateway: inboundMailGateway,
          repository: nfeXmlReceipts.repository,
        }),
        /** Spec 237 T4.6: a prévia por e-mail encaminhado, antes do trilho da conversa. */
        previewIntake: createCargoPreviewEmailIntake({
          dkimVerifier: inboundDkimVerifier,
          mailGateway: inboundMailGateway,
          repository: createDrizzleCargoPreviewEmailRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
          ),
          storage: storageGateway,
          storageBucket,
          storageProvider: INBOUND_MAIL_STORAGE_PROVIDER,
        }),
        repository: createDrizzleContractorMailInboundWorkerRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        secretService: createContractorMailCredentialSecretService({
          envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
        }),
        storage: storageGateway,
        storageBucket,
        storageProvider: INBOUND_MAIL_STORAGE_PROVIDER,
      },
      logger,
      maxRetries: contractorMailInboundTopology.retry?.maxRetries ?? 0,
      provider: contractorMailInboundPublisher,
    })
    /**
     * Spec 145 D9: consome na mesma conexão do publisher do relay, como o anexo — ela já declara a
     * topologia `cargo-layout.v1` e já está no grupo de fechamento e no `catch` de boot.
     */
    const cargoLayoutMaxAttempts = (cargoLayoutTopology.retry?.maxRetries ?? 0) + 1
    cargoLayoutConsumer = await cargoLayoutStarter({
      baseBudgetMs: config.cargoLayoutTimeBudgetMs,
      logger,
      maxAttempts: cargoLayoutMaxAttempts,
      ports: {
        ...createDrizzleCargoLayoutRepository({
          database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
          leaseMs: resolveCargoLayoutLeaseMs({
            baseBudgetMs: config.cargoLayoutTimeBudgetMs,
            maxAttempts: cargoLayoutMaxAttempts,
          }),
        }),
        ...createThreadedCargoLayoutGateway(),
        now: () => new Date(),
      },
      provider: cargoLayoutPublisher,
    })
    invitationDeliveryConsumer = await invitationDeliveryStarter({
      config,
      dependencies: {
        // Sem e-mail configurado o canal não tem driver e a entrega falha alto: melhor a mensagem
        // parar no trilho de retry do que o convite ser dado como entregue sem ter saído daqui.
        channels: createInvitationChannelGateway({
          brand: emailBrand,
          legal: emailLegalIdentification,
          ...(config.emailDelivery === undefined
            ? {}
            : {
                email: createWorkerEmailDriver(config.emailDelivery),
              }),
          whatsapp: buildWhatsAppCodeSender(config.whatsapp.invitationTemplate),
        }),
        envelopeProvider: createInvitationCodeSecretGateway({
          envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
        }),
        invitations: new DrizzleInvitationDeliveryRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        logger,
      },
      logger,
      provider: invitationDeliveryPublisher,
    })
    passwordResetDeliveryConsumer = await passwordResetDeliveryStarter({
      config,
      dependencies: {
        // Mesmo arranjo do convite: sem e-mail configurado a entrega falha alto, e o código continua
        // válido para reenvio — quem falhou foi o transporte.
        channels: createInvitationChannelGateway({
          brand: emailBrand,
          legal: emailLegalIdentification,
          ...(config.emailDelivery === undefined
            ? {}
            : {
                email: createWorkerEmailDriver(config.emailDelivery),
              }),
          whatsapp: buildWhatsAppCodeSender(config.whatsapp.passwordResetTemplate),
        }),
        envelopeProvider: createPasswordResetCodeSecretGateway({
          envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
        }),
        logger,
        resets: new DrizzlePasswordResetDeliveryRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
      },
      logger,
      provider: passwordResetDeliveryPublisher,
    })
    // Spec 264 RF16: sem `AUDIO_TRANSCRIPTION_MODEL_PATH` (ou com ferramenta ausente) a rotina não é registrada.
    audioTranscriptionRuntime = isAudioTranscriptionConfigured(config)
      ? registerAudioTranscriptionRuntime({
          database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
          environment: config.audioTranscription,
          logger,
          objectReader: createStorageAudioObjectReader(storageGateway),
        })
      : undefined
    jobRunConsumer = await jobRunStarter({
      config,
      // Registro parcial de propósito: rotina não registrada pousa em `job_run_routine_missing` e
      // fecha a linha em `unexpected_error` em vez de deixá-la aberta.
      cycle: createJobCycle({
        executions: new DrizzleJobExecutionRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        logger,
        now: () => new Date(),
        routines: {
          /**
           * ADR-0045 §3.3: sempre registrada. Ela não depende de configuração nenhuma — e uma
           * retenção que só corre quando a instalação declarou alguma coisa é retenção opcional.
           */
          /**
           * Spec 069: sempre registrada. Ela não depende de configuração — sem
           * `POSTAL_CODE_BRASIL_API_URL` o degrau 1 não resolve, o ciclo fecha em zero resolvido, e
           * nada de ruim é gravado: a rotina declina o centroide de município de propósito.
           */
          ['geocoding.backfill']: createGeocodingBackfillRoutine({
            addresses: createDrizzlePendingAddressSource(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            geocoding: createBrasilApiPostalCodeGateway({
              baseUrl: config.postalCodeBrasilApiUrl ?? '',
            }),
            logger,
            repository: createDrizzleGeocodedAddressRepository(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
          }),
          /**
           * ADR-0062: registrada **só** com a chave declarada. Ao contrário de `geocoding.backfill`,
           * que sempre sobe porque o pior caso dela é não resolver nada, aqui o pior caso de subir
           * sem chave seria carimbar `paid_refined_at` sem ter comprado nada — queimando a chance
           * única de cada endereço em silêncio.
           */
          ...(config.googleMapsApiKey === undefined
            ? {}
            : {
                ['geocoding.refine' as const]: createGeocodingRefineRoutine({
                  addresses: createDrizzlePendingRefinementSource(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  geocoding: createGoogleGeocodingGateway({ apiKey: config.googleMapsApiKey }),
                  logger,
                  /**
                   * O degrau 2b: mesma chave, outra API. Ela entra junto porque só é chamada quando
                   * a Geocoding já falhou — configurar uma sem a outra deixaria a queda desligada
                   * sem ninguém pedir isso.
                   */
                  places: createGooglePlacesGateway({ apiKey: config.googleMapsApiKey }),
                  repository: createDrizzleRefinedAddressRepository(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  wait: (milliseconds) =>
                    new Promise((resolve) => setTimeout(resolve, milliseconds)),
                }),
              }),
          /**
           * Spec 144 T014: registrada só com o crachá do worker declarado — sem ele a rotina não tem
           * como pedir a liquidação à API, e a janela pousa em `job_run_routine_missing`. O resumo sai
           * pelo mesmo envio de texto livre do código de convite, sem template: fora da janela de 24 h
           * a Meta recusa, e a recusa fica registrada em vez de virar mensagem que ninguém pediu.
           */
          ...(config.mdfeAutoIssue === undefined
            ? {}
            : {
                ['whatsapp.command.settle' as const]: createWhatsAppCommandSettlementRoutine({
                  api: createWhatsAppCommandSettlementApiGateway({
                    configuration: config.mdfeAutoIssue,
                  }),
                  candidates: new DrizzleSettlementCandidateRepository(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  /** Spec 355 T4.2b: o resumo do pedido do grupo do escritório, pelo Evolution da empresa e o pacer da 289. */
                  groupSender: createEvolutionClientDocumentSender({
                    envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
                    pacer: createEvolutionSendPacer({
                      claimSlot: createDrizzleEvolutionSendSlotClaimer(
                        database.db as ReturnType<typeof createDrizzleProvider>['db'],
                      ),
                      maxWaitMs: 120_000,
                    }),
                    runner: database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  }),
                  logger,
                  now: () => new Date(),
                  recipients: new DrizzleSettlementCandidateRepository(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  sender: {
                    sendText: ({ body, companyId, to }) =>
                      buildWhatsAppCodeSender(undefined).send({
                        address: to,
                        body,
                        code: '',
                        companyId,
                      }),
                  },
                }),
              }),
          [TRIP_LOCATION_PURGE_JOB]: createTripLocationPurgeRoutine({
            countEligibleCompanies: createDrizzleCountEligibleCompanies(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            purgeAddressSuggestions: createDrizzlePurgeAddressSuggestions(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            purgeStalePings: createDrizzlePurgeStalePings(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            logger,
            now: () => new Date(),
            redact: createDrizzleRedactTripLocations(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            redactDocumentOccurrenceLocations: createDrizzleRedactDocumentOccurrenceLocations(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            redactProofLocations: createDrizzleRedactDeliveryProofLocations(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            redactStatusEventLocations: createDrizzleRedactStatusEventLocations(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            redactStopOccurrenceLocations: createDrizzleRedactStopOccurrenceLocations(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
          }),
          /** Spec 145 D19: sempre registrada, como a retenção da coordenada — prazo não é opcional. */
          [TRIP_CARGO_LAYOUT_PURGE_JOB]: createTripCargoLayoutPurgeRoutine({
            logger,
            now: () => new Date(),
            purge: createDrizzlePurgeStaleCargoLayoutPreviews(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
          }),
          /** Spec 150 T406: sempre registrada — sem ela a tabela do limitador cresce a cada e-mail. */
          [RATE_LIMIT_WINDOW_PURGE_JOB]: createRateLimitWindowPurgeRoutine({
            logger,
            now: () => new Date(),
            purge: createDrizzlePurgeExpiredRateLimitWindows(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
          }),
          /** Spec 354 T4.8: sempre registrada — a pergunta do portal tratada há mais de 180 dias é apagada. */
          [CONTRACTOR_ASSISTANT_QUESTION_PURGE_JOB]: createContractorAssistantQuestionPurgeRoutine({
            logger,
            now: () => new Date(),
            purge: createDrizzlePurgeHandledContractorAssistantQuestions(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
          }),
          /** Spec 319 T7: sempre registrada — nasce pausada no relógio, e ligar é decisão do dono. */
          [WHATSAPP_INBOX_CHAT_EXPIRE_JOB]: createWhatsAppInboxExpireRoutine({
            expire: createDrizzleExpireDueWhatsAppChats(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            logger,
            now: () => new Date(),
          }),
          /** Spec 325 T1.5: sempre registrada — nasce pausada no relógio, e ligar é decisão do dono. */
          [COMPANY_EXPENSE_OCCURRENCE_GENERATE_JOB]: createCompanyExpenseOccurrenceRoutine({
            logger,
            now: () => new Date(),
            ports: createDrizzleCompanyExpenseOccurrencePorts(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
          }),
          /** Spec 325 T7.4: sempre registrada — nasce pausada no relógio, e ligar é decisão do dono. */
          [COMPANY_EXPENSE_REMINDER_SEND_JOB]: createCompanyExpenseReminderRoutine({
            logger,
            now: () => new Date(),
            ports: createDrizzleCompanyExpenseReminderPorts({
              appBaseUrl: config.appBaseUrl ?? null,
              database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
              emailDriver:
                config.emailDelivery === undefined
                  ? undefined
                  : createWorkerEmailDriver(config.emailDelivery),
              sendWhatsAppText: createEvolutionClientDocumentSender({
                envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
                pacer: createEvolutionSendPacer({
                  claimSlot: createDrizzleEvolutionSendSlotClaimer(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  maxWaitMs: 120_000,
                }),
                runner: database.db as ReturnType<typeof createDrizzleProvider>['db'],
              }).sendText,
            }),
          }),
          /** Spec 339 T4: sempre registrada — nasce pausada no relógio, e ligar é decisão do dono. */
          [PICKUP_REQUEST_NOTIFY_JOB]: (() => {
            const notifyDatabase = database.db as ReturnType<typeof createDrizzleProvider>['db']
            return createPickupRequestNotifyRoutine({
              logger,
              now: () => new Date(),
              ports: createDrizzlePickupRequestNotifyPorts({
                database: notifyDatabase,
                delivery: createPickupRequestNotifyDelivery({
                  database: notifyDatabase,
                  findMailSettings: (query) =>
                    createDrizzleContractorMailOutboundWorkerRepository(
                      notifyDatabase,
                    ).findSettingsByCompanyId(query),
                  mailGateway: createResendMailGateway({
                    fetch: (target, init) => fetch(target, init),
                  }),
                  resendDisabled: config.emailResendDisabled === true,
                  secretService: createContractorMailCredentialSecretService({
                    envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
                  }),
                  sendWhatsAppText: createEvolutionClientDocumentSender({
                    envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
                    pacer: createEvolutionSendPacer({
                      claimSlot: createDrizzleEvolutionSendSlotClaimer(notifyDatabase),
                      maxWaitMs: 120_000,
                    }),
                    runner: notifyDatabase,
                  }).sendText,
                }),
                links: { office: config.appBaseUrl ?? null, portal: null },
              }),
            })
          })(),
          /**
           * Spec 161 RF21: sempre registrada, como as outras retenções — a foto de ocorrência tem
           * cinco anos, e o prazo só existe porque uma rotina o cumpre. A porta é mínima
           * (`deleteObject`): rotina de manutenção não recebe a capacidade de gravar no bucket.
           */
          [TRIP_OCCURRENCE_ATTACHMENT_PURGE_JOB]: createTripOccurrenceAttachmentPurgeRoutine({
            logger,
            now: () => new Date(),
            purge: createDrizzlePurgeOccurrenceAttachmentBatch({
              database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
              deleteObject: (objectLocation) => storageGateway.deleteObject(objectLocation),
            }),
          }),
          /**
           * Spec 237 T4.8 (decisão do usuário, 2026-10-06): 90 dias depois de a prévia ficar sem item
           * em aberto, o arquivo da planilha e o MIME bruto saem do bucket e o dado pessoal dos itens
           * é anulado. Sempre registrada, como as outras varreduras de retenção; a porta do bucket é
           * só `deleteObject`.
           */
          [CARGO_PREVIEW_RETENTION_JOB]: createCargoPreviewRetentionRoutine({
            apply: createDrizzleApplyCargoPreviewRetentionBatch({
              database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
              deleteObject: (objectLocation) => storageGateway.deleteObject(objectLocation),
              logger,
            }),
            logger,
            now: () => new Date(),
          }),
          /**
           * Spec 248 T2.3: relê o XML original das notas sem `recipient_email` e preenche a coluna.
           * Sempre registrada; quem a mantém desligada é o relógio (a migration a semeia pausada),
           * então ela só roda por disparo manual.
           */
          [NFE_RECIPIENT_EMAIL_BACKFILL_JOB]: createNfeRecipientEmailBackfillRoutine({
            importer: createNfeXmlImporter(),
            logger,
            reader: createNfeXmlObjectReader({ gateway: storageGateway }),
            repository: new DrizzleNfeRecipientEmailBackfillRepository(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
          }),
          /**
           * Achado [3] da revisão de código de 23/09 (spec 179): sempre registrada, como as outras
           * varreduras de retenção — sem ela o upload `pending` cujo motorista perdeu sinal antes do
           * `confirm` ficava para sempre, e o objeto que ele chegou a subir não tinha dono no bucket.
           */
          [TRIP_OCCURRENCE_UPLOAD_EXPIRE_JOB]: createTripOccurrenceUploadExpireRoutine({
            expire: createDrizzleExpireOccurrenceUploadBatch({
              database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
              deleteObject: (objectLocation) => storageGateway.deleteObject(objectLocation),
            }),
            logger,
            now: () => new Date(),
          }),
          /** Spec 183 T702c2: o pedido de upload do anexo da conversa que venceu sem virar anexo. */
          [OCCURRENCE_CONVERSATION_UPLOAD_EXPIRE_JOB]:
            createOccurrenceConversationUploadExpireRoutine({
              expire: createDrizzleExpireConversationUploadBatch({
                database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
                deleteObject: (object) => storageGateway.deleteObject(object),
              }),
              logger,
              now: () => new Date(),
            }),
          /**
           * Ausente quando a instalação não declara credencial de administração do realm: sem
           * provedor não há atributo a escrever, e a janela pousa em `job_run_routine_missing`.
           */
          ...(config.identityDocumentBackfill === undefined
            ? {}
            : {
                [IDENTITY_DOCUMENT_BACKFILL_JOB]: createIdentityDocumentBackfillRoutine({
                  documents: createDrizzleLocalDocumentSource(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  logger,
                  realm: createKeycloakRealmGateway(config.identityDocumentBackfill),
                }),
              }),
          [DISTRIBUTION_PULL_JOB]: createNfeDistributionPullRoutine({
            gateway: createDrizzleDistributionEnqueueGateway({
              database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
            }),
            identifiers: createCryptoDistributionIdentifiers(),
            logger,
            now: () => new Date(),
            requeue: createDrizzleAccessKeyLookupRequeue({
              database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
            }),
            source: createDrizzleDistributionCandidateSource({
              database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
              logger,
            }),
          }),
          /**
           * Ausente quando a instalação não declara agência: rotina não registrada pousa em
           * `job_run_routine_missing`, que é a verdade — não há endereço de onde colher preço.
           */
          ...(config.fuelPricePull === undefined
            ? {}
            : {
                [FUEL_PRICE_PULL_JOB]: createFuelPricePullRoutine({
                  energyUseCase: createPullEnergyTariffUseCase({
                    gateway: createDrizzleEnergyTariffGateway({
                      db: database.db as ReturnType<typeof createDrizzleProvider>['db'],
                    }),
                    logger,
                    series: createAneelDatastoreClient({
                      baseUrl: config.fuelPricePull.aneelBaseUrl,
                      fetch: (url, init) => fetch(url, init),
                      timeoutInMilliseconds: config.fuelPricePull.aneelTimeoutMilliseconds,
                    }),
                  }),
                  logger,
                  now: () => new Date(),
                  pullUseCase: createPullFuelReferenceUseCase({
                    gateway: createDrizzleFuelReferenceGateway({
                      db: database.db as ReturnType<typeof createDrizzleProvider>['db'],
                    }),
                    logger,
                    series: createAnpSeriesClient({
                      baseUrl: config.fuelPricePull.anpBaseUrl,
                      fetch: (url, init) => fetch(url, init),
                      timeoutInMilliseconds: config.fuelPricePull.anpTimeoutMilliseconds,
                    }),
                  }),
                }),
              }),
          /**
           * Spec 262 (ADR-0102): registrada sempre. A chave da FeriadosAPI e o orçamento moram no banco
           * (tela da instalação) e são lidos a cada ciclo; sem chave nada sai do produto e a janela fecha
           * `succeeded` com `token_missing`. A linha de `job_schedules` nasce pausada de fábrica.
           */
          ...buildHolidayProviderPullRegistry({
            database: database.db as ReturnType<typeof createDrizzleProvider>['db'],
            envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
            logger,
          }),
          /**
           * Spec 248 T4.10: registrada sempre — não chama a API, só o banco e o módulo de notificações.
           * A linha de `job_schedules` nasce pausada de fábrica.
           */
          ['occurrence.contractor-reply.alert' as const]:
            createOccurrenceContractorReplyAlertRoutine({
              /** Spec 292 T7: o retorno que venceu (e o que ficou para trás) também avisa o grupo do pedido. */
              afterCycle: () => whatsappGroupBoletoReturns.dispatch({}),
              errorTracker,
              logger,
              notifier: createContractorReplyAlertNotifier({
                send: (params) => notificationModule.useCases.sendNotification.execute(params),
              }),
              now: () => new Date(),
              queue: createDrizzleOccurrenceContractorReplyAlertQueue(
                database.db as ReturnType<typeof createDrizzleProvider>['db'],
              ),
              store: createDrizzleOccurrenceContractorReplyAlertStore(
                database.db as ReturnType<typeof createDrizzleProvider>['db'],
              ),
            }),
          /**
           * Spec 222 T6.7: registrada só com o crachá do worker declarado — o worker lê a fila por SQL
           * mas reporta pela rota do robô, e sem credencial a janela pousa em `job_run_routine_missing`
           * em vez de ler foto que ninguém poderia reportar.
           */
          ...(config.mdfeAutoIssue === undefined
            ? {}
            : {
                ['trip.canhoto.read' as const]: createCanhotoReadRoutine({
                  errorTracker,
                  imageReader: createCanhotoImageReader({
                    decoder: createThreadedCanhotoBarcodeDecoder(),
                    objectReader: createStorageAttachmentReaderGateway({ storage: storageGateway }),
                  }),
                  logger,
                  now: () => new Date(),
                  /** Spec 344 T4: a passada OCR só com `CANHOTO_NUMBER_OCR_ENABLED=true` (padrão desligada). */
                  ...(config.canhotoNumberOcr === undefined || canhotoOcrReader === undefined
                    ? {}
                    : {
                        numberOcr: {
                          objectReader: createStorageAttachmentReaderGateway({
                            storage: storageGateway,
                          }),
                          queue: createDrizzleCanhotoNumberOcrQueue(
                            database.db as ReturnType<typeof createDrizzleProvider>['db'],
                          ),
                          reader: canhotoOcrReader,
                        },
                      }),
                  queue: createDrizzleCanhotoReadQueue(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  reviewApi: createCanhotoReviewApiGateway({ configuration: config.mdfeAutoIssue }),
                }),
                /**
                 * Spec 299 T2.4: registrada sempre que o crachá existe (como a leitura do canhoto); com
                 * `DRIVER_REMINDERS_ENABLED=false` o ciclo fecha `succeeded` sem ler nada.
                 */
                ['driver.stop-reminder.dispatch' as const]: createDriverStopReminderRoutine({
                  enabled: config.driverRemindersEnabled,
                  errorTracker,
                  logger,
                  now: () => new Date(),
                  queue: createDrizzleDriverStopReminderQueue(
                    database.db as ReturnType<typeof createDrizzleProvider>['db'],
                  ),
                  reminderApi: createDriverStopReminderApiGateway({
                    configuration: config.mdfeAutoIssue,
                  }),
                }),
                ['occurrence.automatic-mail.sweep' as const]:
                  createOccurrenceAutomaticMailSweepRoutine({
                    errorTracker,
                    logger,
                    mailApi: createOccurrenceAutomaticMailApiGateway({
                      configuration: config.mdfeAutoIssue,
                    }),
                    now: () => new Date(),
                    queue: createDrizzleOccurrenceAutomaticMailQueue(
                      database.db as ReturnType<typeof createDrizzleProvider>['db'],
                    ),
                  }),
              }),
          ...(audioTranscriptionRuntime === undefined
            ? {}
            : { [CONVERSATION_AUDIO_TRANSCRIBE_JOB]: audioTranscriptionRuntime.routine }),
          // Sem aviso de rejeição: a porta é opcional e ainda não tem adaptador, porque o catálogo
          // de templates não tem chave de NFS-e rejeitada. A reconciliação fiscal não espera por ela.
          [NFSE_STATUS_PULL_JOB]: createNfseStatusPullRoutine({
            fiscalEnvironment: config.fiscalEnvironment,
            logger,
            now: () => new Date(),
            pageSize: NFSE_STATUS_PULL_PAGE_SIZE,
            reconcile: createReconcileInvoiceUseCase({
              documentStorage: createNfseFiscalDocumentStorage({
                bucket: storageBucket,
                provider: {
                  put: (input) =>
                    storageGateway.storeObject({
                      body: input.body,
                      bucket: input.bucket,
                      contentLength: input.contentLength,
                      contentType: input.contentType,
                      key: input.key,
                      sha256: input.sha256,
                    }),
                },
              }),
              logger,
              status: createNfseFiscalStatusGateway({
                config: config.nfseProvider,
                fetch: (input, init) => fetch(input, init),
                secretService: createNfseStatusCredentialSecretService({
                  envelopeProvider: createSecretEnvelopeProvider(cryptography.envelopeKeyRing),
                }),
                nacional: {
                  certificateSecretService: digitalCertificateSecretService,
                  environment: config.nfseProvider.nacionalEnvironment,
                  timeoutMilliseconds: config.nfseProvider.timeoutMilliseconds,
                },
                v3Fetch: nfseProviderV3Fetch,
              }),
              writeBack: createDrizzleNfseReconciliationWriteBack({
                db: database.db as ReturnType<typeof createDrizzleProvider>['db'],
              }),
            }),
            selectDue: createSelectDueInvoicesUseCase({
              logger,
              source: createDrizzleNfseReconciliationSource({
                db: database.db as ReturnType<typeof createDrizzleProvider>['db'],
                logger,
              }),
            }),
          }),
          [NOTIFICATION_SCHEDULES_JOB]: createNotificationSchedulesRoutine({
            logger,
            now: () => new Date(),
            schedules: createNotificationSchedules(notificationModule),
            sweep: createSweepDueInvoices({
              logger,
              selectDueInvoices: createDueInvoicesQuery(
                database.db as ReturnType<typeof createDrizzleProvider>['db'],
              ),
              send: (params) => notificationModule.useCases.sendNotification.execute(params),
            }),
            sweepCertificates: createSweepExpiringCertificates({
              logger,
              selectExpiringCertificates: createExpiringCertificatesQuery(
                database.db as ReturnType<typeof createDrizzleProvider>['db'],
              ),
              send: (params) => notificationModule.useCases.sendNotification.execute(params),
            }),
          }),
        },
      }),
      logger,
      provider: jobRunProvider,
    })
    notificationConsumer = await notificationStarter({
      logger,
      module: notificationModule,
      queue: notificationQueue,
    })

    /**
     * ADR-0044 §2 e §7: sem OSRM o consumidor **não sobe**. Um consumidor que consome e falha
     * esvaziaria a fila marcando toda sugestão como `failed`; melhor a mensagem esperar até o
     * serviço existir — o `make routing-up` e o runbook do extract são o que a destravam.
     */
    if (config.routingMatrixUrl === undefined) {
      logger.warn('route_optimization_consumer_disabled', { reason: 'ROUTING_MATRIX_URL missing' })
    } else {
      routeOptimizationProvider = await createRabbitMqProvider({
        connection: config.rabbitMqUrl,
        topology: routeOptimizationTopology,
      })
      routeOptimizationConsumer = await startRouteOptimizationConsumer({
        logger,
        maxAttempts: routeOptimizationTopology.retry?.maxRetries ?? 1,
        ports: createRouteOptimizationPorts({
          /**
           * Spec 069: sem isto toda parada fica `excludedFromOptimization` e o solver corre sobre
           * nada — a sugestão responde, vazia, sem erro nenhum a traduzir na tela.
           */
          geocoding: {
            centroids: createMunicipalityCentroidGateway(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
            geocoding: createBrasilApiPostalCodeGateway({
              baseUrl: config.postalCodeBrasilApiUrl ?? '',
            }),
            logger,
            repository: createDrizzleGeocodedAddressRepository(
              database.db as ReturnType<typeof createDrizzleProvider>['db'],
            ),
          },
          matrix: createOsrmRoutingMatrixGateway({ baseUrl: config.routingMatrixUrl }),
          repository: createDrizzleRouteOptimizationRepository(
            database.db as ReturnType<typeof createDrizzleProvider>['db'],
          ),
        }),
        provider: routeOptimizationProvider,
      })
    }
    const relay = new OutboxRelayService({
      clock: { now: () => new Date() },
      publisher: new NfeOutboxPublisherService({
        accessKeyProvider: accessKeyPublisher,
        accessKeyTopology: nfeAccessKeyTopology,
        distributionProvider: distributionPublisher,
        distributionTopology: nfeDistributionTopology,
        importProvider: importPublisher,
        importTopology: nfeImportTopology,
      }),
      repository: new DrizzleOutboxRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
      retryPolicy: {
        classify(error: unknown): never {
          throw error instanceof Error ? error : new Error('Outbox relay publish failed')
        },
      },
      topologyResolver: {
        resolve({ eventType }) {
          if (eventType === 'transportada.nfe.import.requested') return nfeImportTopology
          if (eventType === 'transportada.nfe.access-key.requested') return nfeAccessKeyTopology
          return nfeDistributionTopology
        },
      },
    })
    const cteRelay = new CteOutboxRelayService({
      clock: { now: () => new Date() },
      publisher: new CteOutboxPublisherService(cteIssuancePublisher),
      repository: new DrizzleCteOutboxRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
      retryPolicy: {
        classify(error: unknown): never {
          throw error instanceof Error ? error : new Error('CT-e outbox relay publish failed')
        },
      },
    })
    relayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.relay.${crypto.randomUUID()}`,
      failureMessage: 'nfe_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay,
    })
    relayLoop.start()
    cteRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.cte.relay.${crypto.randomUUID()}`,
      failureMessage: 'cte_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: cteRelay,
    })
    cteRelayLoop.start()
    mdfeRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.mdfe.relay.${crypto.randomUUID()}`,
      failureMessage: 'mdfe_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new MdfeOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new MdfeOutboxPublisherService(mdfeIssuancePublisher),
        repository: new DrizzleMdfeOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error ? error : new Error('MDF-e outbox relay publish failed')
          },
        },
      }),
    })
    mdfeRelayLoop.start()
    nfseRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.nfse.relay.${crypto.randomUUID()}`,
      failureMessage: 'nfse_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new NfseOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new NfseOutboxPublisherService(nfseIssuancePublisher),
        repository: new DrizzleNfseOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error ? error : new Error('NFS-e outbox relay publish failed')
          },
        },
      }),
    })
    nfseRelayLoop.start()
    aggregateAttachmentRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.aggregate-attachment.relay.${crypto.randomUUID()}`,
      failureMessage: 'aggregate_attachment_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new AggregateAttachmentOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new AggregateAttachmentOutboxPublisherService(aggregateAttachmentPublisher),
        repository: new DrizzleAggregateAttachmentOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('aggregate attachment outbox relay publish failed')
          },
        },
      }),
    })
    aggregateAttachmentRelayLoop.start()
    /** Spec 091: a CNH anexada à ficha do motorista entra no mesmo trilho, por outra tabela de outbox. */
    fleetDriverAttachmentRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.fleet-driver-attachment.relay.${crypto.randomUUID()}`,
      failureMessage: 'fleet_driver_attachment_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new AggregateAttachmentOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new AggregateAttachmentOutboxPublisherService(aggregateAttachmentPublisher),
        repository: new DrizzleAggregateAttachmentOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
          fleetDriverAttachmentOutbox,
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('fleet driver attachment outbox relay publish failed')
          },
        },
        subject: 'fleet_driver',
      }),
    })
    fleetDriverAttachmentRelayLoop.start()
    cargoPreviewRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.cargo-preview.relay.${crypto.randomUUID()}`,
      failureMessage: 'cargo_preview_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new CargoPreviewOutboxRelayService({
        now: () => new Date(),
        publisher: createCargoPreviewOutboxPublisher(cargoPreviewPublisher),
        repository: new DrizzleCargoPreviewOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
      }),
    })
    cargoPreviewRelayLoop.start()
    contractorProofExportRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.contractor-proof-export.relay.${crypto.randomUUID()}`,
      failureMessage: 'contractor_proof_export_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new ContractorProofExportOutboxRelayService({
        now: () => new Date(),
        publisher: createContractorProofExportOutboxPublisher(contractorProofExportPublisher),
        repository: new DrizzleContractorProofExportOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
      }),
    })
    contractorProofExportRelayLoop.start()
    const contractorProofExportSweep = createContractorProofExportSweepRelay({
      bucket: storageBucket,
      deleteObject: (location) => storageGateway.deleteObject(location),
      logger,
      now: () => new Date(),
      repository: createDrizzleContractorProofExportSweepRepository(
        database.db as ReturnType<typeof createDrizzleProvider>['db'],
      ),
    })
    contractorProofExportSweepLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.contractor-proof-export.sweep`,
      failureMessage: 'contractor_proof_export_sweep_failed',
      intervalMs: CONTRACTOR_PROOF_EXPORT_SWEEP_INTERVAL_MS,
      leaseMs: 0,
      limit: 0,
      logger,
      relay: { relayDueEntries: () => contractorProofExportSweep.relayDueEntries() },
    })
    contractorProofExportSweepLoop.start()
    deliveryProofProcessingRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.delivery-proof-processing.relay.${crypto.randomUUID()}`,
      failureMessage: 'delivery_proof_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new DeliveryProofOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new DeliveryProofOutboxPublisherService(deliveryProofProcessingPublisher),
        repository: new DrizzleDeliveryProofOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('delivery proof outbox relay publish failed')
          },
        },
      }),
    })
    deliveryProofProcessingRelayLoop.start()
    contractorMailOutboundRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.contractor-mail-outbound.relay.${crypto.randomUUID()}`,
      failureMessage: 'contractor_mail_outbound_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new ContractorMailOutboundOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new ContractorMailOutboundOutboxPublisherService(
          contractorMailOutboundPublisher,
        ),
        repository: new DrizzleContractorMailOutboundOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('contractor mail outbound outbox relay publish failed')
          },
        },
      }),
    })
    contractorMailOutboundRelayLoop.start()
    contractorMailInboundRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.contractor-mail-inbound.relay.${crypto.randomUUID()}`,
      failureMessage: 'contractor_mail_inbound_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new ContractorMailInboundOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new ContractorMailInboundOutboxPublisherService(contractorMailInboundPublisher),
        repository: new DrizzleContractorMailInboundOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('contractor mail inbound outbox relay publish failed')
          },
        },
      }),
    })
    contractorMailInboundRelayLoop.start()
    cargoLayoutRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.cargo-layout.relay.${crypto.randomUUID()}`,
      failureMessage: 'cargo_layout_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new CargoLayoutOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new CargoLayoutOutboxPublisherService(cargoLayoutPublisher),
        repository: new DrizzleCargoLayoutOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('cargo layout outbox relay publish failed')
          },
        },
      }),
    })
    cargoLayoutRelayLoop.start()
    invitationDeliveryRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.invitation-delivery.relay.${crypto.randomUUID()}`,
      failureMessage: 'invitation_delivery_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new InvitationDeliveryOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new InvitationDeliveryOutboxPublisherService(invitationDeliveryPublisher),
        repository: new DrizzleInvitationDeliveryOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('Invitation delivery outbox relay publish failed')
          },
        },
      }),
    })
    invitationDeliveryRelayLoop.start()
    passwordResetDeliveryRelayLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.password-reset-delivery.relay.${crypto.randomUUID()}`,
      failureMessage: 'password_reset_delivery_outbox_relay_failed',
      intervalMs: 1_000,
      leaseMs: 30_000,
      limit: 25,
      logger,
      relay: new PasswordResetDeliveryOutboxRelayService({
        clock: { now: () => new Date() },
        publisher: new PasswordResetDeliveryOutboxPublisherService(passwordResetDeliveryPublisher),
        repository: new DrizzlePasswordResetDeliveryOutboxRepository(
          database.db as ReturnType<typeof createDrizzleProvider>['db'],
        ),
        retryPolicy: {
          classify(error: unknown): never {
            throw error instanceof Error
              ? error
              : new Error('Password reset delivery outbox relay publish failed')
          },
        },
      }),
    })
    passwordResetDeliveryRelayLoop.start()
    /** Spec 301: a batida do recebimento de XML — o lote do WhatsApp e os resumos, um minuto de intervalo. */
    nfeXmlReceiptLoop = new OutboxRelayLoop({
      claimOwner: `${config.queuePrefix}.nfe-xml-receipts.${crypto.randomUUID()}`,
      failureMessage: 'nfe_xml_receipt_cycle_failed',
      intervalMs: 60_000,
      leaseMs: 0,
      limit: 0,
      logger,
      relay: { relayDueEntries: () => nfeXmlReceipts.runCycle() },
    })
    nfeXmlReceiptLoop.start()
    const shutdown = new WorkerShutdown({
      closeables: [
        // Antes do banco e do storage: a soltura graciosa devolve a tentativa da linha em voo.
        ...(audioTranscriptionRuntime === undefined ? [] : [audioTranscriptionRuntime.runner]),
        /**
         * A conexão do roteirizador fecha com as demais. Deixá-la aberta mantém o processo vivo
         * depois do SIGTERM — o dreno nunca termina, e o orquestrador acaba matando à força.
         */
        ...(routeOptimizationProvider === undefined ? [] : [routeOptimizationProvider]),
        relayLoop,
        cteRelayLoop,
        mdfeRelayLoop,
        nfseRelayLoop,
        aggregateAttachmentRelayLoop,
        fleetDriverAttachmentRelayLoop,
        cargoPreviewRelayLoop,
        contractorProofExportRelayLoop,
        contractorProofExportSweepLoop,
        deliveryProofProcessingRelayLoop,
        contractorMailOutboundRelayLoop,
        contractorMailInboundRelayLoop,
        cargoLayoutRelayLoop,
        invitationDeliveryRelayLoop,
        passwordResetDeliveryRelayLoop,
        nfeXmlReceiptLoop,
        storageGateway,
        // Últimos a fechar: o desligamento gracioso é a chance final de drenar o que saiu do
        // processo pela rede. Depois deles não há mais para onde mandar nada.
        { close: (): Promise<void> => errorTracker.flush() },
        {
          async close(): Promise<void> {
            await logger.flush()
            logger.stop()
          },
        },
      ],
      consumers: [
        syntheticConsumer,
        importConsumer,
        distributionConsumer,
        accessKeyConsumer,
        cteIssuanceConsumer,
        mdfeIssuanceConsumer,
        nfseIssuanceConsumer,
        invitationDeliveryConsumer,
        passwordResetDeliveryConsumer,
        aggregateAttachmentConsumer,
        cargoPreviewConsumer,
        contractorProofExportConsumer,
        deliveryProofProcessingConsumer,
        contractorMailOutboundConsumer,
        contractorMailInboundConsumer,
        cargoLayoutConsumer,
        jobRunConsumer,
        notificationConsumer,
        routeOptimizationConsumer,
      ].filter((consumer): consumer is RuntimeConsumer => consumer !== undefined),
      database,
      healthServer,
      provider: createCloseableGroup([
        provider,
        importPublisher,
        distributionPublisher,
        accessKeyPublisher,
        cteIssuancePublisher,
        mdfeIssuancePublisher,
        nfseIssuancePublisher,
        invitationDeliveryPublisher,
        passwordResetDeliveryPublisher,
        /**
         * ⚠️ Ela ficou **de fora** quando o trilho de anexo nasceu, e o efeito é o que o comentário
         * do roteirizador acima já descrevia: conexão de RabbitMQ aberta **mantém o processo vivo
         * depois do SIGTERM**. O dreno nunca termina, o orquestrador mata à força, e o teste de
         * desligamento estoura os 40s — que foi o que travou todo deploy da staging.
         *
         * Publisher novo entra aqui **e** no `catch` de boot abaixo. Esquecer um dos dois não quebra
         * nada visível até alguém pedir para o processo sair.
         */
        aggregateAttachmentPublisher,
        cargoPreviewPublisher,
        contractorProofExportPublisher,
        deliveryProofProcessingPublisher,
        contractorMailOutboundPublisher,
        contractorMailInboundPublisher,
        cargoLayoutPublisher,
        jobRunProvider,
        notificationProvider,
      ]),
    })
    runtimeShutdown.resolve(shutdown)
    if (config.cnhPicture === undefined) {
      safeLogInfo({ logger, message: 'cnh_picture_disabled', metadata: {} })
    }
    safeLogInfo({
      logger,
      message: 'worker_started',
      metadata: {
        environment: config.appEnv,
        foundationSyntheticConsumerEnabled: config.foundationSyntheticConsumerEnabled,
        port: healthServer.port,
      },
    })

    return { healthServer, shutdown }
  } catch (error: unknown) {
    await syntheticConsumer?.cancel().catch(() => undefined)
    await importConsumer?.cancel().catch(() => undefined)
    await distributionConsumer?.cancel().catch(() => undefined)
    await accessKeyConsumer?.cancel().catch(() => undefined)
    await cteIssuanceConsumer?.cancel().catch(() => undefined)
    await mdfeIssuanceConsumer?.cancel().catch(() => undefined)
    await nfseIssuanceConsumer?.cancel().catch(() => undefined)
    await contractorMailOutboundConsumer?.cancel().catch(() => undefined)
    await contractorMailOutboundRelayLoop?.close().catch(() => undefined)
    await contractorMailInboundConsumer?.cancel().catch(() => undefined)
    await contractorMailInboundRelayLoop?.close().catch(() => undefined)
    await routeOptimizationConsumer?.cancel().catch(() => undefined)
    await invitationDeliveryConsumer?.cancel().catch(() => undefined)
    await invitationDeliveryRelayLoop?.close().catch(() => undefined)
    await passwordResetDeliveryConsumer?.cancel().catch(() => undefined)
    await passwordResetDeliveryRelayLoop?.close().catch(() => undefined)
    await nfeXmlReceiptLoop?.close().catch(() => undefined)
    await jobRunConsumer?.cancel().catch(() => undefined)
    await canhotoOcrReader?.close().catch(() => undefined)
    await audioTranscriptionRuntime?.runner.close().catch(() => undefined)
    await relayLoop?.close().catch(() => undefined)
    await cteRelayLoop?.close().catch(() => undefined)
    await mdfeRelayLoop?.close().catch(() => undefined)
    await nfseRelayLoop?.close().catch(() => undefined)
    await aggregateAttachmentRelayLoop?.close().catch(() => undefined)
    await fleetDriverAttachmentRelayLoop?.close().catch(() => undefined)
    await cargoPreviewConsumer?.cancel().catch(() => undefined)
    await cargoPreviewRelayLoop?.close().catch(() => undefined)
    await contractorProofExportConsumer?.cancel().catch(() => undefined)
    await contractorProofExportRelayLoop?.close().catch(() => undefined)
    await contractorProofExportSweepLoop?.close().catch(() => undefined)
    await deliveryProofProcessingConsumer?.cancel().catch(() => undefined)
    await deliveryProofProcessingRelayLoop?.close().catch(() => undefined)
    await cargoLayoutRelayLoop?.close().catch(() => undefined)
    await healthServer?.stop().catch(() => undefined)
    await storageGateway.close().catch(() => undefined)
    await distributionPublisher?.close().catch(() => undefined)
    await accessKeyPublisher?.close().catch(() => undefined)
    await importPublisher?.close().catch(() => undefined)
    await cteIssuancePublisher?.close().catch(() => undefined)
    await mdfeIssuancePublisher?.close().catch(() => undefined)
    await nfseIssuancePublisher?.close().catch(() => undefined)
    await invitationDeliveryPublisher?.close().catch(() => undefined)
    await passwordResetDeliveryPublisher?.close().catch(() => undefined)
    await aggregateAttachmentPublisher?.close().catch(() => undefined)
    await cargoPreviewPublisher?.close().catch(() => undefined)
    await contractorProofExportPublisher?.close().catch(() => undefined)
    await deliveryProofProcessingPublisher?.close().catch(() => undefined)
    await contractorMailOutboundPublisher?.close().catch(() => undefined)
    await contractorMailInboundPublisher?.close().catch(() => undefined)
    await cargoLayoutPublisher?.close().catch(() => undefined)
    await routeOptimizationProvider?.close().catch(() => undefined)
    await notificationProvider?.close().catch(() => undefined)
    await jobRunProvider?.close().catch(() => undefined)
    await provider?.close().catch(() => undefined)
    await database.close().catch(() => undefined)
    // Sinal que chegou no meio do boot está esperando o desligamento existir. Ele não vai existir.
    runtimeShutdown.reject(error)
    // Worker que não sobe não tem consumidor para reportar a falha por ele.
    errorTracker.captureException(error)
    await errorTracker.flush()
    throw error
  }
}

export async function bootstrap(
  params: {
    readonly dependencies?: WorkerRuntimeDependencies
    readonly environment?: Record<string, string | undefined>
  } = {},
): Promise<Bun.Server<undefined>> {
  const runtime = await startWorkerRuntime(params)
  return runtime.healthServer as Bun.Server<undefined>
}

if (import.meta.main) {
  void bootstrap().catch((error: unknown) => {
    process.stderr.write(`worker_startup_failed ${describeStartupFailure(error)}\n`)
    process.exitCode = 1
  })
}

function createCloseableGroup(closeables: readonly { close(): Promise<void> }[]): {
  close(): Promise<void>
} {
  return {
    async close() {
      for (const closeable of closeables) {
        await closeable.close()
      }
    },
  }
}
