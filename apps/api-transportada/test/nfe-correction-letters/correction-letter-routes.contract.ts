/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import { resolveCompanyPermissions } from '../../src/identity/domain/authorization.policy.js'
import type {
  AuthenticatedContext,
  CompanyContext,
} from '../../src/identity/domain/tenant-context.js'
import type { ReadCorrectionLetterUseCase } from '../../src/nfe-correction-letters/application/read-correction-letter.use-case.js'
import { NfeCorrectionLetterNotFoundError } from '../../src/nfe-correction-letters/domain/nfe-correction-letter.error.js'
import { createNfeCorrectionLetterRoutes } from '../../src/nfe-correction-letters/presentation/nfe-correction-letter.routes.js'
import { DriverNotRegisteredError } from '../../src/trips/domain/trip.error.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000002'
const DOCUMENT_ID = '00000000-0000-4000-8000-0000000000a1'
const DRIVER_ID = '00000000-0000-4000-8000-0000000000d1'
const ACCESS_KEY = '35260712345678000199550010000000011000000013'

const OFFICE_PATH = `/nfe-documents/:id/correction-letter`
const DRIVER_PATH = '/me/trips/current/documents/:documentId/correction-letter'

type ReadQuery = {
  readonly companyId: string
  readonly documentId: string
  readonly driverId?: string
}

function companyContext(roles: CompanyContext['roles']): AuthenticatedContext<CompanyContext> {
  return {
    identity: {
      companyIdClaim: COMPANY_ID,
      externalIdentityId: '00000000-0000-4000-8000-000000000004',
      issuer: 'https://issuer.test',
      platformAdmin: false,
      serviceAccount: false,
      subject: 'user',
      userId: '00000000-0000-4000-8000-000000000001',
    },
    scope: {
      companyId: COMPANY_ID,
      kind: 'company',
      membershipId: '00000000-0000-4000-8000-000000000003',
      permissions: resolveCompanyPermissions(roles),
      roles,
      userId: '00000000-0000-4000-8000-000000000001',
    },
  }
}

function build(input: { readonly driverId?: string | null; readonly fails?: boolean } = {}) {
  const queries: ReadQuery[] = []
  const record = async (query: ReadQuery) => {
    queries.push(query)
    if (input.fails === true) throw new NfeCorrectionLetterNotFoundError()
  }
  const readCorrectionLetter: ReadCorrectionLetterUseCase = {
    readPdf: async (query) => {
      await record(query)
      return { bytes: new TextEncoder().encode('%PDF-x'), fileName: `cce-${ACCESS_KEY}-2.pdf` }
    },
    readSummary: async (query) => {
      await record(query)
      return {
        correctionText: 'texto',
        eventId: 'event',
        occurredAt: '2026-12-01T13:30:00.000Z',
        protocol: '135260000000777',
        registeredAt: '2026-12-01T13:31:07.000Z',
        sequence: 2,
      }
    },
    readXml: async (query) => {
      await record(query)
      return { bytes: new TextEncoder().encode('<xml/>'), fileName: `cce-${ACCESS_KEY}-2.xml` }
    },
  }
  const routes = createNfeCorrectionLetterRoutes({
    readCorrectionLetter,
    resolveDriverId: async () => (input.driverId === undefined ? DRIVER_ID : input.driverId),
  })
  const find = (pathname: string) => {
    const route = routes.find((candidate) => candidate.pathname === pathname)
    if (route === undefined) throw new Error(`route not found: ${pathname}`)
    return route
  }
  return { find, queries, routes }
}

function request(input: {
  readonly pathParameters: Record<string, string>
  readonly roles: CompanyContext['roles']
}) {
  return {
    context: companyContext(input.roles),
    correlationId: 'c-1',
    pathParameters: input.pathParameters,
    request: new Request('http://localhost/x'),
  }
}

describe('correction letter routes', () => {
  test('exposes the six paths, the office ones by NF-e and the driver ones without a trip id', () => {
    const { routes } = build()

    expect(routes.map((route) => route.pathname).sort()).toEqual(
      [
        `${OFFICE_PATH}`,
        `${OFFICE_PATH}/pdf`,
        `${OFFICE_PATH}/xml`,
        `${DRIVER_PATH}`,
        `${DRIVER_PATH}/pdf`,
        `${DRIVER_PATH}/xml`,
      ].sort(),
    )
    for (const route of routes) {
      expect(route.method).toBe('GET')
      expect(route.pathname).not.toContain(':tripId')
    }
  })

  test('the office asks invoices.read and the driver asks trip.read', () => {
    const { routes } = build()

    for (const route of routes) {
      expect(route.policy).toEqual({
        permission: route.pathname.startsWith('/me/') ? 'trip.read' : 'invoices.read',
        scope: 'company',
      })
    }
  })

  test('the driver role reaches the driver routes and not the office ones', () => {
    const { find } = build()
    const authorization = new AuthorizationService()

    expect(() =>
      authorization.authorize(companyContext(['driver']), find(DRIVER_PATH).policy),
    ).not.toThrow()
    expect(() =>
      authorization.authorize(companyContext(['driver']), find(OFFICE_PATH).policy),
    ).toThrow()
  })

  test('answers the summary as JSON with exactly the fields the screens read', async () => {
    const { find, queries } = build()

    const response = await find(OFFICE_PATH).execute(
      request({ pathParameters: { id: DOCUMENT_ID }, roles: ['company-admin'] }),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({
      data: {
        correctionText: 'texto',
        occurredAt: '2026-12-01T13:30:00.000Z',
        protocol: '135260000000777',
        registeredAt: '2026-12-01T13:31:07.000Z',
        sequence: 2,
      },
    })
    expect(queries).toEqual([{ companyId: COMPANY_ID, documentId: DOCUMENT_ID }])
  })

  test('delivers the XML as an attachment and the PDF inline, both no-store and nosniff', async () => {
    const { find } = build()
    const input = request({ pathParameters: { id: DOCUMENT_ID }, roles: ['company-admin'] })

    const xml = await find(`${OFFICE_PATH}/xml`).execute(input)
    const pdf = await find(`${OFFICE_PATH}/pdf`).execute(input)

    expect(xml.headers.get('content-type')).toBe('application/xml')
    expect(xml.headers.get('content-disposition')).toBe(
      `attachment; filename="cce-${ACCESS_KEY}-2.xml"`,
    )
    expect(pdf.headers.get('content-type')).toBe('application/pdf')
    expect(pdf.headers.get('content-disposition')).toBe(
      `inline; filename="cce-${ACCESS_KEY}-2.pdf"`,
    )
    for (const response of [xml, pdf]) {
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    }
    expect(await xml.text()).toBe('<xml/>')
  })

  test('the driver reads with his own driver id', async () => {
    const { find, queries } = build()

    for (const suffix of ['', '/xml', '/pdf']) {
      const response = await find(`${DRIVER_PATH}${suffix}`).execute(
        request({ pathParameters: { documentId: DOCUMENT_ID }, roles: ['driver'] }),
      )
      expect(response.status).toBe(200)
    }
    expect(queries).toEqual(
      Array.from({ length: 3 }, () => ({
        companyId: COMPANY_ID,
        documentId: DOCUMENT_ID,
        driverId: DRIVER_ID,
      })),
    )
  })

  test('a note outside the driver trips is a 404 with the code (CA04)', async () => {
    const { find } = build({ fails: true })

    const failure = await Promise.resolve(
      find(DRIVER_PATH).execute(
        request({ pathParameters: { documentId: DOCUMENT_ID }, roles: ['driver'] }),
      ),
    ).catch((caught: unknown) => caught)

    expect(failure).toMatchObject({ code: 'NFE_CORRECTION_LETTER_NOT_FOUND', status: 404 })
  })

  test('an account without a driver record is refused before any lookup', async () => {
    const { find, queries } = build({ driverId: null })

    const failure = await Promise.resolve(
      find(DRIVER_PATH).execute(
        request({ pathParameters: { documentId: DOCUMENT_ID }, roles: ['driver'] }),
      ),
    ).catch((caught: unknown) => caught)

    expect(failure).toBeInstanceOf(DriverNotRegisteredError)
    expect(queries).toEqual([])
  })

  test('refuses an id that is not a UUID', async () => {
    const { find } = build()

    const failure = await Promise.resolve(
      find(OFFICE_PATH).execute(
        request({ pathParameters: { id: 'abc' }, roles: ['company-admin'] }),
      ),
    ).catch((caught: unknown) => caught)

    expect(failure).toMatchObject({ status: 400 })
  })
})
