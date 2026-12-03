# ADR 0119 — O PDF de comprovantes do portal é um job do worker

- Status: proposto (spec 354)
- Data: 2026-12-03
- Relaciona: `code-standart.md` §18 e §19, spec 253 (layout do PDF de canhotos), constituição princípio 4

## Contexto

`GET /client/me/delivery-proofs-pdf` monta o PDF na memória da API durante a requisição. Em produção, 200 comprovantes
levavam até 42 s e o cliente desistia. A correção provisória (commit 123f1014d) pôs teto de 60, leitura paralela e um
PDF por pessoa — com trava em memória, que não vale entre réplicas. O §18 pede fila persistente, status visível,
reprocesso e alerta para geração de documento.

## Decisão

1. **Pedido e status em tabela** (`contractor_proof_exports`), idempotente por chave derivada de empresa, usuário,
   recorte e filtro; **outbox + RabbitMQ** como os demais jobs do worker (lease com `FOR UPDATE SKIP LOCKED`).
2. **O worker gera** o PDF em fluxo, grava no bucket privado do ambiente (`create-only`, chave por tentativa) e marca
   `ready`; o portal baixa por link assinado de 300 s. Arquivo expira em 7 dias.
3. **Estados**: `pending`, `generating`, `ready`, `failed` (com motivo), `expired`. Retry com backoff para erro
   temporário (até 5); permanente para. Rotina retoma lease vencido; falha esgotada avisa no sino de quem tem
   `settings.manage`. Equipe reprocessa em massa no painel; o cliente gera de novo no portal.
4. **Teto de 500 comprovantes** por PDF, a confirmar pela medida de memória em staging.
5. **O worker tem o próprio renderer** (nenhuma app importa outra), com contrato de paridade contra o layout da 253 por
   arquivo de referência comum.
6. A rota síncrona e a trava em memória saem depois do portal novo publicado.

## Alternativas descartadas

- **Gerar na API em segundo plano**: a API não consome fila, e o pico de memória ficaria no processo HTTP.
- **Mover o renderer para `adatechnology-packages`**: o layout é do produto; o custo de publicação não paga agora.
  Reavaliar se um terceiro app precisar dele.
- **Só subir o teto e o tempo limite**: continua perdendo o trabalho em deploy e não mostra status.

## Consequências

- Uma tabela, um outbox, uma topologia e duas rotinas novas no worker.
- O PDF deixa de ser instantâneo para pedidos pequenos (alguns segundos de fila); o portal mostra o estado.
- Mudança de layout da 253 exige atualizar o arquivo de referência e as duas cópias.
