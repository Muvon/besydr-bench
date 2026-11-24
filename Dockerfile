# syntax=docker/dockerfile:1
# The base image for every arm and scenario: Besydr built for Linux, Claude Code, the harness.
# A scenario that needs more (a language, a repository) has its own Dockerfile, which starts from
# the stage `tools` and copies the harness last, so a change of the harness rebuilds one layer.
# Build with ./run.sh build, which first exports the Besydr source into .build/besydr-src.

FROM rust:1-trixie AS besydr-build
# Plain HTTP to the Debian mirror came back altered on this network, so apt uses HTTPS.
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
	&& apt-get update \
	&& apt-get install -y --no-install-recommends protobuf-compiler pkg-config cmake clang \
	&& rm -rf /var/lib/apt/lists/*
# build.rs builds Besydr's record page with bun; the version is the one in ui/package.json.
COPY --from=oven/bun:1.3.14 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /src
COPY .build/besydr-src/ .
# The release profile uses full LTO and one codegen unit, which takes very long on a laptop.
# These two settings change build time and binary size, not behaviour.
ENV CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16
RUN --mount=type=cache,target=/usr/local/cargo/registry \
	--mount=type=cache,target=/src/target \
	cargo build --release --locked && cp target/release/besydr /besydr

# The full image, not the slim one: it already has git and CA certificates, so no apt run here.
FROM node:22-trixie AS tools
ARG CLAUDE_CODE_VERSION=2.1.330
ARG CODEX_VERSION=0.171.0
RUN npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} @openai/codex@${CODEX_VERSION}
COPY --from=besydr-build /besydr /usr/local/bin/besydr

FROM tools
# Root only: the agent runs as the user `node` and must not read hidden tests or solutions.
COPY --chmod=700 harness/ /bench/
RUN chmod 700 /bench
ENTRYPOINT ["node", "/bench/runner.mjs"]
