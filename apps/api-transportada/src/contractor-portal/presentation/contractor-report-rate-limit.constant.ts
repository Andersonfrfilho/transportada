/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T5.2 M1: balde único (por empresa e usuário, no Postgres) das rotas de relatório do portal. A atualização
 * automática refaz 4 relatórios por aba a cada 60 s (quebras, rota, etapas da ocorrência, tempo no cliente): 4 × 5
 * rodadas por janela de 5 min = 20 por aba, mais a carga inicial (4). Duas abas ficam em ~48; 120 deixa folga para
 * quatro abas sem que o excesso do mesmo usuário (laço de script) vire carga ilimitada no banco.
 */
export const CONTRACTOR_REPORT_RATE_LIMIT = {
  maxRequests: 120,
  scope: 'contractor-report',
  store: 'postgres',
  windowSeconds: 300,
} as const
