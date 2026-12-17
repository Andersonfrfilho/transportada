/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import {
  createWhatsappCommandOriginClient,
  type WhatsappCommandOriginClient,
} from './whatsappCommandOriginClient.service'

/** Spec 355 T5.2: o cliente ligado ao ambiente e ao token; os testes trocam este módulo. */
export function getWhatsappCommandOriginClient(): WhatsappCommandOriginClient {
  return createWhatsappCommandOriginClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (request, init) => fetch(request, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}
