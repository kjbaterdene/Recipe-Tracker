# Recipe Tracker

Photograph a recipe or paste a link to one, fix what was hard to read, then print it or download it as Markdown. Recipes are saved in your own Cloudflare account and show up on all your devices.

Photos are shrunk in the browser and read by a vision model on Cloudflare Workers AI. Finished recipes are saved as Markdown in a Cloudflare D1 database. Photos are never stored there: they stay on the device that took them until you've checked the recipe, then they're removed. Each device also keeps a copy.

## What it does

- **Convert a link:** paste a recipe's web address. Most recipe sites include the recipe as data, which is copied without using any AI. Other pages are read by the AI. Some sites block apps; for those, add a screenshot as a photo.
- **Measurements** are always written the same way: tsp, tbsp, cup, fl oz, oz, lb, g, kg, ml, L, pint, quart, gallon. Amounts are never converted.
- **Cook mode** has large text, keeps the screen on, crosses off ingredients and highlights the step you're on. On a computer, click a time in a step to start a small timer.
- **Search** by name or ingredient, filter by type, and sort by newest or A to Z.
- **Scale** a recipe from half to triple, then print it. The saved recipe doesn't change. Amounts it can't place are marked `?`, and directions aren't scaled.
- **Print all** prints every recipe, or just the ones a search found, in alphabetical order.
- **Download all** saves a `.zip` of plain `.md` files. **Import** reads those back, or any other `.md` files, and skips ones you already have.
- **Works offline.** The app opens without a connection and sends your edits later. Reading photos needs a connection. To install it on a phone, use the browser's "Add to Home Screen".

## How recipes are kept safe

- **Removed recipes** can be undone straight away, or restored from **Recently removed** for 30 days. After that their text is erased.
- **Edits on two devices:** if both changed the same recipe, both versions are kept for you to compare.
- **Lost data:** if recipes disappear from Cloudflare without being removed, each device keeps its copy and asks what to do.

You can photograph the next recipe while earlier ones are being read. Two are read at a time and the rest wait their turn.

## Run it on your computer

```
npm install
npm run demo
```

`demo` needs no account. It doesn't read photos: every scan returns the same sample recipe. Its recipes are kept apart in a local database.

To read real photos, sign in to Cloudflare once and use `dev` instead. Local scans use your real daily AI allowance.

```
npx wrangler login
npm run dev
```

Once the deployed site is behind Cloudflare Access, `npm run dev` also needs [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation) installed.

`npm test` checks the recipe format, measurements, timers, scaling, backups, reading web pages and the Worker. When you add a file to `public`, list it in `public/sw.js` too, so it works offline.

## Deploy

1. `npm run deploy`, or import the repo under **Workers & Pages → Create → Import a repository**. The database is created on the first deploy.
2. **Turn on Cloudflare Access:** open the Worker → **Access**, choose **All traffic**, and allow only your own email. The app has no sign-in of its own, so without Access anyone with the address could read, change or delete your recipes and use up your AI allowance.

## Effect on the Cloudflare free plan

Limits checked 27 December 2026: [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/). They're shared by every Worker in the account and reset at midnight UTC.

| Resource | Free limit | What this app uses |
|---|---|---|
| Page loads (static files) | Unlimited | Everything except scanning |
| Worker requests | 100,000 a day | 2 per scan, 1 or 2 per link, 2 to save a recipe, 1 or more each time you open or return to the app |
| Worker CPU | 10 ms a request | About 1-3 ms for one photo, 5 ms for four (measured on a PC, not on Cloudflare) |
| Workers AI | 10,000 neurons a day | About 55 per one-photo recipe (measured). None for most links |
| D1 storage | 500 MB per database | About 1-2 KB per recipe, so space for well over 100,000 |
| D1 writes | 100,000 rows a day | 1 or 2 per recipe or edit |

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
