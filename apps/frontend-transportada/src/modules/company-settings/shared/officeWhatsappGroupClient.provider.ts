/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import {
  createOfficeWhatsappGroupClient,
  type OfficeWhatsappGroupClient,
} from './officeWhatsappGroupClient.service'

/** Spec 355: o cliente ligado ao ambiente e ao token; os testes trocam este módulo. */
export function getOfficeWhatsappGroupClient(): OfficeWhatsappGroupClient {
  return createOfficeWhatsappGroupClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (request, init) => fetch(request, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}
