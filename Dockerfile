# syntax=docker/dockerfile:1
# Imagem do NotaFácil (Node 24 + Postgres/Supabase externo).
# O app nao guarda estado local relevante: fotos ficam no Supabase Storage.
#
# Estágio de build: compila a casca React + Astryx (web/) para public/assets.
# Estágio final: só Node + dependência de runtime (pg) + arquivos do app,
# sem React/Vite/Astryx instalados — memória de runtime igual à de antes.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.mjs ./
COPY src ./src
COPY --from=build /app/public ./public

# Variaveis de ambiente sao injetadas em runtime (compose). Nao copiar .env.
EXPOSE 3000
USER node
CMD ["node", "server.mjs"]
