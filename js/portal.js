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
    return `<a class="who" href="${esc(D.sides[p.s].base)}#person/${encodeURIComponent(id)}">${esc(p.n)}</a>`;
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
  const atlas = { map: null, year: 1546, pins: {}, ghosts: {}, notes: [], active: -1, playing: false, timer: null, tween: null, holdUntil: 0 };

  function renderAtlas() {
    const A = D.atlas;
    const root = $("#atlas");
    const span = A.max - A.min;
    root.innerHTML = `
      ${roomHead(A.title, A.intro)}
      <div class="atlas-grid">
        <div class="atlas-stage">
          <div class="atlas-mapwrap">
            <div class="atlas-map" id="atlas-map" role="application" aria-label="${esc(A.title)}"></div>
            <output class="atlas-year" id="atlas-year" for="atlas-range" aria-live="off">${A.min}</output>
            <ul class="atlas-legend">
              <li><i class="key key-p"></i>${esc(D.ui.legend.p)}</li>
              <li><i class="key key-m"></i>${esc(D.ui.legend.m)}</li>
              <li><i class="key key-hollow"></i>${esc(D.ui.legend.hollow)}</li>
            </ul>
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
    const first = A.stops[0];
    const map = ArchiveBasemap.create("atlas-map", { maxZoom: 8, minZoom: 2, seaLabels: A.seas, scrollWheelZoom: false });
    atlas.map = map;
    map.setView([first.view[0], first.view[1]], stopZoom(first));

    // Routes: quiet dashed arcs in each line's colour.
    const cs = getComputedStyle(document.documentElement);
    const colour = { p: cs.getPropertyValue("--cypress").trim() || "#2d4a3e", m: cs.getPropertyValue("--rust").trim() || "#8c4a32" };
    ["p", "m"].forEach((side) => {
      (A.routes[side] || []).forEach(([a, b]) => {
        const pa = A.places[a], pb = A.places[b];
        if (!pa || !pb) return;
        L.polyline(ArchiveBasemap.arc([pa.lat, pa.lng], [pb.lat, pb.lng]), {
          color: colour[side], weight: 1.1, opacity: 0.55, dashArray: "2 6", interactive: false
        }).addTo(map);
      });
    });

    // Faint standing labels for every family place.
    Object.entries(A.places).forEach(([id, pl]) => {
      atlas.ghosts[id] = L.marker([pl.lat, pl.lng], {
        keyboard: false, zIndexOffset: -500, title: pl.n, alt: pl.n,
        icon: L.divIcon({ className: "place-ghost", html: `<i></i><span class="lab lab-${esc(pl.lab || "e")}">${esc(pl.n)}</span>`, iconSize: [0, 0] })
      }).bindPopup(`<div class="pop">${placeHead(pl)}<p class="pop-note">${esc(D.ui.nobody)}</p></div>`, { maxWidth: 280, className: "atlas-popup" }).addTo(map);
    });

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
    window.addEventListener("resize", () => { map.invalidateSize(); });

    setYear(A.min);
    markStop(0);
    atlas.active = 0;
  }

  function stopZoom(stop) {
    return stop.view[2] - (isNarrow() ? 0.9 : 0);
  }

  function watchStops() {
    const stops = $$(".atlas-stops .stop");
    if (!stops.length) return;
    const stage = $(".atlas-stage").getBoundingClientRect();
    const line = isNarrow() ? stage.bottom + (window.innerHeight - stage.bottom) * 0.45 : window.innerHeight * 0.5;
    let current = -1;
    stops.forEach((el, i) => { if (el.getBoundingClientRect().top <= line) current = i; });
    const gridTop = $(".atlas-grid").getBoundingClientRect().top;
    if (gridTop > window.innerHeight) return;
    if (current < 0) current = 0;
    // After a jump made from elsewhere on the page, keep the chosen year until the reader moves on.
    if (performance.now() < atlas.holdUntil) { atlas.active = current; return; }
    if (current !== atlas.active) {
      atlas.active = current;
      showStop(current);
    }
  }

  function showStop(i) {
    const stop = D.atlas.stops[i];
    if (!stop || !atlas.map) return;
    markStop(i);
    tweenYear(stop.y);
    const target = [stop.view[0], stop.view[1]];
    if (reduceMotion()) atlas.map.setView(target, stopZoom(stop));
    else atlas.map.flyTo(target, stopZoom(stop), { duration: 1.8, easeLinearity: 0.2 });
  }

  function markStop(i) {
    $$(".atlas-stops .stop").forEach((el, k) => el.classList.toggle("is-active", k === i));
    $$(".ticks .tick").forEach((el, k) => el.classList.toggle("is-active", k === i));
  }

  function goToStop(i, smooth) {
    const el = $$(".atlas-stops .stop")[i];
    if (!el) return;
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
      const next = Math.min((atlas.active < 0 ? -1 : atlas.active) + 1, D.atlas.stops.length - 1);
      atlas.auto = true;
      goToStop(next, true);
      setTimeout(() => { atlas.auto = false; }, 900);
      if (next >= D.atlas.stops.length - 1) { stopPlay(); return; }
      atlas.timer = setTimeout(step, 6500);
    };
    if (atlas.active >= D.atlas.stops.length - 1) { atlas.active = -1; goToStop(0, true); atlas.timer = setTimeout(step, 6500); }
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

  function setYear(y) {
    const A = D.atlas;
    y = Math.max(A.min, Math.min(A.max, y));
    atlas.year = y;
    const out = $("#atlas-year");
    if (out) out.textContent = y;
    const range = $("#atlas-range");
    if (range && +range.value !== y) range.value = y;
    if (range) range.style.setProperty("--fill", (((y - A.min) / (A.max - A.min)) * 100).toFixed(2) + "%");

    // Who is where.
    const here = {};
    A.people.forEach((p) => {
      const sp = p.t.find((t) => t[1] <= y && y <= t[2]);
      if (!sp) return;
      (here[sp[0]] = here[sp[0]] || []).push({ p, approx: !!sp[3], note: sp[4] });
    });
    Object.keys(A.places).forEach((id) => {
      const list = here[id] || [];
      const ghost = atlas.ghosts[id] && atlas.ghosts[id].getElement();
      if (ghost) ghost.classList.toggle("is-covered", list.length > 0);
      const sig = list.map((x) => x.p.id + (x.approx ? "~" : "")).join("|");
      const pin = atlas.pins[id];
      if (!list.length) {
        if (pin) { atlas.map.removeLayer(pin.marker); delete atlas.pins[id]; }
        return;
      }
      if (pin && pin.sig === sig) { pin.list = list; pin.year = y; return; }
      if (pin) atlas.map.removeLayer(pin.marker);
      const pl = A.places[id];
      const sides = new Set(list.map((x) => x.p.s));
      const side = sides.size > 1 ? "both" : [...sides][0];
      const allApprox = list.every((x) => x.approx);
      const d = Math.round(13 + 5.5 * Math.sqrt(list.length));
      const marker = L.marker([pl.lat, pl.lng], {
        title: `${pl.n}: ${list.length}`,
        alt: `${pl.n}: ${list.length}`,
        riseOnHover: true,
        icon: L.divIcon({
          className: "pin-wrap",
          iconSize: [0, 0],
          html: `<span class="pin pin-${side}${allApprox ? " pin-approx" : ""}" style="--d:${d}px"><b>${list.length}</b></span><span class="lab lab-${esc(pl.lab || "e")}" style="--d:${d}px">${esc(pl.n)}</span>`
        })
      }).addTo(atlas.map);
      const entry = { marker, sig, list, year: y };
      marker.bindPopup(() => pinPopup(id, entry), { maxWidth: 300, minWidth: 220, className: "atlas-popup", autoPanPadding: [24, 24] });
      atlas.pins[id] = entry;
    });

    // Places that carry a note rather than a residence.
    A.notes.forEach((n, i) => {
      const on = y >= n.from && y <= n.to;
      if (on && !atlas.notes[i]) {
        atlas.notes[i] = L.marker([n.lat, n.lng], {
          title: n.n, alt: n.n,
          icon: L.divIcon({ className: "pin-wrap", iconSize: [0, 0], html: `<span class="pin-note"></span><span class="lab lab-${esc(n.lab || "e")} lab-note" style="--d:10px">${esc(n.n)}</span>` })
        }).bindPopup(`<p class="pop-note">${esc(n.text)}</p>`, { maxWidth: 280, className: "atlas-popup" }).addTo(atlas.map);
      } else if (!on && atlas.notes[i]) {
        atlas.map.removeLayer(atlas.notes[i]);
        atlas.notes[i] = null;
      }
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
      const col = (side) => `
        <div class="par-col par-${side}">
          <p class="par-region">${esc(D.sides[side].region)}</p>
          <p class="par-where">${esc(y[side].where)}</p>
          <ul>
            ${y[side].items.map((it) => `<li><p>${esc(it.t)}</p>${it.who.length ? `<p class="par-who">${it.who.map(personLink).join("")}</p>` : ""}</li>`).join("")}
          </ul>
        </div>`;
      $("#par-board").innerHTML = `
        ${col("p")}
        <div class="par-spine"><span class="par-year">${y.y}</span><button type="button" class="text-btn" id="par-atlas">${esc(D.ui.seeOnAtlas)}</button></div>
        ${col("m")}
      `;
      $("#par-atlas").addEventListener("click", () => {
        stopPlay();
        atlas.holdUntil = performance.now() + 2500;
        const grid = $(".atlas-grid").getBoundingClientRect().top + window.scrollY - (isNarrow() ? 0 : $(".hub-bar").offsetHeight);
        window.scrollTo({ top: grid, behavior: reduceMotion() ? "auto" : "smooth" });
        markStop(-1);
        tweenYear(y.y);
        if (atlas.map) atlas.map.flyTo([30, 20], isNarrow() ? 1.75 : 2.75, { duration: reduceMotion() ? 0 : 1.6 });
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
