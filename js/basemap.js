/* Print-style basemap shared by the hub and both archives.
   A vector land plate (Natural Earth) drawn on canvas, a faint graticule, and
   optional muted street tiles that only appear when zoomed in close. */
(() => {
  const ROOT = () => document.body.dataset.root || "./";
  let landPromise = null;

  function loadLand() {
    if (!landPromise) {
      landPromise = fetch(ROOT() + "assets/map/land.json")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    }
    return landPromise;
  }

  function css(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function create(target, opts = {}) {
    const el = typeof target === "string" ? document.getElementById(target) : target;
    const map = L.map(el, {
      zoomControl: false,
      minZoom: opts.minZoom ?? 2,
      maxZoom: opts.maxZoom ?? 8.5,
      zoomSnap: 0.25,
      zoomDelta: 0.75,
      wheelPxPerZoomLevel: 110,
      scrollWheelZoom: opts.scrollWheelZoom ?? false,
      maxBounds: [[-72, -200], [84, 200]],
      maxBoundsViscosity: 0.9,
      attributionControl: true,
      preferCanvas: false
    });
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution("Land outline: Natural Earth");
    if (opts.zoomControl !== false) L.control.zoom({ position: "bottomright" }).addTo(map);

    map.createPane("landPane");
    map.getPane("landPane").style.zIndex = 150;
    map.getPane("landPane").style.pointerEvents = "none";
    const plate = L.canvas({ pane: "landPane", padding: 0.6 });

    const landFill = css("--map-land", "#fbf9f4");
    const coast = css("--map-coast", "rgba(23,23,23,0.42)");
    const grat = css("--map-grat", "rgba(23,23,23,0.07)");

    // Graticule every 10 degrees, like the ruling on an engraved plate.
    const lines = [];
    for (let lat = -60; lat <= 80; lat += 10) lines.push([[lat, -180], [lat, 180]]);
    for (let lng = -180; lng <= 180; lng += 10) lines.push([[-70, lng], [84, lng]]);
    L.polyline(lines, { renderer: plate, color: grat, weight: 1, interactive: false }).addTo(map);

    loadLand().then((geom) => {
      if (!geom) return;
      L.geoJSON({ type: "Feature", geometry: geom, properties: {} }, {
        renderer: plate,
        interactive: false,
        style: { fillColor: landFill, fillOpacity: 1, color: coast, weight: 0.8, lineJoin: "round" }
      }).addTo(map);
    });

    if (opts.detailTiles) {
      // Street detail for close inspection only; hidden at atlas scale.
      const from = opts.detailFrom ?? 9;
      const credit = "&copy; OpenStreetMap contributors &copy; CARTO";
      L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
        subdomains: "abcd",
        minZoom: from,
        maxZoom: opts.maxZoom ?? 16,
        className: "detail-tiles"
      }).addTo(map);
      // The credit for the street tiles shows only while they are on screen.
      let credited = false;
      const creditTiles = () => {
        const on = map.getZoom() >= from;
        if (on === credited) return;
        credited = on;
        if (on) map.attributionControl.addAttribution(credit); else map.attributionControl.removeAttribution(credit);
      };
      map.on("zoomend", creditTiles);
      map.whenReady(creditTiles);
    }

    (opts.seaLabels || []).forEach((s) => {
      L.marker([s.lat, s.lng], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: "sea-label" + (s.small ? " sea-small" : ""), html: `<span>${s.n}</span>`, iconSize: [0, 0] })
      }).addTo(map);
    });

    const tagZoom = () => {
      const z = map.getZoom();
      el.dataset.zoom = z < 4 ? "far" : z < 6.5 ? "mid" : "near";
      el.dataset.close = z >= 10 ? "1" : "0";
    };
    map.on("zoomend", tagZoom);
    map.whenReady(tagZoom);
    return map;
  }

  /* A gently bowed path between two points, drawn as a polyline. */
  function arc(a, b, bend = 0.16, steps = 28) {
    const [y1, x1] = a, [y2, x2] = b;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const dx = x2 - x1, dy = y2 - y1;
    const cx = mx - dy * bend, cy = my + dx * bend;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      pts.push([u * u * y1 + 2 * u * t * cy + t * t * y2, u * u * x1 + 2 * u * t * cx + t * t * x2]);
    }
    return pts;
  }

  window.ArchiveBasemap = { create, arc };
})();
