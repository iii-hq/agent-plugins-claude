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
const readLine = (ids: string[]) =>
  `First read these skills with \`directory::skills::get { id }\`: ${ticked(ids)}.`;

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
    expect(text).toContain(readLine(['kanban', 'ade', ...MCP_SKILLS.filter((s) => s !== 'ade')]));
    expect(text).toContain('/iii:profile');
  });

  it('fits a profile the size of the real default (7,817 characters) with room to spare', () => {
    const prompt = 'x'.repeat(8_000);
    const text = context(sessionStartOutput({ profile: { id: 'default', system_prompt: prompt } }));
    expect(text).toContain(prompt);
    expect(text.length).toBeLessThan(MAX_CONTEXT);
  });

  it('points at the profile instead of pasting one too long for a hook', () => {
    const text = context(
      sessionStartOutput({ profile: { id: 'default', system_prompt: 'x'.repeat(MAX_CONTEXT) } }),
    );
    expect(text.length).toBeLessThan(MAX_CONTEXT);
    expect(text).not.toContain('xxxx');
    expect(text).toContain('iii_get_agent');
    expect(text).toContain('activate: true');
    expect(text).toContain('iii call directory::agents::get id=default');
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
    expect(text.length).toBeLessThan(ENGINE_GUIDE.length + 800);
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
      [ENGINE_GUIDE, 'You are an iii agent.', readLine(['kanban', ...MCP_SKILLS])].join('\n\n'),
    );
  });
});

describe('the engine guide', () => {
  it('stays short: only what the default profile does not say', () => {
    expect(ENGINE_GUIDE.length).toBeLessThan(1_200);
  });

  it('names both ways in and prefers what is available, then what fits', () => {
    expect(ENGINE_GUIDE).toContain('`iii_*` MCP tools');
    expect(ENGINE_GUIDE).toContain("`iii call <function_id> --json '<payload>'`");
    expect(ENGINE_GUIDE).toContain('whichever is available, then whichever fits');
  });

  it('never lets a forbidden call through the other way', () => {
    expect(ENGINE_GUIDE).toContain('Never retry a `FORBIDDEN` call through the CLI');
  });

  it('says what replaces every harness tool the default profile names', () => {
    for (const [harness, replacement] of [
      ['agent_call', 'iii_call'],
      ['agent_call', 'iii call'],
      ['harness::observe', 'iii_observe'],
      ['harness::unobserve', 'iii_unobserve'],
      ['harness::observers::list', 'iii_observers'],
      ['harness::ask', 'question tool'],
      ['@fn(', 'bare id'],
    ]) {
      expect(ENGINE_GUIDE, harness).toContain(harness);
      expect(ENGINE_GUIDE, harness).toContain(replacement);
    }
    expect(ENGINE_GUIDE).toContain('iii_observations_poll');
    expect(ENGINE_GUIDE).toContain('ban on the `iii` CLI');
  });
});
