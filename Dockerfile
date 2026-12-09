# Self-hosted TinyBench (TOOL-153): build the static site, serve it with static-web-server.
#   docker build -t tinybench .
#   docker run -p 8080:80 tinybench
# The build stage runs on the builder's own platform (the output is plain files), so the
# amd64 and arm64 images share it and only the small server stage differs.

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS build
# git: the build reads history for sitemap dates, "New" badges and the What's new launch count.
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* \
  && git config --global --add safe.directory '*'
WORKDIR /src
COPY . .
RUN npm ci --no-audit --no-fund
# No visit counter in this build; no social card images (pages point at tinybench.tools' cards).
ENV PUBLIC_TB_SELFHOST=1
# The source is public: self-hosted copies link to it too (TOOL-161, TOOL-147).
ENV PUBLIC_TB_REPO_PUBLIC=1
RUN npm run build:selfhost

FROM joseluisq/static-web-server:2
LABEL org.opencontainers.image.title="TinyBench.Tools" \
      org.opencontainers.image.description="Tiny tools that run in your browser: nothing is uploaded, works offline." \
      org.opencontainers.image.url="https://tinybench.tools" \
      org.opencontainers.image.source="https://github.com/techeretic/TinyBench.Tools"
ENV SERVER_CONFIG_FILE=/etc/sws.toml
COPY docker/sws.toml /etc/sws.toml
COPY --from=build /src/dist /public
EXPOSE 80
