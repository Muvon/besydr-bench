# syntax=docker/dockerfile:1
# Image of the scenario "developer": one developer who works on five projects in turn. It adds four
# projects to the pytest image, each with its own Python environment and a copy of its repository
# that only root can read. Build with ./run.sh build developer, after ./run.sh build pytest and
# harness/scenarios/developer/history.sh, which clones the repositories into .build/mirrors/.
FROM besydr-bench-pytest

# The whole history of each project, later commits included, so it must stay unreadable for the agent.
COPY --chmod=700 .build/mirrors/click.git /bench/repos/click.git
COPY --chmod=700 .build/mirrors/cattrs.git /bench/repos/cattrs.git
COPY --chmod=700 .build/mirrors/anyio.git /bench/repos/anyio.git
COPY --chmod=700 .build/mirrors/tox.git /bench/repos/tox.git
RUN for name in click cattrs anyio tox; do \
		git --git-dir=/bench/repos/$name.git config uploadpack.allowAnySHA1InWant true; \
	done

COPY harness/scenarios/developer/projects.mjs harness/scenarios/developer/install.mjs /tmp/setup/
RUN node /tmp/setup/install.mjs && rm -rf /tmp/setup && chmod -R go-rwx /bench/generated

# Root only, as in the base image.
COPY --chmod=700 harness/ /bench/
RUN chmod 700 /bench
ENTRYPOINT ["node", "/bench/runner.mjs"]
