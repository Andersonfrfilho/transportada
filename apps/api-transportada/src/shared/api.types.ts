/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { LogLevel } from '@adatechnology/logger'

import type { CryptographicConfiguration } from '../config/cryptographic-configuration.schema'
import type { CompanyRole, FiscalEnvironment } from '../database/database.schema'
import type { CompanyPermission } from '../identity/domain/authorization.policy'
import type { IdentityRateLimits } from '../identity/shared/identity-rate-limit.constant'
import type { ClientIpPolicy } from './client-ip.constant'
import type { NfseProviderApiVersion } from './nfse-provider-api-version.constant'

export type DatabasePoolConfiguration = {
  readonly connectTimeoutSeconds: number
  readonly max: number
  /**
   * Prazo da consulta **incluindo a espera por conexão livre**: prazo do lado do cliente, que
   * cancela a consulta ainda na fila, e `statement_timeout` no servidor para a que já roda.
   */
  readonly queryTimeoutMs: number
}

export type ApiEnvironment = {
  /** Spec 272: origem do painel (marcas do rodapé do e-mail da ocorrência); ausente, o rodapé é só texto. */
  readonly appBaseUrl?: string | undefined
  readonly appEnv: string
  /** Spec 348 T6: o portal da contratante, para o link nas respostas do bot; ausente, sem link. */
  readonly contractorPortalUrl?: string | undefined
  /** Token do primeiro acesso (ADR-0022); ausente é rota morta, nunca rota aberta. */
  readonly bootstrapToken: string | undefined
  /** Spec 145 D14: orçamento da 1ª tentativa da planta; a API deriva dele o lease do worker. */
  readonly cargoLayoutTimeBudgetMs: number
  /** ADR-0076 §6: de onde sai o IP do cliente — a chave do rate limit anônimo e o IP da trilha. */
  readonly clientIpPolicy: ClientIpPolicy
  /** Empresa do ambiente (ADR-0021); ausente mantém a rota de arranque morta (ADR-0022). */
  readonly companyId: string | undefined
  /** Spec 150 RF18: teto do envio de e-mail com contratantes, por empresa e usuário. */
  readonly contractorMailRateLimit: {
    readonly maxRequests: number
    readonly windowSeconds: number
  }
  /**
   * Spec 268: presente só com `CONTRACTOR_MAIL_SANDBOX_SMTP=true` (nunca em produção). O e-mail de ocorrência da
   * contratante, sem o Resend pronto, é gravado para o SMTP do worker com este remetente.
   */
  readonly contractorMailSandbox?: { readonly fromAddress: string }
  readonly cryptography: CryptographicConfiguration
  readonly databaseUrl: string
  /** Spec 137: pool e tempos explícitos do Bun SQL; ver `database/database-client.service.ts`. */
  readonly databasePool: DatabasePoolConfiguration
  /** O canal de e-mail é oferecido no fan-out; quem envia é o worker, que guarda a credencial. */
  readonly emailChannelEnabled: boolean
  readonly frontendOrigins: readonly [string, ...string[]]
  /** Spec 191 RF12: teto e janela das rotas anônimas de identidade, por IP e por alvo. */
  readonly identityRateLimits: IdentityRateLimits
  readonly keycloak: {
    readonly admin: {
      readonly clientId: string
      readonly clientSecret: string
    }
    readonly audience: string
    readonly issuer: string
    readonly jwksUri: string
    /**
     * Spec 082 T0.1: o cliente público do aplicativo do motorista. Ausente na instalação que não
     * publica o aplicativo — e aí o bloco some da rota pública, em vez de sair pela metade.
     */
    readonly mobileClientId?: string
  }
  readonly logLevel: LogLevel
  /** Broker das entregas de notificação; ausente deixa o módulo sem fila em vez de inventar uma. */
  readonly messaging:
    | {
        readonly queuePrefix: string
        readonly url: string
      }
    | undefined
  /** Endereço público do postback de NFS-e; ausente mantém a rota anônima de callback fora do ar. */
  /** Endereço público desta instalação. Ausente, a foto de perfil não vira atributo no realm. */
  readonly apiPublicUrl: string | undefined
  /**
   * O Photon, para a coordenada da casa do motorista (spec 097 D6). Ausente é "esta instalação não
   * preenche coordenada": o cadastro segue igual, e o retorno da viagem cai no endereço da empresa.
   */
  readonly driverAddressLookupUrl: string | undefined
  /** Spec 264: teto de duração do áudio transcrito, informado em `GET /company-settings/audio-transcription`. */
  readonly audioTranscriptionMaxDurationMs: number
  readonly nfseCallbackBaseUrl: string | undefined
  /** Trava de uma viagem por vez no pedido do motorista (nota abaixo do corte só pede na viagem atual). */
  readonly driverTripLockEnabled: boolean
  readonly driverTripLockMinScore: number
  /**
   * ADR-0047, emenda 2026-11-05: o MDF-e automático só existe com esta chave ligada, nos dois lados
   * (API e worker). Desligada, `POST /trips/:id/mdfe-manifests/automatic` responde 404.
   */
  readonly mdfeAutoIssueEnabled: boolean
  /** Spec 299: interruptor global dos lembretes do motorista; desligado por padrão. */
  readonly driverRemindersEnabled: boolean
  /** ADR-0047, emenda 2026-11-05: os `azp` dos clients que podem falar como service account. */
  readonly serviceClientIds: readonly string[]
  /** Versão da API da Nota RP das emissões novas (ADR 0098); a tentativa guarda a que usou. */
  readonly nfseProviderApiVersion: NfseProviderApiVersion
  /** Segredo do recibo de entrega; ausente, a rota de webhook do módulo não é publicada. */
  readonly notificationWebhookSecret: string | undefined
  readonly port: number
  /** Segredo do Cloudflare Turnstile; ausente, a candidatura pública de agregado não verifica captcha. */
  readonly turnstileSecretKey: string | undefined
  /** Spec 069: o degrau 2 da escada. Vazia, a marca oferece o pino manual em vez de falhar. */
  readonly googleMapsApiKey: string | undefined
  /** Assina o access token da conta do agregado; ausente, o módulo de conta não é montado. */
  readonly userAccessTokenSecret: string | undefined
  /** Ausente, upload de documento do agregado nunca extrai nem aprova sozinho — só revisão manual. */
  readonly aggregateDocumentOcrUrl: string | undefined
  /**
   * Spec 062: a Graph API da Meta. Aqui **não há segredo** — o token é por empresa e vive selado no
   * banco (T001). O que a variável carrega é endereço e versão: a `baseUrl` existe para apontar para
   * um mock local em dev, e a versão porque a Meta a exige no caminho e ela envelhece.
   *
   * As duas são opcionais **de propósito**: instalação sem WhatsApp não pode deixar de subir por
   * causa delas, e empresa sem canal cadastrado simplesmente não tem o canal (a notificação cai no
   * e-mail). O que falha alto é canal cadastrado com envelope ilegível — e isso é T004, não boot.
   */
  readonly whatsapp: {
    readonly apiVersion: string
    readonly baseUrl: string | undefined
    /**
     * Os dois segredos do **aplicativo** da Meta, juntos ou nenhum: com um só, a rota do webhook ou
     * não confere assinatura ou não responde ao desafio de verificação. Ausente o par, a rota não é
     * registrada (spec 062 T006).
     */
    readonly webhook?: {
      readonly appSecret: string
      readonly verifyToken: string
    }
  }
  /**
   * Provedores públicos de CEP, consultados só quando o banco da instalação não soube o endereço
   * inteiro. Ausentes os dois, a escada para no nosso banco e o operador digita — nunca derruba boot.
   */
  /**
   * O `/route` do OSRM, para a linha da estrada no mapa da viagem. Ausente, o mapa liga as paradas
   * em reta — e diz na tela que são retas.
   */
  readonly routingMatrixUrl: string | undefined
  readonly postalCodeProviders: {
    readonly awesomeApiUrl: string | undefined
    readonly brasilApiUrl: string | undefined
    readonly googleApiKey: string | undefined
    readonly viaCepUrl: string | undefined
  }
  /** Destino HTTP do log estruturado; ausente mantém só o stdout. */
  readonly logSinkUrl: string | undefined
  /** DSN do rastreio de erro; ausente desliga o rastreio em vez de derrubar o boot. */
  readonly sentryDsn: string | undefined
  readonly sentryEnvironment: string
  /** Catálogo de marca/modelo FIPE; `null` desliga o recurso — campos viram texto livre. */
  readonly vehicleCatalog: {
    /** Janela do cache em memória; `0` pede ao provedor a cada chamada. */
    readonly cacheHours: number
    readonly url: string
  } | null
  /** Chaves VAPID para Web Push direto (PWA do motorista) sem Firebase */
  readonly vapid?:
    | {
        readonly publicKey: string
        readonly privateKey: string
        readonly subject: string
      }
    | undefined
}

export type DatabaseHealthPort = {
  healthCheck(): Promise<{ readonly healthy: true }>
  close(): Promise<void>
}

/** Quantas migrations da imagem ainda não constam no journal do banco. */
export type MigrationStatusPort = {
  countPending(): Promise<number>
}

export type ApiLogger = {
  error(message: string, metadata?: Record<string, unknown>): void
  info(message: string, metadata?: Record<string, unknown>): void
  warn(message: string, metadata?: Record<string, unknown>): void
}

export type RequestTimeoutPort = {
  timeout(request: Request, seconds: number): void
}

export type StoppableServer = {
  stop(): Promise<void>
}

export type HealthStatus = 'ok' | 'degraded'
export type DependencyStatus = 'up' | 'down'

export type StorageHealthPort = {
  readonly health: () => Promise<{ readonly status: DependencyStatus }>
}

type HealthResponseBase = {
  /**
   * Spec 078: a revisão que subiu. `unknown` quando a variável não foi declarada — **nunca
   * ausente**: campo que some obrigaria quem consulta a distinguir "não sei" de "esta versão é
   * antiga e não tinha o campo", que é a ambiguidade que ele existe para eliminar.
   */
  readonly revision: string
  readonly service: 'api'
  readonly timestamp: string
}

export type LivenessHealthResponse = HealthResponseBase & {
  readonly status: 'ok'
}

export type ReadinessHealthResponse = HealthResponseBase & {
  readonly dependencies: {
    readonly database: DependencyStatus
    readonly identity: DependencyStatus
    /** `down` enquanto a imagem carregar migration que o banco ainda não aplicou. */
    readonly migrations: DependencyStatus
    /**
     * Bucket de objetos (comprovantes, XMLs, PDFs). Ausente só onde nenhum bucket foi ligado à
     * prontidão. Em 26/10/2026 as chaves do bucket de production venceram e todo upload devolveu
     * 503 por horas com o painel verde: nada vigiava o bucket.
     */
    readonly storage?: DependencyStatus
  }
  readonly status: HealthStatus
}

export type HealthResponse = LivenessHealthResponse | ReadinessHealthResponse

export type ApiErrorDetail = {
  readonly field: string
  readonly message: string
}

export type ErrorResponse = {
  readonly error: {
    readonly code: string
    readonly correlationId: string
    /** Presente só quando a validação reprovou mais de um campo — todos de uma vez. */
    readonly details?: readonly ApiErrorDetail[]
    readonly message: string
  }
}

export type AuthMeResponse = {
  readonly data: {
    readonly company: {
      /** `null` enquanto não há cadastro fiscal: a tela mostra ambiente nenhum em vez de chutar. */
      readonly fiscalEnvironment: FiscalEnvironment | null
      readonly id: string
    }
    readonly identity: {
      /** Se há foto a buscar: sem ela o cabeçalho pedia os bytes de todo mundo e colhia 404. */
      readonly hasPicture: boolean
      readonly userId: string
    }
    readonly permissions: readonly CompanyPermission[]
    readonly roles: readonly CompanyRole[]
  }
}
