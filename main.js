"use strict";

/* =========================================================
   CONFIGURATION
========================================================= */

const DATA_URL = "./data.json";

const $ = (selector, root = document) =>
  root.querySelector(selector);

const $$ = (selector, root = document) =>
  [...root.querySelectorAll(selector)];

/* =========================================================
   APPLICATION STATE
========================================================= */

const state = {
  data: {},
  galleryTimers: [],
  activeModal: null,

  gallery: {
    images: [],
    index: 0,
    title: ""
  }
};

/* =========================================================
   HELPERS
========================================================= */

/**
 * Escape HTML to prevent unsafe HTML injection.
 */
function escapeHTML(value = "") {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Validate URLs and local asset paths safely.
 */
function safeURL(value = "") {
  const url = String(value ?? "").trim();

  if (!url) return "#";

  const normalizedURL = url.replace(/ /g, "%20");
  const allowedURL =
    /^(#|(?:\.{0,2}\/)?[a-zA-Z0-9_\-./%]+\.[a-zA-Z0-9]+$|\/|https?:\/\/|mailto:|tel:)/i;

  return allowedURL.test(normalizedURL)
    ? escapeHTML(normalizedURL)
    : "#";
}

/**
 * Return an array only when the provided value is an array.
 */
function toArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Set text content safely.
 */
function setText(selector, value) {
  const element = $(selector);

  if (!element || value === undefined) return;

  element.textContent = value ?? "";
}

/**
 * Set HTML content.
 */
function setHTML(selector, html) {
  const element = $(selector);

  if (!element) return;

  element.innerHTML = html;
}

/**
 * Join metadata values.
 */
function createMetadata(...values) {
  return values
    .filter(value => value !== undefined && value !== null && value !== "")
    .map(value => escapeHTML(value))
    .join(" · ");
}

/**
 * Encode data inside an HTML data attribute.
 */
function encodeData(value) {
  try {
    return escapeHTML(JSON.stringify(value ?? {}));
  } catch (error) {
    console.error("Unable to encode card data:", error);
    return escapeHTML("{}");
  }
}

/**
 * Parse JSON data from an HTML data attribute.
 */
function decodeData(value) {
  try {
    return JSON.parse(value || "{}");
  } catch (error) {
    console.error("Unable to decode card data:", error);
    return {};
  }
}

/**
 * Check whether a value is a valid non-empty string.
 */
function hasValue(value) {
  return (
    value !== undefined &&
    value !== null &&
    String(value).trim() !== ""
  );
}

/**
 * Get all available links from a card.
 */
function getCardLinks(item = {}) {
  const links = [];

  const addLink = (url, label) => {
    if (!hasValue(url)) return;

    links.push({
      url: String(url).trim(),
      label: label || "Open Resource"
    });
  };

  addLink(item.link, "Open Link ↗");
  addLink(item.url, "Visit Website ↗");
  addLink(item.pdf, "View PDF ↗");
  addLink(item.doi, "View DOI ↗");

  toArray(item.links).forEach(link => {
    if (typeof link === "string") {
      addLink(link, "Open Resource ↗");
      return;
    }

    if (link && typeof link === "object") {
      addLink(
        link.url || link.href,
        link.label || link.title || "Open Resource ↗"
      );
    }
  });

  return links;
}

/* =========================================================
   ASSET PATH FALLBACK (assests <-> assets, profile_1 <-> profile)
========================================================= */

function resolveAssetPath(path) {
  if (!path || typeof path !== "string") {
    return "";
  }

  return path.replace(/^assests\//, "assets/");
}

function tryImageFallback(img) {
  if (!img || img.tagName !== "IMG") return;

  const currentSrc = img.getAttribute("src") || "";
  if (!currentSrc || currentSrc === "#") return;

  const tried = new Set(
    (img.dataset.triedPaths || "").split("|").filter(Boolean)
  );
  tried.add(currentSrc);

  const candidates = [];

  if (/^(\.\/|\/)?assests\//i.test(currentSrc)) {
    candidates.push(currentSrc.replace(/assests\//i, "assets/"));
  } else if (/^(\.\/|\/)?assets\//i.test(currentSrc)) {
    candidates.push(currentSrc.replace(/assets\//i, "assets/"));
  }

  if (/profile_1\.png$/i.test(currentSrc)) {
    const altName = currentSrc.replace(/profile_1\.png$/i, "profile.png");
    candidates.push(
      altName,
      altName.replace(/assests\//i, "assets/"),
      altName.replace(/assets\//i, "assets/")
    );
  } else if (/profile\.png$/i.test(currentSrc)) {
    const altName = currentSrc.replace(/profile\.png$/i, "profile_1.png");
    candidates.push(
      altName,
      altName.replace(/assests\//i, "assets/"),
      altName.replace(/assets\//i, "assets/")
    );
  }

  const nextSrc = candidates.find(path => path && !tried.has(path));

  if (nextSrc) {
    tried.add(nextSrc);
    img.dataset.triedPaths = [...tried].join("|");
    img.src = nextSrc;
  }
}

document.addEventListener(
  "error",
  event => {
    tryImageFallback(event.target);
  },
  true
);

/* =========================================================
   INITIALIZATION
========================================================= */

document.addEventListener("DOMContentLoaded", initialize);

async function initialize() {
  $$("img").forEach(img => {
    if (img.complete && img.naturalWidth === 0) {
      tryImageFallback(img);
    }
  });

  try {
    const response = await fetch(DATA_URL, {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(
        `Unable to load ${DATA_URL}. Status: ${response.status}`
      );
    }

    const data = await response.json();

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Invalid data.json structure.");
    }

    state.data = data;

    renderWebsite(data);
    initializeNavigation();
    initializeModals();

    hideLoadingScreen();
  } catch (error) {
    console.error("Website initialization failed:", error);

    showError(error.message || "Unknown error occurred.");
    hideLoadingScreen();
  }
}

/* =========================================================
   WEBSITE RENDERING
========================================================= */

function renderWebsite(data) {
  const site = data.site || {};
  const home = data.home || {};

  renderSiteInformation(site);

  renderNotice(home.notice || {});
  renderHero(home.hero || {});
  renderFocus(home.focus || {});
  renderIntroduction(home.introduction || {});
  renderFeaturedWork(home.featuredWork || {});

  renderAbout(data.about || {});
  renderResearch(data.research || {});
  renderPublications(data.publications || {});
  renderGallery(data.gallery || {});
  renderContact(data.contact || {});

  renderFooter(site);
}

/* =========================================================
   SITE INFORMATION
========================================================= */

function renderSiteInformation(site) {
  const profile = site.profile || {};

  if (hasValue(site.title)) {
    document.title = site.title;
  }

  setText("#brand-name", profile.name);
  setText("#brand-designation", profile.designation);

  const logo = $("#brand-logo");

  if (logo && hasValue(profile.logo)) {
    delete logo.dataset.triedPaths;
    logo.src = safeURL(profile.logo);
    logo.alt = `${profile.name || "Profile"} logo`;
  }

  renderNavigation(site.navigation || []);
}

function renderNavigation(items) {
  const links = toArray(items)
    .map(item => {
      const label = item.label || item.title || "Page";
      const url = item.url || item.href || "#home";

      return `
        <a
          class="nav-link"
          href="${safeURL(url)}"
        >
          ${escapeHTML(label)}
        </a>
      `;
    })
    .join("");

  [
    "#desktop-nav",
    "#mobile-nav",
    "#footer-nav"
  ].forEach(selector => {
    setHTML(selector, links);
  });
}

/* =========================================================
   NOTICE SECTION
========================================================= */

function renderNotice(notice) {
  const bar = document.querySelector(".notice-bar");
  const content = document.querySelector(".notice-content");

  if (!bar || !content) return;

  const notices = Array.isArray(notice?.items)
    ? notice.items
    : [notice];

  const validNotices = notices.filter(
    item => item && item.enabled !== false
  );

  if (!validNotices.length) {
    bar.hidden = true;
    return;
  }

  bar.hidden = false;

  const noticeHTML = validNotices
    .map(item => {
      const title = escapeHTML(item.title || "");
      const text = escapeHTML(item.text || "");
      const date = escapeHTML(item.date || "");
      const location = escapeHTML(item.location || "");
      const link = safeURL(item.link || item.url || "#about");

      return `
        <div class="notice-item">
          <strong class="notice-item-title">${title}</strong>
          <span class="notice-item-text">${text}</span>
          <span class="notice-item-date">${date}</span>
          <span class="notice-item-location">${location}</span>
          <a
            class="notice-item-link"
            href="${link}"
            aria-label="Explore ${title}"
          >
            Explore ↗
          </a>
        </div>
      `;
    })
    .join("");

  content.innerHTML = `
    <div class="notice-marquee">
      <div class="notice-track">
        ${noticeHTML}
        ${noticeHTML}
      </div>
    </div>
  `;
}

/* =========================================================
   HERO SECTION
========================================================= */

function renderHero(hero) {
  setText("#hero-eyebrow", hero.eyebrow);
  setText("#hero-name", hero.name);
  setText("#hero-institution", hero.institution);
  setText("#hero-description", hero.description);

  const image = $("#hero-profile-image");

  if (image && hasValue(hero.image)) {
    delete image.dataset.triedPaths;
    image.src = safeURL(hero.image);
    image.alt = escapeHTML(hero.name || "Profile image");
  }

  // Render both organization logos inside the affiliation container
  const rawLogos = Array.isArray(hero.organizationLogos)
    ? hero.organizationLogos
    : [hero.organizationLogo, hero.organizationLogoRight];
  const logos = rawLogos.filter(hasValue);

  const orgLogoContainer = $("#hero-org-logo");
  const orgLogoRight = $("#hero-org-logo-right");

  if (orgLogoContainer && orgLogoRight) {
    orgLogoContainer.innerHTML = hasValue(logos[0])
      ? `<img
          src="${safeURL(logos[0])}"
          alt="AIGGPA logo"
          class="hero-org-logo-image"
          loading="eager"
        />`
      : "";

    orgLogoRight.innerHTML = hasValue(logos[1])
      ? `<img
          src="${safeURL(logos[1])}"
          alt="Government of Madhya Pradesh logo"
          class="hero-org-logo-image"
          loading="eager"
        />`
      : "";
  } else if (orgLogoContainer && logos.length > 0) {
    orgLogoContainer.innerHTML = logos
      .map(
        (logo, idx) => `
          <img
            src="${safeURL(logo)}"
            alt="${idx === 0 ? "AIGGPA logo" : "Government of Madhya Pradesh logo"}"
            class="hero-org-logo-image"
            loading="eager"
          />
        `
      )
      .join("");
  }

  setHTML(
    "#hero-tags",
    toArray(hero.tags)
      .map(tag => {
        const value =
          typeof tag === "object"
            ? tag.label || tag.title || ""
            : tag;

        return `
          <span class="tag">
            ${escapeHTML(value)}
          </span>
        `;
      })
      .join("")
  );

  setHTML(
    "#hero-actions",
    toArray(hero.actions)
      .map(action => {
        const label = action.label || action.title || "Explore";
        const url = action.url || action.href || "#home";

        return `
          <a
            class="btn ${
              action.primary ? "btn-primary" : "btn-secondary"
            }"
            href="${safeURL(url)}"
          >
            ${escapeHTML(label)}
          </a>
        `;
      })
      .join("")
  );
}

/* =========================================================
   FOCUS SECTION
========================================================= */

function renderFocus(focus) {
  setText("#focus-eyebrow", focus.eyebrow);
  setText("#focus-title", focus.title);

  renderHorizontalCards(
    "#focus-grid",
    focus.items,
    createFocusCard
  );

  // Initialize smooth auto-scroll after rendering
  setTimeout(() => initializeAutoScroll("#focus-grid"), 0);
}

/* =========================================================
   INTRODUCTION SECTION
========================================================= */

function renderIntroduction(introduction) {
  setText(
    "#introduction-eyebrow",
    introduction.eyebrow
  );

  setText(
    "#introduction-title",
    introduction.title
  );

  setText(
    "#introduction-description",
    introduction.description
  );
}

/* =========================================================
   FEATURED WORK SECTION
========================================================= */

function renderFeaturedWork(featuredWork) {
  setText(
    "#featured-eyebrow",
    featuredWork.eyebrow
  );

  setText(
    "#featured-title",
    featuredWork.title
  );

  renderHorizontalCards(
    "#featured-grid",
    featuredWork.items,
    item => createUniversalCard(item, "work")
  );

  // Initialize smooth auto-scroll after rendering
  setTimeout(() => initializeAutoScroll("#featured-grid"), 0);
}

/* =========================================================
   ABOUT SECTION
========================================================= */

function renderAbout(about) {
  setText("#about-page-subtitle", about.subtitle);

  const content = $("#about-content");
  if (!content) return;

  const blocks = toArray(about.blocks);

  const group = (name) =>
    blocks.filter(
      (block) =>
        String(block.eyebrow || "").trim().toLowerCase() ===
        name.toLowerCase()
    );

  const introBlocks = [
    ...group("ABOUT ME"),
    ...group("PROFESSIONAL BACKGROUND"),
    ...group("PROFESSIONAL APPROACH")
  ];

  const workBlocks = group("WHAT I DO");
  const workIcons = ["◈", "▥", "▤", "♧"];

  const introductionHTML = `
    <section class="about-introduction">
      <div class="about-col">
        <span class="eyebrow">01 — INTRODUCTION</span>
        <h2>Research, strategy and technology</h2>

        <div class="about-intro-text">
          ${introBlocks
            .map(
              (block) => `
                <p>${escapeHTML(block.description || "")}</p>
              `
            )
            .join("")}
        </div>

        <div class="about-intro-line"></div>
      </div>

      <div class="about-col about-contribution-col">
        <span class="eyebrow">02 — WHAT I WORK ON</span>
        <h2>Areas of professional contribution</h2>

        <div class="about-contribution-list">
          ${workBlocks
            .map(
              (block, index) => `
                <article class="about-contribution-item">
                  <div class="about-contribution-icon">
                    ${workIcons[index] || "✦"}
                  </div>

                  <div class="about-contribution-content">
                    <h3>${escapeHTML(block.title || "")}</h3>
                    <p>${escapeHTML(block.description || "")}</p>
                  </div>
                </article>
              `
            )
            .join("")}
        </div>
      </div>
    </section>
  `;

  // Education from structured data
  const educationItems = toArray(about.education);
  const educationHTML = `
    <section class="about-column-section about-education-section">
      <span class="eyebrow">03 — EDUCATION</span>
      <h2>Education</h2>

      <div class="about-vertical-timeline">
        ${educationItems
          .map((item) => {
            const logoHTML = hasValue(item.logo)
              ? `<img src="${safeURL(item.logo)}" alt="${escapeHTML(item.organization || "Institution")} logo" class="about-logo" loading="lazy" />`
              : "";

            return `
              <article class="about-vertical-item">
                <span class="about-timeline-dot"></span>

                <div class="about-item-header">
                  ${logoHTML}
                  <div class="about-item-info">
                    <h3>${escapeHTML(item.title || "")}</h3>
                    <p class="about-meta">${escapeHTML(item.organization || "")}</p>
                  </div>
                </div>

                <p class="about-item-description">
                  ${escapeHTML(item.description || "")}
                </p>
              </article>
            `;
          })
          .join("")}
      </div>
    </section>
  `;

  // Experience from structured data
  const experienceItems = toArray(about.experience?.items || []);
  const experienceHTML = `
    <section class="about-column-section about-experience-section">
      <span class="eyebrow">04 — EXPERIENCE</span>
      <h2>Experience</h2>

      <div class="about-vertical-timeline">
        ${experienceItems
          .map((item) => {
            const logoHTML = hasValue(item.logo)
              ? `<img src="${safeURL(item.logo)}" alt="${escapeHTML(item.organization || "Organization")} logo" class="about-logo" loading="lazy" />`
              : "";

            return `
              <article class="about-vertical-item">
                <span class="about-timeline-dot"></span>

                <div class="about-item-header">
                  ${logoHTML}
                  <div class="about-item-info">
                    <h3>${escapeHTML(item.role || "")}</h3>
                    <p class="about-meta">${escapeHTML(item.organization || "")}</p>
                  </div>
                </div>

                <strong class="about-period">
                  ${escapeHTML(item.period || "")}
                </strong>

                <p class="about-item-description">
                  ${escapeHTML(item.description || "")}
                </p>
              </article>
            `;
          })
          .join("")}
      </div>
    </section>
  `;

  content.innerHTML = `
    ${introductionHTML}

    <section class="about-lower-grid">
      ${educationHTML}
      ${experienceHTML}
    </section>
  `;
}

/* =========================================================
   RESEARCH SECTION
========================================================= */

function renderResearch(research) {
  setText(
    "#research-page-subtitle",
    research.subtitle
  );

  const content = $("#research-content");

  if (!content) return;

  const publications = toArray(research.publications);

  const publicationPages = [];

  for (let i = 0; i < publications.length; i += 6) {
    const pageItems = publications.slice(i, i + 6);

    publicationPages.push(`
      <div class="research-publication-page">
        ${pageItems
          .map(item =>
            createUniversalCard(item, "publication")
          )
          .join("")}
      </div>
    `);
  }

  const publicationsHTML = publications.length
    ? `
      <div class="research-publication-viewport">
        ${publicationPages.join("")}
      </div>
    `
    : "";

  content.innerHTML = publicationsHTML;
}

/* =========================================================
   PUBLICATIONS SECTION
========================================================= */

function renderPublications(publications) {
  setText(
    "#publications-page-subtitle",
    publications.subtitle
  );

  const content = $("#publications-content");

  if (!content) return;

  const items = toArray(publications.items);

  if (!items.length) {
    content.innerHTML = `
      <div class="publications-empty">
        <p>No publications available yet.</p>
      </div>
    `;
    return;
  }

  content.innerHTML = `
    <div class="horizontal-card-track publications-track">
      ${items
        .map(item => createPublicationCard(item))
        .join("")}
    </div>
  `;

  initializeAutoScroll(".publications-track");
}

/* =========================================================
   GALLERY SECTION
========================================================= */

function renderGallery(gallery) {
  setText(
    "#gallery-page-subtitle",
    gallery.subtitle
  );

  stopGallerySlideshows();

  const content = $("#gallery-content");

  if (!content) return;

  const items = toArray(gallery.items);

  const descriptionHTML = hasValue(gallery.description)
    ? `
      <p class="gallery-introduction">
        ${escapeHTML(gallery.description)}
      </p>
    `
    : "";

  content.innerHTML = `
    ${descriptionHTML}

    <div class="horizontal-card-track gallery-track">
      ${items
        .map((item, index) =>
          createGalleryCard(item, index)
        )
        .join("")}
    </div>
  `;

  initializeGallerySlideshows();
}

/* =========================================================
   CONTACT SECTION
========================================================= */

function renderContact(contact) {
  setText(
    "#contact-page-subtitle",
    contact.subtitle
  );

  const content = $("#contact-content");

  if (!content) return;

  const details = toArray(contact.details);
  const message = contact.message || {};

  const detailsHTML = details
    .map(item => {
      const label = item.label || "";
      const value = item.value || "";
      const link = item.link || item.url;

      return `
        <div class="contact-item">
          <span class="label">
            ${escapeHTML(label)}
          </span>

          ${
            hasValue(link)
              ? `
                <a href="${safeURL(link)}">
                  ${escapeHTML(value)}
                </a>
              `
              : `
                <span>
                  ${escapeHTML(value)}
                </span>
              `
          }
        </div>
      `;
    })
    .join("");

  const emailButton = hasValue(message.email)
    ? `
      <a
        class="btn btn-primary"
        href="${safeURL(`mailto:${message.email}`)}"
      >
        Send an Email ↗
      </a>
    `
    : "";

  content.innerHTML = `
    <div class="contact-layout">
      <div class="contact-details">
        ${detailsHTML}
      </div>

      <div class="contact-message">
        <h3>
          ${escapeHTML(message.title || "")}
        </h3>

        <p>
          ${escapeHTML(message.description || "")}
        </p>

        ${emailButton}
      </div>
    </div>
  `;
}

/* =========================================================
   FOOTER SECTION
========================================================= */

function renderFooter(site) {
  const profile = site.profile || {};
  const social = site.social || {};

  setText("#footer-name", profile.name);
  setText("#footer-designation", profile.designation);
  setText("#footer-description", profile.description);
  setText("#footer-copyright", site.copyright);

  const linkedin = $("#footer-linkedin");
  const email = $("#footer-email");

  if (linkedin) {
    linkedin.href = safeURL(
      social.linkedin || social.linkedIn
    );
  }

  if (email) {
    const emailValue =
      social.email || profile.email || "";

    email.href = hasValue(emailValue)
      ? safeURL(
          emailValue.startsWith("mailto:")
            ? emailValue
            : `mailto:${emailValue}`
        )
      : "#";
  }
}

/* =========================================================
   CARD SYSTEM
========================================================= */

function renderHorizontalCards(selector, items, creator) {
  const container = $(selector);

  if (!container) return;

  container.classList.add("horizontal-card-track");

  container.innerHTML = toArray(items)
    .map((item, index) => creator(item, index))
    .join("");
}

/* =========================================================
   FOCUS CARD
========================================================= */

function createFocusCard(item = {}) {
  const payload = {
    ...item,
    modalType: "focus"
  };

  return `
    <article
      class="focus-card modal-card"
      tabindex="0"
      role="button"
      aria-label="View details for ${escapeHTML(
        item.title || "focus item"
      )}"
      data-modal="${encodeData(payload)}"
    >
      <span class="card-number">
        ${escapeHTML(item.number || "")}
      </span>

      <h3>
        ${escapeHTML(item.title || "")}
      </h3>

      <p>
        ${escapeHTML(item.description || "")}
      </p>

      <span class="card-action">
        View details ↗
      </span>
    </article>
  `;
}

/* =========================================================
   UNIVERSAL CARD
========================================================= */

function createUniversalCard(item = {}, type = "card") {
  const payload = {
    ...item,
    modalType: type
  };

  const category =
    item.category ||
    item.type ||
    type;

  const metadata = item.date ||
    item.status ||
    item.location ||
    "";

  return `
    <article
      class="universal-card modal-card"
      tabindex="0"
      role="button"
      aria-label="View details for ${escapeHTML(
        item.title || "card"
      )}"
      data-modal="${encodeData(payload)}"
    >
      <span class="card-category">
        ${escapeHTML(category)}
      </span>

      <h3>
        ${escapeHTML(item.title || "")}
      </h3>

      <p>
        ${escapeHTML(item.description || "")}
      </p>

      <div class="card-footer">
        <span>
          ${escapeHTML(metadata)}
        </span>

        <span class="card-action">
          ↗
        </span>
      </div>
    </article>
  `;
}

/* =========================================================
   PUBLICATION CARD
========================================================= */

function createPublicationCard(item = {}) {
  const payload = {
    ...item,
    modalType: "publication"
  };

  const metadataParts = [];
  if (hasValue(item.authors)) metadataParts.push(item.authors);
  if (hasValue(item.date) || hasValue(item.year)) metadataParts.push(item.date || item.year);
  if (hasValue(item.journal) || hasValue(item.venue)) metadataParts.push(item.journal || item.venue);
  const metadata = metadataParts.join(" · ");

  return `
    <article
      class="universal-card modal-card"
      tabindex="0"
      role="button"
      aria-label="View details for ${escapeHTML(item.title || "publication")}"
      data-modal="${encodeData(payload)}"
    >
      <span class="card-category">
        ${escapeHTML(item.category || item.type || "Publication")}
      </span>

      <h3>
        ${escapeHTML(item.title || "")}
      </h3>

      <p>
        ${escapeHTML(item.description || "")}
      </p>

      <div class="card-footer">
        <span>
          ${escapeHTML(metadata)}
        </span>

        <span class="card-action">
          ↗
        </span>
      </div>
    </article>
  `;
}

/* =========================================================
   AUTO-SCROLL FUNCTIONALITY (SMOOTH CONTINUOUS + INSTANT RESUME)
========================================================= */

const autoScrollState = {
  timers: new Map(),
  isInteracting: new Map(),
  rafIds: new Map()
};

function initializeAutoScroll(selector) {
  const track = $(selector);
  if (!track) return;

  // Clean up any existing animation on this track
  cleanupAutoScroll(selector);

  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  if (prefersReducedMotion) return;

  const originalCards = [...track.querySelectorAll(":scope > *")];
  if (originalCards.length <= 1) return;

  // Only auto-slide if cards overflow the visible container
  if (track.scrollWidth <= track.clientWidth + 2) return;

  // Clone cards once for a seamless infinite loop
  const originalCount = originalCards.length;
  if (!track.dataset.loopCloned) {
    originalCards.forEach(card => {
      const clone = card.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      clone.setAttribute("tabindex", "-1");
      track.appendChild(clone);
    });
    track.dataset.loopCloned = "true";
  }

  const speed = 65; // Pixels per second (increase for faster, decrease for slower)
  let isPaused = false;
  let currentScroll = track.scrollLeft;
  let lastTime = null;

  function getLoopWidth() {
    const first = track.children[0];
    const firstClone = track.children[originalCount];
    if (!first || !firstClone) return track.scrollWidth / 2;
    return firstClone.offsetLeft - first.offsetLeft;
  }

  function step(timestamp) {
    if (lastTime === null) {
      lastTime = timestamp;
    }

    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    if (!isPaused && !document.hidden) {
      const loopWidth = getLoopWidth();
      if (loopWidth > 0) {
        currentScroll += speed * dt;
        if (currentScroll >= loopWidth) {
          currentScroll -= loopWidth;
        }
        track.scrollLeft = currentScroll;
      }
    }

    const rafId = window.requestAnimationFrame(step);
    autoScrollState.rafIds.set(selector, rafId);
  }

  function handlePause() {
    isPaused = true;
  }

  function handleResume() {
    // Sync with current scroll position and resume immediately
    currentScroll = track.scrollLeft;
    lastTime = null;
    isPaused = false;
  }

  // Stop instantly on hover/focus/touch; resume immediately when cursor leaves
  track.addEventListener("mouseenter", handlePause);
  track.addEventListener("focusin", handlePause);
  track.addEventListener("touchstart", handlePause, { passive: true });

  track.addEventListener("mouseleave", handleResume);
  track.addEventListener("focusout", handleResume);
  track.addEventListener("touchend", handleResume);

  // Start smooth loop immediately
  const rafId = window.requestAnimationFrame(step);
  autoScrollState.rafIds.set(selector, rafId);

  // Cleanup function
  track._autoScrollCleanup = () => {
    const id = autoScrollState.rafIds.get(selector);
    if (id) {
      window.cancelAnimationFrame(id);
      autoScrollState.rafIds.delete(selector);
    }
    track.removeEventListener("mouseenter", handlePause);
    track.removeEventListener("focusin", handlePause);
    track.removeEventListener("touchstart", handlePause);
    track.removeEventListener("mouseleave", handleResume);
    track.removeEventListener("focusout", handleResume);
    track.removeEventListener("touchend", handleResume);
  };
}

function cleanupAutoScroll(selector) {
  const track = $(selector);
  if (track && track._autoScrollCleanup) {
    track._autoScrollCleanup();
    track._autoScrollCleanup = null;
  }
  if (autoScrollState.timers.has(selector)) {
    clearInterval(autoScrollState.timers.get(selector));
    autoScrollState.timers.delete(selector);
  }
  if (autoScrollState.rafIds.has(selector)) {
    window.cancelAnimationFrame(autoScrollState.rafIds.get(selector));
    autoScrollState.rafIds.delete(selector);
  }
}

function createGalleryCard(item = {}, index = 0) {
  const images = toArray(item.images)
    .filter(image => hasValue(image));

  const firstImage = images[0] || "";

  const payload = {
    ...item,
    images,
    modalType: "gallery"
  };

  return `
    <article
      class="gallery-card modal-card"
      tabindex="0"
      role="button"
      aria-label="Open gallery for ${escapeHTML(
        item.title || "gallery"
      )}"
      data-modal="${encodeData(payload)}"
    >
      <div class="gallery-image-wrapper">
        <img
          class="gallery-slide-image"
          src="${safeURL(firstImage)}"
          alt="${escapeHTML(
            item.title || "Gallery image"
          )}"
          data-images="${encodeData(images)}"
          data-current-index="0"
          loading="lazy"
        />

        <span class="gallery-image-counter">
          1 / ${Math.max(images.length, 1)}
        </span>
      </div>

      <div class="gallery-card-content">
        <span class="card-category">
          ${escapeHTML(item.category || "Gallery")}
        </span>

        <h3>
          ${escapeHTML(item.title || "")}
        </h3>

        <p>
          ${escapeHTML(item.description || "")}
        </p>

        <span class="card-meta">
          ${escapeHTML(item.date || "")}
        </span>

        <span class="card-action">
          Open gallery ↗
        </span>
      </div>
    </article>
  `;
}

/* =========================================================
   GALLERY SLIDESHOW
========================================================= */

function initializeGallerySlideshows() {
  $$(".gallery-slide-image").forEach(image => {
    const images = decodeData(
      image.getAttribute("data-images")
    );

    if (!Array.isArray(images) || images.length < 2) {
      return;
    }

    let index = 0;

    const card = image.closest(".gallery-card");
    const counter = $(".gallery-image-counter", card);

    const timer = window.setInterval(() => {
      index = (index + 1) % images.length;

      image.classList.add("is-changing");

      window.setTimeout(() => {
        delete image.dataset.triedPaths;
        image.src = safeURL(images[index]);
        image.dataset.currentIndex = String(index);
        image.classList.remove("is-changing");

        if (counter) {
          counter.textContent =
            `${index + 1} / ${images.length}`;
        }
      }, 180);
    }, 4000);

    state.galleryTimers.push(timer);
  });
}

function stopGallerySlideshows() {
  state.galleryTimers.forEach(timer => {
    window.clearInterval(timer);
  });

  state.galleryTimers = [];
}

/* =========================================================
   MODALS INITIALIZATION
========================================================= */

function initializeModals() {
  const lightbox = $("#galleryLightbox");

  $("#lightboxClose")?.addEventListener(
    "click",
    closeGallery
  );

  $("#lightboxPrev")?.addEventListener(
    "click",
    () => changeGalleryImage(-1)
  );

  $("#lightboxNext")?.addEventListener(
    "click",
    () => changeGalleryImage(1)
  );

  lightbox?.addEventListener("click", event => {
    if (event.target === lightbox) {
      closeGallery();
    }
  });

  document.addEventListener("click", event => {
    const card = event.target.closest(".modal-card");

    if (!card) return;

    openCard(card);
  });

  document.addEventListener("keydown", event => {
    const card = event.target.closest?.(".modal-card");

    if (
      card &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      openCard(card);
      return;
    }

    if (
      $("#galleryLightbox")?.classList.contains("active")
    ) {
      if (event.key === "Escape") {
        closeGallery();
      }

      if (event.key === "ArrowLeft") {
        changeGalleryImage(-1);
      }

      if (event.key === "ArrowRight") {
        changeGalleryImage(1);
      }
    }

    if (event.key === "Escape") {
      closeDetailsModal();
    }
  });
}

/* =========================================================
   CARD OPENING
========================================================= */

function openCard(card) {
  const item = decodeData(
    card.getAttribute("data-modal")
  );

  if (!item || typeof item !== "object") {
    return;
  }

  if (item.modalType === "gallery") {
    const currentIndex = Number(
      $(".gallery-slide-image", card)?.dataset.currentIndex
    );

    openGallery(
      toArray(item.images),
      Number.isInteger(currentIndex) ? currentIndex : 0,
      item.title || "Gallery"
    );
  } else {
    openDetailsModal(item);
  }
}

/* =========================================================
   DETAILS MODAL
========================================================= */

function openDetailsModal(item = {}) {
  closeDetailsModal();

  const links = getCardLinks(item);

  const buttonsHTML = links
    .map(link => {
      return `
        <a
          class="btn btn-secondary"
          href="${safeURL(link.url)}"
          target="_blank"
          rel="noopener noreferrer"
        >
          ${escapeHTML(link.label)}
        </a>
      `;
    })
    .join("");

  const modal = document.createElement("div");

  modal.id = "detailsModal";
  modal.className = "details-modal active";

  modal.setAttribute("role", "presentation");

  modal.innerHTML = `
    <div
      class="details-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="details-modal-title"
    >
      <button
        class="details-close"
        type="button"
        aria-label="Close details"
      >
        ×
      </button>

      <span class="card-category">
        ${escapeHTML(item.category || item.modalType || "Details")}
      </span>

      <h2 id="details-modal-title">
        ${escapeHTML(item.title || "Details")}
      </h2>

      <p>
        ${escapeHTML(
          item.fullDescription ||
          item.longDescription ||
          item.description ||
          ""
        )}
      </p>

      <div class="modal-meta">
        ${createMetadata(
          item.date,
          item.status,
          item.location,
          item.author,
          item.institution
        )}
      </div>

      ${
        buttonsHTML
          ? `
            <div class="modal-actions">
              ${buttonsHTML}
            </div>
          `
          : ""
      }
    </div>
  `;

  document.body.appendChild(modal);
  document.body.style.overflow = "hidden";

  state.activeModal = modal;

  const closeButton = $(".details-close", modal);

  closeButton?.addEventListener(
    "click",
    closeDetailsModal
  );

  modal.addEventListener("click", event => {
    if (event.target === modal) {
      closeDetailsModal();
    }
  });

  closeButton?.focus();
}

function closeDetailsModal() {
  const modal = $("#detailsModal");

  if (!modal) return;

  modal.remove();

  state.activeModal = null;

  if (!$("#galleryLightbox")?.classList.contains("active")) {
    document.body.style.overflow = "";
  }
}

/* =========================================================
   GALLERY LIGHTBOX
========================================================= */

function openGallery(
  images = [],
  index = 0,
  title = "Gallery"
) {
  const lightbox = $("#galleryLightbox");

  if (!lightbox || !images.length) return;

  state.gallery = {
    images,
    index: Math.max(
      0,
      Math.min(index, images.length - 1)
    ),
    title
  };

  updateGallery();

  lightbox.classList.add("active");
  lightbox.hidden = false;
  lightbox.setAttribute("aria-hidden", "false");

  document.body.style.overflow = "hidden";
}

function updateGallery() {
  const image = $("#lightboxImage");
  const count = $("#lightboxCount");
  const previous = $("#lightboxPrev");
  const next = $("#lightboxNext");

  const {
    images,
    index,
    title
  } = state.gallery;

  if (!image || !images.length) return;

  delete image.dataset.triedPaths;
  image.src = safeURL(images[index]);
  image.alt = title || "Gallery preview";

  if (count) {
    count.textContent =
      `${index + 1} / ${images.length}`;
  }

  const hideControls = images.length < 2;

  if (previous) {
    previous.hidden = hideControls;
  }

  if (next) {
    next.hidden = hideControls;
  }
}

function changeGalleryImage(step) {
  const images = state.gallery.images;

  if (images.length < 2) return;

  state.gallery.index =
    (
      state.gallery.index +
      step +
      images.length
    ) % images.length;

  updateGallery();
}

function closeGallery() {
  const lightbox = $("#galleryLightbox");

  if (!lightbox) return;

  lightbox.classList.remove("active");
  lightbox.hidden = true;
  lightbox.setAttribute("aria-hidden", "true");

  $("#lightboxImage")?.removeAttribute("src");

  document.body.style.overflow = "";

  state.gallery = {
    images: [],
    index: 0,
    title: ""
  };
}

/* =========================================================
   NAVIGATION
========================================================= */

function initializeNavigation() {
  const mobileNav = $("#mobile-nav");
  const menuToggle = $("#menu-toggle");

  const closeMenu = () => {
    mobileNav?.classList.remove("open");

    menuToggle?.setAttribute(
      "aria-expanded",
      "false"
    );
  };

  menuToggle?.addEventListener("click", () => {
    if (!mobileNav) return;

    const isOpen =
      mobileNav.classList.toggle("open");

    menuToggle.setAttribute(
      "aria-expanded",
      String(isOpen)
    );
  });

  const links = $$(
    ".desktop-nav a, " +
    ".mobile-nav a, " +
    ".footer-navigation a, " +
    ".nav-cta, " +
    ".hero-actions a, " +
    "#notice-link"
  );

  links.forEach(link => {
    link.addEventListener("click", event => {
      const href = link.getAttribute("href");

      if (!href || !href.startsWith("#")) {
        return;
      }

      const target = $(href);

      if (!target) return;

      event.preventDefault();

      const header =
        $(".site-header")?.offsetHeight || 0;

      const top =
        target.getBoundingClientRect().top +
        window.scrollY -
        header -
        12;

      history.pushState(null, "", href);

      window.scrollTo({
        top: Math.max(0, top),
        behavior: "smooth"
      });

      closeMenu();
    });
  });

  const sections = $$("main section[id]");

  function updateActiveLink() {
    const header =
      $(".site-header")?.offsetHeight || 0;

    const position =
      window.scrollY + header + 45;

    let active = "home";

    sections.forEach(section => {
      if (position >= section.offsetTop) {
        active = section.id;
      }
    });

    $$(".nav-link").forEach(link => {
      const href = link.getAttribute("href");

      link.classList.toggle(
        "active",
        href === `#${active}`
      );
    });
  }

  window.addEventListener(
    "scroll",
    updateActiveLink,
    { passive: true }
  );

  window.addEventListener(
    "resize",
    updateActiveLink
  );

  updateActiveLink();
}

/* =========================================================
   LOADING AND ERROR HANDLING
========================================================= */

function hideLoadingScreen() {
  const loader = $("#loading-screen");

  if (!loader) return;

  loader.classList.add("hidden");

  window.setTimeout(() => {
    loader.remove();
  }, 500);
}

function showError(message) {
  const error = $("#error-message");

  if (!error) return;

  error.textContent =
    `Unable to load website content. ${message}`;

  error.hidden = false;
}

/* =========================================================
   PAGE VISIBILITY CLEANUP
========================================================= */

function stopAllAutoScroll() {
  autoScrollState.timers.forEach(timer => clearInterval(timer));
  autoScrollState.timers.clear();

  autoScrollState.rafIds.forEach(id => window.cancelAnimationFrame(id));
  autoScrollState.rafIds.clear();
}

window.addEventListener("beforeunload", () => {
  stopGallerySlideshows();
  stopAllAutoScroll();
});

/* Remove old diagonal arrows from Featured Work cards */
document.querySelectorAll(".featured-grid *").forEach((element) => {
  if (element.children.length === 0) {
    element.textContent = element.textContent.replace(/↗/g, "");
  }
});

/* =========================================================
   ALWAYS OPEN HOME PAGE ON REFRESH
========================================================= */

window.addEventListener("load", () => {
  if (window.location.hash && window.location.hash !== "#home") {
    history.replaceState(null, "", window.location.pathname);
  }
  window.scrollTo(0, 0);
});

/* =========================================================
   RELIABLE CIRCULAR FAVICON FROM WORKING BRAND LOGO
========================================================= */

function syncFaviconFromBrandLogo() {
  const brandLogo = $("#brand-logo");
  if (!brandLogo) return;

  const applyFavicon = () => {
    if (!brandLogo.naturalWidth) return;

    let href = brandLogo.currentSrc || brandLogo.src;

    try {
      const size = 64;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");

      // Clip to a circle
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      // Center-crop (object-fit: cover) so the logo doesn't stretch
      const minSide = Math.min(brandLogo.naturalWidth, brandLogo.naturalHeight);
      const sx = (brandLogo.naturalWidth - minSide) / 2;
      const sy = (brandLogo.naturalHeight - minSide) / 2;

      ctx.drawImage(brandLogo, sx, sy, minSide, minSide, 0, 0, size, size);
      href = canvas.toDataURL("image/png");
    } catch (_) {
      // Fallback to direct image URL if canvas is tainted
    }

    document.querySelectorAll('link[rel*="icon"]').forEach(el => el.remove());

    const link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/png";
    link.href = href;
    document.head.appendChild(link);
  };

  if (brandLogo.complete && brandLogo.naturalWidth > 0) {
    applyFavicon();
  } else {
    brandLogo.addEventListener("load", applyFavicon, { once: true });
  }
}

window.addEventListener("load", syncFaviconFromBrandLogo);