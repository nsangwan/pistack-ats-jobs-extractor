FROM apify/actor-node:22 AS builder

WORKDIR /home/myuser

COPY --chown=myuser:myuser package*.json ./
RUN npm ci --include=dev --no-audit

COPY --chown=myuser:myuser tsconfig*.json ./
COPY --chown=myuser:myuser .actor ./.actor
COPY --chown=myuser:myuser src ./src
COPY --chown=myuser:myuser tests ./tests
COPY --chown=myuser:myuser scripts ./scripts

RUN npm run build && npm prune --omit=dev --no-audit

FROM apify/actor-node:22

WORKDIR /home/myuser

COPY --from=builder --chown=myuser:myuser /home/myuser/package.json ./
COPY --from=builder --chown=myuser:myuser /home/myuser/node_modules ./node_modules
COPY --from=builder --chown=myuser:myuser /home/myuser/dist ./dist

USER myuser

CMD ["node", "--max-old-space-size=192", "dist/main.js"]
