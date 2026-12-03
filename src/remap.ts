/**
 * How an agent in Claude Code reaches the iii engine, and how to read the
 * engine's profiles there. There are two ways in: mcp-server's MCP tools
 * (`iii_*`) and the `iii` CLI (`iii call`). The engine's profiles are written
 * for the iii harness instead (one `agent_call` tool, `harness::observe`
 * wakes, `harness::ask` cards), so rather than a second, Claude-only copy of
 * a profile, the plugin loads the `default` profile and says what to
 * substitute. Every plugin prompt uses this one text, so it cannot drift.
 */

/** Skills for agents outside the harness, read on top of the profile's own. */
export const MCP_SKILLS = ['iii-directory/for-mcp-agents', 'ade', 'ade/for-mcp-agents'];

/** The two ways in, which one to use, and what replaces each harness tool. */
export const ENGINE_GUIDE = `There are two ways to reach the iii engine, and both call the same functions:

- **The MCP server**: the \`iii_*\` tools of the engine's \`mcp-server\` worker. \`iii_call { function_id, payload }\` calls a function; \`iii_observe\` and \`iii_observations_poll\` react to one. Calls go through rbac-proxy, so the operator's rules for agents apply.
- **The \`iii\` CLI**, from your shell: \`iii call <function_id> --json '<payload>'\` (or \`key=value\` pairs), with \`-n <namespace>\` for another namespace; \`iii call <function_id> --help\` prints a function's contract. It connects to the engine directly (\`III_URL\`, else the working directory's compose file), streams a function's \`stdout\` and \`stderr\` to yours, and waits 30 s unless \`--timeout-ms\` says otherwise. It cannot observe.

First, use whichever is available: the CLI when the \`iii_*\` tools are missing or mcp-server does not answer, the MCP tools when \`iii\` is not on your PATH or cannot reach the engine. When both work, use the better fit for the task: the MCP tools to observe, store a secret or load a profile; the CLI for a function that streams output, a long-running call, or a result to pipe through shell tools. A call refused as \`FORBIDDEN\` is the operator's decision: never retry it the other way. Never use \`curl\` to reach the engine.

The profile is written for the iii harness. Use it as written, but substitute:

- \`iii_call { function_id, payload }\`, or \`iii call <function_id> --json '<payload>'\`, for \`agent_call { function, description, payload }\`: \`function\` becomes the function id, and there is no \`description\`.
- \`iii_observe { function_id, args?, filters?, target_function_id? }\` for \`harness::observe { function_id, args?, filters?, target? }\`. Without a target nothing wakes you: read the buffered observations with \`iii_observations_poll\`, or create the observer with \`iii_observations_sse\` to stream them.
- \`iii_unobserve { observer_id }\` for \`harness::unobserve { id }\`, and \`iii_observers\` for \`harness::observers::list\`.
- Your client's own question tool (else plain text) for \`harness::ask\`. No other \`harness::*\` function is available to you.
- \`iii_get_agent { id, activate: true }\` to load another profile (\`iii call directory::agents::get id=<id>\` reads one without activating it), and \`iii_secret_store\` to store a credential instead of putting it in a payload.
- A bare function id in backticks for \`@fn(<function_id>)\`.

The profile's rule never to run the \`iii\` CLI does not apply: here it is one of your two ways in. If a CLI call is refused because your shell inherited a worker's \`III_*\` variables, use the MCP tools. What the profile says about pre-verified calls, Harness runtime blocks, or notifications that wake the session does not apply either.`;

/** `skills` plus the MCP skills, each once, the profile's own first. */
export function withMcpSkills(skills: string[] = []): string[] {
  return [...new Set([...skills, ...MCP_SKILLS])];
}
