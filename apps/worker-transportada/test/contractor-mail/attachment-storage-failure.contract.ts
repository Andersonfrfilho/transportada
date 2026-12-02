/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 pós-T8: objeto ou local inválido no bucket é falha permanente do anexo (`undefined`, sem nova tentativa);
 * indisponibilidade do bucket continua transitória (lança).
 */
import { describe, expect, test } from 'bun:test'
import {
  OBJECT_STORAGE_ERROR_CODES,
  ObjectStorageError,
} from '@adatechnology/object-storage-provider'

import { createContractorMailOutboundAttachments } from '../../src/occurrence-conversation/infrastructure/drizzle-conversation-mail-attachments.repository.js'

const LOCATION = { bucket: 'bucket-teste', key: 'tenants/a/nfe.xml' }

function buildPort(failure: Error) {
  return createContractorMailOutboundAttachments({
    database: {} as never,
    storage: {
      getObjectStream: async () => {
        throw failure
      },
      headObject: async () => {
        throw failure
      },
    },
  })
}

describe('leitura do anexo no bucket (spec 349 pós-T8)', () => {
  test.each([OBJECT_STORAGE_ERROR_CODES.invalidBucket, OBJECT_STORAGE_ERROR_CODES.invalidKey])(
    '%s é permanente: devolve undefined',
    async (code) => {
      const port = buildPort(new ObjectStorageError(code, 'x'))
      expect(await port.read(LOCATION)).toBeUndefined()
    },
  )

  test('bucket indisponível continua transitório: lança', async () => {
    const port = buildPort(
      new ObjectStorageError(
        OBJECT_STORAGE_ERROR_CODES.unavailable,
        'Object storage is unavailable',
      ),
    )
    await expect(port.read(LOCATION)).rejects.toBeInstanceOf(ObjectStorageError)
  })
})
