---
description: Load an iii skill from the running engine (no arguments lists them)
argument-hint: <skill> [task]
disable-model-invocation: true
allowed-tools: mcp__plugin_iii_iii__iii_status
---

Arguments: `$ARGUMENTS`

Skills live in the running iii engine and are read through the iii plugin's
`iii` MCP server (the engine's `mcp-server` worker), or, without it, the `iii`
CLI. Never answer from memory.

Skills are read with `iii_call` or `iii call`: `directory::skills::list` (payload `{}`,
`{ "search": "..." }` or `{ "prefix": "..." }`) and `directory::skills::get`
(payload `{ "id": "<skill>" }`); the iii plugin approves these reads itself.

**No arguments:** list the skills and show the skill ids grouped by
their first path segment (`kanban/...`, `harness/...`), one compact line per
group. Then say: run `/iii:skills <skill> [task]`. Stop.

**With a single word that is not an exact id** (e.g. `kanban tickets`), call
`directory::skills::list` with it as `search` and pick the closest id; if several fit
equally, list them and stop.

**Otherwise** the first word is a skill id and the rest, if any, is the task.

1. Read it with `directory::skills::get` and that id.
2. Follow the skill for the rest of this conversation. Confirm in one line
   which skill is loaded.
3. If a task was given, start it now. Otherwise wait for the next message.

If one way into the engine fails, use the other. If both fail, stop and tell
the user, quoting the errors and passing on any fix and link a plugin error
ends with; else point to
https://github.com/iii-hq/agent-plugins-claude#troubleshooting. (MCP:
`III_MCP_URL`, default `http://127.0.0.1:3111/mcp`; CLI: `III_URL` or the
compose file.)

You are outside the iii harness. Reach the engine with the `iii_*` MCP tools (through rbac-proxy) or `iii call <function_id> --json '<payload>'` from a shell (direct). Use whichever is available, then whichever fits: MCP to observe, store secrets, load profiles; the CLI for streamed output, long calls, shell pipelines. Never retry a `FORBIDDEN` call through the CLI.

In the profile, read:
- `agent_call` as `iii_call { function_id, payload }` or `iii call`, without `description`
- `harness::observe` as `iii_observe { function_id, args?, filters?, target_function_id? }`; without a target, read observations with `iii_observations_poll`
- `harness::unobserve { id }` as `iii_unobserve { observer_id }`, `harness::observers::list` as `iii_observers`
- `harness::ask` as your own question tool
- `@fn(<id>)` as the bare id in backticks

No other `harness::*` function exists here. The profile's ban on the `iii` CLI, pre-verified calls and session wakes do not apply.
