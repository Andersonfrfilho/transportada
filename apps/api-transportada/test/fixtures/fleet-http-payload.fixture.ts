/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type {
  FleetDriver,
  FleetDriverPage,
  FleetDriverVehicleAssignment,
  FleetDriverVehicleLink,
  FleetDriverVehiclePair,
  FleetVehicle,
  FleetVehiclePage,
} from '../../src/fleet/application/fleet.port'
import type { DriverScoreResult } from '../../src/fleet/domain/driver-score.policy'

export const FLEET_VEHICLES_PATH = '/fleet/vehicles'
export const FLEET_DRIVERS_PATH = '/fleet/drivers'
export const FRONTEND_ORIGIN = 'http://127.0.0.1:53000'
export const CORRELATION_ID = 'fleet-http-correlation'
export const COMPANY_ID = '00000000-0000-4000-8000-000000000901'
export const VEHICLE_ID = '00000000-0000-4000-8000-000000000911'
export const DRIVER_ID = '00000000-0000-4000-8000-000000000912'
export const MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000902'
export const DRIVER_OWNED_VEHICLE_ID = '00000000-0000-4000-8000-000000000913'
export const LINK_ID = '00000000-0000-4000-8000-000000000914'
export const OWNED_LINK_ID = '00000000-0000-4000-8000-000000000915'

export const CREATE_VEHICLE_BODY = {
  acquisitionAmount: '0.0000',
  annualInsuranceAmount: '0.0000',
  annualVehicleTaxAmount: '0.0000',
  averageConsumption: '0.00',
  axleCount: 0,
  bodyType: '00',
  loadingAccess: 'rear',
  brand: '',
  capacityCubicMeters: '90.00',
  cargoHeightMeters: '0.00',
  cargoLengthMeters: '0.00',
  cargoWidthMeters: '0.00',
  capacityKilograms: '27000.00',
  color: '',
  defaultTrailerVehicleId: null,
  fleetNumber: '',
  fuelType: 'diesel-s10',
  hasAutomaticTollPayment: false,
  model: '',
  modelYear: 0,
  monthlyInstallmentAmount: '0.0000',
  otherCostsPerKilometer: '0.0000',
  owner: null,
  ownership: 'own',
  plate: 'ABC1D23',
  renavam: '12345678901',
  role: 'traction',
  secondaryAverageConsumption: '0.00',
  secondaryFuelType: '',
  state: 'SP',
  tareWeightKilograms: '8000.00',
  vehicleType: 'tractor_unit',
} as const

export const CREATE_TRAILER_BODY = {
  ...CREATE_VEHICLE_BODY,
  bodyType: '01',
  loadingAccess: 'rear',
  plate: 'XYZ9A88',
  role: 'trailer',
  vehicleType: '',
} as const

export const THIRD_PARTY_OWNER_BODY = {
  name: 'Agregado Transportes Ltda',
  rntrc: '12345678',
  state: 'MG',
  taxId: '12345678000195',
  taxRegime: '1',
} as const

export const UPDATE_VEHICLE_BODY = {
  ...CREATE_VEHICLE_BODY,
  expectedVersion: '1',
  status: 'active',
} as const

export const EMPTY_DRIVER_ADDRESS = {
  city: '',
  complement: '',
  district: '',
  number: '',
  postalCode: '',
  state: '',
  street: '',
} as const

/** Spec 143 D5/D6: a diária combinada só deste motorista — `null` é o normal, vale o valor da empresa. */
export const DAILY_ALLOWANCE_AMOUNT = '180.0000'

export const DRIVER_FIELDS = {
  address: EMPTY_DRIVER_ADDRESS,
  linkedAddress: EMPTY_DRIVER_ADDRESS,
  anttCategory: '',
  canActAsHelper: false,
  helperDailyRate: null,
  securesCargo: false,
  birthCity: 'Ribeirao Preto',
  birthDate: null,
  birthState: 'SP',
  dailyAllowanceAmount: null,
  email: 'jose.silva@example.com',
  fatherName: 'Antonio da Silva',
  licenseCategory: 'E',
  firstLicenseAt: null,
  identityDocument: '12.345.678-9',
  identityDocumentIssuer: 'SSP',
  identityDocumentState: 'SP',
  licenseExpiresAt: null,
  licenseIssuedCity: 'Ribeirao Preto',
  licenseIssuedState: 'SP',
  licenseNumber: '12345678901',
  linkedLegalName: '',
  linkedTaxId: '',
  motherName: 'Maria da Silva',
  name: 'Jose da Silva',
  nationality: 'Brasileira',
  phone: '11988887777',
  pixKey: '',
  pixKeyType: '',
  rntrc: '',
  taxId: '12345678901',
} as const

/** O vínculo nasce com o usuário que a criação abre, então `membershipId` não é campo do POST. */
export const CREATE_DRIVER_BODY = { ...DRIVER_FIELDS, profile: 'driver' } as const

/** A resposta da conferência prévia: um booleano por campo único, sem dizer de quem é a colisão. */
export const DRIVER_AVAILABILITY = {
  emailTaken: true,
  licenseNumberTaken: false,
  taxIdTaken: true,
} as const

/** O que a aplicação entrega ao repositório: o vínculo já resolvido, e nenhum perfil. */
export const DRIVER_INPUT = { ...DRIVER_FIELDS, membershipId: null } as const

export const LINKED_COMPANY_TAX_ID = '12345678000195'

export const UPDATE_DRIVER_BODY = {
  ...DRIVER_FIELDS,
  expectedVersion: '1',
  membershipId: MEMBERSHIP_ID,
  status: 'active',
} as const

export const VEHICLE: FleetVehicle = {
  ...CREATE_VEHICLE_BODY,
  costPerKilometer: null,
  costPerKilometerBreakdown: null,
  costsUpdatedAt: null,
  createdAt: '2026-07-28T12:00:00.000Z',
  fuelPrice: null,
  id: VEHICLE_ID,
  monthlyFixedCost: null,
  secondaryFuelPrice: null,
  status: 'active',
  updatedAt: '2026-07-28T12:00:00.000Z',
  version: '1',
}

/** Consumo e outros custos informados, com preço efetivo do diesel na UF da empresa. */
export const DERIVED_COST_VEHICLE: FleetVehicle = {
  ...VEHICLE,
  averageConsumption: '12.00',
  costPerKilometer: '0.9567',
  costPerKilometerBreakdown: { fuel: '0.4567', otherCosts: '0.5000' },
  fuelPrice: {
    pricePerUnit: '5.4800',
    source: 'manual',
    unit: 'litre',
    weekEndingOn: '2026-08-08',
  },
  otherCostsPerKilometer: '0.5000',
}

/** Flex: os dois tanques com preço, e a parcela de combustível do R$/km é a média das duas. */
export const TWO_TANK_VEHICLE: FleetVehicle = {
  ...DERIVED_COST_VEHICLE,
  costPerKilometer: '0.9909',
  costPerKilometerBreakdown: {
    fuel: '0.4909',
    otherCosts: '0.5000',
    primaryFuel: '0.4567',
    secondaryFuel: '0.5250',
  },
  secondaryAverageConsumption: '8.00',
  secondaryFuelPrice: {
    pricePerUnit: '4.2000',
    source: 'anp',
    unit: 'litre',
    weekEndingOn: '2026-08-08',
  },
  secondaryFuelType: 'etanol-hidratado',
}

/** Sem consumo informado: a parcela de combustível não existe e é omitida da composição. */
export const OTHER_COSTS_ONLY_VEHICLE: FleetVehicle = {
  ...VEHICLE,
  costPerKilometer: '0.5000',
  costPerKilometerBreakdown: { otherCosts: '0.5000' },
  otherCostsPerKilometer: '0.5000',
}

export const DRIVER: FleetDriver = {
  ...DRIVER_INPUT,
  canDrive: true,
  createdAt: '2026-07-28T12:00:00.000Z',
  /** Ficha sem endereço: o aviso nomeia os campos, e é o estado normal de quem nasce em branco. */
  home: { missing: ['street', 'number', 'city', 'state', 'postalCode'], status: 'incomplete' },
  homeLatitude: null,
  homeLongitude: null,
  id: DRIVER_ID,
  status: 'active',
  updatedAt: '2026-07-28T12:00:00.000Z',
  version: '1',
}

export const DRIVER_OWNED_VEHICLE: FleetVehicle = {
  ...VEHICLE,
  id: DRIVER_OWNED_VEHICLE_ID,
  owner: {
    name: 'Jose da Silva Transportes',
    rntrc: '12345678',
    state: 'SP',
    taxId: LINKED_COMPANY_TAX_ID,
    taxRegime: '1',
  },
  ownership: 'aggregate',
  plate: 'QRS4E56',
}

export const DRIVER_VEHICLE_LINKS: readonly FleetDriverVehicleLink[] = [
  { assignedAt: '2026-07-28T12:00:00.000Z', id: LINK_ID, vehicle: VEHICLE },
  { assignedAt: '2026-07-29T12:00:00.000Z', id: OWNED_LINK_ID, vehicle: DRIVER_OWNED_VEHICLE },
]

export const DRIVER_VEHICLE_ASSIGNMENTS: readonly FleetDriverVehicleAssignment[] = [
  { ...DRIVER_VEHICLE_LINKS[0]!, ownedByDriver: false },
  { ...DRIVER_VEHICLE_LINKS[1]!, ownedByDriver: true },
]

/** Spec 081: o mesmo motorista com os dois veículos — é o caso ambíguo do pareamento. */
export const DRIVER_VEHICLE_PAIRS: readonly FleetDriverVehiclePair[] = [
  { driverId: DRIVER_ID, vehicleId: VEHICLE_ID },
  { driverId: DRIVER_ID, vehicleId: DRIVER_OWNED_VEHICLE_ID },
]

export const VEHICLE_PAGE: FleetVehiclePage = { items: [VEHICLE], nextCursor: null }

export const DRIVER_PAGE: FleetDriverPage = { items: [DRIVER], nextCursor: null }

/** Spec 159 T8: a ficha da nota — uma penalidade de foto ausente e um ganho (spec 352), sem nenhuma coordenada. */
export const DRIVER_SCORE: DriverScoreResult = {
  gains: [
    {
      deliveredAt: new Date('2026-09-17T10:00:00.000Z'),
      documentNumber: '1235',
      kind: 'ordered_flow',
      points: 1,
      tripDocumentId: '00000000-0000-4000-8000-0000000000e2',
    },
  ],
  penalties: [
    {
      deliveredAt: new Date('2026-09-17T11:00:00.000Z'),
      documentNumber: '1234',
      expiresAt: new Date('2026-12-16T11:00:00.000Z'),
      points: 10,
      reason: 'missing_proof',
      tripDocumentId: '00000000-0000-4000-8000-0000000000e1',
    },
  ],
  score: 90,
}

export function jsonRequest(input: {
  readonly body?: unknown
  readonly method: string
  readonly path: string
}): Request {
  const headers: Record<string, string> = {
    origin: FRONTEND_ORIGIN,
    'x-correlation-id': CORRELATION_ID,
  }
  if (input.body !== undefined) headers['content-type'] = 'application/json'

  return new Request(`${FRONTEND_ORIGIN}${input.path}`, {
    headers,
    method: input.method,
    ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
  })
}

export async function responseApiError(response: Response): Promise<{
  readonly code: string
  readonly details?: readonly { readonly field: string; readonly message: string }[]
  readonly message: string
}> {
  const payload = (await response.json()) as {
    readonly error: {
      readonly code: string
      readonly details?: readonly { readonly field: string; readonly message: string }[]
      readonly message: string
    }
  }
  return payload.error
}

export async function responseData<TData extends object = object>(
  response: Response,
): Promise<TData> {
  return ((await response.json()) as { readonly data: TData }).data
}
