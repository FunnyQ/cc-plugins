# Testing a plugin change in a live session

Claude Code runs an installed plugin from its cache, not from this checkout. Editing `packages/<plugin>/` and then invoking the skill silently runs the old version.

## Which copy runs

- Installed copy: `~/.claude/plugins/cache/q-lab-marketplace/<plugin>/<version>/`. It is a copy, not a symlink.
- OpenCode is different: `opencode/install.ts` symlinks the checkout, so an edit there is live.

## Run the working tree

- For one session, start `claude --plugin-dir packages/<plugin>` from the repository root.
- To change the installed copy, `cp` the changed files into the versioned cache directory and restart the session. This worked for skill and agent files on 2026-08-27. `/reload-plugins` picked up a changed mod without a restart on 2026-10-02.

## Get a released change

An installed plugin refreshes only when its version changes (seen 2026-10). After the release is pushed, run `claude plugin marketplace update q-lab-marketplace`, then `claude plugin update <plugin>@q-lab-marketplace`, and restart the session.
