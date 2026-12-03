---
description: Act as an iii agent profile from the running engine (no arguments shows the active one and lists them)
argument-hint: <profile> [task]
disable-model-invocation: true
allowed-tools: mcp__plugin_iii_iii__iii_get_agent, mcp__plugin_iii_iii__iii_status
---

Arguments: `$ARGUMENTS`

Agent profiles live in the running iii engine: read them from it, never from
memory.

**No arguments:** call `iii_status`; its `active_profile` is the profile this
session follows (`default` until another is loaded). Start with one line,
`Active profile: <id>`. If you loaded another profile in this conversation and
`active_profile` does not name it, the MCP session was renewed: say
`/iii:profile <id>` makes it active again. Then list `directory::agents::list`
(payload `{}`): one line per profile, its `id` and a one-sentence description,
the active one marked, hidden ones last and marked. Then say: run
`/iii:profile <profile> [task]`, or `/iii:<profile>` for a visible one. Stop.

**Otherwise** the first word is a profile id; the rest, if any, is the task.

1. `iii_get_agent` with that id and `activate: true` (without MCP:
   `iii call directory::agents::get id=<id>`). No such profile: list them,
   name the closest ids, and stop.
2. Read each id in its `skills` with `directory::skills::get { id }`.
3. Follow its `system_prompt` from now on; confirm in one line.
4. Start the task as that profile, if given; else wait.

If a call fails, tell the user the error and any fix it carries, or point to
https://github.com/iii-hq/agent-plugins-claude#troubleshooting (mcp-server
answers at `III_MCP_URL`).
