# Project rules

## Folder rules

The folder `src/` obeys Feature-Sliced Design (FSD). The command `pnpm lint:fsd` starts `steiger`, which does the test.

- The layers are `app`, `pages`, `widgets`, `features`, `entities`, and `shared`. Do not make a different top-level folder in `src/`.
- A file imports only from a layer that is lower than its own layer. The sequence from top to bottom is `app`, `pages`, `widgets`, `features`, `entities`, `shared`.
- A slice does not import from a different slice on the same layer.
- A slice does not have an `index` file. Each caller imports from the file that holds the code. The `steiger` rule `fsd/public-api` is off for this reason.
- If a layer is empty, delete the folder.
- An import through the alias `@/` has no file ending. An import that starts with `./` or `../` keeps its file ending.

## Commands

| Command | Effect |
| --- | --- |
| `pnpm dev` | Starts the Vite dev server. |
| `pnpm lint` | Does the Prettier test and the ESLint test. |
| `pnpm lint:fsd` | Does the FSD test on `src/`. |
| `pnpm check` | Does the TypeScript test. |
| `pnpm limits` | Measures the 5 limits on the shape of each function. CI runs it on each pull request. |
| `pnpm verify` | Runs `pnpm lint`, `pnpm lint:fsd`, `pnpm check`, the hook tests, and the unit tests. Run it after each change. |
| `pnpm test` | Does the unit tests and the end-to-end tests. |
| `pnpm test:integration` | Does the narrow tests against the real services. |
| `pnpm test:mutation` | Does the Stryker mutation run. |
| `pnpm gate:flaky` | Runs the changed tests 10 times, in a random sequence. |
| `pnpm gates` | Runs each pipeline of `scripts/policies.ts`. Run it before each merge. |
| `pnpm pipeline:remove <name>` | Removes one pipeline. The table of its files is in `scripts/pipelineFiles.ts`. When you add a file to a pipeline, add its path there. |
| `pnpm --silent prepr` | Runs `pnpm bundle:write`, `pnpm build:dist`, `pnpm limits`, the gates that start no browser, `pnpm test:visual`, and `pnpm test:mutation`. Stops at the first failure. The push hook runs it on each push, and a failure stops the push. |
| `pnpm bundle` | Does the bundle pipeline. |
| `pnpm timing` | Does the timing pipeline. The gate `lab` builds and starts a browser. |
| `pnpm bundle:write` | Writes each smaller budget. Moves the first route with a page to the stage `measured`. |
| `pnpm explain <RULE-ID>` | Prints the rule that has this identifier. |
| `pnpm shot` | Screenshots the routes into `reports/shots/`. |
| `pnpm format` | Writes the Prettier and ESLint corrections. |

## Browser checks

To look at the app, run `pnpm shot`. The script starts the Vite dev server,
opens each route in Chromium at 1920 by 1080, writes a PNG to
`reports/shots/`, and prints the console errors of each page. Then stop the
server.

The browser tests of `playwright.config.ts` have two projects. The project
`desktop` runs each test with no tag at 1920 by 1080. The project `phone` runs
each test with the tag `@phone` at 360 by 800. Each test writes a screenshot to
`test-results/`. Each run writes the JSON report `reports/e2e.json`.

- `pnpm shot` shoots the route `/`.
- `pnpm shot / /about` shoots two routes.
- `pnpm shot --url http://localhost:5173 /` uses a server that already runs.

This script uses the Playwright in `devDependencies`. Give it first place.
The Playwright MCP server is a different install, and this project does not
depend on it. Use the MCP server to click, to type, and to read a page while it
runs. Use `pnpm shot` to make a file that a person or a CI job can read.

## An MCP server or this project

If a tool says that the code is correct or incorrect, put the tool in this
project. If a tool only helps the agent read, an MCP server is sufficient.

Three questions make the decision.

1. Must a CI job run it? A CI job has no MCP server.
2. Does it make a file that is necessary to this repository?
3. Is it necessary to a person who has no agent?

One answer of yes puts the tool in `package.json`. Three answers of no let the
tool stay in MCP. `pnpm-lock.yaml` holds a version for each tool in this
project. It holds no version for an MCP server.

## Penno's Axioms

The test rules of this project are five axioms. All the other test rules come
from one of them.

1. A test asserts behavior and not structure.
2. Only infrastructure touches the world. It exports `create()` and
   `createNull()`.
3. A green test shows something, or it does not count.
4. The failing test comes first.
5. A test is read alone.

Read `.claude/skills/penno/SKILL.md` before the first test of a task. That
file holds the rules that no tool can measure.

Two hooks enforce this. `.claude/hooks/pennoSkillGate.py` refuses a write to a
test file until the `penno` skill is loaded.
`.claude/hooks/threeLawsGate.py` refuses a write to `src/` until a test failed
after the last write to `src/`.

The git hooks are in `.githooks/`. The `prepare` script of `package.json`
points git at that directory.

## Tiger Style

Read `.claude/skills/tiger-style/SKILL.md` before the first code of a task. The
hook `.claude/hooks/tigerStyleGate.py` refuses a write to a code file until the
`tiger-style` skill is loaded. After a code write,
`.claude/hooks/tigerStyleChecklist.py` shows the checklist of the skill.

The command `pnpm limits` runs `qlty` and refuses a function that breaks one of
the 5 limits. The limits are a cognitive complexity of 15, a cyclomatic
complexity of 15, 5 parameters, a nesting depth of 4, and 70 lines. If a
function breaks a limit, divide the function. Do not increase the limit.

## Agent skills

### Issue tracker

Issues live in the GitHub Issues of this repo, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, each label string equal to its role name. See the file `triage-labels.md` in `docs/agents/`.

### Domain docs

Single-context: `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Security pipeline

The rules are in `docs/agents/security.md`. The numbers are in `security/policy.yaml`. Each rule has a layer. A tool refuses each rule of the proven layer, and each no-go line names its rule. Read the rules of the attested layer before a dependency, a workflow, a secret, a release, or a merge. The command `grep attested docs/agents/security.md` lists them. To read one rule, run `pnpm explain <RULE-ID>`. Write the sign-in of that file at the top of the first message of each task. The hook `.claude/hooks/signInGate.py` holds the first message after a tool call if the chat has no sign-in.

### Resilience pipeline

The rules are in `docs/agents/resilience.md`. The numbers are in `resilience/policy.yaml`. The rules say what the software does while one part is broken. An expected failure is a returned `Result`, and a bug is a thrown `Error`. A `try` lives only in `src/shared/infrastructure/` and in the boundary. Only the client in `src/shared/infrastructure/httpClient.ts` calls `fetch`. Each route has a record in `resilience/routes.yaml` with its core text, its safe mode, and its dependencies.

### Bundle pipeline

The rules are in `docs/agents/bundle.md`. The numbers are in `bundle/policy.yaml`. The rules put a byte limit on each route, each file, and each branch. The branch that adds a page also adds its path in `route-list.yaml` and its record in `routes`. Only `pnpm bundle:write` makes a budget smaller. Git holds no size file, because the gate builds the base commit of the branch and measures it. If advice about bundle size from a source external to this repository disagrees with a rule of that file, the rule wins.

### Exposure pipeline

The rules are in `docs/agents/exposure.md`. The numbers are in `exposure/policy.yaml`. The rules say what an anonymous visitor gets from a deployed build. The four parts are the access rules of the data layer and the audience of each route. The served set of files and the header set of each response are the other two. The function `headerSetOf` in `scripts/exposure/headers.ts` turns the policy file into the one header set. The preview server, each adapter in `exposure/adapters/`, and the probe read that set. No person edits an adapter. `pnpm exposure write` writes them. Each route of `route-list.yaml` has a record in `exposure/routes.yaml` with its audience. When a gate is red, read the section "When a gate is red" of the rule file before you change a file.

### Timing pipeline

The rules are in `docs/agents/timing.md`. The numbers are in `timing/policy.yaml`. The rules put a limit on the LCP and the INP of each route, from the median of 5 lab loads. Each route of `route-list.yaml` has a record in `timing/routes.yaml`. A record names the visible text of the control to press in `control`. A record with no control gets the Tab key and a click.
