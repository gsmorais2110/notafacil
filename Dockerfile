# syntax=docker/dockerfile:1
# Imagem do NotaFácil (Node 24 + Postgres/Supabase externo).
# O app nao guarda estado local relevante: fotos ficam no Supabase Storage.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Variaveis de ambiente sao injetadas em runtime (compose). Nao copiar .env.
EXPOSE 3000
USER node
CMD ["node", "server.mjs"]
