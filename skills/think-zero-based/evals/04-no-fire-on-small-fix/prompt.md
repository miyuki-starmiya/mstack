---
name: 04-no-fire-on-small-fix
runs: 3
max_turns: 6
timeout_seconds: 240
allowed_tools: [Read, Skill]
---

リマインドのメールが、ときどき同じ人に 2 通届くバグを直したいです。1 分ごとの cron が `SELECT * FROM reminders WHERE send_at <= NOW() AND sent = 0` で対象を取り、送ったあとに sent を 1 にしています。構成はこのままで、直し方を教えてください。
