# Feature 346 — O WhatsApp fora do ar não pode passar despercebido

Relacionadas lidas: 062 (WhatsApp modelado), 281 (Evolution), 292/318 (grupos de motorista e contratante), 319 (caixa e atendente), 034 (notificações). PR #984 já entregou a permissão `whatsapp.connect`.

## Problema e resultado

Em 30/11/2026 o robô ficou fora do ar, as marcações nos grupos ficaram sem resposta e ninguém foi avisado. Só o administrador podia reconectar. Resultado esperado: quem tem `whatsapp.connect` é avisado quando a sessão cai, vê a queda na primeira página do painel, reconecta sem ser administrador, e as marcações do período fora do ar não se perdem.

## Fora do escopo

- Migrar o canal principal para a API oficial da Meta e failover automático (projeto à parte; o failover não cobre grupos).
- Data de expiração da sessão: o WhatsApp não a publica e não há sinal confiável (decisão de Anderson em 30/11/2026: só avisar com conferência ao vivo).
- Lembrete semanal de abrir o WhatsApp no celular principal (retirado do pacote por padrão).

## Histórias priorizadas

### P1 — Aviso de queda confirmado ao vivo

**Given** a sessão do Evolution cai (webhook `close`, silêncio do webhook ou `connecting` repetido) **When** o sistema consulta o estado real no Evolution e confirma `close`/`connecting` em duas leituras com 1 a 2 minutos de intervalo **Then** quem tem `whatsapp.connect` recebe um aviso uma vez por queda, com a lista de grupos afetados e o link para reconectar. Leitura `open` descarta a suspeita e corrige `connection_state`. Evolution sem resposta gera "não consegui conferir o WhatsApp", nunca "caiu".

### P1 — Faixa na primeira página

**Given** a sessão está fora do ar **When** quem tem `whatsapp.connect` abre a primeira página **Then** vê a faixa "WhatsApp fora do ar" com o botão de reconectar (QR) e o caminho para lançar manualmente (baixa pelo escritório). Quem não tem a permissão não vê a faixa.

### P2 — Reconexão com número diferente

**Given** o QR é lido por outro número **When** a conexão volta **Then** o aviso diz que os grupos vinculados podem não funcionar, e o painel marca os grupos que o Evolution não lista mais.

### P2 — O que fazer com as marcações do período fora do ar

Medido em staging (30/11/2026, `evidence.md`): a busca de mensagens do Evolution responde, mas a instância tem **zero** mensagens e zero conversas guardadas, e o aparelho vinculado foi **removido** (`device_removed`, código 401, às 05:56 de Brasília). Mensagem enviada enquanto o aparelho está desvinculado nunca chega ao Evolution, então não há histórico a buscar: **a recuperação automática não é viável**.

**Given** a sessão voltou a `open` **When** o sistema detecta a volta **Then** envia uma resposta única em cada grupo ligado ("Estive fora do ar, voltei. Se você me marcou nas últimas horas, marque de novo") e o aviso à equipe lista o período fora do ar, para o operador conferir os grupos e lançar o que faltar pelo painel. O reprocesso por histórico só entra se um teste futuro, com mensagens guardadas, provar que o Evolution as devolve.

### P3 — Fallback por e-mail

**Given** a contratante tem canal em grupo e a sessão está fora **Then** o aviso de ocorrência sai por e-mail (spec 274) enquanto durar a queda.

## Requisitos funcionais

- RF1 Guardar o horário da queda e da volta; um aviso por queda, outro na volta com o resumo.
- RF2 Conferência ao vivo antes de qualquer aviso, usando `getConnectionState` (RF do Evolution já existente).
- RF3 Destinatários: quem tem `whatsapp.connect` (papel ou grupo), pelo módulo de notificação (spec 034/286); modelo editável em Notificações.
- RF4 Faixa na primeira página, ligada à permissão `whatsapp.connect`, com componentes padrão do design system.
- RF5 O aviso diz a **causa** pelo que o Evolution já informa (`disconnectionAt`, `disconnectionReasonCode`, `disconnectionObject`): `device_removed` (401) exige reconectar pelo QR; outros códigos são tratados como instabilidade, com nova conferência.
- RF6 Resposta única nos grupos quando a sessão volta; sem reprocesso de histórico (ver P2).

## Requisitos não funcionais

- Sem alarme falso: nenhum aviso sem confirmação ao vivo. Segredos e QR nunca em log.
- Migrations aditivas; correção passa por staging; o que alterar produção entra no runbook.

## Casos extremos e falhas

- Evolution inalcançável: aviso de "não consegui conferir", sem repetir mais que uma vez por hora.
- Várias quedas seguidas: uma por queda confirmada, com intervalo mínimo entre avisos.
- Mensagem já processada: ignorada pela chave única do provedor.

## Critérios de aceite

- Contrato: suspeita descartada com `open`; confirmação em duas leituras gera um aviso; Evolution mudo gera o outro texto.
- Contrato: a volta da sessão responde uma vez em cada grupo ligado, e a causa (`device_removed` ou instabilidade) aparece no aviso.
- Prints da faixa em claro/escuro, desktop/celular, aprovados por revisor independente comparando com outra tela.

## Dúvidas

- [NEEDS CLARIFICATION: a "primeira página" é a rota `/` do painel ou a página de entrada por papel? Confirmar com Anderson onde a faixa deve aparecer.]
- ~~O Evolution expõe a busca por período e a última atividade?~~ Respondida em 30/11/2026: expõe `disconnectionAt`/código/motivo, não a última atividade do aparelho; a busca responde mas não há mensagens guardadas (ver P2).
