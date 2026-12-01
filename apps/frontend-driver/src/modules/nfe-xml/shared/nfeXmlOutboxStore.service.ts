/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { NfeXmlOutboxStore } from './nfeXml.types'

/**
 * Banco próprio, como o da fila do boleto (279): subir a versão de outro banco mexeria no esquema alheio. Só ids e
 * o endereço digitado — ele fica no aparelho até a fila entregar.
 */
const DATABASE_NAME = 'transportada.driver-nfe-xml-outbox'
const STORE_NAME = 'nfe-xml-sends'
const DATABASE_VERSION = 1
const OPEN_FAILED = 'NFE_XML_OUTBOX_OPEN_FAILED'
const TRANSACTION_FAILED = 'NFE_XML_OUTBOX_TRANSACTION_FAILED'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'request.idempotencyKey' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error(OPEN_FAILED))
  })
}

async function runTransaction<TResult>(input: {
  readonly mode: IDBTransactionMode
  readonly operate: (store: IDBObjectStore) => IDBRequest<TResult>
}): Promise<TResult> {
  const database = await openDatabase()
  return new Promise<TResult>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, input.mode)
    const request = input.operate(transaction.objectStore(STORE_NAME))
    transaction.oncomplete = () => {
      resolve(request.result)
      database.close()
    }
    const fail = () => {
      reject(transaction.error ?? new Error(TRANSACTION_FAILED))
      database.close()
    }
    transaction.onerror = fail
    transaction.onabort = fail
  })
}

export function createIndexedDbNfeXmlOutboxStore(): NfeXmlOutboxStore {
  return {
    async put(item) {
      await runTransaction({ mode: 'readwrite', operate: (store) => store.put(item) })
    },
    async readAll() {
      const records = await runTransaction({ mode: 'readonly', operate: (store) => store.getAll() })
      return records as Awaited<ReturnType<NfeXmlOutboxStore['readAll']>>
    },
    async remove(idempotencyKey) {
      await runTransaction({ mode: 'readwrite', operate: (store) => store.delete(idempotencyKey) })
    },
  }
}
