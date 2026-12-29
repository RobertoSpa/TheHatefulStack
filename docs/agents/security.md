# Security pipeline

This file holds the rules of the security pipeline. The file `security/policy.yaml` holds each number, each list, and each deadline. A rule names a key of that file and not a value. If a rule and the policy file disagree, the policy file wins. Then correct the rule.

The rules come from industries where an error kills a person or costs millions. The sources are aviation checklists, nuclear human performance tools, the NASA flight rules, and the WHO surgical checklist. More sources are the SEC market access rule, MISRA compliance, and the OpenBSD, qmail, SQLite, and TigerBeetle projects. The last section lists them.

The pipeline runs on a private repository with a free GitHub plan. Each gate is a file in the repository, a git hook, or a Claude Code hook. No gate is a GitHub setting. A rule that applies to a public repository only says so.

## What this file does not own

Four skills own the shape of other things. This file names what must exist. It does not say how to word it.

- `bulletproof-pr` owns the text of a commit message and a pull request.
- `bulletproof-issue` owns the text of an issue and an issue comment.
- `tiger-style` owns the shape of the code.
- `penno` owns the tests.

If a rule here and one of these skills disagree, the skill wins. Then correct the rule here.

## How to read a rule

Each rule has an identifier, a category, a layer, a rule sentence, a cause, and a test. The test names the tool or the person that refuses the change.

The categories come from MISRA Compliance:2020.

- **M, mandatory.** No deviation exists. A change that breaks the rule does not merge.
- **R, required.** A deviation is possible. It must have a record in `security/deviations.yaml`, with a rationale, the approval of the user, and an expiry date. The key `deviation.max_days` gives the longest life of a deviation.
- **A, advisory.** The agent can skip the rule. The skip must have one line in the chat that names the rule and the cause.

The layer names what refuses the violation. The three layers are in the section "The three layers" of `docs/agents/accessibility.md`. A rule of this file uses the same three names, or the word `pending` of that section.

No answer is no-go. If a test gives no answer, the answer is no.

## The sign-in, before the first change to a file

The WHO surgical checklist stops the work before the first cut. The person that reads the list is not the person that does the work. Here the agent writes the list, and the user reads it. The answer to each item is the state that the agent sees, and not the word "done".

The agent finds these five answers before its first change to a file. It writes them at the top of its first message to the user, and the work does not stop for a reply.

1. Make sure that the task has a written goal and a test command. If not, put the question to the user.
2. Make sure that the branch is not `main`. If it is, make a branch.
3. Make sure that `git status` is clean. If not, stop and put the question to the user.
4. Name the files that the task will touch. Name the worst outcome if the change is incorrect.
5. Name the stop condition. This is the observation that makes the agent stop and put a question to the user.

The message has this form. Keep each label word for word, because the hook searches for the labels. A table with one row for each label is also correct.

```text
Sign-in
1. Goal: <the written goal>. Test command: <the command>
2. Branch: <the branch, not main>
3. git status: <what it showed before the first change>
4. Files: <the files that the task touches>. Worst outcome: <if the change is incorrect>
5. Stop condition: <what makes you stop and put a question to the user>
```

The hook `.claude/hooks/signInGate.py` reads each message that the agent sends after its first tool call. A tool call that only reads also counts. If the chat has no sign-in, the hook holds the message one time, and the agent sends it again with the sign-in. The hook reads only that each answer is there. The user reads if the answer is good. If the task is a question, the goal is the answer to that question, and the answer to `Files` is `none`.

The time-out before the merge is the command `pnpm gates`, which runs each pipeline. Its output is one line per gate, with the word `go` or `no-go`. The user reads that output in the proof paragraph of the pull request. No other list exists.

## 1 Source of truth

- **SOT-01 (M, proven).** Each number, each list, and each deadline of the pipeline lives in `security/policy.yaml`. Cause: two copies of a number become different. Test: `pnpm security:policy` reads each tool configuration and refuses a value that disagrees with the policy file. `pnpm security:policy` also refuses a cron line in `.github/workflows/security.yml` that disagrees with `schedule`.
- **SOT-02 (M, proven).** The command `pnpm security` is the one entry point. It runs each gate in the sequence that `gates` in `security/policy.yaml` gives. CI, the pre-push hook, and the proof paragraph of the pull request all run this one command. Cause: a gate that CI runs and the laptop does not is a gate that no person sees before the push. Test: the workflow file has one security step, and it is `pnpm security`.
- **SOT-03 (M, proven).** Each tool has its native configuration file at the path that its documentation gives. The policy file does not replace the native file. The policy file is the test of the native file. Cause: a tool that cannot read the policy file must have a file that it can read. Test: `pnpm security:policy`.
- **SOT-04 (M, proven).** A change to `security/policy.yaml` is its own pull request. It touches no other file. Cause: a threshold that moves in the same commit as the code that broke it hides the break. Test: the pre-push hook refuses a branch that changes the policy file and one more file. The step `Pull request rules` of `.github/workflows/security.yml` refuses the same pull request in CI.
- **SOT-05 (R, proven).** A number in the policy file moves only in the safe direction with no deviation record. A longer release age, a shorter deadline, and a smaller allowlist are safe. The other direction must have a deviation. Cause: SEC Rule 15c3-5 keeps the controls in the exclusive control of the firm. A threshold that loosens when the deadline is near is not a control. Test: `pnpm security:policy` compares the new file with the file on `main`.
- **DOC-01 (M, proven).** Each rule line of a rule file names one layer. Cause: a rule with no layer is a rule with no owner. Test: the policy gate of each pipeline, such as `pnpm security:policy`, refuses a rule line of its file that it cannot parse.
- **DOC-02 (M, proven).** A citation of a rule in a tracked file names a rule of one of the rule files. `RULE_FILES` in `scripts/rules.ts` is the list of the rule files. A citation is the word `Rule` and an identifier. Cause: a renumber makes a citation that sends the reader to no rule. Test: `pnpm security:policy` reads each tracked file and refuses a citation that names no rule.
- **DOC-03 (M, proven).** An identifier is a rule of one rule file only. A family of rules belongs to the file that used it first. The sequence is this file, `docs/agents/accessibility.md`, `docs/agents/resilience.md`, and `docs/agents/bundle.md`. A subsequent file puts its letter before the family, such as `ASOT`, `RSOT`, or `BSOT`. Cause: a citation of an identifier that two files hold sends the reader to two rules. Test: `pnpm security:policy` refuses an identifier that two rule files hold.
- **DOC-04 (M, proven).** Each check in the Test field of a proven rule is in the repository. A check is a package script after `pnpm`, or a tracked path. It can also be an ESLint rule that a block of `eslint.config.js` does not set to `off`. The Test field of a proven rule names one check or more. Cause: a proven rule with a missing check has no tool that refuses the violation. Test: `pnpm security:policy` refuses a missing check, and a proven rule with no check.

## 2 Repository and branch

- **REPO-01 (M, proven).** No push goes to `main`. Each change goes through a branch and a pull request. Cause: a private repository on a free plan has no ruleset, so the hook is the ruleset. Test: `.githooks/pre-push` refuses a push with the target `main`.
- **REPO-02 (M, proven).** The agent merges only when the user writes the word "merge" in the same turn. The merge command is the one that `bulletproof-pr` gives. Cause: the two-person concept of nuclear surety. One person makes the change, and a different person lets it in. Test: `.claude/hooks/mergeGate.py` refuses `gh pr merge` when a check on the pull request head failed. It also refuses when a check is not complete. The user reads the diff before the word.
- **REPO-03 (M, proven).** Each commit is signed. Cause: an impostor commit in a tag was the vector of the `tj-actions` and the Trivy compromises. Test: `commit.gpgsign` is on in the git configuration, and `.githooks/pre-push` runs `git verify-commit` on each new commit. The step `Pull request rules` of `.github/workflows/security.yml` reads the `verification` field of each commit of the pull request from the GitHub API. The setup list of `README.md` holds the step that turns signing on.
- **REPO-04 (M, proven).** The repository does not hold a binary artifact. Cause: Scorecard `Binary-Artifacts`. A binary has no readable diff. Test: `pnpm security` lists each file with an extension of `repository.binary_extensions` and refuses one that is not in `repository.binary_allowlist`. The test also accepts the baseline image that `e2e/visual.e2e.ts` gives to each route of `bundle/policy.yaml` and to each state of `e2e/states.yaml`. The function `baselinePathOf` in `scripts/baselines.ts` gives the path of each image.
- **REPO-05 (A, pending, public only).** When the repository becomes public, turn on secret scanning, push protection, and private vulnerability reporting. Turn on immutable releases and a ruleset on `main`. Write `SECURITY.md` with the deadlines of `vulnerability.deadline_days`. Cause: these are free on a public repository and paid on a private one. Test: `gh api` in the weekly `Security` run, when the repository is public. Waits for: a public repository, a selection of the project.
- **REPO-06 (M, proven).** Each route of `bundle/policy.yaml` has a screenshot baseline, and the screenshot of the route agrees with that baseline. Each state of `e2e/states.yaml` has a baseline of its own. A state is a screen that shows only after a click or a sign-in. Cause: a change of position or color passes each test that reads no screenshot. A project shipped a dropdown 26 px wide that showed only after a sign-in and a click. Test: `pnpm test:visual` refuses a missing baseline and a changed pixel. The command runs the browser in the Playwright Docker image, so each machine gives the same pixels. `.githooks/pre-push` and the `CI` workflow run the command.

## 3 Dependencies

- **DEP-01 (M, proven).** A new dependency must have a record in `security/dependencies.yaml` before the install. The record has the name, the cause, the code that the project writes without it, the count of lines of that code, and the date. Cause: Dan McKinley's boring technology rule, and the Go proverb that prefers a small copy to a small dependency. Test: `pnpm security:deps` compares `package.json` with the records and refuses a dependency with no record.
- **DEP-02 (M, proven).** A dependency that replaces fewer lines than `dependency.min_lines_replaced` is not added. The project writes the code. Cause: each dependency is code that no one in the project read. Test: `pnpm security:deps` reads the count in the record of DEP-01.
- **DEP-03 (M, proven).** The install refuses a version that is younger than `dependency.minimum_release_age_days`. Cause: the axios, chalk, and Shai-Hulud compromises were live for hours to days. A cooldown of days makes the window close before the install. Test: `minimumReleaseAge` in `pnpm-workspace.yaml`, and `pnpm security:policy` compares it with the policy.
- **DEP-04 (M, proven).** Dependabot has the same cooldown as the install. Cause: an update bot that opens a pull request for a one-hour-old version undoes DEP-03. Test: `pnpm security:policy` compares `cooldown` in `.github/dependabot.yml` with `dependency.minimum_release_age_days`.
- **DEP-05 (M, proven).** Only the packages in `dependency.allow_builds` can run a lifecycle script. Each package in that list has a rationale in `security/dependencies.yaml`. Cause: Shai-Hulud spread through `postinstall`. Test: `strictDepBuilds` and `allowBuilds` in `pnpm-workspace.yaml`.
- **DEP-06 (M, proven).** A transitive dependency from a git URL or a tarball URL is refused. Cause: a URL is not a version, and no registry signs it. Test: `blockExoticSubdeps` in `pnpm-workspace.yaml`.
- **DEP-07 (M, proven).** A dependency that had provenance in one version and has none in the next version is refused. The same applies to a trusted publisher. Only the packages in `dependency.trust_policy_exclude` can stay. Each package in that list has a rationale in `security/dependencies.yaml`. Cause: a provenance that goes away is the first sign of an account takeover. Test: `trustPolicy: no-downgrade` and `trustPolicyExclude` in `pnpm-workspace.yaml`.
- **DEP-08 (M, proven).** The install uses only the registries in `dependency.registries_allowed`. Cause: a second registry is a second trust root. Test: `pnpm security:policy` reads the lockfile.
- **DEP-09 (M, proven).** CI installs with `--frozen-lockfile`. A pull request that changes the lockfile with no change in `package.json` is a dependency update and nothing else. Cause: the lockfile is the record of what runs. Test: the workflow, and `pnpm security:deps` on the diff.
- **DEP-10 (M, proven).** Each dependency has a license in `dependency.licenses_allowed`. Cause: a license that the list does not hold is a legal risk that no test finds after the merge. Test: `pnpm security:deps` runs `osv-scanner --licenses` with the list from the policy.
- **DEP-11 (M, proven).** No dependency in the lockfile has a known vulnerability in the OSV database. Only a dependency with an entry in `osv-scanner.toml` can stay. An entry has a reason that starts with its severity, and an `ignoreUntil` date. The date is not after the deadline in `vulnerability.deadline_days` for that severity. Cause: the minimum equipment list of aviation. A broken item flies only if it is on the list, with a repair deadline. Test: `osv-scanner` reads the file, and `pnpm security:policy` refuses an expired entry.
- **DEP-12 (R, proven).** A dependency is replaced or removed when its source repository gets the lowest score of the Scorecard `Maintained` check. Only a dependency with the field `unmaintained` in its record in `security/dependencies.yaml` can stay with that score. The field gives the rationale and has no expiry date. A dependency with no score passes, because no score is not the lowest score. Cause: the `Maintained` check reads the commits and the issue replies of the maintainers. The release date of one package does not show this work. Test: `pnpm security:deps` reads the `Maintained` score from the deps.dev API and refuses a score of 0. An API error is also a refusal. A note of the gate names each dependency with no score.
- **DEP-13 (R, proven).** A dependency with an OpenSSF Scorecard score less than `dependency.scorecard_min` is not added. Only a dependency with the field `low_score` in its record in `security/dependencies.yaml` can stay with that score. The field gives the rationale and has no expiry date. A dependency with no score passes, because no score is not a low score. Cause: the score is the one number that a third party calculates. Test: `pnpm security:deps` reads the score of each direct dependency from the deps.dev API and refuses a score less than the limit. An API error is also a refusal. A note of the gate names each dependency with no score.
- **DEP-14 (M, proven).** A dependency is removed when its use is removed. A dependency with no import in `src/`, in `scripts/`, or in a configuration file is refused. Cause: dead code is attack area with no owner. Test: `pnpm security:deps` runs `knip`.
- **DEP-15 (M, proven).** A dependency is pinned to one version in `package.json`, with no range. The lockfile pins the transitive versions. Cause: a range is a promise that the author of the dependency keeps and not the project. A range also lets a new install change the output of the build. Test: `pnpm security:deps` refuses a range.

## 4 Workflows

- **CI-01 (M, proven).** Each `uses:` line pins the action to a full commit SHA, with the version in a comment. Cause: the `tj-actions` compromise moved each tag to a malicious commit. Test: `pnpm security:actions` runs `pinact run --check`, and `zizmor` with the `unpinned-uses` audit.
- **CI-02 (M, proven).** Each workflow has `permissions: {}` at the top. A job gets the one permission that it must have, at the job level. Cause: Scorecard `Token-Permissions`. Test: `pnpm security:actions` runs `zizmor` with the `excessive-permissions` audit.
- **CI-03 (M, proven).** No workflow uses `pull_request_target` or `workflow_run` with a checkout of the pull request head. Cause: the nx compromise started with a `pull_request_target` injection. Test: `pnpm security:actions` runs `zizmor` with the `dangerous-triggers` audit.
- **CI-04 (M, proven).** No expression of the form `${{ github.event... }}` goes into a `run:` step. The value goes into an environment variable first. Cause: template injection. Test: `pnpm security:actions` runs `zizmor` with the `template-injection` audit.
- **CI-05 (M, proven).** Each job starts with `step-security/harden-runner` and `egress-policy: block`. The permitted endpoints are `actions.egress_allowed`. Cause: harden-runner caught the `tj-actions` and the Trivy compromises at the network. Test: `pnpm security:policy` reads each workflow, and `zizmor`.
- **CI-06 (M, proven).** Only the action owners in `actions.owners_allowed` are permitted. Cause: each action owner is a trust root. Test: `pnpm security:actions` runs `zizmor` with the `forbidden-uses` audit, with the list from the policy.
- **CI-07 (M, proven).** No long-lived secret exists in the repository settings. A deploy or a publish uses OIDC with `id-token: write`. Cause: a stolen long-lived token was the vector of the nx and the Shai-Hulud compromises. Test: `pnpm security:actions` refuses a workflow that reads a secret other than `GITHUB_TOKEN`.
- **CI-08 (M, proven).** `zizmor` runs with the persona `actions.zizmor_persona`. Each finding is a refusal. Cause: the pedantic persona finds the cache poisoning and the artifact leaks. Test: `pnpm security:actions` runs `zizmor --persona`.
- **CI-09 (M, proven).** `actionlint` passes with no finding. Cause: a workflow with a type error is a workflow that fails at the worst time. Test: `pnpm security:actions` runs `actionlint`.
- **CI-10 (M, proven).** The `Security` workflow runs on each pull request, on each push to `main`, and one time each week. The day is `schedule.weekly_day`. Cause: a vulnerability database changes without a commit. Test: the triggers of `.github/workflows/security.yml`.
- **CI-11 (M, proven).** A scanner is a dependency. It obeys the rules of section 3. Its version is pinned. Cause: Trivy was compromised two times in 2026. Test: `pnpm security:deps`.

## 5 Source code

The shape of the code is the domain of `tiger-style`. These rules name the security sinks only.

- **CODE-01 (M, proven).** Input goes into the code in one place, through one parse function, and comes out as a typed value. No other place tests the shape of that input. Cause: langsec, and the rule "parse, do not validate". Two parsers of one format are one exploit. Test: `eslint` with the project rule that limits `JSON.parse`, `URLSearchParams`, and `fetch` responses to `src/shared/parse/`.
- **CODE-02 (M, proven).** The code does not use `eval`, `new Function`, `innerHTML`, `outerHTML`, `document.write`, or `insertAdjacentHTML`. Cause: each one is a script sink. Test: `pnpm lint` with `eslint-plugin-no-unsanitized` and `eslint-plugin-security`. These two plugins are the static analysis of the project.
- **CODE-03 (M, proven).** `dangerouslySetInnerHTML` accepts only a value from the one sanitize function in `src/shared/sanitize/`. That function uses DOMPurify with a Trusted Types policy. Cause: React has one DOM sink, and this is it. Test: `pnpm lint` with the project rule.
- **CODE-04 (R, proven).** The page ships the content security policy of Rule HDR-02 in `docs/agents/exposure.md`. That rule holds `require-trusted-types-for 'script'` for each build, and a nonce with `'strict-dynamic'` for a build with a server. Cause: OWASP ASVS chapter V3. Test: `pnpm exposure`, the gates `policy`, `output`, and `probe`.
- **CODE-05 (M, proven).** The code does not use `any`, `unknown`, `@ts-ignore`, `@ts-expect-error`, or a non-null `!`. Only a parser in `src/shared/parse/` reads `unknown`, as its input. Cause: the Google TypeScript style guide. Each one is a hole in the type proof, and a parser is the one place that closes the hole. Test: `pnpm lint`, and `pnpm check` with `strict` on.
- **CODE-06 (M, proven).** An illegal state has no type. A record of optional fields with invalid combinations becomes a union with one variant per state. A table is necessary for each type and each component that `state/no-flag-group` refuses, and for each one with an exception line for that rule. The reviewer writes the table in the chat, before the commit. The table has one row for each combination of the values. Each row is "possible" or "impossible", with the code line that shows it. One impossible row is a refusal. If each row is possible, the `eslint-disable-next-line` comment gives the cause after `--`. Cause: Jane Street, make illegal states unrepresentable. A lint rule finds the group, and only a reader knows what the values mean. Test: `state/no-flag-group`, `@typescript-eslint/switch-exhaustiveness-check`, and the table in the code review.
- **CODE-07 (M, proven).** A feature flag is deleted with its dead branch in the same pull request that ends the feature. A flag name is not used a second time. Cause: Knight Capital paid 460 million dollars in 45 minutes. A new feature used a dead flag again. Test: `pnpm security:deps` runs `knip`, which finds the dead branch. The user reads the diff for the name.
- **CODE-08 (M, proven).** The build has no warnings. A warning is an error. Cause: Power of Ten rule 10. Test: `pnpm check`, and `pnpm lint`, which runs `eslint` with `--max-warnings 0`.

## 6 Secrets

- **SEC-01 (M, proven).** No secret, token, key, or password is in a commit, in a file, in a log, or in a screenshot. Cause: a leaked secret is a never-event of section 11. Test: `.githooks/pre-commit` runs `gitleaks` on the staged files, and `pnpm security:secrets` runs `gitleaks` on the full history in CI. On a private repository, `gitleaks` is the secret scanning.
- **SEC-02 (M, attested).** A secret that touched git is rotated the same day. A deleted commit is not a rotation. The history of a repository is copied in minutes. Cause: the tokens in the chalk compromise were live in hours. Test: the never-event record of section 11 names the rotation time. Record: incident.
- **SEC-03 (M, proven).** A local secret lives in a `.env` file that `.gitignore` lists. The pre-commit hook refuses a file with the name pattern `secrets.filename_patterns`. Cause: the file is the trap. Test: `pnpm security:secrets` and `.githooks/pre-commit`.
- **SEC-04 (M, attested).** The agent does not print a secret in the chat, and does not paste one into a command. If a command must have a secret, the agent tells the user to run the command. Cause: the chat transcript is a log. Test: the user reads the chat. Record: merge.

## 7 Build and release

This section applies when the project ships an artifact or a deploy. A private repository on a free plan has no artifact attestation, so no rule has one.

- **REL-01 (R, pending).** Each release has an SBOM in the format `release.sbom_format`, made by `pnpm sbom`, as a release asset. Cause: the CISA 2026 minimum elements. Test: the release workflow. Waits for: a deploy target, the step "A deploy target exists" of the setup list in `README.md`.
- **REL-02 (M, pending).** The build is reproducible. The release workflow builds two times, in two clean directories, and compares the hash of `dist/`. A different hash is a refusal. Cause: a build that gives two outputs from one input has a hidden input. Test: the release workflow. Waits for: a deploy target, the step "A deploy target exists" of the setup list in `README.md`.
- **REL-03 (M, pending).** A published version does not change. A bad version gets a new version and a deprecation note. Cause: Semantic Versioning, and the npm registry refuses a re-publish. Test: the registry. Waits for: a deploy target, the step "A deploy target exists" of the setup list in `README.md`.
- **REL-04 (M, proven).** A publish uses trusted publishing with OIDC. No npm token exists. Cause: CI-07. Test: `pnpm security:actions` runs `zizmor` with the `use-trusted-publishing` audit.
- **REL-05 (M, pending).** A deploy goes to one target first, waits `release.bake_minutes`, and reads the alarms. Only then it goes to the rest. An alarm rolls the deploy back with no person in the loop. Cause: the AWS one-box deploy. Test: the deploy workflow. Waits for: a deploy target, the step "A deploy target exists" of the setup list in `README.md`.

## 8 Vulnerability response

- **VULN-01 (M, proven).** Each finding gets a severity S1 to S4, as `bulletproof-issue` rule B25b defines it. The severity gives the deadline from `vulnerability.deadline_days`. The clock starts at the finding. Cause: the MEL repair categories A, B, C, and D. Test: `pnpm security:policy` refuses an entry of `osv-scanner.toml` past its deadline.
- **VULN-02 (M, proven).** A finding with no fix before its deadline gets a `security` ticket, in the shape that `bulletproof-issue` gives. Cause: a finding with no ticket has no owner. Test: `pnpm security:deps` refuses an entry of `osv-scanner.toml` that no open issue with the label `security` names.
- **VULN-03 (M, proven).** The one file that accepts a finding is `osv-scanner.toml`, the key `vulnerability.accept_file`. No other ignore file exists. Cause: two ignore files are two places to look. Test: `pnpm security:policy` refuses each of these files. `.trivyignore`, `.snyk`, `.grype.yaml`, `.gitleaksignore`, and `.semgrepignore`.
- **VULN-04 (M, proven).** An entry in the accept file has an `id`, an `ignoreUntil` date, and a `reason`. The reason starts with `S1`, `S2`, `S3`, or `S4`. Cause: the deviation record of MISRA. Test: `pnpm security:policy` reads the file.

## 9 Change control

The text of a pull request is the domain of `bulletproof-pr`. That skill already gives one problem per commit and the proof paragraph. These rules are the ones that it does not have.

- **CHG-01 (M, attested).** No regression. If a behavior worked for a user and a change breaks it, the fix is a revert, and the rethink comes after. Cause: the first rule of the Linux kernel. Test: a failed test on `main` is a revert in `change.revert_hours` or fewer. Record: incident.
- **CHG-02 (M, attested).** An API change is not atomic. The change adds the new API, moves each caller in small pull requests, then deletes the previous API. Cause: Titus Winters on non-atomic refactoring. Test: code review. Record: merge.
- **CHG-03 (M, attested).** The agent deletes a guard, a fence, or a test only after it names two things. The commit that added it, and the bug that it fixed. The cause paragraph of the pull request holds the two. Cause: Chesterton's fence. Test: the user reads the paragraph. Record: merge.
- **CHG-04 (M, attested).** The agent does not rewrite a file from scratch. Cause: the code in production has fixed bugs that no one remembers. Test: the user reads the diff. Record: merge.

## 10 Agent conduct

These are the human performance tools of the nuclear industry, applied to the agent.

- **HPT-01 (M, attested).** Before a command that deletes, rewrites, force pushes, or changes a setting, the agent does STAR. Stop. Think, and write the expected result. Act on the one target. Review, and compare the result with the expected result. The four lines go in the message. Cause: the DOE human performance handbook. Test: the user reads the message. Record: merge.
- **HPT-02 (M, attested).** A command that the user must run goes through a three-way repeat-back. The agent writes the command. The user pastes the output. The agent writes what the output shows. A command with no pasted output did not run. Cause: a message with no repeat-back was not sent. Test: the agent does not continue without the output. Record: merge.
- **HPT-03 (M, attested).** When a result is not the expected result, the agent stops. It puts the work in a safe state, and it puts the question to the user. It does not continue on an assumption. Cause: stop when unsure. Test: the message ends with a question. Record: merge.
- **HPT-04 (M, attested).** When two readings disagree, the agent acts on the worse one. A passing test and a failing test are a failing test. Cause: conservative decision making. Test: the user reads the message. Record: merge.
- **HPT-05 (M, attested).** Before a merge, the agent runs `pnpm gates` and pastes its output in the chat. One `no-go` stops the merge. No answer is no-go. Cause: the launch status check. Test: the proof paragraph of the pull request holds the same output. Record: merge.
- **HPT-06 (M, attested).** During a deploy or a release, the agent does nothing else. No unrelated file, no unrelated question. Cause: the sterile flight deck rule. Test: the diff of the release pull request holds only the release. Record: merge.
- **HPT-07 (M, attested).** Any person stops the line. If the user or the agent sees a defect, the work stops, and the defect goes first. A stop is not a fault. Each stop gets one record in the file of `attestation.stops`, with its date and its cause. Cause: the andon cord. Test: `pnpm stops <FROM> <TO>` prints the count of stops between two days. The count is a health number, and a count of 0 is a problem. Record: stop.
- **HPT-08 (M, attested).** An alert with no owner and no action is deleted. Cause: Knight Capital got 97 emails before the open and no one acted. Test: each alert in the workflows names an owner and an action. Record: merge.
- **HPT-09 (M, attested).** The agent does not weaken a security measure to make a test pass, a build pass, or a task shorter. If a measure stops the task, the agent stops and reports the measure. Cause: a control that loosens when the deadline is near is not a control. Test: the user reads the message. Record: merge.

## 11 Incidents and never-events

A never-event is reportable regardless of the outcome. The list is `incident.never_events`. Each one opens an incident on the same day. The incident is a `bug` or a `security` ticket, in the shape that `bulletproof-issue` gives.

- **INC-01 (M, attested).** Each never-event and each production failure gets a postmortem in `incident.postmortem_days` or fewer. The postmortem is a file in `incident.postmortems`, with the name `YYYY-MM-DD-<slug>.md`. It has a timeline with timestamps, the impact in numbers, the five whys, and the action items with an owner and a date. It ends with two lines. How the team detected it. How the team must detect it the next time. Cause: the Amazon correction of error format. Test: the ticket closes with a link to the file. Record: incident.
- **INC-02 (M, attested).** A postmortem names no person. It names a cause. Cause: the Google blameless postmortem. Test: the user reads the file. Record: incident.
- **INC-03 (M, attested).** Each postmortem action item that changes a rule changes this file and `security/policy.yaml`. The rule gets a link to the postmortem. Cause: a flight rule has its rationale, so that the next crew knows why it exists. Test: the pull request that closes the ticket. Record: incident.
- **INC-04 (M, attested).** After a compromise of a dependency or of an action, each CI cache is cleared, and each secret is rotated. Cause: Shai-Hulud 2.0 lived in caches. Test: the postmortem holds the commands and their output. Record: incident.

## 12 Deviations

- **DEV-01 (M, proven).** A deviation record has seven fields. The rule identifier, the place, the rationale, the risk, the name of the user as approver, the date, and the expiry. The place names the one route, file, package, or key of the record, and not a pattern. Each pipeline keeps its records in the file of `deviation.file` of its policy, and `scripts/deviations.ts` reads each one. Cause: MISRA Compliance:2020. Test: the policy gate of each pipeline, such as `pnpm security:policy`, refuses a record with a missing field or a pattern in the place.
- **DEV-02 (M, proven).** A mandatory rule has no deviation record. A record that names a mandatory rule is a refusal. Cause: MISRA Compliance:2020 does not let a mandatory guideline have a violation. Test: `pnpm security:policy`.
- **DEV-03 (M, proven).** A deviation that expires is a refusal on the next run. The cure is a fix or a new record with a new approval. A date after today, an expiry before the date, and a day that the calendar does not have are also refusals. A gate uses only a record that has not expired. Cause: an MEL item past its deadline grounds the aircraft. Test: `pnpm security:policy`.

## 13 Attestation records

A rule of the attested layer has no tool. Its record is the proof that a person did the check. The rules of this section apply to this file and to `docs/agents/bundle.md`. The gate `attest` of each pipeline reads them, and `scripts/attest.ts` holds the one check.

- **REC-01 (M, proven).** Each rule line of the attested layer ends with its record kind. `Record: merge.` names a rule that the user does in the review of the pull request, and the merge is the signature. `Record: incident.` names a rule that applies to each file in `incident.postmortems`. `Record: stop.` names a rule that has its records as the items in the file of `attestation.stops`. These records have no signature. `Record: watched.` names a rule that applies to each path in `attestation.watched`. Cause: one age limit for all attested rules gives a signature on each pull request. It can also give a no-go gate on the first day of a clone. Test: `pnpm security:attest` and `pnpm bundle:attest`.
- **REC-02 (M, proven).** Each incident rule and each watched rule has a record in `attestation.file` for each place that HEAD holds. A record has eight fields. The rule, the place, the hash, the method, the observation, the signer, the date, and the commit. Cause: a rule with no record is a rule that no person ran. Test: `pnpm security:attest` and `pnpm bundle:attest`.
- **REC-03 (M, proven).** A record is stale when the output of `git rev-parse HEAD:<place>` changes. A record of a watched rule is also stale after `attestation.days`. A stale record is a no-go. Cause: a check of a file that changed is a check of a different file. A postmortem has no age limit, because the incident does not change. Test: `pnpm security:attest` and `pnpm bundle:attest`.
- **REC-04 (M, proven).** The signer of a record is the user. A record with the name of the agent is a refusal. Cause: rule ATT-04 of `docs/agents/accessibility.md`. The party that wrote the code does not sign the proof of the code. Test: `pnpm security:attest` and `pnpm bundle:attest`.
- **REC-05 (M, proven).** The field `observed` names what the person saw. The word "pass" is not an observation. Cause: a record with no observation is a signature with no check. Test: `pnpm security:attest` and `pnpm bundle:attest`.
- **REC-06 (M, proven).** The method of a record is one of `attestation.methods`. Cause: INCOSE gives four methods. Test: `pnpm security:attest` and `pnpm bundle:attest`.

## Sources

The source of each rule is in `docs/agents/sources.md`. Read that file before you change a rule, or when you must know if a cause stays correct.
