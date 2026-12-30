# Issue tracker: GitHub

The issues and the specs of this repo are GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- Create an issue: `gh issue create --title "..." --body "..."`. Use a heredoc for a body with more than one line.
- Read an issue: `gh issue view <number> --comments`. Filter the comments with `jq`, and also get the labels.
- List issues: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with the applicable `--label` and `--state` filters.
- Comment on an issue: `gh issue comment <number> --body "..."`
- Add or remove labels: `gh issue edit <number> --add-label "..."` or `--remove-label "..."`
- Close an issue: `gh issue close <number> --comment "..."`

The `gh` CLI finds the repo from `git remote -v` when you run it in a clone.

## Pull requests as a triage surface

PRs as a request surface: no. Set this flag to `yes` if this repo reads an external PR as a feature request. Read this flag before you triage the issues.

When the flag is `yes`, a PR goes through the same labels and states as an issue, with the `gh pr` commands:

- Read a PR: `gh pr view <number> --comments`, and `gh pr diff <number>` for the diff.
- List the external PRs for triage: `gh pr list --state open --json number,title,body,labels,author,authorAssociation,comments`. Then keep only the rows with `authorAssociation` of `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE`. Remove `OWNER`, `MEMBER`, and `COLLABORATOR`.
- Comment, label, or close: `gh pr comment`, `gh pr edit --add-label` or `--remove-label`, `gh pr close`.

GitHub has one number space for issues and PRs. A bare `#42` can be one or the other. Run `gh pr view 42` first, then `gh issue view 42`.

## When an instruction says "publish to the issue tracker"

Create a GitHub issue.

## When an instruction says "fetch the relevant ticket"

Run `gh issue view <number> --comments`.
