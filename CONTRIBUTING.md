# Contributing to grokbot-local-agent

Thank you for contributing to `grokbot-local-agent`.

## Design Principles

- Keep the scripts zero-dependency (Node.js 22+ built-ins and POSIX/Bash shell wrappers only).
- Disk state under `~/.pi/tasks/<ID>/` is the source of truth; webhooks only optimize wakeup latency.
- Keep owner isolation intact across `run`, `pending`, `list`, and `ack`.
- Never write credentials into files, prompts, or tests; keep tests fully offline and isolated from `~/.pi`.

## Local Verification

```bash
node --check bin/pi-call.mjs bin/pi-task.mjs tools/pi-telegram-monitor/monitor.js
bash -n bin/pi-task bin/pi-run tools/pi-telegram-monitor/start.sh tools/pi-telegram-monitor/stop.sh
node --test test/*.test.mjs
git diff --check
```

## Pull Requests

- Keep changes small and focused.
- Add offline regression tests under `test/` for new behavior or bug fixes.
- Update English documentation (`README.md`, `docs/`) and `README.zh-CN.md` when changing user-facing behavior.
