#!/usr/bin/env bash
# Dispara UM erro de teste no Sentry a partir de um serviço da Railway, usando SENTRY_DSN e
# SENTRY_ENVIRONMENT que o próprio serviço tem. Não toca em banco nem em dado de negócio.
# Imprime o ambiente (sem o DSN) e o id do evento; grava tudo em tmp/ops/saidas/ e imprime só o caminho.
# Uso: bash <caminho>/sentry-erro-de-teste.sh <staging|production> [api|worker|cron]   (railway CLI logado)
set -euo pipefail
ENVIRONMENT="${1:?uso: sentry-erro-de-teste.sh <staging|production> [servico]}"
SERVICE="${2:-api}"
case "$ENVIRONMENT" in staging | production) ;; *) echo "ambiente invalido: $ENVIRONMENT" >&2; exit 2 ;; esac
DIR="${OPS_OUT_DIR:-/home/miyazaki/Documents/personal/transportada/tmp/ops/saidas}"
mkdir -p "$DIR"
OUT="$DIR/sentry-erro-de-teste-$ENVIRONMENT-$SERVICE-$(date +%Y-%m-%d-%H%M).txt"
railway ssh -p 62de4c69-216a-4335-93a0-4942c6a95c54 -s "$SERVICE" -e "$ENVIRONMENT" -- bun -e '
import * as Sentry from "@sentry/bun"
const dsn = process.env.SENTRY_DSN
const environment = process.env.SENTRY_ENVIRONMENT || process.env.APP_ENV
console.log("dsn_presente:", Boolean(dsn), "| environment:", environment)
if (!dsn) process.exit(1)
Sentry.init({ dsn, environment, sendDefaultPii: false, tracesSampleRate: 0 })
const marca = "teste-sentry-" + Date.now()
Sentry.captureException(new Error("Erro de teste do Sentry (nao e defeito) " + marca))
console.log("marca:", marca)
console.log("flush_ok:", await Sentry.flush(5000))
' 2>&1 | grep -v -i "warning" > "$OUT" || true
echo "$OUT"
