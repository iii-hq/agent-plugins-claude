---
description: Load an iii skill from the running engine (no arguments lists them)
argument-hint: <skill> [task]
disable-model-invocation: true
allowed-tools: mcp__plugin_iii_iii__iii_status
---

Arguments: `$ARGUMENTS`

Skills live in the running iii engine: read them from it, never from memory,
with `directory::skills::list` (payload `{}`, `{ "search": "..." }` or
`{ "prefix": "..." }`) and `directory::skills::get { id }`.

**No arguments:** list the skills, ids grouped by their first path segment
(`kanban/...`, `harness/...`), one compact line per group. Then say: run
`/iii:skills <skill> [task]`. Stop.

**A single word that is not an exact id** (e.g. `kanban tickets`): search
with it and pick the closest id; if several fit equally, list them and stop.

**Otherwise** the first word is a skill id; the rest, if any, is the task.
Read the skill, follow it from now on, and confirm in one line. Start the
task, if given; else wait.

If a call fails, tell the user the error and any fix it carries, or point to
https://github.com/iii-hq/agent-plugins-claude#troubleshooting (mcp-server
answers at `III_MCP_URL`).
