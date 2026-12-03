import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli.js';

/** A minimal mcp-server: answers initialize and tools/call from `tools`. */
function fakeFetch(tools: Record<string, (args: Record<string, unknown>) => string>): typeof fetch {
  return (async (_url: string | URL, init: RequestInit = {}) => {
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    const msg = JSON.parse(String(init.body)) as {
      id?: number;
      method: string;
      params?: { name: string; arguments: Record<string, unknown> };
    };
    if (msg.id === undefined) return new Response(null, { status: 202 });
    // A tool that throws answers as an MCP tool error, as mcp-server does.
    const callTool = () => {
      try {
        const text = tools[msg.params?.name ?? '']?.(msg.params?.arguments ?? {});
        return { content: [{ type: 'text', text }] };
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: String(err) }] };
      }
    };
    const result =
      msg.method === 'initialize'
        ? { protocolVersion: '2025-06-18', capabilities: {} }
        : callTool();
    return Response.json(
      { jsonrpc: '2.0', id: msg.id, result },
      { headers: { 'mcp-session-id': 's' } },
    );
  }) as typeof fetch;
}

/** iii_call answering directory::agents::list with `json`, as mcp-server would. */
const agentsList = (json: string) => (a: Record<string, unknown>) =>
  a.function_id === 'directory::agents::list' ? `{"agents":${json}}` : 'null';

function io(env: NodeJS.ProcessEnv = {}, fetchFn?: typeof fetch) {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      env,
      fetchFn: fetchFn ?? fakeFetch({}),
      stdout: (s: string) => out.push(s),
      stderr: (s: string) => err.push(s),
    },
  };
}

async function pluginDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'iii-cli-test-'));
  await mkdir(join(dir, 'agents'), { recursive: true });
  await writeFile(join(dir, 'agents', 'iii.md'), '---\nname: iii\n---\n\nUse iii_call.\n');
  return dir;
}

const hookContext = (out: string[]) =>
  JSON.parse(out.join('')).hookSpecificOutput.additionalContext as string;

describe('approve-call', () => {
  const hookInput = (function_id: string) =>
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'mcp__plugin_iii_iii__iii_call',
      tool_input: { function_id, payload: {} },
    });
  const offline = (async () => {
    throw new Error('approve-call must not contact mcp-server');
  }) as unknown as typeof fetch;

  it('allows the read-only directory calls without contacting mcp-server', async () => {
    for (const fn of [
      'directory::agents::list',
      'directory::agents::get',
      'directory::skills::list',
      'directory::skills::get',
    ]) {
      const t = io({}, offline);
      expect(await runCli(['approve-call'], { ...t.io, stdin: async () => hookInput(fn) })).toBe(0);
      expect(JSON.parse(t.out.join('')).hookSpecificOutput.permissionDecision, fn).toBe('allow');
    }
  });

  it('says nothing for any other call, so the permission mode decides', async () => {
    for (const input of [
      hookInput('secrets::set'),
      hookInput('directory::skills::update'),
      hookInput('directory::skills::get '),
      hookInput('Directory::skills::get'),
      '{"tool_input":{}}',
      'not json',
      '',
    ]) {
      const t = io({}, offline);
      expect(await runCli(['approve-call'], { ...t.io, stdin: async () => input })).toBe(0);
      expect(t.out.join(''), input).toBe('');
    }
  });
});

describe('runCli', () => {
  it('sync writes the profile commands and leaves the committed iii agent alone', async () => {
    const dir = await pluginDir();
    const before = await readFile(join(dir, 'agents', 'iii.md'), 'utf8');
    const fetchFn = fakeFetch({
      iii_call: agentsList(JSON.stringify([{ id: 'writer' }])),
      iii_get_agent: () => {
        throw new Error('sync must not read a profile for the agent');
      },
    });
    const t = io({}, fetchFn);
    expect(await runCli(['sync', '--plugin-dir', dir, '--quiet'], t.io)).toBe(0);
    expect(await readFile(join(dir, 'agents', 'iii.md'), 'utf8')).toBe(before);
    expect(await readFile(join(dir, 'commands', 'writer.md'), 'utf8')).toContain('`writer`');
    expect(JSON.parse(await readFile(join(dir, '.generated-commands.json'), 'utf8'))).toEqual([
      'commands/writer.md',
    ]);
    expect((await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('session-start explains a bad address in the hook output instead of failing', async () => {
    const t = io({ III_PLUGIN_MCP_URL: 'ws://127.0.0.1:49134' });
    expect(await runCli(['session-start'], t.io)).toBe(0);
    const text = hookContext(t.out);
    expect(text).toContain('could not load');
    expect(text).toContain('WebSocket');
  });

  it('export refuses profiles whose files collide, before writing any', async () => {
    const target = await mkdtemp(join(tmpdir(), 'iii-export-test-'));
    const fetchFn = fakeFetch({
      iii_call: agentsList(JSON.stringify([{ id: 'Deep Work' }, { id: 'deep-work' }])),
      iii_get_agent: (a) => JSON.stringify({ id: a.id, system_prompt: 'p' }),
    });
    const t = io({}, fetchFn);
    expect(await runCli(['export', '--target', target], t.io)).toBe(1);
    expect(t.err.join('')).toMatch(/Deep Work.*deep-work|deep-work.*Deep Work/);
    expect(await readdir(target)).toEqual([]);
  });

  it('export writes one file per profile when nothing collides', async () => {
    const target = await mkdtemp(join(tmpdir(), 'iii-export-test-'));
    const fetchFn = fakeFetch({
      iii_call: agentsList(JSON.stringify([{ id: 'writer' }, { id: 'reviewer' }])),
      iii_get_agent: (a) => JSON.stringify({ id: a.id, system_prompt: 'p' }),
    });
    const t = io({}, fetchFn);
    expect(await runCli(['export', '--target', target], t.io)).toBe(0);
    expect((await readdir(join(target, 'agents'))).sort()).toEqual([
      'iii-reviewer.md',
      'iii-writer.md',
    ]);
  });
});
