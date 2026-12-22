import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const monitorPath = fileURLToPath(new URL('../tools/pi-telegram-monitor/monitor.js', import.meta.url));
const monitor = require(monitorPath);

test('redact masks common tokens, credentials, JWTs, hex and base64-like secrets', () => {
  const botToken = '123456789:AAH1234567890abcdefghijklmnopqrstuvwxyz';
  const openaiKey = 'sk-proj1234567890abcdef';
  const ghToken = 'ghp_1234567890abcdef123456';
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcde12345';
  const hex = '0123456789abcdef0123456789abcdef';
  const b64 = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdef+/==';
  const input = [
    `bot=${botToken}`,
    `key=${openaiKey}`,
    `gh=${ghToken}`,
    `Authorization: Bearer secretToken123456`,
    `password=supersecretpass`,
    `jwt=${jwt}`,
    `hex=${hex}`,
    `b64=${b64}`,
  ].join(' | ');

  const out = monitor.redact(input);
  assert.doesNotMatch(out, /AAH1234567890/);
  assert.doesNotMatch(out, /proj1234567890/);
  assert.doesNotMatch(out, /ghp_1234567890/);
  assert.doesNotMatch(out, /secretToken123456/);
  assert.doesNotMatch(out, /supersecretpass/);
  assert.doesNotMatch(out, /eyJhbGci/);
  assert.doesNotMatch(out, /0123456789abcdef0123456789abcdef/);
  assert.doesNotMatch(out, /AbCdEfGhIjKlMnOpQrStUvWxYz/);
  assert.match(out, /\[REDACTED_BOT_TOKEN\]/);
  assert.match(out, /sk-\[REDACTED\]/);
  assert.match(out, /ghp_\[REDACTED\]/);
  assert.match(out, /\[REDACTED_JWT\]/);
  assert.match(out, /\[REDACTED_HEX\]/);
  assert.match(out, /\[REDACTED_B64\]/);
});

test('esc and short escape HTML safely and normalize whitespace', () => {
  assert.equal(monitor.esc('<b>a & c</b>'), '&lt;b&gt;a &amp; c&lt;/b&gt;');
  assert.equal(monitor.short('  hello\n\t world  ', 20), 'hello world');
  assert.equal(monitor.short('abcdefghij', 5), 'abcde…');
  assert.equal(monitor.short(null, 5), '');
});

test('handleSession tracks session names, steps, tokens, error summaries and final results without leaking thinking or normal tool output', () => {
  const st = monitor.newState('/tmp/2026_abc.jsonl', 'session', 'pi-run');
  monitor.handleSession(st, { type: 'session_info', name: 'demo <task>' });
  assert.equal(st.name, 'demo <task>');

  monitor.handleSession(st, {
    type: 'message',
    message: { role: 'user', content: [{ type: 'text', text: 'Run checks with sk-secret12345678' }] },
  });
  monitor.handleSession(st, {
    type: 'message',
    message: {
      role: 'assistant',
      usage: { totalTokens: 420 },
      content: [
        { type: 'thinking', thinking: 'private chain of thought' },
        { type: 'toolCall', name: 'bash', arguments: { command: 'npm test' } },
      ],
    },
  });
  monitor.handleSession(st, {
    type: 'message',
    message: {
      role: 'toolResult',
      toolName: 'bash',
      isError: false,
      content: [{ type: 'text', text: 'NORMAL_TOOL_OUTPUT_BODY' }],
    },
  });
  monitor.handleSession(st, {
    type: 'message',
    message: {
      role: 'toolResult',
      toolName: 'bash',
      isError: true,
      content: [{ type: 'text', text: 'boom with Bearer tok123456789' }],
    },
  });
  monitor.handleSession(st, {
    type: 'message',
    message: {
      role: 'assistant',
      usage: { totalTokens: 80 },
      stopReason: 'stop',
      content: [{ type: 'text', text: 'All done.' }],
    },
  });

  assert.equal(st.tokens, 500);
  assert.equal(st.finalSeen, true);
  assert.deepEqual(st.results, ['All done.']);

  const html = monitor.render(st);
  assert.match(html, /&lt;task&gt;/);
  assert.match(html, /tokens≈500/);
  assert.match(html, /sk-\[REDACTED\]/);
  assert.match(html, /Bearer \[REDACTED\]/);
  assert.doesNotMatch(html, /private chain of thought/);
  assert.doesNotMatch(html, /NORMAL_TOOL_OUTPUT_BODY/);
  assert.doesNotMatch(html, /tok123456789/);
});

test('handleEvents marks terminal events done and ignores notify events', () => {
  const st = monitor.newState('/tmp/task1/events.jsonl', 'events', 'task-events');
  monitor.handleEvents(st, { type: 'task_start', text: 'start build' });
  monitor.handleEvents(st, { type: 'notify', text: 'webhook sent' });
  assert.equal(st.steps.length, 1);
  assert.equal(st.done, false);

  monitor.handleEvents(st, { type: 'task_done', state: 'succeeded', exit_code: 0 });
  assert.equal(st.done, true);
  assert.match(st.status, /已结束/);
});

test('CLI execution exits non-zero when required Telegram env vars are missing', () => {
  const env = { ...process.env };
  delete env.TELEGRAM_BOT_TOKEN;
  delete env.TELEGRAM_CHAT_ID;
  const res = spawnSync(process.execPath, [monitorPath], {
    cwd: path.dirname(monitorPath),
    env,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /TELEGRAM_BOT_TOKEN/);
});
