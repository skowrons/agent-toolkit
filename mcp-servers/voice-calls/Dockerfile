FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY mcp-servers/voice-calls/package.json mcp-servers/voice-calls/
RUN npm ci --workspace=mcp-servers/voice-calls --ignore-scripts --no-audit --no-fund
COPY mcp-servers/voice-calls/tsconfig*.json mcp-servers/voice-calls/
COPY mcp-servers/voice-calls/src/ mcp-servers/voice-calls/src/
RUN npm run build -w mcp-servers/voice-calls && npm prune --omit=dev --workspace=mcp-servers/voice-calls --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/mcp-servers/voice-calls/package.json mcp-servers/voice-calls/
COPY --from=build /app/mcp-servers/voice-calls/build/ mcp-servers/voice-calls/build/
RUN mkdir -p /state && chown node:node /state
ENV XDG_STATE_HOME=/state
USER node
ENTRYPOINT ["node","mcp-servers/voice-calls/build/index.js"]
CMD ["--http","--config","/config/voice-calls.json"]
