# Recipe Tracker

Photograph a recipe, fix what was hard to read, then print it, download it as Markdown, or save it to Google Drive.

Photos are shrunk in the browser, read by a vision model on Cloudflare Workers AI, and not stored by this app. Your recipes and their photos are kept only in your browser.

You can photograph the next recipe while earlier ones are being read. Two are read at a time and the rest wait their turn.

## Run it on your computer

```
npm install
npm run demo
```

`demo` needs no account. It doesn't read photos: every scan returns the same sample recipe.

To read real photos, sign in to Cloudflare once and use `dev` instead. Local scans use your real daily AI allowance.

```
npx wrangler login
npm run dev
```

`npm test` checks the recipe format and the Worker.

## Deploy

1. `npm run deploy`, or import the repo under **Workers & Pages → Create → Import a repository**.
2. Open the Worker → **Access → Enable Access**, choose **All traffic**, and allow only your own email. Without this, anyone who finds the address can use up your daily AI allowance.

## Google Drive

Export needs a Google OAuth client ID, which is free.

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Drive API**.
2. Set up the OAuth consent screen and add the scope `https://www.googleapis.com/auth/drive.file`. While the app is in testing, add yourself as a test user.
3. Create an **OAuth client ID** of type **Web application**. Under **Authorized JavaScript origins**, add your site's address and `http://localhost:8787`.
4. Paste the client ID into `public/config.js`. There's no secret to store.

The app can only see files it created in your Drive.

## Effect on the Cloudflare free plan

Limits checked 27 December 2026: [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/). They're shared by every Worker in the account and reset at midnight UTC.

| Resource | Free limit | What this app uses |
|---|---|---|
| Page loads (static files) | Unlimited | Everything except scanning |
| Worker requests | 100,000 a day | 2 per recipe |
| Worker CPU | 10 ms a request | About 1-3 ms for one photo, 5 ms for four (measured on a PC, not on Cloudflare) |
| Workers AI | 10,000 neurons a day | About 55 per one-photo recipe (measured) |
| D1, KV, R2 | - | None |

**AI is the only limit that matters: about 180 one-photo recipes a day.** Going over it on the free plan makes scans fail until the reset. It doesn't cost money, and typing, editing and exporting keep working.

## How photos are read

The model (Gemma 4 26B) shrinks every image to a small fixed size, which blurs fractions like 1/3. So the page cuts each photo into overlapping strips, reads the recipe twice with different cuts, and marks amounts the two readings disagree on with `[?]`.

Amounts misread out of 40, on four made-up test pages, three of them with very small print:

| Method | Wrong | Neurons |
|---|---|---|
| 3 strips | 12 | 17-20 |
| 6 strips | 6 | 22-26 |
| 8 strips | 3 | 30-33 |
| 8 and 6 strips, compared (used) | 4, of which 2 were flagged | 53-60 |

Recipes with 3 or 4 photos get fewer strips per photo, so cropping matters more there. Always check amounts against the photo.

To use another model, change `MODEL` in `wrangler.jsonc`. Some models need the paid plan.
