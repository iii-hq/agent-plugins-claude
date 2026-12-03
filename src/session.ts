/**
 * What the plugin's SessionStart hook adds to a new session: the `default`
 * profile, read from mcp-server, with the engine guide (`./remap.ts`). A
 * hook's `additionalContext` puts it in every session, even one that never
 * searches for the deferred MCP tools.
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
    ? `First read these skills with \`directory::skills::get { id }\`: ${ticked(skills)}.`
    : '';
}

/**
 * A profile as instructions outside the harness: the guide, the prompt, the
 * skills to read. The claude-code worker imports this (its build copies this
 * module) and appends it to headless turns and terminal sessions.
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
      `The iii plugin could not load the \`${DEFAULT_PROFILE}\` profile from mcp-server: ${result.error}${fix} Tell the user this, with the fix and link, when they need the engine. If the \`iii\` CLI works, load the profile with \`iii call directory::agents::get id=${DEFAULT_PROFILE}\` and follow it.\n\n${ENGINE_GUIDE}`,
    );
  }
  const { profile } = result;
  const id = profile.id || DEFAULT_PROFILE;
  const header = `Your iii profile is \`${id}\`, loaded at session start. Follow it until /iii:profile or /iii:<profile> loads another.\n\n${ENGINE_GUIDE}`;
  const body = `${header}\n\n${preloadLine(withMcpSkills(profile.skills))}\n\n<profile id="${id}">\n${profile.system_prompt ?? ''}\n</profile>`;
  if (body.length < MAX_CONTEXT) return output(body);
  return output(
    // Bounded whatever the profile holds: no prompt, no skill list.
    `${header}\n\nThe profile is too long to include: load it with \`iii_get_agent\` (\`activate: true\`, id \`${id}\`) or \`iii call directory::agents::get id=${id}\`, then read its skills and ${ticked(withMcpSkills())} with \`directory::skills::get { id }\`.`,
  );
}
