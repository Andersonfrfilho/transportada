#!/usr/bin/env bash
# PRODUCAO: publica o modelo `nfe.xml-cliente` (spec 349 T3), o e-mail que leva o XML da NF-e ao cliente, no modulo de
# notificacao: assunto + HTML, pt-BR, canal e-mail. Sem --confirm so mostra o plano (create/same/differs) e nao grava.
# Com --confirm grava a versao 1 (ou a proxima, com --overwrite, se o texto atual for diferente). Nunca muda o texto de uma
# versao: sempre versao nova. Somente producao. O texto e o mesmo de
# apps/api-transportada/src/nfe-xml-delivery/nfe-xml-mail-templates/xml-cliente.html.
# A saida completa vai para tmp/ops/saidas/ e o script imprime so o caminho do arquivo.
# Uso: bash <este arquivo> [--confirm] [--overwrite]
set -euo pipefail
export PATH="$HOME/.nvm/versions/node/v24.21.0/bin:$HOME/.bun/bin:$PATH"
if ! command -v railway >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; fi
command -v railway >/dev/null 2>&1 || { echo "railway nao encontrado no PATH" >&2; exit 1; }
railway whoami >/dev/null 2>&1 || { echo "railway deslogado: rode 'railway login'" >&2; exit 1; }
CONFIRM=0; OVERWRITE=0
for a in "$@"; do case "$a" in --confirm) CONFIRM=1;; --overwrite) OVERWRITE=1;; *) echo "argumento desconhecido: $a" >&2; exit 1;; esac; done
BASE="/home/miyazaki/Documents/personal/transportada/tmp/ops/saidas"; mkdir -p "$BASE"
MODO=simulacao; [ "$CONFIRM" = 1 ] && MODO=gravacao
OUT="$BASE/producao-349-publica-modelo-nfe-xml-cliente-$MODO-$(date -u +%Y%m%dT%H%M%SZ).txt"
trap 'echo "$OUT"' EXIT
JS=$(cat <<'JSEOF'
const sql = new Bun.SQL(process.env.DATABASE_URL)
const KEY = "nfe.xml-cliente"
const LOCALE = "pt-BR"
const TEMPLATES = [{"channel": "email", "body": "<table\n  role=\"presentation\"\n  width=\"100%\"\n  align=\"center\"\n  cellpadding=\"0\"\n  cellspacing=\"0\"\n  border=\"0\"\n  style=\"\n    width: 100%;\n    max-width: 620px;\n    margin: 0 auto;\n    background: #ffffff;\n    border: 1px solid #d9d4ca;\n    font-family: Arial, Helvetica, sans-serif;\n    color: #1d2b33;\n  \"\n>\n  <tr>\n    <td style=\"background: #10222c; padding: 20px 28px; border-bottom: 4px solid #d58a47\">\n      <div style=\"font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #d58a47\">\n        XML da nota fiscal\n      </div>\n      <div style=\"font-size: 22px; font-weight: bold; color: #f0f2ee; padding-top: 6px\">\n        {{transportadora}}\n      </div>\n    </td>\n  </tr>\n  <tr>\n    <td style=\"padding: 28px 28px 8px\">\n      <h1 style=\"margin: 0 0 16px; font-size: 20px; line-height: 1.3\">NF-e {{nota}}</h1>\n      <!-- mensagem -->\n      <p style=\"margin: 0 0 12px; font-size: 15px; line-height: 1.6\">Olá,</p>\n      <p style=\"margin: 0; font-size: 15px; line-height: 1.6\">\n        Segue em anexo o XML da NF-e {{nota}}, da carga transportada por {{transportadora}}. Enviado\n        em {{data}}.\n      </p>\n      <!-- /mensagem -->\n    </td>\n  </tr>\n  <tr>\n    <td style=\"padding: 8px 28px\">\n      <table\n        role=\"presentation\"\n        width=\"100%\"\n        cellpadding=\"0\"\n        cellspacing=\"0\"\n        border=\"0\"\n        style=\"border: 1px solid #d9d4ca; font-size: 14px; line-height: 1.5\"\n      >\n        <tr>\n          <td style=\"padding: 10px 14px; color: #5a6b74; width: 34%\">Nota</td>\n          <td style=\"padding: 10px 14px; font-weight: bold\">{{nota}}</td>\n        </tr>\n        <tr>\n          <td style=\"padding: 10px 14px; color: #5a6b74; border-top: 1px solid #d9d4ca\">\n            Emitente\n          </td>\n          <td style=\"padding: 10px 14px; border-top: 1px solid #d9d4ca\">{{emitente}}</td>\n        </tr>\n        <tr>\n          <td style=\"padding: 10px 14px; color: #5a6b74; border-top: 1px solid #d9d4ca\">Valor</td>\n          <td style=\"padding: 10px 14px; border-top: 1px solid #d9d4ca\">{{valor}}</td>\n        </tr>\n        <tr>\n          <td style=\"padding: 10px 14px; color: #5a6b74; border-top: 1px solid #d9d4ca\">\n            Chave de acesso\n          </td>\n          <td\n            style=\"\n              padding: 10px 14px;\n              border-top: 1px solid #d9d4ca;\n              font-family: 'Courier New', monospace;\n              font-size: 12px;\n              word-break: break-all;\n            \"\n          >\n            {{chaveAcesso}}\n          </td>\n        </tr>\n      </table>\n    </td>\n  </tr>\n  <tr>\n    <td style=\"padding: 8px 28px 20px; font-size: 13px; line-height: 1.6; color: #5a6b74\">\n      O arquivo anexo é o XML original da nota, sem nenhuma alteração. Dúvidas? Fale com o\n      escritório: {{contatoEscritorio}}.\n    </td>\n  </tr>\n  <tr>\n    <td style=\"padding: 0 28px 24px; font-size: 14px; line-height: 1.5\">\n      Atenciosamente,<br />\n      <b>{{transportadora}}</b>\n    </td>\n  </tr>\n</table>\n", "subject": "NF-e {{nota}} — XML de {{emitente}}"}]
const CONFIRM = process.env.CONFIRM === "1", OVERWRITE = process.env.OVERWRITE === "1"
const out = { modo: CONFIRM ? "GRAVOU" : "SIMULACAO (nada gravado)", chave: KEY, canais: [] }
const companies = await sql`select id::text as id from companies`
if (companies.length !== 1) out.erro = "esperava 1 empresa, achei " + companies.length
else {
  const companyId = companies[0].id
  out.empresa = companyId
  for (const t of TEMPLATES) {
    const subject = t.subject
    const [active] = await sql`select version, body, coalesce(subject, '') as subject from notification.templates
      where company_id = ${companyId}::uuid and key = ${KEY} and channel = ${t.channel} and locale = ${LOCALE} and active
      order by version desc limit 1`
    const verdict = !active ? "create" : (active.body === t.body && active.subject === subject) ? "same" : "differs"
    const item = { canal: t.channel, veredito: verdict, versaoAtiva: active ? active.version : null, assunto: subject }
    if (verdict === "differs" && !OVERWRITE) item.aviso = "ja existe um texto diferente (talvez editado na tela): use --overwrite para criar versao nova"
    const write = CONFIRM && (verdict === "create" || (verdict === "differs" && OVERWRITE))
    if (write) {
      const [last] = await sql`select coalesce(max(version), 0)::int as v from notification.templates
        where company_id = ${companyId}::uuid and key = ${KEY} and channel = ${t.channel} and locale = ${LOCALE}`
      const next = last.v + 1
      await sql.begin(async (tx) => {
        await tx`update notification.templates set active = false where company_id = ${companyId}::uuid and key = ${KEY} and channel = ${t.channel} and locale = ${LOCALE} and active`
        await tx`insert into notification.templates (company_id, key, channel, locale, version, subject, body, active)
          values (${companyId}::uuid, ${KEY}, ${t.channel}, ${LOCALE}, ${next}, ${subject}, ${t.body}, true)`
      })
      item.gravouVersao = next
    }
    out.canais.push(item)
  }
}
console.log("__RESULT__" + JSON.stringify(out, null, 1))
await sql.close()
JSEOF
)
ENC=$(printf '%s' "$JS" | base64 -w0)
railway ssh -s api -e production -- sh -c "echo $ENC | base64 -d > /tmp/m349.mjs && CONFIRM=$CONFIRM OVERWRITE=$OVERWRITE bun /tmp/m349.mjs; rm -f /tmp/m349.mjs" 2>&1 | sed -n '/__RESULT__/,$p' | sed 's/__RESULT__//' > "$OUT" || true
[ -s "$OUT" ] || echo "sem resultado: confira o railway ssh (servico api, ambiente production)" > "$OUT"
