# syntax=docker/dockerfile:1
# Image of the scenario "memory": the developer image, whose anyio it uses, with this harness.
# Build after ./run.sh build developer: docker build -t besydr-bench-memory -f harness/scenarios/memory/Dockerfile .
FROM besydr-bench-developer

# Root only, as in the base image.
COPY --chmod=700 harness/ /bench/
RUN chmod 700 /bench
ENTRYPOINT ["node", "/bench/runner.mjs"]
