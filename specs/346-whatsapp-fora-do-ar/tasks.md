# Tasks 346 — O WhatsApp fora do ar não pode passar despercebido

Nada começa com `[NEEDS CLARIFICATION]` aberto (spec.md § Dúvidas). Modelo por etapa entre parênteses.

- [ ] **T0** (opus) Fechar as duas dúvidas (onde fica a primeira página; busca de mensagens no Evolution de staging) e registrar o resultado aqui.
- [ ] **T1** (opus) Contrato antes: suspeita, conferência ao vivo em duas leituras, um aviso por queda, texto de "não consegui conferir" (P1).
- [ ] **T2** (opus) API/worker: detecção (webhook `close`, silêncio, `connecting` repetido), conferência ao vivo, registro de queda e volta, aviso pelo módulo de notificação a quem tem `whatsapp.connect`; modelo no seed (RF1–RF3).
- [ ] **T3** (sonnet) Painel: faixa "WhatsApp fora do ar" na primeira página, reconectar por QR, atalho para baixa pelo escritório; prints claro/escuro desktop/celular e revisor independente (RF4).
- [ ] **T4** (opus) Cliente do Evolution: busca de mensagens por período; reprocesso sem duplicar; comando de ação vira pendência em `/pendencias`; resposta única no grupo (RF5, RF6, P2).
- [ ] **T5** (sonnet) Reconexão com número diferente: aviso e marca dos grupos que o Evolution não lista mais (P2).
- [ ] **T6** (sonnet) Fallback por e-mail do aviso de ocorrência durante a queda (P3).
- [ ] **T7** (haiku) Runbook de produção, `CLAUDE.md` da API, `evidence.md`.
