/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import {
  createPortalQuestionsClient,
  type PortalQuestionsClient,
} from './portalQuestionsClient.service'

/** Spec 354 T4.6: o cliente ligado ao ambiente e ao token; os testes trocam este módulo. */
export function getPortalQuestionsClient(): PortalQuestionsClient {
  return createPortalQuestionsClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (request, init) => fetch(request, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}
