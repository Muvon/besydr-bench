# syntax=docker/dockerfile:1
# Image of the scenario "pytest-long": the pytest image with this harness.
# Build after ./run.sh build pytest: docker build -t besydr-bench-pytest-long -f harness/scenarios/pytest-long/Dockerfile .
FROM besydr-bench-pytest

# Root only, as in the base image.
COPY --chmod=700 harness/ /bench/
RUN chmod 700 /bench
ENTRYPOINT ["node", "/bench/runner.mjs"]
