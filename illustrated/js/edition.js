/* A single reading view over both family archives. All personal data, image
   references and captions are supplied by ArchiveVault after decryption. */
(() => {
  "use strict";
  const $ = (q, r = document) => r.querySelector(q),
    all = (q, r = document) => Array.from(r.querySelectorAll(q));
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const list = (a) => [...new Set(a.filter(Boolean))];
  const link = (url, text, cls = "") => `<a class="${cls}" href="#${esc(url)}">${esc(text)}</a>`;
  const eye = (s) => `<span class="eyebrow">${esc(s)}</span>`;
  const arrow = (name, by, title) =>
    `<button class="arr" data-action="${name}" data-by="${by}" aria-label="${esc(title)}">${by === 1 ? "→" : "←"}</button>`;
  const pair = (name, title) => arrow(name, -1, "Previous " + title) + arrow(name, 1, "Next " + title);
  const icon = (d) =>
    `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const icons = {
    search: icon('<circle cx="10" cy="10" r="7"/><path d="m15.5 15.5 6 6"/>'),
    lock: icon('<rect x="5" y="10" width="14" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>'),
    menu: icon('<path d="M2 6h20M2 12h20M2 18h20"/>'),
  };
  const action = (name, label, txt, cls = "") =>
    `<button class="${cls}" data-action="${name}" aria-label="${esc(label)}" title="${esc(label)}">${txt}</button>`;
  const splitDate = (t) => Number(String(t).match(/\b(1[5-9]\d\d|20\d\d)\b/)?.[0] || 0);
  const status = (x) =>
    ({
      family: "Family account",
      probable: "Probable",
      open: "Open question",
      documented: "Documented",
      verified: "Documented",
    })[x] || x;
  const choice = (val, text, selected) =>
    `<option value="${esc(val)}" ${selected ? "selected" : ""}>${esc(text)}</option>`;
  const tabs = (items, active, label) =>
    `<nav class="folio-tabs" aria-label="${label}">${items.map(([url, t]) => `<a href="#${url}" ${url === active ? 'aria-current="page"' : ""}>${esc(t)}</a>`).join("")}</nav>`;
  function start({ h, p, m, ex }, legacy) {
    const D = { p, m },
      years = h.parallel.years.map((s) => s.y),
      sides = ["p", "m"];
    const people = new Map(),
      records = new Map(),
      lines = new Map(),
      readings = new Map(),
      entries = [],
      studies = ex.stories;
    const allYears = Object.entries(ex.lives);
    const member = (id) => people.get(id);
    const person = (id) =>
      ex.names[id] ||
      member(id)
        ?.name.replace(/\s+\([^)]*\)/g, "")
        .trim() ||
      "";
    const dates = (id) =>
      ex.lives[id]?.join("–") || ex.extraDates[id] || (member(id)?.years === "?" ? "" : member(id)?.years) || "";
    const generation = (g) => g == null ? "Generation to confirm" : "Generation " + g;
    const hasNotes = (line) => ex.overview.dossiers?.some((n) => n.line === line);
    const group = (s) => (s === "m" ? "Maternal" : s === "p" ? "Paternal" : "Both branches");
    const label = (s) => (s === "m" ? ex.mLabel : ex.pLabel);
    const source = (id) => records.get(id);
    const story = (k) => studies.find((x) => x.key === k);
    const pageOf = (x) => x.special || "story/" + x.key;
    const media = (ref, alt = "", thumb = false, eager = false) => ArchiveMedia.tag(ref, { alt, thumb, eager });
    const picture = (s, eager = false) => media(ex.assets[s.art] || source(s.art)?.image, "", !ex.assets[s.art], eager);
    const proof = (a, b) =>
      ex.uncertain.includes(a + "/" + b) || Boolean(member(a)?.parentEdgeDashed && member(a).parents.includes(b));
    const doubt = (a, b) => proof(a, b) || proof(b, a);
    for (const side of sides) {
      const db = D[side];
      db.lines.forEach((l) => lines.set(l.id, { ...l, side }));
      for (const item of db.people) {
        const old = member(item.id);
        const x = old || { ...item, side, children: [], lines: [item.line, ...(item.alsoLines || [])] };
        if (old) {
          for (const f of ["parents", "spouses", "sourceIds", "biography", "roles"])
            x[f] = list([...(x[f] || []), ...(item[f] || [])]);
          x.lines = list([...x.lines, item.line]);
          x.side = "both";
        }
        people.set(item.id, x);
      }
      for (const r of db.sources.concat(side === "p" ? ex.extra : []))
        records.set(r.id, { ...r, side, extra: ex.extra.includes(r) });
      for (const k of ["chapters", "essays", "ledger", "timeline", "houses"])
        db[k].forEach((a, i) => {
          const id = side + "-" + k + "-" + i;
          const r = {
            ...a,
            id,
            side,
            kind: k,
            title: a.title || a.name || a.target,
            stamp: splitDate(a.date),
            original: a.id,
          };
          readings.set(id, r);
          entries.push(r);
        });
    }
    const family = [...people.values()],
      docs = [...records.values()];
    for (const x of family) {
      for (const parent of x.parents) if (member(parent)) member(parent).children.push(x.id);
      for (const spouse of x.spouses)
        if (member(spouse) && !member(spouse).spouses.includes(x.id)) member(spouse).spouses.push(x.id);
    }
    for (const x of studies) x.side = member(x.people[0]).side;
    for (const x of family) {
      if (x.childOrder) x.children.sort((a,b) => x.childOrder.indexOf(a) - x.childOrder.indexOf(b));
    }
    // A family can confirm kinship before the exact line of descent is known.
    const adjacent = (x) => list([...x.parents, ...x.children, ...x.spouses, ...(x.alsoKin || []).map((k) => k.id)]).filter(member);
    const kinLabel = (from, to) => member(from)?.alsoKin?.find((k) => k.id === to)?.label;
    const paths = new Map([[ex.root, [ex.root]]]);
    for (const [id, path] of paths)
      for (const other of adjacent(member(id))) if (!paths.has(other)) paths.set(other, [...path, other]);
    const eventOrder = (e) => e.order ?? e.stamp * 10000;
    const events = entries.filter((e) => e.kind === "timeline").sort((a, b) => eventOrder(a) - eventOrder(b));
    const norm = (t) =>
      String(t)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
    const aliases = ex.aliases.map(norm);
    function match(t, q) {
      const value = norm(t);
      return norm(q)
        .split(" ")
        .every((word) => (aliases.includes(word) ? aliases.some((n) => value.includes(n)) : value.includes(word)));
    }
    const nameLink = (id) => link("person/" + id, person(id), "personlink " + member(id)?.side);
    const cite = (t) =>
      esc(t).replace(/\[([A-Za-z0-9_-]+)\]/g, (s, id) => (source(id) ? link("source/" + id, s, "citation") : s));
    const textBlock = (paras) =>
      `<div class="copy">${paras
        .filter(Boolean)
        .map((t) => `<p>${cite(t)}</p>`)
        .join("")}</div>`;
    const controls = [
      ["stories", "Stories"],
      ["full-tree", "Family tree"],
      ["atlas", "Atlas"],
      ["collection", "Collection"],
    ];
    const kinds = [
      ["collection", "Records"],
      ["timeline", "Timeline"],
      ["reading", "Chapters & essays"],
      ["research", "Research"],
      ["archives", "Both archives"],
    ];
    const treeNav = [
      ["full-tree", "Full tree"],
      ["tree", "Direct line"],
      ["family", "People"],
      ["generations", "By generation"],
      ["lives", "Overlapping lives"],
    ];
    const more = [
      ["parallel", "Parallel lives"],
      ["compare", ex.registerTitle],
      ["ink", h.ink.title],
      ["objects", h.objects.title],
      ["alliances", h.alliances.title],
      ["archives", "Original archives"],
    ];
    const shell = $("#portal-shell");
    const leaf = $(".sprig").outerHTML;
    shell.innerHTML = `<header class="ed-bar hub-bar">
      <a href="#top" class="brand">${leaf}<span>The Family Archive</span></a>
      <nav aria-label="Main">${controls.map(([url, t]) => link(url, t)).join("")}</nav>
      <div class="utils">${action("search", "Search the archive", icons.search + "<span>Search</span>")}${action("lock", "Lock archive", icons.lock)}${action("menu", "Menu", icons.menu)}</div>
    </header>
    <main id="edition" tabindex="-1"></main>
    ${Object.keys(legacy.rooms)
      .map((id) => `<section class="room ${id === "atlas" ? "room-atlas" : ""}" id="${id}" hidden></section>`)
      .join("")}
    <footer class="ed-foot"><div>${leaf}${link("top", "The Family Archive")}</div><nav aria-label="All sections">${[...controls, ...treeNav.slice(1), ...kinds.slice(1, -1), ...more].map(([u, t]) => link(u, t)).join("")}</nav><p>Private family collection · ${family.length} people · ${docs.length} records and references</p></footer>
    <dialog id="reader" aria-labelledby="dialogtitle"></dialog>
    <dialog class="lightbox" id="lightbox"></dialog>`;
    const main = $("#edition"),
      dialog = $("#reader");
    const byId = (keys, fn) =>
      keys
        .filter((k) => member(k))
        .map((k) => fn(k))
        .join("");
    const page = (title, nav = "", intro = "") =>
      `<div class="pagehead"><h1>${esc(title)}</h1>${nav}</div>${intro ? `<p class="intro">${esc(intro)}</p>` : ""}`;
    const deck = (title, inside, cls = "") =>
      inside ? `<section class="deck ${cls}"><h2>${esc(title)}</h2><div>${inside}</div></section>` : "";
    const wrap = (inside, cls = "") => `<div class="folio ${cls}">${inside}</div>`;
    const row = (url, t, meta = "", img = "", side = "p", summary = "") =>
      `<a class="ed-row ${side}" href="#${esc(url)}">${img}<div>${meta ? eye(meta) : ""}<h3>${esc(t)}</h3>${summary ? `<p>${esc(summary)}</p>` : ""}</div><span aria-hidden="true">→</span></a>`;
    const docPic = (r) => (r.image ? media(r.image, "", !r.extra) : "");
    const sourceRow = (r) =>
      row("source/" + r.id, r.title, [r.id, r.date].filter(Boolean).join("  /  "), docPic(r), r.side);
    const readingRow = (x) =>
      row(
        "read/" + x.id,
        x.title,
        [group(x.side), x.date || x.years || x.kicker || x.status, x.evidence].filter(Boolean).join("  /  "),
        "",
        x.side,
      );
    const peopleRows = (arr, base) =>
      byId(list(arr), (id) =>
        row(
          "person/" + id,
          person(id),
          [dates(id), member(id).contextLabel, kinLabel(base, id), base && doubt(base, id) ? "Under review" : ""].filter(Boolean).join("  ·  "),
          "",
          member(id).side,
        ),
      );
    const recordRows = (refs) => list(refs).map(source).filter(Boolean).map(sourceRow).join("");
    const related = (items) =>
      items.length
        ? `<div class="related">${items.map((x) => row(pageOf(x), x.title, x.place + " / " + x.year, picture(x), x.side)).join("")}</div>`
        : "";
    const connected = (id) => studies.filter((x) => x.people.includes(id));
    const viewer = (u, text, img, cls = "") =>
      `<a href="#${u}" class="feature ${cls}">${img}<span>${esc(text)} →</span></a>`;
    const artwork = (s) => ["city", "grove", "books", "flowers"].includes(s.art);
    const card = (s) =>
      `<a href="#${pageOf(s)}" class="tile ${s.side} ${artwork(s) ? "drawing" : ""}"><div>${picture(s)}</div>${eye(s.place + "  /  " + s.year)}<h3>${esc(s.title)} <span>→</span></h3><p>${esc(s.sub)}</p></a>`;
    const sideOptions = (current = "all") =>
      [
        ["all", "Both branches"],
        ["p", "Paternal archive"],
        ["m", "Maternal archive"],
      ]
        .map(([v, t]) => choice(v, t, current === v))
        .join("");
    const onSide = (item, v) => v === "all" || item.side === "both" || item.side === v;
    let spread = years.length - 1,
      shared = 0,
      ageYear = 1928,
      selected = [...ex.defaults],
      magnify = 1;
    function parallel() {
      const year = years[spread];
      return `<div class="coast">
      ${media(
        ex.assets.coast,
        ex.home
          .at(-1)
          .map((s) => s[0])
          .join(" & ") +
          " · " +
          years.at(-1) +
          " / Illustration",
        false,
        true,
      )}
      <div class="mast-year"><h1 class="eyebrow">Parallel lives</h1><div>${arrow("year", -1, "Previous year")}<strong aria-live="polite">${year}</strong>${arrow("year", 1, "Next year")}</div></div>
      </div>
      <div class="pairing" aria-live="polite">${ex.home[spread].map(([place, house, first, blurb, id], i) => `<section class="${sides[i]}">${eye(house + "   /   " + group(sides[i]))}<h2 class="${place.length > 10 ? "long-place" : ""}">${esc(place)}</h2><p>${esc(blurb)}</p>${link("person/" + id, "Follow " + first + "  →", "follow")}</section>`).join("")}</div>
      <div class="yr-list" role="group" aria-label="Compare both families by year">${years.map((y, i) => `<button data-action="year" data-index="${i}" aria-pressed="${i === spread}">${y}</button>`).join("")}</div>
      ${
        spread !== years.length - 1
          ? `<p class="coast-caption">Illustration · ${esc(
              ex.home
                .at(-1)
                .map((v) => v[0])
                .join(" & "),
            )}, ${years.at(-1)}</p>`
          : ""
      }<div class="yr-info">${link("parallel/" + year, "Read both accounts in " + year + " →")}${link("atlas/" + year, "See the map →")}</div>`;
    }
    function home() {
      const stats = [
        [family.length, "people", "family"],
        [lines.size, "family lines", "generations"],
        [docs.length, "records & references", "collection"],
        [events.length, "dated events", "timeline"],
        [studies.length, "stories", "stories"],
      ];
      return (
        `<div id="cover">${parallel()}</div>` +
        wrap(`<div class="section-top"><h2>From the archive</h2>${link("stories", "All " + studies.length + " stories →")}</div>
        <div class="tiles">${[0, 1, 2, 3, 6, studies.length - 1].map((i) => card(studies[i])).join("")}</div>
        <nav class="numbers" aria-label="Explore the archive">${stats.map(([n, t, u]) => `<a href="#${u}"><b>${n}</b>${t}</a>`).join("")}</nav>
        <div class="doorways">${sides.map((k, i) => `<div class="${k}">${eye(group(k) + " line")}<h2>${esc(label(k))}</h2><p>${esc(h.archives.cards[i].route)}</p>${link("family/" + k, "See the family →")}<a href="${h.sides[k].base}">Original archive →</a></div>`).join("")}</div>`)
      );
    }
    function stories(side) {
      const visible = studies.filter((s) => onSide(s, side));
      return wrap(
        page(
          "Family stories",
          tabs(
            [
              ["stories", "All stories"],
              ["stories/p", ex.pLabel],
              ["stories/m", ex.mLabel],
            ].map(([u, t]) => [u, t]),
            "stories" + (side === "all" ? "" : "/" + side),
            "Filter stories",
          ),
        ) +
          `<div class="tiles">${visible.map(card).join("")}</div>` +
          deck(
            "Keep reading",
            more
              .slice(0, 5)
              .map(([u, t]) => row(u, t))
              .join(""),
          ),
      );
    }
    function detail(s) {
      const next =
        ex.related[s.key]?.map(story) ||
        studies
          .filter((x) => x !== s && x.side === s.side)
          .sort(
            (a, b) =>
              b.people.filter((i) => s.people.includes(i)).length - a.people.filter((i) => s.people.includes(i)).length,
          )
          .slice(0, 2);
      return wrap(
        `<div class="backrule">${link("stories/" + s.side, "←  " + label(s.side))}</div>
        <article class="feature-head">
        <div>${eye(group(s.side) + " line   /   " + s.place)}<h1>${esc(s.title).replace(/(\d+ books)$/, "<em>$1</em>")}</h1>
        <p>${esc(s.sub)}</p>${link("source/" + s.refs[0], s.action + "  →", "follow")}</div>
        ${artwork(s) ? `<div class="drawn">${picture(s, true)}</div>` : viewer("source/" + s.refs[0], s.refs[0] + " · " + s.year, picture(s, true))}</article>
        ${related(next)}
        <div class="two"><div>${eye(s.place + "   /   " + s.year)}${textBlock(s.paragraphs)}${splitDate(s.year) ? link("atlas/" + splitDate(s.year), "See the atlas in " + splitDate(s.year) + "  →", "follow") : ""}
        ${deck("In this story", peopleRows(s.people))}</div><div>${deck("Read the evidence", recordRows(s.refs))}</div></div>`,
        s.side,
      );
    }

    function sharedStory() {
      const x = story(ex.connections[shared]);
      return `<div class="joint-inner"><a href="#${pageOf(x)}">${picture(x)}<div>${eye("Shared record    /    " + x.place + ", " + x.year)}<h2>${esc(x.title)}</h2><p>${esc(x.sub)}</p><u>Read the story →</u></div></a><div>${pair("shared", "connection")}</div></div>`;
    }
    const treeHeader = (a, t) => page(t, tabs(treeNav, a, "Family tree views"));
    const overviewMap = WholeTree.create({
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
    });
    let closeMap;
    function tree(root) {
      const focus = member(root),
        home = root === ex.root;
      function node(id, depth, side, n, child) {
        const x = member(id);
        const inner = depth < 3;
        const name = x
          ? inner && (home || person(id).length > 14)
            ? person(id).split(" ")[0]
            : person(id)
          : "Not recorded";
        const rel = x
          ? home && inner
            ? depth === 1
              ? ["Father", "Mother"][n]
              : ["Grandfather", "Grandmother"][n]
            : dates(id) || status(x.status)
          : home && depth === 3
            ? ["Great-grandfather", "Great-grandmother"][n]
            : "Parent";
        const namePart = `<a class="twig ${!x ? "unknown" : ""}" href="${x ? "#person/" + id : "#research/" + side}" data-point data-uncertain="${!x || doubt(id, child)}">
          <span>${esc(name)}${x && home && ex.stories[2].people.includes(id) ? '<i aria-label="Shared photograph">1</i>' : ""}</span><small>${esc(rel)}</small></a>`;
        const further = inner
          ? `<div class="fork">${[0, 1].map((k) => node(x?.parents[k], depth + 1, side, k, id)).join("")}</div>`
          : "";
        return `<div class="limb depth${depth}">${namePart}${further}</div>`;
      }
      const options = [...paths.keys()]
        .filter((id) => member(id).parents.length)
        .map((id) =>
          choice(id, person(id) + " · " + (dates(id) || generation(member(id).gen)).slice(0, 22), id === root),
        )
        .join("");
      return (
        wrap(
          treeHeader("tree", home ? "My ancestors" : "Ancestors") +
            `<div class="treebar">${sides.map((k, i) => `<span class="${k}">${eye(home ? group(k) + " line" : person(focus.parents[i]) || "Unknown parent")}</span>`).join("")}</div>
        <section class="familyview" aria-label="Four generations of ancestors">
        <svg class="connectors" aria-hidden="true"></svg>
        <a class="centre" href="#person/${root}" data-point><b>${esc(
          person(root)
            .split(" ")
            .map((w) => w[0])
            .slice(0, 2)
            .join(""),
        )}</b><strong>${esc(person(root))}</strong>${eye(home ? "You" : "Selected")}</a>
        ${sides.map((side, n) => `<div class="wing ${side}">${eye(home ? group(side) + " line" : person(focus.parents[n]) || "Unknown parent")}${node(focus.parents[n], 1, side, n, root)}</div>`).join("")}</section>
        <div class="treefoot"><div><span class="stroke"></span> Recorded relationship</div><div><span class="stroke dash"></span> Unconfirmed or incomplete</div>
          <label>Start from <select id="focusPerson" aria-label="Centre the tree on a relative">${options}</select></label>${home ? "" : link("tree", "Reset")}</div>`,
          "trees",
        ) +
        `<section id="shared" class="joint">${sharedStory()}</section>` +
        wrap(
          `<div class="underlinks">${link("generations", "Browse all " + Math.max(...family.map((x) => x.gen)) + " generations →")}${link("alliances", h.alliances.title + " →")}</div>`,
        )
      );
    }
    function connectors() {
      const panel = $(".familyview");
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      const mobile = matchMedia("(max-width: 900px)").matches;
      const lines = [];
      const point = (el, dir = 0) => {
        const r = el.getBoundingClientRect();
        return [r.left - rect.left + (r.width * (1 + dir)) / 2, r.top - rect.top + r.height / 2];
      };
      for (const el of all(".limb", panel)) {
        const side = el.closest(".wing").classList.contains("p") ? "p" : "m";
        const child = el.parentElement.closest(".limb");
        const a = child ? child.firstElementChild : $(".centre b", panel),
          b = el.firstElementChild;
        if (mobile && !child) continue;
        const dir = !mobile && side === "p" ? -1 : 1;
        const [x, y] = point(a, dir),
          [xx, yy] = point(b, -dir),
          mid = (x + xx) / 2;
        lines.push(
          `<g class="${side}"><path d="M${x},${y} C${mid},${y} ${mid},${yy} ${xx},${yy}" ${b.dataset.uncertain === "true" ? 'stroke-dasharray="3 4"' : ""}/><circle cx="${xx}" cy="${yy}" r="2.3"/></g>`,
        );
      }
      $(".connectors", panel).innerHTML = lines.join("");
    }
    const treeRow = (x) =>
      row(
        "person/" + x.id,
        person(x.id),
        [dates(x.id), x.contextLabel || lines.get(x.line)?.short].filter(Boolean).join("   /   "),
        "",
        x.side,
      );
    function directory(mode, side, line = "all") {
      const gen = mode === "generations";
      return wrap(
        treeHeader(mode, gen ? "By generation" : "Whole family") +
          `<div class="filters"><input type="search" id="filter" aria-label="Find a relative" placeholder="Find a relative or place"><select id="side" aria-label="Side of the family">${sideOptions(side)}</select><select id="branch" aria-label="Family line">${choice("all", "All lines", line === "all")}${[...lines.values()].map((l) => choice(l.id, l.short, l.id === line)).join("")}</select></div><div id="listing" data-mode="${mode}"></div>`,
      );
    }
    function profile(x) {
      const id = x.id;
      const path = paths.get(id) || [];
      const relatedEvents = events.filter((e) => e.peopleIds.includes(id));
      const way = path
        .map(
          (key, i) =>
            `${i ? `<small class="${doubt(path[i - 1], key) ? "soft" : ""}">${esc(kinLabel(path[i - 1], key)?.toLowerCase() || (member(key).spouses.includes(path[i - 1]) ? "spouse" : member(key).children.includes(path[i - 1]) ? "parent" : "child"))}${doubt(path[i - 1], key) ? " ?" : ""} →</small>` : ""}${nameLink(key)}`,
        )
        .join("");
      const treeLink = x.parents.length
        ? link("tree/" + id, "See ancestors →", "follow")
        : link("family/" + x.side, "See family →", "follow");
      const overview = x.living
        ? list(
            x.biography
              .map((t) => t.replace(/Recorded with (?:strict )?living-person privacy.*$/, "").trim())
              .filter(
                (t, i, a) =>
                  !t.startsWith("Living family member (") ||
                  i === a.findIndex((v) => v.startsWith("Living family member (")) ||
                  (t.includes("born ") && !a[0].includes(", ")),
              ),
          )
        : x.biography.map((t) =>
            t.replace(/^(Documented roles and historical highlights|Archival note and verification status):\s*/, ""),
          );
      const about = overview.length ? textBlock(list(overview)) : textBlock([x.shortBio]);
      return wrap(
        `<div class="backrule">${link("full-tree", "←  Family tree")}${link("family/" + x.side + "/" + x.line, lines.get(x.line)?.short || "All lines")}</div>
      <div class="profile">${eye(group(x.side) + " · " + generation(x.gen) + "  /  " + status(x.status))}<h1>${esc(person(id))}</h1>
      ${person(id) !== x.name && !x.living ? `<p>${esc(x.name)}</p>` : ""}<p>${esc([x.contextLabel, x.living ? x.years : dates(x.id)].filter(Boolean).join(" · "))}</p>${treeLink} ${link("full-tree/" + id, "Find in full tree →", "follow mapjump")}
      ${hasNotes(x.line) ? link("full-tree/" + x.line, lines.get(x.line).short + " branch →", "follow") : ""}</div>
      ${path.length > 1 ? `<div class="routebox">${eye("Connection to " + person(ex.root))}<div>${way}</div></div>` : ""}
      <div class="two"><div>${about}
        ${
          !x.living && x.facts?.length
            ? `<details><summary>Dates, places & research notes</summary><dl>${[
                ["Born", x.born],
                ["Died", x.died],
                ...x.facts.map((f) => [f.label, f.value]),
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${cite(v)}</dd>`)
                .join("")}</dl></details>`
            : ""
        }
        ${deck("Parents", peopleRows(x.parents, id))}${deck("Spouses", peopleRows(x.spouses, id))}${deck("Children", peopleRows(x.children, id))}
        ${deck("Siblings", peopleRows(x.siblings || [], id))}
        ${deck("Family connections", peopleRows((x.alsoKin || []).map((k) => k.id).filter((k) => !x.siblings?.includes(k)), id))}
        ${deck("In the timeline", relatedEvents.filter((t) => t.evidence !== "Research lead").map(readingRow).join(""))}
        ${deck("Research leads", relatedEvents.filter((t) => t.evidence === "Research lead").map(readingRow).join(""))}
        ${deck(
          "Further reading",
          entries
            .filter((e) => ["chapters", "essays"].includes(e.kind) && e.peopleIds?.includes(id))
            .map(readingRow)
            .join(""),
        )}</div>
        <div>${deck(
          "Family stories",
          connected(id)
            .map((s) => row(pageOf(s), s.title, s.year, picture(s), s.side))
            .join(""),
        )}
        ${deck("Records & context", recordRows(x.sourceIds)) || `<div class="note">No source is linked to this profile yet. ${link("research/" + x.side, "See research notes →")}</div>`}
        ${link("generations", "Browse all generations →", "follow")}</div></div>`,
        x.side,
      );
    }
    function collection(mode, side) {
      const sections = {
        collection: "The collection",
        timeline: "Family timeline",
        reading: "The family histories",
        research: "Research notebook",
      };
      const typeOpts = {
        collection: [
          ["all", "Every format"],
          ["image", "Scans & photographs"],
          ["text", "Text & references"],
        ],
        reading: [
          ["all", "All reading"],
          ["chapters", "Chapters"],
          ["essays", "Essays"],
          ["houses", "Ancestral houses"],
        ],
      };
      const opts = typeOpts[mode] || [];
      return wrap(
        page(sections[mode], tabs(kinds, mode, "Browse the collection")) +
          (mode === "research" ? insights() : "") +
          `<div class="filters"><input type="search" id="filter" aria-label="Search this section" placeholder="Search names, places or dates"><select aria-label="Family branch" id="side">${sideOptions(side)}</select>${opts.length ? `<select id="kind" aria-label="Filter by format">${opts.map(([v, t]) => choice(v, t)).join("")}</select>` : ""}</div>
      <div id="listing" data-mode="${mode}"></div>`,
      );
    }
    function insights() {
      const chart = (s) => {
        const subset = D[s].people;
        const total = subset.length;
        const cited = subset.filter((x) => x.sourceIds.length).length;
        return `<div class="${s}">${eye(group(s) + " archive")}<h3>${esc(label(s))}</h3>
        <p>${cited} of ${total} profiles link to a record</p><div class="meter"><b style="width:${(100 * cited) / total}%"></b></div>
        ${link("family/" + s, "People →")} ${link("collection/" + s, "Sources →")}</div>`;
      };
      return `<div class="insights">${sides.map(chart).join("")}</div>
      <p class="note">The two archives share ${p.people.length + m.people.length - family.length} people. These figures count linked records, including supporting context and research leads. ${link("lives", "Compare lifetimes →")}</p><h2>Open questions</h2>`;
    }
    function showListing() {
      const container = $("#listing");
      if (!container) return;
      const mode = container.dataset.mode,
        q = $("#filter").value.trim(),
        side = $("#side").value;
      const kind = $("#kind")?.value || "all",
        branch = $("#branch")?.value || "all";
      let result,
        content = "",
        noun = "";
      const keep = (x) => onSide(x, side) && (!q || match(JSON.stringify(Object.values(x)), q));
      if (mode === "family" || mode === "generations") {
        noun = "people";
        result = family
          .filter((x) => keep(x) && (branch === "all" || x.lines.includes(branch)))
          .sort((a, b) => person(a.id).localeCompare(person(b.id)));
        if (mode === "generations") {
          const gens = [...new Set(result.map((x) => x.gen))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
          content = gens
            .map((g) =>
              deck(
                generation(g),
                `<div class="roster">${result
                  .filter((x) => x.gen === g)
                  .map(treeRow)
                  .join("")}</div>`,
              ),
            )
            .join("");
        } else content = `<div class="roster">${result.map(treeRow).join("")}</div>`;
      } else {
        let pool =
          mode === "collection"
            ? docs
            : mode === "timeline"
              ? events
              : entries.filter((e) =>
                  mode === "reading" ? ["chapters", "essays", "houses"].includes(e.kind) : e.kind === "ledger",
                );
        result = pool.filter(
          (x) =>
            keep(x) && (kind === "all" || (kind === "image" ? x.image : kind === "text" ? !x.image : x.kind === kind)),
        );
        noun = {
          collection: "records and references",
          timeline: "events",
          reading: "texts",
          research: "research questions",
        }[mode];
        content = `<div class="listing ${mode}">${result.map((x) => (mode === "collection" ? sourceRow(x) : mode === "research" ? `<details class="${x.side}"><summary>${eye(group(x.side) + "  /  " + x.status)}${esc(x.title)}</summary>${textBlock([x.detail])}</details>` : readingRow(x))).join("")}</div>`;
      }
      container.innerHTML =
        `<p class="note" role="status">${result.length} ${noun} ${result.length ? "" : " · Try a different spelling or remove a filter."}</p>` +
        content;
      ArchiveMedia.hydrate(container);
    }
    function reading(x) {
      const section = x.kind === "ledger" ? "research" : x.kind === "timeline" ? "timeline" : "reading";
      const body = x.paragraphs || [x.desc, x.detail, x.summary, x.deepest];
      const branchNote = ex.overview.dossiers?.find((n) => x.peopleIds?.some((id) => member(id)?.line === n.line));
      return wrap(
        `<div class="backrule">${link(section, "←  " + kinds.find((t) => t[0] === section)[1])}</div><div class="profile">${eye([group(x.side), x.date || x.kicker || x.years || x.status, x.evidence].filter(Boolean).join("   /   "))}<h1>${esc(x.title)}</h1><p>${esc(x.place)}</p></div>
      <div class="two"><div>${textBlock(body)}${x.breakthrough ? deck("Research note", textBlock([x.breakthrough])) : ""}
      ${branchNote ? `<p>${link("full-tree/" + branchNote.line, branchNote.heading + " branch & research →", "follow")}</p>` : ""}
      ${x.stamp && !x.evidence ? link("atlas/" + x.stamp, "See the map in " + x.stamp + " →", "follow") : ""}</div><div>
      ${deck(x.evidence === "Research lead" ? "Related profiles" : "People", peopleRows(x.peopleIds || []))}${deck("Records", recordRows(x.sourceIds || []))}
      ${deck(
        "Also in this section",
        entries
          .filter((k) => k.kind === x.kind && k.side === x.side && k !== x)
          .slice(0, 3)
          .map(readingRow)
          .join(""),
      )}</div></div>`,
        x.side,
      );
    }
    function record(r) {
      const relevant = studies.filter((s) => s.refs.includes(r.id));
      const groupNote = ex.overview.dossiers?.find((n) => n.records?.some(([ref]) => ref === r.id));
      const img = r.image
        ? `<button class="docimage" data-action="zoom" data-record="${r.id}">${media(r.image, r.title, false, true)}<span>Enlarge scan  ⤢</span></button>`
        : "";
      const plate = h.ink.plates.find((s) => s.source === r.id);
      return wrap(
        `<div class="backrule">${link("collection", "←  All records")}${plate ? link("ink", "Annotated pages →") : ""}</div>
      <div class="profile">${eye(group(r.side) + "   /   " + r.id + "   /   " + status(r.status))}<h1>${esc(r.title)}</h1><p>${esc(r.date)}</p></div>
      <div class="two"><div>${img}${eye(r.category || "Reference")}${textBlock([r.summary])}
      ${r.transcription ? deck("From the record", `<div class="transcript">${cite(r.transcription)}</div>`) : ""}
      ${plate ? deck("Reading the page", textBlock([plate.note, ...plate.spots.filter((t) => t.key).flatMap((t) => [t.o, t.e])])) : ""}
      </div><div>${deck("Reference", textBlock([r.archive]))}
      ${groupNote ? deck("Follow the chart", row("full-tree/" + groupNote.line, groupNote.heading + " family tree", groupNote.caption, "", groupNote.side) + recordRows(groupNote.records.map(([ref]) => ref).filter((ref) => ref !== r.id))) : ""}
      ${r.url?.startsWith("https://") ? `<a class="follow" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Open original source ↗</a>` : ""}
      ${deck("In the stories", relevant.map((s) => row(pageOf(s), s.title, s.place + " · " + s.year, picture(s), s.side)).join(""))}
      ${deck("Related people", peopleRows(family.filter((x) => x.sourceIds.includes(r.id)).map((x) => x.id)))}
      ${deck(
        "On the timeline",
        events
          .filter((t) => t.sourceIds.includes(r.id))
          .map(readingRow)
          .join(""),
      )}</div></div>`,
        r.side,
      );
    }

    function compare(mode) {
      const s = story("ink");
      function entry([name, date, ref, image, [x, y, w, hgt, full], summary, note, folio]) {
        const plate = h.ink.plates.find((t) => t.source === ref);
        const sourceImage = media(ex.assets[image], "Baptism entry for " + name, false, true);
        return `<div><div class="plate-name"><h2>${esc(name)}</h2><span>${date}</span></div>
          <button class="document" data-action="zoom" data-art="${image}" aria-label="Enlarge ${esc(name)}">${sourceImage}<i style="left:${x / 10}%;top:${(100 * y) / full}%;width:${w / 10}%;height:${(100 * hgt) / full}%"></i></button>
          ${
            mode === "text"
              ? `<div class="spots">${plate.spots.map((k) => `<p><i>${esc(k.o)}</i>${esc(k.e)}</p>`).join("")}</div>`
              : `<div class="focusnote" style="--centre:${(x + w / 2) / 10}%;--vcentre:${((y + h / 2) * 100) / full}%">${sourceImage}</div>`
          }
          <div class="plate-meta">${eye(ref + "  /  " + folio)}${link("source/" + ref, "Open record →")}</div>
          <h3>${esc(summary)}</h3><p>${esc(note)}</p></div>`;
      }
      return wrap(
        `${eye("Paternal line   /   " + s.place)}${page(
          s.title,
          tabs(
            [
              ["compare", "Compare"],
              ["transcripts", "Transcripts"],
              ["collection/p", "All records"],
            ],
            mode === "text" ? "transcripts" : "compare",
            "Compare records",
          ),
        )}
        <div class="comparebar"><p>${esc(s.sub)}</p>${mode === "text" ? "" : `<div><span>Linked zoom</span>${action("out", "Zoom out", "−")}${action("in", "Zoom in", "+")}</div>`}</div>
        <div class="plates">${ex.plates.map(entry).join("")}</div><div class="ask">${eye("Open question")}<span>Who added the notes, and when?</span>${link("story/cards", "British records, 1909 →")}</div>
        <div class="two"><div>${eye("The surviving words")}<blockquote>${esc(ex.registerLatin)}</blockquote>${textBlock(s.paragraphs)}${link("ink", "Explore all four annotated pages →", "follow")}</div><div>${deck("Other records", recordRows(s.refs.slice(2)))}${deck("Father & son", peopleRows(s.people))}</div></div>`,
        "comparison",
      );
    }
    const alive = ([a, b], yr) => a <= yr && b > yr;
    const extent = () => {
      const ranges = selected.map((i) => ex.lives[i]);
      return [
        Math.floor(Math.min(...ranges.map((a) => a[0])) / 10) * 10,
        Math.ceil(Math.max(...ranges.map((a) => a[1])) / 10) * 10,
      ];
    };
    function lifeNotes() {
      const same = years.indexOf(ageYear);
      return sides
        .map((side, i) => {
          if (same !== -1) {
            const [where, , first, blurb, id] = ex.home[same][i];
            return row("person/" + id, person(id), where + " / " + ageYear, "", side, blurb);
          }
          const ev = events
            .filter((t) => t.stamp && t.side === side && t.evidence !== "Research lead")
            .sort((a, b) => Math.abs(ageYear - a.stamp) - Math.abs(ageYear - b.stamp))[0];
          return row(
            "read/" + ev.id,
            ev.title,
            group(side) + "   /   " + (ev.stamp === ageYear ? "" : "Nearest event · ") + ev.date,
            "",
            side,
          );
        })
        .join("");
    }
    function lives() {
      const [lo, hi] = extent();
      ageYear = Math.max(lo, Math.min(ageYear, hi));
      const pos = (y) => (100 * (y - lo)) / (hi - lo);
      let ticks = [];
      const step = [5, 10, 20, 25, 50, 100].find((t) => (hi - lo) / t <= 10);
      for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) ticks.push(y);
      const groupRows = (side) => {
        const rows = selected.filter((id) => member(id).side === side);
        return rows.length
          ? `<section class="age-group ${side}">${eye(group(side) + " line")}${rows
              .map((id) => {
                const [a, b] = ex.lives[id];
                return `<a class="lifeline" href="#person/${id}" data-life="${id}"><span>${esc(person(id))}<small>${dates(id)}</small></span>
          <div><i style="left:${pos(a)}%;width:${pos(b) - pos(a)}%"></i></div><output></output></a>`;
              })
              .join("")}</section>`
          : "";
      };
      return wrap(
        `<div class="backrule">${link("full-tree", "←  Family tree")}${link("timeline", "View timeline →")}</div>
        <div class="age-head"><div><h1>Overlapping lives</h1><p id="age-note" aria-live="polite"></p></div>
        ${action("people", "Select relatives", "Select relatives", "pickrel")}<div>${arrow("age", -1, "Previous year")}<b id="age-num"></b>${arrow("age", 1, "Next year")}</div></div>
        <div class="lifechart">
         <div class="age-axis">${eye("Relatives")}<div><output id="yearflag"></output>${ticks.map((t, i) => `<small style="left:${pos(t)}%">${t}</small>`).join("")}</div>${eye("Age")}</div>
         <div class="tracker">${ticks.map((t) => `<i style="left:${pos(t)}%"></i>`).join("")}<b></b></div>
         ${sides.map(groupRows).join("")}
         <div class="age-slide"><input id="age-range" type="range" min="${lo}" max="${hi}" value="${ageYear}" aria-label="Year"></div>
        </div>
        <div class="age-stories" id="age-stories"></div><p class="note">Ages at the end of each year, calculated from recorded birth and death years. Choose relatives with both years recorded. The slider covers the selected lifetimes.</p>`,
        "lifetimes",
      );
    }
    function refreshLives() {
      const [lo, hi] = extent(),
        year = (ageYear = Math.max(lo, Math.min(ageYear, hi)));
      $(".lifechart").style.setProperty("--mark", (100 * (year - lo)) / (hi - lo) + "%");
      $("#age-num").textContent = $("#yearflag").textContent = year;
      $("#age-range").value = year;
      $("#age-note").textContent =
        selected.filter((id) => alive(ex.lives[id], year)).length +
        " of these " +
        selected.length +
        " relatives were alive at the end of " +
        year +
        ".";
      all("[data-life]").forEach((el) => {
        const range = ex.lives[el.dataset.life],
          on = alive(range, year);
        el.classList.toggle("present", on);
        $("output", el).textContent = on ? year - range[0] : "–";
      });
      $("#age-stories").innerHTML = lifeNotes();
      all('[data-action="age"]').forEach((b) => (b.disabled = Number(b.dataset.by) === -1 ? year <= lo : year >= hi));
    }
    function modal(title, inside, cls = "") {
      dialog.className = cls;
      dialog.innerHTML = `<div class="dialogbar"><h2 id="dialogtitle">${esc(title)}</h2>${action("close", "Close", "×")}</div>${inside}`;
      dialog.showModal();
      dialog.scrollTop = 0;
      ArchiveMedia.hydrate(dialog);
    }
    function chooseLives() {
      modal(
        "Select relatives",
        `<form id="people-choice">
        ${sides
          .map(
            (k) =>
              `<fieldset class="${k}"><legend>${eye(group(k) + " line")}</legend>${allYears
                .filter(([id]) => member(id).side === k)
                .map(
                  ([id]) =>
                    `<label><input type="checkbox" name="id" value="${id}" ${selected.includes(id) ? "checked" : ""}>${esc(person(id))}<small>${dates(id)}</small></label>`,
                )
                .join("")}</fieldset>`,
          )
          .join("")}
        <div class="apply">${action("reset", "Restore original selection", "Reset")}<button type="submit" class="btn-ink">Compare lives →</button></div></form>`,
      );
      const form = $("#people-choice");
      form.querySelector('[data-action="reset"]').type = "button";
      form.onchange = () => {
        $("[type=submit]", form).disabled = !$("input:checked", form);
      };
      form.onsubmit = (e) => {
        e.preventDefault();
        selected = new FormData(form).getAll("id");
        dialog.close();
        render(false);
      };
    }
    function search() {
      modal(
        "Search the archive",
        `<input type="search" id="query" aria-label="Search the archive" placeholder="Name, place, year or reference…" autocomplete="off"><div id="results"></div>`,
      );
      const query = $("#query");
      query.focus();
      const draw = () => {
        const q = query.value.trim(),
          result = $("#results");
        if (!q) {
          result.innerHTML = more.map(([u, t]) => row(u, t)).join("");
          return;
        }
        const sections = [
          ["People", family, treeRow],
          ["Stories", studies, (x) => row(pageOf(x), x.title, x.place + " · " + x.year, "", x.side)],
          ["Records", docs, sourceRow],
          ["In the archive", entries, readingRow],
        ];
        result.innerHTML =
          sections
            .map(([title, items, format]) => {
              const data = items
                .map((x) => [
                  x,
                  norm(x.id) === norm(q)
                    ? 0
                    : norm(x.name || x.title).includes(norm(q))
                      ? 1
                      : match(x.name || x.title, q)
                        ? 2
                        : 3,
                ])
                .filter(([x, n]) => n < 3 || match(Object.values(x).join(" "), q))
                .sort((a, b) => a[1] - b[1]);
              return data.length
                ? `<h3>${esc(title)} · ${data.length}</h3>${data
                    .slice(0, 6)
                    .map(([x]) => format(x))
                    .join("")}${
                    data.length > 6
                      ? `<details><summary>Show ${data.length - 6} more</summary>${data
                          .slice(6)
                          .map(([x]) => format(x))
                          .join("")}</details>`
                      : ""
                  }`
                : "";
            })
            .join("") || "<p>No results. Try a surname, place or year.</p>";
        ArchiveMedia.hydrate(result);
      };
      query.oninput = draw;
      draw();
    }
    let zoom = 1;
    function focusScan(b) {
      const r = b.dataset.record ? source(b.dataset.record) : null;
      zoom = 1;
      modal(
        r?.id || "Register detail",
        `<div class="zoomtools">${action("smaller", "Zoom out", "−")}<span>100%</span>${action("bigger", "Zoom in", "+")}</div><div class="scan-scroll">${media(r?.image || ex.assets[b.dataset.art], r?.title || "Register detail", false, true)}</div>`,
        "zoomed",
      );
    }
    function changeZoom(delta) {
      const v = $(".scan-scroll"),
        img = $("img", v),
        old = zoom;
      zoom = Math.min(5, Math.max(1, zoom + delta));
      const a = (v.scrollLeft + v.clientWidth / 2) / old,
        b = (v.scrollTop + v.clientHeight / 2) / old;
      img.style.width = zoom * 100 + "%";
      img.style.maxHeight = zoom === 1 ? "" : "none";
      v.scrollLeft = a * zoom - v.clientWidth / 2;
      v.scrollTop = b * zoom - v.clientHeight / 2;
      $(".zoomtools span").textContent = Math.round(zoom * 100) + "%";
    }
    function linkedZoom(delta) {
      magnify = Math.max(0.8, Math.min(1.5, magnify + delta));
      for (const [i, el] of all(".focusnote").entries()) {
        const [x, y, w, height, hgt] = ex.plates[i][4];
        const factor = magnify * (i ? 2.05 : 3.55),
          iw = el.clientWidth * factor,
          ih = (iw * hgt) / 1000;
        const img = $("img", el);
        img.style.width = iw + "px";
        img.style.left =
          Math.min(0, Math.max(el.clientWidth - iw, el.clientWidth / 2 - ((x + w / 2) * iw) / 1000)) + "px";
        img.style.top =
          Math.min(0, Math.max(el.clientHeight - ih, el.clientHeight / 2 - ((y + height / 2) * ih) / hgt)) + "px";
      }
      if ($(".focusnote")) {
        $("[data-action=in]").disabled = magnify >= 1.5;
        $("[data-action=out]").disabled = magnify <= 0.8;
      }
    }
    function render(scroll = true) {
      const [mode, arg = "all", val = "all"] = location.hash.slice(1).split("/");
      const side = ["m", "p"].includes(arg) ? arg : "all";
      if (dialog.open) dialog.close();
      if ($("#lightbox").open) $("#lightbox").close();
      if (closeMap) {
        closeMap();
        closeMap = null;
      }
      legacy.leave();
      const isRoom = Object.hasOwn(legacy.rooms, mode);
      for (const id in legacy.rooms) document.getElementById(id).hidden = id !== mode;
      const nav =
        treeNav.some(([s]) => s === mode) || mode === "person"
          ? "full-tree"
          : mode === "atlas"
            ? "atlas"
            : ["collection", "timeline", "source", "reading", "research", "archives", "read", "objects"].includes(mode)
              ? "collection"
              : "stories";
      for (const a of all(".ed-bar nav a"))
        a.hash === "#" + nav ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
      if (scroll) window.scrollTo(0, 0);
      main.hidden = isRoom;
      if (isRoom) {
        main.innerHTML = "";
        legacy.visit(mode, arg);
        for (const anchor of all(".room:not([hidden]) a[href]")) {
          const u = new URL(anchor.href, location.href);
          if (u.origin !== location.origin) continue;
          if (u.hash.startsWith("#person/") || u.hash.startsWith("#source/")) anchor.href = u.hash;
          if (u.hash.startsWith("#ch-")) {
            const side = u.pathname.endsWith("/maternal/") ? "m" : "p";
            const chapter = entries.find((x) => x.side === side && x.original === u.hash.slice(1));
            if (chapter) anchor.href = "#read/" + chapter.id;
          }
        }
      } else {
        let view;
        if (mode === "stories") view = stories(side);
        else if (mode === "story" && story(arg)) view = detail(story(arg));
        else if (mode === "full-tree") view = overviewMap.html();
        else if (mode === "tree") view = tree(member(arg) ? arg : ex.root);
        else if (["generations", "family"].includes(mode)) view = directory(mode, side, lines.has(val) ? val : "all");
        else if (mode === "person" && member(arg)) view = profile(member(arg));
        else if (mode === "lives") view = lives();
        else if (mode === "compare" || mode === "transcripts") view = compare(mode === "compare" ? "plates" : "text");
        else if (["collection", "reading", "timeline", "research"].includes(mode)) view = collection(mode, side);
        else if (mode === "read" && readings.has(arg)) view = reading(readings.get(arg));
        else if (mode === "source" && source(arg)) view = record(source(arg));
        else view = home();
        main.innerHTML = view;
        if (mode === "full-tree") closeMap = overviewMap.mount(main, arg);
        if (mode === "timeline" && lines.has(val)) $("#filter").value = lines.get(val).short;
        showListing();
        if ($(".lifechart")) refreshLives();
        if ($(".familyview")) connectors();
        if ($(".focusnote")) linkedZoom(0);
        ArchiveMedia.hydrate(main);
        if (scroll) {
          window.scrollTo(0, 0);
          main.focus({ preventScroll: true });
        }
      }
      document.title = "The Family Archive";
    }
    shell.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (a && a.hash === location.hash && dialog.open) dialog.close();
      const b = e.target.closest("[data-action]");
      if (!b) return;
      const by = Number(b.dataset.by);
      switch (b.dataset.action) {
        case "lock":
          ArchiveVault.lock();
          break;
        case "search":
          search();
          break;
        case "close":
          dialog.close();
          break;
        case "menu":
          modal(
            "The Family Archive",
            `<nav class="mobilemenu">${[...controls, ...treeNav.slice(1), ...kinds.slice(1, -1), ...more].map(([u, t]) => link(u, t + " →")).join("")}</nav>`,
          );
          break;
        case "year": {
          spread = b.dataset.index != null ? Number(b.dataset.index) : (spread + by + years.length) % years.length;
          $("#cover").innerHTML = parallel();
          ArchiveMedia.hydrate($("#cover"));
          $("#cover " + (by ? '[data-by="' + by + '"]' : '[data-index="' + spread + '"]')).focus({
            preventScroll: true,
          });
          break;
        }
        case "shared":
          shared = (shared + by + ex.connections.length) % ex.connections.length;
          $("#shared").innerHTML = sharedStory();
          ArchiveMedia.hydrate($("#shared"));
          $('#shared [data-by="' + by + '"]').focus({ preventScroll: true });
          break;
        case "age":
          ageYear += by;
          refreshLives();
          break;
        case "people":
          chooseLives();
          break;
        case "reset":
          all("#people-choice input").forEach((el) => (el.checked = ex.defaults.includes(el.value)));
          $("#people-choice [type=submit]").disabled = false;
          break;
        case "zoom":
          focusScan(b);
          break;
        case "smaller":
          changeZoom(-0.5);
          break;
        case "bigger":
          changeZoom(0.5);
          break;
        case "in":
          linkedZoom(0.1);
          break;
        case "out":
          linkedZoom(-0.1);
          break;
      }
    });
    shell.addEventListener("input", (e) => {
      if (e.target.id === "age-range") {
        ageYear = +e.target.value;
        refreshLives();
      }
      if (e.target.id === "filter") showListing();
    });
    shell.addEventListener("change", (e) => {
      const t = e.target;
      if (t.id === "focusPerson") location.hash = "tree/" + t.value;
      if (t.id === "branch" && lines.has(t.value)) $("#side").value = lines.get(t.value).side;
      if (t.id === "side" && $("#branch")) $("#branch").value = "all";
      if (["kind", "branch", "side"].includes(t.id)) showListing();
    });
    dialog.addEventListener("click", (ev) => {
      if (ev.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.innerHTML = "";
    });
    document.addEventListener("keydown", (ev) => {
      if (
        ev.key === "/" &&
        !ev.metaKey &&
        !ev.ctrlKey &&
        !dialog.open &&
        !$("#lightbox").open &&
        !ev.target.matches("input,select,textarea")
      ) {
        ev.preventDefault();
        search();
      }
    });
    window.addEventListener("hashchange", () => render());
    const layout = () => {
      connectors();
      linkedZoom(0);
    };
    window.addEventListener("resize", layout);
    shell.style.display = "block";
    render();
    document.fonts.ready.then(layout);
  }
  window.ArchiveEdition = { start };
})();
