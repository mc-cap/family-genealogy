/* Family hub: encrypted gate, then the exhibition (atlas, parallel lives, the ink, alliances, objects).
   Every word and every fact shown after unlock comes from the encrypted payload; this file holds no content. */
(() => {
  const GLOBAL_PW_KEY = "cassard_archive_global_pw";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isNarrow = () => window.matchMedia("(max-width: 899px)").matches;

  /* ===================== AES-256-GCM envelope ===================== */
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function decryptPortal(envelope, password) {
    const enc = new TextEncoder();
    const iter = envelope.iter || 200000;
    for (const slot of envelope.slots || []) {
      try {
        const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveKey"]);
        const kek = await crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: b64ToBytes(slot.salt), iterations: iter, hash: "SHA-256" },
          baseKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
        );
        const rawDek = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(slot.iv) }, kek, b64ToBytes(slot.wdek));
        const dek = await crypto.subtle.importKey("raw", rawDek, { name: "AES-GCM" }, false, ["decrypt"]);
        const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(envelope.iv) }, dek, b64ToBytes(envelope.ct));
        return JSON.parse(new TextDecoder().decode(plainBuf));
      } catch (_) { /* try the next slot */ }
    }
    throw new Error("Invalid password");
  }

  /* ===================== Shell ===================== */
  let D = null;
  const personName = {};

  function personLink(id) {
    const p = personName[id];
    if (!p) return "";
    return `<a class="who" href="${esc(D.sides[p.s === "both" ? "p" : p.s].base)}#person/${encodeURIComponent(id)}">${esc(p.n)}</a>`;
  }

  function roomHead(title, intro) {
    const paras = Array.isArray(intro) ? intro : [intro];
    return `<div class="room-head"><h2>${esc(title)}</h2>${paras.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
  }

  function renderPortal(data) {
    D = data;
    document.title = D.title || "Private Family Archive";
    if (window.ArchiveMedia) ArchiveMedia.setKey(D.media && D.media.key);
    D.atlas.people.forEach((p) => { personName[p.id] = p; });

    $("#portal-gate").classList.add("hidden");
    const shell = $("#portal-shell");
    shell.innerHTML = `
      <header class="hub-bar">
        <a class="wordmark" href="#top">${esc(D.brand)}</a>
        <nav class="hub-nav" aria-label="Sections">
          ${D.ui.nav.map(([id, label]) => `<a href="#${esc(id)}">${esc(label)}</a>`).join("")}
        </nav>
        <button class="lock-btn" id="portal-lock-btn" type="button">${esc(D.ui.lock)}</button>
      </header>
      <main id="top">
        <section class="title-page">
          <p class="title-over">${esc(D.hero.over)}</p>
          <h1>${D.hero.title.split(" · ").map((w, i, all) => `<span class="nb">${esc(w)}${i < all.length - 1 ? " ·" : ""}</span>`).join(" ")}</h1>
          <p class="title-lead">${esc(D.hero.lead)}</p>
          <dl class="facts">
            ${D.hero.facts.map(([n, l]) => `<div><dt>${esc(n)}</dt><dd>${esc(l)}</dd></div>`).join("")}
          </dl>
        </section>
        <section class="room room-atlas" id="atlas"></section>
        <section class="room" id="parallel"></section>
        <section class="room" id="ink"></section>
        <section class="room" id="alliances"></section>
        <section class="room" id="objects"></section>
        <section class="room" id="archives"></section>
      </main>
      <footer class="site-footer">${D.footer.map((f) => `<span>${esc(f)}</span>`).join("")}</footer>
      <dialog class="lightbox" id="lightbox"></dialog>
    `;
    shell.style.display = "block";

    $("#portal-lock-btn").addEventListener("click", () => {
      localStorage.removeItem(GLOBAL_PW_KEY);
      location.reload();
    });

    renderAtlas();
    renderParallel();
    renderInk();
    renderAlliances();
    renderObjects();
    renderArchives();

    if (location.hash && location.hash.length > 1) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) setTimeout(() => target.scrollIntoView(), 120);
    }
  }

  /* ===================== 1. ATLAS ===================== */
  /* One or two map frames driven by a single year. The reader chooses how to look:
     both lines on one map, the two lines side by side, or either line alone; and at
     what scale: following the story, or with every place held in view. */
  const VIEW_KEY = "atlas_view";
  const VIEWS = ["together", "split", "p", "m"];
  const atlas = { panes: [], view: "together", whole: false, year: 1546, active: -1, playing: false, timer: null, tween: null, holdUntil: 0, placeSides: {}, firstYear: {}, colour: {} };

  const fill = (s, o) => String(s ?? "").replace(/\{(\w+)\}/g, (_, k) => (o[k] ?? ""));
  const atlasUi = () => D.ui.atlas || {};
  const viewSides = (v) => (v === "p" ? ["p"] : v === "m" ? ["m"] : ["p", "m"]);
  // The children of the two lines belong to both.
  const linesOf = (p) => (p.s === "both" ? ["p", "m"] : [p.s]);
  const stopAllowed = (s) => (atlas.view === "p" ? s.s !== "m" : atlas.view === "m" ? s.s !== "p" : true);
  const stopEls = () => $$(".atlas-stops .stop");
  const visibleStops = () => D.atlas.stops.map((s, i) => (stopAllowed(s) ? i : -1)).filter((i) => i >= 0);
  const paneHas = (pane, id) => { const s = atlas.placeSides[id]; return !s || pane.sides.some((x) => s.has(x)); };
  const paneOn = (pane) => !!pane.map && !pane.el.hidden;
  // The whole map: every place of these lines reached by the year shown, and never less than the historical core
  // (places first reached after the floor year join the frame only when their time comes).
  const wholeIds = (pane) => Object.keys(D.atlas.places).filter((id) => paneHas(pane, id) && (atlas.firstYear[id] ?? -Infinity) <= Math.max(atlas.year, D.atlas.wholeFloor ?? Infinity));
  const wholeSig = (pane) => "whole:" + wholeIds(pane).join("|");

  function renderAtlas() {
    const A = D.atlas, U = atlasUi();
    const root = $("#atlas");
    const span = A.max - A.min;

    // Which line each place belongs to: the people placed there, and the routes drawn to it.
    const tag = (id, s) => { (atlas.placeSides[id] = atlas.placeSides[id] || new Set()).add(s); };
    A.people.forEach((p) => p.t.forEach((t) => {
      linesOf(p).forEach((s) => tag(t[0], s));
      atlas.firstYear[t[0]] = Math.min(atlas.firstYear[t[0]] ?? Infinity, t[1]);
    }));
    ["p", "m"].forEach((s) => (A.routes[s] || []).forEach((r) => r.forEach((id) => tag(id, s))));
    let saved = null;
    try { saved = localStorage.getItem(VIEW_KEY); } catch (_) { /* private mode */ }
    if (VIEWS.includes(saved)) atlas.view = saved;

    const tab = (v, inner) => `<button type="button" class="view-tab view-tab-${v}" data-view="${v}" aria-pressed="${atlas.view === v}">${inner}</button>`;
    const pane = (k) => `
              <div class="pane pane-${k}"${k === "b" ? " hidden" : ""}>
                <div class="atlas-map" id="atlas-map${k === "b" ? "-b" : ""}" role="application" aria-label="${esc(A.title)}"></div>
                <p class="pane-cap" hidden></p>
                <p class="pane-empty" hidden></p>
                <ul class="pane-away" hidden></ul>
              </div>`;
    root.innerHTML = `
      ${roomHead(A.title, A.intro)}
      <div class="atlas-grid">
        <div class="atlas-stage" data-view="${atlas.view}">
          <div class="atlas-views" role="group" aria-label="${esc(U.show)}">
            ${tab("together", esc(U.together))}
            ${tab("split", esc(U.split))}
            ${tab("p", `<i class="key key-p"></i>${esc(U.p)}<b id="count-p"></b>`)}
            ${tab("m", `<i class="key key-m"></i>${esc(U.m)}<b id="count-m"></b>`)}
            <span class="view-note"><i class="key key-hollow"></i>${esc(D.ui.legend.hollow)}</span>
          </div>
          <div class="atlas-mapwrap">
            <div class="atlas-panes">${pane("a")}${pane("b")}
            </div>
            <output class="atlas-year" id="atlas-year" for="atlas-range" aria-live="off">${A.min}</output>
            <button type="button" class="whole-btn" id="atlas-whole" aria-pressed="false" title="${esc(U.wholeTitle)}">${esc(U.whole)}</button>
          </div>
          <div class="atlas-panel">
            <div class="atlas-scrub">
              <button class="play-btn" id="atlas-play" type="button" aria-pressed="false">${esc(D.ui.play)}</button>
              <div class="range-wrap">
                <input type="range" id="atlas-range" min="${A.min}" max="${A.max}" step="1" value="${A.min}" aria-label="${esc(D.ui.yearLabel)}" title="${esc(D.ui.scrub)}" />
                <div class="ticks" aria-hidden="true">
                  ${A.stops.map((s, i) => `<button type="button" tabindex="-1" class="tick tick-${esc(s.s)}" data-stop="${i}" style="left:${(((s.y - A.min) / span) * 100).toFixed(2)}%"><span>${s.y}</span></button>`).join("")}
                </div>
              </div>
            </div>
            <div class="atlas-anchors" aria-live="polite">
              <p class="anchor anchor-p" id="anchor-p"></p>
              <p class="anchor anchor-m" id="anchor-m"></p>
            </div>
          </div>
        </div>
        <ol class="atlas-stops">
          ${A.stops.map((s, i) => `
            <li class="stop stop-${esc(s.s)}" data-stop="${i}">
              <p class="stop-meta"><span class="stop-year">${s.y}</span><span class="stop-place">${esc(s.place)}</span></p>
              <h3>${esc(s.title)}</h3>
              ${s.text.map((t) => `<p>${esc(t)}</p>`).join("")}
              <p class="stop-links">${(s.links || []).map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join("")}</p>
            </li>`).join("")}
        </ol>
      </div>
    `;

    if (typeof L === "undefined" || !window.ArchiveBasemap) return;
    const cs = getComputedStyle(document.documentElement);
    atlas.colour = { p: cs.getPropertyValue("--cypress").trim() || "#2d4a3e", m: cs.getPropertyValue("--rust").trim() || "#8c4a32" };
    atlas.panes = $$(".pane", root).map((el) => ({
      el, mapEl: $(".atlas-map", el), cap: $(".pane-cap", el), empty: $(".pane-empty", el), away: $(".pane-away", el),
      map: null, sides: [], lines: [], ghosts: {}, notes: [], pins: {}, here: {}, hold: false, fitSig: null, fitTimer: null, awaySig: null, tidying: false, wheel: 0
    }));

    $$(".view-tab", root).forEach((b) => b.addEventListener("click", () => { if (b.dataset.view !== atlas.view) { stopPlay(); applyView(b.dataset.view); } }));
    $("#atlas-whole").addEventListener("click", () => { stopPlay(); setWhole(!atlas.whole); });
    atlas.panes.forEach((p) => p.away.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      stopPlay();
      if (b.dataset.more) { setWhole(true); return; }
      p.hold = true;
      fitPlaces(p, b.dataset.ids.split(","), true, "look");
    }));

    const range = $("#atlas-range");
    range.addEventListener("input", () => {
      stopPlay();
      cancelTween();
      setYear(+range.value);
      markStop(-1);
    });
    $$(".tick", root).forEach((t) => t.addEventListener("click", () => { stopPlay(); goToStop(+t.dataset.stop, true); }));
    $("#atlas-play").addEventListener("click", () => (atlas.playing ? stopPlay() : startPlay()));
    ["wheel", "touchstart", "keydown"].forEach((ev) => window.addEventListener(ev, () => { if (atlas.playing && !atlas.auto) stopPlay(); }, { passive: true }));

    let ticking = false;
    window.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; watchStops(); });
    }, { passive: true });
    let lastW = window.innerWidth, refit = null;
    window.addEventListener("resize", () => {
      atlas.panes.forEach((p) => { if (paneOn(p)) { p.map.invalidateSize(); queueTidy(p); } });
      if (window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      clearTimeout(refit);
      refit = setTimeout(() => { if (atlas.whole || atlas.view === "split") { atlas.panes.forEach((p) => { p.fitSig = null; }); frameAll(false); } }, 200);
    });

    atlas.active = visibleStops()[0];
    applyView(atlas.view, true);
  }

  function makeMap(pane) {
    const A = D.atlas;
    const map = ArchiveBasemap.create(pane.mapEl, { maxZoom: 12, minZoom: 1, seaLabels: A.seas, scrollWheelZoom: false, detailTiles: true, detailFrom: 9 });
    pane.map = map;
    const first = A.stops[0];
    map.setView([first.view[0], first.view[1]], stopZoom(first), { animate: false });
    // The reader's own pan or zoom holds this frame until the story moves on.
    pane.mapEl.addEventListener("pointerdown", () => { pane.hold = true; }, true);
    // A pinch on a trackpad (or the wheel with Ctrl or Cmd held) zooms; a plain scroll still reads down the page.
    pane.mapEl.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      pane.hold = true;
      pane.wheel += -e.deltaY * (e.deltaMode === 1 ? 0.12 : 0.012);
      const stepBy = Math.trunc(pane.wheel / 0.25) * 0.25;
      if (!stepBy) return;
      pane.wheel -= stepBy;
      map.setZoomAround(map.mouseEventToContainerPoint(e), map.getZoom() + Math.max(-1, Math.min(1, stepBy)), { animate: false });
    }, { passive: false });
    map.on("zoomend", () => { drawPins(pane); queueTidy(pane); });
    map.on("moveend", () => { queueTidy(pane); });
  }

  /* Give a frame its line or lines: routes, standing place labels, and a caption when it shows one line of two. */
  function dressPane(pane, sides) {
    const A = D.atlas, map = pane.map;
    pane.sides = sides;
    pane.lines.forEach((l) => map.removeLayer(l));
    Object.values(pane.ghosts).forEach((l) => map.removeLayer(l));
    pane.notes.forEach((l) => l && map.removeLayer(l));
    Object.values(pane.pins).forEach((e) => map.removeLayer(e.marker));
    pane.lines = []; pane.ghosts = {}; pane.notes = []; pane.pins = {}; pane.here = {};
    pane.fitSig = null; pane.awaySig = null; pane.hold = false;

    // Routes: quiet dashed arcs in each line's colour.
    sides.forEach((side) => {
      (A.routes[side] || []).forEach(([a, b]) => {
        const pa = A.places[a], pb = A.places[b];
        if (!pa || !pb) return;
        pane.lines.push(L.polyline(ArchiveBasemap.arc([pa.lat, pa.lng], [pb.lat, pb.lng]), {
          color: atlas.colour[side], weight: 1.1, opacity: 0.55, dashArray: "2 6", interactive: false
        }).addTo(map));
      });
    });

    // Faint standing labels for every place on these lines.
    Object.entries(A.places).forEach(([id, pl]) => {
      if (!paneHas(pane, id)) return;
      pane.ghosts[id] = L.marker([pl.lat, pl.lng], {
        keyboard: false, zIndexOffset: -500, title: pl.n, alt: pl.n,
        icon: L.divIcon({ className: "place-ghost", html: `<i></i><span class="lab lab-${esc(pl.lab || "e")}" data-lab="${esc(pl.lab || "e")}">${esc(pl.n)}</span>`, iconSize: [0, 0] })
      }).bindPopup(`<div class="pop">${placeHead(pl)}<p class="pop-note">${esc(D.ui.nobody)}</p></div>`, { maxWidth: 280, className: "atlas-popup" }).addTo(map);
    });

    const captioned = atlas.view === "split";
    pane.cap.hidden = !captioned;
    pane.cap.innerHTML = captioned ? `<i class="key key-${sides[0]}"></i>${esc(D.ui.legend[sides[0]])}` : "";
  }

  function applyView(view, initial) {
    const A = D.atlas;
    const before = initial ? null : visibleStops().join(",");
    atlas.view = view;
    try { localStorage.setItem(VIEW_KEY, view); } catch (_) { /* private mode */ }
    const stage = $(".atlas-stage");
    stage.dataset.view = view;
    $$(".view-tab", stage).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));

    const [a, b] = atlas.panes;
    const split = view === "split";
    b.el.hidden = !split;
    if (!a.map) makeMap(a);
    if (split && !b.map) makeMap(b);
    a.map.invalidateSize({ animate: false });
    if (split) b.map.invalidateSize({ animate: false });
    dressPane(a, split ? ["p"] : viewSides(view));
    if (split) dressPane(b, ["m"]);

    // When one line is read alone, the other line's stops step aside.
    const els = stopEls(), ticks = $$(".ticks .tick");
    A.stops.forEach((s, i) => { const ok = stopAllowed(s); els[i].hidden = !ok; ticks[i].hidden = !ok; });
    const vis = visibleStops();
    let idx = vis.includes(atlas.active) ? atlas.active : -1;
    if (idx < 0) {
      const earlier = vis.filter((i) => A.stops[i].y <= atlas.year);
      idx = earlier.length ? earlier[earlier.length - 1] : vis[0];
    }
    const moved = idx !== atlas.active;
    atlas.active = idx;
    markStop(idx);
    if (initial) setYear(A.stops[idx].y);
    else if (moved) tweenYear(A.stops[idx].y);
    else setYear(atlas.year);
    frameAll(false);
    // Hiding or restoring stops changes the length of the page: bring the current stop back under the reader's eye.
    if (!initial && before !== vis.join(",") && $(".atlas-grid").getBoundingClientRect().top < window.innerHeight * 0.5) {
      atlas.holdUntil = performance.now() + 600;
      goToStop(idx, false);
    }
  }

  function setWhole(on) {
    atlas.whole = on;
    const btn = $("#atlas-whole");
    if (btn) btn.setAttribute("aria-pressed", String(on));
    $(".atlas-stage").dataset.whole = on ? "1" : "0";
    atlas.panes.forEach((p) => { p.hold = false; p.fitSig = null; });
    frameAll(true);
  }

  function move(pane, centre, zoom, animate) {
    if (!animate || reduceMotion()) pane.map.setView(centre, zoom, { animate: false });
    else pane.map.flyTo(centre, zoom, { duration: 1.8, easeLinearity: 0.2 });
  }

  /* Bring a set of places into one frame, clear of the year and the controls. */
  function fitPlaces(pane, ids, animate, sig, maxZoom) {
    const A = D.atlas, map = pane.map;
    ids = ids.filter((id) => A.places[id]);
    if (!ids.length) return;
    pane.fitSig = sig;
    const pts = ids.map((id) => [A.places[id].lat, A.places[id].lng]);
    if (pts.length === 1) { move(pane, pts[0], sig === "look" ? 8 : 6.5, animate); return; }
    const size = map.getSize();
    const padX = Math.max(30, Math.min(100, size.x * 0.17));
    const year = $("#atlas-year");
    const yearH = year ? year.offsetHeight : 60;
    const top = atlas.view === "split" ? 62 : String(sig).startsWith("whole") && size.x >= 560 ? 48 : Math.min(size.y * 0.3, yearH * 0.8 + 14);
    // A narrow frame keeps its people clear of the zoom buttons as well.
    const opt = { paddingTopLeft: [padX, top], paddingBottomRight: [padX, size.x < 300 ? 98 : 52], maxZoom: maxZoom || (sig === "look" ? 10.5 : 7.5) };
    const bounds = L.latLngBounds(pts);
    if (!animate || reduceMotion()) map.fitBounds(bounds, Object.assign({ animate: false }, opt));
    else map.flyToBounds(bounds, Object.assign({ duration: 1.5, easeLinearity: 0.2 }, opt));
  }

  const occupiedSig = (pane) => { const ids = Object.keys(pane.here); return ids.length ? ids.sort().join("|") : "none"; };

  /* Side by side, each frame keeps its own people in view as the years pass. */
  function fitOccupied(pane, animate, force) {
    const sig = occupiedSig(pane);
    if (!force && sig === pane.fitSig) return;
    const ids = Object.keys(pane.here);
    fitPlaces(pane, ids.length ? ids : Object.keys(D.atlas.places).filter((id) => paneHas(pane, id)), animate, sig);
  }

  function frameAll(animate) {
    const A = D.atlas;
    atlas.panes.forEach((pane) => {
      if (!paneOn(pane) || pane.hold) return;
      if (atlas.whole) { fitPlaces(pane, wholeIds(pane), animate, wholeSig(pane)); return; }
      if (atlas.view === "split") { fitOccupied(pane, animate, true); return; }
      const stop = A.stops[atlas.active];
      if (stop) move(pane, [stop.view[0], stop.view[1]], stopZoom(stop), animate);
    });
  }

  function stopZoom(stop) {
    // The stops were framed for a tall map: step back on a narrow screen, and again on a short one.
    const pane = atlas.panes[0];
    const short = pane && pane.map && pane.map.getSize().y < 300;
    return stop.view[2] - (isNarrow() ? 0.9 : 0) - (short ? 0.4 : 0);
  }

  function watchStops() {
    const stops = stopEls();
    if (!stops.length) return;
    const stage = $(".atlas-stage").getBoundingClientRect();
    const line = isNarrow() ? stage.bottom + (window.innerHeight - stage.bottom) * 0.45 : window.innerHeight * 0.5;
    let current = -1;
    stops.forEach((el, i) => { if (!el.hidden && el.getBoundingClientRect().top <= line) current = i; });
    const gridTop = $(".atlas-grid").getBoundingClientRect().top;
    if (gridTop > window.innerHeight) return;
    if (current < 0) current = visibleStops()[0];
    // After a jump made from elsewhere on the page, keep the chosen year until the reader moves on.
    if (performance.now() < atlas.holdUntil) { atlas.active = current; return; }
    if (current !== atlas.active) {
      atlas.active = current;
      showStop(current);
    }
  }

  function showStop(i) {
    const stop = D.atlas.stops[i];
    if (!stop || !atlas.panes.length) return;
    markStop(i);
    atlas.panes.forEach((p) => { if (p.hold) { p.hold = false; p.fitSig = null; } });
    tweenYear(stop.y);
    // Side by side, the frames follow their people as the year turns; otherwise the map goes to the stop.
    if (atlas.view !== "split" || atlas.whole) frameAll(true);
  }

  function markStop(i) {
    stopEls().forEach((el, k) => el.classList.toggle("is-active", k === i));
    $$(".ticks .tick").forEach((el, k) => el.classList.toggle("is-active", k === i));
  }

  function goToStop(i, smooth) {
    const el = stopEls()[i];
    if (!el || el.hidden) return;
    const stage = $(".atlas-stage").getBoundingClientRect();
    const offset = isNarrow() ? stage.height + 70 : window.innerHeight * 0.3;
    const y = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: y, behavior: smooth && !reduceMotion() ? "smooth" : "auto" });
  }

  function startPlay() {
    atlas.playing = true;
    const btn = $("#atlas-play");
    btn.textContent = D.ui.pause;
    btn.setAttribute("aria-pressed", "true");
    const step = () => {
      const vis = visibleStops();
      const next = vis.find((i) => i > atlas.active);
      if (next === undefined) { stopPlay(); return; }
      atlas.auto = true;
      goToStop(next, true);
      setTimeout(() => { atlas.auto = false; }, 900);
      if (next >= vis[vis.length - 1]) { stopPlay(); return; }
      atlas.timer = setTimeout(step, 6500);
    };
    const vis = visibleStops();
    if (atlas.active >= vis[vis.length - 1]) { atlas.active = -1; goToStop(vis[0], true); atlas.timer = setTimeout(step, 6500); }
    else step();
  }

  function stopPlay() {
    if (!atlas.playing) return;
    atlas.playing = false;
    clearTimeout(atlas.timer);
    const btn = $("#atlas-play");
    if (btn) { btn.textContent = D.ui.play; btn.setAttribute("aria-pressed", "false"); }
  }

  function cancelTween() {
    if (atlas.tween) cancelAnimationFrame(atlas.tween);
    atlas.tween = null;
  }

  function tweenYear(to) {
    cancelTween();
    const from = atlas.year;
    if (reduceMotion() || from === to) { setYear(to); return; }
    const t0 = performance.now();
    const dur = Math.min(1700, 500 + Math.abs(to - from) * 6);
    const frame = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      setYear(Math.round(from + (to - from) * e));
      if (k < 1) atlas.tween = requestAnimationFrame(frame);
      else atlas.tween = null;
    };
    atlas.tween = requestAnimationFrame(frame);
  }

  /* Open the atlas on a given year with every place in view (used by the other rooms). */
  function atlasJump(year) {
    stopPlay();
    atlas.holdUntil = performance.now() + 2500;
    markStop(-1);
    setWhole(true);
    tweenYear(year);
  }

  function setYear(y) {
    const A = D.atlas, U = atlasUi();
    y = Math.max(A.min, Math.min(A.max, y));
    atlas.year = y;
    const out = $("#atlas-year");
    if (out) out.textContent = y;
    const range = $("#atlas-range");
    if (range && +range.value !== y) range.value = y;
    if (range) range.style.setProperty("--fill", (((y - A.min) / (A.max - A.min)) * 100).toFixed(2) + "%");

    // Who is where.
    const here = {}, tally = { p: 0, m: 0 };
    A.people.forEach((p) => {
      const sp = p.t.find((t) => t[1] <= y && y <= t[2]);
      if (!sp) return;
      (here[sp[0]] = here[sp[0]] || []).push({ p, approx: !!sp[3], note: sp[4] });
      linesOf(p).forEach((s) => { tally[s] += 1; });
    });
    ["p", "m"].forEach((s) => {
      const el = $("#count-" + s);
      if (!el) return;
      const t = tally[s] ? String(tally[s]) : "";
      if (el.textContent !== t) { el.textContent = t; el.parentNode.title = fill(U.count, { line: D.ui.legend[s], n: tally[s], year: y }); }
    });

    atlas.panes.forEach((pane) => {
      if (!paneOn(pane)) return;
      const mine = {};
      Object.keys(here).forEach((id) => {
        const list = here[id].filter((x) => linesOf(x.p).some((s) => pane.sides.includes(s)));
        if (list.length) mine[id] = list;
      });
      pane.here = mine;
      Object.keys(pane.ghosts).forEach((id) => {
        const ghost = pane.ghosts[id].getElement();
        if (ghost) ghost.classList.toggle("is-covered", !!mine[id]);
      });
      drawPins(pane);

      // Places that carry a note rather than a residence.
      A.notes.forEach((n, i) => {
        const on = y >= n.from && y <= n.to && (!n.s || pane.sides.includes(n.s));
        if (on && !pane.notes[i]) {
          pane.notes[i] = L.marker([n.lat, n.lng], {
            title: n.n, alt: n.n,
            icon: L.divIcon({ className: "pin-wrap", iconSize: [0, 0], html: `<span class="pin-note"></span><span class="lab lab-${esc(n.lab || "e")} lab-note" data-lab="${esc(n.lab || "e")}" style="--d:10px">${esc(n.n)}</span>` })
          }).bindPopup(`<p class="pop-note">${esc(n.text)}</p>`, { maxWidth: 280, className: "atlas-popup" }).addTo(pane.map);
        } else if (!on && pane.notes[i]) {
          pane.map.removeLayer(pane.notes[i]);
          pane.notes[i] = null;
        }
      });

      // Say so when a frame is empty, rather than leave a silent map.
      const none = !Object.keys(mine).length;
      const text = !none ? "" : pane.sides.length === 1 ? fill(U.nobodyLine, { line: String(D.ui.legend[pane.sides[0]] || "").toLowerCase(), year: y }) : D.ui.nobody;
      if (pane.empty.textContent !== text) pane.empty.textContent = text;
      pane.empty.hidden = none ? false : true;

      if (atlas.whole && !pane.hold && wholeSig(pane) !== pane.fitSig) {
        // The family has reached somewhere new: widen the frame to take it in.
        clearTimeout(pane.fitTimer);
        pane.fitTimer = setTimeout(() => { if (paneOn(pane) && atlas.whole && !pane.hold) fitPlaces(pane, wholeIds(pane), true, wholeSig(pane)); }, 240);
      }
      if (atlas.view === "split" && !atlas.whole && !pane.hold && occupiedSig(pane) !== pane.fitSig) {
        clearTimeout(pane.fitTimer);
        pane.fitTimer = setTimeout(() => { if (paneOn(pane) && atlas.view === "split" && !atlas.whole && !pane.hold) fitOccupied(pane, true, false); }, 240);
      }
      queueTidy(pane);
    });

    // The nearest dated event on each side.
    ["p", "m"].forEach((side) => {
      const el = $("#anchor-" + side);
      if (!el) return;
      let best = null;
      A.events.forEach((ev) => { if (ev[1] === side && ev[0] <= y && (!best || ev[0] >= best[0])) best = ev; });
      const text = best && y - best[0] <= 30 ? best[2] : "";
      if (el.dataset.t !== text) {
        el.dataset.t = text;
        el.textContent = text;
        el.classList.toggle("is-empty", !text);
      }
    });
  }

  /* One mark per place; places too close to tell apart at this scale share a mark that opens when selected. */
  function drawPins(pane) {
    const A = D.atlas, U = atlasUi(), map = pane.map, z = map.getZoom(), y = atlas.year;
    const items = Object.keys(pane.here)
      .map((id) => ({ id, list: pane.here[id], pl: A.places[id], pt: map.project([A.places[id].lat, A.places[id].lng], z), r: markSize(pane.here[id].length) / 2 }))
      .sort((a, b) => b.list.length - a.list.length || (a.id < b.id ? -1 : 1));
    // Places whose marks would touch share a mark (chains of near neighbours join up).
    const groups = [];
    items.forEach((it) => {
      const near = groups.filter((g) => g.items.some((o) => o.pt.distanceTo(it.pt) < o.r + it.r + 4));
      if (!near.length) { groups.push({ items: [it] }); return; }
      near[0].items.push(it);
      near.slice(1).forEach((o) => { near[0].items.push(...o.items); groups.splice(groups.indexOf(o), 1); });
    });
    groups.forEach((g) => g.items.sort((a, b) => b.list.length - a.list.length || (a.id < b.id ? -1 : 1)));
    const next = {};
    groups.forEach((g) => {
      const head = g.items[0], many = g.items.length > 1;
      const key = g.items.map((it) => it.id).sort().join("+");
      const list = [].concat(...g.items.map((it) => it.list));
      const sig = key + ":" + list.map((x) => x.p.id + (x.approx ? "~" : "")).join("|");
      const old = pane.pins[key];
      if (old && old.sig === sig) { old.items = g.items; old.list = list; old.year = y; next[key] = old; return; }
      const sides = new Set(list.map((x) => x.p.s));
      const side = sides.size > 1 ? "both" : [...sides][0];
      const allApprox = list.every((x) => x.approx);
      const d = markSize(list.length);
      const narrow = map.getSize().x < 340;
      const name = many ? groupName(g.items, narrow) : (narrow && head.pl.sn) || head.pl.n;
      const label = `${name}: ${list.length}${many && U.closer ? ". " + U.closer : ""}`;
      const lab = head.pl.lab || "e";
      // A shared mark sits at the centre of its people, not on any one town.
      const at = many ? map.unproject(g.items.reduce((c, it) => c.add(it.pt.multiplyBy(it.list.length / list.length)), L.point(0, 0)), z) : [head.pl.lat, head.pl.lng];
      const marker = L.marker(at, {
        title: label, alt: label, riseOnHover: true,
        icon: L.divIcon({
          className: "pin-wrap" + (many ? " pin-many" : ""),
          iconSize: [0, 0],
          html: `<span class="pin pin-${side}${allApprox ? " pin-approx" : ""}" style="--d:${d}px"><b>${list.length}</b></span><span class="lab lab-${esc(lab)}" data-lab="${esc(lab)}" style="--d:${d}px">${esc(name)}</span>`
        })
      }).addTo(map);
      const entry = { marker, sig, items: g.items, list, year: y };
      if (many) marker.on("click", () => { stopPlay(); pane.hold = true; fitPlaces(pane, entry.items.map((it) => it.id), true, "look"); });
      else marker.bindPopup(() => pinPopup(head.id, entry), { maxWidth: 300, minWidth: 220, className: "atlas-popup", autoPanPadding: [24, 24] });
      next[key] = entry;
    });
    Object.keys(pane.pins).forEach((k) => { if (next[k] !== pane.pins[k]) map.removeLayer(pane.pins[k].marker); });
    pane.pins = next;
  }

  const markSize = (n) => Math.min(46, Math.round(13 + 5.5 * Math.sqrt(n)));

  function groupName(items, narrow) {
    const A = D.atlas, U = atlasUi();
    const names = items.map((it) => it.pl.n);
    // Two towns are named outright where there is room; otherwise the mark takes the name of its region.
    if (items.length === 2 && (names[0] + names[1]).length <= (narrow ? 12 : 20)) return fill(U.and, { a: names[0], b: names[1] });
    const tally = {};
    items.forEach((it) => { const g = (A.groups && A.groups[it.pl.g]) || it.pl.n; tally[g] = (tally[g] || 0) + it.list.length; });
    const gs = Object.keys(tally).sort((a, b) => tally[b] - tally[a]);
    if (gs.length === 1) return gs[0];
    if (gs.length === 2 && !(narrow && (gs[0] + gs[1]).length > 13)) return fill(U.and, { a: gs[0], b: gs[1] });
    return fill(U.andMore, { a: gs[0], n: gs.length - 1 });
  }

  function queueTidy(pane) {
    if (pane.tidying) return;
    pane.tidying = true;
    requestAnimationFrame(() => { pane.tidying = false; if (paneOn(pane)) tidy(pane); });
  }

  /* After the frame settles: give each name a place with room, and name whoever is beyond the frame. */
  function tidy(pane) {
    const map = pane.map, size = map.getSize();
    const pins = Object.values(pane.pins).map((e) => ({ marker: e.marker, pt: map.latLngToContainerPoint(e.marker.getLatLng()) }));
    const inFrame = (r) => r[0] >= 4 && r[2] <= size.x - 4 && r[1] >= 4 && r[3] <= size.y - 4;
    const hits = (r, q, pad) => q.x > r[0] - pad && q.x < r[2] + pad && q.y > r[1] - pad && q.y < r[3] + pad;
    const meets = (r, s) => r[0] < s[2] && r[2] > s[0] && r[1] < s[3] && r[3] > s[1];
    // Corners kept for the zoom buttons and, in the first frame, the whole-map button.
    const kept = [[size.x - 48, size.y - 100, size.x, size.y]];
    if (pane === atlas.panes[0]) kept.push([0, size.y - 46, 118, size.y]);

    const place = (marker, pt, strict) => {
      const el = marker.getElement();
      const lab = el && el.querySelector(".lab");
      if (!lab || !lab.offsetWidth) return;
      if (pt.x < 0 || pt.x > size.x || pt.y < 0 || pt.y > size.y) return;
      const w = lab.offsetWidth, h = lab.offsetHeight || 16, off = 22;
      const box = {
        e: [pt.x + off, pt.y - h / 2, pt.x + off + w, pt.y + h / 2],
        w: [pt.x - off - w, pt.y - h / 2, pt.x - off, pt.y + h / 2],
        s: [pt.x - w / 2, pt.y + off - 6, pt.x + w / 2, pt.y + off - 6 + h],
        n: [pt.x - w / 2, pt.y - off + 6 - h, pt.x + w / 2, pt.y - off + 6]
      };
      const first = lab.dataset.lab || "e";
      const order = [first].concat({ e: ["w", "s", "n"], w: ["e", "s", "n"], n: ["s", "e", "w"], s: ["n", "e", "w"] }[first] || []);
      const clear = (side) => inFrame(box[side]) && !kept.some((k) => meets(box[side], k)) && !pins.some((p) => p.marker !== marker && hits(box[side], p.pt, 12));
      const side = (strict && order.find(clear)) || order.find((s) => inFrame(box[s])) || first;
      const cls = "lab-" + side;
      if (!lab.classList.contains(cls)) { lab.classList.remove("lab-e", "lab-w", "lab-n", "lab-s"); lab.classList.add(cls); }
    };
    pins.forEach((p) => place(p.marker, p.pt, true));
    pane.notes.filter(Boolean).forEach((m) => place(m, map.latLngToContainerPoint(m.getLatLng()), true));
    // A standing place name stays in the frame, and gives way when a mark lands on top of it.
    Object.values(pane.ghosts).forEach((g) => {
      const pt = map.latLngToContainerPoint(g.getLatLng());
      place(g, pt, false);
      const el = g.getElement();
      if (el) el.classList.toggle("is-near", pins.some((p) => p.pt.distanceTo(pt) < 20));
    });
    drawAway(pane, size);
  }

  /* People placed this year beyond the edge of the frame: named, counted, and pointed to. */
  function drawAway(pane, size) {
    const A = D.atlas, U = atlasUi(), map = pane.map;
    const out = {};
    Object.keys(pane.here).forEach((id) => {
      const pl = A.places[id], pt = map.latLngToContainerPoint([pl.lat, pl.lng]);
      if (pt.x >= 0 && pt.y >= 0 && pt.x <= size.x && pt.y <= size.y) return;
      const g = pl.g || id;
      const o = (out[g] = out[g] || { g, ids: [], n: 0, sides: new Set(), x: 0, y: 0 });
      o.ids.push(id);
      o.n += pane.here[id].length;
      pane.here[id].forEach((x) => o.sides.add(x.p.s));
      o.x += pt.x; o.y += pt.y;
    });
    const all = Object.values(out).sort((a, b) => b.n - a.n);
    const shown = all.slice(0, size.x < 260 ? 2 : 3), rest = all.length - shown.length;
    shown.forEach((o) => {
      o.deg = Math.round((Math.atan2(o.y / o.ids.length - size.y / 2, o.x / o.ids.length - size.x / 2) * 180) / Math.PI / 15) * 15;
      o.side = o.sides.size > 1 ? "both" : [...o.sides][0];
      const first = A.places[o.ids[0]];
      o.name = o.ids.length > 1 ? (A.groups && A.groups[o.g]) || first.n : (size.x < 400 && first.sn) || first.n;
    });
    const sig = shown.map((o) => [o.name, o.n, o.side, o.deg].join(":")).join("|") + "/" + rest;
    if (sig === pane.awaySig) return;
    pane.awaySig = sig;
    pane.away.hidden = !shown.length;
    pane.away.setAttribute("aria-label", fill(U.away, { year: atlas.year }));
    pane.away.innerHTML = shown.map((o) => `
      <li><button type="button" class="away away-${o.side}" data-ids="${esc(o.ids.join(","))}"><svg class="away-arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" style="transform:rotate(${o.deg}deg)"><path d="M1.5 6h8.5M6.6 2.6 10 6 6.6 9.4"/></svg>${esc(o.name)}<b>${o.n}</b></button></li>`).join("")
      + (rest > 0 ? `<li><button type="button" class="away away-more" data-more="1">${esc(fill(U.more, { n: rest }))}</button></li>` : "");
  }

  function placeHead(pl) {
    return pl.d ? `<p class="pop-place"><strong>${esc(pl.n)}</strong>${pl.era ? `<span>${esc(pl.era)}</span>` : ""}</p><p class="pop-desc">${esc(pl.d)}</p>` : `<p class="pop-place"><strong>${esc(pl.n)}</strong></p>`;
  }

  function pinPopup(id, entry) {
    const pl = D.atlas.places[id];
    const rows = entry.list.map((x) => `
      <li class="${x.approx ? "is-approx" : ""}">
        ${personLink(x.p.id)}
        <span class="pop-what">${esc(x.note || "")}</span>
        ${x.approx ? `<span class="pop-flag">${esc(D.ui.approx)}</span>` : ""}
      </li>`).join("");
    return `<div class="pop">${placeHead(pl)}<p class="pop-head">${esc(D.ui.here)} ${entry.year}</p><ul>${rows}</ul></div>`;
  }

  /* ===================== 2. PARALLEL LIVES ===================== */
  function renderParallel() {
    const P = D.parallel;
    const root = $("#parallel");
    root.innerHTML = `
      ${roomHead(P.title, P.intro)}
      <div class="par-years" role="tablist" aria-label="${esc(P.title)}">
        ${P.years.map((y, i) => `<button type="button" role="tab" class="par-tab" data-i="${i}" aria-selected="${i === 0}">${y.y}</button>`).join("")}
      </div>
      <div class="par-board" id="par-board" role="tabpanel"></div>
    `;
    const show = (i) => {
      const y = P.years[i];
      $$(".par-tab", root).forEach((b, k) => b.setAttribute("aria-selected", String(k === i)));
      const col = (side, account = y[side]) => `
        <div class="par-col par-${side}">
          <p class="par-region">${esc(D.sides[side].region)}</p>
          <p class="par-where">${esc(account.where)}</p>
          <ul>
            ${account.items.map((it) => `<li><p>${esc(it.t)}</p>${it.who.length ? `<p class="par-who">${it.who.map(personLink).join("")}</p>` : ""}</li>`).join("")}
          </ul>
        </div>`;
      $("#par-board").innerHTML = `
        ${col("p")}
        <div class="par-spine"><span class="par-year">${y.y}</span><button type="button" class="text-btn" id="par-atlas">${esc(D.ui.seeOnAtlas)}</button></div>
        ${y.right ? col("p", y.right) : col("m")}
      `;
      $("#par-atlas").addEventListener("click", () => {
        const grid = $(".atlas-grid").getBoundingClientRect().top + window.scrollY - (isNarrow() ? 0 : $(".hub-bar").offsetHeight);
        window.scrollTo({ top: grid, behavior: reduceMotion() ? "auto" : "smooth" });
        if (atlas.panes.length) atlasJump(y.y);
      });
    };
    $$(".par-tab", root).forEach((b) => b.addEventListener("click", () => show(+b.dataset.i)));
    show(2 < P.years.length ? 2 : 0);
  }

  /* ===================== 3. THE INK (scan loupe) ===================== */
  function renderInk() {
    const K = D.ink;
    const root = $("#ink");
    root.innerHTML = `
      ${roomHead(K.title, K.intro)}
      <p class="room-links">${K.more.map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join("")}</p>
      <div class="ink-tabs" role="tablist" aria-label="${esc(K.title)}">
        ${K.plates.map((p, i) => `<button type="button" role="tab" class="ink-tab" data-i="${i}" aria-selected="${i === 0}"><span class="ink-year">${esc(p.year)}</span><span class="ink-verdict">${esc(p.verdict)}</span></button>`).join("")}
      </div>
      <div class="ink-stage" id="ink-stage" role="tabpanel"></div>
    `;
    const show = (i) => {
      const p = K.plates[i];
      $$(".ink-tab", root).forEach((b, k) => b.setAttribute("aria-selected", String(k === i)));
      const stage = $("#ink-stage");
      stage.innerHTML = `
        <figure class="plate">
          <div class="plate-frame" style="aspect-ratio:${p.w}/${p.h}">
            ${ArchiveMedia.tag(p.img, { eager: true, alt: p.where, w: p.w, h: p.h })}
            ${p.spots.map((s, k) => `<button type="button" class="spot${s.key ? " spot-key" : ""}" data-k="${k}" style="left:${s.box[0]}%;top:${s.box[1]}%;width:${s.box[2]}%;height:${s.box[3]}%" aria-label="${esc(s.o)}"></button>`).join("")}
            <div class="lens" aria-hidden="true"></div>
          </div>
          <figcaption>${esc(p.where)} <a href="${esc(D.sides.p.base)}#source/${encodeURIComponent(p.source)}">${esc(D.ui.openRecord)}</a></figcaption>
        </figure>
        <aside class="reading">
          <p class="reading-hint">${esc(D.ui.tapHint)}</p>
          <div class="reading-body" id="reading-body" aria-live="polite"></div>
          <p class="reading-note">${esc(p.note)}</p>
        </aside>
      `;
      const read = (k) => {
        const s = p.spots[k];
        $$(".spot", stage).forEach((b, n) => b.classList.toggle("is-on", n === k));
        $("#reading-body").innerHTML = `
          <p class="reading-label">${esc(D.ui.original)}</p>
          <p class="reading-orig" lang="la">${esc(s.o)}</p>
          <p class="reading-label">${esc(D.ui.english)}</p>
          <p class="reading-eng">${esc(s.e)}</p>`;
      };
      $$(".spot", stage).forEach((b) => {
        const k = +b.dataset.k;
        b.addEventListener("click", () => read(k));
        b.addEventListener("focus", () => read(k));
        b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") read(k); });
      });
      const keyIndex = Math.max(0, p.spots.findIndex((s) => s.key));
      read(keyIndex);
      ArchiveMedia.hydrate(stage);

      // The loupe itself: a lens that follows the mouse.
      const frame = $(".plate-frame", stage);
      const lens = $(".lens", stage);
      const zoom = 2.2;
      ArchiveMedia.url(p.img).then((u) => { lens.style.backgroundImage = `url("${u}")`; }).catch(() => {});
      frame.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        const r = frame.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        const size = lens.offsetWidth;
        lens.style.opacity = "1";
        lens.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
        lens.style.backgroundSize = `${r.width * zoom}px ${r.height * zoom}px`;
        lens.style.backgroundPosition = `${-(x * zoom - size / 2)}px ${-(y * zoom - size / 2)}px`;
      });
      frame.addEventListener("pointerleave", () => { lens.style.opacity = "0"; });
    };
    $$(".ink-tab", root).forEach((b) => b.addEventListener("click", () => show(+b.dataset.i)));
    show(0);
  }

  /* ===================== 4. ALLIANCES (constellation) ===================== */
  function renderAlliances() {
    const A = D.alliances;
    const root = $("#alliances");
    root.innerHTML = `
      ${roomHead(A.title, A.intro)}
      <div class="sky-tabs" role="tablist" aria-label="${esc(A.title)}">
        ${A.groups.map((g, i) => `<button type="button" role="tab" class="sky-tab sky-tab-${esc(g.s)}" data-i="${i}" aria-selected="${i === 0}">${esc(g.label)}</button>`).join("")}
      </div>
      <div class="sky-wrap">
        <div class="sky" id="sky"></div>
        <aside class="tie-card" id="tie-card" aria-live="polite"></aside>
      </div>
      <ul class="sky-legend">
        <li><i class="star star-solid"></i>${esc(D.ui.tieLegend.solid)}</li>
        <li><i class="star star-open"></i>${esc(D.ui.tieLegend.dotted)}</li>
      </ul>
    `;
    let gi = 0, sel = 0;
    const jitter = (i, s) => Math.sin(i * 12.9898 + s * 78.233) * 43758.5453 % 1;

    const draw = () => {
      const g = A.groups[gi];
      const sky = $("#sky");
      const W = sky.clientWidth || sky.parentElement.clientWidth || 320;
      const cols = W < 520 ? 3 : W < 860 ? 4 : 6;
      const cw = W / cols;
      const ch = W < 520 ? 112 : 128;
      const rows = Math.ceil(g.ties.length / cols);
      const H = rows * ch + 24;
      const pts = g.ties.map((t, i) => {
        const row = Math.floor(i / cols);
        let col = i % cols;
        if (row % 2 === 1) col = cols - 1 - col;
        const half = (cw - 10) / 2;
        return {
          x: Math.min(W - half, Math.max(half, (col + 0.5) * cw + jitter(i, 1) * cw * 0.16)),
          y: row * ch + 44 + jitter(i, 2) * 13
        };
      });
      let path = "";
      pts.forEach((p, i) => {
        if (i === 0) { path += `M${p.x.toFixed(1)},${p.y.toFixed(1)}`; return; }
        const q = pts[i - 1];
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 - (p.y === q.y ? 0 : 6);
        path += ` Q${mx.toFixed(1)},${(my + (Math.abs(p.y - q.y) > 40 ? 0 : -10)).toFixed(1)} ${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      });
      sky.style.height = H + "px";
      sky.className = "sky sky-" + g.s;
      sky.innerHTML = `
        <svg class="sky-thread" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${path}" /></svg>
        ${g.ties.map((t, i) => `
          <button type="button" class="tie tie-${esc(t.k)}${t.sure ? "" : " tie-open"}${t.join ? " tie-join" : ""}" data-i="${i}" style="left:${pts[i].x.toFixed(1)}px;top:${pts[i].y.toFixed(1)}px;--w:${Math.floor(cw - 10)}px" aria-pressed="${i === sel}">
            <span class="tie-year">${esc(t.y)}</span>
            <i class="tie-star"></i>
            <span class="tie-name">${esc(t.n)}</span>
          </button>`).join("")}
      `;
      $$(".tie", sky).forEach((b) => b.addEventListener("click", () => { sel = +b.dataset.i; pick(); }));
      pick();
    };
    const pick = () => {
      const g = A.groups[gi];
      const t = g.ties[sel] || g.ties[0];
      $$(".tie", $("#sky")).forEach((b, i) => b.setAttribute("aria-pressed", String(i === sel)));
      $("#tie-card").innerHTML = `
        <p class="tie-kind">${esc(D.ui.tieKinds[t.k] || "")}${t.y ? `, ${esc(t.y)}` : ""}${t.sure ? "" : ` <span class="tie-flag">${esc(D.ui.tieLegend.dotted)}</span>`}</p>
        <h3>${esc(t.n)}</h3>
        <p>${esc(t.t)}</p>
        ${t.link ? `<p class="tie-link"><a href="${esc(t.link)}">${esc(t.join ? A.groups[1 - gi].label : D.ui.biography)}</a></p>` : ""}
      `;
    };
    $$(".sky-tab", root).forEach((b) => b.addEventListener("click", () => {
      gi = +b.dataset.i; sel = 0;
      $$(".sky-tab", root).forEach((x, k) => x.setAttribute("aria-selected", String(k === gi)));
      draw();
    }));
    let rt = null;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(draw, 150); });
    draw();
  }

  /* ===================== 5. OBJECTS ===================== */
  function renderObjects() {
    const O = D.objects;
    const root = $("#objects");
    const recordHref = (it) => (it.src ? `${D.sides.p.base}#source/${encodeURIComponent(it.src)}` : it.link);
    root.innerHTML = `
      ${roomHead(O.title, O.intro)}
      <div class="wall" id="wall">
        ${O.items.map((it, i) => it.img ? `
          <figure class="piece piece-img piece-${esc(it.kind)}">
            <button type="button" class="piece-open" data-i="${i}" aria-label="${esc(it.title)}">
              ${ArchiveMedia.tag(it.img, { thumb: true, alt: it.title, w: it.iw, h: it.ih })}
            </button>
            <figcaption>
              <p class="piece-date">${esc(it.date)}</p>
              <h3>${esc(it.title)}</h3>
              <p>${esc(it.text)}</p>
              <p class="piece-from"><a href="${esc(recordHref(it))}">${esc(D.ui.openRecord)} (${esc(it.src)})</a></p>
            </figcaption>
          </figure>` : `
          <article class="piece piece-label piece-${esc(it.kind)}">
            <p class="piece-date">${esc(it.date)}</p>
            <h3>${esc(it.title)}</h3>
            <p>${esc(it.text)}</p>
            <p class="piece-from">${esc(it.from || "")}${it.link ? ` <a href="${esc(it.link)}">${esc(D.ui.biography)}</a>` : ""}</p>
          </article>`).join("")}
      </div>
    `;
    const box = $("#lightbox");
    $$(".piece-open", root).forEach((b) => b.addEventListener("click", () => {
      const it = O.items[+b.dataset.i];
      box.innerHTML = `
        <form method="dialog"><button class="lightbox-close" aria-label="${esc(D.ui.close)}">${esc(D.ui.close)}</button></form>
        ${ArchiveMedia.tag(it.img, { eager: true, alt: it.title, w: it.iw, h: it.ih })}
        <div class="lightbox-cap">
          <p class="piece-date">${esc(it.date)}</p>
          <h3>${esc(it.title)}</h3>
          <p>${esc(it.text)}</p>
          <p class="piece-from"><a href="${esc(recordHref(it))}">${esc(D.ui.openRecord)} (${esc(it.src)})</a></p>
        </div>`;
      ArchiveMedia.hydrate(box);
      if (typeof box.showModal === "function") box.showModal();
      else box.setAttribute("open", "");
    }));
    box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
    ArchiveMedia.hydrate(root);
  }

  /* ===================== 6. THE TWO ARCHIVES ===================== */
  function renderArchives() {
    const R = D.archives;
    $("#archives").innerHTML = `
      ${roomHead(R.title, R.intro)}
      <div class="doors">
        ${R.cards.map((c) => `
          <article class="door door-${esc(c.s)}">
            <p class="door-kicker">${esc(c.kicker)}</p>
            <h3><a href="${esc(c.actions[0][0])}">${esc(c.title)}</a></h3>
            <p class="door-route">${esc(c.route)}</p>
            <p class="door-summary">${esc(c.summary)}</p>
            <dl class="facts facts-small">${c.stats.map(([n, l]) => `<div><dt>${esc(n)}</dt><dd>${esc(l)}</dd></div>`).join("")}</dl>
            <p class="door-people">${c.people.map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join("")}</p>
            <p class="door-actions">${c.actions.map(([href, label], i) => `<a class="${i === 0 ? "btn-ink" : "btn-line"}" href="${esc(href)}">${esc(label)}</a>`).join("")}</p>
          </article>`).join("")}
      </div>
    `;
  }

  /* ===================== Gate ===================== */
  document.addEventListener("DOMContentLoaded", async () => {
    const errEl = $("#portal-error");
    let envelope;
    try {
      const resp = await fetch("./data/portal.enc?v=" + Date.now());
      if (!resp.ok) throw new Error("load");
      envelope = await resp.json();
    } catch (_) {
      errEl.textContent = "The archive could not be loaded. Check your connection and reload the page.";
      return;
    }

    const saved = localStorage.getItem(GLOBAL_PW_KEY);
    if (saved) {
      try {
        renderPortal(await decryptPortal(envelope, saved));
        return;
      } catch (_) {
        localStorage.removeItem(GLOBAL_PW_KEY);
      }
    }

    $("#portal-unlock-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = $("#portal-pw").value.trim();
      const remember = $("#portal-remember").checked;
      errEl.textContent = "Unlocking…";
      let data;
      try {
        data = await decryptPortal(envelope, pw);
      } catch (_) {
        errEl.textContent = "That password did not unlock the archive. Check it and try again.";
        return;
      }
      if (remember) localStorage.setItem(GLOBAL_PW_KEY, pw);
      errEl.textContent = "";
      renderPortal(data);
    });
  });
})();
