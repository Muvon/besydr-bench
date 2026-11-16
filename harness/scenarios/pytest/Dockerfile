# syntax=docker/dockerfile:1
# Image of the scenario "pytest": the tools of the base image plus Python, pytest's dependencies,
# and a copy of the pytest repository that only root can read. Build with ./run.sh build pytest,
# after harness/scenarios/pytest/history.sh has cloned the repository into .build/pytest.git.
FROM besydr-bench-tools

# Plain HTTP to the Debian mirror came back altered on this network, so apt uses HTTPS.
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
	&& apt-get update \
	&& apt-get install -y --no-install-recommends python3 python3-venv \
	&& rm -rf /var/lib/apt/lists/*

# pytest's own dependencies and those of its test suite, without pytest itself: the agent and
# the hidden tests run the pytest of the work folder, through PYTHONPATH.
RUN python3 -m venv /opt/pyenv \
	&& /opt/pyenv/bin/pip install --no-cache-dir 'pytest[dev]' \
	&& /opt/pyenv/bin/pip uninstall -y pytest

# The whole history, later commits included, so it must stay unreadable for the agent.
COPY --chmod=700 .build/pytest.git /bench/repos/pytest.git
RUN git config --system --add safe.directory '*' \
	&& git --git-dir=/bench/repos/pytest.git config uploadpack.allowAnySHA1InWant true

# Root only, as in the base image.
COPY --chmod=700 harness/ /bench/
RUN chmod 700 /bench
ENTRYPOINT ["node", "/bench/runner.mjs"]
