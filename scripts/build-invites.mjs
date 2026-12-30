#!/usr/bin/env node
/**
 * Option 2 Static Token-Split Builder (no npm packages)
 *
 * Reads private `wedding-master.json` and builds a deploy-ready `dist/` folder:
 * - NEVER copies `wedding-master.json` into `dist/`.
 * - Generates isolated `dist/data/<token>.json` (+ `.js` for offline file:// preview)
 *   containing ONLY each guest tier's allowed events and referenced venues.
 * - Generates pretty entry routes `dist/i/<token>/index.html` with WhatsApp OG tags.
 * - Generates `INVITE_LINKS.md` in the repo root (outside `dist/`) for easy sharing.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, writeInvitationPdf } from "./invitation-pdf.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const MASTER_PATH = path.join(ROOT, "wedding-master.json");
const SRC_DIR = path.join(ROOT, "src");
const DIST_DIR = path.join(ROOT, "dist");

function fail(message) {
  console.error(`\n[BUILD ERROR] ${message}\n`);
  process.exit(1);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function validateMaster(master) {
  if (!master || typeof master !== "object") fail("wedding-master.json must be a JSON object.");
  if (!master.theme || typeof master.theme !== "object") fail("Missing 'theme' section.");

  const colorKeys = [
    "paper", "paperWarm", "paperCard", "espresso", "caramel",
    "gold", "goldBright", "goldDeep", "dark", "darkWarm",
    "onDark", "onDarkMuted", "accent", "heroOverlay",
  ];
  for (const key of colorKeys) {
    const val = master.theme[key];
    if (typeof val !== "string" || !/^#[0-9a-fA-F]{6}$/.test(val)) {
      fail(`theme.${key} must be a 6-digit hex color like #F8F3EA (got: ${val}).`);
    }
  }

  if (!Array.isArray(master.venues) || master.venues.length === 0) {
    fail("At least one venue is required in 'venues'.");
  }
  const venueIds = new Set(master.venues.map((v) => v.id));

  if (!Array.isArray(master.events) || master.events.length === 0) {
    fail("At least one event is required in 'events'.");
  }
  const eventIds = new Set();
  for (const evt of master.events) {
    if (!evt.id || !/^[a-z0-9-]+$/.test(evt.id)) {
      fail(`Event id must be lowercase alphanumeric/hyphens (got: ${evt.id}).`);
    }
    if (eventIds.has(evt.id)) fail(`Duplicate event id: ${evt.id}`);
    eventIds.add(evt.id);
    for (const s of evt.schedule || []) {
      if (!s.label || !/^\d{2}:\d{2}$/.test(s.time || "")) {
        fail(`Event '${evt.id}' has a schedule entry without a label or a 24-hour time like "19:30".`);
      }
    }
    // A blank venueId is allowed: the function is listed without a venue
    if (evt.venueId && !venueIds.has(evt.venueId)) {
      fail(`Event '${evt.id}' references unknown venueId '${evt.venueId}'.`);
    }
  }

  if (!Array.isArray(master.tiers) || master.tiers.length === 0) {
    fail("At least one guest tier is required in 'tiers'.");
  }
  const tokens = new Set();
  for (const tier of master.tiers) {
    if (!tier.token || !/^[a-zA-Z0-9_-]{8,}$/.test(tier.token)) {
      fail(`Tier '${tier.id || "unnamed"}' token must be at least 8 URL-safe characters (got: ${tier.token}).`);
    }
    if (tokens.has(tier.token)) fail(`Duplicate tier token: ${tier.token}`);
    tokens.add(tier.token);
    if (!Array.isArray(tier.allowedEvents) || tier.allowedEvents.length === 0) {
      fail(`Tier '${tier.id}' must specify at least one event in allowedEvents.`);
    }
    for (const eid of tier.allowedEvents) {
      if (!eventIds.has(eid)) {
        fail(`Tier '${tier.id}' references unknown event '${eid}'.`);
      }
    }
  }
}

function buildTierEntryHtml(indexHtml, token, master) {
  const baseUrl = String(master.site?.baseUrl || "").replace(/\/+$/, "");
  const ogTitle = escapeHtml(master.site?.ogTitle || `${master.couple.bride} & ${master.couple.groom} — Wedding Invitation`);
  const ogDesc = escapeHtml(master.site?.ogDescription || master.couple.invitation);
  const ogImage = baseUrl ? `${baseUrl}/${master.assets.hero}` : `../../${master.assets.hero}`;

  const injectHead = [
    `  <base href="../../">`,
    `  <meta property="og:type" content="website">`,
    `  <meta property="og:title" content="${ogTitle}">`,
    `  <meta property="og:description" content="${ogDesc}">`,
    `  <meta property="og:image" content="${escapeHtml(ogImage)}">`,
    `  <meta name="twitter:card" content="summary_large_image">`,
    `  <script>window.__INVITE_TOKEN__ = ${JSON.stringify(token)};</script>`,
    `  <script src="data/${escapeHtml(token)}.js"></script>`,
  ].join("\n");

  return indexHtml.replace("<!-- TOKEN_HEAD_INJECT -->", injectHead);
}

function main() {
  if (!fs.existsSync(MASTER_PATH)) fail(`Cannot find ${MASTER_PATH}`);
  if (!fs.existsSync(SRC_DIR)) fail(`Cannot find ${SRC_DIR}`);

  const master = JSON.parse(fs.readFileSync(MASTER_PATH, "utf8"));
  validateMaster(master);

  // Clean dist/
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST_DIR, "data"), { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, "i"), { recursive: true });

  // Copy static source files & assets
  fs.writeFileSync(path.join(DIST_DIR, ".nojekyll"), "", "utf8");
  const rawIndexHtml = fs.readFileSync(path.join(SRC_DIR, "index.html"), "utf8");
  const rootIndexHtml = rawIndexHtml.replace(
    "<!-- TOKEN_HEAD_INJECT -->",
    `  <script src="data/public-shell.js"></script>`
  );
  fs.writeFileSync(path.join(DIST_DIR, "index.html"), rootIndexHtml, "utf8");
  fs.copyFileSync(path.join(SRC_DIR, "style.css"), path.join(DIST_DIR, "style.css"));
  fs.copyFileSync(path.join(SRC_DIR, "app.js"), path.join(DIST_DIR, "app.js"));
  copyDir(path.join(SRC_DIR, "assets"), path.join(DIST_DIR, "assets"));

  // Safe public shell (contains NO events, NO venues, NO dates, NO tokens)
  const publicShell = {
    previewMode: Boolean(master.previewMode),
    theme: master.theme,
    access: master.access,
    couple: {
      bride: master.couple.bride,
      groom: master.couple.groom,
      initials: master.couple.initials,
    },
    assets: {
      logo: master.assets.logo,
    },
  };
  const shellJson = JSON.stringify(publicShell, null, 2);
  fs.writeFileSync(path.join(DIST_DIR, "data", "public-shell.json"), shellJson, "utf8");
  fs.writeFileSync(
    path.join(DIST_DIR, "data", "public-shell.js"),
    `window.__WEDDING_SHELL__ = ${shellJson};\n`,
    "utf8"
  );

  const linkRows = [];
  const chrome = findChrome();
  const baseUrl = String(master.site?.baseUrl || "https://your-domain.com").replace(/\/+$/, "");

  for (const tier of master.tiers) {
    const allowedEventSet = new Set(tier.allowedEvents);
    const filteredEvents = master.events.filter((evt) => allowedEventSet.has(evt.id));
    const allowedVenueSet = new Set(filteredEvents.map((evt) => evt.venueId));
    const filteredVenues = master.venues.filter((v) => allowedVenueSet.has(v.id));

    const payload = {
      previewMode: Boolean(master.previewMode),
      designStyle: master.designStyle || "a",
      theme: master.theme,
      themePresets: master.themePresets || null,
      access: master.access,
      couple: {
        ...master.couple,
        ...(tier.invitationOverride ? { invitation: tier.invitationOverride } : {}),
      },
      story: master.story,
      gallery: master.gallery || [],
      venues: filteredVenues,
      events: filteredEvents,
      closing: {
        ...master.closing,
        ...(tier.invitationFile ? { invitationFile: tier.invitationFile } : {}),
      },
      assets: master.assets,
      focalPoints: master.focalPoints,
      features: {
        ...master.features,
        ...(tier.features || {}),
      },
    };

    const tierDir = path.join(DIST_DIR, "i", tier.token);
    fs.mkdirSync(tierDir, { recursive: true });

    // "auto" draws a one-page PDF for this guest group; without it the button is hidden
    if (payload.closing.invitationFile === "auto") {
      const pdf = "Mansi-Samarth-Invitation.pdf";
      const made = chrome && writeInvitationPdf(chrome, payload, master.invitationCard || {}, SRC_DIR, path.join(tierDir, pdf));
      payload.closing.invitationFile = made ? `i/${tier.token}/${pdf}` : "";
      if (!made) {
        console.warn(`[WARNING] No PDF made for '${tier.id}' (${chrome ? "Chrome could not draw it on one page" : "Google Chrome not found"}); its download button is hidden.`);
      }
    }

    const jsonStr = JSON.stringify(payload, null, 2);
    fs.writeFileSync(path.join(DIST_DIR, "data", `${tier.token}.json`), jsonStr, "utf8");
    fs.writeFileSync(
      path.join(DIST_DIR, "data", `${tier.token}.js`),
      `window.__WEDDING_PAYLOAD__ = ${jsonStr};\n`,
      "utf8"
    );

    fs.writeFileSync(
      path.join(tierDir, "index.html"),
      buildTierEntryHtml(rawIndexHtml, tier.token, master),
      "utf8"
    );

    linkRows.push({
      label: tier.label || tier.id,
      events: filteredEvents.map((e) => e.name).join(", "),
      venues: filteredVenues.map((v) => v.name).join(", "),
      prettyUrl: `${baseUrl}/i/${tier.token}/`,
      queryUrl: `${baseUrl}/?i=${tier.token}`,
      localFile: `dist/i/${tier.token}/index.html`,
    });
  }

  // Write private link cheat-sheet in repo root (NEVER inside dist/)
  const linksDoc = [
    "# Mansi & Samarth — Private Guest Invitation Links",
    "",
    "> **Keep this file private.** It is generated outside `dist/` and is never uploaded to the live website.",
    "",
    "| Guest Group | Visible Events | Live WhatsApp Link (Recommended) | Query Link (Alternate) | Local Offline Preview |",
    "|---|---|---|---|---|",
    ...linkRows.map(
      (r) =>
        `| ${r.label} | ${r.events} | \`${r.prettyUrl}\` | \`${r.queryUrl}\` | \`${r.localFile}\` |`
    ),
    "",
    "### Revoking or Rotating a Link",
    "1. Change that tier's `token` in `wedding-master.json` to a new random string (at least 8 characters).",
    "2. Re-run the build (`npm run build` or `.\\scripts\\build-invites.ps1`) and redeploy `dist/`.",
    "3. The old link immediately stops working and shows the private invitation gate.",
    "",
  ].join("\n");

  fs.writeFileSync(path.join(ROOT, "INVITE_LINKS.md"), linksDoc, "utf8");

  console.log(`Built ${linkRows.length} isolated guest tier bundles into dist/`);
  for (const r of linkRows) {
    console.log(`  - ${r.label}: ${r.events} -> ${r.localFile}`);
  }
  console.log(`Updated private cheat sheet: INVITE_LINKS.md`);
}

main();
