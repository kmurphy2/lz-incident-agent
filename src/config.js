/**
 * config.js — Load and validate environment variables
 */

require("dotenv").config();

const REQUIRED = ["ANTHROPIC_API_KEY", "SLACK_CHANNEL"];

function loadConfig() {
  const missing = REQUIRED.filter(k => !process.env[k]);
  if (missing.length) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}\n` +
      `Copy .env.example to .env and fill in the values.`
    );
  }
  return {
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    SLACK_CHANNEL:     process.env.SLACK_CHANNEL,
    DAILY_CRON:        process.env.DAILY_CRON     || "0 18 * * 1-5",   // Mon–Fri 6 PM PT
    WEEKLY_CRON:       process.env.WEEKLY_CRON    || "0 15 * * 5",     // Fridays 3 PM PT
    CRON_TIMEZONE:     process.env.CRON_TIMEZONE  || "America/Los_Angeles",
  };
}

module.exports = { loadConfig };
