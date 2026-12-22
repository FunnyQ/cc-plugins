# Usage dashboard under the OpenCode harness

## Script root

`<plugin-root>/skills/usage-dashboard` is
`~/.config/opencode/skills/usage-dashboard`. `CLAUDE_PLUGIN_ROOT` is empty and
there is no skill base-directory banner, so state the path literally. The
dashboard runs from the sibling cockpit skill's shim, at
`~/.config/opencode/skills/cockpit/bin/cockpit`.

## OpenCode usage data needs no integration

The dashboard already reads OpenCode **natively**, from
`${OPENCODE_DATA_DIR:-~/.local/share/opencode}/opencode.db` through
`cockpit atlas`'s OpenCode reader (`cockpit-rs/src/atlas/opencode.rs`). Nothing has to
be installed for OpenCode sessions, tokens, and cost to show up. If they are
missing, the cause is the database, not a missing integration.

## Background launch

Use the detached launch from the "Run" section of `SKILL.md`, with this shim path:
`~/.config/opencode/skills/cockpit/bin/cockpit`. A foreground call blocks the
session for as long as the server runs.
