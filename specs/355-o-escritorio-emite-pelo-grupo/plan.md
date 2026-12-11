# Plano técnico — Feature 355

## Contexto e premissas

- Os fatos abaixo foram levantados no código em 11/12/2026. Os caminhos são relativos a `apps/api-transportada/src/`.
- Fluxo de emissão da 144: T001–T018 estão feitos e só a T019 está aberta (prova real em staging). Não há registro de
  conversa real em staging nem em produção. **Risco:** esta spec é a primeira a exercitar esse caminho de ponta a ponta
  com dinheiro real. A Fase 6 fecha a prova com nota de teste em staging antes de qualquer promoção.
- O fluxo da 144 vive no motor de grafo do pacote da Meta (`registerFlowAction`, sessão com `context` jsonb). O Evolution
  não usa esse motor. Esta spec **não** liga o grafo ao Evolution. Ela reaproveita as peças de aplicação (pedido, prévia,
  diário, idempotência, liquidação) e põe na frente um despachante de comando de texto, que é o que um comando de uma
  mensagem só pede.
- A 147 (código do app) não está implementada. Esta spec não depende dela.

## Arquitetura e arquivos afetados

```
Evolution webhook ─> whatsapp-evolution-webhook.use-case.ts:539 (chat === 'group')
                     └─> evolution-group-inbound.service.ts
                         ├─ grupo de motorista (como hoje)
                         └─ grupo do escritório (NOVO) ─> office-group-command.service.ts
                              ├─ parseOfficeCommand (policy)         emitir | sim | faturar | ajuda
                              ├─ resolveOfficeNumbers (repository)   números → notas candidatas
                              ├─ preview-document-selection (144)    classificação + volumetria, só CT-e
                              ├─ confirm-document-selection (144)    + conferência do telefone
                              └─ resposta: evolution-group-reply.gateway.ts
worker: liquidação (144) ─> API whatsapp.settle ─> canal evolution_group: resumo + oferta (sem faturar)
grupo: "faturar <código> <dias>" ─> office-group-billing.use-case.ts ─> billing.create (procuração)
```

Novos (API):

- `office-whatsapp-groups/` com domínio, aplicação, infraestrutura e apresentação: cadastro do grupo e rotas.
- `whatsapp-commands/domain/office-group-command.policy.ts`: leitor puro do comando.
- `whatsapp-commands/domain/office-number-list.policy.ts`: números e faixas, limites.
- `whatsapp-commands/application/office-group-command.service.ts`: despachante.
- `whatsapp-commands/application/office-group-billing.use-case.ts`: oferta e aceite da fatura.
- `whatsapp-commands/infrastructure/drizzle-office-number-resolution.repository.ts`.

Alterados (API):

- `whatsapp/application/evolution-group-inbound.service.ts`: reconhecer o grupo do escritório antes de `findGroupDriver`.
- `whatsapp/domain/evolution-group-message.policy.ts`: `groupRegistered` passa a ser "registrado como motorista **ou**
  escritório". `owner_reply` vale para o dono do pedido aberto do escritório.
- `whatsapp-commands/application/confirm-document-selection.use-case.ts`: conferência opcional `requesterPhone` quando o
  canal é `evolution_group`.
- `whatsapp-commands/application/settle-whatsapp-command.use-case.ts`: canal `evolution_group` não fatura e grava a
  oferta. A resposta sai pelo gateway de grupo.
- `main.ts`: injeção.

Painel (`frontend-transportada`):

- Configurações → bloco "Grupo do escritório no WhatsApp": lista de grupos, responsável, ligar/desligar. Reusa o
  seletor de grupo de `contractorOccurrenceChannelClient`.
- Detalhe do lote de CT-e e da fatura: linha "Pedido pelo WhatsApp, grupo X, por +55 …".

## Contratos/API/eventos

| rota                                           | permissão                    | corpo / resposta                                                                        |
| ---------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------- |
| `GET /v1/office-whatsapp-groups`               | `settings.manage`            | grupos cadastrados                                                                      |
| `GET /v1/office-whatsapp-groups/available`     | `settings.manage`            | grupos da instância (mesma fonte de `fetchAllGroups`)                                   |
| `POST /v1/office-whatsapp-groups`              | `settings.manage`            | `{ groupJid, groupName, responsibleUserId }` `.strict()`; 409 se o grupo tem outro dono |
| `PATCH /v1/office-whatsapp-groups/:id`         | `settings.manage`            | `{ enabled?, responsibleUserId? }`                                                      |
| `DELETE /v1/office-whatsapp-groups/:id`        | `settings.manage`            | 204                                                                                     |
| `GET /v1/whatsapp-command-origins?documentId=` | `cte.read` ou `billing.read` | `{ channel, groupName, requesterPhone, requestedAt }` ou 404                            |

- `responsibleUserId` precisa ser membro ativo da empresa com `cte.manage` e `cte.submit` (`CTE_ISSUANCE_PERMISSIONS`). Sem isso, 422 `OFFICE_GROUP_RESPONSIBLE_INVALID`.
  `billing.create` não é exigido no cadastro: sem ele, o grupo emite e a oferta de fatura responde que o responsável não
  fatura.
- Eventos de auditoria: `office_whatsapp_group.created|updated|deleted` e `whatsapp_command.requested|confirmed|billed`
  com `requestId`, sem telefone no payload de log.

## Dados, migration e rollback

Migration **aditiva**:

1. `office_whatsapp_groups`: `id`, `company_id`, `group_jid` (CHECK `@g.us`, mesmo padrão de `fleet.schema.ts:776`),
   `group_name`, `responsible_user_id`, `enabled` (padrão `true`), `created_by_user_id`, `created_at`, `updated_at`.
   Únicos: `(company_id, group_jid)`. FK composta `(responsible_user_id, company_id)` e `(created_by_user_id, company_id)`
   para `user_company_memberships (user_id, company_id)` com `onDelete restrict` (mesmo molde do `actor_user_id` de
   `whatsapp_command_requests`). Fica fora do refresh de staging (`deploy/staging-refresh/prune-source.sql`, política
   `empty`): grupo de produção nunca vira comando em staging.
2. `whatsapp_command_requests` + colunas anuláveis: `channel` (`meta_direct` padrão, CHECK), `group_jid`,
   `requester_phone` (CHECK só dígitos, 10–15), `short_code` (4 caracteres; índice único parcial
   `whatsapp_command_requests_open_short_code_idx` por `(company_id, short_code)` só para pedido **aberto**: `status` em
   `previewed|confirming|dispatched` ou `billing_offer_status = 'offered'`; `settled`, `settled_partial`, `expired` e
   `superseded` sem oferta vigente liberam o código), `billing_offer_status` (`null|offered|accepted|expired|declined`), `billing_offer_expires_at`.
   CHECK: `channel = 'evolution_group'` exige `group_jid` e `requester_phone`; `group_jid` do pedido tem a forma `@g.us`;
   `billing_offer_status = 'offered'` exige `billing_offer_expires_at`.
3. A identidade do grupo é dividida com `lockWhatsappGroupIdentity`. O insert confere as outras duas tabelas de grupo na
   mesma transação.

Rollback (`rollback.sql` da migration, manual, nunca aplicado na subida): recusa com grupo cadastrado ou pedido de canal de
grupo gravado, depois `drop index`, `drop column` das colunas novas e `drop table office_whatsapp_groups`. Só depois de
desligar o despachante, e fica registrado como passo manual com aprovação (é destrutivo). A cadeia de rollback do teste
de migration (`office-whatsapp-groups.assertion.ts`) é a cabeça: sai antes do "bound only" da 354. Os pedidos antigos da 144 seguem com `channel =
'meta_direct'`.

## Segurança e tenant

- `companyId` sai do cadastro do grupo. O texto do comando nunca leva empresa, CNPJ nem id.
- Procuração: em cada passo (prévia, confirmação, liquidação, fatura), revalidar que o responsável tem membership ativa
  e a permissão daquele passo (molde de `settle-whatsapp-command.use-case.ts:377–390`).
- Trava 3: a confirmação confere `requesterPhone`, `short_code`, TTL e `enabled` do grupo.
- O telefone é dado pessoal: ele não vai para log, Sentry nem métrica. A rota de origem só responde a quem já lê o lote
  ou a fatura.
- Lidas antes de implementar: `~/.claude/rules/rules/security.md`, `code-standart.md` e `feature-review.md`.

## Idempotência e concorrência

- Chaves derivadas do pedido, sem mudança (`issuance-idempotency.policy.ts`). `faturar` reaproveita
  `…:billing:<takerTaxId>`.
- Webhook repetido: o id da mensagem do Evolution vai no registro de entrada. Uma mensagem processada não gera segunda
  prévia.
- Comando novo da mesma pessoa no mesmo grupo expira a prévia aberta dela (update condicional por `status = 'previewed'`).
- `faturar` duas vezes: a transição `offered → accepted` é condicional, e a segunda vez responde "já faturado" com as
  faturas.

## Observabilidade

- Contadores por resultado: `office_group.command{result=preview|confirmed|refused_owner|expired|unknown_group|disabled|responsible_invalid}`.
- Liquidação e fatura usam os mesmos registros do diário da 144.
- Runbook: seção nova em `docs/runbooks/evolution-staging.md` (cadastrar grupo, prova, como desligar).

## Estratégia de testes

- Contrato (antes do código): leitor do comando (números, faixas, limites, `série`, `emitente`, lixo), decisão de grupo
  (escritório × motorista × desconhecido × desligado), conferência do telefone, TTL, oferta e aceite da fatura,
  resposta sem telefone.
- Integração (`test/integration/*.integration.ts`, rodar com `bun --env-file=../../.env.test run test:integration`):
  resolução de números contra o banco (ambíguos, inexistentes, já com CT-e), migration com CHECKs e únicos, identidade
  de grupo entre as três tabelas, pedido → diário → oferta → fatura com a idempotência.
- Arquivos novos entram na lista explícita do `package.json` da API.
- Painel: testes do bloco de configuração e da linha de origem, prints claro/escuro e desktop/celular.
- Staging: prova com grupo de teste e nota de homologação (Fase 6).

## Riscos

- **O caminho da 144 nunca rodou de verdade** (T019 aberta). Defeito de lá aparece aqui. Mitigação: Fase 6 em
  homologação antes de produção.
- **Credencial = grupo** (D1). Mitigação: as três travas e o desligar no painel.
- **O Evolution é API não oficial**, e o `@lid` pode mudar de formato de novo. Mitigação: sem número, sem pedido. A
  spec 346 cobre o fora do ar.
- **Escolha de emitente por índice** pode confundir se a lista mudar entre a prévia e o comando novo. Mitigação: o
  índice vale só para a prévia que o mostrou (gravado no pedido), e outro comando refaz a lista.
