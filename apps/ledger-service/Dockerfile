FROM oven/bun:1.4.4 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
RUN bunx nx build ledger-service
RUN cd dist/apps/ledger-service && bun install --production --frozen-lockfile

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/dist/apps/ledger-service ./
USER node
EXPOSE 3002
CMD ["node", "main.js"]
