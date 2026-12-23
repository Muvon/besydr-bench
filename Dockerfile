# syntax=docker/dockerfile:1
# The base image for every arm and scenario: Besydr built for Linux, the clients, and the harness.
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
# The source files carry the time of their commit. Without `touch`, cargo's build cache takes an older
# commit for unchanged and keeps the binary of the newer one.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
	--mount=type=cache,target=/src/target \
	find . -path ./target -prune -o -type f -exec touch {} + && \
	cargo build --release --locked && cp target/release/besydr /besydr

# The full image, not the slim one: it already has git and CA certificates, so no apt run here.
FROM node:22-trixie AS tools
ARG CLAUDE_CODE_VERSION=2.1.357
ARG CODEX_VERSION=0.180.0
RUN npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} @openai/codex@${CODEX_VERSION}
ARG OCTOMIND_VERSION=0.76.7
ARG OCTOFS_VERSION=0.29.4
ARG TARGETARCH
RUN set -eu; \
	case "$TARGETARCH" in \
		amd64) target=x86_64-unknown-linux-musl ;; \
		arm64) target=aarch64-unknown-linux-musl ;; \
		*) echo "No Octomind or octofs release for $TARGETARCH" >&2; exit 1 ;; \
	esac; \
	for release in "octomind:$OCTOMIND_VERSION" "octofs:$OCTOFS_VERSION"; do \
		binary=${release%:*}; \
		version=${release#*:}; \
		archive="/tmp/$binary.tar.gz"; \
		curl -fsSL "https://github.com/muvon/$binary/releases/download/$version/$binary-$version-$target.tar.gz" -o "$archive"; \
		tar -xzf "$archive" -C /usr/local/bin "$binary"; \
		rm "$archive"; \
	done
COPY --from=besydr-build /besydr /usr/local/bin/besydr

FROM tools
# Root only: the agent runs as the user `node` and must not read hidden tests or solutions.
COPY --chmod=700 harness/ /bench/
RUN chmod 700 /bench
ENTRYPOINT ["node", "/bench/runner.mjs"]
