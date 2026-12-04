set -euo pipefail

# `--import-realm` ignora realm já existente: nada do `realm.json` alcança um realm criado. Sem este
# passo a configuração de realm vira desejo — o arquivo passa em review, o deploy fica verde, e o
# realm segue como estava. Foi assim que o tema de login ficou fora do ar por quatro dias.
#
# Duas metades, e a segunda é a que importa: aplicar o que o arquivo declara, e **conferir no ar** que
# a página de login serve o nosso tema. Realm apontando para tema ausente da imagem cai no padrão do
# Keycloak sem erro nenhum — o cliente vê a tela errada e o pipeline, verde.

readonly REALM=transportada
readonly LOGIN_THEME=transportada
readonly SMOKE_CLIENT_ID=account-console
# O caminho sai da posição do próprio script, não do diretório de quem o chamou: caminho relativo
# funcionaria no runner (que roda da raiz) e falharia em qualquer outro lugar — inclusive no contrato
# que executa este arquivo de um diretório temporário.
readonly REPOSITORY_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly REDIRECT_URIS_FILE="$REPOSITORY_ROOT/realm/spa-redirect-uris.json"
readonly REALM_FILE="$REPOSITORY_ROOT/deploy/keycloak/realm.json"

: "${TARGET_ENVIRONMENT:?TARGET_ENVIRONMENT é obrigatório}"

variables="$(railway variables --service keycloak --environment "$TARGET_ENVIRONMENT" --json)"
base_url="$(printf '%s' "$variables" | jq -r '.KC_HOSTNAME // empty')"
# O segredo nunca é ecoado: entra em variável, sai no corpo do POST.
client_secret="$(printf '%s' "$variables" | jq -r '.KEYCLOAK_ADMIN_CLIENT_SECRET // empty')"

if [ -z "$base_url" ] || [ -z "$client_secret" ]; then
  echo "::error::keycloak do ambiente $TARGET_ENVIRONMENT sem KC_HOSTNAME ou credencial de admin"
  exit 1
fi

# Placeholder do realm.json sem variável no serviço chega à instalação nova como texto literal na origem
# de login (`${KEYCLOAK_CLIENT_ORIGIN}/auth/callback`), e o login recusa a origem sem erro nenhum. Realm
# que já existe não lê nada disto, então o serviço no ar não cai; o que reprova é o release.
missing_origins=""
for placeholder in $(grep -o '\${KEYCLOAK_[A-Z_]*ORIGIN}' "$REALM_FILE" | sort -u); do
  name="${placeholder#\$\{}"
  name="${name%\}}"
  if [ -z "$(printf '%s' "$variables" | jq -r --arg name "$name" '.[$name] // empty')" ]; then
    missing_origins="$missing_origins $name"
  fi
done

if [ -n "$missing_origins" ]; then
  echo "::error::keycloak do ambiente $TARGET_ENVIRONMENT sem a variável de origem do realm.json:$missing_origins"
  exit 1
fi

# O deploy da identidade volta quando o Railway marca o serviço como `SUCCESS`, e isso acontece antes de o
# Keycloak terminar de subir (28/10/2026: duas execuções seguidas receberam 502 no token, com o Keycloak ainda
# no `Starting Container`). Sem esta espera, um deploy de identidade que dá certo reprova a API inteira, e
# os jobs seguintes (worker, painel, motorista) ficam pulados com as migrations por rodar.
readonly READY_TIMEOUT_SECONDS="${KEYCLOAK_READY_TIMEOUT_SECONDS:-300}"
readonly READY_INTERVAL_SECONDS="${KEYCLOAK_READY_INTERVAL_SECONDS:-5}"
waited=0
until [ "$(curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' \
  "$base_url/realms/$REALM/.well-known/openid-configuration" || true)" = 200 ]; do
  if [ "$waited" -ge "$READY_TIMEOUT_SECONDS" ]; then
    echo "::error::o keycloak do ambiente $TARGET_ENVIRONMENT não respondeu ao discovery do realm $REALM em ${READY_TIMEOUT_SECONDS}s"
    exit 1
  fi
  echo "keycloak ainda não responde; nova tentativa em ${READY_INTERVAL_SECONDS}s"
  sleep "$READY_INTERVAL_SECONDS"
  waited=$((waited + READY_INTERVAL_SECONDS))
done

token="$(curl --silent --show-error --fail --max-time 30 \
  --request POST "$base_url/realms/$REALM/protocol/openid-connect/token" \
  --data grant_type=client_credentials \
  --data client_id=transportada-admin \
  --data-urlencode "client_secret=$client_secret" \
  | jq -r '.access_token // empty')"

if [ -z "$token" ]; then
  echo "::error::o service account transportada-admin não obteve token no realm $REALM"
  exit 1
fi

current_theme="$(curl --silent --show-error --fail --max-time 30 \
  --header "Authorization: Bearer $token" \
  "$base_url/admin/realms/$REALM" \
  | jq -r '.loginTheme // empty')"

if [ "$current_theme" = "$LOGIN_THEME" ]; then
  echo "realm $REALM: loginTheme já é $LOGIN_THEME"
else
  echo "realm $REALM: loginTheme '$current_theme' → '$LOGIN_THEME'"
  curl --silent --show-error --fail --max-time 30 \
    --request PUT "$base_url/admin/realms/$REALM" \
    --header "Authorization: Bearer $token" \
    --header 'content-type: application/json' \
    --data "$(jq --null-input --arg theme "$LOGIN_THEME" '{loginTheme: $theme}')"
fi

# `--import-realm` ignora realm que já subiu, então a opção só alcança ambiente existente por aqui.
# Ela precisa estar ligada porque a edição de login do painel a exige: com ela desligada — o padrão
# do Keycloak — o Admin API recusa a troca com 400, e o operador só descobre ao salvar.
current_edit_username="$(curl --silent --show-error --fail --max-time 30 \
  --header "Authorization: Bearer $token" \
  "$base_url/admin/realms/$REALM" \
  | jq -r '.editUsernameAllowed // false')"

if [ "$current_edit_username" = "true" ]; then
  echo "realm $REALM: editUsernameAllowed já está ligado"
else
  echo "realm $REALM: editUsernameAllowed '$current_edit_username' → 'true'"
  curl --silent --show-error --fail --max-time 30 \
    --request PUT "$base_url/admin/realms/$REALM" \
    --header "Authorization: Bearer $token" \
    --header 'content-type: application/json' \
    --data '{"editUsernameAllowed": true}'
fi

# O "Continuar conectado" da tela de senha só existe com `rememberMe` ligado, e os dois prazos vão no
# mesmo PUT: zerados, o Keycloak cai nos da sessão comum e a sessão lembrada morre em 30 minutos. Os
# valores saem do `realm.json`, a mesma fonte da instalação nova — nunca uma segunda cópia aqui.
# A sessão comum entra no mesmo grupo: o padrão do Keycloak (30 min parada, 10 h de teto) derrubava o
# painel de quem saía da mesa e voltava, com `REFRESH_TOKEN_ERROR "Token is not active"` (10/11/2026).
readonly REMEMBER_ME_FIELDS='{rememberMe, ssoSessionIdleTimeout, ssoSessionMaxLifespan, ssoSessionIdleTimeoutRememberMe, ssoSessionMaxLifespanRememberMe}'
declared_remember_me="$(jq --compact-output --sort-keys "$REMEMBER_ME_FIELDS" "$REALM_FILE")"
current_remember_me="$(curl --silent --show-error --fail --max-time 30 \
  --header "Authorization: Bearer $token" \
  "$base_url/admin/realms/$REALM" \
  | jq --compact-output --sort-keys "$REMEMBER_ME_FIELDS")"

if [ "$current_remember_me" = "$declared_remember_me" ]; then
  echo "realm $REALM: continuar conectado já está como o realm.json declara"
else
  echo "realm $REALM: continuar conectado $current_remember_me → $declared_remember_me"
  curl --silent --show-error --fail --max-time 30 \
    --request PUT "$base_url/admin/realms/$REALM" \
    --header "Authorization: Bearer $token" \
    --header 'content-type: application/json' \
    --data "$declared_remember_me"
fi

# Algoritmo de assinatura do access token (spec 347): RSA está a caminho da aposentadoria (NIST IR
# 8547: depreciado em 2030, proibido em 2035) e Ed25519 é a curva com menos armadilha de
# implementação. A troca é por ambiente, declarada em `realm/signature-algorithm.json`.
#
# ⚠️ **Acrescenta, nunca remove**, a mesma regra dos callbacks: a chave RSA continua no JWKS para os
# tokens já emitidos validarem até expirar. Removê-la é decisão manual (T007), não efeito de deploy.
# O contrato aponta outro arquivo para exercitar a volta a RS256 sem depender do que os ambientes declaram.
readonly SIGNATURE_ALGORITHM_FILE="${KEYCLOAK_SIGNATURE_ALGORITHM_FILE:-$REPOSITORY_ROOT/realm/signature-algorithm.json}"
declared_algorithm="$(jq -r --arg env "$TARGET_ENVIRONMENT" '.[$env] // empty' "$SIGNATURE_ALGORITHM_FILE")"

case "$declared_algorithm" in
  RS256 | EdDSA) ;;
  *)
    echo "::error::$SIGNATURE_ALGORITHM_FILE declara '${declared_algorithm:-nada}' para $TARGET_ENVIRONMENT; só RS256 ou EdDSA"
    exit 1
    ;;
esac

if [ "$declared_algorithm" = "EdDSA" ]; then
  realm_id="$(curl --silent --show-error --fail --max-time 30 \
    --header "Authorization: Bearer $token" \
    "$base_url/admin/realms/$REALM" | jq -r '.id')"
  eddsa_providers="$(curl --silent --show-error --fail --max-time 30 \
    --header "Authorization: Bearer $token" \
    --get "$base_url/admin/realms/$REALM/components" \
    --data-urlencode 'type=org.keycloak.keys.KeyProvider' \
    | jq '[.[] | select(.providerId == "eddsa-generated")] | length')"

  if [ "$eddsa_providers" -gt 0 ]; then
    echo "realm $REALM: a chave eddsa-generated já existe"
  else
    echo "realm $REALM: criando a chave eddsa-generated (Ed25519)"
    # Prioridade acima da `rsa-generated` (100): com as duas ativas, o Keycloak assina com a maior.
    curl --silent --show-error --fail --max-time 30 \
      --request POST "$base_url/admin/realms/$REALM/components" \
      --header "Authorization: Bearer $token" \
      --header 'content-type: application/json' \
      --data "$(jq --null-input --arg parent "$realm_id" '{
        name: "eddsa-generated",
        providerId: "eddsa-generated",
        providerType: "org.keycloak.keys.KeyProvider",
        parentId: $parent,
        config: {
          priority: ["200"],
          enabled: ["true"],
          active: ["true"],
          eddsaEllipticCurveKey: ["Ed25519"]
        }
      }')"
  fi
fi

current_algorithm="$(curl --silent --show-error --fail --max-time 30 \
  --header "Authorization: Bearer $token" \
  "$base_url/admin/realms/$REALM" \
  | jq -r '.defaultSignatureAlgorithm // "RS256"')"

if [ "$current_algorithm" = "$declared_algorithm" ]; then
  echo "realm $REALM: defaultSignatureAlgorithm já é $declared_algorithm"
else
  echo "realm $REALM: defaultSignatureAlgorithm '$current_algorithm' → '$declared_algorithm'"
  curl --silent --show-error --fail --max-time 30 \
    --request PUT "$base_url/admin/realms/$REALM" \
    --header "Authorization: Bearer $token" \
    --header 'content-type: application/json' \
    --data "$(jq --null-input --arg alg "$declared_algorithm" '{defaultSignatureAlgorithm: $alg}')"
fi

# Confere no ar: o padrão gravado e, para EdDSA, a chave publicada no JWKS. Padrão EdDSA sem chave
# Ed25519 ativa faz o Keycloak falhar ao emitir token — ninguém entra.
stored_algorithm="$(curl --silent --show-error --fail --max-time 30 \
  --header "Authorization: Bearer $token" \
  "$base_url/admin/realms/$REALM" \
  | jq -r '.defaultSignatureAlgorithm // "RS256"')"

if [ "$stored_algorithm" != "$declared_algorithm" ]; then
  echo "::error::o realm $REALM ficou com defaultSignatureAlgorithm '$stored_algorithm', não '$declared_algorithm'"
  exit 1
fi

published_keys="$(curl --silent --show-error --fail --max-time 30 \
  "$base_url/realms/$REALM/protocol/openid-connect/certs")"

if [ "$declared_algorithm" = "EdDSA" ] \
  && [ "$(printf '%s' "$published_keys" | jq '[.keys[] | select(.kty == "OKP" and .crv == "Ed25519" and .use == "sig")] | length')" -eq 0 ]; then
  echo "::error::o JWKS do realm $REALM não publica chave Ed25519 de assinatura"
  exit 1
fi

if [ "$(printf '%s' "$published_keys" | jq '[.keys[] | select(.kty == "RSA" and .use == "sig")] | length')" -eq 0 ]; then
  echo "::warning::o JWKS do realm $REALM não publica mais chave RSA: tokens RS256 ainda válidos deixam de validar"
fi

echo "realm $REALM: assina com $declared_algorithm"

# `redirectUris` não era gerenciado por lugar nenhum: o `realm.json` versionado só tem localhost, e
# staging e produção foram configurados à mão. O portal do contratante nasceu sem login por causa
# disso — o Keycloak recusou com `Invalid parameter: redirect_uri`, e nada no repositório dizia que
# faltava. É o mesmo padrão que deixou o tema de login fora do ar por quatro dias.
#
# ⚠️ **Acrescenta, nunca remove.** O arquivo declara o que precisa existir; o que já está no client e
# não está no arquivo é listado e mantido. Enforcar o conjunto exato seria mais "declarativo" e
# derrubaria o login de produção no primeiro deploy em que o arquivo esquecesse um callback que só
# existe no painel — e quem descobre isso é o cliente, na tela de entrar. Remover é decisão de quem
# olha os dois lados, não efeito colateral de um deploy.
declared="$(jq --arg env "$TARGET_ENVIRONMENT" '.[$env] // {}' "$REDIRECT_URIS_FILE")"

if [ "$(printf '%s' "$declared" | jq 'length')" -eq 0 ]; then
  echo "::error::$REDIRECT_URIS_FILE não declara nada para o ambiente $TARGET_ENVIRONMENT"
  exit 1
fi

for client_id in $(printf '%s' "$declared" | jq -r 'keys[]'); do
  # O status vem separado do corpo porque 403 aqui tem causa única e conserto único, e `--fail`
  # devolveria só "curl: (56)" — mensagem que não diz a ninguém o que fazer. `manage-realm` cobre o
  # realm e **não** cobre client: sem `view-clients` e `manage-clients` no service account, este
  # passo para aqui.
  lookup_status="$(curl --silent --show-error --max-time 30 --output /tmp/keycloak-client.json \
    --write-out '%{http_code}' \
    --header "Authorization: Bearer $token" \
    --get "$base_url/admin/realms/$REALM/clients" \
    --data-urlencode "clientId=$client_id")"

  if [ "$lookup_status" = 403 ]; then
    echo "::error::o service account transportada-admin não pode ler clients do realm $REALM."
    echo "::error::Conceda 'view-clients' e 'manage-clients' de realm-management a ele — hoje tem só manage-realm e manage-users."
    exit 1
  fi
  if [ "$lookup_status" != 200 ]; then
    echo "::error::a consulta do client $client_id respondeu $lookup_status"
    exit 1
  fi

  client="$(jq '.[0] // empty' /tmp/keycloak-client.json)"

  if [ -z "$client" ]; then
    echo "::error::o client $client_id não existe no realm $REALM"
    exit 1
  fi

  uuid="$(printf '%s' "$client" | jq -r '.id')"
  wanted="$(printf '%s' "$declared" | jq --arg id "$client_id" '.[$id]')"

  # Pós-logout desejado: cada origem declarada em `webOrigins` vira dois valores, separador `##`
  # (padrão do Keycloak). Acrescenta, nunca remove — a mesma regra do redirect URI acima.
  wanted_post_logout="$(printf '%s' "$wanted" | jq '[.webOrigins[] | (. + "/*"), .]')"

  # A união é calculada pelo `jq` e ordenada: sem isso, o mesmo conjunto em ordem diferente pareceria
  # mudança e o script escreveria a cada deploy.
  #
  # ⚠️ **O corpo do PUT leva TODOS os atributos atuais**, com só `post.logout.redirect.uris`
  # trocado. Um PUT parcial (só `redirectUris`/`webOrigins`) apagaria `pkce.code.challenge.method` —
  # o Keycloak aceita a omissão sem erro, e o client vira público sem PKCE em silêncio (ADR-0075 §2).
  merged="$(jq --null-input \
    --argjson current "$client" \
    --argjson wanted "$wanted" \
    --argjson wantedPostLogout "$wanted_post_logout" '
    (($current.attributes["post.logout.redirect.uris"] // "")
      | split("##") | map(select(length > 0))) as $currentPostLogout
    | (($currentPostLogout + $wantedPostLogout) | unique) as $mergedPostLogout
    | {
        redirectUris: (($current.redirectUris // []) + $wanted.redirectUris | unique),
        webOrigins: (($current.webOrigins // []) + $wanted.webOrigins | unique),
        attributes: (($current.attributes // {}) + {
          "post.logout.redirect.uris": ($mergedPostLogout | join("##"))
        })
      }')"

  added="$(jq --null-input --argjson current "$client" --argjson merged "$merged" '
    ($merged.redirectUris - ($current.redirectUris // []))
    + ($merged.webOrigins - ($current.webOrigins // []))
    + (($merged.attributes["post.logout.redirect.uris"] | split("##"))
        - (($current.attributes["post.logout.redirect.uris"] // "") | split("##")))
    | join(", ")' --raw-output)"

  if [ -z "$added" ]; then
    echo "client $client_id: os callbacks e o pós-logout declarados já estão cadastrados"
  else
    echo "client $client_id: acrescentando $added"
    curl --silent --show-error --fail --max-time 30 \
      --request PUT "$base_url/admin/realms/$REALM/clients/$uuid" \
      --header "Authorization: Bearer $token" \
      --header 'content-type: application/json' \
      --data "$merged"
  fi

  # Confere no ar, não na resposta do PUT: 204 diz que o corpo foi aceito, não que ele valeu.
  client_after="$(curl --silent --show-error --fail --max-time 30 \
    --header "Authorization: Bearer $token" \
    --get "$base_url/admin/realms/$REALM/clients" \
    --data-urlencode "clientId=$client_id")"

  missing="$(printf '%s' "$client_after" | jq --argjson wanted "$wanted" \
    --argjson wantedPostLogout "$wanted_post_logout" --raw-output '
    ($wanted.redirectUris - (.[0].redirectUris // []))
    + ($wantedPostLogout - ((.[0].attributes["post.logout.redirect.uris"] // "") | split("##")))
    | join(", ")')"

  if [ -n "$missing" ]; then
    echo "::error::o client $client_id continua sem os callbacks: $missing"
    exit 1
  fi

  # `pkce.code.challenge.method` é a guarda da reconciliação inteira: sem ela, um client público sem
  # PKCE passaria batido porque o `204` do PUT não diz o que o Keycloak de fato gravou.
  pkce_method="$(printf '%s' "$client_after" \
    | jq --raw-output '.[0].attributes["pkce.code.challenge.method"] // empty')"

  if [ "$pkce_method" != "S256" ]; then
    echo "::error::o client $client_id ficou sem pkce.code.challenge.method=S256 na reconciliação"
    exit 1
  fi
done

# A conferência é na página que o cliente abre, não no que o realm diz: o tema precisa estar na
# imagem, e o único jeito de saber é ver o CSS que a tela referencia.
#
# O `code_challenge` não é decoração: o `account-console` exige PKCE, e sem ele o Keycloak responde
# 302 para a página de erro em vez de renderizar a tela — o smoke leria "tema ausente" em todo deploy.
# O desafio é descartável; ninguém troca o código por token aqui.
login_page="$(curl --silent --show-error --fail --max-time 30 \
  --get "$base_url/realms/$REALM/protocol/openid-connect/auth" \
  --data-urlencode "client_id=$SMOKE_CLIENT_ID" \
  --data-urlencode 'response_type=code' \
  --data-urlencode 'scope=openid' \
  --data-urlencode 'code_challenge_method=S256' \
  --data-urlencode "code_challenge=$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=')" \
  --data-urlencode "redirect_uri=$base_url/realms/$REALM/account/")"

served_theme="$(printf '%s' "$login_page" \
  | grep --only-matching --extended-regexp '/login/[A-Za-z0-9._-]+/' \
  | head -1 \
  | cut -d/ -f3 || true)"

if [ "$served_theme" != "$LOGIN_THEME" ]; then
  echo "::error::a tela de login serve o tema '${served_theme:-nenhum}', não '$LOGIN_THEME'."
  echo "::error::O tema provavelmente não está na imagem: confira deploy/keycloak/Dockerfile."
  exit 1
fi

echo "realm $REALM: a tela de login serve o tema $LOGIN_THEME"
