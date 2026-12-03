/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import {
  proofLabel,
  proofsPdfErrorMessage,
  proofsPdfFileName,
} from '../../src/modules/deliveries/shared/deliveryProof.service'
import type { DeliveryProof } from '../../src/modules/shared/portal.types'
import {
  createPortalClient,
  PortalRequestError,
} from '../../src/modules/shared/portalClient.service'
import { toDeliveryProofs } from '../../src/modules/shared/portalResponse.validation'

const ACCESS_KEY = `3526${'1'.repeat(40)}`

function recordingClient(responses: readonly Response[]) {
  const calls: { readonly authorization: string | null; readonly url: string }[] = []
  const client = createPortalClient({
    apiUrl: 'https://api.test',
    fetch: (input, init) => {
      calls.push({
        authorization: new Headers(init?.headers).get('authorization'),
        url: input instanceof Request ? input.url : input.toString(),
      })
      return Promise.resolve(responses[calls.length - 1] ?? new Response(null, { status: 500 }))
    },
    getAccessToken: () => Promise.resolve('token'),
  })
  return { calls, client }
}

describe('comprovantes de entrega no portal', () => {
  test('a lista só aceita tipo conhecido e posição inteira; o resto sai', () => {
    expect(
      toDeliveryProofs({
        data: [
          { createdAt: '2026-12-01T12:00:00Z', hasThumbnail: true, kind: 'photo', position: 1 },
          { createdAt: '2026-12-01T12:01:00Z', kind: 'signature', position: 2 },
          { createdAt: '2026-12-01T12:02:00Z', kind: 'selfie', position: 3 },
          { createdAt: '2026-12-01T12:03:00Z', kind: 'cargo', position: 0 },
          { createdAt: '', kind: 'cargo', position: 4 },
        ],
      }),
    ).toEqual([
      { createdAt: '2026-12-01T12:00:00Z', hasThumbnail: true, kind: 'photo', position: 1 },
      { createdAt: '2026-12-01T12:01:00Z', hasThumbnail: false, kind: 'signature', position: 2 },
    ])
    expect(toDeliveryProofs(null)).toEqual([])
  })

  test('lista, imagem e PDF vão pela chave de acesso e pelo período, sempre com o token', async () => {
    const { calls, client } = recordingClient([
      Response.json({ data: [] }),
      new Response(new Blob([new Uint8Array([1])], { type: 'image/jpeg' })),
      new Response(new Blob(['%PDF'], { type: 'application/pdf' })),
    ])

    await client.listDeliveryProofs(ACCESS_KEY)
    const image = await client.readDeliveryProofImage({
      accessKey: ACCESS_KEY,
      position: 2,
      size: 'thumbnail',
    })
    const pdf = await client.downloadDeliveryProofsPdf({ from: '2026-11-01', to: '2026-11-30' })

    expect(calls.map((call) => call.url)).toEqual([
      `https://api.test/client/me/deliveries/${ACCESS_KEY}/proofs`,
      `https://api.test/client/me/deliveries/${ACCESS_KEY}/proofs/2?size=thumbnail`,
      'https://api.test/client/me/delivery-proofs-pdf?from=2026-11-01&to=2026-11-30',
    ])
    expect(calls.every((call) => call.authorization === 'Bearer token')).toBe(true)
    expect(image.type).toBe('image/jpeg')
    expect(pdf.type).toBe('application/pdf')
  })

  test('o PDF de período vazio chega com o código, e a tela diz o que houve', async () => {
    const { client } = recordingClient([
      Response.json(
        { error: { code: 'CONTRACTOR_DELIVERY_PROOFS_EMPTY', message: 'x' } },
        { status: 404 },
      ),
    ])

    const failure = await client.downloadDeliveryProofsPdf({}).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(PortalRequestError)
    expect(proofsPdfErrorMessage(failure)).toBe('Nenhum comprovante de entrega neste período.')
    expect(proofsPdfErrorMessage(new PortalRequestError('RATE_LIMITED', 429))).toContain(
      'alguns minutos',
    )
    expect(proofsPdfErrorMessage(new Error('rede'))).toBe(
      'Não foi possível gerar o PDF agora. Tente de novo.',
    )
  })

  test('o rótulo numera só quando o tipo se repete, e o arquivo leva o período', () => {
    const proofs: readonly DeliveryProof[] = [
      { createdAt: '2026-12-01T12:00:00Z', hasThumbnail: true, kind: 'photo', position: 1 },
      { createdAt: '2026-12-01T12:01:00Z', hasThumbnail: true, kind: 'signature', position: 2 },
      { createdAt: '2026-12-01T12:02:00Z', hasThumbnail: true, kind: 'photo', position: 3 },
    ]

    expect(proofs.map((proof) => proofLabel(proof, proofs))).toEqual([
      'Canhoto 1',
      'Assinatura',
      'Canhoto 2',
    ])
    expect(proofsPdfFileName({ from: '2026-11-01', to: '2026-11-30' })).toBe(
      'comprovantes-2026-11-01-a-2026-11-30.pdf',
    )
    expect(proofsPdfFileName({})).toBe('comprovantes.pdf')
  })

  /** A imagem é desenhada em canvas: uma URL `blob:` na imagem exigiria abrir a CSP. */
  test('a imagem do comprovante não vira <img> nem URL de blob', () => {
    const source = readFileSync(
      new URL('../../src/modules/deliveries/ProofImage.component.tsx', import.meta.url),
      'utf8',
    )
    const list = readFileSync(
      new URL('../../src/modules/deliveries/DeliveryProofs.component.tsx', import.meta.url),
      'utf8',
    )

    for (const text of [source, list]) {
      expect(text).not.toContain('<img')
      expect(text).not.toContain('createObjectURL')
    }
    expect(source).toContain('createImageBitmap')
  })
})
