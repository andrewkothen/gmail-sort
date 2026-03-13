/**
 * Email Sort — local Express server
 * Handles Gmail OAuth, query building, and mass actions.
 */
const express = require('express');
const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = 3000;
const CREDS_PATH = path.join(__dirname, 'credentials.json');
const TOKEN_PATH = path.join(__dirname, 'token.json');

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.labels',
];

// ── helpers ──────────────────────────────────────────────────────────────────

function loadCredentials() {
  if (!fs.existsSync(CREDS_PATH)) {
    throw new Error('credentials.json not found. Run `npm run setup` first.');
  }
  return JSON.parse(fs.readFileSync(CREDS_PATH));
}

function buildOAuthClient() {
  const creds = loadCredentials();
  const { client_id, client_secret, redirect_uris } =
    creds.web || creds.installed;
  const redirectUri = redirect_uris.find((u) => u.includes('localhost')) ||
    redirect_uris[0];
  return new google.auth.OAuth2(client_id, client_secret, redirectUri);
}

function loadToken(oauth2Client) {
  if (fs.existsSync(TOKEN_PATH)) {
    const token = JSON.parse(fs.readFileSync(TOKEN_PATH));
    oauth2Client.setCredentials(token);
    return true;
  }
  return false;
}

function saveToken(token) {
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(token, null, 2));
}

// ── Gmail query builder ───────────────────────────────────────────────────────

function buildQuery(filters) {
  const parts = [];

  // Age / date range
  if (filters.olderThanDays) {
    parts.push(`older_than:${filters.olderThanDays}d`);
  }
  if (filters.newerThanDays) {
    parts.push(`newer_than:${filters.newerThanDays}d`);
  }

  // Attachments
  if (filters.hasAttachment === true) parts.push('has:attachment');
  if (filters.hasAttachment === false) parts.push('-has:attachment');

  // Read / unread
  if (filters.isUnread === true) parts.push('is:unread');
  if (filters.isUnread === false) parts.push('is:read');

  // Importance / priority (Gmail built-in)
  if (filters.isImportant === true) parts.push('is:important');
  if (filters.isImportant === false) parts.push('-is:important');

  // Starred
  if (filters.isStarred === true) parts.push('is:starred');
  if (filters.isStarred === false) parts.push('-is:starred');

  // Labels / categories
  if (filters.labels && filters.labels.length > 0) {
    filters.labels.forEach((l) => parts.push(`label:${l}`));
  }
  if (filters.categories && filters.categories.length > 0) {
    filters.categories.forEach((c) => parts.push(`category:${c}`));
  }

  // Senders / domains
  if (filters.fromAddresses && filters.fromAddresses.length > 0) {
    const fromParts = filters.fromAddresses.map((a) => `from:${a}`);
    parts.push(`{${fromParts.join(' ')}}`);
  }

  // Exclude senders
  if (filters.notFrom && filters.notFrom.length > 0) {
    filters.notFrom.forEach((a) => parts.push(`-from:${a}`));
  }

  // Subject keyword
  if (filters.subjectContains) {
    parts.push(`subject:${filters.subjectContains}`);
  }

  // Free-form extra query
  if (filters.rawQuery) parts.push(filters.rawQuery);

  return parts.join(' ');
}

// ── API routes ────────────────────────────────────────────────────────────────

// Auth status
app.get('/api/auth/status', (req, res) => {
  try {
    const oauth2Client = buildOAuthClient();
    const authed = loadToken(oauth2Client);
    res.json({ authenticated: authed });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Start OAuth flow
app.get('/api/auth/login', (req, res) => {
  try {
    const oauth2Client = buildOAuthClient();
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: SCOPES,
      prompt: 'consent',
    });
    res.json({ url });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// OAuth callback
app.get('/oauth2callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send('Missing code parameter');
  try {
    const oauth2Client = buildOAuthClient();
    const { tokens } = await oauth2Client.getToken(code);
    saveToken(tokens);
    res.send(`
      <html><body style="font-family:sans-serif;padding:2rem;background:#0f172a;color:#e2e8f0">
        <h2>✅ Authentication successful!</h2>
        <p>You can close this tab and return to Email Sort.</p>
        <script>setTimeout(()=>window.close(),2000)</script>
      </body></html>
    `);
  } catch (e) {
    res.status(500).send(`Auth error: ${e.message}`);
  }
});

// Revoke / logout
app.post('/api/auth/logout', async (req, res) => {
  try {
    if (fs.existsSync(TOKEN_PATH)) {
      const oauth2Client = buildOAuthClient();
      loadToken(oauth2Client);
      try { await oauth2Client.revokeCredentials(); } catch {}
      fs.unlinkSync(TOKEN_PATH);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get labels list
app.get('/api/labels', async (req, res) => {
  try {
    const oauth2Client = buildOAuthClient();
    if (!loadToken(oauth2Client)) return res.status(401).json({ error: 'Not authenticated' });
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    const r = await gmail.users.labels.list({ userId: 'me' });
    res.json({ labels: r.data.labels || [] });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Preview: count + first page of matching messages
app.post('/api/filter/preview', async (req, res) => {
  try {
    const oauth2Client = buildOAuthClient();
    if (!loadToken(oauth2Client)) return res.status(401).json({ error: 'Not authenticated' });
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    const query = buildQuery(req.body.filters || {});
    const maxResults = Math.min(req.body.maxResults || 50, 500);

    // Fetch message list
    const listRes = await gmail.users.messages.list({
      userId: 'me',
      q: query || 'in:inbox',
      maxResults,
    });

    const messages = listRes.data.messages || [];
    const estimatedTotal = listRes.data.resultSizeEstimate || messages.length;

    // Fetch metadata for the first batch (up to 25 for speed)
    const preview = await Promise.all(
      messages.slice(0, 25).map((m) =>
        gmail.users.messages.get({
          userId: 'me',
          id: m.id,
          format: 'metadata',
          metadataHeaders: ['From', 'Subject', 'Date'],
        }).then((r) => {
          const h = Object.fromEntries(
            (r.data.payload?.headers || []).map((h) => [h.name, h.value])
          );
          return {
            id: m.id,
            threadId: m.threadId,
            from: h.From || '',
            subject: h.Subject || '(no subject)',
            date: h.Date || '',
            labelIds: r.data.labelIds || [],
            snippet: r.data.snippet || '',
          };
        })
      )
    );

    res.json({ query, estimatedTotal, messages: preview, allIds: messages.map((m) => m.id) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Fetch all IDs matching a filter (for mass actions)
app.post('/api/filter/ids', async (req, res) => {
  try {
    const oauth2Client = buildOAuthClient();
    if (!loadToken(oauth2Client)) return res.status(401).json({ error: 'Not authenticated' });
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    const query = buildQuery(req.body.filters || {});
    const limit = req.body.limit || 500;

    let ids = [];
    let pageToken = undefined;
    while (ids.length < limit) {
      const r = await gmail.users.messages.list({
        userId: 'me',
        q: query || 'in:inbox',
        maxResults: Math.min(500, limit - ids.length),
        pageToken,
      });
      (r.data.messages || []).forEach((m) => ids.push(m.id));
      pageToken = r.data.nextPageToken;
      if (!pageToken || ids.length >= limit) break;
    }

    res.json({ query, count: ids.length, ids });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Mass action executor
app.post('/api/action', async (req, res) => {
  const { action, ids, labelId, labelName } = req.body;
  if (!ids || ids.length === 0) return res.json({ modified: 0 });

  try {
    const oauth2Client = buildOAuthClient();
    if (!loadToken(oauth2Client)) return res.status(401).json({ error: 'Not authenticated' });
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

    // Gmail batchModify supports up to 1000 ids at once
    const CHUNK = 1000;
    const chunks = [];
    for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));

    let modified = 0;

    for (const chunk of chunks) {
      switch (action) {
        case 'archive':
          await gmail.users.messages.batchModify({
            userId: 'me',
            requestBody: { ids: chunk, removeLabelIds: ['INBOX'] },
          });
          break;

        case 'trash':
          // batchDelete trashes; for real delete use batchDelete (permanent)
          await gmail.users.messages.batchModify({
            userId: 'me',
            requestBody: { ids: chunk, addLabelIds: ['TRASH'], removeLabelIds: ['INBOX', 'UNREAD'] },
          });
          break;

        case 'markRead':
          await gmail.users.messages.batchModify({
            userId: 'me',
            requestBody: { ids: chunk, removeLabelIds: ['UNREAD'] },
          });
          break;

        case 'markUnread':
          await gmail.users.messages.batchModify({
            userId: 'me',
            requestBody: { ids: chunk, addLabelIds: ['UNREAD'] },
          });
          break;

        case 'star':
          await gmail.users.messages.batchModify({
            userId: 'me',
            requestBody: { ids: chunk, addLabelIds: ['STARRED'] },
          });
          break;

        case 'unstar':
          await gmail.users.messages.batchModify({
            userId: 'me',
            requestBody: { ids: chunk, removeLabelIds: ['STARRED'] },
          });
          break;

        case 'applyLabel': {
          // Find or create label
          let targetLabelId = labelId;
          if (!targetLabelId && labelName) {
            const labelsRes = await gmail.users.labels.list({ userId: 'me' });
            const existing = (labelsRes.data.labels || []).find(
              (l) => l.name.toLowerCase() === labelName.toLowerCase()
            );
            if (existing) {
              targetLabelId = existing.id;
            } else {
              const created = await gmail.users.labels.create({
                userId: 'me',
                requestBody: { name: labelName, labelListVisibility: 'labelShow', messageListVisibility: 'show' },
              });
              targetLabelId = created.data.id;
            }
          }
          if (targetLabelId) {
            await gmail.users.messages.batchModify({
              userId: 'me',
              requestBody: { ids: chunk, addLabelIds: [targetLabelId] },
            });
          }
          break;
        }

        case 'removeLabel': {
          let targetLabelId = labelId;
          if (targetLabelId) {
            await gmail.users.messages.batchModify({
              userId: 'me',
              requestBody: { ids: chunk, removeLabelIds: [targetLabelId] },
            });
          }
          break;
        }

        default:
          return res.status(400).json({ error: `Unknown action: ${action}` });
      }
      modified += chunk.length;
    }

    res.json({ ok: true, modified });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`\n📬 Email Sort running at http://localhost:${PORT}\n`);
  // Auto-open browser if possible
  try {
    const { default: open } = require('open');
    open(`http://localhost:${PORT}`);
  } catch {}
});
