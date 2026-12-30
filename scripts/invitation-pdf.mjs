/**
 * One-page PDF invitation, drawn from the same data and theme as the website.
 *
 * Used by build-invites.mjs when "invitationFile" is "auto". Each guest group gets its
 * own PDF listing only the events it is invited to. Needs Google Chrome or Chromium,
 * which GitHub's build machines already have; set CHROME_PATH to use a specific one.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const WIDTH = 600;

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

const formatDate = (iso, opts) =>
  new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "Asia/Kolkata" }).format(new Date(`${iso}T12:00:00+05:30`));

const formatTime = (hhmm) => {
  if (!/^\d{2}:\d{2}$/.test(hhmm || "")) return "";
  const [h, m] = hhmm.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "AM" : "PM"}`;
};

const eventTime = (evt) => {
  const start = formatTime(evt.start);
  if (!start) return "Time to be announced";
  return evt.end ? `${start} – ${formatTime(evt.end)}` : start;
};

const LOTUS = `<svg class="lotus" viewBox="0 0 64 26" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M32 3c-3 5-5 10-5 14 0 3 2.2 5 5 5s5-2 5-5c0-4-2-9-5-14Z"/><path d="M27 17c-5-1-10-4-13-8 1 6 5 11 11 12"/><path d="M37 17c5-1 10-4 13-8-1 6-5 11-11 12"/><path d="M21 21c-5 0-11-1-16-4 4 4 9 6 15 6"/><path d="M43 21c5 0 11-1 16-4-4 4-9 6-15 6"/><circle cx="32" cy="16" r="1.6" fill="currentColor"/></svg>`;
const CORNER = `<path d="M2 46V12C2 6.5 6.5 2 12 2h34M8 40V16c0-4.4 3.6-8 8-8h24M12 12c4 0 8 4 8 8-4 0-8-4-8-8Z"/>`;

function invitationHtml(payload, srcDir) {
  const theme = payload.themePresets?.[payload.designStyle]?.theme || payload.theme;
  const url = (rel) => esc(pathToFileURL(path.join(srcDir, rel)).href);
  const { couple, events, venues } = payload;

  // A longer programme gets a taller page, so the couple in the photograph stay clear of the text
  const HEIGHT = events.length > 3 ? 1250 : 1080;
  const compact = events.length <= 2;

  const days = [];
  for (const evt of events) {
    const day = days.find((d) => d.date === evt.date);
    if (day) day.events.push(evt);
    else days.push({ date: evt.date, events: [evt] });
  }

  const eventHtml = (evt) => {
    const art = `assets/events/${evt.id}/artwork.jpg`;
    return `<div class="event">
      ${fs.existsSync(path.join(srcDir, art)) ? `<div class="arch"><img src="${url(art)}" alt=""></div>` : ""}
      <h3>${esc(evt.name)}</h3>
      ${evt.ceremonial ? `<p class="script" lang="${esc(evt.ceremonialLang || "")}">${esc(evt.ceremonial)}</p>` : ""}
      ${compact ? `<p class="date">${esc(formatDate(evt.date, { weekday: "long", day: "numeric", month: "long" }))}</p>` : ""}
      <p class="time">${esc(eventTime(evt))}</p>
      ${payload.features?.dressCodes !== false && evt.attire ? `<p class="dress">${esc(evt.attire)}</p>` : ""}
    </div>`;
  };

  const venueHtml = (v) => {
    const qr = v.qr ? `<img class="qr" src="${url(v.qr)}" alt="">` : "";
    const inner = `${qr}<div class="venue-copy">
        <p class="label">The Venue</p>
        <h2>${esc(v.name)}</h2>
        <p>${esc(v.address)}</p>
        ${qr ? '<p class="scan">Scan or tap for directions</p>' : ""}
      </div>`;
    return /^https:\/\//.test(v.mapsUrl || "") ? `<a class="venue" href="${esc(v.mapsUrl)}">${inner}</a>` : `<div class="venue">${inner}</div>`;
  };

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(couple.bride)} & ${esc(couple.groom)} — Wedding Invitation</title>
<style>
@page { size: ${WIDTH}px ${HEIGHT}px; margin: 0; }
@font-face { font-family: Cormorant; src: url("${url("assets/fonts/CormorantGaramond-Regular.ttf")}"); }
@font-face { font-family: Cormorant; font-style: italic; src: url("${url("assets/fonts/CormorantGaramond-Italic.ttf")}"); }
@font-face { font-family: Lora; src: url("${url("assets/fonts/Lora-Regular.ttf")}"); }
@font-face { font-family: Deva; src: url("${url("assets/fonts/NotoSerifDevanagari-Regular.ttf")}"); }
@font-face { font-family: Gujr; src: url("${url("assets/fonts/NotoSerifGujarati-Regular.ttf")}"); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; display: flex; flex-direction: column;
  background: ${theme.dark}; color: ${theme.espresso}; font: 400 12.5px/1.5 Lora, serif; text-align: center; }
h1, h2, h3 { font-family: Cormorant, serif; font-weight: 400; line-height: 1.05; }
.script { font-family: Deva, Gujr, serif; }
img { display: block; }

.top { position: relative; flex: 1; min-height: 0; margin-bottom: -44px; color: ${theme.onDark}; }
.top > img:first-child { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 58%; }
.shade { position: absolute; inset: 0; background: linear-gradient(180deg, ${theme.heroOverlay}b3 0%, ${theme.heroOverlay}00 24%, ${theme.heroOverlay}00 42%, ${theme.heroOverlay}d9 76%, ${theme.heroOverlay} 100%); }
.mark { position: absolute; top: 66px; left: 50%; height: 84px; transform: translateX(-50%); }
.blessing { position: absolute; top: 36px; left: 0; right: 0; font-size: 14px; letter-spacing: .06em; color: ${theme.goldBright}; }
.names { position: absolute; left: 0; right: 0; bottom: 62px; }
.names p { color: ${theme.goldBright}; letter-spacing: .2em; text-transform: uppercase; font-size: 11px; }
.names h1 { font-size: 66px; margin: 4px 0 8px; }
.names h1 i { color: ${theme.goldBright}; font-size: .72em; padding: 0 .06em; }

.panel { position: relative; }
.crest { display: block; width: 100%; height: 46px; margin-bottom: -1px; }
.sheet { background: ${theme.paperCard}; padding: 2px 34px 22px; }
.lotus { width: 50px; height: 20px; color: ${theme.jewel}; margin: 0 auto; display: block; }
.invite { max-width: 400px; margin: 4px auto 12px; font: italic 400 19px/1.3 Cormorant, serif; }
.day { display: flex; align-items: center; gap: 14px; margin: 0 0 10px; font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: ${theme.jewel}; }
.day::before, .day::after { content: ""; flex: 1; height: 1px; background: ${theme.gold}; opacity: .55; }
.events { display: flex; justify-content: center; gap: 16px; margin-bottom: 14px; }
.event { width: 166px; }
.arch { width: 104px; height: 104px; margin: 0 auto 7px; padding: 12px 9px 5px; border: 1px solid ${theme.gold}; border-radius: 52px 52px 3px 3px; background: #F9EFE3; overflow: hidden; }
.arch img { width: 100%; height: 100%; object-fit: contain; }
.event h3 { font-size: 25px; line-height: 1.15; }
.event .script { font-size: 12px; line-height: 1.5; margin: 3px 0 1px; color: ${theme.goldDeep}; }
.event .dress { font-style: italic; font-family: Cormorant, serif; font-size: 14.5px; line-height: 1.25; color: ${theme.caramel}; }
.event .date { color: ${theme.jewel}; }
.compact { gap: 34px; margin: 4px 0 18px; }
.compact .event { width: 220px; }
.compact .arch { width: 138px; height: 140px; border-radius: 69px 69px 3px 3px; padding: 18px 12px 7px; margin-bottom: 9px; }
.compact h3 { font-size: 32px; }
.compact .script { font-size: 14px; }
.compact .time, .compact .date { font-size: 13.5px; }
.compact .dress { font-size: 17px; }

.venue { display: flex; align-items: center; justify-content: center; gap: 26px; padding: 20px 34px 34px; background: ${theme.jewel}; color: ${theme.onDark}; text-align: left; text-decoration: none; }
.qr { width: 118px; height: 118px; padding: 5px; background: #FFFFFF; }
.venue .label { font-size: 10.5px; letter-spacing: .2em; text-transform: uppercase; color: ${theme.goldBright}; }
.venue h2 { font-size: 31px; margin: 3px 0 4px; }
.scan { font-size: 11.5px; font-style: normal; color: ${theme.goldBright}; }

.frame { position: absolute; inset: 0; width: 100%; height: 100%; }
</style></head><body>
<div class="top">
  <img src="${url(payload.assets.hero)}" alt="">
  <div class="shade"></div>
  <p class="blessing script" lang="gu">॥ શ્રી ગણેશાય નમઃ ॥</p>
  ${payload.assets.monogram ? `<img class="mark" src="${url(payload.assets.monogram)}" alt="">` : ""}
  <div class="names">
    <p>The Wedding Of</p>
    <h1>${esc(couple.bride)} <i>&amp;</i> ${esc(couple.groom)}</h1>
    <p>${esc(formatDate(couple.weddingDate, { day: "numeric", month: "long", year: "numeric" }))} · ${esc(couple.city)}</p>
  </div>
</div>
<div class="panel">
  <svg class="crest" viewBox="0 0 600 46" preserveAspectRatio="none">
    <path d="M0 46V42Q52 40 72 30Q122 34 148 22Q196 25 220 13Q262 14 300 1Q338 14 380 13Q404 25 452 22Q478 34 528 30Q548 40 600 42V46Z" fill="${theme.paperCard}"/>
    <path d="M0 42Q52 40 72 30Q122 34 148 22Q196 25 220 13Q262 14 300 1Q338 14 380 13Q404 25 452 22Q478 34 528 30Q548 40 600 42" fill="none" stroke="${theme.gold}" stroke-width="1.4"/>
  </svg>
  <div class="sheet">
    ${LOTUS}
    <p class="invite">${esc(couple.invitation)}</p>
    ${
      compact
        ? `<div class="events compact">${events.map(eventHtml).join("")}</div>`
        : days
            .map(
              (d) => `<p class="day">${esc(formatDate(d.date, { weekday: "long", day: "numeric", month: "long" }))}</p>
    <div class="events">${d.events.map(eventHtml).join("")}</div>`
            )
            .join("")
    }
  </div>
  ${venues.map(venueHtml).join("")}
</div>
<svg class="frame" viewBox="0 0 ${WIDTH} ${HEIGHT}" fill="none" stroke="${theme.goldBright}">
  <rect x="14" y="14" width="${WIDTH - 28}" height="${HEIGHT - 28}" stroke-width="1" opacity=".75"/>
  ${[`translate(20 20)`, `translate(${WIDTH - 20} 20) scale(-1 1)`, `translate(20 ${HEIGHT - 20}) scale(1 -1)`, `translate(${WIDTH - 20} ${HEIGHT - 20}) scale(-1 -1)`]
    .map((t) => `<g transform="${t} scale(.72)" stroke-width="1.4">${CORNER}</g>`)
    .join("")}
</svg>
</body></html>`;
}

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || "";
}

/** Writes the PDF and returns true, or returns false if it could not be made as exactly one page. */
export function writeInvitationPdf(chrome, payload, srcDir, outFile) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "invitation-"));
  try {
    const html = path.join(work, "invitation.html");
    fs.writeFileSync(html, invitationHtml(payload, srcDir), "utf8");
    spawnSync(
      chrome,
      [
        "--headless",
        "--disable-gpu",
        "--no-sandbox", // only ever opens the local file written above
        "--no-first-run",
        `--user-data-dir=${path.join(work, "profile")}`,
        "--no-pdf-header-footer",
        `--print-to-pdf=${outFile}`,
        pathToFileURL(html).href,
      ],
      { stdio: "ignore", timeout: 60000 }
    );
    if (!fs.existsSync(outFile)) return false;
    const pages = fs.readFileSync(outFile, "latin1").match(/\/Type\s*\/Page\b(?!s)/g) || [];
    if (pages.length === 1) return true;
    fs.rmSync(outFile);
    return false;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
