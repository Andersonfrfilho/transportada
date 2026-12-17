/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
export const API_SERVICE_NAME = 'api'
export const API_HOSTNAME = '0.0.0.0'
export const API_LIVE_PATH = '/health/live'
export const API_READY_PATH = '/health/ready'
export const API_AUTH_ME_PATH = '/auth/me'
export const API_BOOTSTRAP_FIRST_ADMIN_PATH = '/bootstrap/first-admin'
export const API_COMPANY_SETTINGS_PATH = '/company-settings'
export const API_COMPANY_SETTINGS_CNPJ_LOOKUP_PATH = '/company-settings/cnpj-info'
export const API_COMPANY_SETTINGS_LOGO_PATH = '/company-settings/logo'
export const API_COMPANY_SETTINGS_LANDING_PATH = '/company-settings/landing'
export const API_PUBLIC_LANDING_SETTINGS_PATH = '/public/landing-settings'
export const API_PUBLIC_LANDING_LOGO_PATH = '/public/landing-logo'
export const API_PUBLIC_CNPJ_INFO_PATH = '/public/cnpj-info'
export const API_PUBLIC_AGGREGATE_APPLICATIONS_PATH = '/public/aggregate-applications'
export const API_PUBLIC_AGGREGATE_ACCOUNTS_PATH = '/public/aggregate-accounts'
/** Anexo enviado antes do formulário: o rascunho existe sem candidatura até o submit amarrá-lo. */
export const API_PUBLIC_AGGREGATE_APPLICATION_ATTACHMENTS_PATH =
  '/public/aggregate-application-attachments'
export const API_AGGREGATE_DOCUMENTS_PATH = '/aggregate-documents'
export const API_AGGREGATE_APPLICATIONS_PATH = '/aggregate-applications'
/** Anexos de uma candidatura: o operador revisa um por um antes de decidir sobre ela. */
export const API_AGGREGATE_APPLICATION_ATTACHMENTS_PATH =
  '/aggregate-applications/:applicationId/attachments'
export const API_COMPANY_SETTINGS_SCHEDULED_DISTRIBUTION_PATH =
  '/company-settings/scheduled-distribution'
export const API_COMPANY_SETTINGS_DISTRIBUTION_CURSOR_PATH = '/company-settings/distribution-cursor'
export const API_COMPANY_SETTINGS_CARGO_PATH = '/company-settings/cargo'
/** Spec 152 D14: o interruptor por empresa da medida de caixa pela câmera, `settings.manage`. */
export const API_COMPANY_SETTINGS_CARGO_CAMERA_MEASUREMENT_PATH =
  '/company-settings/cargo/camera-measurement'
/** ADR-0057: a configuração do comprovante de entrega, geral e por CNPJ do destinatário. */
export const API_COMPANY_SETTINGS_DELIVERY_PROOF_PATH = '/company-settings/delivery-proof'
export const API_COMPANY_SETTINGS_DELIVERY_PROOF_OVERRIDES_PATH =
  '/company-settings/delivery-proof/overrides'
/** Spec 218 RF-C1/RF-C4: a mesma exceção, agora também por contratante (embarcador/emitente). */
export const API_COMPANY_SETTINGS_DELIVERY_PROOF_CONTRACTOR_OVERRIDES_PATH =
  '/company-settings/delivery-proof-contractor-overrides'
/**
 * Spec 218 RF-E1: a tela de verificação — comprovante e ocorrência efetivos para uma combinação de
 * contratante/destinatário, sem simular uma nota de verdade. `GET` só, `settings.manage`.
 */
export const API_COMPANY_SETTINGS_SETTINGS_RESOLUTION_PATH = '/company-settings/settings-resolution'
/** Spec 075: o fator de cubagem por espécie, irmão do peso padrão. */
export const API_COMPANY_SETTINGS_CARGO_VOLUME_PATH = '/company-settings/cargo-volume-factors'
export const API_COMPANY_SETTINGS_CONTACTS_PATH = '/company-settings/contacts'
export const API_COMPANY_SETTINGS_FUEL_PRICES_PATH = '/company-settings/fuel-prices'
/** Spec 095: o ajuste manual da tarifa de pedágio, por praça do catálogo do OSM. */
export const API_COMPANY_SETTINGS_TOLL_BOOTH_CHARGES_PATH = '/company-settings/toll-booth-charges'
export const API_COMPANY_SETTINGS_ENERGY_PATH = '/company-settings/energy'
/** Spec 126: regime federal e alíquotas de PIS/COFINS da empresa (`company_tax_settings`). */
export const API_COMPANY_SETTINGS_FEDERAL_TAXES_PATH = '/company-settings/federal-taxes'
/** Spec 143 D3: o valor geral de diária que a empresa paga sem valor combinado com o motorista. */
export const API_COMPANY_SETTINGS_DRIVER_ALLOWANCE_PATH = '/company-settings/driver-allowance'
export const API_COMPANY_SETTINGS_LOCATION_RETENTION_PATH = '/company-settings/location-retention'
export const API_COMPANY_SETTINGS_LOCATION_RETENTION_IMPACT_PATH =
  '/company-settings/location-retention/impact'
/** Spec 264 RF17: a empresa liga ou desliga a transcrição dos áudios das conversas por assunto. */
export const API_COMPANY_SETTINGS_AUDIO_TRANSCRIPTION_PATH = '/company-settings/audio-transcription'
/** Spec 354 B4: o que o portal do contratante oferece na empresa (assistente, recomendações, cobertura). */
export const API_COMPANY_SETTINGS_CONTRACTOR_PORTAL_PATH = '/company-settings/contractor-portal'
/** Spec 345: o provedor da NFS-e da empresa (`nacional` ou `nota_rp`), com a prontidão para emitir. */
export const API_COMPANY_SETTINGS_NFSE_PROVIDER_PATH = '/company-settings/nfse-provider'
/** Spec 322: a empresa liga ou desliga o e-mail do aviso da ocorrência que o motorista registra. */
export const API_COMPANY_SETTINGS_DRIVER_OCCURRENCE_EMAIL_PATH =
  '/company-settings/driver-occurrence-email'
/** Spec 325: contas fixas e variáveis da empresa (`expenses.read` lê, `expenses.manage` escreve). */
export const API_EXPENSES_PATH = '/expenses'
export const API_EXPENSE_CATEGORIES_PATH = '/expense-categories'
/** Spec 328: pessoas oferecidas em "quem causou a conta" (frota ativa e usuários do escritório). */
export const API_EXPENSE_PEOPLE_PATH = '/expense-people'
export const API_EXPENSE_SUBTYPES_PATH = '/expense-subtypes'
export const API_EXPENSE_OCCURRENCES_PATH = '/expense-occurrences'
export const API_EXPENSE_RESULT_PATH = '/expense-result'
export const API_EXPENSE_RESULT_EXPORT_PATH = '/expense-result/export'
export const API_EXPENSE_UNIT_COSTS_PATH = '/expense-unit-costs'
export const API_EXPENSE_ALLOCATION_SETTINGS_PATH = '/expense-allocation-settings'
export const API_EXPENSE_FORECAST_PATH = '/expense-forecast'
export const API_EXPENSE_OUT_OF_PATTERN_SETTINGS_PATH = '/expense-out-of-pattern-settings'
/** Spec 169 RF1: cadastro de espécie de lançamento (gasto/receita), por empresa. */
export const API_COMPANY_SETTINGS_ENTRY_KINDS_PATH = '/company-settings/entry-kinds'
/** Spec 149: a diária geral do ajudante — a própria da ficha do motorista vence quando existe. */
/** Spec 285: a automação do fluxo semanal de um contratante (interruptor, destinatários, prazo da fatura). */
export const API_CONTRACTOR_AUTOMATIONS_PATH = '/contractor-automations'
export const API_COMPANY_CREW_SETTINGS_PATH = '/company-crew-settings'
export const API_DIGITAL_CERTIFICATES_PATH = '/digital-certificates'
export const API_FREIGHT_RULES_PATH = '/freight-rules'
export const API_FREIGHT_CALCULATIONS_PATH = '/freight-calculations'
export const API_FREIGHT_REGIONS_PATH = '/freight-regions'
/** Orçamento de frete pelo custo da viagem (spec 326): parâmetros da empresa e cálculo sem gravar. */
export const API_FREIGHT_QUOTE_SETTINGS_PATH = '/freight-quote/settings'
export const API_FREIGHT_QUOTES_PATH = '/freight-quotes'
export const API_FREIGHT_QUOTES_BY_ADDRESS_PATH = '/freight-quotes/by-address'
/** Spec 339: o escritório decide; o portal pede por `/client/me/pickup-requests`. */
export const API_PICKUP_REQUESTS_PATH = '/pickup-requests'
export const API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH = '/client/me/delivery-proof-exports'
export const API_CLIENT_PROOF_EXPORT_FILTERS_PATH = '/client/me/proof-export-filters'
export const API_CONTRACTOR_PORTAL_PROOF_EXPORTS_PATH = '/contractor-portal/proof-exports'
/** Spec 354 A1/A4: o assistente do portal pergunta e lê as próprias perguntas por aqui. */
export const API_CLIENT_ASSISTANT_QUESTIONS_PATH = '/client/me/assistant/questions'
/** Spec 354 A5: a fila de perguntas do portal, do lado da equipe (`portal-questions.answer`). */
export const API_CONTRACTOR_PORTAL_ASSISTANT_QUESTIONS_PATH =
  '/contractor-portal/assistant-questions'
export const API_CLIENT_PICKUP_REQUESTS_PATH = '/client/me/pickup-requests'
/** Spec 060: o cliente que tem hora e tem preço, e o embarcador que paga o repasse. */
export const API_DELIVERY_CLIENTS_PATH = '/delivery-clients'
export const API_CONTRACTORS_PATH = '/contractors'
/** Spec 316: vendedor da contratante, ligação às contratantes e carteira de clientes. */
export const API_SALESPEOPLE_PATH = '/salespeople'
/** Spec 150 T301 (spec 143 T013): a lista de contatos de e-mail da contratante. */
export const API_CONTRACTOR_CONTACTS_PATH = '/contractors/:id/contacts'
export const API_CONTRACTOR_CONTACT_PATH = '/contractors/:id/contacts/:contactId'
/** Spec 267: os responsáveis por ocorrências que vão em cópia no e-mail da contratante (empresa e contratante). */
export const API_COMPANY_OCCURRENCE_WATCHERS_PATH = '/company-settings/occurrence-watchers'
export const API_COMPANY_OCCURRENCE_WATCHER_CANDIDATES_PATH =
  '/company-settings/occurrence-watchers/candidates'
export const API_COMPANY_OCCURRENCE_WATCHER_PATH = '/company-settings/occurrence-watchers/:userId'
export const API_CONTRACTOR_OCCURRENCE_WATCHERS_PATH = '/contractors/:id/occurrence-watchers'
export const API_CONTRACTOR_OCCURRENCE_WATCHER_PATH = '/contractors/:id/occurrence-watchers/:userId'
/** Spec 237 (ADR-0094): as regras de recebimento do contratante, como dado. */
export const API_CONTRACTOR_RECEIVING_PROFILE_PATH = '/contractors/:id/receiving-profile'
export const API_CONTRACTOR_RECEIVING_PROFILES_PATH = '/contractor-receiving-profiles'
/** Spec 318: o canal do aviso de ocorrência da contratante (e-mail ou grupo de WhatsApp). */
export const API_CONTRACTOR_OCCURRENCE_CHANNEL_PATH = '/contractors/:id/occurrence-channel'
export const API_CONTRACTOR_OCCURRENCE_CHANNEL_TEST_PATH =
  '/contractors/:id/occurrence-channel/test'
export const API_CONTRACTOR_OCCURRENCE_CHANNEL_GROUPS_PATH =
  '/contractor-occurrence-channels/whatsapp-groups'
/** Spec 355 T5.2: de onde veio o lote de CT-e ou a fatura (pedido pelo grupo do WhatsApp). */
export const API_WHATSAPP_COMMAND_ORIGINS_PATH = '/whatsapp-command-origins'
/** Spec 355 T2: o grupo de WhatsApp do escritório (cadastro em Configurações, `settings.manage`). */
export const API_OFFICE_WHATSAPP_GROUPS_PATH = '/office-whatsapp-groups'
export const API_OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH = '/office-whatsapp-groups/available'
export const API_OFFICE_WHATSAPP_GROUP_PATH = '/office-whatsapp-groups/:id'
/** Spec 237 T4.6b (ADR-0094 §10): a entrada da prévia por e-mail encaminhado, no perfil do contratante. */
export const API_CONTRACTOR_PREVIEW_EMAIL_PATH = '/contractors/:id/receiving-profile/preview-email'
export const API_CONTRACTOR_INBOUND_TOKEN_PATH = '/contractors/:id/receiving-profile/inbound-token'
export const API_CONTRACTOR_EMAIL_INTAKES_PATH = '/contractors/:id/receiving-profile/email-intakes'
/** Spec 237 Fase 2: a chegada da carga e a primeira separação, antes da viagem (ADR-0094 §6). */
export const API_CARGO_ARRIVALS_PATH = '/cargo-arrivals'
export const API_CARGO_ARRIVAL_AVAILABLE_DOCUMENTS_PATH = '/cargo-arrivals/available-documents'
export const API_CARGO_ARRIVAL_PATH = '/cargo-arrivals/:id'
export const API_CARGO_ARRIVAL_DOCUMENT_RECEIVE_PATH =
  '/cargo-arrivals/:id/documents/:documentId/receive'
export const API_CARGO_ARRIVAL_DOCUMENT_SEPARATE_PATH =
  '/cargo-arrivals/:id/documents/:documentId/separate'
export const API_CARGO_ARRIVAL_BATCH_STATUS_PATH = '/cargo-arrivals/:id/documents/batch-status'
export const API_CARGO_ARRIVAL_ROUTE_ASSIGNMENT_PATH = '/cargo-arrivals/:id/route-assignment'
export const API_CARGO_ARRIVAL_CLOSE_PATH = '/cargo-arrivals/:id/close'
/** Spec 237 Fase 3: a avaria sem viagem e a marcação "devolver ao contratante" (ADR-0094 §9). */
export const API_CARGO_ARRIVAL_OCCURRENCE_TYPES_PATH = '/cargo-arrivals/occurrence-types'
export const API_CARGO_ARRIVAL_OCCURRENCES_PATH = '/cargo-arrivals/:id/occurrences'
export const API_CARGO_ARRIVAL_DOCUMENT_OCCURRENCES_PATH =
  '/cargo-arrivals/:id/documents/:documentId/occurrences'
export const API_CARGO_ARRIVAL_DOCUMENT_PRODUCTS_PATH =
  '/cargo-arrivals/:id/documents/:documentId/products'
export const API_CARGO_ARRIVAL_DOCUMENT_RETURN_MARK_PATH =
  '/cargo-arrivals/:id/documents/:documentId/return-mark'
export const API_CARGO_ARRIVAL_DOCUMENT_RETURN_UNMARK_PATH =
  '/cargo-arrivals/:id/documents/:documentId/return-unmark'
export const API_CARGO_ARRIVAL_DOCUMENT_RETURN_COMPLETE_PATH =
  '/cargo-arrivals/:id/documents/:documentId/return-complete'
export const API_CARGO_PREVIEWS_PATH = '/cargo-previews'
export const API_CARGO_PREVIEW_PATH = '/cargo-previews/:id'
export const API_CARGO_PREVIEW_TRIP_DRAFTS_PATH = '/cargo-previews/:id/trip-drafts'
export const API_CARGO_PREVIEW_ITEM_CONFIRM_PATH = '/cargo-previews/:id/items/:itemId/confirm'
export const API_CARGO_PREVIEW_ITEM_UNLINK_PATH = '/cargo-previews/:id/items/:itemId/unlink'
export const API_CARGO_PREVIEW_ITEM_LINK_PATH = '/cargo-previews/:id/items/:itemId/link'
export const API_CARGO_PREVIEW_PROPOSE_ARRIVAL_PATH = '/cargo-previews/:id/propose-arrival'
/** Spec 143 (ADR-0063): a chave do Resend, o segredo do webhook e o remetente, por empresa. */
export const API_CONTRACTOR_MAIL_SETTINGS_PATH = '/contractor-mail-settings'
export const API_CONTRACTOR_MAIL_SETTINGS_CHECKS_PATH = '/contractor-mail-settings/checks'
export const API_CONTRACTOR_MAIL_TEST_EMAIL_PATH = '/contractor-mail-settings/test-email'
/**
 * Spec 143 T010 (RF11): a terceira superfície anônima, e a primeira assinada — o `webhookId` opaco
 * acha a configuração da empresa, e a assinatura Svix é conferida contra o segredo dela.
 */
export const API_PUBLIC_INBOUND_EMAILS_PATH = '/public/inbound-emails/:webhookId'
export const API_MUNICIPAL_HOLIDAYS_PATH = '/municipal-holidays'
/** Spec 238 T1.3: a regra "todo ano" (o aniversário da cidade incluído), o feriado do estado e o sábado. */
export const API_MUNICIPAL_HOLIDAY_RULES_PATH = '/municipal-holiday-rules'
export const API_MUNICIPAL_HOLIDAY_RULES_MATERIALIZATIONS_PATH =
  '/municipal-holiday-rules/materializations'
export const API_STATE_HOLIDAYS_PATH = '/state-holidays'
export const API_COMPANY_SETTINGS_BUSINESS_CALENDAR_PATH = '/company-settings/business-calendar'
/** Spec 252 T4.1: a gestão da importação de feriados da FeriadosAPI (status, cidades, supressões). */
/** Spec 252 T4.2: a consulta da montagem — quais dos dias pedidos fecham por feriado, por cidade. */
export const API_BUSINESS_CALENDAR_DAY_CHECKS_PATH = '/business-calendar/day-checks'
export const API_HOLIDAY_IMPORTS_PATH = '/holiday-imports'
export const API_HOLIDAY_IMPORT_STATUS_PATH = `${API_HOLIDAY_IMPORTS_PATH}/status`
export const API_HOLIDAY_IMPORT_CITIES_PATH = `${API_HOLIDAY_IMPORTS_PATH}/cities`
export const API_HOLIDAY_IMPORT_SUPPRESSIONS_PATH = `${API_HOLIDAY_IMPORTS_PATH}/suppressions`
/** Spec 262 (ADR-0102): a chave da FeriadosAPI e o orçamento mensal, da INSTALAÇÃO; o liga/desliga é da empresa. */
export const API_HOLIDAY_PROVIDER_SETTINGS_PATH = `${API_HOLIDAY_IMPORTS_PATH}/provider-settings`
export const API_HOLIDAY_PROVIDER_SETTINGS_TOKEN_PATH = `${API_HOLIDAY_PROVIDER_SETTINGS_PATH}/token`
export const API_COMPANY_SETTINGS_HOLIDAY_IMPORT_PATH = '/company-settings/holiday-import'
/**
 * Trocar e remover a chave gastam o mesmo balde: 10 escritas por hora, no Postgres, por empresa + usuário
 * (`companyId:userId`). ⚠️ NÃO é um teto global da instalação: a chave é da instalação, mas cada administrador de
 * cada empresa tem o próprio balde.
 */
export const HOLIDAY_PROVIDER_SETTINGS_RATE_LIMIT = {
  maxRequests: 10,
  scope: 'holiday-provider-settings',
  windowSeconds: 3_600,
} as const
export const API_DELIVERY_CHARGES_PATH = '/delivery-charges'
export const API_EXTRA_CHARGE_BATCHES_PATH = '/extra-charge-batches'
export const API_OCCURRENCE_CHARGES_REPORT_PATH = '/occurrence-charges/report'
/** Spec 061 D5: o acumulado dos resultados congelados, por período, veículo ou motorista. */
export const API_FINANCIAL_RESULTS_PATH = '/financial-results'
/**
 * ADR-0048 §7: a segunda superfície anônima do produto, ao lado do postback da NFS-e. Ela serve
 * **um** lote, identificado por token opaco — e é por isso que o caminho vive fora do roteador
 * autenticado.
 */
export const API_PUBLIC_EXTRA_CHARGE_BATCHES_PATH = '/public/extra-charge-batches/:token'
/** Spec 154 RF1: o catálogo de praças inteiro, com busca e paginação — nunca só as vistas. */
export const API_TOLL_BOOTHS_PATH = '/toll-booths'
/** Spec 154 RF3/RF3b: registro do extrato versionado no bucket (D10), `settings.manage`. */
export const API_TOLL_BOOTH_EXTRACTS_PATH = '/toll-booths/extracts'
export const API_TOLL_BOOTH_RELOAD_PATH = '/toll-booths/reload'
export const API_FLEET_VEHICLES_PATH = '/fleet/vehicles'
export const API_FLEET_DRIVERS_PATH = '/fleet/drivers'
/** Spec 159 RF10: a nota do motorista e as penalidades vigentes, `fleet.read` como a listagem. */
export const API_FLEET_DRIVER_ACCESS_REPORT_PATH = `${API_FLEET_DRIVERS_PATH}/access-report`
export const API_FLEET_DRIVER_ACCESS_PATH = `${API_FLEET_DRIVERS_PATH}/:id/access`
export const API_FLEET_DRIVER_SCORE_PATH = `${API_FLEET_DRIVERS_PATH}/:id/score`
/** Spec 292 T1: o grupo de WhatsApp da ficha (GET `fleet.read`; PUT/DELETE `fleet.manage`) e a lista de grupos do Evolution. */
export const API_FLEET_DRIVER_WHATSAPP_GROUP_PATH = `${API_FLEET_DRIVERS_PATH}/:id/whatsapp-group`
export const API_FLEET_WHATSAPP_GROUPS_PATH = '/fleet/whatsapp-groups'
/** Spec 091 R2: o documento do motorista. Anexar e remover é `fleet.manage`; o conteúdo, `fleet.reveal`. */
export const API_FLEET_DRIVER_ATTACHMENTS_PATH = `${API_FLEET_DRIVERS_PATH}/:id/attachments`
export const API_FLEET_DRIVER_ATTACHMENT_PATH = `${API_FLEET_DRIVER_ATTACHMENTS_PATH}/:attachmentId`
export const API_FLEET_DRIVER_ATTACHMENT_CONTENT_PATH = `${API_FLEET_DRIVER_ATTACHMENT_PATH}/content`
export const API_FLEET_DRIVER_ATTACHMENT_SUGGESTION_PATH = `${API_FLEET_DRIVER_ATTACHMENT_PATH}/suggestion`
/** Spec 295 Fase 4: só o robô do worker (`driver.cnh-picture`) entrega o rosto extraído da CNH. */
export const API_FLEET_DRIVER_ATTACHMENT_CNH_PICTURE_PATH =
  '/fleet/driver-attachments/:attachmentId/cnh-picture'
export const API_FLEET_DRIVER_VEHICLES_PATH = '/fleet/driver-vehicles'
export const API_FLEET_CAPABILITIES_PATH = '/fleet/capabilities'
export const API_FLEET_VEHICLE_CATALOG_BRANDS_PATH = '/fleet/vehicle-catalog/brands'
export const API_FLEET_VEHICLE_CATALOG_MODELS_PATH = '/fleet/vehicle-catalog/models'
/**
 * Spec 093: o catálogo de referência de baú por tipo, que alimenta a sugestão do cadastro. Fica sob
 * `/fleet` como o catálogo FIPE ao lado — quem cadastra veículo já tem `fleet.read`.
 */
export const API_FLEET_VEHICLE_REFERENCES_PATH = '/fleet/vehicle-references'
/** Spec 147 D2/RF9: o que o cadastro ainda deve. Genérica — hoje só a carroceria de `fleet.read`. */
export const API_PENDING_ITEMS_PATH = '/pending-items'
export const API_DRIVER_STOP_REMINDERS_PATH = '/driver-stop-reminders'
export const API_DRIVER_STOP_REMINDERS_RECONCILIATION_PATH = `${API_DRIVER_STOP_REMINDERS_PATH}/reconciliation`
/** Spec 299 T4.2 (RF19): a configuração da cobrança do motorista, por empresa. */
export const API_DRIVER_STOP_REMINDER_SETTINGS_PATH = '/settings/driver-stop-reminders'
/** Não é rota de frota: os três formulários com campo de CEP — motorista, empresa e MDF-e — a usam. */
export const API_POSTAL_CODES_PATH = '/postal-codes'
export const API_ADDRESS_REPORT_PATH = '/address-report'
/** Spec 294 T3.2: o escritório decide o ponto da chegada que o motorista sugeriu. */
export const API_ADDRESS_CORRECTION_SUGGESTION_APPLY_PATH =
  '/address-correction-suggestions/:suggestionId/apply'
export const API_ADDRESS_CORRECTION_SUGGESTION_DISMISS_PATH =
  '/address-correction-suggestions/:suggestionId/dismiss'
/** Spec 348 T4c: o escritório decide o pedido de alteração de endereço que a contratante fez no portal. */
export const API_CONTRACTOR_ADDRESS_CHANGE_CONFIRM_PATH =
  '/contractor-address-change-requests/:requestId/confirm'
export const API_CONTRACTOR_ADDRESS_CHANGE_REFUSE_PATH =
  '/contractor-address-change-requests/:requestId/refuse'
/** Spec 150: o pedido de correção de endereço à contratante. */
export const API_ADDRESS_CORRECTION_REQUESTS_PATH = '/address-correction-requests'
/** Spec 150 T304: o envio do e-mail de correção, completo ou unitário. */
export const API_ADDRESS_CORRECTION_REQUESTS_MAIL_PATH = '/address-correction-requests/mail'
/**
 * Spec 150 T406: o balde único de toda rota que dispara e-mail à contratante — o envio de correção
 * e o e-mail de teste gastam o mesmo teto.
 */
export const CONTRACTOR_MAIL_RATE_LIMIT_SCOPE = 'contractor-mail'
/**
 * Revisão final (item de segurança B3): resolve a contratante e os contatos ativos dela a partir
 * do CNPJ do corpo — nunca do caminho da URL, e nunca mais via `GET /contractors/by-tax-id/:taxId`.
 */
export const API_ADDRESS_CORRECTION_REQUESTS_RECIPIENTS_PATH =
  '/address-correction-requests/recipients'
/** Spec 286 (RF6): o estado e a prévia do modelo do e-mail de correção, que mora no módulo de notificação. */
export const API_ADDRESS_CORRECTION_REQUESTS_MAIL_TEMPLATE_PATH =
  '/address-correction-requests/mail-template'
export const API_MDFE_MANIFESTS_PATH = '/mdfe-manifests'
export const API_MDFE_MANIFESTS_PREVIEW_PATH = '/mdfe-manifests/preview'
export const API_TRIPS_PATH = '/trips'
/**
 * ADR-0045 §2: a árvore do campo não leva id de viagem. O servidor resolve qual é a do motorista, e
 * quem não escolhe não enumera.
 */
export const API_ME_TRIPS_PATH = '/me/trips'
export const API_ME_CURRENT_TRIP_PATH = '/me/trips/current'
/** ADR-0050 §5: o consentimento é do motorista, e mora fora da viagem — ele vale para todas. */
export const API_ME_CLIENT_DIAGNOSTICS_PATH = '/me/client-diagnostics'
export const API_ME_LOCATION_CONSENT_PATH = '/me/location-consent'
export const API_ME_WHATSAPP_PHONE_PATH = '/me/whatsapp-phone'
export const API_ME_PICTURE_PATH = '/me/picture'

/**
 * ADR-0050 §4: o portal do contratante fala por `/client/me/*`, e nenhuma dessas rotas recebe id de
 * viagem, de nota ou de contratante — o servidor resolve pelos documentos amarrados à conta.
 */
/** Spec 062: a credencial do WhatsApp mora perto do efeito — a aba de configuração da empresa. */
export const API_WHATSAPP_CHANNEL_PATH = '/company-settings/whatsapp-channel'
/** Spec 281 T4: o Evolution (WhatsApp gratuito) ao lado do canal da Meta; o QR e o estado ficam sob a mesma aba. */
export const API_WHATSAPP_EVOLUTION_PATH = '/company-settings/whatsapp-evolution'
export const API_WHATSAPP_EVOLUTION_CONNECTION_PATH =
  '/company-settings/whatsapp-evolution/connection'
export const API_WHATSAPP_EVOLUTION_DISCONNECT_PATH =
  '/company-settings/whatsapp-evolution/disconnect'
export const API_WHATSAPP_EVOLUTION_REVEAL_PATH =
  '/company-settings/whatsapp-evolution/connection/reveal'
export const API_WHATSAPP_EVOLUTION_QR_PATH = '/company-settings/whatsapp-evolution/qr'
export const API_WHATSAPP_EVOLUTION_PROVISION_PATH =
  '/company-settings/whatsapp-evolution/provision'
/** Spec 281 T6: aponta (de novo) o webhook da instância para a API; o segredo nunca volta na resposta. */
export const API_WHATSAPP_EVOLUTION_WEBHOOK_PATH = '/company-settings/whatsapp-evolution/webhook'
/** Spec 281 T6 (RF4): a entrega do Evolution, uma URL por empresa pelo `webhookId` opaco. */
export const API_PUBLIC_WHATSAPP_EVOLUTION_WEBHOOK_PATH = '/public/whatsapp-evolution/:webhookId'
/** Spec 319 T5: a caixa de conversas do WhatsApp (módulo próprio, separado de ocorrências). */
export const API_WHATSAPP_INBOX_CHATS_PATH = '/whatsapp-inbox/chats'
export const API_WHATSAPP_INBOX_CHAT_MESSAGES_PATH = '/whatsapp-inbox/chats/:id/messages'
export const API_WHATSAPP_INBOX_CHAT_MESSAGE_RETRY_PATH =
  '/whatsapp-inbox/chats/:id/messages/:messageId/retry'
export const API_WHATSAPP_INBOX_CHAT_TAKE_OVER_PATH = '/whatsapp-inbox/chats/:id/take-over'
export const API_WHATSAPP_INBOX_CHAT_RELEASE_PATH = '/whatsapp-inbox/chats/:id/release'
export const API_WHATSAPP_INBOX_CHAT_READ_PATH = '/whatsapp-inbox/chats/:id/read'
export const API_CLIENT_DELIVERIES_PATH = '/client/me/deliveries'
/** Spec 348 T10 (D26): o perfil da conta do portal — só leitura, sem parâmetro. */
export const API_CLIENT_PROFILE_PATH = '/client/me/profile'
export const API_CLIENT_SUPPORT_PATH = '/client/me/support'
export const API_CLIENT_EXTRA_CHARGE_BATCHES_PATH = '/client/me/extra-charge-batches'
/** Spec 164 T9: a tratativa que chegou ao contratante — no molde das duas rotas acima. */
export const API_CLIENT_OCCURRENCES_PATH = '/client/me/occurrences'
/** Spec 183 T651 (RF21): a conversa da contratante pelo portal, nomeada pela `public_ref`. */
export const API_CLIENT_OCCURRENCE_CONVERSATIONS_PATH = '/client/me/occurrence-conversations'
/** Spec 348 D21: o que a conta do portal pode fazer além de consultar — a tela só esconde o que o servidor recusa. */
export const API_CLIENT_PERMISSIONS_PATH = '/client/me/permissions'
export const API_CTE_BATCHES_PATH = '/cte-batches'
export const API_CTE_BATCH_ITEMS_PATH = '/cte-batch-items'
export const API_CTE_BATCH_ITEMS_SUMMARY_PATH = '/cte-batch-items/summary'
export const API_CTE_EMISSION_PROFILES_PATH = '/cte-emission-profiles'
export const API_NFSE_EMISSION_PROFILES_PATH = '/nfse-emission-profiles'
export const API_NFSE_PROVIDER_CREDENTIALS_PATH = '/nfse-provider-credentials'
export const API_NFSE_SERVICE_INVOICES_PATH = '/nfse-service-invoices'
export const API_BILLING_ELIGIBLE_CTES_PATH = '/billing/eligible-ctes'
export const API_BILLING_INVOICES_PATH = '/billing/invoices'
export const API_BILLING_INVOICE_PREVIEW_PATH = '/billing/invoices/preview'
export const API_OPERATIONS_SUMMARY_PATH = '/operations/summary'
export const API_OPERATIONS_TIMELINE_PATH = '/operations/timeline'
export const API_OPERATIONS_JOBS_PATH = '/operations/jobs'
/** Spec 290: o quadro de mensagens enviadas (contagens por canal e categoria). */
export const API_OPERATIONS_SENT_MESSAGES_PATH = '/operations/sent-messages'
/** Spec 072: o botão que o schema já previa — `origin: 'manual'` e o `409` do índice único. */
export const API_OPERATIONS_JOB_RUN_PATH = '/operations/jobs/:job/run'
/** Spec 161 T21: o relógio de cada rotina — habilitada ou não, e quem desligou. */
export const API_OPERATIONS_JOB_SCHEDULES_PATH = '/operations/job-schedules'
export const API_OPERATIONS_JOB_PAUSE_PATH = '/operations/jobs/:job/pause'
export const API_OPERATIONS_JOB_RESUME_PATH = '/operations/jobs/:job/resume'
export const API_AUDIT_EVENTS_PATH = '/audit/events'
export const API_NFE_IMPORTS_PATH = '/nfe-imports'
export const API_NFE_IMPORTS_XML_PATH = '/nfe-imports/xml'
export const API_NFE_IMPORTS_DISTRIBUTION_PATH = '/nfe-imports/distribution'
/** Spec 301: os envios de XML por e-mail e WhatsApp, com o desfecho de cada um. */
export const API_NFE_XML_RECEIPTS_PATH = '/nfe-xml-receipts'
/** Spec 313: domínios de e-mail liberados a enviar XML, de um contratante. */
export const API_NFE_XML_ALLOWED_DOMAINS_PATH = '/nfe-xml-allowed-domains'
export const API_NFE_ACCESS_KEY_LOOKUPS_PATH = '/nfe-access-key-lookups'
export const API_NFE_DOCUMENTS_PATH = '/nfe-documents'
export const API_NFE_DOCUMENT_ACCESS_KEY_CHECKS_PATH = '/nfe-documents/access-key-checks'
export const API_VIEW_PREFERENCES_PATH = '/view-preferences'
export const API_COMPANY_USERS_PATH = '/company-users'
/** Primeira etapa do login: resolve o identificador digitado no login que o provedor conhece. */
export const API_LOGIN_HINTS_PATH = '/login-hints'
export const API_LOGIN_CHALLENGES_PATH = '/login-challenges'
export const API_USER_ACTIVATION_PATH = '/user-activation'
export const API_PASSWORD_RESETS_PATH = '/password-resets'
export const API_PASSWORD_RESET_CONFIRM_PATH = '/password-resets/confirm'
/** Rota anônima: o segmento é segredo, e por isso o caminho fica fora da allowlist de log. */
export const API_PUBLIC_NFSE_CALLBACKS_PATH = '/public/nfse-callbacks/:token'
/**
 * Rota anônima do webhook da Meta: um endereço só para a instalação inteira. A empresa é descoberta
 * pelo `phone_number_id` do corpo **assinado**, nunca por um segmento de caminho — um id de empresa
 * na URL seria enumerável e não provaria nada, já que a assinatura é o que autentica.
 */
export const API_PUBLIC_WHATSAPP_WEBHOOK_PATH = '/public/whatsapp/webhook'
export const CORRELATION_ID_HEADER = 'x-correlation-id'
export const JSON_CONTENT_TYPE = 'application/json; charset=utf-8'
export const HTTP_GET_METHOD = 'GET'
export const HTTP_OPTIONS_METHOD = 'OPTIONS'
export const CORS_ALLOW_HEADERS = 'Authorization'
export const CORS_MAX_AGE_SECONDS = 300
/** `Date` (relógio do motorista), `Retry-After` (o 429 do painel) e `Content-Disposition` (nome do download) não são legíveis entre origens. */
/** Quem pôs a foto de perfil (`cnh|self|admin`); o app do motorista lê para a nota da CNH (spec 295). */
export const PICTURE_ORIGIN_HEADER = 'x-picture-origin'
export const CORS_EXPOSE_HEADERS = 'Date, Retry-After, Content-Disposition, X-Picture-Origin'
export const APPLICATION_MAX_REQUEST_BODY_SIZE_BYTES = 1_048_576
/**
 * Teto do corpo das demais rotas no servidor (`Bun.serve`) — o que vale para toda rota que não tem teto
 * próprio. O do `Bun.serve` de fato é `SERVER_REQUEST_BODY_CEILING_BYTES` (o maior de todos os tetos por
 * rota); o corpo de cada rota é cobrado por `resolveRequestBodyLimits`, nunca só pelo servidor.
 */
export const SERVER_MAX_REQUEST_BODY_SIZE_BYTES = 2_097_152
/**
 * Spec 265 RF1: o corpo da rota `POST /me/trips/current/documents/:documentId/proof` — a única que passa
 * de 1 MiB, porque o original da câmera (3-5 MB, até 12 MiB) sobe inteiro quando a redução no aparelho
 * estourou o orçamento. 12 MiB de arquivo (`PROOF_ORIGINAL_MAX_BYTES`) + 128 KiB de miniatura + 128 KiB
 * de campos e fronteiras do multipart: acima disto o 413 vem antes da rota; entre o arquivo e este teto
 * o caso de uso responde 422 `TOO_LARGE` com o código que a tela sabe explicar.
 */
export const PROOF_ORIGINAL_MAX_REQUEST_BODY_SIZE_BYTES = 12 * 1_048_576 + 256 * 1_024
/**
 * Janela ociosa do stream (SSE), não da requisição comum: o heartbeat do módulo de notificações bate
 * a cada 25s, e a conexão precisa sobreviver ao silêncio entre duas batidas.
 */
export const IDLE_TIMEOUT_SECONDS = 60
export const REQUEST_TIMEOUT_SECONDS = 10
export const SSE_CONTENT_TYPE = 'text/event-stream'
export const CORRELATION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/
export const INVALID_LOG_PATHNAME = '<invalid>'
export const UNMATCHED_LOG_PATHNAME = '<unmatched>'
/**
 * Segmento dinâmico de rota (`:vehicleId`). O roteador o usa para casar a requisição, e o log de
 * acesso para nomear a rota que respondeu — duas leituras do mesmo padrão têm de ser uma só, ou o
 * log passa a dizer `<unmatched>` para caminho que o roteador serviu.
 */
export const PATH_PARAMETER_SEGMENT_PATTERN = /^:[A-Za-z][A-Za-z0-9]*$/

export const HTTP_ERROR = {
  internal: {
    code: 'INTERNAL_ERROR',
    message: 'Internal server error',
    status: 500,
  },
  invalidRequest: {
    code: 'INVALID_REQUEST',
    message: 'Invalid request',
    status: 400,
  },
  unauthenticated: {
    code: 'UNAUTHENTICATED',
    message: 'Authentication required',
    status: 401,
  },
  forbidden: {
    code: 'FORBIDDEN',
    message: 'Access denied',
    status: 403,
  },
  methodNotAllowed: {
    code: 'METHOD_NOT_ALLOWED',
    message: 'Method not allowed',
    status: 405,
  },
  payloadTooLarge: {
    code: 'PAYLOAD_TOO_LARGE',
    message: 'Request body too large',
    status: 413,
  },
  notFound: {
    code: 'NOT_FOUND',
    message: 'Resource not found',
    status: 404,
  },
  requestAborted: {
    code: 'REQUEST_ABORTED',
    message: 'Request aborted',
    status: 499,
  },
  tooManyRequests: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Too many requests',
    status: 429,
  },
  /** Spec 137: o banco não entregou conexão nem consulta no prazo. */
  databaseUnavailable: {
    code: 'DATABASE_UNAVAILABLE',
    message: 'Database unavailable',
    status: 503,
  },
  /** Spec 154 T402: o `ObjectStorageError(unavailable)` do provider vale para toda rota de storage. */
  storageUnavailable: {
    code: 'STORAGE_UNAVAILABLE',
    message: 'Object storage unavailable',
    status: 503,
  },
} as const
