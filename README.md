# Mansi & Samarth — Golden Hour Wedding Invitation (Option 2: Smart Static + Token Isolation)

A bespoke, mobile-first digital wedding invitation built for **Mansi & Samarth**—with **zero backend, zero database, zero login**, and **build-time isolated guest links** so guests invited only to the Wedding never even download Haldi/Mehendi/Sangeet details.

---

## How It Works

1. You edit **one master file**: [`wedding-master.json`](wedding-master.json) (dates, venues, story, colors, and guest tiers).
2. Running the build splits `wedding-master.json` into isolated files inside `dist/`:
   - `dist/data/<token>.json` — contains **only** the events & venues allowed for that guest tier.
   - `dist/i/<token>/index.html` — pretty WhatsApp-friendly URL (`/i/<token>/`) with Open Graph preview tags + offline `file://` preview support.
   - `wedding-master.json` and `INVITE_LINKS.md` are **never copied into `dist/`**.
3. You deploy only the `dist/` folder (free static hosting on Cloudflare Pages, Vercel, Netlify, or GitHub Pages).

---

## Quick Preview on Your Computer (No Server Needed!)

1. Run the build (already pre-built for you, or re-run after editing `wedding-master.json`):
   - **Windows PowerShell:** `.\scripts\build-invites.ps1`
   - **Node.js (Mac/Linux/Windows):** `npm run build`
2. Open [`INVITE_LINKS.md`](INVITE_LINKS.md) to see all generated links.
3. Double-click any of these files directly in Chrome/Edge to preview each guest group offline:
   - **All 4 Events (Family):** `dist/i/k9x4m2p7q3v8/index.html`
   - **Sangeet & Wedding (Friends):** `dist/i/r3t8w1q5n6y2/index.html`
   - **Wedding Only:** `dist/i/b7n2v6z9c4h8/index.html`
   - **No Token (Private Gate):** `dist/index.html`

---

## Customising Before Going Live

### 1. Edit Content, Colors & Guest Groups (`wedding-master.json`)
- **Theme Colors:** Edit `theme` in `wedding-master.json` (single source of truth—no hardcoded colors exist in CSS or HTML). Set `photoWarmth: 0` if you want raw untouched photo colors.
- **Wedding Details:** Update `couple`, `story`, `venues`, `events`, and `closing`.
- **Site Base URL:** Set `site.baseUrl` to your real domain (e.g. `https://mansiandsamarth.com`) so WhatsApp preview images load properly.
- **Guest Groups (`tiers`):** Add/edit groups and list which `allowedEvents` each group sees. Use random 8+ character strings for `token`.
- **Go-Live Flag:** Once sample details & photos are replaced, set `"previewMode": false`.

### 2. Swap Photos, Logo, Music & Invitation PDF (Zero Code Changes)
Replace any file in `src/assets/` keeping the **exact same filename and extension**, then re-run the build:

```
src/assets/
├── logo/logo.png                 # Mansi & Samarth's monogram logo
├── hero/photo.jpg                # Full-screen hero photograph
├── couple/photo.jpg              # Meet the Couple portrait
├── date/photo.jpg                # Save the Date photo
├── story/photo.jpg               # Newspaper story photo
├── closing/photo.jpg             # Closing background photo
├── events/
│   ├── haldi/artwork.jpg         # Fine-line heritage illustration
│   ├── mehendi/artwork.jpg
│   ├── sangeet/artwork.jpg
│   └── wedding/artwork.jpg
├── music/track.mp3               # Instrumental background music
└── documents/invitation.pdf      # Downloadable wedding card PDF
```

*(Tip: You can also give different guest tiers different PDFs by adding `"invitationFile": "assets/documents/wedding-only.pdf"` to a tier in `wedding-master.json`!)*

---

## Going Live for \$0 (Pick Any One)

> **Important:** Keep your Git repository **Private** so `wedding-master.json` stays private! Only `dist/` gets published publicly.

- **Vercel / Cloudflare Pages / Netlify (Fastest — 5 minutes):**
  1. Push this repo to a **Private** GitHub repository.
  2. Import the repo in Cloudflare Pages / Vercel / Netlify.
  3. Set **Build command:** `npm run build` and **Output directory:** `dist`.
  4. Attach your custom domain and share the `/i/<token>/` links from `INVITE_LINKS.md` on WhatsApp!
- **GitHub Pages:**
  - A ready-made workflow is included at [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

### Revoking a Leaked Link
Change that group's `token` in `wedding-master.json`, rebuild, and push—the old link immediately shows the private invitation gate.

---

## Upgrading to Full-Stack Later (Optional)

The frontend is already decoupled from the data source: `src/app.js` loads a single `WeddingInvitePayload` JSON object via `fetch("data/<token>.json")`.
If Samarth later wants an in-browser `/admin` editor, live RSVP, or moderated Guestbook, we only need to:
1. Swap that `fetch` URL to `/api/invite/<token>` (backed by SQLite/Turso on Vercel or Firestore on Firebase).
2. Add the lean `/admin` tabs—keeping the entire Golden Hour design, envelope reveal, hybrid scroll, and assets intact.
