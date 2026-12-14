/* Family archive: encrypted gate, then story, map, tree, timeline, vault, essays and ledger.
   All family content comes from the encrypted payload named in <body data-vault>. */
(() => {
  const GLOBAL_PW_KEY = "cassard_archive_global_pw";
  let DB = null;
  let ACTIVE_TAB = "story";
  let ACTIVE_LINE = "all";
  let TREE_MODE = "literal";
  let DOC_CAT = "all";
  let TL_ERA = "all";
  let SEARCH_Q = "";
  let LEAFLET_MAP = null;
  const TREE_STATE = { scale: 0.72, tx: 40, ty: 30, width: 1200, height: 800 };
  const TABS = ["story", "map", "tree", "timeline", "vault", "essays", "ledger"];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  /* ===================== WEB CRYPTO AES-256-GCM ===================== */
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveAesKey(password, saltBytes, iterations) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
  }

  async function decryptVault(envelope, password) {
    const iter = envelope.iter || 200000;
    for (const slot of envelope.slots || []) {
      try {
        const kek = await deriveAesKey(password, b64ToBytes(slot.salt), iter);
        const rawDek = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(slot.iv) }, kek, b64ToBytes(slot.wdek));
        const dek = await crypto.subtle.importKey("raw", rawDek, { name: "AES-GCM" }, false, ["decrypt"]);
        const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(envelope.iv) }, dek, b64ToBytes(envelope.ct));
        return JSON.parse(new TextDecoder().decode(plainBuf));
      } catch (_) {
        // Try next slot
      }
    }
    throw new Error("Invalid password");
  }

  /* ===================== BOOTSTRAP & GATE ===================== */
  async function init() {
    const encUrl = document.body.dataset.vault || "./data/genealogy.enc";
    let envelope;
    try {
      const resp = await fetch(encUrl + "?v=" + Date.now());
      if (!resp.ok) throw new Error("load");
      envelope = await resp.json();
    } catch (_) {
      $("#vault-error").textContent = "The archive could not be loaded. Check your connection and reload the page.";
      return;
    }

    const savedPw = localStorage.getItem(GLOBAL_PW_KEY);
    if (savedPw) {
      try {
        DB = await decryptVault(envelope, savedPw);
        unlockApp();
        return;
      } catch (_) {
        localStorage.removeItem(GLOBAL_PW_KEY);
      }
    }

    $("#vault-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = $("#vault-password").value.trim();
      const remember = $("#vault-remember").checked;
      $("#vault-error").textContent = "Unlocking…";
      try {
        DB = await decryptVault(envelope, pw);
      } catch (_) {
        $("#vault-error").textContent = "That password did not unlock the archive. Check it and try again.";
        return;
      }
      if (remember) localStorage.setItem(GLOBAL_PW_KEY, pw);
      unlockApp();
    });
  }

  function unlockApp() {
    const m = DB.meta || {};
    if (m.title) document.title = m.title + " · Family Archive";
    if (m.side) document.body.dataset.side = m.side;
    if (window.ArchiveMedia) ArchiveMedia.setKey(DB.media && DB.media.key);
    $("#vault-gate").classList.add("hidden");
    $("#app-shell").style.display = "block";

    const mh = m.masthead || {};
    $("#mh-kicker").textContent = mh.kicker || m.heroKicker || "";
    $("#mh-title").textContent = m.title || "";
    $("#mh-sub").textContent = mh.sub || m.subtitle || "";
    $("#mh-meta").textContent = m.updated ? `Updated ${m.updated} · Version 2.4` : "";
    $("#site-footer").innerHTML = (m.footer || []).map((f) => `<span>${esc(f)}</span>`).join("");

    bindGlobalControls();
    renderMastheadCounts();
    renderAllPanels();
    handleHashRoute();
    window.addEventListener("hashchange", handleHashRoute);
  }

  function bindGlobalControls() {
    $$(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.tab;
        if (location.hash.startsWith("#person/") || location.hash.startsWith("#source/")) {
          history.pushState(null, "", "#" + tab);
        }
        switchTab(tab);
      });
    });

    $("#lock-btn").addEventListener("click", () => {
      localStorage.removeItem(GLOBAL_PW_KEY);
      location.reload();
    });

    $("#global-search").addEventListener("input", (e) => {
      SEARCH_Q = e.target.value.trim().toLowerCase();
      renderStory();
      renderTree();
      renderTimeline();
      renderVault();
      renderEssays();
      if (SEARCH_Q && ACTIVE_TAB === "map") switchTab("tree");
    });

    $("#doc-modal").addEventListener("click", (e) => {
      if (e.target.id === "doc-modal" || e.target.closest(".modal-close")) closeSourceModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeSourceModal();
        const wrap = $(".tree-viewport-wrap");
        if (wrap) wrap.classList.remove("fullscreen");
      }
    });
  }

  function renderMastheadCounts() {
    $("#count-docs").textContent = (DB.sources || []).length;
    $("#count-essays").textContent = (DB.essays || []).length;
    if (!DB.essays?.length) $('[data-tab="essays"]').style.display = "none";
    $("#count-ledger").textContent = (DB.ledger || []).length;
  }

  /* Where the tabs sit once the masthead has scrolled away. */
  function contentTop() {
    const mast = $(".masthead"), nav = $(".nav-tabs"), bar = $(".hub-bar");
    if (!mast || !nav) return 0;
    const barH = bar && getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0;
    return Math.max(0, mast.getBoundingClientRect().bottom + window.scrollY + (parseFloat(getComputedStyle(nav).marginTop) || 0) - barH);
  }
  function settleScroll(force) {
    const top = contentTop();
    if (force || window.scrollY > top) window.scrollTo({ top, behavior: "auto" });
  }

  function switchTab(tab, jump) {
    if (tab === "essays" && !DB.essays?.length) tab = "story";
    ACTIVE_TAB = tab;
    $("#person-detail-panel").classList.remove("active");
    $$(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    $$(".tab-panel[data-panel]").forEach((p) => p.classList.toggle("active", p.dataset.panel === tab));
    if (tab === "map") setTimeout(initLeafletMap, 60);
    if (tab === "tree") setTimeout(() => renderTree(), 40);
    centreActiveTab();
    settleScroll(!!jump);
  }

  function centreActiveTab() {
    const nav = $(".nav-tabs"), active = $(".nav-tab.active");
    if (!nav || !active) return;
    nav.scrollLeft = Math.max(0, active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2);
  }

  function handleHashRoute() {
    const h = location.hash || "";
    if (h.startsWith("#person/")) {
      openPersonPage(decodeURIComponent(h.slice(8)), false);
    } else if (h.startsWith("#source/")) {
      switchTab("vault", true);
      openSourceModal(decodeURIComponent(h.slice(8)));
    } else if (h.startsWith("#ch-")) {
      switchTab("story");
      setTimeout(() => {
        const el = document.getElementById(h.slice(1));
        if (el) el.scrollIntoView({ behavior: "auto", block: "start" });
      }, 80);
    } else if (TABS.map((t) => "#" + t).includes(h)) {
      switchTab(h.slice(1), h !== "#story");
    }
  }

  function renderAllPanels() {
    renderStory();
    renderMapHouses();
    renderTree();
    renderTimeline();
    renderVault();
    renderEssays();
    renderLedger();
  }

  function getPerson(id) {
    return (DB.people || []).find((p) => p.id === id);
  }
  function getSource(id) {
    return (DB.sources || []).find((s) => s.id === id);
  }

  function statusKind(status) {
    const s = (status || "documented").toLowerCase();
    if (s === "documented" || s === "verified" || s === "primary verified") return "verified";
    if (s === "probable" || s === "corroborated" || s === "family") return "corroborated";
    return "open";
  }
  function statusBadge(status) {
    const k = statusKind(status);
    const label = k === "verified" ? "Primary verified" : k === "corroborated" ? "Corroborated" : "Open, in research";
    return `<span class="mark mark-${k}">${label}</span>`;
  }

  function formatProseWithLinks(text) {
    let html = esc(text || "");
    // Replace [S12] citation tags with clickable source triggers
    html = html.replace(/\[([A-Za-z0-9_-]+)\]/g, (m, sid) => {
      const src = getSource(sid);
      if (!src) return m;
      return `<span class="cite-link" role="button" tabindex="0" data-open-source="${esc(sid)}" title="${esc(src.title)}">${esc(sid)}</span>`;
    });
    return html;
  }

  const picture = (ref, cls, alt, opts = {}) => ArchiveMedia.tag(ref, { cls, alt, ...opts });

  function attachDynamicTriggers(container) {
    ArchiveMedia.hydrate(container);
    $$("[data-open-person]", container).forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        openPersonPage(el.dataset.openPerson, true);
      });
    });
    $$("[data-open-source]", container).forEach((el) => {
      const open = (e) => {
        e.stopPropagation();
        openSourceModal(el.dataset.openSource);
      };
      el.addEventListener("click", open);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e); } });
    });
  }

  const factsRow = (stats) =>
    `<dl class="facts">${stats.map((s) => `<div><dt>${esc(s.num)}</dt><dd>${esc(s.lbl)}</dd></div>`).join("")}</dl>`;

  /* ===================== 1. THE STORY ===================== */
  function renderStory() {
    const root = $("#panel-story");
    const m = DB.meta || {};
    const lines = DB.lines || [];
    const chapters = (DB.chapters || []).filter((ch) => {
      if (ACTIVE_LINE !== "all" && ch.line && ch.line !== ACTIVE_LINE && ch.line !== "all") {
        return false;
      }
      if (SEARCH_Q) {
        const blob = (ch.title + " " + (ch.paragraphs || []).join(" ") + " " + (ch.breakthrough || "")).toLowerCase();
        return blob.includes(SEARCH_Q);
      }
      return true;
    });

    const stats = m.heroMetrics || [
      { num: String(m.generations || "15"), lbl: "generations" },
      { num: String((DB.people || []).length), lbl: "people on the tree" },
      { num: String((DB.sources || []).length), lbl: "primary records" },
      { num: String((DB.sources || []).filter((s) => s.image).length), lbl: "original scans" },
      { num: String((DB.places || []).length), lbl: "mapped homelands" }
    ];

    root.innerHTML = `
      <div class="story-hero">
        <p class="kicker">${esc(m.heroKicker || "A chronological family chronicle")}</p>
        <h2>${esc(m.heroTitle || m.title)}</h2>
        <p>${esc(m.heroLead || m.subtitle)}</p>
        ${factsRow(stats)}
        <p class="hero-actions">
          <button class="text-btn" id="hero-go-tree">Explore the family tree</button>
          <button class="text-btn" id="hero-go-map">Open the migration map</button>
          <button class="text-btn" id="hero-go-vault">Browse the document vault</button>
        </p>
      </div>

      <div class="filter-bar">
        <div class="choices">
          <span class="choices-label">Line</span>
          <button class="choice ${ACTIVE_LINE === "all" ? "active" : ""}" data-line="all">All lines (full story)</button>
          ${lines.map((l) => `<button class="choice ${ACTIVE_LINE === l.id ? "active" : ""}" data-line="${esc(l.id)}">${esc(l.label)}</button>`).join("")}
        </div>
        <div class="choices">
          <span class="choices-label">Jump to</span>
          ${(DB.chapters || []).map((ch) => `<a class="choice" href="#${esc(ch.id)}">${esc(ch.shortLabel || ch.num)}</a>`).join("")}
        </div>
      </div>

      ${chapters.length ? "" : `<p class="muted">No chapter matches. Clear the search or choose all lines.</p>`}
      ${chapters.map((ch) => `
        <article class="chapter-card" id="${esc(ch.id)}">
          <div class="chapter-side">
            <p class="kicker">${esc(ch.num)}</p>
            <p class="chapter-years">${esc(ch.years)}</p>
            ${statusBadge(ch.status || "documented")}
          </div>
          <div class="chapter-body">
            <h3>${esc(ch.title)}</h3>
            <div class="chapter-prose">
              ${(ch.paragraphs || []).map((p) => `<p>${formatProseWithLinks(p)}</p>`).join("")}
            </div>
            ${ch.breakthrough ? `
              <aside class="breakthrough-box">
                <div class="bt-kicker">Archival breakthrough</div>
                <p>${formatProseWithLinks(ch.breakthrough)}</p>
              </aside>
            ` : ""}
            ${(ch.peopleIds && ch.peopleIds.length) ? `
              <div class="key-people-strip">
                ${ch.peopleIds.map((pid) => {
                  const p = getPerson(pid);
                  if (!p) return "";
                  return `<button class="person-chip" data-open-person="${esc(pid)}">${esc(p.name)} <span class="dates">(${esc(p.years || "")})</span></button>`;
                }).join("")}
              </div>
            ` : ""}
          </div>
        </article>
      `).join("")}
    `;

    $("#hero-go-tree", root)?.addEventListener("click", () => switchTab("tree"));
    $("#hero-go-map", root)?.addEventListener("click", () => switchTab("map"));
    $("#hero-go-vault", root)?.addEventListener("click", () => switchTab("vault"));
    $$("[data-line]", root).forEach((b) => {
      b.addEventListener("click", () => {
        ACTIVE_LINE = b.dataset.line;
        renderStory();
      });
    });
    attachDynamicTriggers(root);
  }

  /* ===================== 2. MAP & ANCESTRAL HOUSES ===================== */
  function renderMapHouses() {
    const root = $("#panel-map");
    const m = DB.meta || {};
    const houses = DB.houses || [];
    root.innerHTML = `
      <h2 class="section-title">Geographic migration and ancestral homelands</h2>
      <p class="section-lead">Select any marker to read the family's documented presence there. Zoom in close for street detail.</p>
      <div id="archive-map" class="map-frame"></div>

      <div class="houses-grid">
        ${houses.map((h) => `
          <div class="house-card">
            <p class="kicker">${esc(h.kicker)}</p>
            <h4>${esc(h.name)}</h4>
            <p>${esc(h.summary)}</p>
            <p class="house-deepest">Deepest ancestor: <strong>${esc(h.deepest)}</strong></p>
          </div>
        `).join("")}
      </div>

      ${factsRow([
        { num: String(m.generations || "15"), lbl: "generations mapped" },
        { num: String((DB.people || []).length), lbl: "people on the tree" },
        { num: String((DB.sources || []).length), lbl: "primary sources" },
        { num: String(houses.length), lbl: "ancestral houses" },
        { num: String((DB.places || []).length), lbl: "key cities and sites" },
        { num: String(m.earliestYear || "1546"), lbl: "earliest primary act" }
      ])}
    `;
  }

  function initLeafletMap() {
    const el = document.getElementById("archive-map");
    if (!el || typeof L === "undefined" || !window.ArchiveBasemap) return;
    if (LEAFLET_MAP) {
      LEAFLET_MAP.invalidateSize();
      return;
    }
    const places = DB.places || [];
    LEAFLET_MAP = ArchiveBasemap.create("archive-map", { maxZoom: 16, detailTiles: true, detailFrom: 9, scrollWheelZoom: false });

    const coords = [];
    places.forEach((pl) => {
      coords.push([pl.lat, pl.lng]);
      const marker = L.marker([pl.lat, pl.lng], {
        title: pl.name, alt: pl.name, riseOnHover: true,
        icon: L.divIcon({
          className: "pin-wrap",
          iconSize: [0, 0],
          html: `<span class="pin pin-p" style="--d:14px"></span><span class="lab lab-${esc(pl.lab || "e")}${pl.minor ? " lab-minor" : ""}" style="--d:14px">${esc(pl.short || pl.name)}</span>`
        })
      }).addTo(LEAFLET_MAP);
      marker.bindPopup(`
        <p class="map-pop-era">${esc(pl.era || "")}</p>
        <p class="map-pop-name">${esc(pl.name)}</p>
        <p class="map-pop-desc">${esc(pl.desc || "")}</p>
      `, { maxWidth: 280 });
    });

    if (coords.length > 1) {
      LEAFLET_MAP.fitBounds(coords, { padding: [48, 48], maxZoom: 7 });
    } else if (coords.length === 1) {
      LEAFLET_MAP.setView(coords[0], 6);
    }
  }

  /* ===================== 3. INTERACTIVE FAMILY TREE ===================== */
  function renderTree() {
    const root = $("#panel-tree");
    const lines = DB.lines || [];
    const people = (DB.people || []).filter((p) => {
      if (p.treeOnly && (TREE_MODE === "cards" || ACTIVE_LINE !== "all")) return false;
      if (ACTIVE_LINE !== "all" && p.line && p.line !== ACTIVE_LINE) return false;
      if (SEARCH_Q) {
        const blob = (p.name + " " + (p.years || "") + " " + (p.birthPlace || "") + " " + (p.summary || "") + " " + (p.shortBio || "")).toLowerCase();
        return blob.includes(SEARCH_Q);
      }
      return true;
    });

    root.innerHTML = `
      <div class="tree-toolbar">
        <div class="choices">
          <span class="choices-label">View</span>
          <button class="choice ${TREE_MODE === "literal" ? "active" : ""}" data-tmode="literal">Tree</button>
          <button class="choice ${TREE_MODE === "horizontal" ? "active" : ""}" data-tmode="horizontal">Horizontal pedigree</button>
          <button class="choice ${TREE_MODE === "cards" ? "active" : ""}" data-tmode="cards">By generation</button>
        </div>
        <div class="choices">
          <span class="choices-label">Line</span>
          <button class="choice ${ACTIVE_LINE === "all" ? "active" : ""}" data-tline="all">All lines</button>
          ${lines.map((l) => `<button class="choice ${ACTIVE_LINE === l.id ? "active" : ""}" data-tline="${esc(l.id)}">${esc(l.short || l.label)}</button>`).join("")}
        </div>
      </div>

      <div class="tree-legend">
        <span><i class="legend-line"></i>Link proved by a primary record</span>
        <span><i class="legend-line dotted"></i>Probable or open link</span>
        ${statusBadge("documented")}
        ${statusBadge("probable")}
        ${statusBadge("open")}
      </div>

      <div id="tree-content"></div>
    `;

    $$("[data-tmode]", root).forEach((b) =>
      b.addEventListener("click", () => {
        TREE_MODE = b.dataset.tmode;
        renderTree();
      })
    );
    $$("[data-tline]", root).forEach((b) =>
      b.addEventListener("click", () => {
        ACTIVE_LINE = b.dataset.tline;
        renderTree();
      })
    );

    if (!people.length) {
      $("#tree-content", root).innerHTML = `<p class="muted">No one matches. Clear the search or choose all lines.</p>`;
    } else if (TREE_MODE === "cards") {
      renderGenerationCards($("#tree-content", root), people);
    } else {
      renderVisualTree($("#tree-content", root), people, TREE_MODE === "horizontal");
    }
  }

  function renderGenerationCards(container, people) {
    const byGen = new Map();
    people.forEach((p) => {
      const g = p.gen ?? 0;
      if (!byGen.has(g)) byGen.set(g, []);
      byGen.get(g).push(p);
    });
    const sortedGens = Array.from(byGen.keys()).sort((a, b) => b - a);
    container.innerHTML = sortedGens
      .map((g) => {
        const list = byGen.get(g);
        const label = list[0]?.genLabel || `Generation ${g}`;
        return `
          <section class="gen-section">
            <div class="gen-section-header">
              <h3>${esc(label)}</h3>
              <span class="gen-count">${list.length} ${list.length === 1 ? "person" : "people"}</span>
            </div>
            <div class="gen-cards-grid">
              ${list
                .map(
                  (p) => `
                <div class="person-card" data-open-person="${esc(p.id)}" role="button" tabindex="0">
                  <div class="person-card-top">
                    <span class="tag">${esc(p.relation || p.genLabel || "")}</span>
                    ${statusBadge(p.status)}
                  </div>
                  <h4>${esc(p.name)}</h4>
                  <div class="pc-meta">${esc(p.years || "")}${p.birthPlace ? " · " + esc(p.birthPlace) : ""}</div>
                  <p class="pc-bio">${esc(p.shortBio || p.summary || "")}</p>
                </div>
              `
                )
                .join("")}
            </div>
          </section>
        `;
      })
      .join("");
    attachDynamicTriggers(container);
  }

  function renderVisualTree(container, people, isHorizontal) {
    const NODE_W = 242;
    const NODE_H = 140;
    const GAP_X = isHorizontal ? 76 : 26;
    const GAP_Y = isHorizontal ? 24 : 58;

    const byGen = new Map();
    people.forEach((p) => {
      const g = p.gen ?? 1;
      if (!byGen.has(g)) byGen.set(g, []);
      byGen.get(g).push(p);
    });
    // Vertical: oldest at top (highest gen number), youngest at bottom (gen 1)
    // Horizontal: youngest at left (gen 1), oldest at right (highest gen)
    const gens = Array.from(byGen.keys()).sort((a, b) => (isHorizontal ? a - b : b - a));
    const maxRowCount = Math.max(1, ...gens.map((g) => byGen.get(g).length));

    const pos = new Map();
    let totalW = 0;
    let totalH = 0;

    if (!isHorizontal) {
      totalW = Math.max(960, maxRowCount * (NODE_W + GAP_X) + 80);
      totalH = gens.length * (NODE_H + GAP_Y) + 80;
      gens.forEach((g, rIdx) => {
        const row = byGen.get(g);
        const rowW = row.length * NODE_W + (row.length - 1) * GAP_X;
        const startX = (totalW - rowW) / 2;
        const y = 40 + rIdx * (NODE_H + GAP_Y);
        row.forEach((p, cIdx) => {
          pos.set(p.id, { x: startX + cIdx * (NODE_W + GAP_X), y });
        });
      });
    } else {
      totalW = gens.length * (NODE_W + GAP_X) + 80;
      totalH = Math.max(680, maxRowCount * (NODE_H + GAP_Y) + 80);
      gens.forEach((g, cIdx) => {
        const col = byGen.get(g);
        const colH = col.length * NODE_H + (col.length - 1) * GAP_Y;
        const startY = (totalH - colH) / 2;
        const x = 40 + cIdx * (NODE_W + GAP_X);
        col.forEach((p, rIdx) => {
          pos.set(p.id, { x, y: startY + rIdx * (NODE_H + GAP_Y) });
        });
      });
    }

    // Edges parent -> child. Solid: proved by a primary record. Dotted: probable or open.
    const edges = [];
    people.forEach((p) => {
      const childPos = pos.get(p.id);
      if (!childPos) return;
      (p.parents || []).forEach((pid) => {
        const parentPos = pos.get(pid);
        if (!parentPos) return;
        const cls = p.parentEdgeDashed ? ' class="dotted"' : "";
        if (!isHorizontal) {
          const x1 = parentPos.x + NODE_W / 2;
          const y1 = parentPos.y + NODE_H;
          const x2 = childPos.x + NODE_W / 2;
          const y2 = childPos.y;
          const midY = (y1 + y2) / 2;
          edges.push(`<path${cls} d="M${x1},${y1} C${x1},${midY} ${x2},${midY} ${x2},${y2}" />`);
        } else {
          const x1 = childPos.x + NODE_W;
          const y1 = childPos.y + NODE_H / 2;
          const x2 = parentPos.x;
          const y2 = parentPos.y + NODE_H / 2;
          const midX = (x1 + x2) / 2;
          edges.push(`<path${cls} d="M${x1},${y1} C${midX},${y1} ${midX},${y2} ${x2},${y2}" />`);
        }
      });
    });

    container.innerHTML = `
      <div class="tree-viewport-wrap" id="tree-wrap">
        <div class="tree-viewport-bar">
          <span>Drag to pan, pinch or scroll to zoom, select a card to open its biography</span>
          <div class="tree-zoom-controls">
            <button id="tz-out" aria-label="Zoom out">&minus;</button>
            <span id="tz-pct">72%</span>
            <button id="tz-in" aria-label="Zoom in">+</button>
            <button id="tz-fit">Fit all</button>
            <button id="tz-full">Full page</button>
          </div>
        </div>
        <div class="tree-canvas-viewport" id="tree-viewport">
          <div class="tree-stage" id="tree-stage" style="width:${totalW}px; height:${totalH}px;">
            <svg class="tree-svg" width="${totalW}" height="${totalH}">${edges.join("")}</svg>
            ${people
              .map((p) => {
                const pt = pos.get(p.id);
                if (!pt) return "";
                const stClass = "status-" + statusKind(p.status);
                const direct = /direct/i.test(p.relation || "") || /self/i.test(p.relation || "") ? " is-direct" : "";
                return `
                  <div class="tree-node ${stClass}${direct}" ${p.treeOnly ? "" : `data-open-person="${esc(p.id)}"`} style="${p.treeOnly ? "cursor:default;" : ""}left:${pt.x}px; top:${pt.y}px; height:${NODE_H}px;">
                    <div class="tn-gen">Gen ${esc(p.gen)} · ${esc(p.relation || "")}</div>
                    <div class="tn-name">${esc(p.name)}</div>
                    <div class="tn-dates">${esc(p.years || "")}</div>
                    <div class="tn-place">${esc(p.birthPlace || "")}</div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      </div>
    `;

    TREE_STATE.width = totalW;
    TREE_STATE.height = totalH;
    setupTreePanZoom();
    fitTreeToViewport(true);
    attachDynamicTriggers(container);
  }

  function applyTreeTransform() {
    const stage = $("#tree-stage");
    if (!stage) return;
    stage.style.transform = `translate(${TREE_STATE.tx}px, ${TREE_STATE.ty}px) scale(${TREE_STATE.scale})`;
    const pct = $("#tz-pct");
    if (pct) pct.textContent = Math.round(TREE_STATE.scale * 100) + "%";
  }

  function fitTreeToViewport(readable) {
    const vp = $("#tree-viewport");
    if (!vp) return;
    const vw = vp.clientWidth || 1000;
    const vh = vp.clientHeight || 660;
    const fit = Math.min(1.0, Math.max(0.12, Math.min((vw - 40) / TREE_STATE.width, (vh - 40) / TREE_STATE.height)));
    // On first view keep the cards legible and start at the head of the tree.
    const s = readable === true ? Math.max(fit, vw < 700 ? 0.42 : 0.55) : fit;
    TREE_STATE.scale = s;
    TREE_STATE.tx = (vw - TREE_STATE.width * s) / 2;
    TREE_STATE.ty = readable === true && s > fit ? 14 : Math.max(16, (vh - TREE_STATE.height * s) / 2);
    applyTreeTransform();
  }

  function zoomTreeAt(factor, cx, cy) {
    const old = TREE_STATE.scale;
    const next = Math.min(1.8, Math.max(0.16, old * factor));
    if (next === old) return;
    TREE_STATE.tx = cx - (cx - TREE_STATE.tx) * (next / old);
    TREE_STATE.ty = cy - (cy - TREE_STATE.ty) * (next / old);
    TREE_STATE.scale = next;
    applyTreeTransform();
  }

  function setupTreePanZoom() {
    const vp = $("#tree-viewport");
    if (!vp) return;
    const pointers = new Map();
    let moved = 0;
    let lastDist = 0;

    const local = (e) => {
      const r = vp.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    vp.addEventListener("pointerdown", (e) => {
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 1) moved = 0;
      lastDist = 0;
    });
    vp.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId);
      const cur = local(e);
      pointers.set(e.pointerId, cur);
      if (pointers.size === 1) {
        const dx = cur.x - prev.x, dy = cur.y - prev.y;
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) {
          if (!vp.hasPointerCapture(e.pointerId)) vp.setPointerCapture(e.pointerId);
          TREE_STATE.tx += dx;
          TREE_STATE.ty += dy;
          applyTreeTransform();
        }
      } else if (pointers.size === 2) {
        const [a, b] = Array.from(pointers.values());
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastDist) zoomTreeAt(dist / lastDist, (a.x + b.x) / 2, (a.y + b.y) / 2);
        lastDist = dist;
        moved = 99;
      }
    });
    const end = (e) => {
      pointers.delete(e.pointerId);
      lastDist = 0;
    };
    vp.addEventListener("pointerup", end);
    vp.addEventListener("pointercancel", end);
    // A drag must not open the card it started on.
    vp.addEventListener("click", (e) => {
      if (moved > 6) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    vp.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = local(e);
      zoomTreeAt(e.deltaY < 0 ? 1.1 : 0.9, p.x, p.y);
    }, { passive: false });

    const centre = () => ({ x: vp.clientWidth / 2, y: vp.clientHeight / 2 });
    $("#tz-in")?.addEventListener("click", () => { const c = centre(); zoomTreeAt(1.18, c.x, c.y); });
    $("#tz-out")?.addEventListener("click", () => { const c = centre(); zoomTreeAt(1 / 1.18, c.x, c.y); });
    $("#tz-fit")?.addEventListener("click", () => fitTreeToViewport(false));
    $("#tz-full")?.addEventListener("click", () => {
      $("#tree-wrap")?.classList.toggle("fullscreen");
      setTimeout(() => fitTreeToViewport(false), 60);
    });
  }

  /* ===================== 4. PERSON BIOGRAPHY PAGE ===================== */
  function openPersonPage(id, pushHash = true) {
    const p = getPerson(id);
    if (p?.treeOnly) { switchTab("tree", true); return; }
    if (!p) return;
    if (pushHash) history.pushState(null, "", "#person/" + encodeURIComponent(id));
    $$(".tab-panel").forEach((el) => el.classList.remove("active"));
    $$(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === "tree"));
    const panel = $("#person-detail-panel");
    panel.classList.add("active");

    const sources = (p.sourceIds || []).map(getSource).filter(Boolean);
    const parents = (p.parents || []).map(getPerson).filter((x) => x && !x.treeOnly);
    const spouses = (p.spouses || []).map(getPerson).filter((x) => x && !x.treeOnly);
    const children = (DB.people || []).filter((c) => !c.treeOnly && (c.parents || []).includes(p.id));
    const fn = (x, rel) => `<div class="fn-card" data-open-person="${esc(x.id)}" role="button" tabindex="0"><div class="fn-rel">${rel}</div><div class="fn-name">${esc(x.name)}</div><div class="fn-dates">${esc(x.years || "")}</div></div>`;

    panel.innerHTML = `
      <div class="person-page-bar">
        <div>
          <button class="text-btn" id="pp-back">&larr; Back to the family tree</button>
          <span class="tag">${esc(p.lineLabel || p.genLabel || "")}</span>
        </div>
        <div>
          <button class="text-btn" id="pp-copy">Copy link to this person</button>
        </div>
      </div>

      <div class="person-hero">
        <div class="person-hero-top">
          <p class="kicker">Generation ${esc(p.gen)} · ${esc(p.relation || "")}</p>
          ${statusBadge(p.status)}
        </div>
        <h2>${esc(p.name)}</h2>
        ${p.epithet ? `<p class="ph-subtitle">${esc(p.epithet)}</p>` : ""}
        ${p.aka ? `<div class="ph-aka">Also recorded as: ${esc(p.aka)}</div>` : ""}
        <div class="vital-grid">
          <div class="vital-box">
            <p class="vb-lbl">Born</p>
            <p class="vb-val">${esc(p.born || "Not recorded")}</p>
          </div>
          <div class="vital-box">
            <p class="vb-lbl">Died</p>
            <p class="vb-val">${esc(p.died || (p.living ? "Living" : "Not recorded"))}</p>
          </div>
          <div class="vital-box">
            <p class="vb-lbl">Burial or key location</p>
            <p class="vb-val">${esc(p.burial || p.birthPlace || "See archival notes")}</p>
          </div>
        </div>
      </div>

      ${(p.roles && p.roles.length) ? `
        <div class="roles-strip">
          <p class="rs-lbl">Professions and roles</p>
          <ul>${p.roles.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
        </div>
      ` : ""}

      <div class="person-layout">
        <div>
          <div class="panel-card">
            <h3>Life story and archival narrative</h3>
            <div class="chapter-prose">
              ${(p.biography || [p.summary || ""]).map((para) => `<p>${formatProseWithLinks(para)}</p>`).join("")}
            </div>
          </div>

          ${(p.facts && p.facts.length) ? `
            <div class="panel-card">
              <h3>Archival fact sheet</h3>
              <table class="fact-table">
                <tbody>
                  ${p.facts.map((f) => `<tr><th>${esc(f.label)}</th><td>${formatProseWithLinks(f.value)}</td></tr>`).join("")}
                </tbody>
              </table>
            </div>
          ` : ""}

          <div class="panel-card">
            <h3>Immediate family</h3>
            <div class="family-net-grid">
              ${parents.map((x) => fn(x, "Parent")).join("")}
              ${spouses.map((x) => fn(x, "Spouse")).join("")}
              ${children.map((x) => fn(x, "Child")).join("")}
              ${(!parents.length && !spouses.length && !children.length) ? '<p class="muted">No linked relatives in this view yet.</p>' : ""}
            </div>
          </div>
        </div>

        <aside>
          <div class="panel-card">
            <h3>Primary sources and references (${sources.length})</h3>
            ${sources.length ? sources.map((s) => `
              <div class="source-card ${s.image ? "compact" : "no-image"}" data-open-source="${esc(s.id)}" role="button" tabindex="0">
                ${s.image ? `<div class="source-thumb-wrap">${picture(s.image, "source-thumb", "", { thumb: true })}</div>` : ""}
                <div class="source-body">
                  <div class="source-meta">${esc(s.id)} · ${esc(s.date || "")}</div>
                  <h4>${esc(s.title)}</h4>
                  <p>${esc(s.summary || "")}</p>
                </div>
              </div>
            `).join("") : '<p class="muted">Linked via family dossier and cross-referenced parish registers.</p>'}
          </div>
        </aside>
      </div>
    `;

    $("#pp-back", panel).addEventListener("click", () => { history.pushState(null, "", "#tree"); switchTab("tree", true); });
    $("#pp-copy", panel).addEventListener("click", () => {
      navigator.clipboard?.writeText(location.href);
      $("#pp-copy", panel).textContent = "Link copied";
      setTimeout(() => { const b = $("#pp-copy", panel); if (b) b.textContent = "Copy link to this person"; }, 1800);
    });
    attachDynamicTriggers(panel);
    centreActiveTab();
    settleScroll(true);
  }

  /* ===================== 5. TIMELINE ===================== */
  function renderTimeline() {
    const root = $("#panel-timeline");
    const eras = Array.from(new Set((DB.timeline || []).map((e) => e.era).filter(Boolean)));
    const items = (DB.timeline || []).filter((e) => {
      if (TL_ERA !== "all" && e.era !== TL_ERA) return false;
      if (SEARCH_Q) {
        const blob = (e.date + " " + e.title + " " + e.desc).toLowerCase();
        return blob.includes(SEARCH_Q);
      }
      return true;
    });

    root.innerHTML = `
      <div class="filter-bar">
        <div class="choices">
          <span class="choices-label">Era</span>
          <button class="choice ${TL_ERA === "all" ? "active" : ""}" data-era="all">All eras (${(DB.timeline || []).length})</button>
          ${eras.map((er) => `<button class="choice ${TL_ERA === er ? "active" : ""}" data-era="${esc(er)}">${esc(er)}</button>`).join("")}
        </div>
      </div>
      <div class="timeline-list">
        ${items.length ? "" : `<p class="muted">No event matches. Clear the search or choose all eras.</p>`}
        ${items.map((e) => `
          <div class="tl-item">
            <div>
              <p class="tl-date">${esc(e.date)}</p>
              <p class="tl-place">${esc(e.place || "")}</p>
            </div>
            <div>
              <h4>${esc(e.title)}</h4>
              <p>${formatProseWithLinks(e.desc)}</p>
              <div class="tl-links">
                ${(e.peopleIds || []).map((pid) => {
                  const p = getPerson(pid);
                  return p ? `<button class="person-chip" data-open-person="${esc(pid)}">${esc(p.name)}</button>` : "";
                }).join("")}
                ${(e.sourceIds || []).map((sid) => {
                  const s = getSource(sid);
                  return s ? `<button class="person-chip" data-open-source="${esc(sid)}">Source ${esc(sid)}</button>` : "";
                }).join("")}
              </div>
            </div>
          </div>
        `).join("")}
      </div>
    `;
    $$("[data-era]", root).forEach((b) =>
      b.addEventListener("click", () => {
        TL_ERA = b.dataset.era;
        renderTimeline();
      })
    );
    attachDynamicTriggers(root);
  }

  /* ===================== 6. DOCUMENT VAULT & MODAL ===================== */
  function renderVault() {
    const root = $("#panel-vault");
    const cats = Array.from(new Set((DB.sources || []).map((s) => s.category).filter(Boolean)));
    const list = (DB.sources || []).filter((s) => {
      if (DOC_CAT !== "all" && s.category !== DOC_CAT) return false;
      if (SEARCH_Q) {
        const blob = (s.id + " " + s.title + " " + (s.summary || "") + " " + (s.transcription || "") + " " + (s.archive || "")).toLowerCase();
        return blob.includes(SEARCH_Q);
      }
      return true;
    });

    root.innerHTML = `
      <div class="filter-bar">
        <div class="choices">
          <span class="choices-label">Records</span>
          <button class="choice ${DOC_CAT === "all" ? "active" : ""}" data-cat="all">All records (${(DB.sources || []).length})</button>
          ${cats.map((c) => `<button class="choice ${DOC_CAT === c ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}
        </div>
      </div>
      ${list.length ? "" : `<p class="muted">No record matches. Clear the search or choose all records.</p>`}
      <div class="sources-grid">
        ${list.map((s) => `
          <div class="source-card ${s.image ? "" : "no-image"}" data-open-source="${esc(s.id)}" role="button" tabindex="0">
            ${s.image ? `<div class="source-thumb-wrap">${picture(s.image, "source-thumb", "", { thumb: true })}</div>` : ""}
            <div class="source-body">
              <div class="source-meta">${esc(s.id)} · ${esc(s.date || "")} · ${esc(s.category || "")}</div>
              <h4>${esc(s.title)}</h4>
              <p>${esc(s.summary || "")}</p>
              <p class="source-archive">${esc(s.archive || "")}</p>
            </div>
          </div>
        `).join("")}
      </div>
    `;
    $$("[data-cat]", root).forEach((b) =>
      b.addEventListener("click", () => {
        DOC_CAT = b.dataset.cat;
        renderVault();
      })
    );
    attachDynamicTriggers(root);
  }

  function openSourceModal(id) {
    const s = getSource(id);
    if (!s) return;
    const modal = $("#doc-modal");
    $("#doc-modal-kicker").textContent = `${s.id} · ${s.date || ""} · ${s.category || ""}`;
    $("#doc-modal-title").textContent = s.title;
    $("#doc-modal-body").innerHTML = `
      ${s.image ? picture(s.image, "modal-scan-img", s.title, { eager: true }) : ""}
      <table class="fact-table">
        <tbody>
          <tr><th>Repository and shelfmark</th><td>${esc(s.archive || "Primary Archive")}</td></tr>
          <tr><th>Date</th><td>${esc(s.date || "")}</td></tr>
          <tr><th>Evidence level</th><td>${statusBadge(s.status || "documented")}</td></tr>
        </tbody>
      </table>
      <h4>Archival summary</h4>
      <p>${esc(s.summary || "")}</p>
      ${s.transcription ? `
        <h4>Transcription and key extract</h4>
        <div class="transcription-box">${esc(s.transcription)}</div>
      ` : ""}
    `;
    ArchiveMedia.hydrate(modal);
    modal.classList.add("open");
    modal.scrollTop = 0;
  }

  function closeSourceModal() {
    const modal = $("#doc-modal");
    if (!modal.classList.contains("open")) return;
    modal.classList.remove("open");
    if (location.hash.startsWith("#source/")) history.replaceState(null, "", "#vault");
  }

  /* ===================== 7. NOTABLE FIGURES & RESEARCH LEDGER ===================== */
  function renderEssays() {
    const root = $("#panel-essays");
    const list = (DB.essays || []).filter((es) => {
      if (!SEARCH_Q) return true;
      return (es.title + " " + (es.paragraphs || []).join(" ")).toLowerCase().includes(SEARCH_Q);
    });
    root.innerHTML = (list.length ? "" : `<p class="muted">No essay matches. Clear the search to see them all.</p>`) + list.map((es) => `
      <article class="chapter-card">
        <div class="chapter-side">
          <p class="kicker">${esc(es.kicker || "Notable profile")}</p>
          ${statusBadge(es.status || "documented")}
        </div>
        <div class="chapter-body">
          <h3>${esc(es.title)}</h3>
          <div class="chapter-prose">
            ${(es.paragraphs || []).map((p) => `<p>${formatProseWithLinks(p)}</p>`).join("")}
          </div>
        </div>
      </article>
    `).join("");
    attachDynamicTriggers(root);
  }

  function renderLedger() {
    const root = $("#panel-ledger");
    const rows = DB.ledger || [];
    root.innerHTML = `
      <h2 class="section-title">Research ledger and open leads</h2>
      <p class="section-lead">Tracked archival leads, verified negative checks, and active repository orders, so that research never duplicates work.</p>
      <table class="ledger-table">
        <thead>
          <tr>
            <th style="width:6rem;">Priority</th>
            <th style="width:30%;">Target or question</th>
            <th>Repository and exact shelfmarks</th>
            <th style="width:18%;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td><span class="prio ${r.priority === "P1" ? "prio-p1" : r.priority === "DONE" ? "prio-done" : ""}">${esc(r.priority)}</span></td>
              <td><strong>${esc(r.target)}</strong></td>
              <td>${esc(r.detail)}</td>
              <td><span class="ledger-status">${esc(r.status)}</span></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
  }

  document.addEventListener("DOMContentLoaded", init);
})();
