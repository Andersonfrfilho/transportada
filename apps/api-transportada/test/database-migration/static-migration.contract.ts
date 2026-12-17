import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { VEHICLE_COLORS } from '../../src/database/fleet.schema.js'
import {
  DESTRUCTIVE_MIGRATION_PATTERN,
  FISCAL_TABLES,
  IDENTITY_TABLES,
  INVITATION_TABLES,
  NFSE_TABLES,
  listMigrationDirectories,
  migrationsDirectory,
} from './support.js'

/** Só os comandos: o cabeçalho explica o lock citando `CREATE INDEX`/`DROP INDEX`, e posição em comentário não prova ordem. */
const stripSqlComments = (sqlText: string): string =>
  sqlText
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')

const PRESERVED_MIGRATION_HASHES = {
  '20260718224814_baseline/migration.sql':
    '49a0fa6e06db91f39903f070ad7a4ae2760463f8710ee67ee5848275d3ed7d53',
  '20260718224814_baseline/snapshot.json':
    'b7608eaa4a1ca9ddee5a5f7cc8f855a6ce1d825057eb1997f004b6f2dc4bb781',
  '20260719025322_tenant_identity/migration.sql':
    '7b8308162d50faf727dae4ca8e8bbcb3d60ec36a4b5401f6ef5efe096df012c2',
  '20260719025322_tenant_identity/rollback.sql':
    '428b9a2cd60c62f6ec31d11feb0d19da3aad0d6f9f40f310580689d28b858fbc',
  '20260719025322_tenant_identity/snapshot.json':
    'a355fadb6096062f8839f4456e44a6c05be1a13518927aaa76dce8dcc3133c91',
  // Já aplicada em staging: o drizzle confere o hash, e a correção de lock vai no rollback (spec 237 M5).
  '20261003204733_cargo_arrivals/migration.sql':
    '5f1056c5b69452dec2af34da82b41dd460516b829dbb33aae979b542abbb756c',
} as const

const FISCAL_ROLLBACK_ORDER = [
  'audit_logs',
  'idempotency_records',
  'fiscal_sequence_reservations',
  'fiscal_sequences',
  'digital_certificates',
  'company_fiscal_profiles',
] as const

const POSTAL_CODE_INDEX_NAMES = [
  'nfe_addresses_company_postal_code_idx',
  'fleet_drivers_company_postal_code_idx',
  'company_fiscal_profiles_company_postal_code_idx',
  'mdfe_manifests_company_loading_postal_code_idx',
  'mdfe_manifests_company_discharge_postal_code_idx',
] as const

const readMigrationFile = (directory: string, file: string): Promise<string> =>
  Bun.file(join(migrationsDirectory.pathname, directory, file)).text()

describe('Drizzle migrations', () => {
  test('preserves baseline and identity bytes while versioning additive fiscal migrations', async () => {
    for (const [relativePath, expectedHash] of Object.entries(PRESERVED_MIGRATION_HASHES)) {
      const contents = await Bun.file(
        join(migrationsDirectory.pathname, relativePath),
      ).arrayBuffer()
      const actualHash = createHash('sha256').update(new Uint8Array(contents)).digest('hex')
      expect(actualHash).toBe(expectedHash)
    }

    const directories = await listMigrationDirectories()
    expect(directories).toEqual([
      '20260718224814_baseline',
      '20260719025322_tenant_identity',
      '20260720003709_company_fiscal_settings',
      '20260722024645_boring_leper_queen',
      '20260722170000_nfe_retry_constraints',
      '20260722172720_confused_excalibur',
      '20260722225555_robust_viper',
      '20260723004735_cte_issuance_schema',
      '20260723090000_cte_issuance_outbox',
      '20260723125103_oval_dexter_bennett',
      '20260723153157_clammy_scarlet_spider',
      '20260724115644_unsigned_nfe_document_expand',
      '20260724220724_view_preferences',
      '20260726200635_scheduled_nfe_automation_origin',
      '20260727114820_cte_emission_profiles',
      '20260727133210_cte_batch_item_composition',
      '20260727151037_nfe_address_city_code',
      '20260727190452_cte_issuance_payloads',
      '20260727201344_cte_fiscal_document_storage_purpose',
      '20260727213825_cte_retry_policy',
      '20260728004715_cte_processed_messages',
      '20260728015716_cte_pickup_details',
      '20260728105408_cte_cancellation_event',
      '20260728133253_driver_company_role',
      '20260728140645_fleet_vehicles_and_drivers',
      '20260728150234_mdfe_manifests',
      '20260728162353_mdfe_fiscal_sequence_model',
      '20260728164350_mdfe_processed_messages',
      '20260728165555_mdfe_issuance_payloads',
      '20260728172757_mdfe_document_storage_purpose',
      '20260728201709_mdfe_lotacao_contratante_pagamento_seguro',
      '20260728235419_mdfe_certificate_purpose',
      '20260729105113_mdfe_manifest_discarded_status',
      '20260729114737_mdfe_attempt_last_error_message',
      '20260729182304_cte_predominant_product_highest_quantity',
      '20260730121112_cte_batch_item_company_keyset_index',
      '20260731230527_billing_invoice_observations',
      '20260801040948_company_billing_defaults',
      '20260801043234_company_logos',
      '20260802205604_fleet_driver_linked_tax_id',
      '20260803000529_fleet_driver_vehicle_link',
      '20260804143209_user_invitations',
      '20260805020005_trip_planning_expansion',
      '20260805030010_trip_backfill_existing_manifests',
      '20260805165955_identity_user_profiles',
      '20260806143116_identity_user_profile_username',
      '20260806161903_cte_fiscal_number_advanced_event',
      '20260807022114_cte_issuance_diagnostics',
      '20260807113744_nfe_party_trade_name_and_phone',
      '20260807223440_rntrc_registry_leading_zero',
      '20260809134710_cte_issuance_payload_taker',
      '20260811140230_nfe_distribution_cursor_recovery',
      '20260811164234_billing_description_templates',
      '20260811180555_billing_invoice_item_release',
      '20260812154051_nfse_service_invoices',
      '20260812172200_invitation_delivery',
      '20260812180149_company_activation_channel',
      '20260812180517_nfse_profile_municipality_name',
      '20260813024255_password_reset_requests',
      '20260813151612_fleet_vehicle_model_fields',
      '20260813181604_fleet_vehicle_cost_fields',
      '20260814131353_fleet_vehicle_color',
      '20260814191354_tax_id_alphanumeric',
      '20260814211033_fleet_vehicle_color_list',
      '20260815001423_fuel_price_reference',
      '20260817185545_nfse_credential_municipal_registration',
      '20260817200023_nfse_invoice_cancellation_motive',
      '20260817201606_nfse_invoice_discarded_status',
      '20260819184128_fleet_vehicle_color_market_tones',
      '20260819202712_fleet_vehicle_measure_decimal',
      '20260820000830_freight_regions_and_vehicle_freight_class',
      '20260820002947_fleet_driver_address_and_dates',
      '20260821153330_fleet_vehicle_type',
      '20260821170031_fleet_driver_antt_contact',
      '20260821173515_identity_aggregate_role',
      '20260821201036_fleet_driver_license_category',
      '20260821205503_fleet_driver_first_license',
      '20260821212505_addresses_postal_code_index',
      '20260821214357_fleet_driver_personal_details',
      '20260821232908_fuel_catalog_energy',
      '20260821233830_fleet_vehicle_secondary_fuel',
      '20260822011127_energy_tariff_reference',
      '20260823175600_job_schedule_registry',
      '20260823235210_fleet_driver_identity_document',
      '20260824004030_fleet_driver_linked_address',
      '20260824153250_public_rattler',
      '20260824184702_separator_role',
      '20260824200157_trip_status_machine',
      '20260824202501_trip_stops',
      '20260824204404_trip_document_events',
      '20260824204913_trip_dispatch_snapshots',
      '20260824233118_trip_documents_stop_fk_restrict',
      '20260825014901_delivery_address_overrides',
      '20260825121044_landing_settings',
      '20260825122857_aggregate_applications',
      '20260825172715_polite_carlie_cooper',
      '20260825173416_ancient_ben_parker',
      '20260825215905_quick_flatman',
      '20260826013922_identity_user_profile_contact_and_tax_id',
      '20260826015435_powerful_dakota_north',
      '20260826095930_overconfident_iron_monger',
      '20260826101924_tough_killraven',
      '20260826110441_cold_mattie_franklin',
      '20260826112225_smooth_chameleon',
      '20260826161437_nervous_aqueduct',
      '20260826192739_striped_satana',
      '20260826224111_mushy_invaders',
      '20260826232046_solid_jack_power',
      '20260827023131_delivery_client_registry',
      '20260827023727_delivery_charges_and_scheduling',
      '20260827024209_delivery_charge_dismissed',
      '20260827103032_delivery_charge_suggestion_unique',
      '20260827104939_delivery_charge_suggestion_needs_document',
      '20260827113725_delivery_charge_suggested_amount',
      '20260827124518_trip_financial_result',
      '20260827153311_contractor_portal',
      '20260827184657_route_suggestion_multi_vehicle',
      '20260827200542_aggregate_application_attachments',
      '20260827202356_aggregate_application_attachment_purpose',
      '20260828002117_route_optimization_timezone',
      '20260828033159_whatsapp_channel',
      '20260829030742_whatsapp_webhook_nonce',
      '20260829224254_identity_document_backfill_job',
      '20260830160916_company_groups',
      '20260830193604_login_identifiers',
      '20260830233139_identity_user_picture',
      '20260831170000_login_identifier_backfill',
      '20260831180000_user_picture_public_token',
      '20260831190000_identifier_source_whatsapp',
      '20260831213731_company_cargo_settings',
      '20260901165052_company_contacts',
      '20260901194200_aggregate_attachment_outbox',
      '20260901211242_municipality_centroids',
      '20260901214952_geocoding_backfill_job',
      '20260901220135_geocoding_refinement_trail',
      '20260901230000_aggregate_attachment_document_types',
      '20260902003000_geocoding_backfill_hourly',
      '20260902140000_cargo_volume_factors',
      '20260902150000_vehicle_volume_references',
      '20260902160000_trip_document_destination_origin',
      '20260902170000_trip_document_occurrences',
      '20260903100000_occurrence_notification_settings',
      '20260903120000_stop_occurrence_kind_overlap',
      '20260903140000_company_occurrence_types',
      '20260903160000_route_suggestion_vehicle_driver',
      '20260903180000_trip_on_delivery_route',
      '20260903182455_delivery_proof_settings',
      '20260903191706_delivery_proof_attachment_key',
      '20260903200000_occurrence_email_template_key',
      '20260903200000_stop_occurrence_distance',
      '20260904120000_geocoded_address_corrections',
      '20260904130000_client_delivery_addresses',
      '20260904140000_address_comparisons',
      '20260905120000_fleet_loading_access',
      '20260905130000_geocoded_address_paid_refinement',
      '20260905130000_nfe_package_boxes',
      '20260906120000_fleet_vehicle_cargo_dimension_bounds',
      '20260906140000_cte_profile_municipal_service_policy',
      '20260907120000_vehicle_reference_payload',
      '20260907182129_toll_booths',
      '20260907190000_cargo_placement_properties',
      '20260907190000_company_toll_booth_charges',
      '20260907200000_toll_automatic_payment',
      '20260907210000_trip_planned_toll',
      '20260908120000_fleet_driver_home_coordinates',
      '20260908130000_fleet_driver_home_geocoded_at',
      '20260908160000_fleet_driver_secures_cargo',
      '20260908220000_cancelled_trips_release_cargo',
      '20260909180000_trip_estimated_arrival_frozen',
      '20260909200000_route_optimization_departure_time',
      '20260909210000_trip_eta_departure_anchor',
      '20260910090000_route_suggestion_leftover_reason',
      '20260910120000_vehicle_reference_every_type',
      '20260911231025_whatsapp_phone_binding',
      '20260912014639_whatsapp_phone_key',
      '20260912021312_whatsapp_flow_graph_versions',
      '20260912044229_cte_profile_output_document',
      '20260912132407_whatsapp_command_requests',
      '20260912153407_whatsapp_command_settlement',
      '20260913032201_whatsapp_command_settlement_retry',
      '20260913120000_contractor_mail',
      '20260913191809_contractor_mail_message_recipient',
      '20260913200255_contractor_mail_inbound_webhook',
      '20260913210000_nfe_company_document_and_measured_indexes',
      '20260913210100_trip_cargo_layouts',
      '20260913210200_trip_cargo_layout_outbox',
      '20260913210300_trip_cargo_layout_purge_job',
      '20260913210400_route_suggestion_return_leg',
      '20260914120000_trip_document_reviews',
      '20260915005629_nfe_document_listing_order_index',
      '20260915021812_nfe_event_history',
      '20260915025926_nfe_document_protocol_presence',
      '20260915162953_address_correction_requests',
      '20260915200000_contractor_mail_body_html',
      '20260915210000_contractor_contact_email_length_check',
      '20260915220000_contractor_mail_sending_verified_at',
      '20260915230000_contractor_mail_templates',
      '20260915233000_rate_limit_windows',
      '20260916000000_nfe_package_box_measurement_source',
      '20260916174951_trip_planned_route',
      '20260917034547_driver_daily_allowance',
      '20260917143608_toll_booth_extracts',
      '20260917153054_package_box_replicated_source',
      '20260918054353_trip_field_authorship',
      '20260918070043_delivery_proof_office_receiver_name',
      '20260918084711_trip_document_occurrence_attachment',
      '20260918122304_trip_status_events',
      '20260918142214_delivery_proof_canhoto_ocr',
      '20260918150100_delivery_proof_punctuality',
      '20260918150200_driver_score_delivered_index',
      '20260918150300_driver_score_reported_by_driver',
      '20260918150400_driver_score_effective_since',
      '20260918150500_delivery_proof_location_purge_index',
      '20260918170550_delivery_proof_office_receiver_document',
      '20260918173348_trip_field_on_behalf_driver_indexes',
      '20260920232745_trip_close_office_authorship',
      '20260921224341_trip_document_occurrence_attachments',
      '20260922024059_package_box_catalog_source',
      '20260922112706_trip_occurrence_attachment_purge_job',
      '20260922114949_job_schedule_pause_control',
      '20260922121307_job_schedule_pause_origin',
      '20260922140709_package_box_unit_and_estimate',
      '20260922164534_trip_document_occurrence_products',
      '20260922174226_trip_occurrence_cases',
      '20260922203040_occurrence_case_event_actor_required',
      '20260922211520_redelivery_applied_audit',
      '20260922215410_trip_occurrence_item_settlements',
      '20260922215436_delivery_charges_occurrence',
      '20260922215520_quantity_and_multi_item_occurrence',
      '20260922231219_extra_charge_batch_statement',
      '20260923032453_flimsy_metal_master',
      '20260923032744_silent_darkhawk',
      '20260923040021_fine_wendell_rand',
      '20260923051500_trip_status_event_kind',
      '20260923204855_company_occurrence_type_attachment_mode',
      '20260923215639_trip_occurrence_uploads',
      '20260924033423_lumpy_scalphunter',
      '20260924142302_delivery_proof_cargo_kind',
      '20260924201710_occurrence_type_leaves_document_behind',
      '20260924201711_contractor_contact_channels',
      '20260924201712_occurrence_conversations',
      '20260924213126_contractor_mail_from_display_name',
      '20260925022221_company_quick_replies',
      '20260925111600_occurrence_conversation_uploads',
      '20260925152805_occurrence_conversation_upload_expire_job',
      '20260925185207_occurrence_conversation_automatic_message',
      '20260926002743_delivery_proof_received_by',
      '20260926003822_late_registration',
      '20260926140647_stop_departure',
      '20260926212434_trip_vehicle_optional',
      '20260926214201_trip_stops_forget_dead_coordinates',
      '20260928010022_occurrence_correction_and_cancellation',
      '20260928120432_trip_crew_helpers_and_journey',
      '20260928130000_trip_trailer_vehicle',
      '20260928140000_vehicle_reference_open_and_container',
      '20260929123654_delivery_proof_contractor_overrides',
      '20260929131715_occurrence_stop_flow',
      '20260929131833_occurrence_type_attachment_overrides',
      '20260929144801_occurrence_type_stop_kind',
      '20260930021013_delivery_proof_cargo_mode',
      '20260930110332_delivery_proof_thumbnail',
      '20260930145144_delivery_proof_canhoto_review',
      '20261001123700_event_location_stamp',
      '20261002120000_trip_canhoto_read_job',
      '20261002153258_occurrence_location_stamp',
      '20261002213734_delivered_moment_clock',
      '20261002230234_helper_role_and_can_drive',
      '20261003010806_event_location_whatsapp_coordinate',
      '20261003170340_contractor_receiving_profiles',
      '20261003190847_location_retention_settings',
      '20261003204733_cargo_arrivals',
      '20261004140624_cargo_previews',
      '20261004165112_cargo_preview_failure_codes',
      '20261004174001_cargo_preview_security_failure_codes',
      '20261004180153_contractor_receiving_arrival_reference_label',
      '20261006033752_occurrence_type_items_mode',
      '20261006144825_cargo_arrival_check_null_holes',
      '20261006180700_cargo_arrival_receiving_occurrence',
      '20261006205139_occurrence_type_requirement_modes',
      '20261006205158_occurrence_type_moments',
      '20261006205209_occurrence_type_quantity_minimums',
      '20261006205232_street_occurrence_attachment_backfill',
      '20261007033420_occurrence_declared_amount',
      '20261007040900_cargo_preview_email_intake',
      '20261007114250_trip_crew_events',
      '20261007133324_cargo_preview_retention',
      '20261007140303_business_calendar',
      '20261007205304_nfse_national_taxation',
      '20261008024137_occurrence_type_icon',
      '20261008163250_nfe_recipient_email',
      '20261008164340_nfe_recipient_email_backfill_job',
      '20261008183714_trip_document_link_events',
      '20261009040622_holiday_provider_import',
      '20261009160300_nfe_addresses_participant_index',
      '20261009223052_holiday_provider_settings',
      '20261010101500_conversation_subject',
      '20261010102500_conversation_protocol',
      '20261010103500_quick_reply_driver_audience',
      '20261012140238_conversation_audio_transcription',
      '20261012154238_conversation_audio_transcribe_job',
      '20261012161504_conversation_audio_transcription_purge_index',
      '20261012180000_occurrence_contractor_reply',
      '20261012180100_occurrence_automatic_mail_sweep_job',
      '20261013010226_occurrence_contractor_reply_alert_job',
      '20261013172346_company_display_name_mode',
      '20261013230912_trip_document_release_events',
      '20261014155700_delivery_proof_processing',
      '20261015120000_occurrence_type_default_icons',
      '20261015151849_trip_occurrence_resolution_events',
      '20261016125229_contractor_mail_message_transport',
      '20261016145700_occurrence_watchers',
      '20261016165917_occurrence_mail_template',
      '20261017010529_occurrence_type_contractor_scope',
      '20261017041702_occurrence_type_contractor_mail',
      '20261018173511_contractor_mail_message_inline_logo',
      '20261018173526_user_company_membership_job_title',
      '20261019130221_occurrence_conversation_email_read',
      '20261020171448_contractor_reply_boleto_check',
      '20261020181920_contractor_reply_resolve_on_delivery',
      '20261020193306_occurrence_duplicate_request_policy',
      '20261020204714_contractor_reply_acknowledgement',
      '20261021030029_contractor_reply_event_document_reasons',
      '20261026193116_delivery_client_emails',
      '20261026201500_occurrence_type_client_email_type',
      '20261026204239_contractor_reply_client_boleto_emails',
      '20261026211723_client_email_send_mode',
      '20261026221939_conversation_message_detected_email',
      '20261026232849_conversation_system_notice',
      '20261027180000_delivery_client_contacts',
      '20261027180116_whatsapp_evolution_settings',
      '20261027190000_contractor_reply_whatsapp_delivery',
      '20261027190515_whatsapp_evolution_webhook',
      '20261027220459_asks_client_contact',
      '20261027232931_occurrence_client_conversation',
      '20261028145847_contractor_automations',
      '20261028153347_occurrence_new_due_date',
      '20261029000937_occurrence_type_client_channels',
      '20261029005751_client_whatsapp_automatic',
      '20261029023933_client_email_fallback_from',
      '20261029172646_occurrence_driver_lock',
      '20261029190000_occurrence_drop_forward_email',
      '20261101040658_client_mail_thread',
      '20261101050220_client_email_conversation',
      '20261101160000_whatsapp_send_pacing',
      '20261104002917_driver_whatsapp_groups',
      '20261104032208_whatsapp_group_requests',
      '20261104133105_whatsapp_delivery_preparations',
      '20261104140742_whatsapp_occurrence_drafts',
      '20261105035107_fleet_driver_attachments',
      '20261105041500_fleet_driver_attachment_outbox',
      '20261105113107_user_picture_origin',
      '20261105115421_user_picture_published_at',
      '20261105120600_cnh_picture_service_role',
      '20261105121000_stop_event_recorded_together_and_address_suggestions',
      '20261105121100_canhoto_hash_index',
      '20261105121200_whatsapp_canhoto_questions',
      '20261105164056_address_suggestion_pending_unique',
      '20261106120034_nfe_access_key_lookups',
      '20261106232509_driver_stop_reminders',
      '20261107041501_driver_stop_reminder_dispatch_unpause',
      '20261107165358_driver_stop_reminder_idle_stage',
      '20261108144212_nfe_import_received_via',
      '20261108151552_nfe_xml_receipts',
      '20261108161438_contractor_contact_nfe_xml',
      '20261109133052_nfe_xml_allowed_email_domains',
      '20261109141702_cte_profile_destination_cities',
      '20261109163000_cte_profile_matcher_per_city',
      '20261109192917_nfe_xml_allowed_domain_contractor',
      '20261109222719_nfe_import_restricted_contractor',
      '20261110172434_contractor_occurrence_channels',
      '20261110180900_occurrence_location_arrival',
      '20261110181442_field_report_holds',
      '20261110191104_salespeople',
      '20261110194838_receiving_charge_to_settlements',
      '20261110210213_occurrence_contractor_notice_block',
      '20261110214656_driver_occurrence_email_settings',
      '20261110220029_canhoto_pickups',
      '20261110224844_whatsapp_chats',
      '20261111002237_canhoto_pickup_resolution',
      '20261111003528_whatsapp_inbox_chat_expire_job',
      '20261111193708_trip_stop_order_source',
      '20261113142806_contractor_manual_notices',
      '20261113175316_company_expenses',
      '20261113201500_company_expense_occurrence_job',
      '20261113201600_company_expense_occurrence_trips',
      '20261113215631_company_expense_allocation',
      '20261114001611_company_expense_reminders',
      '20261114005633_company_expense_out_of_pattern_threshold',
      '20261114014120_company_expense_reminder_preferences',
      '20261114160259_company_expense_reminder_job',
      '20261115034548_company_expense_installments',
      '20261115050000_freight_quote_settings',
      '20261115131000_pickup_requests',
      '20261115140000_pickup_request_notifications',
      '20261115150000_integration_api_keys',
      '20261115160000_pickup_request_extras',
      '20261115163620_company_expense_caused_by_and_bill_location',
      '20261115180059_company_expense_amount_changes_bill_url_categories',
      '20261115184500_company_expense_amount_changes_kind',
      '20261115185401_company_expense_employee',
      '20261115192622_company_expense_subtypes',
      '20261117112851_occurrence_manual_notice_kind',
      '20261118210000_occurrence_type_icons_address_closed',
      '20261121123415_occurrence_unassigned_dismissal',
      '20261122182415_trip_canhoto_ocr_attempt',
      '20261122195101_trip_canhoto_mismatch_dismissal',
      '20261124034805_trip_dispatch_requests',
      '20261126230047_trip_crew_paid_amount',
      '20261128213234_nfse_provider_per_company',
      '20261130221811_whatsapp_outage_states',
      '20261201144643_contractor_address_change_requests',
      '20261201171314_contractor_portal_conversation',
      '20261201200604_nfe_xml_delivery',
      '20261202210357_driver_score_gains',
      '20261203161321_contractor_proof_exports',
      '20261203174323_contractor_portal_settings',
      '20261203202840_contractor_assistant_questions',
      '20261203212442_contractor_assistant_question_purge_job',
      '20261203224142_contractor_portal_pickups',
      '20261204000109_contractor_proof_export_scope_bound_only',
      '20261211191146_office_whatsapp_groups',
    ])

    const baselineSql = await readMigrationFile(directories[0] ?? '', 'migration.sql')
    const identitySql = await readMigrationFile(directories[1] ?? '', 'migration.sql')
    const fiscalSql = await readMigrationFile(directories[2] ?? '', 'migration.sql')
    expect(baselineSql).not.toMatch(/\b(create table|create type|create sequence)\b/i)
    expect(identitySql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(fiscalSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    for (const table of IDENTITY_TABLES) expect(identitySql).toContain(`CREATE TABLE "${table}"`)
    for (const table of FISCAL_TABLES) expect(fiscalSql).toContain(`CREATE TABLE "${table}"`)
  })

  test('versions a guarded reverse-dependency fiscal rollback', async () => {
    const fiscalDirectory = (await listMigrationDirectories())[2] ?? ''
    const migrationSql = await readMigrationFile(fiscalDirectory, 'migration.sql')
    const rollbackSql = await readMigrationFile(fiscalDirectory, 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')
    const dropOrder = FISCAL_ROLLBACK_ORDER.map((table) =>
      rollbackSql.indexOf(`DROP TABLE "${table}"`),
    )

    expect(migrationSql).toMatch(
      /create function\s+"reject_fiscal_sequence_reservations_mutation"\s*\(\)/i,
    )
    expect(migrationSql).toMatch(
      /create trigger\s+"fiscal_sequence_reservations_append_only_trigger"[\s\S]*before update or delete on "fiscal_sequence_reservations"[\s\S]*execute function "reject_fiscal_sequence_reservations_mutation"\s*\(\)/i,
    )
    expect(dropOrder.every((position) => position >= 0)).toBeTrue()
    expect(dropOrder).toEqual(dropOrder.toSorted((left, right) => left - right))
    expect(rollbackSql).toContain(`"name" = '${fiscalDirectory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    const triggerPosition = rollbackSql.indexOf('DROP TRIGGER "audit_logs_append_only_trigger"')
    const functionPosition = rollbackSql.indexOf('DROP FUNCTION "reject_audit_logs_mutation"()')
    expect(triggerPosition).toBeGreaterThan(-1)
    expect(functionPosition).toBeGreaterThan(triggerPosition)
    expect(dropOrder[0]).toBeGreaterThan(functionPosition)
    const reservationTriggerPosition = rollbackSql.indexOf(
      'DROP TRIGGER "fiscal_sequence_reservations_append_only_trigger"',
    )
    const reservationFunctionPosition = rollbackSql.indexOf(
      'DROP FUNCTION "reject_fiscal_sequence_reservations_mutation"()',
    )
    expect(reservationTriggerPosition).toBeGreaterThan(dropOrder[1] ?? -1)
    expect(reservationFunctionPosition).toBeGreaterThan(reservationTriggerPosition)
    expect(dropOrder[2]).toBeGreaterThan(reservationFunctionPosition)
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * ⚠️ Achado em 2026-09-02, com dois deploys de staging vermelhos: o `rollback.sql` da
   * `20260902170000_trip_document_occurrences` derrubava a tabela e **deixava a linha no journal**.
   *
   * O CI vermelho é o menor estrago. Um rollback assim faz o próximo `db:migrate` **pular** a
   * migration — ela consta como aplicada e a tabela não existe, sem nada avisando, até a primeira
   * escrita quebrar. E o defeito é invisível a todo teste unitário: só a integração que desfaz
   * tudo e confere o journal o alcança, e ela roda no gate, não na mesa de quem escreve.
   *
   * A chave pode ser o **nome do diretório** ou o **hash** da migration — as duas identificam a
   * linha certa. O que não se aceita é apagar sem dizer qual: uma chave solta apagaria a linha de
   * outra migration, que é pior que não apagar nenhuma. E `ROW_COUNT` é o que transforma a chave
   * errada em exceção alta em vez de rollback silenciosamente parcial.
   */
  test('every rollback removes its own journal row, and checks that it removed exactly one', async () => {
    const directories = await listMigrationDirectories()
    const semChavePropria: string[] = []
    const semContagem: string[] = []

    for (const directory of directories) {
      const rollbackPath = join(migrationsDirectory.pathname, directory, 'rollback.sql')
      if (!(await Bun.file(rollbackPath).exists())) continue

      const rollbackSql = await readMigrationFile(directory, 'rollback.sql')
      const porNome = rollbackSql.includes(`'${directory}'`)
      const porHash = /'[0-9a-f]{64}'/.test(rollbackSql)
      if (!porNome && !porHash) semChavePropria.push(directory)
      if (!rollbackSql.includes('ROW_COUNT')) semContagem.push(directory)
    }

    expect(semChavePropria).toEqual([])
    expect(semContagem).toEqual([])
  })

  test('versions the billing invoice observations as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_billing_invoice_observations'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('ADD COLUMN "observations"')
    expect(migrationSql).toContain('billing_invoices_observations_check')
    // Ampliar um CHECK exige substituí-lo; a única troca permitida re-adiciona na mesma instrução.
    expect(migrationSql).toMatch(
      /DROP CONSTRAINT "billing_invoice_events_name_check", ADD CONSTRAINT "billing_invoice_events_name_check"/,
    )
    expect(migrationSql).toContain('invoice_updated')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the company billing defaults as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_company_billing_defaults'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    for (const column of [
      'billing_bank_name',
      'billing_bank_code',
      'billing_bank_branch',
      'billing_bank_account',
      'billing_pix_key',
      'billing_observations',
    ]) {
      expect(migrationSql).toContain(`ADD COLUMN "${column}"`)
    }
    expect(migrationSql).toContain('company_fiscal_profiles_billing_bank_code_check')
    expect(migrationSql).toContain('company_fiscal_profiles_billing_observations_check')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the driver linked tax id as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_driver_linked_tax_id'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('ADD COLUMN "linked_tax_id"')
    expect(migrationSql).toContain('fleet_drivers_linked_tax_id_check')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the driver daily allowance as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_driver_daily_allowance'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('CREATE TABLE "company_driver_allowance_settings"')
    expect(migrationSql).toContain('ADD COLUMN "daily_allowance_amount"')
    expect(migrationSql).toContain('ADD COLUMN "daily_allowance_days"')
    expect(migrationSql).toContain('fleet_drivers_daily_allowance_check')
    expect(migrationSql).toContain('trips_daily_allowance_days_check')
    expect(migrationSql).toContain('company_driver_allowance_settings_amount_check')
    /** Coluna nova não tem linha antiga para validar: `NOT VALID` só adiaria um trabalho de zero. */
    expect(migrationSql).not.toContain('NOT VALID')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  // Trocar índice é a única destruição aceita aqui: nenhuma linha de vínculo é apagada
  test('versions the driver vehicle link index swap with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_driver_vehicle_link'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "fleet_driver_vehicle_assignments_live_link_unique"',
    )
    expect(migrationSql).toContain(
      'DROP INDEX "fleet_driver_vehicle_assignments_live_vehicle_unique"',
    )
    expect(rollbackSql).toContain('fleet_driver_vehicle_assignments_live_driver_unique')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the user invitations as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_user_invitations'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    for (const table of INVITATION_TABLES) {
      expect(migrationSql).toContain(`CREATE TABLE "${table}"`)
    }
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "user_invitations_company_id_user_id_pending_unique"',
    )
    expect(migrationSql).toContain(`WHERE "status" = 'pending'`)
    expect(migrationSql).toContain('user_invitations_membership_fk')
    expect(migrationSql).toContain('user_invitations_code_hash_check')
    // O código em claro nunca chega ao banco: a migration só conhece o hash.
    expect(migrationSql).not.toMatch(/"code"\s+text/i)

    const rolesPosition = rollbackSql.indexOf('DROP TABLE IF EXISTS "user_invitation_roles"')
    const invitationsPosition = rollbackSql.indexOf('DROP TABLE IF EXISTS "user_invitations"')
    expect(rolesPosition).toBeGreaterThan(-1)
    expect(invitationsPosition).toBeGreaterThan(rolesPosition)
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the trip planning expansion as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_trip_planning_expansion'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    // A expansão original criou só estas três — trip_stops chega numa migration própria depois
    // (ADR-0043), então este teste fica preso aos três nomes, não ao TRIP_TABLES que cresce.
    for (const table of ['trips', 'trip_drivers', 'trip_documents']) {
      expect(migrationSql).toContain(`CREATE TABLE "${table}"`)
    }
    // ADR-0023: expansão primeiro — trip_id nasce nullable, a contração (T003) vem depois do backfill.
    expect(migrationSql).toContain('ALTER TABLE "mdfe_manifests" ADD COLUMN "trip_id" uuid;')
    expect(migrationSql).not.toMatch(/ADD COLUMN "trip_id" uuid NOT NULL/i)
    expect(migrationSql).toContain('mdfe_manifests_company_trip_fk')
    expect(migrationSql).toContain('trip_documents_entity_xor_check')
    expect(migrationSql).toContain('trip_documents_delivered_locks_release_check')
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "trip_documents_live_nfe_document_unique"')
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "trip_documents_live_freight_calculation_unique"',
    )

    const documentsPosition = rollbackSql.indexOf('DROP TABLE "trip_documents"')
    const driversPosition = rollbackSql.indexOf('DROP TABLE "trip_drivers"')
    const tripsPosition = rollbackSql.indexOf('DROP TABLE "trips"')
    const manifestColumnPosition = rollbackSql.indexOf(
      'ALTER TABLE "mdfe_manifests" DROP COLUMN "trip_id"',
    )
    expect(documentsPosition).toBeGreaterThan(-1)
    expect(driversPosition).toBeGreaterThan(documentsPosition)
    expect(tripsPosition).toBeGreaterThan(driversPosition)
    expect(manifestColumnPosition).toBeGreaterThan(-1)
    expect(manifestColumnPosition).toBeLessThan(documentsPosition)
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the trip backfill as a data-only migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_trip_backfill_existing_manifests'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    // Backfill puro — nenhuma alteração de schema, só DML. A tabela temporária usa
    // "ON COMMIT DROP" (não um DROP TABLE de verdade), por isso o padrão exige um objeto alvo.
    expect(migrationSql).not.toMatch(/\b(create table|create type|create sequence)\b/i)
    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).toContain('FROM "mdfe_manifests" "m"')
    expect(migrationSql).toContain('WHERE "m"."trip_id" IS NULL')
    expect(migrationSql).toContain('INSERT INTO "trips"')
    expect(migrationSql).toContain('INSERT INTO "trip_drivers"')
    expect(migrationSql).toContain('UPDATE "mdfe_manifests" "m"')
    expect(migrationSql).toContain('SET "trip_id" = "map"."trip_id"')

    expect(rollbackSql).toContain('UPDATE "mdfe_manifests"')
    expect(rollbackSql).toContain('SET "trip_id" = NULL')
    expect(rollbackSql).toContain('DELETE FROM "trip_drivers"')
    expect(rollbackSql).toContain('DELETE FROM "trips"')
    // T005-T011 tornaram a aplicação uma segunda fonte de trips: o rollback aborta em vez de
    // apagar viagem de operador e levar junto os trip_documents dela.
    expect(rollbackSql).toContain('Refusing to roll back the trip backfill')
    expect(rollbackSql).toContain('JOIN "mdfe_manifests" "m" ON "m"."trip_id" = "t"."id"')
    expect(rollbackSql).toContain('FROM "trip_documents"')
    expect(rollbackSql.indexOf('RAISE EXCEPTION')).toBeLessThan(
      rollbackSql.indexOf('DELETE FROM "trips"'),
    )
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  // Alargar o cadastro é aditivo; estreitá-lo de volta não é, e o rollback precisa recusar.
  test('versions the RNTRC registry widening with a rollback that refuses to shorten cadastre', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_rntrc_registry_leading_zero'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).toContain(
      `ADD CONSTRAINT "company_fiscal_profiles_rntrc_check" CHECK (length("rntrc") = 0 or "rntrc" ~ '^0?[0-9]{8}$')`,
    )
    expect(migrationSql).toContain(
      `ADD CONSTRAINT "fleet_vehicles_owner_rntrc_check" CHECK (length("owner_rntrc") = 0 or "owner_rntrc" ~ '^0?[0-9]{8}$')`,
    )

    expect(rollbackSql).toContain('Refusing to roll back the RNTRC registry')
    expect(rollbackSql).toContain(`"owner_rntrc" ~ '^[0-9]{8}$'`)
    expect(rollbackSql).toContain('DROP CONSTRAINT "company_fiscal_profiles_rntrc_check"')
    expect(rollbackSql.indexOf('RAISE EXCEPTION')).toBeLessThan(
      rollbackSql.indexOf('ALTER TABLE "fleet_vehicles"'),
    )
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the billing description templates as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_billing_description_templates'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('CREATE TABLE "billing_description_templates"')
    expect(migrationSql).toContain('billing_description_templates_company_name_unique')
    expect(migrationSql).toContain('billing_description_templates_name_check')
    expect(migrationSql).toContain('billing_description_templates_body_check')
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "billing_description_templates_company_default_unique" ON "billing_description_templates" ("company_id") WHERE "is_default"',
    )
    expect(migrationSql).toContain('ON DELETE RESTRICT ON UPDATE CASCADE')
    // O backfill copia o texto salvo por empresa; a coluna de origem continua intacta.
    expect(migrationSql).toContain(`SELECT "company_id", 'Padrão', "billing_observations", true`)
    expect(migrationSql).toContain('FROM "company_fiscal_profiles"')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  // Trocar unicidade total por parcial é a única destruição aceita aqui: nenhuma linha é apagada,
  // e é o que devolve para o faturamento o CT-e preso numa fatura cancelada.
  test('versions the billing invoice item release with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_billing_invoice_item_release'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain(
      'ALTER TABLE "billing_invoice_items" ADD COLUMN "cancelled_at" timestamp with time zone',
    )
    // O backfill solta agora os CT-es presos nas faturas canceladas antes desta migration.
    expect(migrationSql).toContain('UPDATE "billing_invoice_items"')
    expect(migrationSql).toContain(`"invoice"."status" = 'cancelled'`)
    expect(migrationSql).toContain(
      'ALTER TABLE "billing_invoice_items" DROP CONSTRAINT "billing_invoice_items_company_cte_document_unique"',
    )
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "billing_invoice_items_active_cte_document_unique" ON "billing_invoice_items" ("company_id","cte_document_id") WHERE "cancelled_at" is null',
    )
    // A coluna só nasce depois de existir, e a unicidade parcial só entra depois da total sair.
    expect(migrationSql.indexOf('ADD COLUMN "cancelled_at"')).toBeLessThan(
      migrationSql.indexOf('UPDATE "billing_invoice_items"'),
    )
    expect(migrationSql.indexOf('DROP CONSTRAINT')).toBeLessThan(
      migrationSql.indexOf('CREATE UNIQUE INDEX'),
    )
    expect(rollbackSql).toContain('billing_invoice_items_company_cte_document_unique')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  // A única destruição aqui é a troca do check de propósito de `stored_objects`, no mesmo
  // ALTER TABLE que o recria — nenhuma linha existente é apagada nem invalidada.
  test('versions the nfse service invoices as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_nfse_service_invoices'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    for (const table of NFSE_TABLES) expect(migrationSql).toContain(`CREATE TABLE "${table}"`)
    expect(migrationSql).toContain('ON DELETE RESTRICT ON UPDATE CASCADE')
    // Cancelar a nota de serviço devolve a NF-e: a unicidade nasce parcial, nunca total.
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "nfse_service_invoice_documents_active_nfe_unique" ON "nfse_service_invoice_documents" ("company_id","nfe_document_id") WHERE "cancelled_at" is null',
    )
    // O propósito novo entra no mesmo ALTER TABLE que remove o antigo, sem janela sem check.
    expect(migrationSql).toMatch(
      /ALTER TABLE "stored_objects" DROP CONSTRAINT "stored_objects_purpose_check",\s*ADD CONSTRAINT "stored_objects_purpose_check"/,
    )
    expect(migrationSql).toContain(`'nfse_document'`)
    // O pedido de cancelamento é estado próprio, e ele varre junto com a autorização pendente.
    expect(migrationSql).toContain(
      `CONSTRAINT "nfse_service_invoices_next_check_state_check" CHECK ("status" in ('pending_authorization', 'cancellation_requested') or "next_status_check_at" is null)`,
    )
    expect(migrationSql).toContain(
      `CONSTRAINT "nfse_service_invoices_cancellation_requested_check" CHECK ("status" <> 'cancellation_requested' or ("cancellation_reason" is not null and "cancelled_at" is null))`,
    )
    for (const table of NFSE_TABLES)
      expect(rollbackSql).toContain(`DROP TABLE IF EXISTS "${table}"`)
    // O rollback desfaz o propósito na ordem inversa: primeiro as tabelas, depois o check.
    expect(rollbackSql.indexOf('nfse_issuance_outbox')).toBeLessThan(
      rollbackSql.indexOf('stored_objects_purpose_check'),
    )
    expect(rollbackSql).toContain(
      `CHECK ("purpose" in ('import_source', 'nfe_document', 'nfe_event', 'billing_document', 'cte_document', 'mdfe_document'))`,
    )
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * O nome do município não pôde entrar na migration da própria feature: ela deixou de ser a ponta
   * da fila, e regerá-la apagaria as tabelas de NFS-e dos snapshots que vieram depois.
   */
  test('versions the nfse profile municipality name as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_nfse_profile_municipality_name'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(migrationSql).toContain(
      'ALTER TABLE "nfse_emission_profiles" ADD COLUMN "municipality_name" text NOT NULL',
    )
    // O nome em branco não descreve município nenhum: o piso é um caractere, não zero.
    expect(migrationSql).toContain(
      'CHECK (length("municipality_name") > 0 and length("municipality_name") <= 60)',
    )
    expect(rollbackSql).toContain(
      'ALTER TABLE "nfse_emission_profiles" DROP COLUMN IF EXISTS "municipality_name"',
    )
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the fleet vehicle model fields as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_model_fields'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    for (const column of ['brand', 'model', 'fleet_number', 'model_year', 'axle_count']) {
      expect(migrationSql).toContain(`ADD COLUMN "${column}"`)
    }
    expect(migrationSql).toContain('fleet_vehicles_model_year_check')
    expect(migrationSql).toContain('fleet_vehicles_axle_count_check')
    expect(migrationSql).toContain('fleet_vehicles_brand_check')
    expect(migrationSql).toContain('fleet_vehicles_model_check')
    expect(migrationSql).toContain('fleet_vehicles_fleet_number_check')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the fleet vehicle cost and consumption fields as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_cost_fields'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    for (const column of [
      'average_consumption',
      'cost_per_kilometer',
      'acquisition_amount',
      'monthly_installment_amount',
      'annual_vehicle_tax_amount',
      'annual_insurance_amount',
      'costs_updated_at',
    ]) {
      expect(migrationSql).toContain(`ADD COLUMN "${column}"`)
    }
    expect(migrationSql).toContain('fleet_vehicles_cost_check')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the fleet vehicle color as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_color'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('ADD COLUMN "color"')
    expect(migrationSql).toContain('fleet_vehicles_color_check')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Estreitar CHECK reprova linha que passava antes: a migration normaliza o que não casa com a
   * lista para vazio na mesma transação, e é isso que a torna aplicável sem intervenção manual.
   */
  test('narrows the fleet vehicle color to the Denatran list, blanking what falls outside it', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_color_list'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('DROP CONSTRAINT "fleet_vehicles_color_check"')
    expect(migrationSql).toContain('ADD CONSTRAINT "fleet_vehicles_color_check"')
    expect(migrationSql).toMatch(/UPDATE "fleet_vehicles"[\s\S]*SET "color" = ''/i)
    // A lista é literal: a migration congelou as dezesseis do Denatran, e `VEHICLE_COLORS` cresceu
    // depois com os tons de mercado. Lê-la daqui faria o passado seguir o presente.
    for (const color of [
      'amarela',
      'azul',
      'bege',
      'branca',
      'cinza',
      'dourada',
      'fantasia',
      'grena',
      'laranja',
      'marrom',
      'prata',
      'preta',
      'rosa',
      'roxa',
      'verde',
      'vermelha',
    ]) {
      expect(migrationSql).toContain(`'${color}'`)
    }
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Alargar a lista de cor é o inverso do estreitamento acima: nenhuma linha existente deixa de
   * passar, então a migration não normaliza nada. Quem carrega o peso é o rollback — voltar à
   * tabela do Denatran reprova o veículo pintado com um tom de mercado, e por isso ele zera a cor
   * antes de recriar a constraint, na mesma transação.
   */
  test('widens the fleet vehicle color with the market tones and blanks them only on rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_color_market_tones'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate|update)\b/im)
    expect(migrationSql).toContain('DROP CONSTRAINT "fleet_vehicles_color_check"')
    expect(migrationSql).toContain('ADD CONSTRAINT "fleet_vehicles_color_check"')
    for (const color of VEHICLE_COLORS) expect(migrationSql).toContain(`'${color}'`)

    expect(rollbackSql).toMatch(/UPDATE "fleet_vehicles"[\s\S]*SET "color" = ''/i)
    for (const tone of ['azul_marinho', 'champanhe', 'creme', 'grafite', 'turquesa']) {
      expect(rollbackSql).toContain(`'${tone}'`)
    }
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Alargar a medida é o caminho fácil: todo bigint cabe em `numeric(12,2)`, e o `USING` só
   * acrescenta as duas casas zeradas. Quem perde é o rollback — a fração que o operador digitou
   * não tem onde morar num inteiro, e por isso ele arredonda de propósito, uma vez e sem volta.
   */
  test('widens tare and capacity to exact decimal with a rollback that rounds on purpose', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_measure_decimal'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate|update)\b/im)
    for (const column of ['tare_weight_kg', 'capacity_kg', 'capacity_m3']) {
      expect(migrationSql).toContain(`ALTER COLUMN "${column}" SET DATA TYPE numeric(12,2)`)
      expect(rollbackSql).toContain(
        `ALTER COLUMN "${column}" SET DATA TYPE bigint USING round("${column}")::bigint`,
      )
    }

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Alargar CHECK é aditivo por natureza — nenhuma linha existente deixa de passar —, mas em SQL
   * exige derrubar e recriar a constraint. O que este teste guarda é que a derrubada é sempre
   * seguida da recriação do mesmo nome, e que os CHECK de CPF não vão de arrasto.
   */
  test('versions the alphanumeric tax id as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_tax_id_alphanumeric'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)

    for (const constraint of [
      'company_fiscal_profiles_cnpj_check',
      'company_fiscal_profiles_mdfe_insurer_tax_id_check',
      'digital_certificates_validated_cnpj_check',
      'fleet_drivers_linked_tax_id_check',
      'fleet_vehicles_owner_tax_id_check',
      'cte_emission_profile_matchers_tax_id_check',
      'billing_invoices_customer_document_check',
      'nfse_provider_credentials_tax_id_check',
      'nfse_service_invoices_taker_tax_id_check',
      'mdfe_manifests_contractor_tax_id_check',
      'nfe_documents_access_key_check',
      'nfe_events_access_key_check',
      'nfe_import_items_access_key_check',
      'cte_fiscal_documents_access_key_check',
      'billing_invoice_items_cte_access_key_check',
      'mdfe_fiscal_documents_access_key_check',
      'mdfe_manifest_items_access_key_check',
    ]) {
      expect(migrationSql).toContain(`DROP CONSTRAINT "${constraint}"`)
      expect(migrationSql).toContain(`ADD CONSTRAINT "${constraint}"`)
    }

    expect(migrationSql).toContain('^[A-Z0-9]{12}[0-9]{2}$')
    expect(migrationSql).toContain('^[0-9]{6}[A-Z0-9]{12}[0-9]{26}$')
    expect(migrationSql).toContain('^[A-Z0-9]{8}$')

    for (const untouched of [
      'fleet_drivers_tax_id_check',
      'fleet_drivers_license_number_check',
      'trip_drivers_tax_id_check',
      'mdfe_manifest_drivers_tax_id_check',
    ]) {
      expect(migrationSql).not.toContain(untouched)
    }

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toContain(`~ '^[0-9]{14}$'`)
    expect(rollbackSql).toContain(`~ '^[0-9]{44}$'`)
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * A única migration destrutiva do repositório, e ela é destrutiva de propósito: o R$/km passou a
   * ser derivado, e manter a coluna deixaria dois números disputando qual é o custo. O que este
   * teste guarda é o recorte — um `drop column`, nomeado, e nenhuma tabela ou índice de arrasto.
   */
  test('drops the stored cost per kilometer as the single destructive step, with the column recreated on rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fuel_price_reference'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).toContain('DROP COLUMN "cost_per_kilometer"')
    expect(migrationSql.match(/\bDROP COLUMN\b/gi)).toHaveLength(1)
    expect(migrationSql).not.toMatch(/\bdrop\s+(table|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)

    expect(migrationSql).toContain('CREATE TABLE "fuel_price_references"')
    expect(migrationSql).toContain('CREATE TABLE "company_fuel_prices"')
    expect(migrationSql).toContain('ADD COLUMN "fuel_type"')
    expect(migrationSql).toContain('ADD COLUMN "other_costs_per_kilometer"')

    // A coluna volta vazia: o valor antigo era digitado, e recuperá-lo seria inventar dinheiro
    expect(rollbackSql).toContain('ADD COLUMN "cost_per_kilometer"')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 193 D4: o `receiver_check` novo é mais estreito que o antigo num caso só (`cargo` com nome,
   * que o canal `office` podia gravar). A verificação vem antes da troca, e o rollback recusa o que
   * apagaria — relação gravada, nome na foto do motorista, escolha de configuração.
   */
  test('versions who received the delivery with a pre-check and a rollback that refuses data', async () => {
    const directory = '20260926002743_delivery_proof_received_by'
    const migrationSql = await readMigrationFile(directory, 'migration.sql')
    const rollbackSql = await readMigrationFile(directory, 'rollback.sql')

    expect(migrationSql.indexOf('RAISE EXCEPTION')).toBeGreaterThan(-1)
    expect(migrationSql.indexOf('RAISE EXCEPTION')).toBeLessThan(
      migrationSql.indexOf('DROP CONSTRAINT "trip_delivery_proofs_receiver_check"'),
    )
    expect(migrationSql).not.toMatch(/\bdrop (table|column)\b/i)
    expect(rollbackSql).toStartWith('-- Copyright')
    expect(rollbackSql).toContain('Manual rollback only')
    for (const refusal of [
      'has received_by data',
      'has driver photos with receiver_name',
      'have a received_by choice',
    ]) {
      expect(rollbackSql.indexOf(refusal)).toBeGreaterThan(-1)
      expect(rollbackSql.indexOf(refusal)).toBeLessThan(rollbackSql.indexOf('DROP COLUMN'))
    }
  })

  test('does not run migrations from the API startup path', async () => {
    const mainSource = await Bun.file(new URL('../../src/main.ts', import.meta.url)).text()
    const migrationSource = await Bun.file(
      new URL('../../src/database/database-migration.service.ts', import.meta.url),
    ).text()

    expect(mainSource).not.toContain('runDatabaseMigrations')
    expect(mainSource).not.toContain('db:migrate')
    expect(migrationSource).toContain(`const MIGRATIONS_SCHEMA = 'drizzle'`)
    expect(migrationSource).not.toContain('DRIZZLE_MIGRATIONS_SCHEMA')
  })

  /**
   * A tabela de frete é cadastro da empresa, e o pagamento ao motorista é custo: as quatro tabelas
   * nascem com `company_id` e a classe do veículo nasce preenchida pelo rodado onde as duas tabelas
   * coincidem — deixar a frota inteira em branco obrigaria a redigitar veículo por veículo.
   */
  test('versions the freight regions and the vehicle freight class as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) =>
      name.endsWith('_freight_regions_and_vehicle_freight_class'),
    )
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    for (const table of [
      'freight_regions',
      'freight_region_cities',
      'freight_region_driver_rates',
      'fleet_driver_regions',
    ]) {
      expect(migrationSql).toContain(`CREATE TABLE "${table}"`)
      expect(migrationSql).toContain(
        `ALTER TABLE "${table}" ADD CONSTRAINT "${table}_company_id_companies_id_fk"`,
      )
    }
    // Chave natural da importação: reimportar a tabela do cliente atualiza, nunca duplica rota
    expect(migrationSql).toContain('CONSTRAINT "freight_regions_company_id_code_unique"')
    // ⚠️ BARRINHA/SP está em duas rotas com preços diferentes — cidade única por empresa recusaria
    expect(migrationSql).toContain(
      'CONSTRAINT "freight_region_cities_region_city_unique" UNIQUE("company_id","region_id","city","state")',
    )
    expect(migrationSql).toContain(
      'ALTER TABLE "fleet_vehicles" ADD COLUMN "freight_class" varchar(20)',
    )
    expect(migrationSql).toContain('fleet_vehicles_freight_class_check')
    // Cavalo mecânico e "Outros" ficam em branco: é onde VUC e 3/4 se escondem, e chutar põe preço errado
    expect(migrationSql).toMatch(
      /UPDATE "fleet_vehicles" SET "freight_class" = CASE "wheel_type"[\s\S]*WHEN '01' THEN 'truck'[\s\S]*WHEN '02' THEN 'toco'[\s\S]*WHEN '04' THEN 'van'[\s\S]*WHEN '05' THEN 'utility'[\s\S]*ELSE ''[\s\S]*END;/,
    )

    // O caminho de volta derruba o filho antes do pai — sem CASCADE, que arrastaria o que não é dele
    const dropOrder = [
      'fleet_driver_regions',
      'freight_region_cities',
      'freight_region_driver_rates',
      'freight_regions',
    ].map((table) => rollbackSql.indexOf(`DROP TABLE IF EXISTS "${table}"`))
    for (const position of dropOrder) {
      expect(position).toBeGreaterThan(0)
    }
    expect(dropOrder.indexOf(Math.max(...dropOrder))).toBe(dropOrder.length - 1)
    expect(rollbackSql).toContain(
      'ALTER TABLE "fleet_vehicles" DROP COLUMN IF EXISTS "freight_class"',
    )
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Aqui a migration é destrutiva de propósito — as duas colunas viram uma —, e o que salva o dado é
   * a ordem: o drizzle gera o `ADD` e os dois `DROP` colados, sem backfill nenhum entre eles.
   */
  test('versions the vehicle type merge with the backfill ahead of both drops', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_type'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).toContain(
      'ALTER TABLE "fleet_vehicles" ADD COLUMN "vehicle_type" varchar(20)',
    )
    // A classe digitada à mão vence o rodado sugerido: é ela que diz VUC e 3/4, que o rodado não nomeia
    expect(migrationSql).toMatch(
      /UPDATE "fleet_vehicles" SET "vehicle_type" = CASE[\s\S]*WHEN length\("freight_class"\) > 0 THEN "freight_class"[\s\S]*WHEN "wheel_type" = '01' THEN 'truck'[\s\S]*WHEN "wheel_type" = '06' THEN 'other'[\s\S]*ELSE ''[\s\S]*END;/,
    )
    const backfillPosition = migrationSql.indexOf('UPDATE "fleet_vehicles" SET "vehicle_type"')
    for (const column of ['wheel_type', 'freight_class']) {
      const dropPosition = migrationSql.indexOf(
        `ALTER TABLE "fleet_vehicles" DROP COLUMN "${column}"`,
      )
      expect(dropPosition).toBeGreaterThan(backfillPosition)
    }
    expect(migrationSql).toContain('CONSTRAINT "fleet_vehicles_vehicle_type_check"')
    expect(migrationSql).toContain("'motorcycle'")
    expect(migrationSql).toContain("'car'")

    // Volta recuperável: o rodado e a classe se reconstroem do tipo, e o CHECK antigo volta com eles
    expect(rollbackSql).toContain('ADD COLUMN IF NOT EXISTS "wheel_type"')
    expect(rollbackSql).toContain('ADD COLUMN IF NOT EXISTS "freight_class"')
    expect(rollbackSql).toContain('CONSTRAINT "fleet_vehicles_wheel_type_check"')
    expect(rollbackSql).toContain('CONSTRAINT "fleet_vehicles_freight_class_check"')
    expect(rollbackSql).toContain('DROP COLUMN IF EXISTS "vehicle_type"')
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions the driver contact and ANTT fields as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_driver_antt_contact'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    for (const column of ['linked_legal_name', 'email', 'rntrc', 'antt_category']) {
      expect(migrationSql).toContain(`ADD COLUMN "${column}"`)
      expect(migrationSql).toContain(`"fleet_drivers_${column}_check"`)
    }
    // A razão social pende do CNPJ, e não o contrário: ficha antiga tem CNPJ e nunca teve razão social
    expect(migrationSql).toContain('length("linked_legal_name") = 0 or length("linked_tax_id") > 0')
    // Mesma forma do RNTRC do proprietário do veículo, para o `~` e o Zod não divergirem
    expect(migrationSql).toContain('"rntrc" ~ \'^0?[0-9]{8}$\'')

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })
  test('versions the CNH category as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_driver_license_category'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('ADD COLUMN "license_category"')
    expect(migrationSql).toContain('"fleet_drivers_license_category_check"')
    // Ficha cadastrada antes deste campo não tem categoria, e ninguém a inventa numa migration
    expect(migrationSql).toContain('length("license_category") = 0')

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })
  test('versions the first-licence date as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_driver_first_license'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain('ADD COLUMN "first_license_at"')
    // O CHECK das datas é refeito na mesma instrução que o derruba: a tabela nunca fica sem piso
    expect(migrationSql).toContain(
      'DROP CONSTRAINT "fleet_drivers_dates_check", ADD CONSTRAINT "fleet_drivers_dates_check"',
    )
    expect(migrationSql).toContain('"first_license_at" >= date \'1900-01-01\'')

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    // O rollback devolve o CHECK às duas datas que ele cobria — largar a tabela sem ele é pior
    expect(rollbackSql).toContain('ADD CONSTRAINT "fleet_drivers_dates_check"')
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  test('versions one postal code index per address origin, partial where the column admits empty', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_addresses_postal_code_index'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    // Nenhuma origem tinha índice por CEP: a consulta da sugestão nasceria varrendo a tabela toda
    for (const indexName of POSTAL_CODE_INDEX_NAMES) {
      expect(migrationSql).toContain(`CREATE INDEX "${indexName}"`)
      expect(rollbackSql).toContain(`DROP INDEX IF EXISTS "${indexName}"`)
    }
    // O `where` não é otimização: a coluna admite vazio, e CEP vazio não é endereço de ninguém
    expect(migrationSql).toContain(
      'ON "fleet_drivers" ("company_id","postal_code") WHERE length("postal_code") > 0',
    )
    expect(migrationSql).toContain(
      'ON "mdfe_manifests" ("company_id","loading_postal_code") WHERE length("loading_postal_code") > 0',
    )
    expect(migrationSql).toContain(
      'ON "mdfe_manifests" ("company_id","discharge_postal_code") WHERE length("discharge_postal_code") > 0',
    )
    // `nfe_addresses` admite nulo em vez de vazio, e a coluna do perfil fiscal não admite nenhum dos dois
    expect(migrationSql).toContain(
      'ON "nfe_addresses" ("company_id","postal_code") WHERE "postal_code" is not null',
    )
    expect(migrationSql).toMatch(
      /ON "company_fiscal_profiles" \("company_id","postal_code"\);\s*(--|$)/,
    )

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * O elétrico entra nos três CHECKs de uma vez. Deixar um de fora deixaria o operador escolher o
   * produto no veículo e ser recusado pelo banco ao gravar o preço dele, com a mesma tela.
   */
  test('teaches the three fuel checks the energy, each rebuilt in the statement that drops it', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fuel_catalog_energy'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    for (const [table, constraint] of [
      ['fleet_vehicles', 'fleet_vehicles_fuel_type_check'],
      ['fuel_price_references', 'fuel_price_references_product_check'],
      ['company_fuel_prices', 'company_fuel_prices_product_check'],
    ]) {
      // O CHECK é refeito na mesma instrução que o derruba: a tabela nunca fica sem catálogo
      expect(migrationSql).toContain(
        `ALTER TABLE "${table}" DROP CONSTRAINT "${constraint}", ADD CONSTRAINT "${constraint}"`,
      )
      expect(rollbackSql).toContain(`ADD CONSTRAINT "${constraint}"`)
    }
    expect(migrationSql.match(/'eletrico'/g)).toHaveLength(3)
    // O caminho de volta é o catálogo de cinco produtos da ANP, e nenhum deles é energia
    expect(rollbackSql.match(/'eletrico'/g)).toBeNull()
    expect(rollbackSql.match(/'gnv'/g)).toHaveLength(3)

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * O segundo tanque é aditivo: o `ADD COLUMN` com default deixa toda ficha já gravada com um
   * combustível só, que é o que ela sempre disse. Só o custo é refeito, e na instrução que o derruba.
   */
  test('adds the second tank without touching the fleet already registered', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_fleet_vehicle_secondary_fuel'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(/\bdrop\s+(table|column|index|sequence|type|view)\b/i)
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)
    expect(migrationSql).toContain(
      `ALTER TABLE "fleet_vehicles" ADD COLUMN "secondary_fuel_type" varchar(20) DEFAULT '' NOT NULL`,
    )
    expect(migrationSql).toContain(
      `ALTER TABLE "fleet_vehicles" ADD COLUMN "secondary_average_consumption" numeric(6,2) DEFAULT '0' NOT NULL`,
    )
    // As duas metades do CHECK: consumo órfão de um lado, produto repetido do outro
    expect(migrationSql).toContain(
      'ADD CONSTRAINT "fleet_vehicles_secondary_fuel_check" CHECK (case when length("secondary_fuel_type") = 0 then "secondary_average_consumption" = 0',
    )
    expect(migrationSql).toContain('"secondary_fuel_type" <> "fuel_type"')
    expect(migrationSql).toContain(
      'ALTER TABLE "fleet_vehicles" DROP CONSTRAINT "fleet_vehicles_cost_check", ADD CONSTRAINT "fleet_vehicles_cost_check"',
    )

    // O custo volta a nomear cinco campos antes de a coluna sair; sair pela coluna levaria o CHECK inteiro
    const restoredCostCheck = rollbackSql.indexOf('ADD CONSTRAINT "fleet_vehicles_cost_check"')
    const droppedColumn = rollbackSql.indexOf(
      'DROP COLUMN IF EXISTS "secondary_average_consumption"',
    )
    expect(restoredCostCheck).toBeGreaterThan(0)
    expect(droppedColumn).toBeGreaterThan(restoredCostCheck)
    expect(rollbackSql).not.toContain('"secondary_average_consumption" >= 0')
    expect(rollbackSql).toContain('DROP COLUMN IF EXISTS "secondary_fuel_type"')

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })
  /**
   * A tarifa é pública e a escolha é da empresa: duas tabelas na mesma migration, uma sem
   * `company_id` de propósito e a outra ancorada no tenant. O rollback derruba as duas na ordem
   * inversa — a escolha antes da referência, para nenhuma linha ficar apontando para o vazio.
   */
  test('creates the public tariff beside the choice that is the company own', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_energy_tariff_reference'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(migrationSql).toContain('CREATE TABLE "energy_tariff_references"')
    expect(migrationSql).toContain('CREATE TABLE "company_energy_settings"')
    expect(migrationSql).toContain('"tusd_per_megawatt_hour" numeric(19,4) NOT NULL')
    expect(migrationSql).toContain('"te_per_megawatt_hour" numeric(19,4) NOT NULL')
    expect(migrationSql).toContain(`"adjustment_factor" numeric(6,4) DEFAULT '1.0000' NOT NULL`)
    expect(migrationSql).toContain('"energy_tariff_references_natural_unique"')
    // A referência pública não alcança empresa nenhuma; só a escolha tem a chave estrangeira
    expect(migrationSql).toContain(
      'ALTER TABLE "company_energy_settings" ADD CONSTRAINT "company_energy_settings_company_id_companies_id_fkey"',
    )
    expect(migrationSql).not.toContain('"energy_tariff_references_company_id"')

    const droppedSettings = rollbackSql.indexOf('DROP TABLE IF EXISTS "company_energy_settings"')
    const droppedReferences = rollbackSql.indexOf('DROP TABLE IF EXISTS "energy_tariff_references"')
    expect(droppedSettings).toBeGreaterThan(0)
    expect(droppedReferences).toBeGreaterThan(droppedSettings)

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })
  /**
   * O relógio das rotinas passa a viver no banco: a cadência é da instalação (por isso `job_schedules`
   * não tem `company_id`) e cada ciclo vira linha em `job_executions`. O índice parcial é o que
   * sustenta o `409` do botão — no máximo uma execução aberta por rotina —, e é o lease, não o
   * índice, que decide se a aberta ainda está viva: `now()` não é imutável e não entra em predicado.
   */
  test('versions the routine clock without lending it to a tenant', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_job_schedule_registry'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(migrationSql).toContain('CREATE TABLE "job_schedules"')
    expect(migrationSql).toContain('CREATE TABLE "job_executions"')
    expect(migrationSql).not.toMatch(/\bCREATE TYPE\b/i)

    // A cadência é do ambiente: uma empresa não muda o relógio das outras porque não o alcança
    const scheduleTable = migrationSql.slice(
      migrationSql.indexOf('CREATE TABLE "job_schedules"'),
      migrationSql.indexOf(');', migrationSql.indexOf('CREATE TABLE "job_schedules"')),
    )
    expect(scheduleTable).not.toContain('"company_id"')
    expect(scheduleTable).toContain('"interval_seconds" integer NOT NULL')
    expect(scheduleTable).toContain('"next_run_at" timestamp with time zone NOT NULL')
    // Pausa que não diz desde quando e por quem é rotina que morre calada
    expect(scheduleTable).toContain(
      'CHECK ("enabled" = ("paused_at" is null) and ("paused_at" is null) = ("paused_by" is null))',
    )

    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "job_executions_open_unique" ON "job_executions" ("job") WHERE "finished_at" is null',
    )
    // Execução encerrada não segura lease; é assim que a varredura de abandono destrava a rotina
    expect(migrationSql).toContain('CHECK ("finished_at" is null or "lease_expires_at" is null)')
    expect(migrationSql).toContain(
      'ALTER TABLE "job_executions" ADD CONSTRAINT "job_executions_company_id_companies_id_fkey"',
    )

    // As quatro rotinas nascem com o intervalo que os quatro `railway.json` declaram hoje
    expect(migrationSql).toContain('INSERT INTO "job_schedules"')
    for (const [job, intervalSeconds] of [
      ['nfe.distribution.pull', 900],
      ['fuel.price.pull', 604800],
      ['nfse.status.pull', 300],
      ['notification.schedules.run', 3600],
    ] as const) {
      expect(migrationSql).toContain(`('${job}', ${intervalSeconds}`)
    }

    const droppedExecutions = rollbackSql.indexOf('DROP TABLE IF EXISTS "job_executions"')
    const droppedSchedules = rollbackSql.indexOf('DROP TABLE IF EXISTS "job_schedules"')
    expect(droppedExecutions).toBeGreaterThan(0)
    expect(droppedSchedules).toBeGreaterThan(droppedExecutions)

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 144 T008 — o histórico da conversa publicada, append-only pelo mesmo padrão de
   * `audit_logs`/`trip_dispatch_snapshots`: a linha que registra uma versão nunca é alterada nem
   * apagada, e é o trigger — não convenção de código — que torna isso verdade.
   */
  test('versions the whatsapp flow graph history as an append-only table with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_whatsapp_flow_graph_versions'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(migrationSql).toContain('CREATE TABLE "whatsapp_flow_graph_versions"')
    expect(migrationSql).toContain(
      'CONSTRAINT "whatsapp_flow_graph_versions_company_flow_version_unique" UNIQUE("company_id","flow_key","version")',
    )
    expect(migrationSql).toMatch(
      /create function\s+"reject_whatsapp_flow_graph_versions_mutation"\s*\(\)/i,
    )
    expect(migrationSql).toMatch(
      /create trigger\s+"whatsapp_flow_graph_versions_append_only_trigger"[\s\S]*before update or delete on "whatsapp_flow_graph_versions"[\s\S]*execute function "reject_whatsapp_flow_graph_versions_mutation"\s*\(\)/i,
    )

    expect(rollbackSql).toContain('DROP TRIGGER "whatsapp_flow_graph_versions_append_only_trigger"')
    expect(rollbackSql).toContain('DROP FUNCTION "reject_whatsapp_flow_graph_versions_mutation"()')
    expect(rollbackSql).toContain('DROP TABLE "whatsapp_flow_graph_versions"')
    expect(rollbackSql).toContain('Refusing to roll back')
    const triggerPosition = rollbackSql.indexOf(
      'DROP TRIGGER "whatsapp_flow_graph_versions_append_only_trigger"',
    )
    const dropTablePosition = rollbackSql.indexOf('DROP TABLE "whatsapp_flow_graph_versions"')
    expect(triggerPosition).toBeGreaterThan(-1)
    expect(dropTablePosition).toBeGreaterThan(triggerPosition)
    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 153 RF1: a rota escolhida nasce inteira numa única escrita (D4) — traçado, distância, volta
   * e duração compartilham `planned_route_frozen_at`, e o CHECK garante que nenhuma chega sozinha.
   * `planned_toll`/`planned_toll_frozen_at` (spec 090 T11) não mudam: são gravados na mesma escrita
   * pelo caso de uso, mas continuam sob a guarda própria deles.
   */
  test('versions the trip planned route as an additive migration with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_trip_planned_route'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const migrationHash = createHash('sha256').update(migrationSql).digest('hex')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(migrationSql).not.toContain('"planned_toll"')
    for (const column of [
      'planned_route',
      'planned_distance_meters',
      'planned_return_distance_meters',
      'planned_duration_seconds',
      'planned_route_frozen_at',
    ]) {
      expect(migrationSql).toContain(`ADD COLUMN "${column}"`)
    }
    expect(migrationSql).toContain('ADD COLUMN "planned_route" jsonb;')
    expect(migrationSql).toContain('ADD COLUMN "planned_route_frozen_at" timestamp with time zone;')

    expect(migrationSql).toContain('CONSTRAINT "trips_planned_route_check" CHECK')
    expect(migrationSql).toContain(
      '("planned_route" is null) = ("planned_route_frozen_at" is null)',
    )
    expect(migrationSql).toContain(
      '("planned_distance_meters" is null) = ("planned_route_frozen_at" is null)',
    )
    expect(migrationSql).toContain(
      '("planned_return_distance_meters" is null) = ("planned_route_frozen_at" is null)',
    )
    expect(migrationSql).toContain(
      '("planned_duration_seconds" is null) = ("planned_route_frozen_at" is null)',
    )

    expect(migrationSql).toContain('CONSTRAINT "trips_planned_route_metrics_check" CHECK')
    expect(migrationSql).toContain(
      '("planned_distance_meters" is null or "planned_distance_meters" >= 0)',
    )
    expect(migrationSql).toContain(
      '("planned_return_distance_meters" is null or "planned_return_distance_meters" >= 0)',
    )
    expect(migrationSql).toContain(
      '("planned_duration_seconds" is null or "planned_duration_seconds" >= 0)',
    )

    expect(rollbackSql).toContain('DROP CONSTRAINT IF EXISTS "trips_planned_route_metrics_check"')
    expect(rollbackSql).toContain('DROP CONSTRAINT IF EXISTS "trips_planned_route_check"')
    for (const column of [
      'planned_route',
      'planned_distance_meters',
      'planned_return_distance_meters',
      'planned_duration_seconds',
      'planned_route_frozen_at',
    ]) {
      expect(rollbackSql).toContain(`DROP COLUMN IF EXISTS "${column}"`)
    }
    // Os dois CHECKs saem antes das colunas que eles referenciam, na mesma ordem inversa da migration.
    const metricsCheckPosition = rollbackSql.indexOf(
      'DROP CONSTRAINT IF EXISTS "trips_planned_route_metrics_check"',
    )
    const routeCheckPosition = rollbackSql.indexOf(
      'DROP CONSTRAINT IF EXISTS "trips_planned_route_check"',
    )
    const firstColumnDropPosition = rollbackSql.indexOf('DROP COLUMN IF EXISTS "planned_route"')
    expect(metricsCheckPosition).toBeGreaterThan(-1)
    expect(routeCheckPosition).toBeGreaterThan(metricsCheckPosition)
    expect(firstColumnDropPosition).toBeGreaterThan(routeCheckPosition)

    expect(rollbackSql).toContain(`"name" = '${directory}'`)
    expect(rollbackSql).toContain(`"hash" = '${migrationHash}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 220 RF24-RF28 (T6.3). Duas coisas que só um teste estático alcança:
   *
   * 1. **Nenhuma restrição valida no mesmo comando que a cria.** `trip_delivery_proofs` cresce com
   *    cada entrega; `ADD CONSTRAINT` validando toma ACCESS EXCLUSIVE e varre a tabela inteira, com
   *    o deploy segurando entrega e painel enquanto isso. São dezesseis restrições — basta uma
   *    esquecida para o ganho virar zero, e a esquecida não aparece em nenhum teste de banco: ele
   *    roda contra uma base vazia, onde varrer é instantâneo.
   * 2. **A chave de acesso da NF-e não cabe aqui.** `canhoto_read_number` guarda o número impresso
   *    (`varchar(9)`), nunca os 44 dígitos: as posições 7-20 da chave carregam o CNPJ do emitente, e
   *    produtor rural pessoa física põe o **CPF** no mesmo campo — seria PII em coluna que o painel
   *    devolve. O dado já existe em `nfe_documents.access_key`, e a FK composta liga os dois.
   */
  test('versions the canhoto conference as an additive migration that never validates inline', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_delivery_proof_canhoto_review'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)

    const reviewColumns = [
      'canhoto_review',
      'canhoto_review_origin',
      'canhoto_review_by_user_id',
      'canhoto_review_at',
      'canhoto_review_reason',
      'canhoto_review_note',
      'canhoto_read_number',
      'canhoto_read_series',
      'canhoto_read_source',
      'canhoto_read_document_id',
    ]
    for (const column of reviewColumns) expect(migrationSql).toContain(`ADD COLUMN "${column}"`)

    expect(migrationSql).toContain(
      'ADD COLUMN "canhoto_review" varchar(16) DEFAULT \'not_applicable\' NOT NULL;',
    )
    expect(migrationSql).toContain('ADD COLUMN "canhoto_read_number" varchar(9);')
    expect(migrationSql).toContain('ADD COLUMN "canhoto_read_series" varchar(3);')
    expect(migrationSql).not.toContain('access_key')

    const addedConstraints = [...migrationSql.matchAll(/ADD CONSTRAINT "([^"]+)"[^;]*;/gu)]
    expect(addedConstraints).toHaveLength(16)
    const semNotValid = addedConstraints.filter(([statement]) => !statement.includes('NOT VALID'))
    const semValidacao = addedConstraints.filter(
      ([, name]) =>
        !migrationSql.includes(
          `ALTER TABLE "trip_delivery_proofs" VALIDATE CONSTRAINT "${name ?? ''}";`,
        ),
    )
    expect(semNotValid.map(([, name]) => name)).toEqual([])
    expect(semValidacao.map(([, name]) => name)).toEqual([])

    expect(migrationSql).toContain(
      'FOREIGN KEY ("company_id","canhoto_read_document_id") REFERENCES "trip_documents"("company_id","id")',
    )
    // `= 'manual'` daria NULL com origem nula, e CHECK só reprova em FALSE: a linha incoerente passaria.
    expect(migrationSql).toContain(
      '("canhoto_review_by_user_id" is not null) = ("canhoto_review_origin" is not distinct from \'manual\')',
    )
    expect(migrationSql).toContain(
      '("canhoto_review_note" is not null) = ("canhoto_review_reason" is not distinct from \'other\')',
    )
    // Aprovação automática só existe atrás de código de barras — OCR nunca aprova sozinho (RF26).
    expect(migrationSql).toContain(
      '"canhoto_review" <> \'approved\' or "canhoto_review_origin" <> \'automatic\' or "canhoto_read_source" = \'barcode\'',
    )

    for (const [, name] of addedConstraints) {
      expect(rollbackSql).toContain(`DROP CONSTRAINT IF EXISTS "${name ?? ''}"`)
    }
    for (const column of reviewColumns) {
      expect(rollbackSql).toContain(`DROP COLUMN IF EXISTS "${column}"`)
    }
    const ultimaRestricaoDerrubada = rollbackSql.lastIndexOf('DROP CONSTRAINT IF EXISTS')
    const primeiraColunaDerrubada = rollbackSql.indexOf('DROP COLUMN IF EXISTS')
    expect(ultimaRestricaoDerrubada).toBeGreaterThan(-1)
    expect(primeiraColunaDerrubada).toBeGreaterThan(ultimaRestricaoDerrubada)

    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })
})

describe('CHECK trocado em tabela grande entra NOT VALID (spec 183 T903, achado C5)', () => {
  /**
   * `stored_objects` guarda todo XML, PDF e foto da base: trocar o CHECK de uma vez varre a tabela
   * sob ACCESS EXCLUSIVE e trava importação e upload durante o deploy. Adiciona `NOT VALID` e
   * valida em comando próprio, como as migrations irmãs desta spec.
   */
  test('a migration dos uploads da conversa não valida stored_objects no mesmo comando', async () => {
    const sql = await readFile(
      new URL(
        '../../drizzle/20260925111600_occurrence_conversation_uploads/migration.sql',
        import.meta.url,
      ),
      'utf8',
    )
    const add = sql.match(/ADD CONSTRAINT "stored_objects_purpose_check"[^;]*;/u)?.[0] ?? ''

    expect(add).toContain('NOT VALID')
    expect(sql).toContain(
      'ALTER TABLE "stored_objects" VALIDATE CONSTRAINT "stored_objects_purpose_check"',
    )
  })
})

describe('o estado do ponto entra aditivo e o histórico sem coordenada fica NULL (spec 196 D2)', () => {
  /**
   * Três coisas que só o teste estático alcança:
   *
   * 1. **O backfill não inventa `unavailable`.** Marcar vermelho o evento antigo seria afirmar que o
   *    GPS falhou num toque que, na app daquela época, nunca pediu posição. Derivar do canal é pior:
   *    `trip_stop_events.channel` é NOT NULL DEFAULT 'driver_app' e nunca teve backfill.
   * 2. **O `UPDATE` vem antes dos CHECKs.** O CHECK de consistência amarra `captured` à coordenada;
   *    validá-lo antes de preencher reprovaria toda linha que já tem ponto.
   * 3. **Nenhuma restrição valida no mesmo comando que a cria.** As duas tabelas crescem a cada
   *    entrega, e o teste de banco não pega isso: ele roda contra base vazia, onde varrer é grátis.
   */
  test('versions the event location state without touching the tables that have no point', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_event_location_stamp'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')

    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)

    // O cabeçalho explica o recorte e nomeia as tabelas de fora; as asserções olham só o SQL.
    const statements = migrationSql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')

    const locatedTables = ['trip_stop_events', 'trip_delivery_proofs'] as const
    for (const table of locatedTables) {
      expect(statements).toContain(
        `ALTER TABLE "${table}" ADD COLUMN "location_state" varchar(16);`,
      )
      expect(statements).toContain(
        `UPDATE "${table}" SET "location_state" = 'captured' WHERE "latitude" is not null;`,
      )
    }

    // A coluna nasce anulável e sem default — o histórico não ganha veredito que ninguém mediu.
    expect(statements).not.toContain('NOT NULL')
    expect(statements).not.toContain('DEFAULT')

    // As tabelas sem coluna de ponto são o resto da spec — a migration não as toca.
    for (const untouched of [
      'trip_status_events',
      'trip_stop_occurrences',
      'trip_document_occurrences',
      'trip_stop_order_events',
    ]) {
      expect(statements).not.toContain(untouched)
    }

    // O histórico sem coordenada fica NULL: nada aqui escreve 'unavailable' ou 'expired'.
    expect(statements).not.toContain(`= 'unavailable'`)
    expect(statements).not.toContain(`= 'expired'`)

    const backfillPosition = statements.lastIndexOf('UPDATE "trip_delivery_proofs"')
    const firstConstraintPosition = statements.indexOf('ADD CONSTRAINT')
    expect(backfillPosition).toBeGreaterThan(-1)
    expect(firstConstraintPosition).toBeGreaterThan(backfillPosition)

    const addedConstraints = [...statements.matchAll(/ADD CONSTRAINT "([^"]+)"[^;]*;/gu)]
    expect(addedConstraints).toHaveLength(4)
    const semNotValid = addedConstraints.filter(([statement]) => !statement.includes('NOT VALID'))
    expect(semNotValid.map(([, name]) => name)).toEqual([])
    for (const table of locatedTables) {
      for (const suffix of ['location_state_check', 'location_state_consistency_check']) {
        expect(statements).toContain(
          `ALTER TABLE "${table}" VALIDATE CONSTRAINT "${table}_${suffix}";`,
        )
      }
    }
    expect(statements).toContain(
      `CHECK ("location_state" is null or "location_state" in ('captured', 'unavailable', 'expired')) NOT VALID`,
    )
    expect(statements).toContain(
      `CHECK (("location_state" is not distinct from 'captured') = ("latitude" is not null)) NOT VALID`,
    )
    /** CHECK que avalia `NULL` passa: `is null or` aqui aceitaria a linha que ele existe para barrar. */
    expect(statements).not.toContain(`CHECK ("location_state" is null or (("location_state"`)

    for (const [, name] of addedConstraints) {
      expect(rollbackSql).toContain(`DROP CONSTRAINT IF EXISTS "${name ?? ''}"`)
    }
    expect(rollbackSql).toContain('DROP COLUMN IF EXISTS "location_state"')
    const ultimaRestricaoDerrubada = rollbackSql.lastIndexOf('DROP CONSTRAINT IF EXISTS')
    const primeiraColunaDerrubada = rollbackSql.indexOf('DROP COLUMN IF EXISTS')
    expect(ultimaRestricaoDerrubada).toBeGreaterThan(-1)
    expect(primeiraColunaDerrubada).toBeGreaterThan(ultimaRestricaoDerrubada)

    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })
  /**
   * A corretiva da T1.4: a migration anterior já está em staging e não se edita. O que ela precisa
   * garantir é que só o CHECK de canal da coordenada muda — nada de coluna — e que o rollback
   * recusa em vez de apagar posição de pessoa.
   */
  test('widens only the coordinate channel check and refuses a rollback that would drop whatsapp points', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) =>
      name.endsWith('_event_location_whatsapp_coordinate'),
    )
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const statements = migrationSql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')

    const tables = ['trip_status_events', 'trip_stop_occurrences', 'trip_document_occurrences']
    for (const table of tables) {
      const constraint = `${table}_coordinates_channel_check`
      expect(statements).toContain(
        `ALTER TABLE "${table}" DROP CONSTRAINT "${constraint}", ADD CONSTRAINT "${constraint}" CHECK ("latitude" is null or "channel" in ('driver_app', 'whatsapp')) NOT VALID;`,
      )
      expect(statements).toContain(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${constraint}";`)
      expect(rollbackSql).toContain(
        `ADD CONSTRAINT "${constraint}" CHECK ("latitude" is null or "channel" = 'driver_app');`,
      )
      expect(rollbackSql).toContain(`FROM "${table}"`)
    }

    // Só CHECK muda: nenhuma coluna, índice ou tabela entra ou sai.
    expect(statements).not.toMatch(
      /\b(ADD COLUMN|DROP COLUMN|CREATE INDEX|DROP INDEX|DROP TABLE)\b/u,
    )
    expect([...statements.matchAll(/ADD CONSTRAINT/gu)]).toHaveLength(3)
    expect(statements).not.toContain('NOT NULL')

    // O rollback aborta antes de alterar qualquer CHECK, e nunca anula a coordenada por conta própria.
    const refusalPosition = rollbackSql.indexOf('Rollback recusado')
    const firstAlterPosition = rollbackSql.indexOf('ALTER TABLE')
    expect(refusalPosition).toBeGreaterThan(-1)
    expect(firstAlterPosition).toBeGreaterThan(refusalPosition)
    expect(rollbackSql).not.toMatch(/^\s*UPDATE\b/imu)
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
  })

  /**
   * Três decisões da spec 222 que o teste de banco não protege, porque o plano de consulta só muda
   * com volume: o predicado do índice é literal, não carrega `kind` e a chave é só `created_at`.
   */
  test('creates the canhoto read queue index with a literal predicate and a nullable stamp', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_trip_canhoto_read_job'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    expect(migrationSql).not.toMatch(/^\s*(delete|truncate)\b/im)

    const statements = migrationSql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')

    expect(statements).toContain(
      'ALTER TABLE "trip_delivery_proofs" ADD COLUMN "canhoto_read_attempted_at" timestamp with time zone;',
    )
    expect(statements).not.toContain('NOT NULL')
    expect(statements).not.toContain('DEFAULT')
    expect(statements).not.toContain('UPDATE ')

    const indexStatement = statements.match(
      /CREATE INDEX "trip_delivery_proofs_canhoto_pending_idx"[^;]*;/u,
    )
    expect(indexStatement).not.toBeNull()
    expect(indexStatement?.[0]).toContain('("created_at")')
    expect(indexStatement?.[0]).toContain(
      `WHERE "canhoto_review" = 'pending' and "canhoto_read_source" is null and "canhoto_read_attempted_at" is null`,
    )
    expect(indexStatement?.[0]).not.toContain('"kind"')

    expect(statements).toContain(
      `INSERT INTO "job_schedules" ("job", "interval_seconds", "next_run_at") VALUES\n\t('trip.canhoto.read', 300, now());`,
    )

    const addedConstraints = [...statements.matchAll(/ADD CONSTRAINT "([^"]+)"[^;]*;/gu)]
    expect(addedConstraints.map(([, name]) => name)).toEqual([
      'job_executions_job_check',
      'job_schedules_job_check',
    ])
    expect(addedConstraints.filter(([statement]) => !statement.includes('NOT VALID'))).toEqual([])
    for (const table of ['job_executions', 'job_schedules']) {
      expect(statements).toContain(
        `ALTER TABLE "${table}" VALIDATE CONSTRAINT "${table}_job_check";`,
      )
      expect(statements).toContain(`'trip.canhoto.read'`)
    }

    expect(
      rollbackSql.indexOf('DROP INDEX "trip_delivery_proofs_canhoto_pending_idx"'),
    ).toBeGreaterThan(-1)
    expect(rollbackSql.indexOf('DROP COLUMN "canhoto_read_attempted_at"')).toBeGreaterThan(
      rollbackSql.indexOf('DROP INDEX "trip_delivery_proofs_canhoto_pending_idx"'),
    )
    expect(
      rollbackSql.indexOf(`DELETE FROM "job_schedules" WHERE "job" = 'trip.canhoto.read'`),
    ).toBeGreaterThan(rollbackSql.indexOf('DROP COLUMN "canhoto_read_attempted_at"'))
    const restoredChecks = rollbackSql.slice(
      rollbackSql.indexOf('ALTER TABLE "job_schedules" DROP CONSTRAINT'),
    )
    expect(restoredChecks).toContain('"job_schedules_job_check"')
    expect(restoredChecks).toContain('"job_executions_job_check"')
    expect(restoredChecks.split('DO $$')[0]).not.toContain(`'trip.canhoto.read'`)

    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /** Spec 344 T5d: o descarte do alerta é uma coluna anulável, sem default nem backfill. */
  test('adds the canhoto mismatch dismissal as a nullable column with a guarded rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_trip_canhoto_mismatch_dismissal'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const statements = migrationSql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')

    expect(statements.trim()).toBe(
      'ALTER TABLE "trip_delivery_proofs" ADD COLUMN "canhoto_mismatch_dismissed_at" timestamp with time zone;',
    )
    expect(rollbackSql).toContain('DROP COLUMN "canhoto_mismatch_dismissed_at"')
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /** O pedido de despacho do bot ao escritório é uma tabela nova, aditiva, com um pedido aberto por viagem. */
  test('creates the trip dispatch requests table additively with one open request per trip', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_trip_dispatch_requests'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')

    expect(migrationSql).toContain('CREATE TABLE "trip_dispatch_requests"')
    expect(migrationSql).toContain(
      `CREATE UNIQUE INDEX "trip_dispatch_requests_company_trip_open_unique" ON "trip_dispatch_requests" ("company_id","trip_id") WHERE "status" = 'open'`,
    )
    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(rollbackSql).toContain('DROP TABLE "trip_dispatch_requests"')
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 344 D7: a fila do OCR do Nº/Série tem carimbo próprio. As mesmas três decisões do índice
   * da 222 (literal, sem `kind`, só `created_at`), e o predicado **não** cita
   * `canhoto_read_attempted_at` — é o canhoto que o código de barras já tentou que o OCR precisa ler.
   */
  test('creates the canhoto OCR queue with its own nullable stamp and a literal predicate', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_trip_canhoto_ocr_attempt'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const statements = migrationSql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')

    expect(statements).toContain(
      'ALTER TABLE "trip_delivery_proofs" ADD COLUMN "canhoto_ocr_attempted_at" timestamp with time zone;',
    )
    for (const forbidden of ['NOT NULL', 'DEFAULT', 'UPDATE ', 'DELETE ', 'DROP ']) {
      expect(statements).not.toContain(forbidden)
    }
    const indexStatement = statements.match(
      /CREATE INDEX "trip_delivery_proofs_canhoto_ocr_pending_idx"[^;]*;/u,
    )
    expect(indexStatement?.[0]).toContain('("created_at")')
    expect(indexStatement?.[0]).toContain(
      `WHERE "canhoto_review" = 'pending' and "canhoto_read_source" is null and "canhoto_ocr_attempted_at" is null`,
    )
    expect(indexStatement?.[0]).not.toContain('"kind"')
    expect(indexStatement?.[0]).not.toContain('canhoto_read_attempted_at')

    expect(rollbackSql.indexOf('DROP COLUMN "canhoto_ocr_attempted_at"')).toBeGreaterThan(
      rollbackSql.indexOf('DROP INDEX "trip_delivery_proofs_canhoto_ocr_pending_idx"'),
    )
    expect(
      rollbackSql.indexOf('DROP INDEX "trip_delivery_proofs_canhoto_ocr_pending_idx"'),
    ).toBeGreaterThan(-1)
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
    expect(rollbackSql).not.toContain('canhoto_read_attempted_at')
  })

  /**
   * Spec 234 T1.5: a hora corrigida do evento e o índice do momento da entrega. O teste de banco roda
   * contra base vazia e não vê três coisas: o índice velho continua (para o rollback, a API velha o
   * usa), a expressão do novo é a da consulta, e o desvio é `bigint` (`integer` estoura em 24,8 dias).
   */
  test('adds the corrected event clock and the delivered moment index without touching the old one', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_delivered_moment_clock'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    expect(migrationSql).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)

    const statements = migrationSql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')

    expect(statements).toContain(
      'ALTER TABLE "trip_stop_events" ADD COLUMN "occurred_at" timestamp with time zone;',
    )
    for (const table of ['trip_stop_events', 'trip_delivery_proofs']) {
      expect(statements).toContain(`ALTER TABLE "${table}" ADD COLUMN "clock_offset_ms" bigint;`)
    }
    // Sem backfill: o evento antigo não tem desvio medido, e o veredito gravado não é recalculado.
    expect(statements).not.toContain('NOT NULL')
    expect(statements).not.toContain('DEFAULT')
    expect(statements).not.toContain('UPDATE ')
    expect(statements).not.toContain('trip_stop_events_company_delivered_at_idx')

    const indexStatement = statements.match(
      /CREATE INDEX "trip_stop_events_company_delivered_moment_idx"[^;]*;/u,
    )
    expect(indexStatement?.[0]).toContain(
      `("company_id",coalesce("occurred_at", "captured_at", "recorded_at")) WHERE "kind" = 'delivered'`,
    )

    const droppedIndex = rollbackSql.indexOf(
      'DROP INDEX IF EXISTS "trip_stop_events_company_delivered_moment_idx"',
    )
    expect(droppedIndex).toBeGreaterThan(-1)
    expect(rollbackSql.indexOf('DROP COLUMN IF EXISTS "occurred_at"')).toBeGreaterThan(droppedIndex)
    expect(rollbackSql.indexOf('DROP COLUMN IF EXISTS "clock_offset_ms"')).toBeGreaterThan(
      droppedIndex,
    )
    expect(rollbackSql).not.toContain('trip_stop_events_company_delivered_at_idx')

    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 196 T1.4: a pasta roda numa transação e o DROP + ADD toma ACCESS EXCLUSIVE até o COMMIT.
   * Sem `lock_timeout`, uma transação longa à frente enfileira o tráfego do motorista atrás da migration.
   */
  test('bounds the lock wait of the WhatsApp coordinate check migration and its rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) =>
      name.endsWith('_event_location_whatsapp_coordinate'),
    )
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const firstAlter = migrationSql.indexOf('ALTER TABLE')
    const migrationTimeout = migrationSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(firstAlter).toBeGreaterThan(-1)
    expect(migrationTimeout).toBeGreaterThan(-1)
    expect(migrationTimeout).toBeLessThan(firstAlter)
    expect(migrationSql.trimEnd()).toEndWith('SET LOCAL lock_timeout = DEFAULT;')

    const rollbackBegin = rollbackSql.indexOf('BEGIN;')
    const rollbackTimeout = rollbackSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(rollbackBegin).toBeGreaterThan(-1)
    expect(rollbackTimeout).toBeGreaterThan(rollbackBegin)
    expect(rollbackTimeout).toBeLessThan(rollbackSql.indexOf('ALTER TABLE'))
  })

  /**
   * Spec 237 T1.2 (ADR-0094): o perfil de recebimento é tabela nova e nada mais — nenhuma tabela
   * existente é alterada, e o rollback apaga só ela, sem CASCADE.
   */
  test('creates the contractor receiving profile table without touching existing tables', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_contractor_receiving_profiles'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    expect(migrationSql).toContain('CREATE TABLE "contractor_receiving_profiles"')
    expect(migrationSql.match(/ALTER TABLE "([a-z_]+)"/gu) ?? []).toEqual([
      'ALTER TABLE "contractor_receiving_profiles"',
      'ALTER TABLE "contractor_receiving_profiles"',
    ])
    expect(migrationSql).not.toMatch(/\bDROP\b/u)
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/u)
    expect(rollbackSql).toContain('DROP TABLE IF EXISTS "contractor_receiving_profiles";')
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 239 D1: tabela nova e cinco índices parciais por empresa, nada mais. O CHECK do prazo é a
   * última barreira da faixa 30–90, e o rollback recusa enquanto alguma empresa tiver decidido —
   * apagar essa decisão é escolha humana, não do script.
   */
  test('creates the location retention settings additively, with one company index per event table', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_location_retention_settings'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const statements = stripSqlComments(migrationSql)

    expect(statements).not.toMatch(DESTRUCTIVE_MIGRATION_PATTERN)
    expect(statements).not.toMatch(
      /\b(ALTER COLUMN|DROP COLUMN|DROP INDEX|DROP TABLE|CREATE TYPE)\b/u,
    )
    expect(statements).toContain('CREATE TABLE "company_location_retention_settings"')
    expect(statements).toContain('"purge_enabled" boolean DEFAULT false NOT NULL')
    expect(statements).toContain('"retention_days" integer DEFAULT 90 NOT NULL')
    expect(statements).toContain('"purge_effective_at" timestamp with time zone,')
    expect(statements).toContain(
      'CONSTRAINT "company_location_retention_settings_retention_days_check" CHECK ("retention_days" between 30 and 90)',
    )
    expect(statements).toContain(
      'CONSTRAINT "company_location_retention_settings_effective_at_check" CHECK (not "purge_enabled" or "purge_effective_at" is not null)',
    )
    expect(statements).toContain(
      'ADD CONSTRAINT "company_location_retention_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;',
    )

    const companyIndexes = [
      ['trip_delivery_proofs', 'created_at'],
      ['trip_document_occurrences', 'created_at'],
      ['trip_status_events', 'recorded_at'],
      ['trip_stop_events', 'created_at'],
      ['trip_stop_occurrences', 'created_at'],
    ] as const
    for (const [table, timeColumn] of companyIndexes) {
      const index = `${table}_company_located_${timeColumn}_idx`
      expect(statements).toContain(
        `CREATE INDEX "${index}" ON "${table}" ("company_id","${timeColumn}") WHERE "latitude" is not null;`,
      )
      expect(rollbackSql).toContain(`DROP INDEX IF EXISTS "${index}";`)
    }
    expect([...statements.matchAll(/CREATE INDEX/gu)]).toHaveLength(companyIndexes.length)
    expect(statements).not.toContain('CONCURRENTLY')

    // O rollback aborta antes de derrubar qualquer coisa, e nunca apaga a configuração sozinho.
    const rollbackStatements = stripSqlComments(rollbackSql)
    const refusalPosition = rollbackStatements.indexOf('Rollback recusado')
    expect(refusalPosition).toBeGreaterThan(-1)
    expect(rollbackStatements.indexOf('DROP INDEX')).toBeGreaterThan(refusalPosition)
    expect(rollbackStatements.indexOf('DROP TABLE')).toBeGreaterThan(refusalPosition)
    expect(rollbackStatements).not.toMatch(
      /\b(DELETE|TRUNCATE)\s+(FROM\s+)?"company_location_retention_settings"/iu,
    )
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toContain('deleted_migrations <> 1')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * `CREATE INDEX` comum toma SHARE nas cinco tabelas de evento e o segura até o COMMIT. Sem
   * `lock_timeout`, uma transação longa à frente enfileira toda escrita do motorista atrás dela.
   */
  test('bounds the lock wait of the location retention migration and its rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_location_retention_settings'))
    expect(directory).toBeString()

    const migrationSql = stripSqlComments(await readMigrationFile(directory ?? '', 'migration.sql'))
    const rollbackSql = stripSqlComments(await readMigrationFile(directory ?? '', 'rollback.sql'))
    const migrationTimeout = migrationSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(migrationTimeout).toBeGreaterThan(-1)
    expect(migrationTimeout).toBeLessThan(migrationSql.indexOf('CREATE TABLE'))
    expect(migrationTimeout).toBeLessThan(migrationSql.indexOf('CREATE INDEX'))
    expect(migrationSql.trimEnd()).toEndWith('SET LOCAL lock_timeout = DEFAULT;')

    const rollbackTimeout = rollbackSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(rollbackTimeout).toBeGreaterThan(rollbackSql.indexOf('BEGIN;'))
    expect(rollbackTimeout).toBeLessThan(rollbackSql.indexOf('DROP INDEX'))

    // Sem o lock da tabela de configuração, um `PUT` entre a contagem e o `DROP TABLE` sumiria em silêncio.
    const tableLock = rollbackSql.indexOf(
      'LOCK TABLE "company_location_retention_settings" IN ACCESS EXCLUSIVE MODE;',
    )
    expect(tableLock).toBeGreaterThan(rollbackTimeout)
    expect(tableLock).toBeLessThan(rollbackSql.indexOf('Rollback recusado'))
  })

  /**
   * Spec 237 T2.2 (ADR-0094 §6): a chegada, as notas e a trilha são tabelas novas; a única coisa
   * existente que muda é um índice em `nfe_participants`, com espera de lock limitada. A trilha é
   * append-only por trigger, e o rollback apaga na ordem inversa das FKs, sem CASCADE.
   */
  test('creates the cargo arrival tables, an append-only trail and one bounded index', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_cargo_arrivals'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    for (const table of ['cargo_arrivals', 'cargo_arrival_documents', 'cargo_arrival_events']) {
      expect(migrationSql).toContain(`CREATE TABLE "${table}"`)
    }
    expect(
      new Set([...migrationSql.matchAll(/ALTER TABLE "([a-z_]+)"/gu)].map((match) => match[1])),
    ).toEqual(new Set(['cargo_arrivals', 'cargo_arrival_documents', 'cargo_arrival_events']))
    expect(migrationSql).not.toMatch(/\bDROP\b/u)
    expect(migrationSql).toMatch(
      /create trigger\s+"cargo_arrival_events_append_only_trigger"[\s\S]*before update or delete on "cargo_arrival_events"[\s\S]*execute function "reject_cargo_arrival_events_mutation"\s*\(\)/iu,
    )
    const participantsIndex = migrationSql.indexOf('ON "nfe_participants"')
    const lockTimeout = migrationSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(lockTimeout).toBeGreaterThan(-1)
    expect(lockTimeout).toBeLessThan(participantsIndex)
    expect(migrationSql.indexOf('SET LOCAL lock_timeout = DEFAULT')).toBeGreaterThan(
      participantsIndex,
    )

    const dropOrder = ['cargo_arrival_events', 'cargo_arrival_documents', 'cargo_arrivals'].map(
      (table) => rollbackSql.indexOf(`DROP TABLE IF EXISTS "${table}";`),
    )
    expect(dropOrder.every((position) => position > -1)).toBeTrue()
    expect(dropOrder).toEqual(dropOrder.toSorted((left, right) => left - right))
    expect(
      rollbackSql.indexOf('DROP FUNCTION IF EXISTS "reject_cargo_arrival_events_mutation"'),
    ).toBeGreaterThan(-1)
    expect(rollbackSql).toContain(
      'DROP INDEX IF EXISTS "nfe_participants_company_role_tax_id_idx";',
    )
    const rollbackTimeout = rollbackSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(rollbackTimeout).toBeGreaterThan(rollbackSql.indexOf('BEGIN;'))
    expect(rollbackTimeout).toBeLessThan(rollbackSql.indexOf('DROP TRIGGER'))
    expect(rollbackTimeout).toBeLessThan(Math.min(...dropOrder))
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/u)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })

  /**
   * Spec 237 T4.2 (ADR-0094 §3/§4/§7): a prévia é feita só de tabelas novas — nenhuma existente é
   * alterada (a FK para `cargo_arrivals` e `nfe_documents` é criada do lado novo). A trilha é
   * append-only por trigger, e o rollback apaga na ordem inversa das FKs, sem CASCADE.
   */
  test('creates the cargo preview tables additively, with an append-only trail', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_cargo_previews'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const tables = [
      'cargo_preview_outbox',
      'cargo_preview_events',
      'contractor_recipient_aliases',
      'cargo_preview_items',
      'cargo_preview_route_loads',
      'cargo_preview_document_links',
      'cargo_previews',
    ]
    for (const table of tables) expect(migrationSql).toContain(`CREATE TABLE "${table}"`)
    expect(
      new Set([...migrationSql.matchAll(/ALTER TABLE "([a-z_]+)"/gu)].map((match) => match[1])),
    ).toEqual(new Set(tables))
    expect(stripSqlComments(migrationSql)).not.toMatch(/\bDROP\b|\bCREATE TYPE\b/u)
    expect(migrationSql).toMatch(
      /create trigger\s+"cargo_preview_events_append_only_trigger"[\s\S]*before update or delete on "cargo_preview_events"[\s\S]*execute function "reject_cargo_preview_events_mutation"\s*\(\)/iu,
    )

    const dropOrder = tables.map((table) => rollbackSql.indexOf(`DROP TABLE IF EXISTS "${table}";`))
    expect(dropOrder.every((position) => position > -1)).toBeTrue()
    expect(dropOrder).toEqual(dropOrder.toSorted((left, right) => left - right))
    expect(
      rollbackSql.indexOf('DROP FUNCTION IF EXISTS "reject_cargo_preview_events_mutation"'),
    ).toBeGreaterThan(-1)
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/u)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
    expect(rollbackSql).not.toContain('CASCADE')
  })
})

describe('os CHECKs da chegada tratam NULL (spec 237, revisão das Fases 1–2, M1)', () => {
  /**
   * A correção troca só os três CHECKs que viravam NULL, com `lock_timeout` antes do primeiro lock e
   * de volta ao padrão no fim; o rollback devolve as formas antigas sem apagar nada.
   */
  test('swaps the three null-blind checks under a bounded lock and restores them on rollback', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_cargo_arrival_check_null_holes'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const constraints = [
      'cargo_arrivals_separation_due_at_check',
      'cargo_arrival_documents_state_dates_check',
      'cargo_arrival_events_state_shape_check',
    ]
    const statements = stripSqlComments(migrationSql)
    expect(
      [...statements.matchAll(/ADD CONSTRAINT "([a-z_]+)"/gu)].map((match) => match[1]),
    ).toEqual(constraints)
    expect(
      [...statements.matchAll(/VALIDATE CONSTRAINT "([a-z_]+)"/gu)].map((match) => match[1]),
    ).toEqual(constraints)
    expect(statements).not.toMatch(
      /\bDROP (TABLE|COLUMN|INDEX)\b|\bCREATE\b|\bINSERT\b|\bUPDATE\b/u,
    )
    const timeout = migrationSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(timeout).toBeGreaterThan(-1)
    expect(timeout).toBeLessThan(migrationSql.indexOf('ALTER TABLE'))
    expect(migrationSql.trimEnd()).toEndWith('SET LOCAL lock_timeout = DEFAULT;')
    expect(migrationSql).toContain('"separated_at" is not null and "separated_at" >= "received_at"')
    expect(migrationSql).toContain(
      '("separation_window_hours" is null) = ("separation_due_at" is null)',
    )

    const rollbackTimeout = rollbackSql.indexOf("SET LOCAL lock_timeout = '3s'")
    expect(rollbackTimeout).toBeGreaterThan(rollbackSql.indexOf('BEGIN;'))
    expect(rollbackTimeout).toBeLessThan(rollbackSql.indexOf('ALTER TABLE'))
    for (const constraint of constraints) {
      expect(rollbackSql).toContain(`DROP CONSTRAINT IF EXISTS "${constraint}"`)
    }
    expect(rollbackSql).toContain(
      '"separation_state" = \'separated\' and "received_at" is not null and "separated_at" >= "received_at"',
    )
    expect(rollbackSql).toContain(`"name" = '${directory ?? ''}'`)
    expect(rollbackSql).not.toMatch(/\bDROP (TABLE|COLUMN)\b|CASCADE/u)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
  })
})

describe('a segunda via sai sem itens antes da CHECK da forma (spec 241)', () => {
  /**
   * Spec 241 (RF2, RF11): a ordem é a decisão. A CHECK da forma só entra depois do `UPDATE` que põe
   * a segunda via em `off` + `unset` na mesma instrução — antes dele, a linha `off` + `blocked`
   * derrubaria a migration. O rollback derruba as duas CHECKs antes da coluna que elas leem.
   */
  test('orders the items_mode column, its backfill and the shape check, and reverses it', async () => {
    const directories = await listMigrationDirectories()
    const directory = directories.find((name) => name.endsWith('_occurrence_type_items_mode'))
    expect(directory).toBeString()

    const migrationSql = await readMigrationFile(directory ?? '', 'migration.sql')
    const rollbackSql = await readMigrationFile(directory ?? '', 'rollback.sql')
    const addColumn = migrationSql.indexOf(
      `ALTER TABLE "company_occurrence_types" ADD COLUMN "items_mode" varchar(16) DEFAULT 'optional' NOT NULL;`,
    )
    const vocabularyCheck = migrationSql.indexOf(
      `ADD CONSTRAINT "company_occurrence_types_items_mode_check" CHECK ("items_mode" in ('required', 'optional', 'off'))`,
    )
    const backfill = migrationSql.search(
      /UPDATE "company_occurrence_types"\s+SET "items_mode" = 'off', "redelivery_policy" = 'unset'\s+WHERE "name" = 'Cliente pediu segunda via do boleto'\s+AND "stage" = 'delivery'\s+AND "flow" = 'document';/u,
    )
    const shapeCheck = migrationSql.indexOf(
      `ADD CONSTRAINT "company_occurrence_types_items_off_shape_check" CHECK ("items_mode" <> 'off' or "redelivery_policy" = 'unset')`,
    )
    expect(addColumn).toBeGreaterThanOrEqual(0)
    expect(vocabularyCheck).toBeGreaterThan(addColumn)
    expect(backfill).toBeGreaterThan(vocabularyCheck)
    expect(shapeCheck).toBeGreaterThan(backfill)
    expect(migrationSql).not.toMatch(/\bDROP\b|\bINSERT\b/u)

    const dropShape = rollbackSql.indexOf('"company_occurrence_types_items_off_shape_check"')
    const dropVocabulary = rollbackSql.indexOf('"company_occurrence_types_items_mode_check"')
    const dropColumn = rollbackSql.indexOf('DROP COLUMN IF EXISTS "items_mode"')
    expect(rollbackSql).toMatch(/^--[\s\S]*\bBEGIN;/u)
    expect(dropShape).toBeGreaterThan(0)
    expect(dropVocabulary).toBeGreaterThan(dropShape)
    expect(dropColumn).toBeGreaterThan(dropVocabulary)
    expect(rollbackSql).toContain(`WHERE "name" = '${directory ?? ''}'`)
    expect(rollbackSql.trimEnd()).toEndWith('COMMIT;')
  })
})
