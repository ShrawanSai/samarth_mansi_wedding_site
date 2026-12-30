/**
 * One-page PDF invitation in the style of a traditional Gujarati wedding card (kankotri),
 * drawn from the same data and colours as the website.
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
const BAND = 30; // width of the patterned border

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

const formatDate = (iso, opts) =>
  new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "Asia/Kolkata" }).format(new Date(`${iso}T12:00:00+05:30`));

// "Sunday, the 21st of February 2027"
const formalDate = (iso) => {
  const day = Number(formatDate(iso, { day: "numeric" }));
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[day % 10] || "th";
  return `${formatDate(iso, { weekday: "long" })}, the ${day}${suffix} of ${formatDate(iso, { month: "long", year: "numeric" })}`;
};

const formatTime = (hhmm) => {
  if (!/^\d{2}:\d{2}$/.test(hhmm || "")) return "";
  const [h, m] = hhmm.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "AM" : "PM"}`;
};

const eventTime = (evt) => {
  if (evt.showTime === false) return "";
  const start = formatTime(evt.start);
  if (!start) return "Time to be announced";
  return evt.end ? `${start} – ${formatTime(evt.end)}` : `${start} onwards`;
};

const scheduleTime = (hhmm) => (hhmm === "00:00" ? "12:00 midnight" : formatTime(hhmm));

/* ---------------------------------------------------------------- artwork -- */

const n = (value) => Number(value.toFixed(2));

// A ruffled flower head: three rings of petals, dark to light
function blossom(id, [outer, middle, inner, line]) {
  const ring = (radius, petals, turn) => {
    let d = "";
    for (let i = 0; i <= petals; i++) {
      const a = ((i + turn) / petals) * Math.PI * 2;
      const x = n(Math.cos(a) * radius);
      const y = n(Math.sin(a) * radius);
      const r = n((Math.PI * radius) / petals + 0.25);
      d += i ? `A${r} ${r} 0 0 1 ${x} ${y}` : `M${x} ${y}`;
    }
    return `${d}Z`;
  };
  return `<g id="${id}" stroke="${line}" stroke-width=".35"><path d="${ring(7, 13, 0)}" fill="${outer}"/><path d="${ring(4.9, 11, 0.4)}" fill="${middle}"/><path d="${ring(2.7, 8, 0.2)}" fill="${inner}"/></g>`;
}

const DEFS = (theme) => `<defs>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.goldBright}"/><stop offset=".55" stop-color="${theme.gold}"/><stop offset="1" stop-color="${theme.goldDeep}"/></linearGradient>
  ${blossom("marigold", ["#DE7A12", "#F09A1E", "#FBBE3C", "#B75A0C"])}
  ${blossom("jasmine", ["#EADBA9", "#F6EBC6", "#FFFDF2", "#A98F4E"])}
  <g id="leaf"><path d="M0 0C5 5 5.500 15 0 25C-5.500 15-5 5 0 0Z" fill="#4F7038" stroke="#33502A" stroke-width=".5"/><path d="M0 2V22" stroke="#A9BC74" stroke-width=".6"/></g>
  <g id="bud" fill="none" stroke="url(#gold)" stroke-width=".9"><path d="M0-7C3.600-3.500 3.600 1.500 0 5C-3.600 1.500-3.600-3.500 0-7Z" fill="${theme.gold}" stroke="none"/><path d="M0 6C5 5.500 8 2 8.600-3C5.500-2.500 2.800 0 1.600 3.600M0 6C-5 5.500-8 2-8.600-3C-5.500-2.500-2.800 0-1.600 3.600"/></g>
  <g id="paisley" fill="none" stroke="${theme.gold}" stroke-linecap="round">
    <path d="M4 52C-20 52-30 32-24 14C-17-6 6-8 16-22C20-28 18-36 11-37C26-42 36-28 32-10C29 4 36 14 33 28C30 43 20 52 4 52Z" stroke-width="1.500" fill="${theme.gold}" fill-opacity=".16"/>
    <path d="M4 44C-14 44-22 30-17 17C-11 2 10 0 21-14C22-2 28 14 25 27C22 38 14 44 4 44Z" stroke-width=".8"/>
    <path d="M4 38V14M4 30C-4 30-9 25-10 18C-3 18 2 22 4 28M4 30C12 30 17 25 18 18C11 18 6 22 4 28" stroke-width="1"/>
    <path d="M4 14C0 10 0 6 4 1C8 6 8 10 4 14Z" fill="${theme.gold}" stroke="none"/>
    ${[[-31, 8], [-34, 20], [-33, 33], [-26, 45], [-15, 54], [-1, 59], [14, 58], [27, 52], [36, 42]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.500" fill="${theme.gold}" stroke="none"/>`).join("")}
  </g>
  <g id="speck" fill="${theme.gold}">${[0, 90, 180, 270].map((a) => `<path d="M0-1C1.200-2.200 1.200-3.400 0-4.600C-1.200-3.400-1.200-2.200 0-1Z" transform="rotate(${a})"/>`).join("")}</g>
  <g id="kalash" stroke="${theme.jewel}" stroke-width="1.300" stroke-linejoin="round" stroke-linecap="round">
    <g stroke-width=".9">
      ${[-74, -48, -22, 22, 48, 74].map((a) => `<use href="#leaf" transform="translate(0 40) rotate(${180 + a}) scale(${Math.abs(a) > 60 ? 1.15 : 1.35})"/>`).join("")}
    </g>
    <path d="M0 2C9 7 15 17 14 27C13 35 7 40 0 40C-7 40-13 35-14 27C-15 17-9 7 0 2Z" fill="#A8622A"/>
    <path d="M0 4C-3 14-4 26-2 39M0 4C4 13 6 25 5 38M-3 9C-9 17-10 27-8 36" fill="none" stroke="#6E3A15" stroke-width=".8"/>
    <path d="M-13 23C-5 27 5 27 13 23L14 29C5 33-5 33-14 29Z" fill="#C4342F" stroke-width=".8"/>
    <path d="M-19 40H19C20 45 17 47 13 48H-13C-17 47-20 45-19 40Z" fill="url(#gold)"/>
    <path d="M-11 48H11C10 53 14 56 20 60C32 68 34 84 24 94C18 100 10 102 0 102C-10 102-18 100-24 94C-34 84-32 68-20 60C-14 56-10 53-11 48Z" fill="url(#gold)"/>
    <path d="M-29 74C-10 79 10 79 29 74M-29 84C-10 89 10 89 29 84" fill="none" stroke-width=".9"/>
    ${[-22, -11, 0, 11, 22].map((x) => `<path d="M${x} ${n(75.5 + (484 - x * x) / 200)}l2.600 4-2.600 4-2.600-4Z" fill="#C4342F" stroke="none"/>`).join("")}
    <path d="M0 72C-5 68-5 63 0 57C5 63 5 68 0 72ZM0 72C-8 72-12 68-13 63C-7 63-2 66 0 72ZM0 72C8 72 12 68 13 63C7 63 2 66 0 72Z" fill="${theme.jewel}" stroke="none"/>
    <path d="M-13 102H13L17 109H-17Z" fill="url(#gold)"/>
  </g>
</defs>`;

// Alternating marigold and jasmine strings, like the ones in the couple's own photographs
function garland(x, top, count, flower) {
  const step = 9.4;
  let out = `<path d="M${x} ${top - 6}V${n(top + count * step + 8)}" stroke="#8B5E27" stroke-width=".8"/>`;
  for (let i = 0; i < count; i++) out += `<use href="#${flower}" transform="translate(${x} ${n(top + i * step)}) rotate(${(i * 47) % 360}) scale(.86)"/>`;
  const end = n(top + count * step);
  return `${out}<use href="#leaf" transform="translate(${x} ${end - 4}) rotate(28) scale(.55)"/><use href="#leaf" transform="translate(${x} ${end - 4}) rotate(-28) scale(.55)"/><circle cx="${x}" cy="${end + 5}" r="3" fill="#C4342F"/>`;
}

function frame(theme, H) {
  const W = WIDTH;
  const mid = BAND / 2 + 1;
  const left = BAND + 8;
  // The border's repeating lotus buds, spaced to land evenly on every side
  const run = (length, place) => {
    const count = Math.round((length - 44) / 21);
    let out = "";
    for (let i = 0; i <= count; i++) {
      const at = n(22 + (i * (length - 44)) / count);
      out += i % 2 ? `<circle cx="0" cy="0" r="1.700" fill="${theme.goldBright}" transform="${place(at)}"/>` : `<use href="#bud" transform="${place(at)}"/>`;
    }
    return out;
  };
  const corner = (x, y) =>
    `<g transform="translate(${x} ${y})"><rect x="-13" y="-13" width="26" height="26" fill="${theme.jewel}" stroke="${theme.gold}"/>${[0, 45, 90, 135, 180, 225, 270, 315]
      .map((a) => `<path d="M0-2C3-5 3-8 0-11C-3-8-3-5 0-2Z" fill="${theme.gold}" transform="rotate(${a})"/>`)
      .join("")}<circle r="2" fill="${theme.goldBright}"/></g>`;

  // Cusped palace arch: the left half runs from the border up to the point, then is mirrored
  const points = [[BAND, 208], [68, 150], [118, 112], [180, 89], [244, 78]];
  const radii = [46, 36, 38, 38];
  const mirror = ([x, y]) => [W - x, y];
  const rise = points.slice(1).map(([x, y], k) => `A${radii[k]} ${radii[k]} 0 0 1 ${x} ${y}`).join("");
  const fall = points.slice(0, 4).map((pt, k) => [mirror(pt), radii[k]]).reverse().map(([[x, y], r]) => `A${r} ${r} 0 0 1 ${x} ${y}`).join("");
  const arch = `M${points[0]}${rise}C266 74 290 66 300 46C310 66 334 74 ${mirror(points[4])}${fall}`;

  // Small flowers scattered over the maroon, behind the larger motifs
  let scatter = "";
  for (let row = 0; row < 9; row++) for (let col = 0; col < 14; col++) scatter += `<use href="#speck" x="${40 + col * 20 + (row % 2) * 10}" y="${42 + row * 17}"/>`;
  const half = `<g opacity=".5">${scatter}</g>
    <use href="#paisley" transform="translate(78 84) rotate(-32) scale(.7)"/>
    <use href="#paisley" transform="translate(138 66) rotate(28) scale(.4)"/>
    <use href="#paisley" transform="translate(196 58) rotate(38) scale(.32)"/>
    <use href="#paisley" transform="translate(48 144) rotate(-20) scale(.34)"/>`;
  const strings = [[50, 150, 14, "marigold"], [82, 128, 13, "jasmine"], [114, 104, 12, "marigold"], [147, 82, 10, "jasmine"], [179, 78, 7, "marigold"]].map((s) => garland(...s)).join("");

  return `<svg class="frame" viewBox="0 0 ${W} ${H}">${DEFS(theme)}
    <clipPath id="spandrel"><path d="${arch}V${BAND}H${BAND}Z"/></clipPath>
    <rect x="${left}" y="${left}" width="${W - 2 * left}" height="${H - 2 * left}" fill="none" stroke="${theme.gold}" stroke-width=".8"/>
    ${strings}<g transform="translate(${W}) scale(-1 1)">${strings}</g>
    <path d="${arch}V${BAND}H${BAND}Z" fill="${theme.jewel}"/>
    <g clip-path="url(#spandrel)">${half}<g transform="translate(${W}) scale(-1 1)">${half}</g></g>
    <path d="${arch}" fill="none" stroke="${theme.paperCard}" stroke-width="7"/>
    <path d="${arch}" fill="none" stroke="url(#gold)" stroke-width="4"/>
    <path d="${arch}" fill="none" stroke="${theme.jewel}" stroke-width=".9"/>
    <path d="M0 0H${W}V${H}H0ZM${BAND} ${BAND}V${H - BAND}H${W - BAND}V${BAND}Z" fill="${theme.jewel}"/>
    <g fill="none" stroke="${theme.gold}">
      <rect x="3.500" y="3.500" width="${W - 7}" height="${H - 7}" stroke-width="1.600"/>
      <rect x="${BAND - 2}" y="${BAND - 2}" width="${W - 2 * BAND + 4}" height="${H - 2 * BAND + 4}" stroke-width="2"/>
    </g>
    ${run(W, (at) => `translate(${at} ${mid})`)}${run(W, (at) => `translate(${at} ${H - mid}) rotate(180)`)}
    ${run(H, (at) => `translate(${mid} ${at}) rotate(-90)`)}${run(H, (at) => `translate(${W - mid} ${at}) rotate(90)`)}
    ${corner(mid, mid)}${corner(W - mid, mid)}${corner(mid, H - mid)}${corner(W - mid, H - mid)}
    <use href="#kalash" transform="translate(96 ${H - left - 106}) scale(.96)"/><use href="#kalash" transform="translate(${W - 96} ${H - left - 106}) scale(.96)"/>
  </svg>`;
}

const LOTUS = `<svg class="lotus" viewBox="0 0 64 26" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M32 3c-3 5-5 10-5 14 0 3 2.200 5 5 5s5-2 5-5c0-4-2-9-5-14Z"/><path d="M27 17c-5-1-10-4-13-8 1 6 5 11 11 12"/><path d="M37 17c5-1 10-4 13-8-1 6-5 11-11 12"/><path d="M21 21c-5 0-11-1-16-4 4 4 9 6 15 6"/><path d="M43 21c5 0 11-1 16-4-4 4-9 6-15 6"/><circle cx="32" cy="16" r="1.600" fill="currentColor"/></svg>`;

/* ------------------------------------------------------------------- card -- */

function invitationHtml(payload, card, srcDir) {
  const theme = payload.themePresets?.[payload.designStyle]?.theme || payload.theme;
  const url = (rel) => esc(pathToFileURL(path.join(srcDir, rel)).href);
  const { couple, events, venues } = payload;
  const lines = (text) => esc(text).replace(/\n/g, "<br>");
  const dressCodes = payload.features?.dressCodes !== false;

  const wedding = events.find((evt) => evt.id === "wedding") || events[events.length - 1];
  const venue = venues.find((v) => v.id === wedding.venueId) || venues[0];
  const family = (text) => (text ? `<p class="family">${lines(text)}</p>` : "");

  const days = [];
  for (const evt of events) {
    const day = days.find((d) => d.date === evt.date);
    if (day) day.events.push(evt);
    else days.push({ date: evt.date, events: [evt] });
  }
  const schedule = (evt) =>
    (evt.schedule || [])
      .map((s) => `<p>${esc(s.label)} · ${esc(scheduleTime(s.time))}</p>${s.place ? `<p class="from">${esc(s.place)}</p>` : ""}`)
      .join("");
  // Name the venue under each day only when the functions are not all in one place
  const samePlace = events.every((evt) => evt.venueId === wedding.venueId);
  const place = (evts) => {
    const names = new Set(evts.map((evt) => venues.find((v) => v.id === evt.venueId)?.name || ""));
    return !samePlace && names.size === 1 && !names.has("") ? `<p class="where">at ${esc([...names][0])}</p>` : "";
  };
  const programme =
    events.length > 1
      ? `<div class="programme">
      <div class="heading">${LOTUS}<p class="script" lang="gu">${esc(card.programmeScript)}</p><h2>${esc(card.programmeTitle)}</h2></div>
      <div class="days">${days
        .map(
          (d) => `<div class="day"><p class="date">${esc(formatDate(d.date, { weekday: "long", day: "numeric", month: "long" }).replace(" ", ", "))}</p>${place(d.events)}${d.events
            .map(
              (evt) =>
                `<div class="event"><h3>${esc(evt.name)}</h3>${eventTime(evt) && evt !== wedding ? `<p>${esc(eventTime(evt))}</p>` : ""}${schedule(evt)}${dressCodes && evt.attire ? `<p class="dress">${esc(evt.attire)}</p>` : ""}</div>`
            )
            .join("")}</div>`
        )
        .join("")}</div>
    </div>`
      : "";

  const height = (evt) => 45 + (eventTime(evt) && evt !== wedding ? 16 : 0) + (evt.schedule || []).reduce((sum, s) => sum + (s.place ? 29 : 16), 0);
  const tallest = Math.max(...days.map((d) => (place(d.events) ? 18 : 0) + d.events.reduce((sum, evt) => sum + height(evt), 0)));
  const families = [card.brideFamily, card.groomFamily].filter(Boolean).join("\n").split("\n").filter(Boolean).length;
  const H = 884 + (programme ? 116 + tallest : 22 + (wedding.schedule || []).length * 18) + families * 20;

  const ganesha = fs.readFileSync(path.join(srcDir, "assets/card/ganesha.svg"), "utf8").replace("<svg ", '<svg class="ganesha" ');
  const qr = venue?.qr ? `<img class="qr" src="${url(venue.qr)}" alt=""><p class="scan">Scan or tap for directions</p>` : "";
  const directions = /^https:\/\//.test(venue?.mapsUrl || "") ? `<a class="directions" href="${esc(venue.mapsUrl)}">${qr || "Directions"}</a>` : `<div class="directions">${qr}</div>`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(couple.bride)} weds ${esc(couple.groom)} — Wedding Invitation</title>
<style>
@page { size: ${WIDTH}px ${H}px; margin: 0; }
@font-face { font-family: Vibes; src: url("${url("assets/fonts/GreatVibes-Regular.woff2")}"); }
@font-face { font-family: Cormorant; src: url("${url("assets/fonts/CormorantGaramond-Regular.ttf")}"); }
@font-face { font-family: Cormorant; font-style: italic; src: url("${url("assets/fonts/CormorantGaramond-Italic.ttf")}"); }
@font-face { font-family: Lora; src: url("${url("assets/fonts/Lora-Regular.ttf")}"); }
@font-face { font-family: Deva; src: url("${url("assets/fonts/NotoSerifDevanagari-Regular.ttf")}"); }
@font-face { font-family: Gujr; src: url("${url("assets/fonts/NotoSerifGujarati-Regular.ttf")}"); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { position: relative; width: ${WIDTH}px; height: ${H}px; overflow: hidden; background: ${theme.paperCard}; color: ${theme.espresso}; font: 400 12px/1.45 Lora, serif; text-align: center; }
h1, h2, h3 { font-weight: 400; }
.script { font-family: Gujr, Deva, serif; }
.frame { position: absolute; inset: 0; width: 100%; height: 100%; }
.copy { position: absolute; top: 84px; bottom: 50px; left: 60px; right: 60px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; }
.ganesha { width: 96px; height: 118px; color: ${theme.jewel}; display: block; margin: 0 auto; }
.blessing { font-size: 17px; color: ${theme.jewel}; margin-top: 4px; }
.shlok { margin-top: 5px; font-size: 11.5px; line-height: 1.65; color: ${theme.goldDeep}; }
.request { font: italic 400 19px/1.36 Cormorant, serif; }
.names { margin-top: -2px; }
.names h1 { font: 400 66px/.98 Vibes, cursive; color: ${theme.jewel}; }
.family { font: italic 400 16px/1.25 Cormorant, serif; color: ${theme.caramel}; }
.weds { display: flex; align-items: center; justify-content: center; gap: 14px; font: italic 400 25px/1.1 Cormorant, serif; color: ${theme.goldDeep}; margin: 4px 0 7px; }
.weds svg { width: 92px; height: 12px; }
.when { font: 400 23px/1.3 Cormorant, serif; color: ${theme.jewel}; }
.at { font: italic 400 16px/1.4 Cormorant, serif; }
.place { font: 400 25px/1.25 Cormorant, serif; color: ${theme.jewel}; }
.place i { font-size: 18px; color: ${theme.espresso}; }
.lotus { width: 46px; height: 18px; color: ${theme.gold}; display: block; margin: 0 auto 1px; }
.programme { width: 100%; }
.heading .script { font-size: 13px; color: ${theme.goldDeep}; }
.heading h2 { font: 400 25px/1.15 Cormorant, serif; color: ${theme.jewel}; margin-bottom: 8px; }
.days { display: flex; justify-content: center; }
.days { margin: 0 -14px; }
.day { flex: ${days.length > 2 ? "0 1 auto; padding: 0 7px; min-width: 146px" : "0 1 232px; padding: 0 10px"}; white-space: nowrap; }
.day + .day { border-left: 1px solid ${theme.gold}; }
.date { font: italic 400 16.5px/1.3 Cormorant, serif; color: ${theme.goldDeep}; margin-bottom: 5px; }
.where { font: italic 400 13.5px/1.2 Cormorant, serif; margin: -4px 0 5px; }
.event + .event { margin-top: 7px; }
.event h3 { font: 400 ${days.length > 2 ? 19 : 20}px/1.12 Cormorant, serif; color: ${theme.jewel}; }
.event p { font-size: ${days.length > 2 ? 10.5 : 11}px; line-height: 1.4; }
.event .dress { font: italic 400 14px/1.15 Cormorant, serif; color: ${theme.caramel}; }
.event .from { font-size: 9.5px; line-height: 1.3; color: ${theme.caramel}; }
.order { margin-top: 12px; font-size: 13px; line-height: 1.5; }
.order .from { font: italic 400 14px/1.2 Cormorant, serif; color: ${theme.caramel}; }
.closing { font: italic 400 18px/1.3 Cormorant, serif; }
.directions { display: block; color: ${theme.caramel}; text-decoration: none; }
.qr { width: 112px; height: 112px; display: block; margin: 0 auto 4px; padding: 3px; background: #FFFFFF; border: 1px solid ${theme.gold}; }
.scan { font-size: 9.5px; }
</style></head><body>
${frame(theme, H)}
<main class="copy">
  <div>${ganesha}<p class="blessing script" lang="gu">॥ શ્રી ગણેશાય નમઃ ॥</p><p class="shlok script" lang="gu">${lines(card.shlok)}</p></div>
  <p class="request">${lines(card.request)}</p>
  <div class="names">
    <h1>${esc(couple.bride)}</h1>${family(card.brideFamily)}
    <p class="weds"><svg viewBox="0 0 92 12" fill="none" stroke="${theme.gold}"><path d="M0 6H70C76 6 78 1 84 1C89 1 91 6 87 8C84 9.500 81 7 83 5"/><circle cx="4" cy="6" r="1.800" fill="${theme.gold}"/></svg>weds<svg viewBox="0 0 92 12" fill="none" stroke="${theme.gold}"><path d="M92 6H22C16 6 14 1 8 1C3 1 1 6 5 8C8 9.500 11 7 9 5"/><circle cx="88" cy="6" r="1.800" fill="${theme.gold}"/></svg></p>
    <h1>${esc(couple.groom)}</h1>${family(card.groomFamily)}
  </div>
  <div>
    <p class="when">on ${esc(formalDate(wedding.date))}</p>
    <p class="at">${esc([eventTime(wedding), !programme && dressCodes && wedding.attire && `Dress: ${wedding.attire}`].filter(Boolean).join(" · "))}</p>
    ${venue ? `<p class="place"><i>at</i> ${esc(venue.name)}</p><p>${esc(venue.address)}</p>` : ""}
    ${programme ? "" : `<div class="order">${schedule(wedding)}</div>`}
  </div>
  ${programme}
  <p class="closing">${lines(card.closing)}</p>
  ${directions}
</main>
<script>
  // Long family names or extra events: shrink the wording slightly rather than run off the card
  document.fonts.ready.then(() => {
    const copy = document.querySelector(".copy");
    for (let zoom = 1; copy.scrollHeight > copy.clientHeight + 1 && zoom > 0.7; ) copy.style.zoom = zoom -= 0.02;
  });
</script>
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
export function writeInvitationPdf(chrome, payload, card, srcDir, outFile) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "invitation-"));
  try {
    const html = path.join(work, "invitation.html");
    fs.writeFileSync(html, invitationHtml(payload, card, srcDir), "utf8");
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
