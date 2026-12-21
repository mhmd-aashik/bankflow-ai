FROM oven/bun:1.4.4 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
RUN bunx nx build accounts-service
RUN cd dist/apps/accounts-service && bun install --production --frozen-lockfile

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/dist/apps/accounts-service ./
USER node
EXPOSE 3001
CMD ["node", "main.js"]
