# Project name

One sentence that says what the project does.

## Start

1. Install the dependencies with `pnpm install`.
2. Start the dev server with `pnpm dev`.

## On each new machine

These three steps configure the machine and not the project. A new machine must
have them again, and a clone of this template must have them again. They have
no checkbox on purpose. A checkbox here travels to the next machine and reports
work that no person did on that machine.

1. Install `mise` with the package manager of the machine. Run `mise trust`,
   then `mise install`, which gets the six tools of `mise.toml`. Add
   `mise activate` to the shell configuration, so that `pnpm security` and
   `pnpm exposure` find the tools. The git hooks call `mise exec` and work without the activation.
2. Turn on commit signing with an SSH key. Run the four commands below. Then
   write one line with your email, a space, and the public key in
   `~/.ssh/allowed_signers`. The pre-push hook refuses an unsigned commit.

   ```
   git config --global gpg.format ssh
   git config --global user.signingkey ~/.ssh/id_ed25519.pub
   git config --global commit.gpgsign true
   git config --global gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers
   ```

3. Install Docker. Then start the Docker daemon. The pre-push hook runs
   `pnpm test:visual`, and that command starts the browser in the Playwright
   Docker image. Rule REPO-06.

## Get the template changes

The first `pnpm install` of a new project writes `templateCommit` in
`package.json`. This value is the commit of the template on the day that you
made the project. Commit `package.json` after that install.

To see the template changes after that commit, run `pnpm template:changes`.
The command gets the template history from GitHub. It shows one line for each
merged pull request, with the newest line first.

After you add template changes to this project, run
`pnpm template:move <commit>`. For `<commit>`, use the 12 characters at the
start of the line of the newest change that you added. The command writes the
full commit in `templateCommit`. It also shows each change from the previous
value to the new value. `pnpm template:changes` does not show these changes
again. Make sure that this project has each of them. Then commit
`package.json`.

A `SessionStart` hook runs this command and prints the same lines for the
agent. If there are no template changes, the hook prints nothing. If the
command fails or continues for more than 10 seconds, the hook prints one
warning line. Then the session starts.

## Setup list

Code or a domain is necessary for these steps. Each step is a milestone of
this project, and it occurs one time. Each step has a condition before it. Do
a step when its condition is true, then write its check. A `SessionStart` hook
prints the steps that apply at this time.

Each step starts with a key, such as `walking-skeleton`. The key is the name of the condition
in `.claude/hooks/setupChecklist.py`. You can change the words of a step. Do not
change its key. If a step has no key, the hook prints the step with a warning.

A step that the template itself completes is not a milestone of a project.
Delete that step with its condition in `.claude/hooks/setupChecklist.py`. A
clone of the template inherits the work, and a check that travels with the
clone reports work that no person did in that project.

- [ ] `github-security-updates`: The project has its own GitHub repository: turn on the Dependabot alerts in the repository settings. Then turn on the Dependabot security updates.
- [ ] `walking-skeleton`: The walking skeleton shows a name: write that name at the top of this file. It replaces `# Project name`. Then write one sentence below it.
- [ ] `domain-has-a-name`: The domain has a name: run the `domain-modeling` skill, which writes `CONTEXT.md` and `docs/adr/`.
- [ ] `first-feature-has-code`: The first feature has code: do the `graphify` setup.
- [ ] `first-feature-has-spec`: The first feature has code: copy `docs/spec-skeleton.md` to `docs/spec.md`, and write each section. The test in `scripts/spec.test.ts` names each missing heading and each section above its budget.
- [ ] `first-screen-renders`: The first screen renders: do the `impeccable` setup.
- [ ] `first-route-renders`: The first route renders: write its record in `a11y/routes.yaml` with the three axes. Then write its two golden files, `a11y/aria/_.yaml` and `a11y/focus/_.yaml` for the route `/`. The first file holds the accessibility tree in the YAML format of Playwright. The second file holds one line per Tab stop, for example `- link "Cart"`. `pnpm a11y:tree` compares the route with the two files. `pnpm a11y:keyboard` does the keyboard fuzz run on the route. Read `docs/agents/accessibility.md` first.
- [ ] `first-route-has-no-safe-mode`: The first route has no safe mode: write its record in `resilience/routes.yaml`. The record holds its core text, its safe mode, and its dependencies. Read `docs/agents/resilience.md` first.
- [ ] `first-page-ships`: The first page ships to users: run `pnpm bundle:write`. The command moves the route of that page to the stage `measured` and writes its smaller budget. Then commit `bundle/policy.yaml`. Read `docs/agents/bundle.md` first.
- [ ] `deploy-target-exists`: A deploy target exists: make the host send the Brotli files at the quality of `measure.brotli_quality` in `bundle/policy.yaml`. Rule BYTE-01 measures that quality. Keep each `.map` file and the folder `dist/.vite/` out of the upload. Rule MAP-02. Then do the four exposure steps. Copy the adapter of the host from `exposure/adapters/` to the place that the host reads. Upload the files of `reports/exposure/manifest.json` and nothing else. Write `public/.well-known/security.txt` with a `Contact` line and an `Expires` line. Set `live.url` in `exposure/policy.yaml`, add `live` to `gates`, and add the host of that URL with `:443` to `allowed-endpoints` in `.github/workflows/exposure.yml`. Then send the domain to hstspreload.org. Rules OUT-07, OUT-08, PROBE-03, and HDR-04.
- [ ] `first-interactive-component-exists`: The first interactive component exists: add `axe-core`, `@axe-core/playwright` and `html-validate`. Then turn on the axe run and the markup run in `pnpm a11y:tree` and `pnpm a11y:static`. Then write the test of each rule in `docs/agents/accessibility.md` that waits for this step, and move the rule to its layer.
- [ ] `palette-is-complete`: The palette is complete: add `apca-w3`, then turn on the APCA note of rule COLOR-07 in `pnpm a11y:tokens`.
- [ ] `ui-holds-a-primitive`: `src/shared/ui/` holds a primitive: add `@guidepup/virtual-screen-reader` and write the announce golden files. Rule EV-07 makes the result a note and not a statement about a real screen reader.
- [ ] `apps-api`: The folder `apps/api` exists: add `dependency-cruiser` with the Clean Architecture layers. Then set `server.kind` in `exposure/policy.yaml`, write the one module `server.authorize`, and give each non-public route its audience in `exposure/routes.yaml`. Read each record in the review, and read the query of each handler with a parameter. Rules ROUTE-05, ROUTE-06, and ROUTE-08.
- [ ] `first-migration-exists`: The first migration exists: set `data.kind` in `exposure/policy.yaml`. Then list each table that the role `anon` reads in `data.postgres.anon_readable`. Run the tests of the data layer on the real engine before each release. Read `docs/agents/exposure.md` first. Rules DATA-01 and DATA-08.
- [ ] `first-module-has-logic`: The first module in `src/` has logic: run `pnpm test:mutation`. Then increase the Stryker floor in `stryker.config.mjs` from 60 to the score that this project holds. On each pull request and on each push to `main`, the `Mutation` workflow runs with `--incremental`. Each Monday, the workflow runs with `--force`.

Note: `pnpm test:mutation` stops with an error while `src/` has no module to mutate. The CI job finds this condition and does not run Stryker.
