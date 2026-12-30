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
   then `mise install`, which gets the tools of `mise.toml`. Add
   `mise activate` to the shell configuration, so that `pnpm limits` and the
   pipelines find the tools. The git hooks call `mise exec` and work without the activation.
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

When the project has its own GitHub repository, turn on the Dependabot alerts
in the repository settings. Then turn on the Dependabot security updates. No
tool gives a reminder for these two settings.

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

## Remove a pipeline

A pipeline is a set of checks with its own policy folder, such as `bundle/`.
If a pipeline is not necessary to this project, remove it with
`pnpm pipeline:remove <name>`. To see the names, run the command with no name.

1. Commit each change. If a change has no commit, the command stops.
2. Run `pnpm pipeline:remove <name> --dry-run`. The command shows each file and
   each line that it removes, and it changes no file.
3. Run `pnpm pipeline:remove <name>`.
4. Run `pnpm verify`. Then commit the result.

A shared file stays while a different pipeline reads it. The lines that start
with `keep` name these files.

Some removals have one more effect:

- If you remove `a11y`, the colors move to `tokens.yaml`.
- If you remove `bundle`, the settings of the Vite build move to `build.yaml`.
- If you remove `security`, a push can hold an unsigned commit. The hooks
  continue to refuse a push to `main` and a merge with a failed check.

`scripts/pipelineFiles.ts` holds the table of the files of each pipeline. When
you add a file to a pipeline, add its path to that table.
