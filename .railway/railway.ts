/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  bucket,
  defineRailway,
  github,
  image,
  postgres,
  preserve,
  project,
  service,
  volume,
} from 'railway/iac'

/**
 * A configuração do projeto na Railway, para **os dois ambientes**. Config as Code
 * (`deploy/<servico>/railway.json`) está depreciado e serviço novo já não pode usá-lo; a ordem de
 * migração está em `docs/spec/railway.md`.
 *
 * ⚠️ **Um arquivo, dois ambientes que divergem de verdade.** Banco, volume e bucket nascem com nome
 * gerado por ambiente, e há serviço que só existe de um lado. Descrever só o ambiente onde se rodou
 * o `pull` e aplicar no outro **destrói** o que ficou de fora — daí tudo passar por `ctx`.
 *
 * ⚠️ O que os `railway.json` declaram **não vem** no `railway config pull`: ele lê o painel, e o
 * painel nunca soube do arquivo. Healthcheck, `preDeployCommand` e `cronSchedule` estão transcritos
 * à mão, conferidos contra os arquivos — que ficam no repositório até o ponteiro de config de cada
 * serviço ser limpo no painel.
 *
 * As variáveis são a **união dos dois ambientes**: `preserve()` diz "mantenha o valor que já está
 * na Railway", e nomear uma variável que só existe de um lado não a cria no outro.
 */
const VOLUME = {
  alerts: { usage: { '80': {}, '95': {}, '100': {} } },
  allowOnlineResize: true,
  region: 'sfo',
  sizeMB: 5000,
}

export default defineRailway((ctx) => {
  const isProduction = ctx.environment === 'production'
  /**
   * Spec 354 D4: o endereço do Keycloak, **um só por ambiente**. Os três fronts, o `KC_HOSTNAME` e o
   * emissor da API leem daqui: um front no endereço antigo recebe token com outro `iss`, e a API
   * responde 401 a tudo (runbook § 5.25). Produção segue no domínio gerado até a T1.10, que só roda
   * com aprovação escrita do dono — troca o emissor e força todo mundo a entrar de novo.
   */
  const keycloakUrl = isProduction
    ? 'https://transportada-afr-fernandes-auth.up.railway.app'
    : 'https://auth.staging.fernandes-transportadora.com.br'
  const transportada = github('Andersonfrfilho/transportada', {
    branch: isProduction ? 'main' : 'staging',
    checkSuites: false,
  })

  const applicationDatabase = postgres(isProduction ? 'postgres-app' : 'Postgres', {
    region: 'sfo',
  })
  const identityDatabase = postgres(isProduction ? 'postgres-keycloak' : 'Postgres-q0RQ', {
    region: 'sfo',
  })
  const applicationVolume = volume(
    isProduction ? 'postgres-volume-HrAw' : 'postgres-volume',
    VOLUME,
  )
  const identityVolume = volume(
    isProduction ? 'postgres-volume-Bi41' : 'postgres-volume-2L8j',
    VOLUME,
  )
  const queueVolume = volume(isProduction ? 'rabbitmq-volume-V_YD' : 'rabbitmq-volume', VOLUME)
  /**
   * ⚠️ O CORS do bucket **não** se declara aqui: `BucketConfig` só tem `region`, e bucket recriado
   * nasce sem regra — o navegador então recusa o preflight do `PUT` e a foto da ocorrência nunca
   * sobe, sem erro de servidor nenhum (staging, 07/10/2026: 37 URLs assinadas, 0 objetos). A regra
   * esperada: `PUT`/`GET`/`HEAD`, cabeçalho `content-type`, `ETag` exposto, `MaxAge` 3600, e as
   * origens do painel (`app.`), do portal (`cliente.`) e do motorista (`motorista.`) do ambiente.
   * Conferir e aplicar: `scripts/diagnostics/bucket-cors-apply.ts` (sem `APPLY=1` só lê; as origens
   * de produção vão em `CORS_ORIGINS`).
   */
  const objectStorage = bucket(isProduction ? 'transportada-production' : 'transportada-staging', {
    region: 'sjc',
  })

  const api = service('api', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'apps/api-transportada/Dockerfile' },
    deploy: {
      healthcheckPath: '/health/live',
      healthcheckTimeout: 120,
      preDeployCommand: ['bun src/database/pre-deploy.service.ts'],
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    domains: [
      isProduction
        ? 'api.fernandes-transportadora.com.br'
        : 'api.staging.fernandes-transportadora.com.br',
    ],
    env: {
      AGGREGATE_DOCUMENT_OCR_URL: preserve(),
      API_PUBLIC_URL: preserve(),
      /** Spec 272: origem das marcas do rodapé do e-mail de ocorrência. Ausente, só o texto. */
      APP_BASE_URL: preserve(),
      APP_ENV: preserve(),
      APP_PORT: preserve(),
      BOOTSTRAP_TOKEN: preserve(),
      /** Spec 268: só fora de produção. `true` manda o e-mail de ocorrência da contratante ao Mailpit; exige `EMAIL_FROM`, e produção recusa no boot. */
      CONTRACTOR_MAIL_SANDBOX_SMTP: preserve(),
      /** Spec 348 T6: o portal da contratante citado pelo bot do WhatsApp; ausente, a resposta sai sem o link. */
      CONTRACTOR_PORTAL_URL: preserve(),
      DATABASE_URL: preserve(),
      /**
       * Gravada pelo `.github/scripts/railway-deploy.sh` a cada deploy. Precisa estar declarada em
       * todo serviço que o CI publica: no IaC, omitir é apagar, e o `apply` a removeria.
       */
      DEPLOYED_REVISION: preserve(),
      /** Só anuncia o canal nas notificações: quem envia é o worker, dono da chave do provedor. */
      EMAIL_CHANNEL_ENABLED: preserve(),
      /** Spec 268: o remetente do e-mail sandbox da contratante (o mesmo do worker); só é lido com o modo ligado. */
      EMAIL_FROM: preserve(),
      ENCRYPTION_ACTIVE_KEY_ID: preserve(),
      /** Evolution (spec 281): só staging tem o serviço; a chave é referência à chave global dele. */
      EVOLUTION_BASE_URL: preserve(),
      EVOLUTION_GLOBAL_API_KEY: preserve(),
      ENCRYPTION_KEYRING_JSON: preserve(),
      FLEET_VEHICLE_CATALOG_URL: preserve(),
      FRONTEND_ORIGIN: preserve(),
      GOOGLE_MAPS_API_KEY: preserve(),
      IDEMPOTENCY_HMAC_KEY: preserve(),
      KEYCLOAK_ADMIN_CLIENT_ID: preserve(),
      KEYCLOAK_ADMIN_CLIENT_SECRET: preserve(),
      KEYCLOAK_AUDIENCE: preserve(),
      KEYCLOAK_ISSUER: `${keycloakUrl}/realms/transportada`,
      KEYCLOAK_JWKS_URI: `${keycloakUrl}/realms/transportada/protocol/openid-connect/certs`,
      LOG_LEVEL: preserve(),
      LOG_SINK_URL: preserve(),
      NFSE_CALLBACK_BASE_URL: preserve(),
      /** Versão que as emissões NOVAS gravam na tentativa; o worker roteia pela tentativa, não por esta. */
      NFSE_PROVIDER_API_VERSION: 'v3',
      NOTIFICATION_SUPPRESSION_HMAC_KEY: preserve(),
      OBJECT_STORAGE_ACCESS_KEY: preserve(),
      OBJECT_STORAGE_BUCKET: preserve(),
      OBJECT_STORAGE_ENDPOINT: preserve(),
      OBJECT_STORAGE_FORCE_PATH_STYLE: preserve(),
      OBJECT_STORAGE_REGION: preserve(),
      OBJECT_STORAGE_SECRET_KEY: preserve(),
      PORT: preserve(),
      POSTAL_CODE_AWESOME_API_URL: preserve(),
      POSTAL_CODE_BRASIL_API_URL: preserve(),
      POSTAL_CODE_VIA_CEP_URL: preserve(),
      PROVISION_COMPANY_ID: preserve(),
      QUEUE_PREFIX: preserve(),
      RABBITMQ_URL: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      /** ADR-0076 §3: só a API lê; o worker não conhece o limitador anônimo. */
      RATE_LIMIT_SUBJECT_HMAC_KEY: preserve(),
      ROUTING_MATRIX_URL: preserve(),
      SCHEDULED_DISTRIBUTION_CRON: preserve(),
      SENTRY_DSN: preserve(),
      SENTRY_ENVIRONMENT: preserve(),
      /** Segredo do Turnstile do formulário público; a API lê (environment.schema.ts). Sem a declaração o plano de produção apagava a variável. */
      TURNSTILE_SECRET_KEY: preserve(),
      /** Spec 281 T4b: o Evolution do ambiente; com os dois a API cria a instância da empresa. */
      EVOLUTION_BASE_URL: preserve(),
      EVOLUTION_GLOBAL_API_KEY: preserve(),
      /** Spec 292 T9: a rota interna do worker que transcreve o áudio do bot; o token é referência ao do worker. */
      BOT_AUDIO_TRANSCRIPTION_TOKEN: preserve(),
      WORKER_INTERNAL_URL: preserve(),
      /** Spec 294 T4.8: liga o reconhecimento do canhoto pelo OCR do worker; vazio = ligado fora de produção, desligado em produção. */
      CANHOTO_OCR_ENABLED: preserve(),
      /** Spec 292 T9: frase de chamada por áudio no grupo (ex.: "atendimento Fernandes"); vazia = desligada. */
      WHATSAPP_BOT_WAKE_PHRASE: preserve(),
      WHATSAPP_BOT_WAKE_DEBUG: preserve(),
      /** Os dois segredos do APP da Meta: sem os dois a rota do webhook nem é registrada (fail-closed). */
      WHATSAPP_APP_SECRET: preserve(),
      WHATSAPP_WEBHOOK_VERIFY_TOKEN: preserve(),
    },
  })

  const worker = service('worker', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'apps/worker-transportada/Dockerfile' },
    deploy: {
      /** Spec 264 (N4): o whisper-cli não aceita sinal e só termina no timeout do motor, até 2 × 300 s. */
      drainingSeconds: 600,
      healthcheckPath: '/health/live',
      healthcheckTimeout: 120,
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    env: {
      KEYCLOAK_TOKEN_URL: preserve(),
      WORKER_CLIENT_ID: preserve(),
      WORKER_CLIENT_SECRET: preserve(),
      CNH_PICTURE_CLIENT_ID: preserve(),
      CNH_PICTURE_CLIENT_SECRET: preserve(),
      ANEEL_BASE_URL: preserve(),
      ANEEL_TIMEOUT_MS: preserve(),
      ANP_BASE_URL: preserve(),
      ANP_TIMEOUT_MS: preserve(),
      API_BASE_URL: preserve(),
      APP_BASE_URL: preserve(),
      APP_ENV: preserve(),
      /**
       * Spec 264 / ADR-0103: valores não secretos, versionados aqui. `AUDIO_TRANSCRIPTION_MODEL_PATH` mora
       * na imagem (`ENV` do Dockerfile) e o binário é achado no PATH, então nenhum dos dois é declarado.
       */
      AUDIO_TRANSCRIPTION_BATCH_SIZE: '2',
      AUDIO_TRANSCRIPTION_LANGUAGE: 'pt',
      AUDIO_TRANSCRIPTION_MAX_DURATION_MS: '600000',
      AUDIO_TRANSCRIPTION_RECOVERY_WINDOW: '72',
      AUDIO_TRANSCRIPTION_THREADS: '7',
      AUDIO_TRANSCRIPTION_TIMEOUT_MS: '300000',
      /** Spec 268: só fora de produção. `true` envia as linhas `sandbox_smtp` do e-mail da contratante pelo `SMTP_URL` (Mailpit); exige `SMTP_URL` e `EMAIL_FROM`, e produção recusa no boot. */
      CONTRACTOR_MAIL_SANDBOX_SMTP: preserve(),
      CTE_TECHNICAL_RESPONSIBLE_CNPJ: preserve(),
      CTE_TECHNICAL_RESPONSIBLE_CONTACT: preserve(),
      CTE_TECHNICAL_RESPONSIBLE_EMAIL: preserve(),
      CTE_TECHNICAL_RESPONSIBLE_PHONE: preserve(),
      DATABASE_URL: preserve(),
      DEPLOYED_REVISION: preserve(),
      EMAIL_ALLOWED_RECIPIENTS: preserve(),
      EMAIL_FROM: preserve(),
      EMAIL_RESEND_ENABLED: preserve(),
      ENCRYPTION_ACTIVE_KEY_ID: preserve(),
      ENCRYPTION_KEYRING_JSON: preserve(),
      /** Spec 262: as duas FERIADOS_API_* são legado ignorado pelo worker (chave e orçamento moram no banco); saem na T4.4. */
      FERIADOS_API_MONTHLY_REQUEST_BUDGET: preserve(),
      FERIADOS_API_TOKEN: preserve(),
      FISCAL_ENVIRONMENT: preserve(),
      FOUNDATION_SYNTHETIC_CONSUMER_ENABLED: preserve(),
      /** `${{api.GOOGLE_MAPS_API_KEY}}` no painel (8551016e) — referência, não cópia do segredo. */
      GOOGLE_MAPS_API_KEY: preserve(),
      IDEMPOTENCY_HMAC_KEY: preserve(),
      LOG_LEVEL: preserve(),
      LOG_SINK_URL: preserve(),
      NFSE_CALLBACK_BASE_URL: preserve(),
      NFSE_PROVIDER_BASE_URL: preserve(),
      NOTIFICATION_SUPPRESSION_HMAC_KEY: preserve(),
      OBJECT_STORAGE_ACCESS_KEY: preserve(),
      OBJECT_STORAGE_BUCKET: preserve(),
      OBJECT_STORAGE_ENDPOINT: preserve(),
      OBJECT_STORAGE_FORCE_PATH_STYLE: preserve(),
      OBJECT_STORAGE_REGION: preserve(),
      OBJECT_STORAGE_SECRET_KEY: preserve(),
      PORT: preserve(),
      POSTAL_CODE_BRASIL_API_URL: preserve(),
      QUEUE_PREFIX: preserve(),
      RABBITMQ_URL: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      /** Envio por HTTPS: com a chave, o `SMTP_URL` é ignorado e a porta SMTP deixa de importar. */
      RESEND_API_KEY: preserve(),
      ROUTING_MATRIX_URL: preserve(),
      SENTRY_DSN: preserve(),
      SENTRY_ENVIRONMENT: preserve(),
      SMTP_URL: preserve(),
      /** Nomes dos templates aprovados na Meta (convite e recuperação de senha) e o idioma. */
      WHATSAPP_CODE_TEMPLATE_LANGUAGE: preserve(),
      WHATSAPP_INVITATION_TEMPLATE: preserve(),
      WHATSAPP_PASSWORD_RESET_TEMPLATE: preserve(),
      /** Spec 292 T9: o token da rota interna que transcreve o áudio do bot (o mesmo da API) e `::` na rede IPv6. */
      BOT_AUDIO_TRANSCRIPTION_TOKEN: preserve(),
      /** Spec 292 T9: o texto de contexto do whisper no áudio do bot (a grafia da marca). */
      BOT_AUDIO_TRANSCRIPTION_PROMPT: preserve(),
      /** Spec 294 T4.8: liga/desliga o OCR do canhoto do bot; vazio = ligado fora de produção, desligado em produção. */
      CANHOTO_OCR_ENABLED: preserve(),
      /** Spec 344 D6: a passada OCR do Nº/Série na rotina `trip.canhoto.read`; vazio = desligada em todo ambiente. */
      CANHOTO_NUMBER_OCR_ENABLED: preserve(),
      WORKER_HOSTNAME: preserve(),
      WORKER_PORT: preserve(),
      WORKER_PREFETCH: preserve(),
    },
  })

  const panel = service('transportada-frontend', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'apps/frontend-transportada/Dockerfile' },
    deploy: {
      healthcheckPath: '/health/live',
      healthcheckTimeout: 120,
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    domains: [
      isProduction
        ? 'app.fernandes-transportadora.com.br'
        : 'app.staging.fernandes-transportadora.com.br',
    ],
    env: {
      DEPLOYED_REVISION: preserve(),
      PORT: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      VITE_API_URL: preserve(),
      VITE_APP_ENV: preserve(),
      VITE_APP_URL: preserve(),
      /**
       * Interruptor da ADR-0075 §6; definido só com `motorista.<env>` no ar. Ausente, o painel serve
       * `/minha-viagem` como sempre — e o rollback é remover a variável e reimplantar o painel.
       */
      VITE_DRIVER_APP_URL: preserve(),
      VITE_EMAIL_FROM: preserve(),
      /**
       * A tela de identificação (e-mail, CPF, CNPJ ou telefone antes da senha) é o caminho de entrada
       * nos dois ambientes. Literal, e não `preserve()`: inlinada no build, a variável esquecida no
       * painel devolve em silêncio o formulário de usuário e senha do Keycloak.
       */
      VITE_IDENTIFIER_FIRST_LOGIN: 'true',
      VITE_KEYCLOAK_CLIENT_ID: preserve(),
      VITE_KEYCLOAK_REALM: preserve(),
      VITE_KEYCLOAK_URL: keycloakUrl,
      VITE_LANDING_APP_URL: preserve(),
      /**
       * ⚠️ **Obrigatória nos dois ambientes, e ela não estava declarada.** Sem valor,
       * `BASEMAP_URL` cai em `/map-tiles/area.pmtiles` — mesma origem do painel —, e o estágio de
       * runtime do `Dockerfile` copia só o `dist`, que não traz o PMTiles: o mapa some e a tela cai
       * na lista ordenada da ADR-0044 §6. Com `map-tiles` existindo **só em produção**, os dois
       * lados apontam para o domínio público dele.
       *
       * É `VITE_*`: entra no bundle em tempo de **build**. Mudar o valor exige reconstruir o
       * painel, não só reiniciar.
       */
      VITE_MAP_TILES_URL: preserve(),
      /**
       * Lida no build (`vite.config.ts`, `objectStorageUrl`); estava viva no painel e fora daqui.
       * O valor é o bucket no estilo virtual-host, derivado do `OBJECT_STORAGE_BUCKET` e do
       * `OBJECT_STORAGE_ENDPOINT` da API do mesmo ambiente — lidos do painel em 26/09/2026.
       */
      VITE_OBJECT_STORAGE_URL: isProduction
        ? 'https://transportada-production-vosp8e.t3.storageapi.dev'
        : 'https://transportada-staging-zjeaet.t3.storageapi.dev',
      /** Sentry do navegador (`transportada-web`): lido pelo `server.ts` em tempo de execução, nunca compilado. */
      SENTRY_DSN: preserve(),
      SENTRY_ENVIRONMENT: preserve(),
    },
  })

  /**
   * A landing **é** o domínio: apex e `www` em produção, `staging.<zona>` em staging. É a exceção
   * que confirma a regra dos subdomínios por papel (`docs/spec/railway.md`).
   */
  const landing = service('landing', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'apps/frontend-landing/Dockerfile' },
    deploy: {
      healthcheckPath: '/health/live',
      healthcheckTimeout: 120,
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    domains: isProduction
      ? ['fernandes-transportadora.com.br', 'www.fernandes-transportadora.com.br']
      : ['staging.fernandes-transportadora.com.br'],
    env: {
      DEPLOYED_REVISION: preserve(),
      PORT: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      VITE_API_URL: preserve(),
      VITE_APP_ENV: preserve(),
      VITE_APP_URL: preserve(),
      VITE_TURNSTILE_SITE_KEY: preserve(),
      /** Sentry do navegador (`transportada-web`): lido pelo `server.ts` em tempo de execução, nunca compilado. */
      SENTRY_DSN: preserve(),
      SENTRY_ENVIRONMENT: preserve(),
    },
  })

  const keycloak = service('keycloak', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'deploy/keycloak/Dockerfile' },
    deploy: { restartPolicyType: 'ON_FAILURE' },
    replicas: { sfo: 1 },
    domains: [
      isProduction
        ? 'auth.fernandes-transportadora.com.br'
        : 'auth.staging.fernandes-transportadora.com.br',
    ],
    env: {
      DEPLOYED_REVISION: preserve(),
      KC_BOOTSTRAP_ADMIN_PASSWORD: preserve(),
      KC_BOOTSTRAP_ADMIN_USERNAME: preserve(),
      KC_DB: preserve(),
      KC_DB_PASSWORD: preserve(),
      KC_DB_URL: preserve(),
      KC_DB_USERNAME: preserve(),
      KC_HEALTH_ENABLED: preserve(),
      KC_HOSTNAME: keycloakUrl,
      KC_HOSTNAME_STRICT: preserve(),
      KC_HTTP_ENABLED: preserve(),
      KC_HTTP_PORT: preserve(),
      KC_LOG_LEVEL: preserve(),
      KC_PROXY_HEADERS: preserve(),
      KEYCLOAK_ADMIN_CLIENT_SECRET: preserve(),
      /** Origem da API de onde o tema lê nome e logo da transportadora (`/public/landing-*`). */
      KEYCLOAK_BRAND_API_ORIGIN: preserve(),
      KEYCLOAK_FRONTEND_ORIGIN: preserve(),
      /**
       * Spec 354 D4: origens do portal e do motorista no `realm.json` de instalação nova. `preserve()`
       * porque produção ainda não as tem, e um literal aqui as criaria lá; staging recebe o valor do
       * `scripts/railway-domain-variables.py`. Realm que já existe não lê nada disto: lá quem manda
       * é o `realm/spa-redirect-uris.json`, pelo `keycloak-reconcile.sh`.
       */
      KEYCLOAK_CLIENT_ORIGIN: preserve(),
      KEYCLOAK_DRIVER_ORIGIN: preserve(),
      KEYCLOAK_REALM_DISPLAY_NAME: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      /**
       * O tema de login lê isto para trocar o ícone da aba fora de produção, como a app faz.
       *
       * ⚠️ **Literal, não `preserve()`.** O valor não é segredo e é determinado pelo ambiente, então
       * deixá-lo no painel só cria o modo de falha que ele existe para evitar: variável esquecida faz
       * staging se passar por produção. Medido em 2026-09-08 — a variável **não existia** no serviço
       * `keycloak` de staging, e o tema caía no ícone de produção sem erro nenhum.
       */
      TRANSPORTADA_APP_ENV: isProduction ? 'production' : 'staging',
    },
  })

  /**
   * ⚠️ O painel de produção diz quinze minutos, o `railway.json` diz cinco, e o arquivo vence a cada
   * deploy — então o que roda hoje é de cinco em cinco, o valor documentado da batida (`CLAUDE.md`
   * § cron-transportada). O quinze do painel é resíduo que nunca teve efeito.
   */
  const cron = service('cron', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'apps/cron-transportada/Dockerfile' },
    deploy: { cronSchedule: '*/5 * * * *', restartPolicyType: 'NEVER' },
    replicas: { sfo: 1 },
    env: {
      APP_ENV: preserve(),
      CADENCE_MINUTES: preserve(),
      DATABASE_URL: preserve(),
      DEPLOYED_REVISION: preserve(),
      FISCAL_ENVIRONMENT: preserve(),
      LOG_LEVEL: preserve(),
      LOG_SINK_URL: preserve(),
      PAGE_SIZE: preserve(),
      QUEUE_PREFIX: preserve(),
      RABBITMQ_URL: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      SENTRY_DSN: preserve(),
      SENTRY_ENVIRONMENT: preserve(),
    },
  })

  const rabbitmq = service('rabbitmq', {
    source: image('rabbitmq:4-management-alpine'),
    replicas: { sfo: 1 },
    volumeMounts: { '/var/lib/rabbitmq': queueVolume },
    env: { RABBITMQ_DEFAULT_PASS: preserve(), RABBITMQ_DEFAULT_USER: preserve() },
  })

  const vector = service('vector', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'deploy/vector/Dockerfile' },
    deploy: { restartPolicyType: 'ON_FAILURE' },
    replicas: { sfo: 1 },
    env: {
      LOG_ARCHIVE_S3_ACCESS_KEY: preserve(),
      LOG_ARCHIVE_S3_BUCKET: preserve(),
      LOG_ARCHIVE_S3_ENDPOINT: preserve(),
      LOG_ARCHIVE_S3_REGION: preserve(),
      LOG_ARCHIVE_S3_SECRET_KEY: preserve(),
      OPENOBSERVE_TOKEN: preserve(),
      OPENOBSERVE_URL: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
    },
  })

  /**
   * **Produção guarda cópia; staging, não.** O `backup` roda `pg_dump` diário e sobe o cifrado para
   * o bucket — em staging isso custaria armazenamento para proteger dado que o `staging-refresh`
   * repõe da própria produção. É decisão de economia, tomada por escrito.
   *
   * O serviço foi **removido** de staging em 14/09/2026, e com ele os monitores `backup` e `restore`
   * de staging no Gatus — o arquivo e o ambiente agora concordam.
   */
  const backup = service('backup', {
    source: transportada,
    build: { builder: 'DOCKERFILE', dockerfilePath: 'deploy/backup/Dockerfile' },
    deploy: { cronSchedule: '0 6 * * *', restartPolicyType: 'NEVER' },
    replicas: { sfo: 1 },
    env: {
      APP_DATABASE_URL: preserve(),
      BACKUP_ENCRYPTION_KEY: preserve(),
      BACKUP_ENVIRONMENT: preserve(),
      BACKUP_HEARTBEAT_TOKEN: preserve(),
      BACKUP_HEARTBEAT_URL: preserve(),
      BACKUP_S3_ACCESS_KEY_ID: preserve(),
      BACKUP_S3_BUCKET: preserve(),
      BACKUP_S3_ENDPOINT: preserve(),
      BACKUP_S3_REGION: preserve(),
      BACKUP_S3_SECRET_ACCESS_KEY: preserve(),
      KEYCLOAK_DATABASE_URL: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
    },
  })

  /**
   * **O teste mensal de restore da cópia de produção** — restaura o último ciclo do manifesto num
   * Postgres efêmero dentro do próprio contêiner e empurra o monitor `production_restore` do Gatus.
   *
   * Roda aqui, e não num runner do GitHub como até 14/09/2026, pelo mesmo motivo do
   * `staging-refresh`: o dump decifrado tem dado pessoal e fiscal de terceiros. Só existe em
   * produção porque só produção tem backup. Nenhuma URL de banco entra aqui, de propósito: o
   * script recusa rodar se encontrar uma.
   */
  const restoreTest = service('restore-test', {
    source: transportada,
    build: {
      builder: 'DOCKERFILE',
      dockerfilePath: 'deploy/restore-test/Dockerfile',
      watchPatterns: ['deploy/restore-test/**'],
    },
    deploy: { cronSchedule: '0 7 5 * *', restartPolicyType: 'NEVER' },
    replicas: { sfo: 1 },
    env: {
      BACKUP_ENCRYPTION_KEY: preserve(),
      BACKUP_ENVIRONMENT: preserve(),
      BACKUP_S3_ACCESS_KEY_ID: preserve(),
      BACKUP_S3_BUCKET: preserve(),
      BACKUP_S3_ENDPOINT: preserve(),
      BACKUP_S3_REGION: preserve(),
      BACKUP_S3_SECRET_ACCESS_KEY: preserve(),
      RESTORE_HEARTBEAT_TOKEN: preserve(),
      RESTORE_HEARTBEAT_URL: preserve(),
    },
  })

  /** SMTP de mentira: em produção o e-mail sai de verdade, e um Mailpit ali seria caixa cega. */
  const mailpit = service('mailpit', {
    source: image('axllent/mailpit:latest'),
    replicas: { sfo: 1 },
    env: { MP_UI_AUTH: preserve() },
  })

  /**
   * Evolution API (spec 281): WhatsApp gratuito, **só em staging** até a decisão de produção. Banco e
   * Redis são próprios dele — nunca os da aplicação. A chave global (`AUTHENTICATION_API_KEY`) mora só
   * aqui e as variáveis são `preserve()`: o valor já está na Railway e não entra no repositório.
   * Runbook: `docs/runbooks/evolution-staging.md`.
   */
  const evolutionVolume = volume('evolution-postgres-volume', { ...VOLUME, sizeMB: 1000 })
  const evolutionPostgres = service('evolution-postgres', {
    source: image('ghcr.io/railwayapp-templates/postgres-ssl:18'),
    replicas: { sfo: 1 },
    volumeMounts: { '/var/lib/postgresql/data': evolutionVolume },
    env: {
      PGDATA: preserve(),
      POSTGRES_DB: preserve(),
      POSTGRES_PASSWORD: preserve(),
      POSTGRES_USER: preserve(),
    },
  })
  const evolutionRedis = service('evolution-redis', {
    source: image('redis:7-alpine'),
    deploy: {
      startCommand: `sh -c 'redis-server --requirepass "$REDIS_PASSWORD" --save "" --appendonly no'`,
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    env: { REDIS_PASSWORD: preserve() },
  })
  const evolutionApi = service('evolution-api', {
    source: image('evoapicloud/evolution-api:v2.3.7'),
    deploy: { healthcheckPath: '/', healthcheckTimeout: 120, restartPolicyType: 'ON_FAILURE' },
    replicas: { sfo: 1 },
    env: {
      AUTHENTICATION_EXPOSE_IN_FETCH_INSTANCES: preserve(),
      CACHE_LOCAL_ENABLED: preserve(),
      CACHE_REDIS_ENABLED: preserve(),
      CACHE_REDIS_PREFIX_KEY: preserve(),
      CACHE_REDIS_SAVE_INSTANCES: preserve(),
      CONFIG_SESSION_PHONE_CLIENT: preserve(),
      CONFIG_SESSION_PHONE_NAME: preserve(),
      DATABASE_CONNECTION_CLIENT_NAME: preserve(),
      DATABASE_ENABLED: preserve(),
      DATABASE_PROVIDER: preserve(),
      DATABASE_SAVE_DATA_CHATS: preserve(),
      DATABASE_SAVE_DATA_CONTACTS: preserve(),
      DATABASE_SAVE_DATA_HISTORIC: preserve(),
      DATABASE_SAVE_DATA_INSTANCE: preserve(),
      DATABASE_SAVE_DATA_NEW_MESSAGE: preserve(),
      DATABASE_SAVE_MESSAGE_UPDATE: preserve(),
      DEL_INSTANCE: preserve(),
      LANGUAGE: preserve(),
      LOG_BAILEYS: preserve(),
      LOG_LEVEL: preserve(),
      QRCODE_LIMIT: preserve(),
      S3_ENABLED: preserve(),
      SERVER_PORT: preserve(),
      SERVER_TYPE: preserve(),
      TELEMETRY_ENABLED: preserve(),
      WEBHOOK_GLOBAL_ENABLED: preserve(),
      AUTHENTICATION_API_KEY: preserve(),
      CACHE_REDIS_URI: preserve(),
      DATABASE_CONNECTION_URI: preserve(),
      SERVER_URL: preserve(),
    },
  })

  /**
   * ⚠️ **O extrato é datado, e isso não é preciosismo.** A URL era `sudeste-latest.osm.pbf`, e
   * `-latest` não quer dizer "se atualiza": quer dizer **"seja qual for o arquivo do dia em que
   * alguém reconstruir"**. Uma reconstrução por motivo alheio — mudar o `PORT`, subir a versão do
   * OSRM — trocava o mapa por baixo, sem decisão, sem revisão e sem registro de qual mapa está
   * rodando. Rota mudando sem mudança de código é a mesma classe de problema que o adendo da
   * ADR-0044 recusou no provedor pago: algo caro acontecendo sem ninguém ter escolhido.
   *
   * ⚠️ **Os dois serviços têm de apontar para o mesmo extrato.** Mapa e rota descrevendo datas
   * diferentes é a tela e o roteirizador discordando de onde a rua está — e não dá erro nenhum, só
   * produz um traço que passa por onde o caminhão não vai. Até 28/09/2026 quem garantia isso era uma
   * constante aqui, lida pelos dois; agora que a URL saiu do arquivo, quem confere é o
   * `make map-refresh`, que lê as duas variáveis do painel e **recusa reconstruir se divergirem**.
   *
   * ⚠️ **A URL saiu daqui porque a de antes apodrecia.** Era o arquivo datado do Geofabrik, sob a
   * crença — escrita neste mesmo comentário — de que o Geofabrik guarda os datados por uns 90 dias.
   * Não guarda. Medido em 28/09/2026: `sudeste-260927`, `260926` e `260925` respondiam 200;
   * `260921`, `260914` e `260907` já davam 404. A janela é de três a sete dias, e foi ela que
   * derrubou os dois builds em 25/09 — a data fixada em 14/09 tinha deixado de existir.
   *
   * O extrato passou a ser espelhado no bucket do ambiente (`scripts/osm-extract-mirror.ts` →
   * `osm-extracts/<dataset>/<AAAA-MM-DD>/`), e o que as variáveis carregam é uma URL pré-assinada
   * desse objeto, válida por 90 dias — o teto do bucket do Railway, que não serve objeto público. O
   * objeto não vence nunca. **É essa a diferença que importa:** antes, um 404 obrigava a bumpar a
   * data, e a data arrastava o extrato de pedágio junto (`toll-booths/osm/<dataset>/<data>/`
   * descreve o mesmo `.pbf`); agora renovar é re-assinar o mesmo objeto, com `--presign-only`, sem
   * tocar em data nem em pedágio.
   *
   * São `preserve()` porque URL assinada é credencial de leitura com prazo: versioná-la aqui seria
   * commitar assinatura e vê-la vencer dentro do arquivo. O valor vive no painel, e quem diz como
   * produzi-lo é o runbook `docs/runbooks/osrm-extract.md`.
   */

  /**
   * Matriz de distâncias do solver. Existe **nos dois ambientes** desde 04/09/2026 — antes só em
   * staging, e por isso a sugestão de roteiro não funcionava em produção: sem `ROUTING_MATRIX_URL`
   * o consumidor não sobe e toda sugestão fica `queued` para sempre (ADR-0044 §2).
   *
   * ⚠️ O nome diverge por ambiente porque foi assim que o serviço nasceu em produção. Trocá-lo
   * agora exigiria recriar o serviço e reconstruir o extrato — vinte minutos de build para ganhar
   * simetria de nome.
   *
   * ⚠️ **Ele não tem domínio público, e não deve ganhar um.** O worker o alcança pelo domínio
   * privado do ambiente; expor um roteirizador à internet é oferecer cálculo caro a quem pedir.
   */
  const osrm = service(isProduction ? 'osrm-production' : 'osrm', {
    source: transportada,
    build: {
      builder: 'DOCKERFILE',
      dockerfilePath: 'deploy/osrm/Dockerfile',
      watchPatterns: ['deploy/osrm/**'],
    },
    deploy: { restartPolicyType: 'ON_FAILURE' },
    replicas: { sfo: 1 },
    env: {
      OSRM_MAX_TABLE_SIZE: preserve(),
      OSRM_PBF_URL: preserve(),
      PORT: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
    },
  })

  /**
   * O mapa de rua do painel (ADR-0044 §6): PMTiles assado na imagem pelo planetiler e servido por
   * `Range`. Mesma forma do `osrm`, e do **mesmo** `.osm.pbf` — mapa e rota descrevendo regiões
   * diferentes é a tela e o roteirizador discordando.
   *
   * ⚠️ Ele existia no painel e **não estava declarado aqui**: um `railway config apply` o teria
   * removido junto com os `landing-*` da nota no fim do arquivo. `MAP_PBF_URL` é ARG de build, não
   * de execução — sem ela o build para na primeira linha, de propósito.
   *
   * ⚠️ `healthcheckTimeout` alto porque a imagem carrega o dataset inteiro: o build baixa o `.pbf` e
   * roda o planetiler, e é o degrau que não cabe em laptop nenhum.
   *
   * ⚠️ **A consolidação "uma instância só, em produção" foi revertida em 2026-09-06, e staging
   * volta a ter a própria.** O comentário anterior dizia os dois ambientes puxarem de produção —
   * mas o serviço de staging nunca foi removido de fato (achado durante a feature 089), e a fonte
   * dele ficou desconectada do GitHub por meses sem ninguém notar, porque nada dependia dela
   * reconstruir. Reconectá-la teve um efeito colateral direto: **sem `watchPatterns`, o serviço
   * passou a reconstruir a cada push em `staging`**, não só quando o mapa muda — um build de vários
   * minutos (baixa o `.pbf`, roda o planetiler) disparando por qualquer commit, em qualquer módulo.
   * A correção mínima seria terminar a consolidação (apontar `VITE_MAP_TILES_URL` de staging para o
   * domínio de produção e remover o serviço); a decisão tomada em vez disso foi manter os dois
   * ambientes com instância própria — como o `osrm` já faz — e aplicar aqui o mesmo filtro que
   * produção já tinha, para o ruído desaparecer sem depender de produção estar sempre no ar.
   *
   * ⚠️ **E não em `transportada-ops`**, que foi considerado. Lá moram GlitchTip, OpenObserve, Gatus
   * e o espelho de backup — coisas que *vigiam* ou *protegem* o ambiente e por isso não podem
   * compartilhar destino com ele. O mapa não protege nada: ele serve o produto, e cair é degradação
   * prevista. Separá-lo custaria um segundo arquivo de IaC e um segundo link de projeto para
   * comprar isolamento que este serviço não usa.
   */
  const mapTiles = service(isProduction ? 'map-tiles-production' : 'map-tiles', {
    source: transportada,
    build: {
      builder: 'DOCKERFILE',
      dockerfilePath: 'deploy/map-tiles/Dockerfile',
      watchPatterns: ['deploy/map-tiles/**'],
    },
    deploy: {
      healthcheckPath: '/health/live',
      healthcheckTimeout: 300,
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    env: {
      MAP_PBF_URL: preserve(),
      PORT: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
    },
  })

  /** Repõe staging a partir do backup de produção — não tem par do outro lado, por definição. */
  const stagingRefresh = service('staging-refresh', {
    source: transportada,
    build: {
      builder: 'DOCKERFILE',
      dockerfilePath: 'deploy/staging-refresh/Dockerfile',
      watchPatterns: ['deploy/staging-refresh/**'],
    },
    deploy: { cronSchedule: '0 5 * * 0', restartPolicyType: 'NEVER' },
    replicas: { sfo: 1 },
    env: {
      APPLICATION_DATABASE_NAME: preserve(),
      BACKUP_ENCRYPTION_KEY: preserve(),
      BACKUP_S3_ACCESS_KEY_ID: preserve(),
      BACKUP_S3_BUCKET: preserve(),
      BACKUP_S3_ENDPOINT: preserve(),
      BACKUP_S3_REGION: preserve(),
      BACKUP_S3_SECRET_ACCESS_KEY: preserve(),
      FISCAL_SOURCE_S3_BUCKET: preserve(),
      FISCAL_SOURCE_S3_ENDPOINT: preserve(),
      FISCAL_SOURCE_S3_REGION: preserve(),
      // Os do Keycloak **de staging** — os mesmos da API de staging —, para religar as identidades.
      KEYCLOAK_ADMIN_CLIENT_ID: preserve(),
      KEYCLOAK_ADMIN_CLIENT_SECRET: preserve(),
      KEYCLOAK_ISSUER: preserve(),
      PRODUCTION_DATABASE_HOST: preserve(),
      /**
       * O token que dispara o redeploy da API no fim do ciclo, sem o qual o refresh restaura
       * staging e o deixa no schema de produção (ver `require_redeploy_configuration`). Nunca foi
       * declarado aqui, e por isso nunca existiu no serviço: o ciclo de 27/09/2026 caiu por isso.
       * Token de projeto; um de conta/equipe entraria como `RAILWAY_API_TOKEN`.
       */
      RAILWAY_PROJECT_TOKEN: preserve(),
      SOURCE_BACKUP_ENVIRONMENT: preserve(),
      STAGING_API_SERVICE_ID: preserve(),
      STAGING_DATABASE_URL: preserve(),
      STAGING_ENVIRONMENT_ID: preserve(),
      STAGING_S3_ACCESS_KEY_ID: preserve(),
      STAGING_S3_BUCKET: preserve(),
      STAGING_S3_ENDPOINT: preserve(),
      STAGING_S3_REGION: preserve(),
      STAGING_S3_SECRET_ACCESS_KEY: preserve(),
    },
  })

  /**
   * OCR self-hosted do anexo do agregado (spec 070). Existe **nos dois ambientes** — medido em
   * 15/09/2026: staging tem a própria instância, e sem ela aqui um `apply` a apagaria.
   */
  const aggregateDocumentOcr = service('aggregate-document-ocr', {
    source: image('hertzg/tesseract-server:latest'),
    replicas: { sfo: 1 },
    env: { TESSERACT_SERVER_INSTALL_LANGUAGES: preserve() },
  })

  /**
   * O portal do contratante (ADR-0050 §1): serviço próprio, e não uma rota do painel. O domínio
   * `cliente.<zona>` **não** se declara aqui — o `plan` recusa registrar domínio por código; ele se
   * cria no painel e volta pelo `railway config pull`.
   *
   * Existe e está online nos dois ambientes (medido em 16/09/2026).
   */
  const client = service('client', {
    /**
     * ⚠️ Em staging a fonte é o GitHub na branch **`main`** (medido em 15/09/2026), e fica declarada
     * como está: sem ela o `apply` desconectaria o repositório. Apontar para `staging` é decisão
     * separada — o deploy do CI (`railway up`) é o que publica de fato.
     */
    ...(isProduction
      ? {}
      : { source: github('Andersonfrfilho/transportada', { branch: 'main', checkSuites: false }) }),
    build: { builder: 'DOCKERFILE', dockerfilePath: 'apps/frontend-client/Dockerfile' },
    deploy: {
      healthcheckPath: '/health/live',
      healthcheckTimeout: 120,
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    domains: [
      isProduction
        ? 'cliente.fernandes-transportadora.com.br'
        : 'cliente.staging.fernandes-transportadora.com.br',
    ],
    env: {
      DEPLOYED_REVISION: preserve(),
      PORT: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      VITE_API_URL: preserve(),
      VITE_APP_ENV: preserve(),
      VITE_CLIENT_APP_URL: preserve(),
      /**
       * A tela de identificação (e-mail, CPF, CNPJ ou telefone antes da senha) é o caminho de entrada
       * nos dois ambientes. Literal, e não `preserve()`: inlinada no build, a variável esquecida no
       * painel devolve em silêncio o formulário de usuário e senha do Keycloak.
       */
      VITE_IDENTIFIER_FIRST_LOGIN: 'true',
      VITE_KEYCLOAK_CLIENT_ID: preserve(),
      VITE_KEYCLOAK_REALM: preserve(),
      /** Em produção é referência ao painel, como já estava no ar: o mesmo endereço, sem segunda cópia. */
      VITE_KEYCLOAK_URL: isProduction
        ? '${{transportada-frontend.VITE_KEYCLOAK_URL}}'
        : keycloakUrl,
      /**
       * A origem do bucket (spec 164 T9, spec 183 T702b): a CSP do portal nasce no build com ela —
       * foto em `img-src`, upload do anexo em `connect-src`, áudio em `media-src`. Inlinada no build:
       * vazia, a foto some e o anexo não sobe, sem erro de rede nenhum.
       */
      VITE_STORAGE_URL: preserve(),
      /**
       * Origem do mapa próprio (spec 348, ADR-0050 §5): o mesmo `map-tiles` que o painel lê. Inlinada
       * no build, entra só em `connect-src`; vazia, o portal fica na grade desenhada por nós.
       */
      VITE_MAP_TILES_URL: preserve(),
      /** Sentry do navegador (`transportada-web`): lido pelo `server.ts` em tempo de execução, nunca compilado. */
      SENTRY_DSN: preserve(),
      SENTRY_ENVIRONMENT: preserve(),
    },
  })

  /**
   * O app do motorista (ADR-0075 §3, spec 189): serviço próprio, no molde do `client`. O domínio
   * `motorista.<zona>` **não** se declara aqui ainda — ele nasce no painel na T6.3 (👤 Railway) e
   * volta ao arquivo por `railway config pull` depois de criado; declará-lo agora faria o `plan`
   * tentar registrar domínio por código, que a Railway recusa.
   *
   * Sem `source`: como `api`/`worker`/`panel`/`landing`/`keycloak`/`cron`, o deploy é só pelo CI
   * (`railway up`, T6.4) — conectar o repositório do GitHub aqui disparia auto-deploy sem passar
   * pelo gate.
   */
  const driver = service('driver', {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'apps/frontend-driver/Dockerfile' },
    deploy: {
      healthcheckPath: '/health/live',
      healthcheckTimeout: 120,
      restartPolicyType: 'ON_FAILURE',
    },
    replicas: { sfo: 1 },
    env: {
      DEPLOYED_REVISION: preserve(),
      PORT: preserve(),
      RAILWAY_DOCKERFILE_PATH: preserve(),
      /**
       * `VITE_*` literal por ambiente, nunca `preserve()` (ADR-0075 §3, no molde de
       * `VITE_IDENTIFIER_FIRST_LOGIN` do `client` acima): é pública, inlinada no build, e uma
       * esquecida no painel gera build verde que quebra no celular. Valores conferidos com
       * `railway variables --service client --environment <env> --json` em 25/09/2026 (filtrando só
       * `VITE_*`), trocando `VITE_CLIENT_APP_URL` pelo domínio do motorista.
       */
      VITE_API_URL: isProduction
        ? 'https://api.fernandes-transportadora.com.br'
        : 'https://api.staging.fernandes-transportadora.com.br',
      VITE_APP_ENV: isProduction ? 'production' : 'staging',
      VITE_DRIVER_APP_URL: isProduction
        ? 'https://motorista.fernandes-transportadora.com.br'
        : 'https://motorista.staging.fernandes-transportadora.com.br',
      VITE_IDENTIFIER_FIRST_LOGIN: 'true',
      VITE_KEYCLOAK_CLIENT_ID: 'transportada-spa',
      VITE_KEYCLOAK_REALM: 'transportada',
      VITE_KEYCLOAK_URL: keycloakUrl,
      /**
       * Origem do bucket na CSP (spec 179 T303): sem ela o navegador recusa a foto da ocorrência.
       * Os dois valores são o bucket no estilo virtual-host, derivados do `OBJECT_STORAGE_BUCKET` e
       * do `OBJECT_STORAGE_ENDPOINT` da API do mesmo ambiente — lidos do painel em 26/09/2026. O de
       * produção faltava, e sem ele a foto da ocorrência não subiria lá.
       */
      VITE_OBJECT_STORAGE_URL: isProduction
        ? 'https://transportada-production-vosp8e.t3.storageapi.dev'
        : 'https://transportada-staging-zjeaet.t3.storageapi.dev',
      /** Sentry do navegador (`transportada-web`): lido pelo `server.ts` em tempo de execução, nunca compilado. */
      SENTRY_DSN: preserve(),
      SENTRY_ENVIRONMENT: preserve(),
    },
  })

  const shared = [
    api,
    worker,
    panel,
    landing,
    keycloak,
    cron,
    rabbitmq,
    vector,
    client,
    driver,
    applicationDatabase,
    identityDatabase,
    applicationVolume,
    identityVolume,
    queueVolume,
    objectStorage,
  ]

  return project('transportada', {
    resources: isProduction
      ? [...shared, backup, restoreTest, aggregateDocumentOcr, mapTiles, osrm]
      : [
          ...shared,
          aggregateDocumentOcr,
          mailpit,
          mapTiles,
          osrm,
          stagingRefresh,
          evolutionVolume,
          evolutionPostgres,
          evolutionRedis,
          evolutionApi,
        ],
  })
})

/**
 * ⚠️ **Três divergências entre os ambientes que este arquivo apenas registra — nenhuma foi decidida
 * aqui, e todas merecem decisão de quem responde pelo produto:**
 *
 * - **`osrm` estava só em staging**, e a consequência era a segunda: a sugestão de roteiro **não
 *   funcionava em produção**, e não por falha — sem `ROUTING_MATRIX_URL` o consumidor não sobe e
 *   toda sugestão fica `queued` para sempre (ADR-0044 §2). ✅ **Resolvido em 04/09/2026:**
 *   `osrm-production` criado, worker apontado para o domínio privado dele, e o aviso
 *   `route_optimization_consumer_disabled` deixou de aparecer no boot.
 *
 *   ⚠️ Os dois ambientes têm instância própria, ao contrário do mapa: o domínio privado do Railway
 *   é **por ambiente**, então o worker de staging não alcança o OSRM de produção. Compartilhar
 *   exigiria domínio público num roteirizador, que é oferecer cálculo caro a quem pedir.
 * - **`map-tiles` estava só em staging**, e este arquivo já o declarava em produção. ✅ **Decidido
 *   e executado em 04/09/2026: uma instância, em produção (`map-tiles-production`), e staging puxa
 *   dela.** Medido antes de decidir: 6,7 MB de RAM média e ~32 MB de egress por semana — a segunda
 *   instância custaria cerca de US$ 1,50/mês, e o que ela realmente cobra é **um build a mais por
 *   atualização do extrato**, que é o eixo caro. ⚠️ Aplicar isto **remove** o serviço de staging:
 *   confira que o `VITE_MAP_TILES_URL` do painel de staging aponta para o domínio de produção antes.
 * - **`aggregate-document-ocr` só em produção** — ✅ não é mais: medido em 15/09/2026, staging tem
 *   a própria instância, e o serviço está declarado nos dois ambientes.
 * - **`landing-TjCj-…` e `landing-uFWL-…`** existiam em produção, sem domínio, e a segunda sem
 *   variável nenhuma e sem deployment. ✅ **Apagadas em 15/09/2026** por decisão do responsável:
 *   duplicatas criadas pelo painel com nome já em uso, nunca ligadas a domínio nem ao CI. A
 *   landing de verdade é o serviço `landing`, dono do apex e do `www`.
 */
