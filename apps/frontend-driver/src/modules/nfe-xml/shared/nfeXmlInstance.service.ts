/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getDriverConversationOwner } from '@/modules/conversation/shared/driverConversationsApiInstance.service'
import { createDriverConversationHttp } from '@/modules/conversation/shared/driverConversationsHttp.service'
import { getDriverEnvironment } from '@/modules/shared/environment.config'
import { getKeycloakAuthProvider } from '@/modules/shared/KeycloakAuthProvider.provider'

import { createNfeXmlApi, type NfeXmlApi } from './nfeXmlApi.service'
import { createNfeXmlOutbox, type NfeXmlOutbox } from './nfeXmlOutbox.service'
import { createIndexedDbNfeXmlOutboxStore } from './nfeXmlOutboxStore.service'

type NfeXmlRuntime = Readonly<{ api: NfeXmlApi; outbox: NfeXmlOutbox }>

let runtime: NfeXmlRuntime | undefined

/** Nasce uma vez: a fila e o adapter dividem o mesmo `http`, com o token buscado a cada chamada. */
export function getNfeXmlRuntime(): NfeXmlRuntime {
  if (runtime === undefined) {
    const api = createNfeXmlApi(
      createDriverConversationHttp({
        baseUrl: getDriverEnvironment().apiBaseUrl,
        fetch: (request) => fetch(request),
        getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
      }),
    )
    runtime = {
      api,
      outbox: createNfeXmlOutbox({
        getOwnerKey: getDriverConversationOwner,
        send: api.send,
        store: createIndexedDbNfeXmlOutboxStore(),
      }),
    }
  }
  return runtime
}
