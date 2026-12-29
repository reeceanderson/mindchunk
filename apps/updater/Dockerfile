# Mindchunk updater: the docker CLI (with compose) plus Node for a tiny HTTP server.
FROM docker:28-cli
RUN apk add --no-cache nodejs tzdata
WORKDIR /app
COPY main.js server.js updater.js ./
# The CLI's own config lives here (writable); the host's login is copied in before each pull.
ENV NODE_ENV=production DOCKER_CONFIG=/root/.docker
EXPOSE 8080
# Replace the base image's entrypoint: it turns any command that is also a docker
# subcommand into `docker <command>`, and `node` is one (swarm nodes).
ENTRYPOINT ["node", "main.js"]
CMD []
