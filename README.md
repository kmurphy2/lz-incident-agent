# LZ Engineering Incident Digest Agent v2.0

A Claude AI agent that automatically posts daily and weekly Engineering incident summaries to Slack, powered by Datadog, Glean, and Slack MCP servers.

---

## What It Does

**Daily (Mon–Fri, 6 PM PT)**
- Fetches last 24h incidents from Datadog
- Looks up each commander's director via **Glean People Directory only**
- Finds each incident's auto-created Slack channel
- Applies RCA logic from the LZ Severity Matrix
- Posts formatted summary to #daily-incident-summary-test

**Weekly (Fridays, 3 PM PT)**
- Fetches Mon–Fri incidents from Datadog
- Fetches prior week for WoW comparison
- Pulls customer impact data for SEV-2 incidents
- Posts weekly summary to #daily-incident-summary-test
- Sends WoW director trends DM to Ana Garcia (VP Engineering)

---

## Quick Start

### 1. Install
```bash
npm install
```

### 2. Configure
```bash
cp .env.example .env
# Fill in ANTHROPIC_API_KEY and SLACK_CHANNEL
```

### 3. Test
```bash
npm run daily    # test daily digest now
npm run weekly   # test weekly digest now
```

### 4. Run on schedule
```bash
npm start
```

---

## Schedule

| Digest  | Default Schedule         | Env Var        |
|---------|--------------------------|----------------|
| Daily   | Mon–Fri at 6:00 PM PT    | `DAILY_CRON`   |
| Weekly  | Fridays at 3:00 PM PT    | `WEEKLY_CRON`  |

Both use `CRON_TIMEZONE` (default: `America/Los_Angeles`).

---

## MCP Servers Used

| Service  | Purpose                              |
|----------|--------------------------------------|
| Datadog  | Fetch incidents, impact data         |
| Glean    | Director lookups (People Dir only)   |
| Slack    | Find channels, post messages, DMs    |

> **Important:** The agent uses Glean's People Directory exclusively for org chart lookups. Documents and org chart slides are never used.

---

## Deployment

### Option A — PM2 (Linux/VM)
```bash
npm install -g pm2
pm2 start scheduler.js --name incident-agent
pm2 save && pm2 startup
```

### Option B — Docker
```bash
docker build -t lz-incident-agent .
docker run -d \
  --name incident-agent \
  --restart unless-stopped \
  -e ANTHROPIC_API_KEY=sk-ant-... \
  -e SLACK_CHANNEL=daily-incident-summary-test \
  lz-incident-agent
```

### Option C — Render.com
1. Push to GitHub
2. Create a **Background Worker** on render.com
3. Set env vars in the Render dashboard
4. Deploy

---

## Key Decisions Baked In

- **Director lookups**: Glean People Directory only — never documents
- **Contractors**: Looked up via their Slack manager chain in Glean People
- **RCA logic**: Derived from LZ Severity Matrix (SEV-1/2/3 = Required, SEV-4 = Recommended)
- **Incident channels**: Auto-searched as `inc-{id}` in Slack
- **Weekly DM**: Sent to Ana Garcia (U05MJ3P5D44) every Friday
- **Approval flow**: Agent sends directly (messages are pre-approved by format)
- **Friday**: Weekly digest runs instead of daily at 3 PM PT

---

## Troubleshooting

| Error | Fix |
|-------|-----|
| `Missing required env vars` | Check `.env` has `ANTHROPIC_API_KEY` and `SLACK_CHANNEL` |
| `Claude API 401` | Regenerate API key at console.anthropic.com |
| Director shows "TBD" | Person not in Glean People Directory — update manually |
| Wrong time | Check `CRON_TIMEZONE` in `.env` |
