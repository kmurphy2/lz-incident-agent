/**
 * agent.js — Claude Agent for Engineering Incident Digest
 *
 * Uses Claude + MCP servers (Datadog, Slack, Glean) to:
 *   - Fetch incidents from Datadog
 *   - Look up directors via Glean People Directory ONLY
 *   - Find incident Slack channels
 *   - Post daily or weekly summaries to #daily-incident-summary-test
 *   - Send weekly WoW director trends DM to Ana Garcia
 */

const { loadConfig } = require("./config");

const MODEL = "claude-sonnet-4-20250514";

const MCP_SERVERS = [
  { type: "url", url: "https://mcp.datadoghq.com/api/unstable/mcp-server/mcp",  name: "datadog" },
  { type: "url", url: "https://mcp.slack.com/mcp",                               name: "slack"   },
  { type: "url", url: "https://legalzoom-be.glean.com/mcp/default/sse",          name: "glean"   },
];

// ---------------------------------------------------------------------------
// Claude API — agentic loop
// ---------------------------------------------------------------------------

async function runAgent(systemPrompt, userPrompt, maxTokens = 4096) {
  const config = loadConfig();
  let messages = [{ role: "user", content: userPrompt }];

  while (true) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "mcp-client-2025-04-04",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages,
        mcp_servers: MCP_SERVERS,
      }),
    });

    if (!res.ok) throw new Error(`Claude API ${res.status}: ${await res.text()}`);
    const data = await res.json();

    if (data.stop_reason !== "tool_use") {
      return (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");
    }

    // Append assistant turn + tool results and loop
    messages = [...messages, { role: "assistant", content: data.content }];
    const toolResults = (data.content || [])
      .filter(b => b.type === "tool_use")
      .map(b => ({ type: "tool_result", tool_use_id: b.id, content: b.result ?? "" }));
    if (toolResults.length) messages = [...messages, { role: "user", content: toolResults }];
  }
}

// ---------------------------------------------------------------------------
// Daily Digest
// ---------------------------------------------------------------------------

async function runDailyDigest() {
  const config = loadConfig();
  const now   = new Date();
  const isMonday = now.getDay() === 1;

  // On Mondays, look back to Friday 00:00 to cover Fri/Sat/Sun
  const lookbackStart = new Date(now);
  if (isMonday) {
    lookbackStart.setDate(now.getDate() - 3); // go back to Friday
    lookbackStart.setHours(0, 0, 0, 0);
  } else {
    lookbackStart.setHours(now.getHours() - 24);
  }

  const todayLabel = now.toLocaleDateString("en-US", {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });
  const fromLabel = lookbackStart.toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric",
  });

  // Header date label — Monday shows range, other days show just today
  const dateHeader = isMonday
    ? `${todayLabel} (${fromLabel}–Mon)`
    : todayLabel;

  // Overview period label
  const periodLabel = isMonday ? `Fri ${fromLabel} – Mon` : "last 24h";

  console.log(`[agent] Running daily digest for ${dateHeader}`);

  const system = `
You are an Engineering Incident Digest agent for LegalZoom.

Your job:
1. Fetch all incidents from Datadog from ${lookbackStart.toISOString()} to now (state: active, stable, or resolved)
2. For each open incident commander, look up their director using ONLY the Glean People Directory tool.
   - Never use documents, org charts, or Slack messages to determine directors
   - If a person cannot be found in the Glean People Directory, flag them as "Director: TBD" and note they were not found
3. For each open incident, find its auto-created Slack incident channel (search for "inc-{id}")
4. Post the formatted summary to Slack channel #daily-incident-summary-test (ID: C0B7VV2AMEF)

DIRECTOR LOOKUP RULES:
- Use ONLY Glean People Directory
- Walk up the chain until you reach a Director-level or above
- Contractors (like EDSA contractors) — use their manager chain via Glean People only
- Never guess or infer from documents

SEVERITY & RCA RULES (from LZ Incident Severity Matrix):
- SEV-1: RCA Required
- SEV-2: RCA Required
- SEV-3: RCA Required (per blast radius)
- SEV-4: RCA Recommended

STATE RULES:
- active = actively being worked
- stable = being monitored, not resolved
- resolved = fully closed

SLACK MESSAGE FORMAT (use exactly):
*🔔 Daily Engineering Incident Summary — ${dateHeader}*
━━━━━━━━━━━━━━━━━━━━━━━━━━━

*📊 Overview*
• *Total incidents (${periodLabel}):* {N}
• *Active:* {N}
• *Stable:* {N}
• *Resolved:* {N}

[If active incidents exist:]
*📋 Active Incidents*
• {SEVERITY_EMOJI} *[{SEV}] {TITLE}* — active | Commander: <@{SLACK_ID}> | Director: <@{SLACK_ID}> | {RCA_FLAG} | <{DD_URL}|Datadog> · <#{SLACK_CHANNEL_ID}|Slack Channel>

[If stable incidents exist:]
*📋 Stable Incidents*
• {SEVERITY_EMOJI} *[{SEV}] {TITLE}* — stable | Commander: <@{SLACK_ID}> | Director: <@{SLACK_ID}> | {RCA_FLAG} | <{DD_URL}|Datadog> · <#{SLACK_CHANNEL_ID}|Slack Channel>

[If resolved incidents exist:]
*✅ Resolved*
• 🟢 *[{SEV}] {TITLE}* — resolved in ~{DURATION}

━━━━━━━━━━━━━━━━━━━━━━━━━━━
_Source: Datadog • <https://docs.google.com/document/d/1NVmeV5J4ReYzVCJJwoEsPynX0qcC-u4s5GaaoMdT0-Y/edit|LZ Severity Matrix> • Generated by Claude_

SEVERITY EMOJIS: SEV-1 🚨 SEV-2 🔴 SEV-3 🟡 SEV-4 🟡
RCA FLAGS: Required = ⚠️ *RCA Required* | Recommended = 📝 *RCA Recommended*

IMPORTANT: Do NOT post the message as a draft. Send it directly to C0B7VV2AMEF.
`.trim();

  const user = `Run the daily Engineering incident digest for ${dateHeader}. Fetch incidents from ${lookbackStart.toISOString()} to now. Follow all instructions in the system prompt exactly.`;

  const result = await runAgent(system, user);
  console.log(`[agent] Daily digest complete.\n${result}`);
  return result;
}

// ---------------------------------------------------------------------------
// Weekly Digest (Fridays)
// ---------------------------------------------------------------------------

async function runWeeklyDigest() {
  const config = loadConfig();
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (today.getDay() - 1));
  const weekRange = `${monday.toLocaleDateString("en-US", { month: "long", day: "numeric" })} – ${today.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
  const prevMonday = new Date(monday);
  prevMonday.setDate(monday.getDate() - 7);
  const prevSunday = new Date(monday);
  prevSunday.setDate(monday.getDate() - 1);

  console.log(`[agent] Running weekly digest for ${weekRange}`);

  const system = `
You are an Engineering Incident Digest agent for LegalZoom.

Your job for the WEEKLY digest:
1. Fetch this week's incidents (Monday to today) from Datadog
2. Fetch last week's incidents for WoW comparison
3. For each open incident commander, look up their director using ONLY the Glean People Directory
4. For each open incident, find its auto-created Slack incident channel
5. For SEV-2 incidents, check the Datadog incident for customer_impact_scope and blast_radius fields
6. Post the weekly summary to #daily-incident-summary-test (C0B7VV2AMEF)
7. Send the WoW director trends DM to Ana Garcia (Slack user ID: U05MJ3P5D44)

DIRECTOR LOOKUP RULES:
- Use ONLY Glean People Directory — never documents, org charts, or Slack messages
- Walk up the chain until you reach Director level or above
- If not found, flag as "Director: TBD"

WEEKLY SLACK MESSAGE FORMAT:
*📊 Weekly Engineering Incident Summary — {WEEK_RANGE}*
━━━━━━━━━━━━━━━━━━━━━━━━━━━

*📈 Week at a Glance*
• *Total incidents:* {N} _{WOW_CHANGE vs last week's {N}}_
• *Open:* {N} | *Resolved:* {N}
• *SEV-1:* {N} | *SEV-2:* {N} | *SEV-3:* {N} | *SEV-4:* {N} _{WOW per sev}_
• *Avg Resolution Time:* {X} hrs _(resolved only)_
• *Notable:* {SEV1_NOTE}

*🚨 SEV-2 Spotlight — RCA Required*
[For each SEV-2:]
• {STATUS_EMOJI} *[SEV-2] {TITLE}* — {STATUS}{OPEN_DAYS_IF_OPEN} | Commander: <@{ID}> | Director: <@{ID}> | ⚠️ *RCA Required*
  _{IMPACT_SUMMARY}_ | <{DD_URL}|Datadog> · <#{SLACK_CH}|Slack Channel>

*✅ Resolved This Week ({N})*
[Bullet per resolved incident with resolution time]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
_Source: Datadog • <https://docs.google.com/document/d/1NVmeV5J4ReYzVCJJwoEsPynX0qcC-u4s5GaaoMdT0-Y/edit|LZ Severity Matrix> • Generated by Claude_

WoW DIRECTOR DM FORMAT (send to U05MJ3P5D44):
Hey Ana 👋

Here's your weekly engineering incident trend summary for *{WEEK_RANGE}* across your director reports.

*📊 WoW Director Trends*

• {TREND_EMOJI} *{DIRECTOR}* — {N} incidents ({WOW}) | {HIGH_SEV_COUNT} {or "0 high sev ✅"}
[one bullet per director, sorted by incident count descending]

*🔍 Key Observations*
• [3-4 key observations about trends, spikes, improvements, recurring services]

Full incident details in <#C0B7VV2AMEF|daily-incident-summary-test>.

TREND EMOJIS: 📈 increase | 📉 decrease | ➡️ flat
HIGH SEV: show "X SEV-2 ⚠️" if any, otherwise "0 high sev ✅"

IMPORTANT: Send both messages directly (not as drafts).
Post weekly summary to C0B7VV2AMEF.
Send director DM to U05MJ3P5D44.
`.trim();

  const user = `Run the weekly Engineering incident digest for ${weekRange}. Last week was ${prevMonday.toLocaleDateString("en-US", { month: "long", day: "numeric" })} – ${prevSunday.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}. Follow all instructions exactly.`;

  const result = await runAgent(system, user, 8192);
  console.log(`[agent] Weekly digest complete.\n${result}`);
  return result;
}

module.exports = { runDailyDigest, runWeeklyDigest };
