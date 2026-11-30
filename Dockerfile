# Dein Geld: statische Seiten + Assistent (pi-durable) in einem Node-Prozess
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY agent/package.json agent/package-lock.json agent/
RUN cd agent && npm ci --omit=dev --no-audit --no-fund
COPY . .
EXPOSE 8080
CMD ["node", "--no-warnings", "agent/server.mjs"]
