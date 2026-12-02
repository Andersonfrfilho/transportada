# Plano — Spec 350

Referências levantadas em `origin/staging` (02/12/2026, commit e96da4b7c).

## O que já existe

- `nfe_events` (`apps/api-transportada/src/database/nfe.schema.ts:883-980`): `xml_object_id` NOT NULL (FK `stored_objects`),
  `correction_text` só para `110110`, `protocol`, `event_sequence`, `occurred_at`. Nenhuma migration é necessária.
- Escritor único `writeEventWithStatus` (worker `nfe-documents/infrastructure/nfe-document-status-write.persistence.ts:84`).
  Upload: `nfe-import-consumer.service.ts:265` → `storeImportedEvent` (`nfe-import-storage.gateway.ts:89-170`) →
  `drizzle-nfe-import-consumer.repository.ts:290-321` (D7: aqui falta reler o id no conflito; molde:
  `drizzle-nfe-distribution.repository.ts:320-352`).
- Download de XML da nota no painel: `GET /nfe-documents/:id/xml` (`nfe-documents.routes.ts:225-247`,
  `DrizzleNfeDocumentRepository.downloadXml:449-463`, stream pela API, `sanitizeFileName`).
- Motorista: retrato `GET /me/trips/current` (`me-trip.routes.ts:367-391`, `find-current-driver-trip.use-case.ts:139`);
  autorização por nota `findDriverReachableDocument` (`trips/infrastructure/driver-reachable-document.query.ts:43`);
  molde de documento: MDF-e `TRIP_MANIFEST_DAMDFE_PATH` (`me-trip.routes.ts:111,411-434`).
- PDF: `drawFiscalSheet` (`src/shared/fiscal-sheet.gateway.ts`); moldes `mdfe-manifests/infrastructure/damdfe-pdf.gateway.ts`,
  `domain/damdfe-layout.policy.ts`, `mdfe-xml.mapper.ts`.
- Painel: célula de ações da linha em `NfeDocumentTable.component.tsx:708-741` (relógio do histórico e download do XML).
- App: `DriverStopCard.component.tsx` (`DocumentRow:912`, `DocumentDetails:1365`, menu "Mais ações" da 349 em `:1406`);
  `shared/driverFileShare.service.ts` (`shareDriverFiles`, `openDriverFileInNewTab`).
- Bot: `createGroupDriverFlow` / `GROUP_DRIVER_MENU` (`whatsapp-group-driver-flow.service.ts:128-221`), molde de sub-fluxo
  `whatsapp-group-nfe-xml.service.ts`; envio de arquivo `createEvolutionDocumentSender().sendDocument`
  (`evolution-document-sender.gateway.ts:112`).

## Desenho

### API — módulo `src/nfe-correction-letters/`

- `domain/nfe-correction-letter.types.ts`: `CorrectionLetterSummary { eventId, sequence, occurredAt, protocol, correctionText }`.
- `infrastructure/drizzle-nfe-correction-letter.query.ts`:
  - `findCurrentCorrectionLetter({ companyId, documentId })` → resumo + `xmlObjectId` (D1, `order by event_sequence desc limit 1`,
    join `nfe_documents` por `(company_id, access_key)`).
  - `buildCorrectionLetterSummarySubquery` usada pela listagem e pelo retrato (D4).
- `infrastructure/nfe-correction-letter-xml.mapper.ts`: lê o XML do evento (`procEventoNFe`/`evento`): CNPJ autor, chave,
  `nSeqEvento`, `dhEvento`, `xCorrecao`, `xCondUso`, `nProt`, `dhRegEvento`. Número/série saem da chave.
- `domain/dacce-layout.policy.ts` + `infrastructure/dacce-pdf.gateway.ts` (pdfkit via `drawFiscalSheet`).
- `application/read-correction-letter.use-case.ts`: `{ summary }`, `{ xml: bytes, fileName }`, `{ pdf: bytes, fileName }`;
  objeto ausente/ilegível → `NfeCorrectionLetterNotFoundError` (código `NFE_CORRECTION_LETTER_NOT_FOUND`, em `codes.ts`).
- Rotas painel (`invoices.read`): `GET /nfe-documents/:id/correction-letter` (JSON), `/correction-letter/xml`,
  `/correction-letter/pdf` (bytes, `attachment`/`inline`, `no-store`, `nosniff`).
- Rotas motorista (`trip.read` + `findDriverReachableDocument`): `GET /me/trips/current/documents/:documentId/correction-letter`
  (JSON), `/xml`, `/pdf`.
- Listagem de NF-e e `/me/trips/current`: campo `correctionLetter: { sequence, occurredAt } | null`.
- OpenAPI gerado + teste "toda rota no documento" (padrão do repo).

### Worker — D7

Reler `stored_objects.id` por `(company_id, bucket, object_key)` no conflito em `drizzle-nfe-import-consumer.repository.ts`.

### Painel

Ícone (lucide `FileSignature` ou o do design system) na célula de ações quando `correctionLetter !== null`, com tooltip.
Diálogo padrão (`shadcn/ui` Dialog, molde dos diálogos da tela de NF-e): sequência, data, protocolo, texto; botões "Ver PDF"
(abre em nova aba via blob) e "Baixar XML". pt-BR e en.

### App do motorista

`DocumentRow`: selo/ícone quando há carta. `DocumentDetails`: entrada "Carta de correção" com "Ver" (PDF em nova aba) e
"Compartilhar" (`shareDriverFiles`, cai para download). Fila offline não se aplica (leitura).

### Bot

`whatsapp-group-correction-letter.service.ts` (prefixo `cce.`, expiração de 10 min como a 349): menu → lista de notas da
viagem atual com carta → envia PDF e XML no grupo (`sendDocument`), legenda "Carta de correção da NF n/série (seq N)".
Frases em constante; teste de paridade se o menu tiver cópia no worker.

## Riscos

- Listagem de NF-e é grande: subconsulta lateral indexada por `(company_id, target_access_key, event_type, event_sequence)`
  (índice único já existe).
- XML de CC-e varia (`procEventoNFe` com/sem namespace, `retEvento`): mapper tolerante, testado com fixtures reais anonimizadas.
