---
description: Act as an iii agent profile from the running engine (no arguments shows the active one and lists them)
argument-hint: <profile> [task]
disable-model-invocation: true
allowed-tools: mcp__plugin_iii_iii__iii_get_agent, mcp__plugin_iii_iii__iii_status
---

Arguments: `$ARGUMENTS`

Agent profiles live in the running iii engine: read them through the plugin's
`iii` MCP server (the engine's `mcp-server` worker), else with
`iii call directory::agents::get id=<id>` (not marked active). Never answer
from memory.

**No arguments:** call `iii_status` and read its `active_profile`: the
profile this session follows (`default` from session start until another is
loaded; an older mcp-server reports it as `default-mcp`). Start with one line, `Active profile: <id>`. If you
loaded a different profile earlier in this conversation and
`active_profile` does not name it, the MCP session was renewed since
(mcp-server ends a session idle for 30 minutes, and every `claude -p` run is
a new one): name the profile you follow, and say `/iii:profile <id>` makes it
active again. Then call
`iii_call` with `directory::agents::list` (payload `{}`) and show each profile as one
line: its `id` and its description shortened to a sentence, the active one
marked active, hidden ones last and marked hidden. Then say: run
`/iii:profile <profile> [task]`, or `/iii:<profile>` for a visible one. Stop.

**Otherwise** the first word is a profile id and the rest, if any, is the task.

1. Call `iii_get_agent` with that id and `activate: true`, so it becomes the
   session's active profile. If there is no such profile, list them with
   `iii_call` (`directory::agents::list`), name the closest ids, and stop.
2. Read every id in the profile's `skills` with `iii_call`
   (`directory::skills::get`, payload `{ "id": "<skill>" }`).
3. From now on, for the rest of this conversation, follow the profile's
   `system_prompt` as your instructions, on top of these session rules.
   Confirm in one line which profile is active.
4. If a task was given, start it as that profile now. Otherwise wait for the
   next message.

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
