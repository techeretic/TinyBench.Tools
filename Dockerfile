# Self-hosted TinyBench (TOOL-153): build the static site, serve it with static-web-server.
#   docker build -t tinybench .                           the default image, without the AI models
#   docker build --build-arg MODELS=1 -t tinybench:ai .   with them, served by the container (#57)
#   docker build --build-arg SITE_LANGUAGE=es -t tinybench:es .   Spanish and English only, opens in Spanish (#73)
#   docker build --build-arg SITE_HOME=workbench -t tinybench:workbench .   opens on the tools, with one menu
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
# MODELS=0 (default): no models/ in the image; the AI tools download each model from TinyBench's
# copy on the model hub when the person asks (#57). MODELS=1: every 'site' model is served by the container.
ARG MODELS=0
# SITE_HOME=workbench: the other home page and header (LOOK in src/lib/build.ts). Empty: the one self-hosted copies always had.
ARG SITE_HOME=
RUN export PUBLIC_TB_HOME="$SITE_HOME"; if [ "$MODELS" = 1 ]; then export PUBLIC_TB_SITE_MODELS=1 TOOLS_NO_MODELS=0; \
    else export PUBLIC_TB_SITE_MODELS=0 TOOLS_NO_MODELS=1; fi && npm run build:selfhost
# One language plus English, made from the finished site: every image shares the build above.
FROM build AS site
ARG SITE_LANGUAGE=
RUN if [ -n "$SITE_LANGUAGE" ]; then node scripts/one-language.mjs "$SITE_LANGUAGE"; fi
# No dates on the files, so a browser that knew `latest` at this address gets these pages (see one-language.mjs).
RUN if [ -n "$SITE_HOME" ]; then find dist -exec touch -d @0 {} +; fi

FROM joseluisq/static-web-server:2
LABEL org.opencontainers.image.title="TinyBench.Tools" \
      org.opencontainers.image.description="Tiny tools that run in your browser: nothing is uploaded, works offline." \
      org.opencontainers.image.url="https://tinybench.tools" \
      org.opencontainers.image.source="https://github.com/techeretic/TinyBench.Tools"
ENV SERVER_CONFIG_FILE=/etc/sws.toml
COPY docker/sws.toml /etc/sws.toml
# For health checks: one static binary, so the image still has no shell. No HEALTHCHECK here,
# because without a shell it can't follow SERVER_PORT; compose files and app catalogs set their own.
COPY --from=busybox:stable-musl /bin/wget /bin/wget
COPY --from=site /src/dist /public
EXPOSE 80
