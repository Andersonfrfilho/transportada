# Feature 345 — NFS-e direto no Sistema Nacional (sem intermediário)

## Problema e resultado

A NFS-e sai hoje pela Nota RP (v2, e v3 pela spec 250), um intermediário pago. Ribeirão Preto já
está no padrão nacional (nota 7, DANFSe v2.0, emitida em 25/11/2026) e a API do Sistema Nacional
(Sefin Nacional) é gratuita. Em 28/11/2026 emissão e cancelamento foram provados na **produção
restrita** com o certificado A1 da transportada (HTTP 201 nos dois; `runbook` § 5.52).

Resultado: a transportada emite, consulta e cancela NFS-e direto no Sistema Nacional, usando o
certificado A1 que ela já cadastrou. **O padrão passa a ser o nacional e a Nota RP fica como
provedor temporário opcional**, escolhido por empresa numa tela, para voltar rápido se algo der
errado. O provedor nacional vive no SDK (`@adatechnology/fiscal-provider` 0.5.0) e não depende deste
sistema.

## Fora do escopo

- Remover a Nota RP (integração, credencial e testes ficam).
- Trocar o provedor de uma nota já emitida: a nota fica no provedor em que nasceu (ADR-0098).
- NFS-e de outros municípios além do que o perfil de emissão já parametriza.
- Cancelar o contrato com a Nota RP (decisão comercial do dono).
- Emitir nota real de valor mínimo e virar a chave em produção: pedem aprovação humana (T6.x).

## Histórias priorizadas

### P1 — Emitir direto no nacional

**Given** uma empresa com o provedor `nacional` e um certificado A1 `cte` ativo **When** o operador
emite a nota **Then** o worker assina a DPS, envia ao Sefin Nacional por mTLS e a nota fica
`pending_authorization` com a chave de acesso, e o status pull a autoriza com número, data e XML.

### P1 — Voltar para a Nota RP

**Given** a empresa no provedor `nacional` **When** o dono troca para `nota_rp` na tela **Then** as
**próximas** emissões saem pela Nota RP; notas já emitidas seguem no provedor em que nasceram.

### P1 — Cancelar e consultar no provedor da nota

**Given** uma nota emitida no nacional **When** o operador cancela ou o status pull consulta
**Then** a operação vai ao Sefin Nacional, mesmo que a empresa já tenha voltado para a Nota RP.

### P2 — Escolher o provedor por tela

**Given** o dono com `settings.manage` **When** abre Configurações → Fiscal → NFS-e **Then** vê o
provedor ativo, o ambiente (restrito/produção) e a prontidão (certificado ativo e válido, perfil
com cTribNac), e troca com confirmação.

## Requisitos funcionais

- **RF1** Escolha do provedor **por empresa**, em `company_fiscal_profiles.nfse_provider`
  (`nacional` | `nota_rp`), lida pela API a cada emissão e gravada na tentativa
  (`providerConfig.provider`/`providerApiVersion = 'nacional'`). O worker roteia pela tentativa.
- **RF2** O padrão do código e das instalações novas é `nacional`. **Empresas existentes são
  preenchidas com `nota_rp` pela migration**, para que o deploy não vire a chave sozinho; virar é
  um ato explícito (tela ou SQL aprovado).
- **RF3** A credencial do nacional é o certificado A1 `cte` ativo da empresa
  (`digital_certificates`), aberto só em memória no worker. Não exige credencial da Nota RP.
- **RF4** Emissão síncrona: o `201` traz `chaveAcesso`, `idDps` e o XML da NFS-e. O gateway devolve
  `accepted` com `providerDocumentId` = chave de acesso; autorização e documentos saem pelo status
  pull existente.
- **RF5** `nDPS` determinístico por chave de provedor (idempotência): reenvio após timeout reusa a
  mesma DPS e **nunca** gera segunda nota; duplicidade recusada pelo provedor vira consulta.
- **RF6** Ambiente do provedor nacional por configuração, **restrito por padrão**; produção só com
  `NFSE_NACIONAL_ENVIRONMENT=production` explícito e a tela mostra qual está ativo (ADR-0035).
- **RF7** Cancelamento pelo evento `e101101` assinado; motivos mapeados do código do banco.
- **RF8** `NFSE_PROVIDER_API_VERSION` deixa de decidir (a configuração da empresa decide); a
  variável fica aceita e ignorada até uma limpeza posterior.
- **RF9** Tela de escolha com componentes do design system, claro/escuro, desktop/mobile, e
  permissão `settings.manage`; a troca grava auditoria (`audit_logs`).
- **RF10** O provedor nacional do SDK não conhece este sistema: certificado e dados do prestador
  entram por parâmetro.

## Requisitos não funcionais

- Nunca logar certificado, senha, chave privada ou XML sensível; erros redigidos.
- Notas em andamento não mudam de provedor; cancelar/consultar roteia pela tentativa que emitiu.
- Contrato de tabela espelhada entre API e worker para o conjunto de provedores.
- Tolerante a publicação em etapas: worker conhece `nacional` antes de a API gravá-lo.

## Casos extremos e falhas

- Sem certificado `cte` ativo, vencido ou de outro CNPJ → `409 NFSE_CERTIFICATE_MISSING`
  (nomeado, sem gastar tentativa).
- `201` perdido por timeout → reenvio com a mesma DPS; duplicidade → consulta por `idDps`.
- Dúvida CBS (11,20% × 0,90%): a DPS não envia alíquotas, o sistema nacional calcula; só a primeira
  nota real mede. Enquanto aberta, a empresa fica em `nota_rp` em produção.
- `v2`/`v3` e `nacional` convivem no histórico da nota.

## Critérios de aceite

- Contratos: gateway roteia por `nacional`; emissão `201`; recusa de esquema; duplicidade;
  cancelamento; credencial ausente; fallback de empresa existente.
- Prova real na restrita: emissão e cancelamento (feitos), consulta e DANFSe (T0.2).
- Tela revisada por reviewer independente, com prints claro/escuro e desktop/mobile.

## Dúvidas

- [NEEDS CLARIFICATION: Anderson — confirma que a migration preenche `nota_rp` nas empresas
  existentes (deploy não vira a chave), com o padrão `nacional` valendo só para instalações novas
  e para a troca explícita? Recomendado: sim.]
- [NEEDS CLARIFICATION: endpoint de consulta (`GET /nfse/{chave}`) e do DANFSe (ADN) — provar na
  restrita (T0.2) antes de fechar a T3.x.]
