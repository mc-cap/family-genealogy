/* Whole-tree explorer. Map positions and editorial captions are encrypted with
   the collection. Every family link is drawn from the original relationships. */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const unique = (xs) => Array.from(new Set(xs));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const glyphs = {
    minus: "M4 12h16",
    plus: "M4 12h16 M12 4v16",
    expand: "M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5",
    fit: "M9 3v6H3M15 3v6h6M3 15h6v6M15 21v-6h6",
    close: "M5 5l14 14M19 5L5 19",
    person: "M4 21v-2a8 6 0 0 1 16 0v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
    search: "M21 21l-5-5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
    book: "M12 6Q8 2 2 4v14q6-2 10 2 4-4 10-2V4Q16 2 12 6v14",
  };
  const glyph = (k) =>
    `<svg width="19" height="19" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[k]}"/></svg>`;
  const tool = (cmd, label, k, text = "") =>
    `<button type="button" data-op="${cmd}" aria-label="${label}" title="${label}">${glyph(k)}${text ? "<span>" + text + "</span>" : ""}</button>`;
  function create({
    ex,
    family,
    lines,
    person,
    member,
    dates,
    doubt,
    paths,
    connected,
    esc,
    match,
    link,
    source,
    events,
    group,
    row,
    pageOf,
    picture,
    treeHeader,
    choice,
    media,
    entries,
  }) {
    const { positions, rail, inscriptions, dossiers = [] } = ex.overview;
    const generation = (p) => p.gen == null ? "Generation to confirm" : "Generation " + p.gen;
    const dx = 188,
      dy = 102,
      cw = 160,
      ch = 63;
    const pos = new Map(),
      couple = new Map(),
      households = new Map();
    let fallback = 0;
    family.forEach((x) => {
      const [a, b] = positions[x.id] || [18.8 + Math.floor(fallback / 14), fallback++ % 14];
      pos.set(x.id, { x: (a + 0.62) * dx, y: (b + 0.61) * dy });
    });
    const W = Math.max(...Array.from(pos.values(), (r) => r.x)) + 0.62 * dx,
      H = Math.max(...Array.from(pos.values(), (r) => r.y)) + 0.61 * dy;
    const coords = (x, y) => `left:${(x / W) * 100}%;top:${(y / H) * 100}%`;
    const partnerKey = (ids) => ids.slice().sort().join("|");

    // A segment belongs to the specific relationships that use it. This lets
    // the highlight stop at a selected child's fork, even in a large family.
    const graphic = [],
      unions = [];
    const attributes = (from, to) => `data-bond="${esc(from.join(" "))}" data-to="${esc(to.join(" "))}"`;
    function paint(side, from, to, path, soft = false, kind = "descent") {
      graphic.push(
        `<path class="line-${side} ${kind}${soft ? " tentative" : ""}" ${attributes(from, to)} d="${path}"/>`,
      );
    }
    const rings = '<circle cx="-3.8" cy="0" r="5.6"/><circle cx="3.8" cy="0" r="5.6"/>';
    const marriageKey = `<svg class="ring-key" width="22" height="15" viewBox="-11 -7.5 22 15" aria-hidden="true">${rings}</svg>`;

    for (const p of family) {
      const parents = p.parents.filter((id) => pos.has(id));
      if (parents.length) {
        const key = partnerKey(parents);
        if (!households.has(key)) households.set(key, { parents, children: [] });
        households.get(key).children.push(p);
      }
    }
    for (const p of family) {
      for (const id of p.spouses) {
        const k = partnerKey([id, p.id]);
        if (!pos.has(id) || couple.has(k)) continue;
        const a = pos.get(p.id),
          b = pos.get(id);
        const x = (a.x + b.x) / 2,
          y = (a.y + b.y) / 2;
        const ids = households.get(k)?.children.map((c) => c.id) || [];
        const side = member(id).side === p.side ? p.side : "both";
        couple.set(k, { x, y });
        // Only partners have a side-to-side link. End it at each card edge.
        const port = (t) => t.x + (Math.sign(x - t.x) * cw) / 2;
        paint(side, [p.id], [id, ...ids], `M${port(a)} ${y}H${x}`, false, "marriage");
        paint(side, [id], [p.id, ...ids], `M${port(b)} ${y}H${x}`, false, "marriage");
        unions.push(
          `<g class="union-rings" transform="translate(${x} ${y})" ${attributes([p.id], [id])}><rect x="-9" y="-6" width="18" height="12" rx="5"/>${rings}</g>`,
        );
      }
    }

    for (const [key, { parents, children }] of households) {
      const joint = couple.get(key);
      const a = joint || pos.get(parents[0]);
      const startY = a.y + (joint ? 0 : ch / 2);
      const side = member(parents[0]).side;
      const uncertain = (c) => parents.some((id) => doubt(c.id, id));
      const line = (kids, path) =>
        paint(
          side,
          parents,
          kids.map((c) => c.id),
          path,
          kids.every(uncertain),
        );
      const at = (c) => pos.get(c.id);
      // Draw a separate arm to each child, always entering from the top.
      function branch(kids, y) {
        for (const dir of [-1, 1]) {
          const ordered = kids.filter((c) => (at(c).x - a.x) * dir > 0).sort((c, d) => dir * (at(c).x - at(d).x));
          let x = a.x;
          ordered.forEach((c, i) => {
            const next = at(c).x;
            line(ordered.slice(i), `M${x} ${y}H${next}`);
            x = next;
          });
        }
        for (const c of kids) {
          const b = at(c);
          line([c], `M${b.x} ${y}V${b.y - ch / 2}`);
        }
      }
      if (parents.includes(rail) || parents.some((id) => ex.overview.rails?.includes(id))) {
        // Stacked siblings each turn down from a fork. A straight line between
        // facing cards would make two siblings read as a couple.
        const rows = unique(children.map((c) => at(c).y)).sort((y1, y2) => y1 - y2);
        let cursor = startY;
        for (const y of rows) {
          const shelf = y - dy / 2;
          line(
            children.filter((c) => at(c).y >= y),
            `M${a.x} ${cursor}V${shelf}`,
          );
          branch(
            children.filter((c) => at(c).y === y),
            shelf,
          );
          cursor = shelf;
        }
        continue;
      }
      const top = Math.min(...children.map((c) => at(c).y));
      if (children.length === 1 && Math.abs(at(children[0]).x - a.x) < 0.01) {
        line(children, `M${a.x} ${startY}V${top - ch / 2}`);
        continue;
      }
      const shelf = (a.y + top) / 2;
      line(children, `M${a.x} ${startY}V${shelf}`);
      branch(children, shelf);
    }
    graphic.push(...unions);
    const shortName = (id) => {
      if (!member(id).living) return person(id);
      return member(id)
        .name.replace(/\s+\(.*/, "")
        .trim();
    };
    const first = (id) => shortName(id).split(/[\s,]/)[0].split("-")[0];
    const datesLabel = (id) => {
      if (member(id).treeTag) return member(id).treeTag;
      const d = dates(id);
      if (d.length <= 23) return d;
      const start = member(id).born || "";
      const y = start.match(/\b(?:1[5-9]|20)\d{2}\b/);
      if (y && !/uncertain|active|before|after|bapt|fl\./i.test(start))
        return start.slice(0, 22).includes(y[0]) ? "Born " + (/c\.|circa|about/i.test(start) ? "c. " : "") + y[0] : "";
      return "";
    };
    // Size the two lines independently so even long given names stay intact
    // on the smallest branch cards. Measure once, never during a gesture.
    const ruler = document.createElement("canvas").getContext("2d");
    if (ruler) ruler.font = "500 100px Arial, sans-serif";
    const fitName = (name) => {
      const [given, ...surname] = name.split(/\s+/);
      const sizeLine = (line, tag) => {
        const width = ruler ? ruler.measureText(line).width / 100 : line.length * 0.62;
        return `<${tag} style="--em:${(width + 0.12).toFixed(3)}">${esc(line)}</${tag}>`;
      };
      return `<span class="fit-name">${sizeLine(given, "b")}${surname.length ? sizeLine(surname.join(" "), "small") : ""}</span>`;
    };
    const nodes = family
      .map((p) => {
        const { x, y } = pos.get(p.id),
          full = shortName(p.id),
          tiny = first(p.id),
          stories = connected(p.id);
        const initials = full
          .replace(/\s+of\s+.*/, "")
          .split(/\s+/)
          .map((w) => w[0])
          .slice(0, 2)
          .join("");
        const label = [full, p.contextLabel, dates(p.id)].filter(Boolean).join(" · ");
        return `<button type="button" class="map-person ${p.side} ${p.id === ex.root ? "map-root" : ""}" style="${coords(x, y)}" aria-label="${esc(label)}" aria-pressed="false" data-id="${esc(p.id)}" title="${esc(label)}">
       <span class="mono-name">${esc(initials)}</span><span class="small-name">${esc(tiny)}</span>
       <span class="full-name">${esc(full)}</span><span class="years-name">${esc(datesLabel(p.id))}</span>${fitName(full)}
       ${stories.length ? '<i class="has-tale"></i>' : ""}</button>`;
      })
      .join("");
    const headings = inscriptions
      .map(
        ([x, y, title, sub, side]) =>
          `<div class="map-caption ${side}" style="${coords((x + 0.62) * dx, (y + 0.61) * dy)}"><strong>${esc(title)}</strong><small>${esc(sub)}</small></div>`,
      )
      .join("");
    // The branch label stays clear of the parent lines at every zoom.
    const notes = dossiers.map((n) => {
      const at = coords((n.x + 0.62) * dx, (n.y + 0.61) * dy);
      return `<button type="button" class="branch-notes map-caption ${esc(n.side)}" data-notes="${esc(n.line)}"
        data-line="${esc(n.line)}" style="${at}"><strong>${esc(n.heading)}</strong><small>${esc(n.caption)}</small></button>`;
    }).join("");
    // On narrow screens the chart is an overview. The groups below it give
    // each name a full-sized link in the order used by the source document.
    function indexFor(n) {
      const entry = (id) => link("person/" + id, shortName(id));
      const sections = n.groups.map(([title, parents, ids, ref], i) => {
        const children = ids.map((id) => {
          const spouse = member(id).spouses.filter(member);
          return `<li>${entry(id)}${spouse.length ? `<span>${marriageKey}${spouse.map(entry).join(" · ")}</span>` : ""}</li>`;
        });
        return `<section aria-label="${esc(title)}"><span class="eyebrow">${link("source/" + ref, "Chart " + ref)} · ${ids.length} children</span>
          <h3>${parents.map(entry).join(" &amp; ")}</h3><ol>${children.join("")}</ol></section>`;
      });
      return `<div class="group-heading"><h2>${esc(n.heading)} families</h2>${link("story/" + n.story, "Read the story →", "follow")}</div>
        <div class="households">${sections.join("")}</div><button type="button" data-op="backchart">Back to the tree ↑</button>`;
    }
    const ornament = (asset, x, y, width) =>
      `<div class="map-engraving" aria-hidden="true" style="${coords((x + 0.62) * dx, (y + 0.61) * dy)};width:${(100 * width * dx) / W}%">${media(ex.assets[asset])}</div>`;
    const generationCount = Math.max(...family.map((x) => x.gen));
    const html = () => `<section class="folio panoramic">
      ${treeHeader("full-tree", "The family tree")}
      <div class="whole" aria-label="Explore the complete tree">
        <div class="whole-tools">
          <div class="who-find">${glyph("search")}<input type="search" id="find-in-tree" placeholder="Find a relative" aria-label="Find a relative on the tree" autocomplete="off" aria-controls="who-list" aria-expanded="false"><div id="who-list" hidden></div></div>
          <select id="pick-branch" aria-label="Focus on a branch">${choice("all", "All branches", true)}${choice("p", "Paternal line")}${choice("m", "Maternal line")}${[...lines.values()].map((l) => choice("line/" + l.id, l.short)).join("")}</select>
          <div class="whole-actions">${tool("me", "Find me on the tree", "person", "Me")}${tool("minus", "Zoom out", "minus")}<span class="magnification"></span>${tool("plus", "Zoom in", "plus")}${tool("fit", "Fit all people in view", "fit", "Fit all")}${tool("expand", "Expand tree", "expand")}</div>
        </div>
        <nav class="branch-links" aria-label="Branch documents" hidden></nav>
        <div class="world-window">
          <div class="world-viewport" tabindex="0" role="group" aria-label="Family tree with ${family.length} people. Drag to pan, pinch to zoom or use the arrow and plus and minus keys.">
            <div class="world">
             ${ornament("city", 1.4, 5.08, 3.15)}${ornament("books", 11.42, 2.42, 4.3)}
             <svg class="world-lines" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${graphic.join("")}</svg>
             ${headings}${notes}${nodes}
            </div>
          </div>
          <aside class="peek" aria-label="Selected relative" hidden></aside>
        </div>
        <div class="map-notes"><strong>${family.length} people · ${generationCount} generations</strong><div><span class="p">Paternal</span><span class="m">Maternal</span><span class="marriage-note">${marriageKey}Spouses</span><span class="dashed-note">Unconfirmed</span></div><small>Drag to move · Pinch or use + to zoom · Select a name</small></div>
      </div>
      <div class="branch-index" tabindex="-1" hidden></div>
    </section>`;
    let last = null;
    function mount(root, focus) {
      const box = $(".whole", root),
        branchLinks = $(".branch-links", box),
        index = $(".branch-index", root),
        vp = $(".world-viewport", box),
        world = $(".world", box),
        peek = $(".peek", box),
        filter = $("#pick-branch", box),
        input = $("#find-in-tree", box),
        results = $("#who-list", box);
      const buttons = new Map(Array.from(world.querySelectorAll("[data-id]"), (el) => [el.dataset.id, el]));
      const bonds = Array.from(world.querySelectorAll("[data-bond]"), (el) => ({
        el,
        from: el.dataset.bond.split(" "),
        to: el.dataset.to.split(" "),
      }));
      let x = 0,
        y = 0,
        z = 1,
        fit = 1,
        bg = 1,
        choiceId = null,
        previous = null,
        branch = null,
        atFit = true,
        ww = 0,
        hh = 0;
      // Use the extra height of portrait screens for breathing space at overview scale.
      let maxStretch = 1;
      function stretch(scale) {
        if (!branchLinks.hidden && ww < 720 && scale < 0.55) {
          // Keep the whole household in frame while using the extra height
          // on portrait screens for names. Return to natural spacing on zoom.
          const room = Math.min(3.8, hh / (5.58 * dy * scale));
          return 1 + Math.max(0, room - 1) * clamp((0.55 - scale) / 0.24, 0, 1);
        }
        return 1 + (maxStretch - 1) * clamp(1 - (scale - fit) / 0.54, 0, 1);
      }
      const live = new AbortController(),
        opts = { signal: live.signal };
      function visible() {
        const mobile = peek.offsetWidth > ww * 0.8;
        const width = ww - (!mobile && choiceId ? peek.offsetWidth : 0),
          height = hh - (mobile && choiceId ? peek.offsetHeight : 0);
        return { width, height };
      }
      function draw() {
        if (!ww || !hh) return;
        const sx = z,
          sy = z * bg;
        x = clamp(x, Math.min(0, ww - W * sx) - ww * 0.64, Math.max(0, ww - W * sx) + ww * 0.64);
        y = clamp(y, Math.min(0, hh - H * sy) - hh * 0.67, Math.max(0, hh - H * sy) + hh * 0.67);
        world.style.transform = `translate3d(${x}px,${y}px,0)`;
        world.style.width = W * sx + "px";
        world.style.height = H * sy + "px";
        world.style.setProperty("--cw", cw * sx + "px");
        world.style.setProperty("--ch", ch * sy + "px");
        world.style.setProperty("--type", clamp(6.4, (z < 0.54 ? 25 : 18) * z, 27) + "px");
        world.style.setProperty("--area", Math.sqrt(sx * sy));
        world.style.setProperty("--ring-scale", sx / sy);
        world.classList.toggle("compact-labels", !branchLinks.hidden && z >= 0.17 && z < 0.54);
        world.dataset.level = z < 0.235 ? "tiny" : z < 0.54 ? "small" : z < 0.8 ? "medium" : "large";
        $(".magnification", box).textContent = Math.round(z * 100) + "%";
        $("[data-op=minus]", box).disabled = z <= fit + 0.0001;
        $("[data-op=plus]", box).disabled = z >= 1.95;
      }
      function centre(target, scale = z) {
        const { width, height } = visible();
        z = clamp(scale, fit, 1.95);
        bg = stretch(z);
        x = width / 2 - target.x * z;
        y = height / 2 - target.y * z * bg;
        atFit = false;
        draw();
      }
      // If a phone can show the pair together, preserve their connection and
      // leave space for the selected outline. Never undo a reader's zoom.
      function focusRelative(id, scale) {
        const point = pos.get(id),
          partners = member(id).spouses.filter((key) => pos.has(key));
        const { width } = visible();
        if (partners.length === 1) {
          const partner = pos.get(partners[0]);
          const span = Math.abs(point.x - partner.x) + cw;
          const together = (width - 18) / span;
          if (together >= 0.66 && scale <= together + 0.001 && span * scale > width * 0.58) {
            centre({ x: (point.x + partner.x) / 2, y: point.y }, scale);
            return;
          }
        }
        centre(point, scale);
      }
      function size() {
        const oldW = ww,
          oldH = hh,
          center = { x: (oldW / 2 - x) / z, y: (oldH / 2 - y) / (z * bg) };
        ww = vp.clientWidth;
        hh = vp.clientHeight;
        maxStretch = ww < 720 ? clamp((hh * W) / (ww * H), 1, 2.25) : 1;
        bg = maxStretch;
        fit = Math.min(ww / W, hh / (H * bg));
        if (!oldW || atFit) showAll();
        else if (choiceId) focusRelative(choiceId, z);
        else centre(center, z);
      }
      function showAll() {
        z = fit;
        bg = maxStretch;
        x = (ww - z * W) / 2;
        y = (hh - H * z * bg) / 2;
        atFit = true;
        draw();
      }
      function adjust(scale, ax, ay) {
        const before = z,
          oldStretch = bg;
        z = clamp(scale, fit, 1.95);
        bg = stretch(z);
        x = ax - ((ax - x) * z) / before;
        y = ay - ((ay - y) * z * bg) / (before * oldStretch);
        atFit = false;
        if (z === fit && !choiceId && !branch) showAll();
        else draw();
      }
      function resetHighlight() {
        world.classList.toggle("branch-focus", Boolean(branch));
        const active = branch && dossiers.find((n) => filter.value === "line/" + n.line);
        index.hidden = branchLinks.hidden = !active;
        if (active && index.dataset.line !== active.line) {
          index.dataset.line = active.line;
          index.innerHTML = indexFor(active);
          branchLinks.innerHTML = `<button type="button" data-op="families">Families ↓</button>${active.records.map(([ref, title]) => link("source/" + ref, title)).join("")}${link("timeline/" + active.side + "/" + active.line, "Timeline →")}`;
        }
        for (const el of world.querySelectorAll("[data-notes]"))
          el.classList.toggle("muted", !!branch && !Array.from(branch).some((id) => member(id).lines.includes(el.dataset.notes)));
        $(".map-notes > strong", box).textContent =
          (branch ? branch.size + " of " : "") + family.length + " people · " + generationCount + " generations";
        for (const [id, b] of buttons) {
          b.classList.remove("pathnode", "selected");
          b.setAttribute("aria-pressed", "false");
          b.classList.toggle("muted", Boolean(branch && !branch.has(id)));
        }
        for (const { el, from, to } of bonds) {
          el.classList.remove("lit");
          el.classList.toggle("muted", !!branch && ![...from, ...to].some((id) => branch.has(id)));
        }
      }
      function highlight(id) {
        const route = paths.get(id) || [id];
        const trail = new Set(route);
        const steps = new Set(route.slice(1).map((v, i) => partnerKey([route[i], v])));
        for (const t of trail) buttons.get(t)?.classList.add("pathnode");
        buttons.get(id).setAttribute("aria-pressed", "true");
        buttons.get(id).classList.add("selected");
        for (const { el, from, to } of bonds) {
          if (from.some((a) => to.some((b) => steps.has(partnerKey([a, b]))))) el.classList.add("lit");
        }
      }
      function leavePeek(restore = true) {
        choiceId = null;
        peek.hidden = true;
        peek.innerHTML = "";
        resetHighlight();
        if (restore && previous) {
          ({ x, y, z, atFit } = previous);
          bg = stretch(z);
          if (atFit) showAll();
          else draw();
        }
        previous = null;
      }
      function focusBranch(val, manual = false) {
        if (manual) history.replaceState(null, "", val.startsWith("line/") ? "#full-tree/" + val.slice(5) : "#full-tree");
        leavePeek(false);
        filter.value = val;
        branch =
          val === "all"
            ? null
            : new Set(
                family
                  .filter((p) =>
                    val.startsWith("line/") ? p.lines.includes(val.slice(5)) : p.side === val || p.side === "both",
                  )
                  .map((p) => p.id),
              );
        resetHighlight();
        if (!branch || !branch.size) {
          showAll();
          return;
        }
        const pts = Array.from(branch, (k) => pos.get(k));
        const note = dossiers.find((n) => "line/" + n.line === val);
        const xx = pts.map((p) => p.x),
          yy = pts.map((p) => p.y);
        const xmin = Math.min(...xx),
          xmax = Math.max(...xx),
          ymin = Math.min(...yy),
          ymax = Math.max(...yy);
        const widthScale = Math.min(1.08, ww / (xmax - xmin + dx * 1.11));
        let scale = Math.min(widthScale, hh / ((ymax - ymin + dy * 1.5) * maxStretch));
        if (note) {
          scale = widthScale;
          while (scale > fit && scale * stretch(scale) * (ymax - ymin + dy) > hh) scale -= 0.01;
        }
        centre({ x: (xmin + xmax) / 2, y: (ymin + ymax) / 2 }, scale);
      }
      function relativeButton(id) {
        return `<button type="button" class="move-to" data-relative="${esc(id)}">${esc(person(id))}${doubt(id, choiceId) ? " ?" : ""}</button>`;
      }
      function openPerson(id, restore = false) {
        const p = member(id);
        if (!p) return;
        hideResults();
        if (branch && !branch.has(id)) {
          filter.value = "all";
          branch = null;
        }
        if (!choiceId) previous = { x, y, z, atFit };
        choiceId = id;
        resetHighlight();
        highlight(id);
        const stories = connected(id);
        const eventsFor = events.filter((t) => t.peopleIds.includes(id));
        const familyStory = entries.find((t) => t.kind === "chapters" && t.peopleIds?.includes(id));
        const childOf = p.parents.filter(member),
          spouses = p.spouses.filter(member),
          kids = p.children.filter(member);
        const summary = (
          p.biography.find((t) => t && !t.startsWith("Living family member")) ||
          p.shortBio ||
          p.biography[0] ||
          ""
        )
          .replace(/^(Documented roles and historical highlights|Archival note and verification status):\s*/, "")
          .replace(/\s*\[[\w-]+\]/g, "")
          .replace(/Recorded with (?:strict )?living-person privacy.*$/, "")
          .trim();
        const prose = summary.length > 345 ? summary.substring(0, 340).replace(/\s+\S*$/, "") + "…" : summary;
        const relations = (name, ids) =>
          ids.length ? `<div class="neighbours"><strong>${name}</strong>${ids.map(relativeButton).join("")}</div>` : "";
        const single = eventsFor.find((t) => t.evidence !== "Research lead") || familyStory;
        const firstDoc = p.sourceIds.map(source).find(Boolean);
        const fallback = single
          ? row("read/" + single.id, single.title, single.date || single.years, "", single.side)
          : firstDoc
            ? row("source/" + firstDoc.id, firstDoc.title, firstDoc.id, "", firstDoc.side)
            : "";
        const highlights = stories.length
          ? stories.map((s) => row(pageOf(s), s.title, s.place + " · " + s.year, picture(s), s.side)).join("")
          : fallback;
        peek.className = "peek " + p.side;
        const note = dossiers.find((n) => n.line === p.line);
        peek.innerHTML = `<header><span class="eyebrow">${esc(group(p.side))} · ${esc(generation(p))}</span>${tool("close", "Return to tree", "close")}</header>
          <h2>${esc(shortName(id))}</h2>
          ${dates(id) || p.contextLabel ? `<p class="when">${esc([p.contextLabel, dates(id)].filter(Boolean).join(" · "))}</p>` : ""}
          ${spouses.length ? `<div class="spouse-row">${marriageKey}<span>${spouses.length === 1 ? "Spouse" : "Spouses"}</span><div>${spouses.map(relativeButton).join("")}</div></div>` : ""}
          ${link("person/" + id, "Full profile & records →", "to-profile")}
          ${note ? `<button type="button" class="branch-jump" data-line="${esc(note.line)}">${esc(note.heading)} tree &amp; family charts →</button>` : ""}
          <p class="sketch">${esc(prose)}</p>
          ${highlights ? `<section class="reads"><h3>${stories.length ? "Family stories" : "From the archive"}</h3>${highlights}</section>` : ""}
          ${relations("Parents", childOf)}${relations("Children", kids)}
          ${(p.alsoKin || []).map((k) => relations(esc(k.label), [k.id])).join("")}
          ${relations(p.alsoKin?.length ? "Other siblings" : "Siblings", (p.siblings || []).filter((id) => !p.alsoKin?.some((k) => k.id === id)))}`;
        peek.hidden = false;
        peek.scrollTop = 0;
        ArchiveMedia.hydrate(peek);
        if (!restore) {
          const { width } = visible();
          const pair = spouses.length === 1 ? pos.get(spouses[0]) : null;
          const across = pair ? (width - 18) / (Math.abs(pos.get(id).x - pair.x) + cw) : Infinity;
          focusRelative(id, Math.max(z, Math.min(width < 720 ? 0.88 : 0.95, Math.max(0.68, across))));
        }
        $("button", peek).focus({ preventScroll: true });
      }
      function hideResults() {
        results.hidden = true;
        input.setAttribute("aria-expanded", "false");
      }
      function find() {
        const q = input.value.trim();
        if (!q) {
          hideResults();
          return;
        }
        const hits = family.filter((p) => match([person(p.id), p.name, p.aka, p.contextLabel, dates(p.id), p.birthPlace].join(" "), q));
        results.innerHTML =
          hits
            .map(
              (p) =>
                `<button type="button" data-go="${esc(p.id)}">${esc(shortName(p.id))}<small>${esc(p.contextLabel || dates(p.id) || generation(p))}</small></button>`,
            )
            .join("") || "<p>No matching relatives</p>";
        input.setAttribute("aria-expanded", "true");
        results.hidden = false;
        results.scrollTop = 0;
      }
      function pick(id) {
        if (!id || !member(id)) return;
        input.value = "";
        openPerson(id);
      }
      function expand() {
        box.classList.toggle("expanded");
        const on = box.classList.contains("expanded");
        const button = $("[data-op=expand]", box);
        button.title = on ? "Exit expanded view" : "Expand tree";
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-pressed", String(on));
        button.innerHTML = glyph(on ? "fit" : "expand");
        size();
      }
      function command(cmd) {
        const c = visible();
        if (cmd === "plus" || cmd === "minus")
          adjust(z * (cmd === "plus" ? 1.45 : 1 / 1.45), c.width / 2, c.height / 2);
        else if (cmd === "me") pick(ex.root);
        else if (cmd === "fit") focusBranch("all", true);
        else if (cmd === "families") {
          if (box.classList.contains("expanded")) expand();
          index.scrollIntoView({ block: "start" });
          index.focus({ preventScroll: true });
        }
        else if (cmd === "expand") expand();
        else if (cmd === "close") {
          leavePeek();
          vp.focus({ preventScroll: true });
        }
      }
      input.addEventListener("input", find);
      input.addEventListener("focus", find);
      filter.onchange = () => focusBranch(filter.value, true);
      index.addEventListener("click", (e) => {
        if (e.target.closest("[data-op=backchart]")) {
          box.scrollIntoView({ block: "start" });
          vp.focus({ preventScroll: true });
        }
      }, opts);
      document.addEventListener(
        "pointerdown",
        (e) => {
          if (!e.target.closest(".who-find")) hideResults();
        },
        opts,
      );
      box.addEventListener("click", (e) => {
        if (moved && e.detail && e.target.closest(".branch-notes")) {
          e.preventDefault();
          return;
        }
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.line) {
          focusBranch("line/" + b.dataset.line, true);
          vp.focus({ preventScroll: true });
        }
        if (b.dataset.op) command(b.dataset.op);
        if (b.dataset.go) pick(b.dataset.go);
        if (b.dataset.relative) pick(b.dataset.relative);
        if (b.dataset.id && (!e.detail || !moved)) pick(b.dataset.id);
      });
      document.addEventListener(
        "keydown",
        (e) => {
          if (document.querySelector("dialog[open]")) return;
          if (e.key === "Escape") {
            if (!results.hidden) {
              hideResults();
              input.focus();
              hideResults();
            } else if (choiceId) command("close");
            else if (box.classList.contains("expanded")) expand();
            return;
          }
          if (e.target === input || results.contains(e.target)) {
            if (e.key === "Enter" && e.target === input) {
              e.preventDefault();
              $("button", results)?.click();
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const next =
                e.target === input
                  ? $("button", results)
                  : e.key === "ArrowDown"
                    ? e.target.nextElementSibling
                    : e.target.previousElementSibling || input;
              next?.focus();
            }
          }
          if (!vp.contains(e.target)) return;
          if (e.key === "+" || e.key === "=") command("plus");
          else if (e.key === "-") command("minus");
          else if (e.key === "0") command("fit");
          else if (e.key.startsWith("Arrow")) {
            x += e.key === "ArrowRight" ? -60 : e.key === "ArrowLeft" ? 60 : 0;
            y += e.key === "ArrowDown" ? -60 : e.key === "ArrowUp" ? 60 : 0;
            atFit = false;
            draw();
          } else return;
          e.preventDefault();
        },
        opts,
      );
      for (const [id, btn] of buttons)
        btn.addEventListener("focus", () => {
          if (btn.matches(":focus-visible") && !pointers.size) {
            const target = pos.get(id);
            centre(target, Math.max(z, 0.72));
          }
        });
      const pointers = new Map();
      let moved = false,
        past,
        origin;
      function gesture() {
        const [a, b] = pointers.values();
        return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) } : { ...a, d: 0 };
      }
      vp.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || pointers.size > 1) return;
        if (!pointers.size) moved = false;
        else moved = true;
        e.target.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        past = origin = gesture();
      });
      vp.addEventListener("pointermove", (e) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const next = gesture(),
          r = vp.getBoundingClientRect();
        if (!moved && Math.hypot(next.x - origin.x, next.y - origin.y) < 5) return;
        moved = true;
        vp.classList.add("moving");
        if (next.d > 0 && past.d > 0) adjust((z * next.d) / past.d, past.x - r.left, past.y - r.top);
        x += next.x - past.x;
        y += next.y - past.y;
        past = next;
        atFit = false;
        draw();
      });
      const release = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size) past = origin = gesture();
        else vp.classList.remove("moving");
      };
      vp.onpointerup = vp.onpointercancel = vp.onlostpointercapture = release;
      vp.addEventListener(
        "wheel",
        (e) => {
          if (e.deltaY === 0) return;
          if (z === fit && e.deltaY > 0 && !box.classList.contains("expanded") && !e.ctrlKey) return;
          e.preventDefault();
          const r = vp.getBoundingClientRect();
          adjust(
            z * Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 24 : 1), -200, 200) * 0.0028),
            e.clientX - r.left,
            e.clientY - r.top,
          );
        },
        { passive: false },
      );
      size();
      if (focus && member(focus)) openPerson(focus);
      else if (focus && lines.has(focus)) focusBranch("line/" + focus);
      else if (last && last.ww === ww && last.hh === hh) {
        focusBranch(last.branch);
        if (last.choiceId) {
          openPerson(last.choiceId, true);
          previous = last.previous;
        }
        ({ x, y, z, atFit } = last);
        bg = stretch(z);
        draw();
      }
      const observer = new ResizeObserver(() => {
        if (ww !== vp.clientWidth || hh !== vp.clientHeight) size();
      });
      observer.observe(vp);
      return () => {
        last = { x, y, z, ww, hh, atFit, branch: filter.value, choiceId, previous };
        observer.disconnect();
        live.abort();
      };
    }
    return { html, mount };
  }
  window.WholeTree = { create };
})();
