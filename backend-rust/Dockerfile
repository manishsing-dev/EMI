# Reproducible once Cargo.lock has been recorded from the dependency-verification job.
FROM rust:1.88-bookworm AS build
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release --locked --bin emiguard-backend

FROM debian:bookworm-slim
RUN apt-get update && apt-get install --no-install-recommends -y ca-certificates && rm -rf /var/lib/apt/lists/* \
 && useradd --system --no-create-home --uid 10001 api
COPY --from=build /build/target/release/emiguard-backend /usr/local/bin/emiguard-backend
USER 10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/emiguard-backend"]
