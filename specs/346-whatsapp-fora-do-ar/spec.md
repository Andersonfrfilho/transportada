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

### P2 — Recuperar o período fora do ar

**Given** a sessão voltou a `open` **When** o sistema busca no Evolution as mensagens desde a queda dos chats ligados **Then** reprocessa sem duplicar (`provider_message_id`); comando de ação (saí, cheguei, entreguei, ocorrência) vira pendência para o operador confirmar em `/pendencias` com o horário original; pedido de menu recebe uma resposta única no grupo dizendo que o robô voltou.

### P3 — Fallback por e-mail

**Given** a contratante tem canal em grupo e a sessão está fora **Then** o aviso de ocorrência sai por e-mail (spec 274) enquanto durar a queda.

## Requisitos funcionais

- RF1 Guardar o horário da queda e da volta; um aviso por queda, outro na volta com o resumo.
- RF2 Conferência ao vivo antes de qualquer aviso, usando `getConnectionState` (RF do Evolution já existente).
- RF3 Destinatários: quem tem `whatsapp.connect` (papel ou grupo), pelo módulo de notificação (spec 034/286); modelo editável em Notificações.
- RF4 Faixa na primeira página, ligada à permissão `whatsapp.connect`, com componentes padrão do design system.
- RF5 O cliente do Evolution ganha busca de mensagens por período (hoje só estado, QR, número, logout e grupos).
- RF6 Ressalva: o Evolution só devolve o que o aparelho sincronizou; a pendência manual é a rede de segurança.

## Requisitos não funcionais

- Sem alarme falso: nenhum aviso sem confirmação ao vivo. Segredos e QR nunca em log.
- Migrations aditivas; correção passa por staging; o que alterar produção entra no runbook.

## Casos extremos e falhas

- Evolution inalcançável: aviso de "não consegui conferir", sem repetir mais que uma vez por hora.
- Várias quedas seguidas: uma por queda confirmada, com intervalo mínimo entre avisos.
- Mensagem já processada: ignorada pela chave única do provedor.

## Critérios de aceite

- Contrato: suspeita descartada com `open`; confirmação em duas leituras gera um aviso; Evolution mudo gera o outro texto.
- Contrato: reprocesso não duplica e comando de ação vira pendência, nunca lançamento automático.
- Prints da faixa em claro/escuro, desktop/celular, aprovados por revisor independente comparando com outra tela.

## Dúvidas

- [NEEDS CLARIFICATION: a "primeira página" é a rota `/` do painel ou a página de entrada por papel? Confirmar com Anderson onde a faixa deve aparecer.]
- [NEEDS CLARIFICATION: o Evolution de staging expõe a busca de mensagens por período e a última atividade do aparelho? Testar antes da T4.]
