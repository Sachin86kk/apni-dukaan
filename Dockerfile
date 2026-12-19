FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json server.mjs ./
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p /app/data && chown -R node:node /app
USER node
ENV PORT=3000 DB_PATH=/app/data/dukaan.sqlite
EXPOSE 3000
CMD ["node","server.mjs"]
