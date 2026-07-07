/**
 * scheduler.js — Cron scheduler for daily and weekly digests
 *
 * Usage:
 *   node scheduler.js              # start on schedule
 *   node scheduler.js --daily      # run daily digest now and exit
 *   node scheduler.js --weekly     # run weekly digest now and exit
 */

const cron = require("node-cron");
const { runDailyDigest, runWeeklyDigest } = require("./src/agent");
const { loadConfig } = require("./src/config");

const args = process.argv.slice(2);

// One-off runs for testing
if (args.includes("--daily")) {
  console.log("[scheduler] Running daily digest now...");
  runDailyDigest()
    .then(() => process.exit(0))
    .catch(err => { console.error(err); process.exit(1); });

} else if (args.includes("--weekly")) {
  console.log("[scheduler] Running weekly digest now...");
  runWeeklyDigest()
    .then(() => process.exit(0))
    .catch(err => { console.error(err); process.exit(1); });

} else {
  // Scheduled mode
  const config = loadConfig();

  console.log("╔════════════════════════════════════════════╗");
  console.log("║   LZ Engineering Incident Digest Agent     ║");
  console.log("╚════════════════════════════════════════════╝");
  console.log(`  Daily  : ${config.DAILY_CRON}`);
  console.log(`  Weekly : ${config.WEEKLY_CRON}`);
  console.log(`  TZ     : ${config.CRON_TIMEZONE}`);
  console.log(`  Channel: #${config.SLACK_CHANNEL}`);
  console.log("  Waiting for next trigger...\n");

  if (!cron.validate(config.DAILY_CRON))  throw new Error(`Invalid DAILY_CRON: "${config.DAILY_CRON}"`);
  if (!cron.validate(config.WEEKLY_CRON)) throw new Error(`Invalid WEEKLY_CRON: "${config.WEEKLY_CRON}"`);

  // Daily digest — Mon–Fri
  cron.schedule(
    config.DAILY_CRON,
    async () => {
      console.log(`[scheduler] Triggering daily digest — ${new Date().toISOString()}`);
      try { await runDailyDigest(); }
      catch (err) { console.error("[scheduler] Daily digest failed:", err.message); }
    },
    { timezone: config.CRON_TIMEZONE }
  );

  // Weekly digest — Fridays (runs instead of daily on Fridays)
  cron.schedule(
    config.WEEKLY_CRON,
    async () => {
      console.log(`[scheduler] Triggering weekly digest — ${new Date().toISOString()}`);
      try { await runWeeklyDigest(); }
      catch (err) { console.error("[scheduler] Weekly digest failed:", err.message); }
    },
    { timezone: config.CRON_TIMEZONE }
  );
}
