FROM node:22-alpine
WORKDIR /app
COPY package.json server.js db.js ./
COPY public ./public
# The ledger database lives here; docker-compose keeps it in a named volume.
RUN mkdir -p /app/data && chown node:node /app/data
ENV PORT=3000 DATA_DIR=/app/data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
