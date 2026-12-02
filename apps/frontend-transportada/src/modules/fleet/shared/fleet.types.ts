/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { FuelProduct, FuelUnit } from '../../shared/fuel.constant'
import type { LoadingAccess } from '@/modules/shared/loadingAccess.constant'
import type { VehicleType } from '../../shared/vehicleType.constant'
import type { FleetDriverCoverageEntry } from './driverCoverage.service'

/** A origem do preço efetivo: a série pública da ANP ou o ajuste da própria transportadora. */
export const FLEET_FUEL_PRICE_SOURCE = ['anp', 'manual'] as const
export type FleetFuelPriceSource = (typeof FLEET_FUEL_PRICE_SOURCE)[number]

export const FLEET_VEHICLE_ROLE = ['traction', 'trailer'] as const
export type FleetVehicleRole = (typeof FLEET_VEHICLE_ROLE)[number]

export const FLEET_VEHICLE_STATUS = ['active', 'inactive'] as const
export type FleetVehicleStatus = (typeof FLEET_VEHICLE_STATUS)[number]

export const FLEET_VEHICLE_OWNERSHIP = ['own', 'aggregate', 'third_party'] as const
export type FleetVehicleOwnership = (typeof FLEET_VEHICLE_OWNERSHIP)[number]

/**
 * Lista fechada — texto livre gerava "prata metálico" e "PRATA" na mesma frota. A base é a tabela
 * do Denatran, que é o que o CRLV imprime; `azul_marinho`, `champanhe`, `creme`, `grafite` e
 * `turquesa` são tons de mercado que ela não nomeia. Alargar é seguro porque cor aqui é cadastro
 * nosso: nenhum documento fiscal a transmite — o MDF-e leva tpRod e tpCar, não a cor.
 */
export const VEHICLE_COLOR = [
  'amarela',
  'azul',
  'azul_marinho',
  'bege',
  'branca',
  'champanhe',
  'cinza',
  'creme',
  'dourada',
  'fantasia',
  'grafite',
  'grena',
  'laranja',
  'marrom',
  'prata',
  'preta',
  'rosa',
  'roxa',
  'turquesa',
  'verde',
  'vermelha',
] as const
export type VehicleColor = (typeof VEHICLE_COLOR)[number]

/** tpCar — 00 não aplicável, 01 aberta, 02 fechada/baú, 03 granelera, 04 porta container, 05 sider. */
export const MDFE_BODY_TYPE = ['00', '01', '02', '03', '04', '05'] as const
export type MdfeBodyType = (typeof MDFE_BODY_TYPE)[number]

/** tpProp — 0 TAC agregado, 1 TAC independente, 2 outros. */
export const MDFE_OWNER_TAX_REGIME = ['0', '1', '2'] as const
export type MdfeOwnerTaxRegime = (typeof MDFE_OWNER_TAX_REGIME)[number]

/** Os cinco tipos de chave Pix do Bacen — cópia por valor do que a API valida. */
export const PIX_KEY_TYPES = ['cpf', 'cnpj', 'email', 'phone', 'random'] as const
export type PixKeyType = (typeof PIX_KEY_TYPES)[number]

/**
 * Categoria da CNH, no catálogo do CONTRAN. Cópia por valor do que a API valida — o bundle não
 * carrega código dela —, e a ordem é a da carteira: da mais leve para a mais pesada, com as
 * combinadas logo depois da simples que elas somam.
 */
export const LICENSE_CATEGORIES = ['ACC', 'A', 'B', 'AB', 'C', 'AC', 'D', 'AD', 'E', 'AE'] as const
export type LicenseCategory = (typeof LICENSE_CATEGORIES)[number]

/**
 * O "ÓRG. EMISSOR" que a CNH imprime ao lado do documento de identidade — órgão do RG, não da
 * habilitação. Cópia por valor do catálogo da API, e `test/fleet/identity-document.contract.ts` é o
 * que garante que os dois não divergem. `OUTROS` fecha a lista porque o campo é fechado: sem ele, o
 * órgão de um estado que ninguém previu viraria cadastro impossível de concluir.
 */
export const IDENTITY_DOCUMENT_ISSUERS = [
  'SSP',
  'PC',
  'DETRAN',
  'SDS',
  'IFP',
  'IML',
  'DIC',
  'SJS',
  'SES',
  'PF',
  'MEX',
  'MAER',
  'MMA',
  'OAB',
  'CTPS',
  'RNE',
  'OUTROS',
] as const
export type IdentityDocumentIssuer = (typeof IDENTITY_DOCUMENT_ISSUERS)[number]

/** O RG não tem formato nacional: cada estado numera do seu jeito, com ponto, traço e letra. */
export const IDENTITY_DOCUMENT_MAX_LENGTH = 20

/** A UF é fechada em 27, e é o que a API valida: `/^[A-Z]{2}$/` aceita 'XX' que não existe. */
export const BRAZIL_STATE = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
] as const
export type BrazilState = (typeof BRAZIL_STATE)[number]

export const FLEET_DRIVER_STATUS = ['active', 'inactive'] as const
export type FleetDriverStatus = (typeof FLEET_DRIVER_STATUS)[number]

/**
 * Campo de lista fechada que precisa de saída: `list` escolhe da lista, `text` digita. Catálogo de
 * veículo e município compartilham o vocabulário — dois nomes para o mesmo par abriria a porta para
 * um lado chamar de `manual` o que o outro chama de `text`.
 */
export const FLEET_FIELD_ENTRY_MODE = { LIST: 'list', TEXT: 'text' } as const
export type FleetFieldEntryMode =
  (typeof FLEET_FIELD_ENTRY_MODE)[keyof typeof FLEET_FIELD_ENTRY_MODE]

export type FleetVehicleOwner = Readonly<{
  name: string
  rntrc: string
  state: string
  taxId: string
  taxRegime: MdfeOwnerTaxRegime
}>

/** Custos do veículo em decimal string: dinheiro em quatro casas, consumo em duas. */
export type FleetVehicleCostFields = Readonly<{
  acquisitionAmount: string
  annualInsuranceAmount: string
  annualVehicleTaxAmount: string
  averageConsumption: string
  monthlyInstallmentAmount: string
  otherCostsPerKilometer: string
  /** Consumo do segundo tanque; zero enquanto não houver produto secundário. */
  secondaryAverageConsumption: string
}>

/**
 * Parcela zerada fica de fora: `'0.0000'` diria custo zero, e o que houve foi não ter informado.
 * `primaryFuel` e `secondaryFuel` só aparecem com as duas parcelas — com uma só, `fuel` já é ela, e
 * repetir o valor ao lado não diria nada.
 */
export type FleetVehicleCostBreakdown = Readonly<{
  fuel?: string
  otherCosts?: string
  primaryFuel?: string
  secondaryFuel?: string
}>

/** Preço efetivo do combustível do veículo, com a origem e a semana de referência da ANP. */
export type FleetVehicleFuelPrice = Readonly<{
  pricePerUnit: string
  source: FleetFuelPriceSource
  unit: FuelUnit
  weekEndingOn: null | string
}>

/** Composição e totais já em moeda; `null` quando a parcela não existe. */
export type FleetVehicleCostSummary = Readonly<{
  costPerKilometer: null | string
  fuelCostPerKilometer: null | string
  monthlyFixedCost: null | string
  otherCostsPerKilometer: null | string
  /** As duas parcelas por trás da média, para o operador conferir contra as notas do posto. */
  primaryFuelCostPerKilometer: null | string
  secondaryFuelCostPerKilometer: null | string
}>

export type FleetVehicleBody = FleetVehicleCostFields &
  Readonly<{
    axleCount: number
    bodyType: MdfeBodyType
    /** Spec 085: por onde a carga entra e sai — campo da ficha, nunca deduzido do tipo. */
    loadingAccess: LoadingAccess
    brand: string
    capacityCubicMeters: string
    capacityKilograms: string
    /** Spec 088 R1: a medida do baú, em metros. Zero é ausência — o resolvedor exige as três. */
    cargoHeightMeters: string
    cargoLengthMeters: string
    cargoWidthMeters: string
    color: string
    /** Spec 147 D3: a carreta padrão do cavalo — a API a recusa fora de `tractor_unit`. */
    defaultTrailerVehicleId: null | string
    fleetNumber: string
    fuelType: FuelProduct
    /** Spec 095 D3: com a tag, o pedágio usa a automática da praça quando ela é conhecida. */
    hasAutomaticTollPayment: boolean
    model: string
    modelYear: number
    owner: FleetVehicleOwner | null
    ownership: FleetVehicleOwnership
    plate: string
    renavam: string
    role: FleetVehicleRole
    /** Vazio é um tanque só; preenchido, é sempre diferente de `fuelType`. */
    secondaryFuelType: '' | FuelProduct
    state: string
    tareWeightKilograms: string
    /** Vazio é legítimo só no implemento: é a tração que tem tipo, e o `tpRod` sai dele. */
    vehicleType: '' | VehicleType
  }>

export type FleetVehicleDetail = FleetVehicleBody &
  Readonly<{
    /** Derivado pela API — preço do combustível ÷ consumo, mais os outros custos por km. */
    costPerKilometer: null | string
    costPerKilometerBreakdown: FleetVehicleCostBreakdown | null
    costsUpdatedAt: null | string
    createdAt: string
    fuelPrice: FleetVehicleFuelPrice | null
    id: string
    /** Derivado pela API — prestação + (IPVA + seguro) ÷ 12. */
    monthlyFixedCost: null | string
    secondaryFuelPrice: FleetVehicleFuelPrice | null
    status: FleetVehicleStatus
    updatedAt: string
    version: string
  }>

export type FleetVehicleVersionInput = Readonly<{
  expectedVersion: string
  status: FleetVehicleStatus
  vehicleId: string
}>

export type FleetVehicleFilters = Readonly<{
  plateContains?: string
  roleEq?: FleetVehicleRole
  statusEq?: FleetVehicleStatus
}>

export type FleetVehiclePage = Readonly<{
  items: readonly FleetVehicleDetail[]
  nextCursor: null | string
}>

export type FleetCapabilities = Readonly<{ vehicleCatalog: boolean }>

export const FLEET_VEHICLE_CATALOG_SOURCE = ['fipe', 'none', 'unavailable'] as const
export type FleetVehicleCatalogSource = (typeof FLEET_VEHICLE_CATALOG_SOURCE)[number]

export type FleetVehicleCatalogOption = Readonly<{ code: string; name: string }>

export type FleetVehicleCatalogResult = Readonly<{
  items: readonly FleetVehicleCatalogOption[]
  source: FleetVehicleCatalogSource
}>

export type FleetVehicleCatalogBrandsInput = Readonly<{
  role: FleetVehicleRole
  vehicleType: '' | VehicleType
}>

export type FleetVehicleCatalogModelsInput = FleetVehicleCatalogBrandsInput &
  Readonly<{ brand: string }>

/** Endereço parcial é cadastro em andamento: cada campo vazio é ausência, não erro. */
export type FleetDriverAddress = Readonly<{
  city: string
  complement: string
  district: string
  number: string
  postalCode: string
  state: string
  street: string
}>

export type FleetDriverBody = Readonly<{
  /** A coordenada corrigida à mão; ausente é "não mexeram nela" (spec 097 D6). */
  homeCoordinate?: Readonly<{ latitude: string; longitude: string }>
  address: FleetDriverAddress
  /** Mesma categoria da ANTT que o proprietário do veículo declara ao MDF-e. */
  anttCategory: '' | MdfeOwnerTaxRegime
  /** Spec 149 D1: pode atuar como ajudante — a mesma pessoa dirige numa viagem e ajuda em outra. */
  canActAsHelper: boolean
  /**
   * Spec 149 D2: a diária própria de ajudante; vence a geral (`company_crew_settings`) quando
   * existe. `null` é "não tem diária própria, usa a geral".
   */
  helperDailyRate: null | string
  /**
   * Spec 100: este motorista amarra a carga com cinta.
   *
   * ⚠️ Ele muda a **planta da carga**: com a carga amarrada a pilha sobe até o teto do baú; sem ela a
   * altura para na esbeltez, porque coluna livre tomba na curva. Falso por padrão — supor cinta
   * desenharia pilha alta para quem não amarra.
   */
  securesCargo: boolean
  /** Naturalidade; a cidade pode existir sem a UF em ficha antiga, e nenhuma exige a outra. */
  birthCity: string
  birthDate: null | string
  birthState: string
  /** Diária que só este motorista recebe; ausente é null e a diária cai para a geral da empresa (spec 143 D7). */
  dailyAllowanceAmount: null | string
  email: string
  /** Filiação, como a CNH imprime. Opcional: nem toda carteira traz as duas linhas. */
  fatherName: string
  /** Data da primeira habilitação — o que a carteira imprime como "1ª habilitação". */
  firstLicenseAt: null | string
  /**
   * O "DOC. IDENTIDADE / ÓRG. EMISSOR / UF" que a CNH imprime — documento de identidade, não a
   * habilitação. O número não tem formato nacional, e as três metades são independentes.
   */
  identityDocument: string
  identityDocumentIssuer: '' | IdentityDocumentIssuer
  identityDocumentState: string
  /** Categoria da CNH; vazia enquanto a ficha não a declara. */
  licenseCategory: '' | LicenseCategory
  licenseExpiresAt: null | string
  /** Município do DETRAN que emitiu a carteira, com a UF ao lado. */
  licenseIssuedCity: string
  licenseIssuedState: string
  licenseNumber: string
  /**
   * Endereço da empresa do agregado — o do CNPJ de `linkedTaxId`, não o de quem dirige. Mesma
   * forma do residencial, e igualmente parcial.
   */
  linkedAddress: FleetDriverAddress
  /** Razão social da empresa do motorista; pende do CNPJ, e a metade contrária fica solta. */
  linkedLegalName: string
  /** CNPJ da empresa do motorista autônomo; vazio quando ele dirige só como pessoa física. */
  linkedTaxId: string
  membershipId: null | string
  motherName: string
  name: string
  nationality: string
  phone: string
  /** Chave usada para o pagamento dos fretes; vazia enquanto a ficha não a declara. */
  pixKey: string
  pixKeyType: '' | PixKeyType
  rntrc: string
  taxId: string
}>

/**
 * O agregado costuma dirigir o veículo dele; o motorista dirige o próprio ou o da empresa; o ajudante
 * não dirige (spec 235 D2) e não tem CNH. Cópia por
 * valor do catálogo da API: o bundle não carrega código dela, e a paridade é contrato de teste.
 */
/** O que o servidor respondeu ao pedido de acesso da ficha. */
export type FleetDriverAccessStatus = 'already-linked' | 'granted' | 'no-contact'

/** Ficha ativa que ainda não entra no app: sem usuário, convite aberto ou convite vencido. */
export type FleetDriverAccessRow = Readonly<{
  contact: string
  deliveredAt: string | null
  driverId: string
  expiresAt: string | null
  name: string
  state: 'expired' | 'invited' | 'no-user'
  taxId: string
  userId: string | null
}>

export const FLEET_DRIVER_PROFILES = ['aggregate', 'driver', 'helper'] as const
export type FleetDriverProfile = (typeof FLEET_DRIVER_PROFILES)[number]

/**
 * O vínculo não vem do formulário de criação: ele nasce do usuário que a criação abre. O que o
 * operador escolhe é o perfil desse usuário, e a API o recusa em qualquer outro corpo.
 */
export type FleetDriverCreateBody = Omit<FleetDriverBody, 'membershipId'> &
  Readonly<{ profile: FleetDriverProfile }>

/** Os campos do endereço que a busca da coordenada precisa, nos nomes que a tela imprime. */
export const DRIVER_HOME_FIELDS = ['street', 'number', 'city', 'state', 'postalCode'] as const
export type DriverHomeField = (typeof DRIVER_HOME_FIELDS)[number]

/**
 * Em que pé está a coordenada da casa — cópia por valor do catálogo da API, como `FUEL_TYPES` e
 * `VEHICLE_TYPES`: o bundle não carrega código da API. Mudou de um lado, mude do outro.
 *
 * ⚠️ Os quatro estados existem porque o remédio de cada um é distinto: `incomplete` pede cadastro e
 * **nomeia os campos**, `not_found` pede conferência do endereço já preenchido, `pending` só espera
 * o próximo salvamento, e `resolved` não pede nada.
 */
export const DRIVER_HOME_STATUSES = ['pending', 'resolved', 'incomplete', 'not_found'] as const
export type DriverHomeStatus = (typeof DRIVER_HOME_STATUSES)[number]

export type DriverHomeReport = Readonly<{
  missing: readonly DriverHomeField[]
  status: DriverHomeStatus
}>

export type FleetDriverDetail = FleetDriverBody &
  Readonly<{
    /** Spec 235 D2: falso é o ajudante puro. Só a leitura o traz — a API grava as colunas pelo perfil. */
    canDrive: boolean
    createdAt: string
    /** Spec 097 D6: onde a casa fica, e por que ela pode não ter coordenada. */
    home: DriverHomeReport
    homeLatitude: null | string
    homeLongitude: null | string
    id: string
    status: FleetDriverStatus
    updatedAt: string
    version: string
  }>

/** `ownedByDriver` é derivado na API comparando o dono do veículo com o CPF/CNPJ do motorista. */
export type FleetDriverVehicleLink = Readonly<{
  assignedAt: string
  id: string
  ownedByDriver: boolean
  vehicle: FleetVehicleDetail
}>

export type FleetDriverVehiclesInput = Readonly<{ driverId: string }>

export type FleetReplaceDriverVehiclesInput = Readonly<{
  driverId: string
  vehicleIds: readonly string[]
}>

export type FleetDriverRegionsInput = Readonly<{ driverId: string }>

/** A resposta da conferência prévia: um booleano por campo único, sem dizer de quem é a colisão. */
export type FleetDriverAvailability = Readonly<{
  emailTaken: boolean
  licenseNumberTaken: boolean
  taxIdTaken: boolean
}>

export type FleetDriverAvailabilityInput = Readonly<{
  /** A ficha aberta não colide consigo mesma; no cadastro novo ainda não há id. */
  driverId: null | string
  email: string
  licenseNumber: string
  signal?: AbortSignal
  taxId: string
}>

export type FleetReplaceDriverRegionsInput = Readonly<{
  driverId: string
  entries: readonly FleetDriverCoverageEntry[]
}>

export type FleetDriverVersionInput = Readonly<{
  driverId: string
  expectedVersion: string
  status: FleetDriverStatus
}>

export type FleetDriverFilters = Readonly<{
  nameContains?: string
  statusEq?: FleetDriverStatus
}>

/** Spec 159 RF10: a listagem traz a nota ao lado de cada motorista — `null` sem histórico. */
export type FleetDriverListItem = FleetDriverDetail & Readonly<{ score: number | null }>

/** ADR-0070 §5: as duas razões de penalidade — cópia por valor de `DRIVER_PENALTY_REASON` da API. */
export const DRIVER_PENALTY_REASONS = ['late_proof', 'missing_proof'] as const
export type DriverPenaltyReason = (typeof DRIVER_PENALTY_REASONS)[number]

/**
 * Spec 159 RF10, ADR-0070 §7: a ficha do motorista mostra o porquê da nota — nota fiscal, data da
 * entrega, motivo, pontos e quando expira. Nunca a coordenada da foto (dado pessoal de localização).
 */
export type FleetDriverPenalty = Readonly<{
  deliveredAt: string
  documentNumber: string
  expiresAt: string
  points: number
  reason: DriverPenaltyReason
  tripDocumentId: string
}>

/** Spec 352: os quatro ganhos — cópia por valor de `DRIVER_GAIN_KIND` da API. */
export const DRIVER_GAIN_KINDS = [
  'app_delivery',
  'ordered_flow',
  'punctual_photo',
  'whatsapp_punctual_photo',
] as const
export type DriverGainKind = (typeof DRIVER_GAIN_KINDS)[number]

export type FleetDriverGain = Readonly<{
  deliveredAt: string
  documentNumber: string
  kind: DriverGainKind
  points: number
  tripDocumentId: string
}>

export type FleetDriverScoreResult = Readonly<{
  /** Vazio quando a API ainda não devolve os ganhos (spec 352). */
  gains: readonly FleetDriverGain[]
  penalties: readonly FleetDriverPenalty[]
  score: number | null
}>

export type FleetDriverPage = Readonly<{
  items: readonly FleetDriverListItem[]
  nextCursor: null | string
}>

export type FleetVehicleFormState = FleetVehicleCostFields &
  Readonly<{
    axleCount: string
    /** Feature 147 D1: vazio até o operador escolher — só o cavalo nasce com '00' já preenchido. */
    bodyType: '' | MdfeBodyType
    /** Spec 085: por onde a carga entra e sai — campo da ficha, nunca deduzido do tipo. */
    loadingAccess: LoadingAccess
    brand: string
    capacityCubicMeters: string
    capacityKilograms: string
    cargoHeightMeters: string
    cargoLengthMeters: string
    cargoWidthMeters: string
    color: '' | VehicleColor
    /**
     * Feature 147 D3: `''` é "ainda não escolhido" — fora do cavalo o valor enviado é sempre `null`.
     */
    defaultTrailerVehicleId: string
    fleetNumber: string
    fuelType: FuelProduct
    hasAutomaticTollPayment: boolean
    model: string
    modelYear: string
    ownerName: string
    ownerRntrc: string
    ownerState: string
    ownerTaxId: string
    ownerTaxRegime: MdfeOwnerTaxRegime
    ownership: FleetVehicleOwnership
    plate: string
    renavam: string
    role: FleetVehicleRole
    secondaryFuelType: '' | FuelProduct
    state: string
    tareWeightKilograms: string
    vehicleType: '' | VehicleType
  }>

/** Datas viajam como string vazia no formulário: `null` é o que o corpo da API recebe. */
export type FleetDriverFormState = Readonly<{
  addressCity: string
  addressComplement: string
  addressDistrict: string
  addressNumber: string
  addressPostalCode: string
  /**
   * A coordenada da casa, como a tela a mostra — movida pelo alfinete ou vinda da busca. Só é
   * enviada quando o operador a move: omissão é silêncio, nunca ordem de apagar.
   */
  homeLatitude: null | string
  homeLongitude: null | string
  homeMoved: boolean
  addressState: string
  addressStreet: string
  anttCategory: string
  /** Spec 149 D1: pode atuar como ajudante — a mesma pessoa dirige numa viagem e ajuda em outra. */
  canActAsHelper: boolean
  /** Spec 235 D2: falso é o ajudante puro (sem CNH). Só lido da ficha; nunca sai no corpo. */
  canDrive: boolean
  /** Spec 149 D2: a diária própria de ajudante — `''` é "usa a geral da empresa". */
  helperDailyRate: string
  /** Spec 100: amarra a carga com cinta — libera a planta a empilhar até o teto do baú. */
  securesCargo: boolean
  birthCity: string
  birthDate: string
  birthState: string
  dailyAllowanceAmount: string
  email: string
  fatherName: string
  firstLicenseAt: string
  identityDocument: string
  identityDocumentIssuer: string
  identityDocumentState: string
  licenseCategory: string
  licenseExpiresAt: string
  licenseIssuedCity: string
  licenseIssuedState: string
  licenseNumber: string
  linkedAddressCity: string
  linkedAddressComplement: string
  linkedAddressDistrict: string
  linkedAddressNumber: string
  linkedAddressPostalCode: string
  linkedAddressState: string
  linkedAddressStreet: string
  linkedLegalName: string
  linkedTaxId: string
  motherName: string
  name: string
  nationality: string
  phone: string
  pixKey: string
  pixKeyType: string
  /** Só a criação o usa: a ficha carregada não o traz, porque a API não devolve papel de usuário. */
  profile: FleetDriverProfile
  rntrc: string
  /** Só do formulário: a API guarda um nome só, e o corpo junta as duas partes de volta. */
  surname: string
  taxId: string
}>

export type FleetListInput<TFilters> = Readonly<{
  cursor: null | string
  filters?: TFilters
  limit: number
}>

/** Spec 081: o par cru do cadastro, do jeito que `GET /fleet/driver-vehicles` o publica. */
export type FleetDriverVehiclePair = Readonly<{
  driverId: string
  vehicleId: string
}>
