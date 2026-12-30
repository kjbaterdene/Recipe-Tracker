<h1 align="center">Recipe <em>Tracker</em></h1>

<p align="center">
  <b>Turn cookbook pages, recipe cards and links into one clean recipe book.</b><br>
  Easy to read while you cook, and easy to print.<br>
  Runs free in your own Cloudflare account.
</p>

<p align="center">
  <img src="docs/hero.png" alt="Recipe Tracker on a phone: the recipe book, a recipe, cook mode with the current step highlighted, and dark mode" width="100%">
</p>

---

## See it in action

<p align="center">
  <img src="docs/demo.gif" alt="Adding a photo of a recipe card, opening the finished recipe, then crossing off ingredients and moving through the steps in cook mode" width="320">
</p>

Take a photo of a recipe or **paste a link**, check anything marked `[?]`, then **cook from it, print it or download it**. Your book stays in sync on all your devices.

## Features

- **Photo to recipe.** Photograph a cookbook page, handwritten card or screenshot, up to 4 photos per recipe. Crop or rotate first, and add the next recipe while earlier ones are being read.
- **Link to recipe.** Paste a web address. Most recipe sites include the recipe as data, so it's copied without using any AI. Some sites block apps; for those, add a screenshot instead.
- **Shows what it's unsure of.** Every photo is read twice, and amounts that don't match are marked `[?]` next to the original photo, so you know what to check.
- **Cook mode.** Large text, a screen that stays on, ingredients you can cross off and the current step highlighted. On a computer, click a time in a step to start a small timer.
- **Scale it.** Go from half to triple, then cook from it or print it. The saved recipe doesn't change.
- **Find it fast.** Search by name or ingredient, filter by type, and sort by newest or A to Z.
- **Consistent measurements.** Always tsp, tbsp, cup, oz, lb, g and so on, however the original wrote them. Amounts are never converted.
- **Print one or the whole book.** Print all goes in alphabetical order, or prints just what a search found.
- **Plain files.** Every recipe is Markdown. Download one, or all of them as a `.zip`, and import `.md` or `.zip` files back in.
- **Installs like an app.** Its own icon, full screen, light and dark mode, and it still opens offline.

## Screenshots

| Add a photo or link | Check it against the original | Edit anything |
|:---:|:---:|:---:|
| <img src="docs/photo.png" width="240" alt="Add recipes tab with a photo of a recipe card ready to read"> | <img src="docs/check.png" width="240" alt="A finished recipe with the original photo above it and a note about uncertain amounts"> | <img src="docs/edit.png" width="240" alt="Editing a recipe's name, type, servings, cook time and ingredients"> |

| Search by ingredient | Scale the amounts | Cook step by step |
|:---:|:---:|:---:|
| <img src="docs/search.png" width="240" alt="Searching the recipe book for lemon"> | <img src="docs/scale.png" width="240" alt="A recipe with its ingredients doubled"> | <img src="docs/cook.png" width="240" alt="Cook mode with the second step highlighted"> |

| Cook mode on a computer, with timers |
|:---:|
| <img src="docs/desktop.png" width="740" alt="Cook mode on a wide screen with ingredients beside the directions and two small timers in the header"> |

<sub>Screenshots use made-up sample data and demo mode, which returns a sample recipe instead of reading the photo.</sub>

## Host your own

You need a free Cloudflare account and a fork of this repo.

1. **Deploy:** in the Cloudflare dashboard, go to **Workers & Pages → Create → Import a repository** and pick your fork. Keep the defaults and deploy. The database it needs is created automatically.
2. **Turn on Cloudflare Access (required):** open the Worker → **Access → Enable Access**. Choose **All traffic** and allow only your own email.

Open your Worker's URL and sign in through Access. That's it. Every push to `main` redeploys automatically.

> [!IMPORTANT]
> **Don't skip Access.** The app has no sign-in of its own. Without Access, anyone who finds your URL can read, change or delete your recipes and use up your AI allowance. It's free for personal use.

## Install on your phone

Open your Worker's URL on your phone and sign in.

- **Android (Chrome):** tap **Add recipes → Install the app**. If the button isn't there, use Chrome's **⋮** menu → **Install app**.
- **iPhone (Safari):** tap **Share** → **Add to Home Screen**.

The installed app opens full screen and works offline with the copy saved on your phone. Edits sync the next time you're online. Reading photos and links needs a connection.

## Your data

- Recipes are stored as Markdown in a **Cloudflare D1 database in your own account**, plus a copy on each of your devices. You can browse them in the dashboard under **Storage & databases → D1**.
- **Photos are never stored in Cloudflare.** They're shrunk in your browser and sent to Cloudflare's AI to be read. The originals stay on your device until you've checked the recipe, then they're removed.
- **Removed a recipe?** Undo it right away, or restore it from **Recently removed** for 30 days. After that its text is erased.
- **Edited on two devices at once?** Both versions are kept for you to compare.
- **Recipes missing from Cloudflare?** Each device keeps its copy and asks what to do.
- To move your book somewhere else, use **Download all**, then **Import** the `.zip` in the other copy.

## Develop locally

```sh
npm install
npm run demo
```

Demo mode needs no account. It doesn't read photos: every scan returns the same sample recipe, and its recipes are kept in a separate local database.

To read real photos, sign in to Cloudflare once and use `dev` instead. This uses your real daily AI allowance.

```sh
npx wrangler login
npm run dev
```

If your deployed site is behind Cloudflare Access, `npm run dev` also needs [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation) installed.

The app is plain JavaScript in `public`, with no build step. The Worker that reads photos and stores recipes is in `src`. Run `npm test` before you push. When you add a file to `public`, list it in `public/sw.js` too, so it works offline.

## What it uses on the free plan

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
