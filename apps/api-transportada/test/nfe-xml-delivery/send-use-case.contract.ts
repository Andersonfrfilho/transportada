/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2 (D3–D8, CA06, CA07): o caso de uso `SendNfeXmlToClient` sobre uma porta em memória — quem alcança a
 * nota, de onde sai cada destinatário, o que vai para a fila, o "já enviado", a nova tentativa depois de falha, o teto
 * diário, o "não enviado" com motivo e a idempotência do toque.
 */
import { describe, expect, test } from 'bun:test'

import type {
  NfeXmlDeliveryRecord,
  NfeXmlDeliveryTransactionPort,
  NfeXmlDocumentFacts,
  NfeXmlIdempotencyRecord,
  RecordNfeXmlDeliveryInput,
  RecordNfeXmlMailInput,
} from '../../src/nfe-xml-delivery/application/nfe-xml-delivery-transaction.port.js'
import type {
  NfeXmlRecipientRequest,
  SendNfeXmlToClientInput,
} from '../../src/nfe-xml-delivery/application/nfe-xml-delivery.port.js'
import { createReadNfeXmlDeliveryStateUseCase } from '../../src/nfe-xml-delivery/application/read-nfe-xml-delivery-state.use-case.js'
import { createSendNfeXmlToClientUseCase } from '../../src/nfe-xml-delivery/application/send-nfe-xml-to-client.use-case.js'
import type { NfeXmlMailTemplate } from '../../src/nfe-xml-delivery/domain/nfe-xml-mail.policy.js'

const COMPANY_ID = '00000000-0000-4000-8000-00000000a001'
const TRIP_ID = '00000000-0000-4000-8000-00000000a002'
const OTHER_TRIP_ID = '00000000-0000-4000-8000-00000000a003'
const TRIP_DOCUMENT_ID = '00000000-0000-4000-8000-00000000a004'
const NFE_ID = '00000000-0000-4000-8000-00000000a005'
const STOP_ID = '00000000-0000-4000-8000-00000000a006'
const DRIVER_ID = '00000000-0000-4000-8000-00000000a007'
const USER_ID = '00000000-0000-4000-8000-00000000a008'
const CONTACT_ID = '00000000-0000-4000-8000-00000000a009'
const OTHER_CONTACT_ID = '00000000-0000-4000-8000-00000000a00a'
const STOP_RECIPIENT_ID = '00000000-0000-4000-8000-00000000a00b'
const TAX_ID = '12345678000199'
const SHA = 'a'.repeat(64)
const NOW = new Date('2026-12-01T17:32:00.000Z')

const TEMPLATE: NfeXmlMailTemplate = {
  body: '<html><!-- mensagem --><p>XML da NF-e {{nota}} de {{emitente}}, por {{motorista}} em {{data}}.</p><!-- /mensagem --></html>',
  key: 'nfe.xml-cliente',
  subject: 'NF-e {{nota}} — XML de {{emitente}}',
  version: 2,
}

function documentFacts(overrides: Partial<NfeXmlDocumentFacts> = {}): NfeXmlDocumentFacts {
  return {
    accessKey: '3'.repeat(44),
    emitterName: 'Indústria <Ltda>',
    issuedAt: new Date('2026-11-30T12:00:00.000Z'),
    nfeDocumentId: NFE_ID,
    nfeStatus: 'authorized',
    number: '17234',
    recipientEmail: 'nota@cliente.com.br',
    recipientTaxId: TAX_ID,
    releasedAt: null,
    stopId: STOP_ID,
    totalValue: '8420.0000',
    tripDocumentId: TRIP_DOCUMENT_ID,
    tripId: TRIP_ID,
    xmlAvailable: true,
    xmlSha256: SHA,
    xmlSizeBytes: 12_000,
    ...overrides,
  }
}

type FakeState = {
  clientNeedsNfeXml: boolean
  clientEmails: { address: string; id: string; label: string }[]
  deliveries: NfeXmlDeliveryRecord[]
  document: NfeXmlDocumentFacts | null
  idempotency: Map<string, NfeXmlIdempotencyRecord>
  mails: RecordNfeXmlMailInput[]
  recorded: RecordNfeXmlDeliveryInput[]
  saved: string[]
  settings: { id: string; senderAddress: string; sendingVerifiedAt: Date | null } | undefined
  stopRecipients: { address: string; contactId: null | string; id: string; label: null | string }[]
  /** O override da parada (D2): `null` segue o cadastro. */
  stopRequired: boolean | null
  template: NfeXmlMailTemplate | undefined
}

function createFake(overrides: Partial<FakeState> = {}) {
  const state: FakeState = {
    clientNeedsNfeXml: true,
    clientEmails: [{ address: 'compras@cliente.com.br', id: CONTACT_ID, label: 'Compras' }],
    deliveries: [],
    document: documentFacts(),
    idempotency: new Map(),
    mails: [],
    recorded: [],
    saved: [],
    settings: { id: 's1', senderAddress: 'envio@transportadora.com.br', sendingVerifiedAt: NOW },
    stopRecipients: [],
    stopRequired: null,
    template: TEMPLATE,
    ...overrides,
  }
  let sequence = 0
  const port: NfeXmlDeliveryTransactionPort = {
    countRequestsSince: async ({ since }) => {
      const counted = new Set<string>()
      for (const delivery of state.deliveries) {
        const input = state.recorded.find((recorded) => recorded.id === delivery.id)
        if (
          input !== undefined &&
          delivery.createdAt >= since &&
          ['queued', 'sent', 'failed'].includes(delivery.status)
        ) {
          counted.add(input.requestId)
        }
      }
      return counted.size
    },
    findCarrierName: async () => 'Transportadora Exemplo',
    findClient: async ({ taxId }) =>
      taxId === TAX_ID ? { needsNfeXml: state.clientNeedsNfeXml, taxId } : null,
    findClientEmail: async ({ contactId, taxId }) =>
      taxId === TAX_ID
        ? (state.clientEmails.find((email) => email.id === contactId) ?? null)
        : null,
    findDocument: async ({ tripDocumentId }) =>
      state.document !== null && state.document.tripDocumentId === tripDocumentId
        ? state.document
        : null,
    findDriverName: async () => 'Rogério',
    findIdempotency: async ({ idempotencyKey }) => state.idempotency.get(idempotencyKey) ?? null,
    findMailSettings: async () => state.settings,
    findMailTemplate: async () => state.template,
    findOfficeContact: async () => 'escritorio@transportadora.com.br',
    findStop: async () => ({
      nfeXmlRequired: state.stopRequired,
      recipients: state.stopRecipients,
    }),
    listClientNfeXmlEmails: async () => state.clientEmails,
    listDeliveries: async () => [...state.deliveries].reverse(),
    recordDelivery: async (input) => {
      state.recorded.push(input)
      state.deliveries.push({
        address: input.address,
        attempt: input.attempt,
        channel: input.channel,
        createdAt: NOW,
        deliveryKey: input.deliveryKey,
        id: input.id,
        reason: input.reason,
        sentAt: null,
        status: input.status,
      })
      return { createdAt: NOW }
    },
    recordMail: async (input) => {
      state.mails.push(input)
      return { messageId: `message-${state.mails.length}` }
    },
    saveClientNfeXmlEmail: async ({ address }) => {
      state.saved.push(address)
      return OTHER_CONTACT_ID
    },
    saveIdempotency: async ({ fingerprint, idempotencyKey, response }) => {
      state.idempotency.set(idempotencyKey, { fingerprint, response })
    },
  }
  const dependencies = {
    clock: () => NOW,
    findCurrentTripId: async () => TRIP_ID as null | string,
    newId: () => {
      sequence += 1
      return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`
    },
    unitOfWork: {
      execute: <T>(operation: (t: NfeXmlDeliveryTransactionPort) => Promise<T>) => operation(port),
    },
  }
  return {
    dependencies,
    read: createReadNfeXmlDeliveryStateUseCase(dependencies),
    send: createSendNfeXmlToClientUseCase(dependencies),
    state,
  }
}

function driverInput(
  recipients: readonly NfeXmlRecipientRequest[],
  overrides: Partial<SendNfeXmlToClientInput> = {},
): SendNfeXmlToClientInput {
  return {
    companyId: COMPANY_ID,
    correlationId: 'corr-1',
    idempotencyKey: 'toque-0000000000001',
    recipients,
    requester: { channel: 'app', driverId: DRIVER_ID, kind: 'driver', userId: USER_ID },
    resend: false,
    target: { documentId: TRIP_DOCUMENT_ID, scope: 'driver_current_trip' },
    ...overrides,
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise
    return undefined
  } catch (error) {
    return (error as { code?: string }).code
  }
}

describe('SendNfeXmlToClient (spec 349 T2)', () => {
  test('motorista manda ao e-mail do cadastro: um e-mail na fila, renderizado e mascarado na resposta', async () => {
    const fake = createFake()

    const result = await fake.send(driverInput([{ contactId: CONTACT_ID, kind: 'contact' }]))

    expect(result.results).toEqual([
      {
        addressMasked: expect.not.stringContaining('compras@') as unknown as string,
        addressSource: 'client',
        contactId: CONTACT_ID,
        deliveryId: expect.any(String) as unknown as string,
        outcome: 'queued',
        reason: null,
        requestedAt: NOW.toISOString(),
      },
    ])
    expect(fake.state.mails).toHaveLength(1)
    const [mail] = fake.state.mails
    expect(mail?.toAddress).toBe('compras@cliente.com.br')
    expect(mail?.subject).toBe('NF-e 17234 — XML de Indústria <Ltda>')
    expect(mail?.bodyHtml).toContain('Indústria &lt;Ltda&gt;')
    expect(mail?.bodyHtml).toContain('Rogério')
    expect(mail?.bodyHtml).toContain('01/12/2026')
    expect(mail?.templateVersion).toBe(2)
    expect(mail?.threadId).toBe(result.results[0]?.deliveryId ?? '')
    expect(fake.state.recorded[0]).toMatchObject({
      address: 'compras@cliente.com.br',
      attempt: 0,
      channel: 'app',
      mailMessageId: 'message-1',
      requestedByUserId: USER_ID,
      requesterKind: 'driver',
      status: 'queued',
      stopId: STOP_ID,
      xmlSha256: SHA,
    })
  })

  test('CA06: o mesmo toque devolve a resposta guardada; outro toque ao mesmo endereço é "já enviado"', async () => {
    const fake = createFake()
    const first = await fake.send(driverInput([{ contactId: CONTACT_ID, kind: 'contact' }]))

    const replay = await fake.send(driverInput([{ contactId: CONTACT_ID, kind: 'contact' }]))
    expect(replay).toEqual({ ...first, replayed: true })
    expect(first.replayed).toBeUndefined()

    const again = await fake.send(
      driverInput([{ address: 'COMPRAS@cliente.com.br', kind: 'address', saveToClient: false }], {
        idempotencyKey: 'toque-0000000000002',
      }),
    )
    expect(again.results[0]?.outcome).toBe('already_sent')
    expect(again.results[0]?.deliveryId).toBe(first.results[0]?.deliveryId ?? '')
    expect(fake.state.mails).toHaveLength(1)
  })

  test('a mesma chave com outro pedido é 409', async () => {
    const fake = createFake()
    await fake.send(driverInput([{ contactId: CONTACT_ID, kind: 'contact' }]))
    expect(await codeOf(fake.send(driverInput([{ kind: 'nfe_recipient' }])))).toBe(
      'NFE_XML_IDEMPOTENCY_KEY_REUSED',
    )
  })

  test('depois de falha sai de novo com :retry:N; "enviar de novo" depois de enviado é :resend:N', async () => {
    const fake = createFake()
    await fake.send(driverInput([{ contactId: CONTACT_ID, kind: 'contact' }]))
    const first = fake.state.deliveries[0]
    if (first === undefined) throw new Error('missing')
    fake.state.deliveries[0] = { ...first, reason: 'send_failed', status: 'failed' }

    await fake.send(
      driverInput([{ contactId: CONTACT_ID, kind: 'contact' }], {
        idempotencyKey: 'toque-0000000000002',
      }),
    )
    expect(fake.state.recorded[1]?.deliveryKey).toMatch(/:retry:1$/u)

    await fake.send(
      driverInput([{ contactId: CONTACT_ID, kind: 'contact' }], {
        idempotencyKey: 'toque-0000000000003',
        resend: true,
      }),
    )
    expect(fake.state.recorded[2]?.deliveryKey).toMatch(/:resend:2$/u)
  })

  test('D7: o quarto pedido que manda alguma coisa no dia é 429; "já enviado" nunca é recusado', async () => {
    const fake = createFake()
    for (const [index, address] of ['a@x.com.br', 'b@x.com.br', 'c@x.com.br'].entries()) {
      await fake.send(
        driverInput([{ address, kind: 'address', saveToClient: false }], {
          idempotencyKey: `toque-limite-000000${index}`,
        }),
      )
    }
    expect(
      await codeOf(
        fake.send(
          driverInput([{ address: 'd@x.com.br', kind: 'address', saveToClient: false }], {
            idempotencyKey: 'toque-limite-0000009',
          }),
        ),
      ),
    ).toBe('NFE_XML_DAILY_LIMIT_REACHED')
    const repeat = await fake.send(
      driverInput([{ address: 'a@x.com.br', kind: 'address', saveToClient: false }], {
        idempotencyKey: 'toque-limite-0000010',
      }),
    )
    expect(repeat.results[0]?.outcome).toBe('already_sent')
  })

  test.each([
    ['sem configuração de e-mail', { settings: undefined }, 'mail_not_ready'],
    ['sem modelo nfe.xml-cliente', { template: undefined }, 'mail_not_ready'],
    ['XML expurgado', { document: documentFacts({ xmlAvailable: false }) }, 'xml_unavailable'],
    [
      'XML maior que o anexo do e-mail',
      { document: documentFacts({ xmlSizeBytes: 11 * 1024 * 1024 }) },
      'attachment_too_large',
    ],
  ] as const)('%s: skipped com motivo, nada na fila', async (_name, overrides, reason) => {
    const fake = createFake(overrides)

    const result = await fake.send(driverInput([{ contactId: CONTACT_ID, kind: 'contact' }]))

    expect(result.results[0]).toMatchObject({ outcome: 'skipped', reason })
    expect(fake.state.mails).toEqual([])
    expect(fake.state.recorded[0]).toMatchObject({ mailMessageId: null, reason, status: 'skipped' })
  })

  test('CA07: nota de outra viagem, solta ou inexistente é 404 para o motorista', async () => {
    for (const document of [
      documentFacts({ tripId: OTHER_TRIP_ID }),
      documentFacts({ releasedAt: NOW }),
      null,
    ]) {
      const fake = createFake({ document })
      expect(await codeOf(fake.send(driverInput([{ kind: 'nfe_recipient' }])))).toBe(
        'NFE_XML_DOCUMENT_NOT_FOUND',
      )
    }
  })

  test('CA07: nota cancelada é 409 para quem pede e skipped para a automação', async () => {
    const fake = createFake({ document: documentFacts({ nfeStatus: 'cancelled' }) })
    expect(await codeOf(fake.send(driverInput([{ kind: 'nfe_recipient' }])))).toBe(
      'NFE_XML_DOCUMENT_NOT_AUTHORIZED',
    )

    const automatic = await fake.send(
      driverInput([], {
        requester: { kind: 'automation' },
        target: { documentId: TRIP_DOCUMENT_ID, scope: 'trip', tripId: TRIP_ID },
      }),
    )
    expect(automatic.results[0]).toMatchObject({
      outcome: 'skipped',
      reason: 'document_not_authorized',
    })
    expect(fake.state.recorded[0]).toMatchObject({
      channel: 'auto',
      requestedByUserId: null,
      requesterKind: 'automation',
    })
  })

  test('CA09: o escritório manda em qualquer viagem do caminho; outra viagem é 404', async () => {
    const fake = createFake()
    const office = { kind: 'office' as const, userId: USER_ID }
    const result = await fake.send(
      driverInput([{ kind: 'nfe_recipient' }], {
        requester: office,
        target: { documentId: TRIP_DOCUMENT_ID, scope: 'trip', tripId: TRIP_ID },
      }),
    )
    expect(result.results[0]).toMatchObject({ addressSource: 'nfe', outcome: 'queued' })
    expect(fake.state.recorded[0]?.channel).toBe('panel')

    expect(
      await codeOf(
        fake.send(
          driverInput([{ kind: 'nfe_recipient' }], {
            idempotencyKey: 'toque-0000000000009',
            requester: office,
            target: { documentId: TRIP_DOCUMENT_ID, scope: 'trip', tripId: OTHER_TRIP_ID },
          }),
        ),
      ),
    ).toBe('NFE_XML_DOCUMENT_NOT_FOUND')
  })

  test('D5: contato de outro cliente, linha que não é da parada e nota sem e-mail são 422', async () => {
    const fake = createFake({ document: documentFacts({ recipientEmail: null }) })
    expect(
      await codeOf(fake.send(driverInput([{ contactId: OTHER_CONTACT_ID, kind: 'contact' }]))),
    ).toBe('NFE_XML_RECIPIENT_NOT_FOUND')
    expect(
      await codeOf(
        fake.send(driverInput([{ kind: 'stop_recipient', stopRecipientId: STOP_RECIPIENT_ID }])),
      ),
    ).toBe('NFE_XML_RECIPIENT_NOT_FOUND')
    expect(await codeOf(fake.send(driverInput([{ kind: 'nfe_recipient' }])))).toBe(
      'NFE_XML_RECIPIENT_NOT_FOUND',
    )
  })

  test('digitado com "guardar" vira contato nfe_xml do cliente; repetido no mesmo pedido sai uma vez', async () => {
    const fake = createFake({
      stopRecipients: [
        { address: 'novo@cliente.com.br', contactId: null, id: STOP_RECIPIENT_ID, label: null },
      ],
    })

    const result = await fake.send(
      driverInput([
        { address: 'Novo@Cliente.com.br', kind: 'address', saveToClient: true },
        { kind: 'stop_recipient', stopRecipientId: STOP_RECIPIENT_ID },
      ]),
    )

    expect(fake.state.saved).toEqual(['Novo@Cliente.com.br'])
    expect(result.results).toHaveLength(1)
    expect(result.results[0]).toMatchObject({
      addressSource: 'informed',
      contactId: OTHER_CONTACT_ID,
    })
  })

  test('D12: a automação sem escolha usa o primeiro grupo de D5; sem e-mail nenhum fica "não enviado"', async () => {
    const withStop = createFake({
      stopRecipients: [
        { address: 'parada@cliente.com.br', contactId: null, id: STOP_RECIPIENT_ID, label: null },
      ],
    })
    const automation = {
      requester: { kind: 'automation' as const },
      target: { documentId: TRIP_DOCUMENT_ID, scope: 'trip' as const, tripId: TRIP_ID },
    }
    const sent = await withStop.send(driverInput([], automation))
    expect(sent.results.map((item) => item.addressSource)).toEqual(['stop'])
    expect(withStop.state.mails.map((mail) => mail.toAddress)).toEqual(['parada@cliente.com.br'])

    const empty = createFake({
      clientEmails: [],
      document: documentFacts({ recipientEmail: null }),
    })
    const skipped = await empty.send(driverInput([], automation))
    expect(skipped.results[0]).toMatchObject({ outcome: 'skipped', reason: 'no_recipient' })
    expect(empty.state.recorded[0]).toMatchObject({ address: null, status: 'skipped' })
  })

  test('T2b: a automação só age em parada marcada; nota solta ou parada desmarcada não grava nada', async () => {
    const automation = {
      idempotencyKey: 'nfe-xml-auto:vinculo',
      requester: { kind: 'automation' as const },
      target: { documentId: TRIP_DOCUMENT_ID, scope: 'trip' as const, tripId: TRIP_ID },
    }

    const notRequired = createFake({ clientNeedsNfeXml: false })
    expect((await notRequired.send(driverInput([], automation))).results).toEqual([])
    expect(notRequired.state.recorded).toEqual([])
    expect(notRequired.state.mails).toEqual([])
    /** Sem idempotência guardada: marcar a parada depois e vincular de novo ainda decide. */
    expect(notRequired.state.idempotency.size).toBe(0)

    const unmarkedStop = createFake({ stopRequired: false })
    expect((await unmarkedStop.send(driverInput([], automation))).results).toEqual([])
    expect(unmarkedStop.state.recorded).toEqual([])

    const released = createFake({
      document: documentFacts({ releasedAt: new Date('2026-12-01T10:00:00.000Z') }),
    })
    expect((await released.send(driverInput([], automation))).results).toEqual([])
    expect(released.state.recorded).toEqual([])

    /** O override da parada vence o cadastro desmarcado (D2). */
    const markedStop = createFake({ clientNeedsNfeXml: false, stopRequired: true })
    const sent = await markedStop.send(driverInput([], automation))
    expect(sent.results.map((item) => item.outcome)).toEqual(['queued'])
    expect(markedStop.state.recorded[0]).toMatchObject({
      channel: 'auto',
      requesterKind: 'automation',
    })
  })

  test('T2b: o escritório e o motorista não dependem da marca da parada (D4)', async () => {
    const fake = createFake({ clientNeedsNfeXml: false })
    const result = await fake.send(driverInput([{ kind: 'nfe_recipient' }]))
    expect(result.results[0]).toMatchObject({ outcome: 'queued' })
  })
})

describe('ReadNfeXmlDeliveryState (spec 349 T2, RF3/RF7)', () => {
  test('opções por grupo de D5, pré-marcado o primeiro, endereço repetido uma vez, histórico mascarado', async () => {
    const fake = createFake({
      stopRecipients: [
        {
          address: 'compras@cliente.com.br',
          contactId: CONTACT_ID,
          id: STOP_RECIPIENT_ID,
          label: 'Compras',
        },
      ],
    })
    await fake.send(driverInput([{ kind: 'nfe_recipient' }]))

    const state = await fake.read({
      companyId: COMPANY_ID,
      driverId: DRIVER_ID,
      target: { documentId: TRIP_DOCUMENT_ID, scope: 'driver_current_trip' },
    })

    expect(state.required).toBe(true)
    expect(state.clientHasRegistered).toBe(true)
    expect(state.dailyRemaining).toBe(2)
    expect(
      state.recipients.map(({ nfeRecipient, preselected, source, stopRecipientId }) => ({
        nfeRecipient,
        preselected,
        source,
        stopRecipientId,
      })),
    ).toEqual([
      {
        nfeRecipient: false,
        preselected: true,
        source: 'stop',
        stopRecipientId: STOP_RECIPIENT_ID,
      },
      { nfeRecipient: true, preselected: false, source: 'nfe', stopRecipientId: null },
    ])
    expect(JSON.stringify(state)).not.toContain('@cliente.com.br')
    expect(state.deliveries).toHaveLength(1)
    expect(state.deliveries[0]).toMatchObject({ channel: 'app', status: 'queued' })
  })
})
