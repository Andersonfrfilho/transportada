/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const RECONCILE_SCRIPT = new URL(
  '../../../../.github/scripts/keycloak-reconcile.sh',
  import.meta.url,
)
const DEPLOY_WORKFLOW_PATH = new URL('../../../../.github/workflows/deploy.yml', import.meta.url)
const REALM_PATH = new URL('../../../../deploy/keycloak/realm.json', import.meta.url)

const REALM = 'transportada'
const LOGIN_THEME = 'transportada'
const ADMIN_TOKEN = 'token-de-mentira'

/** A CLI só é consultada por variáveis aqui: o script tira daí endereço e segredo. */
const REALM_ORIGIN_VARIABLES = {
  KEYCLOAK_CLIENT_ORIGIN: 'https://portal.example.test',
  KEYCLOAK_DRIVER_ORIGIN: 'https://motorista.example.test',
  KEYCLOAK_FRONTEND_ORIGIN: 'https://painel.example.test',
} as const

function buildRailwayStub(baseUrl: string, omitted: readonly string[] = []): string {
  const variables = Object.fromEntries(
    Object.entries({
      KC_HOSTNAME: baseUrl,
      KEYCLOAK_ADMIN_CLIENT_SECRET: 'segredo-de-mentira',
      ...REALM_ORIGIN_VARIABLES,
    }).filter(([name]) => !omitted.includes(name)),
  )
  return `#!/usr/bin/env bash
case "$1" in
  variables) echo '${JSON.stringify(variables)}' ;;
  *) echo "stub: comando inesperado: $*" >&2; exit 127 ;;
esac
`
}

type FakeKeycloak = {
  readonly baseUrl: string
  readonly stop: () => Promise<void>
  /** O que foi escrito de tema. Continua só de tema: os dois ajustes são independentes. */
  readonly writes: string[]
  /** O que foi escrito de permissão de troca de login, na ordem em que chegou. */
  readonly usernameWrites: boolean[]
  /** Cada PUT do "Continuar conectado", com os três campos que ele leva juntos. */
  readonly rememberMeWrites: RememberMeSettings[]
  /** Cada escrita de chave ou de algoritmo, e todo DELETE recebido (nenhum é esperado). */
  readonly signingWrites: SigningWrite[]
  /**
   * Cada PUT de callback, como chegou — é nele que se lê se algo foi removido, e agora também se
   * `pkce.code.challenge.method` sobreviveu: um PUT parcial de atributos apagaria a flag, e o
   * Keycloak aceitaria sem erro (ADR-0075 §2).
   */
  readonly clientWrites: {
    readonly attributes: Readonly<Record<string, string>>
    readonly redirectUris: readonly string[]
    readonly webOrigins: readonly string[]
  }[]
  loginThemeInHtml: string | undefined
  storedLoginTheme: string | undefined
}

/**
 * Dois fatos independentes, e é essa independência que o contrato explora: o que o realm **diz** ter
 * de tema, e o que a página de login **serve**. Um deploy sem o tema na imagem tem o primeiro sem o
 * segundo, e foi exatamente esse par que ficou quatro dias divergente em produção.
 */
type RememberMeSettings = {
  readonly rememberMe: boolean
  readonly ssoSessionIdleTimeout: number
  readonly ssoSessionMaxLifespan: number
  readonly ssoSessionIdleTimeoutRememberMe: number
  readonly ssoSessionMaxLifespanRememberMe: number
}

/** Estado de assinatura do realm no duplo. Sem nada, é o realm de hoje: só `rsa-generated`. */
type SigningSettings = {
  readonly defaultSignatureAlgorithm?: string
  readonly keyProviders?: readonly string[]
  /** Keycloak que responde 204 ao PUT e não grava — o caso que só a conferência no ar pega. */
  readonly ignoreAlgorithmWrites?: boolean
  /** Keycloak que aceita o POST da chave e não a publica no JWKS. */
  readonly ignoreKeyCreation?: boolean
}

type SigningWrite = {
  readonly config?: Readonly<Record<string, readonly string[]>>
  readonly defaultSignatureAlgorithm?: string
  readonly deleted?: true
  readonly parentId?: string
  readonly providerId?: string
}

/** O padrão do Keycloak: desligado, e prazos zerados (que caem nos da sessão comum). */
const KEYCLOAK_DEFAULT_REMEMBER_ME: RememberMeSettings = {
  rememberMe: false,
  ssoSessionIdleTimeout: 1800,
  ssoSessionMaxLifespan: 36000,
  ssoSessionIdleTimeoutRememberMe: 0,
  ssoSessionMaxLifespanRememberMe: 0,
}

/** Valor real do `transportada-spa` hoje: toda instância nasce com PKCE S256 já configurado. */
const DEFAULT_SPA_CLIENT_ATTRIBUTES: Readonly<Record<string, string>> = {
  'pkce.code.challenge.method': 'S256',
}

function startFakeKeycloak(input: {
  /** Quantas respostas 502 o discovery dá antes de responder 200 (Keycloak ainda subindo); `Infinity` nunca sobe. */
  readonly discoveryFailuresBeforeReady?: number
  readonly loginThemeInHtml: string | undefined
  readonly spaClient?: {
    readonly attributes?: Readonly<Record<string, string>>
    readonly redirectUris: readonly string[]
    readonly webOrigins: readonly string[]
  }
  readonly storedLoginTheme: string | undefined
  readonly storedEditUsernameAllowed?: boolean
  readonly storedRememberMe?: RememberMeSettings
  readonly signing?: SigningSettings
}): FakeKeycloak {
  const state: {
    loginThemeInHtml: string | undefined
    spaClient: {
      readonly attributes: Readonly<Record<string, string>>
      readonly redirectUris: readonly string[]
      readonly webOrigins: readonly string[]
    }
    storedLoginTheme: string | undefined
    storedEditUsernameAllowed: boolean
    storedRememberMe: RememberMeSettings
    defaultSignatureAlgorithm: string | undefined
    keyProviders: string[]
  } = {
    defaultSignatureAlgorithm: input.signing?.defaultSignatureAlgorithm,
    keyProviders: [...(input.signing?.keyProviders ?? ['rsa-generated'])],
    loginThemeInHtml: input.loginThemeInHtml,
    spaClient: {
      attributes: input.spaClient?.attributes ?? DEFAULT_SPA_CLIENT_ATTRIBUTES,
      redirectUris: input.spaClient?.redirectUris ?? [],
      webOrigins: input.spaClient?.webOrigins ?? [],
    },
    storedEditUsernameAllowed: input.storedEditUsernameAllowed ?? true,
    storedRememberMe: input.storedRememberMe ?? KEYCLOAK_DEFAULT_REMEMBER_ME,
    storedLoginTheme: input.storedLoginTheme,
  }
  const writes: string[] = []
  const usernameWrites: boolean[] = []
  const rememberMeWrites: RememberMeSettings[] = []
  const clientWrites: {
    readonly attributes: Readonly<Record<string, string>>
    readonly redirectUris: readonly string[]
    readonly webOrigins: readonly string[]
  }[] = []
  const signingWrites: SigningWrite[] = []

  let discoveryFailuresLeft = input.discoveryFailuresBeforeReady ?? 0
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url)

      if (pathname === `/realms/${REALM}/.well-known/openid-configuration`) {
        if (discoveryFailuresLeft > 0) {
          discoveryFailuresLeft -= 1
          return new Response('bad gateway', { status: 502 })
        }
        return Response.json({ issuer: `/realms/${REALM}` })
      }
      if (pathname.endsWith('/protocol/openid-connect/token')) {
        return Response.json({ access_token: ADMIN_TOKEN, expires_in: 60 })
      }
      if (pathname === `/admin/realms/${REALM}`) {
        if (request.method === 'PUT') {
          const body = (await request.json()) as {
            readonly editUsernameAllowed?: boolean
            readonly loginTheme?: string
            readonly rememberMe?: boolean
            readonly ssoSessionIdleTimeout?: number
            readonly ssoSessionMaxLifespan?: number
            readonly ssoSessionIdleTimeoutRememberMe?: number
            readonly ssoSessionMaxLifespanRememberMe?: number
            readonly defaultSignatureAlgorithm?: string
          }
          if (body.defaultSignatureAlgorithm !== undefined) {
            signingWrites.push({ defaultSignatureAlgorithm: body.defaultSignatureAlgorithm })
            if (input.signing?.ignoreAlgorithmWrites !== true) {
              state.defaultSignatureAlgorithm = body.defaultSignatureAlgorithm
            }
          }
          /** Cada ajuste manda o campo dele: um PUT com o outro campo apagaria o que não foi tocado. */
          if (body.loginTheme !== undefined) {
            writes.push(body.loginTheme)
            state.storedLoginTheme = body.loginTheme
          }
          if (body.editUsernameAllowed !== undefined) {
            usernameWrites.push(body.editUsernameAllowed)
            state.storedEditUsernameAllowed = body.editUsernameAllowed
          }
          if (body.rememberMe !== undefined) {
            const written = {
              rememberMe: body.rememberMe,
              ssoSessionIdleTimeout: body.ssoSessionIdleTimeout ?? 0,
              ssoSessionMaxLifespan: body.ssoSessionMaxLifespan ?? 0,
              ssoSessionIdleTimeoutRememberMe: body.ssoSessionIdleTimeoutRememberMe ?? 0,
              ssoSessionMaxLifespanRememberMe: body.ssoSessionMaxLifespanRememberMe ?? 0,
            }
            rememberMeWrites.push(written)
            state.storedRememberMe = written
          }
          return new Response(null, { status: 204 })
        }
        return Response.json({
          ...(state.defaultSignatureAlgorithm === undefined
            ? {}
            : { defaultSignatureAlgorithm: state.defaultSignatureAlgorithm }),
          editUsernameAllowed: state.storedEditUsernameAllowed,
          id: 'realm-uuid',
          realm: REALM,
          ...state.storedRememberMe,
          ...(state.storedLoginTheme === undefined ? {} : { loginTheme: state.storedLoginTheme }),
        })
      }
      /**
       * Chaves do realm: o duplo guarda os provedores que existem e publica no JWKS só o que eles
       * gerariam — um JWKS fixo deixaria o teste cego para "padrão EdDSA sem chave Ed25519".
       */
      if (pathname === `/admin/realms/${REALM}/components`) {
        if (request.method === 'POST') {
          const body = (await request.json()) as SigningWrite
          signingWrites.push(body)
          if (body.providerId !== undefined && input.signing?.ignoreKeyCreation !== true) {
            state.keyProviders.push(body.providerId)
          }
          return new Response(null, { status: 201 })
        }
        if (request.method === 'DELETE') {
          signingWrites.push({ deleted: true })
          return new Response(null, { status: 204 })
        }
        return Response.json(
          state.keyProviders.map((providerId, index) => ({ id: `key-${index}`, providerId })),
        )
      }
      if (pathname === `/realms/${REALM}/protocol/openid-connect/certs`) {
        const keys = state.keyProviders.map((providerId) =>
          providerId === 'eddsa-generated'
            ? { alg: 'EdDSA', crv: 'Ed25519', kid: 'ed', kty: 'OKP', use: 'sig', x: 'AA' }
            : { alg: 'RS256', e: 'AQAB', kid: 'rsa', kty: 'RSA', n: 'AA', use: 'sig' },
        )
        return Response.json({ keys })
      }
      if (request.method === 'DELETE') {
        signingWrites.push({ deleted: true })
        return new Response(null, { status: 204 })
      }
      if (pathname.endsWith('/protocol/openid-connect/auth')) {
        /**
         * O `account-console` exige PKCE: sem `code_challenge` o Keycloak devolve 302 para a página
         * de erro e nenhuma tela de login é renderizada. O smoke passava por ali achando que o tema
         * estava ausente — falso negativo que reprovaria todo deploy.
         */
        if (new URL(request.url).searchParams.get('code_challenge') === null) {
          return new Response(null, {
            headers: { location: '/realms/transportada/account/?error=invalid_request' },
            status: 302,
          })
        }
        const themePath =
          state.loginThemeInHtml === undefined
            ? ''
            : `<link href="/resources/abc/login/${state.loginThemeInHtml}/css/login.css">`
        return new Response(`<html><head>${themePath}</head></html>`, {
          headers: { 'content-type': 'text/html' },
        })
      }
      /**
       * O passo dos callbacks é **união com o que já está cadastrado**, então o duplo guarda estado:
       * um duplo que respondesse lista vazia sempre deixaria o teste cego para a única coisa que
       * pode dar errado ali — apagar o que o painel tem e o arquivo não declara.
       */
      if (pathname === `/admin/realms/${REALM}/clients`) {
        return Response.json([{ id: 'spa-uuid', ...state.spaClient }])
      }
      if (pathname === `/admin/realms/${REALM}/clients/spa-uuid` && request.method === 'PUT') {
        const body = (await request.json()) as {
          readonly attributes?: Readonly<Record<string, string>>
          readonly redirectUris: readonly string[]
          readonly webOrigins: readonly string[]
        }
        const attributes = body.attributes ?? {}
        clientWrites.push({
          attributes,
          redirectUris: body.redirectUris,
          webOrigins: body.webOrigins,
        })
        state.spaClient = {
          attributes,
          redirectUris: body.redirectUris,
          webOrigins: body.webOrigins,
        }
        return new Response(null, { status: 204 })
      }
      return new Response('não encontrado', { status: 404 })
    },
  })

  return {
    baseUrl: `http://127.0.0.1:${server.port}`,
    clientWrites,
    get loginThemeInHtml() {
      return state.loginThemeInHtml
    },
    stop: async () => {
      await server.stop(true)
    },
    rememberMeWrites,
    signingWrites,
    usernameWrites,
    get storedLoginTheme() {
      return state.storedLoginTheme
    },
    writes,
  }
}

type RunResult = {
  readonly exitCode: number
  readonly clientWrites: {
    readonly attributes: Readonly<Record<string, string>>
    readonly redirectUris: readonly string[]
    readonly webOrigins: readonly string[]
  }[]
  readonly output: string
  readonly rememberMeWrites: readonly RememberMeSettings[]
  readonly signingWrites: readonly SigningWrite[]
  readonly usernameWrites: readonly boolean[]
  readonly writes: readonly string[]
}

async function runReconcile(input: {
  readonly discoveryFailuresBeforeReady?: number
  readonly readyTimeoutSeconds?: number
  readonly storedEditUsernameAllowed?: boolean
  readonly storedRememberMe?: RememberMeSettings
  readonly loginThemeInHtml: string | undefined
  /** Variáveis do serviço keycloak que o `railway variables` não devolve. */
  readonly omittedVariables?: readonly string[]
  readonly spaClient?: {
    readonly attributes?: Readonly<Record<string, string>>
    readonly redirectUris: readonly string[]
    readonly webOrigins: readonly string[]
  }
  readonly storedLoginTheme: string | undefined
  readonly signing?: SigningSettings
  readonly targetEnvironment?: string
  /** Declaração própria de algoritmo por ambiente, no lugar de `realm/signature-algorithm.json`. */
  readonly signatureAlgorithms?: Readonly<Record<string, string>>
}): Promise<RunResult> {
  const keycloak = startFakeKeycloak(input)
  const home = await mkdtemp(join(tmpdir(), 'keycloak-reconcile-'))
  const binaryDirectory = join(home, 'bin')
  await mkdir(binaryDirectory)
  const stubPath = join(binaryDirectory, 'railway')
  await writeFile(stubPath, buildRailwayStub(keycloak.baseUrl, input.omittedVariables))
  await chmod(stubPath, 0o755)
  const signatureAlgorithmFile = join(home, 'signature-algorithm.json')
  if (input.signatureAlgorithms !== undefined) {
    await writeFile(signatureAlgorithmFile, JSON.stringify(input.signatureAlgorithms))
  }

  const spawned = Bun.spawn({
    cmd: ['bash', Bun.fileURLToPath(RECONCILE_SCRIPT)],
    cwd: home,
    env: {
      HOME: home,
      PATH: `${binaryDirectory}:${Bun.env.PATH ?? ''}`,
      TARGET_ENVIRONMENT: input.targetEnvironment ?? 'staging',
      ...(input.signatureAlgorithms === undefined
        ? {}
        : { KEYCLOAK_SIGNATURE_ALGORITHM_FILE: signatureAlgorithmFile }),
      KEYCLOAK_READY_INTERVAL_SECONDS: '1',
      KEYCLOAK_READY_TIMEOUT_SECONDS: String(input.readyTimeoutSeconds ?? 30),
    },
    stderr: 'pipe',
    stdout: 'pipe',
  })

  const [exitCode, stdout, stderr] = await Promise.all([
    spawned.exited,
    new Response(spawned.stdout).text(),
    new Response(spawned.stderr).text(),
  ])
  const writes = [...keycloak.writes]
  const usernameWrites = [...keycloak.usernameWrites]
  const rememberMeWrites = [...keycloak.rememberMeWrites]
  const signingWrites = [...keycloak.signingWrites]
  await keycloak.stop()
  await rm(home, { force: true, recursive: true })

  return {
    clientWrites: keycloak.clientWrites,
    exitCode,
    output: `${stdout}${stderr}`,
    rememberMeWrites,
    signingWrites,
    usernameWrites,
    writes,
  }
}

/** O mesmo cálculo do script: cada origem declarada vira dois valores de pós-logout, separador `##`. */
function buildWantedPostLogoutRedirectUris(webOrigins: readonly string[]): readonly string[] {
  return webOrigins.flatMap((origin) => [`${origin}/*`, origin])
}

/**
 * `--import-realm` **ignora realm já existente**: nada do `realm.json` alcança um realm criado.
 * Foi assim que `"loginTheme": "transportada"` ficou no repositório enquanto os dois ambientes
 * serviam `keycloak.v2` — arquivo aprovado em review, deploy verde, realm intacto. Este contrato
 * cobra que a configuração de realm seja aplicada de verdade e conferida no ar.
 */
describe('contrato de reconciliação do realm', () => {
  /** Spec 354 T5.2 B7: origem do realm.json sem variável no serviço reprova o release antes de qualquer escrita. */
  test('variável de origem do realm.json ausente ou vazia reprova o deploy', async () => {
    const realm = await Bun.file(REALM_PATH).text()
    const placeholders = [...new Set(realm.match(/\$\{KEYCLOAK_[A-Z_]*ORIGIN\}/gu) ?? [])]
    expect(placeholders.map((placeholder) => placeholder.slice(2, -1)).sort()).toEqual(
      Object.keys(REALM_ORIGIN_VARIABLES).sort(),
    )

    for (const name of Object.keys(REALM_ORIGIN_VARIABLES)) {
      const result = await runReconcile({
        loginThemeInHtml: LOGIN_THEME,
        omittedVariables: [name],
        storedLoginTheme: LOGIN_THEME,
      })

      expect(`${name}:${result.exitCode === 0}`).toBe(`${name}:false`)
      expect(result.output).toContain(`sem a variável de origem do realm.json: ${name}`)
      expect(result.writes).toEqual([])
    }
  })

  /**
   * 28/10/2026: o Railway marcou o deploy do Keycloak como `SUCCESS` e o reconcile pediu o token na hora,
   * com o serviço ainda subindo — 502, API sem deploy. O passo espera o discovery do realm responder.
   */
  test('Keycloak ainda subindo: espera responder e reconcilia', async () => {
    const result = await runReconcile({
      discoveryFailuresBeforeReady: 2,
      loginThemeInHtml: LOGIN_THEME,
      storedLoginTheme: undefined,
    })

    expect(result.output).toContain('keycloak ainda não responde')
    expect(result.writes).toEqual([LOGIN_THEME])
    expect(result.exitCode).toBe(0)
  })

  test('Keycloak que não sobe no prazo reprova com uma mensagem que diz o motivo', async () => {
    const result = await runReconcile({
      discoveryFailuresBeforeReady: Number.POSITIVE_INFINITY,
      loginThemeInHtml: LOGIN_THEME,
      readyTimeoutSeconds: 2,
      storedLoginTheme: undefined,
    })

    expect(result.exitCode).not.toBe(0)
    expect(result.output).toContain('não respondeu ao discovery do realm')
    expect(result.writes).toEqual([])
  })

  /** O que o arquivo declara passa a valer no realm, em vez de ficar sendo um desejo. */
  test('realm sem tema recebe o nosso e o deploy segue', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedLoginTheme: undefined,
    })

    expect(result.writes).toEqual([LOGIN_THEME])
    expect(result.exitCode).toBe(0)
  })

  /** Reconciliar roda em todo deploy de identidade: escrever à toa é ruído no log de auditoria. */
  test('realm já reconciliado não é escrito de novo', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.writes).toEqual([])
    expect(result.exitCode).toBe(0)
  })

  /**
   * O defeito que motivou o passo: o portal do contratante subiu e o Keycloak recusou com
   * `Invalid parameter: redirect_uri`, porque o callback dele nunca foi cadastrado — `redirectUris`
   * não era gerenciado por lugar nenhum.
   */
  test('callback declarado que falta no client é acrescentado', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      spaClient: { redirectUris: [], webOrigins: [] },
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.exitCode).toBe(0)
    expect(result.clientWrites).toHaveLength(1)
    expect(result.clientWrites[0]?.redirectUris).toContain(
      'https://cliente.staging.fernandes-transportadora.com.br/auth/callback',
    )
  })

  /**
   * **A guarda que impede este passo de virar o próximo incidente.** Enforcar o conjunto exato
   * derrubaria o login de produção no primeiro deploy em que o arquivo esquecesse um callback que
   * só existe no painel — e quem descobre isso é o cliente, na tela de entrar.
   */
  test('callback que só existe no painel sobrevive à reconciliação', async () => {
    const soleInPanel = 'https://cadastrado-a-mao.example/auth/callback'
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      spaClient: { redirectUris: [soleInPanel], webOrigins: [] },
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.exitCode).toBe(0)
    expect(result.clientWrites[0]?.redirectUris).toContain(soleInPanel)
  })

  /** Reconciliar roda em todo deploy: escrever à toa é ruído no log de auditoria. */
  test('client já com os callbacks não é escrito de novo', async () => {
    const declared = (await Bun.file(
      new URL('../../../../realm/spa-redirect-uris.json', import.meta.url).pathname,
    ).json()) as Record<string, Record<string, { redirectUris: string[]; webOrigins: string[] }>>
    const wanted = declared.staging?.['transportada-spa']

    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      spaClient: {
        attributes: {
          'pkce.code.challenge.method': 'S256',
          'post.logout.redirect.uris': buildWantedPostLogoutRedirectUris(
            wanted?.webOrigins ?? [],
          ).join('##'),
        },
        redirectUris: wanted?.redirectUris ?? [],
        webOrigins: wanted?.webOrigins ?? [],
      },
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.exitCode).toBe(0)
    expect(result.clientWrites).toEqual([])
  })

  /** O `PUT` regrava o objeto inteiro: sem preservar `pkce.code.challenge.method`, o Keycloak aceita
   * sem erro e o client fica público sem PKCE (ADR-0075 §2). */
  test('o corpo do PUT preserva pkce.code.challenge.method', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      spaClient: { redirectUris: [], webOrigins: [] },
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.exitCode).toBe(0)
    expect(result.clientWrites[0]?.attributes['pkce.code.challenge.method']).toBe('S256')
  })

  /**
   * A reconciliação passa a unir também `post.logout.redirect.uris` — hoje só o script manual unia
   * (ADR-0075 §2). Cada origem declarada em `spa-redirect-uris.json` vira `<origem>/*` e `<origem>`.
   */
  test('o corpo do PUT contém o pós-logout novo', async () => {
    const declared = (await Bun.file(
      new URL('../../../../realm/spa-redirect-uris.json', import.meta.url).pathname,
    ).json()) as Record<string, Record<string, { redirectUris: string[]; webOrigins: string[] }>>
    const wanted = declared.staging?.['transportada-spa']

    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      spaClient: { redirectUris: [], webOrigins: [] },
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.exitCode).toBe(0)
    const postLogout = result.clientWrites[0]?.attributes['post.logout.redirect.uris'] ?? ''
    for (const uri of buildWantedPostLogoutRedirectUris(wanted?.webOrigins ?? [])) {
      expect(postLogout).toContain(uri)
    }
  })

  /**
   * A mesma regra do redirect URI vale para o pós-logout: acrescenta, nunca remove. Um pós-logout
   * cadastrado só à mão (fora deste arquivo) sobrevive à reconciliação.
   */
  test('o pós-logout que já existia continua', async () => {
    const soleInPanel = 'https://cadastrado-a-mao.example/auth/callback'
    const existingOrigin = 'https://cadastrado-a-mao.example'
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      spaClient: {
        attributes: {
          'pkce.code.challenge.method': 'S256',
          'post.logout.redirect.uris': `${existingOrigin}/*##${existingOrigin}`,
        },
        redirectUris: [soleInPanel],
        webOrigins: [],
      },
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.exitCode).toBe(0)
    const postLogout = result.clientWrites[0]?.attributes['post.logout.redirect.uris'] ?? ''
    expect(postLogout).toContain(`${existingOrigin}/*`)
    expect(postLogout).toContain(existingOrigin)
  })

  /**
   * A verificação depois do `PUT` não confia só no `204`: ela relê o client e confere o pós-logout
   * **e** `pkce.code.challenge.method`. Um client que já chegou sem PKCE (mudado à mão no painel)
   * precisa derrubar o deploy, não passar em silêncio.
   */
  test('a verificação depois do PUT reprova quando pkce não é S256', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      spaClient: {
        attributes: { 'post.logout.redirect.uris': '' },
        redirectUris: [],
        webOrigins: [],
      },
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.exitCode).not.toBe(0)
    expect(result.output).toContain('pkce.code.challenge.method')
  })

  /**
   * O caso que não pode passar: o realm aponta para um tema que a imagem não tem. O Keycloak cai no
   * tema padrão sem reclamar de nada, e o login do cliente fica errado em silêncio.
   */
  test('página de login servindo outro tema reprova o deploy', async () => {
    const result = await runReconcile({
      loginThemeInHtml: 'keycloak.v2',
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.output).toContain('keycloak.v2')
    expect(result.exitCode).not.toBe(0)
  })

  /** Instalação nova nasce certa: o service account precisa poder escrever configuração de realm. */
  test('o service account administrativo pode reconciliar realm', async () => {
    const realm = (await Bun.file(REALM_PATH).json()) as {
      readonly users: readonly {
        readonly clientRoles?: { readonly 'realm-management'?: readonly string[] }
        readonly serviceAccountClientId?: string
      }[]
    }
    const account = realm.users.find((user) => user.serviceAccountClientId === 'transportada-admin')

    expect(account?.clientRoles?.['realm-management']).toContain('manage-realm')
  })

  /** Reconciliar depois de publicar: antes, o tema novo ainda não está na imagem. */
  test('o pipeline reconcilia o realm depois do deploy de identidade', async () => {
    const workflow = await Bun.file(DEPLOY_WORKFLOW_PATH).text()
    const identityStep = workflow.indexOf('railway-deploy.sh deploy keycloak')
    const reconcileStep = workflow.indexOf('keycloak-reconcile.sh')

    expect(reconcileStep).toBeGreaterThan(identityStep)
  })
})

/**
 * A troca de login no painel depende de `editUsernameAllowed`, e ele é **desligado por padrão** no
 * Keycloak. Declarar no `realm.json` não alcança realm que já existe — o mesmo buraco do tema —, e
 * sem este passo o operador só descobre ao salvar, com o erro vindo do Admin API.
 */
describe('contrato de reconciliação — troca de login', () => {
  test('realm com a troca desligada é ligado, e o deploy segue', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedEditUsernameAllowed: false,
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.usernameWrites).toEqual([true])
    expect(result.exitCode).toBe(0)
  })

  /** Escrever à toa em todo deploy é ruído no log de auditoria, aqui como no tema. */
  test('realm já ligado não é escrito de novo', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedEditUsernameAllowed: true,
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.usernameWrites).toEqual([])
  })

  /** Os dois ajustes são independentes: ligar um não pode apagar o outro no mesmo PUT. */
  test('ligar a troca de login não reescreve o tema', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedEditUsernameAllowed: false,
      storedLoginTheme: LOGIN_THEME,
    })

    expect(result.writes).toEqual([])
  })
})

/**
 * O "Continuar conectado" da tela de senha só aparece com `rememberMe` ligado no realm, e ele vem
 * desligado. Os dois prazos vão junto: zerados, o Keycloak usa os da sessão comum, e a sessão
 * "lembrada" morreria nos mesmos 30 minutos de inatividade — o botão marcado e nada lembrado.
 */
describe('contrato de reconciliação — continuar conectado', () => {
  async function readDeclaredRememberMe(): Promise<RememberMeSettings> {
    const realm = (await Bun.file(REALM_PATH).json()) as RememberMeSettings
    return {
      rememberMe: realm.rememberMe,
      ssoSessionIdleTimeout: realm.ssoSessionIdleTimeout,
      ssoSessionMaxLifespan: realm.ssoSessionMaxLifespan,
      ssoSessionIdleTimeoutRememberMe: realm.ssoSessionIdleTimeoutRememberMe,
      ssoSessionMaxLifespanRememberMe: realm.ssoSessionMaxLifespanRememberMe,
    }
  }

  test('o realm declara a opção ligada, com prazos próprios', async () => {
    const declared = await readDeclaredRememberMe()

    expect(declared.rememberMe).toBe(true)
    /** Mais que os 30 min do padrão: sessão que morre parada derrubou o painel em 10/11/2026. */
    expect(declared.ssoSessionIdleTimeout).toBeGreaterThan(1800)
    expect(declared.ssoSessionMaxLifespan).toBeGreaterThanOrEqual(declared.ssoSessionIdleTimeout)
    expect(declared.ssoSessionIdleTimeoutRememberMe).toBeGreaterThan(0)
    expect(declared.ssoSessionMaxLifespanRememberMe).toBeGreaterThanOrEqual(
      declared.ssoSessionIdleTimeoutRememberMe,
    )
  })

  test('realm com a opção desligada recebe o que o arquivo declara', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedLoginTheme: LOGIN_THEME,
      storedRememberMe: KEYCLOAK_DEFAULT_REMEMBER_ME,
    })

    expect(result.rememberMeWrites).toEqual([await readDeclaredRememberMe()])
    expect(result.writes).toEqual([])
    expect(result.usernameWrites).toEqual([])
    expect(result.exitCode).toBe(0)
  })

  test('realm já igual ao arquivo não é escrito de novo', async () => {
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedLoginTheme: LOGIN_THEME,
      storedRememberMe: await readDeclaredRememberMe(),
    })

    expect(result.rememberMeWrites).toEqual([])
  })

  /** Prazo mexido no painel conta como divergência: o arquivo é quem decide quanto tempo dura. */
  test('prazo divergente do arquivo é regravado', async () => {
    const declared = await readDeclaredRememberMe()
    const result = await runReconcile({
      loginThemeInHtml: LOGIN_THEME,
      storedLoginTheme: LOGIN_THEME,
      storedRememberMe: { ...declared, ssoSessionMaxLifespanRememberMe: 60 },
    })

    expect(result.rememberMeWrites).toEqual([declared])
  })
})

/**
 * ⚠️ `--import-realm` lê **tudo** que houver em `data/import` como `RealmRepresentation`, e recusa
 * campo desconhecido. Montar o diretório `realm/` inteiro fez o Keycloak morrer no boot com
 * `Unrecognized field "_comment"` — vindo de `spa-redirect-uris.json`, que não é realm —, e com ele
 * caíram `make up`, o gate e **quatro deploys seguidos**, incluindo um commit só de documentação.
 *
 * O sintoma não apontava a causa: o compose dizia apenas `keycloak-1 exited (1)`.
 */
describe('o diretório de import do Keycloak só recebe realm', () => {
  test('monta o arquivo do realm, nunca a pasta que também guarda outra coisa', async () => {
    const compose = await Bun.file(new URL('../../../../compose.yaml', import.meta.url)).text()

    expect(compose).not.toInclude('./realm:/opt/keycloak/data/import')
    expect(compose).toInclude(
      './realm/transportada-local-realm.json:/opt/keycloak/data/import/transportada-local-realm.json',
    )
  })
})

const SIGNATURE_ALGORITHM_PATH = new URL(
  '../../../../realm/signature-algorithm.json',
  import.meta.url,
)

/**
 * Spec 347: o access token passa de RS256 para EdDSA (Ed25519), ambiente por ambiente. A troca é
 * aditiva — a chave RSA fica no JWKS para os tokens já emitidos — e conferida no ar, porque padrão
 * EdDSA sem chave Ed25519 ativa deixa o Keycloak sem como emitir token: ninguém entra.
 */
describe('contrato de reconciliação — assinatura EdDSA', () => {
  const reconciledRealm = { loginThemeInHtml: LOGIN_THEME, storedLoginTheme: LOGIN_THEME }

  /** Produção trocou em 01/12/2026 com aprovação do Anderson, depois de a API com EdDSA estar no ar (#1017). */
  test('os dois ambientes assinam com EdDSA', async () => {
    const declared = (await Bun.file(SIGNATURE_ALGORITHM_PATH).json()) as Record<string, unknown>

    expect(declared.production).toBe('EdDSA')
    expect(declared.staging).toBe('EdDSA')
  })

  test('staging sem a chave Ed25519: cria a chave acima da RSA e troca o padrão', async () => {
    const result = await runReconcile(reconciledRealm)

    expect(result.exitCode).toBe(0)
    expect(result.signingWrites).toEqual([
      {
        config: {
          active: ['true'],
          eddsaEllipticCurveKey: ['Ed25519'],
          enabled: ['true'],
          priority: ['200'],
        },
        name: 'eddsa-generated',
        parentId: 'realm-uuid',
        providerId: 'eddsa-generated',
        providerType: 'org.keycloak.keys.KeyProvider',
      } as SigningWrite,
      { defaultSignatureAlgorithm: 'EdDSA' },
    ])
    expect(result.output).toContain('assina com EdDSA')
  })

  test('staging já em EdDSA não escreve nada', async () => {
    const result = await runReconcile({
      ...reconciledRealm,
      signing: {
        defaultSignatureAlgorithm: 'EdDSA',
        keyProviders: ['rsa-generated', 'eddsa-generated'],
      },
    })

    expect(result.exitCode).toBe(0)
    expect(result.signingWrites).toEqual([])
  })

  test('a chave RSA nunca é removida pelo deploy', async () => {
    const result = await runReconcile(reconciledRealm)

    expect(result.signingWrites.filter((write) => write.deleted === true)).toEqual([])
    expect(result.output).not.toContain('não publica mais chave RSA')
  })

  test('ambiente em RS256 não cria chave nem troca o padrão', async () => {
    const result = await runReconcile({
      ...reconciledRealm,
      signatureAlgorithms: { staging: 'RS256' },
    })

    expect(result.exitCode).toBe(0)
    expect(result.signingWrites).toEqual([])
    expect(result.output).toContain('assina com RS256')
  })

  test('voltar para RS256 regrava o padrão e mantém a chave Ed25519', async () => {
    const result = await runReconcile({
      ...reconciledRealm,
      signing: {
        defaultSignatureAlgorithm: 'EdDSA',
        keyProviders: ['rsa-generated', 'eddsa-generated'],
      },
      signatureAlgorithms: { staging: 'RS256' },
    })

    expect(result.exitCode).toBe(0)
    expect(result.signingWrites).toEqual([{ defaultSignatureAlgorithm: 'RS256' }])
  })

  test('Keycloak que aceita o PUT e não grava o padrão reprova o deploy', async () => {
    const result = await runReconcile({
      ...reconciledRealm,
      signing: { ignoreAlgorithmWrites: true },
    })

    expect(result.exitCode).not.toBe(0)
    expect(result.output).toContain("ficou com defaultSignatureAlgorithm 'RS256', não 'EdDSA'")
  })

  test('chave Ed25519 que não aparece no JWKS reprova o deploy', async () => {
    const result = await runReconcile({ ...reconciledRealm, signing: { ignoreKeyCreation: true } })

    expect(result.exitCode).not.toBe(0)
    expect(result.output).toContain('não publica chave Ed25519')
  })

  test('ambiente sem algoritmo declarado reprova antes de escrever', async () => {
    const result = await runReconcile({ ...reconciledRealm, targetEnvironment: 'homologacao' })

    expect(result.exitCode).not.toBe(0)
    expect(result.output).toContain('só RS256 ou EdDSA')
    expect(result.signingWrites).toEqual([])
  })
})

/**
 * Spec 354 D4: os três fronts entram pelo domínio próprio do Keycloak, e o emissor do token muda com
 * ele. Painel, portal e motorista, o `KC_HOSTNAME` e o emissor da API têm de apontar para o **mesmo**
 * endereço: um front no endereço antigo recebe token que a API recusa (401 em tudo, runbook § 5.25).
 * Por isso os cinco valores são literais no `railway.ts`, por ambiente, e não `preserve()` soltos no
 * painel — onde cada um pode ficar para trás sem que nada reprove.
 */
const RAILWAY_CODE_PATH = new URL('../../../../.railway/railway.ts', import.meta.url).pathname
const DOMAIN_VARIABLES_SCRIPT = new URL(
  '../../../../scripts/railway-domain-variables.py',
  import.meta.url,
).pathname
const SPA_CLIENT_ID = 'transportada-spa'
const LOGIN_FRONTS = ['transportada-frontend', 'client', 'driver'] as const
const PANEL_KEYCLOAK_URL_REFERENCE = '${{transportada-frontend.VITE_KEYCLOAK_URL}}'
const FRONT_ORIGIN_PLACEHOLDERS = [
  '${KEYCLOAK_FRONTEND_ORIGIN}',
  '${KEYCLOAK_CLIENT_ORIGIN}',
  '${KEYCLOAK_DRIVER_ORIGIN}',
] as const
/** Ambientes que ainda entram pelo `*.up.railway.app`. Produção sai daqui só na T1.10, com aprovação. */
const PENDING_OWN_AUTH_DOMAIN: ReadonlySet<string> = new Set(['production'])

type RailwayVariable = { readonly type: string; readonly value?: string }
type RailwayResource = {
  readonly address: string
  readonly networking?: { readonly customDomains?: Readonly<Record<string, unknown>> }
  readonly variables?: Readonly<Record<string, RailwayVariable>>
}

async function evaluateRailway(environment: string): Promise<readonly RailwayResource[]> {
  const module = (await import(RAILWAY_CODE_PATH)) as {
    readonly default: (context: { readonly environment: string }) => {
      readonly resources: readonly RailwayResource[]
    }
  }
  return module.default({ environment }).resources
}

function literalOf(resources: readonly RailwayResource[], service: string, name: string): string {
  const variable = resources.find((resource) => resource.address === `service.${service}`)
    ?.variables?.[name]
  expect(`${service}.${name}=${variable?.type}`).toBe(`${service}.${name}=literal`)
  return variable?.value ?? ''
}

describe('o login entra pelo mesmo endereço do Keycloak nos três fronts (spec 354 D4)', () => {
  test('o realm de instalação nova aceita a volta e o logout de painel, portal e motorista', async () => {
    const realm = (await Bun.file(REALM_PATH).json()) as {
      readonly clients: readonly {
        readonly attributes?: Readonly<Record<string, string>>
        readonly clientId: string
        readonly redirectUris?: readonly string[]
        readonly webOrigins?: readonly string[]
      }[]
    }
    const spa = realm.clients.find((client) => client.clientId === SPA_CLIENT_ID)
    const postLogout = (spa?.attributes?.['post.logout.redirect.uris'] ?? '').split('##')

    for (const origin of FRONT_ORIGIN_PLACEHOLDERS) {
      expect(spa?.redirectUris).toContain(`${origin}/auth/callback`)
      expect(spa?.webOrigins).toContain(origin)
      expect(postLogout).toContain(`${origin}/*`)
      expect(postLogout).toContain(origin)
    }
  })

  /** Placeholder sem variável no serviço chega ao realm como texto literal e o login recusa a origem. */
  test('toda origem do realm é variável declarada no serviço keycloak', async () => {
    const realm = await Bun.file(REALM_PATH).text()
    const placeholders = [...new Set(realm.match(/\$\{KEYCLOAK_[A-Z_]*ORIGIN\}/gu) ?? [])]

    for (const environment of ['staging', 'production']) {
      const keycloak = (await evaluateRailway(environment)).find(
        (resource) => resource.address === 'service.keycloak',
      )
      for (const placeholder of placeholders) {
        const name = placeholder.slice(2, -1)
        expect(`${environment}:${name}=${name in (keycloak?.variables ?? {})}`).toBe(
          `${environment}:${name}=true`,
        )
      }
    }
  })

  test('fronts, hostname do Keycloak e emissor da API concordam em cada ambiente', async () => {
    for (const environment of ['staging', 'production']) {
      const resources = await evaluateRailway(environment)
      const hostname = literalOf(resources, 'keycloak', 'KC_HOSTNAME')

      for (const front of LOGIN_FRONTS) {
        // Referência ao painel conta como o mesmo endereço: o painel é conferido na mesma volta.
        const value = literalOf(resources, front, 'VITE_KEYCLOAK_URL').replace(
          PANEL_KEYCLOAK_URL_REFERENCE,
          literalOf(resources, 'transportada-frontend', 'VITE_KEYCLOAK_URL'),
        )
        expect(`${environment}:${front}=${value}`).toBe(`${environment}:${front}=${hostname}`)
      }
      expect(literalOf(resources, 'api', 'KEYCLOAK_ISSUER')).toBe(`${hostname}/realms/${REALM}`)
      expect(literalOf(resources, 'api', 'KEYCLOAK_JWKS_URI')).toBe(
        `${hostname}/realms/${REALM}/protocol/openid-connect/certs`,
      )
    }
  })

  test('staging entra pelo domínio próprio declarado no serviço keycloak', async () => {
    for (const environment of ['staging', 'production']) {
      if (PENDING_OWN_AUTH_DOMAIN.has(environment)) continue
      const resources = await evaluateRailway(environment)
      const domains = Object.keys(
        resources.find((resource) => resource.address === 'service.keycloak')?.networking
          ?.customDomains ?? {},
      )

      expect(domains).toHaveLength(1)
      expect(literalOf(resources, 'keycloak', 'KC_HOSTNAME')).toBe(`https://${domains[0]}`)
    }
  })

  /**
   * O script das variáveis de domínio cuidava só do painel: rodado na virada, deixaria portal e
   * motorista no endereço antigo e, pior, gravaria `FRONTEND_ORIGIN` com uma origem só, derrubando o
   * CORS de todas as outras.
   */
  test('o script das variáveis de domínio cobre portal e motorista, e só acrescenta origem', () => {
    const run = Bun.spawnSync([
      'python3',
      '-I',
      '-B',
      '-c',
      [
        'import importlib.util, json, sys',
        `spec = importlib.util.spec_from_file_location('domain_variables', ${JSON.stringify(DOMAIN_VARIABLES_SCRIPT)})`,
        'module = importlib.util.module_from_spec(spec)',
        'spec.loader.exec_module(module)',
        "current = 'https://antiga.example,https://app.staging.' + module.ZONE",
        "print(json.dumps({'wanted': module.desired('staging'), 'origins': module.merged_origins(current, 'staging')}))",
      ].join('\n'),
    ])
    expect(run.stderr.toString()).toBe('')
    const output = JSON.parse(run.stdout.toString()) as {
      readonly origins: string
      readonly wanted: Readonly<Record<string, Readonly<Record<string, string>>>>
    }
    const auth = output.wanted.keycloak?.KC_HOSTNAME ?? ''
    const origins = output.origins.split(',')

    for (const front of ['frontend', 'client', 'driver']) {
      expect(`${front}=${output.wanted[front]?.VITE_KEYCLOAK_URL}`).toBe(`${front}=${auth}`)
    }
    for (const name of [
      'KEYCLOAK_FRONTEND_ORIGIN',
      'KEYCLOAK_CLIENT_ORIGIN',
      'KEYCLOAK_DRIVER_ORIGIN',
    ]) {
      expect(origins).toContain(output.wanted.keycloak?.[name] ?? `${name} ausente`)
    }
    expect(origins).toContain(auth)
    expect(origins).toContain('https://antiga.example')
    expect(output.wanted.api?.FRONTEND_ORIGIN).toBeUndefined()
  })
})
