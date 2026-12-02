/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  API_FLEET_CAPABILITIES_PATH,
  API_FLEET_DRIVER_ACCESS_PATH,
  API_FLEET_DRIVER_ACCESS_REPORT_PATH,
  API_FLEET_DRIVER_SCORE_PATH,
  API_FLEET_DRIVER_VEHICLES_PATH,
  API_FLEET_DRIVERS_PATH,
  API_FLEET_VEHICLES_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import type { DriverScoreResult } from '../domain/driver-score.policy.js'
import type {
  ReadFleetDriverScoreInput,
  ScoredFleetDriver,
  ScoredFleetDriverPage,
} from '../application/fleet-driver-scores.use-case.js'
import type {
  ListFleetDriverVehiclePairsInput,
  ListFleetDriverVehiclesInput,
  ReplaceFleetDriverVehiclesInput,
} from '../application/fleet-driver-vehicles.use-case.js'
import type { FleetDriverAccessRow } from '../application/fleet-driver-access-report.use-case.js'
import type {
  CheckFleetDriverAvailabilityInput,
  CreateFleetDriverInput,
  FleetDriverAccessStatus,
  FleetDriverAvailability,
  GrantFleetDriverAccessInput,
  ListFleetDriversInput,
  UpdateFleetDriverInput,
} from '../application/fleet-drivers.use-case.js'
import type {
  CreateFleetVehicleInput,
  ListFleetVehiclesInput,
  UpdateFleetVehicleInput,
} from '../application/fleet-vehicles.use-case.js'
import type {
  FleetDriver,
  FleetDriverVehicleAssignment,
  FleetDriverVehiclePair,
  FleetVehicle,
  FleetVehiclePage,
} from '../application/fleet.port.js'
import {
  parseCreateDriverRequest,
  parseCreateVehicleRequest,
  parseDriverAvailability,
  parseDriverList,
  parseReplaceDriverVehiclesRequest,
  parseUpdateDriverRequest,
  parseUpdateVehicleRequest,
  parseUuidPathIdentifier,
  parseVehicleList,
} from './fleet.schema.js'

const DRIVER_AVAILABILITY_PATH = `${API_FLEET_DRIVERS_PATH}/availability`
const DRIVER_PATH = `${API_FLEET_DRIVERS_PATH}/:id`
const DRIVER_VEHICLES_PATH = `${API_FLEET_DRIVERS_PATH}/:id/vehicles`
const DRIVER_VEHICLE_LINKS_PATH = API_FLEET_DRIVER_VEHICLES_PATH
const FLEET_MANAGE_POLICY = { permission: 'fleet.manage', scope: 'company' } as const
const FLEET_READ_POLICY = { permission: 'fleet.read', scope: 'company' } as const
const VEHICLE_PATH = `${API_FLEET_VEHICLES_PATH}/:id`

type TenantInput<TInput> = Omit<TInput, 'context'> & { readonly context: CompanyContext }

type Dependencies = {
  readonly createDriver: {
    execute(input: TenantInput<CreateFleetDriverInput>): Promise<FleetDriver>
  }
  readonly createVehicle: {
    execute(input: TenantInput<CreateFleetVehicleInput>): Promise<FleetVehicle>
  }
  readonly driverAccessReport: {
    execute(input: { readonly context: CompanyContext }): Promise<readonly FleetDriverAccessRow[]>
  }
  readonly grantDriverAccess: {
    execute(input: TenantInput<GrantFleetDriverAccessInput>): Promise<FleetDriverAccessStatus>
  }
  readonly driverAvailability: {
    execute(input: TenantInput<CheckFleetDriverAvailabilityInput>): Promise<FleetDriverAvailability>
  }
  readonly driverVehicles: {
    list(
      input: TenantInput<ListFleetDriverVehiclesInput>,
    ): Promise<readonly FleetDriverVehicleAssignment[]>
    listPairs(
      input: TenantInput<ListFleetDriverVehiclePairsInput>,
    ): Promise<readonly FleetDriverVehiclePair[]>
    replace(
      input: TenantInput<ReplaceFleetDriverVehiclesInput>,
    ): Promise<readonly FleetDriverVehicleAssignment[]>
  }
  readonly driverScore: {
    execute(input: TenantInput<ReadFleetDriverScoreInput>): Promise<DriverScoreResult>
  }
  readonly listDrivers: {
    execute(input: TenantInput<ListFleetDriversInput>): Promise<ScoredFleetDriverPage>
  }
  readonly listVehicles: {
    execute(input: TenantInput<ListFleetVehiclesInput>): Promise<FleetVehiclePage>
  }
  readonly updateDriver: {
    execute(input: TenantInput<UpdateFleetDriverInput>): Promise<FleetDriver>
  }
  readonly updateVehicle: {
    execute(input: TenantInput<UpdateFleetVehicleInput>): Promise<FleetVehicle>
  }
  readonly vehicleCatalog: {
    isAvailable(): boolean
  }
}

export function createFleetRoutes(
  dependencies: Dependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Omit<ListFleetVehiclesInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const page = await dependencies.listVehicles.execute({ context: context.scope, ...input })
        return pageResponse(page.items.map(serializeVehicle), page.nextCursor)
      },
      method: 'GET',
      parse: ({ request }) => parseVehicleList(new URL(request.url)),
      pathname: API_FLEET_VEHICLES_PATH,
      policy: FLEET_READ_POLICY,
    }),
    defineRoute<Omit<CreateFleetVehicleInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const vehicle = await dependencies.createVehicle.execute({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: serializeVehicle(vehicle) }, status: 201 })
      },
      method: 'POST',
      async parse({ correlationId, request }) {
        return { correlationId, vehicle: await parseCreateVehicleRequest(request) }
      },
      pathname: API_FLEET_VEHICLES_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
    defineRoute<Record<string, never>>({
      async handle(): Promise<Response> {
        const vehicleCatalog = dependencies.vehicleCatalog.isAvailable()
        return jsonResponse({ body: { data: { vehicleCatalog } }, status: 200 })
      },
      method: 'GET',
      parse: () => ({}),
      pathname: API_FLEET_CAPABILITIES_PATH,
      policy: FLEET_READ_POLICY,
    }),
    defineRoute<Omit<UpdateFleetVehicleInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const vehicle = await dependencies.updateVehicle.execute({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: serializeVehicle(vehicle) }, status: 200 })
      },
      method: 'PATCH',
      async parse({ correlationId, pathParameters, request }) {
        const { expectedVersion, status, ...vehicle } = await parseUpdateVehicleRequest(request)
        return {
          correlationId,
          expectedVersion,
          status,
          vehicle,
          vehicleId: parseUuidPathIdentifier(pathParameters.id ?? ''),
        }
      },
      pathname: VEHICLE_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
    defineRoute<Omit<ListFleetDriversInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const page = await dependencies.listDrivers.execute({ context: context.scope, ...input })
        return pageResponse(page.items.map(serializeScoredDriver), page.nextCursor)
      },
      method: 'GET',
      parse: ({ request }) => parseDriverList(new URL(request.url)),
      pathname: API_FLEET_DRIVERS_PATH,
      policy: FLEET_READ_POLICY,
    }),
    /**
     * A colisão de campo único é conferida antes do envio: o operador a vê no campo, e não depois
     * de preencher a ficha inteira. Ela é conveniência — quem decide é a constraint, no `INSERT`.
     */
    defineRoute<Omit<CheckFleetDriverAvailabilityInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const availability = await dependencies.driverAvailability.execute({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: availability }, status: 200 })
      },
      method: 'GET',
      parse: ({ request }) => parseDriverAvailability(new URL(request.url)),
      pathname: DRIVER_AVAILABILITY_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const rows = await dependencies.driverAccessReport.execute({ context: context.scope })
        return jsonResponse({ body: { data: rows }, status: 200 })
      },
      method: 'GET',
      parse: () => ({}),
      pathname: API_FLEET_DRIVER_ACCESS_REPORT_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
    defineRoute<Omit<GrantFleetDriverAccessInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const access = await dependencies.grantDriverAccess.execute({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: { access } }, status: 200 })
      },
      method: 'POST',
      parse: ({ correlationId, pathParameters }) => ({
        correlationId,
        driverId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: API_FLEET_DRIVER_ACCESS_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
    defineRoute<Omit<CreateFleetDriverInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const driver = await dependencies.createDriver.execute({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeDriver(driver) }, status: 201 })
      },
      method: 'POST',
      async parse({ correlationId, request }) {
        const { profile, ...driver } = await parseCreateDriverRequest(request)
        return { correlationId, driver, profile }
      },
      pathname: API_FLEET_DRIVERS_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
    defineRoute<Omit<UpdateFleetDriverInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const driver = await dependencies.updateDriver.execute({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeDriver(driver) }, status: 200 })
      },
      method: 'PATCH',
      async parse({ correlationId, pathParameters, request }) {
        const { expectedVersion, status, ...driver } = await parseUpdateDriverRequest(request)
        return {
          correlationId,
          driver,
          driverId: parseUuidPathIdentifier(pathParameters.id ?? ''),
          expectedVersion,
          status,
        }
      },
      pathname: DRIVER_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
    /**
     * Spec 159 RF10, ADR-0070 §7: a nota e o porquê dela na ficha. `fleet.read`, como a listagem que
     * já mostra a nota — quem escolhe o motorista da viagem precisa ver por que ele caiu.
     */
    defineRoute<Omit<ReadFleetDriverScoreInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.driverScore.execute({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeDriverScore(result) }, status: 200 })
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        driverId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: API_FLEET_DRIVER_SCORE_PATH,
      policy: FLEET_READ_POLICY,
    }),
    /**
     * Spec 081 (RF-7): o vínculo da empresa em pares. Ela é lida por `fleet.read` porque quem monta
     * a viagem escolhe motorista e veículo sem administrar a frota.
     */
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const pairs = await dependencies.driverVehicles.listPairs({ context: context.scope })
        return jsonResponse({ body: { data: pairs }, status: 200 })
      },
      method: 'GET',
      parse: () => ({}),
      pathname: DRIVER_VEHICLE_LINKS_PATH,
      policy: FLEET_READ_POLICY,
    }),
    defineRoute<Omit<ListFleetDriverVehiclesInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const links = await dependencies.driverVehicles.list({ context: context.scope, ...input })
        return jsonResponse({ body: { data: links.map(serializeDriverVehicle) }, status: 200 })
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        driverId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: DRIVER_VEHICLES_PATH,
      policy: FLEET_READ_POLICY,
    }),
    defineRoute<Omit<ReplaceFleetDriverVehiclesInput, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const links = await dependencies.driverVehicles.replace({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: links.map(serializeDriverVehicle) }, status: 200 })
      },
      method: 'PUT',
      async parse({ correlationId, pathParameters, request }) {
        const { vehicleIds } = await parseReplaceDriverVehiclesRequest(request)
        return {
          correlationId,
          driverId: parseUuidPathIdentifier(pathParameters.id ?? ''),
          vehicleIds,
        }
      },
      pathname: DRIVER_VEHICLES_PATH,
      policy: FLEET_MANAGE_POLICY,
    }),
  ]
}

function jsonResponse(input: { readonly body: object; readonly status: number }): Response {
  return new Response(JSON.stringify(input.body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status: input.status,
  })
}

function pageResponse(data: readonly object[], nextCursor: string | null): Response {
  return jsonResponse({ body: { data, page: { nextCursor } }, status: 200 })
}

function serializeDriver(driver: FleetDriver): object {
  return {
    address: driver.address,
    anttCategory: driver.anttCategory,
    canActAsHelper: driver.canActAsHelper,
    canDrive: driver.canDrive,
    helperDailyRate: driver.helperDailyRate,
    securesCargo: driver.securesCargo,
    licenseCategory: driver.licenseCategory,
    birthCity: driver.birthCity,
    birthDate: driver.birthDate,
    birthState: driver.birthState,
    createdAt: driver.createdAt,
    dailyAllowanceAmount: driver.dailyAllowanceAmount,
    email: driver.email,
    fatherName: driver.fatherName,
    firstLicenseAt: driver.firstLicenseAt,
    /**
     * Spec 097 D6: onde a casa fica e por que ela pode não ter coordenada. A tela desenha o mapa
     * quando há par, e o aviso com os campos que faltam quando não há.
     */
    home: driver.home,
    homeLatitude: driver.homeLatitude,
    homeLongitude: driver.homeLongitude,
    id: driver.id,
    identityDocument: driver.identityDocument,
    identityDocumentIssuer: driver.identityDocumentIssuer,
    identityDocumentState: driver.identityDocumentState,
    licenseExpiresAt: driver.licenseExpiresAt,
    licenseIssuedCity: driver.licenseIssuedCity,
    licenseIssuedState: driver.licenseIssuedState,
    licenseNumber: driver.licenseNumber,
    linkedAddress: driver.linkedAddress,
    linkedLegalName: driver.linkedLegalName,
    linkedTaxId: driver.linkedTaxId,
    membershipId: driver.membershipId,
    motherName: driver.motherName,
    name: driver.name,
    nationality: driver.nationality,
    phone: driver.phone,
    pixKey: driver.pixKey,
    pixKeyType: driver.pixKeyType,
    rntrc: driver.rntrc,
    status: driver.status,
    taxId: driver.taxId,
    updatedAt: driver.updatedAt,
    version: driver.version,
  }
}

function serializeScoredDriver(driver: ScoredFleetDriver): object {
  return { ...serializeDriver(driver), score: driver.score }
}

/** Posição da foto nunca sai daqui (ADR-0070, consequências): só o motivo, os pontos e as datas. */
function serializeDriverScore(result: DriverScoreResult): object {
  return {
    gains: result.gains.map((gain) => ({
      deliveredAt: gain.deliveredAt.toISOString(),
      documentNumber: gain.documentNumber,
      kind: gain.kind,
      points: gain.points,
      tripDocumentId: gain.tripDocumentId,
    })),
    penalties: result.penalties.map((penalty) => ({
      deliveredAt: penalty.deliveredAt.toISOString(),
      documentNumber: penalty.documentNumber,
      expiresAt: penalty.expiresAt.toISOString(),
      points: penalty.points,
      reason: penalty.reason,
      tripDocumentId: penalty.tripDocumentId,
    })),
    score: result.score,
  }
}

function serializeDriverVehicle(link: FleetDriverVehicleAssignment): object {
  return {
    assignedAt: link.assignedAt,
    id: link.id,
    ownedByDriver: link.ownedByDriver,
    vehicle: serializeVehicle(link.vehicle),
  }
}

function serializeVehicle(vehicle: FleetVehicle): object {
  return {
    acquisitionAmount: vehicle.acquisitionAmount,
    annualInsuranceAmount: vehicle.annualInsuranceAmount,
    annualVehicleTaxAmount: vehicle.annualVehicleTaxAmount,
    averageConsumption: vehicle.averageConsumption,
    axleCount: vehicle.axleCount,
    bodyType: vehicle.bodyType,
    loadingAccess: vehicle.loadingAccess,
    brand: vehicle.brand,
    capacityCubicMeters: vehicle.capacityCubicMeters,
    capacityKilograms: vehicle.capacityKilograms,
    cargoHeightMeters: vehicle.cargoHeightMeters,
    cargoLengthMeters: vehicle.cargoLengthMeters,
    cargoWidthMeters: vehicle.cargoWidthMeters,
    color: vehicle.color,
    costPerKilometer: vehicle.costPerKilometer,
    costPerKilometerBreakdown:
      vehicle.costPerKilometerBreakdown === null ? null : { ...vehicle.costPerKilometerBreakdown },
    costsUpdatedAt: vehicle.costsUpdatedAt,
    createdAt: vehicle.createdAt,
    defaultTrailerVehicleId: vehicle.defaultTrailerVehicleId,
    fleetNumber: vehicle.fleetNumber,
    fuelPrice: vehicle.fuelPrice === null ? null : { ...vehicle.fuelPrice },
    fuelType: vehicle.fuelType,
    hasAutomaticTollPayment: vehicle.hasAutomaticTollPayment,
    id: vehicle.id,
    model: vehicle.model,
    modelYear: vehicle.modelYear,
    monthlyFixedCost: vehicle.monthlyFixedCost,
    monthlyInstallmentAmount: vehicle.monthlyInstallmentAmount,
    otherCostsPerKilometer: vehicle.otherCostsPerKilometer,
    owner: vehicle.owner === null ? null : { ...vehicle.owner },
    ownership: vehicle.ownership,
    plate: vehicle.plate,
    renavam: vehicle.renavam,
    role: vehicle.role,
    secondaryAverageConsumption: vehicle.secondaryAverageConsumption,
    secondaryFuelPrice:
      vehicle.secondaryFuelPrice === null ? null : { ...vehicle.secondaryFuelPrice },
    secondaryFuelType: vehicle.secondaryFuelType,
    state: vehicle.state,
    status: vehicle.status,
    tareWeightKilograms: vehicle.tareWeightKilograms,
    updatedAt: vehicle.updatedAt,
    vehicleType: vehicle.vehicleType,
    version: vehicle.version,
  }
}
