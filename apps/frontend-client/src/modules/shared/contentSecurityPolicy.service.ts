/**
 * A diretiva é composta no **build**, não no runtime: a origem da API e a do Keycloak chegam por
 * `VITE_*`, que o Vite inlina no bundle e que não existem no contêiner que serve o `dist`. O plugin
 * do Vite grava o resultado ao lado do bundle e o `server.ts` o lê no boot, fail-closed.
 *
 * ⚠️ Este arquivo é **cópia por valor** do equivalente em `frontend-transportada` — as duas apps não
 * importam código uma da outra. A diferença não é acidental e é o ponto da separação (ADR-0050 §1):
 * **o portal do cliente não tem destino externo nenhum.** O painel tem quatro (BrasilAPI, Photon,
 * IBGE); aqui o `connect-src` é a própria origem, a API, o Keycloak e — desde a spec 183, para o
 * anexo da conversa — o bucket da própria instalação — e, desde a spec 348, a origem do mapa
 * próprio do produto (`map-tiles`, o mesmo PMTiles do painel), e ponto. O cliente não busca CEP,
 * não busca rua e não carrega mapa de terceiro: as ruas vêm do nosso serviço, nunca de provedor de
 * tile (ADR-0050 §5, atualizada em 01/12/2026).
 */

const SELF = "'self'"
const NONE = "'none'"
const UNSAFE_INLINE = "'unsafe-inline'"

/** Nome do arquivo emitido no `dist`. O `server.ts` não importa daqui: ele é copiado sozinho. */
export const CONTENT_SECURITY_POLICY_FILE_NAME = 'content-security-policy.txt'

/**
 * **Vazia, e é o ponto.** Toda origem que entrasse aqui seria um terceiro sabendo que uma carga
 * daquele cliente está em trânsito. Se um dia alguma precisar entrar, entra nesta lista — nunca numa
 * segunda diretiva, que não soma (a primeira ocorrência vence).
 */
export const EXTERNAL_CONNECT_ORIGIN: readonly string[] = []

/**
 * Sentry (`transportada-web`): recebe só erro já limpo pelo `beforeSend` (`errorTracking.service.ts`),
 * que apaga usuário, pedido e todo número longo (CPF, CNPJ, telefone, chave de acesso). Emenda da
 * ADR-0050 (30/11/2026). Fica fora de `EXTERNAL_CONNECT_ORIGIN`, que segue vazia: o DSN é entregue em
 * tempo de execução e o bundle nunca nomeia esta origem.
 */
export const ERROR_TRACKING_CONNECT_ORIGIN = ['https://*.ingest.us.sentry.io'] as const

/**
 * Origem que o bundle nomeia sem nunca buscar — o link do rodapé e o botão de WhatsApp (spec 348 T5)
 * são navegação em aba nova, não `fetch`; a CSP não ganha origem por isso.
 */
export const NON_FETCH_ORIGIN = ['https://adatechnology.com.br', 'https://wa.me'] as const

/**
 * Provedores de tile, estilo e glifo que um mapa "pronto" puxaria por hábito. O mapa do portal vem
 * do nosso `map-tiles` (spec 348 D1); `VITE_MAP_TILES_URL` apontando para um destes derruba o build,
 * em vez de abrir a CSP a um terceiro que veria a região onde a carga do cliente está.
 */
export const THIRD_PARTY_MAP_HOSTS = [
  'arcgisonline.com',
  'basemaps.cartocdn.com',
  'cartocdn.com',
  'demotiles.maplibre.org',
  'maps.googleapis.com',
  'mapbox.com',
  'maptiler.com',
  'openstreetmap.fr',
  'openstreetmap.org',
  'protomaps.com',
  'stadiamaps.com',
  'thunderforest.com',
] as const

/** Origem do mapa próprio; recusa provedor de terceiro pelo host (o próprio ou subdomínio). */
function toMapTilesOrigin(value: string | undefined): string | undefined {
  const origin = toOrigin(value)
  if (origin === undefined) return undefined
  const { hostname } = new URL(origin)
  const thirdParty = THIRD_PARTY_MAP_HOSTS.find(
    (host) => hostname === host || hostname.endsWith(`.${host}`),
  )
  if (thirdParty !== undefined) {
    throw new Error(
      `VITE_MAP_TILES_URL aponta para provedor de mapa de terceiro (${thirdParty}); o portal só lê o map-tiles próprio (ADR-0050 §5).`,
    )
  }
  return origin
}

type ContentSecurityPolicyParams = {
  readonly allowsInlineScript: boolean
  readonly apiBaseUrl: string | undefined
  readonly keycloakUrl: string | undefined
  /**
   * Spec 164 T9: a foto da ocorrência sai por URL assinada do armazenamento, que **não** é a origem
   * do portal — com `img-src 'self'` sozinho a imagem é bloqueada pelo navegador e a tela mostra
   * foto quebrada sem nenhum erro de rede. Origem só; nada de `data:`/`blob:` genérico.
   */
  readonly storageBaseUrl?: string | undefined
  /**
   * Spec 348 T1 (ADR-0050 §5, 01/12/2026): o mapa de ruas do portal é o mesmo do painel — MapLibre
   * lendo **o nosso** PMTiles (`VITE_MAP_TILES_URL`, serviço `map-tiles` da Railway) por faixa de
   * bytes, com os glifos no mesmo domínio. Entra **só** em `connect-src`: o MapLibre busca telha e
   * glifo por `fetch`, e o worker dele é arquivo nosso (`worker-src 'self'`). Nada de `img-src`,
   * `frame-src` ou `worker-src` ganha a origem, e provedor de tile de terceiro não entra nunca.
   *
   * Ausente, nada entra — o portal continua na grade desenhada por nós (fallback da spec 348 D3).
   */
  readonly mapTilesUrl?: string | undefined
}

/**
 * Variável ausente não derruba o build: o job de qualidade do CI constrói sem `.env`, e um bundle
 * sem `VITE_API_URL` já morre no boot. Valor presente e impossível de ler, sim: aí `new URL` estoura.
 */
function toOrigin(value: string | undefined): string | undefined {
  const declared = value?.trim() ?? ''
  return declared === '' ? undefined : new URL(declared).origin
}

export function buildContentSecurityPolicy({
  allowsInlineScript,
  apiBaseUrl,
  keycloakUrl,
  mapTilesUrl,
  storageBaseUrl,
}: ContentSecurityPolicyParams): string {
  const configured = [
    toOrigin(apiBaseUrl),
    toOrigin(keycloakUrl),
    toMapTilesOrigin(mapTilesUrl),
  ].filter((origin): origin is string => origin !== undefined)
  const storageOrigin = toOrigin(storageBaseUrl)
  const storage = storageOrigin === undefined ? [] : [storageOrigin]
  /**
   * Spec 183 T702b (emenda à ADR-0073, 25/09/2026): o anexo da contratante sobe direto ao bucket da
   * própria instalação, pela URL assinada de PUT. O bucket não é terceiro — a lista externa segue
   * vazia —, e a URL só aceita aquele objeto e aquele tamanho por 15 minutos.
   */
  const connectSource = [
    SELF,
    ...[
      ...new Set([...configured, ...EXTERNAL_CONNECT_ORIGIN, ...ERROR_TRACKING_CONNECT_ORIGIN]),
      ...storage,
    ].sort(),
  ].join(' ')
  /** A tela de entrar mostra o logotipo da transportadora, servido pela rota pública da API (`<img>` não é `connect-src`). */
  const apiOrigin = toOrigin(apiBaseUrl)
  const imageSource = [SELF, ...(apiOrigin === undefined ? [] : [apiOrigin]), ...storage].join(' ')
  /** O áudio do anexo toca por `<audio>`, que é `media-src` (spec 183 T702b/T705). */
  const mediaSource = [SELF, ...storage].join(' ')
  const scriptSource = allowsInlineScript ? `${SELF} ${UNSAFE_INLINE}` : SELF

  return [
    `default-src ${SELF}`,
    `base-uri ${SELF}`,
    `connect-src ${connectSource}`,
    `font-src ${SELF} data:`,
    `form-action ${SELF}`,
    `frame-ancestors ${NONE}`,
    `frame-src ${NONE}`,
    `img-src ${imageSource}`,
    `manifest-src ${SELF}`,
    `media-src ${mediaSource}`,
    `object-src ${NONE}`,
    `script-src ${scriptSource}`,
    /**
     * `'unsafe-inline'` existe **só** em `style-src`, pelo atributo `style` do mapa (o SVG de hoje e
     * o canvas do MapLibre da spec 348) — `style-src-attr`
     * é ignorado pelo Safari < 15.4, e o portal é aberto no celular do cliente antes de qualquer
     * outro lugar.
     */
    `style-src ${SELF} ${UNSAFE_INLINE}`,
    `worker-src ${SELF}`,
  ].join('; ')
}
