/**
 * What an agent outside the iii harness needs on top of the engine's
 * profiles, which are written for the harness: the two ways in, and what
 * replaces each harness tool. Only what the profile does not already say.
 */

/** Skills for agents outside the harness, read on top of the profile's own. */
export const MCP_SKILLS = ['iii-directory/for-mcp-agents', 'ade', 'ade/for-mcp-agents'];

export const ENGINE_GUIDE = `You are outside the iii harness. Reach the engine with the \`iii_*\` MCP tools (through rbac-proxy) or \`iii call <function_id> --json '<payload>'\` from a shell (direct). Use whichever is available, then whichever fits: MCP to observe, store secrets, load profiles; the CLI for streamed output, long calls, shell pipelines. Never retry a \`FORBIDDEN\` call through the CLI.

In the profile, read:

- \`agent_call\` as \`iii_call { function_id, payload }\` or \`iii call\`, without \`description\`
- \`harness::observe\` as \`iii_observe { function_id, args?, filters?, target_function_id? }\`; without a target, read observations with \`iii_observations_poll\`
- \`harness::unobserve { id }\` as \`iii_unobserve { observer_id }\`, \`harness::observers::list\` as \`iii_observers\`
- \`harness::ask\` as your own question tool
- \`@fn(<id>)\` as the bare id in backticks

The profile's ban on the \`iii\` CLI, pre-verified calls and session wakes do not apply.

Link or open a console page when relevant: a worker's at \`<url>/#/worker/<scope>\`, traces at \`<url>/#/traces\`, with \`url\` from \`ade::status\` and \`scope\` the first path segment of the worker's assets in \`ade::ui-manifest\` (not always the worker name).`;

/** `skills` plus the MCP skills, each once, the profile's own first. */
export function withMcpSkills(skills: string[] = []): string[] {
  return [...new Set([...skills, ...MCP_SKILLS])];
}
