# Evidência — Spec 350

## T1.1 — Consulta da carta vigente, rotas e selo (api-transportada)

Contrato antes do código: `test/nfe-correction-letters.contract.test.ts` (na lista do `test` do `package.json`) e
`test/integration/nfe-correction-letter.integration.ts` (na lista do `test:integration`).

- `bunx tsc --noEmit` (apps/api-transportada) → sem erros.
- `bun run lint` (apps/api-transportada) → `--max-warnings=0`, sem saída.
- `bun --env-file=../../.env.test test ./test/nfe-correction-letters.contract.test.ts` → 28 pass, 0 fail (mapper do XML, caso de uso
  CA02/CA06, rotas e cabeçalhos, 404 de outra viagem CA04, selo do motorista).
- `bun --env-file=../../.env.test test --timeout 120000` (contrato, suíte inteira) → 16270 pass, 26 skip, 1 fail:
  `cargo-preview-workbook-dos.contract.ts` (teto de memória medido com a suíte toda em paralelo); isolado, 10 pass / 0 fail.
- `bun --env-file=../../.env.test test --timeout 120000 ./test/integration/nfe-correction-letter.integration.ts` (Postgres local) →
  3 pass, 0 fail: CA03 (sequência 2 vence a 1 na consulta, no selo por id, no selo por chave e na listagem), isolamento por
  empresa, evento de outro tipo (`110111`) não vira carta, consulta do motorista pela nota da viagem.
- `./test/integration/nfe-document-output.integration.ts` (listagem de NF-e, regressão) → 1 pass.

Observação: este repositório não tem documento OpenAPI gerado nem teste "toda rota aparece no documento" (nenhum `openapi` em
`src/` ou `test/`); as seis rotas novas são cobertas pelo contrato de rotas acima (caminhos, método, política).

## T1.2 — DACCE em PDF

`domain/dacce-layout.policy.ts` + `infrastructure/dacce-pdf.gateway.ts` sobre `drawFiscalSheet`, ligado às rotas `/pdf`
(substitui o stub da T1.1). Teste: `test/nfe-correction-letters/dacce-pdf.contract.ts` (fixture sintética, CNPJ fictício).

- `bunx tsc --noEmit` e `bun run lint` (apps/api-transportada) → limpos.
- `bun --env-file=../../.env.test test ./test/nfe-correction-letters.contract.test.ts` → 36 pass, 0 fail (28 da T1.1 + 8 do layout e
  do PDF: folha, sigla, chave formatada, protocolo, correção e condições de uso, legenda de homologação, 1 página, código de barras,
  texto desenhado no papel, recusa de XML que não é carta).
- `bun --env-file=../../.env.test test --timeout 120000` (suíte de contrato inteira) → 16278 pass, 26 skip, 1 fail: o mesmo
  `cargo-preview-workbook-dos.contract.ts` (teto de memória sob suíte paralela; isolado passa, 10/10).
- PDF renderizado e conferido a olho (1 página A4): sigla DACCE, CNPJ do autor, chave e código de barras, protocolo do evento,
  número/série/sequência/data, texto da correção com quebra de linha e condições de uso.

## T1.3 — worker reaproveita o objeto já guardado (51a50afa7)

- Defeito confirmado para evento **e** para nota: `stored_objects` com `onConflictDoNothing` sem reler o id quebrava a FK
  `*_company_xml_object_fk`. Corrigido relendo por `(company_id, provider, bucket, object_key)`, como a distribuição.
- `test/integration/nfe-import-existing-object.integration.ts`: 2 pass (falhavam antes da correção). Typecheck e lint limpos.
- `bun run test` do worker: 3311 pass, 5 fail — os 5 são a thread wasm do canhoto (`exited with 13`), por causa do Bun local
  1.4.5 ≠ 1.3.14 do projeto; não tocam o repositório alterado.

## T2.1 — painel (cee8126c0)

- Ícone na célula de ações da linha (só com carta), tooltip da casa, diálogo com nº, data 24 h, protocolo, texto, "Ver PDF"
  e "Baixar XML"; 404 com mensagem. `test/nfe-workspace/correction-letter.contract.ts`: 9 testes.
- `bun run test` (frontend-transportada): 9076 pass / 0 fail e 1502 pass / 0 fail; build ok.

## T2.2 — app do motorista (a3d126e58)

- Selo e entrada "Carta de correção" em `DocumentDetails` (renderizado por toda variante de `DocumentRow`), folha com "Ver" e
  "Compartilhar" (`shareDriverBlobs`, porque a CSP não permite `blob:` em `connect-src`). `test/driver-trip/correction-letter.contract.tsx`: 8 testes.
- `bun run test` (frontend-driver): 2408 pass / 0 fail; build ok.
- A cópia legada de `DriverStopCard` no painel (`/minha-viagem`, em drenagem pela ADR-0075) não foi alterada de propósito.

## T3.1 — bot (04c31d61a)

- Item "📝 Carta de correção" no menu do grupo (também "carta de correção"/"cce" digitado), só notas da viagem atual com carta,
  uma nota pula a escolha, PDF e depois XML no grupo, frases D5/D6, expiração de 10 min. `test/whatsapp/group-correction-letter.contract.ts`: 10 testes;
  `test/whatsapp.contract.test.ts`: 1135 pass / 0 fail.

## Gates do conjunto (02/12/2026, HEAD cee8126c0)

- `bun run typecheck` (raiz): limpo.
- API contrato completo: tudo verde exceto 10 falhas de ambiente — 9 do `toll-booth-catalog-repository` (o Postgres de teste foi
  parado por outra sessão no meio da execução) e o teto de memória `cargo-preview-workbook-dos` (sensível à carga). Repetidos
  com o banco de volta: 9/9 e 10/10.
- `test/integration/nfe-correction-letter.integration.ts`: 3 pass.

## T4.1 — revisão independente e correções (91093d5b5, 589be7bcf)

- Revisor (`code-reviewer`, sem ter escrito o código): 0 bloqueio, 2 maiores, 10 menores. BOLA verificado nas rotas do painel,
  do motorista e no bot: nenhum caminho entrega carta de outra empresa ou de outra viagem.
- Corrigidos: selo isolado do `Promise.all` da listagem (falha vira `null` + aviso); teste de integração do SQL do bot
  (`whatsapp-group-correction-letter.integration.ts`) e isolamento entre empresas; D1b (carta recusada não vale:
  `status_code` nulo ou 135/136); `errorName` no log; `tpAmb` ausente = `unknown` (sem legenda, sem afirmar produção); rotas
  abaixo de 200 linhas; storage do bot reaproveitado; frase livre da carta depois dos comandos de boleto/parada/entrega; nos
  dois fronts a aba abre no clique (sem bloqueio de pop-up) com fallback e mensagem, e `revokeObjectURL` adiado 60 s.
- Não feito (aceito): leitura dupla do XML por envio do bot (inofensiva).

## Gates finais (HEAD 91093d5b5 + 589be7bcf)

- `bun run typecheck` (raiz): 0 erros.
- frontend-transportada `bun run test`: 9079 pass / 0 fail e 1502 pass / 0 fail. frontend-driver: 2411 pass / 0 fail.
- API contrato: 16294 pass / 1 fail (`cargo-preview-workbook-dos`, teto de memória sensível à carga; passa sozinho).
- API integração completa: os testes da spec passam (7 de integração). As falhas restantes são de ambiente: Bun local 1.4.5
  devolve `bigint` como texto (`"2"` ≠ `2n`) — ex.: `company-user-fleet-link.integration.ts` — em suítes que esta spec não toca
  (`git diff origin/staging...HEAD` sem nenhum arquivo de certificado, configuração da empresa, usuário ou banco). A CI (Bun 1.3.14)
  é a medida.

## SDK: DACCE e leitura da carta no fiscal-provider 0.9.0

- API: `@adatechnology/fiscal-provider` 0.8.0 -> 0.9.0 (exato; worker mantido em sua versão). O `test/certificate-validation-gateway.contract.test.ts` que prende a versão foi atualizado.
- Saiu da API: `domain/dacce-layout.policy.ts`, `infrastructure/nfe-correction-letter-xml.mapper.ts`, o tipo local `CorrectionLetterDocument` e o desenho em `dacce-pdf.gateway.ts`. Passaram a vir do pacote: `parseCorrectionLetterXml`, `buildDacceSheet`, `buildDaccePdf`.
- Ficou na API: o gateway `createDaccePdfGateway` (mesma porta), que traduz `CorrectionLetterXmlError` em `NfeCorrectionLetterXmlInvalidError` (422, mesmo código e mesma mensagem), e a regra "carta vigente = maior `event_sequence` com `status_code` nulo/135/136".
- Testes: removido `correction-letter-xml.contract.ts` e as asserções de layout (cobertas no pacote); `dacce-pdf.contract.ts` mantém PDF a partir do XML guardado e o mapeamento do erro.
- Pacote 0.9.0: `CorrectionLetterDocument` ganhou `authorityCode` e `statusCode` (sem impacto na API).
- Gates: typecheck da raiz 0 erros; API contrato 16295 pass / 0 fail / 26 skip; integração `nfe-correction-letter` + `whatsapp-group-correction-letter` 7 pass / 0 fail; lint da API limpo.

## T4.2 — staging com carta sintética (02/12/2026, parcial)

Staging não tinha carta de correção. Montada uma carta **sintética** (`procEventoNFe` 110110, sequência 1, cStat 135,
protocolo `135269999999901`, texto "TESTE DE HOMOLOGACAO … sem valor fiscal") para a NF-e 170634/1, que está na única viagem
`on_delivery_route` de staging, e importada pelo painel (Importações → Manual). Importação `completed`, item `imported`.

- **Painel (CA01/CA02):** ícone "Carta de correção" na linha da NF 170634; janela com número 1, data 02/12/2026 15:00,
  protocolo e texto; "Ver PDF" abre o DACCE em aba nova (título `DACCE <chave>`); "Baixar XML" entrega o `procEventoNFe`
  original (`application/xml`, 1580 bytes).
- **App do motorista (CA04):** selo "Carta de correção" na NF-e 170634/1 da Parada 4; janela com número, data, protocolo e
  texto; "Ver" gera o PDF (`application/pdf`, 4419 bytes); "Compartilhar" usa o mesmo PDF (no Chrome de desktop não há
  `navigator.share`, cai no caminho de reserva; celular não conferido).
- **Pendente:** bot do grupo (CA05) — decisão do dono em 02/12 de deixar para depois; prints em tema escuro e 375 px;
  `apps/api-transportada/CLAUDE.md` e runbook.
- A carta sintética continua em staging, ligada à NF 170634 (dado de teste; não existe em produção).
