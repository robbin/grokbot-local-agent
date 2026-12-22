## Summary

<!-- Briefly describe what changed and why. -->

## Verification

- [ ] `node --check bin/pi-call.mjs bin/pi-task.mjs tools/pi-telegram-monitor/monitor.js` passes
- [ ] `bash -n bin/pi-task bin/pi-run tools/pi-telegram-monitor/start.sh tools/pi-telegram-monitor/stop.sh` passes
- [ ] `node --test test/*.test.mjs` passes
- [ ] `git diff --check` is clean
- [ ] Documentation updated (`README.md`, `README.zh-CN.md`, `docs/`) if user-facing behavior changed
