FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
RUN npm ci
COPY frontend frontend
COPY backend backend
COPY tests tests
RUN npm run build

FROM build AS production
RUN npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=production /app/node_modules node_modules
COPY --from=production /app/backend backend
COPY tests tests
COPY package.json .
COPY --from=production /app/frontend/dist frontend/dist
USER node
EXPOSE 3000
CMD ["node","backend/dist/server.js"]
