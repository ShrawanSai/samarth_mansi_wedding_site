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
   - **All 7 Events (Family):** `dist/i/k9x4m2p7q3v8/index.html`
   - **Sangeet & Wedding (Friends):** `dist/i/r3t8w1q5n6y2/index.html`
   - **Wedding Only:** `dist/i/b7n2v6z9c4h8/index.html`
   - **No Token (Private Gate):** `dist/index.html`

---

## Customising Before Going Live

### 1. Edit Content, Colors & Guest Groups (`wedding-master.json`)
- **Theme Colors:** Edit `theme` in `wedding-master.json` (single source of truth—no hardcoded colors exist in CSS or HTML). Set `photoWarmth: 0` if you want raw untouched photo colors.
- **Wedding Details:** Update `couple`, `story`, `gallery`, `venues`, `events`, and `closing`.
- **Site Base URL:** Set `site.baseUrl` to your real domain (e.g. `https://mansiandsamarth.com`) so WhatsApp preview images load properly.
- **Guest Groups (`tiers`):** Add/edit groups and list which `allowedEvents` each group sees. Use random 8+ character strings for `token`.
- **Go-Live Flag:** Once sample details & photos are replaced, set `"previewMode": false`.

### 2. Swap Photos, Logo, QR, Music & Invitation PDF (Zero Code Changes)
Replace any file in `src/assets/` keeping the **exact same filename and extension**, then re-run the build:

```
src/assets/
├── logo/logo.png                 # Full logo with names (opening card, closing, private gate)
├── logo/monogram.png             # Monogram only (wax seal, hero, top bar, browser tab)
├── hero/photo.jpg                # Opening photograph
├── couple/photo.jpg              # Meet the Couple: centre arch
├── couple/photo-left.jpg         #   left arch
├── couple/photo-right.jpg        #   right arch
├── date/photo.jpg                # Save the Date photo
├── countdown/photo.jpg           # Behind the countdown
├── story/milestone-1.jpg … -3    # Newspaper photos
├── gallery/photo-1.jpg … -4      # Edge-to-edge photo band above the celebrations
├── events/<event>/photo.jpg      # Large photo for each function (ganesh-sthapna, mehendi, haldi, engagement, sangeet, grah-shanti, wedding)
├── events/<event>/artwork.jpg    # Small line illustration for each event
├── venue/qr.png                  # Venue QR code
├── closing/photo.jpg             # Closing background photo
├── music/track.mp3               # Background music (any MP3; it loops)
└── (invitation PDF)              # Drawn automatically, see below
```

If a photo is cropped badly, adjust its `photoPosition` in `wedding-master.json` (`"50% 20%"` keeps more of the top, `"50% 80%"` more of the bottom). To add or remove photos in the band or the newspaper, add or remove entries under `gallery` or `story.milestones`.

**Our Story notes:** each newspaper photo turns over when tapped. Write the back of each card in its `text` under `story.milestones` (two to four sentences, up to about 60 words, fits the smallest phones). While `previewMode` is `true` an empty `text` shows a reminder; once it is `false`, a card with no text simply stays a photo.

**Event times:** `start` and `end` use the 24-hour clock (`"19:30"`). Leave them empty (`""`) and the site and PDF say "Time to be announced", and the calendar button saves an all-day entry. With only a `start`, the time reads "7:00 PM onwards". Set `"showTime": false` to leave the time out altogether, and `"venueId": ""` to leave the venue out (Mehendi uses both). `schedule` lists things within a function, such as lunch or the barat; `"00:00"` shows as midnight. Events appear in the order they are listed.

**Dress codes:** `attire` is the text. Add `colors` to an event to show colour dots under it, or leave `colors` out for none.

**Invitation PDF:** with `"invitationFile": "auto"`, every build draws a one-page traditional wedding card (kankotri) for each guest group, listing only that group's events. Its wording is under `invitationCard`: `shlok`, `request`, `closing`, the programme headings, and `brideFamily` / `groomFamily` for the parents' names (for example `"Daughter of Smt. … & Shri …"`; left empty, the line is skipped). Use `\n` for a new line. To use your own design instead, upload it to `src/assets/documents/` and set `invitationFile` to its path, for example `"assets/documents/card.pdf"`. The automatic PDF needs Google Chrome; GitHub has it, and if it is missing the download button is hidden. The Windows PowerShell build does not draw it.

**Music:** any MP3 works as long as it is named exactly `track.mp3`. It loops, and only downloads when a guest taps the music note, but keep it under about 5 MB so it starts quickly on mobile data. To remove the music button, set `"music": false` under `features`. Use a song you have the right to share, since the site is public.

**Instagram:** paste the full profile address (`https://www.instagram.com/yourname/`) into `closing.instagramUrl`. While it is blank, the button stays hidden.

If the venue changes, update both `venue/qr.png` and that venue's `mapsUrl`: the picture and the button are separate.

### 3. Editing Straight from GitHub (No Computer Setup)
With write access to this repository:
- **Text, dates, times:** open `wedding-master.json` → pencil icon → edit between the quotes → **Commit changes**.
- **Photos:** open the photo's folder under `src/assets/` → **Add file → Upload files** → drop in a file with the same name → **Commit changes**.

Every commit to `main` rebuilds and publishes the live site within a couple of minutes. If a typo breaks `wedding-master.json`, the build fails under the **Actions** tab and the previous version stays live.

### 4. Opening Animation Speed
Change `--open-pace` in `src/style.css` (`1` is about 9 seconds, `1.3` is slower, `0.8` is quicker).

### 5. Scrolling
On phones, one swipe moves one section, using the browser's own scroll snapping. For plain free scrolling, set `"sectionScroll": false` under `features`. "Begin the Story" plays through every section by itself until the guest touches the screen; its timing is in `initTour` in `src/app.js` (`GLIDE_MS` and `restOn`).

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
2. Add the lean `/admin` tabs—keeping the entire Golden Hour design, envelope reveal, and assets intact.
