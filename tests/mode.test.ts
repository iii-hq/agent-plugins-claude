/**
 * The iii mode: an `iii` agent the whole session runs as, a hook that
 * pre-approves the plugin's read-only tools, and instructions in every
 * plugin-owned prompt to reach the engine through iii_call / iii_observe.
 */

import { describe, expect, it } from 'vitest';
import { activityHookEntry } from '../src/activity.js';
import { ENGINE_NOTE, profileCommand, UNREACHABLE_NOTE } from '../src/commands.js';
import { ENGINE_GUIDE } from '../src/remap.js';
import {
  APPROVED_TOOLS,
  approveCallDecision,
  callApprovalHookEntry,
  HEADLESS_TOOLS,
  headlessTools,
  approveHookEntry,
  III_AGENT,
  NEVER_APPROVED_TOOLS,
  READ_ONLY_CALLS,
} from '../src/mode.js';
import { file, PLUGIN_FILES } from './_helpers/plugin-files.js';

function frontmatter(md: string): Record<string, string> {
  const m = md.replace(/^<!--.*-->\n/, '').match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) throw new Error('no frontmatter');
  return Object.fromEntries(
    m[1].split('\n').map((line) => {
      const i = line.indexOf(':');
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
  );
}

/** How Claude Code applies a hook matcher: a regex over the tool name. */
const matches = (matcher: string, tool: string) => new RegExp(matcher).test(tool);
const tool = (name: string) => `mcp__plugin_iii_iii__${name}`;

describe('the iii agent (iii mode)', () => {
  it('is addressed as iii:iii', () => {
    expect(III_AGENT).toBe('iii:iii');
  });

  it('ships as agents/iii.md with a name and a description', () => {
    const fm = frontmatter(file('agents/iii.md'));
    expect(fm.name).toBe('iii');
    expect(fm.description.length).toBeGreaterThan(20);
    // Quoted: a plain YAML scalar cannot hold `: `.
    expect(JSON.parse(fm.description)).toContain('default profile');
    // iii profiles and operators pick models; the mode must not pin one.
    expect(fm.model).toBeUndefined();
  });

  it('is a committed file that loads default and carries the engine guide', () => {
    const md = file('agents/iii.md');
    expect(md.split('\n')[0]).toBe('---');
    const body = md.replace(/^---\n[\s\S]*?\n---\n/, '');
    expect(body).toContain('`default`');
    expect(body).toContain('iii_get_agent');
    expect(body).toContain('activate: true');
    expect(body).toContain('iii call directory::agents::get id=default');
    expect(body).toContain(ENGINE_GUIDE);
    // Nothing rewrites it any more, and it says nothing of the kind.
    expect(md).not.toMatch(/generated|overwritten|syncs/i);
  });
});

describe('the read-only approval hook', () => {
  const entry = approveHookEntry();

  it('approves every read-only plugin tool', () => {
    for (const name of APPROVED_TOOLS) expect(matches(entry.matcher, tool(name)), name).toBe(true);
  });

  it('never approves calling or observing: those stay with the permission mode', () => {
    expect(NEVER_APPROVED_TOOLS).toEqual(['iii_call', 'iii_observe', 'iii_secret_store']);
    for (const name of NEVER_APPROVED_TOOLS)
      expect(matches(entry.matcher, tool(name)), name).toBe(false);
  });

  it('does not match other servers or look-alike names', () => {
    expect(matches(entry.matcher, 'mcp__other__iii_status')).toBe(false);
    expect(matches(entry.matcher, `${tool('iii_status')}_x`)).toBe(false);
    expect(matches(entry.matcher, 'Bash')).toBe(false);
  });

  it('answers with an allow decision in the PreToolUse output format', () => {
    const command = entry.hooks[0].command;
    const json = command.match(/'(\{.*\})'/)?.[1] ?? '';
    expect(JSON.parse(json)).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
        permissionDecisionReason: expect.stringContaining('read-only'),
      },
    });
  });

  it('is in the standalone hooks file, beside the SessionStart sync', () => {
    const hooks = JSON.parse(file('hooks/hooks.json')).hooks;
    // The approvals first, then the activity report (tests/activity.test.ts).
    expect(hooks.PreToolUse.slice(0, 2)).toEqual([entry, callApprovalHookEntry()]);
    expect(hooks.PreToolUse.slice(2)).toEqual([activityHookEntry('matcher')]);
    expect(hooks.SessionStart[0].hooks[1].command).toContain(' sync ');
  });
});

describe('the read-only directory calls', () => {
  const entry = callApprovalHookEntry();
  const input = (function_id: unknown, tool_name = tool('iii_call')) => ({
    tool_name,
    tool_input: { function_id, payload: {} },
  });

  it('are exactly the four directory reads', () => {
    expect([...READ_ONLY_CALLS].sort()).toEqual([
      'directory::agents::get',
      'directory::agents::list',
      'directory::skills::get',
      'directory::skills::list',
    ]);
  });

  it('are checked by a hook on iii_call only', () => {
    expect(matches(entry.matcher, tool('iii_call'))).toBe(true);
    for (const name of ['iii_observe', 'iii_secret_store', 'iii_status', 'iii_call_x'])
      expect(matches(entry.matcher, tool(name)), name).toBe(false);
    expect(entry.hooks[0].command).toContain('approve-call');
  });

  it('allow only an exact read-only function id', () => {
    for (const id of READ_ONLY_CALLS) {
      expect(approveCallDecision(input(id))?.hookSpecificOutput.permissionDecision, id).toBe(
        'allow',
      );
    }
    for (const id of [
      'secrets::set',
      'directory::skills::update',
      ' directory::skills::get',
      3,
      null,
    ])
      expect(approveCallDecision(input(id)), String(id)).toBeNull();
    expect(approveCallDecision(input('directory::skills::get', tool('iii_observe')))).toBeNull();
    expect(approveCallDecision(null)).toBeNull();
  });
});

describe('plugin prompts point at iii_call and iii_observe', () => {
  it('the static commands end with the same notes as the generated ones', () => {
    for (const path of ['commands/profile.md', 'commands/skills.md']) {
      expect(file(path).endsWith(UNREACHABLE_NOTE + ENGINE_NOTE), path).toBe(true);
    }
    expect(profileCommand({ id: 'writer' }).content.endsWith(UNREACHABLE_NOTE + ENGINE_NOTE)).toBe(
      true,
    );
  });

  it('every prompt presents both ways in, the MCP server and the iii CLI', () => {
    for (const md of [
      file('agents/iii.md'),
      file('commands/profile.md'),
      file('commands/skills.md'),
      profileCommand({ id: 'writer' }).content,
    ]) {
      expect(md).toContain('iii_call');
      expect(md).toContain('iii call');
      expect(md).not.toContain('Do not\nwork around it with the `iii` CLI');
    }
  });

  it('/iii:profile', () => {
    const md = file('commands/profile.md');
    expect(md).toContain('iii_call');
    expect(md).toContain('iii_observe');
  });

  it('/iii:skills', () => {
    const md = file('commands/skills.md');
    expect(md).toContain('iii_call');
    expect(md).toContain('iii_observe');
  });

  it('generated /iii:<profile> commands', () => {
    const md = profileCommand({ id: 'writer' }).content;
    expect(md).toContain('iii_call');
    expect(md).toContain('iii_observe');
  });

  it('the plugin README documents the tools and the mode', () => {
    const md = file('README.md');
    for (const t of [
      'iii_call',
      'iii_observe',
      'iii_observations_poll',
      'iii_unobserve',
      'iii_observers',
      'iii:iii',
      'mcp-server',
      'III_MCP_URL',
      'active_profile',
    ]) {
      expect(md).toContain(t);
    }
  });
});

describe('the plugin uses mcp-server tool names', () => {
  it("never names the old embedded server's tools", () => {
    for (const f of PLUGIN_FILES.filter((x) => !x.path.startsWith('cli/'))) {
      expect(f.content, f.path).not.toContain('iii_events');
    }
    expect(profileCommand({ id: 'writer' }).content).not.toContain('iii_events');
    expect(APPROVED_TOOLS).not.toContain('iii_events');
  });

  it('never names the directory tools mcp-server no longer has', () => {
    for (const f of PLUGIN_FILES.filter((x) => !x.path.startsWith('cli/'))) {
      for (const gone of ['iii_list_agents', 'iii_list_skills', 'iii_get_skill'])
        expect(f.content, `${f.path}: ${gone}`).not.toContain(gone);
    }
    for (const gone of ['iii_list_agents', 'iii_list_skills', 'iii_get_skill']) {
      expect(APPROVED_TOOLS).not.toContain(gone);
      expect(profileCommand({ id: 'writer' }).content).not.toContain(gone);
    }
  });

  it('pre-approves reading observations and statuses, never storing a secret', () => {
    expect(APPROVED_TOOLS).toEqual(
      expect.arrayContaining([
        'iii_observations_poll',
        'iii_observations_sse',
        'iii_observers',
        'iii_status',
      ]),
    );
    expect(APPROVED_TOOLS).not.toContain('iii_secret_store');
  });
});

describe('the active profile', () => {
  it('/iii:profile with no arguments shows the active profile first, from iii_status', () => {
    const md = file('commands/profile.md');
    const noArgs = md.slice(md.indexOf('**No arguments:**'), md.indexOf('**Otherwise**'));
    expect(noArgs).toContain('iii_status');
    expect(noArgs).toContain('active_profile');
    expect(noArgs).toContain('default-mcp');
    expect(noArgs.indexOf('active_profile')).toBeLessThan(
      noArgs.indexOf('directory::agents::list'),
    );
    // mcp-server tracks it per MCP session: a renewed session starts at null
    // while the conversation may still follow a profile.
    expect(noArgs).toContain('renewed');
    expect(noArgs).toContain('30 minutes');
    expect(frontmatter(md)['allowed-tools']).toContain(tool('iii_status'));
  });

  it('loading a profile activates it', () => {
    expect(file('commands/profile.md')).toContain('activate: true');
    expect(profileCommand({ id: 'writer' }).content).toContain('activate: true');
  });

  it('the iii agent starts from default', () => {
    const body = file('agents/iii.md');
    expect(body).toContain('profile `default`');
    expect(body).toContain('activate: true');
  });

  it('every command says what to do when mcp-server is not reachable', () => {
    for (const md of [
      file('commands/profile.md'),
      file('commands/skills.md'),
      profileCommand({ id: 'writer' }).content,
    ]) {
      expect(md).toContain('mcp-server');
      expect(md).toContain('III_MCP_URL');
    }
  });
});

describe('headless turns', () => {
  it('may run the iii tools: rbac-proxy, not a permission prompt nobody answers, is the boundary', () => {
    for (const t of [
      'iii_call',
      'iii_observe',
      'iii_observations_poll',
      'iii_unobserve',
      'iii_status',
    ])
      expect(HEADLESS_TOOLS).toContain(tool(t));
    expect(HEADLESS_TOOLS).not.toContain(tool('iii_secret_store'));
  });
});

describe('headless turns with the approval gate on', () => {
  it('leave calling and observing to the gate', () => {
    expect(headlessTools(false)).toEqual(HEADLESS_TOOLS);
    const gated = headlessTools(true);
    expect(gated).not.toContain(tool('iii_call'));
    expect(gated).not.toContain(tool('iii_observe'));
    expect(gated).toContain(tool('iii_status'));
  });
});
