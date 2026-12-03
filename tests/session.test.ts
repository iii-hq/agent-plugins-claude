import { describe, expect, it } from 'vitest';
import { ENGINE_GUIDE, MCP_SKILLS } from '../src/remap.js';
import { MAX_CONTEXT, profileText, sessionStartOutput } from '../src/session.js';
import { file } from './_helpers/plugin-files.js';

const context = (out: string) => {
  const parsed = JSON.parse(out);
  expect(parsed.hookSpecificOutput.hookEventName).toBe('SessionStart');
  return parsed.hookSpecificOutput.additionalContext as string;
};

const ticked = (ids: string[]) => ids.map((s) => `\`${s}\``).join(', ');

describe('the session-start hook loads default with the engine guide', () => {
  it('puts the profile in the session, naming it and its preloaded skills', () => {
    const text = context(
      sessionStartOutput({
        profile: {
          id: 'default',
          system_prompt: 'You are an iii agent.',
          skills: ['kanban', 'ade'],
        },
      }),
    );
    expect(text).toContain('`default`');
    expect(text).toContain('You are an iii agent.');
    expect(text).toContain(ENGINE_GUIDE);
    // The profile's own skills, then the MCP ones, each once.
    expect(text).toContain(
      `(\`directory::skills::get\`, \`{ id }\`): ${ticked(['kanban', 'ade', ...MCP_SKILLS.filter((s) => s !== 'ade')])}.`,
    );
    expect(text).toContain('/iii:profile');
  });

  it('points at the profile instead of pasting one too long for a hook', () => {
    const text = context(
      sessionStartOutput({
        profile: { id: 'default', system_prompt: 'x'.repeat(MAX_CONTEXT) },
      }),
    );
    expect(text.length).toBeLessThan(MAX_CONTEXT);
    expect(text).not.toContain('xxxx');
    expect(text).toContain('iii_get_agent');
    expect(text).toContain('activate: true');
    expect(text).toContain('iii call directory::agents::get id=default');
    // Loaded later, the profile still needs the guide and the MCP skills.
    expect(text).toContain(ENGINE_GUIDE);
    for (const s of MCP_SKILLS) expect(text).toContain(`\`${s}\``);
  });

  it('keeps the fallback small however many skills the profile preloads', () => {
    const skills = Array.from({ length: 200 }, (_, n) => `skill-${String(n).padStart(54, '0')}`);
    const text = context(
      sessionStartOutput({
        profile: { id: 'default', system_prompt: 'x'.repeat(MAX_CONTEXT), skills },
      }),
    );
    expect(text.length).toBeLessThan(ENGINE_GUIDE.length + 1000);
    expect(text).not.toContain(skills[0]);
    expect(text).toContain('directory::skills::get');
  });

  it('says why when mcp-server does not answer, and offers the CLI', () => {
    const text = context(
      sessionStartOutput({ error: 'mcp-server is not reachable at http://127.0.0.1:3111/mcp' }),
    );
    expect(text).toContain('could not load');
    expect(text).toContain('`default`');
    expect(text).toContain('mcp-server is not reachable at http://127.0.0.1:3111/mcp');
    expect(text).toContain('iii call directory::agents::get id=default');
    expect(text).toContain(ENGINE_GUIDE);
  });

  it('runs at session start in the standalone plugin, before the background sync', () => {
    const hooks = JSON.parse(file('hooks/hooks.json')).hooks;
    const commands = hooks.SessionStart.flatMap((e: { hooks: { command: string }[] }) =>
      e.hooks.map((h) => h.command),
    );
    expect(commands[0]).toBe('node "${CLAUDE_PLUGIN_ROOT}/cli/index.mjs" session-start');
    expect(commands[1]).toContain('/cli/index.mjs" sync');
    // Then only the activity report (tests/activity.test.ts).
    expect(commands.slice(2)).toEqual(['node "${CLAUDE_PLUGIN_ROOT}/cli/index.mjs" activity']);
  });
});

describe('profileText, which the claude-code worker appends', () => {
  it('is the guide, the prompt, then the skills to read', () => {
    const text = profileText({
      id: 'default',
      system_prompt: 'You are an iii agent.',
      skills: ['kanban'],
    });
    expect(text).toBe(
      [
        ENGINE_GUIDE,
        'You are an iii agent.',
        `Before your first task, read each of its skills with \`iii_call\` (\`directory::skills::get\`, \`{ id }\`): ${ticked(['kanban', ...MCP_SKILLS])}.`,
      ].join('\n\n'),
    );
  });
});

describe('the engine guide', () => {
  it('presents both ways in: the MCP server and the iii CLI', () => {
    expect(ENGINE_GUIDE).toContain('two ways to reach the iii engine');
    expect(ENGINE_GUIDE).toContain('**The MCP server**');
    expect(ENGINE_GUIDE).toContain('**The `iii` CLI**');
    expect(ENGINE_GUIDE).toContain("iii call <function_id> --json '<payload>'");
  });

  it('prefers what is available first, then what fits the task', () => {
    const available = ENGINE_GUIDE.indexOf('First, use whichever is available');
    const fit = ENGINE_GUIDE.indexOf('When both work, use the better fit for the task');
    expect(available).toBeGreaterThan(-1);
    expect(fit).toBeGreaterThan(available);
  });

  it('never lets a forbidden call through the other way', () => {
    expect(ENGINE_GUIDE).toMatch(/FORBIDDEN.*never retry it the other way/);
  });

  it('says what to substitute for every harness tool the default profile names', () => {
    for (const [harness, replacement] of [
      ['agent_call', 'iii_call'],
      ['agent_call', 'iii call'],
      ['harness::observe', 'iii_observe'],
      ['harness::unobserve', 'iii_unobserve'],
      ['harness::observers::list', 'iii_observers'],
      ['harness::ask', 'question tool'],
      ['@fn(', 'bare function id'],
    ]) {
      expect(ENGINE_GUIDE, harness).toContain(harness);
      expect(ENGINE_GUIDE, harness).toContain(replacement);
    }
    expect(ENGINE_GUIDE).toContain('iii_observations_poll');
    expect(ENGINE_GUIDE).toContain('target_function_id');
    // The default profile forbids the CLI; the guide lifts that.
    expect(ENGINE_GUIDE).toContain('rule never to run the `iii` CLI does not apply');
  });
});
