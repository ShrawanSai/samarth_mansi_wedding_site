(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (val) =>
    String(val ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));

  const safeHref = (val) => {
    try {
      const u = new URL(val);
      return u.protocol === "https:" ? esc(u.href) : "";
    } catch {
      return "";
    }
  };

  const safeHex = (val) => (/^#[0-9a-f]{6}$/i.test(String(val || "")) ? val : "");
  const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function applyTheme(theme, focalPoints) {
    if (!theme) return;
    const root = document.documentElement;
    Object.entries(theme).forEach(([key, value]) => {
      const cssVar = "--" + key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
      root.style.setProperty(cssVar, String(value));
    });
    if (focalPoints) {
      root.style.setProperty("--mobile-hero-position", focalPoints.heroMobile || focalPoints.hero || "50% 35%");
      root.style.setProperty("--mobile-date-position", focalPoints.dateMobile || focalPoints.date || "52% 42%");
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && theme.paper) metaTheme.content = theme.paper;
  }

  function resolveToken() {
    if (typeof window.__INVITE_TOKEN__ === "string" && window.__INVITE_TOKEN__.trim()) {
      return window.__INVITE_TOKEN__.trim();
    }
    const params = new URLSearchParams(window.location.search);
    const qToken = params.get("i") || params.get("invite") || params.get("t");
    if (qToken && /^[a-zA-Z0-9_-]{8,}$/.test(qToken)) return qToken;

    const hashMatch = window.location.hash.match(/^#i=([a-zA-Z0-9_-]{8,})$/);
    if (hashMatch) return hashMatch[1];

    return null;
  }

  async function loadPublicShell() {
    if (window.__WEDDING_SHELL__) return window.__WEDDING_SHELL__;
    try {
      const res = await fetch("data/public-shell.json", { cache: "no-store" });
      if (res.ok) return await res.json();
    } catch {
      // Fallback to defaults
    }
    return null;
  }

  async function showPrivateGate() {
    const shell = await loadPublicShell();
    if (shell?.theme) applyTheme(shell.theme);

    const gate = $("accessGate");
    if (shell?.assets?.logo) {
      $("gateLogo").src = shell.assets.logo;
      $("gateLogo").alt = shell.couple ? `${shell.couple.bride} & ${shell.couple.groom}` : "";
      $("gateEyebrow").hidden = true;
    } else {
      $("gateLogo").hidden = true;
    }
    $("gateEyebrow").textContent =
      shell?.access?.invalidEyebrow ||
      (shell?.couple ? `${shell.couple.bride} & ${shell.couple.groom}` : "Wedding Invitation");
    $("gateTitle").textContent = shell?.access?.invalidTitle || "A Private Celebration";
    $("gateMessage").textContent =
      shell?.access?.invalidMessage ||
      "Please open your personal invitation using the link shared with you by the family.";
    $("gateContact").textContent = shell?.access?.contactNote || "";

    document.body.classList.add("sealed");
    $("cover").hidden = true;
    $("experience").hidden = true;
    gate.hidden = false;
  }

  async function loadInvitePayload(token) {
    // 1. Offline file:// fallback (injected via data/<token>.js inside dist/i/<token>/index.html)
    if (window.location.protocol === "file:" && window.__WEDDING_PAYLOAD__) {
      return window.__WEDDING_PAYLOAD__;
    }
    // 2. Clean HTTP fetch of the isolated per-tier JSON file (future full-stack swaps URL to /api/invite/<token>)
    try {
      const res = await fetch(`data/${encodeURIComponent(token)}.json`, { cache: "no-store" });
      if (res.ok) return await res.json();
    } catch {
      // Fall through to preloaded payload if available
    }
    if (window.__WEDDING_PAYLOAD__) return window.__WEDDING_PAYLOAD__;
    return null;
  }

  function formatDate(isoDate, opts = { day: "numeric", month: "long", year: "numeric" }) {
    const d = new Date(isoDate + "T12:00:00+05:30");
    if (Number.isNaN(d.getTime())) return "Date to be announced";
    return new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "Asia/Kolkata" }).format(d);
  }

  function formatTime(hhmm) {
    if (!/^\d{2}:\d{2}$/.test(hhmm || "")) return "";
    const [h, m] = hhmm.split(":");
    const hour = Number(h);
    return `${hour % 12 || 12}:${m} ${hour < 12 ? "AM" : "PM"}`;
  }

  function eventTime(evt) {
    if (evt.showTime === false) return "";
    const start = formatTime(evt.start);
    if (!start) return "Time to be announced";
    return evt.end ? `${start} – ${formatTime(evt.end)}` : `${start} onwards`;
  }

  const scheduleTime = (hhmm) => (hhmm === "00:00" ? "12:00 midnight" : formatTime(hhmm));

  // Start and end for calendars. With no end time, allow an hour after the last thing on the schedule.
  function eventSpan(evt) {
    const at = (hhmm) => Date.parse(`${evt.date}T${hhmm}:00+05:30`);
    const start = evt.showTime === false ? NaN : at(evt.start);
    if (evt.end) return [start, at(evt.end)];
    const hour = 3600000;
    const later = (evt.schedule || []).map((s) => at(s.time) + (s.time < "05:00" ? 24 * hour : 0) + hour).filter(Number.isFinite);
    return [start, Math.max(start + 2 * hour, ...later)];
  }

  function icsEscape(str) {
    return String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function toUtcIcs(date) {
    return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  }

  function downloadIcs(evt, venues, coupleName, previewMode) {
    if (!evt) return;
    const [start, end] = eventSpan(evt).map((ms) => new Date(ms));
    const timed = Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) && end > start;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(evt.date || "")) return;
    // Until a time is set, save it as an all-day entry
    const nextDay = new Date(Date.parse(`${evt.date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

    const venue = venues.find((v) => v.id === evt.venueId);
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Mansi & Samarth Wedding//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${evt.id}-${evt.date}@mansi-samarth-wedding`,
      `DTSTAMP:${toUtcIcs(new Date())}`,
      timed ? `DTSTART:${toUtcIcs(start)}` : `DTSTART;VALUE=DATE:${evt.date.replace(/-/g, "")}`,
      timed ? `DTEND:${toUtcIcs(end)}` : `DTEND;VALUE=DATE:${nextDay.replace(/-/g, "")}`,
      `SUMMARY:${icsEscape((previewMode ? "SAMPLE — " : "") + evt.name + " | " + coupleName)}`,
      ...(venue ? [`LOCATION:${icsEscape(`${venue.name}, ${venue.address}`)}`] : []),
      `DESCRIPTION:${icsEscape(
        [
          eventTime(evt),
          ...(evt.schedule || []).map((s) => `${s.label}: ${scheduleTime(s.time)}${s.place ? ` (${s.place})` : ""}`),
          evt.attire ? `Dress code: ${evt.attire}` : "",
        ]
          .filter(Boolean)
          .join("\n")
      )}`,
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${evt.id}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resolveDesignStyle(D) {
    const params = new URLSearchParams(window.location.search);
    const q = (params.get("v") || params.get("style") || "").toLowerCase();
    if (q === "a" || q === "b") return q;
    return D.designStyle === "b" ? "b" : "a";
  }

  function renderApp(D) {
    const styleKey = resolveDesignStyle(D);
    document.documentElement.dataset.design = styleKey;
    const activeTheme = D.themePresets?.[styleKey]?.theme || D.theme;
    applyTheme(activeTheme, D.focalPoints);

    const isOn = (flag) => D.features?.[flag] !== false;
    document.documentElement.classList.toggle("free-scroll", !isOn("sectionScroll"));
    const coupleName = `${D.couple.bride} & ${D.couple.groom}`;
    const asset = (slot) => esc(D.assets?.[slot] || "");
    const photo = (slot, alt, eager = false, extraClass = "photo-grade") =>
      `<img src="${asset(slot)}" alt="${esc(alt)}" class="${extraClass}" ${
        eager ? 'fetchpriority="high"' : 'loading="lazy"'
      } decoding="async" style="object-position:${esc(D.focalPoints?.[slot] || "50% 40%")}">`;

    const presetLabel = D.themePresets?.[styleKey]?.label || "";
    document.title = `${coupleName} | Wedding Invitation`;
    $("coverNames").textContent = coupleName;
    document.querySelectorAll("[data-monogram]").forEach((img) => {
      img.src = D.assets.monogram;
    });
    if (D.previewMode) {
      $("previewFlag").textContent = presetLabel || "Sample Preview";
      $("previewFlag").hidden = false;
    } else {
      $("previewFlag").hidden = true;
    }
    $("musicButton").hidden = !isOn("music");
    $("music").src = D.assets.music;

    const venueFor = (id) => (D.venues || []).find((v) => v.id === id);
    const weddingDateFull = formatDate(D.couple.weddingDate);
    const day = formatDate(D.couple.weddingDate, { day: "numeric" });
    const month = formatDate(D.couple.weddingDate, { month: "long" });
    const year = formatDate(D.couple.weddingDate, { year: "numeric" });
    // The unfolding card is two halves showing the same artwork, split at the fold
    document.querySelectorAll(".card-art").forEach((el) => {
      el.innerHTML = `<img src="${asset("logo")}" alt=""><span>${esc(weddingDateFull)}</span>`;
    });

    const ornament = `
      <div class="ornament heritage-ornament" aria-hidden="true">
        <span></span>
        <svg class="lotus-mark" viewBox="0 0 64 26" fill="none" stroke="currentColor" stroke-width="1.2">
          <path d="M32 3c-3 5-5 10-5 14 0 3 2.2 5 5 5s5-2 5-5c0-4-2-9-5-14Z"/>
          <path d="M27 17c-5-1-10-4-13-8 1 6 5 11 11 12"/>
          <path d="M37 17c5-1 10-4 13-8-1 6-5 11-11 12"/>
          <path d="M21 21c-5 0-11-1-16-4 4 4 9 6 15 6"/>
          <path d="M43 21c5 0 11-1 16-4-4 4-9 6-15 6"/>
          <circle cx="32" cy="16" r="1.6" fill="currentColor"/>
        </svg>
        <span></span>
      </div>`;

    const cornerSvgs = `
      <span class="filigree-corners" aria-hidden="true">
        <svg class="fc fc-tl" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M2 38V10C2 5.6 5.6 2 10 2h28"/><path d="M8 32V14c0-3.3 2.7-6 6-6h18"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>
        <svg class="fc fc-tr" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M2 38V10C2 5.6 5.6 2 10 2h28"/><path d="M8 32V14c0-3.3 2.7-6 6-6h18"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>
        <svg class="fc fc-bl" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M2 38V10C2 5.6 5.6 2 10 2h28"/><path d="M8 32V14c0-3.3 2.7-6 6-6h18"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>
        <svg class="fc fc-br" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M2 38V10C2 5.6 5.6 2 10 2h28"/><path d="M8 32V14c0-3.3 2.7-6 6-6h18"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>
      </span>`;

    const chapter = (id, label, body, cls = "") =>
      `<section id="${id}" class="page chapter ${cls}" data-chapter="${esc(label)}" tabindex="-1">${body}</section>`;

    let html = "";

    // Chapter 1: Twilight Split-Editorial Hero (Desktop) / Full-Bleed Vertical Cinema (Mobile)
    html += chapter(
      "hero",
      "The Invitation",
      `<div class="hero-ambient" aria-hidden="true"></div>
       <div class="hero-jali" aria-hidden="true"></div>
       <div class="hero-shell">
         <div class="hero-copy">
           <img class="hero-monogram" src="${asset("monogram")}" alt="">
           <p class="eyebrow">The Wedding Of</p>
           <h1><span>${esc(D.couple.bride)}</span> <span class="amp">&amp;</span> <span>${esc(D.couple.groom)}</span></h1>
           <div class="hero-rule" aria-hidden="true"></div>
           <p class="hero-date">${esc(weddingDateFull)} · ${esc(D.couple.city)}</p>
           <p class="hero-invite">${esc(D.couple.invitation)}</p>
           <button type="button" class="text-link hero-next" data-begin>Begin the Story <span aria-hidden="true">↓</span></button>
         </div>
         <div class="hero-media">
           <div class="hero-image">${photo("hero", `${coupleName} beneath twilight golden sparklers`, true)}</div>
           <div class="hero-shade" aria-hidden="true"></div>
         </div>
       </div>`,
      "hero dark-chapter"
    );

    const slot = (item, alt) =>
      `<img src="${esc(item.photo)}" alt="${esc(item.alt || alt)}" class="photo-grade" loading="lazy" decoding="async" style="object-position:${esc(item.photoPosition || "50% 50%")}">`;

    // Chapter 2: Meet the Couple — three portrait arches (Ivory in A, Royal Wine Velvet in B)
    if (isOn("meetCouple")) {
      const [mainPhoto, ...sidePhotos] = D.couple.photos || [];
      const arch = (item, cls) =>
        item ? `<figure class="arch ${cls} reveal"><div class="arch-inner">${slot(item, coupleName)}</div></figure>` : "";
      html += chapter(
        "meet",
        "Meet the Couple",
        `<div class="section-jali" aria-hidden="true"></div>
         <div class="chapter-inner">
           <div class="section-heading reveal">
             <h2>Meet the Couple</h2>
             ${ornament}
           </div>
           <div class="arch-trio">
             ${arch(sidePhotos[0], "arch-side")}
             ${arch(mainPhoto, "arch-main")}
             ${arch(sidePhotos[1], "arch-side")}
           </div>
         </div>`,
        styleKey === "b" ? "dark-chapter meet" : "paper-chapter meet"
      );
    }

    // Chapter 3: Save the Date
    if (isOn("saveDate")) {
      html += chapter(
        "save-date",
        "Save the Date",
        `<div class="date-portrait">${photo("date", `${coupleName} golden hour landscape`)}</div>
         <div class="date-panel">
           ${cornerSvgs}
           <p class="eyebrow">Mark Your Calendar</p>
           <h2>Save the Date</h2>
           ${ornament}
           <span class="date-month">${esc(month)}</span>
           <strong class="date-number">${esc(day)}</strong>
           <span class="date-year">${esc(year)}</span>
           ${D.couple.ceremonialHindi ? `<p class="ceremonial" lang="hi">${esc(D.couple.ceremonialHindi)}</p>` : ""}
           <p class="date-location">${esc(D.couple.city)}</p>
           ${
             isOn("calendar")
               ? '<button type="button" class="btn btn-dark" data-wedding-calendar>Add Wedding to Calendar</button>'
               : ""
           }
         </div>`,
        "save-date"
      );
    }

    // Chapter 4: Live Countdown over a full-bleed photograph
    if (isOn("countdown")) {
      const countdownBg = D.assets?.countdown
        ? `<div class="countdown-bg">${photo("countdown", "", false, "")}</div><div class="countdown-shade" aria-hidden="true"></div>`
        : "";
      html += chapter(
        "countdown",
        "Countdown",
        `${countdownBg}
         <div class="countdown-frame" aria-hidden="true">${cornerSvgs}</div>
         <div class="countdown-inner">
           <h2 class="reveal">Until We Say <i>Forever</i></h2>
           <div>
             <div class="clock" id="clock" role="timer" aria-label="Wedding countdown">
               <div class="clock-unit"><strong id="days">00</strong><span>Days</span></div>
               <div class="clock-unit"><strong id="hours">00</strong><span>Hours</span></div>
               <div class="clock-unit"><strong id="mins">00</strong><span>Minutes</span></div>
               <div class="clock-unit"><strong id="secs">00</strong><span>Seconds</span></div>
             </div>
             <p class="countdown-message" id="countdownMessage" hidden></p>
           </div>
         </div>`,
        "countdown dark-chapter"
      );
    }

    // Each photo turns over to a short note. While the site is in preview, a blank
    // "text" shows a reminder; once previewMode is off, a card with no text stays a photo.
    const storyText = (m) =>
      m.text || (D.previewMode ? `Your words go here: two or three sentences about “${m.title}”.` : "");
    const storyCard = (m) => {
      const text = storyText(m);
      const front = `<span class="story-face story-front">
          <span class="story-frame">${slot(m, m.title)}</span>
          <span class="story-title">${esc(m.title)}${m.date ? `<small>${esc(m.date)}</small>` : ""}</span>
        </span>`;
      if (!text) return `<div class="story-shot"><span class="story-turn">${front}</span></div>`;
      return `<button type="button" class="story-shot" data-flip aria-expanded="false">
          <span class="story-turn">${front}
            <span class="story-face story-back">
              <strong>${esc(m.title)}</strong>
              <span class="story-text${m.text ? "" : " is-sample"}${text.length > 220 ? " is-long" : ""}">${esc(text)}</span>
            </span>
          </span>
        </button>`;
    };

    // Chapter 5: The M & S Chronicle — picture-led newspaper front page
    if (isOn("loveStory") && D.story) {
      html += chapter(
        "story",
        "Our Story",
        `<article class="newspaper chapter-inner reveal">
           <div class="paper-meta">
             <span>${esc(D.story.volume)}</span>
             <span>${esc(D.story.edition)}</span>
             <span>${esc(weddingDateFull)}</span>
           </div>
           <h2 class="masthead">${esc(D.story.masthead)}</h2>
           <div class="double-rule" aria-hidden="true"></div>
           <h3 class="story-headline">${esc(D.story.headline)}</h3>
           <div class="story-shots">
             ${(D.story.milestones || []).map(storyCard).join("")}
           </div>
           ${(D.story.milestones || []).some(storyText) ? '<p class="story-hint">Tap a photo to turn it over</p>' : ""}
         </article>`,
        styleKey === "b" ? "dark-chapter story" : "paper-chapter story"
      );
    }

    // Celebrations, venue & closing
    const events = D.events || [];
    const venues = D.venues || [];
    const isSingleEvent = events.length === 1;

    html += `<div class="regular-flow" id="celebrations" tabindex="-1">`;

    if (isOn("events") && events.length > 0) {
      html += `
        <section class="page celebrations-title">
          ${
            D.gallery?.length
              ? `<div class="photo-band">${D.gallery.map((g) => `<div class="photo-tile">${slot(g, "")}</div>`).join("")}</div>`
              : ""
          }
          <div class="section-heading reveal">
            <h2>${isSingleEvent ? "The Celebration" : "The Celebrations"}</h2>
            ${ornament}
          </div>
        </section>
        <section class="event-section">
          <div class="event-list">
            ${events
              .map((evt) => {
                const v = venueFor(evt.venueId);
                const mapHref = safeHref(v?.mapsUrl);
                const langAttr = evt.ceremonialLang ? ` lang="${esc(evt.ceremonialLang)}"` : "";
                return `
                  <article class="page event-card mood-${esc(evt.id)}" id="event-${esc(evt.id)}">
                    <div class="event-photo">${slot(evt, evt.name)}</div>
                    <div class="event-copy reveal">
                      ${cornerSvgs}
                      <div class="event-art">
                        <img src="assets/events/${esc(evt.id)}/artwork.jpg" alt="${esc(evt.illustrationAlt || "")}" loading="lazy" decoding="async">
                      </div>
                      <h3>${esc(evt.name)}</h3>
                      ${evt.ceremonial ? `<p class="ceremonial event-ceremonial"${langAttr}>${esc(evt.ceremonial)}</p>` : ""}
                      <p class="event-date">${esc(formatDate(evt.date, { weekday: "long", day: "numeric", month: "long" }))}</p>
                      ${eventTime(evt) ? `<p class="event-time">${esc(eventTime(evt))}</p>` : ""}
                      ${
                        evt.schedule?.length
                          ? `<ul class="event-schedule${evt.schedule.length > 2 ? " is-grid" : ""}">${evt.schedule
                              .map((s) => `<li><span>${esc(s.label)}</span> <b>${esc(scheduleTime(s.time))}</b>${s.place ? `<small>${esc(s.place)}</small>` : ""}</li>`)
                              .join("")}</ul>`
                          : ""
                      }
                      ${
                        isOn("dressCodes") && evt.attire
                          ? `<div class="attire">
                               <span class="attire-label">Dress Code</span>
                               <strong>${esc(evt.attire)}</strong>
                               ${
                                 evt.colors?.length
                                   ? `<div class="swatches">${evt.colors
                                       .map(
                                         (c) => `
                                   <div class="swatch-item">
                                     <span class="swatch" style="background:${safeHex(c.hex) || "var(--paper-warm)"}" aria-hidden="true"></span>
                                     <small>${esc(c.name)}</small>
                                   </div>`
                                       )
                                       .join("")}</div>`
                                   : ""
                               }
                             </div>`
                          : ""
                      }
                      <div class="event-links">
                        ${mapHref ? `<a class="text-link" href="${mapHref}" target="_blank" rel="noopener noreferrer">Directions <span aria-hidden="true">↗</span></a>` : ""}
                        ${isOn("calendar") ? `<button type="button" class="text-link" data-calendar="${esc(evt.id)}">Add to Calendar</button>` : ""}
                      </div>
                    </div>
                  </article>`;
              })
              .join("")}
          </div>
        </section>`;
    }

    // When some functions are held elsewhere, say which ones this venue is for
    const venueEvents = (v) => {
      const here = events.filter((evt) => evt.venueId === v.id).map((evt) => evt.name);
      if (here.length === events.length) return "";
      return `<p class="venue-for">For ${esc(new Intl.ListFormat("en-GB", { type: "conjunction" }).format(here))}</p>`;
    };

    if (isOn("venues") && venues.length > 0) {
      html += `
        <section id="venues" class="page venues-section section-wrap">
          <div class="section-heading reveal">
            <h2>${venues.length === 1 ? "The Venue" : "The Venues"}</h2>
            ${ornament}
          </div>
          <div class="venue-grid ${venues.length === 1 ? "single-venue" : ""}">
            ${venues
              .map((v) => {
                const mapHref = safeHref(v.mapsUrl);
                const qr = v.qr ? `<img src="${esc(v.qr)}" alt="QR code with directions to ${esc(v.name)}" loading="lazy" decoding="async">` : "";
                return `
                  <article class="venue-card reveal">
                    ${
                      qr
                        ? mapHref
                          ? `<a class="venue-qr" href="${mapHref}" target="_blank" rel="noopener noreferrer">${qr}</a>`
                          : `<div class="venue-qr">${qr}</div>`
                        : ""
                    }
                    <div class="venue-copy">
                      <h3>${esc(v.name)}</h3>
                      <p class="venue-address">${esc(v.address)}</p>
                      ${venueEvents(v)}
                      ${qr ? '<p class="venue-scan">Scan or tap the code for directions</p>' : ""}
                      ${mapHref ? `<a class="btn btn-dark" href="${mapHref}" target="_blank" rel="noopener noreferrer">${esc(v.mapLabel || "Open in Google Maps")} ↗</a>` : ""}
                    </div>
                  </article>`;
              })
              .join("")}
          </div>
        </section>`;
    }

    // Closing Chapter
    const instaHref = safeHref(D.closing?.instagramUrl);
    html += `
      <section class="page closing dark-chapter" id="closing">
        <div class="closing-photo">${photo("closing", "", false, "")}</div>
        <div class="closing-shade" aria-hidden="true"></div>
        <div class="closing-copy reveal">
          <img class="closing-logo" src="${asset("logo")}" alt="${esc(coupleName)}">
          <h2>See You at the Wedding</h2>
          <div class="closing-actions">
            ${
              isOn("invitationDownload") && D.closing?.invitationFile
                ? `<a class="btn btn-light" href="${esc(D.closing.invitationFile)}" download="Mansi-Samarth-Invitation.pdf">${esc(D.closing.invitationLabel || "Download Invitation")} ↓</a>`
                : ""
            }
            ${
              isOn("social") && instaHref
                ? `<a class="btn btn-outline-light" href="${instaHref}" target="_blank" rel="noopener noreferrer">${esc(D.closing.instagramLabel || "Instagram")} ↗</a>`
                : ""
            }
          </div>
          ${
            isOn("social") && D.closing?.hashtag
              ? `<button type="button" class="hashtag-btn" id="hashtagCopy" data-hashtag="${esc(D.closing.hashtag)}" title="Tap to copy wedding hashtag">${esc(D.closing.hashtag)}</button>`
              : ""
          }
          <button type="button" class="text-link back-top" data-jump="hero">Back to Beginning ↑</button>
        </div>
      </section>
    </div>`;

    $("main").innerHTML = html;
    $("experience").hidden = false;

    // Initialize interactive systems
    initAudio(D);
    initEnvelope(D);
    initCountdown(D);
    initNavigation(D, coupleName);
    initTour();
    initStoryCards();
    initReveals();
    initHashtagCopy();
  }

  function initAudio(D) {
    const music = $("music");
    const btn = $("musicButton");
    if (!music || !btn || btn.hidden) return;

    const update = () => {
      const playing = !music.paused;
      btn.setAttribute("aria-pressed", String(playing));
      btn.querySelector(".music-label").textContent = playing ? "Mute" : "Music";
      btn.title = playing ? "Mute music" : "Play music";
    };

    btn.addEventListener("click", async () => {
      if (music.paused) {
        try {
          music.volume = 0.38;
          await music.play();
        } catch {
          btn.querySelector(".music-label").textContent = "Retry";
        }
      } else {
        music.pause();
      }
    });
    music.addEventListener("play", update);
    music.addEventListener("pause", update);
  }

  // Drifting marigold & rose petals while the invitation opens
  function scatterPetals() {
    const rand = (min, max) => min + Math.random() * (max - min);
    $("petals").innerHTML = Array.from({ length: 28 }, (_, i) => {
      const style = [
        `left:${rand(-4, 100).toFixed(1)}%`,
        `--size:${rand(9, 20).toFixed(0)}px`,
        `--sway:${rand(-70, 70).toFixed(0)}px`,
        `--spin:${rand(220, 640).toFixed(0)}deg`,
        `animation-duration:${rand(5, 9).toFixed(2)}s`,
        `animation-delay:${rand(0.4, 5).toFixed(2)}s`,
      ].join(";");
      return `<i class="petal petal-${i % 3}" style="${style}"></i>`;
    }).join("");
  }

  // The opening sequence itself lives in style.css ("Opening sequence");
  // change --open-pace there to make the whole thing slower or faster.
  function initEnvelope(D) {
    const cover = $("cover");
    const experience = $("experience");
    let openedAt = 0;
    let finished = false;

    const reveal = () => {
      document.body.classList.remove("sealed");
      document.body.classList.add("hero-enter");
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      reveal();
      cover.hidden = true;
      experience.inert = false;
      experience.removeAttribute("aria-hidden");
      $("hero")?.focus({ preventScroll: true });
    };

    if (D.features?.opening === false) {
      finish();
      return;
    }

    cover.hidden = false;
    document.body.classList.add("sealed");
    cover.focus({ preventScroll: true });

    const open = () => {
      if (openedAt) return;
      openedAt = performance.now();
      window.scrollTo(0, 0);
      if (prefersReduced()) {
        finish();
        return;
      }

      // Work out where the unfolded card must travel to sit centred and fit the screen
      const card = $("inviteCard");
      const rest = card.getBoundingClientRect();
      const rise = rest.height * 0.9;
      const envelopeBottom = $("envelope").getBoundingClientRect().bottom;
      // Slide the envelope down first if the raised card would leave the top of the screen
      const room = Math.max(0, Math.min(rise + 24 - rest.top, window.innerHeight - envelopeBottom - 20));
      $("stationery").style.setProperty("--room", `${room.toFixed(1)}px`);
      const scale = Math.min((window.innerHeight * 0.86) / (rest.height * 2), (window.innerWidth * 0.9) / rest.width, 1.2);
      card.style.setProperty("--card-rise", `${-rise}px`);
      card.style.setProperty("--card-scale", scale.toFixed(3));
      card.style.setProperty("--card-dy", `${(window.innerHeight / 2 - rest.bottom - room + rise * scale).toFixed(1)}px`);

      scatterPetals();
      cover.classList.add("opening");
    };

    cover.addEventListener("animationstart", (ev) => {
      if (ev.animationName === "cover-dissolve") reveal();
    });
    cover.addEventListener("animationend", (ev) => {
      if (ev.animationName === "cover-dissolve") finish();
    });

    $("stationery").addEventListener("click", open);
    $("openButton").addEventListener("click", open);
    // Once it is playing, a tap anywhere jumps straight to the invitation
    cover.addEventListener("click", () => {
      if (openedAt && performance.now() - openedAt > 700) finish();
    });
  }

  function initCountdown(D) {
    if (!$("clock")) return;
    const targetMs = new Date(D.couple.countdownAt).getTime();
    const showMessage = (text) => {
      $("countdownMessage").textContent = text;
      $("countdownMessage").hidden = false;
    };

    const tick = () => {
      const delta = targetMs - Date.now();
      const sec = Number.isFinite(delta) ? Math.max(0, Math.floor(delta / 1000)) : 0;
      const values = {
        days: Math.floor(sec / 86400),
        hours: Math.floor(sec / 3600) % 24,
        mins: Math.floor(sec / 60) % 60,
        secs: sec % 60,
      };
      Object.entries(values).forEach(([id, v]) => {
        const el = $(id);
        if (el) el.textContent = String(v).padStart(2, "0");
      });
      if (!Number.isFinite(delta)) {
        showMessage("Wedding date to be announced soon.");
      } else if (delta <= 0) {
        showMessage("The day has arrived — let the celebrations begin!");
      }
    };

    tick();
    setInterval(tick, 1000);
  }

  // Scrolling is always the browser's own. On phones, style.css adds native scroll snapping
  // so one swipe moves one page; this only drives the menu, jump links and topbar contrast.
  function initNavigation(D, coupleName) {
    const chapters = [...document.querySelectorAll(".chapter")];
    const darkAreas = [
      ...document.querySelectorAll(
        document.documentElement.dataset.design === "b" ? ".dark-chapter, .regular-flow" : ".dark-chapter"
      ),
    ];

    const goTo = (el) =>
      el?.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "start" });

    let ticking = false;
    const updateTopbar = () => {
      ticking = false;
      const onDark = darkAreas.some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= 36 && r.bottom > 36;
      });
      document.body.classList.toggle("on-dark", onDark);
    };
    const queueUpdate = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(updateTopbar);
    };
    window.addEventListener("scroll", queueUpdate, { passive: true });
    window.addEventListener("resize", queueUpdate, { passive: true });
    updateTopbar();

    const menuItems = [
      ...chapters.map((c) => ({ id: c.id, label: c.dataset.chapter })),
      ...(D.events?.length ? [{ id: "celebrations", label: D.events.length === 1 ? "The Celebration" : "The Celebrations" }] : []),
      ...(D.features?.venues !== false && D.venues?.length ? [{ id: "venues", label: D.venues.length === 1 ? "The Venue" : "The Venues" }] : []),
      { id: "closing", label: "See You Soon" },
    ];
    $("chapterMenu").innerHTML = menuItems
      .map((item) => `<a href="#${esc(item.id)}" data-jump="${esc(item.id)}">${esc(item.label)}</a>`)
      .join("");

    const menuBtn = $("menuButton");
    const menuEl = $("chapterMenu");
    const closeMenu = () => {
      menuBtn.setAttribute("aria-expanded", "false");
      menuEl.hidden = true;
    };

    menuBtn.addEventListener("click", () => {
      const opening = menuEl.hidden;
      menuEl.hidden = !opening;
      menuBtn.setAttribute("aria-expanded", String(opening));
      if (opening) menuEl.querySelector("a")?.focus();
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !menuEl.hidden) {
        closeMenu();
        menuBtn.focus();
      }
    });

    document.addEventListener("click", (ev) => {
      const jump = ev.target.closest("[data-jump]");
      if (jump) {
        ev.preventDefault();
        closeMenu();
        goTo($(jump.dataset.jump));
        return;
      }
      const cal = ev.target.closest("[data-calendar]");
      if (cal) {
        const evt = (D.events || []).find((x) => x.id === cal.dataset.calendar);
        downloadIcs(evt, D.venues || [], coupleName, D.previewMode);
        return;
      }
      if (ev.target.closest("[data-wedding-calendar]")) {
        const wed = (D.events || []).find((x) => x.id === "wedding") || (D.events || []).at(-1);
        downloadIcs(wed, D.venues || [], coupleName, D.previewMode);
        return;
      }
      if (!ev.target.closest("#chapterMenu, #menuButton")) closeMenu();
    });
  }

  // "Begin the Story": glides from page to page, pausing on each, until the guest takes over
  function initTour() {
    const root = document.documentElement;
    const button = $("tourButton");
    const GLIDE_MS = 1700;
    // How long to stay on a page before moving on: longer where there is more to read
    const restOn = (page) =>
      page.id === "story" ? 5500 : page.matches(".event-card, .venues-section") ? 4300 : 3200;
    let playing = false;
    let frame = 0;
    let timer = 0;
    let hideTimer = 0;

    const maxY = () => root.scrollHeight - window.innerHeight;
    // One stop per page, plus extra stops inside any page taller than the screen
    const stops = () => {
      const list = [];
      document.querySelectorAll(".page").forEach((page) => {
        const top = page.getBoundingClientRect().top + window.scrollY;
        const extra = page.offsetHeight - window.innerHeight;
        list.push({ y: top, page });
        // The address bar can hide or show part of a page; only a real overflow needs a second stop
        if (extra > 110) list.push({ y: top + extra, page });
      });
      return list.map((s) => ({ ...s, y: Math.round(Math.min(s.y, maxY())) }));
    };

    // Snapping is switched off only while a glide is moving, and back on once it lands on a page
    const glide = (y, ms, done) => {
      cancelAnimationFrame(frame);
      root.classList.add("gliding");
      const from = window.scrollY;
      const began = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - began) / ms);
        const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        window.scrollTo({ top: from + (y - from) * eased, behavior: "instant" });
        if (p < 1) {
          frame = requestAnimationFrame(step);
        } else {
          frame = 0;
          root.classList.remove("gliding");
          done?.();
        }
      };
      frame = requestAnimationFrame(step);
    };

    const show = () => {
      button.hidden = false;
      button.setAttribute("aria-pressed", String(playing));
      button.title = playing ? "Pause auto-scroll" : "Continue auto-scroll";
      clearTimeout(hideTimer);
      if (!playing) hideTimer = setTimeout(() => (button.hidden = true), 9000);
    };

    const next = () => {
      const stop = stops().find((s) => s.y > window.scrollY + 40);
      if (!stop) {
        pause();
        return;
      }
      glide(stop.y, GLIDE_MS, () => {
        timer = setTimeout(next, restOn(stop.page));
      });
    };

    const play = () => {
      if (prefersReduced()) {
        const stop = stops().find((s) => s.y > window.scrollY + 40);
        if (stop) window.scrollTo(0, stop.y);
        return;
      }
      playing = true;
      show();
      next();
    };

    // If a finger lands mid-glide, let go at once and ease to the nearest page when it lifts
    const settle = () => {
      cancelAnimationFrame(frame);
      let last = window.scrollY;
      let still = 0;
      const watch = () => {
        if (playing || !root.classList.contains("gliding")) return;
        still = Math.abs(window.scrollY - last) < 1 ? still + 1 : 0;
        last = window.scrollY;
        if (still < 6) {
          frame = requestAnimationFrame(watch);
          return;
        }
        const near = stops().reduce((a, b) => (Math.abs(b.y - last) < Math.abs(a.y - last) ? b : a));
        glide(snaps() ? near.y : last, snaps() ? 420 : 1);
      };
      frame = requestAnimationFrame(watch);
    };
    const snaps = () => getComputedStyle(root).getPropertyValue("--page-snap").trim() === "on";

    const pause = () => {
      if (!playing) return;
      playing = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      show();
    };

    const takeOver = (ev) => {
      if (ev.target instanceof Element && ev.target.closest("#tourButton")) return;
      if (ev.type === "keydown" && !/^(Arrow|Page|Home|End| |Escape|Tab)/.test(ev.key)) return;
      const moving = root.classList.contains("gliding");
      pause();
      if (moving && ev.type !== "touchstart") settle();
      else if (moving) {
        ["touchend", "touchcancel"].forEach((type) => window.addEventListener(type, settle, { once: true, passive: true }));
      }
    };
    ["touchstart", "wheel", "keydown", "mousedown"].forEach((type) =>
      window.addEventListener(type, takeOver, { passive: true })
    );

    button.addEventListener("click", () => {
      if (!playing) {
        play();
        return;
      }
      const moving = root.classList.contains("gliding");
      pause();
      if (moving) settle();
    });
    document.querySelector("[data-begin]")?.addEventListener("click", play);
  }

  function initStoryCards() {
    const cards = [...document.querySelectorAll("[data-flip]")];
    cards.forEach((card) =>
      card.addEventListener("click", () => {
        const open = card.getAttribute("aria-expanded") !== "true";
        cards.forEach((c) => c.setAttribute("aria-expanded", String(c === card && open)));
        document.querySelector(".story-hint").textContent = open ? "Tap again to turn it back" : "Tap a photo to turn it over";
      })
    );
  }

  function initReveals() {
    const items = document.querySelectorAll(".reveal");
    if (!items.length || prefersReduced() || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );
    items.forEach((el) => obs.observe(el));
  }

  function initHashtagCopy() {
    const btn = $("hashtagCopy");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      const tag = btn.dataset.hashtag || "";
      try {
        await navigator.clipboard.writeText(tag);
        btn.textContent = `${tag}  ·  Copied`;
        setTimeout(() => {
          btn.textContent = tag;
        }, 1800);
      } catch {
        // Clipboard API unavailable (e.g. insecure file:// context)
      }
    });
  }

  async function boot() {
    const token = resolveToken();
    if (!token) {
      await showPrivateGate();
      return;
    }
    const payload = await loadInvitePayload(token);
    if (!payload) {
      await showPrivateGate();
      return;
    }
    renderApp(payload);
  }

  boot();
})();
