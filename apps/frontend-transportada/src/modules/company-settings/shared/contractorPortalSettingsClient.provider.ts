/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import {
  createContractorPortalSettingsClient,
  type ContractorPortalSettingsClient,
} from './contractorPortalSettingsClient.service'

/** Spec 354: o cliente ligado ao ambiente e ao token; os testes trocam este módulo. */
export function getContractorPortalSettingsClient(): ContractorPortalSettingsClient {
  return createContractorPortalSettingsClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (request) => fetch(request),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}
