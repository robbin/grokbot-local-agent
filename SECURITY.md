# Security Policy

## Supported Versions

Security fixes apply to the latest commit on the `main` branch.

## Reporting a Vulnerability

Please report security issues privately via [GitHub Private Vulnerability Reporting](https://github.com/robbin/grokbot-local-agent/security/advisories/new) instead of opening a public issue.

Provide reproduction steps and impact without including real API keys, webhook secrets, Telegram bot tokens, or private task logs.

## Security Model

- Keep this repository zero-dependency; credentials (`PI_NOTIFY_URL`, `PI_NOTIFY_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) must only be provided via host environment variables, never stored in files or prompts.
- Completion webhooks carry metadata only (`{source, id, owner, state, exit_code}`).
- The optional Telegram monitor applies best-effort secret redaction before pushing updates, but Telegram is still a third-party service—do not enable it for sessions containing sensitive material.
