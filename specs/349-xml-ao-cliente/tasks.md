# Tarefas — Feature 349

Cada etapa abre numa thread com o modelo indicado (regra de modelo por spec). Contrato antes do código. Tudo para `staging`; nada para `main` (melhoria).

- [x] **T0** Só leitura: caso de uso da 279 (envio do boleto pelo motorista), leitura do objeto de XML no storage, serviço de e-mail com anexo, política de comandos do bot e `findPlan` de destinatários; permissão da mensagem ao cliente; contrato de paridade das frases de andamento. Resultado em `evidence.md`. — Modelo: sonnet
- [x] **T1** [contrato primeiro] Migration aditiva (`needs_nfe_xml`, `purpose='nfe_xml'`, `trip_stops.nfe_xml_required`, destinatários da parada, `nfe_xml_deliveries`) + rollback que recusa com linha gravada; rota do motorista e do painel com corpo estrito; testes CA06/CA07. — Modelo: opus
- [x] **T2** Caso de uso `SendNfeXmlToClient` (D3–D8): destinatários, anexo com conferência de hash, idempotência, limite, registro, frase na linha do tempo; resposta a quem pediu. — Modelo: opus
- [x] **T2b** Envio automático no despacho da viagem (decisão do Anderson, 01/12) e no vínculo tardio de nota (D12): gatilho idempotente, "não enviado" com motivo, CA08. — Modelo: opus
- [x] **T3** Modelo `nfe.xml-cliente` no módulo de notificações (HTML + assunto) com teste da régua de variáveis; script de staging com simulação primeiro (`--confirm` grava versão nova). — Modelo: sonnet
- [x] **T4** Painel: cadastro do cliente (marca + e-mails `nfe_xml`) e criação/edição da rota (marca e e-mails por parada, "guardar no cadastro"); componentes padrão; pt-BR/en; prints claro/escuro, desktop/celular (CA08). — Modelo: sonnet
- [x] **T5** App do motorista: botão e folha de envio, estado enviado, destaque na parada marcada, fila offline; componentes padrão; prints (CA08). — Modelo: sonnet
- [x] **T6** Bot: comando "enviar xml", escolha da nota, confirmação, resposta no grupo e no 1:1, expiração; testes CA04. — Modelo: opus
- [ ] **T7** Revisão independente (subagente separado) dos prints reais de T4 e T5 contra o design system e outra tela existente. — Modelo: sonnet
- [ ] **T8** (02/12: CA01–CA03 e CA05–CA09 passaram em staging; falta CA04 pelo bot, que não tem simulador, e CA10 pela T7; ver evidence.md) Staging: marcar cliente, criar rota, enviar pelo app e pelo bot, conferir CA01–CA10 no Mailpit; runbook. Produção só com o ok do Anderson. — Modelo: sonnet
