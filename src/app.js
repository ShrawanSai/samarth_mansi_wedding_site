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
    const start = new Date(`${evt.date}T${evt.start}:00+05:30`);
    const end = new Date(`${evt.date}T${evt.end}:00+05:30`);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return;

    const venue = venues.find((v) => v.id === evt.venueId);
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Mansi & Samarth Wedding//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${evt.id}-${evt.date}@mansi-samarth-wedding`,
      `DTSTAMP:${toUtcIcs(new Date())}`,
      `DTSTART:${toUtcIcs(start)}`,
      `DTEND:${toUtcIcs(end)}`,
      `SUMMARY:${icsEscape((previewMode ? "SAMPLE — " : "") + evt.name + " | " + coupleName)}`,
      `LOCATION:${icsEscape(venue ? `${venue.name}, ${venue.address}` : "")}`,
      `DESCRIPTION:${icsEscape(evt.description)}`,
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
    const coupleName = `${D.couple.bride} & ${D.couple.groom}`;
    const asset = (slot) => esc(D.assets?.[slot] || "");
    const photo = (slot, alt, eager = false, extraClass = "photo-grade") =>
      `<img src="${asset(slot)}" alt="${esc(alt)}" class="${extraClass}" ${
        eager ? 'fetchpriority="high"' : 'loading="lazy"'
      } decoding="async" style="object-position:${esc(D.focalPoints?.[slot] || "50% 40%")}">`;

    const presetLabel = D.themePresets?.[styleKey]?.label || "";
    document.title = `${coupleName} | Wedding Invitation`;
    $("coverNames").textContent = coupleName;
    $("letterNames").textContent = coupleName;
    $("navInitials").textContent = D.couple.initials || coupleName;
    ["sealLogo", "letterLogo", "navLogo"].forEach((id) => {
      $(id).src = D.assets.logo;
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

    const archCrown = `
      <svg class="arch-crown" viewBox="0 0 120 26" fill="none" stroke="currentColor" stroke-width="1.15" aria-hidden="true">
        <path d="M6 22C28 22 44 15 60 3c16 12 32 19 54 19"/>
        <path d="M60 3c-2.5 5-4 8-4 11a4 4 0 0 0 8 0c0-3-1.5-6-4-11Z"/>
        <circle cx="38" cy="17" r="1.4" fill="currentColor"/>
        <circle cx="82" cy="17" r="1.4" fill="currentColor"/>
      </svg>`;

    const chapter = (id, label, body, cls = "") =>
      `<section id="${id}" class="snap-chapter ${cls}" data-chapter="${esc(label)}" tabindex="-1">${body}</section>`;

    let html = "";

    // Chapter 1: Twilight Split-Editorial Hero (Desktop) / Full-Bleed Vertical Cinema (Mobile)
    html += chapter(
      "hero",
      "The Invitation",
      `<div class="hero-ambient" aria-hidden="true"></div>
       <div class="hero-jali" aria-hidden="true"></div>
       <div class="hero-shell">
         <div class="hero-copy">
           ${archCrown}
           <p class="eyebrow">The Wedding Of</p>
           <h1><span>${esc(D.couple.bride)}</span> <span class="amp">&amp;</span> <span>${esc(D.couple.groom)}</span></h1>
           <div class="hero-rule" aria-hidden="true"></div>
           <p class="hero-date">${esc(weddingDateFull)} · ${esc(D.couple.city)}</p>
           <p class="hero-invite">${esc(D.couple.invitation)}</p>
           <button type="button" class="text-link hero-next" data-next>Begin the Story <span aria-hidden="true">↓</span></button>
         </div>
         <div class="hero-media">
           <div class="hero-image">${photo("hero", `${coupleName} beneath twilight golden sparklers`, true)}</div>
           <div class="hero-shade" aria-hidden="true"></div>
         </div>
       </div>`,
      "hero dark-chapter"
    );

    // Chapter 2: Split Editorial — Meet the Couple (Ivory in A, Royal Wine Velvet in B)
    if (isOn("meetCouple")) {
      const meetThemeCls = styleKey === "b" ? "dark-chapter meet" : "paper-chapter meet";
      html += chapter(
        "meet",
        "Meet the Couple",
        `<div class="section-jali" aria-hidden="true"></div>
         <div class="meet-inner chapter-inner">
           <figure class="meet-arch-frame">
             <div class="meet-arch-inner">${photo("couple", `${coupleName} editorial portrait`)}</div>
           </figure>
           <div class="meet-copy">
             <p class="eyebrow">The Bride &amp; The Groom</p>
             <h2>Meet the Couple</h2>
             ${ornament}
             <p class="meet-intro">${esc(D.couple.meetIntro)}</p>
             <div class="person-grid">
               <div class="person">
                 <h3>${esc(D.couple.bride)}</h3>
                 <p>${esc(D.couple.brideIntro)}</p>
               </div>
               <div class="person">
                 <h3>${esc(D.couple.groom)}</h3>
                 <p>${esc(D.couple.groomIntro)}</p>
               </div>
             </div>
           </div>
         </div>`,
        meetThemeCls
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

    // Chapter 4: Twilight Live Countdown
    if (isOn("countdown")) {
      const countdownBg = D.assets?.countdown
        ? `<div class="countdown-bg">${photo("countdown", "", false, "")}</div><div class="countdown-shade" aria-hidden="true"></div>`
        : "";
      html += chapter(
        "countdown",
        "Countdown",
        `${countdownBg}
         <div class="countdown-frame" aria-hidden="true">${cornerSvgs}</div>
         <div class="dust-layer" aria-hidden="true"></div>
         <div class="countdown-inner chapter-inner">
           <p class="eyebrow">Counting Every Moment</p>
           <h2>Until We Say<br><i>Forever.</i></h2>
           <div class="clock" id="clock" role="timer" aria-label="Wedding countdown">
             <div class="clock-unit"><strong id="days">00</strong><span>Days</span></div>
             <div class="clock-unit"><strong id="hours">00</strong><span>Hours</span></div>
             <div class="clock-unit"><strong id="mins">00</strong><span>Minutes</span></div>
             <div class="clock-unit"><strong id="secs">00</strong><span>Seconds</span></div>
           </div>
           <p class="countdown-message" id="countdownMessage">Every quiet day brings our celebration closer.</p>
           ${ornament}
         </div>`,
        "countdown dark-chapter"
      );
    }

    // Chapter 5: The M & S Chronicle — Authentic Broadsheet Newspaper Story & Timeline
    if (isOn("loveStory") && D.story) {
      html += chapter(
        "story",
        "Our Story",
        `<article class="newspaper chapter-inner">
           <div class="paper-meta">
             <span>${esc(D.story.volume || "Vol. I · No. 1")}</span>
             <span>${esc(D.story.edition)}</span>
             <span>${esc(weddingDateFull)}</span>
           </div>
           <h2 class="masthead">${esc(D.story.masthead)}</h2>
           <div class="double-rule" aria-hidden="true"></div>
           <header class="article-banner">
             <span class="article-kicker">Exclusive Feature · ${esc(D.couple.city)}</span>
             <h3>${esc(D.story.headline)}</h3>
             <p class="article-subtitle">${esc(D.story.subtitle)}</p>
           </header>
           <div class="article-grid">
             <div class="article-copy">
               <p class="article-byline">By ${esc(D.couple.bride)} &amp; ${esc(D.couple.groom)}</p>
               <p class="article-opening">${esc(D.story.opening)}</p>
             </div>
             <figure class="story-photo">
               ${photo("story", `${coupleName} black and white portrait`, false, "")}
               <figcaption><span>Fig. 1 —</span> ${esc(D.story.photoCaption)}</figcaption>
             </figure>
           </div>
           <div class="timeline-heading"><span>Chronicle of Moments</span></div>
           <div class="timeline">
             ${(D.story.milestones || [])
               .map(
                 (m, idx) => `
               <div class="milestone ${m.photo ? "has-thumb" : ""}">
                 ${
                   m.photo
                     ? `<div class="milestone-thumb"><img src="${esc(m.photo)}" alt="${esc(m.title)}" loading="lazy" decoding="async" style="object-position:${esc(m.photoPosition || "50% 50%")}"></div>`
                     : ""
                 }
                 <div class="milestone-body">
                   <span class="milestone-date">No. 0${idx + 1} · ${esc(m.date)}</span>
                   <h4>${esc(m.title)}</h4>
                   <p>${esc(m.text)}</p>
                 </div>
               </div>`
               )
               .join("")}
           </div>
           <p class="article-footer">— ${esc(D.story.closing)} —</p>
         </article>`,
        styleKey === "b" ? "dark-chapter story" : "paper-chapter story"
      );
    }

    // Free-scrolling flow begins here
    const events = D.events || [];
    const venues = D.venues || [];
    const isSingleEvent = events.length === 1;

    html += `<div class="regular-flow" id="celebrations" tabindex="-1">`;

    if (isOn("events") && events.length > 0) {
      const headingEyebrow = isSingleEvent ? "The Wedding Ceremony" : "Let the Festivities Begin";
      const headingTitle = isSingleEvent ? "The Celebration" : "The Celebrations";
      const headingSub = isSingleEvent
        ? "All the details for our wedding day, including attire inspiration and venue directions."
        : "Every ceremony you are invited to celebrate with us, along with attire palettes and timings.";

      html += `
        <section class="section-wrap">
          <div class="section-heading reveal">
            <p class="eyebrow">${headingEyebrow}</p>
            <h2>${headingTitle}</h2>
            ${ornament}
            <p>${headingSub}</p>
          </div>
          <div class="event-list ${isSingleEvent ? "single-event" : ""}">
            ${events
              .map((evt) => {
                const v = venueFor(evt.venueId);
                const mapHref = safeHref(v?.mapsUrl);
                const artPath = esc(evt.illustration || `assets/events/${evt.id}/artwork.jpg`);
                const langAttr = evt.ceremonialLang ? ` lang="${esc(evt.ceremonialLang)}"` : "";
                return `
                  <article class="event-card mood-${esc(evt.id)} reveal" id="event-${esc(evt.id)}">
                    ${cornerSvgs}
                    <div class="event-art">
                      <img src="${artPath}" alt="${esc(evt.illustrationAlt || `${evt.name} illustration`)}" loading="lazy" decoding="async">
                    </div>
                    <div class="event-copy">
                      <span class="event-date-pill">${esc(formatDate(evt.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</span>
                      <div class="event-title-row">
                        <h3>${esc(evt.name)}</h3>
                        ${evt.ceremonial ? `<span class="ceremonial event-ceremonial"${langAttr}>${esc(evt.ceremonial)}</span>` : ""}
                      </div>
                      ${evt.tagline ? `<p class="event-tagline">${esc(evt.tagline)}</p>` : ""}
                      <p class="event-time">${esc(formatTime(evt.start))}${evt.end ? " – " + esc(formatTime(evt.end)) : ""} IST</p>
                      <p class="event-desc">${esc(evt.description)}</p>
                      ${
                        v
                          ? `<div class="event-venue">
                               <strong>${esc(v.name)}</strong>
                               ${mapHref ? `<a href="${mapHref}" target="_blank" rel="noopener noreferrer">${esc(v.mapLabel || "Directions")} ↗</a>` : ""}
                             </div>`
                          : ""
                      }
                      ${
                        isOn("dressCodes") && evt.attire
                          ? `<div class="attire">
                               <div class="attire-head">
                                 <span class="eyebrow">Dress Code</span>
                                 <strong>${esc(evt.attire)}</strong>
                               </div>
                               <div class="swatches">
                                 ${(evt.colors || [])
                                   .map(
                                     (c) => `
                                   <div class="swatch-item">
                                     <span class="swatch" style="background:${safeHex(c.hex) || "var(--paper-warm)"}" aria-hidden="true"></span>
                                     <small>${esc(c.name)}</small>
                                   </div>`
                                   )
                                   .join("")}
                               </div>
                               ${evt.attireNote ? `<p class="attire-note">${esc(evt.attireNote)}</p>` : ""}
                             </div>`
                          : ""
                      }
                      ${
                        isOn("calendar")
                          ? `<button type="button" class="text-link calendar-button" data-calendar="${esc(evt.id)}">Add to Calendar <span aria-hidden="true">↗</span></button>`
                          : ""
                      }
                    </div>
                  </article>`;
              })
              .join("")}
          </div>
        </section>`;
    }

    if (isOn("venues") && venues.length > 0) {
      const pinSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>`;
      html += `
        <section id="venues" class="venues-section section-wrap">
          <div class="section-heading reveal">
            <p class="eyebrow">Find Your Way</p>
            <h2>Getting There</h2>
            ${ornament}
          </div>
          <div class="venue-grid ${venues.length === 1 ? "single-venue" : ""}">
            ${venues
              .map((v) => {
                const mapHref = safeHref(v.mapsUrl);
                return `
                  <article class="venue-card reveal">
                    <div class="venue-pin">${pinSvg}</div>
                    <h3>${esc(v.name)}</h3>
                    <p class="venue-address">${esc(v.address)}</p>
                    ${v.notes ? `<p class="venue-notes">${esc(v.notes)}</p>` : ""}
                    ${mapHref ? `<a class="btn btn-dark" href="${mapHref}" target="_blank" rel="noopener noreferrer">${esc(v.mapLabel || "Open Google Maps")} ↗</a>` : ""}
                  </article>`;
              })
              .join("")}
          </div>
        </section>`;
    }

    // Closing Chapter
    const instaHref = safeHref(D.closing?.instagramUrl);
    html += `
      <section class="closing dark-chapter" id="closing">
        <div class="closing-photo">${photo("closing", `${coupleName} closing portrait`)}</div>
        <div class="closing-shade" aria-hidden="true"></div>
        <div class="closing-copy reveal">
          <img class="closing-logo" src="${asset("logo")}" alt="${esc(coupleName)} monogram">
          ${D.couple.ceremonialGujarati ? `<p class="ceremonial" lang="gu">${esc(D.couple.ceremonialGujarati)}</p>` : ""}
          <h2>See You at<br>the Wedding.</h2>
          <p class="closing-thank">${esc(D.closing?.thankYou)}</p>
          ${D.couple.signoff ? `<p class="closing-signoff">${esc(D.couple.signoff)}</p>` : ""}
          <p class="closing-names">${esc(coupleName)}</p>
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
    initHybridScroll(D, coupleName);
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
      btn.title = playing ? "Mute instrumental music" : "Play instrumental music";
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

  function initEnvelope(D) {
    const cover = $("cover");
    const experience = $("experience");
    const seal = $("waxSeal");
    const openBtn = $("openButton");
    const hint = $("coverHint");

    if (D.features?.opening === false) {
      cover.hidden = true;
      experience.inert = false;
      experience.removeAttribute("aria-hidden");
      document.body.classList.remove("sealed");
      window.__INVITE_OPENED__ = true;
      return;
    }

    cover.hidden = false;
    document.body.classList.add("sealed");
    cover.focus({ preventScroll: true });

    let opened = false;
    let drag = null;

    const triggerOpen = () => {
      if (opened) return;
      opened = true;
      window.__INVITE_OPENED__ = true;
      seal.style.transform = "";
      seal.disabled = true;
      openBtn.disabled = true;
      cover.classList.add("opening");
      document.body.classList.remove("sealed");

      const delay = prefersReduced() ? 20 : 1380;
      setTimeout(() => {
        cover.hidden = true;
        experience.inert = false;
        experience.removeAttribute("aria-hidden");
        window.scrollTo(0, 0);
        $("hero")?.focus({ preventScroll: true });
        window.dispatchEvent(new Event("invite-opened"));
      }, delay);
    };

    seal.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 || opened) return;
      ev.preventDefault();
      drag = { x: ev.clientX, y: ev.clientY, maxDist: 0 };
      seal.setPointerCapture(ev.pointerId);
    });

    seal.addEventListener("pointermove", (ev) => {
      if (!drag || opened) return;
      const dx = ev.clientX - drag.x;
      const dy = ev.clientY - drag.y;
      const dist = Math.hypot(dx, dy);
      drag.maxDist = Math.max(drag.maxDist, dist);

      const tilt = Math.max(-24, Math.min(24, dx * 0.22));
      const lift = Math.min(1.12, 1 + dist / 260);
      const peelY = Math.min(34, dist * 0.35);
      seal.style.transform = `translate(calc(-50% + ${dx * 0.72}px), calc(-50% + ${dy * 0.72}px)) rotate(${tilt}deg) rotateY(${peelY}deg) scale(${lift})`;

      if (dist > 34) {
        hint.textContent = "Release to unseal";
      }
      if (dist > 76) {
        drag = null;
        triggerOpen();
      }
    });

    seal.addEventListener("pointerup", () => {
      if (!drag) return;
      const dist = drag.maxDist;
      drag = null;
      seal.style.transform = "";
      // Both intentional peel (>22px) and direct click/tap (<12px) open cleanly
      if (dist >= 22 || dist <= 12) {
        triggerOpen();
      } else {
        hint.textContent = "Drag a little further or tap to open";
      }
    });

    seal.addEventListener("pointercancel", () => {
      drag = null;
      seal.style.transform = "";
    });

    seal.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        triggerOpen();
      }
    });
    openBtn.addEventListener("click", triggerOpen);
  }

  function initCountdown(D) {
    if (!$("clock")) return;
    const targetMs = new Date(D.couple.countdownAt).getTime();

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
        $("countdownMessage").textContent = "Wedding date to be announced soon.";
      } else if (delta <= 0) {
        $("countdownMessage").textContent = "The day has arrived — let the celebrations begin!";
      }
    };

    tick();
    setInterval(tick, 1000);
  }

  function initHybridScroll(D, coupleName) {
    const chapters = [...document.querySelectorAll(".snap-chapter")];
    const freeStart = $("celebrations");
    let locked = false;
    let lockUntil = 0;
    let wheelCooldown = 0;
    let rafId = 0;
    let touch = null;

    const topOf = (el) => el.getBoundingClientRect().top + window.scrollY;
    const freeTop = () => topOf(freeStart);
    const inSnappedZone = () => window.scrollY < freeTop() - 4;

    const currentIdx = () => {
      let idx = 0;
      const threshold = Math.min(160, window.innerHeight * 0.28);
      for (let i = 0; i < chapters.length; i++) {
        if (topOf(chapters[i]) <= window.scrollY + threshold) idx = i;
      }
      return idx;
    };

    const isInteractiveTarget = (el) =>
      Boolean(el?.closest?.("button, a, input, textarea, select, [contenteditable=true], #chapterMenu"));

    const updateUI = () => {
      const idx = currentIdx();
      const snapped = inSnappedZone();
      $("chapterControls").hidden = !snapped;
      $("chapterDots").hidden = !snapped;
      $("prevChapter").disabled = idx === 0;
      $("chapterStatus").textContent = `${idx + 1} / ${chapters.length}`;

      [...$("chapterDots").children].forEach((dot, i) => {
        dot.classList.toggle("active", i === idx);
        dot.setAttribute("aria-current", i === idx ? "true" : "false");
      });

      const closingEl = $("closing");
      const onClosingDark =
        !snapped &&
        closingEl &&
        closingEl.getBoundingClientRect().top <= 54 &&
        closingEl.getBoundingClientRect().bottom > 54;

      const isPalaceFreeDark = !snapped && document.documentElement.dataset.design === "b";
      const onDark =
        (snapped && chapters[idx]?.classList.contains("dark-chapter")) ||
        Boolean(onClosingDark) ||
        isPalaceFreeDark;
      document.body.classList.toggle("on-dark", onDark);
    };

    const goTo = (targetEl) => {
      if (!targetEl) return;
      locked = true;
      const duration = prefersReduced() ? 15 : 680;
      lockUntil = performance.now() + duration;
      window.scrollTo({
        top: topOf(targetEl),
        behavior: prefersReduced() ? "instant" : "smooth",
      });
      setTimeout(() => {
        locked = false;
        updateUI();
      }, duration + 20);
    };

    const nextDestination = (dir) => {
      const y = window.scrollY;
      // Smoothly re-enter snapped chapters when scrolling upward at the top of the free section
      if (dir < 0 && y >= freeTop() - 4 && y <= freeTop() + 18) {
        return chapters[chapters.length - 1];
      }
      if (!inSnappedZone()) return null;

      const i = currentIdx();
      const ch = chapters[i];
      const chTop = topOf(ch);
      const chBottom = chTop + ch.offsetHeight;

      // Never clip or trap if a chapter is taller than a small phone viewport
      if (dir > 0 && y + window.innerHeight < chBottom - 14 && ch.offsetHeight > window.innerHeight + 36) {
        return null;
      }
      if (dir < 0 && y > chTop + 14 && ch.offsetHeight > window.innerHeight + 36) {
        return null;
      }
      return dir > 0 ? chapters[i + 1] || freeStart : chapters[i - 1] || null;
    };

    window.addEventListener(
      "wheel",
      (ev) => {
        if (!window.__INVITE_OPENED__ || ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY) || isInteractiveTarget(ev.target)) {
          return;
        }
        const dir = Math.sign(ev.deltaY);
        if (!dir) return;
        const now = performance.now();

        if (locked || now < lockUntil || now < wheelCooldown) {
          if (inSnappedZone() || window.scrollY <= freeTop() + 16) {
            ev.preventDefault();
            wheelCooldown = now + 170;
          }
          return;
        }

        const px = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? window.innerHeight : 1);
        const dest =
          nextDestination(dir) ||
          (dir < 0 && window.scrollY >= freeTop() && window.scrollY + px <= freeTop() + 6
            ? chapters[chapters.length - 1]
            : null);

        if (!dest) return;
        ev.preventDefault();
        if (Math.abs(ev.deltaY) < 2) return;
        wheelCooldown = now + 180;
        goTo(dest);
      },
      { passive: false }
    );

    window.addEventListener(
      "touchstart",
      (ev) => {
        if (!window.__INVITE_OPENED__ || ev.touches.length !== 1 || isInteractiveTarget(ev.target)) {
          touch = null;
          return;
        }
        const t = ev.touches[0];
        touch = { x: t.clientX, y: t.clientY, startY: window.scrollY, dir: 0, blocked: false, boundary: false };
      },
      { passive: true }
    );

    window.addEventListener(
      "touchmove",
      (ev) => {
        if (!touch || ev.touches.length !== 1) return;
        const t = ev.touches[0];
        const dy = touch.y - t.clientY;
        const dx = touch.x - t.clientX;
        if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(dx)) return;

        touch.dir = Math.sign(dy);
        touch.boundary = touch.dir < 0 && touch.startY >= freeTop() && touch.startY + dy <= freeTop() + 12;

        if ((locked && inSnappedZone()) || nextDestination(touch.dir) || touch.boundary) {
          if (ev.cancelable) ev.preventDefault();
          touch.blocked = true;
        }
      },
      { passive: false }
    );

    window.addEventListener(
      "touchend",
      (ev) => {
        if (!touch) return;
        const t = ev.changedTouches[0];
        const dy = touch.y - t.clientY;
        const wasBlocked = touch.blocked;
        const wasBoundary = touch.boundary;
        touch = null;
        if (wasBlocked && Math.abs(dy) > 16 && !locked) {
          const dest = wasBoundary ? chapters[chapters.length - 1] : nextDestination(Math.sign(dy));
          if (dest) goTo(dest);
        }
      },
      { passive: true }
    );

    window.addEventListener("touchcancel", () => {
      touch = null;
    }, { passive: true });

    document.addEventListener("keydown", (ev) => {
      if (!window.__INVITE_OPENED__ || isInteractiveTarget(ev.target) || ev.altKey || ev.metaKey || ev.ctrlKey) return;
      let dir = 0;
      if (["ArrowDown", "PageDown", " "].includes(ev.key)) dir = ev.shiftKey && ev.key === " " ? -1 : 1;
      if (["ArrowUp", "PageUp"].includes(ev.key)) dir = -1;
      if (!dir) return;
      const dest = nextDestination(dir);
      if (dest) {
        ev.preventDefault();
        if (!locked) goTo(dest);
      }
    });

    // Populate menu & dots
    const menuItems = [
      ...chapters.map((c) => ({ id: c.id, label: c.dataset.chapter })),
      ...(D.events?.length ? [{ id: "celebrations", label: D.events.length === 1 ? "The Celebration" : "The Celebrations" }] : []),
      ...(D.features?.venues !== false && D.venues?.length ? [{ id: "venues", label: "Getting There" }] : []),
      { id: "closing", label: "See You Soon" },
    ];
    $("chapterMenu").innerHTML = menuItems
      .map((item) => `<a href="#${esc(item.id)}" data-jump="${esc(item.id)}">${esc(item.label)}<span aria-hidden="true">↗</span></a>`)
      .join("");
    $("chapterDots").innerHTML = chapters
      .map(
        (c) =>
          `<button type="button" data-jump="${esc(c.id)}" aria-label="${esc(c.dataset.chapter)}" title="${esc(c.dataset.chapter)}"></button>`
      )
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
      if (ev.target.closest("[data-next]")) {
        goTo(chapters[currentIdx() + 1] || freeStart);
        return;
      }
      if (!ev.target.closest("#chapterMenu, #menuButton")) closeMenu();
    });

    $("prevChapter").addEventListener("click", () => {
      const dest = nextDestination(-1) || chapters[Math.max(0, currentIdx() - 1)];
      goTo(dest);
    });
    $("nextChapter").addEventListener("click", () => {
      goTo(chapters[currentIdx() + 1] || freeStart);
    });

    window.addEventListener(
      "scroll",
      () => {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(updateUI);
      },
      { passive: true }
    );
    window.addEventListener("resize", updateUI);
    window.addEventListener("invite-opened", updateUI);
    updateUI();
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
      { threshold: 0.14, rootMargin: "0px 0px -40px 0px" }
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
