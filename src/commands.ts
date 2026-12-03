/**
 * One slash command per visible agent profile: `/iii:<profile> [task]`.
 *
 * Claude Code namespaces plugin commands as `/<plugin>:<command>`, so in the
 * `iii` plugin a file `commands/writer.md` is `/iii:writer`, and typing `/iii:`
 * completes every profile. The two static commands, `/iii:profile <id>` and
 * `/iii:skills <id>`, are committed files; these are generated from the engine,
 * by the worker when it installs the plugin and by the plugin's own `sync`
 * (run from its SessionStart hook) when Claude Code runs standalone.
 *
 * Every command sets `disable-model-invocation: true`: measured with
 * `/context`, that keeps a command's description out of the session entirely
 * until a person invokes it, so a command per profile costs no tokens.
 *
 * Generated paths are recorded in a manifest so a profile removed from the
 * engine loses its command, and nothing else in `commands/` is ever deleted.
 */

import { type AgentRow, slug } from './directory.js';

export type PluginFile = { path: string; content: string };

/** The plugin is `iii` and its MCP server is `iii`. */
export const TOOL_PREFIX = 'mcp__plugin_iii_iii__';
export const COMMANDS_MANIFEST = '.generated-commands.json';

/**
 * Names a generated command must not take: the static commands, and `skill`,
 * which Claude Code cannot load as a plugin command (a `commands/skill.md`
 * silently disables every command in the plugin; verified on 2.1.319).
 */
const RESERVED = new Set(['profile', 'skills', 'skill']);

const DESCRIPTION_MAX = 140;

export function profileCommandName(id: string): string {
  const name = slug(id);
  return RESERVED.has(name) ? `profile-${name}` : name;
}

function yamlString(value: string): string {
  return JSON.stringify(value.replace(/\s+/g, ' ').trim());
}

function shorten(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > DESCRIPTION_MAX ? `${flat.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…` : flat;
}

/**
 * What a command says when a call fails. The engine guide itself is not
 * repeated: the session already has it from the SessionStart hook.
 */
export const UNREACHABLE_NOTE = `
If a call fails, tell the user the error and any fix it carries, or point to
https://github.com/iii-hq/agent-plugins-claude#troubleshooting (mcp-server
answers at \`III_MCP_URL\`).
`;

export function profileCommand(row: AgentRow): PluginFile {
  const about = shorten(row.description || row.name || '');
  const tools = ['iii_get_agent', 'iii_status'].map((t) => TOOL_PREFIX + t).join(', ');
  return {
    path: `commands/${profileCommandName(row.id)}.md`,
    content: `---
description: ${yamlString(`iii profile ${row.id}${about ? `: ${about}` : ''}`)}
argument-hint: [task]
disable-model-invocation: true
allowed-tools: ${tools}
---

Task: \`$ARGUMENTS\`

Load the iii profile \`${row.id}\`: \`iii_get_agent\` with id \`${row.id}\` and
\`activate: true\` (without MCP: \`iii call directory::agents::get id=${row.id}\`).
Read each id in its \`skills\` with \`directory::skills::get { id }\`, follow its
\`system_prompt\` from now on, and confirm in one line. Start the task as that
profile, if given; else wait.
${UNREACHABLE_NOTE}`,
  };
}

/**
 * Commands for every visible profile; hidden helpers stay reachable through
 * /iii:profile. A profile whose id slugs to an empty name, or to the name of
 * an earlier profile, gets no command of its own (still reachable through
 * /iii:profile): one file per path, and nothing the removal pass cannot see.
 */
export function profileCommands(agents: AgentRow[]): PluginFile[] {
  const taken = new Set<string>();
  const files: PluginFile[] = [];
  for (const row of agents) {
    if (row.hidden) continue;
    const name = profileCommandName(row.id);
    if (!name || taken.has(name)) continue;
    taken.add(name);
    files.push(profileCommand(row));
  }
  return files;
}

export type CommandOps = {
  read: (path: string) => Promise<string | null>;
  write: (path: string, content: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
};

/** Bring `<root>/commands` in line with `agents`; returns what changed. */
export async function writeProfileCommands(
  root: string,
  agents: AgentRow[],
  ops: CommandOps,
): Promise<{ written: string[]; removed: string[] }> {
  const files = profileCommands(agents);
  const manifestPath = `${root}/${COMMANDS_MANIFEST}`;
  let previous: string[] = [];
  try {
    const parsed = JSON.parse((await ops.read(manifestPath)) ?? '[]');
    if (Array.isArray(parsed)) previous = parsed.filter((p) => typeof p === 'string');
  } catch {
    previous = [];
  }
  const written: string[] = [];
  for (const f of files) {
    const path = `${root}/${f.path}`;
    if ((await ops.read(path)) !== f.content) {
      await ops.write(path, f.content);
      written.push(f.path);
    }
  }
  const current = new Set(files.map((f) => f.path));
  const removed: string[] = [];
  for (const path of previous) {
    // Only ever paths this module generated, and only inside commands/.
    if (current.has(path) || !/^commands\/[a-z0-9-]+\.md$/.test(path)) continue;
    await ops.remove(`${root}/${path}`);
    removed.push(path);
  }
  const manifest = `${JSON.stringify([...current].sort(), null, 2)}\n`;
  if ((await ops.read(manifestPath)) !== manifest) await ops.write(manifestPath, manifest);
  return { written, removed };
}
