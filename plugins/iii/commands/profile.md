---
description: Act as an iii agent profile from the running engine (no arguments shows the active one and lists them)
argument-hint: <profile> [task]
disable-model-invocation: true
allowed-tools: mcp__plugin_iii_iii__iii_get_agent, mcp__plugin_iii_iii__iii_status
---

Arguments: `$ARGUMENTS`

Agent profiles live in the running iii engine and are read through the iii
plugin's `iii` MCP server (the engine's `mcp-server` worker), or, without it,
the `iii` CLI (`iii call directory::agents::list`, `iii call
directory::agents::get id=<id>`; a profile read that way is not marked
active). Never answer from memory.

**No arguments:** call `iii_status` and read its `active_profile`: the
profile this session follows. At session start the plugin loads `default`
with the engine guide, but `active_profile` reads `default-mcp`, mcp-server's
own name for it, until another is loaded: show that as `default`. Start with one line, `Active profile: <id>`. If you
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

If one way into the engine is missing or cannot connect, use the other. If
neither works, stop and tell the user what failed, quoting the errors. (The
`iii_*` MCP tools come from the `mcp-server` worker at `III_MCP_URL`,
default `http://127.0.0.1:3111/mcp`; the `iii` CLI finds the engine through
`III_URL` or the working directory's compose file.) An error from the iii
plugin ends with its fix and a link: pass both on. Otherwise point to the
matching entry in the troubleshooting guide,
https://github.com/iii-hq/agent-plugins-claude#troubleshooting (for example
"The iii tools are missing in Claude Code" or "A call is forbidden"). Never
retry a forbidden call the other way.

There are two ways to reach the iii engine, and both call the same functions:

- **The MCP server**: the `iii_*` tools of the engine's `mcp-server` worker. `iii_call { function_id, payload }` calls a function; `iii_observe` and `iii_observations_poll` react to one. Calls go through rbac-proxy, so the operator's rules for agents apply.
- **The `iii` CLI**, from your shell: `iii call <function_id> --json '<payload>'` (or `key=value` pairs), with `-n <namespace>` for another namespace; `iii call <function_id> --help` prints a function's contract. It connects to the engine directly (`III_URL`, else the working directory's compose file), streams a function's `stdout` and `stderr` to yours, and waits 30 s unless `--timeout-ms` says otherwise. It cannot observe.

First, use whichever is available: the CLI when the `iii_*` tools are missing or mcp-server does not answer, the MCP tools when `iii` is not on your PATH or cannot reach the engine. When both work, use the better fit for the task: the MCP tools to observe, store a secret or load a profile; the CLI for a function that streams output, a long-running call, or a result to pipe through shell tools. A call refused as `FORBIDDEN` is the operator's decision: never retry it the other way. Never use `curl` to reach the engine.

The profile is written for the iii harness. Use it as written, but substitute:

- `iii_call { function_id, payload }`, or `iii call <function_id> --json '<payload>'`, for `agent_call { function, description, payload }`: `function` becomes the function id, and there is no `description`.
- `iii_observe { function_id, args?, filters?, target_function_id? }` for `harness::observe { function_id, args?, filters?, target? }`. Without a target nothing wakes you: read the buffered observations with `iii_observations_poll`, or create the observer with `iii_observations_sse` to stream them.
- `iii_unobserve { observer_id }` for `harness::unobserve { id }`, and `iii_observers` for `harness::observers::list`.
- Your client's own question tool (else plain text) for `harness::ask`. No other `harness::*` function is available to you.
- `iii_get_agent { id, activate: true }` to load another profile (`iii call directory::agents::get id=<id>` reads one without activating it), and `iii_secret_store` to store a credential instead of putting it in a payload.
- A bare function id in backticks for `@fn(<function_id>)`.

The profile's rule never to run the `iii` CLI does not apply: here it is one of your two ways in. If a CLI call is refused because your shell inherited a worker's `III_*` variables, use the MCP tools. What the profile says about pre-verified calls, Harness runtime blocks, or notifications that wake the session does not apply either.
