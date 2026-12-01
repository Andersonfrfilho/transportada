# Feature 347 — Token do Keycloak assinado com EdDSA (Ed25519)

## Problema e resultado

A API valida o access token do Keycloak só com `RS256` (`keycloak-jwt.gateway.ts`). A decisão de
2026-11-30 (`adatechnology-packages/.specs/features/cryptography/`) troca a assinatura de todos os
tokens para **EdDSA (Ed25519)**: chave de 32 bytes, assinatura de 64, determinística, e o passo
anterior à troca por ML-DSA (pós-quântico) que o NIST pede até 2030. O RSA não está quebrado; a troca é
para deixar a próxima migração ser só configuração.

Resultado: a API aceita `RS256` e `EdDSA` durante a convivência, o realm passa a assinar com EdDSA, e
depois a API aceita só `EdDSA`. Ninguém precisa entrar de novo.

## Fora do escopo

- Refresh token do Keycloak: assinado com a chave HMAC interna do realm, não muda.
- Assinatura fiscal (XMLDSig `rsa-sha1` da SEFAZ) e TLS.

## Histórias priorizadas

### P1 — A API aceita os dois algoritmos

**Given** o realm publicando uma chave RSA e uma Ed25519 na JWKS **When** chega um token RS256 ou
EdDSA válido **Then** a API autentica os dois, e um token que aponta para o `kid` do outro algoritmo é 401.

### P2 — O realm assina com EdDSA

**Given** a API já aceitando os dois **When** o provedor `eddsa-generated` fica ativo com prioridade
maior e o `rsa-generated` passivo **Then** tokens novos saem EdDSA e os antigos seguem válidos até
expirar.

### P3 — Só EdDSA

**Given** 24 h sem token RS256 válido **When** o `rsa-generated` sai do realm **Then** a API passa a
aceitar só `EdDSA`.

## Requisitos funcionais

- RF1 — Lista fechada `ACCEPTED_ACCESS_TOKEN_ALGORITHMS` no gateway; o algoritmo nunca vem do token.
- RF2 — `@adatechnology/keycloak-jwt` com suporte a `EdDSA` (0.2.0).
- RF3 — Provedor de chave do realm versionado em `deploy/keycloak/realm.json` (P2, outra entrega).

## Requisitos não funcionais

- Sem variável de ambiente nova: a chave mora no Keycloak e chega pela JWKS.
- Cada passo vai a `staging` primeiro; produção com aprovação humana.

## Casos extremos e falhas

- Token EdDSA com `kid` da chave RSA (e o inverso): 401.
- `alg: none` e HS256 com a chave pública como segredo: 401 (contratos já existentes).
- JWKS fora do ar: segue o caminho atual (`identity` indisponível), nunca autenticado.

## Critérios de aceite

- Contrato de service token com chave Ed25519 real na JWKS: serviço e pessoa autenticam com EdDSA.
- Sem o `keycloak-jwt` 0.2.0, o contrato falha (o verificador recusa a configuração).

## Dúvidas

Nenhuma bloqueante para P1.
