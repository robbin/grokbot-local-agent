import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const cli = fileURLToPath(new URL("../bin/pi-task.mjs", import.meta.url));

function harness(t) {
  const root = mkdtempSync(join(tmpdir(), "pi-task-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tasks = join(root, "tasks");
  const mockPi = join(root, "pi-mock.mjs");
  writeFileSync(mockPi, `#!${process.execPath}
import { createInterface } from "node:readline";
const send = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  const request = JSON.parse(line);
  if (request.type !== "prompt") return;
  if (request.message === "fail") {
    send({ type: "response", id: request.id, success: false, error: "mock failure" });
    return;
  }
  send({ type: "response", id: request.id, success: true });
  send({ type: "message_end", message: {
    role: "assistant", content: [{ type: "text", text: request.message }],
  } });
  send({ type: "agent_settled" });
});
`, { mode: 0o755 });
  // Do not inherit real credentials, task storage, model settings or webhooks.
  const env = {
    PATH: process.env.PATH,
    HOME: root,
    PI_TASK_DIR: tasks,
    PI_TASK_SESSION_DIR: join(root, "sessions"),
    PI_BIN: mockPi,
    PI_NOTIFY_OFF: "1",
  };
  const invoke = (args, expected = 0, overrides = {}) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      env: { ...env, ...overrides }, encoding: "utf8", timeout: 10000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, expected, `${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
    return result;
  };
  const statusPath = (id) => join(tasks, id, "status.json");
  return {
    root, invoke,
    read: (id) => JSON.parse(readFileSync(statusPath(id), "utf8")),
    write: (status) => {
      mkdirSync(join(tasks, status.id), { recursive: true });
      writeFileSync(statusPath(status.id), JSON.stringify(status));
    },
    run: (owner = "bot-a") => {
      const args = ["run", root, "first turn", "--session", "test", "--no-write", "--no-web"];
      if (owner !== null) args.push("--owner", owner);
      const result = invoke(args);
      const match = result.stdout.match(/^TASK (.+)$/m);
      assert.ok(match, result.stdout);
      return match[1];
    },
  };
}

for (const owner of ["bot-a", null]) {
  test(`acknowledged replies reappear in pending on every turn (owner=${owner})`, (t) => {
    const h = harness(t);
    const id = h.run(owner);
    const original = h.read(id);
    const filter = ["--owner", owner ?? "none"];
    for (let turn = 1; turn <= 3; turn++) {
      if (turn > 1) h.invoke(["reply", id, `turn ${turn}`]);
      const status = h.read(id);
      assert.equal(status.state, "done");
      assert.equal(status.reported, false);
      assert.equal(status.runs.length, turn);
      assert.equal(status.owner, owner);
      assert.equal(status.session, original.session);
      assert.equal(status.cwd, original.cwd);
      assert.equal(status.model, original.model);
      assert.deepEqual(status.options, original.options);
      assert.match(h.invoke(["pending"]).stdout, new RegExp(`^${id}  `));
      assert.match(h.invoke(["pending", ...filter]).stdout, new RegExp(`^${id}  `));
      assert.equal(h.invoke(["pending", "--owner", "other-bot"]).stdout, "");
      h.invoke(["ack", id, ...filter]);
      assert.equal(h.read(id).reported, true);
      assert.equal(h.invoke(["pending"]).stdout, "");
    }
  });
}

test("failed replies reappear in pending after the previous turn was acknowledged", (t) => {
  const h = harness(t);
  const id = h.run();
  h.invoke(["ack", id, "--owner", "bot-a"]);
  h.invoke(["reply", id, "fail"], 1);
  const status = h.read(id);
  assert.equal(status.state, "failed");
  assert.equal(status.reported, false);
  assert.equal(status.error, "mock failure");
  assert.equal(status.runs.length, 2);
  assert.match(h.invoke(["pending", "--owner", "bot-a"]).stdout, new RegExp(`^${id}  `));
});

test("a reply that cannot spawn Pi is still unreported", (t) => {
  const h = harness(t);
  const id = h.run();
  h.invoke(["ack", id]);
  h.invoke(["reply", id, "retry"], 1, { PI_BIN: join(h.root, "missing-pi") });
  const status = h.read(id);
  assert.equal(status.state, "failed");
  assert.equal(status.reported, false);
  assert.match(status.error, /spawn failed/);
  assert.match(h.invoke(["pending"]).stdout, new RegExp(`^${id}  `));
});

test("reply rejected by a busy session preserves the acknowledged status", (t) => {
  const h = harness(t);
  const id = h.run();
  h.invoke(["ack", id]);
  const acknowledged = h.read(id);
  h.write({ ...acknowledged, id: "busy-task", state: "running", pid: process.pid });
  const result = h.invoke(["reply", id, "retry"], 1);
  assert.match(result.stderr, /already in use/);
  assert.deepEqual(h.read(id), acknowledged);
  assert.equal(h.invoke(["pending"]).stdout, "");
});

test("invalid replies do not reset the acknowledgment", (t) => {
  const h = harness(t);
  const id = h.run();
  h.invoke(["ack", id]);
  const acknowledged = h.read(id);
  for (const args of [
    ["reply", id, ""],
    ["reply", id, "retry", "--owner", "bot-b"],
    ["reply", id, "retry", "--timeout", "invalid"],
  ]) {
    h.invoke(args, 2);
    assert.deepEqual(h.read(id), acknowledged);
  }
  assert.equal(h.invoke(["pending"]).stdout, "");
});
