/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { VehicleColor } from './fleet.types'

export const FLEET_VEHICLES_PATH = '/fleet/vehicles'
export const FLEET_DRIVERS_PATH = '/fleet/drivers'
/** Spec 081: o vínculo da empresa em pares — a fonte do pareamento da sugestão multi-veículo. */
export const FLEET_DRIVER_VEHICLE_LINKS_PATH = '/fleet/driver-vehicles'
export const FLEET_CAPABILITIES_PATH = '/fleet/capabilities'
export function driverAccessPath(driverId: string): string {
  return `${FLEET_DRIVERS_PATH}/${driverId}/access`
}
export const DRIVER_ACCESS_REPORT_PATH = `${FLEET_DRIVERS_PATH}/access-report`
export const DRIVER_AVAILABILITY_PATH = `${FLEET_DRIVERS_PATH}/availability`
/** Spec 159 RF10: a nota e as penalidades vigentes de um motorista. */
export function driverScorePath(driverId: string): string {
  return `${FLEET_DRIVERS_PATH}/${driverId}/score`
}
/** Spec 093: o catálogo de referência de baú por tipo, que a ficha consulta para sugerir. */
export const FLEET_VEHICLE_REFERENCES_PATH = '/fleet/vehicle-references'
export const FLEET_VEHICLE_CATALOG_BRANDS_PATH = '/fleet/vehicle-catalog/brands'
export const FLEET_VEHICLE_CATALOG_MODELS_PATH = '/fleet/vehicle-catalog/models'
export const FREIGHT_REGIONS_PATH = '/freight-regions'
/** Spec 154 RF1: o catálogo inteiro de praças, não só as que a operação já cruzou. */
export const TOLL_BOOTH_CATALOG_PATH = '/toll-booths'
/** Spec 154 RF3/RF4: extratos registrados e o botão que recarrega o catálogo a partir de um deles. */
export const TOLL_BOOTH_EXTRACTS_PATH = '/toll-booths/extracts'
export const TOLL_BOOTH_RELOAD_PATH = '/toll-booths/reload'
/** Spec 149/239: a diária geral do ajudante; `fleet.read` lê e `fleet.manage` grava. */
export const COMPANY_CREW_SETTINGS_PATH = '/company-crew-settings'
/** Spec 292 T1: o grupo de WhatsApp da ficha do motorista e a lista de grupos do Evolution. */
export const FLEET_WHATSAPP_GROUPS_PATH = '/fleet/whatsapp-groups'
export function driverWhatsappGroupPath(driverId: string): string {
  return `${FLEET_DRIVERS_PATH}/${driverId}/whatsapp-group`
}
/** Spec 091: o documento do motorista (CNH, RG, comprovante) — listar `fleet.read`, anexar `fleet.manage`, abrir `fleet.reveal`. */
export function driverAttachmentsPath(driverId: string): string {
  return `${FLEET_DRIVERS_PATH}/${driverId}/attachments`
}
export const FLEET_READ_PERMISSION = 'fleet.read'
export const FLEET_REVEAL_PERMISSION = 'fleet.reveal'
export const FLEET_MANAGE_PERMISSION = 'fleet.manage'

export const FLEET_ERROR = {
  FORBIDDEN: 'FLEET_FORBIDDEN',
  INVALID_DRAFT: 'FLEET_INVALID_DRAFT',
  REQUEST_FAILED: 'FLEET_REQUEST_FAILED',
  RESPONSE_INVALID: 'FLEET_RESPONSE_INVALID',
} as const

export const FLEET_VERSION_CONFLICT_ERROR = [
  'FLEET_VEHICLE_VERSION_CONFLICT',
  'FLEET_DRIVER_VERSION_CONFLICT',
  'FREIGHT_REGION_VERSION_CONFLICT',
] as const

/**
 * O mesmo padrão do CHECK de `freight_regions.code` e do Zod da rota. Conferir aqui não substitui a
 * API — evita que a pessoa descubra o formato do código por um 400 sem campo apontado.
 */
export const FREIGHT_REGION_CODE_PATTERN = /^[0-9]\.00[0-3]$/

export const FLEET_PAGE_SIZE = 25

/** Teto de segurança do laço de cursor da tabela de veículos — frota real não chega perto. */
export const FLEET_VEHICLE_LOAD_LIMIT = 2000

/** O formulário de veículo precisa do proprietário na lista, e ele pode estar na página cinco. */
export const FLEET_DRIVER_LOAD_LIMIT = 2000

/** A tabela de frete impressa do cliente tem dezenas de rotas; o teto existe para o laço, não para ela. */
export const FREIGHT_REGION_LOAD_LIMIT = 2000

export const DRIVER_AVAILABILITY_KEYS = ['emailTaken', 'licenseNumberTaken', 'taxIdTaken'] as const

/** Spec 159 RF10, ADR-0070 §7: a ficha do motorista — nota e o porquê dela. Sem coordenada nenhuma. */
export const DRIVER_PENALTY_KEYS = [
  'deliveredAt',
  'documentNumber',
  'expiresAt',
  'points',
  'reason',
  'tripDocumentId',
] as const

/** Spec 352: `gains` é opcional — a API anterior à spec não o devolve. */
export const DRIVER_GAIN_KEYS = [
  'deliveredAt',
  'documentNumber',
  'kind',
  'points',
  'tripDocumentId',
] as const

export const DRIVER_SCORE_RESULT_KEYS = ['penalties', 'score'] as const
export const DRIVER_SCORE_RESULT_OPTIONAL_KEYS = ['gains'] as const

export const FREIGHT_REGION_CITY_KEYS = ['city', 'state'] as const

export const FREIGHT_REGION_RATE_KEYS = ['driverAmount', 'freightClass'] as const

export const FREIGHT_REGION_KEYS = [
  'cities',
  'code',
  'createdAt',
  'id',
  'name',
  'rates',
  'status',
  'updatedAt',
  'version',
  'zone',
] as const

export const FREIGHT_REGION_BODY_KEYS = ['cities', 'code', 'name', 'rates'] as const

export const FREIGHT_REGION_IMPORT_KEYS = ['rates', 'regions'] as const

export const FREIGHT_REGION_IMPORT_SUMMARY_KEYS = ['created', 'deactivated', 'updated'] as const

export const FLEET_FEEDBACK_KEY_BY_ERROR: Readonly<Record<string, string>> = {
  // O convite abre o usuário no Keycloak, e é de lá que vem o e-mail repetido
  COMPANY_USER_CONTACT_TAKEN: 'emailTaken',
  FLEET_DRIVER_CONTACT_REQUIRED: 'contactRequired',
  FLEET_DRIVER_EMAIL_TAKEN: 'emailTaken',
  FLEET_DRIVER_LICENSE_NUMBER_TAKEN: 'licenseNumberTaken',
  FLEET_DRIVER_NOT_FOUND: 'driverNotFound',
  FLEET_DRIVER_PROFILE_EMPTY: 'profileEmpty',
  FLEET_DRIVER_MEMBERSHIP_NOT_FOUND: 'membershipNotFound',
  FLEET_DRIVER_MEMBERSHIP_TAKEN: 'membershipTaken',
  FLEET_DRIVER_TAX_ID_TAKEN: 'taxIdTaken',
  FLEET_DRIVER_VERSION_CONFLICT: 'versionConflict',
  FLEET_FORBIDDEN: 'readOnly',
  FLEET_INVALID_DRAFT: 'invalidDraft',
  FLEET_VEHICLE_BODY_TYPE_NOT_APPLICABLE: 'bodyTypeNotApplicable',
  FLEET_VEHICLE_BODY_TYPE_REQUIRED: 'bodyTypeRequired',
  FLEET_VEHICLE_DEFAULT_TRAILER_NOT_A_TRAILER: 'defaultTrailerNotATrailer',
  FLEET_VEHICLE_DEFAULT_TRAILER_REQUIRES_TRACTOR: 'defaultTrailerRequiresTractor',
  FLEET_VEHICLE_NOT_FOUND: 'vehicleNotFound',
  FLEET_VEHICLE_ROLE_CHANGE_BLOCKED: 'roleChangeBlocked',
  FLEET_VEHICLE_PLATE_TAKEN: 'plateTaken',
  FLEET_VEHICLE_VERSION_CONFLICT: 'versionConflict',
  FREIGHT_REGION_CODE_INVALID: 'regionForm.codeInvalid',
  FREIGHT_REGION_CODE_TAKEN: 'regionForm.codeTaken',
  FREIGHT_REGION_NOT_FOUND: 'regionForm.notFound',
  FREIGHT_REGION_VERSION_CONFLICT: 'versionConflict',
}

/** O tom real do CRLV vive em `:root`; aqui só o caminho até ele, para nenhum módulo pintar cor crua. */
export const VEHICLE_COLOR_SWATCH: Readonly<Record<VehicleColor, string>> = {
  amarela: 'var(--vehicle-color-amarela)',
  azul: 'var(--vehicle-color-azul)',
  azul_marinho: 'var(--vehicle-color-azul_marinho)',
  bege: 'var(--vehicle-color-bege)',
  branca: 'var(--vehicle-color-branca)',
  champanhe: 'var(--vehicle-color-champanhe)',
  cinza: 'var(--vehicle-color-cinza)',
  creme: 'var(--vehicle-color-creme)',
  dourada: 'var(--vehicle-color-dourada)',
  fantasia: 'var(--vehicle-color-fantasia)',
  grafite: 'var(--vehicle-color-grafite)',
  grena: 'var(--vehicle-color-grena)',
  laranja: 'var(--vehicle-color-laranja)',
  marrom: 'var(--vehicle-color-marrom)',
  prata: 'var(--vehicle-color-prata)',
  preta: 'var(--vehicle-color-preta)',
  rosa: 'var(--vehicle-color-rosa)',
  roxa: 'var(--vehicle-color-roxa)',
  turquesa: 'var(--vehicle-color-turquesa)',
  verde: 'var(--vehicle-color-verde)',
  vermelha: 'var(--vehicle-color-vermelha)',
}

export const OWNER_KEYS = ['name', 'rntrc', 'state', 'taxId', 'taxRegime'] as const

export const VEHICLE_COST_BREAKDOWN_KEYS = [
  'fuel',
  'otherCosts',
  'primaryFuel',
  'secondaryFuel',
] as const

export const VEHICLE_FUEL_PRICE_KEYS = ['pricePerUnit', 'source', 'unit', 'weekEndingOn'] as const

export const DRIVER_VEHICLE_LINK_KEYS = ['assignedAt', 'id', 'ownedByDriver', 'vehicle'] as const
export const DRIVER_VEHICLE_PAIR_KEYS = ['driverId', 'vehicleId'] as const

export const DRIVER_COVERAGE_KEYS = [
  'city',
  'code',
  'name',
  'regionId',
  'scope',
  'state',
  'zone',
] as const

/** A caixa de vínculos lista a frota inteira de uma vez; não há paginação dentro do formulário. */
export const FLEET_VEHICLE_OPTIONS_PAGE_SIZE = 100
/** As opções da caixa de vínculos têm chave própria, e quem grava veículo também as invalida. */
export const FLEET_VEHICLE_OPTIONS_QUERY_KEY = 'fleet-vehicle-options'
export const FLEET_DRIVER_OPTIONS_PAGE_SIZE = 100

/** Spec 154 D2: lista pequena e voltada a gente — não precisa do teto de 100 que a API aceita. */
export const TOLL_BOOTH_CATALOG_PAGE_SIZE = 20

export const VEHICLE_COST_KEYS = [
  'acquisitionAmount',
  'annualInsuranceAmount',
  'annualVehicleTaxAmount',
  'averageConsumption',
  'monthlyInstallmentAmount',
  'otherCostsPerKilometer',
  'secondaryAverageConsumption',
] as const

/** Tara e capacidade: decimais em pt-BR na tela, decimais na API, inteiros só na borda do MDF-e. */
export const VEHICLE_MEASURE_KEYS = [
  'capacityCubicMeters',
  'capacityKilograms',
  'cargoHeightMeters',
  'cargoLengthMeters',
  'cargoWidthMeters',
  'tareWeightKilograms',
] as const

export const VEHICLE_BODY_KEYS = [
  ...VEHICLE_COST_KEYS,
  'axleCount',
  'bodyType',
  'loadingAccess',
  'brand',
  'capacityCubicMeters',
  'capacityKilograms',
  'cargoHeightMeters',
  'cargoLengthMeters',
  'cargoWidthMeters',
  'color',
  /** Spec 147 D3: só existe em `tractor_unit` — nos demais tipos o valor enviado e devolvido é `null`. */
  'defaultTrailerVehicleId',
  'fleetNumber',
  'fuelType',
  'hasAutomaticTollPayment',
  'model',
  'modelYear',
  'owner',
  'ownership',
  'plate',
  'renavam',
  'role',
  'secondaryFuelType',
  'state',
  'tareWeightKilograms',
  'vehicleType',
] as const

export const VEHICLE_DETAIL_KEYS = [
  ...VEHICLE_BODY_KEYS,
  'costPerKilometer',
  'costPerKilometerBreakdown',
  'costsUpdatedAt',
  'createdAt',
  'fuelPrice',
  'id',
  'monthlyFixedCost',
  'secondaryFuelPrice',
  'status',
  'updatedAt',
  'version',
] as const

export const VEHICLE_FORM_KEYS = [
  ...VEHICLE_COST_KEYS,
  'axleCount',
  'bodyType',
  'loadingAccess',
  'brand',
  'capacityCubicMeters',
  'capacityKilograms',
  'cargoHeightMeters',
  'cargoLengthMeters',
  'cargoWidthMeters',
  'color',
  'defaultTrailerVehicleId',
  'fleetNumber',
  'fuelType',
  'hasAutomaticTollPayment',
  'model',
  'modelYear',
  'ownerName',
  'ownerRntrc',
  'ownerState',
  'ownerTaxId',
  'ownerTaxRegime',
  'ownership',
  'plate',
  'renavam',
  'role',
  'secondaryFuelType',
  'state',
  'tareWeightKilograms',
  'vehicleType',
] as const

/**
 * Só os campos de texto: o rascunho do formulário guarda `string` no `localStorage`, e
 * `hasAutomaticTollPayment` é o único booleano da ficha do veículo — fora daqui, nunca perdido do
 * `VEHICLE_FORM_KEYS` que valida as chaves conhecidas do rascunho.
 */
export const VEHICLE_DRAFT_FORM_KEYS = VEHICLE_FORM_KEYS.filter(
  (key) => key !== 'hasAutomaticTollPayment',
)

export const FLEET_CAPABILITY_KEYS = ['vehicleCatalog'] as const

export const DRIVER_ADDRESS_KEYS = [
  'city',
  'complement',
  'district',
  'number',
  'postalCode',
  'state',
  'street',
] as const

export const DRIVER_BODY_KEYS = [
  'address',
  'anttCategory',
  /**
   * Spec 149 D1/D2: pode atuar como ajudante, e a diária própria dele. ⚠️ Mesmo defeito do
   * `securesCargo` logo abaixo — API subiu com os dois campos e o frontend não sabia: toda linha
   * reprovava `hasOnlyKeys`/`hasEveryKey`, e a tabela de motoristas virava "Não foi possível
   * carregar a frota" (28/09/2026, staging).
   */
  'canActAsHelper',
  'helperDailyRate',
  /**
   * Spec 100: amarra a carga com cinta. ⚠️ Como todo campo desta lista, **a API sobe antes do
   * frontend**: com o corpo antigo `hasEveryKey` recusa toda linha e a tabela de motoristas
   * renderiza vazia — 200 na rede, nada no console, nenhum erro na tela.
   */
  'securesCargo',
  'birthCity',
  'birthDate',
  'birthState',
  'dailyAllowanceAmount',
  'email',
  'fatherName',
  'firstLicenseAt',
  'identityDocument',
  'identityDocumentIssuer',
  'identityDocumentState',
  'licenseCategory',
  'licenseExpiresAt',
  'licenseIssuedCity',
  'licenseIssuedState',
  'licenseNumber',
  'linkedAddress',
  'linkedLegalName',
  'linkedTaxId',
  'membershipId',
  'motherName',
  'name',
  'nationality',
  'phone',
  'pixKey',
  'pixKeyType',
  'rntrc',
  'taxId',
] as const

/**
 * O vínculo nasce do usuário que a criação abre, não do formulário: a API recusa `membershipId` no
 * POST e não recebe `profile` no PATCH.
 */
export const DRIVER_CREATE_BODY_KEYS = [
  'address',
  'anttCategory',
  /** Spec 149 D1/D2: a API exige `canActAsHelper` no corpo — sem ele, criar motorista dá 400. */
  'canActAsHelper',
  'helperDailyRate',
  /** Spec 100: amarra a carga com cinta — a planta lê isso para decidir a altura da pilha. */
  'securesCargo',
  'birthCity',
  'birthDate',
  'birthState',
  'dailyAllowanceAmount',
  'email',
  'fatherName',
  'firstLicenseAt',
  'identityDocument',
  'identityDocumentIssuer',
  'identityDocumentState',
  'licenseCategory',
  'licenseExpiresAt',
  'licenseIssuedCity',
  'licenseIssuedState',
  'licenseNumber',
  'linkedAddress',
  'linkedLegalName',
  'linkedTaxId',
  'motherName',
  'name',
  'nationality',
  'phone',
  'pixKey',
  'pixKeyType',
  'profile',
  'rntrc',
  'taxId',
] as const

/** O formulário achata o endereço com prefixo, como o do veículo faz com o proprietário. */
export const DRIVER_FORM_KEYS = [
  'addressCity',
  'addressComplement',
  'addressDistrict',
  'addressNumber',
  'addressPostalCode',
  'addressState',
  'addressStreet',
  'anttCategory',
  'birthCity',
  'birthDate',
  'birthState',
  'dailyAllowanceAmount',
  'email',
  'fatherName',
  'firstLicenseAt',
  'identityDocument',
  'identityDocumentIssuer',
  'identityDocumentState',
  'licenseCategory',
  'licenseExpiresAt',
  'licenseIssuedCity',
  'licenseIssuedState',
  'licenseNumber',
  'linkedAddressCity',
  'linkedAddressComplement',
  'linkedAddressDistrict',
  'linkedAddressNumber',
  'linkedAddressPostalCode',
  'linkedAddressState',
  'linkedAddressStreet',
  'linkedLegalName',
  'linkedTaxId',
  'motherName',
  'name',
  'nationality',
  'phone',
  'pixKey',
  'pixKeyType',
  'profile',
  'rntrc',
  'surname',
  'taxId',
] as const

export const DRIVER_DETAIL_KEYS = [
  ...DRIVER_BODY_KEYS,
  /** Spec 235 D2: só leitura — nenhum corpo de escrita o carrega, o PATCH é strict. */
  'canDrive',
  'createdAt',
  /**
   * ⚠️ Spec 097 D6. Como todo campo desta lista, **a API sobe antes do frontend**: com o corpo
   * antigo, `hasEveryKey` recusa toda linha e a tabela de motoristas renderiza vazia — 200 na rede,
   * nada no console, nenhum erro na tela. É o mesmo defeito de `VEHICLE_DETAIL_KEYS`.
   */
  'home',
  'homeLatitude',
  'homeLongitude',
  'id',
  'status',
  'updatedAt',
  'version',
] as const
