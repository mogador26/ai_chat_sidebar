# syntax=docker/dockerfile:1
#
# Teste, vérifie et empaquette l'extension Firefox « AI Chat Sidebar ».
#
#   Paquets .xpi / .zip dans ./dist (tests + lint exécutés avant) :
#       docker build --output type=local,dest=dist .
#
#   Tests et lint seuls (CI) :
#       docker build --target check .
#
#   Paquet signé par Mozilla (clés API créées sur addons.mozilla.org) — le manifest.json doit avoir un
#   identifiant `browser_specific_settings.gecko.id` propre à vous (pas `@example.com`) :
#       docker build --target signed --secret id=amo_key,env=WEB_EXT_API_KEY \
#                    --secret id=amo_secret,env=WEB_EXT_API_SECRET --output type=local,dest=signed .
#
# Aucun port exposé, aucun processus de longue durée : l'image sert uniquement à produire des fichiers.

ARG NODE_VERSION=22

# ---- Dépendances (couche mise en cache tant que package*.json ne change pas) ------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
ENV CI=true \
    NPM_CONFIG_UPDATE_NOTIFIER=false
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund

# ---- Sources ----------------------------------------------------------------------------------------
FROM deps AS source
COPY . .

# ---- Vérifications : tests (serveurs simulés + jsdom) puis analyse web-ext ---------------------------
FROM source AS check
RUN npm test && npm run lint

# ---- Empaquetage (échoue si les vérifications échouent) ---------------------------------------------
FROM check AS build
RUN npm run build \
 && for f in dist/*.zip; do cp "$f" "${f%.zip}.xpi"; done \
 && ls -l dist

# ---- Signature Mozilla (optionnelle) : les clés passent par des secrets BuildKit, jamais dans l'image -
FROM build AS sign
RUN --mount=type=secret,id=amo_key \
    --mount=type=secret,id=amo_secret \
    WEB_EXT_API_KEY="$(cat /run/secrets/amo_key)" \
    WEB_EXT_API_SECRET="$(cat /run/secrets/amo_secret)" \
    npm run sign

FROM scratch AS signed
COPY --from=sign /app/web-ext-artifacts/ /

# ---- Dernière étape = cible par défaut : seuls les paquets sortent de l'image ----------------------
FROM scratch AS artifacts
COPY --from=build /app/dist/ /
