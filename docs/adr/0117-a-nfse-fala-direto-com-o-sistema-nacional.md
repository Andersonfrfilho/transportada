# ADR 0117 — A NFS-e fala direto com o Sistema Nacional; a Nota RP vira provedor opcional

- Status: proposto (spec 345)
- Data: 2026-11-28
- Emenda: ADR-0098 (versão por tentativa) e ADR-0035 (um ambiente só)

## Contexto

Ribeirão Preto está no padrão nacional. A API Sefin Nacional é gratuita, usa mTLS com o A1 da
empresa e foi provada na produção restrita (emissão e cancelamento, HTTP 201). A Nota RP é um
intermediário pago.

## Decisão

1. **O provedor é escolha da empresa**, em `company_fiscal_profiles.nfse_provider`
   (`nacional` | `nota_rp`), e **vale por tentativa**: a API grava o provedor na tentativa e o
   worker roteia por ela. Voltar à Nota RP afeta só as próximas emissões.
2. **Padrão `nacional`, inclusive nas empresas existentes** (decisão do dono, 28/11/2026): o
   deploy em produção é a virada, então a promoção a `main` espera a prova da CBS e uma nota real de
   valor mínimo, com aprovação humana. A Nota RP é a opção temporária, trocada por tela.
3. **O cliente nacional é adaptador do worker** atrás de `NfseFiscalGateway`, usando o provedor do
   SDK. A credencial é o certificado `cte` ativo, aberto em memória (mesmo envelope e AAD).
4. **Emissão síncrona mapeada ao desenho assíncrono**: `accepted` com `providerDocumentId` = chave
   de acesso; autorização e documentos pelo status pull.
5. **`nDPS` determinístico** pela chave de provedor (idempotência); duplicidade vira consulta.
6. **Ambiente restrito por padrão**; produção só por configuração explícita e visível na tela.
7. **A variável `NFSE_PROVIDER_API_VERSION` deixa de decidir.**

## Consequências

- Nota emitida no nacional é cancelada no nacional mesmo com a empresa de volta na Nota RP.
- A Nota RP segue funcional (integração, credencial e testes mantidos) até decisão do dono.
- A dúvida da alíquota da CBS só se resolve com a primeira nota real (T5.1/T5.2).

## Alternativas rejeitadas

- Só flag de ambiente: sem tela, e troca exige deploy.
- Preencher `nota_rp` nas empresas existentes: o dono preferiu o nacional como padrão geral.
