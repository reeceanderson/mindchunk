# Mindchunk web server. Build: docker build -t mindchunk apps/web
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 PGLITE_DIR=/app/data/pglite
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.ts ./
VOLUME /app/data
# Which commit this image was built from, so the app (and the updater) can tell versions
# apart. CI passes these in; a plain local build is "dev". Kept last so they don't bust
# the build cache.
ARG APP_COMMIT=dev
ARG APP_COMMIT_MESSAGE=
ARG APP_BUILT_AT=
ENV APP_COMMIT="$APP_COMMIT" APP_COMMIT_MESSAGE="$APP_COMMIT_MESSAGE" APP_BUILT_AT="$APP_BUILT_AT"
LABEL org.opencontainers.image.source="https://github.com/reeceanderson/mindchunk" \
      org.opencontainers.image.revision="$APP_COMMIT" \
      org.opencontainers.image.created="$APP_BUILT_AT" \
      dev.mindchunk.commit-message="$APP_COMMIT_MESSAGE"
EXPOSE 3000
CMD ["npx", "next", "start"]
