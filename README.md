# Email Sort

A local Gmail mass-filter widget. Runs entirely on your machine — your data never leaves.

---

## Starting the app

```bash
cd ~/Email\ Sort
npm start
```

Your browser will open automatically at `http://localhost:3000`.

---

## Stopping the app

In the terminal where it's running, press:

```
Ctrl + C
```

That's it. No background processes left running.

---

## First-time setup (one-time only)

If you haven't connected Gmail yet:

```bash
cd ~/Email\ Sort
node setup.js
```

Paste your Google OAuth credentials JSON when prompted, then run `npm start` and click **Sign in with Google**.

---

## Reconnecting Gmail

If you ever get logged out, just click **Sign in with Google** in the app — no need to re-run setup.

To fully disconnect, click **Disconnect** in the top right of the app.

---

## Files to know

| File | What it is |
|------|-----------|
| `credentials.json` | Your Google OAuth client secret (never share this) |
| `token.json` | Your login token (auto-created, auto-refreshed) |
| `node_modules/` | Dependencies (auto-installed) |

---

## Troubleshooting

**Port 3000 already in use**
Something else is running on that port. Either stop it, or edit the `PORT` value at the top of `server.js`.

**"credentials.json not found"**
Run `node setup.js` and paste your credentials.

**Auth popup closes but app still shows "Not connected"**
Wait a few seconds — it polls every 1.5s. If it persists, refresh the page and try signing in again.
