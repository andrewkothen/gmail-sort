#!/usr/bin/env node
/**
 * Setup wizard — run once to configure your Google OAuth credentials.
 * Guides you through creating a credentials.json from Google Cloud Console.
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const CREDS_PATH = path.join(__dirname, 'credentials.json');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, res));

async function main() {
  console.log('\n=== Email Sort — First-Time Setup ===\n');

  if (fs.existsSync(CREDS_PATH)) {
    const overwrite = await ask('credentials.json already exists. Overwrite? (y/N): ');
    if (overwrite.toLowerCase() !== 'y') {
      console.log('Setup cancelled. Run `npm start` to launch the app.');
      rl.close();
      return;
    }
  }

  console.log(`
To use this app you need a Google OAuth 2.0 Client ID.

Steps:
  1. Go to https://console.cloud.google.com/
  2. Create or select a project
  3. Enable the Gmail API  (APIs & Services → Enable APIs → search "Gmail API")
  4. Go to APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID
  5. Application type: Web application
  6. Add Authorized redirect URI:  http://localhost:3000/oauth2callback
  7. Download the JSON — copy its contents below

`);

  const raw = await ask('Paste your OAuth JSON credentials here (single line or multi-line, end with a blank line):\n');
  let jsonStr = raw.trim();

  // allow multi-line paste by reading until blank line
  if (!jsonStr.endsWith('}')) {
    let line;
    while ((line = await ask('')) !== '') {
      jsonStr += line;
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    console.error('\nCould not parse JSON. Please re-run setup and paste valid JSON.');
    rl.close();
    return;
  }

  fs.writeFileSync(CREDS_PATH, JSON.stringify(parsed, null, 2));
  console.log('\ncredentials.json saved!');
  console.log('Run `npm start` to launch Email Sort.\n');
  rl.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
