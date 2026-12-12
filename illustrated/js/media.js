/* Encrypted pictures. Every scan and photograph is stored as an AES-256-GCM file with a neutral name.
   The key to them lives inside the password-protected archive, so nothing can be viewed before unlock. */
(() => {
  const ROOT = () => document.body.dataset.root || "./";
  const cache = new Map();
  let keyPromise = null;

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const isRef = (ref) => typeof ref === "string" && ref.startsWith("m:");

  function setKey(b64) {
    keyPromise = b64 ? crypto.subtle.importKey("raw", b64ToBytes(b64), { name: "AES-GCM" }, false, ["decrypt"]) : null;
  }

  /* Resolve a picture reference to something an <img> can show. */
  function url(ref, thumb) {
    if (!isRef(ref)) return Promise.resolve(ref);
    // Small WebP originals serve directly as thumbnails.
    const base = ref.slice(2);
    const id = base + (thumb && !base.startsWith("w") ? "t" : "");
    if (!cache.has(id)) {
      cache.set(id, (async () => {
        if (!keyPromise) throw new Error("locked");
        const key = await keyPromise;
        const resp = await fetch(`${ROOT()}assets/media/${id}.bin`);
        if (!resp.ok) throw new Error("missing");
        const buf = new Uint8Array(await resp.arrayBuffer());
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.subarray(0, 12) }, key, buf.subarray(12));
        return URL.createObjectURL(new Blob([plain], { type: base.startsWith("w") ? "image/webp" : "image/jpeg" }));
      })());
      cache.get(id).catch(() => cache.delete(id));
    }
    return cache.get(id);
  }

  function tag(ref, o = {}) {
    const cls = o.cls ? ` class="${esc(o.cls)}"` : "";
    const size = o.w && o.h ? ` width="${o.w}" height="${o.h}"` : "";
    if (!isRef(ref)) return `<img${cls} src="${esc(ref)}" alt="${esc(o.alt || "")}"${size} loading="lazy" />`;
    return `<img${cls} data-media="${esc(ref)}"${o.thumb ? ' data-thumb="1"' : ""}${o.eager ? ' data-eager="1"' : ""} data-alt="${esc(o.alt || "")}" alt=""${size} />`;
  }

  function load(img) {
    url(img.dataset.media, img.dataset.thumb === "1")
      .then((u) => {
        img.src = u;
        img.alt = img.dataset.alt || "";
        img.classList.add("is-loaded");
      })
      .catch(() => {
        img.alt = img.dataset.alt || "";
        img.classList.add("is-missing");
      });
  }

  const io = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          load(e.target);
        });
      }, { rootMargin: "500px 300px" })
    : null;

  /* Find pictures waiting inside `root` and load them as they come near the screen. */
  function hydrate(root = document) {
    root.querySelectorAll("img[data-media]:not([data-hydrated])").forEach((img) => {
      img.dataset.hydrated = "1";
      if (img.dataset.eager === "1" || !io) load(img);
      else io.observe(img);
    });
  }

  window.ArchiveMedia = { setKey, url, tag, hydrate, isRef };
})();
