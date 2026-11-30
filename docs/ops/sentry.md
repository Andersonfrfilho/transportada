# Sentry (rastreio de erro)

Organização `ada-tech`, time `andersonfrfilho`. **Nenhum valor de DSN mora neste repositório** — só os nomes.

| Projeto Sentry     | Plataforma         | Quem envia                                          |
| ------------------ | ------------------ | --------------------------------------------------- |
| `transportada-api` | `bun`              | `api`, `worker` e `cron` (mesmo DSN, mesmo projeto) |
| `transportada-web` | `javascript-react` | os fronts (painel, cliente, motorista, landing)     |

O ambiente do evento (`environment`) separa staging de produção dentro do mesmo projeto.

## Variáveis (Railway, projeto `transportada`)

| Serviço          | Variável             | Valor em staging / produção                             |
| ---------------- | -------------------- | ------------------------------------------------------- |
| `api`            | `SENTRY_DSN`         | DSN do `transportada-api` (valor direto, nunca no repo) |
| `api`            | `SENTRY_ENVIRONMENT` | `staging` / `production`                                |
| `worker`, `cron` | `SENTRY_DSN`         | referência `${{api.SENTRY_DSN}}`                        |
| `worker`, `cron` | `SENTRY_ENVIRONMENT` | referência `${{api.SENTRY_ENVIRONMENT}}`                |

Sem `SENTRY_DSN` o rastreio é no-op (ambiente local e teste não falam com o Sentry). `SENTRY_ENVIRONMENT`
vazio cai em `APP_ENV`. As quatro variáveis estão declaradas como `preserve()` em `.railway/railway.ts`
— sem isso o `railway config apply` as apagaria.

## O que nunca sai (security.md §1)

O `beforeSend` de `api`, `worker` e `cron` (`src/observability/sentry.service.ts`):

- remove `user` inteiro e, do `request`, tudo menos método e caminho (sem corpo, cookies, cabeçalhos,
  query string nem fragmento);
- passa o evento todo pelo redator do logger (mensagem, exceção, extras e breadcrumbs);
- apaga os parâmetros de consulta de `DrizzleQueryError`;
- `sendDefaultPii: false` e `tracesSampleRate: 0`.

Erro de domínio (`ApiError`, 4xx) **não** é capturado: só 5xx, indisponibilidade de banco/storage e
exceção inesperada chegam ao Sentry. Contrato: `test/observability/sentry.contract.ts` de cada app.

## Conferir que está ligado

`scripts/ops/sentry-erro-de-teste.sh <staging|production> [api|worker|cron]` dispara um erro de teste
com o DSN e o ambiente do próprio serviço. O evento aparece em `transportada-api` com a tag
`environment` certa.

## Fronts (painel, motorista, portal do cliente, landing)

O DSN **não é compilado** (`VITE_*` entra no bundle). O `server.ts` de cada front responde
`/runtime-config.js` com `SENTRY_DSN` e `SENTRY_ENVIRONMENT` do serviço; `index.html` o carrega antes do
bundle e `src/modules/shared/errorTracking.service.ts` inicia o SDK. Sem DSN, no-op. O arquivo fica fora do
precache do service worker (`globIgnores`) e a CSP libera só `https://*.ingest.us.sentry.io`
(`ERROR_TRACKING_CONNECT_ORIGIN`; no portal, emenda da ADR-0050). O `beforeSend` apaga usuário e pedido,
redige e-mail e números de 11 dígitos ou mais, e o `beforeBreadcrumb` descarta console, clique e digitação.
Sem tracing e sem replay. Trocar o DSN exige só reiniciar o serviço, não reconstruir.
