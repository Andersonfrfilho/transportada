/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Abre o certificado A1 da empresa e monta o cliente da NFS-e nacional para uma operação. O certificado
 * só existe em memória durante a chamada. Produção do Sistema Nacional exige **duas** chaves viradas: a
 * instalação (`NFSE_NACIONAL_ENVIRONMENT`) e a credencial da empresa (ambiente fiscal `production`) —
 * qualquer uma sozinha fala com a produção restrita, sem valor fiscal (ADR 0035, ADR 0117).
 */
import { NfseNacionalProvider, loadNfseNacionalCertificate } from '@adatechnology/fiscal-provider'
import type { NfseNacionalTransport } from '@adatechnology/fiscal-provider'

import type { NfseFiscalEnvironment } from '../../database/nfse-issuance-execution.schema.js'
import { createNfseNacionalClient, type NfseNacionalClientConfig } from './nfse-nacional.client.js'
import type { NotaRpV3Client } from './nota-rp-v3.types.js'

export type NfseNacionalCertificateSecretService = {
  decrypt(params: {
    readonly certificateId: string
    readonly companyId: string
    readonly envelope: unknown
    readonly purpose: 'cte'
  }): Promise<{ readonly certificateBase64: string; readonly password: string }>
}

export type NfseNacionalDependencies = {
  readonly certificateSecretService: NfseNacionalCertificateSecretService
  /** Só os testes trocam: o padrão monta o cliente real sobre o provedor do SDK. */
  readonly createClient?: (config: NfseNacionalClientConfig) => NotaRpV3Client
  /** Ambiente da instalação; `homologation` é a produção restrita e é o padrão. */
  readonly environment: 'homologation' | 'production'
  readonly timeoutMilliseconds?: number
}

export type NfseNacionalCredential = {
  readonly companyId: string
  readonly credentialId: string
  readonly envelope: unknown
  readonly fiscalEnvironment: NfseFiscalEnvironment
  readonly simplesOption?: '1' | '2' | '3'
  readonly taxId: string
}

export type NfseNacionalResolution = NotaRpV3Client | 'credential_unreadable'

const DEFAULT_TIMEOUT_MILLISECONDS = 30_000

export type NfseNacionalResolver = {
  resolve(credential: NfseNacionalCredential): Promise<NfseNacionalResolution>
}

export function createNfseNacionalResolver(
  dependencies: NfseNacionalDependencies,
): NfseNacionalResolver {
  return {
    resolve: async (credential) => {
      try {
        const secret = await dependencies.certificateSecretService.decrypt({
          certificateId: credential.credentialId,
          companyId: credential.companyId,
          envelope: credential.envelope,
          purpose: 'cte',
        })
        const config: NfseNacionalClientConfig = {
          certificateBase64: secret.certificateBase64,
          certificatePassword: secret.password,
          environment:
            dependencies.environment === 'production' &&
            credential.fiscalEnvironment === 'production'
              ? 'production'
              : 'homologation',
          opcaoSimplesNacional: credential.simplesOption ?? '3',
          taxId: credential.taxId,
          timeoutMilliseconds: dependencies.timeoutMilliseconds ?? DEFAULT_TIMEOUT_MILLISECONDS,
        }
        return (dependencies.createClient ?? createDefaultClient)(config)
      } catch {
        return 'credential_unreadable'
      }
    },
  }
}

function createDefaultClient(config: NfseNacionalClientConfig): NotaRpV3Client {
  const transport = createMtlsTransport()
  return createNfseNacionalClient({
    config,
    /** O A1 só é aberto quando o DANFSe é pedido, e a mesma mTLS da emissão autentica o ADN. */
    fetchDanfse: (url) =>
      transport(
        url,
        { headers: { Accept: 'application/pdf' }, method: 'GET' },
        loadNfseNacionalCertificate(config.certificateBase64, config.certificatePassword),
        config.timeoutMilliseconds,
      ),
    provider: new NfseNacionalProvider({ transport }),
  })
}

/** mTLS pelo `fetch` do Bun: a chave e o certificado folha do A1 vão no handshake. */
function createMtlsTransport(): NfseNacionalTransport {
  return async (url, init, certificate, timeoutMs) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const options = {
        headers: init.headers,
        method: init.method,
        signal: controller.signal,
        tls: { cert: certificate.certificatePem, key: certificate.privateKeyPem },
        ...(init.body === undefined ? {} : { body: init.body }),
      }
      return await fetch(url, options as RequestInit)
    } catch (error) {
      if (controller.signal.aborted) {
        throw Object.assign(new Error('NFS-e nacional: tempo esgotado'), {
          name: 'FiscalTimeoutError',
        })
      }
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
}
