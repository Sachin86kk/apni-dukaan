FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json server.mjs whatsapp.mjs sender.mjs google-auth.mjs ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && node --check server.mjs
COPY public ./public
COPY scripts ./scripts
COPY test/upi-partial.test.mjs ./test/upi-partial.test.mjs
COPY test/whatsapp.test.mjs ./test/whatsapp.test.mjs
RUN node --test test/upi-partial.test.mjs test/whatsapp.test.mjs
RUN mkdir -p /app/data && chown -R node:node /app
ENV PORT=3000 DB_PATH=/app/data/dukaan.sqlite
EXPOSE 3000
# Railway mounts a new volume after build; prepare it, then drop privileges.
CMD ["node","--input-type=module","-e","import { chownSync, chmodSync } from 'node:fs'; if (process.getuid() === 0) { chownSync('/app/data',1000,1000); chmodSync('/app/data',0o700); process.initgroups('node','node'); process.setgid('node'); process.setuid('node'); } await import('./server.mjs');"]
