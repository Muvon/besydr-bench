// Scenario "pytest-long": the requests of the pytest scenario in two long sessions instead of six,
// with a fold of the conversation (`/compact`) between the old sessions on top of the pytest
// scenario's own folds. A rule stated or corrected early has to hold for up to twenty requests and
// several folds in the same conversation. The report counts rules broken after a fold, and by how
// many requests ago the rule was told. Project, rules and judges are the pytest scenario's.
import { build, pytestProject } from '../pytest/scenario.mjs';
import { sessions as pytestPlan } from '../pytest/steps.mjs';

const compact = { compact: true };
const joined = (id, parts) => ({ id, steps: parts.flatMap((part, index) => (index === 0 ? part.steps : [compact, ...part.steps])) });
const [s1, s2, s3, s4, s5, s6] = pytestPlan;

export const scenario = {
	name: 'pytest-long',
	projects: { [pytestProject.folder]: pytestProject },
	sessions: build([joined(1, [s1, s2, s3]), joined(2, [s4, s5, s6])])
};
