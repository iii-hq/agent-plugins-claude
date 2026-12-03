/**
 * What the plugin's SessionStart hook adds to a new session: the `default`
 * profile, read from mcp-server, with the guide to the two ways into the
 * engine and what replaces each harness tool (`./remap.ts`). mcp-server's
 * instructions ask the agent to load a profile, but Claude Code defers MCP
 * tools until they are searched for, so a session that starts on a small
 * question never does. A hook's `additionalContext` puts the profile in every
 * session for sure.
 */

import type { AgentProfile } from './directory.js';
import { ENGINE_GUIDE, withMcpSkills } from './remap.js';
import { hasHelp, help } from './troubleshoot.js';

export const DEFAULT_PROFILE = 'default';
/** Claude Code keeps hook output under 10,000 characters in context. */
export const MAX_CONTEXT = 9_500;

function output(additionalContext: string): string {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext },
  });
}

const ticked = (ids: string[]) => ids.map((s) => `\`${s}\``).join(', ');

/** The line asking the agent to read its skills, or '' when there are none. */
function preloadLine(skills: string[]): string {
  return skills.length
    ? `Before your first task, read each of its skills with \`iii_call\` (\`directory::skills::get\`, \`{ id }\`): ${ticked(skills)}.`
    : '';
}

/**
 * A profile as instructions in Claude Code: the engine guide, its prompt,
 * then the line asking for its skills and the MCP ones. The claude-code
 * worker imports this (its build copies this module): it appends this text
 * to headless turns and terminal sessions, which have no SessionStart hook.
 */
export function profileText(profile: AgentProfile): string {
  const prompt = (profile.system_prompt ?? '').trim();
  return [ENGINE_GUIDE, prompt, preloadLine(withMcpSkills(profile.skills))]
    .filter(Boolean)
    .join('\n\n');
}

/** The hook's stdout, for the profile mcp-server returned or the error it hit. */
export function sessionStartOutput(result: { profile: AgentProfile } | { error: string }): string {
  if ('error' in result) {
    // An error from the MCP client names its own fix; any other failure to
    // load the profile gets the profile fix.
    const fix = hasHelp(result.error) ? '' : ` ${help('profile')}`;
    return output(
      `The iii plugin could not load the \`${DEFAULT_PROFILE}\` agent profile from mcp-server at session start: ${result.error}${fix} When the user asks for anything that needs the engine, tell the user this, with the fix and its link. If the \`iii\` CLI reaches the engine, read the profile with \`iii call directory::agents::get id=${DEFAULT_PROFILE}\`, follow its \`system_prompt\`, and work through the CLI.\n\n${ENGINE_GUIDE}`,
    );
  }
  const { profile } = result;
  const id = profile.id || DEFAULT_PROFILE;
  const header = `Your iii agent profile is \`${id}\`, loaded by the iii plugin at session start from the engine's mcp-server. Follow it for this session, until /iii:profile or /iii:<profile> loads another.\n\n${ENGINE_GUIDE}`;
  const preload = `\n\n${preloadLine(withMcpSkills(profile.skills))}`;
  const body = `${header}${preload}\n\n<profile id="${id}">\n${profile.system_prompt ?? ''}\n</profile>`;
  if (body.length < MAX_CONTEXT) return output(body);
  return output(
    // Bounded whatever the profile holds: no prompt, no skill list.
    `${header}\n\nThe profile is too long to include here: load it now with \`iii_get_agent\` (\`activate: true\`, id \`${id}\`), or \`iii call directory::agents::get id=${id}\`, follow its \`system_prompt\`, and read each id in its \`skills\`, and ${ticked(withMcpSkills())}, with \`directory::skills::get\` (\`{ id }\`).`,
  );
}
