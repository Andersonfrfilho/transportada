# Evidência 346

## T0 — o que o Evolution de staging expõe (30/11/2026, script `staging-346-evolution-busca-mensagens.sh`, só leitura)

- Estado `close`, gravado no banco às 08:56:31 UTC e sem nenhum aviso a ninguém.
- `fetchInstances` traz `disconnectionAt` (2026-11-30T08:56:31Z), `disconnectionReasonCode` (401) e `disconnectionObject` com `conflict` / `device_removed`: o aparelho foi removido nos aparelhos vinculados do celular. Não traz a última atividade do aparelho.
- `findMessages` (por período e sem filtro) responde 200 com total 0, e `findChats` com 0 itens: a instância não guarda mensagens. Mensagem enviada com o aparelho desvinculado não chega ao Evolution, então não há histórico a recuperar.
- Consequência: a recuperação de mensagens do período fora do ar saiu do escopo (P2 reescrita); a causa da queda passa a vir do próprio Evolution (RF5).
