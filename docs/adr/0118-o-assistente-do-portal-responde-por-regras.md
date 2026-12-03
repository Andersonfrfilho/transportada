# ADR 0118 — O assistente do portal responde por regras, sem modelo de IA

- Status: proposto (spec 354)
- Data: 2026-12-03
- Relaciona: ADR-0050 (portal, recorte por vínculo, nenhum id interno), spec 348 T6 (bot do WhatsApp do contratante)

## Contexto

O dono quer que o contratante pergunte no portal ("cadê a nota 1234?", "o que está atrasado?") e receba resposta na
hora. Regra do dono: **nenhum modelo de IA pago no produto**. O bot do WhatsApp da 348 já entende quatro perguntas com
regex sobre texto normalizado (`parseContractorWhatsAppQuery`), mas a lógica está presa ao canal e não extrai cidade nem
período.

## Decisão

1. **Motor por regras, puro, no servidor** (`contractor-portal/domain/assistant/`): normalizador (minúsculas, sem
   acento, pontuação, sinônimos, distância de edição ≤ 1 contra vocabulário fechado), extrator de entidades (número de
   nota/série, chave de acesso, período, cidade **do próprio recorte**) e tabela declarativa de intents com prioridade.
   Sem rede, sem modelo, sem embedding. Determinístico e testável por tabela de frases.
2. **A resposta são dados, não texto.** O servidor devolve `intent`, `cards[]` e `suggestions[]`; as frases moram no
   locale do portal. Cada intent responde com uma consulta que o portal já usa, sempre sobre `resolveContractorScope`.
3. **O motor é comum ao portal e ao bot.** O parser da 348 passa a usar o normalizador e o extrator comuns, sem mudar os
   quatro tipos que reconhece; estender o bot é decisão futura.
4. **O que o motor não entende vira fila humana**, guardada em tabela própria e respondida no painel. A resposta chega ao
   portal ("Minhas perguntas") e o aviso sai por e-mail sem o corpo. Não usa `occurrence_conversations`, que só aceita
   contratante com ocorrência (CHECK de forma do assunto).
5. **"Virou resposta automática" é sinal de backlog**, não cria regra em tempo de execução: intent novo é código
   versionado com teste.

## Alternativas descartadas

- **LLM ou API de linguagem**: proibido pelo dono (custo e dado de cliente saindo do produto).
- **Busca semântica com embedding local**: exige modelo e infraestrutura; resposta difícil de explicar e de testar.
- **Regras editáveis pelo painel**: poder demais para um usuário sem teste; uma regra larga responderia errado com
  confiança. Fica para quando a fila mostrar volume.
- **Conversa nova no módulo de ocorrência**: muda schema e três telas para algo que não é conversa.

## Consequências

- Perguntas fora das regras não são respondidas na hora; a fila mede isso e orienta o próximo intent.
- O vocabulário precisa de manutenção (sinônimos regionais). A tabela de frases do teste é o contrato.
- Texto do cliente fica no banco (fila) e nunca em log; retenção de 180 dias depois de tratado.
