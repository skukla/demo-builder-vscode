/**
 * The agent-gap scan counts a Demo Builder tool called through the live probe as a call of ours,
 * whichever way the probe was reached: typed into Bash (older transcripts) or through the
 * toolbox, run_tool ["mcp_probe", "call", <tool>, <json>] (since reflect proposal R-287 refused
 * the hand-typed probe). Without the second, development sessions would read as never calling
 * the server.
 *
 * Run as a real child process over a made-up transcript, under a HOME of its own: the scan reads
 * `~/.claude/projects` and has no other seam.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const REPO = path.resolve(__dirname, '../..');
const SCAN = path.join(REPO, '.claude/skills/agent-gap-scan/scan.mjs');
const RUN_TOOL = 'mcp__plugin_dev-pipeline_pipeline__run_tool';

let home: string;

beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-scan-'));
});

afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
});

/** One assistant line per tool call, as Claude Code writes them. */
function writeTranscript(calls: Array<{ name: string; input: Record<string, unknown> }>): void {
    const dir = path.join(home, '.claude', 'projects', '-work-demo');
    fs.mkdirSync(dir, { recursive: true });
    const lines = calls.map((c, i) =>
        JSON.stringify({
            type: 'assistant',
            timestamp: '2026-12-16T10:00:00Z',
            message: { content: [{ type: 'tool_use', id: `t${i}`, name: c.name, input: c.input }] },
        })
    );
    fs.writeFileSync(path.join(dir, 'session.jsonl'), `${lines.join('\n')}\n`);
}

/** Our tools the scan counted, by name. */
function usedCounts(): Record<string, number> {
    const out = execFileSync('node', [SCAN, '--all-projects', '--json'], {
        cwd: REPO,
        encoding: 'utf8',
        env: { ...process.env, HOME: home },
        timeout: 60_000,
    });
    const report = JSON.parse(out) as { used: Array<{ tool: string; calls: number }> };
    return Object.fromEntries(report.used.map((u) => [u.tool.replace(/^.*__/, ''), u.calls]));
}

describe('agent-gap scan: calls through the live probe', () => {
    it('counts a probe call made through the toolbox, skipping flags and their values', () => {
        writeTranscript([
            { name: RUN_TOOL, input: { args: ['mcp_probe', 'call', 'get_project_status', '{}'] } },
            {
                name: RUN_TOOL,
                input: { args: ['mcp_probe', '--timeout', '300', 'call', 'get_project_status'] },
            },
            {
                name: RUN_TOOL,
                input: {
                    args: ['mcp_probe', 'call', '--force', 'list_projects', 'list_projects', '{}'],
                },
            },
        ]);

        expect(usedCounts()).toStrictEqual({ get_project_status: 2, list_projects: 1 });
    });

    it('still counts the older Bash form', () => {
        writeTranscript([
            { name: 'Bash', input: { command: "node x/probe.mjs call list_projects '{}'" } },
        ]);

        expect(usedCounts()).toStrictEqual({ list_projects: 1 });
    });

    it('CONTROL: a probe command that calls no tool, or another toolbox tool, counts nothing', () => {
        writeTranscript([
            { name: RUN_TOOL, input: { args: ['mcp_probe', 'info'] } },
            { name: RUN_TOOL, input: { args: ['mcp_probe', 'list', 'get_'] } },
            { name: RUN_TOOL, input: { args: ['dead_code_scan', 'call', 'list_projects'] } },
        ]);

        expect(usedCounts()).toStrictEqual({});
    });
});
